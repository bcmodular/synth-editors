// The editor's sections, in the S-1's own order, each in its colour (styles.css).
import type { Tone } from "../core/session";
import { Knobs, ParamKnob, ParamSwitch } from "./controls";
import { ChopGrid, DrawWave, Envelope } from "./drawings";
import { Section } from "./Section";

interface PanelProps {
  tone: Tone;
  backup: Record<string, number> | undefined; // the pattern's values in the backup, for what has no CC
}

function Lfo({ tone }: PanelProps) {
  return (
    <Section title="LFO" className="lfo" extra={<><ParamSwitch tone={tone} k="LFO_SYNC" /><ParamSwitch tone={tone} k="LFO_KEY_TRIG" /></>}>
      <ParamSwitch tone={tone} k="LFO_WAVE_FORM" bare />
      <Knobs tone={tone} keys={["LFO_RATE", "LFO_MOD_DEPTH"]} />
      <ParamSwitch tone={tone} k="LFO_MODE" />
    </Section>
  );
}

function Oscillator({ tone }: PanelProps) {
  return (
    <Section title="OSCILLATOR" className="osc" extra={<ParamSwitch tone={tone} k="VCO_RANGE" />}>
      <div className="split">
        <div className="col">
          <h3>MIX</h3>
          <Knobs tone={tone} keys={["VCO_PWM_LEVEL", "VCO_SAW_LEVEL", "VCO_SUB_LEVEL", "VCO_NOISE_LEVEL"]} />
          <ParamSwitch tone={tone} k="VCO_SUB_TYPE" />
          <ParamSwitch tone={tone} k="NOISE_MODE" />
        </div>
        <div className="col">
          <h3>PITCH · PWM</h3>
          <Knobs tone={tone} keys={["VCO_MOD_DEPTH", "VCO_PULSE_WIDTH", "FINE_TUNE", "VCO_BEND_SENS"]} />
          <ParamSwitch tone={tone} k="VCO_PWM_SOURCE" />
        </div>
      </div>
    </Section>
  );
}

function DrawChop({ tone, backup }: PanelProps) {
  return (
    <Section title="DRAW · CHOP" className="draw" extra={<ParamSwitch tone={tone} k="OSC_DRAW_SW" bare />}>
      <div className="row between"><span className="lbl">DRAW WAVE</span><span className="note">from the backup · edit on the S-1</span></div>
      <DrawWave values={backup} />
      <h3>CHOP GRID</h3>
      <ChopGrid values={backup} />
      <Knobs tone={tone} keys={["OSC_DRAW_MULT", "OSC_CHOP_OVERTONE", "OSC_CHOP_COMB"]} />
    </Section>
  );
}

function Filter({ tone }: PanelProps) {
  return (
    <Section title="FILTER" className="filt">
      <Knobs tone={tone} keys={["VCF_CUTOFF", "VCF_RESONANCE", "VCF_ENV_DEPTH", "VCF_MOD_DEPTH"]} />
      <h3>KEYBOARD · BEND</h3>
      <Knobs tone={tone} keys={["VCF_KEY_FOLLOW", "VCF_BEND_SENS"]} small />
    </Section>
  );
}

function Env({ tone }: PanelProps) {
  return (
    <Section title="ENV" className="env" extra={<ParamSwitch tone={tone} k="VCA_ENV_MODE" />}>
      <Envelope tone={tone} />
      <Knobs tone={tone} keys={["ENV_ATTACK", "ENV_DECAY", "ENV_SUSTAIN", "ENV_RELEASE"]} />
      <ParamSwitch tone={tone} k="ENV_TRG_MODE" />
    </Section>
  );
}

function Voice({ tone }: PanelProps) {
  return (
    <Section title="VOICE" className="voice">
      <ParamSwitch tone={tone} k="ASSIGN_MODE" bare />
      <h3>CHORD VOICES</h3>
      <div className="chordrow">
        {[2, 3, 4].map((n) => (
          <div className="col" key={n}>
            <ParamSwitch tone={tone} k={`CHORD_VOICE${n}_SW`} />
            <ParamKnob tone={tone} k={`CHORD_VOICE${n}_KEY_SHIFT`} small />
          </div>
        ))}
      </div>
      <h3>PORTAMENTO</h3>
      <ParamSwitch tone={tone} k="PORTAMENTO_MODE" />
      <Knobs tone={tone} keys={["PORTAMENTO_TIME"]} />
    </Section>
  );
}

function Effects({ tone }: PanelProps) {
  return (
    <Section title="EFFECTS" className="fx" extra={<ParamSwitch tone={tone} k="CHORUS" />}>
      <h3>DELAY</h3>
      <Knobs tone={tone} keys={["DELAY_LEVEL", "DELAY_TIME"]} />
      <ParamSwitch tone={tone} k="TEMPO_SYNC" />
      <Knobs tone={tone} keys={["DELAY_TEMPO", "DELAY_FEEDBACK", "DELAY_LOW_CUT", "DELAY_HIGH_CUT"]} small />
      <h3>REVERB</h3>
      <Knobs tone={tone} keys={["REVERB_LEVEL", "REVERB_TIME"]} />
      <ParamSwitch tone={tone} k="REVERB_TYPE" bare />
      <Knobs tone={tone} keys={["REVERB_PRE_DELAY", "REVERB_DENSITY", "REVERB_LOW_CUT", "REVERB_HIGH_CUT"]} small />
      <span className="note">B on a dimmed knob: no CC, so it's read from the backup and set on the S-1.</span>
    </Section>
  );
}

export function Panels(p: PanelProps) {
  return (
    <>
      <div className="r1"><Lfo {...p} /><Oscillator {...p} /><DrawChop {...p} /></div>
      <div className="r2"><Filter {...p} /><Env {...p} /><Voice {...p} /><Effects {...p} /></div>
    </>
  );
}
