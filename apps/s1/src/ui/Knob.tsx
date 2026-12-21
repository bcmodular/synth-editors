// An encoder, as the TB-3's (apps/tb3/src/ui/Knob.tsx): a cap in the section's colour with a dark pointer, a ring
// showing the value (from the centre for bipolar ones), the label and value under it. Values are in the parameter's
// own range (min–max). A mark beside the value says where it came from (core/session.ts): B from the backup, ? not
// known, none when it's live. Without onChange it only shows the value (a parameter with no CC).
import { knobArc } from "@synth-editors/ui";
import { useValueDrag } from "@synth-editors/ui";

export type Mark = "live" | "backup" | "unknown" | "readonly";

export interface KnobProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  text: string;
  center?: number;
  mark?: Mark;
  small?: boolean;
  onChange?: (v: number) => void;
}

const MARK_TEXT: Record<Mark, string> = { live: "", backup: "B", unknown: "", readonly: "B" };
const MARK_TITLE: Record<Mark, string> = {
  live: "Live: heard from or sent to the S-1 since it was switched on",
  backup: "From the backup: not heard from the S-1 since",
  unknown: "Not known: no backup for this pattern, and not heard from the S-1",
  readonly: "From the backup. It has no CC: set it on the S-1",
};

export function Knob(p: KnobProps) {
  const min = p.min ?? 0;
  const span = p.max - min;
  const drag = useValueDrag<HTMLDivElement>({
    value: p.value - min,
    max: span,
    onChange: (raw) => p.onChange?.(raw + min),
    defaultValue: (p.center ?? min) - min,
    axis: "y",
    length: 160,
    disabled: !p.onChange,
  });
  const mark = p.mark ?? "live";
  const arc = knobArc({ value: p.value - min, max: span, center: p.center === undefined ? undefined : p.center - min });
  const unknown = mark === "unknown";
  const cls = ["kn", p.small ? "s" : "", mark, p.onChange ? "" : "ro-input"];
  return (
    <div ref={drag.ref} className={cls.join(" ")} role="slider" aria-label={p.label} aria-valuemin={min} aria-valuemax={p.max}
      aria-valuenow={p.value} aria-valuetext={unknown ? "unknown" : p.text} title={MARK_TITLE[mark]} data-source={mark}
      onPointerDown={drag.onPointerDown} onDoubleClick={drag.onDoubleClick}>
      <span className="dial" style={{ ["--from" as string]: `${arc.from}deg`, ["--len" as string]: `${unknown ? 0 : arc.length}deg` }}>
        <i style={{ ["--a" as string]: `${arc.pointer}deg` }} />
      </span>
      <span className="lbl">{p.label}</span>
      <em>
        {unknown ? "?" : p.text}
        {MARK_TEXT[mark] && <span className="src">{MARK_TEXT[mark]}</span>}
      </em>
    </div>
  );
}
