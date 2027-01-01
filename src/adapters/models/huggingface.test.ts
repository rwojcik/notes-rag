import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { modelService } from "../../../packages/core/models";
import { huggingFace } from "./huggingface";
import { models } from "./store";

afterEach(() => vi.unstubAllGlobals());
const data = Buffer.alloc(64);
data.write("GGUF");
data[4] = 3;
data[8] = 1;
data[16] = 1;
const sha = createHash("sha256").update(data).digest("hex");
const revision = "a".repeat(40);
function network() {
  return vi.fn(async (url: string | URL) => {
    const path = String(url);
    if (path.includes("/tree/"))
      return Response.json([
        { path: "README.md" },
        { path: "q/tiny-Q4.gguf", lfs: { oid: sha, size: 64 } },
        { path: "big-00001-of-00002.gguf", lfs: { oid: sha, size: 1 } },
        { path: "mmproj-tiny.gguf", lfs: { oid: sha, size: 1 } },
      ]);
    if (path.includes("/resolve/")) return new Response(data);
    if (path.includes("?expand")) return Response.json({ sha: revision });
    const gguf = { architecture: "llama", chat_template: "x" };
    return Response.json([
      { id: "org/tiny", downloads: 5, tags: ["license:mit"], gguf },
      { id: "org/embedding", gguf: { architecture: "bert" } },
      { id: "org/raw", gguf: { architecture: "llama" } },
    ]);
  });
}
async function finished(store: ReturnType<typeof models>) {
  await vi.waitFor(async () => {
    const m = (await store.list()).find((m) => m.id === sha);
    expect(["loading", "checking"]).not.toContain(m?.state);
  });
  return (await store.list()).find((m) => m.id === sha);
}
it("lists only chat models that the engine supports", async () => {
  vi.stubGlobal("fetch", network());
  expect(await huggingFace.search("tiny")).toEqual([
    {
      repo: "org/tiny",
      downloads: 5,
      gated: false,
      architecture: "llama",
      license: "mit",
    },
  ]);
  expect(await huggingFace.files("org/tiny")).toEqual([
    { repo: "org/tiny", file: "q/tiny-Q4.gguf", size: 64, sha, revision },
  ]);
  await expect(huggingFace.files("../x")).rejects.toThrow("invalid");
});
it("reuses a downloaded model after a restart", async () => {
  const root = await mkdtemp(join(tmpdir(), "hf-"));
  try {
    const fetch = network();
    vi.stubGlobal("fetch", fetch);
    const probe = vi.fn(async () => true);
    const store = models(root, root, probe);
    const service = modelService({
      store,
      catalog: huggingFace,
      pick: async () => undefined,
      busy: () => false,
    });
    await service.add("org/tiny", "q/tiny-Q4.gguf");
    expect(await finished(store)).toMatchObject({
      state: "ready",
      name: "tiny-Q4",
      repo: "org/tiny",
    });
    expect(probe).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      `https://huggingface.co/org/tiny/resolve/${revision}/q/tiny-Q4.gguf`,
      expect.anything(),
    );
    const calls = fetch.mock.calls.length;
    const restarted = models(root, root, probe);
    expect(await readFile(await restarted.resolve(sha))).toEqual(data);
    await restarted.download(sha);
    expect(fetch).toHaveBeenCalledTimes(calls);
    await restarted.remove(sha);
    expect((await restarted.list()).some((m) => m.id === sha)).toBe(false);
    expect(await readdir(root)).toEqual(["downloads.json"]);
  } finally {
    await rm(root, { recursive: true });
  }
});
it("does not activate a model that the engine rejects", async () => {
  const root = await mkdtemp(join(tmpdir(), "hf-"));
  try {
    vi.stubGlobal("fetch", network());
    const store = models(root, root, async () => false);
    const [file] = await huggingFace.files("org/tiny");
    await store.download(await store.add(file));
    expect(await finished(store)).toMatchObject({
      state: "paused",
      issue: "incompatible",
    });
    await expect(store.resolve(sha)).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true });
  }
});
