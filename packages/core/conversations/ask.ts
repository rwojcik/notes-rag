import type { Source } from "./ports";

export type Claim = { id: number; statement: string; quote: string };
export type Generate = (
  q: string,
  context: string[],
  retry: boolean,
) => Promise<Claim[]>;
export function locate(content: string, quote: string) {
  const text = quote.trim();
  if (!text) return null;
  const at = content.indexOf(text);
  if (at >= 0) return { start: at, text };
  const pattern = text
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  const match = new RegExp(pattern, "u").exec(content);
  return match && { start: match.index, text: match[0] };
}
export function verify(c: Claim, sources: Source[]) {
  const h = sources[c.id - 1];
  if (
    !Number.isInteger(c.id) ||
    !h ||
    !c.statement.trim() ||
    h.pos < 0 ||
    h.body.slice(h.pos, h.pos + h.content.length) !== h.content
  )
    return null;
  const found = locate(h.content, c.quote);
  if (!found) return null;
  return {
    statement: c.statement,
    quote: found.text,
    doc: h.doc,
    version: h.version,
    folder: h.folder,
    title: h.body.split("\n")[0],
    content: h.content,
    pos: h.pos + found.start,
  };
}
export const thresholds = { best: 0.47, each: 0.44 };
export function relevant(candidates: Source[], limits = thresholds) {
  const known = candidates.flatMap((s) => s.similarity ?? []);
  if (!known.length) return candidates;
  if (Math.max(...known) < limits.best) return [];
  return candidates.filter(
    (s) => s.similarity === undefined || s.similarity >= limits.each,
  );
}
export async function askQuestion(
  q: string,
  retrieve: () => Promise<Source[]>,
  generate: Generate,
  signal: AbortSignal,
) {
  const sources = relevant(await retrieve());
  signal.throwIfAborted();
  if (!sources.length) return { status: "empty" as const };
  for (const retry of [false, true]) {
    const claims = await generate(
      q,
      sources.map((s) => s.content),
      retry,
    );
    signal.throwIfAborted();
    if (!claims.length) return { status: "empty" as const };
    const checked = claims.map((c) => verify(c, sources));
    if (checked.every((c) => c !== null))
      return { status: "ok" as const, claims: checked };
  }
  return { status: "invalid" as const };
}
export type Answer =
  Awaited<ReturnType<typeof askQuestion>> | { status: "error" | "search" };
