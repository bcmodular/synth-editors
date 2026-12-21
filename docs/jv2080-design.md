# JV-2080 editor — design (draft)

Status: **the editor, library, CC learn and a packaged build are done** (2026-11-24); what is left is in
[jv2080-remaining.md](jv2080-remaining.md). Built since, beyond this design's v1 scope: the controller matrix and
the rest of the patch parameters ([jv2080-not-in-editor.md](jv2080-not-in-editor.md)), the patch library of all 768
named patches (BROWSE, 2026-12-06), and writes to USER memory and a Performance tab (2026-12-08 and 12-09,
[jv2080-performance-design.md](jv2080-performance-design.md)). The scope table below is v1 as it was planned. It started as a TouchOSC plan in `touchosc-controllers` and moved here on
2026-11-14 so it follows the TB-3 and SP-404 apps' stack and conventions (see [PLAN.md](../PLAN.md)).

- SysEx reference, checked against Roland's owner's manual: [jv2080-sysex-map.md](jv2080-sysex-map.md). It is the
  source of truth for the parameter table.
- Mockup: [jv2080-mockups/1-layout.html](jv2080-mockups/1-layout.html).

## What it does

A simple patch editor and librarian for the Roland JV-2080: store and recall patches, and edit the core parameters
of the four tones plus the effects. It is deliberately shallow; it isn't a full editor.

| In scope | Out of scope (v1) |
|---|---|
| Patch mode: the temporary patch (Common + Tones 1–4) | Performance mode |
| Read the patch from the JV (RQ1) and send edits (DT1) | Writing to the JV's USER memory |
| Patch library of `.syx` files, 16-slot sets, audition, GRAB / DELETE | Expansion boards (none installed) |
| EFX (40 types), chorus, reverb | Controller matrix, velocity curves and ranges, keyfollow, FXM, tone delay, structure / booster |
| Browse the JV's banks (bank select + program change), then sync the patch in | Rhythm sets |
| CC learn (`packages/cc-learn`) | BCR2000 |

## Decisions

| Topic | Decision |
|---|---|
| Where | `apps/jv2080`, a third app next to `apps/tb3` and `apps/sp404`; same stack (TS + React + Vite, Electron, Web MIDI) |
| Platform | Mac, mouse + keyboard. Fixed design size zoomed to fit, as the TB-3 (`useFitZoom`) |
| Tones | All four tones side by side, as columns |
| Hardware sync | Read (RQ1) as well as send (DT1), like the TB-3 |
| Patch files | `.syx`: the 5 blocks as DT1s to the temporary patch, in packets of ≤ 128 bytes (9 messages, 590 data bytes) |
| Sets | 16 self-contained slots in a JSON set file (`.jvset`), as `core/patchSet.ts` does for the TB-3 |
| Look | The TB-3's: dark panels, section-coloured headers, Archivo at 75% width, 11px minimum, bar faders with the value on the right, visual editors where they help |
| Controllers | CC learn from day one (it's a package). Launchpad slots later, if wanted |

## Protocol summary

The detail, with page references, is in [jv2080-sysex-map.md](jv2080-sysex-map.md).

- Roland DT1 / RQ1, model ID `6A`, device ID 17 = `10`. Same checksum as the TB-3.
- Temporary patch: Common `03 00 00 00` (74 bytes), Tones `03 00 10 00` / `12 00` / `14 00` / `16 00` (129 bytes
  each). Two-byte values (Wave Number, Patch Tempo) are nibble-split, high first.
- **Addresses are 7 bits per byte.** Tone offset 128 is at sub-address `01 00`, so the address builder carries
  into the next byte. The TB-3's `core/sysex.ts` doesn't need this; the JV's does.
- **DT1 data ≤ 128 bytes, ≥ 20 ms apart** for bulk sends. A tone is two packets, so a whole patch is 9 messages
  and takes about 200 ms. Despite the manual, the JV answers a tone RQ1 with **one 129-byte DT1** (seen on the bench);
  the parser still places packets by address, so either shape works.
- A whole patch reads back in about 330 ms over DIN: Common 51 ms, each tone 70 ms (one RQ1 per block, sent when
  the previous block is complete).
- The JV-2080 is DIN-only (behind the H12MIDI-Pro). DIN's 31.25 kbaud spaces single edits by itself; a pacer in
  the style of `editor/pacer.ts` adds the 20 ms bulk gap.
- Banks: USER 80/0, PR-A 81/0, PR-B 81/1, PR-C 81/2, GM 81/3, PR-E 81/4 (CC 0 / CC 32), program 1–128.

## Layout

One window, everything on screen, ~1952 px wide like the TB-3.

### Redesign (2026-11-14)

After the first editor, a more compact layout, decided with the user:

- **No scrolling.** Fixed design size, fit zoom. What doesn't fit goes behind popups or tabs; key controls stay visible.
- **Mixer** in the top row, in the SP-404 desk's style, replacing PATCH COMMON: per tone ON, output assign, pan,
  Mix/EFX, chorus and reverb send knobs and a level fader; chorus and reverb return faders (their Levels); a master
  with Patch Level and Pan. ✅
- **Patch settings popup** from the master strip: octave, bend up / down, keys, legato, portamento and its time,
  Clock Source (PATCH / SYSTEM; SYSTEM follows the JV's system clock, which can follow MIDI clock) and Tempo. ✅
- **EFX chooser** as a big grid of grouped types, like the SP-404's ✅; **a dedicated view for each of the 40 types** ✅
  (`editor/efx/`: a spec per type names the drawings it shows and the parameters they drag; EQ, spectrum, drive,
  enhancer, compressor, limiter, LFO sweep, rotary, delay taps, pitch ladder, reverb and gate drawings; two-effect
  types joined by an arrow or stacked; the rest as knobs and buttons). Rates and times still draw from raw values.
- **EFX help** ✅ (2026-11-15): the (i) beside the type opens a panel for the current type, with:
  - what it does, in our own words, and tips (some from the manual, some general knowledge);
  - each parameter with its range, current value and a line on what it does;
  - its signal flow, redrawn from the manual's diagrams (pp. 34–53) as live SVG. Each path is drawn as strongly as
    its balances, pans and levels let through. The Feedback Mode crossing loops appear only in CROSS. Hovering a
    parameter lights up its part of the flow, and the other way round.

  The data is in `core/efxHelp/`, by group; descriptions shared across types are in `common.ts`; the drawing is in
  `editor/help/FlowDiagram.tsx` and `flowLayout.ts`.
- **Section help** ✅ (2026-11-15): the same kind of (i) panel for each tone's PITCH, FILTER, AMP and LFO parts (the
  (i) at the top of the part's label strip) and for the MIXER, CHORUS, REVERB and PATCH (in their headers); the
  mixer's rows show all four tones' values. Each opens
  beside a working copy of its part or section. Their flows are drawn with control paths (envelopes, LFOs) dashed,
  and paths that depend on a setting (Chorus Output, the reverb's DELAY types, the clock source) appear only while
  it is set. Every control in a copy, including envelopes, LFO wave buttons and the chorus and reverb drawings,
  lights up while the help points at it, and the other way round. Notes list what the JV has that this editor
  doesn't show yet. Data in `core/sectionHelp/` (from manual pp. 25–27, 53–55, 70–89); the panel is
  `editor/help/HelpPanel.tsx`, shared with the EFX help.
- **Tone overview** ✅ (2026-11-15): an (i) in each tone's header, beside a copy of the whole column: the note through
  ranges, tone delay, pitch, wave, filter and amp (each with its envelope and the LFOs below) to the output and sends,
  with the pair's structure above the filter (`core/sectionHelp/toneOverview.ts`). The manual itself stays in `fixtures/local/jv2080/` and is never
  committed. Nothing from it is copied word for word.
- **Demo mode** (`?demo`): the editor on a built-in patch with nothing sent, for working without a JV. A new EFX
  type starts from neutral values (`efxStartValue`), there and on the JV: the JV keeps the previous type's bytes when
  the type changes, so the editor sends the start values after the type (decided 2026-11-15).
- What the editor can't set yet: [jv2080-not-in-editor.md](jv2080-not-in-editor.md).
- LFO drawing / routing view: dropped (2026-11-14), not needed. **Fit zoom** ✅ (2026-11-15): the editor is laid out
  at 1920 px wide and zoomed with CSS `zoom` to fit the window (`editor/useFitZoom.ts`, after the TB-3's); popovers
  live inside it and divide screen positions by the zoom.
- **Chorus and reverb** get dedicated layouts like the SP-404's, stacked; the patch settings always visible beside
  them. ✅
- **Wave library:** a panel over the tones with search and instrument categories (assigned from the wave names);
  INT-A / INT-B is a tag, not an up-front choice. Picking auditions straight away. The wave's name replaces
  "TONE n" in the tone's header, with an icon that opens the library; the WAVE section then goes. ✅ (categories
  in `core/waveCategories.ts`, as ranges of the manual's numbering)
- **Envelopes** (pitch, filter, amp) as graph editors with a reset to a simple shape; the other tone values as
  encoders, stacked left of the pitch and filter graphs. ✅
- Controls are copied from the TB-3 and SP-404 apps for now; shared packages later, once they settle.

The sections below describe the first design; where they differ, the list above wins.

**Sidebar** (left, the TB-3's, unchanged in behaviour): PATCH (name large, slot, SAVE AS…), SET (DELETE, GRAB,
the 8 × 2 slots, NEW / SAVE / SAVE AS…), LIBRARY (tree of `.syx` and `.jvset` files, search, ▶ audition).
Morph is left out of v1; see Open questions.

**Top strip**: JV-2080, UNDO / REDO, CC, MIDI · SYNC FROM JV / SYNC TO JV · BROWSE (the patch library:
every bank's patches by name and category; choosing one = bank select and program change, then RQ1).

**Common row**:
- **PATCH COMMON**: level, pan, octave, bend up / down, POLY / SOLO, LEGATO, PORTA + time.
- **EFX · <type>** with ON-style output assign (MIX / DIR1 / DIR2) in the header: a type chooser (40 types is too
  many for the TB-3's button row; a grouped popover, eg. EQ / DRIVE / MOD / DELAY / PITCH / REVERB / COMBO), the
  type's parameters as bar faders labelled from the type table (2–10 of them), and the three sends.
- **CHORUS**: level, rate, depth, pre-delay, feedback, output (MIX / REV / MIX+REV).
- **REVERB**: type (segmented, 8), level, time, HF damp, delay feedback.

**Tone columns** (four, ~380 px each), each headed **TONE n** with ON in the header:
- **WAVE**: INT-A / INT-B segmented, the wave name with ‹ › and a searchable list (448 waves).
- **PITCH**: coarse, fine; pitch envelope graph with depth.
- **FILTER**: type (LPF / BPF / HPF / PKG / OFF), cutoff, resonance, env depth; filter envelope graph.
- **AMP**: level, pan; amp envelope graph.
- **LFO 1 / LFO 2**: waveform, rate, and depths to pitch / filter / amp.
- **OUT**: output assign (MIX / EFX / DIR1 / DIR2), EFX / chorus / reverb sends.

### Envelopes

Roland envelopes are four times and four levels (amp: three levels, Level 4 is always 0), not ADSR. They are drawn
as a graph with five points like the TB-3's `ui/EnvelopeEditor.tsx`: each point drags T*n* (x) and L*n* (y), with a
row of small fields under it for the exact values. This shows the whole envelope without a wall of controls, so
nothing has to be hidden to fit the four columns. Pitch and filter levels are bipolar (–63…+63): the graph gets a
centre line.

## Code

Follows the TB-3's split:

- `src/core/`: pure, with vitest tests.
  - `params.ts` — one row per parameter (the ★ rows of the map): block (`common` / `tone`), offset, nibbled or not,
    range, display formatter, enum labels. Written by hand from the SysEx map; formatters in `display.ts`.
  - `paramValue.ts` — look a parameter up by id; read, clamp and encode its value.
  - `efx.ts` + `efxTable.ts` — the 40 types and their parameters by slot (wire order), each with its raw range and
    how it displays (list, linear, pan, balance). Rates and times whose Hz / ms values aren't known yet have kind
    `unknown` and show the raw value.
  - `waves.ts` + `waveNames.ts` — INT-A (255) and INT-B (193) names; group ↔ type / ID bytes.
  - `efxTable.ts` and `waveNames.ts` are generated from the map by `scripts/genTables.mjs`; correct the map and
    re-run it rather than editing them.
  - `sysex.ts` — DT1 / RQ1 with base-128 address arithmetic, packet splitting (≤ 128), parsing.
  - `patch.ts` — `Patch` = Common + 4 tones as immutable byte arrays; get / set parameters, name, the address and
    DT1 for one edit; `PatchBuffer` collects a read by address; `.syx` encode / decode.
  - `diff.ts` — the DT1s from one patch to another: changed runs, merged across small gaps, nibbled values whole.
  - `patchSet.ts` — `.jvset` (Phase 4).
- `src/editor/`: session (slots, active patch, audition, undo) and the sections.
- `src/ui/`: faders, segmented, envelope editor.

### Reuse

- **Packages, as they are**: `midi`, `cc-learn` (and `launchpad` if slots go on the Launchpad).
- **From the TB-3 app**: `checksum` / `rq1` / `dt1`, the pacer, `Fader`, `controls.tsx`, `useValueDrag`,
  `useFitZoom`, the session / undo hooks, `LibraryBrowser`, `PatchesBlock` and the Electron file IPC.
- PLAN.md's rule is "small libraries only where there is real reuse". A third app makes the library sidebar, the
  set format and the generic controls real reuse, so this is the moment to decide between copying them again (the
  SP-404 already has its own `ui/`) and extracting the `ui` and `bank-files` packages PLAN.md lists. See Open
  questions.

## Phases

0. **Map** ✅ — [jv2080-sysex-map.md](jv2080-sysex-map.md).
1. **Spike on hardware** ✅ — answered the hardware questions below; removed on 2026-11-15 once the editor did its
   job (device ID and patch channel are under MIDI ▾, and the MIDI log goes to the console).
2. **Core** ✅ — params, EFX and wave tables, SysEx with address carry and packets, patch encode / decode, diff;
   tests against `.syx` dumps captured from the JV (`fixtures/local/jv2080/`, skipped when absent).
3. **Editor** ✅ — the redesign above. It reads the JV's patch when the ports are set, edits send DT1s (coalesced per
   address), edits from the JV's panel come back in (with SYSTEM › MIDI › Tx Edit Data on; a patch chosen on its panel
   is read in, as it only sends the patch's number: `core/system.ts`), SYNC FROM / TO JV and the bank browser (now the patch library) work. **Undo / redo**
   (2026-11-16): UNDO / REDO in the top strip, ⌘Z / ⇧⌘Z; everything one pointer gesture does is one step (a drag, a
   new EFX type with its start values, an envelope reset), other edits merge per parameter
   (`editor/undoGesture.ts`); a restored patch goes to the JV as the bytes that differ from what it holds
   (`editor/useJvSender.ts`). Controls are copied from the TB-3 (`src/ui`) until the shared-package question is
   decided. **Controllers** (2026-11-24): CONTROL in the mixer's header, a tab per controller (source, hold/peak, and
   each tone's four destinations with depths) and one for the EFX control (`core/paramsControl.ts`). Every patch
   parameter is now in the editor.
4. **Library** ✅ (2026-11-16) — the TB-3's sidebar without the morph, shown or hidden by LIBRARY in the top strip
   (the fit zoom takes in its width): PATCH (SAVE AS… `.syx`), SET (16 slots, 8 × 2: recall, STORE, DELETE, GRAB,
   swap and copy by dragging, rename, revert; NEW / SAVE / SAVE AS… `.jvset`) and the library browser (▶ to audition,
   double-click to load or open, rename / move / trash, each an undo step). A recall, an audition or a loaded file goes
   to the JV as the bytes that differ. The session survives quitting; on the next start its patch is sent to the JV
   rather than the JV's being read in, so the JV plays what the editor shows. Decided for the user while they were
   out: a library like the TB-3's rather than dialogs, one patch per `.syx`; no writes to USER memory.
5. **Controllers and packaging** — **CC learn** ✅ (2026-11-16): CC ▾ in the top strip chooses the controller's
   port; LEARN, then click a knob, fader or row of buttons and move a knob. A CC drives a patch parameter (in its
   tone) or one EFX type's parameter, which only moves while that type is selected; modes relative / pickup / jump
   (`packages/cc-learn`). Nothing from the controller is passed on to the JV. Envelope points and the effect drawings'
   handles can be learned too (2026-11-24): pressing one while learning picks what it sets, asking which for a handle
   that sets two values (`ui/dragXY.ts` setDragPicker). Launchpad: not wanted. **Packaged build** ✅ (2026-11-24):
   `npm run package:jv2080` (electron-builder, Mac DMGs; `--win` adds a Windows installer). The app is called
   "JV-2080 Editor", in dev too; its icon (`build/icon.svg`, rendered by `scripts/makeIcon.mjs`) is the four tones
   side by side, each an envelope in its colour, over "JV" in the editor's green.

**Tests.** `npm run test:e2e:jv2080` runs the built app in Electron against a fake JV (`apps/jv2080/e2e/fakeJv.ts`)
that keeps its memory by address, answers RQ1s, loads presets on a program change and has a stand-in controller:
reading on start, edits with undo, the bank browser, EFX start values, a JV that doesn't answer, the library, a
relaunch, the controllers and CC learn, and since 2026-12-08 the USER backup and writes and the Performance tab
(55 tests in all). `npm run test:jv2080` runs them on the real JV (`JV_PORT`, default H12MIDI-Pro
Port 5): each test sends the JV its patch first and puts the JV's own back at the end; the tests that need the fake
are skipped (the write and Performance tests among them).

## Open questions

Need the JV-2080 on the bench:

- ~~The raw Wave Group ID values for INT-A and INT-B.~~ Answered on the bench (2026-11-14): Group Type 0 (INT),
  Group ID 1 = INT-A, 2 = INT-B.
- ~~Raw → display for the EFX parameters, and that each type's list order is EFX Parameter 1–12.~~ Taken from
  tgoelles' measurements on a JV-2080 ([jv2080-max-for-live](https://github.com/tgoelles/jv2080-max-for-live)):
  the wire order differs from the manual's list for about half the types, and raw values index each parameter's
  values (eg. −15…+15 dB = 0–30). Still unknown: the Hz / ms values of rates and times (75 parameters, raw 0–125
  or 0–126), shown raw for now.
- ~~How the JV splits a tone RQ1 reply.~~ Answered on the bench (2026-11-14): it doesn't. Each tone comes back as
  a single DT1 carrying all 129 bytes, ~70 ms per tone over DIN.
- ~~Whether the address carry is right.~~ Checked on the bench (2026-11-14): a DT1 to `03 00 11 00` (Tone 1 offset
  128, Reverb Send) set Tone 1's Reverb Send to 127 and read back as 127, with the other tones unchanged.
- ~~How long after a program change before an RQ1 is answered.~~ Answered on the bench (2026-11-14): no wait is
  needed. An RQ1 sent straight after bank select + program change (0 ms) returns the new patch, so the JV handles
  incoming MIDI in order. The patch library can send the PC and the RQ1s back to back.

To decide:

- Copy the TB-3's library sidebar and controls, or extract `packages/ui` and `packages/bank-files` first.
- Morph: the TB-3's preset morph would work byte-wise here too. In v1 or later?
- Importing third-party JV-1080 / JV-2080 banks (bulk dumps to USER addresses, `11 nn …`; JV-1080 Common is 72
  bytes, not 74). Later.
