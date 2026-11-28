// The editors' controls (after apps/jv2080/src/ui/controls.tsx and the TB-3's): section frame, LED button, segmented
// choice, and the horizontal bar fader with its value on the right.
import type { CSSProperties, ReactNode } from "react";
import { useValueDrag } from "./useValueDrag";

export function Section(p: { title: ReactNode; lead?: ReactNode; extra?: ReactNode; className?: string; style?: CSSProperties;
  children: ReactNode; testId?: string }) {
  return (
    <section className={`sec ${p.className ?? ""}`} style={p.style} data-testid={p.testId}>
      <header>
        {p.lead && <div className="lead">{p.lead}</div>}
        <h2>{p.title}</h2>
        {p.extra && <div className="extra">{p.extra}</div>}
      </header>
      {p.children}
    </section>
  );
}

export function LedButton(p: { label: ReactNode; on: boolean; onToggle: () => void; disabled?: boolean; title?: string }) {
  return (
    <button className={`btn ${p.on ? "on" : ""}`} disabled={p.disabled} onClick={p.onToggle} title={p.title}>
      <span className="l" />
      {p.label}
    </button>
  );
}

export function Segmented(p: { options: string[]; value: number; onChange: (i: number) => void; disabled?: boolean; small?: boolean;
  label?: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={p.label}>
      {p.options.map((o, i) => (
        <button
          key={o}
          role="radio"
          aria-checked={i === p.value}
          className={`btn ${p.small ? "sm" : ""} ${i === p.value ? "sel" : ""}`}
          disabled={p.disabled}
          onClick={() => p.onChange(i)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

export interface FaderProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  text: string;
  onChange: (v: number) => void;
  defaultValue: number;
  signed?: boolean; // filled from the centre
  labelWidth?: number;
  id?: string;
  title?: string;
}

// A bar that fills to the value: drag across (Shift for fine), wheel, double-click to reset.
export function Fader(p: FaderProps) {
  const min = p.min ?? 0;
  const drag = useValueDrag<HTMLDivElement>({ value: p.value, min, max: p.max, onChange: p.onChange, defaultValue: p.defaultValue, axis: "x" });
  const f = (p.value - min) / (p.max - min);
  const fill = p.signed ? (f < 0.5 ? { left: `${f * 100}%`, width: `${(0.5 - f) * 100}%` } : { left: "50%", width: `${(f - 0.5) * 100}%` }) : { left: 0, width: `${f * 100}%` };
  return (
    <div className="hrow" title={p.title}>
      <span className="lbl" style={{ width: p.labelWidth ?? 66 }}>{p.label}</span>
      <div
        className={`hf ${p.signed ? "bi" : ""}`}
        ref={drag.ref}
        onPointerDown={drag.onPointerDown}
        onDoubleClick={drag.onDoubleClick}
        role="slider"
        aria-label={p.label}
        aria-valuemin={min}
        aria-valuemax={p.max}
        aria-valuenow={p.value}
        aria-valuetext={p.text}
        data-param={p.id}
      >
        <i style={fill} />
        <em>{p.text}</em>
      </div>
    </div>
  );
}
