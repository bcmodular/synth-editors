// The S-1's parameters: each one's key in a .PRM backup file, its CC (if it has one), its range in the file's units,
// and how a CC value maps onto that range. Values are always held in the file's units, so a value from a backup and
// one heard as a CC can be compared and shown the same way.
//
// Sources: the owner's manual (CC list p. 74, menus pp. 64–69) and our own backup files for keys and ranges;
// S1Utility's docs/PRM_FORMAT.md for the CC scaling and option orders (facts only, no code). Anything marked CHECK
// still has to be confirmed on our S-1 (docs/s1-design.md, build step 1).

export type Section = "lfo" | "osc" | "draw" | "filter" | "env" | "voice" | "fx";

// How a CC value (0–127) becomes the file's value.
export type Scale =
  | "lin" // 0–127 → 0–255, rounded
  | "direct" // the same number
  | "signed" // CC 64 = 0
  | "anchored" // CC 3–127 → 7–255 (×1.0 … ×32.0)
  | "overtone"; // 0–127 → 0–200, capped

export interface Param {
  key: string; // the .PRM key, also the parameter's id
  label: string;
  section: Section;
  cc?: number; // absent: no CC, read from backups only
  scale: Scale;
  min: number;
  max: number;
  center?: number; // bipolar: the ring fills from here
  options?: readonly string[]; // a switch: one label per value
  format?: (v: number) => string;
}

const OFF_ON = ["OFF", "ON"] as const;

const signed = (v: number) => (v > 0 ? `+${v}` : String(v));
const times = (v: number) => `×${(Math.round((1 + ((v - 7) * 31) / 248) * 2) / 2).toFixed(1)}`;

// What each entry of PARAMS gives: its key, label and CC, and anything differing from a 0–255 knob.
type Spec = Pick<Param, "key" | "label"> & Partial<Param>;

// Builders for one section's parameters: a knob (0–255 unless the spec says otherwise) or a switch.
function inSection(section: Section) {
  return {
    knob: (spec: Spec): Param => ({ section, scale: "lin", min: 0, max: 255, ...spec }),
    sw: (spec: Spec, options: readonly string[]): Param => ({ section, scale: "direct", min: 0, max: options.length - 1, options, ...spec }),
  };
}
const lfo = inSection("lfo");
const osc = inSection("osc");
const draw = inSection("draw");
const filter = inSection("filter");
const env = inSection("env");
const voice = inSection("voice");
const fx = inSection("fx");

// The delay's and reverb's tone cuts (manual p. 65–66: FLAT, 20–800 Hz; 630 Hz–12.5 kHz, FLAT).
const LOW_CUTS = ["FLAT", "20", "25", "31.5", "40", "50", "63", "80", "100", "125", "160", "200", "250", "315", "400", "500", "630", "800"];
const HIGH_CUTS = ["630", "800", "1k", "1.25k", "1.6k", "2k", "2.5k", "3.15k", "4k", "5k", "6.3k", "8k", "10k", "12.5k", "FLAT"];
// Synced delay times, shortest first (manual p. 65). CHECK the order.
const DELAY_NOTES = ["128", "64t", "128d", "1/64", "32t", "64d", "1/32", "16t", "32d", "1/16", "8t", "16d", "1/8", "4t", "8d", "1/4"];

export const PARAMS: readonly Param[] = [
  // LFO
  lfo.knob({ key: "LFO_RATE", label: "RATE", cc: 3 }),
  lfo.sw({ key: "LFO_WAVE_FORM", label: "WAVE", cc: 12 }, ["SAW", "INV SAW", "TRI", "SQR", "RND", "NOISE"]), // CHECK order
  lfo.knob({ key: "LFO_MOD_DEPTH", label: "MOD DEPTH", cc: 17 }),
  lfo.sw({ key: "LFO_MODE", label: "MODE", cc: 79 }, ["NORMAL", "FAST"]),
  lfo.sw({ key: "LFO_KEY_TRIG", label: "KEY TRIG", cc: 105 }, OFF_ON),
  lfo.sw({ key: "LFO_SYNC", label: "SYNC", cc: 106 }, OFF_ON),
  // Oscillator
  osc.sw({ key: "VCO_RANGE", label: "RANGE", cc: 14 }, ["64'", "32'", "16'", "8'", "4'", "2'"]),
  osc.knob({ key: "VCO_PWM_LEVEL", label: "SQUARE", cc: 19 }),
  osc.knob({ key: "VCO_SAW_LEVEL", label: "SAW", cc: 20 }),
  osc.knob({ key: "VCO_SUB_LEVEL", label: "SUB", cc: 21 }),
  osc.knob({ key: "VCO_NOISE_LEVEL", label: "NOISE", cc: 23 }),
  osc.knob({ key: "VCO_MOD_DEPTH", label: "LFO", cc: 13 }),
  osc.knob({ key: "VCO_PULSE_WIDTH", label: "PULSE W", cc: 15 }),
  osc.knob({ key: "FINE_TUNE", label: "FINE", cc: 76, center: 128, format: (v) => signed(v - 128) }),
  osc.knob({ key: "VCO_BEND_SENS", label: "BEND", cc: 18, scale: "direct", max: 240 }), // manual: 0–240, 120 = ±1 oct. CHECK the CC's scale
  osc.sw({ key: "VCO_SUB_TYPE", label: "SUB OCT", cc: 22 }, ["−2 OCT A", "−2 OCT", "−1 OCT"]),
  osc.sw({ key: "NOISE_MODE", label: "NOISE", cc: 78 }, ["PINK", "WHITE"]),
  osc.sw({ key: "VCO_PWM_SOURCE", label: "PWM SRC", cc: 16 }, ["ENV", "MANUAL", "LFO"]),
  // Draw · chop
  draw.sw({ key: "OSC_DRAW_SW", label: "DRAW", cc: 107 }, ["OFF", "STEP", "SLOPE"]),
  draw.knob({ key: "OSC_DRAW_MULT", label: "MULTIPLY", cc: 102, scale: "anchored", min: 7, format: times }),
  draw.knob({ key: "OSC_CHOP_OVERTONE", label: "OVERTONE", cc: 103, scale: "overtone", max: 200 }),
  draw.knob({ key: "OSC_CHOP_COMB", label: "COMB", cc: 104, scale: "anchored", min: 7, format: times }),
  // Filter
  filter.knob({ key: "VCF_CUTOFF", label: "FREQ", cc: 74 }),
  filter.knob({ key: "VCF_RESONANCE", label: "RESO", cc: 71 }),
  filter.knob({ key: "VCF_ENV_DEPTH", label: "ENV", cc: 24 }),
  filter.knob({ key: "VCF_MOD_DEPTH", label: "LFO", cc: 25 }),
  filter.knob({ key: "VCF_KEY_FOLLOW", label: "KEY FOLLOW", cc: 26 }),
  filter.knob({ key: "VCF_BEND_SENS", label: "BEND SENS", cc: 27, scale: "direct" }), // CHECK the CC's scale
  // Envelope
  env.knob({ key: "ENV_ATTACK", label: "ATTACK", cc: 73 }),
  env.knob({ key: "ENV_DECAY", label: "DECAY", cc: 75 }),
  env.knob({ key: "ENV_SUSTAIN", label: "SUSTAIN", cc: 30 }),
  env.knob({ key: "ENV_RELEASE", label: "RELEASE", cc: 72 }),
  env.sw({ key: "VCA_ENV_MODE", label: "AMP", cc: 28 }, ["GATE", "ENV"]),
  env.sw({ key: "ENV_TRG_MODE", label: "TRIGGER", cc: 29 }, ["LFO", "GATE", "GATE+TRIG"]),
  // Voice
  voice.sw({ key: "ASSIGN_MODE", label: "MODE", cc: 80 }, ["MONO", "UNISON", "POLY", "CHORD"]),
  voice.sw({ key: "CHORD_VOICE2_SW", label: "VOICE 2", cc: 81 }, OFF_ON),
  voice.sw({ key: "CHORD_VOICE3_SW", label: "VOICE 3", cc: 82 }, OFF_ON),
  voice.sw({ key: "CHORD_VOICE4_SW", label: "VOICE 4", cc: 83 }, OFF_ON),
  ...[2, 3, 4].map((n) =>
    voice.knob({ key: `CHORD_VOICE${n}_KEY_SHIFT`, label: "KEY SHIFT", cc: 83 + n, scale: "signed", min: -12, max: 12, center: 0, format: signed })),
  voice.sw({ key: "PORTAMENTO_MODE", label: "PORTA", cc: 31 }, ["OFF", "ON", "AUTO"]),
  voice.knob({ key: "PORTAMENTO_TIME", label: "PORTA TIME", cc: 5 }),
  // Effects
  fx.sw({ key: "CHORUS", label: "CHORUS", cc: 93 }, ["OFF", "1", "2", "3", "4"]),
  fx.knob({ key: "DELAY_LEVEL", label: "LEVEL", cc: 92 }),
  fx.knob({ key: "DELAY_TIME", label: "TIME", cc: 90 }),
  fx.sw({ key: "TEMPO_SYNC", label: "SYNC" }, OFF_ON),
  fx.sw({ key: "DELAY_TEMPO", label: "NOTE" }, DELAY_NOTES),
  fx.knob({ key: "DELAY_FEEDBACK", label: "FEEDBACK" }),
  fx.sw({ key: "DELAY_LOW_CUT", label: "LOW CUT" }, LOW_CUTS),
  fx.sw({ key: "DELAY_HIGH_CUT", label: "HIGH CUT" }, HIGH_CUTS),
  fx.knob({ key: "REVERB_LEVEL", label: "LEVEL", cc: 91 }),
  fx.knob({ key: "REVERB_TIME", label: "TIME", cc: 89 }),
  fx.sw({ key: "REVERB_TYPE", label: "TYPE" }, ["AMBIENCE", "ROOM", "HALL 1", "HALL 2", "PLATE", "SPRING", "MODULATE"]),
  fx.knob({ key: "REVERB_PRE_DELAY", label: "PRE DELAY", scale: "direct", max: 100, format: (v) => `${v} ms` }),
  fx.sw({ key: "REVERB_LOW_CUT", label: "LOW CUT" }, LOW_CUTS),
  fx.sw({ key: "REVERB_HIGH_CUT", label: "HIGH CUT" }, HIGH_CUTS),
  fx.knob({ key: "REVERB_DENSITY", label: "DENSITY", scale: "direct", max: 10 }),
];

const BY_KEY = new Map(PARAMS.map((p) => [p.key, p]));
const BY_CC = new Map(PARAMS.filter((p) => p.cc !== undefined).map((p) => [p.cc!, p]));

export const paramByKey = (key: string): Param => {
  const p = BY_KEY.get(key);
  if (!p) throw new Error(`No S-1 parameter ${key}`);
  return p;
};
export const paramByCc = (cc: number): Param | undefined => BY_CC.get(cc);
export const paramsIn = (section: Section) => PARAMS.filter((p) => p.section === section);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// A switch's CC is taken as its option's index; a larger number is read as one of equal bands. CHECK which the S-1
// sends.
function switchValue(p: Param, cc: number): number {
  const n = p.options!.length;
  return cc < n ? cc : Math.min(n - 1, Math.floor((cc * n) / 128));
}

// Each scale's conversions: a CC value (0–127) to the file's value, and back for sending (build step 2).
const SCALES: Record<Scale, { from(cc: number, p: Param): number; to(v: number, p: Param): number }> = {
  lin: { from: (cc, p) => Math.round((cc * p.max) / 127), to: (v, p) => Math.round((v * 127) / p.max) },
  overtone: { from: (cc) => Math.min(200, Math.round((cc * 255) / 127)), to: (v) => Math.min(127, Math.round((v * 127) / 255)) },
  anchored: { from: (cc) => Math.round(7 + ((clamp(cc, 3, 127) - 3) * 248) / 124), to: (v) => Math.round(3 + ((v - 7) * 124) / 248) },
  signed: { from: (cc, p) => clamp(cc - 64, p.min, p.max), to: (v) => v + 64 },
  direct: { from: (cc, p) => clamp(cc, p.min, p.max), to: (v) => clamp(v, 0, 127) },
};

// A CC value (0–127) as the file's value.
export const fromCc = (p: Param, cc: number): number => (p.options ? switchValue(p, cc) : SCALES[p.scale].from(cc, p));

// The file's value as a CC value, for sending (build step 2).
export const toCc = (p: Param, v: number): number => (p.options ? v : SCALES[p.scale].to(v, p));

export function display(p: Param, v: number): string {
  if (p.options) return p.options[v] ?? String(v);
  return p.format ? p.format(v) : String(v);
}
