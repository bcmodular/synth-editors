// The GRANULAR panel (docs/p6-mockups/1-layout.html): every granular parameter, grouped as on the P-6, with a drawn
// picture of the grain cloud, the grain shape, the envelope and the filter.

import { ccOfOption, display, optionOf, paramById, paramsIn, type Param, type Section as Sec } from "../core/params";
import type { Patch } from "../core/patch";
import { Fader, Section, Segmented } from "../ui/controls";
import { Cloud, EnvGraph, FilterGraph, ShapeGraph } from "./GranularViews";
import type { Granular as G } from "./useGranular";

export function ParamControl(p: { param: Param; value: number; onChange: (v: number) => void; labelWidth?: number }) {
  const { param } = p;
  if (param.kind === "choice")
    return (
      <div className="hrow" data-param={param.id}>
        <span className="lbl" style={{ width: p.labelWidth ?? 66 }}>{param.label}</span>
        <Segmented small label={param.label} options={param.options} value={optionOf(param, p.value)} onChange={(i) => p.onChange(ccOfOption(param, i))} />
      </div>
    );
  return (
    <Fader
      id={param.id}
      label={param.label}
      value={p.value}
      max={127}
      text={display(param, p.value)}
      onChange={p.onChange}
      defaultValue={param.default}
      signed={param.signed}
      labelWidth={p.labelWidth}
      title={`CC ${param.cc}`}
    />
  );
}

interface Props {
  g: G;
}

function Params(p: { patch: Patch; set: (id: string, v: number) => void; section: Sec; skip?: string[]; labelWidth?: number; grid?: boolean }) {
  const list = paramsIn(p.section).filter((x) => !p.skip?.includes(x.id));
  return (
    <div className={p.grid ? "grid2" : "col"}>
      {list.map((x) => <ParamControl key={x.id} param={x} value={p.patch[x.id]!} onChange={(v) => p.set(x.id, v)} labelWidth={p.labelWidth} />)}
    </div>
  );
}

function Choice(p: { id: string; patch: Patch; set: (id: string, v: number) => void }) {
  const param = paramById(p.id);
  if (param.kind !== "choice") return null;
  return <Segmented small label={param.label} options={param.options} value={optionOf(param, p.patch[p.id]!)} onChange={(i) => p.set(p.id, ccOfOption(param, i))} />;
}

export function Granular({ g }: Props) {
  const { patch } = g.state;
  const set = g.setParam;
  const sample = paramById("sample");
  const lofiOn = optionOf(paramById("lofiSwitch") as Extract<Param, { kind: "choice" }>, patch.lofiSwitch!) === 1;
  return (
    <Section
      title="GRANULAR"
      className="gran"
      testId="granular"
      lead={<><span className="lbl">SAMPLE</span><ParamSelect param={sample} value={patch.sample!} onChange={(v) => set("sample", v)} /></>}
      extra={<>
        <button className={`btn ${lofiOn ? "on" : ""}`} onClick={() => set("lofiSwitch", lofiOn ? 0 : 127)}><span className="l" />LO-FI</button>
        <div style={{ width: 150 }}><ParamControl param={paramById("lofi")} value={patch.lofi!} onChange={(v) => set("lofi", v)} labelWidth={52} /></div>
      </>}
    >
      <div className="gtop">
        <Section title="CLOUD" className="grain">
          <Cloud patch={patch} />
        </Section>
        <Section title="GRAIN" className="grain" extra={<Choice id="startMode" patch={patch} set={set} />}>
          <Params patch={patch} set={set} section="grain" skip={["startMode"]} />
          <ShapeGraph value={patch.grainShape!} />
        </Section>
        <Section title="HEAD · PITCH" className="head">
          <Params patch={patch} set={set} section="head" />
          <h3>PITCH</h3>
          <Params patch={patch} set={set} section="pitch" />
        </Section>
      </div>
      <div className="gbot">
        <Section title="T.ENV" className="env" lead={<Choice id="ampSwitch" patch={patch} set={set} />} extra={<Choice id="envMode" patch={patch} set={set} />}>
          <EnvGraph patch={patch} />
          <Params patch={patch} set={set} section="env" skip={["envMode", "ampSwitch"]} grid labelWidth={56} />
        </Section>
        <Section title="FILTER" className="filt">
          <Choice id="filterType" patch={patch} set={set} />
          <FilterGraph patch={patch} />
          <Params patch={patch} set={set} section="filter" skip={["filterType"]} grid labelWidth={64} />
        </Section>
        <Section title="MIXER" className="mix">
          <Params patch={patch} set={set} section="mixer" />
        </Section>
        <Section title="DELAY · REVERB" className="dr">
          <Params patch={patch} set={set} section="fx" />
          <span className="note">Shared with the pads. Sync, feedback, type and cuts have no CC: set them on the P-6.</span>
        </Section>
      </div>
    </Section>
  );
}

function ParamSelect(p: { param: Param; value: number; onChange: (v: number) => void }) {
  const { param } = p;
  if (param.kind !== "choice") return null;
  return (
    <select className="btn" aria-label={param.label} value={optionOf(param, p.value)} onChange={(e) => p.onChange(ccOfOption(param, Number(e.target.value)))}>
      {param.options.map((o, i) => <option key={o} value={i}>{o}</option>)}
    </select>
  );
}
