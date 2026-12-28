import { describe, expect, it } from "vitest";
import type { Definition } from "./definition";
import { DeskTree, fromDesk, parentPath, toDesk, type DeskNode } from "./tree";

const def = (parent: number, hash: number, name: string, extra: Partial<Definition> = {}): Definition => ({
  parent, hash, index: 0, name, longName: "", type: "node", readOnly: false, ...extra,
});

describe("DeskTree", () => {
  it("builds paths from definitions, parent first", () => {
    const tree = new DeskTree();
    expect(tree.add(def(0, 10, "ch"))?.path).toBe("/ch");
    expect(tree.add(def(10, 11, "1"))?.path).toBe("/ch/1");
    expect(tree.add(def(11, 12, "fdr", { type: "fader" }))).toMatchObject({ path: "/ch/1/fdr", hash: 12, type: "fader" });
    expect(tree.at("/ch/1/fdr")?.hash).toBe(12);
    expect(tree.withHash(11)?.path).toBe("/ch/1");
    expect(tree.at("")?.type).toBe("node");
  });

  it("takes a nameless definition's index as its step of the path", () => {
    const tree = new DeskTree();
    tree.add(def(0, 10, "fx"));
    expect(tree.add(def(10, 11, "", { index: 1 }))?.path).toBe("/fx/1");
    expect(tree.add(def(10, 12, "", { index: 2 }))?.path).toBe("/fx/2");
  });

  it("can't place a definition whose parent it hasn't seen", () => {
    expect(new DeskTree().add(def(99, 100, "lost"))).toBeNull();
  });

  it("knows a path's parent", () => {
    expect(parentPath("/ch/1/fdr")).toBe("/ch/1");
    expect(parentPath("/ch")).toBe("");
  });
});

const node = (type: DeskNode["type"], items: string[] = []): DeskNode => ({ path: "/x", hash: 1, type, readOnly: false, items });

describe("values", () => {
  it("reads numbers as numbers and choices by name", () => {
    expect(fromDesk(node("fader"), -10)).toBe(-10);
    expect(fromDesk(node("int"), "12")).toBe(12);
    expect(fromDesk(node("int"), "")).toBeUndefined();
    expect(fromDesk(node("enum", ["PRE", "POST"]), "POST")).toBe("POST");
    expect(fromDesk(node("enum", ["PRE", "POST"]), 1)).toBe("POST");
    expect(fromDesk(node("enum", ["PRE", "POST"]), 7)).toBe("7");
    expect(fromDesk(node("string"), 42)).toBe("42");
    expect(fromDesk(node("node"), 1)).toBeUndefined();
  });

  it("writes each setting in its own form", () => {
    expect(toDesk(node("fader"), -144)).toEqual([0xd5, 0xc3, 0x10, 0, 0]);
    expect(toDesk(node("int"), 1)).toEqual([1]);
    expect(toDesk(node("int"), 0.6)).toEqual([1]);
    expect(toDesk(node("enum"), "PRE")).toEqual([0x82, 0x50, 0x52, 0x45]);
    expect(toDesk(node("string"), "")).toEqual([0xd0]);
    expect(() => toDesk(node("int"), "loud")).toThrow('/x takes a number, not "loud"');
    expect(() => toDesk(node("node"), 1)).toThrow("isn't a setting");
  });
});
