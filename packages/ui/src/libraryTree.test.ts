import { describe, expect, it } from "vitest";
import { displayName, moveTarget, renameTarget } from "./libraryTree";
import type { LibraryEntry as LibEntry } from "./libraryTree";

const file = (path: string, kind: "patch" | "set" = "patch"): LibEntry => ({ kind, name: path.split("/").pop()!, path });

describe("library moves", () => {
  it("refuses a move to where it already is, or into itself", () => {
    expect(moveTarget({ from: "Acid/Squelch.syx", into: "Acid" })).toBeNull();
    expect(moveTarget({ from: "Acid", into: "Acid" })).toBeNull();
    expect(moveTarget({ from: "Acid", into: "Acid/Old" })).toBeNull();
    expect(moveTarget({ from: "Acid", into: "Acidic" })).toBe("Acidic/Acid");
  });
});

describe("library renames", () => {
  it("shows and edits files without their extension, and keeps it on rename", () => {
    const f = file("Acid/Squelch.syx");
    expect(displayName(f)).toBe("Squelch");
    expect(renameTarget(f, "Gloop")).toBe("Acid/Gloop.syx");
    expect(renameTarget(f, "Gloop.syx")).toBe("Acid/Gloop.syx");
    expect(renameTarget(file("A.tb3set", "set"), "B")).toBe("B.tb3set");
  });
});

