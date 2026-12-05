// Reading the S-1's .PRM backup files: one per pattern, S1_PTN<bank>-<nn>.PRM, plain text of `KEY<tab>= value` lines.
// Besides the tone (the keys in params.ts) a file holds the pattern's header (length, tempo, …), the draw wave, the
// chop grid, 64 STEP_NOTE lines and 512 STEP_MOTION lines. The app reads these files; it doesn't write them.

export const PATTERNS = 64;

export interface Note {
  note: number; // MIDI note
  velocity: number;
  gate: number; // % of a step, 1–100
}

export interface Step {
  notes: Note[]; // 0–4: a chord step has several
  probability: number; // 0–10 (× 10 %)
  substep: number; // 0–13
}

export interface Pattern {
  values: Record<string, number>; // every single-number key, tone and header
  steps: Step[]; // 64
}

export const patternName = (i: number) => `${Math.floor(i / 16) + 1}-${String((i % 16) + 1).padStart(2, "0")}`;
export const fileName = (i: number) => `S1_PTN${patternName(i)}.PRM`;

// The pattern a file name stands for (0–63), or undefined.
export function patternOfFile(name: string): number | undefined {
  const m = /^S1_PTN([1-4])-(\d\d)\.PRM$/i.exec(name);
  if (!m) return undefined;
  const n = Number(m[2]);
  return n >= 1 && n <= 16 ? (Number(m[1]) - 1) * 16 + n - 1 : undefined;
}

const isInteger = (v: unknown): v is string => typeof v === "string" && /^-?\d+$/.test(v);

// "NOTE1=63 VELO1=100 …" → { NOTE1: 63, VELO1: 100, … }
function fields(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of text.trim().split(/\s+/)) {
    const [k, v] = part.split("=");
    if (k && isInteger(v)) out[k.toUpperCase()] = Number(v);
  }
  return out;
}

function stepOf(f: Record<string, number>): Step {
  const notes: Note[] = [];
  for (let n = 1; n <= 4; n++) {
    const note = f[`NOTE${n}`] ?? -1;
    if (note >= 0) notes.push({ note, velocity: f[`VELO${n}`] ?? 0, gate: f[`LENG${n}`] ?? 0 });
  }
  return { notes, probability: f.PROB ?? 10, substep: f.SUBSTEP ?? 0 };
}

const emptyStep = (): Step => ({ notes: [], probability: 10, substep: 0 });

// One `KEY = value` line into the pattern: a STEP_NOTE line into its step, any other number into the values.
function readLine(line: string, into: Pattern) {
  const eq = line.indexOf("=");
  if (eq < 0) return;
  const key = line.slice(0, eq).trim().toUpperCase();
  const value = line.slice(eq + 1).trim();
  const step = /^STEP_NOTE (\d+)$/.exec(key);
  if (!step) {
    if (isInteger(value)) into.values[key] = Number(value);
    return;
  }
  const i = Number(step[1]) - 1;
  if (i >= 0 && i < PATTERNS) into.steps[i] = stepOf(fields(value));
}

// Parses a file's text. Throws if it has none of the keys every S-1 pattern has.
export function parsePrm(text: string): Pattern {
  const pattern: Pattern = { values: {}, steps: Array.from({ length: PATTERNS }, emptyStep) };
  for (const line of text.split(/\r?\n/)) readLine(line, pattern);
  if (pattern.values.LENG === undefined || pattern.values.VCF_CUTOFF === undefined) throw new Error("Not an S-1 pattern file");
  return pattern;
}

// The draw wave: 16 points, −100…+100, two to each OSC_DRAW_P<n> (low byte first, each a signed byte).
export function drawWave(values: Record<string, number>): number[] {
  const out: number[] = [];
  for (let n = 1; n <= 8; n++) {
    const word = values[`OSC_DRAW_P${n}`] ?? 0;
    for (const byte of [word & 0xff, (word >> 8) & 0xff]) out.push(byte > 127 ? byte - 256 : byte);
  }
  return out;
}

export const CHOP_ROWS = [
  { key: "OSC_CHOP_PWM", label: "SQR" },
  { key: "OSC_CHOP_SAW", label: "SAW" },
  { key: "OSC_CHOP_SUB", label: "SUB" },
  { key: "OSC_CHOP_NOISE", label: "NOISE" },
] as const;

// A chop row's 16 steps (true = sounding): bit n−1 is step n. All on is no chop.
export const chopSteps = (mask: number) => Array.from({ length: 16 }, (_, i) => ((mask >> i) & 1) === 1);

// The pattern's tempo in BPM (the file holds BPM × 100).
export const tempoOf = (values: Record<string, number>) => (values.TEMPO ?? 12000) / 100;

const SEQUENCE_KEYS = new Set(["LENG", "SCALE", "TRANSPOSE", "TEMPO", "SHUFFLE", "ARP_TYPE", "ARP_RATE"]);

// What differs between two versions of a pattern: its sound (every single-number key but the sequencer's), or its
// sequence (notes, motions and the sequencer's keys), compared as text.
export function patternChanges(before: string, after: string): { sound: boolean; sequence: boolean } {
  const split = (text: string) => {
    const sound: string[] = [];
    const sequence: string[] = [];
    for (const line of text.split(/\r?\n/)) {
      const key = line.split("=")[0]!.trim().toUpperCase();
      if (!key) continue;
      const isSeq = key.startsWith("STEP_") || key.startsWith("MOTION_CC") || SEQUENCE_KEYS.has(key);
      (isSeq ? sequence : sound).push(line.trim());
    }
    return { sound: sound.join("\n"), sequence: sequence.join("\n") };
  };
  const a = split(before);
  const b = split(after);
  return { sound: a.sound !== b.sound, sequence: a.sequence !== b.sequence };
}
