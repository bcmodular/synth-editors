// A stand-in P-6 for the end-to-end tests, installed in the page before the app loads (after the JV-2080's fakeJv.ts):
// navigator.requestMIDIAccess gets one output named `name` that records every message it's sent. The P-6 has no SysEx
// and answers nothing, so that's all it needs to do.
//
// Playwright serialises this function into the page, so it must not use anything from outside it.
export interface FakeP6Init {
  name: string;
}

export function installFakeP6(init: FakeP6Init) {
  const sent: number[][] = [];
  const output = {
    id: "fake-p6-out", name: init.name, manufacturer: "test", type: "output", state: "connected", connection: "open",
    onstatechange: null, open: async () => undefined, close: async () => undefined,
    send: (data: ArrayLike<number>) => void sent.push(Array.from(data)),
  };
  const access = {
    sysexEnabled: true,
    inputs: new Map(),
    outputs: new Map([[output.id, output]]),
    onstatechange: null,
  };
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access, configurable: true });
  (window as unknown as { __fakeP6: unknown }).__fakeP6 = { sent };
}
