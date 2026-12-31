import { describe, expect, it } from "vitest";
import { deskProblems } from "./status";

const info = (model: string, firmware: string) => ({ name: "Studio", model, serial: "S123", firmware });

describe("deskProblems", () => {
  it("flags older or unknown firmware", () => {
    expect(deskProblems(info("wing-rack", "2.1"))).toEqual(["Firmware 2.1: the app was written for 3.x"]);
    expect(deskProblems(info("wing-rack", ""))).toEqual(["Firmware unknown: the app was written for 3.x"]);
  });
});

