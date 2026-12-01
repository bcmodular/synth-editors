// The deck as a number pad, for the CC the pedal sends (docs/h12-deck.md): the pedal key (left of Off) opens it.
// Rows 1–2: the digits 1–9 and 0. Row 3: ⌫ (back a digit), Cancel where the pedal key was, Set where Off was. A digit
// that would take the number past 127 is greyed. The strip shows the number so far and the CC now. Pure.

import type { KeyView } from "./deckLayout";
import type { StripTile } from "./deckStrip";

export const MAX_CC = 127;
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
const BACK = 10;
const CANCEL = 13;
const SET = 14;

export interface PadState {
  draft: string; // the digits pressed so far
  current: number; // the CC the pedal sends now
  ready: boolean; // the H12 is ready and not writing
}

// The number after pressing `digit`, or undefined if that would pass MAX_CC.
export function typed(draft: string, digit: string): string | undefined {
  const next = draft === "0" ? digit : draft + digit;
  return Number(next) <= MAX_CC ? next : undefined;
}

const settable = (p: PadState) => p.draft !== "" && Number(p.draft) !== p.current;

const key = (k: Partial<KeyView> & Pick<KeyView, "label" | "name">, on: boolean): KeyView =>
  ({ kind: "pad", lit: false, enabled: on, dead: !on, ...k });

function digitKey(p: PadState, digit: string): KeyView {
  return key({ label: digit, name: `Digit ${digit}` }, p.ready && typed(p.draft, digit) !== undefined);
}

const BLANK: KeyView = { kind: "blank", label: "", name: "", lit: false, enabled: false };

// The pad's fifteen keys, in deck order.
export function padKeys(p: PadState): KeyView[] {
  const keys = Array.from({ length: SET + 1 }, (): KeyView => BLANK);
  DIGITS.forEach((d, i) => (keys[i] = digitKey(p, d)));
  keys[BACK] = key({ label: "⌫", sub: "back", name: "Back a digit" }, p.draft !== "");
  keys[CANCEL] = key({ label: "Cancel", sub: `keep CC ${p.current}`, name: "Cancel the pedal CC" }, true);
  keys[SET] = key({ label: "Set", sub: p.draft ? `CC ${p.draft}` : undefined, name: "Set the pedal CC",
    lit: settable(p) }, p.ready && settable(p));
  return keys;
}

export type PadAction = { kind: "draft"; draft: string } | { kind: "close" } | { kind: "set"; cc: number } | { kind: "none" };

const NONE: PadAction = { kind: "none" };

function pressDigit(p: PadState, digit: string | undefined): PadAction {
  const next = digit === undefined ? undefined : typed(p.draft, digit);
  return next === undefined ? NONE : { kind: "draft", draft: next };
}

// What pressing key `index` on the pad does.
export function pressPad(p: PadState, index: number): PadAction {
  if (index === CANCEL) return { kind: "close" };
  if (index === BACK) return p.draft ? { kind: "draft", draft: p.draft.slice(0, -1) } : NONE;
  if (index === SET) return p.ready && settable(p) ? { kind: "set", cc: Number(p.draft) } : NONE;
  return p.ready ? pressDigit(p, DIGITS[index]) : NONE;
}

// The strip while the pad is open: the number so far, the CC now, and the H12.
export const padTiles = (p: PadState, h12: StripTile): StripTile[] => [
  { top: "Pedal CC", big: p.draft || "–", tone: "accent" },
  { top: "now", big: `CC ${p.current}`, tone: "plain" },
  h12,
];
