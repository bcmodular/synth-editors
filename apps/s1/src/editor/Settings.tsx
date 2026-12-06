// Settings: the S-1's MIDI ports and channels. The channels must match the S-1's own (menu CH and PcCh, p. 68), and
// its Tx and Rx Program Change must be on for patterns to follow.
import type { S1Link } from "../link/useS1Link";

const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1);

function PortSelect(p: { label: string; value: string; ports: { name: string }[]; onChange: (v: string) => void }) {
  return (
    <label className="choice">
      <span className="lbl">{p.label}</span>
      <select value={p.value} onChange={(e) => p.onChange(e.target.value)} aria-label={p.label}>
        <option value="">—</option>
        {p.ports.map((o) => <option key={o.name} value={o.name}>{o.name}</option>)}
        {p.value && !p.ports.some((o) => o.name === p.value) && <option value={p.value}>{p.value} (not connected)</option>}
      </select>
    </label>
  );
}

function ChannelSelect(p: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="choice">
      <span className="lbl">{p.label}</span>
      <select value={p.value} onChange={(e) => p.onChange(Number(e.target.value))} aria-label={p.label}>
        {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  );
}

export function Settings({ link, onClose }: { link: S1Link; onClose: () => void }) {
  return (
    <div className="dialog-back" onClick={onClose}>
      <div className="dialog" role="dialog" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <h3>SETTINGS</h3>
        <PortSelect label="FROM THE S-1" value={link.inName} ports={link.inputs.map((p) => ({ name: p.name }))} onChange={link.setInName} />
        <PortSelect label="TO THE S-1" value={link.outName} ports={link.outputs.map((p) => ({ name: p.name }))} onChange={link.setOutName} />
        <ChannelSelect label="SYNTH CHANNEL" value={link.channel} onChange={link.setChannel} />
        <ChannelSelect label="PATTERN CHANNEL" value={link.pcChannel} onChange={link.setPcChannel} />
        <p className="note">On the S-1 (SHIFT + MENU): CH and Pc.Ch as above, and txPc and rxPc (Tx and Rx Program Change) On, so the editor follows its pattern and can choose one.</p>
        <div className="row end"><button className="btn" onClick={onClose}>DONE</button></div>
      </div>
    </div>
  );
}
