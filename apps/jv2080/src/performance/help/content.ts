// The Performance tab's help (docs/jv2080-performance-design.md): the desk's (what the parts, channels and modes are,
// and where a part's sound goes), the three EFX buses' and the chorus and reverb returns'. The words are ours; the
// facts are from the JV-2080 manual (pp. 28–31, 63–69). All three draw the same live signal flow.

import { getParam, type Patch } from "../../core/patch";
import { param } from "../../core/paramValue";
import { PART_NUMBERS, type Performance } from "../../core/performance";
import type { HelpContent, HelpRow } from "../../editor/help/HelpPanel";
import { busId, partId, routingFlow, routingGet } from "./routingFlow";

const eachPart = (kind: Parameters<typeof partId>[0]) => PART_NUMBERS.map((n) => partId(kind, n));
const eachBus = (kind: Parameters<typeof busId>[0]) => [0, 1, 2].map((b) => busId(kind, b));

// One value for each part, as "DRY · A · B · …".
const partValues = (perf: Performance, text: (p: Performance["parts"][number]) => string) => perf.parts.map(text).join(" · ");

const ROUTE_NAMES = ["DRY", "A", "B", "C", "D1", "D2", "AS PATCH"];

// The performance's shared effects and a bus, as patches whose Common block is what the parameters are read from.
const commonOf = (perf: Performance, bus: number): Patch => [perf.buses[bus]!, [], [], [], []];

function deskRows(perf: Performance): HelpRow[] {
  return [
    {
      label: "Output", ids: eachPart("route"), value: partValues(perf, (p) => ROUTE_NAMES[p.route]!),
      text: "Where the part's sound goes. DRY: to the main outputs and, by the part's own sends, the chorus and reverb; no EFX. " +
        "A, B, C: through that EFX first (the EFX then goes on to the outputs, chorus and reverb by its own settings). " +
        "D1, D2: straight to the DIRECT 1 or 2 jacks for an outboard effect, with none of the JV's effects. " +
        "AS PATCH: each tone of the patch decides for itself, and the EFX applies only to tones the patch sends to EFX.",
    },
    {
      label: "Send", ids: eachPart("send"), value: partValues(perf, (p) => String(p.send)),
      text: "How much of the part goes into its output (the Mix/EFX send): its volume into the EFX, or onto the outputs. " +
        "With AS PATCH it scales the patch's own sends, so 127 leaves them as the patch has them.",
    },
    {
      label: "Chorus send", ids: eachPart("chorus"), value: partValues(perf, (p) => String(p.chorus)),
      text: "How much of the part goes to the performance's chorus. It has no effect on D1 and D2.",
    },
    {
      label: "Reverb send", ids: eachPart("reverb"), value: partValues(perf, (p) => String(p.reverb)),
      text: "How much of the part goes to the performance's reverb. It has no effect on D1 and D2.",
    },
    {
      label: "Level, pan, tune, key range", ids: eachPart("level"),
      text: "The part's volume and position, its tuning in semitones and cents, and the notes it plays: a part ignores notes " +
        "outside its key range, which is how you split a keyboard between parts.",
    },
  ];
}

const DESK_NOTES = [
  "In Performance mode each part plays on its own MIDI channel: parts 6–9 take patches on channels 6–9, and the drums on " +
    "part 10 take a rhythm set on channel 10. The other parts are switched off.",
  "Opening this tab puts the JV in Performance mode and sends it the performance (its temporary performance; the JV's " +
    "own performances aren't touched). Leaving the tab puts it back in Patch mode, with the patch you were editing.",
  "A patch from the library or the Patch tab is sent to its part whole, so it plays as it is, and the part keeps a copy " +
    "(UPDATE takes a newer version of the file or set slot it came from).",
  "Use D1 and D2 when you want to treat a part with an effect outside the JV: they bypass EFX, chorus and reverb.",
  "Select a part (its name) and double-click a patch in the library to put it there, or drag the patch onto the part.",
];

export function deskHelp(perf: Performance): HelpContent {
  return {
    title: "the performance desk",
    summary: "Five parts, each on its own channel, as a mixer. The drawing shows where each part's sound goes, as it is now, " +
      "with its sends: point at a part, a path or a row to light up the others.",
    rows: deskRows(perf),
    notes: DESK_NOTES,
    flow: routingFlow(perf),
    get: routingGet(perf),
  };
}

// A bus parameter's value for each of the buses, "MIX · DIR1 · MIX".
function busValues(perf: Performance, ids: readonly string[]): string {
  return ids.map((id) => {
    const def = param(id.replace(/\d$/, ""));
    return def.display(getParam(commonOf(perf, Number(id.slice(-1))), def));
  }).join(" · ");
}

const BUS_ROWS: readonly HelpRow[] = [
  {
    label: "Output", ids: eachBus("efxOutput"),
    text: "Where the effect goes: MIX (the main outputs, and on to the chorus and reverb by the sends below), or DIR1 or DIR2 " +
      "(a direct output). On a direct output the chorus and reverb sends don't apply.",
  },
  { label: "Level", ids: eachBus("efxMixSend"), text: "The effect's output level." },
  { label: "Chorus send", ids: eachBus("efxChorusSend"), text: "How much of the effect goes on to the chorus." },
  { label: "Reverb send", ids: eachBus("efxReverbSend"), text: "How much of the effect goes on to the reverb." },
];

const BUS_NOTES = [
  "The JV can use three effects at once in a performance. EFX A is the performance's own. EFX B and C are carried by the " +
    "patches of two silent parts (15 and 16) that the editor sets up for you; you never see them.",
  "A part reaches an effect through its Output (A, B or C). Nothing is heard from an effect no part is routed to.",
  "The effect's own controls are under the desk, for the bus you have selected. COPY FROM brings in the effect of a part's patch.",
  "Use a different effect type on each bus if you use more than one at a time.",
];

export function busesHelp(perf: Performance): HelpContent {
  return {
    title: "the EFX buses",
    summary: "EFX A, B and C: three effects any part can be routed through. Each has its own output, level and sends to the " +
      "chorus and reverb.",
    rows: BUS_ROWS.map((r) => ({ ...r, value: busValues(perf, r.ids) })),
    notes: BUS_NOTES,
    flow: routingFlow(perf),
    get: routingGet(perf),
  };
}

const RETURN_ROWS: readonly HelpRow[] = [
  { label: "Chorus level", ids: ["chorusLevel"], text: "How much of the chorus is heard: the chorus return." },
  {
    label: "Chorus output", ids: ["chorusOutput"],
    text: "Where the chorus goes: MIX (the main outputs), REV (into the reverb only) or MIX+REV (both).",
  },
  { label: "Reverb level", ids: ["reverbLevel"], text: "How much of the reverb is heard: the reverb return. It always comes out of the MIX outputs." },
];

const RETURN_NOTES = [
  "There is one chorus and one reverb for the whole performance. Each part (and each EFX) sends to them by its own send levels.",
  "Their settings are shown under the desk, as on the Patch tab: the chorus's rate, depth and feedback, and the reverb's type and time.",
  "Parts routed to D1 or D2 don't reach them.",
];

export function returnsHelp(perf: Performance): HelpContent {
  return {
    title: "the chorus and reverb",
    summary: "The performance's shared chorus and reverb: sends from the parts and the EFX come in, and the returns go out to the mix.",
    rows: RETURN_ROWS.map((r) => ({ ...r, value: param(r.ids[0]!).display(getParam(commonOf(perf, 0), param(r.ids[0]!))) })),
    notes: RETURN_NOTES,
    flow: routingFlow(perf),
    get: routingGet(perf),
  };
}
