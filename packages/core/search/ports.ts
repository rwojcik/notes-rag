import type { Scope } from "../shared";

export type Piece = { start: number; text: string };
export type Range = { start: number; end: number };
export type Count = (texts: string[]) => Promise<number[]>;
export type Counts = { documents: number; total: number; done: number };
export type Hit = {
  doc: string;
  pos: number;
  lexical?: boolean;
  similarity?: number;
  content: string;
  version: string;
};
export type Source = Hit & { body: string; folder: string };
export type Revision = { id: string; version: string; folder: string };
export type Indexed = Revision & { chunking: string };

export interface Notes<T extends { id: string; version: string }> {
  documents(): Promise<Revision[]>;
  bodies(ids: string[]): Promise<(Revision & { body: string })[]>;
  browse(q: string, folder: string, ids: string[] | null): Promise<T[]>;
}
export interface PassageRepository {
  indexed(): Promise<Indexed[]>;
  replace(entry: Indexed, pieces: Piece[]): Promise<void>;
  move(id: string, folder: string): Promise<void>;
  remove(ids: string[]): Promise<void>;
  parts(
    ids: string[],
  ): Promise<{ id: string; version: string; parts: Range[] }[]>;
  counts(): Promise<Counts>;
  withoutVector(limit: number): Promise<Hit[]>;
  saveVector(hit: Hit, vector: number[]): Promise<boolean>;
  clearVectors(): Promise<void>;
  byWords(q: string, terms: string, scope: Scope): Promise<Hit[]>;
  byVector(vector: number[], scope: Scope): Promise<Hit[]>;
}
export interface Splitter {
  id: string;
  split(body: string, count: Count): Promise<Piece[]>;
}
export interface Embedder {
  embed(text: string): Promise<number[]>;
  count: Count;
  close(): void;
}
