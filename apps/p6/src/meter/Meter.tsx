// The always-on meter at the right (docs/p6-design.md › Metering): L and R peak bars with hold and clip, and loudness
// (LUFS-S, LUFS-I since the last click), from the P-6's USB audio. Drawn each frame straight into the DOM.

import {
  clearClip, createLoudness, formatDb, formatLufs, integratedLufs, meterFraction, meterStep, pushLoudness, resetIntegrated,
  shortTermLufs, silentMeter, type Loudness, type Meter as M,
} from "@synth-editors/audio";
import { useEffect, useRef } from "react";
import type { MeterAudio } from "./useMeterAudio";

const SCALE = [0, -6, -12, -18, -24, -36, -48];

interface Refs {
  bars: (HTMLElement | null)[];
  holds: (HTMLElement | null)[];
  clip: HTMLElement | null;
  peak: HTMLElement | null;
  short: HTMLElement | null;
  integrated: HTMLElement | null;
}

function paint(r: Refs, meters: M[], loud: Loudness | null) {
  meters.forEach((m, i) => {
    r.bars[i]?.style.setProperty("height", `${meterFraction(m.db) * 100}%`);
    r.holds[i]?.style.setProperty("bottom", `${meterFraction(m.holdDb) * 100}%`);
  });
  r.clip?.classList.toggle("lit", meters.some((m) => m.clipped));
  if (r.peak) r.peak.textContent = formatDb(Math.max(...meters.map((m) => m.maxDb))).replace(" dB", "");
  if (r.short) r.short.textContent = loud ? formatLufs(shortTermLufs(loud)) : "–";
  if (r.integrated) r.integrated.textContent = loud ? formatLufs(integratedLufs(loud)) : "–";
}

export function Meter({ audio }: { audio: MeterAudio }) {
  const refs = useRef<Refs>({ bars: [], holds: [], clip: null, peak: null, short: null, integrated: null });
  const meters = useRef<M[]>([silentMeter(), silentMeter()]);
  const loud = useRef<Loudness | null>(null);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const l = audio.listening.current;
      if (l) {
        const f = l.read();
        if (!loud.current) loud.current = createLoudness(l.sampleRate);
        meters.current = [meterStep(meters.current[0]!, f.left, f.now), meterStep(meters.current[1]!, f.right, f.now)];
        pushLoudness(loud.current, f.left, f.right);
      }
      paint(refs.current, meters.current, loud.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [audio.listening]);

  const r = refs.current;
  const st = audio.status;
  return (
    <aside className="meter" data-testid="meter">
      <span className="mlbl">P-6 OUT</span>
      <div className="mbars">
        <div className="scale">{SCALE.map((d) => <span key={d} style={{ top: `${(-d / 48) * 100}%` }}>{d}</span>)}</div>
        {[0, 1].map((i) => (
          <div className="mbar" key={i} aria-label={i ? "Right" : "Left"}>
            <i ref={(el) => { r.bars[i] = el; }} />
            <b ref={(el) => { r.holds[i] = el; }} />
          </div>
        ))}
      </div>
      <button className="clip" title="Clip: click to clear" ref={(el) => { r.clip = el; }}
        onClick={() => { meters.current = meters.current.map(clearClip); }} />
      <span className="mnum" ref={(el) => { r.peak = el; }}>–</span><span className="mlbl">PEAK dBFS</span>
      <span className="mnum big" ref={(el) => { r.short = el; }}>–</span><span className="mlbl">LUFS-S</span>
      <button className="mnum plain" title="Click to restart" ref={(el) => { r.integrated = el; }}
        onClick={() => loud.current && resetIntegrated(loud.current)}>–</button>
      <span className="mlbl">LUFS-I</span>
      {st.kind === "error" && <span className="note warn mnote">{st.message}</span>}
    </aside>
  );
}
