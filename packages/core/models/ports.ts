export type Model = {
  id: string;
  name: string;
  size: number;
  bytes: number;
  state: "ready" | "missing" | "paused" | "invalid" | "loading" | "checking";
  external: boolean;
  repo?: string;
  issue?: string;
};
export type ModelFile = {
  repo: string;
  file: string;
  size: number;
  sha: string;
  revision: string;
};
export type FoundModel = {
  repo: string;
  downloads: number;
  license: string;
  architecture: string;
  gated: boolean;
};
export interface ModelCatalog {
  search(query: string): Promise<FoundModel[]>;
  files(repo: string): Promise<ModelFile[]>;
}
export interface ModelStore {
  list(): Promise<Model[]>;
  resolve(id: string): Promise<string>;
  register(path: string): Promise<void>;
  add(file: ModelFile): Promise<string>;
  download(id: string, restart?: boolean): Promise<void>;
  pause(id: string): void;
  remove(id: string): Promise<void>;
}
