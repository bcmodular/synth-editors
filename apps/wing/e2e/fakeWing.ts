// A fake Wing Rack for the end-to-end tests and for trying the app without the desk (npm run fake:wing): a server on
// this machine that answers reads, takes writes, and sends notifications the way "WING Remote Protocols" (V3.0.5)
// describes, over the desk's native protocol (TCP; nativeDesk.ts has the protocol): every connected client is told of
// changes made elsewhere, and a connection that says nothing for 10 s is closed. Seeded with an example studio
// (rig.ts).
//
// The discovery datagram "WING?" (UDP) answers with the desk's identity. The real desk takes both on 2222; the fake
// takes both on one port number of its own. Values are kept as typed arguments (int, float or string).
//
// Loaded by plain Node (runFake.ts) as well as Playwright, so it imports with .ts extensions and uses only erasable
// TypeScript.

import dgram from "node:dgram";
import net, { type AddressInfo } from "node:net";
import type { Param } from "../src/core/addresses.ts";
import { argFor } from "../src/core/argFor.ts";
import type { OscArg } from "@synth-editors/osc";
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

const IDLE_MS = 10_000;
const PORT_TRIES = 5;
const DISCOVERY = "WING?";

export class FakeWing {
  discoveries = 0; // "WING?" datagrams heard
  readonly native: NativeDesk;

  private down = false;
  private readonly socket = dgram.createSocket("udp4");
  private readonly server = net.createServer((s) => this.accept(s));
  private readonly sockets = new Set<net.Socket>();
  private readonly idleMs: number;
  private readonly values: Map<string, OscArg>;
  private readonly identity: string;

  private constructor(init: FakeWingInit) {
    this.values = init.values ?? defaultDesk();
    this.identity = ["WING", "127.0.0.1", init.name ?? "FAKE-WING", init.model ?? "wing-rack", "FAKE0001", init.firmware ?? "3.0.5"].join(",");
    this.idleMs = init.idleMs ?? IDLE_MS;
    this.native = new NativeDesk(this.values, init.native);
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

  // How many times the app has asked for a value whose address contains `part`.
  reads(part: string): number {
    return this.native.requests.filter((r) => r.kind === "read" && r.address.includes(part)).length;
  }

  // Every value the app has written, oldest first.
  get writes(): { address: string; value: unknown }[] {
    return this.native.requests.filter((r) => r.kind === "write").map((r) => ({ address: r.address, value: r.value }));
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

  // A change made on the desk itself (its screen, WING Edit): stored and sent to every client (unless the network is
  // down, when the app misses it).
  set(param: Param, value: number | string): void {
    const arg = argFor(param, value);
    this.values.set(param.address, arg);
    this.native.modelChanged(param.address);
    this.native.notify(param.address, arg);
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

  // A datagram: only the discovery question is answered.
  private receive(bytes: Buffer, rinfo: dgram.RemoteInfo): void {
    if (this.down || bytes.toString("latin1") !== DISCOVERY) return;
    this.discoveries++;
    this.socket.send(this.identity, rinfo.port, rinfo.address);
  }
}
