import { expect, it, vi } from "vitest";
import { exact, generative, options } from "./answer";
import { askQuestion, locate } from "./ask";

const source = (doc: string, content: string) => ({
  doc,
  content,
  body: content,
  pos: 0,
  version: "1",
  folder: "f",
  similarity: 0.9,
});
const llm = (...values: unknown[]) => {
  const run = vi.fn();
  for (const v of values) run.mockResolvedValueOnce(v);
  return { run, close: vi.fn() };
};
const ask = (generate: ReturnType<typeof exact>, ...texts: string[]) =>
  askQuestion(
    "Kiedy?",
    async () => texts.map((t, i) => source(String(i), t)),
    generate,
    new AbortController().signal,
  );

it("respects a refusal when the source has one option", async () => {
  expect(options("Tytuł\nJedno zdanie.")).toEqual(["Jedno zdanie."]);
  const model = llm({ answer: 0, excerpt: "Jedno zdanie." });
  expect(await ask(exact(model), "Tytuł\nJedno zdanie.")).toEqual({
    status: "empty",
  });
});
it("reports no data when the model rejects every source", async () => {
  const model = llm({ answer: 0, excerpt: "" }, { answer: 0, excerpt: "" });
  expect(await ask(exact(model), "Raz. Dwa.", "Trzy.")).toEqual({
    status: "empty",
  });
  expect(model.run).toHaveBeenCalledTimes(2);
});
it("shows only the source accepted by the model", async () => {
  const model = llm(
    { answer: 0, excerpt: "Raz" },
    { answer: 1, excerpt: "piątek" },
  );
  expect(await ask(exact(model), "Raz.", "W piątek.")).toMatchObject({
    status: "ok",
    claims: [{ doc: "1", quote: "W piątek.", statement: "piątek" }],
  });
});
it("passes all sources together and combines two notes", async () => {
  const model = llm({
    claims: [
      { sentence: 1, statement: "Jedziemy o 8:15." },
      { sentence: 2, statement: "Klucze są w Mewie." },
    ],
  });
  const answer = await ask(
    generative(model),
    "Pociąg o 8:15.",
    "Nocleg\nBlisko dworca. Klucze w Mewie.",
  );
  expect(model.run).toHaveBeenCalledTimes(1);
  expect(model.run.mock.calls[0][0].prompt).toContain(
    "Source: Nocleg\n2. Blisko dworca. Klucze w Mewie.",
  );
  expect(answer).toMatchObject({
    status: "ok",
    claims: [
      { doc: "0", quote: "Pociąg o 8:15." },
      { doc: "1", quote: "Blisko dworca. Klucze w Mewie.", pos: 7 },
    ],
  });
});
it("rejects a generated answer with one invented source", async () => {
  const bad = {
    claims: [
      { sentence: 1, statement: "Raz." },
      { sentence: 9, statement: "Dwa." },
    ],
  };
  expect(await ask(generative(llm(bad, bad)), "Raz.")).toEqual({
    status: "invalid",
  });
});
it("treats special characters in quotes literally", () => {
  expect(locate("Cena (netto)\n5 zł", "Cena (netto) 5 zł")?.start).toBe(0);
  expect(locate("Cena netto", "Cena .*")).toBeNull();
});
