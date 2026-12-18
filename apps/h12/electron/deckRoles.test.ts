import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

interface Roles {
  want(role: "left" | "right"): void;
  pick(list: unknown[]): string;
  swap(): void;
}

const { deckRoles } = createRequire(import.meta.url)("./deckRoles.cjs") as { deckRoles: (file: string) => Roles };

const A = { deviceId: "a", serialNumber: "100" };
const B = { deviceId: "b", serialNumber: "200" };

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function fresh(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "deck-roles-"));
  dirs.push(dir);
  return path.join(dir, "deck-roles.json");
}

// What the page gets for each role with these decks plugged in: [left, right].
function handed(roles: Roles, list: unknown[]): string[] {
  return (["left", "right"] as const).map((role) => {
    roles.want(role);
    return roles.pick(list);
  });
}

describe("deckRoles", () => {
  it("makes the lower serial the left the first time both are plugged in, and keeps it", () => {
    const file = fresh();
    expect(handed(deckRoles(file), [B, A])).toEqual(["a", "b"]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ left: "100" });
  });

  it("gives one deck alone the side it has with the other: the left one left, the right one right", () => {
    const file = fresh();
    handed(deckRoles(file), [A, B]);
    const roles = deckRoles(file);
    expect(handed(roles, [A])).toEqual(["a", ""]);
    expect(handed(roles, [B])).toEqual(["", "b"]);
  });

  it("takes one deck as the left while no left is known", () => {
    expect(handed(deckRoles(fresh()), [B])).toEqual(["b", ""]);
  });

  it("swaps the two, and not one alone", () => {
    const file = fresh();
    const roles = deckRoles(file);
    handed(roles, [A, B]);
    roles.swap();
    expect(handed(roles, [A, B])).toEqual(["b", "a"]);
    handed(roles, [A]); // now the right one, alone
    roles.swap();
    expect(handed(deckRoles(file), [A, B])).toEqual(["b", "a"]);
  });

  it("hands over nothing with no deck", () => {
    expect(handed(deckRoles(fresh()), [])).toEqual(["", ""]);
  });
});
