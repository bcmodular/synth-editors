// Where a part can go, as the desk shows it: short names for the routing buttons and a colour for each destination
// (a part's strip, and the bus or output it feeds, share it).

import { ROUTES } from "../core/performance";

export const ROUTE_SHORT = ["DRY", "A", "B", "C", "D1", "D2", "AS PATCH"] as const;
export const BUS_COLOURS = ["#a8b8ff", "#e6a3c4", "#f0a070"] as const; // EFX A, B, C
export const PART_COLOURS = ["#e6c27a", "#8fdcc4", "#7fc4ea", "#c9a3e6", "#ff8a6a"] as const; // parts 6–9, drums
const MIX_COLOUR = "#7be890";
const DIRECT_COLOURS = ["#d8d36a", "#b9c0c9"] as const;

const ROUTE_COLOURS = [MIX_COLOUR, ...BUS_COLOURS, ...DIRECT_COLOURS, "#8a8d96"];

export const routeColour = (route: number) => ROUTE_COLOURS[route] ?? MIX_COLOUR;

// The outputs at the end of the desk: MIX, DIR 1, DIR 2, as a part's route or an EFX's Output (MIX, DIR1, DIR2).
export const OUTPUTS = [
  { name: "MIX", route: ROUTES.indexOf("DRY"), colour: MIX_COLOUR },
  { name: "DIR 1", route: ROUTES.indexOf("DIR 1"), colour: DIRECT_COLOURS[0] },
  { name: "DIR 2", route: ROUTES.indexOf("DIR 2"), colour: DIRECT_COLOURS[1] },
] as const;
