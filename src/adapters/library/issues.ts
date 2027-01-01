import type { SourceIssue } from "../../../packages/core/library";
export function readerIssue(code: unknown, stderr: string): SourceIssue {
  if (code === 71) return "access";
  if (code === 72) return "notesMissing";
  if (code === "ENOENT" || /xcrun:|xcode-select:/.test(stderr))
    return "pythonMissing";
  return code === 73 ? "decode" : "notesUnavailable";
}
