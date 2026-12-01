// Your own logos for the device keys, if you have them: image files in apps/h12/local/logos/, named after the key's
// label (tb-3.png, volca-bass.svg, sp-404.png). That folder is gitignored: the makers' logos are theirs, so they stay
// out of this public repo. Light logos on a transparent background read best. A key without one keeps its brand's
// lettering (deck/brands.ts). Vite picks the files up when it starts or builds, so restart after adding one.

import type { KeyView } from "../core/deckLayout";

const FILES = import.meta.glob<string>("../../local/logos/*.{png,svg,jpg,jpeg,webp}",
  { eager: true, query: "?url", import: "default" });

// "Volca Bass" → "volca-bass"
export const logoName = (label: string): string => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
const URLS = new Map(Object.entries(FILES).map(([path, url]) => [baseName(path), url]));

// A device key's logo, if there's a file for it.
export const logoUrl = (k: KeyView): string | undefined => (k.kind === "device" ? URLS.get(logoName(k.label)) : undefined);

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

export function logoFor(k: KeyView): Promise<Logo | undefined> {
  const url = logoUrl(k);
  if (!url) return Promise.resolve(undefined);
  if (!loaded.has(url)) loaded.set(url, load(url));
  return loaded.get(url)!;
}
