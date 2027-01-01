import type {
  Hit,
  PassageRepository,
  Piece,
} from "../../../packages/core/search";
import { connection, type Connect } from "../connection";

const words = "to_tsvector('simple',content)";
const query =
  "replace(plainto_tsquery('simple',$4)::text,' & ',' | ')::tsquery";
const hits = (extra = "") =>
  "select " +
  extra +
  "doc,pos,content,version::text from chunks join indexed on doc=id where ($1='' or folder=$1) and ($2='' or id=$2) and ";

export const passageTables = `
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS indexed(id text primary key,folder text not null,version bigint not null,chunking text not null);
CREATE TABLE IF NOT EXISTS chunks(doc text references indexed on delete cascade,pos int, content text, primary key(doc,pos));
ALTER TABLE chunks ADD COLUMN IF NOT EXISTS bge_v1 vector(1024);
CREATE INDEX IF NOT EXISTS words ON chunks USING gin(to_tsvector('simple',content));`;

export function passages(connect: Connect): PassageRepository {
  const db = connection(connect);
  const place = ({ folder = "", document = "" }) => [folder, document];
  return {
    indexed: () =>
      db.rows("select id,folder,version::text,chunking from indexed"),
    replace: ({ id, folder, version, chunking }, pieces) =>
      db.transaction(async (c) => {
        await c.query(
          "insert into indexed(id,folder,version,chunking) values($1,$2,$3,$4) on conflict(id) do update set folder=$2,version=$3,chunking=$4",
          [id, folder, version, chunking],
        );
        const old = await c.query<{ content: string; vector: string | null }>(
          "delete from chunks where doc=$1 returning content,bge_v1::text vector",
          [id],
        );
        const vectors = new Map(old.rows.map((r) => [r.content, r.vector]));
        await c.query(
          "insert into chunks(doc,pos,content,bge_v1) select $1,x.pos,x.content,x.vector::vector from jsonb_to_recordset($2) x(pos int,content text,vector text)",
          [
            id,
            JSON.stringify(
              pieces.map((p) => ({
                pos: p.start,
                content: p.text,
                vector: vectors.get(p.text) ?? null,
              })),
            ),
          ],
        );
      }),
    async move(id, folder) {
      await db.count("update indexed set folder=$2 where id=$1", [id, folder]);
    },
    async remove(ids) {
      await db.count("delete from indexed where id=any($1::text[])", [ids]);
    },
    parts: async (ids) =>
      (
        await db.rows<{ id: string; version: string; pieces: Piece[] }>(
          "select id,version::text,json_agg(json_build_object('start',pos,'text',content) order by pos) pieces from indexed join chunks on doc=id where id=any($1::text[]) group by id",
          [ids],
        )
      ).map(({ id, version, pieces }) => ({
        id,
        version,
        parts: pieces.map((p) => ({
          start: p.start,
          end: p.start + p.text.length,
        })),
      })),
    counts: async () =>
      (
        await db.rows<{ documents: number; total: number; done: number }>(
          "select (select count(*)::int from indexed) documents,count(*)::int total,count(bge_v1)::int done from chunks",
        )
      )[0],
    withoutVector: (limit) =>
      db.rows<Hit>(
        "select doc,pos,content,version::text from chunks join indexed on id=doc where bge_v1 is null order by doc,pos limit $1",
        [limit],
      ),
    saveVector: async ({ doc, pos, content }, vector) =>
      !!(await db.count(
        "update chunks set bge_v1=$1 where doc=$2 and pos=$3 and content=$4 and bge_v1 is null",
        [JSON.stringify(vector), doc, pos, content],
      )),
    async clearVectors() {
      await db.count("update chunks set bge_v1=null");
    },
    byWords: (q, terms, scope) =>
      db.rows<Hit>(
        `${hits()}(${words} @@ ${query} or strpos(lower(content),lower($3))>0) order by (strpos(lower(content),lower($3))>0) desc,ts_rank_cd(${words},${query}) desc,doc,pos limit 20`,
        [...place(scope), q, terms],
      ),
    byVector: (vector, scope) =>
      db.rows<Hit>(
        `${hits("1-(bge_v1 <=> $3::vector) similarity,")}bge_v1 is not null order by bge_v1 <=> $3::vector,doc,pos limit 20`,
        [...place(scope), JSON.stringify(vector)],
      ),
  };
}
