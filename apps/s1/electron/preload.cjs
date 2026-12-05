// Preload: the library and the S-1's drive (handled in main.cjs), as window.s1Files.
const { contextBridge, ipcRenderer } = require("electron");

const on = (channel, cb) => {
  const listener = (_e, ...args) => cb(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("s1Files", {
  choose: () => ipcRenderer.invoke("lib:choose"),
  open: (dir) => ipcRenderer.invoke("lib:open", dir),
  backups: () => ipcRenderer.invoke("lib:backups"),
  readBackup: (rel) => ipcRenderer.invoke("lib:readBackup", rel),
  reveal: (rel) => ipcRenderer.invoke("lib:reveal", rel),
  onChanged: (cb) => on("lib:changed", cb),
  driveState: () => ipcRenderer.invoke("drive:state"),
  importBackup: () => ipcRenderer.invoke("drive:import"),
  eject: () => ipcRenderer.invoke("drive:eject"),
  onDrive: (cb) => on("drive:changed", cb),
});
