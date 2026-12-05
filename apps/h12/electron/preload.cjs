// What the page may ask of the main process (src/mainProcess.ts): which AJAZZ deck to hand over next, swapping the
// two decks, and opening a synth's editor on the editor screen.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("h12Main", {
  wantDeck: (role) => ipcRenderer.invoke("deck:want", role),
  swapDecks: () => ipcRenderer.invoke("deck:swap"),
  openEditor: (editor) => ipcRenderer.invoke("editor:open", editor),
});
