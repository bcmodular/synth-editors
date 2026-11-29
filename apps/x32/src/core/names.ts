// Matching names from the desk: case-insensitive, whitespace trimmed.

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A bus that feeds a device is named for it, or "To" it: "King Rat" and "To King Rat" both feed the King Rat.
export const deviceFed = (bus: string) => bus.trim().replace(/^to\s+/i, "");
export const feeds = (bus: string, device: string) => sameName(bus, device) || sameName(deviceFed(bus), device);

const SIDE = /\s+(l|r|left|right)$/i;

// The name of a linked pair, or null when its sides don't match. "USB L" and "USB R" (the factory names of aux 7-8)
// are one pair, "USB".
export function pairName(a: string, b: string): string | null {
  if (sameName(a, b)) return a;
  const base = a.replace(SIDE, "");
  return SIDE.test(a) && SIDE.test(b) && sameName(base, b.replace(SIDE, "")) ? base : null;
}
