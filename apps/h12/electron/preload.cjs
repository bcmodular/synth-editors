// What the page may ask of the main process (src/mainProcess.ts): which AJAZZ deck to hand over next, swapping the
// two decks, and opening a synth's editor on the editor screen.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("h12Main", {
  takeDeck: (role) => ipcRenderer.invoke("deck:take", role),
  swapDecks: () => ipcRenderer.invoke("deck:swap"),
  openEditor: (editor) => ipcRenderer.invoke("editor:open", editor),
});

// The Wing Rack, for the deck's Playback keys (wing.cjs; src/mainProcess.ts › WingRelay).
contextBridge.exposeInMainWorld("h12Wing", {
  find: () => ipcRenderer.invoke("wing:find"),
  send: (packets) => ipcRenderer.send("wing:send", packets),
  onMessage: (cb) => {
    const listener = (_e, bytes) => cb(bytes);
    ipcRenderer.on("wing:message", listener);
    return () => ipcRenderer.removeListener("wing:message", listener);
  },
});

// Reaper's web remote, for the same keys (reaper.cjs; src/mainProcess.ts › ReaperRemote).
contextBridge.exposeInMainWorld("h12Reaper", {
  ask: (host, path) => ipcRenderer.invoke("reaper:ask", host, path),
});
