// EQ frequency response with draggable band handles (see core/eqResponse.ts for the maths).
// Like the envelope editor, drags are relative (Shift = fine): horizontal moves step through a
// handle's frequency table, vertical moves change its gain. Scrolling over a handle steps its
// `wheel` value (Q for the mid bands); double-click resets it.
import { useEffect, useId, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { EQ_MAX_HZ, EQ_MIN_HZ } from "../core/eqResponse";
import { getZoom } from "@synth-editors/ui";

const RANGE_DB = 24; // ± shown
const FINE = 0.15;
const WHEEL_PX_PER_STEP = 8;
const GRID_HZ: [number, string][] = [
  [100, "100"],
  [1000, "1k"],
  [10000, "10k"],
];

export interface EqHandle {
  key: string;
  label: string;
  value?: readonly string[]; // lines under the label: frequency, gain, Q
  below?: boolean; // label under the handle (the cut handles, which sit near others)
  hz: number; // drawn position
  db: number;
  freq?: { table: readonly number[]; index: number; onChange: (index: number) => void }; // x drag
  gain?: { raw: number; max: number; onChange: (raw: number) => void }; // y drag, 1 dB per step
  wheel?: { value: number; max: number; onChange: (v: number) => void };
  onReset?: () => void;
}

export function EqView(p: { ys: number[] | null; handles?: EqHandle[]; width?: number; height?: number }) {
  const W = p.width ?? 240;
  const H = p.height ?? 190;
  const mid = H / 2;
  const clip = `eq${useId().replace(/[^\w-]/g, "")}`; // useId has characters url(#…) dislikes
  const dbPerPx = RANGE_DB / (mid - 6);
  const yOf = (dbv: number) => mid - Math.max(-RANGE_DB, Math.min(RANGE_DB, dbv)) / dbPerPx;
  const xOf = (hz: number) => (Math.log(hz / EQ_MIN_HZ) / Math.log(EQ_MAX_HZ / EQ_MIN_HZ)) * W;
  const last = Math.max(1, (p.ys?.length ?? 1) - 1);
  const pts = p.ys?.map((y, i) => `${((i / last) * W).toFixed(1)},${yOf(y).toFixed(1)}`);
  return (
    <svg className="eqview" width={W} height={H}>
      {/* The fill is split at 0 dB: boost above in green, cut below in amber. */}
      <defs>
        <clipPath id={`${clip}-boost`}>
          <rect width={W} height={mid} />
        </clipPath>
        <clipPath id={`${clip}-cut`}>
          <rect y={mid} width={W} height={H - mid} />
        </clipPath>
      </defs>
      <rect className="well" width={W} height={H} />
      {[-12, 12].map((d) => (
        <line key={d} className="grid" x1={0} x2={W} y1={yOf(d)} y2={yOf(d)} />
      ))}
      {GRID_HZ.map(([hz, label]) => (
        <g key={hz}>
          <line className="grid" x1={xOf(hz)} x2={xOf(hz)} y1={0} y2={H} />
          <text className="glabel" x={xOf(hz) + 3} y={H - 5}>
            {label}
          </text>
        </g>
      ))}
      <line className="axis" x1={0} x2={W} y1={mid} y2={mid} />
      <text className="glabel" x={3} y={yOf(12) - 3}>
        +12
      </text>
      <text className="glabel" x={3} y={yOf(-12) - 3}>
        −12
      </text>
      {pts && (
        <>
          {(["boost", "cut"] as const).map((k) => (
            <polygon
              key={k}
              className={`eqfill ${k}`}
              clipPath={`url(#${clip}-${k})`}
              points={`0,${mid} ${pts.join(" ")} ${W},${mid}`}
            />
          ))}
          <polyline className="trace" points={pts.join(" ")} />
        </>
      )}
      {pts &&
        p.handles?.map((h) => (
          <Handle
            key={h.key}
            h={h}
            x={Math.max(6, Math.min(W - 6, xOf(h.hz)))}
            y={Math.max(6, Math.min(H - 6, yOf(h.db)))}
            width={W}
            xOf={xOf}
            dbPerPx={dbPerPx}
          />
        ))}
    </svg>
  );
}

const LINE = 11;

// A handle's name, then its values, above it (below for the cut handles, which sit low).
function HandleText({ h, x: hx, y, width }: { h: EqHandle; x: number; y: number; width: number }) {
  const lines = [h.label, ...(h.value ?? [])];
  const half = Math.max(...lines.map((l) => l.length)) * 3.4 + 2; // about half the widest line at 11 px
  const x = Math.max(half, Math.min(width - half, hx));
  const first = h.below ? y + 15 : y - 8 - (lines.length - 1) * LINE;
  return (
    <text className="glabel hlabel" x={x} y={first} textAnchor="middle">
      {lines.map((l, i) => (
        <tspan key={i} className={i ? "hval" : undefined} x={x} dy={i ? LINE : 0}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

interface HandleProps {
  h: EqHandle;
  x: number;
  y: number;
  width: number; // the drawing's
  xOf: (hz: number) => number;
  dbPerPx: number;
}

function Handle(p: HandleProps) {
  const ref = useRef<SVGCircleElement>(null);
  const props = useRef(p);
  props.current = p;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      const w = props.current.h.wheel;
      if (!w) return;
      e.preventDefault();
      acc += Math.abs(e.deltaY) >= 40 ? Math.sign(e.deltaY) * WHEEL_PX_PER_STEP : e.deltaY;
      const steps = Math.trunc(acc / WHEEL_PX_PER_STEP);
      if (!steps) return;
      acc -= steps * WHEEL_PX_PER_STEP;
      const next = Math.max(0, Math.min(w.max, w.value - steps));
      if (next === w.value) return;
      props.current = { ...props.current, h: { ...props.current.h, wheel: { ...w, value: next } } };
      w.onChange(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: ReactPointerEvent<SVGCircleElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const { h, xOf, dbPerPx } = props.current;
    const tableX = h.freq?.table.map(xOf);
    let fx = h.freq ? tableX![h.freq.index]! : 0; // target x along the table
    let fGain = h.gain?.raw ?? 0;
    let lastX = e.clientX;
    let lastY = e.clientY;
    const move = (ev: PointerEvent) => {
      const k = (ev.shiftKey ? FINE : 1) / getZoom();
      const cur = props.current.h;
      if (cur.freq && tableX) {
        fx += (ev.clientX - lastX) * k;
        let best = 0;
        tableX.forEach((x, i) => {
          if (Math.abs(x - fx) < Math.abs(tableX[best]! - fx)) best = i;
        });
        if (best !== cur.freq.index) cur.freq.onChange(best);
      }
      if (cur.gain) {
        fGain = Math.max(0, Math.min(cur.gain.max, fGain - (ev.clientY - lastY) * dbPerPx * k));
        const raw = Math.round(fGain);
        if (raw !== cur.gain.raw) cur.gain.onChange(raw);
      }
      lastX = ev.clientX;
      lastY = ev.clientY;
    };
    const up = () => {
      el.removeEventListener("pointermove", move as EventListener);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const { h, x, y } = p;
  const cursor = h.freq && h.gain ? "move" : h.freq ? "ew-resize" : "ns-resize";
  return (
    <g className="handle">
      <HandleText h={h} x={x} y={y} width={p.width} />
      <circle className="dot" cx={x} cy={y} r={4} />
      {/* Larger invisible hit area, so the small dot is still easy to grab (also in EnvelopeEditor). */}
      <circle
        ref={ref}
        className="hit"
        style={{ cursor }}
        cx={x}
        cy={y}
        r={9}
        onPointerDown={onPointerDown}
        onDoubleClick={() => h.onReset?.()}
      />
    </g>
  );
}
