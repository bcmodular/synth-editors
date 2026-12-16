import { describe, expect, it } from "vitest";
import { deskProblems, socketProblem } from "./status";

const info = (model: string, firmware: string) => ({ name: "Studio", model, serial: "S123", firmware });

describe("deskProblems", () => {
  it("accepts any Wing on firmware 3 or later", () => {
    expect(deskProblems(info("wing-rack", "3.0.5"))).toEqual([]);
    expect(deskProblems(info("ngc-full", "3.1.3"))).toEqual([]);
  });

  it("flags older or unknown firmware", () => {
    expect(deskProblems(info("wing-rack", "2.1"))).toEqual(["Firmware 2.1: the app was written for 3.x"]);
    expect(deskProblems(info("wing-rack", ""))).toEqual(["Firmware unknown: the app was written for 3.x"]);
  });
});

describe("socketProblem", () => {
  it("points at Local Network access when macOS refuses the send", () => {
    expect(socketProblem("EHOSTUNREACH")).toContain("Local Network");
    expect(socketProblem("EPERM")).toContain("Local Network");
    expect(socketProblem("ECONNRESET")).toBe("The network refused the connection (ECONNRESET).");
  });
});
