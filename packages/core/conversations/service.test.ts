import { expect, it, vi } from "vitest";
import type { AskInput, Chat, Source, Task, Turn } from "./ports";
import { conversationService, remembered } from "./service";

const documents = [
  { id: "a", title: "Rower", version: "1", folder: "x" },
  { id: "b", title: "Sejf", version: "1", folder: "y" },
];
const source = (doc: string, content: string, folder: string): Source => ({
  doc,
  content,
  body: content,
  folder,
  pos: 0,
  version: "1",
  similarity: 0.9,
});
function setup(chats: Chat[] = []) {
  let saved = chats;
  const tasks: Task[] = [];
  const replies: unknown[] = [];
  const close = vi.fn();
  const sources = vi.fn(async (_q: string, scope: { folder?: string }) =>
    [
      source("a", "Adam naprawił rower.", "x"),
      source("b", "Kod do sejfu to 7.", "y"),
    ].filter((s) => !scope.folder || s.folder === scope.folder),
  );
  const service = conversationService({
    repository: {
      read: async () => structuredClone(saved),
      write: async (rows) => {
        saved = rows;
      },
    },
    evidence: { documents: async () => documents, sources },
    models: {
      name: async () => undefined,
      open: async () => ({
        close,
        run: async (task) => {
          tasks.push(task);
          const reply = replies.shift();
          if (reply instanceof Error) throw reply;
          return reply;
        },
      }),
    },
    createId: () => "new",
  });
  return { service, sources, tasks, replies, close, saved: () => saved };
}
const input = (q: string, patch: Partial<AskInput> = {}): AskInput => ({
  chat: "new",
  q,
  scope: "",
  model: "m",
  mode: "generative",
  ...patch,
});
const claims = (sentence: number, statement: string) => ({
  claims: [{ sentence, statement }],
});

it("uses the first question when the third one refers to it", async () => {
  const { service, replies, sources, tasks, close, saved } = setup();
  replies.push(
    claims(1, "Rower naprawił Adam."),
    { question: "Jaki jest kod do sejfu?" },
    claims(2, "Kod to 7."),
    { question: "Kiedy Adam naprawił rower?" },
    { claims: [] },
  );
  await service.ask(input("Kto naprawił rower?", { chat: "" }));
  await service.ask(input("Jaki jest kod do sejfu?"));
  const chat = await service.ask(
    input("A kiedy to zrobił, wracając do pierwszego pytania?"),
  );
  expect(tasks[3].prompt).toContain("Question 1: Kto naprawił rower?");
  expect(tasks[3].prompt).toContain("Answer 1: Rower naprawił Adam.");
  expect(sources).toHaveBeenLastCalledWith("Kiedy Adam naprawił rower?", {});
  expect(chat?.turns).toHaveLength(3);
  expect(chat?.turns[1].query).toBeUndefined();
  expect(chat?.turns[2]).toMatchObject({
    q: "A kiedy to zrobił, wracając do pierwszego pytania?",
    query: "Kiedy Adam naprawił rower?",
    answer: { status: "empty" },
  });
  expect(saved()).toEqual([chat]);
  expect(close).toHaveBeenCalledTimes(3);
});
it("forgets answers from notes outside the new scope", async () => {
  const { service, replies, tasks } = setup();
  replies.push(claims(2, "Kod to 7."));
  await service.ask(input("Jaki jest kod do sejfu?", { chat: "" }));
  replies.push({ claims: [] });
  await service.ask(input("A jaki to był numer?", { scope: "fx" }));
  expect(tasks).toHaveLength(2);
  expect(JSON.stringify(tasks[1])).not.toMatch(/sejf|Kod to 7/);
});
it("drops a turn when one of its sources disappeared", () => {
  const claim = (doc: string) => ({
    doc,
    statement: "",
    quote: "",
    version: "1",
    folder: "",
    title: "",
    content: "",
    pos: 0,
  });
  const turn = (docs: string[]): Turn => ({
    q: "?",
    model: "",
    name: "",
    scope: "",
    answer: { status: "ok", claims: docs.map(claim) },
  });
  const turns = [turn(["a"]), turn(["a", "b"]), turn(["gone"])];
  expect(remembered(turns, documents, "")).toEqual(turns.slice(0, 2));
  expect(remembered(turns, documents, "da")).toEqual(turns.slice(0, 1));
});
it("does not save a cancelled answer", async () => {
  const { service, saved, sources } = setup();
  sources.mockImplementationOnce(async () => {
    service.cancel();
    return [source("a", "Adam naprawił rower.", "x")];
  });
  expect(await service.ask(input("Kto?", { chat: "" }))).toBeNull();
  expect(saved()).toEqual([]);
  expect(service.busy()).toBe(false);
});
it("tells search failures from model failures", async () => {
  const { service, sources, replies } = setup();
  sources.mockRejectedValueOnce(Error("Source changed"));
  const first = await service.ask(input("Kto?", { chat: "" }));
  expect(first?.turns[0].answer.status).toBe("search");
  replies.push({ question: "Kto?" }, Error("Generation failed"));
  const second = await service.ask(input("Kto?"));
  expect(second?.turns[1].answer.status).toBe("error");
  expect(second?.turns[1].name).toBe("m");
});
it("removes a conversation", async () => {
  const { service, saved } = setup([{ id: "1", title: "", turns: [] }]);
  await service.remove("1");
  expect(saved()).toEqual([]);
});
