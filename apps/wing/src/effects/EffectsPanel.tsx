// One FX slot at a time: the effect it holds, a different one to load, and the loaded effect's settings, each set as
// it is changed. Everything goes through the Operator: a load waits for Apply, a setting is written and read back.

import { useState } from "react";
import { FX_SLOTS } from "../core/addresses";
import { EFFECTS, findEffect, fitsSlot, modelName, type Effect, type EffectKind, type EffectParam } from "../core/effects";
import { NO_MODEL } from "../core/enums";
import { loadEffect, setEffectParam } from "../core/fxPlanner";
import type { FxSlot, Rig } from "../core/rig";
import type { DeskValue } from "../core/value";
import type { Desk } from "../desk/useDesk";
import { PlanView } from "../plans/PlanView";
import type { Plans } from "../plans/useOperator";
import { settingsOf, useSlotValues } from "./useSlotValues";

const KINDS: [EffectKind, string][] = [
  ["reverb", "Reverbs"], ["delay", "Delays"], ["modulation", "Modulation"], ["pitch", "Pitch"], ["eq", "Equalisers"],
  ["dynamics", "Dynamics"], ["enhancer", "Enhancers"], ["bass", "Bass"], ["amp", "Amps"], ["strip", "Channel strips"],
  ["utility", "Utility"],
];
const LOADABLE = EFFECTS.filter((e) => e.code !== NO_MODEL);

const use = (f: FxSlot): string => (f.role === "free" ? "free" : `${f.role === "send" ? "send effect" : "insert"} on ${f.on.join(", ")}`);

function SlotChoice({ rig, slot, choose }: { rig: Rig; slot: number; choose: (slot: number) => void }) {
  return (
    <select aria-label="FX slot" value={slot} onChange={(e) => choose(Number(e.target.value))}>
      {rig.fx.map((f) => (
        <option key={f.slot} value={f.slot}>
          FX {f.slot}: {modelName(f.model)}, {use(f)}
        </option>
      ))}
    </select>
  );
}

function EffectChoice({ slot, code, choose }: { slot: number; code: string; choose: (code: string) => void }) {
  return (
    <select aria-label="Effect to load" value={code} onChange={(e) => choose(e.target.value)}>
      <option value="">Choose an effect…</option>
      {KINDS.map(([kind, title]) => (
        <optgroup key={kind} label={title}>
          {LOADABLE.filter((e) => e.kind === kind).map((e) => (
            <option key={e.code} value={e.code} disabled={!fitsSlot(e, slot)}>
              {e.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function Loader({ slot, plans }: { slot: number; plans: Plans }) {
  const [code, setCode] = useState("");
  const chosen = findEffect(code);
  const load = () => void plans.run((ctx) => loadEffect(ctx, { target: String(slot), effect: code }));
  return (
    <div className="loader">
      <EffectChoice slot={slot} code={code} choose={setCode} />
      <button type="button" disabled={!chosen || plans.busy} onClick={load}>Load</button>
      {chosen && <p className="note">{chosen.description}</p>}
    </div>
  );
}

interface ControlProps {
  x: EffectParam;
  value: DeskValue | undefined;
  set: (value: number | string) => void;
  disabled: boolean;
}

const isSwitch = (x: EffectParam): boolean => x.type === "int" && x.min === 0 && x.max === 1;

function ChoiceControl({ x, value, set, disabled }: ControlProps) {
  return (
    <select aria-label={x.name} value={String(value ?? "")} disabled={disabled} onChange={(e) => set(e.target.value)}>
      {value === undefined && <option value="">?</option>}
      {(x.choices ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}

function SwitchControl({ x, value, set, disabled }: ControlProps) {
  return <input type="checkbox" aria-label={x.name} checked={value === 1} disabled={disabled} onChange={(e) => set(e.target.checked ? 1 : 0)} />;
}

const shown = (value: DeskValue | undefined): string => (typeof value === "number" ? String(Math.round(value * 1000) / 1000) : (value ?? ""));

// A number is sent when Enter is pressed or the box is left, not on every keystroke.
function NumberControl({ x, value, set, disabled }: ControlProps) {
  const commit = (text: string) => {
    if (text.trim() !== "" && text !== shown(value)) set(text);
  };
  return (
    <input
      key={shown(value)}
      aria-label={x.name}
      defaultValue={shown(value)}
      disabled={disabled}
      inputMode="decimal"
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && commit(e.currentTarget.value)}
    />
  );
}

const controlFor = (x: EffectParam) => (x.type === "choice" ? ChoiceControl : isSwitch(x) ? SwitchControl : NumberControl);

const range = (x: EffectParam): string => (x.type === "choice" || isSwitch(x) ? "" : `${x.min} to ${x.max}${x.unit ? ` ${x.unit}` : ""}`);

function SettingRow(props: ControlProps) {
  const Control = controlFor(props.x);
  return (
    <tr>
      <td>{props.x.label ?? props.x.name}</td>
      <td className="dim mono">{props.x.name}</td>
      <td><Control {...props} /></td>
      <td className="dim">{range(props.x)}</td>
    </tr>
  );
}

function Settings({ desk, slot, effect, plans }: { desk: Desk; slot: number; effect: Effect; plans: Plans }) {
  const values = useSlotValues(desk, slot, effect);
  const set = (x: EffectParam) => (value: number | string) =>
    void plans.run((ctx) => setEffectParam(ctx, { target: String(slot), param: x.name, value }));
  return (
    <table className="settings">
      <thead><tr><th>Setting</th><th>Name</th><th>Value</th><th>Range</th></tr></thead>
      <tbody>
        {settingsOf(effect).map((x) => <SettingRow key={x.name} x={x} value={values[x.name]} set={set(x)} disabled={plans.busy} />)}
      </tbody>
    </table>
  );
}

export function EffectsPanel({ desk, rig, plans }: { desk: Desk; rig: Rig; plans: Plans }) {
  const [slot, setSlot] = useState(1);
  const model = rig.fx.find((f) => f.slot === slot)?.model ?? NO_MODEL;
  const effect = model === NO_MODEL ? null : findEffect(model);
  return (
    <section className="panel effects">
      <header>
        <h1>Effects</h1>
        <SlotChoice rig={rig} slot={slot} choose={setSlot} />
      </header>
      {effect && <p className="note about">{effect.description}</p>}
      {model !== NO_MODEL && !effect && <p className="note">The app doesn't know the settings of {model}.</p>}
      <Loader key={slot} slot={slot} plans={plans} />
      <PlanView plans={plans} />
      {effect && <Settings desk={desk} slot={slot} effect={effect} plans={plans} />}
      <p className="note dim">{FX_SLOTS} slots; reverbs, delays, chorus and pitch effects only load in FX 1-8.</p>
    </section>
  );
}
