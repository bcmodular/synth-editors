# P-6 editor — design (stopped)

Status: **stopped** (2026-11-28). A first version of `apps/p6` was built and then deleted the same day, untested on
the hardware, and the P-6 is to be sold. The code is in git history: the last commit with it is `6086f1c`. This
document, the CC map and the mockups are kept for reference.

## Why it stopped

The P-6 has no SysEx, so **nothing can be read back from it**: not its patterns, not the granular settings, not what
is on its sample pads. Every feature had to be one-way (the app holds the truth and overwrites the P-6), so the
app's copy and the P-6 drift apart as soon as anything is changed on the panel, and anything already on the P-6 is
invisible. For the sample side, Koala already covers the workflow without that fuss.

## What was found

On the hardware (macOS, the P-6's own USB-C port):

- It needs a data cable; with a power-only one nothing appears. Then it shows as MIDI out **"P-6 MIDI IN"**, MIDI in
  **"P-6 MIDI OUT"** and a Core Audio device **"P-6"** (2 in / 2 out, 44.1 kHz). Idle, its input reads about −77 dBFS.
- Storage modes are picked by the button held at power-on. **[SAMPLING]**: import mode, a drive "P-6" holding
  `IMPORT/BANK_A`…`BANK_H/PAD_1`…`PAD_6`, all empty. **REC**: restore mode, a drive with only `RESTORE`. PyP6's README
  says to hold Record for import; that is wrong (it's [SAMPLING], as the manual says).
- No CC was ever sent to it, so the 0–127 mappings in the CC map are still guesses.

From the owner's manual:

- Import (pp. 88–89): WAV, linear PCM, 8–32-bit, up to 96 kHz; eject, press [KYBD], wait for "donE". Export
  (pp. 86–87) writes `EXPORT/BANK_x/PAD_n` (WAV + PRM) only for the banks whose buttons are held at power-on: A–D with
  the bank buttons, E–H with [SAMPLING] as well, so all 8 banks take two passes. Pattern backup and restore are
  separate modes (pp. 83–85) and don't include samples.
- Pad limits (p. 151): 5.9 s at 44.1 kHz mono, 11.8 s at 22.05, 17.8 s at 14.7, 23.7 s at 11.025; half in stereo.
- Pads are notes 48–95 (C3–B6) on the Sampler MIDI channel, A1 to H6. Note off isn't received.

From PyP6's source (v4.2.3):

- A pad's settings travel in a `.PRM` beside its WAV: 62 lines of `KEY\t= <int>` (gate, loop, reverse, start, size,
  loop size, tune, filter, both envelopes, level, pan, output, sends, mono/poly, chop, mute group). `PHRASE` = bank ×
  6 + pad (A1 = 0). Start, size and loop size are in frames, so a PRM no longer fits once the rate or pitch changes.
  The defaults PyP6 writes are observed from device exports, not documented. This is the only way to set chop, start,
  size, loop and mute group from outside the P-6.
- It always writes 16-bit, and warns above 10 MB per upload (its notes say the P-6 only takes so much at once; a full
  pad is about 520 KB at any rate, so about three full banks).
- Wavetables need a PRM with GATE and LOOP on and SIZE = one waveform; START 0–254 then picks a waveform (255 is past
  the end).

Ideas tried on paper and dropped:

- **P-6 → bank** (reading the export folder back): dropped with the one-way decision.
- **Probing pads** by playing each pad's note and listening on the USB audio, to find which pads hold samples: a pad
  in gate mode with loop on may never stop (no note off), muted or silent pads read as empty, and what comes back is
  the processed sound at 44.1 kHz, not the file or its rate.

Still unknown: the CC mappings ([p6-hardware-test.md](p6-hardware-test.md) is the script for checking them by ear),
whether a bank written by an app imports, what the P-6 does with a WAV that arrives without a PRM, and what the
granular Sample CC's values 7 and 8 in each bank are.

## The design as it was

- Mockups: [p6-mockups/1-layout.html](p6-mockups/1-layout.html) (the main window) and
  [p6-mockups/2-dialogs.html](p6-mockups/2-dialogs.html) (pad editor, chop builder, wavetable builder, waveform
  drawer, Banks → P-6, all banks).
- CC reference, with every parameter's range: [p6-cc-map.md](p6-cc-map.md). It is the source of truth for the
  parameter table.

A sample manager and granular editor for the Roland AIRA Compact P-6, in `apps/p6`. The sample side takes
[PyP6](https://github.com/j0kerpack/Roland-P6-sample-manager) (Python/Tkinter, MIT) as its inspiration; the granular
side is new, as PyP6 has none. It follows the TB-3, SP-404 and JV-2080 apps' stack and conventions (see
[PLAN.md](../PLAN.md)).

## What it does

Two halves, each reaching the P-6 its own way. **Everything goes one way, app → P-6** (decided 2026-11-28): the app
holds the granular patch and the sample banks, sends the patch over MIDI whenever the P-6 appears (at launch, on
reconnecting, on changing the port or channel) and writes banks through import mode. Nothing is read back from the
P-6: not its patterns, not its samples, not edits made on its panel. Anything changed on the P-6 alone is overwritten
the next time the app sends. (The P-6's own pattern backup and sample export are still the way to keep what's on it.)

| Half | Link | Direction |
|------|------|-----------|
| **Samples**: 8 banks × 6 pads, edited in the app, written to the P-6 | USB storage (the P-6 in storage mode: hold SAMPLING while powering on) | Write `IMPORT/` only |
| **Granular**: every granular, delay and reverb parameter | USB MIDI, the P-6's own port (not the H12) | Send only (CC); the P-6 has no SysEx |
| **Metering**: meter, waveform, spectrum of what the P-6 plays | USB audio, the P-6's own input | Listen only |

### Samples

- **Banks and pads**: an 8 × 6 grid (single-bank and all-banks views). Per pad: load (WAV/MP3), audition, trim,
  normalize, fade in/out, sample rate (44.1 / 22.05 / 14.7 / 11.025 kHz, applied on export), pitch (±1200 cents in
  100s), mono, and a bank-wide Force Mono. The part past the P-6's limit for the pad's rate and channels is shaded
  and warned about. Drag to swap pads, and bank letters to swap banks. Undo/redo.
- **Banks → P-6**: tick banks; each pad is rendered at its rate/pitch/mono and written to `IMPORT/BANK_x/PAD_n/`
  with its `.PRM` sidecar, PHRASE number rewritten for the slot it lands in. Size readout and a warning threshold.
- ~~P-6 → bank~~: dropped with the one-way decision. A sample exported from the P-6 can still be loaded onto a pad
  like any other WAV.
- **Sample sets**: a folder per set (`set.json` plus the WAVs and `.PRM`s), with native open/save dialogs, a recent
  list, and per-bank save/load (load one bank into the current bank).
- **Chop builder**: several files, regions or detected hits → one WAV of 1–64 equal slices for the P-6's Chop. Rate,
  stereo/mono, normalize off / per slice / whole file. What exceeds the per-slice time is shaded.
- **Time-stretch + BPM**: change length or tempo without moving pitch. Tempo detection (octave-aware); methods
  "move pieces" (cut at hits, shorten only), "stretch spectrum" (phase vocoder, both ways) and auto; Fit; keep
  length while pitching.
- **Wavetable builder**: 255 single-cycle waves in one pad so START (SIZE 1) scans a wavetable. Register, root,
  "plays up to" (band-limiting), Simple / Advanced family selection, init `.PRM` patches, a waveform drawer (A → B
  morph) and single-cycle / whole-wavetable import (Chain, Pairs, Multi). PyP6's built-in families are ported, with
  its MIT notice kept beside them.

### Granular

- **Full CC editor**: every granular parameter, grouped as on the panel: Grain (Grains, Size, Shape, Spread,
  Timing Jitter, Level Jitter, Reverse Probability, Time Key Follow), Head (Position, Speed, Start Mode), Pitch
  (Coarse, Fine, Detune), Filter (Type, Cutoff, Resonance, Env Depth, Key Follow, Velocity Sens), T.Env (Mode, A, D,
  S, R, Time Key Follow, Amp Switch), Lo-Fi (switch, amount), Output (Level, Pan, Auto Pan, Bus, Delay and Reverb
  sends, Sample), and the shared Delay / Reverb (time, level).
- **Patch library**: granular patches as JSON. The P-6 can't report its state, so the app's copy is the reference;
  recalling a patch sends every CC (paced).
- **Morph + audition**, as in the SP-404 and TB-3: blend the live values towards a stored patch; hold a patch to
  hear it, let go to restore. Switch-type values snap at halfway.
- **Launchpad and CC learn**: patch slots on the Launchpad Pro (`packages/launchpad`), knobs via
  `packages/cc-learn`. Learned knobs echo to the P-6 as CCs.

### Metering

The SP-404's scopes ([sp404-design.md › Scopes](sp404-design.md#scopes)) and the TB-3's LIVE view
([tb3-live-waveform-design.md](tb3-live-waveform-design.md)), built from the same `packages/audio` code:

- **Meter, always on**: L and R peak bars (−48 to 0 dBFS, instant rise, 24 dB/s fall, 1.5 s hold, amber above −6),
  a latching clip light with the highest peak, and loudness (LUFS-S, with LUFS-I since the last click).
- **Scope view**: spectrum or spectrogram over L and R waveform lanes, stereo correlation, HOLD. Span 4 s or 1, 2,
  4 bars from the MIDI clock's tempo (the clock input chosen as in the SP-404).
- **Next to the granular editor**: a compact live waveform, so a change to Grains, Size, Spread or the jitters shows
  as it's heard, as the TB-3's LIVE does beside VCO MIX.
- **AUDIO IN** in Settings, remembered by name, defaulting to the first input whose name contains "P-6". Opened at
  launch; with no input or no permission, the meter says why and the rest of the app works.
- **To check on the Mac**: how the P-6 shows up in Core Audio (channel count, rate) and where its USB input is
  taken from (master out, before or after VOLUME, with or without the delay and reverb). The meter's meaning, and
  what the user guide says about it, follow from that. The Mac → P-6 return isn't used.

## Decisions

| Topic | Decision |
|---|---|
| Where | `apps/p6`; same stack (TS + React + Vite, Electron, Web MIDI) |
| Build order | Both halves together, thin first (below), then deepened |
| Look | The TB-3's. One HTML mockup (`docs/p6-mockups/1-layout.html`) agreed before any code |
| MIDI | The P-6's own USB MIDI port, chosen in a port picker. Granular CCs on the granular channel (default 4; received there since firmware 1.02) |
| Storage | The P-6 mounts as a drive called P-6. The Electron main process finds it under `/Volumes` and does the file IO; the renderer never touches the disk directly |
| Audio | Decoding (WAV, MP3 via Chromium), resampling, stretch, hit and tempo detection in TypeScript in `src/core/`, pure and unit-tested. No ffmpeg |
| Sample sets | Folder per set (above) |
| Waveforms | PyP6's families, ported to a JSON/binary format of ours, MIT notice kept |
| Metering | `packages/audio`, as the SP-404's scopes; the P-6's USB audio input |
| Tests | Vitest for `core/`; Playwright against a fake P-6 (a fake MIDI port that records CCs, a temp folder standing in for the drive, and Chromium's fake audio input for the meter) |

## Protocol summary

From Roland's [MIDI implementation chart](https://static.roland.com/manuals/p-6/en-US/144771723145436939.html)
(1.02, 2024-08-29) and its [control change page](https://static.roland.com/manuals/p-6/en-US/144786699145437451.html):

- Channels: granular 4, sample pads 11, auto 15, program change 16. Granular CCs are received on the granular or
  auto channel.
- Note on (no note off) on the granular and pad channels; pads are notes 48–95. Program change 0–63. Clock, start,
  stop (continue acts as start). **No SysEx.**
- Granular CCs: 3 Reverse Prob, 7 Level, 9 Auto Pan, 10 Pan, 12 Filter Type, 13 Detune, 14 Level Jitter, 15 Grain
  Shape, 16 Grain Time KF, 17 Lo-Fi, 18 Fine Tune, 19 Head Position, 20 Head Speed, 21 Grains, 23 Grain Size,
  24 Filter Env Depth, 25 Spread, 26 Cutoff KF, 28 Amp Switch, 29 T.Env Mode, 30 T.Env Sustain, 68 Timing Jitter,
  71 Resonance, 72 T.Env Release, 73 T.Env Attack, 74 Cutoff, 75 T.Env Decay, 76 Coarse Tune, 77 T.Env Time KF,
  78 Filter Velo Sens, 79 Start Mode, 84 Output Bus, 85 Send Delay, 86 Send Reverb, 87 Lo-Fi Switch, 88 Sample.
- Delay / reverb CCs: 89 Reverb Time, 90 Delay Time, 91 Reverb Level, 92 Delay Level.
- Ranges and stepped values are in [p6-cc-map.md](p6-cc-map.md). The manual doesn't say how 0–127 maps onto
  them (Grains 0.5–8.0, Head Speed −4…+4, Grain Shape OFF/1–100, the 0–255 parameters), so each is tried on the P-6
  before the table is final. The table is complete: nothing past CC 92, and no CCs for the pads.

Storage layout (owner's manual pp. 86–89, and seen on our P-6): `IMPORT/BANK_A`…`BANK_H/PAD_1`…`PAD_6/`, one WAV
(linear PCM, 8–32-bit, up to 96 kHz) and an optional `.PRM` per pad. Import mode: hold [SAMPLING] at power-on; the
folders are empty, ready to fill; eject, press [KYBD], wait for "donE". Export mode writes the same layout under
`EXPORT/`, but only for the banks whose buttons are held at power-on: [A/E]–[D/H] for A–D, with [SAMPLING] as well
for E–H, so all 8 banks take two passes. Limits per pad (p. 151): 5.9 s at 44.1 kHz mono, 11.8 s at 22.05, 17.8 s at
14.7, 23.7 s at 11.025, half in stereo.

## Thin first version (built 2026-11-28)

1. Scaffold `apps/p6` from the JV-2080 app (Electron main, renderer, port picker, e2e harness, fake P-6). Done.
2. Granular: the parameter table in `core/params.ts`, the CC editor, slots (store / recall / delete / audition), set
   files (`.p6set`), morph, and the cloud, shape, envelope and filter pictures. Done.
3. Samples: the bank grid, load / audition / rate / pitch / mono, length warnings, Force Mono, sample sets, Banks →
   P-6. Done.
4. Metering: the always-on meter from the P-6's USB audio. Done.

Notes from building it:

- Signed parameters (Head Speed, Coarse, Fine, Pan) have their zero at CC 64, each half spread over its side.
- Pads are rendered with a windowed-sinc resampler (`core/render.ts`) and written as 16-bit PCM WAVs. No `.PRM` is
  written, so the P-6 keeps its own pad settings (or defaults) for imported samples.
- The granular Sample menu lists A-1 … H-8 as the manual does (the 7 and 8 question below still stands).

Still to do, roughly in order: check on the real P-6 (the CC mappings: docs/p6-hardware-test.md; that a written
bank imports); the scope view and the live waveform by the cloud; Launchpad slots and CC learn; trim /
normalize / fade, pad and bank swaps, the all-banks view, undo; writing `.PRM` pad settings (optional); chop; stretch and
BPM; wavetables.

## Mockup notes

The main window (`1-layout.html`, 1952 px wide, zoomed to fit like the other apps):

- **Left**: the granular side's PATCH (the app's copy, SEND ALL, INIT), the 16-slot SET (also the Launchpad's top
  two rows), MORPH (target slot, amount; marked experimental) and the LIBRARY tree, as in the JV-2080.
- **Top strip**: status of the four links (MIDI, AUDIO IN, DRIVE, CLOCK), with the drive saying how to mount it;
  UNDO, REDO, CC learn, SETTINGS.
- **SAMPLES**: bank letters, ALL BANKS, FORCE MONO, the sample set (OPEN, SAVE) and BANKS → P-6 (the mockup's
  P-6 → BANK is dropped). Six
  pad cards (name, rate, a tag for mono / chop / wavetable, waveform, length bar with the overflow in amber, LOAD ▶ ⏏
  CHOP SYNTH). Under them the selected pad's waveform with trim markers and fades, and its rate, pitch, channels
  and length.
- **GRANULAR**: the granular sample (CC 88), LO-FI and its amount, KEYS. A **CLOUD** view draws the sample with the
  head, its direction and speed, the spread zone and the grains (reversed ones in orange); head, spread and size
  can be dragged. DRAWN / LIVE swaps it for the live waveform from the USB audio, as the TB-3's VCO MIX. Then GRAIN
  (with a picture of the grain shape and COLD / HOT), HEAD · PITCH, T.ENV (ADSR / ADR / CYCLIC, AMP switch, a drawn
  envelope), FILTER (type, a drawn response), MIXER (level, jitter, pan, sends, auto pan, bus) and DELAY · REVERB.
- **Right**: the always-on meter (peak, clip, LUFS-S and LUFS-I) and SCOPE.
- A dashed amber outline marks a control learning a CC (SPREAD, in the mockup).

## Open

- The granular Sample values run A-1 … h-8, eight per bank, while PyP6 has six pads per bank. Find out what slots 7
  and 8 are (or whether the manual's range is loose) before the sample picker is drawn for real.

- The `.PRM` format, only if the app is to set pad settings (filter, envelopes, level, pan, loop) on import: PyP6
  reads and rewrites it. Port its writer from the MIT source and check it against files exported from our P-6.
- Whether the granular editor should also select the granular source pad by CC 88, or leave that to the P-6.
