// The left column: the granular PATCH, the 16-slot SET with its file, and MORPH (docs/p6-mockups/1-layout.html).

import { useState } from "react";
import { SLOTS } from "../core/patchSet";
import { Fader, LedButton, Section } from "../ui/controls";
import type { Granular } from "./useGranular";

function slotClass(g: Granular, i: number) {
  const { slots, morph } = g.state;
  if (morph?.target === i) return "slot target";
  if (g.activeSlot === i) return "slot active";
  return slots[i] ? "slot filled" : "slot";
}

function Slots({ g }: { g: Granular }) {
  const audition = g.state.mode === "audition";
  return (
    <div className="slots" data-testid="slots">
      {Array.from({ length: SLOTS }, (_, i) => (
        <button
          key={i}
          className={slotClass(g, i)}
          title={g.state.slots[i]?.name ?? "Empty: click to store"}
          aria-label={`Slot ${i + 1}${g.state.slots[i] ? `: ${g.state.slots[i]!.name}` : ""}`}
          onClick={() => !audition && g.clickSlot(i)}
          onPointerDown={() => audition && g.audition(i, true)}
          onPointerUp={() => audition && g.audition(i, false)}
          onPointerLeave={() => audition && g.audition(i, false)}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );
}

export function PatchPanel({ g }: { g: Granular }) {
  const { state } = g;
  const active = g.activeSlot >= 0 ? state.slots[g.activeSlot] : null;
  const [amount, setAmount] = useState(0);
  const morph = state.morph;
  return (
    <aside className="side">
      <Section title="PATCH" className="lib">
        <div className="row" style={{ alignItems: "baseline" }}>
          {active ? (
            <input key={g.activeSlot} className="big name" data-testid="patch-name" defaultValue={active.name} aria-label="Slot name"
              onBlur={(e) => g.renameSlot(g.activeSlot, e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
          ) : <span className="big" data-testid="patch-name">Edited</span>}
          {active && <span className="lbl">SLOT {g.activeSlot + 1}</span>}
        </div>
        <span className="note">The P-6 can't report its settings, so this is the app's copy. SEND ALL puts it on the P-6.</span>
        <div className="row t">
          <button className="btn c grow" onClick={g.sendAll}>SEND ALL</button>
          <button className="btn c grow" onClick={g.init}>INIT</button>
        </div>
      </Section>
      <Section
        title="SET"
        className="lib"
        extra={<>
          <button className={`btn ${state.mode === "del" ? "sel danger" : ""}`} onClick={() => g.setMode("del")} disabled={!!morph}>DEL</button>
          <button className={`btn ${state.mode === "audition" ? "sel" : ""}`} onClick={() => g.setMode("audition")} disabled={!!morph}>AUDITION</button>
        </>}
      >
        <Slots g={g} />
        <div className="row t" style={{ marginTop: 4 }}>
          <span className="lbl">FILE</span>
          <span className="val grow" data-testid="set-name">{state.setName}</span>
          <button className="btn sm" onClick={g.newSet}>NEW</button>
          <button className="btn sm" onClick={g.openSet}>OPEN…</button>
          <button className="btn sm" onClick={g.saveSet}>SAVE</button>
          <button className="btn sm" onClick={g.saveSetAs}>SAVE AS…</button>
        </div>
        <span className="note">Empty slot: store. Stored: recall. Rename the recalled slot in PATCH.</span>
        {g.status && <span className="note" data-testid="granular-status">{g.status}</span>}
      </Section>
      <Section
        title="MORPH"
        className="morph"
        lead={<span className="note warn">EXPERIMENTAL</span>}
        extra={<LedButton label="ON" on={!!morph} onToggle={() => { setAmount(0); g.toggleMorph(); }} />}
      >
        <div className="row">
          <span className="lbl" style={{ width: 56 }}>TARGET</span>
          <span className="val warn">{morph?.target != null ? `SLOT ${morph.target + 1} · ${state.slots[morph.target]?.name}` : morph ? "click a stored slot" : "—"}</span>
        </div>
        <Fader label="AMOUNT" labelWidth={56} value={amount} max={100} defaultValue={0} text={`${amount}%`}
          onChange={(v) => { setAmount(v); g.setMorphAmount(v / 100); }} />
        <span className="note">Blends the live values towards the target; switches snap at 50%. Store and recall wait while it's on.</span>
      </Section>
    </aside>
  );
}
