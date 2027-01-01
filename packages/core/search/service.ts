import type { Scope } from "../shared";
import { plan } from "./plan";
import type {
  Embedder,
  Hit,
  Notes,
  PassageRepository,
  Piece,
  Range,
  Source,
} from "./ports";
import { fuse, terms, type Mode, type Stats } from "./rank";
import { byTokens, estimate } from "./split";

export type Progress = "indexing" | "ready" | "offline";
export type Notify = (state: Progress, stats: Stats) => void;
export type Match = {
  parts: Range[];
  match?: number;
  lexical?: boolean;
  similarity?: number;
};
const batch = 50;

export function searchService<T extends { id: string; version: string }>({
  notes,
  repository,
  embedder,
  notify = () => {},
  splitter = byTokens,
}: {
  notes: Notes<T>;
  repository: PassageRepository;
  embedder: Embedder;
  notify?: Notify;
  splitter?: typeof byTokens;
}) {
  let state: Progress = "offline",
    pending: Promise<void> | undefined,
    again = false,
    closed = false;
  let stats: Stats = { documents: 0, total: 0, done: 0, seconds: 0 };
  let started = 0,
    completed = 0,
    last = 0;
  const ready = () => state === "ready";
  async function counts() {
    stats = { ...(await repository.counts()), seconds: stats.seconds };
  }
  function report() {
    const seconds = (performance.now() - started) / 1000;
    if (completed) stats.seconds = seconds;
    stats.eta =
      completed >= 3 && stats.total > stats.done
        ? Math.ceil((seconds * (stats.total - stats.done)) / completed)
        : undefined;
    last = performance.now();
    notify(state, { ...stats });
  }
  function status(value: Progress) {
    state = value;
    notify(value, { ...stats });
  }
  async function update() {
    const [docs, indexed] = await Promise.all([
      notes.documents(),
      repository.indexed(),
    ]);
    const { removed, moved, outdated, searchable } = plan(
      docs,
      indexed,
      splitter.id,
    );
    if (removed.length) await repository.remove(removed);
    for (const { id, folder } of moved) await repository.move(id, folder);
    let failure: unknown;
    for (let i = 0; i < outdated.length; i += batch)
      for (const { body, ...doc } of await notes.bodies(
        outdated.slice(i, i + batch),
      )) {
        let pieces: Piece[] | undefined;
        if (!failure)
          try {
            pieces = await splitter.split(body, (t) => embedder.count(t));
          } catch (error) {
            failure = error;
          }
        if (closed) return;
        if (pieces)
          await repository.replace({ ...doc, chunking: splitter.id }, pieces);
        else if (!searchable.has(doc.id))
          await repository.replace(
            { ...doc, chunking: "estimate" },
            await splitter.split(body, estimate),
          );
      }
    if (failure) throw failure;
  }
  async function fill() {
    while (!closed) {
      const rows = await repository.withoutVector(32);
      if (!rows.length) return;
      for (const row of rows) {
        if (closed) return;
        const vector = await embedder.embed(row.content);
        if (closed) return;
        if (await repository.saveVector(row, vector)) {
          stats.done = Math.min(stats.total, stats.done + 1);
          completed++;
        }
        if (performance.now() - last > 250) report();
      }
    }
  }
  function index(rebuild = false) {
    if (closed) return Promise.resolve();
    if (pending) {
      again = true;
      return pending;
    }
    started = performance.now();
    completed = 0;
    stats.eta = undefined;
    status("indexing");
    pending = (async () => {
      try {
        if (rebuild) await repository.clearVectors();
        do {
          again = false;
          await update();
          if (closed) return;
          await counts();
          if (stats.done < stats.total) {
            stats.seconds = 0;
            report();
          }
          await fill();
          if (closed) return;
          await counts();
        } while (again && !closed);
        if (!closed) {
          report();
          status("ready");
        }
      } catch {
        if (!closed) {
          stats.eta = undefined;
          status("offline");
        }
      } finally {
        pending = undefined;
      }
    })();
    return pending;
  }
  async function rank(q: string, mode: Mode, scope: Scope = {}) {
    const vector = mode === "text" ? null : await embedder.embed(q);
    const [words, meaning] = await Promise.all([
      mode === "vector" ? [] : repository.byWords(q, terms(q), scope),
      vector ? repository.byVector(vector, scope) : [],
    ]);
    return fuse(
      words.map((h) => ({ ...h, lexical: true })),
      meaning,
    );
  }
  return {
    index: () => index(),
    rebuild: () => pending ?? index(true),
    ready,
    rank,
    async sources(q: string, scope: Scope): Promise<Source[]> {
      const hits = await rank(q, ready() ? "hybrid" : "text", scope);
      const rows = new Map(
        (await notes.bodies(hits.map((h) => h.doc))).map((r) => [r.id, r]),
      );
      const sources = hits.flatMap((h) => {
        const row = rows.get(h.doc);
        return row &&
          row.version === h.version &&
          (!scope.folder || row.folder === scope.folder) &&
          row.body.slice(h.pos, h.pos + h.content.length) === h.content
          ? { ...h, body: row.body, folder: row.folder }
          : [];
      });
      if (hits.length && !sources.length) throw Error("Source changed");
      return sources;
    },
    async find(
      q: string,
      folder = "",
      mode: Mode = "hybrid",
    ): Promise<(T & Match)[]> {
      let hits: Hit[] = [];
      if (q)
        try {
          hits = await rank(q, ready() ? mode : "text", { folder });
        } catch {
          status("offline");
        }
      const hit = (row: T) =>
        hits.find((h) => h.doc === row.id && h.version === row.version);
      const found = hits.length
        ? (
            await notes.browse(
              "",
              folder,
              hits.map((h) => h.doc),
            )
          ).filter(hit)
        : [];
      const seen = new Set(found.map((d) => d.id));
      const literal =
        found.length && ready() ? [] : await notes.browse(q, folder, null);
      const rows = [...found, ...literal.filter((d) => !seen.has(d.id))];
      const parts = new Map(
        (await repository.parts(rows.map((d) => d.id))).map((p) => [p.id, p]),
      );
      return rows.map((row) => {
        const part = parts.get(row.id);
        const best = hit(row);
        return {
          ...row,
          parts: part?.version === row.version ? part.parts : [],
          lexical: best?.lexical,
          similarity: best?.similarity,
          match: best?.pos,
        };
      });
    },
    async close() {
      closed = true;
      embedder.close();
      await pending;
    },
  };
}
export type Search = ReturnType<typeof searchService>;
