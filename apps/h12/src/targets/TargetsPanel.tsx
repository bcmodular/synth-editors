// The target keys, laid out as on the AJAZZ deck (deck/DeckGrid.tsx): the one the H12 is set to is lit; a click
// switches the Launchkey and the pedal to another. Targets without a deck key (the OXI) follow as plain buttons. Under
// them, what the last switch wrote, and the way back to the H12's previous settings.

import { portName } from "../core/ports";
import { MONITOR_PORT, type Target } from "../core/targets";
import { DeckGrid } from "../deck/DeckGrid";
import { DeckStatus } from "../deck/DeckStatus";
import type { Deck } from "../deck/useDeck";
import type { DeckModel } from "../deck/useDeckModel";
import { BackupLine, Result } from "../settings/WriteResult";
import { PedalCc } from "./PedalCc";
import type { Targets } from "./useTargets";

// A target without a deck key: a plain button, lit when the keys play it.
function TargetButton({ target, t }: { target: Target; t: Targets }) {
  const on = t.active?.target.name === target.name;
  return (
    <div className={`target${on ? " on" : ""}`}>
      <button aria-pressed={on} disabled={!t.ready || !!t.busy} onClick={() => t.switchTo(target)}>
        <span className="name">{target.name}</span>
        <span className="where">{portName(target.output)} · ch {target.channel}</span>
      </button>
    </div>
  );
}

function OffDeck({ t, deck }: { t: Targets; deck: DeckModel }) {
  if (deck.offDeck.length === 0) return null;
  return (
    <div className="off-deck">
      <span className="note">Not on the deck:</span>
      {deck.offDeck.map((target) => <TargetButton key={target.name} target={target} t={t} />)}
    </div>
  );
}

function Now({ t }: { t: Targets }) {
  if (t.readProblem) return <p className="bad" role="alert">{t.readProblem}</p>;
  if (!t.ready) return <p className="note">Waiting for the H12…</p>;
  if (t.busy) return <p className="note">{t.busy}…</p>;
  if (t.active) {
    const { target, channel } = t.active;
    const name = target.channels ? `${target.name} on channel ${channel}` : target.name;
    return <p className="note">The keys and the pedal play <strong>{name}</strong>.</p>;
  }
  if (t.off) return <p className="note">The keys and the pedal are <strong>off</strong>: they play no synth.</p>;
  return <p className="note">The H12's settings don't match any target yet.</p>;
}

// Also sends what the keys and the pedal play to the Mac, after the mappers, for the MIDI monitor.
function MonitorSwitch({ t }: { t: Targets }) {
  return (
    <label className="check">
      <input type="checkbox" checked={t.active?.monitor ?? false} disabled={!t.active || !!t.busy}
        onChange={(e) => t.setMonitor(e.target.checked)} />
      {" "}Copy to the Mac ({MONITOR_PORT}), for the MIDI monitor
    </label>
  );
}

// Mappers the app wrote before it knew firmware 4.x needs 5A in word 3: switching target rewrites them.
function InitWarning({ t }: { t: Targets }) {
  if (t.withoutInit.length === 0) return null;
  return (
    <div className="problems" role="alert">
      <p>
        <strong>Don't power off the H12 yet.</strong> {t.withoutInit.join(", ")} lack the init byte 5A, so at
        power-up it would reset every setting to factory defaults. Click a target to rewrite them.
      </p>
    </div>
  );
}

export function TargetsPanel({ t, deck, hardware }: { t: Targets; deck: DeckModel; hardware: Deck }) {
  return (
    <section className="panel targets" aria-busy={!!t.busy}>
      <header>
        <h1>Target</h1>
      </header>
      {[...t.listProblems, ...deck.problems].length > 0 && (
        <ul className="problems" role="alert">{[...t.listProblems, ...deck.problems].map((p) => <li key={p}>{p}</li>)}</ul>
      )}
      <InitWarning t={t} />
      <Now t={t} />
      <DeckGrid m={deck} />
      <DeckStatus d={hardware} />
      <OffDeck t={t} deck={deck} />
      <PedalCc t={t} />
      <MonitorSwitch t={t} />
      <Result outcome={t.outcome} />
      <BackupLine backup={t.backup} restore={t.restore} disabled={!t.ready || !!t.busy}
        what="settings for these inputs and mappers" />
      <p className="note">Close HxMIDI Tools before switching: the H12 should have one writer at a time.</p>
    </section>
  );
}
