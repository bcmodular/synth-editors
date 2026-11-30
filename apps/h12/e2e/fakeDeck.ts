// A stand-in for the AJAZZ AKP153E over WebHID (src/core/deckProtocol.ts): replaces navigator.hid with one deck
// (or none), records the commands the app sends and the images it draws per key, and presses keys. Self-contained
// (no imports, no closures over module scope): it is stringified into the page.

export interface FakeDeckInit {
  productId?: number; // 0x1010 (rev 1, 512-byte reports) by default; 0x3010 is rev 2 (1024)
  plugged?: boolean; // plugged in at start-up (default true)
}

export function fakeHid(init: FakeDeckInit) {
  type Listener = (e: unknown) => void;
  const productId = init.productId ?? 0x1010;
  const packet = productId === 0x3010 ? 1024 : 512;
  const hidListeners: Record<string, Listener[]> = { connect: [], disconnect: [] };
  const inputListeners: Listener[] = [];
  let plugged = init.plugged ?? true;
  const commands: string[] = []; // "DIS", "LIG 70", "BAT 13", "STP"…
  const images = new Map<number, number[]>(); // key id → the last JPEG
  const sizes: number[] = [];
  let pending: { id: number; left: number; bytes: number[] } | undefined;

  const text = (d: Uint8Array, from: number, to: number) => String.fromCharCode(...d.subarray(from, to));
  function record(d: Uint8Array) {
    sizes.push(d.length);
    if (pending) {
      pending.bytes.push(...d.subarray(0, Math.min(packet, pending.left)));
      pending.left -= packet;
      if (pending.left <= 0) { images.set(pending.id, pending.bytes); pending = undefined; }
      return;
    }
    if (text(d, 0, 3) !== "CRT") { commands.push("?"); return; }
    const name = text(d, 5, 8);
    if (name === "BAT") {
      const id = d[12]!;
      pending = { id, left: (d[10]! << 8) | d[11]!, bytes: [] };
      commands.push(`BAT ${id}`);
    } else if (name === "LIG") commands.push(`LIG ${d[10]}`);
    else if (name === "CLE") commands.push(text(d, 10, 12) === "DC" ? "CLE DC" : "CLE");
    else commands.push(text(d, 5, 12).replace(/\0/g, ""));
  }

  const device = {
    opened: false, vendorId: 0x0300, productId, productName: "AKP153E",
    collections: [{ usagePage: 0xffa0, usage: 1 }],
    async open() { if (!plugged) throw new Error("not plugged in"); device.opened = true; },
    async close() { device.opened = false; },
    async sendReport(_id: number, data: Uint8Array | ArrayBuffer) {
      if (!device.opened) throw new Error("not open");
      record(data instanceof Uint8Array ? data : new Uint8Array(data as ArrayBuffer));
    },
    async receiveFeatureReport() { return new DataView(new Uint8Array(20).buffer); },
    addEventListener(_t: string, l: Listener) { inputListeners.push(l); },
    removeEventListener(_t: string, l: Listener) { const i = inputListeners.indexOf(l); if (i >= 0) inputListeners.splice(i, 1); },
  };

  const hid = {
    async getDevices() { return plugged ? [device] : []; },
    async requestDevice() { return plugged ? [device] : []; },
    addEventListener(t: string, l: Listener) { hidListeners[t]?.push(l); },
    removeEventListener(t: string, l: Listener) { const a = hidListeners[t]; if (a) a.splice(a.indexOf(l), 1); },
  };
  Object.defineProperty(navigator, "hid", { value: hid, configurable: true });

  return {
    commands, images, sizes,
    // A key, numbered row by row from the top left (0–14), as the deck reports it: "ACK", its id at byte 9.
    press(index: number, pressed = true) {
      const r = new Uint8Array(512);
      r.set([0x41, 0x43, 0x4b]);
      r[9] = (4 - (index % 5)) * 3 + Math.floor(index / 5) + 1;
      r[10] = pressed ? 1 : 0;
      inputListeners.forEach((l) => l({ device, reportId: 0, data: new DataView(r.buffer) }));
    },
    plug(on: boolean) {
      plugged = on;
      if (!on) device.opened = false;
      hidListeners[on ? "connect" : "disconnect"]!.forEach((l) => l({ device }));
    },
  };
}

export function fakeDeckScript(init: FakeDeckInit | false): string {
  return init === false
    ? `window.__fakeDeck = (${fakeHid.toString()})({ plugged: false });`
    : `window.__fakeDeck = (${fakeHid.toString()})(${JSON.stringify(init)});`;
}
