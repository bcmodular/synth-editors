// A parameter's control, fed from the tone being shown: an encoder for a value, buttons for a switch. Each shows
// where its value came from (core/session.ts).
import { createContext, useContext } from "react";
import { display, paramByKey } from "../core/params";
import type { Tone } from "../core/session";
import { Knob, type Mark } from "../ui/Knob";

// How a control changes its value (useEditing's edit); absent, controls only show values.
export const EditContext = createContext<((key: string, value: number) => void) | null>(null);

// The control's change handler: only parameters with a CC can be sent.
function useEdit(key: string) {
  const edit = useContext(EditContext);
  if (!edit || paramByKey(key).cc === undefined) return undefined;
  return (v: number) => edit(key, v);
}

function markOf(tone: Tone, key: string): Mark {
  const v = tone[key]!;
  if (v.source === "unknown") return "unknown";
  if (paramByKey(key).cc === undefined) return "readonly";
  return v.source;
}

export function ParamKnob({ tone, k, label, small }: { tone: Tone; k: string; label?: string; small?: boolean }) {
  const p = paramByKey(k);
  const v = tone[k]!;
  return (
    <Knob label={label ?? p.label} value={v.value} min={p.min} max={p.max} center={p.center} text={display(p, v.value)}
      mark={markOf(tone, k)} small={small} onChange={useEdit(k)} />
  );
}

// A switch's options as a row of buttons, the current one lit; none lit while it isn't known.
export function ParamSwitch({ tone, k, label, bare }: { tone: Tone; k: string; label?: string; bare?: boolean }) {
  const p = paramByKey(k);
  const v = tone[k]!;
  const mark = markOf(tone, k);
  const onChange = useEdit(k);
  const tag = mark === "backup" || mark === "readonly" ? "B" : mark === "unknown" ? "?" : "";
  return (
    <div className={`opt ${mark}`} data-param={k} data-source={mark} role="group" aria-label={label ?? p.label}>
      {!bare && <span className="lbl">{label ?? p.label}</span>}
      <div className="seg">
        {p.options!.map((o, i) => {
          const cls = `btn sm ${mark !== "unknown" && i === v.value ? "sel" : ""}`;
          return onChange
            ? <button key={o} className={cls} onClick={() => onChange(i)}>{o}</button>
            : <span key={o} className={cls}>{o}</span>;
        })}
      </div>
      {tag && <span className="src">{tag}</span>}
    </div>
  );
}

export const Knobs = ({ tone, keys, small }: { tone: Tone; keys: string[]; small?: boolean }) => (
  <div className="knobs">{keys.map((k) => <ParamKnob key={k} tone={tone} k={k} small={small} />)}</div>
);
