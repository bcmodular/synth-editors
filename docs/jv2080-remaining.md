# JV-2080 editor — remaining work

An inventory made 2026-11-16 from [jv2080-design.md](jv2080-design.md), [jv2080-not-in-editor.md](jv2080-not-in-editor.md),
PLAN.md and the code in `apps/jv2080`; updated the same day after undo, the library, CC learn and the end-to-end
tests went in, and again on 2026-11-24 after the controllers, CC learn on handles, the packaged build and the
hardware test mode, and on 2026-12-21 for the patch library, USER writes and the Performance tab. Where these
disagree, this list says which is current.

## Where it stands

Phases 3, 4 and 5 are done. The editor has:
- the mixer, EFX with a view for every type, chorus, reverb, patch settings, four tone columns with envelope
  graphs, the wave library;
- (i) help for every section;
- fit zoom, demo mode;
- every patch parameter, the controller matrix and EFX control included;
- undo / redo, the library sidebar (slots, sets, patch files, auditions), and CC learn from a controller;
- a name and icon, and a packaged build (`npm run package:jv2080`);
- end-to-end tests against a fake JV, and on the real one (`npm run test:jv2080`);
- BROWSE, the patch library of all 768 named patches (2026-12-06, §7);
- WRITE to a USER slot, with a backup of the USER bank first, and a Performance tab: parts 6–10 on a desk, three EFX
  buses, performances as `.jvperf` files, and a part's patch opened in the Patch tab when the part is selected
  (2026-12-08 and 12-09). Its own to-do list is in
  [jv2080-performance-design.md](jv2080-performance-design.md), "Where it stands". Undo on the tab, the JV's mode
  strip, BACK UP AGAIN and the desk's colours were built on 2026-12-28; listening to EFX B and C is still to do.
  The work since 12-09 hasn't been tried on the JV.

## 1. Check on the JV

Much of the recent work has only been tested in demo mode or against the manual. A pass with the JV connected:

- [ ] Reads after the spike's removal: SYNC FROM JV, the patch library, and **NO REPLY FROM THE JV** when the
      interface is off.
- [ ] MIDI ▾: Device ID and patch channel carried over, and changing them works.
- [x] A new EFX type sends neutral start values, and the read-back agrees (hardware tests, 2026-11-25).
- [ ] The parameters added on 2026-11-15 (`core/paramsMore.ts`), none of them tried on the JV yet. For example:
      - a key split and a velocity layer (RANGES);
      - level and filter velocity sensitivity;
      - LFO delay and fade-in;
      - structure type 3 with the booster;
      - tone delay;
      - FXM.
- [ ] Renaming the patch from the top strip.
- [ ] The knob-based PATCH panel; Tempo dims when the clock is SYSTEM.
- [ ] Undo after a bank load: the JV follows it back. (After an edit and a new EFX type: hardware tests, 2026-11-25.)
- [x] Recall a slot, hold ▶ on a file, GRAB a slot: each audition plays on the JV and the release goes back
      (hardware tests, 2026-11-25).
- [x] Quit and reopen: the editor's patch goes to the JV (hardware tests, 2026-11-25).
- [x] With Tx Edit Data on, a patch chosen on the JV's panel is read into the editor (2026-12-05, checked on the JV).
- [ ] CC learn with a real controller: a knob in pickup and relative modes, and an EFX knob that stops when the
      type changes; an envelope point (it asks time or level) and an EQ handle.
- [ ] CONTROL: controller 2 on an expression pedal or aftertouch to CUT on tone 1, and the mod lever to PL1 for
      vibrato; an EFX control source with a type whose realtime parameter you know (eg. ROTARY's speed).
- [x] `npm run test:jv2080` with the JV on (2026-11-25): all 13 hardware tests pass (reads, edits with undo, EFX
      start values, the controllers, slots, auditions, files, a relaunch). It found a bug the fake couldn't: DT1s from
      the JV during an audition were applied to the patch being edited, so the release sent nothing back.
- [ ] The packaged app: `npm run package:jv2080`, open the DMG, check the name and icon in the Dock and menu bar.

## 2. Finish Phase 3 (editor)

- [x] **Undo / redo** (2026-11-16).
- [x] **Controller matrix** and **EFX control** (2026-11-24): CONTROL in the mixer's header.
- [ ] The EFX help could say which parameter is each type's realtime (#) one: the manual marks them on p. 34–53, but
      they aren't transcribed yet.
- [ ] **Rates and times in real units.** 75 EFX parameters have kind `unknown` and show the raw value, as "(63)".
      The chorus rate and pre-delay, reverb time, LFO rates and envelope times are raw 0–127 too. The EFX drawings
      for delays, pre-delays and rates are drawn in proportion only. This needs a table of raw → Hz / ms: measured
      on the JV, or from another source.

## 3. Decisions waiting on you

From the open questions in [jv2080-not-in-editor.md](jv2080-not-in-editor.md#open-questions-2026-11-15):

1. ~~**Patch files:** a library like the TB-3's, or Save / Open dialogs?~~ Built as a library like the TB-3's, with
   one patch per `.syx`, while you were out (2026-11-16). Whole USER bank files are still open.
2. **Writing to USER memory.** Built 2026-12-08 with the Performance tab
   ([jv2080-performance-design.md](jv2080-performance-design.md), "Where it stands"): the real JV's USER bank is
   backed up; nothing has been written to it yet.
3. ~~**Preset scan** for a patch browser.~~ Done once, 2026-12-06 (3 minutes, the JV's patch put back after): every
   preset's name and category is now a table in the editor (`core/presetNames.ts`, `core/presetCategories.ts`), so
   the patch library needs no scan of its own.
4. **Structure diagrams:** words only, or flow diagrams? Drawing them needs the JV's Structure page checked.
5. **FILTER's VEL knob** sits in the LFO row's free slot. Keep it there?
6. **The "⋯" popovers**, or an expanded single-tone view (the JV's Palette idea)?
7. **TAP-SYNC in Tone Delay:** probably not on the JV-2080. Hide it, or leave it?
8. From the design: copy the TB-3's library and controls again, or extract `packages/ui` and
   `packages/bank-files` first? *Copied again at first.* The small shared pieces went to `packages/ui` on
   2026-12-21 (fit zoom, value drag, dialogs, undo keys and a few hooks). The library browser, undo history, set
   files and the Knob are still copies in each app.
9. **Morph** (the TB-3's, byte-wise): v1 or later?

## 4. Phase 4 — library ✅

Built 2026-11-16 (see jv2080-design.md, Phases). Left over:
- [ ] Whole-bank `.syx` files (128 USER patches), if wanted (decision 1).
- [ ] The library has no keyboard shortcuts of its own beyond ⌘Z / ⇧⌘Z.

## 5. Phase 5 — controllers and packaging

- [x] CC learn (2026-11-16): CC ▾ in the top strip.
- [x] CC learn for the envelope points and the EFX drawings' handles (2026-11-24).
- [x] Launchpad: not wanted.
- [x] A packaged build, with the app's name and icon (2026-11-24). Unsigned, as the TB-3's: the first open needs
      right-click › Open.

## 6. Tests

- [x] **End-to-end tests** (`npm run test:e2e:jv2080`, 50 tests: editor 12, library 10, Performance 17, write 8,
      CC 3) against a fake JV with a stand-in controller.
- [x] A hardware mode (`npm run test:jv2080`, 2026-11-24) that restores the JV's patch afterwards; passing on the
      JV since 2026-11-25.
- [x] Edits from the JV's own panel coming back into the editor.
- [ ] Unit tests cover `core/`, the session rules, undo history, set files, CC targets and solo; the React
      components are covered only by the end-to-end tests.

## 7. Later, by decision

These were left out of v1 on purpose:
- importing JV-1080 / JV-2080 bank dumps;
- ~~Performance mode~~ (built 2026-12-08: the Performance tab; the JV's own USER performances are still left out);
- rhythm sets;
- system settings;
- expansion boards.

### A patch into a performance part (noted 2026-12-05, not planned yet)

**Superseded 2026-12-08** by [jv2080-performance-design.md](jv2080-performance-design.md), which has the decisions and the
build order. The notes below are the background.

Feasible, from the address map (manual p. 188–189):
- **The temporary performance holds a full patch for each part.** Part n's patch is at `02 0n 00 00` (n = part − 1,
  0–15), in the same layout as the patch-mode temporary patch at `03 00 00 00`: Common, then the four tones. So the
  editor's patch encoding works there with a different base address.
- **A part points at its patch by number.** Performance Part n (at `01 00 1n 00`, 0x1A bytes) holds Patch Group Type
  (offset 02), Patch Group ID (03) and Patch Number (04–05, nibbled). A saved performance keeps that reference, not
  the patch's contents.
- **User memory** holds 32 performances at `10 nn 00 00` and 128 patches at `11 nn 00 00`. Performance Common is at
  `01 00 00 00` (0x44 bytes).
- **Sound Mode** (System Common `00 00 00 00`: PERFORMANCE, PATCH, GM) switches the JV into Performance mode.

Two levels:
1. **Temporary: no memory writes.** Switch the JV to Performance mode and send the patch to part n's area. The part
   plays it until another performance is chosen or the JV is turned off. The same change of base address would let
   the editor edit a part's patch in place as well. Suggested first step: a **Send to part…** item on the patch's
   and a slot's menu, choosing the part and whether it becomes the EFX source.
2. **Kept in a saved performance: needs USER memory writes** (decision 2 above). The patch goes into a USER patch
   slot, the part's patch number points at it, and the performance is written to a USER performance slot (or saved
   with WRITE on the JV's panel).

Things to know:
- A performance has **one EFX** for all its parts, from the part its EFX-A Source names, plus its own chorus and
  reverb. A patch in a part plays its tones, but its EFX applies only if that part is the EFX source; the editor could
  offer to set it.
- **Part 10** is normally the rhythm part.
- To check on the bench: whether the part areas take DT1s while the JV is in Patch mode, or only in Performance mode.

### USER patches: backup and writes (designed 2026-12-06, not built)

**Superseded 2026-12-08** by [jv2080-performance-design.md](jv2080-performance-design.md), which has the decisions and the
build order. The notes below are the background.

The answer to decision 2. It's little data: a patch is 74 + 4 × 129 bytes (about 590), so all 128 USER patches are
about 75 KB, and every backup can be kept.

- **Reading USER is silent.** USER patches have their own addresses (`11 nn 00 00`), so RQ1 reads them without a
  program change: the temporary patch and the sound are untouched. A full pull is about 1,150 RQ1s, likely a minute or
  so. It also gives the preset picker the real USER names.
- **Back up USER.** A button pulls the bank and saves it to the library (eg. `JV backups/USER 2026-12-06.syx`, a
  standard bank dump). The first backup is kept as the original. The app pulls a fresh one before any write.
- **A record per slot.** The app keeps the bytes it last read or wrote for each slot. The picker marks a slot as the
  same as the original, written from the editor, or changed since the app last saw it (eg. a WRITE on the JV's panel).
  It re-scans on connect or on request, and compares.
- **Write to USER nn…** A confirmation naming the patch being replaced, the write, then a read-back to check it
  landed, and the record updated.
- **Restore single patches** from any backup, with the same write and read-back. **No whole-bank restore:** the JV's
  factory reset puts back the original USER bank (manual p. 176).

To check on the bench first:
- that a DT1 to `11 nn` writes straight into USER memory (believed battery-backed RAM, so no wear), and whether the JV
  needs a pause between patches;
- whether the JV sends anything on a panel WRITE with Tx Edit Data on, so the app could follow writes live.

### Named patches and the patch library ✅ (built 2026-12-06)

**BROWSE** in the top strip opens the patch library (it replaced the JV BANK drop-downs, arrows and LOAD): the wave
library's panel (`ui/PickerPanel.tsx`) over the whole editor, with larger text, for all 768 patches: a search, the
JV's own patch categories with counts, and bank chips. A click chooses the patch on the JV and reads it in (an undo step, as a bank load); a double-click
chooses and closes.
- The names are in `core/presetNames.ts`, transcribed from the manual (p. 176–179). The factory USER patches are all
  PR-E patches, and the manual gives each one's PR-E number: all 128 agree, which checks both lists.
- **Categories** (`core/patchCategories.ts`) are the JV's own: a one-off scan of all 640 presets (2026-12-06) read
  each one's Category byte into `core/presetCategories.ts` (none is NO ASSIGN). Factory USER patches take their PR-E
  patch's. The scan also checked the names: 637 matched the transcription, three differed in spacing or case
  (PR-B 028 "101  Bass", PR-B 043 "HI-Ring Bass", PR-E 119 "2  0  8  0") and are now as the JV has them.
- **Choosing a patch** (`link/choosePatch.ts`) reads System Common first: Rx Program Change and Rx Bank Select must
  be on, and the program change goes on the JV's own Patch Receive Channel (MIDI ▾ follows it). Then the JV must say
  it holds the patch asked for (System Common 02–05) before it's read in; otherwise an error, and nothing is read or
  learnt. Group IDs, read from the JV on 2026-12-06 (not in the manual): USER 1, PR-A 3, PR-B 4, PR-C 5, GM 6, PR-E 7,
  with Patch Group Type 0. (Before this, the editor sent on channel 1 by default while the studio JV takes channel
  6: nothing changed, and every patch clicked was "learnt" as the one already loaded.)
- **What a load reads back is learnt** and kept (`editor/useKnownPatches.ts`): a USER patch's name where it differs
  from the factory's (`jv2080.learntNames`), and any patch's Category byte unless NO ASSIGN (`jv2080.learntCategories`).
  The keys from before the check are dropped. The silent USER scan above would name every USER slot at once.
- While the library is open its list stays put: a patch whose category a load reveals (now only a changed USER
  patch) stays where it was found, tagged "→ ETHNIC" (say), until a filter changes.
- [x] Do presets carry a Category? Yes, every one (the scan above).
- [ ] A patch chosen on the JV's panel (Tx Edit Data) isn't learnt from yet: its DT1 names the bank and number (group
      IDs above), so it could be.
- [x] The names, checked against the JV by the scan above.

## 8. Docs housekeeping ✅

Done 2026-11-16: the design's status and phases, jv2080-not-in-editor.md's note on the patch name, and PLAN.md.
