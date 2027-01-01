import { it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import {
  askQuestion,
  generators,
  type Answer,
} from "../packages/core/conversations";
import { libraryService, type Snapshot } from "../packages/core/library";
import {
  byTokens,
  fixed,
  searchService,
  type Hit,
  type Mode,
} from "../packages/core/search";
import { bge } from "../src/adapters/search/bge";
import { localModel } from "../src/adapters/conversations/generate";
import { modelDirectory, models } from "../src/adapters/models/store";
import { database } from "../src/adapters/database";
import { load, store, type Case } from "./private";
import { summarize } from "./score";

type Row = Case & { mode: Mode; hits: Hit[]; ms: number; answer?: Answer };
type Sets = Record<"questions" | "tuning", Row[]>;
const variants = {
  fixed: { id: "fixed", split: async (body: string) => fixed(body) },
  tokens: byTokens,
};
const modes = ["text", "vector", "hybrid"] as const;
async function measure(splitter: typeof byTokens): Promise<Sets> {
  const root = process.cwd();
  const dir = await mkdtemp("/tmp/rag-private-");
  const db = database(resolve(root, "runtime/postgres"), dir);
  const library = libraryService({ repository: db.documents });
  const search = searchService({
    notes: library,
    repository: db.passages,
    embedder: bge(root),
    splitter,
  });
  try {
    const data = await load<Snapshot>("snapshot.json");
    await library.save(data, [...new Set(data.notes.map((n) => n.folder))]);
    await search.index();
    const sets: Sets = { questions: [], tuning: [] };
    for (const name of ["questions", "tuning"] as const)
      for (const c of await load<Case[]>(name + ".json"))
        for (const mode of modes) {
          const start = performance.now();
          const hits = await search.rank(c.q, mode);
          sets[name].push({ ...c, mode, hits, ms: performance.now() - start });
        }
    return sets;
  } finally {
    await search.close();
    await db.stop();
    await rm(dir, { recursive: true });
  }
}
function describe(answer?: Answer) {
  if (!answer) return "—";
  if (answer.status !== "ok") return "_" + answer.status + "_";
  return answer.claims
    .map((c) => `${c.statement}\n  > ${c.quote.replace(/\s+/g, " ")}`)
    .join("\n\n  ");
}
const part = process.env.RAG_PRIVATE;
const limit = 7200000;
const summary = (sets: Sets) =>
  Object.entries(sets).flatMap(([set, rows]) =>
    modes.map((mode) => ({
      set,
      mode,
      ...summarize(rows.filter((r) => r.mode === mode)),
    })),
  );
const hybrid = (rows: Row[]) => rows.filter((r) => r.mode === "hybrid");
const bodies = async () =>
  new Map(
    (await load<Snapshot>("snapshot.json")).notes.map((n) => [
      n.id,
      n.body ?? "",
    ]),
  );
for (const name of ["fixed", "tokens"] as const)
  it.runIf(part === name)(
    "searches private notes split by " + name,
    async () => {
      const sets = await measure(variants[name]);
      await store("search-" + name + ".json", sets);
      await store("summary-" + name + ".json", summary(sets));
      expect(sets.questions).not.toHaveLength(0);
    },
    limit,
  );
for (const mode of ["exact", "generative"] as const)
  it.runIf(part === mode)(
    "answers private questions in the mode " + mode,
    async () => {
      const directory = await modelDirectory(
        process.cwd(),
        join(homedir(), "Library/Application Support"),
        false,
        false,
      );
      const path = await models(process.cwd(), directory).resolve(
        "Qwen3-14B-Q4_K_M",
      );
      const texts = await bodies();
      const sets = await load<Sets>("search-tokens.json");
      const signal = new AbortController().signal;
      const llm = localModel(process.cwd(), signal, path);
      const answers: Answer[] = [];
      try {
        for (const r of hybrid(sets.questions))
          answers.push(
            await askQuestion(
              r.q,
              async () =>
                r.hits.map((h) => ({
                  ...h,
                  body: texts.get(h.doc) ?? "",
                  folder: "",
                })),
              generators[mode](llm),
              signal,
            ).catch(() => ({ status: "error" as const })),
          );
      } finally {
        llm.close();
      }
      await store("answers-" + mode + ".json", answers);
      expect(answers.every((a) => a.status !== "error")).toBe(true);
    },
    limit,
  );
it.runIf(part === "report")("writes a private review sheet", async () => {
  const texts = await bodies();
  const rows = hybrid((await load<Sets>("search-tokens.json")).questions);
  const before = await load<Sets>("baseline.json").then(
    (sets) => hybrid(sets.questions).map((r) => r.answer),
    () => [],
  );
  const exact = await load<Answer[]>("answers-exact.json");
  const generative = await load<Answer[]>("answers-generative.json");
  const quote = (text = "") => "> " + text.replace(/\s+/g, " ");
  const sheet = rows.map((r, i) =>
    [
      `## ${i + 1}. ${r.q}`,
      "Oczekiwany tekst",
      ...(r.expected.length
        ? r.expected.map((e) => quote(texts.get(e.doc)?.slice(e.start, e.end)))
        : ["Brak danych w notatkach."]),
      ...(
        [
          ["Przed zmianami", before[i]],
          ["Tryb dokładny", exact[i]],
          ["Tryb generatywny", generative[i]],
        ] as const
      ).map(
        ([name, answer]) => `- ${name}. Ocena ___\n\n  ${describe(answer)}`,
      ),
    ].join("\n\n"),
  );
  await store(
    "ocena.md",
    "# Ocena odpowiedzi\n\nPopraw pytania, które brzmią źle. Przy każdej odpowiedzi wpisz tak, częściowo albo nie. Sprawdź, czy cytat uzasadnia wniosek.\n\n" +
      sheet.join("\n\n") +
      "\n",
  );
  expect(sheet).toHaveLength(rows.length);
});
