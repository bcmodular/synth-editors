// The Performance tab's signal flow, drawn live in the desk's help: each part's path from its output assign (manual
// pp. 28–31) to the EFX buses, chorus, reverb and outputs, as strong as its sends let through. Parts take the left;
// then the three EFX; chorus and reverb; and the outputs. A path appears only while the part's output assign sends it
// there. The ids are ours: route6…, send6…, chorus6…, reverb6… for each part number, efxOutput0… for each bus; the
// rest are the patch parameters of the performance's chorus and reverb (kept in bus A's Common block).

import { efxType } from "../../core/efx";
import type { EfxParamDef } from "../../core/efx";
import { type Flow, type FlowGet, type FlowValue, at, edge, join, node, parts } from "../../core/efxHelp";
import { getParam, type Patch } from "../../core/patch";
import { param } from "../../core/paramValue";
import { BUS_NAMES, PART_NUMBERS, ROUTES, ROUTE_PATCH, type Performance } from "../../core/performance";
import { flowValue } from "../../editor/help/sectionContent";

const DRY = 0;
const FIRST_BUS_ROUTE = 1;
const DIR1 = 4;
const DIR2 = 5;
const WITH_EFFECTS = [DRY, 1, 2, 3]; // routes whose sound reaches chorus and reverb (not the direct outputs)
const CHORUS_TO_MIX = [0, 2]; // Chorus Output MIX, MIX+REV
const CHORUS_TO_REVERB = [1, 2]; // REV, MIX+REV
const EFX_TO_MIX = 0; // EFX Output MIX, DIR1, DIR2 = 0, 1, 2

export const partId = (kind: "route" | "send" | "chorus" | "reverb" | "level", number: number) => `${kind}${number}`;
export const busId = (kind: "efxOutput" | "efxMixSend" | "efxChorusSend" | "efxReverbSend", bus: number) => `${kind}${bus}`;

const busCommon = (perf: Performance, bus: number): Patch => [perf.buses[bus]!, [], [], [], []];

// Where each part sits on the left: rows 0–4.
const PART_ROW = (i: number) => i + 1;
const EFX_ROW = (b: number) => b + 1;
const CHORUS_ROW = 4.7;
const REVERB_ROW = 5.7;
const OUT = { mix: 3.6, dir1: 0, dir2: 6.6, patch: 0 } as const;
const COL = { part: 0.7, efx: 3, fx: 4.3, out: 5.6, patch: 2 } as const;

const partNodes = (perf: Performance) =>
  perf.parts.map((p, i) => {
    const n = PART_NUMBERS[i]!;
    const label = `${n === 10 ? "DRUMS" : `PART ${n}`} ${p.sound.name.trim().slice(0, 10)}`;
    const ids = [partId("route", n), partId("send", n), partId("chorus", n), partId("reverb", n)];
    return node(`p${n}`, "fx", at(COL.part, PART_ROW(i)), { label: p.on ? label : `${label} (off)`, params: ids });
  });

// One part's paths: to where its output assign sends it, and from the buses and parts on to chorus and reverb.
function partEdges(n: number): Flow["edges"] {
  const route = partId("route", n);
  const from = `p${n}`;
  const to = (id: string, routes: number | readonly number[], send?: { id: string; tag: string; quiet?: boolean }) =>
    edge(from, id, {
      route: "line", when: { param: route, is: routes }, gains: send ? [{ param: send.id, tag: send.tag }] : [],
      quiet: !send || send.quiet,
    });
  const main = (tag: string) => ({ id: partId("send", n), tag });
  return [
    to("mix", DRY, main("Send")),
    ...BUS_NAMES.map((_, b) => to(`efx${b}`, FIRST_BUS_ROUTE + b, main("Send"))),
    to("dir1", DIR1, main("Send")),
    to("dir2", DIR2, main("Send")),
    to("patch", ROUTE_PATCH),
    to("chorus", WITH_EFFECTS, { id: partId("chorus", n), tag: "Cho", quiet: true }),
    to("reverb", WITH_EFFECTS, { id: partId("reverb", n), tag: "Rev", quiet: true }),
  ];
}

function busParts(perf: Performance): Flow {
  const type = (b: number) => efxType(getParam(busCommon(perf, b), param("efxType")))?.name ?? "EFX";
  const nodes = BUS_NAMES.map((name, b) =>
    node(`efx${b}`, "fx", at(COL.efx, EFX_ROW(b)), { label: `${name} ${type(b)}`, params: [busId("efxOutput", b), busId("efxMixSend", b)] }));
  const edges = BUS_NAMES.flatMap((_, b) => {
    const out = busId("efxOutput", b);
    const level = { param: busId("efxMixSend", b), tag: "Level" };
    return [
      edge(`efx${b}`, "mix", { route: "line", when: { param: out, is: EFX_TO_MIX }, gains: [level] }),
      edge(`efx${b}`, "dir1", { route: "line", when: { param: out, is: 1 }, gains: [level] }),
      edge(`efx${b}`, "dir2", { route: "line", when: { param: out, is: 2 }, gains: [level] }),
      edge(`efx${b}`, "chorus", { route: "line", when: { param: out, is: EFX_TO_MIX }, gains: [{ param: busId("efxChorusSend", b), tag: "Cho" }], quiet: true }),
      edge(`efx${b}`, "reverb", { route: "line", when: { param: out, is: EFX_TO_MIX }, gains: [{ param: busId("efxReverbSend", b), tag: "Rev" }], quiet: true }),
    ];
  });
  return parts(nodes, edges);
}

// The shared effects and the outputs.
function returns(): Flow {
  return parts([
    node("chorus", "fx", at(COL.fx, CHORUS_ROW), { label: "Chorus", params: ["chorusLevel", "chorusOutput"] }),
    node("reverb", "fx", at(COL.fx, REVERB_ROW), { label: "Reverb", params: ["reverbLevel"] }),
    node("mix", "out", at(COL.out, OUT.mix), { label: "MIX out" }),
    node("dir1", "out", at(COL.out, OUT.dir1), { label: "DIRECT 1" }),
    node("dir2", "out", at(COL.out, OUT.dir2), { label: "DIRECT 2" }),
    node("patch", "out", at(COL.patch, OUT.patch), { label: "as the patch says" }),
  ], [
    edge("chorus", "mix", { route: "line", when: { param: "chorusOutput", is: CHORUS_TO_MIX }, gains: [{ param: "chorusLevel", tag: "Level" }] }),
    edge("chorus", "reverb", { route: "line", when: { param: "chorusOutput", is: CHORUS_TO_REVERB }, quiet: true }),
    edge("reverb", "mix", { route: "line", gains: [{ param: "reverbLevel", tag: "Level" }] }),
  ]);
}

export function routingFlow(perf: Performance): Flow {
  const edges = PART_NUMBERS.flatMap((n) => partEdges(n));
  return join(parts(partNodes(perf), edges), busParts(perf), returns());
}

// A value the flow draws that isn't a patch parameter: a 0–127 amount or a choice, as the panel shows it.
function plain(name: string, raw: number, max: number, text: string): FlowValue {
  const p: EfxParamDef = { slot: 0, name, full: name, range: "", kind: "display", max, first: 0, step: 1 };
  return { p, raw, text };
}

const PART_VALUE = /^(route|send|chorus|reverb|level)(\d+)$/;
const BUS_VALUE = /^(efxOutput|efxMixSend|efxChorusSend|efxReverbSend)(\d)$/;

export function routingGet(perf: Performance): FlowGet {
  const shared = busCommon(perf, 0);
  return (id) => {
    const part = PART_VALUE.exec(id);
    if (part) {
      const p = perf.parts[(PART_NUMBERS as readonly number[]).indexOf(Number(part[2]))]!;
      const kind = part[1] as "route" | "send" | "chorus" | "reverb" | "level";
      if (kind === "route") return plain("Output", p.route, ROUTES.length - 1, ROUTES[p.route]!);
      const raw = kind === "send" ? p.send : kind === "level" ? p.level : p[kind];
      return plain(kind, raw, 127, String(raw));
    }
    const bus = BUS_VALUE.exec(id);
    if (bus) {
      const def = param(bus[1]!);
      const raw = getParam(busCommon(perf, Number(bus[2])), def);
      return flowValue(def, raw, def.name);
    }
    const def = param(id);
    return flowValue(def, getParam(shared, def), def.name);
  };
}
