const { app } = require("electron");
const { mkdtempDisposableSync } = require("node:fs");
const { join } = require("node:path");
const child = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");
const assert = require("node:assert/strict");
const temp = mkdtempDisposableSync(join(app.getPath("temp"), "notes-test-"));
app.setPath("appData", temp.path);
process.on("exit", () => temp.remove());
app.setAppPath(process.cwd());
delete process.env.NOTES_SOURCE;
process.env.NOTES_BACKGROUND = "1";
let reads = 0;
const original = child.execFile;
child.execFile = function (file, ...args) {
  if (file !== "/usr/bin/python3") return original(file, ...args);
  reads++;
  setImmediate(() => args.at(-1)(Object.assign(Error(), { code: 71 }), "", ""));
  return { stdin: { on() {}, end() {} } };
};
syncBuiltinESMExports();
app.once("browser-window-created", (_, win) => {
  win.webContents.once("did-finish-load", async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    async function wait(code) {
      for (let i = 0; i < 120; i++) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (await js(code).catch(() => false)) return;
      }
      throw Error(code);
    }
    try {
      await wait("!!document.querySelector('footer > button.primary:enabled')");
      assert.equal(reads, 0);
      await js("document.querySelector('footer > button.primary').click()");
      await wait("!!document.querySelector('dialog[open] .primary')");
      assert.equal(reads, 1);
      await js(
        "document.querySelector('dialog[open] button:nth-last-child(2)').click()",
      );
      await wait(
        "document.querySelectorAll('input[type=checkbox]').length===3 && !document.querySelector('dialog[open]')",
      );
      assert.equal(reads, 1);
      await wait(
        "document.querySelector('.modes button:last-child:enabled[aria-pressed=true]')!==null && document.querySelectorAll('.note-title').length===18",
      );
      await wait(
        "window.notes.search('What ingredients do I need for bread?', 'Dom','vector').then(rows=>rows[0]?.title.includes('Chleb') && rows[0]?.match===0 && rows.every(r=>r.folder==='Dom' && Number.isFinite(r.similarity) && !r.lexical))",
      );
      await js("document.querySelector('.modes button').click()");
      await js(
        `const input=document.querySelector('.column input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Próba 22');input.dispatchEvent(new Event('input',{bubbles:true}))`,
      );
      await wait(
        "document.querySelector('article .matched mark')!==null && document.querySelector('article section').scrollTop>0 && !!document.querySelector('.reasons')",
      );
      await js("document.querySelector('footer > button').click()");
      await wait(
        "document.querySelector('dialog[open] dd:nth-of-type(2)')?.textContent==='18'",
      );
      await js("document.querySelector('dialog[open] .primary').click()");
      await wait("!!document.querySelector('dialog[open] progress')");
      await wait(
        "!!document.querySelector('dialog[open] .primary:enabled') && !document.querySelector('dialog[open] progress')",
      );
      await js(
        "document.querySelector('dialog[open]').close();document.querySelector('.modes button:last-child').click()",
      );
      await wait("!!document.querySelector('.reasons span:nth-child(2)')");
      assert.equal(reads, 1);
      console.log("OK");
    } catch (e) {
      console.error(e);
      process.exitCode = 1;
    }
    app.quit();
  });
});
require("../out/main/index.js");
