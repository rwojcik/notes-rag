import { fork } from "node:child_process";
import { join } from "node:path";
import type { Embedder } from "../../../packages/core/search";
type Request = string | { count: string[] };
export function bge(root: string): Embedder {
  let child: ReturnType<typeof fork> | undefined;
  let tail = Promise.resolve();
  let closed = false;
  async function run(request: Request, size: number) {
    if (closed) throw Error("BGE closed");
    if (!child) {
      const proc = fork(
        join(root, "scripts/bge/worker.mjs"),
        [join(root, "runtime/bge.gguf")],
        { execArgv: [], env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } },
      );
      child = proc;
      proc.once("exit", () => {
        if (child === proc) child = undefined;
      });
    }
    const proc = child;
    return new Promise<number[]>((resolve, reject) => {
      const timer = setTimeout(() => {
        proc.kill();
        failed();
      }, 90000);
      function cleanup() {
        clearTimeout(timer);
        proc.off("exit", failed);
        proc.off("error", failed);
        proc.off("message", received);
      }
      function failed() {
        cleanup();
        reject(Error("BGE-M3 unavailable"));
      }
      function received(v: unknown) {
        cleanup();
        if (Array.isArray(v) && v.length === size) resolve(v);
        else failed();
      }
      proc.once("message", received).once("error", failed).once("exit", failed);
      proc.send(request);
    });
  }
  function queue(request: Request, size: number) {
    const result = tail.then(() => run(request, size));
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  return {
    embed: (text) => queue(text, 1024),
    count: (texts) => queue({ count: texts }, texts.length),
    close() {
      closed = true;
      child?.kill();
    },
  };
}
