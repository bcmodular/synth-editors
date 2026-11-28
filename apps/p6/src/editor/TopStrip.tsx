// The top strip: the four links (MIDI out and channel, audio in, the P-6's drive), each with its state.

import type { Drive } from "../files";
import type { P6Link } from "../link/useP6Link";
import type { MeterAudio } from "../meter/useMeterAudio";

const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1);

export function TopStrip(p: { link: P6Link; audio: MeterAudio; audioName: string; setAudioName: (n: string) => void; drive: Drive | null }) {
  const { link, audio } = p;
  const st = audio.status;
  return (
    <section className="sec top" data-testid="top">
      <header>
        <h2 className="l">P-6</h2>
        <div className="links">
          <span className="status">
            <span className={`dot ${link.connected ? "" : "off"}`} />MIDI
            <select className="btn sm" aria-label="MIDI output" value={link.outName} onChange={(e) => link.setOutName(e.target.value)}>
              {!link.connected && <option value={link.outName}>{link.outName || "choose…"}</option>}
              {link.outputs.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}
            </select>
            <span className="lbl">CH</span>
            <select className="btn sm" aria-label="Granular channel" value={link.channel} onChange={(e) => link.setChannel(Number(e.target.value))}>
              {CHANNELS.map((c) => <option key={c} value={c}>{c}{c === 4 ? " granular" : c === 15 ? " auto" : ""}</option>)}
            </select>
          </span>
          <span className="status">
            <span className={`dot ${st.kind === "on" ? "" : st.kind === "error" ? "amber" : "off"}`} />AUDIO IN
            <select className="btn sm" aria-label="Audio input" value={p.audioName} onChange={(e) => p.setAudioName(e.target.value)}>
              <option value="">First P-6 input</option>
              {audio.inputs.filter((i) => i.name).map((i) => <option key={i.id} value={i.name}>{i.name}</option>)}
            </select>
            {st.kind === "on" && <span className="lbl">{(st.rate / 1000).toFixed(1)} kHz</span>}
          </span>
          <span className="status" data-testid="drive-status">
            <span className={`dot ${p.drive ? "" : "amber"}`} />DRIVE
            {p.drive ? <b className="white">{p.drive.name}</b> : <><b className="warn">not mounted</b><span className="lbl">hold SAMPLING while switching on</span></>}
          </span>
        </div>
      </header>
    </section>
  );
}
