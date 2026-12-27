// An encoder: packages/ui's knob as the S-1 editor draws it, a cap in the section's colour with a dark pointer, the
// label and value under it. Values are in the parameter's own range (min–max). A mark beside the value says where it
// came from (core/session.ts): B from the backup, ? not known, none when it's live. Without onChange it only shows
// the value (a parameter with no CC).
import { BaseKnob } from "@synth-editors/ui";

export type Mark = "live" | "backup" | "unknown" | "readonly";

export interface KnobProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  text: string;
  center?: number; // bipolar: double-click returns here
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
  const mark = p.mark ?? "live";
  const unknown = mark === "unknown";
  const cls = [p.small ? "s" : "", mark, p.onChange ? "" : "ro-input"];
  const text = (
    <>
      {unknown ? "?" : p.text}
      {MARK_TEXT[mark] && <span className="src">{MARK_TEXT[mark]}</span>}
    </>
  );
  return (
    <BaseKnob label={p.label} value={p.value} min={p.min} max={p.max} onChange={p.onChange} text={text}
      valueText={unknown ? "unknown" : p.text} reset={p.center} className={cls.join(" ")} title={MARK_TITLE[mark]}
      source={mark} />
  );
}
