// The P-6's granular parameters (docs/p6-cc-map.md): one CC each, on the granular (or auto) channel. A value is the
// CC value, 0–127, as sent. The P-6's own range is shown for it; how 0–127 maps onto that range isn't documented,
// so `display` assumes an even spread (to check on the P-6, parameter by parameter).

export type Section = "grain" | "head" | "pitch" | "env" | "filter" | "mixer" | "fx" | "lofi" | "source";

interface Base {
  id: string;
  cc: number;
  label: string;
  section: Section;
  default: number; // CC value
}

// A continuous value shown on the P-6's scale: `min`…`max`, in `step`s, with an optional unit.
export interface RangeParam extends Base {
  kind: "range";
  min: number;
  max: number;
  step: number;
  unit?: string;
  signed?: boolean; // drawn from the centre
  format?: (n: number) => string;
}

// A stepped value: the 0–127 span split evenly between the options.
export interface ChoiceParam extends Base {
  kind: "choice";
  options: string[];
}

export type Param = RangeParam | ChoiceParam;

const range = (p: Omit<RangeParam, "kind" | "step"> & { step?: number }): RangeParam => ({ kind: "range", step: 1, ...p });
const choice = (p: Omit<ChoiceParam, "kind">): ChoiceParam => ({ kind: "choice", ...p });

const secs = (n: number) => `${n.toFixed(2)} s`;
const pan = (n: number) => (n === 0 ? "C" : n < 0 ? `L${-n}` : `R${n}`);
const signedNum = (digits: number) => (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;
const levelDb = (n: number) => (n <= 0 ? "−∞" : `${(20 * Math.log10(n / 100)).toFixed(1).replace("-", "−")} dB`);

export const PARAMS: Param[] = [
  // Grain
  range({ id: "grains", cc: 21, label: "GRAINS", section: "grain", min: 0.5, max: 8, step: 0.1, default: 64, format: (n) => n.toFixed(1) }),
  range({ id: "grainSize", cc: 23, label: "SIZE", section: "grain", min: 0, max: 127, default: 40 }),
  range({ id: "spread", cc: 25, label: "SPREAD", section: "grain", min: 0, max: 100, default: 0 }),
  range({ id: "grainShape", cc: 15, label: "SHAPE", section: "grain", min: 0, max: 100, default: 64, format: (n) => (n === 0 ? "OFF" : String(n)) }),
  range({ id: "timingJitter", cc: 68, label: "TIMING JIT", section: "grain", min: 0, max: 100, default: 0 }),
  range({ id: "reverseProb", cc: 3, label: "REVERSE", section: "grain", min: 0, max: 100, unit: "%", default: 0 }),
  range({ id: "grainTimeKf", cc: 16, label: "TIME KF", section: "grain", min: 0, max: 255, default: 127 }),
  choice({ id: "startMode", cc: 79, label: "START", section: "grain", options: ["COLD", "HOT"], default: 32 }),
  // Head
  range({ id: "headPosition", cc: 19, label: "POSITION", section: "head", min: 0, max: 100, unit: "%", default: 0 }),
  range({ id: "headSpeed", cc: 20, label: "SPEED", section: "head", min: -4, max: 4, step: 0.01, signed: true, default: 64, format: signedNum(2) }),
  // Pitch
  range({ id: "coarseTune", cc: 76, label: "COARSE", section: "pitch", min: -24, max: 24, signed: true, default: 64, format: signedNum(0) }),
  range({ id: "fineTune", cc: 18, label: "FINE", section: "pitch", min: -100, max: 100, signed: true, default: 64, format: signedNum(0) }),
  range({ id: "detune", cc: 13, label: "DETUNE", section: "pitch", min: 0, max: 100, default: 0 }),
  // T.Env
  choice({ id: "envMode", cc: 29, label: "MODE", section: "env", options: ["ADSR", "ADR", "CYCLIC"], default: 21 }),
  range({ id: "envAttack", cc: 73, label: "ATTACK", section: "env", min: 0, max: 10, step: 0.01, default: 0, format: secs }),
  range({ id: "envDecay", cc: 75, label: "DECAY", section: "env", min: 0, max: 10, step: 0.01, default: 40, format: secs }),
  range({ id: "envSustain", cc: 30, label: "SUSTAIN", section: "env", min: 0, max: 255, default: 127 }),
  range({ id: "envRelease", cc: 72, label: "RELEASE", section: "env", min: 0, max: 10, step: 0.01, default: 20, format: secs }),
  range({ id: "envTimeKf", cc: 77, label: "TIME KF", section: "env", min: 0, max: 255, default: 0 }),
  choice({ id: "ampSwitch", cc: 28, label: "AMP", section: "env", options: ["OFF", "ON"], default: 96 }),
  // Filter
  choice({ id: "filterType", cc: 12, label: "TYPE", section: "filter", options: ["OFF", "LPF", "BPF", "HPF", "PKG"], default: 0 }),
  range({ id: "cutoff", cc: 74, label: "CUTOFF", section: "filter", min: 0, max: 255, default: 127 }),
  range({ id: "resonance", cc: 71, label: "RESO", section: "filter", min: 0, max: 255, default: 0 }),
  range({ id: "filterEnvDepth", cc: 24, label: "ENV DEPTH", section: "filter", min: 0, max: 255, default: 0 }),
  range({ id: "cutoffKf", cc: 26, label: "KEY F", section: "filter", min: 0, max: 255, default: 0 }),
  range({ id: "filterVelo", cc: 78, label: "VELO", section: "filter", min: 0, max: 255, default: 0 }),
  // Mixer
  range({ id: "level", cc: 7, label: "LEVEL", section: "mixer", min: 0, max: 127, default: 100, format: levelDb }),
  range({ id: "levelJitter", cc: 14, label: "LEVEL JIT", section: "mixer", min: 0, max: 100, default: 0 }),
  range({ id: "pan", cc: 10, label: "PAN", section: "mixer", min: -64, max: 63, signed: true, default: 64, format: pan }),
  choice({ id: "autoPan", cc: 9, label: "AUTO PAN", section: "mixer", options: ["OFF", "ALT", "SWING", "RND"], default: 0 }),
  choice({ id: "bus", cc: 84, label: "BUS", section: "mixer", options: ["A", "B", "EFFECT"], default: 0 }),
  range({ id: "sendDelay", cc: 85, label: "SEND DLY", section: "mixer", min: 0, max: 255, default: 0 }),
  range({ id: "sendReverb", cc: 86, label: "SEND REV", section: "mixer", min: 0, max: 255, default: 0 }),
  // Lo-Fi
  choice({ id: "lofiSwitch", cc: 87, label: "LO-FI", section: "lofi", options: ["OFF", "ON"], default: 0 }),
  range({ id: "lofi", cc: 17, label: "AMOUNT", section: "lofi", min: 0, max: 127, default: 0 }),
  // Delay and reverb (shared with the pads)
  range({ id: "delayTime", cc: 90, label: "DLY TIME", section: "fx", min: 1, max: 740, unit: " ms", default: 40 }),
  range({ id: "delayLevel", cc: 92, label: "DLY LEVEL", section: "fx", min: 0, max: 255, default: 0 }),
  range({ id: "reverbTime", cc: 89, label: "REV TIME", section: "fx", min: 0, max: 255, default: 64 }),
  range({ id: "reverbLevel", cc: 91, label: "REV LEVEL", section: "fx", min: 0, max: 255, default: 0 }),
  // The sample on the [GRANULAR] pad: A-1 … H-8 (64 values; the P-6 shows banks in lower case past D).
  choice({ id: "sample", cc: 88, label: "SAMPLE", section: "source", options: sampleNames(), default: 0 }),
];

function sampleNames(): string[] {
  return [..."ABCDEFGH"].flatMap((b) => Array.from({ length: 8 }, (_, i) => `${b}-${i + 1}`));
}

export const PARAM_BY_ID: ReadonlyMap<string, Param> = new Map(PARAMS.map((p) => [p.id, p]));

export function paramById(id: string): Param {
  const p = PARAM_BY_ID.get(id);
  if (!p) throw new Error(`Unknown parameter: ${id}`);
  return p;
}

export const paramsIn = (section: Section) => PARAMS.filter((p) => p.section === section);

export const clampCc = (v: number) => Math.max(0, Math.min(127, Math.round(v)));

// Which option a CC value falls in, and the CC value at the middle of an option's band.
export const optionOf = (p: ChoiceParam, v: number) => Math.min(p.options.length - 1, Math.floor((clampCc(v) * p.options.length) / 128));
export const ccOfOption = (p: ChoiceParam, i: number) => clampCc(((i + 0.5) * 128) / p.options.length - 0.5);

// The value on the P-6's own scale. A signed value has its zero at CC 64, as MIDI centres are, so each half is
// spread over its own side.
export function nativeValue(p: RangeParam, v: number): number {
  const c = clampCc(v);
  const raw = p.signed ? (c < 64 ? p.min * (1 - c / 64) : (p.max * (c - 64)) / 63) : p.min + (c / 127) * (p.max - p.min);
  return Math.round(raw / p.step) * p.step + 0; // + 0 turns −0 into 0
}

export function display(p: Param, v: number): string {
  if (p.kind === "choice") return p.options[optionOf(p, v)]!;
  const n = nativeValue(p, v);
  if (p.format) return p.format(n);
  return `${Number.isInteger(p.step) ? Math.round(n) : n}${p.unit ?? ""}`;
}

// Switch-type values snap at halfway in a morph; continuous ones blend.
export const isStepped = (p: Param) => p.kind === "choice" || p.id === "grainShape";
