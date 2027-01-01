import { it, expect } from "vitest";
import { appleNotes } from "../src/adapters/library/apple-notes";
import type { Snapshot } from "../packages/core/library";
import { load, store } from "./private";
it.runIf(process.env.RAG_SYNC === "1")(
  "measures decoding of private notes",
  async () => {
    const ids = [
      ...new Set(
        (await load<Snapshot>("snapshot.json")).notes.map((n) => n.folder),
      ),
    ];
    let decoded = 0;
    const source = appleNotes(process.cwd(), process.env, (n) => {
      decoded = n;
    });
    async function measure(known: Record<string, string>) {
      const times = [];
      let notes = 0;
      const prints: Record<string, string> = {};
      for (let i = 0; i < 5; i++) {
        const start = performance.now();
        const data = await source.read(ids, known);
        times.push(performance.now() - start);
        notes = data.notes.length;
        for (const n of data.notes) prints[n.id] = n.fingerprint!;
      }
      return {
        notes,
        decoded,
        ms: Math.round(times.sort((a, b) => a - b)[2]),
        prints,
      };
    }
    const { prints, ...all } = await measure({});
    const [first, ...rest] = Object.entries(prints);
    const none = await measure(prints);
    const one = await measure(Object.fromEntries([[first[0], "old"], ...rest]));
    await store("sync.json", {
      all,
      none: { ...none, prints: undefined },
      one: { ...one, prints: undefined },
    });
    expect([none.decoded, one.decoded]).toEqual([0, 1]);
  },
  60000,
);
