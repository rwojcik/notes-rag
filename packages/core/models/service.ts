import type { ModelCatalog, ModelStore } from "./ports";

export function modelService({
  store,
  catalog,
  pick,
  busy,
}: {
  store: ModelStore;
  catalog: ModelCatalog;
  pick: () => Promise<string | undefined>;
  busy: () => boolean;
}) {
  return {
    list: store.list,
    search: (query: string) =>
      query.trim() ? catalog.search(query.trim()) : Promise.resolve([]),
    files: catalog.files,
    async importFile() {
      const path = await pick();
      if (path) await store.register(path);
      return store.list();
    },
    async add(repo: string, name: string) {
      const file = (await catalog.files(repo)).find((f) => f.file === name);
      if (!file) throw Error("unavailable");
      void store.download(await store.add(file));
      return store.list();
    },
    async download(id: string, restart = false) {
      void store.download(id, restart);
      return store.list();
    },
    async pause(id: string) {
      store.pause(id);
      return store.list();
    },
    async remove(id: string) {
      if (!busy()) await store.remove(id);
      return store.list();
    },
  };
}
