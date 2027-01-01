import { expect, it } from "vitest";
import { plan } from "./plan";

const doc = (id: string, version = "1", folder = "f") => ({
  id,
  version,
  folder,
});
it("finds removed, moved and outdated notes", () => {
  const docs = [
    doc("same"),
    doc("moved", "1", "g"),
    doc("edited", "2", "g"),
    doc("new"),
    doc("resplit"),
  ];
  const indexed = ["same", "moved", "edited", "gone", "resplit"].map((id) => ({
    ...doc(id),
    chunking: id === "resplit" ? "old" : "t",
  }));
  const result = plan(docs, indexed, "t");
  expect(result.removed).toEqual(["gone"]);
  expect(result.moved.map((d) => d.id)).toEqual(["moved"]);
  expect(result.outdated).toEqual(["edited", "new", "resplit"]);
  expect([...result.searchable]).toEqual(["same", "moved", "resplit"]);
});
