import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { createServer } from "electron-vite";

const require = createRequire(import.meta.url);
const name = "Notes RAG Dev";
const version = require("electron/package.json").version;
const root = resolve(".build", "dev-" + version + "-3");
const app = join(root, name + ".app");
const executable = join("Contents", "MacOS", name);
if (!existsSync(join(app, executable))) {
  mkdirSync(root, { recursive: true });
  const copy = join(mkdtempSync(join(root, "stage-")), name + ".app");
  const original = resolve(dirname(require("electron")), "../..");
  execFileSync("ditto", [original, copy]);
  const plist = join(copy, "Contents", "Info.plist");
  for (const key of [
    "CFBundleExecutable",
    "CFBundleName",
    "CFBundleDisplayName",
    "CFBundleIdentifier",
  ]) {
    execFileSync("plutil", [
      "-replace",
      key,
      "-string",
      key === "CFBundleIdentifier" ? "local.notesrag.dev" : name,
      plist,
    ]);
  }
  renameSync(join(copy, "Contents/MacOS/Electron"), join(copy, executable));
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", copy]);
  execFileSync("codesign", ["--verify", "--deep", "--strict", copy]);
  renameSync(copy, app);
}
process.env.ELECTRON_EXEC_PATH = join(app, executable);
if (!process.argv.includes("--prepare")) await createServer({}, {});
