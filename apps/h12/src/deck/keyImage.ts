// A key's picture for the deck's LCD, as a JPEG turned the way the deck mounts its screen. Drawn on a canvas in the
// renderer: the key's maker line (or its maker's logo), its name in its brand's lettering (or its own logo, deck/logos.ts) and its second
// line, stacked in the middle. A lit key takes its accent as a frame and a tint (deck/brands.ts).

import type { KeyView } from "../core/deckLayout";
import { accentOf, brandOf, cased, DEFAULT_LOGO_SIZE, FAMILY, fontOf, letteringOf, widthOf } from "./brands";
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

const OUTLINED: ReadonlySet<KeyView["kind"]> = new Set(["device", "off"]);

// A device key, or DAW, that isn't lit: a hairline outline in its maker's colour, faint, a hint of the frame it gets
// when lit.
// One pixel on the deck (wider in the window's larger pictures, in proportion).
function outline({ ctx, k, px }: Draw) {
  if (!OUTLINED.has(k.kind) || !k.enabled) return;
  const w = Math.max(1, Math.round(px / 85));
  ctx.lineWidth = w;
  ctx.strokeStyle = accentOf(k);
  ctx.globalAlpha = 0.55;
  ctx.strokeRect(w / 2, w / 2, px - w, px - w);
  ctx.globalAlpha = 1;
}

// A lit key: a frame and tint in its accent. A pending one (pressed, its write under way): a lighter tint and a
// dashed frame, until the H12 has been read back and the key is lit.
function background(d: Draw) {
  const { ctx, k, px } = d;
  ctx.fillStyle = k.kind === "blank" ? "#000000" : DARK;
  ctx.fillRect(0, 0, px, px);
  if (!k.lit && !k.pending) return outline(d);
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

// A key that can't be pressed whatever the H12 is doing (▼ on the first channel): barely there.
const DEAD = "#34363c";

const labelColour = (k: KeyView) => {
  if (k.dead) return DEAD;
  if (k.kind === "now") return accentOf(k); // the channel between ▼ and ▲, in the device's colour
  if (k.lit) return "#ffffff";
  return k.enabled ? TEXT : DIM;
};

// The keys whose second line is in the same type as the label ("Pedal", "CC 74"; "Keys", "ch 6").
const SAME_TYPE: ReadonlySet<KeyView["kind"]> = new Set(["pedal", "keys"]);

const labelLines = (d: Draw, text: string): string[] =>
  (SAME_TYPE.has(d.k.kind) && d.k.sub ? [text, d.k.sub] : split(d, text));

// Splits a label onto two lines at its last space if it's too wide for the key ("Volca Bass").
function split(d: Draw, label: string): string[] {
  if (d.ctx.measureText(label).width <= d.px * widthOf(d.k) || !label.includes(" ")) return [label];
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
    const lines = labelLines(d, text);
    if (size <= px * 0.11 || lines.every((l) => ctx.measureText(l).width <= px * widthOf(k))) {
      return lines.map((l) => textRow({ text: l, font, size, colour: labelColour(k) }));
    }
  }
}

function logoRow({ k, px }: Draw, logo: Logo, maxH: number): Row {
  const scale = Math.min((px * widthOf(k)) / logo.width, maxH / logo.height);
  const w = logo.width * scale;
  const h = logo.height * scale;
  return { h, draw: (ctx, y) => ctx.drawImage(logo.image, -w / 2, y - h / 2, w, h) };
}

// The logo's shape in one colour, its brand's share of the key high (and at most 86% of the key wide), on a canvas of
// its own.
function tinted({ k, px }: Draw, logo: Logo, colour: string): Row {
  const size = brandOf(k.brand).logoSize ?? DEFAULT_LOGO_SIZE;
  const scale = Math.min((px * Math.min(0.86, widthOf(k) + 0.02)) / logo.width, (px * size) / logo.height);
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

// The maker's logo or name, pinned near the top of the key.
function makerRow(d: Draw, logo?: Logo): Row | undefined {
  const { k, px } = d;
  if (logo) return tinted(d, logo, makerColour(k));
  const maker = k.kind === "device" ? brandOf(k.brand).maker : "";
  if (!maker) return undefined;
  const size = Math.round(px * 0.11);
  const font = fontOf({ weight: 700, stretch: "semi-expanded" }, size);
  return textRow({ text: maker, font, size, colour: makerColour(k) });
}

// The second line: a little smaller than the name (any less can't be read on the deck), and larger and in the key's
// colour under ▼ and ▲ (where they go is the point of them).
// Whether a key has a second line of its own (the Pedal and Keys keys' is part of their label).
const hasSub = (k: KeyView) => [k.sub, !k.dead, !SAME_TYPE.has(k.kind)].every(Boolean);

function subRow({ k, px }: Draw): Row[] {
  if (!hasSub(k)) return [];
  const step = k.kind === "step";
  const size = Math.round(px * (step ? 0.2 : 0.18));
  const font = `${step ? 650 : 600} condensed ${size}px ${FAMILY}`;
  return [textRow({ text: k.sub!, font, size, colour: k.lit || step ? accentOf(k) : labelColour(k) })];
}

// The name: the model's logo if there is one (smaller under a maker's), else its lettering.
function nameRows(d: Draw, logos: KeyLogos, under: boolean): Row[] {
  if (logos.own) return [logoRow(d, logos.own, d.px * (under ? 0.34 : 0.62))];
  return labelRows(d, under ? 0.2 : 0.22);
}


// Rows stacked around the middle of the space from `from` to `to`, with a small gap between them.
function centred({ ctx, px }: Pick<Draw, "ctx" | "px">, all: Row[], span: { from: number; to: number }) {
  const gap = px * 0.025;
  const total = all.reduce((n, r) => n + r.h, 0) + gap * (all.length - 1);
  let y = (span.from + span.to - total) / 2;
  for (const r of all) {
    r.draw(ctx, y + r.h / 2);
    y += r.h + gap;
  }
}

// The rows stacked around the middle of the key.
export function stack(d: Pick<Draw, "ctx" | "px">, all: Row[]) {
  centred(d, all, { from: -d.px / 2, to: d.px / 2 });
}

// Where a device key's maker logo and name are centred, as shares of the key from its middle: the same on every key,
// so logos line up with logos and names with names across the deck. A key without a maker (the OXI, Pedal, DAW) has
// its picture centred.
const LOGO_AT = -0.17;
const NAME_AT = 0.27;

function drawRows(d: Draw, logos: KeyLogos) {
  const top = makerRow(d, logos.maker);
  const rows = [...nameRows(d, logos, !!top), ...subRow(d)];
  if (!top) return stack(d, rows);
  top.draw(d.ctx, d.px * LOGO_AT);
  centred(d, rows, { from: d.px * NAME_AT, to: d.px * NAME_AT });
}

// A dot in the top right corner, inside a lit key's frame: the keys play this one.
const DOT_IN = 0.14; // its middle, from the key's edges
const DOT_RADIUS = 0.048;

function dot({ ctx, k, px }: Draw) {
  if (!k.dot) return;
  const at = px * (0.5 - DOT_IN);
  ctx.beginPath();
  ctx.arc(at, -at, px * DOT_RADIUS, 0, 2 * Math.PI);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
}

// The key on a canvas, `px` square, its picture turned by `turn` (the deck's screens need a quarter turn).
export function drawKey(k: KeyView, px: number, logos: KeyLogos = {}, turn = ROTATION): OffscreenCanvas {
  const canvas = new OffscreenCanvas(px, px);
  const d: Draw = { ctx: canvas.getContext("2d")!, k, px };
  background(d);
  d.ctx.translate(px / 2, px / 2);
  d.ctx.rotate(turn);
  d.ctx.textAlign = "center";
  d.ctx.textBaseline = "middle";
  drawRows(d, logos);
  dot(d);
  return canvas;
}

// The deck's key screens show a little less at the top and bottom than the picture holds: the picture moves down by
// this share of the key (about 3 pixels) and is squeezed this share shorter (about 3 pixels), keeping its top
// where it is, so its outline shows all round. Black around it.
const DECK_NUDGE_DOWN = 0.03;
const DECK_SHORTER = 0.03;

// The key as a JPEG for the deck, `px` square: drawn upright, then turned for the deck's screen, nudged down and
// squeezed a little shorter.
export function keyJpeg(k: KeyView, px: number, logos: KeyLogos = {}): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(px, px);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, px, px);
  ctx.translate(px / 2, px / 2);
  ctx.rotate(ROTATION);
  ctx.translate(0, Math.round(px * DECK_NUDGE_DOWN)); // after the turn, so it's down as the key is seen
  ctx.drawImage(drawKey(k, px, logos, 0), -px / 2, -px / 2, px, px - Math.round(px * DECK_SHORTER));
  return jpeg(canvas);
}

export async function jpeg(canvas: OffscreenCanvas): Promise<Uint8Array> {
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  return new Uint8Array(await blob.arrayBuffer());
}
