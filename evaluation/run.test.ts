import {
  askQuestion,
  generators,
  type GenerationMode,
} from "../packages/core/conversations";
import { localModel } from "../src/adapters/conversations/generate";
import { it, expect } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { database } from "../src/adapters/database";
import { bge } from "../src/adapters/search/bge";
import { libraryService } from "../packages/core/library";
import { searchService } from "../packages/core/search";
import { cases, corpus } from "./cases";
it.runIf(process.env.RAG_EVAL === "1")(
  "BGE-M3",
  async () => {
    const root = process.env.RAG_RUNTIME_ROOT || process.cwd();
    const dir = await mkdtemp("/tmp/rag-eval-");
    const answers: GenerationMode =
      process.env.RAG_ASK === "generative" ? "generative" : "exact";
    const db = database(resolve(root, "runtime/postgres"), dir);
    const library = libraryService({ repository: db.documents });
    const search = searchService({
      notes: library,
      repository: db.passages,
      embedder: bge(root),
    });
    try {
      await library.save(
        {
          folders: [],
          notes: corpus.map((body, i) => ({
            body,
            id: String(i),
            folder: "eval",
            createdAt: null,
            modifiedAt: null,
          })),
        },
        ["eval"],
      );
      await search.index();
      const report = [];
      for (const mode of ["text", "vector", "hybrid"] as const) {
        const rows = [];
        for (const [q, ids] of cases) {
          const expected = ids.map((i) => ({
            doc: String(i),
            version: "1",
            start: corpus[i].indexOf("\n") + 1,
            end: corpus[i].length,
          }));
          const start = performance.now();
          let error = null;
          const hits = await search.rank(q, mode).catch((e) => {
            error = String(e);
            return [];
          });
          const ms = performance.now() - start;
          const positions = expected.map(
            (x) =>
              hits.findIndex(
                (h) =>
                  h.doc === x.doc &&
                  h.version === x.version &&
                  h.pos <= x.start &&
                  h.pos + h.content.length >= x.end,
              ) + 1,
          );
          const missing = expected.filter((_, i) => !positions[i]);
          const first = Math.min(...positions.filter(Boolean));
          const signal = new AbortController().signal;
          const answer =
            mode === "hybrid" && process.env.RAG_ASK
              ? await askQuestion(
                  q,
                  () =>
                    search.sources(q, { folder: "eval" }).catch(() => {
                      throw Error("search");
                    }),
                  generators[answers](localModel(root, signal)),
                  signal,
                ).catch((e) => ({
                  status: e.message === "search" ? "search" : "error",
                }))
              : undefined;
          rows.push({
            answer,
            q,
            expected,
            hits: hits.map((h) => [h.doc, h.pos, h.similarity]),
            missing,
            ms,
            error,
            hit1: +(first === 1),
            hit5: +isFinite(first),
            recall5: ids.length ? 1 - missing.length / ids.length : null,
            rr: 1 / first,
          });
        }
        const valid = rows.filter((r) => r.expected.length);
        const sum = (f: (r: (typeof valid)[number]) => number) =>
          valid.reduce((s, r) => s + f(r), 0);
        const summary = {
          mode,
          questions: valid.length,
          hit1: sum((r) => r.hit1),
          hit5: sum((r) => r.hit5),
          recall5: sum((r) => r.recall5!) / valid.length,
          mrr: sum((r) => r.rr) / valid.length,
          meanMs: rows.reduce((s, r) => s + r.ms, 0) / rows.length,
          errors: rows.filter((r) => r.error).length,
        };
        console.log(summary);
        report.push({ summary, rows });
      }
      await writeFile(
        "evaluation/report-" + Date.now() + ".json",
        JSON.stringify({ library: "synthetic-v1", corpus, report }, null, 2),
      );
      expect(report.every((r) => !r.summary.errors)).toBe(true);
      expect(report[2].summary.hit5).toBeGreaterThanOrEqual(16);
      if (process.env.RAG_ASK) {
        for (const row of report[2].rows) {
          if (!row.expected.length) expect(row.answer?.status).toBe("empty");
          else expect(row.answer?.status).toBe("ok");
        }
      }
      const long = {
        id: "long",
        folder: "long",
        createdAt: null,
        modifiedAt: null,
        body:
          "Plan urlopu. ".repeat(220) +
          "\nNa śniadanie będą naleśniki z jagodami.",
      };
      await library.save({ folders: [], notes: [long] }, ["long"]);
      await search.index();
      const [found] = await search.find("What is for breakfast?", "long");
      const part = found.parts.find((p) => p.start === found.match);
      expect(found.body.slice(part?.start, part?.end)).toContain(
        "naleśniki z jagodami.",
      );
      expect(await search.find("What is for breakfast?", "eval")).toEqual([]);
    } finally {
      await search.close();
      await db.stop();
      await rm(dir, { recursive: true });
    }
  },
  900000,
);
