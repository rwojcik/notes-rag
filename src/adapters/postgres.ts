import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, access, rename, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
const exec = promisify(execFile);
export function postgres(
  root: string,
  home: string,
  migrate: (db: Pool) => Promise<void>,
) {
  const data = join(home, "pg17");
  const bin = (name: string) => join(root, "bin", name);
  const ctl = (...args: string[]) =>
    exec(bin("pg_ctl"), ["-D", data, "-w", ...args], {
      env: { ...process.env, LC_ALL: "C" },
    });
  let pool: Pool | undefined,
    pending: Promise<Pool> | undefined,
    socket = "",
    running = false;
  async function shutdown() {
    await pool?.end();
    pool = undefined;
    if (running) await ctl("stop", "-m", "fast");
    running = false;
    if (socket) await rmdir(socket).catch(() => undefined);
    socket = "";
  }
  async function start() {
    await mkdir(home, { recursive: true, mode: 0o700 });
    if (
      !(await access(data).then(
        () => true,
        () => false,
      ))
    ) {
      const staging = await mkdtemp(join(home, "new-"));
      await exec(bin("initdb"), [
        "-D",
        staging,
        "-U",
        "postgres",
        "--auth-local=trust",
        "--auth-host=reject",
        "--encoding=UTF8",
        "--locale=C",
        "--lc-ctype=en_US.UTF-8",
      ]);
      await rename(staging, data);
    }
    socket = await mkdtemp("/tmp/notes-pg-");
    try {
      await ctl(
        "start",
        "-l",
        join(home, "postgres.log"),
        "-o",
        `-c listen_addresses= -k ${socket} -c unix_socket_permissions=0700 -c jit=off -c log_min_error_statement=panic -c log_error_verbosity=terse -c log_parameter_max_length_on_error=0`,
      );
      running = true;
      pool = new Pool({
        host: socket,
        port: 5432,
        user: "postgres",
        database: "postgres",
        connectionTimeoutMillis: 4000,
      });
      pool.on("error", () =>
        console.error("Utracono połączenie z lokalną bazą."),
      );
      await migrate(pool);
      return pool;
    } catch (error) {
      await shutdown();
      throw error;
    }
  }
  return {
    connect: () =>
      (pending ??= start().catch((error) => {
        pending = undefined;
        throw error;
      })),
    async stop() {
      await pending?.catch(() => undefined);
      pending = undefined;
      await shutdown();
    },
  };
}
