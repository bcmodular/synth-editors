// Drawn pictures for the granular panel: the grain cloud (head, direction, spread, size, density, reversed grains),
// the grain shape, the T.Env and the filter's response. They are drawn from the settings, not from the sample.

import { display, nativeValue, optionOf, paramById, type ChoiceParam, type RangeParam } from "../core/params";
import type { Patch } from "../core/patch";

const rangeOf = (id: string, patch: Patch) => nativeValue(paramById(id) as RangeParam, patch[id]!);
const optionIndex = (id: string, patch: Patch) => optionOf(paramById(id) as ChoiceParam, patch[id]!);

// A small seeded generator, so the cloud stays put between renders with the same settings.
function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// One grain's outline for a shape value: OFF square; 1–49 fades out; 50 rises and falls evenly; 51–100 fades in.
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function grainPath({ x, y, w, h }: Box, shape: number) {
  if (shape === 0) return `M${x},${y + h} V${y} H${x + w} V${y + h} Z`;
  const peak = shape / 100;
  return `M${x},${y + h} L${x + w * peak},${y} L${x + w},${y + h} Z`;
}

export function Cloud({ patch }: { patch: Patch }) {
  const W = 560, H = 230, laneY = 150;
  const head = rangeOf("headPosition", patch) / 100;
  const speed = rangeOf("headSpeed", patch);
  const spread = rangeOf("spread", patch) / 100;
  const grains = rangeOf("grains", patch);
  const size = patch.grainSize! / 127;
  const shape = rangeOf("grainShape", patch);
  const reverse = rangeOf("reverseProb", patch) / 100;
  const jitter = rangeOf("timingJitter", patch) / 100;
  const rnd = seeded(Object.values(patch).reduce((a, v) => a * 31 + v, 7));
  const zoneW = Math.max(0.01, spread) * W * (speed < 0 ? -1 : 1);
  const count = Math.round(grains * 6);
  const gw = 8 + size * 70;
  const shapes = Array.from({ length: count }, () => {
    const x = head * W + rnd() * zoneW - (speed < 0 ? gw : 0);
    const y = 14 + rnd() * (laneY - 50) * (0.4 + jitter * 0.6);
    const back = rnd() < reverse;
    const h = 12 + rnd() * 12;
    return { x, y, h, back, op: 0.35 + rnd() * 0.5 };
  });
  const arrow = Math.max(-1, Math.min(1, speed / 4)) * 90;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} data-testid="cloud">
      <rect className="well" x=".5" y=".5" width={W - 1} height={H - 1} />
      <rect x="1" y={laneY} width={W - 2} height={H - laneY - 1} className="lane" />
      <text x="8" y={laneY + 18} className="svgnote">the sample on the GRANULAR pad ({display(paramById("sample"), patch.sample!)})</text>
      <rect x={Math.min(head * W, head * W + zoneW)} y="1" width={Math.abs(zoneW)} height={H - 2} className="zone" />
      {shapes.map((s, i) => (
        <path key={i} d={grainPath({ x: s.x, y: s.y, w: gw, h: s.h }, s.back && shape ? 100 - shape : shape)} className={s.back ? "grain back" : "grain"} opacity={s.op} />
      ))}
      <line x1={head * W} x2={head * W} y1="0" y2={H} className="head" />
      {Math.abs(arrow) > 2 && <path d={`M${head * W},${laneY - 6} h${arrow}`} className="head" markerEnd="url(#p6arrow)" />}
      <defs>
        <marker id="p6arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0,0 L10,5 L0,10z" className="headFill" />
        </marker>
      </defs>
      <text x={head * W + 6} y={H - 8} className="svgtext">HEAD {display(paramById("headPosition"), patch.headPosition!)}</text>
      <text x={W - 8} y="16" className="svgnote" textAnchor="end">reversed grains in orange</text>
    </svg>
  );
}

export function ShapeGraph({ value }: { value: number }) {
  const W = 420, H = 44;
  const shape = rangeOf("grainShape", { grainShape: value });
  return (
    <div className="hrow">
      <span className="lbl" style={{ width: 66 }}>SHAPE</span>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ flex: 1 }}>
        <rect className="well" x=".5" y=".5" width={W - 1} height={H - 1} />
        <path d={grainPath({ x: 6, y: 5, w: W - 12, h: H - 10 }, shape)} className="trace fill" />
        <title>OFF square · 1–49 fade out · 50 even · 51–100 fade in</title>
      </svg>
    </div>
  );
}

export function EnvGraph({ patch }: { patch: Patch }) {
  const W = 420, H = 84, P = 8;
  const a = rangeOf("envAttack", patch), d = rangeOf("envDecay", patch), r = rangeOf("envRelease", patch);
  const sus = patch.envSustain! / 127;
  const mode = optionIndex("envMode", patch); // ADSR, ADR, CYCLIC
  const hold = mode === 0 ? 2 : 0;
  const level = mode === 1 ? 0 : sus;
  const total = Math.max(a + d + hold + r, 0.5) * 1.05;
  const x = (t: number) => P + (t / total) * (W - 2 * P);
  const y = (l: number) => H - P - l * (H - 2 * P);
  const pts = [[0, 0], [a, 1], [a + d, level], [a + d + hold, level], [a + d + hold + r, 0]] as const;
  const line = pts.map(([t, l]) => `${x(t).toFixed(1)},${y(l).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H}>
      <rect className="well" x=".5" y=".5" width={W - 1} height={H - 1} />
      <polygon points={`${x(0)},${y(0)} ${line}`} className="trace area" />
      <polyline points={line} className="trace" />
      {mode === 2 && <text x={W - 8} y="16" className="svgnote" textAnchor="end">repeats A → D → A while held</text>}
    </svg>
  );
}

// An approximate response for the type, cutoff and resonance, to show what each does.
export function FilterGraph({ patch }: { patch: Patch }) {
  const W = 420, H = 56;
  const type = optionIndex("filterType", patch); // OFF LPF BPF HPF PKG
  const c = 0.08 + (patch.cutoff! / 127) * 0.88;
  const q = patch.resonance! / 127;
  const gain = (f: number) => {
    const d = (f - c) * 9;
    const bump = q * 0.8 * Math.exp(-d * d * 4);
    if (type === 1) return (f <= c ? 1 : Math.exp(-(f - c) * 9)) + bump;
    if (type === 2) return Math.exp(-d * d * (1.5 + q * 3)) + bump * 0.3;
    if (type === 3) return (f >= c ? 1 : Math.exp(-(c - f) * 9)) + bump;
    if (type === 4) return 0.5 + 0.5 * Math.exp(-d * d * 2) * (0.6 + q);
    return 1;
  };
  const pts = Array.from({ length: 81 }, (_, i) => {
    const f = i / 80;
    return `${(4 + f * (W - 8)).toFixed(1)},${(H - 6 - Math.min(1.6, gain(f)) * (H - 14) * 0.62).toFixed(1)}`;
  }).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H}>
      <rect className="well" x=".5" y=".5" width={W - 1} height={H - 1} />
      <polyline points={pts} className="trace" />
    </svg>
  );
}
