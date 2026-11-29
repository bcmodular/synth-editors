import { describe, expect, it } from "vitest";
import { studioDesk, studioShared } from "../../e2e/studio";
import type { DeskValue } from "./cache";
import { rigSummary } from "./rigSummary";

const values = new Map([...studioDesk()].map(([a, arg]) => [a, arg.value as DeskValue]));
const get = (a: string) => values.get(a);

describe("rigSummary", () => {
  it("lists sources, destinations, the shared bus and FX slots", () => {
    const text = rigSummary({ get, shared: studioShared });
    expect(text).toContain("- TB-3: ch 11-12 (stereo), icon Synthesizer 1; sends to: Reverb 1 -2 dB (post-fader)");
    expect(text).toContain("- King Rat: bus 9 → Aux out 6; the device returns on ch 4");
    expect(text).toContain("- SP-404 Mk2: bus 11-12 → XLR out 1-2; the device returns on ch 15-16; this is the shared Sampler bus, named after the device it feeds: it goes to the SP-404 Mk2 now, and can go to SP-404 Mk2, Koala");
    expect(text).toContain("- FX 1: Ambiance (AMBI), send effect fed by Reverb 1 (protected: its type stays); Pre Delay 10 ms, Decay 0.6 s");
    expect(text).toContain("- FX 4: Stereo Delay (DLY), free (fed by Delay, but nothing is sent there); Mix 100 %");
  });

  it("narrows to the names asked for, a shared bus's targets included", () => {
    const text = rigSummary({ get, shared: studioShared, names: ["s-1", "sampler"] });
    expect(text).toContain("- S-1:");
    expect(text).toContain("- SP-404 Mk2: bus 11-12");
    expect(text).not.toContain("TB-3");
    expect(text).not.toContain("FX slots");
  });
});
