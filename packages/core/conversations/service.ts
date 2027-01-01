import type { Scope } from "../shared";
import { generators } from "./answer";
import { askQuestion, type Answer } from "./ask";
import type {
  AskInput,
  Chat,
  ConversationRepository,
  Evidence,
  Generators,
  NotePlace,
  TextGenerator,
  Turn,
} from "./ports";

export function parseScope(scope: string): Scope {
  return scope.startsWith("f")
    ? { folder: scope.slice(1) }
    : scope.startsWith("d")
      ? { document: scope.slice(1) }
      : {};
}
export function matches(chat: Chat, query: string) {
  return [
    chat.title,
    ...chat.turns.flatMap((t) => [
      t.q,
      ...(t.answer.status === "ok"
        ? t.answer.claims.flatMap((c) => [c.statement, c.quote])
        : []),
    ]),
  ]
    .join(" ")
    .toLowerCase()
    .includes(query.toLowerCase());
}
export function remembered(
  turns: Turn[],
  documents: NotePlace[],
  scope: string,
) {
  const { folder, document } = parseScope(scope);
  const allowed = new Set(
    documents
      .filter(
        (d) =>
          (!folder || d.folder === folder) && (!document || d.id === document),
      )
      .map((d) => d.id),
  );
  return turns
    .filter((t) =>
      t.answer.status === "ok"
        ? t.answer.claims.every((c) => allowed.has(c.doc))
        : t.scope === scope,
    )
    .slice(-6);
}
export async function standalone(llm: TextGenerator, q: string, turns: Turn[]) {
  if (!turns.length) return q;
  const history = turns
    .map(
      (t, i) =>
        "Question " +
        (i + 1) +
        ": " +
        t.q +
        (t.answer.status === "ok"
          ? "\nAnswer " +
            (i + 1) +
            ": " +
            t.answer.claims
              .map((c) => c.statement)
              .join(" ")
              .slice(0, 300)
          : ""),
    )
    .join("\n");
  const { question } = (await llm.run({
    system:
      "Rewrite the last question so that it can be understood without the conversation. Replace pronouns and references with the names they refer to, also when they refer to the first question. Keep the language and the meaning of the last question. Do not answer it. If it is already complete, return it unchanged.",
    prompt: history + "\nLast question: " + q,
    schema: { type: "object", properties: { question: { type: "string" } } },
    maxTokens: 160,
  })) as { question: string };
  const text = question.trim();
  return text && text.length <= 500 ? text : q;
}
export function conversationService({
  repository,
  evidence,
  models,
  createId,
}: {
  repository: ConversationRepository;
  evidence: Evidence;
  models: Generators;
  createId: () => string;
}) {
  let current: AbortController | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  function update(change: (chats: Chat[]) => Chat[]) {
    const result = tail.then(async () => {
      const chats = change(await repository.read());
      await repository.write(chats);
      return chats;
    });
    tail = result.catch(() => undefined);
    return result;
  }
  async function answer(
    { q, scope, model, mode }: AskInput,
    turns: Turn[],
    signal: AbortSignal,
  ): Promise<{ query: string; answer: Answer }> {
    let query = q,
      searching = false,
      llm: TextGenerator | undefined;
    try {
      llm = await models.open(model, signal);
      signal.throwIfAborted();
      const memory = turns.length
        ? remembered(turns, await evidence.documents(), scope)
        : [];
      query = await standalone(llm, q, memory);
      const answer = await askQuestion(
        query,
        async () => {
          searching = true;
          const sources = await evidence.sources(query, parseScope(scope));
          searching = false;
          return sources;
        },
        generators[mode](llm),
        signal,
      );
      return { query, answer };
    } catch {
      signal.throwIfAborted();
      return { query, answer: { status: searching ? "search" : "error" } };
    } finally {
      llm?.close();
    }
  }
  return {
    list: () => tail.then(() => repository.read()),
    remove: (id: string) => update((chats) => chats.filter((c) => c.id !== id)),
    busy: () => !!current,
    cancel: () => current?.abort(),
    async ask(input: AskInput): Promise<Chat | null> {
      current?.abort();
      const task = (current = new AbortController());
      try {
        const chats = await repository.read();
        const turns = chats.find((c) => c.id === input.chat)?.turns ?? [];
        const name = (await models.name(input.model)) ?? input.model;
        const result = await answer(input, turns, task.signal);
        const turn: Turn = {
          q: input.q,
          query: result.query === input.q ? undefined : result.query,
          mode: input.mode,
          model: input.model,
          name,
          scope: input.scope,
          answer: result.answer,
        };
        task.signal.throwIfAborted();
        let saved: Chat | undefined;
        await update((chats) => {
          const old = chats.find((c) => c.id === input.chat);
          saved = {
            id: old?.id ?? createId(),
            title: old?.title ?? input.q.slice(0, 70),
            turns: [...(old?.turns ?? []), turn],
          };
          return [saved, ...chats.filter((c) => c !== old)];
        });
        return saved ?? null;
      } catch (e) {
        if (task.signal.aborted) return null;
        throw e;
      } finally {
        if (current === task) current = undefined;
      }
    },
  };
}
