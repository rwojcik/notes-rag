import { it, expect, vi } from "vitest";
import { modelDirectory, models } from "./store";
import { mkdtemp, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
it("shares downloads across app builds and skips partial models offline", async () => {
  const root = await mkdtemp(join(tmpdir(), "models-"));
  try {
    const dir = await modelDirectory(root, root, false);
    expect(await modelDirectory("/packaged", root, true)).toBe(dir);
    const id = "Qwen3-8B-Q4_K_M",
      part = join(dir, id + ".gguf.part");
    const data = Buffer.alloc(32);
    data.write("GGUF");
    data[4] = 3;
    data[8] = 1;
    data[16] = 1;
    await writeFile(part, data);
    const app = models(root, dir);
    const offline = vi.fn(async () => new Response("ignored"));
    vi.stubGlobal("fetch", offline);
    await expect(app.resolve(id)).rejects.toThrow();
    expect(offline).not.toHaveBeenCalled();
    await app.download(id);
    expect(offline).toHaveBeenCalledWith(
      expect.stringContaining(id),
      expect.objectContaining({ headers: { Range: "bytes=32-" } }),
    );
    expect((await app.list()).find((m) => m.id === id)?.issue).toBe("restart");
    expect(await readFile(part)).toEqual(data);
    const file = join(root, "external.gguf");
    await writeFile(file, data);
    await app.register(file);
    const test = models(root, dir);
    const external = (await test.list()).find((m) => m.external)!;
    expect(await test.resolve(external.id)).toBe(
      await app.resolve(external.id),
    );
    expect((await readdir(dir)).filter((f) => f.endsWith(".gguf"))).toEqual([]);
    await app.remove(external.id);
    expect(await readFile(file)).toEqual(data);
  } finally {
    vi.unstubAllGlobals();
    await rm(root, { recursive: true, force: true });
  }
});
