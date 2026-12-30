# Synth Editors — Plan

Desktop editors for the Roland TB-3 and SP-404 MK2, replacing the TouchOSC layouts in
[`touchosc-controllers`](../touchosc-controllers). Mouse-first editing on the Mac, Launchpad Pro
Mk1 for preset triggering, generic CC learn for other controllers (e.g. Launchkey 49 Mk4).

The repo has since grown past that plan: editors for the JV-2080 and S-1, and the studio's own apps (the H12 target
switcher, X32 and Wing chat control, Song Manager). Where each one stands is under its heading below.

## Decisions

| Topic | Decision |
|-------|----------|
| Stack | TypeScript + React + Vite, Web MIDI |
| Shell | Electron (Chromium ⇒ Web MIDI + SysEx unchanged). Also runs in Chrome for dev. Not Tauri: WKWebView has no Web MIDI. |
| Apps | A separate app per device. The TB-3 and SP-404 apps never run at the same time, so each owns the Launchpad port. |
| Sharing | Small libraries only where there is real reuse (see Packages). No generic device engine. |
| Existing presets | Start fresh — no importer for `.tosc` tags or TB-3 bank v2. |
| Preset storage | Bank files (JSON) via native open/save dialogs, recent files, autosave. No OSC, no PyQt preset managers. |
| BCR2000 | Dropped for the TB-3: no NRPN, no deep controller mapping. Back for the SP-404's effect parameters (2026-11-13), with the TouchOSC layout's preset. |
| CC learn | Simple, global per app, saved to a file. No controller feedback (see below). |
| TB-3 hardware sync | Read state from the TB-3 (RQ1) as well as send (DT1). |
| SP-404 hardware sync | Effects: send only, over MIDI (the SP-404 doesn't report FX changes). Pad mixer: read and written over its USB serial port. |
| Morph | TB-3: preset morph (current patch → target slot by amount). No scenes. SP-404: scenes + morph as today. |

## Repo layout

```
apps/
  tb3/            TB-3 editor (Electron main + React renderer)
  sp404/          SP-404 MK2 editor
  jv2080/         JV-2080 editor and librarian
  s1/             S-1 editor and pattern librarian (reading and editing built)
  h12/            H12 target switcher
  x32/            X32 Rack chat control over OSC
  wing/           Wing Rack chat control over its native protocol (a port of x32, in progress)
  tr8s/           TR-8S Kit Loader (Python, based on TR8orS Kit Loader by Luka Margiani)
  song-manager/   Song Manager (only the Reaper bridge so far)
packages/
  midi/           Web MIDI access, port listing, remembered port choices, SysEx helpers
  osc/            OSC messages and bundles, for the X32, Wing and H12 apps
  launchpad/      Launchpad Pro Mk1 driver: Programmer layout, LED colours, pad/side-button events, pressure
  cc-learn/       CC assignments, takeover modes, parsing stored assignments
  audio/          USB audio input, and the scopes' pure pieces (meters, spectrum, spectrogram)
  editor-window/  Editors' main processes: one instance per profile, the window shown on a named screen
  window-state/   Main processes: the window's position and size kept between runs (every app)
  wing-net/       Main processes: the Wing's ports and finding it on the network (apps/wing, apps/h12)
  ui/             What the editors' windows share: fit zoom, value drag, the knob, dialogs, the library browser, undo history, small hooks
```

Each app keeps its own set files, controls and styles: the planned `bank-files` package was never built, and `ui`
(2026-12-21) holds only the pieces that were the same in every editor.

## CC learn and controller behaviour

The Launchkey has no LED rings, and sending values back to controllers doesn't work well, so
the app never sends feedback. A knob's physical position can therefore disagree with the
parameter value (after a preset recall, a sync from the TB-3, or a mouse edit). Each
assignment gets a mode:

- **Relative**: the encoder sends increments (two's complement, binary offset or sign-magnitude,
  auto-detected or chosen). No jumps and no takeover problem. Recommended for Launchkey encoders.
- **Absolute, pickup**: incoming values are ignored until the knob crosses the current parameter
  value, then it follows (soft takeover). For faders and pots.
- **Absolute, jump**: the value follows the knob immediately.

Assignments are global: `(port, channel, cc) → app parameter id + mode`. The TB-3 app seeds the
current Launchkey defaults (CC 74 cutoff, 71 resonance, 16 accent, 17 effect knob, 12/13 XY,
104 global tuning, 105 morph amount, CC 1 → XY MOD). Notes and pitch bend from the keyboard pass through to the
TB-3's channel.

## TB-3 — phases

The current patch is **11 raw SysEx blocks**. Every parameter value is read from and written to
those blocks through a typed parameter table. This replaces the TouchOSC split between
`rawSysexBlocks`, EFX section tags and `"prog"` guards.

### Phase 0 — Spike (de-risk hardware)
- Electron + Vite + React shell, MIDI port picker (TB-3, Launchpad).
- Request all 11 blocks from the TB-3 (RQ1), show the decoded bytes.
- Send one parameter change (DT1).
- Launchpad Pro Mk1: Programmer layout SysEx, light a pad, log pad presses.

### Phase 1 — Core (no UI, fully tested)
- Port `tb-3/lua/param_defs.lua` and `tb-3/lua/shared/efx_defs.lua` to TypeScript data.
- Value encodings: 7-bit, 16-bit nibble-packed, signed, bipolar, semitone range, global tuning.
- Roland checksum, DT1/RQ1 builders, block parser.
- Recall sends only changed blocks; morph interpolation between two patches.
- Test against real `.syx` dumps, using `tb-3/tools/decode_patch.py` as the reference.

### Phase 2 — Editor UI
- Sections: LFO, VCO, cross mod / ring mod, distortion, VCA / VCF / tuning, portamento, bend range.
- EFX1 / EFX2: type chooser, parameter slots, buttons.
- Sync from TB-3, sync to TB-3.
- Parameter assign mode (XY pad MOD / X / Y, effect knob).

### Phase 3 — Patch library, slots and sets (done: docs/tb3-phase3-design.md)
- A browsable folder of .syx patches, 64 slots (8 × 8) per self-contained set file, click-empty-to-store, drag to
  swap, revert to saved, DELETE / GRAB modes, preset morph to a slot, undo, unsaved edits kept across launches.
- Morph stays marked experimental: a fast drag between very different patches can leave the TB-3 out of step
  ([docs/tb3-phase3-todo.md](docs/tb3-phase3-todo.md)).

### Phase 4 — Controllers (done: docs/tb3-phase4-design.md)
- Launchpad: the 8 × 8 grid → the 64 slots, in their row colours, with mode colours; side buttons for morph,
  delete (hold), grab (hold), sync, brightness; pad pressure → morph amount.
- Launchkey: note / pitch-bend pass-through, CC learn with seeded defaults, EFX parameters included.

### Phase 5 — Packaging
- Done: Mac (arm64, x64) and Windows installers built by GitHub Actions on a `tb3-v*` tag, unsigned (ad-hoc on the
  Mac); the app's name and icon (`apps/tb3/build/icon.svg`); a settings window
  ([docs/tb3-phase5-design.md](docs/tb3-phase5-design.md)).
- To do: signing (an Apple Developer ID and a Windows certificate, both paid); checking that an unplugged TB-3 or
  Launchpad picks up again cleanly; trying the Windows build on a real PC.

## SP-404 MK2 — SP40MORE, built (2026-11-09 to 2026-11-24), not released

`apps/sp404`. Design, phases and device findings: [docs/sp404-design.md](docs/sp404-design.md).

- Built: the five buses and all 46 effects, each with its own drawing; 8 presets per effect per bus, defaults,
  recent values, 16 FX scenes and morph, in a library file; a pad mixer over the SP-404's USB serial port, with mix
  scenes and recall safe; scopes from its USB audio; the Launchpad, BCR2000, Launchkey (KEYS) and CC learn; undo
  for the effects and the mixer; a packaged build and a release workflow.
- To do:
  - Try it on the SP-404: the FX UI, the library, the scopes and the firmware reply haven't been checked on the
    device (only the Phase 0 spike has recorded findings).
  - A first release: no `sp404-v*` tag has been pushed. Signing and the Windows build, as for the TB-3.
  - Mix scenes in a file (they're in localStorage); an on-screen control for storing defaults (the Launchpad's
    Click does it now).
  - Pad sends ([docs/sp404-sends-research.md](docs/sp404-sends-research.md)): research only, nothing built.

A P-6 editor was started and stopped on 2026-11-28 ([docs/p6-design.md](docs/p6-design.md)); its app was removed.

## JV-2080 — built (2026-11-14 to 2026-12-09)

A third app, `apps/jv2080`: a patch editor and librarian (four tones side by side, EFX, chorus, reverb), in the
TB-3 app's style. Design: [docs/jv2080-design.md](docs/jv2080-design.md); SysEx reference checked against Roland's
manual: [docs/jv2080-sysex-map.md](docs/jv2080-sysex-map.md); mockup:
[docs/jv2080-mockups/1-layout.html](docs/jv2080-mockups/1-layout.html).

- Built: the editor with every patch parameter, the library, undo, CC learn, a packaged build; a browser of all 768
  named patches; a Performance tab and writes to USER memory, with a backup of the USER bank first
  ([docs/jv2080-performance-design.md](docs/jv2080-performance-design.md)).
- To do: [docs/jv2080-remaining.md](docs/jv2080-remaining.md). Mostly checks on the JV (the Performance tab's undo, mode
  strip and BACK UP AGAIN among them, built 2026-12-28), and rates and times in real units.

## S-1 — reading and editing built (2026-12-05 to 2026-12-10)

A fourth editor, `apps/s1`, for the Roland AIRA Compact S-1, in the TB-3 app's style. The S-1 has no SysEx, so
the live link is CC both ways (it sends a CC for nearly every knob, and a program change on each pattern change) and
the full patterns come periodically from its USB backup drive as `.PRM` files. Every value shows whether it is live,
from the last backup, or unknown. Design and build order: [docs/s1-design.md](docs/s1-design.md).

- Built: steps 1 and 2 of the build order (read the S-1 and its backups; edit, SEND ALL, undo per pattern), the
  pattern grid choosing patterns by program change, and a packaged build.
- To do: everything on the S-1 itself (nothing has been tried on it); the Launchpad and CC learn; the live waveform
  and meter; restore; the sequence view.

## H12 target switcher — built, on test on the hardware

`apps/h12`. Requirements: [docs/h12-spec.md](docs/h12-spec.md); the two AJAZZ decks, Wing playback and Reaper lanes:
[docs/h12-deck.md](docs/h12-deck.md); what has and hasn't been tried: [docs/h12-test-checklist.md](docs/h12-test-checklist.md);
findings on the real H12: [apps/h12/README.md](apps/h12/README.md).

- Built: the check, target switching, the clock forwarder, sync modes, the clock guard, the dump with its rule
  check, both decks, the Editor key, and the Playback and All keys (Wing channels and Reaper lanes).
- To do: most of the checklist on the hardware; the Playback keys on the real Wing; capture on the deck; the keys
  kept for Reaper (arm, plugins); restore from a dump.

## Wing and X32 chat control

`apps/x32` sets up and re-routes the X32 Rack in plain language, and keeps it matched to a rig file. Plan and build
order: [docs/x32-spec.md](docs/x32-spec.md). Phases 0–8 are built; phase 9 (UI from the log) is not.

**Assumed (2026-12-21): the Wing Rack replaces the X32 Rack** (the X32 was unplugged on 2026-12-19). `apps/x32` is
frozen: no new features, and the checks left in [docs/x32-test-checklist.md](docs/x32-test-checklist.md) are no longer
planned. The app stays in the repo as it is, since the assumption may be reversed. New work goes into `apps/wing`.

`apps/wing` is the port to the Wing ([docs/wing-spec.md](docs/wing-spec.md); cabling in
`Wing Rack Patching.md` in the Music manuals folder on Google Drive (Music › Music manuals › Behringer Wing Rack)). Reading, setup, routing, sends, effects, tempo, playback and
inserts are ported, against a fake Wing only: nothing has been tried on the desk. Still to port: live trace and
meters, effect models in the rig file, the monitor path in setup, snapshots.

## Song Manager — started (2026-11-24)

`apps/song-manager` is to track each song from jam to mix across the H12, the mixer and Reaper. Only the Reaper
bridge exists (a Lua script and a TypeScript client, [apps/song-manager/README.md](apps/song-manager/README.md));
there is no app window.

## Dropped from the TouchOSC versions

BCR2000 integration for the TB-3 (NRPN, `bcr_map.lua`, reserved CCs), OSC interface and chunked UDP bank
transfer, PyQt preset managers, controller value feedback (Launchkey LED ring sync).
