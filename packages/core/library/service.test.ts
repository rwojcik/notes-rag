import { expect, it, vi } from "vitest";
import type { DocumentRepository } from "./ports";
import { libraryService } from "./service";

it("announces a change only after the notes are saved", async () => {
  const events: string[] = [];
  const save = vi.fn<DocumentRepository["save"]>(async () => {
    events.push("saved");
  });
  const library = libraryService({
    repository: { save } as unknown as DocumentRepository,
    changed: () => events.push("changed"),
  });
  const data = { folders: [], notes: [] };
  await library.save(data, ["f"]);
  expect(save).toHaveBeenCalledWith(data, ["f"]);
  expect(events).toEqual(["saved", "changed"]);

  save.mockRejectedValueOnce(Error("disk"));
  await expect(library.save(data, ["f"])).rejects.toThrow("disk");
  expect(events).toHaveLength(2);
});
