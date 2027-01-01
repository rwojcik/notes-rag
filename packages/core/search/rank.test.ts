import { it, expect } from "vitest";
import { fuse } from "./rank";
it("combines ranks without repeating a fragment and returns at most five hits", () => {
  const hits = Array.from({ length: 8 }, (_, pos) => ({
    doc: "doc",
    pos,
    version: "1",
    content: String(pos),
  }));
  expect(fuse(hits, [hits[3]])).toEqual([
    hits[3],
    hits[0],
    hits[1],
    hits[2],
    hits[4],
  ]);
});
it("keeps both reasons for a hybrid match", () => {
  const hit = { doc: "a", pos: 0, version: "1", content: "abc" };
  expect(
    fuse([{ ...hit, lexical: true }], [{ ...hit, similarity: 0.87 }]),
  ).toEqual([{ ...hit, lexical: true, similarity: 0.87 }]);
});
