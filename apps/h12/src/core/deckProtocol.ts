// The AJAZZ AKP153E's USB HID protocol (a Mirabox "Stream Dock 293S" clone), from the open-source drivers listed in
// docs/h12-deck.md. Pure: the output reports to send and the input reports to read. Every command is a report of
// `packet` bytes (zero-padded), report ID 0, starting "CRT\0\0" and a three-letter command.
//
// Key images are JPEGs: BAT (key id, length), then the JPEG in packet-size chunks, and nothing shows until STP. Send
// one STP after a batch of images, not one per image. commandsFor() gives one deck's commands.

export interface DeckModelInfo {
  name: string;
  vendorId: number;
  productId: number;
  packet: 512 | 1024; // bytes per report: protocol v1 or v3
  keyPx: number; // a key's image, square
  stripPx: number; // a tile of the strip beside the keys, square (ids 16–18)
  releases: boolean; // v3 reports key releases too; v1 only presses
}

// The AKP153E came in two revisions with different protocols; the others are the same deck under other names.
export const DECKS: readonly DeckModelInfo[] = [
  { name: "AJAZZ AKP153E", vendorId: 0x0300, productId: 0x1010, packet: 512, keyPx: 85, stripPx: 82, releases: false },
  { name: "AJAZZ AKP153E (rev 2)", vendorId: 0x0300, productId: 0x3010, packet: 1024, keyPx: 95, stripPx: 82, releases: true },
  { name: "AJAZZ AKP153R", vendorId: 0x0300, productId: 0x1020, packet: 512, keyPx: 85, stripPx: 82, releases: false },
  { name: "AJAZZ AKP153R (rev 2)", vendorId: 0x0300, productId: 0x3011, packet: 1024, keyPx: 95, stripPx: 82, releases: true },
  { name: "AJAZZ AKP153", vendorId: 0x5548, productId: 0x6674, packet: 512, keyPx: 85, stripPx: 82, releases: false },
  { name: "Mirabox HSV293S", vendorId: 0x5548, productId: 0x6670, packet: 512, keyPx: 85, stripPx: 82, releases: false },
];

// The vendor-defined collection that takes the commands (not the keyboard-like ones beside it).
export const USAGE_PAGE = 0xffa0;
export const USAGE = 1;

export const deckInfo = (device: { vendorId: number; productId: number }): DeckModelInfo | undefined =>
  DECKS.find((d) => d.vendorId === device.vendorId && d.productId === device.productId);

// WebHID filters for every known deck.
export const HID_FILTERS = DECKS.map(({ vendorId, productId }) => ({ vendorId, productId, usagePage: USAGE_PAGE }));

// The deck's key ids, 1–15, run down each column from the right: id = (4 − column) × 3 + row + 1. Keys here are
// numbered row by row from the top left, 0–14, as core/deckLayout.ts has them. Indexes 15–17 are the strip's tiles,
// top to bottom: ids 16–18 (display only).
const COLUMNS = 5;
const ROWS = 3;
const KEY_COUNT = COLUMNS * ROWS;

export const keyId = (index: number): number =>
  index >= KEY_COUNT ? index + 1 : (COLUMNS - 1 - (index % COLUMNS)) * ROWS + Math.floor(index / COLUMNS) + 1;

export function keyIndex(id: number): number | undefined {
  if (id < 1 || id > KEY_COUNT) return undefined;
  const column = COLUMNS - 1 - Math.floor((id - 1) / ROWS);
  return ((id - 1) % ROWS) * COLUMNS + column;
}

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const CRT = [...ascii("CRT"), 0, 0];

export interface DeckCommands {
  wake(): Uint8Array;
  brightness(percent: number): Uint8Array;
  clearAll(): Uint8Array;
  flush(): Uint8Array;
  sleep(): Uint8Array;
  ping(): Uint8Array;
  detach(): Uint8Array;
  image(index: number, jpeg: Uint8Array): Uint8Array[];
}

// The commands for one deck, as reports of its packet size.
export function commandsFor(info: Pick<DeckModelInfo, "packet">): DeckCommands {
  const report = (bytes: readonly number[]) => {
    const out = new Uint8Array(info.packet);
    out.set(bytes);
    return out;
  };
  const command = (name: string, ...args: number[]) => report([...CRT, ...ascii(name), ...args]);
  // One key's image: BAT with the JPEG's length (big-endian) and the key's id, then the JPEG in chunks, the last
  // zero-padded. Follow a batch with flush().
  const image = (index: number, jpeg: Uint8Array) => {
    const head = command("BAT", 0, 0, (jpeg.length >> 8) & 0xff, jpeg.length & 0xff, keyId(index));
    const count = Math.ceil(jpeg.length / info.packet);
    return [head, ...Array.from({ length: count }, (_, i) => report([...jpeg.subarray(i * info.packet, (i + 1) * info.packet)]))];
  };
  return {
    wake: () => command("DIS"),
    brightness: (percent) => command("LIG", 0, 0, Math.max(0, Math.min(100, Math.round(percent)))),
    clearAll: () => command("CLE", 0, 0, 0, 0xff),
    flush: () => command("STP"),
    sleep: () => command("HAN"),
    // The keep-alive: the drivers send it every 8–10 s.
    ping: () => report([...CRT, ...ascii("CONNECT")]),
    // Before closing: the deck goes back to its own screen ("DC"), then sleeps.
    detach: () => command("CLE", 0, 0, ...ascii("DC")),
    image,
  };
}

export interface KeyEvent {
  index: number; // 0–14, row by row
  pressed: boolean;
}

const ACK = ascii("ACK");
const KEY_AT = 9;
const STATE_AT = 10;

// An input report: "ACK", the key id at byte 9, 1 (press) or 0 (release) at byte 10. Anything else (the side strip,
// id 0, other reports) is undefined.
export function keyEvent(data: Uint8Array): KeyEvent | undefined {
  if (data.length <= STATE_AT || !ACK.every((b, i) => data[i] === b)) return undefined;
  const index = keyIndex(data[KEY_AT]!);
  return index === undefined ? undefined : { index, pressed: data[STATE_AT] === 1 };
}
