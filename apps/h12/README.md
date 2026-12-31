# H12 Target Switcher

Picks one target synth for the Launchkey 49 Mk4 and the DOREMIDI pedal by writing routing and mapper settings to the
CME H12MIDI Pro over SysEx. Requirements: [docs/h12-spec.md](../../docs/h12-spec.md).

The app has a **read-only check** of the H12, **target switching**, **sync modes**, the **OXI's routes to the Mac** and the
**clock guard** (the only parts that write to the H12), a **MIDI monitor**, a **clock forwarder** for the Launchkey's arpeggiator, and a
read-only **dump and rule check**. Two **AJAZZ decks** are its hardware switch: they choose the synth, open its
editor, and switch its channel on the Wing Rack and its tracks in Reaper between live and recorded. It has five tabs:

- **Deck** (shown at first): the two AJAZZ decks' keys and strips, drawn as the decks show them; a click does what a
  press on a deck does. Under them only problems and a line saying what the last press did.
- **Sync**: every device's sync mode at once, All External, and Start/Stop from the Nome II.
- **OXI**: whether OXI 1 and OXI 2 go to the Mac too, and Audition drums;
- **MIDI monitor**: the log, and **Enable**, the H12's copy to the Mac.
- **Device status**: the H12 check with the backup (**Back up now**, **Restore**), the AJAZZ decks' connection and
  brightness (**Recheck decks** looks for them again, **Swap decks** swaps their sides), the Launchkey clock, and the
  dump with its rule check.

The window's position and size are kept between runs. If its display turns up after the app (a DisplayLink screen at
login), the window opens at the default place and goes back to its own when the display arrives. The synth chosen on
the left deck is kept too, so the right deck isn't blank at start-up.

## Read-only check

On start-up, and whenever the H12's ports come or go, the app:

1. sends the serial-and-firmware status request (`F0 00 20 63 0F 26 01 00 01 F7`) to each `H12MIDI-Pro` output in
   turn, Port 1 first, and stops at the first one that answers;
2. shows that port, the firmware (warning below 4.7) and the serial number;
3. reads the current preset (setting 4) and warns unless it is preset 1;
4. lists every problem: no answer, an error answer from the H12, or an answer with a wrong checksum.

It never writes a setting or sends an action. After power-up the H12's ports appear a few seconds before it answers
SysEx, so when no port answers the app asks again every 2 seconds, up to 5 times in all, before saying so.

## Target switching

The targets are in [src/targets.json](src/targets.json) (output port index, channel 1–16). The Deck tab lays them
out as the two AJAZZ decks' keys ([src/deck.json](src/deck.json), and [docs/h12-deck.md](../../docs/h12-deck.md)).
The left deck's rows 1–2 hold a key per device, and choosing one writes nothing: it shows the device's keys on the
right deck. There, **Keys → here** switches to it, with ▼ ▲ either side through the JV-2080's parts 6–10 (a target
can list `channels`) or the SP-404's modes, then **Pedal** (the pedal CC, on a number pad), and its sync modes in
row 2. **DAW** is in the left deck's bottom right. Beside the left deck's keys, its strip: the channel, the sync mode
and the H12's state.
**DAW** (off, in the code), chosen the same way, with its own **Keys → here**: the keys and the pedal reach no synth, for when the DAW or another app plays from the
Launchkey's own USB port. Off writes only the two inputs' routing (to nothing) and leaves the mappers as they are, so
the next target keeps the pedal CC. The key with a dot is the target the H12 is set to now, worked out by reading its
settings back. Keys → here for another (clicked, or pressed on the deck):

![The Deck tab: the keys on the JV-2080's channel 8](docs/images/targets.png)

1. reads the routing of MIDI In 2 (pedal), MIDI In 3 (Launchkey) and USB host 4 (LPK25), and mappers 18–23;
2. the first time ever, keeps those values as a backup, so **Restore** (Device status) can put them back; **Back up
   now** replaces the backup with what the H12 has then;
3. refuses unless the H12 is on preset 1;
4. writes only the settings that differ, each read back before the next, and stops at the first problem (an error
   answer, no answer, a bad checksum, or a value that reads back differently).

The H12 must be on firmware 4.x: on 5.0 or later the app doesn't switch, as 5.0 stores mappers differently (see
*CME's answers* below). The Launchkey's input is routed to the target's output only, and mappers 18–22 turn its channel 1 (Note On, Note Off,
CC, Pitch Bend, Channel AT) into the target's channel. The LPK25 (USB host 4) follows the Launchkey: the same routing,
and the same mappers, which take both inputs. The pedal follows the keys and mapper 23 turns its CC 11 on
channel 1 into the **pedal CC** on the target's channel. For now that is one CC for every target (11, expression, at
first), set with the **Pedal** key's number pad: **Set** rewrites mapper 23 for
the current target, and a switch keeps it. The app
reads it back from mapper 23, so it survives a restart. Nothing else on the
H12 is ever written: `core/switcher.ts` refuses any other setting. The backup is kept in the app's local storage
(separately for `npm run dev:h12` and a packaged build).

## The AJAZZ deck

![The left deck: the synths, the keys on the JV-2080, channel 8](docs/images/deck.png)
![The right deck: the JV-2080's keys](docs/images/deck-right.png)

Two AJAZZ AKP153E stream decks are the hardware switch: the same keys as the Deck tab, and a press on one does what
a click does. The app finds them over WebHID when they're plugged in (AJAZZ's own app must be closed), draws each key,
and redraws only the keys that change. Each key carries its maker's colour and lettering; your own maker or model
logos can go in `local/logos/` (gitignored, see docs/h12-deck.md). The Device status tab says which decks are
connected, and sets their brightness.

The left one chooses the synth (and its strip shows what the keys play) and the right one has the
chosen synth's keys: channel, pedal, sync, **Keys → here** (the Launchkey and pedal move only then) and **Launch App**,
which opens the TB-3, JV-2080, SP-404 or S-1 editor, or the maker's app for the TD-3-MO, TR-8S and OXI, on the
Iiyama screen and moves the pointer there (the SP-404 has Roland's app on a second **Launch App** key, marked maker's). Its bottom row
has **Playback**, which switches the synth's channel on the Wing Rack between the synth and its recording from the
DAW, and **All**, for every recorded channel (not yet tried on the Wing). The same press switches the synth's tracks
in Reaper between their MIDI lane and their Audio lane, over Reaper's web remote. **Swap decks** on the
Device status tab swaps the decks; one deck alone keeps its side, and the other's keys are in the window. The layout, the protocol and the first-time checks are in
[docs/h12-deck.md](../../docs/h12-deck.md).

## Sync modes

![The Sync panel: TB-3 and TR-8S on their own sequencers, the rest External](docs/images/sync.png)

One row per synth output (TB-3, JV-2080, TR-8S, the Thru5 group, S-1, SP-404, iPad), lit with the mode read back
from the H12:

- **Own sequencer**: clock and Start/Stop, so its sequencer runs with the Nome II;
- **External**: clock only, for when the OXI, Ableton or the keys play it;
- **Free**: nothing from the Nome II.

Each mode is a set of bits in the output's message filter (setting 2, index 30 + output): Song Position (9), Clock
(12), Start (13), Continue (14) and Stop (15). The app changes only those bits and keeps every other bit as the H12
has it; `core/switcher.ts` refuses a write that would change any other bit, or a filter not in `SYNC_SETTINGS`. A mix
of bits the app doesn't write shows as **custom**. The JV-2080 has no sequencer, so it offers External and Free only.

Until the Nome II's input (MIDI In 1, index 24) lets Start/Stop through, no device starts whatever its mode. **Let
Start/Stop through** clears bits 9 and 13–15 of that input's filter (never the clock bit), and only when every device
is External or Free, so nothing starts unexpectedly: **All External** first. **Block Start/Stop again** puts them
back. Like targets, the filters' previous values are kept before the first write; **Restore** puts them back too.

## The OXI's routes to the Mac

The **OXI** tab sends OXI 1 (its drums among them) and OXI 2 to the Mac as well as to the synths, on `H12MIDI-Pro Port 2`
and `Port 3`. **Audition drums** sends OXI 1 to the Mac *instead of* to the TR-8S, for the TR-8S Kit Loader; the right
deck has a key for it when the TR-8S is chosen. The H12 keeps these with the app closed, so while Audition drums is on
the app says so above every tab. `core/switcher.ts` refuses a write that changes any other route of the OXI's
(`OXI_SETTINGS`, docs/h12-spec.md › OXI to the Mac). Not yet tried on the hardware (2026-12-31).

## MIDI monitor

**Enable** (MIDI monitor tab: the copy to the Mac) also routes the Launchkey's and the pedal's inputs to USB-C virtual cable 8
(`H12MIDI-Pro Port 8`, which nothing else uses and which has no filters), so the Mac gets what the target gets,
after the mappers. Switching target keeps it on or off. The **MIDI monitor** panel logs, newest first by arrival time:

- **H12 → Mac**: that copy;
- **Launchkey**: what the keys play, from the Launchkey's own USB port;
- **Pedal**: what the pedal converter sends, from its own USB port;
- **App**: each target switch and its result, so a switch can be read against the channels before and after it.

![The MIDI monitor: the keys on channel 1, and the H12's copy on the JV-2080's channel 8](docs/images/monitor.png)

Clock and active sensing are left out. Turn the copy off when you're done: Ableton or another app
listening on Port 8 would get the notes too.

## Dump and rule check

**Read all** reads every routing (inputs 0–29), channel filter and message filter (0–59) and mapper (0–23) of the
current preset, read-only, and checks the rig's rules: clock only from MIDI In 1, channels 13–14 blocked on every
synth output, only channel 14 reaching the OXI. **Save JSON** saves the dump, in hex, for version control. There's no
restore from a dump yet.

Under it, the clock guard (docs/h12-spec.md › Clock guard): which inputs besides MIDI In 1 let clock through, and
**Block clock on them**, the one write here. It sets only the clock bit of those inputs' message filters (notes still
pass), reads each back, keeps the previous values in the backup (**Restore** puts them back), and reads the dump
again so the rule check shows the result.

## Launchkey clock

The Launchkey has no MIDI input, so the H12 can't clock its arpeggiator. While the app runs, it forwards clock, Start,
Stop and Continue from `Nome II Clock` to `Launchkey MK4 49 MIDI In` (never its DAW port), each message as it
arrives; nothing else is forwarded, and nothing from the Launchkey's own ports goes back to it. There's no switch: it
pauses while either port is missing and resumes when it's back. The **Launchkey clock** panel shows both ports and the
Nome II's tempo. Keep Ableton's Sync off for the Launchkey's ports, so it gets one clock only.

```bash
npm run dev:h12        # Vite dev server + Electron window
npm run test:e2e:h12   # Playwright against a fake H12 (real MIDI refused)
npm run test:h12       # the read-only check against the real H12
npm run readme:shots -w @synth-editors/h12   # retake the README screenshots against the fake H12
```

## Findings on the real H12 (firmware 4.7, 2026-11-16)

- **SysEx port:** `H12MIDI-Pro Port 1` (USB-C virtual cable 1) answers; the answer comes back on input Port 1. As
  the app stops at the first answer, the other lanes never get the request.
- **Firmware** 4.7; current preset 1 (Main).
- **Answer flags:** answers can have bit 4 of the command byte set as well as bit 6 (`0x51` for a status answer).
  CME says to ignore the high bits; the parser keeps only the low four.
- **Status 0x02 (USB device on a port) can't be used.** Whatever index is asked for, the answer has port 0 in byte 9,
  and its payload looks like raw memory (`64 0B 00 20` = 0x20000B64). Answers come doubled or truncated.
- **Host ports, checked in HxMIDI Tools instead:** U6MIDI Pro-1/2/3 are on host ports 1/2/3 (indices 0/1/2) and
  OXI ONE MKII-1/2/3 on 4/5/6 (indices 3/4/5), inputs and outputs alike. Since 2026-12-05 the LPK25 is on host port
  4 (index 3) and the OXI on 5/6/7 (indices 4/5/6), reserved again in HxMIDI Tools. All seven
  are reserved, so the numbers don't depend on the order the devices are found. CME's page calls these "USB-A
  host ports"; the sockets are USB-C and HxMIDI Tools calls them "USB-C Host".

- **Before the first switch** (read 2026-11-16): mappers 0–23 all hold the factory value, with no inputs enabled
  (words 4 and 5 zero): `7F007F00 7F007F00 00F00F0F 5A000187 0 0`. Word 3's top byte is 5A, firmware 4.x's init
  byte (see *CME's answers* below). The
  Launchkey's input (26) was routed to `2500000F` (U6MIDI Pro 1–3, OXI-1, MIDI Out 1, 3 and 6) and the pedal's (25)
  nowhere.

- **Mapper inputs:** CME's page puts the MIDI inputs in word 5 bits 16–21. The H12 doesn't read those: the first
  switch stored the mappers, but HxMIDI Tools showed them with no input, and the keys stayed on channel 1. Selecting
  MIDI In 3 on one of them in HxMIDI Tools changed word 5 from `00040000` to `04000000`, and nothing else. So the
  MIDI inputs are bits 24–29, the same numbering as the port index. CME confirmed it (below).

- **CME's answers to our report** (2026-11-19; their page is now version 1.1):
  - Word 5: MIDI In n = bit 16 + number of cables + n − 1, so bits 24–29 on the H12's 8 cables, on every firmware.
    Bits 0–7 are USB-C cables 1–8; in word 4, bit n is USB-C host port n + 1.
  - Status 0x02 is a firmware bug (the record isn't copied into the answer), to be fixed. Until then, the connected
    devices come from the reports: after Start reports (action 0x06) the H12 sends one record per connected device,
    then one per connection and disconnection.
  - **Word 3 depends on the firmware.** Before 5.0 the init flag is the whole top byte, 5A; from 5.0 it is 5 in
    bits 26–24 with bits 31–27 written 0. On 4.x, **if any mapper lacks 5A at power-up, the H12 resets every setting
    to factory defaults.** The app wrote flag 5 until 2026-11-19; it now writes 5A, refuses a mapper without it, and
    won't switch targets on firmware 5.0 or later (5.0 is in beta; the H12 stays on 4.7).
  - **It had already happened.** On 2026-11-19, after a power cycle, the H12 read factory values: MIDI In 2 routed to
    `0002FFFF` and MIDI In 3 to `0004FFFF` (every host port plus their own cable), and mappers 18–23 back to the
    factory value. Everything set up in HxMIDI Tools had gone with them, not only what the app wrote.

## Findings on the Launchkey 49 Mk4 (2026-11-16)

- **The arpeggiator follows clock sent to its USB MIDI port** (`Launchkey MK4 49 MIDI In`), both generated by the
  app (a test since removed) and forwarded from the Nome II: changing the tempo changes the arpeggio rate. Forwarding through Web MIDI in the
  renderer sounded fine, so a native MIDI library isn't needed so far.
- **Start (`FA`) restarts the arpeggio** from its first step, so forwarding Start keeps it in phase with the Nome II.
- **Stop (`FC`) doesn't stop it**: the arpeggio runs while keys are held, whatever the transport. That is expected.
