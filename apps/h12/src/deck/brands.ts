// Each maker's look on the deck's keys and the window's grid: the small maker line, the accent colour (the maker line,
// and a lit key's frame and tint) and the lettering of the model. Approximations drawn in the app's own font: no
// maker's logo is in this repo (deck/logos.ts loads your own, if you have them). deck.json gives each device a brand.

import type { KeyView } from "../core/deckLayout";

export type Stretch = "condensed" | "semi-condensed" | "normal" | "semi-expanded" | "expanded";

export interface Brand {
  maker: string; // above the model's name; "" for none
  logo?: string; // the maker's logo file in local/logos/, drawn instead of `maker` if it's there (deck/logos.ts)
  logoSize?: number; // its height, as a share of the key's (0.14 if not given)
  width?: number; // how wide its logo and name may be, as a share of the key (0.84 if not given)
  colour: string;
  weight: number;
  stretch: Stretch;
  case: "upper" | "lower" | "as-is";
}

const OFF = "#d4d5da"; // DAW

const PLAIN: Brand = { maker: "", colour: "#39b5ff", weight: 650, stretch: "condensed", case: "as-is" };

export const BRANDS: Readonly<Record<string, Brand>> = {
  aira: { maker: "Roland", logo: "roland-r", logoSize: 0.3, colour: "#b4e61e", weight: 800, stretch: "semi-expanded", case: "upper" },
  behringer: { maker: "BEHRINGER", logo: "behringer", logoSize: 0.3, width: 0.74, colour: "#ffc400", weight: 700, stretch: "normal", case: "upper" },
  volca: { maker: "KORG", logo: "korg", logoSize: 0.26, colour: "#ff5a36", weight: 600, stretch: "condensed", case: "lower" },
  jv: { maker: "Roland", logo: "roland-r", logoSize: 0.3, colour: "#5fd3c6", weight: 650, stretch: "normal", case: "upper" },
  sp: { maker: "Roland", logo: "roland-r", logoSize: 0.3, colour: "#ff7a2f", weight: 750, stretch: "semi-expanded", case: "upper" },
  oxi: { maker: "", colour: "#e6e6e6", weight: 800, stretch: "expanded", case: "upper" },
  ipad: { maker: "", logo: "apple", logoSize: 0.3, colour: "#f5f5f7", weight: 500, stretch: "normal", case: "as-is" },
  reaper: { ...PLAIN, colour: OFF }, // the DAW key: only the logo, if there is one (deck/logos.ts)
};

export const brandOf = (name: string | undefined): Brand => (name && BRANDS[name]) || PLAIN;

const SYNC = "#ffb347";

// A key's accent: its brand's colour, amber for a sync mode and Audition drums, white for DAW.
export function accentOf(k: KeyView): string {
  if (k.kind === "sync" || k.kind === "drums") return SYNC;
  return brandOf(k.brand).colour;
}

export const FAMILY = '"Archivo Variable", "Avenir Next Condensed", sans-serif';

// The lettering of a key's label: its brand's for a device, else the app's.
export const letteringOf = (k: KeyView): Brand => (k.kind === "device" ? brandOf(k.brand) : PLAIN);

export const fontOf = (b: Pick<Brand, "weight" | "stretch">, size: number): string =>
  `${b.weight} ${b.stretch} ${size}px ${FAMILY}`;

export const DEFAULT_LOGO_SIZE = 0.14;
export const DEFAULT_WIDTH = 0.84;

// How wide a key's logo and name may be, as a share of the key: its brand's, for a device key.
export const widthOf = (k: KeyView): number => (k.kind === "device" ? brandOf(k.brand).width : undefined) ?? DEFAULT_WIDTH;

export function cased(b: Brand, text: string): string {
  if (b.case === "upper") return text.toUpperCase();
  return b.case === "lower" ? text.toLowerCase() : text;
}
