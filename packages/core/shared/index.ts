export type Scope = { folder?: string; document?: string };
export function sentences(text: string) {
  return Array.from(
    new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text),
    (s) => s.segment,
  );
}
