# P-6 — granular CC map

The parameter table for the P-6 editor (stopped; see [p6-design.md](p6-design.md)). Taken on 2026-11-28 from
Roland's P-6 owner's manual (web
version, 2024): [Control change message](https://static.roland.com/manuals/p-6/en-US/144786699145437451.html) for
the CC numbers, and the SAMPLE EDIT [VOICE](https://static.roland.com/manuals/p-6/en-US/124729099126665227.html),
[MIXER](https://static.roland.com/manuals/p-6/en-US/137266315138915083.html),
[FILTER](https://static.roland.com/manuals/p-6/en-US/137189259138914571.html) and
[DELAY/REVERB](https://static.roland.com/manuals/p-6/en-US/137307659138915595.html) pages for the ranges.

## Channels and messages

- Granular CCs are received on the **Granular MIDI channel** (default 4; firmware 1.02 and later) or the **Auto
  channel** (default 15). Sample pads are on 11, program change on 16.
- No SysEx, so nothing can be read back. Note on (no note off) on the granular and pad channels.
- The manual gives each parameter's own range but **not how 0–127 maps onto it**. For a 0–255 parameter it's
  presumably value × 2; for stepped ones, equal bands. Each one has to be checked on the P-6 (the display shows the
  value as the CC arrives) before the table is final. Columns marked "?" are guesses until then.

## Granular (all CCs on the granular or auto channel)

| CC | Parameter | Panel | P-6 range | Notes |
|---:|---|---|---|---|
| 88 | Sample | VOICE | A-1 … h-8 | The sample on the [GRANULAR] pad; stereo samples use L only. 64 values, so 8 per bank? (PyP6 has 6 pads per bank: to check) |
| 76 | Coarse Tune | VOICE | −24 … +24 semitones | [PITCH] |
| 18 | Fine Tune | VOICE | −100 … +100 cents | |
| 13 | Detune | VOICE | 0 … 100 | Random pitch per grain |
| 19 | Head Position | VOICE | 0.000 … sample end (s) | [START]. Scaled to the sample's length |
| 20 | Head Speed | VOICE | −4.00 … +4.00 | Negative plays backwards |
| 25 | Spread | VOICE | 0 … 100 | [CTRL1] |
| 21 | Grains | VOICE | 0.5 … 8.0 | [CTRL2]. Density |
| 15 | Grain Shape | VOICE | OFF, 1 … 49, 50, 51 … 100 | [CTRL3]. OFF square; 1–49 fade out; 50 half and half; 51–100 fade in |
| 23 | Grain Size | VOICE | 0.000 … (s) | [END]. Also moved by tune and Grain Time KF |
| 3 | Grain Reverse Probability | VOICE | 0 … 100 | |
| 68 | Grain Timing Jitter | VOICE | 0 … 100 | |
| 16 | Grain Time Key Follow | VOICE | 0 … 255 | |
| 79 | Start Mode | VOICE | Cold, Hot | Cold: grains build up; Hot: all at once |
| 29 | T.Env Mode | VOICE | ADSR, ADR, Cyclic | |
| 73 | T.Env Attack | VOICE | 0 … 255 (0–10 s) | |
| 75 | T.Env Decay | VOICE | 0 … 255 (0–10 s) | |
| 30 | T.Env Sustain | VOICE | 0 … 255 | |
| 72 | T.Env Release | VOICE | 0 … 255 (0–10 s) | |
| 77 | T.Env Time Key Follow | VOICE | 0 … 255 | |
| 28 | Amp Switch | VOICE | Off, On | On: the T.Env shapes the volume |
| 12 | Filter Type | FILTER | OFF, LPF, BPF, HPF, PKG | PKG = peaking |
| 74 | Filter Cutoff | FILTER | 0 … 255 | |
| 71 | Filter Resonance | FILTER | 0 … 255 | |
| 26 | Filter Cutoff Key Follow | FILTER | 0 … 255 | |
| 78 | Filter Velocity Sens | FILTER | 0 … 255 | |
| 24 | Filter Envelope Depth | FILTER | 0 … 255 | Uses the T.Env |
| 7 | Level | MIXER | 0 … 127 | 100 = 0 dB, 127 = +12 dB |
| 14 | Level Jitter | MIXER | 0 … 100 | Per grain |
| 9 | Auto Pan | MIXER | OFF, Alternate, Swing, Random | |
| 10 | Pan | MIXER | L64 … C … R63 | Only when Auto Pan is OFF |
| 84 | Output Bus Select | MIXER | BUS A, BUS B, EFFECT | |
| 85 | Send Delay | MIXER | 0 … 255 | |
| 86 | Send Reverb | MIXER | 0 … 255 | |
| 87 | Lo-Fi Switch | — | Off, On | |
| 17 | Lo-Fi intensity | — | ? | The manual gives no range |

## Delay and reverb (shared)

| CC | Parameter | P-6 range | Notes |
|---:|---|---|---|
| 90 | Delay Time | 1 … 740 ms, or a note value when Delay Sync is on (1/128 … 1/4, with triplets and dotted) | |
| 92 | Delay Level | 0 … 255 | |
| 89 | Reverb Time | 0 … 255 | |
| 91 | Reverb Level | 0 … 255 | |

The other delay and reverb settings (sync, feedback, feedback mode, cuts, type, pre-delay, density) have no CC.
Whether these CCs act on the pattern's or the system's delay/reverb depends on the P-6's Global Delay/Reverb SW.

## Not reachable by MIDI

The per-sample settings (Chop, Start Position, Size, Loop Size, Mute Group), the delay and reverb settings above,
pattern settings and the sample memory. Samples only get onto the P-6 through storage mode.
