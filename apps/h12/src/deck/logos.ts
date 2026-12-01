// Your own logos for the device keys, if you have them: image files in apps/h12/local/logos/. That folder is
// gitignored: the makers' logos are theirs, so they stay out of this public repo. Vite picks the files up when it
// starts or builds, so restart after adding one.
// - A maker's logo, named as its brand's `logo` (roland.svg, korg.svg, behringer.svg, apple.svg), is drawn instead of
//   the maker line, in the key's colour: only its shape counts, so a black logo works.
// - A model's logo, named after the key's label (tb-3.png, volca-bass.svg), replaces the maker line and the name,
//   in its own colours: light logos on a transparent background read best.
// A key without either keeps its brand's lettering (deck/brands.ts).

import type { KeyView } from "../core/deckLayout";
import { brandOf } from "./brands";

const FILES = import.meta.glob<string>("../../local/logos/*.{png,svg,jpg,jpeg,webp}",
  { eager: true, query: "?url", import: "default" });

// "Volca Bass" → "volca-bass"
export const logoName = (label: string): string => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
const URLS = new Map(Object.entries(FILES).map(([path, url]) => [baseName(path), url]));

// A device key's own logo, if there's a file for it.
export const logoUrl = (k: KeyView): string | undefined => (k.kind === "device" ? URLS.get(logoName(k.label)) : undefined);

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

async function load(url: string): Promise<Logo | undefined> {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    return undefined; // not an image the browser reads: the key keeps its lettering
  }
  return { image: img, width: img.naturalWidth || 100, height: img.naturalHeight || 100 };
}

const loaded = new Map<string, Promise<Logo | undefined>>();

function loadOnce(url: string | undefined): Promise<Logo | undefined> {
  if (!url) return Promise.resolve(undefined);
  if (!loaded.has(url)) loaded.set(url, load(url));
  return loaded.get(url)!;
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
