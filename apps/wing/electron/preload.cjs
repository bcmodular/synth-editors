// Preload: exposes the UDP relay (main.cjs) to the page as window.wing. Typed in src/desk/relay.ts.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("wing", {
  host: () => ipcRenderer.invoke("wing:host"),
  setHost: (text) => ipcRenderer.invoke("wing:setHost", text),
  discover: (query) => ipcRenderer.invoke("wing:discover", query),
  testMode: () => ipcRenderer.invoke("wing:testMode"),
  send: (bytes) => ipcRenderer.send("wing:send", bytes),
  onError: (cb) => {
    const listener = (_e, code) => cb(code);
    ipcRenderer.on("wing:error", listener);
    return () => ipcRenderer.removeListener("wing:error", listener);
  },
  onMessage: (cb) => {
    const listener = (_e, bytes) => cb(bytes);
    ipcRenderer.on("wing:message", listener);
    return () => ipcRenderer.removeListener("wing:message", listener);
  },
});
