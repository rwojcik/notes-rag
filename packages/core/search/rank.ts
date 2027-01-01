import type { Hit } from "./ports";

export type Mode = "text" | "vector" | "hybrid";
export type Stats = {
  documents: number;
  total: number;
  done: number;
  seconds: number;
  eta?: number;
};
export function fuse(...lists: Hit[][]) {
  const ranks = new Map<string, { hit: Hit; score: number }>();
  for (const list of lists)
    list.forEach((hit, i) => {
      const key = JSON.stringify([hit.doc, hit.pos, hit.version]);
      const entry = ranks.get(key) ?? { hit, score: 0 };
      entry.hit = { ...entry.hit, ...hit };
      entry.score += 1 / (61 + i);
      ranks.set(key, entry);
    });
  return [...ranks.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.hit);
}
const common =
  /^(i|w|z|a|o|do|na|co|jak|kto|czy|gdzie|kiedy|ile|the|of|a|and|to|is|who|what|when|does|on|for|we|which|how)$/i;
export function terms(q: string) {
  return (
    q
      .split(/\s+/)
      .filter((w) => !common.test(w))
      .join(" ") || q
  );
}
