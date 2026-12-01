// A key's picture for the deck's LCD, as a JPEG turned the way the deck mounts its screen. Drawn on a canvas in the
// renderer: the key's maker line (or its maker's logo), its name in its brand's lettering (or its own logo, deck/logos.ts) and its second
// line, stacked in the middle. A lit key takes its accent as a frame and a tint (deck/brands.ts).

import type { KeyView } from "../core/deckLayout";
import { accentOf, brandOf, cased, DEFAULT_LOGO_SIZE, FAMILY, fontOf, letteringOf } from "./brands";
import type { KeyLogos, Logo } from "./logos";

export type Ctx = OffscreenCanvasRenderingContext2D;

export const DARK = "#15161a";
export const TEXT = "#d4d5da";
export const DIM = "#5b5e66";

// The deck's screen sits a quarter turn from its keys: the drivers turn each image 90° anticlockwise. Check with an
// asymmetric image on the real deck (docs/h12-deck.md › Still to check).
export const ROTATION = -Math.PI / 2;

// What every step draws with: the canvas, the key, and its size in pixels.
interface Draw {
  ctx: Ctx;
  k: KeyView;
  px: number;
}

// A lit key: a frame and tint in its accent. A pending one (pressed, its write under way): a lighter tint and a
// dashed frame, until the H12 has been read back and the key is lit.
function background({ ctx, k, px }: Draw) {
  ctx.fillStyle = k.kind === "blank" ? "#000000" : DARK;
  ctx.fillRect(0, 0, px, px);
  if (!k.lit && !k.pending) return;
  const accent = accentOf(k);
  ctx.globalAlpha = k.lit ? 0.28 : 0.14;
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, px, px);
  ctx.globalAlpha = 1;
  const w = Math.round(px * 0.07);
  ctx.lineWidth = w;
  ctx.strokeStyle = accent;
  if (!k.lit) ctx.setLineDash([px * 0.12, px * 0.08]);
  ctx.strokeRect(w / 2, w / 2, px - w, px - w);
  ctx.setLineDash([]);
}

// One line of the stack: its height, and how to draw it centred on y.
export interface Row {
  h: number;
  after?: number; // extra space below it
  draw(ctx: Ctx, y: number): void;
}

export interface Line {
  text: string;
  font: string;
  size: number;
  colour: string;
}

export const textRow = (l: Line): Row => ({
  h: l.size * 1.08,
  draw: (ctx, y) => {
    ctx.font = l.font;
    ctx.fillStyle = l.colour;
    ctx.fillText(l.text, 0, y);
  },
});

const labelColour = (k: KeyView) => {
  if (k.lit) return "#ffffff";
  return k.enabled ? TEXT : DIM;
};

// Splits a label onto two lines at its last space if it's too wide for the key ("Volca Bass").
function split({ ctx, px }: Draw, label: string): string[] {
  if (ctx.measureText(label).width <= px * 0.84 || !label.includes(" ")) return [label];
  const at = label.lastIndexOf(" ");
  return [label.slice(0, at), label.slice(at + 1)];
}

// The label in its lettering, as large as fits: from `start` of the key down until its widest line fits.
function labelRows(d: Draw, start: number): Row[] {
  const { ctx, k, px } = d;
  const b = letteringOf(k);
  const text = cased(b, k.label);
  for (let size = Math.round(px * start); ; size--) {
    const font = fontOf(b, size);
    ctx.font = font;
    const lines = split(d, text);
    if (size <= px * 0.11 || lines.every((l) => ctx.measureText(l).width <= px * 0.84)) {
      return lines.map((l) => textRow({ text: l, font, size, colour: labelColour(k) }));
    }
  }
}

function logoRow({ px }: Draw, logo: Logo, maxH: number): Row {
  const scale = Math.min((px * 0.84) / logo.width, maxH / logo.height);
  const w = logo.width * scale;
  const h = logo.height * scale;
  return { h, draw: (ctx, y) => ctx.drawImage(logo.image, -w / 2, y - h / 2, w, h) };
}

// The logo's shape in one colour, its brand's share of the key high (and at most 86% of the key wide), on a canvas of
// its own.
function tinted({ k, px }: Draw, logo: Logo, colour: string): Row {
  const size = brandOf(k.brand).logoSize ?? DEFAULT_LOGO_SIZE;
  const scale = Math.min((px * 0.86) / logo.width, (px * size) / logo.height);
  const w = Math.max(1, Math.round(logo.width * scale));
  const h = Math.max(1, Math.round(logo.height * scale));
  const shape = new OffscreenCanvas(w, h);
  const c = shape.getContext("2d")!;
  c.drawImage(logo.image, 0, 0, w, h);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = colour;
  c.fillRect(0, 0, w, h);
  return { h, draw: (ctx, y) => ctx.drawImage(shape, -w / 2, y - h / 2) };
}

const makerColour = (k: KeyView) => (k.enabled ? accentOf(k) : DIM);

// The maker's logo or name, with space below it to set it apart from the model's name.
function makerRow(d: Draw, logo?: Logo): Row[] {
  const { k, px } = d;
  if (logo) return [{ ...tinted(d, logo, makerColour(k)), after: px * 0.08 }];
  const maker = k.kind === "device" ? brandOf(k.brand).maker : "";
  if (!maker) return [];
  const size = Math.round(px * 0.11);
  const font = fontOf({ weight: 700, stretch: "semi-expanded" }, size);
  return [{ ...textRow({ text: maker, font, size, colour: makerColour(k) }), after: px * 0.05 }];
}

function subRow({ k, px }: Draw): Row[] {
  if (!k.sub) return [];
  const size = Math.round(px * 0.14);
  return [textRow({ text: k.sub, font: `500 condensed ${size}px ${FAMILY}`, size, colour: k.lit ? accentOf(k) : DIM })];
}

// The name: the model's logo if there is one (smaller under a maker's), else its lettering.
function nameRows(d: Draw, logos: KeyLogos, under: boolean): Row[] {
  if (logos.own) return [logoRow(d, logos.own, d.px * (under ? 0.3 : 0.5))];
  return labelRows(d, under ? 0.2 : 0.22);
}

function rows(d: Draw, logos: KeyLogos): Row[] {
  const maker = makerRow(d, logos.maker);
  return [...maker, ...nameRows(d, logos, maker.length > 0), ...subRow(d)];
}

// The rows stacked around the middle, with a small gap between them.
export function stack({ ctx, px }: Pick<Draw, "ctx" | "px">, all: Row[]) {
  const gap = px * 0.025;
  const total = all.reduce((n, r) => n + r.h, 0) + gap * (all.length - 1);
  let y = -(total + all.reduce((n, r) => n + (r.after ?? 0), 0)) / 2;
  for (const r of all) {
    r.draw(ctx, y + r.h / 2);
    y += r.h + gap + (r.after ?? 0);
  }
}

// The key as a JPEG, `px` square.
export async function keyJpeg(k: KeyView, px: number, logos: KeyLogos = {}): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(px, px);
  const d: Draw = { ctx: canvas.getContext("2d")!, k, px };
  background(d);
  d.ctx.translate(px / 2, px / 2);
  d.ctx.rotate(ROTATION);
  d.ctx.textAlign = "center";
  d.ctx.textBaseline = "middle";
  stack(d, rows(d, logos));
  return jpeg(canvas);
}

export async function jpeg(canvas: OffscreenCanvas): Promise<Uint8Array> {
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  return new Uint8Array(await blob.arrayBuffer());
}
