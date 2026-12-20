// A stand-in for AJAZZ AKP153E decks over WebHID (src/core/deckProtocol.ts): replaces navigator.hid with one deck
// (or two, or none: the first is the left one, as the main process would have it), records the commands the app sends and the images it draws per key, and presses keys. It also
// stands in for the main process's part (src/mainProcess.ts, as window.__h12Main): handing the decks over as left and
// right, swapping them, and the editors asked for. Self-contained (no imports, no closures over module scope): it is
// stringified into the page.

export interface FakeDeckInit {
  productId?: number; // 0x1010 (rev 1, 512-byte reports) by default; 0x3010 is rev 2 (1024)
  plugged?: boolean; // plugged in at start-up (default true)
  count?: number; // how many decks (default 1)
  slowOpens?: number; // how many opens fail after each plug-in, as a deck just plugged in may (default 0)
}

export function fakeHid(init: FakeDeckInit) {
  type Listener = (e: unknown) => void;
  const productId = init.productId ?? 0x1010;
  const packet = productId === 0x3010 ? 1024 : 512;
  const hidListeners: Record<string, Listener[]> = { connect: [], disconnect: [] };
  const text = (d: Uint8Array, from: number, to: number) => String.fromCharCode(...d.subarray(from, to));

  // A key, numbered row by row from the top left (0–14), as the deck reports it: "ACK", its id at byte 9.
  function keyReport(index: number, pressed: boolean) {
    const r = new Uint8Array(512);
    r.set([0x41, 0x43, 0x4b]);
    r[9] = (4 - (index % 5)) * 3 + Math.floor(index / 5) + 1;
    r[10] = pressed ? 1 : 0;
    return new DataView(r.buffer);
  }

  // A command, as the tests compare them: "DIS", "LIG 70", "BAT 13" (an image for key 13 follows), "CLE DC"…
  function commandOf(d: Uint8Array): string {
    if (text(d, 0, 3) !== "CRT") return "?";
    const name = text(d, 5, 8);
    if (name === "BAT") return `BAT ${d[12]}`;
    if (name === "LIG") return `LIG ${d[10]}`;
    if (name === "CLE") return text(d, 10, 12) === "DC" ? "CLE DC" : "CLE";
    return text(d, 5, 12).replace(/\0/g, "");
  }

  // What one deck was sent: its commands, the images per key and the report sizes.
  function recorder() {
    const commands: string[] = []; // "DIS", "LIG 70", "BAT 13", "STP"…
    const images = new Map<number, number[]>(); // key id → the last JPEG
    const sizes: number[] = [];
    let pending: { id: number; left: number; bytes: number[] } | undefined;

    function record(report: Uint8Array | ArrayBuffer) {
      const d = report instanceof Uint8Array ? report : new Uint8Array(report);
      sizes.push(d.length);
      if (pending) {
        pending.bytes.push(...d.subarray(0, Math.min(packet, pending.left)));
        pending.left -= packet;
        if (pending.left <= 0) { images.set(pending.id, pending.bytes); pending = undefined; }
        return;
      }
      const c = commandOf(d);
      commands.push(c);
      if (c.startsWith("BAT ")) pending = { id: d[12]!, left: (d[10]! << 8) | d[11]!, bytes: [] };
    }

    return { commands, images, sizes, record };
  }

  // Whether a deck is plugged in, and the opens it still refuses since it was (init.slowOpens).
  function socket() {
    let plugged = init.plugged ?? true;
    let refusing = 0;
    return {
      get plugged() { return plugged; },
      plug(on: boolean) {
        plugged = on;
        refusing = on ? init.slowOpens ?? 0 : 0;
      },
      // Throws unless the deck can be opened now.
      check() {
        if (!plugged) throw new Error("not plugged in");
        if (refusing > 0 && refusing--) throw new Error("not ready yet");
      },
    };
  }

  function makeDeck() {
    const inputListeners: Listener[] = [];
    const plug = socket();
    const { commands, images, sizes, record } = recorder();

    const device = {
      opened: false, vendorId: 0x0300, productId, productName: "AKP153E",
      collections: [{ usagePage: 0xffa0, usage: 1 }],
      async open() { plug.check(); device.opened = true; },
      async close() { device.opened = false; },
      async sendReport(_id: number, data: Uint8Array | ArrayBuffer) {
        if (!device.opened) throw new Error("not open");
        record(data);
      },
      async receiveFeatureReport() { return new DataView(new Uint8Array(20).buffer); },
      addEventListener(_t: string, l: Listener) { inputListeners.push(l); },
      removeEventListener(_t: string, l: Listener) { const i = inputListeners.indexOf(l); if (i >= 0) inputListeners.splice(i, 1); },
    };

    return {
      device, commands, images, sizes,
      get plugged() { return plug.plugged; },
      press(index: number, pressed = true) {
        const data = keyReport(index, pressed);
        inputListeners.forEach((l) => l({ device, reportId: 0, data }));
      },
      plug(on: boolean) {
        plug.plug(on);
        if (!on) device.opened = false;
        hidListeners[on ? "connect" : "disconnect"]!.forEach((l) => l({ device }));
      },
    };
  }

  const decks = Array.from({ length: init.count ?? 1 }, makeDeck);
  const present = () => decks.filter((d) => d.plugged);
  let wanted = "left";
  let gesture = false; // requestDevice() only works in a user gesture (or as one, from the main process)
  let leftIndex = 0; // which deck (of `decks`) the main process hands over as the left one
  const editors: string[] = [];

  // What the main process would hand over for the role wanted: the left or the right deck, if it's plugged in.
  function picked() {
    const d = decks[wanted === "left" ? leftIndex : 1 - leftIndex];
    return d?.plugged ? d : undefined;
  }

  const hid = {
    async getDevices() { return present().map((d) => d.device); },
    async requestDevice() {
      if (!gesture) throw new DOMException("Must be handling a user gesture to show a permission request.", "SecurityError");
      const d = picked();
      return d ? [d.device] : [];
    },
    addEventListener(t: string, l: Listener) { hidListeners[t]?.push(l); },
    removeEventListener(t: string, l: Listener) { const a = hidListeners[t]; if (a) a.splice(a.indexOf(l), 1); },
  };
  Object.defineProperty(navigator, "hid", { value: hid, configurable: true });
  (window as unknown as { __h12Main: unknown }).__h12Main = {
    // As the main process does: requestDevice() as a user gesture, for the deck of that role.
    async takeDeck(role: string) {
      wanted = role;
      gesture = true;
      try { await (window as unknown as { __h12TakeDeck?: () => Promise<void> }).__h12TakeDeck?.(); } finally { gesture = false; }
    },
    async swapDecks() { if (decks.length > 1) leftIndex = 1 - leftIndex; },
    async openEditor(editor: string) { editors.push(editor); return undefined; },
  };

  const first = decks[0]!;
  return {
    commands: first.commands, images: first.images, sizes: first.sizes, editors,
    press: (index: number, pressed = true) => first.press(index, pressed),
    plug: (on: boolean) => first.plug(on),
    // The second deck (index 1), and so on: its own commands, presses and plug.
    deck: (n: number) => decks[n]!,
  };
}

export function fakeDeckScript(init: FakeDeckInit | false): string {
  return init === false
    ? `window.__fakeDeck = (${fakeHid.toString()})({ plugged: false });`
    : `window.__fakeDeck = (${fakeHid.toString()})(${JSON.stringify(init)});`;
}
