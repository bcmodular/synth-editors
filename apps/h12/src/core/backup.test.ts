import { describe, expect, it } from "vitest";
import { backupOf, parseBackup } from "./backup";
import { SYNC_SETTINGS } from "./sync";
import { SWITCH_SETTINGS } from "./targets";

const NOW = new Date("2026-11-29T12:00:00Z");
const words = (n: number) => new Array<number>(n).fill(0);

describe("parseBackup", () => {
  it("reads back a backup it made", () => {
    const current = new Map(SWITCH_SETTINGS.map((s) => [`${s.setting}:${s.index}`, words(s.words)]));
    const b = backupOf(current, NOW);
    expect(parseBackup(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });

  it("drops entries for settings no longer listed, such as the P-6's message filter", () => {
    const b = backupOf(new Map(), NOW, SYNC_SETTINGS);
    const filled = { ...b, settings: b.settings.map((v) => ({ ...v, words: [0xe200] })) };
    const p6 = { label: "Message filter of P-6", setting: 2, index: 59, words: [0xe200] };
    const old = { ...filled, settings: [...filled.settings.slice(0, -1), p6, filled.settings.at(-1)!] };
    expect(parseBackup(old, SYNC_SETTINGS)).toEqual(filled);
  });

  it("refuses a backup missing a listed setting", () => {
    const b = backupOf(new Map(), NOW, SYNC_SETTINGS);
    const filled = b.settings.map((v) => ({ ...v, words: [0] }));
    expect(parseBackup({ ...b, settings: filled.slice(1) }, SYNC_SETTINGS)).toBeUndefined();
  });
});
