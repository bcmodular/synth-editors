// The SAMPLES panel (docs/p6-mockups/1-layout.html): bank letters, six pad cards, the selected pad's waveform and
// export settings, the sample set, and Banks → P-6.

import { useMemo, useState } from "react";
import { BANKS, clampPitch, fitOf, padLabel, PADS_PER_BANK, PITCH_MAX, RATES, type Pad } from "../core/pads";
import { bandPoints, peaksOf } from "../core/peaks";
import { Fader, LedButton, Section, Segmented } from "../ui/controls";
import type { Samples as S } from "./useSamples";

function Wave({ pad, s, width, height, forceMono }: { pad: Pad; s: S; width: number; height: number; forceMono: boolean }) {
  const stored = s.stored(pad.file);
  const points = useMemo(() => (stored ? bandPoints(peaksOf(stored.audio.channels, Math.round(width / 2)), width, height) : ""), [stored, width, height]);
  const fit = fitOf(pad, forceMono);
  const keep = fit.over ? fit.limit / fit.seconds : 1;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none">
      <rect className="well" x=".5" y=".5" width={width - 1} height={height - 1} />
      <line x1="0" x2={width} y1={height / 2} y2={height / 2} className="centre" />
      <polygon points={points} className="band" />
      {keep < 1 && <rect x={width * keep} y="0" width={width * (1 - keep)} height={height} className="over" />}
    </svg>
  );
}

function tagOf(pad: Pad, forceMono: boolean) {
  const mono = pad.mono || forceMono;
  return [mono && pad.channels > 1 ? "MONO" : "", pad.pitch ? `${pad.pitch > 0 ? "+" : ""}${pad.pitch} c` : ""].filter(Boolean).join(" · ");
}

function PadCard(p: { s: S; index: number }) {
  const { s, index } = p;
  const pad = s.set.banks[s.bank]![index];
  const at = { bank: s.bank, pad: index };
  const label = padLabel(at);
  const sel = s.selected === index;
  const forceMono = s.set.forceMono[s.bank]!;
  if (!pad)
    return (
      <div className={`pad empty ${sel ? "sel" : ""}`} onClick={() => s.setSelected(index)} data-testid={`pad-${label}`}>
        <div className="nm"><b>{label}</b><span>empty</span></div>
        <div className="emptyhint note">LOAD puts samples here and in the pads after it</div>
        <div className="acts"><button className="btn" onClick={() => { s.setSelected(index); void s.loadFiles(); }}>LOAD</button></div>
      </div>
    );
  const fit = fitOf(pad, forceMono);
  const playing = s.playing?.bank === s.bank && s.playing.pad === index;
  return (
    <div className={`pad ${sel ? "sel" : ""} ${pad.mono || forceMono ? "mono" : ""}`} onClick={() => s.setSelected(index)} data-testid={`pad-${label}`}>
      <div className="nm"><b>{label} · {pad.name}</b><span>{pad.rate / 1000} kHz</span></div>
      <span className="tag">{tagOf(pad, forceMono) || " "}</span>
      <Wave pad={pad} s={s} width={232} height={58} forceMono={forceMono} />
      <div className="lenbar"><i style={{ width: `${Math.min(100, (fit.seconds / fit.limit) * 100)}%` }} /></div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="note">{fit.seconds.toFixed(2)} s</span>
        {fit.over > 0 && <span className="note warn">{fit.over.toFixed(1)} s over the limit</span>}
      </div>
      <div className="acts">
        <button className="btn" onClick={() => { s.setSelected(index); void s.loadFiles(); }}>LOAD</button>
        <button className={`btn ${playing ? "sel" : ""}`} aria-label={`Play ${label}`} onClick={(e) => { e.stopPropagation(); s.audition(at); }}>{playing ? "■" : "▶"}</button>
        <button className="btn" aria-label={`Eject ${label}`} onClick={(e) => { e.stopPropagation(); s.eject(at); }}>⏏</button>
      </div>
    </div>
  );
}

function PadDetail({ s }: { s: S }) {
  const pad = s.set.banks[s.bank]![s.selected];
  const at = { bank: s.bank, pad: s.selected };
  const label = padLabel(at);
  if (!pad) return <div className="detail note">Pad {label} is empty.</div>;
  const forceMono = s.set.forceMono[s.bank]!;
  const fit = fitOf(pad, forceMono);
  const update = (c: Partial<Pad>) => s.updatePad(at, c);
  const stored = s.stored(pad.file);
  return (
    <div className="detail" data-testid="pad-detail">
      <div className="col">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span><b className="white">{label} · {pad.file}</b>
            <span className="lbl"> &nbsp; file {stored ? `${(stored.audio.rate / 1000).toFixed(1)} kHz` : "?"} {pad.channels > 1 ? "stereo" : "mono"} {pad.seconds.toFixed(2)} s</span></span>
        </div>
        <Wave pad={pad} s={s} width={1000} height={140} forceMono={forceMono} />
      </div>
      <div className="col">
        <h3 style={{ marginTop: 0 }}>PAD {label}</h3>
        <div className="hrow"><span className="lbl w60">RATE</span>
          <Segmented small label="Rate" options={RATES.map((r) => String(r / 1000))} value={RATES.indexOf(pad.rate)} onChange={(i) => update({ rate: RATES[i]! })} /></div>
        <div className="hrow">
          <span className="lbl w60">PITCH</span>
          <button className="btn sm" onClick={() => update({ pitch: clampPitch(pad.pitch - 100) })}>–</button>
          <div className="grow"><Fader label="" labelWidth={0} value={pad.pitch / 100 + 12} max={24} defaultValue={12} signed
            text={`${pad.pitch > 0 ? "+" : ""}${pad.pitch} c`} onChange={(v) => update({ pitch: clampPitch((v - 12) * 100) })} /></div>
          <button className="btn sm" onClick={() => update({ pitch: clampPitch(pad.pitch + 100) })}>+</button>
        </div>
        <div className="hrow"><span className="lbl w60">CHANNELS</span>
          <Segmented small label="Channels" options={["STEREO", "MONO"]} value={pad.mono || pad.channels < 2 ? 1 : 0}
            disabled={forceMono || pad.channels < 2} onChange={(i) => update({ mono: i === 1 })} />
          <span className="lbl" style={{ marginLeft: "auto" }}>limit {fit.limit.toFixed(1)} s</span></div>
        <Fader label="LENGTH" labelWidth={60} value={Math.min(100, Math.round((fit.seconds / fit.limit) * 100))} max={100} defaultValue={0}
          text={`${fit.seconds.toFixed(2)} / ${fit.limit.toFixed(1)} s`} onChange={() => undefined} />
        {fit.over > 0 && <span className="note warn">The P-6 will cut the last {fit.over.toFixed(2)} s. Lower the rate, pitch up, or use mono.</span>}
        <span className="note">Pitch is vari-speed, as on the P-6: up shortens the sample. ±{PITCH_MAX / 100} semitones.</span>
      </div>
    </div>
  );
}

function Transfer({ s, onClose }: { s: S; onClose: () => void }) {
  const [ticked, setTicked] = useState<number[]>(() => s.set.banks.flatMap((b, i) => (b.some(Boolean) ? [i] : [])));
  const [clearEmpty, setClearEmpty] = useState(false);
  const toggle = (i: number) => setTicked((t) => (t.includes(i) ? t.filter((x) => x !== i) : [...t, i].sort()));
  return (
    <div className="transfer" data-testid="transfer">
      <div className="row">
        <span className={`dot ${s.drive ? "" : "amber"}`} />
        {s.drive ? <span>P-6 drive at <b className="white">{s.drive.root}</b></span> : <span className="warn">The P-6 drive isn't mounted: hold SAMPLING while switching the P-6 on.</span>}
      </div>
      <div className="banks">
        {BANKS.split("").map((b, i) => {
          const n = s.set.banks[i]!.filter(Boolean).length;
          return (
            <label key={b} className="bankpick">
              <input type="checkbox" checked={ticked.includes(i)} onChange={() => toggle(i)} aria-label={`Bank ${b}`} />
              <b>{b}</b><span className="note">{n ? `${n} pad${n > 1 ? "s" : ""}` : "empty"}</span>
            </label>
          );
        })}
      </div>
      <LedButton label="ALSO EMPTY THE P-6'S FOLDERS FOR EMPTY PADS" on={clearEmpty} onToggle={() => setClearEmpty((v) => !v)} />
      <div className="row t" style={{ justifyContent: "flex-end" }}>
        <button className="btn" onClick={onClose}>CANCEL</button>
        <button className="btn pri" disabled={!s.drive || !ticked.length} onClick={() => { void s.writeBanks(ticked, clearEmpty); onClose(); }}>
          WRITE {ticked.length} BANK{ticked.length === 1 ? "" : "S"}
        </button>
      </div>
      <span className="note">Each pad is rendered at its rate, pitch and mono and written to IMPORT/BANK_x/PAD_n, replacing what was there.</span>
    </div>
  );
}

export function Samples({ s }: { s: S }) {
  const [transfer, setTransfer] = useState(false);
  const setName = s.setDir ? s.setDir.split(/[\\/]/).pop() : "Unsaved";
  return (
    <Section
      title={`SAMPLES · BANK ${BANKS[s.bank]}`}
      className="samples"
      testId="samples"
      lead={<Segmented label="Bank" options={BANKS.split("")} value={s.bank} onChange={(b) => { s.setBank(b); s.setSelected(0); }} />}
      extra={<>
        <LedButton label="FORCE MONO" on={s.set.forceMono[s.bank]!} onToggle={() => s.toggleForceMono(s.bank)} />
        <button className="btn" onClick={() => s.clearBank(s.bank)}>CLEAR BANK</button>
        <span className="gap" />
        <span className="lbl">SET</span><span className="val" data-testid="sample-set-name">{setName}</span>
        <button className="btn" onClick={s.newSet}>NEW</button>
        <button className="btn" onClick={s.openSet}>OPEN…</button>
        <button className="btn" onClick={s.saveSet}>SAVE</button>
        <button className="btn" onClick={s.saveSetAs}>SAVE AS…</button>
        <span className="gap" />
        <button className={`btn ${transfer ? "sel" : ""}`} onClick={() => setTransfer((v) => !v)}>BANKS → P-6</button>
      </>}
    >
      {transfer && <Transfer s={s} onClose={() => setTransfer(false)} />}
      <div className="pads">
        {Array.from({ length: PADS_PER_BANK }, (_, i) => <PadCard key={i} s={s} index={i} />)}
      </div>
      <PadDetail s={s} />
      {s.status && <span className="note" data-testid="samples-status">{s.status}</span>}
    </Section>
  );
}
