// Your own logos for the device keys, if you have them: image files in apps/h12/local/logos/. That folder is
// gitignored: the makers' logos are theirs, so they stay out of this public repo. Vite picks the files up when it
// starts or builds, so restart after adding one.
// - A maker's logo, named as its brand's `logo` (roland-r.svg, korg.svg, behringer.svg, apple.svg), is drawn instead
//   of the maker line, in the key's colour, at its brand's `logoSize`: only its shape counts, so a black logo works.
// - A model's logo, named after the key's label (tb-3.png, volca-bass.svg), replaces the name, under the maker's,
//   in its own colours. A plain background is taken away (cutOut.ts), and a dark logo turns white, so a screenshot
//   of a wordmark works.
// - Reaper's (reaper.png) replaces the text of the DAW and Reaper keys.
// A key without either keeps its brand's lettering (deck/brands.ts).

import type { KeyView } from "../core/deckLayout";
import { brandOf } from "./brands";
import { cutOut, visibleBox } from "./cutOut";

const FILES = import.meta.glob<string>("../../local/logos/*.{png,svg,jpg,jpeg,webp}",
  { eager: true, query: "?url", import: "default" });

// "Volca Bass" → "volca-bass"
export const logoName = (label: string): string => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
const URLS = new Map(Object.entries(FILES).map(([path, url]) => [baseName(path), url]));

// A key's own logo, drawn instead of its name, if there's a file for it: a device's, and Reaper's for DAW and Reaper.
export function logoUrl(k: KeyView): string | undefined {
  if (k.brand === "reaper") return URLS.get("reaper");
  return k.kind === "device" ? URLS.get(logoName(k.label)) : undefined;
}

// A device key's maker's logo, if there's a file for it.
export function makerLogoUrl(k: KeyView): string | undefined {
  const name = k.kind === "device" ? brandOf(k.brand).logo : undefined;
  return name ? URLS.get(name) : undefined;
}

export interface Logo {
  image: CanvasImageSource;
  width: number;
  height: number;
}

const MAX_PX = 512; // a logo's longest side once loaded: plenty for a 95px key

// Its plain background taken away (cutOut.ts), then trimmed to what's left visible.
function trimmed(canvas: OffscreenCanvas, ctx: OffscreenCanvasRenderingContext2D): OffscreenCanvas {
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  cutOut(data);
  const box = visibleBox(data);
  const out = new OffscreenCanvas(box.w, box.h);
  out.getContext("2d")!.putImageData(data, -box.x, -box.y);
  return out;
}

// The image on a canvas of its own, at most MAX_PX on its longest side, background away and trimmed.
function prepared(img: HTMLImageElement): OffscreenCanvas {
  const w0 = img.naturalWidth || 100;
  const h0 = img.naturalHeight || 100;
  const scale = Math.min(1, MAX_PX / Math.max(w0, h0));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(w0 * scale)), Math.max(1, Math.round(h0 * scale)));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return trimmed(canvas, ctx);
}

const TRIES = 4;
const RETRY_MS = 400;
const LOAD_MS = 3000;

// One try at reading an image: whether the browser could, in time. Not img.decode(): Chromium holds that back while
// the page is hidden (the window covered by others), and the deck's keys then waited for it forever.
function decoded(img: HTMLImageElement, url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), LOAD_MS);
    const done = (ok: boolean) => {
      clearTimeout(timer);
      resolve(ok);
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = url;
  });
}

// Loads a logo, trying a few times: right after the window reloads, the dev server and the image decoder can turn the
// first request away, and a key drawn without its logo isn't drawn again.
async function load(url: string): Promise<Logo | undefined> {
  for (let i = 0; i < TRIES; i++) {
    const img = new Image();
    if (await decoded(img, url)) {
      const canvas = prepared(img);
      return { image: canvas, width: canvas.width, height: canvas.height };
    }
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
  return undefined; // not an image the browser reads: the key keeps its lettering
}

const loaded = new Map<string, Promise<Logo | undefined>>();

// A failed load isn't kept, so the next drawing of the key tries again.
function loadOnce(url: string | undefined): Promise<Logo | undefined> {
  if (!url) return Promise.resolve(undefined);
  if (!loaded.has(url)) {
    loaded.set(url, load(url).then((logo) => {
      if (!logo) loaded.delete(url);
      return logo;
    }));
  }
  return loaded.get(url)!;
}

const shown = new Map<string, Promise<string | undefined>>();

// A logo as the window shows it: its prepared image (background taken away), as a URL for an <img>.
export function logoSrc(url: string): Promise<string | undefined> {
  if (!shown.has(url)) {
    shown.set(url, loadOnce(url).then(async (logo) => {
      if (!logo) return undefined;
      return URL.createObjectURL(await (logo.image as OffscreenCanvas).convertToBlob({ type: "image/png" }));
    }));
  }
  return shown.get(url)!;
}

export interface KeyLogos {
  own?: Logo;
  maker?: Logo;
}

// A key's logos, loaded: its own, and its maker's.
export async function logosFor(k: KeyView): Promise<KeyLogos> {
  const [own, maker] = await Promise.all([loadOnce(logoUrl(k)), loadOnce(makerLogoUrl(k))]);
  return { own, maker };
}
