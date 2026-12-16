// Levels on the Wing: faders and send levels are in dB over OSC, from -144 (off, shown as -∞) to +10. The X32's
// 0.0–1.0 fader law has no counterpart here.

export const OFF_DB = -144;
export const MAX_DB = 10;
// The desk stores levels in its own steps, so a written level reads back close to it, not always on it.
export const LEVEL_TOLERANCE_DB = 0.1;

export const isOff = (db: number): boolean => db <= OFF_DB + LEVEL_TOLERANCE_DB;

// A level the desk will take: -∞ and anything below the bottom become -144.
export const clampDb = (db: number): number => Math.min(Math.max(Number.isNaN(db) ? OFF_DB : db, OFF_DB), MAX_DB);

// Two levels the desk would store as the same (for skip-if-equal and read-back).
export const sameLevel = (a: number, b: number): boolean => (isOff(a) && isOff(b)) || Math.abs(a - b) <= LEVEL_TOLERANCE_DB;

// "0 dB", "-10.5 dB", "+3 dB", "-∞", for plans and the Rig panel.
export function formatDb(db: number): string {
  if (isOff(db)) return "-∞";
  const rounded = Math.round(db * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded === 0 ? 0 : rounded} dB`;
}
