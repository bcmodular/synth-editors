import { describe, expect, it } from "vitest";
import { MERGE_MS, discard, emptyHistory, fileStep, keepFileSteps, keepSessionSteps, record, redo, redoLabel, sessionStep, undo, undoLabel } from "./undoHistory";
import type { History as HistoryOf } from "./undoHistory";

// The apps snapshot their sessions; a number will do here.
interface Snapshot {
  active: number;
}
type History = HistoryOf<Snapshot>;

const snap = (n: number): Snapshot => ({ active: n });
const step = (n: number, label = `step ${n}`) => sessionStep(label, snap(n));
const edit = (n: number, key: string, at: number) => sessionStep(`edit ${key}`, snap(n), { key, at });

describe("undo history", () => {
  // Take `n` steps with `go` from `now`, returning the snapshots restored and the history after.

  it("an edit after an undo doesn't join the step before", () => {
    const h = record(record(emptyHistory, edit(0, "cutoff", 0)), step(1));
    const u = undo(h, snap(2))!;
    expect(record(u.history, edit(3, "cutoff", 10)).past).toHaveLength(2);
  });
});

describe("library file steps", () => {
  const noop = () => Promise.resolve();
  const action = { undo: noop, redo: noop };

  it("undo and redo hand back the file action, mixed in with session steps", () => {
    const h = record(record(emptyHistory, step(0)), fileStep("Rename Acid", action));
    const changes = (go: typeof undo, from: History) => {
      const first = go(from, snap(1))!;
      const second = go(first.history, snap(1))!;
      return { kinds: [first.change.kind, second.change.kind], h: second.history };
    };
    const back = changes(undo, h);
    expect(back.kinds).toEqual(["file", "session"]);
    expect(redoLabel(back.h)).toBe("step 0");
    expect(changes(redo, back.h).kinds).toEqual(["session", "file"]);
  });

  it("a failed file step is dropped", () => {
    const u = undo(record(record(emptyHistory, step(0)), fileStep("Rename Acid", action)), snap(1))!;
    const h = discard(u.history, u.moved);
    expect(h.future).toHaveLength(0);
    expect(undoLabel(h)).toBe("step 0");
  });

  it("opening a set keeps only the file steps", () => {
    const h = record(record(record(emptyHistory, step(0)), fileStep("Move Bass", action)), step(1));
    const u = undo(h, snap(2))!;
    const kept = keepFileSteps(u.history);
    expect(kept.past.map((s) => s.label)).toEqual(["Move Bass"]);
    expect(kept.future).toHaveLength(0);
  });

  it("keeps only session steps when the file steps no longer apply", () => {
    const action = { undo: async () => {}, redo: async () => {} };
    const h = record(record(record(emptyHistory, fileStep("Fader A1", action)), step(0)), fileStep("MUTE A2", action));
    expect(keepSessionSteps(h).past.map((s) => s.label)).toEqual(["step 0"]);
  });

  it("merges file steps with one key in quick succession, keeping the first one's undo", () => {
    const first = { undo: async () => {}, redo: async () => {} };
    const later = { undo: async () => {}, redo: async () => {} };
    let h: History = record(emptyHistory, fileStep("Level A1", first, { key: "level:1", at: 0 }));
    h = record(h, fileStep("Level A1", later, { key: "level:1", at: MERGE_MS / 2 }));
    expect(h.past).toHaveLength(1);
    expect(h.past[0]!.change).toEqual({ kind: "file", action: first });
    h = record(h, fileStep("Level A1", later, { key: "level:1", at: MERGE_MS * 3 }));
    expect(h.past).toHaveLength(2);
  });
});
