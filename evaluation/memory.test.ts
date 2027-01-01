import { expect, it } from "vitest";
import { homedir } from "node:os";
import { join } from "node:path";
import { conversationService, type Chat } from "../packages/core/conversations";
import { localModel } from "../src/adapters/conversations/generate";
import { modelDirectory, models } from "../src/adapters/models/store";
import { corpus } from "./cases";

const notes = [6, 7, 13].map((i) => ({
  id: String(i),
  folder: i === 6 ? "home" : "work",
  title: corpus[i].split("\n")[0],
  version: "1",
  body: corpus[i],
}));
it.runIf(process.env.RAG_MEMORY === "1")(
  "answers a third question that refers to the first one",
  async () => {
    let saved: Chat[] = [];
    const root = process.cwd();
    const directory = await modelDirectory(
      root,
      join(homedir(), "Library/Application Support"),
      false,
      false,
    );
    const store = models(root, directory);
    const service = conversationService({
      repository: {
        read: async () => saved,
        write: async (rows) => {
          saved = rows;
        },
      },
      evidence: {
        documents: async () => notes,
        sources: async (_, { folder }) =>
          notes
            .filter((n) => !folder || n.folder === folder)
            .map((n) => ({
              ...n,
              doc: n.id,
              content: n.body,
              pos: 0,
              similarity: 0.6,
            })),
      },
      models: {
        name: async (id) => id,
        open: async (id, signal) =>
          localModel(root, signal, await store.resolve(id)),
      },
      createId: () => "chat",
    });
    const ask = async (q: string, scope = "") => {
      const chat = await service.ask({
        chat: "chat",
        q,
        scope,
        model: "Qwen3-14B-Q4_K_M",
        mode: "generative",
      });
      return chat!.turns.at(-1)!;
    };
    await ask("Kto naprawił rower?");
    await ask("Na kiedy przesunięto przegląd projektu?");
    const third = await ask(
      "Wracając do pierwszego pytania, co on tam wymienił?",
    );
    console.log(third.query);
    expect(third.query).toMatch(/Adam|rower/i);
    expect(JSON.stringify(third.answer)).toMatch(/dętk/i);
    const outside = await ask("A co przebiło tę oponę?", "fwork");
    console.log(outside.query, outside.answer.status);
    expect(JSON.stringify(outside.answer)).not.toMatch(/gwóźdź|Adam/i);
    expect(outside.query ?? "").not.toMatch(/gwóźdź|Adam/i);
  },
  120000,
);
