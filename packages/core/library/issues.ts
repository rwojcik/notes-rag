export type SourceIssue =
  "access" | "notesMissing" | "pythonMissing" | "decode" | "notesUnavailable";
export type SyncIssue =
  SourceIssue | "foldersMissing" | "database" | "diskFull";
export function syncIssue(error: unknown, reading: boolean): SyncIssue {
  if (error instanceof Error) {
    if ("code" in error && (error.code === "ENOSPC" || error.code === "53100"))
      return "diskFull";
    switch (error.message) {
      case "access":
      case "notesMissing":
      case "pythonMissing":
      case "decode":
      case "notesUnavailable":
      case "foldersMissing":
        return error.message;
    }
  }
  return reading ? "decode" : "database";
}
