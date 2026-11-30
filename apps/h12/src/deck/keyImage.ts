// A key's picture for the deck's LCD: the key's label (and second line) on its colour, as a JPEG, turned the way the
// deck mounts its screen. Drawn on a canvas in the renderer.

import type { KeyView } from "../core/deckLayout";

// Fills and text per kind, lit and not: the screen grid's colours (styles.css), solid so they read on a small LCD.
const DARK = "#15161a";
const TEXT = "#d4d5da";
const DIM = "#5b5e66";
const LIT_FILL: Record<KeyView["kind"], string> = {
  device: "#39b5ff", variant: "#39b5ff", sync: "#ffb347", off: "#d4d5da", blank: "#000000",
};

const colours = (k: KeyView) => {
  if (k.kind === "blank") return { fill: "#000000", text: DIM, sub: DIM };
  if (k.lit) return { fill: LIT_FILL[k.kind], text: "#0b0b0c", sub: "#0b0b0c" };
  return { fill: DARK, text: k.enabled ? TEXT : DIM, sub: DIM };
};

// The deck's screen sits a quarter turn from its keys: the drivers turn each image 90° anticlockwise. Check with an
// asymmetric image on the real deck (docs/h12-deck.md › Still to check).
export const ROTATION = -Math.PI / 2;

const FONT = '"Archivo Variable", "Avenir Next Condensed", sans-serif';

// Splits a label onto two lines at a space if it's too wide ("Volca Bass").
function lines(ctx: OffscreenCanvasRenderingContext2D, label: string, width: number): string[] {
  if (ctx.measureText(label).width <= width || !label.includes(" ")) return [label];
  const at = label.lastIndexOf(" ");
  return [label.slice(0, at), label.slice(at + 1)];
}

// The label's size: 22% of the key, smaller until its widest line fits.
function fitLabel(ctx: OffscreenCanvasRenderingContext2D, label: string, px: number): { size: number; lines: string[] } {
  const width = px * 0.86;
  for (let size = Math.round(px * 0.22); ; size--) {
    ctx.font = `650 condensed ${size}px ${FONT}`;
    const split = lines(ctx, label, width);
    if (size <= px * 0.12 || split.every((l) => ctx.measureText(l).width <= width)) return { size, lines: split };
  }
}

function drawText(ctx: OffscreenCanvasRenderingContext2D, k: KeyView, px: number) {
  const c = colours(k);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const { size: big, lines: label } = fitLabel(ctx, k.label, px);
  const sub = k.sub ? 1 : 0;
  const lineH = big * 1.05;
  const top = -((label.length - 1) * lineH + sub * lineH * 0.8) / 2;
  ctx.fillStyle = c.text;
  label.forEach((l, i) => ctx.fillText(l, 0, top + i * lineH));
  if (!k.sub) return;
  ctx.font = `500 condensed ${Math.round(px * 0.15)}px ${FONT}`;
  ctx.fillStyle = c.sub;
  ctx.fillText(k.sub, 0, top + label.length * lineH * 0.95);
}

// The key as a JPEG, `px` square.
export async function keyJpeg(k: KeyView, px: number): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(px, px);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = colours(k).fill;
  ctx.fillRect(0, 0, px, px);
  ctx.translate(px / 2, px / 2);
  ctx.rotate(ROTATION);
  drawText(ctx, k, px);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  return new Uint8Array(await blob.arrayBuffer());
}
