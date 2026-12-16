import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeDesk, type NativeConnection, type NativeOptions } from "../../../e2e/nativeDesk";
import { defaultDesk } from "../../../e2e/rig";
import { config, fader, fx, insert, send, strip } from "../addresses";
import { DeskTimeout } from "../link";
import { deskReadList } from "../readList";
import { readAll } from "../reader";
import { NativeClient, type StreamTransport } from "./client";

// The fake desk's native side on the other end of a transport. `plug(false)` pulls the cable; `silent` makes the
// desk deaf. The desk's bytes arrive later, and in pieces of `chunk` bytes if asked, as they would from a socket.
class Wire implements StreamTransport {
  readonly values = defaultDesk();
  readonly desk: NativeDesk;
  silent = false;
  private readonly chunk: number;
  private toClient: ((b: Uint8Array) => void) | null = null;
  private openListener: ((open: boolean) => void) | null = null;
  private connection: NativeConnection | null;

  constructor(options: NativeOptions = {}, chunk = Infinity) {
    this.desk = new NativeDesk(this.values, options);
    this.chunk = chunk;
    this.connection = this.desk.connect(this.deliver);
  }

  private readonly deliver = (bytes: Uint8Array) => {
    for (let at = 0; at < bytes.length; at += this.chunk) {
      const piece = bytes.slice(at, at + this.chunk);
      queueMicrotask(() => this.toClient?.(piece));
    }
  };

  plug(open: boolean): void {
    this.connection?.close();
    this.connection = open ? this.desk.connect(this.deliver) : null;
    this.openListener?.(open);
  }

  send(bytes: Uint8Array): void {
    if (!this.silent) this.connection?.receive(bytes);
  }

  onData(listener: (b: Uint8Array) => void): () => void {
    this.toClient = listener;
    return () => (this.toClient = null);
  }

  onOpen(listener: (open: boolean) => void): () => void {
    this.openListener = listener;
    return () => (this.openListener = null);
  }

  isOpen = async () => this.connection !== null;
}

const wired = (options: NativeOptions = {}, chunk?: number) => new Wire(options, chunk);

const INFO = { name: "Studio", model: "wing-rack", serial: "S1", firmware: "3.0.5" };
const identify = async () => INFO;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function started(w: Wire) {
  const client = new NativeClient(w, { identify });
  client.start();
  await vi.advanceTimersByTimeAsync(0);
  return client;
}

describe("NativeClient", () => {
  it("connects when the desk answers for its root, and says what the desk is", async () => {
    const w = wired();
    const client = new NativeClient(w, { identify });
    const links = vi.fn();
    client.onLink(links);
    client.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.link).toBe("connected");
    expect(client.info).toEqual(INFO);
    expect(links).toHaveBeenCalledWith("connected", INFO);
    expect(w.desk.requests).toEqual([{ kind: "list", address: "" }]);
    client.stop();
  });

  it("keeps the connection alive every 4 s", async () => {
    const w = wired();
    const client = await started(w);
    await vi.advanceTimersByTimeAsync(8000);
    expect(w.desk.requests.filter((r) => r.kind === "list" && r.address === "")).toHaveLength(3);
    expect(client.link).toBe("connected");
    client.stop();
  });

  it("reads a setting by path, learning the levels above it once", async () => {
    const w = wired();
    const client = await started(w);
    const values = vi.fn();
    client.onValue(values);
    const m = send(strip("ch", 6), 6);
    const reading = Promise.all([client.read(m.level), client.read(m.mode), client.read(m.on)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(await reading).toEqual([0, "PRE", 1]);
    expect(values).toHaveBeenCalledWith("/ch/6/send/6/mode", "PRE");
    const lists = w.desk.requests.filter((r) => r.kind === "list").map((r) => r.address);
    expect(lists).toEqual(["", "/ch", "/ch/6", "/ch/6/send", "/ch/6/send/6"]);

    const again = client.read(m.level);
    await vi.advanceTimersByTimeAsync(0);
    await again;
    expect(w.desk.requests.filter((r) => r.kind === "list")).toHaveLength(5);
    client.stop();
  });

  it("reads the whole desk with nothing missing, even when the bytes arrive a few at a time", async () => {
    const w = wired({}, 7);
    const client = await started(w);
    const cache = new Map<string, number | string>();
    client.onValue((a, v) => cache.set(a, v));
    const reading = readAll(client, deskReadList());
    await vi.advanceTimersByTimeAsync(50);
    const progress = await reading;
    expect(progress.missing).toEqual([]);
    expect(cache.size).toBe(deskReadList().length);
    expect(cache.get(config(strip("ch", 6)).name.address)).toBe("TR-8S");
    expect(cache.get(fx(1).model.address)).toBe("HALL");
    expect(cache.get(insert(strip("bus", 2), "pre").slot.address)).toBe("FX1");
    client.stop();
  });

  it("reads choices by name when the desk answers with their place in the list", async () => {
    const w = wired({ enumsAsIndex: true });
    const client = await started(w);
    const reading = Promise.all([client.read(send(strip("ch", 6), 6).mode), client.read(fx(2).model)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(await reading).toEqual(["PRE", "ST-DL"]);
    client.stop();
  });

  it("still learns the tree when the desk doesn't end its answers", async () => {
    const w = wired({ noEnd: true });
    const client = new NativeClient(w, { identify });
    client.start();
    await vi.advanceTimersByTimeAsync(300);
    expect(client.link).toBe("connected");
    const reading = client.read(fader(strip("bus", 1)));
    await vi.advanceTimersByTimeAsync(900);
    expect(await reading).toBe(0);
    client.stop();
  });

  it("says a setting the desk doesn't have is missing, without waiting", async () => {
    const w = wired();
    w.values.delete("/fx/3/mdl");
    const client = await started(w);
    const reading = client.read(fx(3).model).catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(0);
    expect(await reading).toBe("The desk has no setting /fx/3/mdl");
    client.stop();
  });

  it("writes each setting in its own form, and the desk has it", async () => {
    const w = wired();
    const client = await started(w);
    const m = send(strip("ch", 11), 6);
    await Promise.all([client.write(m.on, 1), client.write(m.level, -10), client.write(m.mode, "PRE"),
      client.write(config(strip("ch", 11)).name, "S-1 synth")].map(async (p) => {
      await vi.advanceTimersByTimeAsync(0);
      return p;
    }));
    expect(w.values.get(m.on.address)).toEqual({ type: "i", value: 1 });
    expect(w.values.get(m.level.address)).toEqual({ type: "f", value: -10 });
    expect(w.values.get(m.mode.address)).toEqual({ type: "s", value: "PRE" });
    expect(w.values.get("/ch/11/name")).toEqual({ type: "s", value: "S-1 synth" });
    expect(w.desk.requests.filter((r) => r.kind === "write")).toHaveLength(4);
    client.stop();
  });

  it("won't write a number setting with text", async () => {
    const w = wired();
    const client = await started(w);
    const writing = client.write(fader(strip("ch", 1)), "loud").catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(0);
    expect(await writing).toBe('/ch/1/fdr takes a number, not "loud"');
    client.stop();
  });

  it("passes on changes made elsewhere, for settings it has learnt", async () => {
    const w = wired();
    const client = await started(w);
    const name = config(strip("bus", 6)).name;
    const first = client.read(name);
    await vi.advanceTimersByTimeAsync(0);
    await first;
    const values = vi.fn();
    client.onValue(values);
    w.desk.notify(name.address, { type: "s", value: "P-6 Mix" });
    w.desk.notify("/ch/40/name", { type: "s", value: "never asked about" });
    await vi.advanceTimersByTimeAsync(0);
    expect(values.mock.calls).toEqual([["/bus/6/name", "P-6 Mix"]]);
    client.stop();
  });

  it("times out a read the desk doesn't answer", async () => {
    const w = wired();
    const client = await started(w);
    const first = client.read(fader(strip("ch", 1)));
    await vi.advanceTimersByTimeAsync(0);
    await first;
    w.silent = true;
    const reading = client.read(fader(strip("ch", 1))).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await reading).toBeInstanceOf(DeskTimeout);
    client.stop();
  });

  it("says the desk is unreachable when it stops answering or the connection closes, and comes back", async () => {
    const w = wired();
    const client = await started(w);
    const links: string[] = [];
    client.onLink((state) => links.push(state));
    w.silent = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(client.link).toBe("unreachable");
    w.silent = false;
    await vi.advanceTimersByTimeAsync(4000);
    expect(client.link).toBe("connected");
    w.plug(false);
    expect(client.link).toBe("unreachable");
    w.plug(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(links).toEqual(["unreachable", "connected", "unreachable", "connected"]);
    const reading = client.read(fader(strip("bus", 1)));
    await vi.advanceTimersByTimeAsync(0);
    expect(await reading).toBe(0);
    client.stop();
  });

  it("stays unconnected while the connection has never opened", async () => {
    const w = wired();
    w.plug(false);
    const client = new NativeClient(w, { identify });
    client.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.link).toBe("connecting");
    await vi.advanceTimersByTimeAsync(4000);
    expect(client.link).toBe("unreachable");
    client.stop();
  });
  it("learns a slot's parameters again after its model changes", async () => {
    const w = wired();
    const client = await started(w);
    const read = async (address: string) => {
      const answer = client.read({ address, type: "f" }).catch((e: Error) => e.message);
      await vi.advanceTimersByTimeAsync(1100);
      return answer;
    };
    expect(await read("/fx/2/mdl")).toBe("ST-DL");
    expect(await read("/fx/2/time")).toBe(1);
    await client.write(fx(2).model, "HALL");
    expect(await read("/fx/2/mdl")).toBe("HALL");
    expect(await read("/fx/2/dcy")).toBeCloseTo(0.2);
    expect(await read("/fx/2/time")).toMatch(/no setting \/fx\/2\/time/);
    expect(await read("/fx/2/fxmix")).toBe(100);
  });

  it("learns them again when the model is changed elsewhere", async () => {
    const w = wired();
    const client = await started(w);
    const first = client.read({ address: "/fx/1/dcy", type: "f" });
    const model = client.read(fx(1).model);
    await vi.advanceTimersByTimeAsync(0);
    expect(await first).toBeCloseTo(0.2);
    expect(await model).toBe("HALL");
    w.values.set("/fx/1/mdl", { type: "s", value: "PLATE" });
    w.desk.modelChanged("/fx/1/mdl");
    w.desk.notify("/fx/1/mdl", { type: "s", value: "PLATE" });
    await vi.advanceTimersByTimeAsync(0);
    const att = client.read({ address: "/fx/1/att", type: "f" });
    await vi.advanceTimersByTimeAsync(0);
    expect(typeof (await att)).toBe("number");
  });
});
