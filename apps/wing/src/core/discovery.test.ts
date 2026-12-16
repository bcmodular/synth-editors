import { describe, expect, it } from "vitest";
import { foundDesks, QUERY } from "./discovery";

const answer = (name: string) => new TextEncoder().encode(`WING,192.168.1.50,${name},wing-rack,S123,3.0.5`);

describe("discovery", () => {
  it("asks with the text WING?", () => {
    expect(new TextDecoder().decode(QUERY)).toBe("WING?");
  });

  it("lists each desk once, at its OSC port", () => {
    const reply = { from: "192.168.1.50:2222", bytes: answer("Studio") };
    expect(foundDesks([reply, reply])).toEqual([
      { host: "192.168.1.50:2223", name: "Studio", model: "wing-rack", firmware: "3.0.5" },
    ]);
  });

  it("reaches a desk that answers from another port (the fake) where it answered", () => {
    expect(foundDesks([{ from: "127.0.0.1:50123", bytes: answer("Fake") }]).map((d) => d.host)).toEqual(["127.0.0.1:50123"]);
  });

  it("ignores anything that isn't a Wing's answer", () => {
    const other = { from: "192.168.1.9:2222", bytes: new TextEncoder().encode("X32,192.168.1.9") };
    expect(foundDesks([other])).toEqual([]);
  });
});
