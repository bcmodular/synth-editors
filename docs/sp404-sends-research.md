# SP40MORE: pad sends to the FX buses (research, 2026-12-10)

The aim: set a send level from any pad to any FX bus from SP40MORE, ideally read back too, and perhaps get the
SP-404's own effect changes back into the app. Roland's firmware has no sends (a pad plays into DRY, BUS 1 or BUS 2,
`docs/sp404-design.md` › Pad mixer). [MIDI Conductor](https://loopcartographer.com/) 0.7.5, released today, adds them.
This note says what MIDI Conductor is, what can be built on it, and the options. Nothing here has been tried on the
SP-404.

## What MIDI Conductor is

- A patch to Roland's firmware 5.52 (`SP404MKII_APP1.bin`), built on top of
  [DOOM OS](https://klangfeldlabs.com/doom-os/) 0.7.4, which it includes. One author each: MIDI Conductor is by
  danielmcc123, DOOM OS by Quintus Oostendorp (Klangfeld Labs). MIDI Conductor is tested on one unit.
- **Neither publishes source.** Both GitHub repositories
  ([doom-os-midi-conductor](https://github.com/danielmcc123/doom-os-midi-conductor),
  [doom-os](https://github.com/klangfeld-labs/doom-os)) hold a web page, a manual and a browser patcher that carries
  only the bytes that differ from Roland's file. There is no code to fork.
- Licences:
  - DOOM OS: free to use; changing it, or copying or imitating its code or screens, needs written permission, and
    the licence says this holds "however the material was obtained, taking DOOM OS apart included".
  - MIDI Conductor's own work: PolyForm Shield 1.0.0. Changes are allowed, except for a product that competes with
    it. Its patch contains DOOM OS, used with the DOOM OS author's permission, which doesn't pass on to us.
- What the patches look like (from the patch files' record tables, applied to the stock 5.52 in `~/Downloads`; I
  didn't disassemble either patch):

  | | Roland 5.52 | DOOM OS 0.7.4 | MIDI Conductor 0.7.5 |
  |---|---|---|---|
  | `APP1` size | 2,652,672 | 3,173,824 | 3,611,648 |
  | Places changed inside Roland's code | | 188 (1,373 bytes) | 248 (1,883 bytes) |
  | Code added after it | | about 520 KB | about 960 KB |

  So both work by small hooks in Roland's code that jump to new code appended to the file, and the SP-404 installs
  an `APP1` of a different size: the updater doesn't appear to check a signature. `APP0` is untouched, which is why
  installing Roland's files again undoes it.
- `~/Downloads/sp404mk2_sys_v552/SP404MKII_APP1.bin` (3 October) is already a DOOM OS 0.6 image (build 0C34), not
  Roland's. The stock file is in the `.zip` beside it. I don't know what is on the SP-404 now.

## What its sends are

From the 0.7.5 manual (SENDS and ROUTING, The CC MAP):

- Every **track** of the DOOM OS pattern on screen (T1–T16) gets three sends, 0–127: **B1** (into BUS 1), **B2**
  (into BUS 2) and **B3** (into the master effects, BUS 3 then BUS 4), on top of where the track already plays. A send
  follows the track's level; a muted track sends nothing. An **ALL** column is a master level per send.
- ROUTING chooses how the buses are chained (the SP's Routing A or B, each with the option of BUS 1 and 2 going past
  the master effects) and where the input goes (DRY or BUS 1–4).
- Send levels, layout and input bus are saved with the project.
- **They apply inside DOOM OS only.** On the SP's own screens the SP's Routing setting is back.
- **They can be set over MIDI.** A "route to the SP" has a CC MAP: each mapping turns one incoming CC into one
  setting of a track: mixer LEVEL, PAN, BUS, MUTE, SOLO; EQ; a MIDI FX setting; `SEND BUS 1`, `SEND BUS 2`,
  `SEND MASTER`; and `ALL SENDS B1/B2/B3`. Routing takes MIDI in from the DIN input and from USB. A project holds 256
  mappings. Mapped dials wait to pick up the current value unless PICKUP is off.
- **Nothing comes back.** MIDI goes out of the DIN output only (not USB), and the manual describes no way to ask for a
  value. With MIDI Performance Banks on, the six CTRL dials send CC out of the DIN output and stop moving the SP's
  own effect.

So it is sends per track (16 in the pattern on screen), not per pad (160), and only while DOOM OS's page is up.

## Options

### A. Use MIDI Conductor as it is, and drive its CC MAP from SP40MORE (recommended first step)

SP40MORE sends CCs over USB MIDI on a channel set aside for it; a route to the SP maps them to the sends.

- 16 tracks × 3 sends = 48 mappings, plus 3 for ALL: well inside 256. Adding LEVEL, PAN, BUS and MUTE for 16 tracks
  takes it to 115.
- The app gets a SENDS view: 16 strips × B1/B2/B3 and the ALL column, with scenes as the mixer has.
- One way: the app can't read the sends, so it remembers what it last sent per project, as the FX half does.
- Set-up on the unit, once per project: a device for the app, the route, the mappings (made by "learning" each CC,
  which the app can send one at a time on request), PICKUP off.
- Cost: no firmware work; a few days in the app. Risk: the SP-404 runs a one-person, one-unit patch.
- To check on the unit before building anything (an hour):
  1. Does a CC arriving over USB reach a route's CC MAP, and move `SEND BUS 1` on a track?
  2. With PICKUP off, does a value land at once, without a jump or zipper noise?
  3. Do SP40MORE's two links still work under MIDI Conductor: the FX CCs on channels 1–5, and the pad mixer's serial
     protocol (worked out on stock 5.52)? What does the firmware check read?
  4. Do sends stay audible when the SP's own effect screen is brought up from ROUTING?

### B. Ask MIDI Conductor's author for a host interface (recommended alongside A)

The firmware already holds the send table and already parses MIDI. What we'd ask for is small for the author:

- set and **get** for sends by SysEx or NRPN (track, send, level), and a dump of all of them;
- a notification when a send changes on the unit (so the app follows the SENDS screen);
- the same for the effect on each bus (number, on/off, the six dial values), which MIDI Conductor already stores per
  project for BUS 3 and 4: that is the bidirectional FX the stock firmware can't give;
- CC out over USB as well as DIN.

The author is active (0.7.5 went through at least nine betas) and asks for feedback at `beta@loopcartographer.com`. A desktop
editor doesn't compete with a firmware patch, and it would be a showcase for the patch. This is the only route to
proper read-back that doesn't mean writing firmware. I can draft the message; sending it is yours.

### C. Our own cut-down patch on Roland 5.52

What it would be: a hook where a pad's voice is mixed into its bus that adds scaled copies into the other buses, a
table of 160 × 3 levels, and new commands on the serial link to set and read them (which would also be the place to
add effect read-back).

- Technically plausible: the SP-404 installs modified `APP1` files, and both existing patches work through a few
  hundred small hooks.
- But there is nothing to cut down. With no source, and with licences that rule out reusing or imitating either patch
  (DOOM OS's names disassembly), it means working out Roland's firmware ourselves from the stock binary: its audio
  mix loop, pad parameter store, project file and serial command table. That is weeks of reverse engineering before
  the first sound, for one firmware version, redone at each Roland update.
- It couldn't run together with DOOM OS or MIDI Conductor (they hook the same code), so it would cost you those.
- Modifying Roland's firmware is outside Roland's licence, and publishing a patch in this public repository carries
  that with it. A mistake in the audio path can hang the unit; reinstalling Roland's files should recover it, since
  `APP0` isn't touched, but that isn't something I can promise.
- I'd only consider this if A doesn't work on the unit and B gets a no.

### D. The SP-404's dials as a controller for SP40MORE (bidirectional FX, of a sort, with A)

With MIDI Performance Banks on, the CTRL dials send CC out of the DIN output instead of moving the effect. If the
SP-404's MIDI OUT goes to an H12 input, SP40MORE can take those CCs through CC learn and move the effect itself (and
its own screen) over USB. The dial then drives the app, and the app drives the effect, so the two agree. It doesn't
cover choosing an effect or the effect on/off keys on the unit, and it gives up the banks' use for other synths.
Untested; it needs check 3 above to pass.

## Polecat SD: sends per pad, on the SP-404's own screens (added later the same day)

[Polecat SD](https://polecatplugins.com/) (Jeremy Murray-Wakefield, Digital Pragmatics) is a third patch: Roland 5.52
with MIDI Conductor, and its own additions on top. It is free, closed and under its own licence (personal use, no
passing on a patched file, no taking its code apart). Read from its site and manual only; nothing tried.

| | MIDI Conductor's sends | Polecat SD's sends |
|---|---|---|
| Per | DOOM OS track (T1–T16 of one pattern) | pad, in all ten banks |
| Where they work | inside DOOM OS only | the SP-404's normal screens (DOOM OS instrument pads get none) |
| Buses | BUS 1, BUS 2, master effects | BUS 1, 2 and 3; 0–127, after VOLUME and PAN |
| Which pads send | every track | pads with BUS FX off; pads on BUS 1 or 2 don't; Send 3 is ignored with DRY routing on BUS3 |
| Set on the unit | SENDS screen | PITCH/SPEED, then ROLL to SENDS, CTRL 1–3 |
| Set from outside | CC MAP (USB or DIN) | nothing documented |
| Stored | in the project | `PADSEND.BIN` beside the project's `PADCONF.BIN`, about 2 s after the last change |

This is the closer match to "any pad to any FX bus". Its other additions include ten stereo USB outputs for pads
(no pad sends while that device is streaming).

The same author publishes [SP-404 Drive](https://github.com/Jeremy-MW/sp404-drive) (GPL 3, Rust): it shows the
SP-404's internal storage and card as a drive, over the same USB serial port SP40MORE already uses for the pad mixer
(0582:02E7, 921600 baud), with the file calls of SparkyMK2's protocol (open, read, write, readdir and so on). Its
`docs/device.md` describes the link in prose: one program at a time on the port, a host session that times out after
about 2.2–2.5 s, writes to Internal changing the unit's live state, some files read only when a project loads, and a
warning that closing the port can freeze the unit. Both it and SparkyMK2 are GPL, so for SP40MORE they stay
documents to read, not code to copy.

### E. Polecat SD's sends, read through the file link

SP40MORE's serial link has no file calls yet (it reads pad blocks and sets parameters). With them added, the app
could read `PADSEND.BIN` and show every pad's three sends: real read-back, a couple of seconds behind the dials. What
is not known:

- The layout of `PADSEND.BIN`. It is the author's format; ask rather than work it out.
- Whether a `PADSEND.BIN` written by the app is taken up while the project is loaded, or only on the next load.
  If only on load, setting sends from the app is not live.
- Whether a pad's sends can be set by any message (serial or MIDI). The manual names none.
- Whether Roland's serial messages that SP40MORE uses behave the same under the patch.

So E gives read-back first and live setting only if the author adds or reveals a message for it. The author already
publishes an open tool for this serial link, which makes that request a reasonable one
(support@polecatplugins.com).

## Recommendation

1. Decide which patch, if any, goes on the SP-404. Polecat SD includes MIDI Conductor, so it keeps A and D open and
   adds sends per pad; C is the only route with neither, and it is the expensive one.
2. If Polecat SD: install it, set some sends on the unit, and check that SP40MORE's FX and pad-mixer links still
   work. Then run the four checks under A for the DOOM OS side.
3. Write to Polecat SD's author (E): the layout of `PADSEND.BIN`, whether it can be written live, and whether a
   set/get message for a pad's sends could be added. Write to MIDI Conductor's author (B) only if the DOOM OS track
   sends matter too.
4. Build the SENDS view once: 160 pads by three sends. Fill it from `PADSEND.BIN` (E); send through whichever
   route the answers allow.
