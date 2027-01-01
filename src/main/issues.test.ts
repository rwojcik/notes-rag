import { expect, it } from "vitest";
import { readerIssue } from "../adapters/library/issues";
import { syncIssue } from "../../packages/core/library";
import { messages } from "../renderer/src/locale";

it.each([
  [71, "access"],
  [72, "notesMissing"],
  [73, "decode"],
  [74, "notesUnavailable"],
  ["ENOENT", "pythonMissing"],
  [1, "notesUnavailable"],
] as const)("maps reader exit %s", (code, expected) => {
  const issue = readerIssue(code, "");
  expect(issue).toBe(expected);
  expect(syncIssue(Error(issue), true)).toBe(expected);
  for (const t of Object.values(messages)) expect(t[issue]).toBeTruthy();
});
it("distinguishes database errors from reader failures", () => {
  expect(syncIssue(Error(), false)).toBe("database");
  expect(syncIssue(Object.assign(Error(), { code: "53100" }), false)).toBe(
    "diskFull",
  );
  expect(readerIssue(1, "xcode-select: error")).toBe("pythonMissing");
});
