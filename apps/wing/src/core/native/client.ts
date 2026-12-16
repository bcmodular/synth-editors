// Talking to the desk over its native protocol (TCP 2222), the one WING Edit and Mixing Station use. Unlike OSC it
// has no single subscription to fight over: every connected client is told of changes for as long as it keeps its
// connection alive (the desk hangs up after 10 s of silence). Settings are addressed by hash, so the client learns
// the part of the desk's tree it is asked about, a level at a time, from the desk's own definitions (tree.ts).
// Bytes go through an injected transport: the Electron TCP relay in the app, a scripted desk in tests.

import type { Param } from "../addresses";
import type { DeskInfo, DeskLink, LinkState } from "../link";
import type { DeskValue } from "../value";
import { parseDefinition } from "./definition";
import { AUDIO_CHANNEL, Framer, Unframer } from "./frame";
import { address, requestDefinitions, requestValue, TokenParser, type Token } from "./tokens";
import { DeskTree, fromDesk, parentPath, ROOT, toDesk, type DeskNode } from "./tree";
import { Waiters } from "./waiters";

export interface StreamTransport {
  send(bytes: Uint8Array): void;
  onData(listener: (bytes: Uint8Array) => void): () => void;
  onOpen(listener: (open: boolean) => void): () => void; // the connection opening and closing
  isOpen(): Promise<boolean>; // asked once, on starting; the app's answers false and opens a new connection (main.cjs)
}

export interface NativeOptions {
  timeoutMs?: number; // how long to wait for an answer
  renewMs?: number; // keep-alive and heartbeat
  settleMs?: number; // a list of definitions is taken as finished this long after its last one, if no end arrives
  identify?: () => Promise<DeskInfo | null>; // what the desk says it is (the discovery datagram, sent to it alone)
}

export const DEFAULT_TIMEOUT_MS = 1000;
export const KEEP_ALIVE_MS = 4000;
const SETTLE_MS = 300;
const MODEL_LEAF = "/mdl";
const UNKNOWN: DeskInfo = { name: "", model: "", serial: "", firmware: "" };

type ValueListener = (address: string, value: DeskValue) => void;
type LinkListener = (state: LinkState, info: DeskInfo | null) => void;

export class NativeClient implements DeskLink {
  private readonly transport: StreamTransport;
  private readonly options: Required<Omit<NativeOptions, "identify">>;
  private readonly identify: () => Promise<DeskInfo | null>;
  private readonly tree = new DeskTree();
  private readonly reads: Waiters<DeskValue>;
  private readonly listings: Waiters<void>;
  private readonly listed = new Map<number, Promise<void>>(); // nodes whose children have been asked for
  private readonly arrived = new Set<number>(); // nodes with definitions received since they were asked for
  private readonly valueListeners = new Set<ValueListener>();
  private readonly linkListeners = new Set<LinkListener>();
  private framer = new Framer();
  private unframer = new Unframer();
  private parser = new TokenParser();
  private current: DeskNode | undefined; // the setting the desk's next value belongs to
  private open = false;
  private state: LinkState = "connecting";
  private lastInfo: DeskInfo | null = null;
  private offs: (() => void)[] = [];
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly models = new Map<string, DeskValue>(); // each model setting's value when last seen

  constructor(transport: StreamTransport, options: NativeOptions = {}) {
    this.transport = transport;
    this.options = {
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      renewMs: options.renewMs ?? KEEP_ALIVE_MS,
      settleMs: options.settleMs ?? SETTLE_MS,
    };
    this.identify = options.identify ?? (async () => null);
    this.reads = new Waiters(this.options.timeoutMs);
    this.listings = new Waiters(this.options.timeoutMs);
  }

  get link(): LinkState {
    return this.state;
  }

  get info(): DeskInfo | null {
    return this.lastInfo;
  }

  // How much of the desk's tree has been learnt (settings and the nodes above them).
  get known(): number {
    return this.tree.size;
  }

  start(): void {
    if (this.offs.length) return;
    const renew = setInterval(() => void this.heartbeat(), this.options.renewMs);
    this.offs = [
      this.transport.onData((bytes) => this.receive(bytes)),
      this.transport.onOpen((open) => this.setOpen(open)),
      () => clearInterval(renew),
    ];
    void this.transport.isOpen().then((open) => this.setOpen(open));
  }

  stop(): void {
    for (const off of this.offs.splice(0)) off();
    this.forget(new Error("Disconnected"));
  }

  async read(param: Param): Promise<DeskValue> {
    const node = await this.setting(param.address);
    const answer = this.reads.wait(node.hash, param.address);
    this.send(requestValue(node));
    return answer;
  }

  async write(param: Param, value: DeskValue): Promise<void> {
    const node = await this.setting(param.address);
    if (node.readOnly) throw new Error(`${param.address} can't be changed`);
    this.send([...address(node), ...toDesk(node, value)]);
  }

  onValue(listener: ValueListener): () => void {
    this.valueListeners.add(listener);
    return () => this.valueListeners.delete(listener);
  }

  onLink(listener: LinkListener): () => void {
    this.linkListeners.add(listener);
    return () => this.linkListeners.delete(listener);
  }

  // --- The tree ---

  private async setting(path: string): Promise<DeskNode> {
    const node = await this.resolve(path);
    if (!node || node.type === "node") throw new Error(`The desk has no setting ${path}`);
    return node;
  }

  // The node at a path, asking the desk for each level above it that isn't known yet.
  private async resolve(path: string): Promise<DeskNode | undefined> {
    const known = this.tree.at(path);
    if (known || path === ROOT.path) return known;
    const parent = await this.resolve(parentPath(path));
    if (parent?.type !== "node") return undefined;
    await this.children(parent).catch(() => undefined);
    return this.tree.at(path);
  }

  // Ask for a node's children once; everyone who needs them waits on the same answer.
  private children(node: DeskNode): Promise<void> {
    const asked = this.listed.get(node.hash) ?? this.list(node);
    this.listed.set(node.hash, asked);
    asked.catch(() => this.listed.delete(node.hash)); // unanswered: ask again next time
    return asked;
  }

  private list(node: DeskNode): Promise<void> {
    const done = this.listings.wait(node.hash, `${node.path || "/"} (its definitions)`);
    this.send(requestDefinitions(node === ROOT ? null : node));
    return done;
  }

  // --- From the desk ---

  private receive(bytes: Uint8Array): void {
    for (const run of this.unframer.push(bytes)) {
      if (run.channel !== AUDIO_CHANNEL) continue;
      for (const token of this.parser.push(run.bytes)) this.take(token);
    }
  }

  private take(token: Token): void {
    if (token.kind === "hash") this.current = this.tree.withHash(token.hash);
    else if (token.kind === "value") this.takeValue(token.value);
    else if (token.kind === "definition") this.takeDefinition(token.body);
    else if (token.kind === "op" && token.op === "end") this.finishListings();
  }

  private takeValue(raw: DeskValue): void {
    const node = this.current;
    const value = node && fromDesk(node, raw);
    if (!node || value === undefined) return; // a setting the app hasn't asked about, or not a value
    this.noteModel(node, value);
    for (const l of this.valueListeners) l(node.path, value);
    this.reads.settle(node.hash, value);
  }

  // A model ("mdl": an FX slot's effect) has its own parameters beside it, which come and go with it. When it
  // changes, what was learnt beside it is forgotten, and asked for again when next needed.
  private noteModel(node: DeskNode, value: DeskValue): void {
    if (!node.path.endsWith(MODEL_LEAF)) return;
    const before = this.models.get(node.path);
    this.models.set(node.path, value);
    if (before === undefined || before === value) return;
    this.tree.dropSiblings(node);
    const parent = this.tree.at(parentPath(node.path));
    if (parent) this.listed.delete(parent.hash);
  }

  private takeDefinition(body: number[]): void {
    let parent: number;
    try {
      const d = parseDefinition(body);
      this.tree.add(d);
      parent = d.parent;
    } catch {
      return; // a definition the app can't read: the settings under it will be reported as missing
    }
    if (!this.listings.has(parent)) return;
    this.arrived.add(parent);
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.finishListings(), this.options.settleMs);
  }

  // The desk ends each answer; a list whose definitions have arrived is complete.
  private finishListings(): void {
    clearTimeout(this.settleTimer);
    for (const hash of this.arrived) this.listings.settle(hash, undefined);
    this.arrived.clear();
  }

  // --- The connection ---

  private send(data: number[]): void {
    this.transport.send(this.framer.frame(AUDIO_CHANNEL, data));
  }

  private setOpen(open: boolean): void {
    if (open === this.open) return;
    this.open = open;
    this.forget(new Error("Disconnected"));
    if (open) void this.heartbeat();
    else this.setLink("unreachable");
  }

  // A new connection starts from nothing: no channel selected, no half-read token, nobody waiting.
  private forget(error: Error): void {
    this.framer = new Framer();
    this.unframer = new Unframer();
    this.parser = new TokenParser();
    this.current = undefined;
    this.listed.clear();
    this.arrived.clear();
    clearTimeout(this.settleTimer);
    this.reads.failAll(error);
    this.listings.failAll(error);
  }

  // Asking for the root's definitions keeps the connection alive and shows the desk still answers.
  private async heartbeat(): Promise<void> {
    if (!this.open) return this.setLink("unreachable");
    try {
      this.framer = new Framer(); // select the channel again, as other clients' keep-alive does
      await this.list(ROOT);
      this.lastInfo = await this.identity();
      this.setLink("connected");
    } catch {
      this.setLink("unreachable");
    }
  }

  private async identity(): Promise<DeskInfo> {
    if (this.lastInfo?.model) return this.lastInfo;
    const told = await this.identify().catch(() => null);
    return told ?? this.lastInfo ?? UNKNOWN;
  }

  private setLink(state: LinkState): void {
    if (state === this.state) return;
    this.state = state;
    for (const l of this.linkListeners) l(state, this.lastInfo);
  }
}
