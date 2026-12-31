import { describe, expect, it } from "vitest";
import { padFromNote, padNote, type PadMidiSettings } from "./padNotes";

// Pad number from bank letter and the pad's label on the device (1–16).
const pad = (bank: string, label: number) => (bank.charCodeAt(0) - 65) * 16 + label - 1;

const MODE_A: PadMidiSettings = { mode: "A", baseChannel: 1, noteOffset: 0 };
const MODE_B: PadMidiSettings = { mode: "B", baseChannel: 1, noteOffset: 0 };

describe("Mode B", () => {
  it("gives no note when an offset pushes a pad out of range", () => {
    expect(padNote(pad("E", 4), { mode: "B", baseChannel: 1, noteOffset: 40 })).toBeUndefined();
    expect(padNote(pad("A", 13), { mode: "B", baseChannel: 1, noteOffset: -13 })).toBeUndefined();
    expect(padNote(pad("F", 1), { mode: "B", baseChannel: 16, noteOffset: 0 })).toBeUndefined();
  });
});

describe("padFromNote", () => {
  const settings: PadMidiSettings[] = [MODE_A, MODE_B, { mode: "B", baseChannel: 5, noteOffset: 9 }];

  it("finds the pad for every pad's own note, in each mode", () => {
    for (const s of settings) {
      for (let p = 0; p < 160; p++) {
        const n = padNote(p, s);
        if (n) expect(padFromNote(n.channel, n.note, s)).toBe(p);
      }
    }
  });
});

