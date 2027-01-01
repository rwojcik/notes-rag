import { fork, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import type { TextGenerator } from "../../../packages/core/conversations";

type Reply = { first?: true; value?: unknown; rss?: number; failed?: true };
export function localModel(
  root: string,
  signal: AbortSignal,
  path = process.env.NOTES_GGUF || join(root, "runtime/qwen.gguf"),
  metrics?: (data: { firstMs: number; rss: number }) => void,
): TextGenerator {
  let child: ChildProcess | undefined;
  function start() {
    return fork(join(root, "scripts/bge/answer.mjs"), [path], {
      execArgv: [],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: [
        "ignore",
        "ignore",
        process.env.RAG_DEBUG ? "inherit" : "ignore",
        "ipc",
      ],
    });
  }
  function close() {
    child?.kill();
    child = undefined;
  }
  return {
    close,
    run: (task) =>
      new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const begun = performance.now();
        const worker = (child ??= start());
        const timer = setTimeout(fail, 180000);
        function detach() {
          clearTimeout(timer);
          signal.removeEventListener("abort", fail);
          worker.off("error", fail).off("exit", fail).off("message", receive);
        }
        function fail() {
          detach();
          close();
          reject(Error("Generation failed"));
        }
        function receive(data: Reply) {
          if (data.first) {
            metrics?.({ firstMs: performance.now() - begun, rss: 0 });
            return;
          }
          if (data.failed) return fail();
          detach();
          metrics?.({ firstMs: 0, rss: data.rss ?? 0 });
          resolve(data.value);
        }
        signal.addEventListener("abort", fail);
        worker.on("error", fail).on("exit", fail).on("message", receive);
        worker.send(task);
      }),
  };
}
