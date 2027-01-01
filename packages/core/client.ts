import type { AskInput, Chat } from "./conversations";
import type { Doc, DocumentInfo, SyncStatus } from "./library";
import type { FoundModel, Model, ModelFile } from "./models";
import type { Match, Mode, Progress, Stats } from "./search";

export type FoundNote = Doc & Match;
export type Status = Omit<SyncStatus, "error"> & {
  error: string;
  stats?: Stats;
  indexing?: Progress;
  locale?: string;
  sample?: boolean;
};
export interface NotesClient {
  watch(fn: (s: Status) => void): void;
  settings(): void;
  sample(): void;
  sync(ids?: string[]): void;
  rebuild(): void;
  chats(): Promise<Chat[]>;
  removeChat(id: string): Promise<Chat[]>;
  ask(input: AskInput): Promise<Chat | null>;
  cancelAnswer(): void;
  models(): Promise<Model[]>;
  importModel(): Promise<Model[]>;
  downloadModel(id: string, restart?: boolean): Promise<Model[]>;
  pauseModel(id: string): Promise<Model[]>;
  removeModel(id: string): Promise<Model[]>;
  findModels(query: string): Promise<FoundModel[]>;
  modelFiles(repo: string): Promise<ModelFile[]>;
  addModel(repo: string, file: string): Promise<Model[]>;
  documents(): Promise<DocumentInfo[]>;
  search(q: string, folder: string, mode: Mode): Promise<FoundNote[]>;
  open(id: string): void;
}
