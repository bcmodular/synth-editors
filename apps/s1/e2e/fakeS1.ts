// A stand-in S-1 for the end-to-end tests, installed in the page before the app loads (after apps/jv2080/e2e/
// fakeJv.ts). It replaces navigator.requestMIDIAccess with one input and one output named `name`. The output records
// what the app sends; a program change on the pattern channel moves the fake to that pattern. The tests play the
// S-1's side with __fakeS1: cc() as a knob turned on its panel, pattern() as a pattern chosen on it (it sends the
// program change, as with Tx Program Change on), clock() as a beat of MIDI clock, and unplug() / plug() as the S-1
// going away and coming back (switched off and on).
//
// Playwright serialises this function into the page, so it must not use anything from outside it.
export interface FakeS1Init {
  name: string;
  channel: number; // 1–16: the S-1's synth channel
  pcChannel: number; // 1–16: its program change channel
}

export function installFakeS1(init: FakeS1Init) {
  type Listener = (e: { data: Uint8Array; timeStamp: number }) => void;
  const listeners = new Set<Listener>();
  const sent: number[][] = [];
  const sentAt: number[] = []; // each message's send time (Web MIDI's timestamp, or now)
  const state = { pattern: 0, connected: true };
  const port = (id: string, type: string) => ({
    id, name: init.name, manufacturer: "test", type, state: "connected", connection: "open", onstatechange: null,
    open: async () => undefined, close: async () => undefined,
  });
  const input = {
    ...port("fake-s1-in", "input"),
    onmidimessage: null as Listener | null,
    addEventListener: (t: string, fn: Listener) => t === "midimessage" && listeners.add(fn),
    removeEventListener: (t: string, fn: Listener) => t === "midimessage" && listeners.delete(fn),
  };
  const deliver = (bytes: number[], at = performance.now()) => {
    if (!state.connected) return;
    const e = { data: Uint8Array.from(bytes), timeStamp: at };
    input.onmidimessage?.(e);
    listeners.forEach((fn) => fn(e));
  };
  const output = {
    ...port("fake-s1-out", "output"),
    clear: () => undefined,
    send(data: ArrayLike<number>, timestamp?: number) {
      const m = Array.from(data);
      sent.push(m);
      sentAt.push(timestamp ?? performance.now());
      if (m[0] === (0xc0 | (init.pcChannel - 1))) state.pattern = m[1]!;
    },
  };
  const access = {
    inputs: new Map<string, typeof input>([[input.id, input]]),
    outputs: new Map([[output.id, output]]),
    sysexEnabled: true,
    onstatechange: null as null | (() => void),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  const cc = (num: number, value: number) => deliver([0xb0 | (init.channel - 1), num, value]);
  const pattern = (p: number) => {
    state.pattern = p;
    deliver([0xc0 | (init.pcChannel - 1), p]);
  };
  const clock = (bpm: number) => {
    const t0 = performance.now();
    for (let i = 0; i <= 24; i++) deliver([0xf8], t0 + (i * 60000) / bpm / 24);
  };
  const unplug = () => {
    state.connected = false;
    access.inputs.delete(input.id);
    access.onstatechange?.();
  };
  const plug = () => {
    state.connected = true;
    access.inputs.set(input.id, input);
    access.onstatechange?.();
  };
  Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access, configurable: true });
  (window as unknown as { __fakeS1: unknown }).__fakeS1 = { sent, sentAt, state, cc, pattern, clock, unplug, plug };
}
