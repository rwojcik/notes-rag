import { syncIssue, type SyncIssue } from "./issues";
import type { Library } from "./service";
import type { Folder, NoteSource } from "./ports";
import { scheduler } from "./scheduler";

export type SyncStatus = {
  connectNeeded: boolean;
  manual: boolean;
  folders: Folder[];
  selected: string[];
  updated: string | null;
  error: SyncIssue | "";
  stage: string;
};
export function syncService({
  library,
  source,
  initial,
  locale,
  notify,
  now = Date.now,
}: {
  library: Pick<Library, "state" | "fingerprints" | "save">;
  source: NoteSource;
  initial?: string[];
  locale?: () => string;
  notify: (status: SyncStatus) => void;
  now?: () => number;
}) {
  let status: SyncStatus = {
    connectNeeded: false,
    manual: false,
    folders: [],
    selected: [],
    updated: null,
    error: "",
    stage: "",
  };
  let requested: string[] | undefined,
    closed = false;
  function set(patch: Partial<SyncStatus>) {
    status = { ...status, ...patch };
    notify(status);
  }
  async function run() {
    const { manual, error, connectNeeded } = status;
    if (closed || (!manual && (connectNeeded || error === "access"))) return;
    set({ error: "", stage: "connecting" });
    let reading = false,
      failure: SyncIssue | "" = "";
    try {
      const state = await library.state();
      const waiting =
        !initial &&
        !manual &&
        !state.updated &&
        !state.selected.length &&
        !status.folders.length;
      set({ ...state, connectNeeded: waiting });
      if (waiting || closed) return;
      const ids =
        (manual ? requested : undefined) ??
        (initial && !state.updated ? initial : state.selected);
      const known = await library.fingerprints();
      reading = true;
      set({ stage: "reading" });
      const data = await source.read(ids, known);
      if (
        !data.folders.length ||
        data.notes.some((n) => !ids.includes(n.folder))
      )
        throw Error("decode");
      const folders = data.folders
        .slice()
        .sort((a, b) => a.label.localeCompare(b.label, locale?.()));
      set({ folders });
      if (ids.some((id) => !folders.some((f) => f.id === id)))
        throw Error("foldersMissing");
      reading = false;
      if (closed || (!ids.length && !(manual && requested))) return;
      set({ stage: "saving · " + data.notes.length });
      await library.save(data, ids);
      set({ selected: ids, updated: new Date(now()).toISOString() });
    } catch (e) {
      failure = syncIssue(e, reading);
    } finally {
      if (!failure || failure === "foldersMissing") requested = undefined;
      set({ error: failure, stage: "" });
      status = { ...status, manual: false };
    }
  }
  const timer = scheduler(run, now);
  return {
    status: () => status,
    tick: () => timer.sync(),
    suspend: timer.suspend,
    resume: timer.resume,
    start: () => timer.sync(true),
    request(ids?: string[]) {
      if (
        status.stage ||
        ids?.some((id) => !status.folders.some((f) => f.id === id))
      )
        return Promise.resolve();
      requested = ids ?? (status.error ? requested : undefined);
      status = { ...status, manual: true };
      return timer.sync(true);
    },
    close() {
      closed = true;
    },
  };
}
