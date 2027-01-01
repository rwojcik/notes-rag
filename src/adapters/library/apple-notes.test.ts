import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { appleNotes } from "./apple-notes";

function field(key: number, data: Buffer) {
  const size = [];
  let n = data.length;
  while (n > 127) {
    size.push((n & 127) | 128);
    n >>= 7;
  }
  return Buffer.concat([Buffer.from([(key << 3) | 2, ...size, n]), data]);
}
const encode = (text: string) =>
  gzipSync(field(2, field(3, field(2, Buffer.from(text)))));
let home: string, db: DatabaseSync;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "notes-"));
  const dir = join(home, "Library/Group Containers/group.com.apple.notes");
  await mkdir(dir, { recursive: true });
  db = new DatabaseSync(join(dir, "NoteStore.sqlite"));
  db.exec(`create table z_primarykey(z_ent int,z_name text);
insert into z_primarykey values(1,'ICFolder');
create table ziccloudsyncingobject(z_pk integer primary key,z_ent int,zidentifier text,zparent int,ztitle2 text,zname text,zaccount8 int,zfoldertype int,zmarkedfordeletion int,zfolder int,zispasswordprotected int,zcreationdate3 real,zmodificationdate1 real);
create table zicnotedata(znote int,zdata blob);
insert into ziccloudsyncingobject(z_pk,z_ent,zname) values(1,9,'iCloud');
insert into ziccloudsyncingobject(z_pk,z_ent,zidentifier,ztitle2,zaccount8,zfoldertype) values(2,1,'f1','Dom',1,0),(3,1,'f2','Praca',1,0);`);
  for (const [pk, text] of [
    [10, "Pierwsza"],
    [11, "Druga " + "ą".repeat(300)],
  ] as const) {
    db.prepare(
      "insert into ziccloudsyncingobject(z_pk,z_ent,zidentifier,zfolder,zmodificationdate1) values(?,2,?,2,5)",
    ).run(pk, "n" + pk);
    db.prepare("insert into zicnotedata values(?,?)").run(pk, encode(text));
  }
});
afterEach(async () => {
  db.close();
  await rm(home, { recursive: true });
});
it("decodes only notes with new content", async () => {
  const measured = vi.fn();
  const source = appleNotes(
    process.cwd(),
    { ...process.env, HOME: home },
    measured,
  );
  const known: Record<string, string> = {};
  async function sync(folders = ["f1"]) {
    const { notes } = await source.read(folders, known);
    for (const n of notes) known[n.id] = n.fingerprint!;
    return notes;
  }
  expect((await sync()).map((n) => n.body)).toEqual([
    "Pierwsza",
    "Druga " + "ą".repeat(300),
  ]);
  expect((await sync()).map((n) => n.body)).toEqual([null, null]);

  const change = db.prepare("update zicnotedata set zdata=? where znote=?");
  change.run(encode("Nowa"), 10);
  expect((await sync()).map((n) => n.body)).toEqual(["Nowa", null]);
  change.run(encode("A"), 10);
  change.run(encode("B"), 11);
  expect((await sync()).map((n) => n.body)).toEqual(["A", "B"]);

  db.exec("update ziccloudsyncingobject set zfolder=3 where z_pk=10");
  expect((await sync()).map((n) => n.id)).toEqual(["n11"]);
  expect(await sync(["f1", "f2"])).toMatchObject([
    { id: "n11", body: null },
    { id: "n10", folder: "f2", body: null },
  ]);
  db.exec(
    "update ziccloudsyncingobject set zispasswordprotected=1 where z_pk=10; update ziccloudsyncingobject set zmarkedfordeletion=1 where z_pk=11",
  );
  expect(await sync(["f1", "f2"])).toEqual([]);
  expect(measured.mock.calls.map(([n]) => n)).toEqual([2, 0, 1, 2, 0, 0, 0]);
});
it("reports a missing Notes database", async () => {
  const source = appleNotes(process.cwd(), {
    ...process.env,
    HOME: join(home, "nowhere"),
  });
  await expect(source.read([], {})).rejects.toThrow("notesMissing");
});
