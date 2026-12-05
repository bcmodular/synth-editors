// Made-up S-1 pattern files for the tests (unit and end-to-end): the layout of the S-1's own (tab before "=", the
// header, the tone, then 64 STEP_NOTE lines), with the values asked for over a plain default. Test use only: the app
// never writes pattern files.
import { PARAMS } from "./params";

const HEADER: Record<string, number> = { LENG: 16, SCALE: 1, TRANSPOSE: 0, LEVEL: 100, TEMPO: 12000, SHUFFLE: 0 };

export function testPatternText(values: Record<string, number> = {}, notes: Record<number, number[]> = {}): string {
  const all: Record<string, number> = { ...HEADER };
  for (const p of PARAMS) all[p.key] = p.center ?? p.min;
  Object.assign(all, values);
  const lines = Object.entries(all).map(([k, v]) => `${k}\t= ${v}`);
  for (let i = 1; i <= 64; i++) {
    const chord = notes[i] ?? [];
    const slots = [0, 1, 2, 3].map((n) => {
      const note = chord[n];
      return note === undefined ? `NOTE${n + 1}=-1 VELO${n + 1}=0 LENG${n + 1}=0` : `NOTE${n + 1}=${note} VELO${n + 1}=100 LENG${n + 1}=80`;
    });
    lines.push(`STEP_NOTE ${i}\t= ${slots.join(" ")} SUBSTEP=0 PROB=10`);
  }
  return lines.join("\r\n") + "\r\n";
}
