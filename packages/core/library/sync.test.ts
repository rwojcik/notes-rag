import { it, expect, vi } from "vitest";
import { scheduler } from "./scheduler";
import type { NoteSource, Snapshot } from "./ports";
import { syncService, type SyncStatus } from "./sync";

it("suspend and missed intervals", async () => {
  let t = 0;
  const run = vi.fn(async () => {});
  const s = scheduler(run, () => t);
  await Promise.all([s.sync(), s.sync(true)]);
  t = 1799999;
  await s.sync();
  expect(run).toHaveBeenCalledTimes(1);
  t++;
  await s.sync();
  expect(run).toHaveBeenCalledTimes(2);
  s.suspend();
  t *= 8;
  await s.sync(true);
  expect(run).toHaveBeenCalledTimes(2);
  await s.resume();
  await s.sync();
  expect(run).toHaveBeenCalledTimes(3);
});
function setup(read: NoteSource["read"], selected = ["a"], initial?: string[]) {
  const library = {
    state: vi.fn(async () => ({
      selected,
      updated: selected.length ? "2026-01-01" : null,
    })),
    fingerprints: vi.fn(async () => ({ n: "1" })),
    save: vi.fn(async () => {}),
  };
  const notify = vi.fn<(s: SyncStatus) => void>();
  const locale = vi.fn(() => "pl");
  const sync = syncService({
    library,
    source: { read },
    initial,
    locale,
    notify,
  });
  expect(locale).not.toHaveBeenCalled();
  return { library, notify, sync };
}
const folder = (id: string) => ({ id, label: id });
it("passes known fingerprints and saves the selected folders", async () => {
  const data: Snapshot = { folders: [folder("b"), folder("a")], notes: [] };
  const read = vi.fn(async () => data);
  const { sync, library } = setup(read);
  await sync.tick();
  expect(read).toHaveBeenCalledWith(["a"], { n: "1" });
  expect(library.save).toHaveBeenCalledWith(data, ["a"]);
  expect(sync.status()).toMatchObject({
    error: "",
    stage: "",
    folders: [folder("a"), folder("b")],
  });
});
it("never treats an incomplete read as an empty library", async () => {
  const none = setup(async () => ({ folders: [], notes: [] }));
  await none.sync.tick();
  expect(none.library.save).not.toHaveBeenCalled();
  expect(none.sync.status().error).toBe("decode");

  const lost = setup(async () => ({ folders: [folder("b")], notes: [] }));
  await lost.sync.tick();
  expect(lost.library.save).not.toHaveBeenCalled();
  expect(lost.sync.status().error).toBe("foldersMissing");
});
it("pauses automatic reads after losing access and retries on request", async () => {
  let t = 0;
  const read = vi.fn<NoteSource["read"]>().mockRejectedValue(Error("access"));
  const { library } = setup(read);
  const sync = syncService({
    library,
    source: { read },
    notify: () => {},
    now: () => t,
  });
  await sync.tick();
  expect(sync.status().error).toBe("access");
  t += 1800000;
  await sync.tick();
  expect(read).toHaveBeenCalledTimes(1);
  await sync.request();
  expect(read).toHaveBeenCalledTimes(2);
  expect(library.save).not.toHaveBeenCalled();
});
it("asks before the first read of private notes", async () => {
  const read = vi.fn(async () => ({ folders: [folder("a")], notes: [] }));
  const { sync, library } = setup(read, []);
  await sync.tick();
  expect(sync.status().connectNeeded).toBe(true);
  expect(read).not.toHaveBeenCalled();
  await sync.request();
  expect(read).toHaveBeenCalledTimes(1);
  expect(library.save).not.toHaveBeenCalled();
  await sync.request(["a"]);
  expect(library.save).toHaveBeenCalledTimes(1);
});
