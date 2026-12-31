# H12 app: the AJAZZ decks as the hardware switch

Two AJAZZ AKP153E decks (Mirabox "Stream Dock 293S" clones: 15 LCD keys in 3 rows of 5, and a strip of three small
screens on the right) are the H12 app's hardware switch. The app drives them directly over USB HID, both ways: a
press on a deck chooses a synth, switches target or sets a sync mode, and the keys always show the H12 as read back,
so a change made in the app window (or elsewhere, once re-read) shows on the decks too. The app window's Deck tab
shows the same keys, both decks side by side, whether or not a deck is plugged in.

Built 2026-11-30 against a fake deck. First tried on a real one 2026-12-01: a rev 2 (0300:3010, which calls itself
"HOTSPOTEKUSB HID DEMO"); it connected, the keys were upright and in the right places, and the 95×95 images fit
well enough. Presses on it come in 512-byte input reports. The second deck was added 2026-12-05. Until 2026-12-18
one deck alone had a layout of its own (devices, then ▼ ▲ or sync modes, Pedal and DAW in row 3); it was dropped to
keep things simple.

## Layout

![The left deck, the keys on the JV-2080, channel 8](../apps/h12/docs/images/deck.png)
![The right deck, for the JV-2080](../apps/h12/docs/images/deck-right.png)

One deck chooses the synth and the other has the keys for it (`src/core/deckPair.ts`, built of the keys in
`src/core/deckLayout.ts`). Choosing writes nothing: the Launchkey and the pedal move only when **Keys → here** is
pressed.

- **Left: the synths.** Rows 1–2 have one key per device, the OXI among them, in the order of
  `apps/h12/src/deck.json`. The chosen one is lit, a frame and tint in its maker's colour (see **Brands and logos**),
  and a dot in the corner marks the one the keys and the pedal play (they can differ). Row 3 has four keys kept for Reaper's
  instrument plugins, then **DAW** bottom right (no synth; called off in the code), chosen like a
  synth: lit in white, with the dot while the keys go there. Choosing works whatever the H12 is
  doing.
- **Right: the chosen synth.** With no synth chosen, it shows the one the keys play. The choice is kept across
  restarts (`src/deck/useChosen.ts`), so the right deck isn't blank at start-up with the keys on DAW.
  - **DAW** has two keys there: **Keys → here**, which takes the keys and the pedal off every synth, and **Launch
    App**, which opens Reaper, or brings it to the front on whichever screen it's on. No channel to choose: the
    Launchkey reaches the Mac over its own USB, not through the H12.
  - **Keys → here**, always second from the left at the top, moves the Launchkey and the pedal to it (lit while they
    play it). A device with variants (the JV-2080's channels, the SP-404's modes) has **▼** and **▲** either side of
    it, each with where it goes below it, and the channel or mode it goes to under **Keys** on it. No wrapping: ▼ is greyed out on
    the first, ▲ on the last. On the synth the keys play, ▼ ▲ switch its channel at once; on another, they only pick
    where Keys → here goes. That's kept in local storage; at first it's the first (JV-2080 ch 6, SP-404 chromatic).
  - **Pedal** shows the CC the pedal sends and opens a number pad for it on this deck (`src/core/deckPad.ts`): rows
    1–2 become the digits 1–9 and 0, row 3 ⌫, **Cancel** and **Set**. Digits that would pass 127 are greyed. The
    strip shows the number so far and the CC now. A press on the left deck closes the pad and goes ahead.
  - **Launch App**, for a device with an editor here or an app by its maker (see **Editors**). The SP-404 has both, so
    it has two: **ours** in row 1 and the **maker's** at the end of row 2.
  - **Row 2:** its sync modes, **Own seq**, **External**, **Free** (the JV-2080 has no Own seq, the OXI no sync row).
    The lit one is amber. The Thru5 synths share one sync setting (MIDI Out 1), so changing it from the TD-3-MO
    changes it for the Volcas too. The iPad has its own (MIDI Out 2). Custom sync bits (set in HxMIDI Tools) light
    no sync key; the left strip says Custom.
    The TR-8S has **Audition drums** after them, lit while the OXI's drums go to the Mac instead of to it
    (docs/h12-spec.md › OXI to the Mac).
  - **Row 3:** its recording on the Wing (see **Playback**); the keys between are kept for its Reaper track (arm for
    recording).
- **The strips** of three small screens on the right of each deck (display only, `src/core/deckStrip.ts`). Left:
  what the keys play, large (`ch 8`, or the SP-404's mode with its channel below; DAW), its sync mode, and the H12
  (Ready, Writing, Waiting, or Problem: see the app). Right: what the chosen synth's channel on the Wing hears, what went wrong in
  Reaper (see **Playback**), and **OXI drums: To Mac** while Audition drums is on, whichever synth is chosen.
- **On a device key** the maker's logo and the name sit at the same heights on every key (`src/deck/keyImage.ts`,
  `LOGO_AT` and `NAME_AT`), so logos line up with logos and names with names; the OXI's logo is centred.
- **The window's Deck tab** draws the same pictures as the decks (`src/deck/pictures.ts`), upright, with the strips
  beside the keys: what's on screen is what's on the decks.
- Keys that write to the H12 are grey until it has been read; the device keys don't show the channel (the strip
  does). A pressed key shows a dashed frame until its write is done and the H12 read back, then lights (the H12 tile
  says Writing meanwhile). Presses during a write are ignored, except those that write nothing to the H12 (choosing,
  Editor, Playback).
- **Which is which:** WebHID doesn't show serial numbers, so the main process hands the decks over
  (`electron/deckRoles.cjs`): the page asks for the left or right one, then for a deck, and `select-hid-device`
  picks it by serial. The left deck's serial is kept in `deck-roles.json` in the app's settings folder (never in the
  repo): the lower serial, the first time both are plugged in. **Swap decks** on the Device status tab swaps them.
- **One deck plugged in** takes the side it has with the other: the left one still chooses, the right one still has
  the chosen synth's keys, and the other deck's keys are in the window. Before the two have been seen together, a
  deck alone is the left.
- **Brands and logos:** each device's key carries its maker's look, from its `brand` in deck.json
  (`src/deck/brands.ts`): a small maker line (Roland, BEHRINGER, KORG), the maker's accent colour and lettering close
  to theirs (wide capitals for the AIRA boxes, lower case for the Volcas). Its ▼ ▲ take the same colour; sync
  modes stay amber. No maker's logo is in this repo; to use them, put image files in `apps/h12/local/logos/`
  (gitignored) and restart `npm run dev:h12`:
  - **Reaper's** (`reaper.png`, from its app's `main-mac.icns`) replaces the text of the DAW key.
  - **Makers' logos** (`roland-r.svg`, `korg.svg`, `behringer.svg`, `apple.svg`, as each brand's `logo` names them)
    replace the maker line, drawn in the key's colour at the brand's `logoSize` (Roland's R and Apple's larger):
    only the shape counts, so the black SVGs from Wikimedia Commons work as they are. `roland-r.svg` is the R alone,
    cut from Commons' Roland logo by narrowing its viewBox.
  - **A model's logo**, named after the key (`tb-3.png`, `tr-8s.png`, `volca-bass.png`, `volca-kick.png`,
    `sp-404.png`, `oxi.png`), replaces the name, under the maker's logo, in its own colours (brightened). A plain background is
    taken away when it's loaded (`src/deck/cutOut.ts`: the corners' colour goes transparent, a dark logo turns white)
    and the logo trimmed to what's left, so a screenshot or photo of a wordmark works. Sharper sources read better:
    the key is 95 pixels across.

  Keep logos out of the README screenshots: move `local/` aside before `npm run readme:shots`.

## Playback

Each synth is recorded dry and its track comes back from the DAW as the alternate input of its channel on the Wing
Rack (docs/wing-spec.md, "Recording"). The right deck switches channels between the synth and its
recording (built 2026-12-18 against the Wing app's fake desk; not yet tried on the Wing):

- **Playback**, bottom left: the chosen synth's channel. Lit, with "recording" under it, while the channel plays its
  recording; "live" while it hears the synth. The strip's first screen says the same (Live, or Playback and where
  the track comes from).
- **All**, bottom right: every recorded channel to its recording, the ones without a key included (the TR-8S's
  separate outputs, the mic). While any plays, it is lit and puts them all back to live.
- A synth's channel is the one on the Wing with the synth's name (the key's label in deck.json), and it has a
  recording when it has an alternate input: both are read from the desk, so the keys appear once the Wing app's
  Setup has been applied, and there is no Playback key for a synth without one (the OXI). With no Wing on the
  network both keys are blank.
- The app finds the Wing by broadcast (the text "WING?" to UDP port 2222) and talks OSC to it (`electron/wing.cjs`
  moves the bytes, `src/core/wingPlayback.ts` is the logic, `src/playback/usePlayback.ts` keeps asking), so the Wing
  app and Mixing Station can be open as well. It asks for the switches every 2 s, so a change made on the desk or
  in the Wing app shows on the deck. It writes only a channel's own switch (`in/set/altsrc`) and, for a channel set
  to follow the desk's global Main/Alt switch, `in/set/srcauto` to 0 first, as the Wing app does. Neither key waits
  for the H12.
- macOS asks once whether the app may find devices on the local network; without that, the keys stay blank.
- `e2e/playback.e2e.ts` runs it against `apps/wing/e2e/fakeWing.ts` (`H12_WING_HOST` names a desk, for the tests).

### The Reaper side

The same press switches the synth's tracks in Reaper, so its MIDI stops and its recording plays as the Wing channel
turns to it (built 2026-12-18; the script and the request tried on Reaper 7.86, the deck's keys only against a fake
web remote).

- **One track per synth, or several, with fixed item lanes** (Reaper 7; manual section 8.12): a lane named MIDI and
  a lane named Audio on the same track. The track's MIDI hardware output goes to the synth's H12 port, its audio
  hardware output to the synth's USB output (the channel's alternate input on the Wing), with its master send off.
  Only one lane plays, so choosing the lane is the switch.
- **Three states per synth**; the deck uses the first and the last:

  | State | Lane playing | Track records | Wing channel |
  |---|---|---|---|
  | write | MIDI | MIDI (input: force MIDI) | live |
  | capture | MIDI | audio (input: force mono or stereo, as its hardware output is) | live |
  | playback | Audio | nothing (disarmed) | playback |

  Recording → Record into lane puts the audio in the Audio lane while the MIDI lane plays.
- **The script** (`apps/h12/reaper/synth-lanes.lua`): sets which lane plays and the record mode. A synth's tracks
  are those whose audio hardware output is its USB output, so they can be named after the patch, and several
  tracks for one synth switch together. "all" is every track with a hardware output and both lanes. For running
  by hand, a copy named `Synth lanes - USB 25 - capture.lua` (or `- all -`) is its own action.
- **From the deck:** over Reaper's web remote (Preferences → Control/OSC/web → Web browser interface), which can
  pass arguments where OSC can only run an action. One request stores "27 playback", runs the script and reads
  back what it did (`src/core/reaperLanes.ts`; `electron/reaper.cjs` sends it). Playback asks for the channel's
  USB output, which the Wing reports as its alternate input; All asks for "all". Back to live is "write".
- **`src/reaper.json`** has where the web remote listens (this Mac, port 8080) and the script's action ID (in
  Reaper's action list: right-click the script → Copy selected action command ID). The ID belongs to
  `Scripts/synth-editors/Synth lanes.lua` on this Mac; loading the script from another path gives another.
- **When it doesn't take in Reaper**, the Wing has still switched, and the right strip's second screen says why:
  No answer (Reaper or its web remote isn't running), No script (the action ID is wrong), No tracks (none with both
  lanes sends to that USB output). It clears at the next switch that works.
- **Not on the deck yet:** capture. To decide: its own key, or Playback cycling through the three.
- **To check in Reaper:** the record-mode numbers for force mono, stereo and MIDI (12, 13, 15: from memory), and
  whether the record input's source (the MIDI device, or the USB input) has to be set as well as its format each
  time. If lanes turn out awkward, the fallback is a MIDI track and an audio track per synth in a folder, one
  muted.

## Editors

The TB-3, JV-2080, SP-404 and S-1 have editors in this repo (`editor` in deck.json, each one of `packages/editor-window/editors.json`, the one
list of editors: the packaging scripts and the Launch App key go by it too). The right deck's
**Launch App** key opens the chosen synth's editor on the editor screen, the Iiyama (PLE2208HDS, matched by name), and
moves the pointer to the middle of that screen (`electron/editors.cjs`); nothing else opens it. With the Iiyama off,
the editor opens where it last was and the pointer stays put.

- The editor goes there itself: it's launched with `--show-on=<screen name>` (`packages/editor-window`), fills that
  screen's work area and comes to the front. Each editor holds a single-instance lock on its profile, so if it's
  already running (`npm run dev:tb3` included), the launch hands its arguments to the running one and quits, within
  a fraction of a second. A window in full screen leaves it first. Tests and debug instances run with their own
  profiles, so they don't clash.
- **An editor that won't leave another screen** may be pinned to a desktop there: macOS then draws it on that desktop
  whatever position it's given (the window itself reports the new one). Right-click its Dock icon › Options ›
  Assign To › None. The JV-2080 editor was pinned to the MacBook's first desktop (29 Dec).
- With the editor not running, the app runs its build (`dist/`), building it first (`npm start`, a few seconds) if
  its sources are newer.
- The pointer is moved with CoreGraphics through JavaScript for Automation (`osascript -l JavaScript`), which needs
  no Accessibility permission.

### The makers' apps

| Synth | App | On the Iiyama |
|---|---|---|
| TD-3-MO | SynthTribe | centred: its window has a fixed size |
| TR-8S | TR Editor | centred: fixed size |
| SP-404 | Roland's SP-404MKII, on the **maker's** Launch App (**ours** opens SP40MORE) | centred: fixed size |
| OXI | OXI App | fills the work area |

The Volcas and the iPad have no app on the Mac. The apps are listed in `apps/h12/electron/makersApps.json` by bundle
ID, which `editor` and `makersApp` in deck.json name. `electron/makersApps.cjs` opens one with `open -b` (a running one
comes to the front). These apps can't be told where to open, so a helper, **Synth Window Placer**
(`apps/h12/native/WindowPlacer.swift`), then moves the window, and again if the app moves it itself while starting.

- **It needs the Accessibility permission**, once: macOS asks the first time (System Settings › Privacy & Security ›
  Accessibility). Without it the apps still open, wherever they last were.
  A helper that was already waiting doesn't notice the permission being given: press the key again.
- macOS ties that permission to the exact build of an app with no signing certificate, so the H12 app would lose it
  at every rebuild. The helper is an app of its own, in `~/Library/Application Support/synth-editors`, built by
  `scripts/windowPlacer.cjs` (Xcode's `swiftc`) when it's first needed and again only when its source changes. After
  such a change, remove it from the Accessibility list and allow it again.

Not on the deck, on purpose: the copy to the Mac, letting Start/Stop through the Nome II's input, the
backups, and All External. They're rare and some can start every sequencer at once, so they stay in the window.

The layout model is pure (`src/core/deckPair.ts` and `src/core/deckLayout.ts`, tested): what each key shows and what a press does. The window's
grid (`src/deck/DeckGrid.tsx`) and the deck (`src/deck/useDeck.ts`) both draw from it, through
`src/deck/useDeckModel.ts`, which turns a press into the same calls the rest of the app makes (so the same guards:
preset 1, firmware 4.x, read-back, backups).

## How the app talks to it

WebHID in the renderer, like Web MIDI for the H12: no native module to rebuild for Electron. Electron's main process
grants HID for the known decks only (`setDevicePermissionHandler`) and picks the left or right one without a chooser
(`select-hid-device`). The e2e tests refuse real HID and use `e2e/fakeDeck.ts`.

- **Connecting:** on start-up and whenever a known deck is plugged in (`navigator.hid` connect events). The app opens
  the collection with usage page 0xFFA0, then sends DIS (wake), LIG (brightness), CLE all and STP. When unplugged it
  says so and reconnects when the deck comes back, redrawing every key. The decks are handed over 400 ms after the
  last plug or unplug (a deck just plugged in may not open at once), and opening one is tried three times. An
  unplugged deck's last reports failing isn't an error. **Recheck decks** (Device status tab) looks for them again and
  hands them over afresh, for when one came or went without the app noticing.
- **In the background:** the window isn't throttled (`backgroundThrottling: false`), and logos load on the image's
  load event with a 3 s limit, not `img.decode()`: macOS counts a covered window as hidden, Chromium then held decodes
  back, and the left deck (nearly all logos) stayed blank. A dev run (`npm run dev:h12`) logs each hand-over as
  `[decks]` in the page's console, readable over DevTools on 127.0.0.1:9232.
- **Keep-alive:** CONNECT every 8 s (the open-source drivers send it every 8–10 s).
- **Key images:** 85×85 JPEGs (95×95 on rev 2), drawn on a canvas (maker line, name or logo, second line) and turned a quarter turn for the
  deck's screen (`src/deck/keyImage.ts`). Only keys whose picture changed are sent, then one STP: switching target
  redraws about 2–5 keys. The decks' keys don't grey out during writes, to avoid redrawing them all twice per switch.
- **Presses:** input reports start "ACK", with the key id at byte 9 and 1 (press) or 0 (release) at byte 10. Rev 1
  sends presses only, so the app acts on the press and ignores releases on both revisions.
- **Quitting:** the deck is blanked first: every key and the strip cleared, brightness 0, then HAN (sleep). Closing
  the window, Cmd+Q, and Ctrl-C or kill in the terminal all do it (`electron/main.cjs` holds the quit up to 0.8 s
  while the page blanks it); a crash or kill -9 can't, so the deck keeps its last keys until the app next starts.
  The decks are closed without a word when they're handed over again (Recheck decks, Swap decks, the other deck
  coming or going): CLE "DC" (back to the deck's own screen) then left its background showing under the keys.
- **Brightness:** a slider under the grid, kept in local storage (70% at first).

### The protocol

All commands are output reports with report ID 0, zero-padded to 512 bytes (rev 1) or 1024 bytes (rev 2), starting
`CRT\0\0` and a three-letter command:

```
DIS             43 52 54 00 00 44 49 53                       wake
LIG             43 52 54 00 00 4C 49 47 00 00 PP              brightness, PP = 0–100
CLE             43 52 54 00 00 43 4C 45 00 00 00 KK           clear key KK (1-based id), FF = all
BAT             43 52 54 00 00 42 41 54 00 00 LH LL KK        image for key KK, JPEG length LH LL (big-endian),
                                                               then the JPEG in packet-size chunks, no header
STP             43 52 54 00 00 53 54 50                       show what was sent (once per batch)
HAN             43 52 54 00 00 48 41 4E                       sleep
CONNECT         43 52 54 00 00 43 4F 4E 4E 45 43 54           keep-alive
CLE DC          43 52 54 00 00 43 4C 45 00 00 44 43           back to the deck's own screen (before HAN)
```

Key ids run down each column from the right: id = (4 − column) × 3 + row + 1.

```
row 1:  13 10  7  4  1  | 16
row 2:  14 11  8  5  2  | 17     16–18: the side strip, display only
row 3:  15 12  9  6  3  | 18
```

| Model | USB ID | Reports | Key image | Releases |
|---|---|---|---|---|
| AKP153E rev 1 | 0300:1010 | 512 bytes | 85×85 | no |
| AKP153E rev 2 | 0300:3010 | 1024 bytes | 95×95 (one source says 96) | yes |
| AKP153R rev 1 / rev 2 | 0300:1020 / 0300:3011 | as above | | |
| AKP153, Mirabox HSV293S | 5548:6674, 5548:6670 | 512 bytes | 85×85 | no |

Sources (facts only; the app's code is its own): the Rust crate `mirajazz` (MPL-2.0) and OpenDeck's
`opendeck-akp153` plugin (GPL-3.0), both by 4ndv; `lukasMega/DeckBridge` (MIT), which also measured that one STP per
batch takes 15 images from about 1 s to 0.46 s; and Mirabox's `StreamDock-Device-SDK` (MIT).

## First time with the deck

Rough order, about ten minutes. Note anything odd.

1. **Which revision?** Apple menu › About This Mac › More Info › System Report › USB: the deck's Product ID is
   0x1010 (rev 1) or 0x3010 (rev 2). The app's status line under the grid names it once connected.
2. **Quit AJAZZ's Stream Dock app** if it was installed (also from the menu bar). macOS gives a HID device to one app
   at a time; if the app can't open the deck it says so under the grid.
3. `npm run dev:h12`. On the Device status tab: "Decks: two AJAZZ AKP153E, left (the synths) and right (the chosen
   synth)", and each deck shows the keys the Deck tab has for it. If a deck is missing or shows nothing, click
   **Recheck decks**; if they're the wrong way round, **Swap decks**.
4. **Orientation:** are the labels upright? If they're upside down or sideways, the rotation in
   `src/deck/keyImage.ts` (`ROTATION`) needs changing: tell me which way they're turned. The sources disagree on it.
5. **Key order:** press the left deck's top-left key: that synth should light, there and in the window. If another
   key lights, the id mapping differs on this unit: tell me which key lit.
6. **Size:** do the pictures fill each key, or is there a border or crop (rev 2 might want 96×96)?
7. **The right deck:** choose JV-2080 on the left, then ▲ and Keys → here on the right; choose TR-8S, then Free
   and back to External (this writes the TR-8S's message filter, as the Sync panel does).
8. **Leave it for two minutes:** it should stay on the app's keys (keep-alive), not go back to AJAZZ's screen.
9. **Unplug and replug the deck:** "No deck", then back with all keys, without restarting the app.
10. **Quit the app:** the deck should go back to its own screen or go dark.
11. **Brightness** slider: the deck follows.

## Still to decide or check

- **The Launchpad follows the editor** (not built): the Launchpad Pro is played by one editor at a time (its preset
  slots), so opening an editor from the deck should hand the Launchpad to it. One way: the H12 app says which editor
  owns the Launchpad (over the same hand-over, e.g. `--launchpad`), and the others let go of its ports and LEDs.

- The strip's tiles (ids 16–18): turned like the keys (opendeck-akp153's extra half turn for 0300:3010 left them
  upside down on the real deck), 82×82 as opendeck has them; Mirabox's SDK says 96×96 for its own 293S V3, so check
  whether a larger tile fills more of the strip.
- Whether a long press (rev 2 only, which reports releases) should do anything. On rev 1 there are no releases, so
  it couldn't work there.
- The full-screen background (854×480, "LOG") is the deck's boot logo, written to its flash: Mirabox warns against
  using it for anything that changes. Not used; the strip's tiles are drawn like keys instead.
- What the deck does without the keep-alive (the sources don't say): step 8 checks that the app's ping is enough.
