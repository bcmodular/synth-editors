// Playback (docs/wing-spec.md, "Recording"): each channel whose recording comes back from the DAW as its alternate
// input, with a switch between the live input and the recording, and both for all of them at once. A switch is the
// user's say-so, so it's applied without an Apply step (fromButton); it is still read back and undoable.

import { recorded, setPlayback, type Recorded } from "../core/playbackPlanner";
import type { Rig } from "../core/rig";
import { fromButton } from "../plans/fromButton";
import type { Plans } from "../plans/useOperator";

function Row({ r, disabled, set }: { r: Recorded; disabled: boolean; set: (playback: boolean) => void }) {
  return (
    <li className={r.playing ? "playing" : ""}>
      <label>
        <input type="checkbox" checked={r.playing} disabled={disabled} onChange={(e) => set(e.target.checked)} aria-label={`${r.source.name} plays its recording`} />{" "}
        {r.source.name} <span className="dim">({r.from}: {r.playing ? "playing the recording" : "live"})</span>
      </label>
    </li>
  );
}

// `rig` isn't read: it changes when the desk does, which draws the switches again.
export function PlaybackPanel({ plans, connected }: { rig: Rig; plans: Plans; connected: boolean }) {
  const tracks = connected ? recorded(plans.context().get) : [];
  const disabled = !connected || plans.busy;
  const flip = (source: string | null, playback: boolean) => void plans.run(fromButton((ctx) => setPlayback(ctx, { source, playback })));
  return (
    <section className="panel playback">
      <header>
        <h1>Playback</h1>
      </header>
      {tracks.length ? (
        <>
          <ul className="tracks">{tracks.map((r) => <Row key={r.source.name} r={r} disabled={disabled} set={(on) => flip(r.source.name, on)} />)}</ul>
          <div className="buttons">
            <button type="button" disabled={disabled || tracks.every((r) => r.playing)} onClick={() => flip(null, true)}>All to playback</button>
            <button type="button" disabled={disabled || !tracks.some((r) => r.playing)} onClick={() => flip(null, false)}>All live</button>
            <span className="dim">A channel on playback hears the DAW's track, not its synth.</span>
          </div>
        </>
      ) : (
        <p className="note">No channel has a recording coming back yet: the Setup tab's Recording area sets them from the rig file.</p>
      )}
    </section>
  );
}
