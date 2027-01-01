import { expect, it } from "vitest";
import { score, summarize } from "./score";

const hit = (pos: number, content: string) => ({
  doc: "a",
  version: "1",
  pos,
  content,
});
it("counts whole quotes and shows quotes cut between fragments", () => {
  const expected = [{ doc: "a", start: 3, end: 7 }];
  const cut = [hit(5, "fghij"), hit(0, "abcde")];
  expect(score(cut, expected)).toMatchObject({ hit5: 0, rr: 0, joined: [2] });
  const whole = [hit(20, "xyz"), hit(2, "cdefgh")];
  expect(score(whole, expected)).toMatchObject({ hit1: 0, hit5: 1, rr: 0.5 });
  expect(
    summarize([
      { expected, hits: whole, ms: 4 },
      { expected: [], hits: [], ms: 90 },
    ]),
  ).toMatchObject({ questions: 1, hit5: 1, mrr: 0.5, ms: 4 });
});
