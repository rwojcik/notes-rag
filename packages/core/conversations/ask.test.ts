import { it, expect, vi } from "vitest";
import { askQuestion, relevant, verify } from "./ask";
const source = {
  doc: "a",
  folder: "f",
  version: "1",
  content: "Kopia o 2.",
  body: "A\nKopia o 2. Marta",
  pos: 2,
};
const claim = { id: 1, quote: "Kopia o 2.", statement: "O drugiej." };
it("rejects foreign, blank, invented and out-of-range evidence", () => {
  for (const patch of [
    { id: 2 },
    { quote: " " },
    { quote: "Jutro" },
    { quote: "Marta" },
  ])
    expect(verify({ ...claim, ...patch }, [source])).toBeNull();
  expect(verify(claim, [{ ...source, pos: 1 }])).toBeNull();
  expect(verify(claim, [source])?.pos).toBe(2);
});
it("rejects the whole response after one correction", async () => {
  const generate = vi.fn(async () => [claim, { ...claim, id: 2 }]);
  expect(
    await askQuestion(
      "?",
      async () => [source],
      generate,
      new AbortController().signal,
    ),
  ).toEqual({ status: "invalid" });
  expect(generate).toHaveBeenCalledTimes(2);
});
it("stops before generation when cancelled", async () => {
  const generate = vi.fn();
  await expect(
    askQuestion("?", async () => [source], generate, AbortSignal.abort()),
  ).rejects.toThrow();
  expect(generate).not.toHaveBeenCalled();
});

it("drops weak sources and refuses when even the best one is weak", () => {
  const rows = [0.44, undefined, 0.5, 0.3].map((similarity) => ({
    ...source,
    similarity,
  }));
  expect(relevant(rows).map((r) => r.similarity)).toEqual([
    0.44,
    undefined,
    0.5,
  ]);
  expect(relevant([rows[0], rows[1]])).toEqual([]);
  expect(relevant([rows[1]])).toEqual([rows[1]]);
});
