import { readFile, rename, writeFile } from "node:fs/promises";
import type { ConversationRepository } from "../../../packages/core/conversations";

export function history(path: string): ConversationRepository {
  return {
    async read() {
      return JSON.parse(
        await readFile(path, "utf8").catch((e) => {
          if (e.code === "ENOENT") return "[]";
          throw e;
        }),
      );
    },
    async write(chats) {
      await writeFile(path + ".tmp", JSON.stringify(chats), { mode: 0o600 });
      await rename(path + ".tmp", path);
    },
  };
}
