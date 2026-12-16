// A fake Wing Rack for the end-to-end tests and for trying the app before the desk arrives (npm run fake:wing): a UDP
// server on this machine that answers reads, takes writes, and sends notifications the way "WING Remote Protocols"
// (V3.0.5) describes. Seeded with an example studio (rig.ts).
//
// - A read (an address with no arguments) answers ",sff" or ",sfi" for a number (as shown, position 0-1, value) and
//   ",s" for text or a choice from a list. The position isn't modelled (always 0); the app doesn't use it.
// - A write takes a string, int or float, whatever the setting's own type. Nothing is echoed to the writer.
// - "/*S" subscribes to changes for 10 s. The desk has one subscription: the last client to ask gets it.
// - "/?" and the discovery datagram "WING?" answer with the desk's identity. The real desk takes discovery on UDP
//   2222 and OSC on 2223; the fake does both on its one socket.
//
// Loaded by plain Node (runFake.ts) as well as Playwright, so it imports with .ts extensions and uses only erasable
// TypeScript.

import dgram from "node:dgram";
import type { AddressInfo } from "node:net";
import type { Param } from "../src/core/addresses.ts";
import { argFor } from "../src/core/argFor.ts";
import { decodePacket, encodeMessage, float, str, type OscArg, type OscMessage } from "../src/core/osc.ts";
import { defaultDesk } from "./rig.ts";

export interface FakeWingInit {
  name?: string;
  model?: string;
  firmware?: string;
  values?: Map<string, OscArg>; // the desk's state; default: the example studio
}

export interface FakeReceived extends OscMessage {
  from: number; // the client's port
}

const SUBSCRIPTION_MS = 10_000;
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
  offline = false; // drop everything, as if the network were down

  private readonly socket = dgram.createSocket("udp4");
  private readonly values: Map<string, OscArg>;
  private readonly identity: string;
  private subscriber: Client | null = null;

  private constructor(init: FakeWingInit) {
    this.values = init.values ?? defaultDesk();
    this.identity = ["WING", "127.0.0.1", init.name ?? "FAKE-WING", init.model ?? "wing-rack", "FAKE0001", init.firmware ?? "3.0.5"].join(",");
    this.socket.on("message", (bytes, rinfo) => this.receive(bytes, rinfo));
  }

  static async start(init: FakeWingInit = {}, port = 0): Promise<FakeWing> {
    const fake = new FakeWing(init);
    await new Promise<void>((resolve) => fake.socket.bind(port, "127.0.0.1", resolve));
    return fake;
  }

  get port(): number {
    return (this.socket.address() as AddressInfo).port;
  }

  get host(): string {
    return `127.0.0.1:${this.port}`;
  }

  get(address: string): OscArg["value"] | undefined {
    return this.values.get(address)?.value;
  }

  // A change made on the desk itself (its screen, WING Edit): stored and sent to the subscribed client (unless the
  // network is down, when the app misses it).
  set(param: Param, value: number | string): void {
    const arg = argFor(param, value);
    this.values.set(param.address, arg);
    this.notify({ address: param.address, args: [arg] }, null);
  }

  // Several changes made on the desk at once.
  setAll(changes: [Param, number | string][]): void {
    for (const [param, value] of changes) this.set(param, value);
  }

  // Messages the app sent, by address, oldest first.
  sent(address: string): FakeReceived[] {
    return this.received.filter((m) => m.address === address);
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.socket.close(() => resolve()));
  }

  private receive(bytes: Buffer, rinfo: dgram.RemoteInfo): void {
    if (this.offline) return;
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
    this.notify({ address: m.address, args: [arg] }, from.port);
  }

  // Tell the subscribed client, unless it made the change itself (the desk doesn't echo).
  private notify(m: OscMessage, exceptPort: number | null): void {
    const c = this.listener(exceptPort);
    if (c) this.socket.send(encodeMessage(m.address, m.args), c.port, c.address);
  }

  // The client whose subscription is still running, if it isn't the one given.
  private listener(exceptPort: number | null): Client | null {
    const c = this.subscriber;
    if (this.offline || !c) return null;
    return c.until > Date.now() && c.port !== exceptPort ? c : null;
  }

  private reply(to: dgram.RemoteInfo, address: string, args: OscArg[]): void {
    this.socket.send(encodeMessage(address, args), to.port, to.address);
  }
}
