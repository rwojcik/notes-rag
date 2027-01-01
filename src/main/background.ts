import type { App, BrowserWindow } from "electron";

export function keepInBackground(app: App) {
  app.setActivationPolicy?.("prohibited");
  app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
  app.on("browser-window-created", (_, window: BrowserWindow) => {
    window.setOpacity(0);
    window.setIgnoreMouseEvents(true);
    window.setAlwaysOnTop(true, "normal", -1);
    window.webContents.setBackgroundThrottling(false);
  });
}
