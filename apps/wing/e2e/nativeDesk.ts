// The fake desk's native-protocol side: the tree of settings with a hash each, definitions, value requests, writes
// and notifications, as "WING Remote Protocols" (V3.0.5) and the open-source clients describe them. It works on
// bytes handed to it, so the unit tests use it without a socket; fakeWing.ts puts it behind TCP.
//
// The hashes are made up (the real desk's are its own); the app learns them from the definitions, as it does on the
// desk. Options model what isn't confirmed yet, so the client is tested both ways.
//
// Loaded by plain Node as well, so it imports with .ts extensions and uses only erasable TypeScript.

import effectsCatalog from "../src/core/effectsCatalog.json" with { type: "json" };
import { encodeDefinition, type Definition, type NodeType } from "../src/core/native/definition.ts";
import { AUDIO_CHANNEL, Framer, Unframer } from "../src/core/native/frame.ts";
import { address, END, TokenParser, valueBytes, type Token } from "../src/core/native/tokens.ts";
import type { OscArg } from "@synth-editors/osc";
import { fxChoices, loadModel, modelSlot } from "./fxModels.ts";

export interface NativeOptions {
  enumsAsIndex?: boolean; // answer a choice with its place in the list, not its name
  noEnd?: boolean; // leave out the end-of-answer token
  echo?: boolean; // tell the writer of its own change too
}

export interface NativeRequest {
  kind: "read" | "write" | "list";
  address: string; // "" for the root
  value?: number | string;
}

export interface FakeNode {
  path: string;
  name: string;
  hash: number;
  parent: number;
  index: number;
  children: FakeNode[];
}

// Settings that are a choice from a list, by the last step of their path, with the choices.
const FX_INSERTS = ["NONE", ...Array.from({ length: 16 }, (_, i) => `FX${i + 1}`)];
const GROUPS = ["OFF", "LCL", "AUX", "A", "B", "C", "SC", "USB", "CRD", "MOD", "PLAY", "AES", "USR", "OSC", "BUS", "MAIN", "MTX"];
const CHOICES: Record<string, string[]> = {
  mode: ["PRE", "POST", "GRP"],
  chtap: ["PFL", "AFL"],
  bustap: ["PFL", "AFL"],
  maintap: ["PFL", "AFL"],
  ins: FX_INSERTS,
  grp: GROUPS,
  altgrp: GROUPS,
  mdl: effectsCatalog.effects.map((e) => e.code), // in the desk's own order
};
const LEVELS = new Set(["fdr", "lvl"]);

// FNV-1a: any spread of 32-bit numbers will do, as long as it's the same every run.
function fnv(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

const numberType = (node: FakeNode, arg: OscArg): NodeType => {
  if (arg.type === "i") return "int";
  return LEVELS.has(node.name) ? "fader" : "linear";
};

// A written value as the setting's own type: the desk converts between strings and numbers.
function convert(current: OscArg, { value }: { value: number | string }): OscArg | null {
  if (current.type === "s") return { type: "s", value: String(value) };
  const n = Number(value);
  if (value === "" || !Number.isFinite(n)) return null;
  return current.type === "i" ? { type: "i", value: Math.round(n) } : { type: "f", value: Math.fround(n) };
}

class Tree {
  readonly byHash = new Map<number, FakeNode>();
  readonly byPath = new Map<string, FakeNode>();
  readonly size: number;

  constructor(addresses: string[]) {
    this.size = addresses.length;
    const root: FakeNode = { path: "", name: "", hash: 0, parent: 0, index: 0, children: [] };
    this.byHash.set(0, root);
    this.byPath.set("", root);
    for (const address of addresses) this.place(address);
  }

  private place(path: string): FakeNode {
    const known = this.byPath.get(path);
    if (known) return known;
    const at = path.lastIndexOf("/");
    const parent = this.place(path.slice(0, at));
    const node: FakeNode = { path, name: path.slice(at + 1), hash: this.freeHash(path), parent: parent.hash, index: parent.children.length, children: [] };
    parent.children.push(node);
    this.byHash.set(node.hash, node);
    this.byPath.set(path, node);
    return node;
  }

  private freeHash(path: string): number {
    let hash = fnv(path);
    while (this.byHash.has(hash)) hash = fnv(`${path}#${hash}`);
    return hash;
  }
}

export class NativeConnection {
  private readonly desk: NativeDesk;
  private readonly out: (bytes: Uint8Array) => void;
  private readonly framer = new Framer();
  private readonly unframer = new Unframer();
  private readonly parser = new TokenParser();
  private current = 0; // the hash requests and values apply to; 0 is the root

  constructor(desk: NativeDesk, out: (bytes: Uint8Array) => void) {
    this.desk = desk;
    this.out = out;
  }

  receive(bytes: ArrayLike<number>): void {
    for (const run of this.unframer.push(bytes)) {
      if (run.channel !== AUDIO_CHANNEL) continue;
      for (const token of this.parser.push(run.bytes)) this.take(token);
    }
  }

  send(data: number[]): void {
    this.out(this.framer.frame(AUDIO_CHANNEL, data));
  }

  close(): void {
    this.desk.connections.delete(this);
  }

  private readonly ops: Record<string, () => void> = {
    root: () => (this.current = 0),
    request: () => this.desk.answerValue(this, this.desk.node(this.current)),
    define: () => this.desk.answerDefinitions(this, this.desk.node(this.current)),
  };

  private take(token: Token): void {
    if (token.kind === "hash") this.current = token.hash;
    else if (token.kind === "value") this.desk.write(this, this.desk.node(this.current), token);
    else if (token.kind === "op") this.ops[token.op]?.();
  }
}

export class NativeDesk {
  readonly connections = new Set<NativeConnection>();
  readonly requests: NativeRequest[] = [];
  options: NativeOptions;
  // A write that arrived: store it and tell whoever else listens (fakeWing.ts tells the OSC subscriber).
  onWrite: (address: string, arg: OscArg) => void = () => {};

  private readonly values: Map<string, OscArg>;
  private built: Tree | null = null;

  constructor(values: Map<string, OscArg>, options: NativeOptions = {}) {
    this.values = values;
    this.options = options;
  }

  connect(out: (bytes: Uint8Array) => void): NativeConnection {
    const connection = new NativeConnection(this, out);
    this.connections.add(connection);
    return connection;
  }

  // A change made anywhere but on `except`: every other connection is told.
  notify(address: string, arg: OscArg, except: NativeConnection | null = null): void {
    const node = this.tree.byPath.get(address);
    if (!node) return;
    for (const c of this.connections) if (c !== except || this.options.echo) c.send(this.valueOf(node, arg));
  }

  hashOf(address: string): number | undefined {
    return this.tree.byPath.get(address)?.hash;
  }

  // The setting or node with a hash, if the desk has one.
  node(hash: number): FakeNode | undefined {
    return this.tree.byHash.get(hash);
  }

  answerValue(to: NativeConnection, node: FakeNode | undefined): void {
    const arg = node && this.values.get(node.path);
    if (!node || !arg) return; // the desk doesn't answer for a setting it doesn't have
    this.requests.push({ kind: "read", address: node.path });
    to.send([...this.valueOf(node, arg), ...this.end()]);
  }

  // A node's children, or a setting's own definition.
  answerDefinitions(to: NativeConnection, node: FakeNode | undefined): void {
    if (!node) return;
    this.requests.push({ kind: "list", address: node.path });
    const defined = node.children.length ? node.children : [node];
    to.send([...defined.flatMap((n) => encodeDefinition(this.definition(n))), ...this.end()]);
  }

  write(from: NativeConnection, node: FakeNode | undefined, written: { value: number | string }): void {
    const current = node && this.values.get(node.path);
    const arg = current && convert(current, written);
    if (!node || !arg) return;
    this.requests.push({ kind: "write", address: node.path, value: arg.value as number | string });
    this.values.set(node.path, arg);
    this.modelChanged(node.path);
    this.notify(node.path, arg, from);
    this.onWrite(node.path, arg);
  }

  // After a setting changed, by either protocol: a slot's parameters follow its model, and the tree follows them.
  modelChanged(address: string): void {
    const slot = modelSlot(address);
    if (slot === null) return;
    loadModel(this.values, slot);
    this.built = null;
  }

  // The tree follows the settings the desk has: built on first use, and again if settings come or go.
  private get tree(): Tree {
    if (this.built?.size !== this.values.size) this.built = new Tree([...this.values.keys()]);
    return this.built;
  }

  private end(): number[] {
    return this.options.noEnd ? [] : [END];
  }

  private choices(node: FakeNode): string[] | undefined {
    const listed = fxChoices(this.values, node.path) ?? CHOICES[node.name];
    const now = this.values.get(node.path)?.value;
    return listed && typeof now === "string" && !listed.includes(now) ? [...listed, now] : listed;
  }

  private definition(node: FakeNode): Definition {
    // A numbered node (a channel, a socket, an FX slot) has no name on the real desk: its number is its index.
    const numbered = /^\d+$/.test(node.name);
    const called = numbered ? { index: Number(node.name), name: "", longName: "" } : { index: node.index, name: node.name, longName: node.name.toUpperCase() };
    const head = { parent: node.parent, hash: node.hash, ...called, readOnly: false };
    const arg = this.values.get(node.path);
    if (!arg) return { ...head, type: "node" };
    if (arg.type !== "s") return { ...head, type: numberType(node, arg), min: -144, max: 127, steps: 0 };
    const items = this.choices(node);
    return items ? { ...head, type: "enum", items } : { ...head, type: "string", maxLength: 16 };
  }

  private valueOf(node: FakeNode, arg: OscArg): number[] {
    return [...address(node), ...this.valueToken(node, arg)];
  }

  private valueToken(node: FakeNode, arg: OscArg): number[] {
    if (arg.type === "i") return valueBytes({ as: "int", value: arg.value });
    if (arg.type === "f") return valueBytes({ as: "float", value: arg.value });
    const text = String(arg.value);
    const items = this.options.enumsAsIndex ? this.choices(node) : undefined;
    return items ? valueBytes({ as: "int", value: items.indexOf(text) }) : valueBytes({ as: "string", value: text });
  }
}
