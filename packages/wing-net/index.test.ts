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

describe("the desk's ports", () => {
  it("has OSC on the port after the native one, and broadcasts to every network", () => {
    expect([NATIVE_PORT, OSC_PORT]).toEqual([2222, 2223]);
    expect(broadcastAddresses()[0]).toBe("255.255.255.255");
  });
});
