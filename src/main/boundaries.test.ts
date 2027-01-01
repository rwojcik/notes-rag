import { ESLint } from "eslint";
import { expect, it } from "vitest";

const eslint = new ESLint();
it.each([
  ["packages/core/search/x.ts", "node:fs", false],
  ["packages/core/search/x.ts", "electron", false],
  ["packages/core/search/x.ts", "react", false],
  ["packages/core/search/x.ts", "../../../src/adapters/database", false],
  ["packages/core/search/x.ts", "../library", false],
  ["packages/core/library/x.ts", "../search/ports", false],
  ["packages/core/conversations/x.ts", "../models", false],
  ["packages/core/models/x.ts", "../client", false],
  ["packages/core/search/x.ts", "../shared", true],
  ["packages/core/search/x.ts", "./ports", true],
  ["packages/core/shared/x.ts", "../library", false],
  ["packages/core/client.ts", "./library", true],
  ["packages/core/client.ts", "./library/ports", false],
  ["src/adapters/search/x.ts", "electron", false],
  ["src/adapters/search/x.ts", "../../main/index", false],
  ["src/adapters/search/x.ts", "../library/documents", false],
  ["src/adapters/search/x.ts", "../../../packages/core/library", false],
  ["src/adapters/search/x.ts", "../../../packages/core/search/ports", false],
  ["src/adapters/search/x.ts", "../../../packages/core/search", true],
  ["src/adapters/search/x.ts", "../connection", true],
  ["src/adapters/search/x.ts", "node:fs", true],
  ["src/adapters/database.ts", "./search/passages", true],
  ["src/renderer/src/x.tsx", "../../adapters/database", false],
  ["src/renderer/src/x.tsx", "node:fs", false],
  ["src/renderer/src/x.tsx", "../../../packages/core/client", true],
  ["src/renderer/src/x.tsx", "../../../packages/core/search/service", false],
  ["src/main/index.ts", "../../packages/core/library/service", false],
  ["src/main/index.ts", "../../packages/core/library", true],
])("%s importing %s", async (filePath, name, allowed) => {
  const [result] = await eslint.lintText(`import "${name}";\n`, { filePath });
  expect(result.errorCount === 0).toBe(allowed);
});
