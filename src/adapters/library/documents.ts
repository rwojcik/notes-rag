import type {
  Body,
  Doc,
  DocumentInfo,
  DocumentRepository,
  State,
} from "../../../packages/core/library";
import { connection, type Connect } from "../connection";

export const documentTables = `
CREATE TABLE IF NOT EXISTS library(singleton boolean primary key check(singleton), selected text[] not null,updated timestamptz);
INSERT INTO library VALUES(true,'{}',null) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS documents(id text primary key,folder text not null,body text not null,version bigint default 1);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS created_at timestamptz, ADD COLUMN IF NOT EXISTS modified_at timestamptz, ADD COLUMN IF NOT EXISTS fingerprint text;`;

export function documents(connect: Connect): DocumentRepository {
  const db = connection(connect);
  return {
    state: async () =>
      (await db.rows<State>("select selected,updated::text from library"))[0],
    fingerprints: async () =>
      Object.fromEntries(
        (
          await db.rows<{ id: string; fingerprint: string }>(
            "select id,fingerprint from documents where fingerprint is not null",
          )
        ).map((r) => [r.id, r.fingerprint]),
      ),
    save: (data, ids) =>
      db.transaction(async (c) => {
        for (const n of data.notes) {
          if (n.body === null) {
            const known = await c.query(
              "update documents set folder=$2,created_at=$3,modified_at=$4 where id=$1 and fingerprint=$5",
              [n.id, n.folder, n.createdAt, n.modifiedAt, n.fingerprint],
            );
            if (!known.rowCount) throw Error("Unknown note content");
            continue;
          }
          await c.query(
            "insert into documents(id,folder,body,created_at,modified_at,fingerprint) values($1,$2,$3,$4,$5,$6) on conflict(id) do update set created_at=$4,modified_at=$5,folder=$2,body=$3,fingerprint=$6,version=documents.version+(documents.body<>$3)::int",
            [
              n.id,
              n.folder,
              n.body,
              n.createdAt,
              n.modifiedAt,
              n.fingerprint ?? null,
            ],
          );
        }
        await c.query("delete from documents where not(id=any($1::text[]))", [
          data.notes.map((n) => n.id),
        ]);
        await c.query("update library set selected=$1,updated=now()", [ids]);
      }),
    documents: () =>
      db.rows<DocumentInfo>(
        "select id,folder,version::text,split_part(body,chr(10),1) title from documents order by title",
      ),
    bodies: (ids) =>
      db.rows<Body>(
        "select id,body,folder,version::text from documents where id=any($1::text[])",
        [ids],
      ),
    browse: (q, folder, ids) =>
      db.rows<Doc>(
        `select version::text,id,folder,body,created_at as "createdAt",modified_at as "modifiedAt",split_part(body,chr(10),1) title,position('￼' in body)>0 partial
from documents where ($2='' or folder=$2) and ($3::text[] is null or id=any($3))
and not exists(select from regexp_split_to_table(trim($1),'\\s+') word where strpos(lower(body),lower(word))=0)
order by array_position($3,id),lower(split_part(body,chr(10),1)),id`,
        [q, folder, ids],
      ),
  };
}
