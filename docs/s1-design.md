# S-1 editor — design (draft)

Status: **steps 1 and 2 of the build order are built** (read, 2026-12-05; edit, 2026-12-06), with the pattern grid
choosing patterns by program change and a packaged build (`npm run package:s1`). None of it has been tried on the
S-1 yet. Steps 3 to 6 (Launchpad and CC learn, LIVE audio, restore, the sequence view) are not built; the mockup's
audio meter and sequence strip are therefore not in the app. Sources: Roland's S-1 owner's manual (v1.02, the MIDI
implementation chart on pp. 73–74, knob assignments p. 70, backup and restore p. 63, menus pp. 67–69), and
[S1Utility](https://github.com/denzlobin/S1Utility) (C#/Avalonia, **GPL-3.0**), whose `docs/PRM_FORMAT.md` documents the
`.PRM` backup format from hardware tests. S1Utility is a reference for facts only: no code is copied or ported from
it, and every encoding we take from it is checked again on our S-1 before the parameter table is final.

Mockup: [s1-mockups/1-layout.html](s1-mockups/1-layout.html) (the main window).

## What it does

A patch editor and pattern librarian for the Roland AIRA Compact S-1, in `apps/s1`, in the TB-3 app's style and on
its stack (TS + React + Vite, Electron, Web MIDI; see [PLAN.md](../PLAN.md)).

The TB-3 app reads the whole patch back over SysEx at any time. The S-1 has no SysEx, so the app works from two
sources, one live and one periodic:

| Link | What it carries | When |
|---|---|---|
| **USB MIDI, both ways** | CCs out from the app for every editable parameter. CCs in from the S-1 when a knob or pad function is moved on the panel (and when motions play back). Program change in from the S-1 when the pattern changes (Tx Program Change on) and out from the app to select a pattern. Clock, start, stop. | Continuous |
| **USB drive (backup mode)** | The 64 patterns as `.PRM` text files: every CC parameter at full resolution, and what has no CC (sequence, motions, chop grid, draw wave, delay and reverb detail, riser, D-Motion, arpeggio). Also the way back in (restore). | Periodic: the S-1 has to be powered on holding [PLAY], and nothing plays meanwhile |
| **USB audio** | The S-1's output, for the TB-3-style LIVE waveform and meter (`packages/audio`). | Continuous, optional |

### Why this is not the P-6 again

The P-6 app ([p6-design.md](p6-design.md)) stopped because nothing could be read back, so the app's copy and the
P-6 drifted apart silently. The S-1 is different in the two ways that mattered:

- It **sends** a CC for nearly every knob and pad function it receives (chart, p. 73: transmitted on CCs 3, 5,
  12–31, 71–76, 78–83, 85–87, 89–93, 102–107), so panel edits reach the app as they happen.
- It **sends a program change** when the pattern changes, and its patterns can be **read in full** from the backup
  drive. The app can always say which pattern is playing and what the last backup says that pattern holds.

What still can't be known: edits made on the S-1 **before** the app was listening, and anything saved on the S-1
(SHIFT + WRITE) since the last backup. The app doesn't hide that; it shows it (below).

### Honest state

Taken from S1Utility's best idea. Every parameter has a source, shown on the control:

| Source | Meaning | Look |
|---|---|---|
| **Live** | Heard from the S-1 since the pattern was selected, or sent by the app | Normal |
| **Backup** | From the pattern's `.PRM` in the latest backup; not confirmed since | Normal value, small "B" mark, hover shows the backup's date |
| **Unknown** | No backup for this pattern, and not heard | Grey, value shown as "?" |

A status chip counts the non-live parameters, and SEND ALL makes them live (by overwriting the S-1 with what the app
shows). PRM-only data (sequence, chop grid, …) is always "backup" and read-only.

## Decisions

| Topic | Decision |
|---|---|
| Where | `apps/s1`, next to `apps/tb3`; scaffolded from the TB-3 or JV-2080 app (Electron main, port picker, e2e harness) |
| Connection | The S-1's own USB-C port to the Mac: MIDI both ways, the drive, and audio on one cable. AIRA LINK must be off (manual p. 61). The H12 keeps playing it on MIDI Out 3, channel 3, over DIN; the app doesn't use that route |
| Channels | Synth channel 3 (the S-1's default, and the H12 target's), program change channel 16. Both set in Settings, matching the S-1's `CH` and `PcCh` menus |
| S-1 settings the app needs | Tx Program Change **On** and Rx Program Change **On** (`txPc`, `rxPc`, menu p. 68; ours were Off until 2026-12-06, so a click on the grid did nothing), MIDI Thru Off. The app checks by asking the user once; it can't read them |
| Patch model | A **pattern** = the PRM file: tone + sequence + motions. The editor edits the tone's CC parameters live; everything else rides along untouched |
| Slots | The S-1's own 64 patterns are the slots: 4 banks × 16, shown 8 × 8 (two rows per bank, one colour per bank) so the screen and the Launchpad match (decided 2026-12-05). Selecting a slot sends program change, so the S-1 switches pattern (at the end of the current one if playing) |
| Library | A folder of backups and single `.PRM` patterns, browsed as in the TB-3 (`LibraryBrowser`) |
| Writing PRM files | **Not in v1.** v1 only copies PRM files the S-1 itself wrote back to it (restore). Generated or edited PRMs come later, after a round-trip test on the hardware |
| Pacing | Every send goes through a pacer like `editor/pacer.ts`. The S-1's USB tolerance is unknown; start with a few ms between CCs on SEND ALL (S1Utility uses 5 ms) and measure |
| CC64 (hold) | Never sent by SEND ALL or recall |
| Look | The TB-3's design language: dark panels, Archivo, fixed design size zoomed to fit, and the TB-3's encoders (`ui/Knob.tsx`) with each section's encoders, buttons and drawings in its own colour (the TB-3's palette: LFO red, oscillator green, draw / chop cyan, filter orange, env yellow, voice pink, effects azure). Accents (selection, lit buttons, the playing pattern, edit marks, the meter) are the AIRA green, never yellow or orange |
| Morph | Dropped for now (2026-12-05) |
| Tests | Vitest for `core/`; Playwright against a fake S-1 (a fake MIDI port that answers CCs and sends PCs, and a temp folder standing in for the drive) |

## Protocol summary

From the manual's MIDI implementation chart (v1.02, 2023-04-18) and control change list:

- **No SysEx**, in or out. Note on (velocity) both ways, no note off velocity. Pitch bend received only.
- Program change 0–63 both ways (pattern 1-01 = 0, 4-16 = 63), on the program change channel.
- Clock, start, stop both ways; continue is neither. Sync source (`SYnC`): Auto, Int, MIDI, USB.
- All Sound Off / Reset All Controllers / All Notes Off received. Active sensing both ways.
- **Received but not sent**: 1 Mod Wheel, 10 Pan, 11 Expression, 64 Damper, 65 Portamento, 77 Transpose SW. The app
  can set these, but can't confirm them from the panel.

### Parameters

The CC list (manual p. 74), with the PRM key from S1Utility's format notes. Most knobs are 0–255 inside the S-1 and
0–127 over MIDI, so a CC edit is half the panel's resolution; the PRM holds the full value.

| Section | Parameters (CC) |
|---|---|
| LFO | Rate 3, Wave Form 12, Mod Depth 17 (menu), Mode 79, Key Trigger 105, Sync 106 |
| Oscillator | LFO 13, Range 14, Pulse Width 15, PWM Source 16, Bend Sens 18, Square Level 19, Saw Level 20, Sub Level 21, Sub Oct Type 22, Noise Level 23, Fine Tune 76, Noise Mode 78 |
| Draw / Chop | Draw Multiply 102, Chop Overtone 103, Chop Comb 104, Draw SW 107 (the draw wave and chop grid themselves: PRM only) |
| Filter | Env 24, LFO 25, Key Follow 26, Bend Sens 27, Resonance 71, Frequency 74 |
| Amp / Env | Amp Env Mode 28, Env Trigger Mode 29, Sustain 30, Release 72, Attack 73, Decay 75 |
| Voice | Portamento Time 5, Portamento Mode 31, Poly Mode 80 (Mono / Unison / Poly / Chord), Chord Voice 2–4 SW 81–83, Chord Voice 2–4 Key Shift 85–87, Transpose SW 77 |
| Effects | Reverb Time 89, Delay Time 90, Reverb Level 91, Delay Level 92, Chorus 93 |
| Performance | Mod 1, Pan 10, Expression 11, Damper 64, Portamento 65 (not part of a patch) |

PRM-only (read-only in v1): sequence length, tempo, shuffle, scale, level; the 64 steps (up to 4 notes each with
velocity, gate, probability, sub-step); motions (8 CC lanes + pitch bend, 8 samples per step); chop grid (four
16-bit masks); draw wave; delay sync / feedback / tone cuts; reverb type / pre-delay / tone cuts / density; riser;
D-Motion assignments; arpeggio type and rate.

Encodings S1Utility found on hardware, to check on ours before relying on them: Draw Multiply and Chop Comb are
anchored at PRM 7 / CC 3 (×1.0) up to 255 / 127 (×32.0); Chop Overtone only sounds when a chop grid mask is not
`0xFFFF`; LFO Sync rates are CC 0–30, delay sync note lengths CC 0–15; envelope times follow a square law
(attack to 3.57 s, decay 15 s, release 19.5 s); chord key shifts are offset by 64.

### The backup drive

- **Backup**: hold [PLAY] while powering on; a drive called "S-1" appears after 1–2 minutes (the pads show
  progress). `BACKUP/` holds one file per pattern, `S1_PTN<bank>-<nn>.PRM` (bank 1–4, nn 01–16), plain
  `KEY = VALUE` text, 10–30 KB each. Whether it holds anything else (system settings?) is to be seen on ours.
- **Restore**: same mode; copy files into `RESTORE/`, eject, press [HOLD], wait for "donE", power off. Whether a
  partial set (one pattern) restores, and what happens to the patterns left out, is to be tested.
- Unsaved edits on the S-1 survive pattern changes but are lost at power-off (p. 47). Entering backup mode is a
  power cycle, so **save on the S-1 (SHIFT + WRITE, ALL) before a backup**, or the edits are lost and the backup
  doesn't have them. The app says so in the backup dialog.

## The periodic sync

The Electron main process watches `/Volumes` for a drive named S-1 (the renderer never touches the disk).

1. **S-1 → app (import backup)**: when the drive appears, offer IMPORT. The app copies `BACKUP/` into the library as
   a dated snapshot (`S-1 backups/2026-12-05 14.30/`), parses it, and shows what changed since the last snapshot:
   per pattern, tone changed / sequence changed / new / unchanged. The newest snapshot becomes the "backup" source
   for every pattern.
2. **App → S-1 (restore)**, later phase: pick patterns from any snapshot or library folder, the app copies them to
   `RESTORE/` under the right slot names, and ejects the drive (`diskutil eject`). The user presses [HOLD].
3. **Eject** is the app's button too, so the drive is never pulled out mid-copy.

Between backups, the app keeps its own record of what it has heard per pattern this session (as the S-1 keeps
unsaved edits per pattern until power-off). Switching back to a pattern restores what the app last heard for it,
marked live only if it was heard since the S-1 last powered on. The app can't see a power cycle directly, but a
backup mode always is one, and the USB MIDI port disappearing and coming back probably is; both reset the session
record.

## Layout

Same frame as the TB-3 ([tb3-phase3-design.md](tb3-phase3-design.md)): one window, ~1952 px wide, zoomed to fit.
Mockup: [s1-mockups/1-layout.html](s1-mockups/1-layout.html). In it, an encoder whose value is from the backup has a
paler ring and a **B** tag, an unknown one a grey cap and **?**, one the S-1 takes but never sends (pan, transpose)
an **S** tag, and a PRM-only one (no CC, read-only) a dimmed cap. The right-hand column is the USB audio meter, as in
the P-6 mockup.

- **Left sidebar**: PATTERN (name `1-04` and the snapshot it came from, live / backup / unknown counts, SEND ALL,
  SAVE AS… `.PRM` later), PATTERNS (the 64 slots 8 × 8, as on the Launchpad; one row colour per bank, the playing one green, ones changed since the last backup with a green
  corner), LIBRARY.
- **Top strip**, one row: S-1, the links (MIDI, AUDIO, CLOCK, and DRIVE with how to mount it and its IMPORT and
  EJECT), then UNDO / REDO and CC / SETTINGS on the right.
- **Main panel**, in the S-1's own order: LFO (with a drawn wave shape), OSCILLATOR (levels as a mixer, a drawn
  waveform, DRAWN / LIVE as in the TB-3's VCO MIX), DRAW / CHOP (the draw wave and chop grid drawn from the backup,
  read-only, with the three CC knobs), FILTER (drawn response), ENV (drawn ADSR), VOICE (poly mode, chord voices,
  portamento, transpose), EFFECTS (delay, reverb, chorus, with the PRM-only detail read-only).
- **SEQUENCE** strip (later phase): the pattern's 64 steps and motion lanes from the backup, read-only, and an
  export to a MIDI file.

## Build order

1. **Read the S-1** (no editing): scaffold `apps/s1`; port picker; the parameter table (`core/params.ts`); listen
   for CCs and PCs and show them; the PRM parser (`core/prm.ts`, vitest against a real backup from our S-1, kept in
   `fixtures/local/` if it holds factory patterns) and IMPORT BACKUP; the honest-state marks. Check on the hardware:
   which CCs the S-1 really sends, whether moving a knob sends while a pattern plays, whether a pattern change
   sends anything besides the PC, and the drive's file list.

   *Built (2026-12-05), not yet tried on the S-1.* `npm run dev:s1` (DevTools on port 9231 in dev). Unit tests read
   every pattern of our 2025-11-23 backup (`fixtures/local/s1/`, gitignored: the drive's `BACKUP/` holds exactly the
   64 pattern files); `npm run test:e2e:s1` runs the app against a fake S-1 and a temp folder standing in for
   `/Volumes`. Loading a backup keeps values already heard (they're what the S-1 has now); only the S-1's input
   port going away and coming back (a power cycle) drops them. Still to check on the S-1, all marked CHECK in
   `core/params.ts`:
   - which CCs it sends, out of which port, and whether a CC it receives is echoed back;
   - what a switch sends (its option's index, or the 0–127 range in bands): LFO wave, range, sub oct, modes;
   - the bend senses' CC scale, and the LFO wave and delay note orders;
   - whether a pattern change sends anything besides the program change (Tx Program Change on, channel 16);
   - the drive watcher and IMPORT with the real drive (hold ▶ at power-on), and EJECT.
2. **Edit**: encoders send CCs through the pacer; SEND ALL; undo / redo; per-pattern session record. Check every
   encoding on the S-1's display (as [p6-hardware-test.md](p6-hardware-test.md) planned for the P-6).

   *Built (2026-12-06), not yet tried on the S-1.* Knobs and switches with a CC send it on the synth channel
   (`link/useS1Link.ts`: one CC per parameter per frame while dragging, every message 3 ms apart, `core/pacer.ts`)
   and make the value live, rounded to what the CC carries (`core/edits.ts`). Parameters without a CC stay read-only.
   Undo and redo (⌘Z, ⇧⌘Z, or the buttons under PATTERN) work per pattern, since a CC only reaches the pattern that's
   playing (`core/history.ts`); they send the value back, and the S-1 restarting clears them. SEND ALL sends every
   known value with a CC. Still to check on the S-1:
   - every parameter's CC scaling against the S-1's display (the CHECKs in `core/params.ts`);
   - whether SEND ALL arrives whole at 3 ms apart (the gap is a guess from the TB-3);
   - whether the S-1 echoes a CC it receives (harmless now: it arrives as the value just sent).
3. **Slots and controllers**: the 64-pattern grid selects patterns by PC; Launchpad 8 × 8 (`packages/launchpad`)
   lit from the grid; CC learn (`packages/cc-learn`).
4. **LIVE audio**: waveform and meter from the S-1's USB audio, as the TB-3.
5. **Restore**: copy S-1-written PRMs back through `RESTORE/`, after testing a one-pattern restore.
6. **Later, if wanted**: the sequence view and MIDI export; writing PRMs (the CC values edited in the app folded
   into a backup's PRM, so a tone made in the app can be stored without the S-1's WRITE); patterns moved between
   slots.

## Open questions

- Does the S-1 send its CCs out of USB, DIN or both, and does it transmit when the CC came in from MIDI (an echo
  would loop with CC learn)? The chart says "transmitted" without saying when.
- Does a pattern change send the new pattern's CC values? (Probably not; if it did, the backup would matter less.)
- How fast can CCs go in over USB before the S-1 drops any (the TB-3 needed `pacer.ts`)?
- The PRM files: anything in `BACKUP/` besides the 64 patterns; whether `RESTORE/` takes a subset; whether the S-1
  checks the files (so a hand-made PRM is refused rather than half-loaded).
- Is the S-1 always on USB to the Mac in the studio, or only when editing? If it's only sometimes, the app should
  start cleanly without it and pick it up when it appears.
