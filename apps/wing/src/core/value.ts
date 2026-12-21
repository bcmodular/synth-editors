// The value a message from the desk carries. The Wing answers a read of a number with three arguments: the value as
// the desk shows it, its position from 0 to 1, and the value itself (",sff" for a level: "-oo", 0.0, -144.0; ",sfi"
// for a whole number: "1", 1.0, 1). Names and choices from a list ("POST", "LCL") come as one string, and a
// notification of a change (/*S) as one argument of the value's own type. The app keeps the value itself. No imports but types, so the fake desk can load it.

import type { OscMessage } from "@synth-editors/osc";

export type DeskValue = number | string;

const NOT_VALUES = new Set(["/?", "/*"]);
const isNumber = (text: string) => text.trim() !== "" && Number.isFinite(Number(text));

type Arg = OscMessage["args"][number];

// One argument: the value, unless it's a blob.
const single = (arg: Arg): DeskValue | undefined => (arg.type === "b" ? undefined : arg.value);

// Three arguments: the last is the value. An int whose text isn't a number is a choice, which reads as its name.
function fromTriple(shown: Arg, real: Arg): DeskValue | undefined {
  if (shown.type !== "s" || real.type === "s") return undefined;
  if (real.type === "i" && !isNumber(shown.value)) return shown.value;
  return single(real);
}

const BY_COUNT: Record<number, (args: Arg[]) => DeskValue | undefined> = {
  1: (args) => single(args[0]!),
  3: (args) => fromTriple(args[0]!, args[2]!),
};

const isValueAddress = (address: string) => address.startsWith("/") && !NOT_VALUES.has(address);

export function valueOf(message: OscMessage): DeskValue | undefined {
  return isValueAddress(message.address) ? BY_COUNT[message.args.length]?.(message.args) : undefined;
}
