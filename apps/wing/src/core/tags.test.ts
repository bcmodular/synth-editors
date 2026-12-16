import { describe, expect, it } from "vitest";
import { dcasOf, muteGroupsOf } from "./tags";

describe("tags", () => {
  it("reads DCA and mute group tags", () => {
    expect(dcasOf("#D1,#M3,#D12")).toEqual([1, 12]);
    expect(muteGroupsOf("#D1,#M3")).toEqual([3]);
    expect(dcasOf("")).toEqual([]);
  });
});
