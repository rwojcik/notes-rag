import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { once } from "node:events";
const home = await mkdtemp("/tmp/rag-release-");
const exe = resolve(process.argv[2], "Contents/MacOS/Notes RAG");
const ids = ["8B", "14B"].map((n) => "Qwen3-" + n + "-Q4_K_M");
const questions = [
  "O której odjeżdża pociąg do Gdańska?",
  "A kiedy odjeżdża pociąg?",
];
for (const [i, id] of ids.entries()) {
  const p = spawn(
    exe,
    [
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--proxy-server=http://127.0.0.1:1",
      "--remote-debugging-pipe",
    ],
    {
      cwd: home,
      env: {
        ...process.env,
        NODE_USE_ENV_PROXY: "1",
        HTTPS_PROXY: "http://127.0.0.1:1",
        HTTP_PROXY: "http://127.0.0.1:1",
        NO_PROXY: "",
        ELECTRON_RENDERER_URL: "",
        NOTES_SOURCE: "sample",
        NOTES_BACKGROUND: "1",
        NOTES_SAMPLE_HOME: home,
      },
      stdio: ["ignore", "pipe", "pipe", "pipe", "pipe"],
    },
  );
  const exit = once(p, "exit");
  let log = "",
    buf = "",
    seq = 0,
    sessionId;
  for (const s of [p.stdout, p.stderr]) s.on("data", (b) => (log += b));
  const pending = new Map();
  p.stdio[4].setEncoding("utf8").on("data", (b) => {
    const parts = (buf + b).split("\0");
    buf = parts.pop();
    for (const x of parts) {
      const m = JSON.parse(x);
      pending.get(m.id)?.(m);
      pending.delete(m.id);
    }
  });
  const call = (method, params = {}) =>
    new Promise((ok, fail) => {
      const id = ++seq;
      const timer = setTimeout(() => fail(Error(method)), 15000);
      pending.set(id, (m) => {
        clearTimeout(timer);
        m.error ? fail(Error(m.error.message)) : ok(m.result);
      });
      p.stdio[3].write(
        JSON.stringify({ id, method, params, sessionId }) + "\0",
      );
    });
  async function until(test) {
    for (let j = 0; j < 480 && p.exitCode === null; j++) {
      const v = await test();
      if (v) return v;
      await wait(250);
    }
    throw Error("Timeout " + test);
  }
  const js = async (expression) => {
    const v = await call("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    if (v.exceptionDetails)
      throw Error(v.exceptionDetails.exception.description);
    return v.result.value;
  };
  const check = (expression) =>
    until(() => js(expression)).catch(() => {
      throw Error(expression);
    });
  const set = (selector, value) =>
    js(
      `{const el=document.querySelector('${selector}');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))}`,
    );
  try {
    const target = await until(async () =>
      (await call("Target.getTargets")).targetInfos.find(
        (t) => t.type === "page" && t.url.startsWith("file:"),
      ),
    );
    sessionId = (
      await call("Target.attachToTarget", {
        targetId: target.targetId,
        flatten: true,
      })
    ).sessionId;
    await call("Network.enable");
    await call("Network.emulateNetworkConditions", {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await check(
      "!!document.querySelector('.note-title') && !!document.querySelector('.modes button:last-child:enabled')",
    );
    await js("document.querySelector('nav button:nth-child(2)').click()");
    await check(
      `!!document.querySelector('.tools select option[value="${id}"]')`,
    );
    if (i) {
      await check("!!document.querySelector('.thread button')");
      await set(".chat aside input", "xyzzy");
      await check("!document.querySelector('.thread button')");
      await set(".chat aside input", "Gdańska");
      await check("!!document.querySelector('.thread button')");
      await js("document.querySelector('.thread button').click()");
      await check(
        "document.querySelector('details mark')?.textContent.includes('8:15')",
      );
      await js("document.querySelector('summary').click()");
      await check("document.querySelector('details').open");
    } else await set(".tools select", "dsample-0");
    await set(".tools select:nth-child(2)", id);
    await set("textarea", questions[i]);
    await check("!!document.querySelector('.composer button:enabled')");
    await js("document.querySelector('.composer button').click()");
    await check(
      `document.querySelectorAll('.turn')[${i}]?.querySelector('details mark')?.textContent.includes('8:15')`,
    );
    const chats = JSON.parse(await readFile(home + "/chats.json", "utf8"));
    assert.deepEqual(
      chats[0].turns.map((t) => t.model),
      ids.slice(0, i + 1),
    );
  } finally {
    if (p.exitCode === null) p.kill("SIGTERM");
    const [code] = await exit;
    if (code) console.error(log.slice(-500));
    assert.equal(code, 0);
  }
  log += await readFile(home + "/database/postgres.log", "utf8");
  for (const token of ["Motławą", "8:15", "pociąg", "Gdańska"])
    assert(!log.toLowerCase().includes(token.toLowerCase()));
  console.log(id, "OK");
}
await rm(home, { recursive: true });
