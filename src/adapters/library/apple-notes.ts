import { execFile } from "node:child_process";
import { join } from "node:path";
import type { NoteSource, Snapshot } from "../../../packages/core/library";
import { readerIssue } from "./issues";

export function appleNotes(
  root: string,
  env = process.env,
  measured?: (decoded: number) => void,
): NoteSource {
  return {
    read: (ids, known) =>
      new Promise<Snapshot>((resolve, reject) => {
        const child = execFile(
          "/usr/bin/python3",
          [join(root, "scripts/read.py"), ...ids],
          { maxBuffer: 512 * 1024 * 1024, env },
          (error, out, stderr) => {
            if (error) return reject(Error(readerIssue(error.code, stderr)));
            try {
              const data: Snapshot = JSON.parse(out);
              measured?.(data.notes.filter((n) => n.body !== null).length);
              resolve(data);
            } catch {
              reject(Error("decode"));
            }
          },
        );
        child.stdin?.on("error", () => undefined);
        child.stdin?.end(JSON.stringify(known));
      }),
  };
}
