import dgram from "node:dgram";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { broadcastAddresses, discover, NATIVE_PORT, OSC_PORT } from "./index.cjs";

let desk: dgram.Socket | undefined;
afterEach(() => {
  desk?.close();
  desk = undefined;
});

// A socket on this machine that answers every datagram with `answers`; its port, and what it heard.
async function listener(answers: string[]): Promise<{ port: number; heard: string[] }> {
  const heard: string[] = [];
  const s = (desk = dgram.createSocket("udp4"));
  s.on("message", (msg, from) => {
    heard.push(msg.toString());
    for (const a of answers) s.send(a, from.port, from.address);
  });
  await new Promise<void>((done) => s.bind(0, "127.0.0.1", done));
  return { port: (s.address() as AddressInfo).port, heard };
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("discover", () => {
  it("asks WING? and gives every answer, with where it came from", async () => {
    const { port, heard } = await listener(["WING,127.0.0.1,Studio,wing-rack,S1,3.0.5", "other"]);
    const replies = await discover({ targets: [{ address: "127.0.0.1", port }], ms: 150 });
    expect(heard).toEqual(["WING?"]);
    expect(replies.map((r) => [r.address, r.port, text(r.bytes)])).toEqual([
      ["127.0.0.1", port, "WING,127.0.0.1,Studio,wing-rack,S1,3.0.5"], ["127.0.0.1", port, "other"]]);
  });

  it("stops at the first answer that is enough", async () => {
    const { port } = await listener(["WING,one"]);
    const started = Date.now();
    const replies = await discover({ targets: [{ address: "127.0.0.1", port }], ms: 5000, enough: () => true });
    expect(replies).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("gives nothing when nothing answers", async () => {
    expect(await discover({ targets: [], ms: 50 })).toEqual([]);
  });
});

describe("the desk's ports", () => {
  it("has OSC on the port after the native one, and broadcasts to every network", () => {
    expect([NATIVE_PORT, OSC_PORT]).toEqual([2222, 2223]);
    expect(broadcastAddresses()[0]).toBe("255.255.255.255");
  });
});
