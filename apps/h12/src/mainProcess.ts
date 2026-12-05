// What the page asks of the Electron main process (electron/preload.cjs exposes it as window.h12Main): which of two
// AJAZZ decks to hand over next (only the main process sees their serial numbers), swapping them, and opening a
// synth's editor on the editor screen. The end-to-end tests put a stand-in at window.__h12Main (e2e/fakeDeck.ts).

// "single": the only deck. "left" and "right": two decks, by the serial numbers the main process keeps for each.
export type FaceRole = "single" | "left" | "right";

export interface MainProcess {
  wantDeck(role: FaceRole): Promise<void>; // the deck the next navigator.hid.requestDevice() returns
  swapDecks(): Promise<void>;
  openEditor(editor: string): Promise<string | undefined>; // what went wrong, if anything
}

type WithMain = { __h12Main?: MainProcess; h12Main?: MainProcess };

export const mainProcess = (): MainProcess | undefined => {
  const w = window as WithMain;
  return w.__h12Main ?? w.h12Main;
};
