import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  stat,
  statfs,
  unlink,
  open,
  realpath,
} from "node:fs/promises";
import { join, basename } from "node:path";
import { pipeline } from "node:stream/promises";
import type {
  Model,
  ModelFile,
  ModelStore,
} from "../../../packages/core/models";

type Entry = {
  id: string;
  name: string;
  file: string;
  size: number;
  sha: string;
  url: string;
  repo: string;
  prefixBytes?: number;
  prefixSha?: string;
};
const official = [
  {
    id: "Qwen3-8B-Q4_K_M",
    size: 5027783488,
    prefixBytes: 62992384,
    prefixSha:
      "7bbf1183ca17c618114414c2f63386871ff46d51db54acac900b2075ab19123c",
    sha: "d98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785",
  },
  {
    id: "Qwen3-14B-Q4_K_M",
    size: 9001752960,
    prefixBytes: 5234688,
    prefixSha:
      "46479a96d646a0f7acbe63f6b35c73641f148e8b0a6155bfd235e2b86b001f09",
    sha: "500a8806e85ee9c83f3ae08420295592451379b4f8cf2d0f41c15dffeb6b81f0",
  },
].map((c): Entry => {
  const repo = "Qwen/" + c.id.split("-Q4")[0] + "-GGUF";
  return {
    ...c,
    repo,
    name: c.id,
    file: c.id + ".gguf",
    url: "https://huggingface.co/" + repo + "/resolve/main/" + c.id + ".gguf",
  };
});
function custom(f: ModelFile): Entry {
  return {
    id: f.sha,
    name: basename(f.file, ".gguf"),
    file: f.sha.slice(0, 8) + "-" + basename(f.file).replace(/[^\w.-]/g, "_"),
    size: f.size,
    sha: f.sha,
    repo: f.repo,
    url:
      "https://huggingface.co/" +
      f.repo +
      "/resolve/" +
      f.revision +
      "/" +
      f.file.split("/").map(encodeURIComponent).join("/"),
  };
}
export async function checksum(path: string) {
  const hash = createHash("sha256");
  for await (const data of createReadStream(path)) hash.update(data);
  return hash.digest("hex");
}
async function header(path: string) {
  const f = await open(path, "r");
  try {
    const b = Buffer.alloc(24);
    await f.read(b);
    return (
      b.toString("ascii", 0, 4) === "GGUF" &&
      [2, 3].includes(b.readUInt32LE(4)) &&
      b.readBigUInt64LE(8) > 0n &&
      b.readBigUInt64LE(16) > 0n
    );
  } finally {
    await f.close();
  }
}
export async function modelDirectory(
  root: string,
  appData: string,
  packaged: boolean,
  remember = true,
) {
  const home = join(appData, "Notes RAG");
  const setting = join(home, "model-directory.json");
  const existing = await readFile(setting, "utf8").catch((e) => {
    if (e.code === "ENOENT") return "";
    throw e;
  });
  if (existing) return JSON.parse(existing) as string;
  const installed = join(home, "models");
  const dir = packaged ? installed : join(root, "runtime/models");
  if (remember) {
    await mkdir(dir, { recursive: true });
    await mkdir(home, { recursive: true });
    await writeFile(setting, JSON.stringify(dir), {
      flag: "wx",
      mode: 0o600,
    }).catch((e) => {
      if (e.code !== "EEXIST") throw e;
    });
    return JSON.parse(await readFile(setting, "utf8")) as string;
  }
  return dir;
}
export function models(
  root: string,
  dir = join(root, "runtime/models"),
  probe: (path: string) => Promise<boolean> = async () => true,
): ModelStore {
  const manifest = join(dir, "imports.json");
  const downloads = join(dir, "downloads.json");
  const jobs = new Map<string, AbortController>(),
    issues = new Map<string, string>();
  const cache = new Map<string, Promise<string>>();
  async function load<T>(path: string, empty: T): Promise<T> {
    const text = await readFile(path, "utf8").catch((e) => {
      if (e.code === "ENOENT") return "";
      throw e;
    });
    return text ? JSON.parse(text) : empty;
  }
  const imports = () => load<Record<string, string>>(manifest, {});
  const added = () => load<ModelFile[]>(downloads, []);
  const known = async () => [...official, ...(await added()).map(custom)];
  async function entries() {
    const local = await imports();
    const catalog = await known();
    return [
      {
        id: "builtin",
        name: "Qwen3 0.6B",
        path: join(root, "runtime/qwen.gguf"),
        external: false,
        entry: undefined,
      },
      ...catalog.map((c) => ({
        id: c.id,
        name: c.name,
        path: local[c.id] || join(dir, c.file),
        external: !!local[c.id],
        entry: c as Entry | undefined,
      })),
      ...Object.entries({
        ...local,
        ...(process.env.NOTES_GGUF ? { env: process.env.NOTES_GGUF } : {}),
      })
        .filter(([id]) => !catalog.some((c) => c.id === id))
        .map(([id, path]) => ({
          id,
          name: basename(path),
          path,
          external: true,
          entry: undefined,
        })),
    ];
  }
  async function inspect(
    item: Awaited<ReturnType<typeof entries>>[number],
  ): Promise<Model> {
    const { id, path, name, external, entry: c } = item;
    const file = await stat(path).catch(() => null);
    const bytes =
      file?.size ??
      (c && !external
        ? (await stat(path + ".part").catch(() => null))?.size
        : 0) ??
      0;
    const info = {
      id,
      name,
      external,
      bytes,
      size: c?.size ?? bytes,
      repo: c?.repo,
      issue: issues.get(id),
    };
    if (jobs.has(id))
      return { ...info, state: bytes === info.size ? "checking" : "loading" };
    if (!file) return { ...info, state: bytes ? "paused" : "missing" };
    if (!file.isFile() || !(await header(path)) || (c && bytes !== c.size))
      return { ...info, state: "invalid" };
    if (c || /^[0-9a-f]{64}$/.test(id)) {
      const key = path + file.ctimeMs;
      if (!cache.has(key)) cache.set(key, checksum(path));
      if ((await cache.get(key)) !== (c?.sha ?? id))
        return { ...info, state: "invalid" };
    }
    return { ...info, state: "ready" };
  }
  async function resolve(id: string) {
    const item = (await entries()).find((e) => e.id === id);
    if (!item || (await inspect(item)).state !== "ready")
      throw Error("unavailable");
    return item.path;
  }
  async function register(file: string) {
    const path = await realpath(file);
    if (!/\.gguf$/i.test(path) || !(await header(path))) throw Error("invalid");
    const all = await entries();
    if (all.some((e) => e.path === path)) return;
    const size = (await stat(path)).size;
    const expected = official.find((c) => c.size === size);
    const hash = await checksum(path);
    if (expected && expected.sha !== hash) throw Error("invalid");
    const id = expected?.id ?? hash;
    if (jobs.has(id) || (await resolve(id).catch(() => false))) return;
    if (!expected && !(await probe(path))) throw Error("incompatible");
    await save(manifest, { ...(await imports()), [id]: path });
  }
  async function save(path: string, data: unknown) {
    await mkdir(dir, { recursive: true });
    await writeFile(path + ".tmp", JSON.stringify(data), { mode: 0o600 });
    await rename(path + ".tmp", path);
  }
  async function add(file: ModelFile) {
    const existing = (await entries()).find(
      (e) => e.id === file.sha || e.entry?.sha === file.sha,
    );
    if (existing) return existing.id;
    await save(downloads, [...(await added()), file]);
    return file.sha;
  }
  async function download(id: string, restart = false) {
    const item = (await entries()).find((e) => e.id === id);
    const c = item?.entry;
    if (!item || !c || jobs.has(id)) return;
    if (
      item.external ||
      jobs.has(id) ||
      (await stat(item.path).catch(() => false))
    )
      return;
    if (jobs.has(id)) return;
    const job = new AbortController();
    jobs.set(id, job);
    issues.delete(id);
    const path = item.path + ".part";
    try {
      await mkdir(dir, { recursive: true });
      const offset = restart
        ? 0
        : ((await stat(path).catch(() => null))?.size ?? 0);
      if (offset > c.size || (offset && !(await header(path))))
        throw Error("invalid");
      if (offset === c.prefixBytes && (await checksum(path)) !== c.prefixSha)
        throw Error("invalid");
      const disk = await statfs(dir);
      if (disk.bavail * disk.bsize < c.size - offset) throw Error("space");
      if (offset < c.size) {
        const response = await fetch(c.url, {
          signal: job.signal,
          headers: offset ? { Range: "bytes=" + offset + "-" } : {},
        });
        if (offset && response.status === 200) {
          await response.body?.cancel();
          throw Error("restart");
        }
        if (
          !response.ok ||
          !response.body ||
          (offset
            ? response.headers.get("content-range") !==
              "bytes " + offset + "-" + (c.size - 1) + "/" + c.size
            : response.status !== 200)
        )
          throw Error("network");
        await pipeline(
          response.body as unknown as AsyncIterable<Uint8Array>,
          createWriteStream(path, { flags: offset ? "a" : "w" }),
          { signal: job.signal },
        );
      }
      if ((await checksum(path)) !== c.sha) throw Error("invalid");
      if (!official.includes(c) && !(await probe(path)))
        throw Error("incompatible");
      job.signal.throwIfAborted();
      await rename(path, item.path);
    } catch (e) {
      if (!job.signal.aborted)
        issues.set(
          id,
          (e as NodeJS.ErrnoException).code === "ENOSPC"
            ? "space"
            : e instanceof Error &&
                ["space", "restart", "invalid", "incompatible"].includes(
                  e.message,
                )
              ? e.message
              : "network",
        );
    } finally {
      job.abort();
      jobs.delete(id);
    }
  }
  return {
    resolve,
    register,
    add,
    download,
    list: async () => Promise.all((await entries()).map(inspect)),
    pause: (id: string) => jobs.get(id)?.abort(),
    async remove(id: string) {
      if (jobs.has(id) || ["builtin", "env"].includes(id)) return;
      const data = await imports();
      if (Object.hasOwn(data, id)) {
        delete data[id];
        await save(manifest, data);
      } else {
        const entry = (await known()).find((c) => c.id === id);
        if (!entry) return;
        for (const suffix of ["", ".part"])
          await unlink(join(dir, entry.file + suffix)).catch((e) => {
            if (e.code !== "ENOENT") throw e;
          });
        const files = await added();
        if (files.some((f) => f.sha === id))
          await save(
            downloads,
            files.filter((f) => f.sha !== id),
          );
      }
      issues.delete(id);
    },
  };
}
