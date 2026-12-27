// The editors' knob: a round cap with a pointer, the label and the value under it. Drag up and down (Shift = fine),
// scroll to step, double-click to reset. The value is in the parameter's own range (min–max). Each app styles it
// (.kn, its <i> the cap with --a the pointer's angle, .lbl, <em> the value) and names its variants through
// `className`: sizes, a coloured cap, a dimmed one.
import type { CSSProperties, ReactNode } from "react";
import { useValueDrag } from "./useValueDrag";

export interface KnobProps {
  label: string;
  value: number;
  min?: number; // default 0
  max: number;
  onChange?: (raw: number) => void; // without it the knob only shows the value
  text?: ReactNode; // the value as shown; default the number
  valueText?: string; // the value as read out, when `text` isn't plain text
  reset?: number; // double-click target; default min
  disabled?: boolean;
  bare?: boolean; // no label (a row or column names it)
  className?: string;
  style?: CSSProperties;
  title?: string;
  ccTarget?: string | null; // what a learned CC drives here, picked by clicking while learning (data-cc-target)
  source?: string; // where the value came from, for the app's styles and tests (data-source)
}

const DRAG_PX = 160; // drag for the whole range
const SWEEP = 270;
const nothing = () => undefined;

// The pointer's angle: −135° at the minimum to +135° at the maximum, 0° straight up.
export function knobAngle(value: number, min: number, max: number): number {
  const fraction = (Math.max(min, Math.min(max, value)) - min) / Math.max(1, max - min);
  return -SWEEP / 2 + fraction * SWEEP;
}

const spoken = (p: KnobProps): string => p.valueText ?? (typeof p.text === "string" ? p.text : String(p.value));

export function Knob(p: KnobProps) {
  const min = p.min ?? 0;
  const drag = useValueDrag<HTMLDivElement>({
    value: p.value,
    min,
    max: p.max,
    onChange: p.onChange ?? nothing,
    defaultValue: p.reset ?? min,
    axis: "y",
    length: DRAG_PX,
    disabled: p.disabled || !p.onChange,
  });
  return (
    <div ref={drag.ref} className={`kn ${p.className ?? ""}`} style={p.style} role="slider" aria-label={p.label}
      aria-valuemin={min} aria-valuemax={p.max} aria-valuenow={p.value} aria-valuetext={spoken(p)} title={p.title}
      data-cc-target={p.ccTarget ?? undefined} data-source={p.source}
      onPointerDown={drag.onPointerDown} onDoubleClick={drag.onDoubleClick}>
      <i style={{ ["--a" as string]: `${knobAngle(p.value, min, p.max)}deg` }} />
      {!p.bare && <span className="lbl">{p.label}</span>}
      <em>{p.text ?? p.value}</em>
    </div>
  );
}
