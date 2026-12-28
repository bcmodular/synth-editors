# JV-2080 editor — writing USER patches, and the Performance tab (design)

Decided with the user on 2026-12-08. **Built the same day, in a first version: see "Where it stands" at the end**,
which also has what the JV showed on the bench and what is still to do. Where that section and the design above it
differ, that section is how it is. It follows [jv2080-design.md](jv2080-design.md) and
replaces two notes in [jv2080-remaining.md](jv2080-remaining.md): "USER patches: backup and writes" and "A patch
into a performance part". Addresses are from the manual, p. 188–189.

## Decisions

| Question | Decision |
|---|---|
| Parts for channels 6–9 | **Parts 6–9** (part = channel, the JV's default). Drums on channel 10 are **part 10**, the only part that holds a rhythm set. |
| Where performances live | **In the app.** The chosen one is sent to the JV's temporary performance. The JV's 32 USER performances are never written. |
| The JV's own performances | **Left out.** They stay reachable from the JV's panel. |
| Editing a part's sound | **Pick and mix only.** A patch's sound is edited on the Patch tab. (Since 2026-12-09, selecting a part opens its patch there.) |
| What a part can play | **A JV patch** (bank and number) **or a library patch**, sent whole into the part. |
| Mixer | **A desk with sub-mixes**, like the SP-404 app's: part strips, EFX A / B / C buses, chorus and reverb, and the MIX, DIR 1 and DIR 2 outputs. |
| Bus effects | **Edited on the bus**, with the Patch tab's EFX editor. |
| The JV's mode | **Follows the tab.** |
| Writing a patch | **WRITE** beside BROWSE: the patch library as a USER slot picker, with a name field. |
| Backup before writing | **All 128 USER patches read once, up front.** Single patches can be restored; no whole-bank restore (a factory reset does that). |

## 1. Writing a patch to a USER slot

### Backup

- **The first WRITE asks for the backup.** "Before the editor writes to the JV, it reads all 128 USER patches and
  keeps them. About a minute; the sound doesn't change." Reading USER is silent: the patches have their own
  addresses (`11 nn 00 00`), so RQ1 reads them without a program change. About 640 RQ1s.
- The backup is kept in the app's data folder (not the library, so it can't be deleted by accident) as **the
  original**: 128 patches, about 75 KB, with the date. It is never overwritten. A **Back up again** action adds a
  dated copy beside it.
- **A record per slot**: the bytes the app last read or wrote. From it the library marks a USER slot as *original*,
  *written from the editor*, or *changed on the JV* (differs from the record at the last read).
- The backup also gives every USER slot its real name and category at once, in place of learning them load by load.

### Write flow

1. **WRITE** in the top strip, beside BROWSE. It opens the patch library (`PatchLibrary`) in a write mode: the title
   is "WRITE TO USER", the bank chips are gone (USER only), and a **name field** sits at the top: 12 characters,
   the JV's character set, filled with the patch's current name. Search and categories still work, to find a slot
   that can go.
2. Each slot shows its number, its current name and its mark (original / written / changed).
3. A click asks: **"Replace USER 017 Big Strings with Acid Pad?"** with WRITE and CANCEL.
4. The app then: reads the slot once more and compares it with its record (if it changed on the JV, it keeps that
   copy too and says so); sends the patch to `11 nn 00 00` (Common, then four tones, each tone in two packets,
   20 ms apart); reads it back and compares; updates the record, the learnt name and category.
5. A toast says "Written to USER 017", or what went wrong. A failed read-back leaves the record alone and says the
   slot may be half-written.

The name typed is set on the edited patch as well (one undo step), so the editor and the slot agree.

### Restore

A USER slot marked written or changed has **Restore original…** on its right-click menu in the library (browse or
write mode): the same confirm, write and read-back, from the original backup. Later backups are restored from by
opening them as a bank (not in the first build).

### To check on the JV first

- A DT1 to `11 nn` writes straight to USER memory, with no WRITE on the panel and no Protect setting in the way.
- Whether the JV needs a pause between patches, or after a write before the read-back.
- Whether the slot that is the current patch sounds different straight away, or only after it is chosen again.

## 2. The Performance tab

Two tabs at the left of the top strip: **PATCH** and **PERFORMANCE**. PATCH is the editor as it is now.

### The JV follows the tab

- **To PERFORMANCE:** the app sets Sound Mode (System Common `00 00 00 00`) to PERFORMANCE and sends the current
  performance to the temporary performance (`01 00 00 00`).
- **To PATCH:** Sound Mode back to PATCH, and the edited patch is sent to `03 00 00 00` again, since a mode change
  reloads the JV's stored patch.
- If the mode is changed on the JV's panel, the app shows a strip "The JV is in Patch mode" with a button to
  switch it, and doesn't send performance edits meanwhile.
- With no JV connected the tab works offline, as the Patch tab does.

### A performance, as the app keeps it

- **Name** (12 characters).
- **Five parts**: 6, 7, 8, 9 and 10. Each: on/off, sound, level, pan, coarse and fine tune, key range (low, high),
  routing, send level, chorus send, reverb send.
- **A part's sound** is one of:
  - a JV patch: bank and number (for part 10: a rhythm set);
  - a library patch: its 590 bytes, copied into the performance with its name and the library path it came from.
    Copied, so a performance doesn't change when the library file does; **Update from library** re-copies it.
- **Three buses** (EFX A, B, C): effect type and its 12 parameters, output, level, chorus send, reverb send.
- **Chorus** and **reverb** settings.
- Files: one performance per `.jvperf` (JSON) in the library, in a "Performances" folder by default, listed in the
  library sidebar when the tab is open. New, Duplicate, Rename and Delete as for patches.

### What is sent

Sending a performance writes, with read-back of nothing (it's all temporary):

- **Performance Common** `01 00 00 00` (0x44 bytes): name, the performance's own EFX block, chorus, reverb, the EFX
  A / B / C sources, Keyboard Range Switch ON (so key ranges apply), Clock Source SYSTEM.
- **Parts 6–10** `01 00 15 00` … `01 00 19 00` (0x1A bytes each): Receive Switch, MIDI Channel = the part's number,
  patch group and number, level, pan, tune, Output Assign, Mix/EFX Send, chorus and reverb send, key range,
  Output Select (A / B / C).
- **Every other part** (1–5, 11–16): Receive Switch OFF. Nothing else on them is touched, apart from the two the
  buses use (below).
- **Library patches**: the patch to that part's temporary patch, `02 0n 00 00`, after the part's own block.

Edits send only the DT1 for the control moved, through the existing pacer.

### The mixer

The tab is one desk, left to right, in the Patch tab's mixer style (`editor/Mixer.tsx`) and the SP-404 app's
layout:

```
 PART 6   PART 7   PART 8   PART 9   DRUMS 10 │  EFX A   EFX B   EFX C  │  CHORUS   REVERB  │  MIX  DIR 1  DIR 2
```

- **Part strip:** ON; the sound's name (a click opens the patch library to choose; a library patch is dragged on
  from the sidebar); level fader; pan; chorus and reverb send; **routing** as a segmented switch: DRY (MIX),
  EFX A, EFX B, EFX C, DIR 1, DIR 2, and PATCH (the tones' own output settings); send level; tune (coarse, fine);
  key range (two note fields, or drag on a small keyboard). Part 10 is labelled DRUMS and chooses from the rhythm
  sets.
- **Bus strip (EFX A / B / C):** the effect's name (a click opens the effect chooser), its parameters in the Patch
  tab's EFX view under the desk for the selected bus, output (MIX / DIR 1 / DIR 2), level, chorus and reverb send.
  **Copy from part…** fills the bus from a part's patch EFX.
- **Chorus and reverb:** the Patch tab's views (`ChorusReverbViews.tsx`) on the performance's settings; chorus
  output MIX / REVERB / MIX+REV.
- **Outputs:** MIX, DIR 1 and DIR 2 as end columns that light when something is routed to them. The JV has no
  output levels to set.
- Colours follow the route, as on the SP-404 desk: a part strip takes the colour of the bus or output it feeds.
- Mute and solo per part, done with Receive Switch (solo is not stored).

### Three editable buses from one EFX block

The JV's performance holds **one** set of EFX settings. Each of EFX A, B and C takes its effect from a *source*:
PERFORM (that one set) or a part's patch (1–9, 11–16). So three different effects need three sources. The app's
answer:

- **EFX A** = PERFORM: the performance's own block.
- **EFX B** = part 15's patch, **EFX C** = part 16's patch. Those parts have Receive OFF and play nothing; the app
  writes only the EFX fields of their temporary patches (`02 0E 00 00`, `02 0F 00 00`, Patch Common EFX type,
  parameters, output and sends). The user never sees parts 15 and 16.

This rests on a bench check (below). If a silent part can't be an EFX source, the fallback is that B and C borrow
from two of parts 6–9, shown on the bus as "from PART 7", and editing the bus edits that part's copy of its patch.

### Rhythm sets

Part 10 picks a rhythm set by name: USER 1–2 and the preset sets, names from the manual and checked against the
JV, in the patch library's panel with a short list. No rhythm editing.

### To check on the JV first

1. Does setting a part's Patch Group / Number by DT1 load that patch into the part, or is a bank select and program
   change on the part's channel needed? (The part's Receive Program Change Switch covers the second way.)
2. The group IDs for rhythm sets, read from the JV as the patch ones were.
3. Does a DT1 to `02 0n` change what part n plays, in Performance mode? And is it replaced if the part's patch
   number is written afterwards (which fixes the order of sending)?
4. Can a part with Receive OFF be an EFX source, with its EFX edited through `02 0n`?
5. What the JV does on a Sound Mode DT1: does it reload its last performance over the temporary one (so the app
   sends after a pause), and does it send anything with Tx Edit Data on?
6. Does the JV keep the temporary performance when it's switched to Patch mode and back?

## Build order

Each step leaves the app runnable and is committed on its own.

1. **USER backup:** the silent read of 128 patches, the original kept, the per-slot record, marks in the patch
   library. Read-only, so safe to try on the JV at once.
2. **WRITE:** the write mode of the patch library, the name field, confirm, write, read-back; then Restore
   original. Bench checks first, on one slot the user names.
3. **Performance core** (`src/core/performance.ts`, pure, with tests): the Common and Part parameter tables from
   p. 189, encode / decode, the `.jvperf` format, the DT1s for a whole performance and for one edit. The fake JV
   learns Sound Mode, the temporary performance and the part patch areas.
4. **Bench checks 1–6**, with a throwaway script, and the design corrected from what they show.
5. **The tab and the desk:** tabs, mode following, part strips with JV patches, level / pan / sends / routing.
6. **Buses, chorus and reverb**, reusing the EFX editor and views.
7. **Library patches in parts**, the performance files in the library sidebar, rhythm sets.
8. **Tune and key range**, mute and solo, the help copy.

## Not included

- The JV's USER performances and USER rhythm sets (never read or written).
- Parts other than 6–10 as playable parts; voice reserve; the per-part transmit settings.
- Editing a part's patch in place, and rhythm set editing.
- Whole-bank restore.

## Where it stands (2026-12-08)

### Built

- **USER backup, WRITE and Restore original** (`core/userBank.ts`, `link/userBank.ts`, `editor/useUserBank.ts`,
  `PatchBrowser.tsx`, `WriteLibrary.tsx`), as designed. The backups folder is `USER backups` in the app's data
  folder: `USER original.syx` (written once; the main process refuses to replace it), `USER record.syx`,
  `USER written.json`, dated copies from later backups, and `USER nnn before <date>.syx` for a slot that had changed
  on the JV when it was replaced.
- **The real JV's USER bank is backed up**: read through the app on 2026-12-08 (43 s, no DT1 sent) and put in the
  app's backups folder as the original. All 128 names are the factory's.
- **Written on the real JV, once** (2026-12-08, a slot the user named): USER 128 "Sci-Fi FX x4" was replaced through
  the app's WRITE under the name "WRITE TEST", read back from the JV with that name, USER 127 was untouched, and
  Restore original put back bytes identical to those read before. The automated tests (`e2e/write.e2e.ts`) still
  run against the fake JV only.
- **The Performance tab** (`core/performance.ts`, `core/performanceFile.ts`, `src/performance/`): tabs in the top
  strip, the JV's mode following the tab, the desk (parts 6–9 and DRUMS 10, EFX A / B / C, chorus and reverb
  returns, outputs), the chosen bus's effect and the chorus and reverb under it in the patch editor's own sections,
  JV patches from the patch library, rhythm sets, FROM EDITOR and library patches dropped on a part (sent whole),
  COPY FROM a part's patch to a bus, mute and solo, tune and key range. Run on the real JV: the mode, the five
  parts' patches, the other parts off, a level, a route, FROM EDITOR and a bus B edit all read back as sent, and the
  JV's own temporary performance and mode were put back after.

### Found on the JV (bench, 2026-12-08)

1. **Writing a part's Patch Group ID and Number by DT1 loads the patch into the part.** Group IDs are those of Patch
   mode (USER 1, PR-A 3, PR-B 4, PR-C 5, GM 6, PR-E 7). Writing the number alone works too.
2. **Rhythm sets on part 10** use the same group IDs, two per group: USER HouseDrumSet, JazzDrumSet1; PR-A
   PopDrumSet 1, 2; PR-B PowerDrumSet, RaveDrumSet; PR-C JazzDrumSet2, OrchDrumSet; GM GM Drum Set, BrushDrumSet;
   PR-E PowerDrmSet2, PowerRaveSet. Group 2 answers "<<No media>>" (the card).
3. **A DT1 to `02 0n` changes the part's temporary patch**, and it stays through other part edits. Writing the
   part's patch number again loads the stored patch over it: so a library patch is sent after its part's block.
4. **The EFX sources take parts 15 and 16** (values 14 and 15) with those parts' Receive off, and the EFX fields of
   their temporary patches can be written. *Not checked by ear:* whether EFX B and C then sound as set.
5. **Sound Mode by DT1 works**; the JV answers again within about a second. Reads straight after are right.
6. **Both temporary areas survive a change of mode and back**: the patch editor's patch is still there after a
   visit to Performance mode, and the temporary performance after a visit to Patch mode.

Also: Performance Common's EFX, chorus and reverb bytes (0D–2C) are Patch Common's (0C–2B) one byte on, which is
what lets a bus be edited with the patch editor's sections. A factory part has its Mix/EFX, chorus and reverb sends
all at 127, so those are the defaults: the part's sends scale the patch's own.

### Different from the design above

- **Performances are `.jvperf` files in the library** (built 2026-12-09, see "Next" below), not the editor's own
  storage. The editor remembers the performance that was open (`jv2080.performance`) across runs.
- **Parts start DRY**, not AS PATCH: with AS PATCH a patch's tones that go to its EFX would meet EFX A's effect
  rather than the patch's own. COPY FROM on a bus brings a patch's own effect over.
- Each changed byte goes as its own DT1 (a patch's group and number together); choosing another performance sends
  the whole of it, paced.

### To do

- [ ] **Listen**: EFX B and C from the silent parts 15 and 16 (finding 4). If they don't sound, the fallback in
      "Three editable buses from one EFX block" applies.
- [x] The first write to the real JV's USER memory and Restore original on it (USER 128, above). The three checks
      under "To check on the JV first" in section 1 are still open.
- [x] Undo on the Performance tab (2026-12-28): UNDO, REDO and ⌘Z / ⇧⌘Z act on the performance there (each edit a
      step, one drag one step), and the JV is sent what differs. Opening another performance or a new one clears the
      steps. SOLO isn't a step (it isn't part of the performance).
- [x] The strip for the JV's mode (2026-12-28, `performance/useJvMode.ts`): "The JV is in Patch mode" on the
      Performance tab, with **SWITCH TO PERFORMANCE MODE**, which sends the whole performance again; performance edits
      aren't sent meanwhile. On the Patch tab, the JV found in Performance (or GM) mode shows the same strip with
      **SWITCH TO PATCH MODE**. The mode is read when the ports are known and when the window comes to the front, and
      heard in any DT1 the JV sends for it. *To check on the JV:* whether it sends one when the mode is changed on its
      panel (Tx Edit Data on); if not, the strip appears when the window next comes to the front.
- [x] **BACK UP AGAIN** in the write panel (2026-12-28): reads the bank once more, so the slots show what the JV holds
      after a WRITE on its panel, and keeps a dated copy.
- [x] The desk's colours following the route (2026-12-28): a part's strip takes the colour of the bus or output it
      feeds, grey for AS PATCH.
- [ ] Renaming or moving a performance file in the library while it is open leaves the open performance pointing at
      the old path (the same as for sets): SAVE would write the old name again.
- The backup also gives every USER slot its real name and category at once, in place of learning them load by load.

## Next (designed 2026-12-08, built 2026-12-09)

Decided with the user, built in this order (each step tested against the fake JV; not yet tried on the real one).

What differs from the plan below: a library patch goes to the selected part on a **double-click** (as on the Patch tab,
where a single click only picks a folder), not a single click; the performance's **name** (sent to the JV) is edited in
the tab's header, its **file** name in the sidebar; the help drawing is shared by the three (i)s (desk, EFX buses,
returns), which differ in their rows and notes; the manual's pp. 28–31 are the source for the routing. The category
picker was also checked on the real JV only through the write test of 2026-12-08 (without a category).

### 1. A category when writing to a USER slot

- The WRITE TO USER panel gets a **category picker** beside the name field: the JV's categories (`PATCH_CATEGORIES`,
  Patch Common `patchCategory`, byte 0x49), starting at the edited patch's own.
- The category chosen is written with the patch, and set on the edited patch with the name (one undo step), so the
  editor and the slot agree. The slot is then filed under it in the patch library (the record already feeds
  `knownWithUser`).

### 2. Performances as files, and the sidebar

- **One `.jvperf` file per performance in the library folder**, beside `.jvset` files: JSON, read through
  `performanceFrom`. The performances in the editor's storage (`jv2080.performances`) are dropped, not moved.
- **Saving is as for sets**: SAVE and SAVE AS, a mark while there are unsaved changes, and Save / Discard / Cancel
  before another performance is opened.
- **The sidebar on the Performance tab**: a list of the library's performances at the top (in place of the header's
  drop-down), then the patch library browser as on the Patch tab. The 16-slot set isn't shown there; it is back on
  the Patch tab.

### 3. Patches onto parts

- **Drag** a library file onto a part strip.
- **Click**: with a strip selected, a click on a library file loads it into that part.
- **The strip's patch chooser gets a SET tab**: the open set's 16 slots, beside the JV's patches and the library.
- **A part keeps its own copy and remembers its source** (the file's path, or the set and slot). When the source's
  patch differs from the copy, the strip offers **Update from library**. A source that has moved or gone leaves the
  copy playing and no offer.

### 4. Help

An (i) on each section, opening its help beside a working copy of the section, as on the Patch tab
(`editor/help/`). The text is from the manual.

- **Desk**: a **live signal-flow diagram** drawn from the performance as it is now: each part through its output
  assign (MIX, EFX, DIR 1/2, PATCH) and sends to the buses, chorus, reverb and outputs. It follows route and send
  edits as they are made, and hovering a part lights its path. With it: parts, channels and modes (Performance and
  Patch mode, part = channel, key range, what the tab does to the JV on opening and leaving).
- **Buses**: what EFX A, B and C are, how the JV takes B and C from parts' patches (here parts 15 and 16), and what
  that costs.
- **Returns**: the performance's chorus and reverb and their routing, against a patch's own.
- The outputs section has no help of its own: the desk's diagram ends at the outputs.
