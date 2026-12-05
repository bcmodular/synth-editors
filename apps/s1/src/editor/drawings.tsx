// Pictures drawn from a pattern's values: the draw wave and chop grid (from the backup: they have no CC), and the
// envelope (from the tone being shown).
import { CHOP_ROWS, chopSteps, drawWave } from "../core/prm";
import type { Tone } from "../core/session";

export function DrawWave({ values }: { values: Record<string, number> | undefined }) {
  const W = 500;
  const H = 80;
  const wave = values ? drawWave(values) : [];
  const bw = (W - 12) / 16;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} className="drawing" aria-label="Draw wave">
      <rect className="well" x=".5" y=".5" width={W - 1} height={H - 1} />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#3a3b40" />
      {wave.map((v, i) => {
        const h = (Math.abs(v) / 100) * (H / 2 - 6);
        return <rect key={i} x={6 + i * bw + 1} y={v > 0 ? H / 2 - h : H / 2} width={bw - 2} height={h} className="bar" />;
      })}
      {!values && <text x={W / 2} y={H / 2 + 4} textAnchor="middle" className="none">no backup</text>}
    </svg>
  );
}

export function ChopGrid({ values }: { values: Record<string, number> | undefined }) {
  return (
    <div className="chop" aria-label="Chop grid">
      {CHOP_ROWS.map((row) => (
        <div className="chop-row" key={row.key}>
          <span>{row.label}</span>
          {chopSteps(values?.[row.key] ?? 0xffff).map((on, i) => <i key={i} className={values && on ? "" : "off"} />)}
        </div>
      ))}
    </div>
  );
}

// The envelope's shape from its four knobs (0–255 each), with a fixed sustain stretch. Proportions only: the S-1's
// times aren't mapped to seconds yet.
export function Envelope({ tone }: { tone: Tone }) {
  const W = 440;
  const H = 92;
  const P = 8;
  const n = (k: string) => (tone[k]!.value / 255);
  const a = 0.05 + n("ENV_ATTACK");
  const d = 0.05 + n("ENV_DECAY");
  const r = 0.05 + n("ENV_RELEASE");
  const s = n("ENV_SUSTAIN");
  const total = a + d + 0.6 + r;
  const x = (t: number) => P + (t / total) * (W - 2 * P);
  const y = (l: number) => H - P - l * (H - 2 * P);
  const pts = [[0, 0], [a, 1], [a + d, s], [a + d + 0.6, s], [total, 0]].map(([t, l]) => `${x(t!)},${y(l!)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} className="drawing" aria-label="Envelope">
      <rect className="well" x=".5" y=".5" width={W - 1} height={H - 1} />
      <polygon points={pts} className="fill" />
      <polyline points={pts} className="line" />
    </svg>
  );
}
