import { describe, expect, it } from "vitest";
import type { CcAssignment } from "@synth-editors/cc-learn";
import { controllerHandler } from "./ccControl";

function setup(current: number | null) {
  const writes: [string, number][] = [];
  const assignments: CcAssignment[] = [{ channel: null, cc: 74, target: "param:cutoff:0", mode: "jump" }];
  const handle = controllerHandler({
    assignments: () => assignments,
    listening: () => null,
    learned: () => {},
    read: () => ({ current, max: 127 }),
    write: (t, v) => writes.push([t, v]),
  });
  return { handle, writes };
}

describe("the controller", () => {
  it("doesn't move a target that can't move now (another EFX type)", () => {
    const { handle, writes } = setup(null);
    handle([0xb0, 74, 100]);
    expect(writes).toEqual([]);
  });
});
