import { it, expect, vi } from "vitest";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { modelDirectory, models, checksum } from "../src/adapters/models/store";
import { localModel } from "../src/adapters/conversations/generate";
import {
  askQuestion,
  generators,
  type Answer,
  type GenerationMode,
} from "../packages/core/conversations";
import { cases, corpus } from "./cases";
it.runIf(process.env.RAG_COMPARE === "1")(
  "offline GGUF",
  async () => {
    const network = vi.fn(() => {
      throw Error("offline");
    });
    vi.stubGlobal("fetch", network);
    try {
      const dir = await modelDirectory(
        process.cwd(),
        join(homedir(), "Library/Application Support"),
        false,
        false,
      );
      const snapshot = async () =>
        Promise.all(
          (await readdir(dir))
            .sort()
            .map(async (f) => [
              f,
              f.endsWith(".part") ? await checksum(join(dir, f)) : null,
            ]),
        );
      const before = await snapshot();
      const store = models(process.cwd(), dir);
      const all = await store.list();
      console.table(all.map(({ id, state, bytes }) => ({ id, state, bytes })));
      const targets = all.filter(
        (m) =>
          m.state === "ready" &&
          (process.env.RAG_MODELS
            ? process.env.RAG_MODELS.split(",").includes(m.id)
            : m.id.startsWith("Qwen3-")),
      );
      if (!process.env.RAG_MODELS && !targets.length)
        targets.push(...all.filter((m) => m.state === "ready").slice(0, 1));
      if (targets.length < 2)
        console.log(
          "Porównanie odłożone. Dostępnych modeli do pomiaru",
          targets.length,
        );
      const data = JSON.parse(
        await readFile("evaluation/report-1798716833719.json", "utf8"),
      );
      expect(data.corpus).toEqual(corpus);
      const terms = [
        "codziennie",
        "drugiej|Marta",
        "8:15|Mewa",
        "350",
        "zagłusza",
        "gwóźdź",
        "poniedziałek",
        "wrzutni",
        "czepek",
        "czwartego",
        "Adam",
        "",
        "noon|laptop|headphones",
        "Alice",
        "team lead",
        "",
        "sunrise",
        "forty",
        "600",
        "zielony",
      ];
      const inputs = cases.map(([q, ids], i) => {
        const row = data.report[2].rows[i];
        expect(row.q).toBe(q);
        const sources = row.hits.map(
          ([doc, pos, similarity]: [string, number, number | null]) => {
            const body = corpus[Number(doc)];
            expect(pos).toBe(0);
            expect(body.length).toBeLessThan(1400);
            return {
              doc,
              pos,
              body,
              content: body,
              version: "1",
              folder: "eval",
              similarity: similarity ?? undefined,
            };
          },
        );
        return {
          q,
          ids,
          sources,
          required: terms[i].split("|").filter(Boolean),
        };
      });
      const mode: GenerationMode =
        process.env.RAG_ASK === "generative" ? "generative" : "exact";
      const results = [];
      for (const m of targets) {
        const path = await store.resolve(m.id);
        const sha = await checksum(path);
        const rows = [];
        for (const { q, ids, sources, required } of inputs) {
          const signal = new AbortController().signal;
          let firstMs: number | null = null,
            peakRss = 0;
          const start = performance.now();
          const llm = localModel(process.cwd(), signal, path, (v) => {
            if (v.firstMs) firstMs ??= v.firstMs;
            peakRss = Math.max(peakRss, v.rss);
          });
          const answer: Answer = await askQuestion(
            q,
            async () => sources,
            generators[mode](llm),
            signal,
          )
            .catch(() => ({ status: "error" as const }))
            .finally(() => llm.close());
          const docs =
            answer.status === "ok"
              ? answer.claims.map((c) => Number(c.doc))
              : [];
          const correctSources = ids.length
            ? ids.every((id) => docs.includes(id)) &&
              docs.every((id) => ids.includes(id))
            : answer.status === "empty";
          rows.push({
            q,
            firstMs,
            peakRss,
            totalMs: performance.now() - start,
            correctSources,
            correctAnswer:
              correctSources &&
              required.every(
                (word) =>
                  answer.status === "ok" &&
                  answer.claims.some((c) =>
                    c.statement.toLowerCase().includes(word.toLowerCase()),
                  ),
              ),
            answer,
          });
        }
        results.push({ id: m.id, sha, file: basename(path), rows });
        console.log(m.id, rows.filter((r) => r.correctSources).length, "/20");
      }
      if (results.length)
        await writeFile(
          "evaluation/compare-" + Date.now() + ".json",
          JSON.stringify({ mode, inputs, results }, null, 2),
        );
      expect(await snapshot()).toEqual(before);
      expect(network).not.toHaveBeenCalled();
      expect(
        results.every((m) => m.rows.every((r) => r.answer.status !== "error")),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  },
  7200000,
);
