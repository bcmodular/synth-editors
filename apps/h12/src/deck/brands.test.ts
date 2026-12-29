import { describe, expect, it } from "vitest";
import type { KeyView } from "../core/deckLayout";
import { accentOf, BRANDS, brandOf, cased, letteringOf } from "./brands";
import deck from "../deck.json";
import { logoName, logoUrl } from "./logos";

const key = (k: Partial<KeyView>): KeyView => ({ kind: "device", label: "TB-3", name: "TB-3", lit: false, enabled: true, ...k });

describe("brands", () => {
  it("knows every brand deck.json names", () => {
    for (const e of deck as { brand?: string }[]) if (e.brand) expect(BRANDS[e.brand]).toBeDefined();
  });

  it("gives a key its accent: the brand's, amber for sync, white for Off", () => {
    expect(accentOf(key({ brand: "aira" }))).toBe(BRANDS.aira!.colour);
    expect(accentOf(key({ kind: "step", brand: "jv" }))).toBe(BRANDS.jv!.colour);
    expect(accentOf(key({ kind: "sync", brand: "jv" }))).toBe("#ffb347");
    expect(accentOf(key({ kind: "off", brand: "reaper" }))).toBe("#d4d5da");
    expect(brandOf("nobody").maker).toBe("");
  });

  it("names Roland, not AIRA, above the AIRA boxes, with Roland's R", () => {
    expect(BRANDS.aira).toMatchObject({ maker: "Roland", logo: "roland-r" });
  });

  it("letters only a device's key in its brand", () => {
    expect(cased(letteringOf(key({ brand: "volca", label: "Volca Bass" })), "Volca Bass")).toBe("volca bass");
    expect(letteringOf(key({ kind: "step", brand: "volca" })).case).toBe("as-is");
  });
});

describe("logos", () => {
  it("names a key's logo file after its label", () => {
    expect(logoName("Volca Bass")).toBe("volca-bass");
    expect(logoName("SP-404")).toBe("sp-404");
    expect(logoName("TD-3-MO")).toBe("td-3-mo");
  });

  it("gives no logo to a key that isn't a device", () => {
    expect(logoUrl(key({ kind: "step", label: "Pads 1" }))).toBeUndefined();
  });
});
