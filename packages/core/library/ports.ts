export type Folder = { id: string; label: string };
export type Note = {
  id: string;
  folder: string;
  body: string | null;
  createdAt: string | null;
  modifiedAt: string | null;
  fingerprint?: string;
};
export type Snapshot = { folders: Folder[]; notes: Note[] };
export type State = { selected: string[]; updated: string | null };
export type DocumentInfo = {
  id: string;
  title: string;
  version: string;
  folder: string;
};
export type Body = {
  id: string;
  body: string;
  folder: string;
  version: string;
};
export type Doc = DocumentInfo & {
  body: string;
  createdAt: Date | null;
  modifiedAt: Date | null;
  partial: boolean;
};

export interface NoteSource {
  read(ids: string[], known: Record<string, string>): Promise<Snapshot>;
}
export interface DocumentRepository {
  state(): Promise<State>;
  fingerprints(): Promise<Record<string, string>>;
  save(data: Snapshot, ids: string[]): Promise<void>;
  documents(): Promise<DocumentInfo[]>;
  bodies(ids: string[]): Promise<Body[]>;
  browse(q: string, folder: string, ids: string[] | null): Promise<Doc[]>;
}
