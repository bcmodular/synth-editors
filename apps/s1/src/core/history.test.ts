import { describe, expect, it } from "vitest";
import { canRedo, canUndo, emptyHistory, MERGE_MS, record, redo, undo, type Edit } from "./history";

const v = (value: number) => ({ value, source: "live" as const });
// An edit to `key` in `pattern` from one value to another, at `at` ms.
const edit = (pattern: number, key: string, [before, after]: [number, number], at: number): Edit =>
  ({ pattern, key, before: v(before), after: v(after), at });

describe("history", () => {
  it("joins a drag on one parameter into one step", () => {
    let h = record(emptyHistory, edit(3, "VCF_CUTOFF", [10, 20], 0));
    h = record(h, edit(3, "VCF_CUTOFF", [20, 30], 100));
    expect(h.past).toHaveLength(1);
    expect(h.past[0]).toMatchObject({ before: v(10), after: v(30) });
    h = record(h, edit(3, "VCF_CUTOFF", [30, 40], 100 + MERGE_MS + 1));
    expect(h.past).toHaveLength(2);
  });

  it("undoes and redoes the current pattern's newest edit only", () => {
    let h = record(emptyHistory, edit(3, "VCF_CUTOFF", [10, 20], 0));
    h = record(h, edit(4, "VCF_CUTOFF", [50, 60], 10));
    const u = undo(h, 3)!;
    expect(u.edit).toMatchObject({ pattern: 3, before: v(10) });
    expect(canUndo(u.history, 3)).toBe(false);
    expect(canUndo(u.history, 4)).toBe(true);
    expect(canRedo(u.history, 3)).toBe(true);
    const r = redo(u.history, 3)!;
    expect(r.edit.after).toEqual(v(20));
    expect(undo(emptyHistory, 3)).toBeNull();
  });

  it("clears a pattern's redo when it's edited again", () => {
    let h = record(emptyHistory, edit(3, "VCF_CUTOFF", [10, 20], 0));
    h = undo(h, 3)!.history;
    h = record(h, edit(3, "VCF_RESONANCE", [0, 5], 5000));
    expect(canRedo(h, 3)).toBe(false);
  });
});
