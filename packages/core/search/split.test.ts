import { expect, it } from "vitest";
import type { Count } from "./ports";
import { split } from "./split";

const words: Count = async (texts) =>
  texts.map((t) => t.split(/\s+/).filter(Boolean).length);
const sentence = (i: number) =>
  "Zdanie numer " + i + " opisuje osobny szczegół podróży. ";

it("keeps a boundary sentence whole and selectable in the source", async () => {
  const body =
    "Podróż\n" + Array.from({ length: 60 }, (_, i) => sentence(i)).join("");
  const parts = await split(body, words, { tokens: 50, overlap: 14 });
  expect(parts.length).toBeGreaterThan(5);
  for (let i = 0; i < 60; i++) {
    const text = sentence(i).trim();
    const hit = parts.find((p) => p.text.includes(text));
    expect(hit).toBeDefined();
  }
  for (const [i, p] of parts.entries()) {
    expect(body.slice(p.start, p.start + p.text.length)).toBe(p.text);
    expect((await words([p.text]))[0]).toBeLessThanOrEqual(50);
    if (i)
      expect(p.start).toBeLessThan(
        parts[i - 1].start + parts[i - 1].text.length,
      );
  }
});
it("does not break a paragraph that fits in the limit", async () => {
  const paragraphs = Array.from(
    { length: 6 },
    (_, i) => sentence(i) + sentence(i + 10) + sentence(i + 20) + "\n\n",
  );
  const parts = await split(paragraphs.join(""), words, {
    tokens: 50,
    overlap: 8,
  });
  for (const p of paragraphs)
    expect(parts.some((x) => x.text.includes(p))).toBe(true);
});
it("splits text without spaces and keeps Unicode", async () => {
  const body = "🌙".repeat(301);
  const parts = await split(body, async (t) => t.map((x) => x.length), {
    tokens: 40,
    overlap: 0,
  });
  expect(parts.map((p) => p.text).join("")).toBe(body);
  expect(parts.every((p) => p.text.isWellFormed())).toBe(true);
});
it("handles empty notes", async () => {
  expect(await split("", words)).toEqual([]);
  expect(await split("\n\n", words)).toEqual([]);
});
