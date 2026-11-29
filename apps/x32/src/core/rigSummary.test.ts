import { describe, expect, it } from "vitest";
import { sharedRig, sharedShared, studioDesk, studioShared } from "../../e2e/studio";
import type { DeskValue } from "./cache";
import { rigSummary } from "./rigSummary";

const values = new Map([...studioDesk()].map(([a, arg]) => [a, arg.value as DeskValue]));
const get = (a: string) => values.get(a);
const shared = new Map([...studioDesk(sharedRig)].map(([a, arg]) => [a, arg.value as DeskValue]));

describe("rigSummary", () => {
  it("lists sources, destinations, the feeds' returns and FX slots", () => {
    const text = rigSummary({ get, shared: studioShared });
    expect(text).toContain("- TB-3: ch 15-16 (stereo), icon Synthesizer 1; sends to: Reverb 1 -2 dB (post-fader)");
    expect(text).toContain("- To King Rat: bus 9 → Aux out 6; the device returns on ch 20");
    expect(text).toContain("- To SP-404: bus 11-12 → XLR out 7-8; the device returns on ch 7-8");
    expect(text).toContain("- To iPad: bus 13-14 → XLR out 5-6; the device returns on ch 5-6");
    expect(text).toContain("- FX 1: Ambiance (AMBI), send effect fed by Reverb 1 (protected: its type stays); Pre Delay 10 ms, Decay 0.6 s");
    expect(text).toContain("- FX 4: Stereo Delay (DLY), free (fed by Delay, but nothing is sent there); Mix 100 %");
  });

  it("says where a shared bus goes now", () => {
    const text = rigSummary({ get: (a) => shared.get(a), shared: sharedShared });
    expect(text).toContain("- SP-404: bus 11-12 → XLR out 7-8; the device returns on ch 7-8; this is the shared Sampler bus, named after the device it feeds: it goes to the SP-404 now, and can go to SP-404, iPad");
  });

  it("narrows to the names asked for, a shared bus's targets included", () => {
    const text = rigSummary({ get: (a) => shared.get(a), shared: sharedShared, names: ["s-1", "sampler"] });
    expect(text).toContain("- S-1:");
    expect(text).toContain("- SP-404: bus 11-12");
    expect(text).not.toContain("TB-3");
    expect(text).not.toContain("FX slots");
  });
});
