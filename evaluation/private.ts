import { homedir } from "node:os";
import { join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";

export const home = join(
  homedir(),
  "Library/Application Support/Notes RAG/evaluation",
);
export type Expected = {
  doc: string;
  hash: string;
  start: number;
  end: number;
};
export type Case = {
  q: string;
  kind: "pl" | "en" | "cross" | "multi" | "refusal";
  long: boolean;
  expected: Expected[];
};
export async function load<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(join(home, name), "utf8"));
}
export async function store(name: string, data: unknown) {
  await mkdir(home, { recursive: true, mode: 0o700 });
  await writeFile(
    join(home, name),
    typeof data === "string" ? data : JSON.stringify(data, null, 2),
    { mode: 0o600 },
  );
}
