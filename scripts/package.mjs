import { packager } from "@electron/packager";
import { cp, mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
await mkdir(".build", { recursive: true });
const dir = await mkdtemp(".build/app-");
await mkdir(dir + "/scripts");
for (const name of [
  "out",
  "scripts/read.py",
  "runtime/postgres",
  "runtime/bge.gguf",
  "runtime/qwen.gguf",
  "scripts/bge",
])
  await cp(name, dir + "/" + name, { recursive: true, verbatimSymlinks: true });
await writeFile(
  dir + "/package.json",
  JSON.stringify({
    name: "notes-rag",
    version: "0.1.0",
    main: "out/main/index.js",
  }),
);
await packager({
  dir,
  name: "Notes RAG",
  appBundleId: "local.notesrag.desktop",
  electronVersion: require("electron/package.json").version,
  electronZipDir: process.env.ELECTRON_ZIP_DIR,
  platform: "darwin",
  arch: "arm64",
  asar: false,
  prune: false,
  overwrite: true,
  out: "dist",
});
