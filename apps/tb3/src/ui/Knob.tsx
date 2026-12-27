// An encoder: packages/ui's knob as the TB-3 editor draws it, a cap in the section's colour (--led) with a dark
// pointer, the label and value under it (or beside it). Drag up and down (Shift = fine), scroll to step, double-click
// to reset.
import { BaseKnob } from "@synth-editors/ui";

export interface KnobProps {
  label: string;
  value: number;
  max: number;
  onChange: (raw: number) => void;
  format?: (raw: number) => string;
  center?: number; // bipolar: double-click returns here
  defaultValue?: number; // double-click target; default center ?? 0
  disabled?: boolean;
  dim?: boolean; // its source is switched off
  size?: "xs" | "s" | "m"; // m (default), or smaller for tight rows
  side?: boolean; // label and value beside the knob, not under it
  bare?: boolean; // no label (a row or column names it)
  signColors?: boolean; // below the centre the value is in the alt colour (cross mod)
}

export function Knob(p: KnobProps) {
  const text = p.disabled ? "–" : (p.format ?? String)(p.value);
  const neg = p.signColors && p.center !== undefined && p.value < p.center;
  const cls = [p.size ?? "m", p.side ? "beside" : "", p.disabled ? "disabled" : "", p.dim ? "dim" : "", neg ? "neg" : ""];
  return (
    <BaseKnob label={p.label} value={p.value} max={p.max} onChange={p.onChange} text={text}
      reset={p.defaultValue ?? p.center ?? 0} disabled={p.disabled} bare={p.bare} className={cls.join(" ")} />
  );
}
