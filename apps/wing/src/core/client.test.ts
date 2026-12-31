import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { send, strip } from "./addresses";
import { argFor } from "./argFor";
import { DeskClient, type Transport } from "./client";
import { decodePacket, encodeMessage, float, int, str, type OscMessage } from "@synth-editors/osc";

// A transport whose desk is scripted: `answer` decides the reply to each message the client sends.
function scripted(answer: (m: OscMessage) => OscMessage | null = () => null) {
  let listener: ((b: Uint8Array) => void) | null = null;
  const sent: OscMessage[] = [];
  const transport: Transport = {
    send: (bytes) => {
      const [m] = decodePacket(bytes);
      sent.push(m!);
      const reply = answer(m!);
      if (reply) queueMicrotask(() => listener?.(encodeMessage(reply.address, reply.args)));
    },
    onMessage: (l) => {
      listener = l;
      return () => (listener = null);
    },
  };
  const push = (m: OscMessage) => listener?.(encodeMessage(m.address, m.args));
  return { transport, sent, push };
}

const INFO_REPLY = { address: "/?", args: [str("WING,192.168.1.50,Studio,wing-rack,S123,3.0.5")] };
const desk = (m: OscMessage) => (m.address === "/?" ? INFO_REPLY : null);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("DeskClient", () => {
  it("reads a value and matches answers by address", async () => {
    const s = send(strip("aux", 3), 11);
    const answers: Record<string, OscMessage["args"]> = {
      [s.level.address]: [str("-6.0"), float(0.6), float(-6)],
      [s.on.address]: [str("1"), float(1), int(1)],
      [s.mode.address]: [str("PRE")],
    };
    const d = scripted((m) => (answers[m.address] ? { address: m.address, args: answers[m.address]! } : desk(m)));
    const client = new DeskClient(d.transport);
    client.start();
    await expect(client.read(s.level)).resolves.toBe(-6);
    await expect(client.read(s.on)).resolves.toBe(1);
    await expect(client.read(s.mode)).resolves.toBe("PRE");
    client.stop();
  });

  it("writes with the address's OSC type", () => {
    const d = scripted();
    const client = new DeskClient(d.transport);
    const s = send(strip("ch", 9), 11);
    client.write(s.on, 1);
    client.write(s.level, -6);
    client.write(s.mode, "PRE");
    expect(d.sent).toEqual([
      { address: "/ch/9/send/11/on", args: [int(1)] },
      { address: "/ch/9/send/11/lvl", args: [float(-6)] },
      { address: "/ch/9/send/11/mode", args: [str("PRE")] },
    ]);
  });
});

describe("argFor", () => {
  it("types values for their address", () => {
    expect(argFor({ address: "/a", type: "i" }, 1.4)).toEqual(int(1));
    expect(argFor({ address: "/a", type: "s" }, 3)).toEqual(str("3"));
    expect(() => argFor({ address: "/a", type: "f" }, "x")).toThrow("takes a number");
  });
});
