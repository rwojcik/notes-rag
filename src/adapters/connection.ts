import type { Pool, PoolClient, QueryResultRow } from "pg";

export type Connect = () => Promise<Pool>;
export function connection(connect: Connect) {
  return {
    async rows<T extends QueryResultRow>(text: string, values?: unknown[]) {
      return (await (await connect()).query<T>(text, values)).rows;
    },
    async count(text: string, values?: unknown[]) {
      return (await (await connect()).query(text, values)).rowCount ?? 0;
    },
    async transaction(work: (c: PoolClient) => Promise<void>) {
      const c = await (await connect()).connect();
      try {
        await c.query("begin");
        await work(c);
        await c.query("commit");
      } catch (e) {
        await c.query("rollback");
        throw e;
      } finally {
        c.release();
      }
    },
  };
}
