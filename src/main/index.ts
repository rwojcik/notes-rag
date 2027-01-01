import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  powerMonitor,
  shell,
  systemPreferences,
} from "electron";
import { localModel } from "../adapters/conversations/generate";
import { history } from "../adapters/conversations/history";
import { database } from "../adapters/database";
import { appleNotes } from "../adapters/library/apple-notes";
import { sampleIds, sampleNotes } from "../adapters/library/sample";
import { huggingFace } from "../adapters/models/huggingface";
import { modelDirectory, models } from "../adapters/models/store";
import { bge } from "../adapters/search/bge";
import type { Status } from "../../packages/core/client";
import { conversationService } from "../../packages/core/conversations";
import { libraryService, syncService } from "../../packages/core/library";
import { modelService, type ModelStore } from "../../packages/core/models";
import { searchService } from "../../packages/core/search";
import { keepInBackground } from "./background";
import { askInput, isText, texts } from "./input";

if (process.env.ELECTRON_RENDERER_URL) app.setName("Notes RAG Dev");
if (process.env.NOTES_BACKGROUND === "1") keepInBackground(app);
let sample = process.env.NOTES_SOURCE === "sample";
const dataPath = () =>
  sample && process.env.NOTES_SAMPLE_HOME
    ? process.env.NOTES_SAMPLE_HOME
    : join(app.getPath("appData"), sample ? "Notes RAG Sample" : "Notes RAG");
app.setPath("userData", dataPath());
if (!app.requestSingleInstanceLock()) app.exit(0);

const root = app.getAppPath();
let win: BrowserWindow | undefined;
let quitting = false,
  switching = false;

function openLibrary() {
  let progress: Pick<Status, "stats" | "indexing"> = {};
  function send() {
    if (quitting || !win || win.isDestroyed()) return;
    const status: Status = {
      ...sync.status(),
      ...progress,
      sample,
      locale: app.getPreferredSystemLanguages()[0] ?? app.getLocale(),
    };
    win.webContents.send("status", status);
  }
  const db = database(
    join(root, "runtime", "postgres"),
    join(dataPath(), "database"),
  );
  const library = libraryService({
    repository: db.documents,
    changed: () => void search.index(),
  });
  const search = searchService({
    notes: library,
    repository: db.passages,
    embedder: bge(root),
    notify(indexing, stats) {
      progress = { indexing, stats };
      send();
    },
  });
  const sync = syncService({
    library,
    source: sample ? sampleNotes : appleNotes(root),
    initial: sample ? sampleIds : undefined,
    locale: () => app.getLocale(),
    notify: send,
  });
  function index() {
    if (!search.ready()) void search.index();
  }
  return {
    library,
    search,
    send,
    status: sync.status,
    tick: sync.tick,
    suspend: sync.suspend,
    resume: sync.resume,
    index,
    start() {
      index();
      return sync.start();
    },
    async request(ids?: string[]) {
      await sync.request(ids);
      index();
    },
    canRebuild: () =>
      !sync.status().stage &&
      progress.indexing !== "indexing" &&
      !!progress.stats?.total,
    async close() {
      sync.close();
      await search.close();
      await db.stop();
    },
  };
}
function openChats({ library, search }: typeof session, store: ModelStore) {
  return conversationService({
    repository: history(join(dataPath(), "chats.json")),
    evidence: { documents: library.documents, sources: search.sources },
    models: {
      name: async (id) => (await store.list()).find((m) => m.id === id)?.name,
      open: async (id, signal) =>
        localModel(root, signal, await store.resolve(id)),
    },
    createId: randomUUID,
  });
}
let session = openLibrary();
let chats: ReturnType<typeof openChats> | undefined;

process.on("SIGTERM", () => app.quit());
process.on("SIGINT", () => app.quit());
app.on("before-quit", (event) => {
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  chats?.cancel();
  void session.close().then(
    () => app.exit(Number(process.exitCode ?? 0)),
    () => app.exit(1),
  );
});

async function checkSearch() {
  const model = bge(root);
  try {
    const vector = await model.embed("Zażółć gęślą jaźń");
    console.log("BGE-M3 OK", vector.length);
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  } finally {
    model.close();
  }
}
async function checkDatabase() {
  try {
    await session.library.state();
    await session.search.find("");
    console.log("PostgreSQL + pgvector OK");
    app.quit();
  } catch (error) {
    console.error(error);
    await session.close();
    app.exit(1);
  }
}
async function probe(path: string) {
  const llm = localModel(root, new AbortController().signal, path);
  try {
    await llm.run({
      system: "Answer with a number.",
      prompt: "1 + 1",
      schema: { type: "object", properties: { answer: { type: "integer" } } },
      maxTokens: 20,
    });
    return true;
  } catch {
    return false;
  } finally {
    llm.close();
  }
}
function createWindow() {
  const window = new BrowserWindow({
    show: process.env.NOTES_BACKGROUND !== "1",
    width: 1220,
    height: 790,
    minWidth: 930,
    minHeight: 560,
    titleBarStyle: "hiddenInset",
    webPreferences: { preload: join(__dirname, "../preload/index.js") },
  });
  function accent() {
    if (process.platform === "darwin" && !window.isDestroyed())
      window.webContents.send("accent", systemPreferences.getAccentColor());
  }
  window.webContents.on("did-finish-load", accent);
  window.on("focus", accent);
  nativeTheme.on("updated", accent);
  window.once("closed", () => nativeTheme.off("updated", accent));
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (e) => e.preventDefault());
  return window;
}
async function switchToSample(store: ModelStore) {
  if (sample || quitting || session.status().stage) return;
  if (!session.status().error) return;
  switching = true;
  chats?.cancel();
  try {
    await session.close();
    if (quitting) return;
    sample = true;
    session = openLibrary();
    chats = openChats(session, store);
    switching = false;
    win?.reload();
    await session.start();
  } finally {
    switching = false;
  }
}
function connect(store: ModelStore) {
  const available = () => !quitting && !switching;
  const conversations = () => {
    if (!available()) throw Error("unavailable");
    return (chats ??= openChats(session, store));
  };
  const manage = modelService({
    store,
    catalog: huggingFace,
    busy: () => !!chats?.busy(),
    async pick() {
      const result = await dialog.showOpenDialog({
        properties: ["openFile"],
        filters: [{ name: "GGUF", extensions: ["gguf"] }],
      });
      return result.filePaths[0];
    },
  });
  ipcMain.on("ready", () => {
    session.send();
    session.index();
    void session.tick();
  });
  ipcMain.on("sync", (_, ids) => {
    if (available() && (ids === undefined || texts(ids)))
      void session.request(ids);
  });
  ipcMain.on("rebuild", () => {
    if (available() && session.canRebuild())
      void session.search.rebuild().catch(() => undefined);
  });
  ipcMain.on("settings", () => {
    if (!sample && session.status().error === "access")
      void shell.openExternal(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles",
      );
  });
  ipcMain.on("sample", () => void switchToSample(store));
  ipcMain.on("open", (_, id) => {
    if (!sample && isText(id) && /^[a-f0-9-]{36}$/i.test(id))
      void shell.openExternal("notes://showNote?identifier=" + id);
  });

  ipcMain.handle("chats", () => conversations().list());
  ipcMain.handle("remove-chat", (_, id) => conversations().remove(String(id)));
  ipcMain.handle("ask", (_, input) => conversations().ask(askInput(input)));
  ipcMain.on("cancel-answer", () => chats?.cancel());

  ipcMain.handle("models", () => manage.list());
  ipcMain.handle("import-model", () => manage.importFile());
  ipcMain.handle("download-model", (_, id, restart) =>
    manage.download(String(id), restart === true),
  );
  ipcMain.handle("pause-model", (_, id) => manage.pause(String(id)));
  ipcMain.handle("remove-model", (_, id) => manage.remove(String(id)));
  ipcMain.handle("find-models", (_, q) =>
    manage.search(String(q).slice(0, 100)),
  );
  ipcMain.handle("model-files", (_, repo) => manage.files(String(repo)));
  ipcMain.handle("add-model", (_, repo, file) =>
    manage.add(String(repo), String(file)),
  );

  ipcMain.handle("documents", () =>
    available() ? session.library.documents() : [],
  );
  ipcMain.handle("search", (_, q, folder, mode) =>
    available() && isText(q)
      ? session.search.find(
          q.slice(0, 500),
          isText(folder) ? folder : "",
          mode === "vector" || mode === "text" ? mode : "hybrid",
        )
      : [],
  );
}
app.whenReady().then(async () => {
  if (process.argv.includes("--check-search")) return checkSearch();
  if (process.argv.includes("--check-database")) return checkDatabase();
  const directory = await modelDirectory(
    root,
    app.getPath("appData"),
    app.isPackaged && !process.env.ELECTRON_RENDERER_URL,
  );
  connect(models(root, directory, probe));
  win = createWindow();
  if (process.env.NOTES_BACKGROUND === "1") win.showInactive();
  powerMonitor.on("suspend", () => session.suspend());
  powerMonitor.on("resume", () => void session.resume());
  setInterval(() => {
    if (!switching) void session.tick();
  }, 30000);
  if (process.env.ELECTRON_RENDERER_URL)
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(__dirname, "../renderer/index.html"));
});
app.on("window-all-closed", () => app.quit());
