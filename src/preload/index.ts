import { contextBridge, ipcRenderer as ipc } from "electron";
import type { NotesClient } from "../../packages/core/client";

const client: NotesClient = {
  watch(fn) {
    ipc.on("status", (_, s) => fn(s));
    ipc.send("ready");
  },
  settings: () => ipc.send("settings"),
  sample: () => ipc.send("sample"),
  sync: (ids) => ipc.send("sync", ids),
  rebuild: () => ipc.send("rebuild"),
  chats: () => ipc.invoke("chats"),
  removeChat: (id) => ipc.invoke("remove-chat", id),
  ask: (input) => ipc.invoke("ask", input),
  cancelAnswer: () => ipc.send("cancel-answer"),
  models: () => ipc.invoke("models"),
  importModel: () => ipc.invoke("import-model"),
  downloadModel: (id, restart) => ipc.invoke("download-model", id, restart),
  pauseModel: (id) => ipc.invoke("pause-model", id),
  removeModel: (id) => ipc.invoke("remove-model", id),
  findModels: (query) => ipc.invoke("find-models", query),
  modelFiles: (repo) => ipc.invoke("model-files", repo),
  addModel: (repo, file) => ipc.invoke("add-model", repo, file),
  documents: () => ipc.invoke("documents"),
  search: (q, folder, mode) => ipc.invoke("search", q, folder, mode),
  open: (id) => ipc.send("open", id),
};
contextBridge.exposeInMainWorld("notes", client);
ipc.on("accent", (_, rgba: string) => {
  if (/^[a-f0-9]{8}$/i.test(rgba))
    document.documentElement.style.setProperty(
      "--accent",
      "#" + rgba.slice(0, 6),
    );
});
