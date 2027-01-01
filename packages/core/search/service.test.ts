import { expect, it, vi } from "vitest";
import type { Embedder, Hit, Indexed, PassageRepository, Piece } from "./ports";
import { searchService } from "./service";

type Row = { id: string; body: string; folder: string; version: string };
const row = (patch: Partial<Row> = {}): Row => ({
  id: "a",
  body: "test",
  folder: "f",
  version: "1",
  ...patch,
});
const hit: Hit = { doc: "a", pos: 0, version: "1", content: "test" };
function setup(
  docs: Row[],
  { byWords = async () => [hit], ...patch } = {} as Partial<PassageRepository>,
  model: Partial<Embedder> = {},
) {
  const store = new Map<string, Indexed & { pieces: Piece[] }>();
  const repository: PassageRepository = {
    indexed: async () => [...store.values()],
    replace: vi.fn(async (entry, pieces) => {
      store.set(entry.id, { ...entry, pieces });
    }),
    move: vi.fn(async (id: string, folder: string) => {
      store.get(id)!.folder = folder;
    }),
    remove: vi.fn(async (ids: string[]) =>
      ids.forEach((id) => store.delete(id)),
    ),
    parts: async (ids) =>
      ids.flatMap((id) => {
        const entry = store.get(id);
        return entry
          ? {
              id,
              version: entry.version,
              parts: entry.pieces.map((p) => ({
                start: p.start,
                end: p.start + p.text.length,
              })),
            }
          : [];
      }),
    counts: async () => ({ documents: store.size, total: 0, done: 0 }),
    withoutVector: async () => [],
    saveVector: async () => true,
    clearVectors: async () => {},
    byWords,
    byVector: async () => [],
    ...patch,
  };
  const embedder: Embedder = {
    embed: async () => [1],
    count: async (texts) => texts.map(() => 1),
    close: vi.fn(),
    ...model,
  };
  const notify = vi.fn();
  const search = searchService({
    notes: {
      documents: async () => docs,
      bodies: async (ids) => docs.filter((d) => ids.includes(d.id)),
      browse: async (q, folder, ids) =>
        docs.filter(
          (d) =>
            (!folder || d.folder === folder) &&
            (ids ? ids.includes(d.id) : d.body.includes(q)),
        ),
    },
    repository,
    embedder,
    notify,
  });
  return { search, repository, store, notify };
}

it("leaves out hits from an older version of a note", async () => {
  const docs = [row({ version: "2" }), row({ id: "b" })];
  const { search } = setup(docs, {
    byWords: async () => [hit, { ...hit, doc: "b" }],
  });
  expect(await search.sources("test", {})).toMatchObject([{ doc: "b" }]);
  docs[1].version = "2";
  await expect(search.sources("test", {})).rejects.toThrow("Source changed");
  docs[0].version = "1";
  expect(await search.sources("test", {})).toMatchObject([
    { doc: "a", body: "test", folder: "f" },
  ]);
  await expect(search.sources("test", { folder: "x" })).rejects.toThrow();
});
it("splits only notes with new content", async () => {
  const docs = [row(), row({ id: "b" })];
  const { search, repository, store } = setup(docs);
  await search.index();
  expect(repository.replace).toHaveBeenCalledTimes(2);
  docs[0] = row({ folder: "g" });
  docs[1] = row({ id: "b", version: "2", body: "Pies" });
  await search.index();
  expect(repository.move).toHaveBeenCalledExactlyOnceWith("a", "g");
  expect(repository.replace).toHaveBeenCalledTimes(3);
  expect(store.get("b")).toMatchObject({
    version: "2",
    chunking: "tokens-400-60",
    pieces: [{ start: 0, text: "Pies" }],
  });
  docs.pop();
  await search.index();
  expect([...store.keys()]).toEqual(["a"]);
});
it("indexes a change that arrives during indexing", async () => {
  const docs = [row()];
  let release = () => {};
  const started = new Promise<void>((resolve) => {
    release = resolve;
  });
  const count = vi.fn(async (texts: string[]) => {
    await started;
    return texts.map(() => 1);
  });
  const { search, store } = setup(docs, {}, { count });
  const first = search.index();
  await vi.waitFor(() => expect(count).toHaveBeenCalled());
  docs[0] = row({ version: "2", body: "Pies" });
  void search.index();
  release();
  await first;
  expect(store.get("a")).toMatchObject({
    version: "2",
    pieces: [{ text: "Pies" }],
  });
  expect(search.ready()).toBe(true);
});
it("prepares text search when the tokenizer is unavailable", async () => {
  const count = vi.fn<Embedder["count"]>(async () => {
    throw Error("BGE-M3 unavailable");
  });
  const { search, repository, store } = setup(
    [row(), row({ id: "b" })],
    {},
    { count },
  );
  await search.index();
  expect(count).toHaveBeenCalledTimes(1);
  expect(search.ready()).toBe(false);
  expect(store.get("b")).toMatchObject({
    chunking: "estimate",
    pieces: [{ start: 0, text: "test" }],
  });
  await search.index();
  expect(repository.replace).toHaveBeenCalledTimes(2);
  count.mockImplementation(async (texts) => texts.map(() => 1));
  await search.index();
  expect(store.get("b")?.chunking).toBe("tokens-400-60");
  expect(search.ready()).toBe(true);
});
it("finds a new note before it is indexed", async () => {
  const docs = [row()];
  const { search } = setup(docs, {
    byWords: async (q) => (q === "test" ? [hit] : []),
  });
  expect(await search.find("test")).toMatchObject([
    { id: "a", match: 0, parts: [] },
  ]);
  await search.index();
  docs.push(row({ id: "b", body: "Pies" }));
  const [found] = await search.find("Pies");
  expect(found).toMatchObject({ id: "b", parts: [] });
  expect(found.match).toBeUndefined();
});
it("describes the matched part of a current note", async () => {
  const docs = [row()];
  const { search } = setup(docs);
  await search.index();
  expect(await search.find("test", "", "text")).toMatchObject([
    { id: "a", match: 0, lexical: true, parts: [{ start: 0, end: 4 }] },
  ]);
  docs[0] = row({ version: "2", body: "test 2" });
  const [changed] = await search.find("test", "", "text");
  expect(changed).toMatchObject({ body: "test 2", parts: [] });
  expect(changed.match).toBeUndefined();
});
it("falls back to literal search when the model fails", async () => {
  const { search, notify } = setup(
    [row()],
    {},
    {
      embed: async () => {
        throw Error("BGE-M3 unavailable");
      },
    },
  );
  await search.index();
  expect(await search.find("test")).toMatchObject([{ id: "a" }]);
  expect(notify).toHaveBeenLastCalledWith("offline", expect.anything());
});
