// What the page asks of the Electron main process (electron/preload.cjs exposes it as window.h12Main): handing over
// a deck, the only one or the left or right of two (only the main process sees their serial numbers), swapping them,
// opening a synth's editor on the editor screen, and reaching the Wing Rack. The end-to-end tests put a stand-in at window.__h12Main (e2e/fakeDeck.ts).

// "single": the only deck. "left" and "right": two decks, by the serial numbers the main process keeps for each.
export type FaceRole = "single" | "left" | "right";

export interface MainProcess {
  // Runs window.__h12TakeDeck as a user gesture (navigator.hid.requestDevice() needs one), with the deck for `role`
  // as the one requestDevice() returns.
  takeDeck(role: FaceRole): Promise<void>;
  swapDecks(): Promise<void>;
  openEditor(editor: string): Promise<string | undefined>; // what went wrong, if anything
}

// The Wing Rack, over OSC (electron/wing.cjs, exposed as window.h12Wing): the main process finds it and moves bytes;
// what they mean is in core/wingPlayback.ts. The end-to-end tests keep it, pointed at a fake desk.
export interface WingRelay {
  find(): Promise<string | null>; // the desk's address, or null if none answered
  send(packets: Uint8Array[]): void;
  onMessage(listener: (bytes: Uint8Array) => void): () => void;
}

type WithMain = { __h12Main?: MainProcess; h12Main?: MainProcess };

export const mainProcess = (): MainProcess | undefined => {
  const w = window as WithMain;
  return w.__h12Main ?? w.h12Main;
};

export const wingRelay = (): WingRelay | undefined => (window as { h12Wing?: WingRelay }).h12Wing;
