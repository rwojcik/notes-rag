import type { Hit } from "../packages/core/search";

export type Range = { doc: string; start: number; end: number };
export function covers(hits: Hit[], { doc, start, end }: Range) {
  let first = 0,
    at = start;
  const parts = hits
    .map((h, i) => ({ ...h, rank: i + 1, end: h.pos + h.content.length }))
    .filter((h) => h.doc === doc && h.pos < end && h.end > start)
    .sort((a, b) => a.pos - b.pos);
  for (const p of parts) {
    if (p.pos > at) break;
    if (p.end > at) {
      at = p.end;
      first = Math.max(first, p.rank);
    }
    if (at >= end) return first;
  }
  return 0;
}
export function score(hits: Hit[], expected: Range[]) {
  const ranks = expected.map((e) => {
    const whole = hits.findIndex(
      (h) =>
        h.doc === e.doc &&
        h.pos <= e.start &&
        h.pos + h.content.length >= e.end,
    );
    return whole >= 0 ? whole + 1 : 0;
  });
  const joined = expected.map((e) => covers(hits, e));
  const first = Math.min(...ranks.filter(Boolean));
  return {
    ranks,
    joined,
    hit1: +(first === 1),
    hit5: +isFinite(first),
    recall5: ranks.filter(Boolean).length / (ranks.length || 1),
    rr: isFinite(first) ? 1 / first : 0,
  };
}
export function summarize(
  rows: { expected: Range[]; hits: Hit[]; ms: number }[],
) {
  const valid = rows
    .filter((r) => r.expected.length)
    .map((r) => ({ ...score(r.hits, r.expected), ms: r.ms }));
  const mean = (key: "hit1" | "hit5" | "recall5" | "rr" | "ms") =>
    Number(
      (valid.reduce((s, r) => s + r[key], 0) / (valid.length || 1)).toFixed(3),
    );
  return {
    questions: valid.length,
    hit1: mean("hit1"),
    hit5: mean("hit5"),
    recall5: mean("recall5"),
    mrr: mean("rr"),
    ms: mean("ms"),
    joined: valid.filter((r) => r.joined.every(Boolean)).length,
  };
}
