import { mkdtemp, access, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { libraryService, type Snapshot } from "../packages/core/library";
import { searchService } from "../packages/core/search";
import { database, migrate } from "../src/adapters/database";
import { documents } from "../src/adapters/library/documents";
import { sampleIds, sampleNotes } from "../src/adapters/library/sample";
import { postgres } from "../src/adapters/postgres";
import { passages, passageTables } from "../src/adapters/search/passages";

const runtime = resolve("runtime/postgres");
async function folder(work: (dir: string) => Promise<void>) {
  const dir = await mkdtemp("/tmp/ragtest-");
  try {
    await work(dir);
  } finally {
    await rm(dir, { recursive: true });
  }
}
const server = (
  prepare: (db: Pool) => Promise<void>,
  work: (db: Pool) => Promise<void>,
) =>
  folder(async (dir) => {
    const { connect, stop } = postgres(runtime, dir, prepare);
    try {
      await work(await connect());
    } finally {
      await stop();
    }
  });
const note = {
  id: "a",
  folder: "f",
  body: "Test" as string | null,
  createdAt: "2025-01-01T00:00:00Z",
  modifiedAt: "2026-02-01T00:00:00Z",
  fingerprint: "1",
};
const snapshot = (patch: Partial<typeof note> = {}): Snapshot => ({
  folders: [],
  notes: [{ ...note, ...patch }],
});
const vector = Array.from({ length: 1024 }, (_, i) => +(i === 0));
const entry = { id: "a", folder: "f", version: "1", chunking: "t" };
const pieces = (...texts: string[]) =>
  texts.map((text, i) => ({ start: i * 10, text }));

describe.runIf(process.env.NOTES_TEST === "1")("database", () => {
  it("imports, updates and removes notes", { timeout: 30000 }, () =>
    folder(async (dir) => {
      const db = database(runtime, dir);
      const library = libraryService({ repository: db.documents });
      const search = searchService({
        notes: library,
        repository: db.passages,
        embedder: {
          count: async (texts) => texts.map((t) => t.length),
          embed: async () => vector,
          close() {},
        },
      });
      async function save(data: Snapshot, ids: string[]) {
        await library.save(data, ids);
        await search.index();
      }
      const find = (q: string) => search.find(q, "", "text");
      try {
        const data = snapshot({ body: "Żółw w lesie" });
        await save(data, ["f"]);
        await save(data, ["f"]);
        expect(await find("żółw")).toMatchObject([
          { match: 0, parts: [{ start: 0, end: 12 }] },
        ]);
        await db.stop();
        await expect(access(dir + "/pg17/postmaster.pid")).rejects.toThrow();
        expect(await find("żółw")).toHaveLength(1);

        data.notes[0].modifiedAt = "2026-03-01T10:00:00Z";
        await save(data, ["f"]);
        expect(await find("żółw")).toMatchObject([
          {
            version: "1",
            createdAt: new Date(note.createdAt),
            modifiedAt: new Date("2026-03-01T10:00:00Z"),
          },
        ]);
        await library.save(snapshot({ body: "Kot śpi" }), ["f"]);
        expect(await find("żółw")).toHaveLength(0);
        expect(await find("śpi kot")).toMatchObject([{ parts: [] }]);
        await search.index();
        expect(await find("kot")).toMatchObject([{ match: 0 }]);

        await save({ folders: [], notes: [] }, []);
        expect(await find("")).toHaveLength(0);
        expect(await db.passages.indexed()).toEqual([]);

        await save(await sampleNotes.read(sampleIds, {}), sampleIds);
        expect(await find("")).toHaveLength(18);
        expect(await library.browse("postgresql", "", null)).toHaveLength(3);
        await save(await sampleNotes.read(["Dom"], {}), ["Dom"]);
        expect(await find("")).toHaveLength(6);
      } finally {
        await search.close();
        await db.stop();
      }
    }),
  );
  it.each(["with", "without"])(
    "upgrades older tables %s a chunking column",
    { timeout: 30000 },
    (kind) =>
      server(
        async (db) => {
          await db.query(`CREATE EXTENSION vector;
CREATE TABLE library(singleton boolean primary key check(singleton), selected text[] not null,updated timestamptz);
INSERT INTO library VALUES(true,'{f}',now());
CREATE TABLE documents(id text primary key,folder text not null,body text not null,version bigint default 1);
CREATE TABLE chunks(doc text references documents on delete cascade,pos int, content text, primary key(doc,pos));
ALTER TABLE chunks ADD COLUMN bge_v1 vector(1024);
INSERT INTO documents VALUES('a','f','Test',3);`);
          await db.query("INSERT INTO chunks VALUES('a',0,'Test',$1)", [
            JSON.stringify(vector),
          ]);
          if (kind === "with")
            await db.query(
              "ALTER TABLE documents ADD COLUMN chunking text; UPDATE documents SET chunking='t'",
            );
          await migrate(db);
          await migrate(db);
        },
        async (db) => {
          const connect = async () => db;
          const index = passages(connect);
          const library = documents(connect);
          expect(await library.state()).toMatchObject({ selected: ["f"] });
          expect(await index.indexed()).toEqual([
            { ...entry, version: "3", chunking: kind === "with" ? "t" : "" },
          ]);
          expect((await index.counts()).done).toBe(1);
          expect(await index.byVector(vector, {})).toMatchObject([
            { doc: "a", version: "3", similarity: 1 },
          ]);
          await library.save({ folders: [], notes: [] }, []);
          expect(await index.indexed()).toHaveLength(1);
          await index.remove(["a"]);
          expect((await index.counts()).total).toBe(0);
        },
      ),
  );
  it("keeps the version when only the place changed", { timeout: 30000 }, () =>
    server(migrate, async (db) => {
      const library = documents(async () => db);
      await library.save(snapshot(), ["f"]);
      expect(await library.fingerprints()).toEqual({ a: "1" });
      await library.save(snapshot({ body: null, folder: "g" }), ["g"]);
      expect(await library.documents()).toMatchObject([
        { folder: "g", version: "1" },
      ]);
      await library.save(snapshot({ body: "Test 2", fingerprint: "2" }), ["f"]);
      expect(await library.documents()).toMatchObject([{ version: "2" }]);
      await expect(
        library.save(snapshot({ body: null }), ["f"]),
      ).rejects.toThrow("Unknown note content");
      expect(await library.documents()).toHaveLength(1);
    }),
  );
  it("searches passages without the library tables", { timeout: 30000 }, () =>
    server(
      async (db) => {
        await db.query(passageTables);
      },
      async (db) => {
        const index = passages(async () => db);
        await index.replace(entry, pieces("raz", "dwa"));
        for (const hit of await index.withoutVector(9))
          await index.saveVector(hit, vector);
        await index.replace(
          { ...entry, version: "2" },
          pieces("raz", "trzy 🌙"),
        );
        expect(await index.withoutVector(9)).toMatchObject([
          { content: "trzy 🌙", version: "2" },
        ]);
        expect(await index.parts(["a"])).toEqual([
          {
            id: "a",
            version: "2",
            parts: [
              { start: 0, end: 3 },
              { start: 10, end: 17 },
            ],
          },
        ]);
        expect(
          await index.byVector(vector, { folder: "f", document: "a" }),
        ).toMatchObject([{ content: "raz", similarity: 1 }]);
        await index.move("a", "g");
        expect(await index.byWords("raz", "raz", { folder: "f" })).toEqual([]);
        expect(await index.byWords("raz", "raz", { folder: "g" })).toHaveLength(
          1,
        );
        await index.clearVectors();
        expect((await index.counts()).done).toBe(0);
      },
    ),
  );
});
