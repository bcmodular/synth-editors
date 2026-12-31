// Preload: exposes the TCP relay (main.cjs) to the page as window.wing, and the Claude relay and chat log as
// window.claude. Typed in src/desk/relay.ts and src/chat/relay.ts.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("wing", {
  host: () => ipcRenderer.invoke("wing:host"),
  setHost: (text) => ipcRenderer.invoke("wing:setHost", text),
  discover: (query) => ipcRenderer.invoke("wing:discover", query),
  testMode: () => ipcRenderer.invoke("wing:testMode"),
  identify: (query) => ipcRenderer.invoke("wing:identify", query),
  tcpSend: (bytes) => ipcRenderer.send("wing:tcpSend", bytes),
  tcpIsOpen: () => ipcRenderer.invoke("wing:tcpIsOpen"),
  onTcpData: (cb) => {
    const listener = (_e, bytes) => cb(bytes);
    ipcRenderer.on("wing:tcpData", listener);
    return () => ipcRenderer.removeListener("wing:tcpData", listener);
  },
  onTcpOpen: (cb) => {
    const listener = (_e, open) => cb(open);
    ipcRenderer.on("wing:tcpOpen", listener);
    return () => ipcRenderer.removeListener("wing:tcpOpen", listener);
  },
  onError: (cb) => {
    const listener = (_e, code) => cb(code);
    ipcRenderer.on("wing:error", listener);
    return () => ipcRenderer.removeListener("wing:error", listener);
  },
});

contextBridge.exposeInMainWorld("claude", {
  status: () => ipcRenderer.invoke("claude:status"),
  create: (request) => ipcRenderer.invoke("claude:create", request),
  log: (entry) => ipcRenderer.invoke("chat:log", entry),
});
