import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { download } from "./models.mjs";

const content = "0123456789";
const sha = createHash("sha256").update(content).digest("hex");
let dir = "",
  server: Server,
  ranges: (string | undefined)[] = [];
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "notes-models-"));
  ranges = [];
  server = createServer((request, response) => {
    const { range } = request.headers;
    ranges.push(range);
    const start = Number(range?.match(/\d+/)?.[0] ?? 0);
    response.writeHead(range ? 206 : 200).end(content.slice(start));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterEach(async () => {
  server.close();
  await rm(dir, { recursive: true });
});
const file = (hash = sha) => ({
  path: join(dir, "runtime/model.gguf"),
  url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/model`,
  sha: hash,
});
it("downloads a model once", async () => {
  expect(await download(file())).toBe("downloaded");
  expect(await readFile(file().path, "utf8")).toBe(content);
  expect(await download(file())).toBe("ready");
  expect(ranges).toEqual([undefined]);
});
it("continues an interrupted download", async () => {
  const target = { ...file(), path: join(dir, "model.gguf") };
  await writeFile(target.path + ".part", content.slice(0, 4));
  expect(await download(target)).toBe("downloaded");
  expect(ranges).toEqual(["bytes=4-"]);
  expect(await readFile(target.path, "utf8")).toBe(content);
});
it("never keeps or replaces a file with a wrong checksum", async () => {
  await expect(download(file("other"))).rejects.toThrow("damaged");
  expect(await readdir(join(dir, "runtime"))).toEqual([]);
  const own = { ...file(), path: join(dir, "own.gguf") };
  await writeFile(own.path, "mine");
  await expect(download(own)).rejects.toThrow("different checksum");
  expect(await readFile(own.path, "utf8")).toBe("mine");
});
