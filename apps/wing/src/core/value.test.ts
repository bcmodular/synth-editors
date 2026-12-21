import { describe, expect, it } from "vitest";
import { blob, float, int, str } from "@synth-editors/osc";
import { valueOf } from "./value";

describe("valueOf", () => {
  it("takes the value itself from a three-argument answer", () => {
    expect(valueOf({ address: "/ch/1/fdr", args: [str("-3.0"), float(0.675), float(-3)] })).toBe(-3);
    expect(valueOf({ address: "/ch/1/fdr", args: [str("-oo"), float(0), float(-144)] })).toBe(-144);
    expect(valueOf({ address: "/ch/1/mute", args: [str("1"), float(1), int(1)] })).toBe(1);
  });

  it("reads a choice from a list as its name", () => {
    expect(valueOf({ address: "/ch/1/send/3/mode", args: [str("POST"), float(0.5), int(1)] })).toBe("POST");
  });

  it("takes single values as they are", () => {
    expect(valueOf({ address: "/ch/1/name", args: [str("TR-8S")] })).toBe("TR-8S");
    expect(valueOf({ address: "/ch/1/name", args: [str("12")] })).toBe("12");
    expect(valueOf({ address: "/ch/1/mute", args: [int(0)] })).toBe(0);
    expect(valueOf({ address: "/ch/1/fdr", args: [float(-6)] })).toBe(-6);
  });

  it("leaves the desk's identity, blobs and anything else alone", () => {
    expect(valueOf({ address: "/?", args: [str("WING,192.168.1.50,Studio,ngc-rack,S1,3.0.5")] })).toBeUndefined();
    expect(valueOf({ address: "/x", args: [blob(new Uint8Array(4))] })).toBeUndefined();
    expect(valueOf({ address: "/x", args: [int(1), int(2)] })).toBeUndefined();
    expect(valueOf({ address: "/x", args: [] })).toBeUndefined();
    expect(valueOf({ address: "node", args: [str("x")] })).toBeUndefined();
  });
});
