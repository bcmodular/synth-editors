// Matching names from the desk: case-insensitive, whitespace trimmed.

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A bus that feeds a device is named for it, or "To" it: "King Rat" and "To King Rat" both feed the King Rat.
export const deviceFed = (bus: string) => bus.trim().replace(/^to\s+/i, "");
export const feeds = (bus: string, device: string) => sameName(bus, device) || sameName(deviceFed(bus), device);
