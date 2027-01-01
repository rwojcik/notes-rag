import type { Indexed, Revision } from "./ports";

export function plan(docs: Revision[], indexed: Indexed[], chunking: string) {
  const known = new Map(indexed.map((d) => [d.id, d]));
  const present = new Set(docs.map((d) => d.id));
  const same = docs.filter((d) => known.get(d.id)?.version === d.version);
  const searchable = new Set(same.map((d) => d.id));
  return {
    removed: indexed.filter((d) => !present.has(d.id)).map((d) => d.id),
    moved: same.filter((d) => known.get(d.id)?.folder !== d.folder),
    outdated: docs
      .filter(
        (d) => !searchable.has(d.id) || known.get(d.id)?.chunking !== chunking,
      )
      .map((d) => d.id),
    searchable,
  };
}
