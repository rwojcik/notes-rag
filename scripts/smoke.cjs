const { app } = require("electron");
const { execFileSync } = require("node:child_process");
process.env.NOTES_BACKGROUND = "1";
app.setAppPath(process.cwd());
app.on("browser-window-created", (_, win) => {
  win.webContents.on("did-finish-load", async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 200));
      if (await js("!!document.querySelector('[role=alert]')")) {
        console.error(
          await js("document.querySelector('[role=alert]').textContent"),
        );
        break;
      }
      if (
        await js(
          "!!document.querySelector('input[type=checkbox]') && !document.querySelector('.primary').disabled",
        )
      ) {
        console.log(
          "READY",
          await js("document.querySelectorAll('input[type=checkbox]').length"),
        );
        console.log(
          execFileSync("pmset", ["-g", "assertions"], { encoding: "utf8" })
            .split("\n")
            .filter((l) => l.includes("pid " + process.pid + "(")),
        );
        app.quit();
        return;
      }
    }
    process.exitCode = 1;
    app.quit();
  });
});
require("../out/main/index.js");
