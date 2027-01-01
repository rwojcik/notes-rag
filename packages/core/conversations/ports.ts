import type { Scope } from "../shared";
import type { GenerationMode } from "./answer";
import type { Answer } from "./ask";

export type Source = {
  doc: string;
  pos: number;
  content: string;
  version: string;
  similarity?: number;
  body: string;
  folder: string;
};
export type Turn = {
  q: string;
  query?: string;
  mode?: GenerationMode;
  model: string;
  name: string;
  scope: string;
  answer: Answer;
};
export type Chat = { id: string; title: string; turns: Turn[] };
export type AskInput = {
  chat: string;
  q: string;
  scope: string;
  model: string;
  mode: GenerationMode;
};
export type NotePlace = { id: string; folder: string };
export type Task = {
  system: string;
  prompt: string;
  schema: object;
  maxTokens: number;
};

export interface TextGenerator {
  run(task: Task): Promise<unknown>;
  close(): void;
}
export interface ConversationRepository {
  read(): Promise<Chat[]>;
  write(chats: Chat[]): Promise<void>;
}
export interface Evidence {
  documents(): Promise<NotePlace[]>;
  sources(q: string, scope: Scope): Promise<Source[]>;
}
export interface Generators {
  name(model: string): Promise<string | undefined>;
  open(model: string, signal: AbortSignal): Promise<TextGenerator>;
}
