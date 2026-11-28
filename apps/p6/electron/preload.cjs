// Preload: exposes the file access handled in main.cjs as window.p6Files (typed in src/files.ts).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("p6Files", {
  pickAudio: () => ipcRenderer.invoke("audio:pick"),
  openSet: () => ipcRenderer.invoke("set:open"),
  readSet: (dir) => ipcRenderer.invoke("set:read", dir),
  saveSet: (dir, json, files) => ipcRenderer.invoke("set:save", dir, json, files),
  openJson: () => ipcRenderer.invoke("json:open"),
  saveJson: (file, defaultName, text) => ipcRenderer.invoke("json:save", file, defaultName, text),
  findDrive: () => ipcRenderer.invoke("drive:find"),
  writeBanks: (job) => ipcRenderer.invoke("drive:write", job),
});
