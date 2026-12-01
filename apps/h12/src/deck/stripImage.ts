// A tile of the strip beside the deck's keys (core/deckStrip.ts), as a JPEG: a small line, a large one, a small one,
// in the tile's tone. Drawn like the keys (deck/keyImage.ts), turned the way the strip's screens are mounted.

import type { StripTile, Tone } from "../core/deckStrip";
import { brandOf, FAMILY } from "./brands";
import { DARK, DIM, jpeg, stack, TEXT, textRow, type Ctx, type Row } from "./keyImage";

// The strip's screens are mounted like the keys' (seen on the real AKP153E rev 2; opendeck-akp153's extra half turn
// left them upside down), as Mirabox's SDK has it.
export const STRIP_ROTATION = -Math.PI / 2;

// The strip's screens show a little more on the right than the left: everything moves left by this share of a tile.
const SHIFT_LEFT = 0.05;

const TONES: Record<Exclude<Tone, "accent">, string> = { sync: "#ffb347", plain: TEXT, warn: "#ff6b6b", dim: DIM };

export const toneColour = (t: Pick<StripTile, "tone" | "brand">): string =>
  (t.tone === "accent" ? brandOf(t.brand).colour : TONES[t.tone]);

const small = (text: string | undefined, px: number): Row[] => {
  if (!text) return [];
  const size = Math.round(px * 0.15);
  return [textRow({ text, font: `500 condensed ${size}px ${FAMILY}`, size, colour: DIM })];
};

// The large line, as big as fits the tile's width.
function big(ctx: Ctx, t: StripTile, px: number): Row[] {
  if (!t.big) return [];
  for (let size = Math.round(px * 0.3); ; size--) {
    const font = `700 condensed ${size}px ${FAMILY}`;
    ctx.font = font;
    if (size <= px * 0.14 || ctx.measureText(t.big).width <= px * 0.88) {
      return [textRow({ text: t.big, font, size, colour: toneColour(t) })];
    }
  }
}

// A tile on a canvas, `px` square. On the deck (`onDeck`) it's turned for the strip's screens and nudged left, as they
// show a little more on the right; in the window it's upright and centred.
export function drawTile(t: StripTile, px: number, onDeck = true): OffscreenCanvas {
  const canvas = new OffscreenCanvas(px, px);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, px, px);
  ctx.translate(px / 2, px / 2);
  if (onDeck) {
    ctx.rotate(STRIP_ROTATION);
    ctx.translate(-px * SHIFT_LEFT, 0); // after the turn, so it's left as the strip is seen
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  stack({ ctx, px }, [...small(t.top, px), ...big(ctx, t, px), ...small(t.bottom, px)]);
  return canvas;
}

export const tileJpeg = (t: StripTile, px: number): Promise<Uint8Array> => jpeg(drawTile(t, px));
