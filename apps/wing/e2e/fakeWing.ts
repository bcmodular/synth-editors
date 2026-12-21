// A fake Wing Rack for the end-to-end tests and for trying the app before the desk arrives (npm run fake:wing): a
// server on this machine that answers reads, takes writes, and sends notifications the way "WING Remote Protocols"
// (V3.0.5) describes, over both of the desk's protocols. Seeded with an example studio (rig.ts).
//
// Native (TCP; nativeDesk.ts has the protocol): every connected client is told of changes made elsewhere, and a
// connection that says nothing for 10 s is closed.
//
// OSC (UDP):
// - A read (an address with no arguments) answers ",sff" or ",sfi" for a number (as shown, position 0-1, value) and
//   ",s" for text or a choice from a list. The position isn't modelled (always 0); the app doesn't use it.
// - A write takes a string, int or float, whatever the setting's own type. Nothing is echoed to the writer.
// - "/*S" subscribes to changes for 10 s. The desk has one subscription: the last client to ask gets it.
// - "/?" and the discovery datagram "WING?" answer with the desk's identity.
//
// The real desk takes discovery (UDP) and native (TCP) on 2222 and OSC (UDP) on 2223; the fake takes all three on
// one port number.
//
// Loaded by plain Node (runFake.ts) as well as Playwright, so it imports with .ts extensions and uses only erasable
// TypeScript.

import dgram from "node:dgram";
import net, { type AddressInfo } from "node:net";
import type { Param } from "../src/core/addresses.ts";
import { argFor } from "../src/core/argFor.ts";
import { decodePacket, encodeMessage, float, str, type OscArg, type OscMessage } from "@synth-editors/osc";
import { NativeDesk, type NativeOptions } from "./nativeDesk.ts";
import { defaultDesk } from "./rig.ts";

export interface FakeWingInit {
  name?: string;
  model?: string;
  firmware?: string;
  values?: Map<string, OscArg>; // the desk's state; default: the example studio
  native?: NativeOptions; // how the native side behaves where the real desk's behaviour isn't confirmed
  idleMs?: number; // how long a native connection may stay silent
}

export interface FakeReceived extends OscMessage {
  from: number; // the client's port
}

const SUBSCRIPTION_MS = 10_000;
const IDLE_MS = 10_000;
const PORT_TRIES = 5;
const DISCOVERY = "WING?";

interface Client {
  address: string;
  port: number;
  until: number;
}

// A written argument as the setting's own type: the desk converts strings, ints and floats.
function convert(to: OscArg["type"], arg: OscArg): OscArg | null {
  if (arg.type === "b") return null;
  if (to === "s") return str(String(arg.value));
  const n = Number(arg.value);
  if (!Number.isFinite(n)) return null;
  return to === "i" ? { type: "i", value: Math.round(n) } : float(n);
}

// A value as the desk shows it: "-oo" for a level that's off, else the number.
const shown = (arg: OscArg): string => (arg.type === "f" && arg.value <= -144 ? "-oo" : String(arg.value));

const answerTo = (current: OscArg): OscArg[] => (current.type === "s" ? [current] : [str(shown(current)), float(0), current]);

export class FakeWing {
  readonly received: FakeReceived[] = [];
  discoveries = 0; // "WING?" datagrams heard
  readonly native: NativeDesk;

  private down = false;
  private readonly socket = dgram.createSocket("udp4");
  private readonly server = net.createServer((s) => this.accept(s));
  private readonly sockets = new Set<net.Socket>();
  private readonly idleMs: number;
  private readonly values: Map<string, OscArg>;
  private readonly identity: string;
  private subscriber: Client | null = null;

  private constructor(init: FakeWingInit) {
    this.values = init.values ?? defaultDesk();
    this.identity = ["WING", "127.0.0.1", init.name ?? "FAKE-WING", init.model ?? "wing-rack", "FAKE0001", init.firmware ?? "3.0.5"].join(",");
    this.idleMs = init.idleMs ?? IDLE_MS;
    this.native = new NativeDesk(this.values, init.native);
    this.native.onWrite = (address, arg) => this.notify({ address, args: [arg] }, null);
    this.socket.on("message", (bytes, rinfo) => this.receive(bytes, rinfo));
  }

  // TCP and UDP on the same port number: a free one unless told. (A free TCP port is occasionally taken for UDP:
  // then another is tried.)
  static async start(init: FakeWingInit = {}, port = 0): Promise<FakeWing> {
    for (let attempt = 1; ; attempt++) {
      const fake = new FakeWing(init);
      try {
        await fake.listen(port);
        return fake;
      } catch (e) {
        await fake.stop();
        if (port !== 0 || attempt === PORT_TRIES) throw e;
      }
    }
  }

  private async listen(port: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(port, "127.0.0.1", resolve);
    });
    const taken = (this.server.address() as AddressInfo).port;
    await new Promise<void>((resolve, reject) => {
      this.socket.once("error", reject);
      this.socket.bind(taken, "127.0.0.1", resolve);
    });
  }

  // Drop everything, as if the network were down: packets go unanswered and connections are cut and refused.
  get offline(): boolean {
    return this.down;
  }

  set offline(down: boolean) {
    this.down = down;
    if (down) for (const s of this.sockets) s.destroy();
  }

  // Native connections open now.
  get connections(): number {
    return this.sockets.size;
  }

  // How many times the app has asked for a value whose address contains `part`, over either protocol.
  reads(part: string): number {
    const osc = this.received.filter((m) => m.args.length === 0 && m.address.includes(part)).length;
    return osc + this.native.requests.filter((r) => r.kind === "read" && r.address.includes(part)).length;
  }

  // Every value the app has written, over either protocol, oldest first within each.
  get writes(): { address: string; value: unknown }[] {
    const osc = this.received.filter((m) => m.args.length > 0 && this.values.has(m.address)).map((m) => ({ address: m.address, value: m.args[0]!.value }));
    return [...osc, ...this.native.requests.filter((r) => r.kind === "write").map((r) => ({ address: r.address, value: r.value }))];
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port;
  }

  get host(): string {
    return `127.0.0.1:${this.port}`;
  }

  get(address: string): OscArg["value"] | undefined {
    return this.values.get(address)?.value;
  }

  // A change made on the desk itself (its screen, WING Edit): stored and sent to every native client and the OSC
  // subscriber (unless the network is down, when the app misses it).
  set(param: Param, value: number | string): void {
    const arg = argFor(param, value);
    this.values.set(param.address, arg);
    this.native.modelChanged(param.address);
    this.notify({ address: param.address, args: [arg] }, null);
    this.native.notify(param.address, arg);
  }

  // Several changes made on the desk at once.
  setAll(changes: [Param, number | string][]): void {
    for (const [param, value] of changes) this.set(param, value);
  }

  // Messages the app sent, by address, oldest first.
  sent(address: string): FakeReceived[] {
    return this.received.filter((m) => m.address === address);
  }

  async stop(): Promise<void> {
    for (const s of this.sockets) s.destroy();
    // Either may never have opened, if its port was taken.
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
    await new Promise<void>((resolve) => {
      try {
        this.socket.close(() => resolve());
      } catch {
        resolve();
      }
    });
  }

  // A native client connecting.
  private accept(s: net.Socket): void {
    if (this.down) return void s.destroy();
    this.sockets.add(s);
    s.setNoDelay(true);
    s.setTimeout(this.idleMs, () => s.destroy()); // the desk hangs up on a client it hasn't heard from
    const connection = this.native.connect((bytes) => s.write(bytes));
    s.on("data", (bytes: Buffer) => connection.receive(bytes));
    s.on("error", () => s.destroy());
    s.on("close", () => {
      connection.close();
      this.sockets.delete(s);
    });
  }

  private receive(bytes: Buffer, rinfo: dgram.RemoteInfo): void {
    if (this.down) return;
    if (bytes.toString("latin1") === DISCOVERY) {
      this.discoveries++;
      this.socket.send(this.identity, rinfo.port, rinfo.address);
      return;
    }
    for (const m of decodePacket(new Uint8Array(bytes))) {
      this.received.push({ ...m, from: rinfo.port });
      this.answer(m, rinfo);
    }
  }

  // Messages that aren't values, by address.
  private readonly commands: Record<string, (from: dgram.RemoteInfo) => void> = {
    "/*S": (from) => (this.subscriber = { address: from.address, port: from.port, until: Date.now() + SUBSCRIPTION_MS }),
    "/?": (from) => this.reply(from, "/?", [str(this.identity)]),
  };

  private answer(m: OscMessage, from: dgram.RemoteInfo): void {
    const command = this.commands[m.address];
    if (command) return command(from);
    const current = this.values.get(m.address);
    if (!current) return; // the desk doesn't answer for a setting it doesn't have
    if (m.args.length === 0) return this.reply(from, m.address, answerTo(current));
    const arg = convert(current.type, m.args[0]!);
    if (!arg) return;
    this.values.set(m.address, arg);
    this.native.modelChanged(m.address);
    this.notify({ address: m.address, args: [arg] }, from.port);
    this.native.notify(m.address, arg);
  }

  // Tell the subscribed client, unless it made the change itself (the desk doesn't echo).
  private notify(m: OscMessage, exceptPort: number | null): void {
    const c = this.listener(exceptPort);
    if (c) this.socket.send(encodeMessage(m.address, m.args), c.port, c.address);
  }

  // The client whose subscription is still running, if it isn't the one given.
  private listener(exceptPort: number | null): Client | null {
    const c = this.subscriber;
    if (this.down || !c) return null;
    return c.until > Date.now() && c.port !== exceptPort ? c : null;
  }

  private reply(to: dgram.RemoteInfo, address: string, args: OscArg[]): void {
    this.socket.send(encodeMessage(address, args), to.port, to.address);
  }
}
