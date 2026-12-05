// What the page asks of the Electron main process (electron/preload.cjs exposes it as window.h12Main): handing over
// a deck, the only one or the left or right of two (only the main process sees their serial numbers), swapping them,
// and opening a synth's editor on the editor screen. The end-to-end tests put a stand-in at window.__h12Main (e2e/fakeDeck.ts).

// "single": the only deck. "left" and "right": two decks, by the serial numbers the main process keeps for each.
export type FaceRole = "single" | "left" | "right";

export interface MainProcess {
  // Runs window.__h12TakeDeck as a user gesture (navigator.hid.requestDevice() needs one), with the deck for `role`
  // as the one requestDevice() returns.
  takeDeck(role: FaceRole): Promise<void>;
  swapDecks(): Promise<void>;
  openEditor(editor: string): Promise<string | undefined>; // what went wrong, if anything
}

type WithMain = { __h12Main?: MainProcess; h12Main?: MainProcess };

export const mainProcess = (): MainProcess | undefined => {
  const w = window as WithMain;
  return w.__h12Main ?? w.h12Main;
};
