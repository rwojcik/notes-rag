import type { Pool } from "pg";
import { documents, documentTables } from "./library/documents";
import { postgres } from "./postgres";
import { passages, passageTables } from "./search/passages";

const separateTables = `
DO $$ BEGIN
IF EXISTS(SELECT FROM pg_constraint WHERE conname='chunks_doc_fkey' AND conrelid='chunks'::regclass AND confrelid='documents'::regclass) THEN
ALTER TABLE documents ADD COLUMN IF NOT EXISTS chunking text;
INSERT INTO indexed(id,folder,version,chunking) SELECT id,folder,version,coalesce(chunking,'') FROM documents ON CONFLICT DO NOTHING;
ALTER TABLE chunks DROP CONSTRAINT chunks_doc_fkey;
ALTER TABLE chunks ADD CONSTRAINT chunks_doc_fkey FOREIGN KEY(doc) REFERENCES indexed ON DELETE CASCADE;
ALTER TABLE documents DROP COLUMN chunking;
END IF;
END $$;`;

export async function migrate(db: Pool) {
  await db.query(
    "BEGIN;" + documentTables + passageTables + separateTables + "COMMIT",
  );
}
export function database(root: string, home: string) {
  const { connect, stop } = postgres(root, home, migrate);
  return { documents: documents(connect), passages: passages(connect), stop };
}
