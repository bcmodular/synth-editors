// What the undo steps are called (the UNDO and REDO buttons' tips).

import { effectById } from "../core/fx";
import type { Bus } from "../core/fxTypes";
import type { BusFx } from "../core/midi";

export const busName = (bus: Bus): string => (bus === 5 ? "INPUT FX" : `BUS ${bus}`);

// A parameter of the bus's effect, by name: "CUTOFF on BUS 2".
export const paramLabel = (bus: Bus, playing: BusFx, index: number): string =>
  `${effectById(playing.fxId)?.params[index]?.label ?? "Value"} on ${busName(bus)}`;
