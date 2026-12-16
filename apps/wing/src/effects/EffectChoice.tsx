// The desk's effects as a list to choose from, grouped by kind. With a slot, the ones it can't hold are greyed out.

import { EFFECTS, fitsSlot, type EffectKind } from "../core/effects";
import { NO_MODEL } from "../core/enums";

const KINDS: [EffectKind, string][] = [
  ["reverb", "Reverbs"], ["delay", "Delays"], ["modulation", "Modulation"], ["pitch", "Pitch"], ["eq", "Equalisers"],
  ["dynamics", "Dynamics"], ["enhancer", "Enhancers"], ["bass", "Bass"], ["amp", "Amps"], ["strip", "Channel strips"],
  ["utility", "Utility"],
];
const LOADABLE = EFFECTS.filter((e) => e.code !== NO_MODEL);

interface Props {
  label: string;
  code: string;
  choose: (code: string) => void;
  slot?: number;
}

export function EffectChoice({ label, code, choose, slot }: Props) {
  return (
    <select aria-label={label} value={code} onChange={(e) => choose(e.target.value)}>
      <option value="">Choose an effect…</option>
      {KINDS.map(([kind, title]) => (
        <optgroup key={kind} label={title}>
          {LOADABLE.filter((e) => e.kind === kind).map((e) => (
            <option key={e.code} value={e.code} disabled={slot !== undefined && !fitsSlot(e, slot)}>
              {e.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
