# P-6 editor — design (draft)

Status: **scope agreed, mockup next** (2026-11-28). Nothing built yet.

A sample manager and granular editor for the Roland AIRA Compact P-6, in `apps/p6`. The sample side takes
[PyP6](https://github.com/j0kerpack/Roland-P6-sample-manager) (Python/Tkinter, MIT) as its inspiration; the granular
side is new, as PyP6 has none. It follows the TB-3, SP-404 and JV-2080 apps' stack and conventions (see
[PLAN.md](../PLAN.md)).

## What it does

Two halves, each reaching the P-6 its own way:

| Half | Link | Direction |
|------|------|-----------|
| **Samples**: 8 banks × 6 pads, edited in the app, written to the P-6 | USB storage (the P-6 in storage mode: hold REC while powering on) | Write `IMPORT/`, read `EXPORT/` |
| **Granular**: every granular, delay and reverb parameter | USB MIDI, the P-6's own port (not the H12) | Send only (CC); the P-6 has no SysEx |
| **Metering**: meter, waveform, spectrum of what the P-6 plays | USB audio, the P-6's own input | Listen only |

### Samples

- **Banks and pads**: an 8 × 6 grid (single-bank and all-banks views). Per pad: load (WAV/MP3), audition, trim,
  normalize, fade in/out, sample rate (44.1 / 22.05 / 14.7 / 11.025 kHz, applied on export), pitch (±1200 cents in
  100s), mono, and a bank-wide Force Mono. The part past the P-6's limit for the pad's rate and channels is shaded
  and warned about. Drag to swap pads, and bank letters to swap banks. Undo/redo.
- **Banks → P-6**: tick banks; each pad is rendered at its rate/pitch/mono and written to `IMPORT/BANK_x/PAD_n/`
  with its `.PRM` sidecar, PHRASE number rewritten for the slot it lands in. Size readout and a warning threshold.
- **P-6 → bank**: reads the P-6's `EXPORT` folder (after its own export procedure) into the active bank. Rate, pitch
  and mono aren't stored on the P-6, so they come back at defaults. `.PRM` sidecars are kept.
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
- **To do**: the value ranges and stepped values (Filter Type, Shape, Start Mode, T.Env Mode, Bus, Sample) aren't
  in our copy of the table; read Roland's page in full and try each on the P-6 before building the panel. Check too
  whether any CCs past 92 or for the pads exist.

Storage layout (from PyP6, to confirm on our P-6): `IMPORT/BANK_A`…`BANK_H/PAD_1`…`PAD_6/`, one WAV and an optional
`.PRM` per pad. Limits per pad: 5.9 s at 44.1 kHz mono, doubling as the rate halves, halving in stereo.

## Thin first version

1. Scaffold `apps/p6` from the JV-2080 app (Electron main, renderer, port picker, e2e harness, fake P-6).
2. Granular: the parameter table in `core/params.ts`, the CC editor, patch library (store / recall / audition).
3. Samples: the bank grid, load / audition / rate / pitch / mono, length warnings, sample sets, Banks → P-6.
4. Metering: the always-on meter from the P-6's USB audio.

Then: the scope view and the live waveform by the granular editor; morph, Launchpad, CC learn; trim / normalize / fade, swaps, undo; P-6 → bank; chop; stretch and BPM;
wavetables.

## Open

- The `.PRM` format: PyP6 reads and rewrites it (PHRASE number, filter, envelopes, level, pan, loop). Port its
  parser from the MIT source and test it against files exported from our P-6.
- Whether the granular editor should also select the granular source pad by CC 88, or leave that to the P-6.
