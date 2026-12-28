// The part of the desk's tree the app has learnt: each setting's path ("/ch/1/fdr") against its hash and type. The
// native protocol speaks in hashes; the rest of the app speaks in paths. Also turns values between the two forms.
// No imports but types and the token writers, so the fake desk can load it under plain Node.

import type { Definition, NodeType } from "./definition.ts";
import { valueBytes } from "./tokens.ts";

export interface DeskNode {
  path: string; // "" for the root
  hash: number;
  type: NodeType;
  readOnly: boolean;
  items: string[]; // an enum's choices
}

export const ROOT: DeskNode = { path: "", hash: 0, type: "node", readOnly: true, items: [] };

export const parentPath = (path: string): string => path.slice(0, Math.max(path.lastIndexOf("/"), 0));

export class DeskTree {
  private readonly byPath = new Map<string, DeskNode>([[ROOT.path, ROOT]]);
  private readonly byHash = new Map<number, DeskNode>([[ROOT.hash, ROOT]]);

  at(path: string): DeskNode | undefined {
    return this.byPath.get(path);
  }

  withHash(hash: number): DeskNode | undefined {
    return this.byHash.get(hash);
  }

  get size(): number {
    return this.byPath.size;
  }

  // Forget every setting beside this one (its own entry stays, with anything still waiting on it).
  dropSiblings(node: DeskNode): void {
    const parent = parentPath(node.path);
    const beside = [...this.byPath.values()].filter((other) => other.path !== "" && parentPath(other.path) === parent);
    for (const other of beside.filter((x) => x !== node)) {
      this.byPath.delete(other.path);
      this.byHash.delete(other.hash);
    }
  }

  // A definition from the desk. Its parent must be known already, or there is no path to give it. A numbered node
  // (a channel, a socket, an FX slot) arrives with no name: its index is its step of the path (seen on a Rack, 3.0.5).
  add(d: Definition): DeskNode | null {
    const parent = this.byHash.get(d.parent);
    if (!parent) return null;
    const step = d.name || String(d.index);
    const node: DeskNode = { path: `${parent.path}/${step}`, hash: d.hash, type: d.type, readOnly: d.readOnly, items: d.items ?? [] };
    this.byPath.set(node.path, node);
    this.byHash.set(node.hash, node);
    return node;
  }
}

type Raw = number | string;
const numeric = (raw: Raw): number | undefined => (Number.isFinite(Number(raw)) && raw !== "" ? Number(raw) : undefined);
// A choice may arrive as its name or as its place in the list (which the desk sends isn't confirmed).
const choice = (node: DeskNode, raw: Raw): string => (typeof raw === "number" ? (node.items[raw] ?? String(raw)) : raw);

const FROM_DESK: Record<NodeType, (node: DeskNode, raw: Raw) => Raw | undefined> = {
  node: () => undefined,
  linear: (_n, raw) => numeric(raw),
  log: (_n, raw) => numeric(raw),
  fader: (_n, raw) => numeric(raw),
  int: (_n, raw) => numeric(raw),
  floatEnum: (_n, raw) => numeric(raw),
  enum: choice,
  string: (_n, raw) => String(raw),
};

// A value as the app keeps it: a number for anything numeric, the name for a choice.
export const fromDesk = (node: DeskNode, raw: Raw): Raw | undefined => FROM_DESK[node.type](node, raw);

function number(node: DeskNode, value: Raw): number {
  const n = numeric(value);
  if (n === undefined) throw new Error(`${node.path} takes a number, not "${value}"`);
  return n;
}

const float = (node: DeskNode, value: Raw) => valueBytes({ as: "float", value: number(node, value) });
const text = (_node: DeskNode, value: Raw) => valueBytes({ as: "string", value: String(value) });
const TO_DESK: Record<NodeType, (node: DeskNode, value: Raw) => number[]> = {
  node: (node) => {
    throw new Error(`${node.path} isn't a setting`);
  },
  linear: float,
  log: float,
  fader: float,
  floatEnum: float,
  int: (node, value) => valueBytes({ as: "int", value: Math.round(number(node, value)) }),
  enum: text,
  string: text,
};

// A value as the token the desk takes for this setting.
export const toDesk = (node: DeskNode, value: Raw): number[] => TO_DESK[node.type](node, value);
