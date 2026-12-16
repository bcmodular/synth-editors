// For the planners' tests: the fake desk's example studio as a plan context that can be changed, and a refusal's
// message.

import { defaultDesk } from "../../e2e/rig";
import { Refused, type PlanContext } from "./planner";

export type TestDesk = PlanContext & { set: (address: string, value: number | string) => void };

export function studio(): TestDesk {
  const values = new Map([...defaultDesk()].map(([a, arg]) => [a, arg.value as number | string]));
  return { get: (a) => values.get(a), set: (a, v) => void values.set(a, v) };
}

// The message a plan was refused with, "" if it wasn't.
export function refusal(work: () => unknown): string {
  try {
    work();
  } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
  return "";
}
