const { app } = require("electron");
const { mkdtempDisposableSync } = require("node:fs");
process.env.NOTES_SOURCE = "sample";
process.env.NOTES_BACKGROUND = "1";
const temp = mkdtempDisposableSync("/tmp/notes-chat-");
process.on("exit", () => temp.remove());
app.setAppPath(process.cwd());
app.setPath("appData", temp.path);
let reload = false;
app.on("browser-window-created", (_, win) => {
  const js = (code) => win.webContents.executeJavaScript(code);
  async function until(code) {
    for (let i = 0; i < 240; i++) {
      if (await js(code)) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw Error(code + " " + (await js("document.body.innerText.slice(-400)")));
  }
  win.webContents.on("did-finish-load", async () => {
    try {
      await until("document.querySelector('.note-title')");
      await js("document.querySelector('nav button:nth-child(3)').click()");
      await until("document.querySelectorAll('.modelrow').length>=3");
      await js("document.querySelector('nav button:nth-child(2)').click()");
      await until(
        "document.querySelector('.tools select option[value=dsample-0]')&&document.querySelector('.tools select:nth-child(2)').value",
      );
      if (reload) {
        await until("document.querySelector('.thread button')");
        await js("document.querySelector('.thread button').click()");
        await until(
          "document.querySelector('details mark')?.textContent.includes('8:15')",
        );
        console.log("Chat restored with verified quote");
        app.quit();
        return;
      }
      await js(`for(const [el,value] of [[document.querySelector('.tools select'),'dsample-0'],[document.querySelector('textarea'),'O której odjeżdża pociąg do Gdańska?']]){
Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value)
el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
}`);
      await until("document.querySelector('.composer button:enabled')");
      await js("document.querySelector('.composer button').click()");
      await until(
        "document.querySelector('details mark')?.textContent.includes('8:15')",
      );
      reload = true;
      win.reload();
    } catch (e) {
      console.error(e);
      process.exitCode = 1;
      app.quit();
    }
  });
});
require("../out/main/index.js");
