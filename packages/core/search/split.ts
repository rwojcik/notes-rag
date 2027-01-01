import { sentences } from "../shared";
import type { Count, Piece, Splitter } from "./ports";

export const limits = { tokens: 400, overlap: 60 };

export const estimate: Count = async (texts) =>
  texts.map((t) => Math.ceil(t.length / 2.5));

export function fixed(body: string): Piece[] {
  return Array.from(body.matchAll(/[\s\S]{1,1400}/gu), (m) => ({
    start: m.index,
    text: m[0],
  }));
}
function halves(text: string) {
  const middle = Math.floor(text.length / 2);
  const space = text.lastIndexOf(" ", middle);
  let at = space > text.length / 4 ? space + 1 : middle;
  if (/[\uDC00-\uDFFF]/.test(text[at])) at--;
  return [text.slice(0, at), text.slice(at)];
}
type Unit = { text: string; tokens: number };
async function divide(
  texts: string[],
  count: Count,
  max: number,
): Promise<Unit[]> {
  if (!texts.length) return [];
  const sizes = await count(texts);
  const units: Unit[] = [];
  for (const [i, text] of texts.entries()) {
    if (sizes[i] <= max || text.length < 4)
      units.push({ text, tokens: sizes[i] });
    else units.push(...(await divide(halves(text), count, max)));
  }
  return units;
}
export async function split(
  body: string,
  count: Count,
  { tokens: max, overlap } = limits,
): Promise<Piece[]> {
  const paragraphs = body.match(/[^\n]*\n+|[^\n]+$/g) ?? [];
  const sizes = paragraphs.length ? await count(paragraphs) : [];
  const pieces: Piece[] = [];
  let units: Unit[] = [],
    total = 0,
    fresh = 0,
    end = 0;
  function flush() {
    if (!fresh) return;
    const text = units.map((u) => u.text).join("");
    if (text.trim()) pieces.push({ start: end - text.length, text });
    fresh = 0;
  }
  function keep(room: number) {
    const tail: Unit[] = [];
    let size = 0;
    for (const unit of units.slice().reverse()) {
      if (size + unit.tokens > Math.min(overlap, room)) break;
      tail.unshift(unit);
      size += unit.tokens;
    }
    units = tail;
    total = size;
  }
  for (const [i, paragraph] of paragraphs.entries()) {
    const parts = await divide(sentences(paragraph), count, max);
    if (sizes[i] <= max && total + sizes[i] > max) {
      flush();
      keep(max - sizes[i]);
    }
    for (const unit of parts) {
      if (total + unit.tokens > max) {
        flush();
        keep(max - unit.tokens);
      }
      units.push(unit);
      total += unit.tokens;
      end += unit.text.length;
      fresh++;
    }
  }
  flush();
  return pieces;
}
export const byTokens: Splitter = { id: "tokens-400-60", split };
