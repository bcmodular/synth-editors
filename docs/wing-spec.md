# Wing chat control — port of the X32 app

App: `apps/wing`. A clone of the X32 app (removed on 2026-12-31; its plan, at the tag `x32-final`:
[x32-spec.md](https://github.com/bcmodular/synth-editors/blob/x32-final/docs/x32-spec.md)) being ported to the Behringer Wing Rack, which has replaced the X32 Rack and its SD16. The aims, the guards and the way plans are applied and read back stay
as in the X32 plan; this document covers what is different on the Wing, what has been ported, and what is left.

Nothing here has been tried on a real Wing yet. The addresses come from "WING Remote Protocols" V3.0.5-1
(Patrick-Gilles Maillot, firmware 3.0.5) and the address list in Bitfocus Companion's Wing module
(`schema/wing-definitions.jsonl`, dumped from a Wing Compact). The native protocol's bytes come from the same
document, checked against two open-source clients (libwing, in Rust, and behringer_wing_binary_data_interface_library,
in C). [To check on the desk](#to-check-on-the-desk) lists
what the app depends on that those sources don't settle.

## What is different from the X32

| | X32 Rack | Wing |
|---|---|---|
| Port | UDP 10023 | UDP 2223 for OSC; 2222 for discovery and the native protocol |
| Finding it | broadcast OSC `/xinfo` | broadcast the text `WING?` to 2222; the answer is text, `WING,<ip>,<name>,<model>,<serial>,<firmware>` |
| Identity | `/info`, four strings | `/?`, the same text as one string (it may come back on the address `/*`) |
| A read's answer | one argument | a number: three (`,sff` or `,sfi`: as shown, position 0-1, the value). Text and choices from a list: one string |
| Writes | the address's type | a string, int or float on anything; choices by name ("POST") or list index |
| Own writes | sent to other clients | never echoed, and no notification to the writer: read back to confirm |
| Notifications | `/xremote`, several clients | `/*S`, **one subscription for the whole desk**: the last client to ask gets it. 10 s, renewed every 8 |
| Bundles, `/node` | yes | no bundles. A strip can be dumped in one answer by sending its node `,s "*"` |
| Numbers | padded (`/ch/01`) | not padded (`/ch/1`) |
| Levels | 0.0-1.0 on a fader law | dB, -144 (off) to +10 |
| Mute | `mix/on`, 1 = playing | `mute`, 1 = muted |
| Stereo | two strips linked | one strip; stereo is a property of the source socket (`/io/in/<group>/<n>/mode`) |
| Strips | 32 ch, 8 aux in, 8 FX returns, 16 mono buses | 40 ch, 8 aux, 16 stereo buses, 4 mains, 8 matrices; no FX returns |
| Input routing | blocks of 8 and user routing slots | per channel: a source group and number (`in/conn/grp`, `in/conn/in`), plus an alternate source and a switch (`in/set/altsrc`) |
| Outputs | `/outputs/main|aux/NN/src`, one number | `/io/out/<group>/<n>/grp` and `/in`: a source group ("BUS") and a number in it (bus n = 2n-1 and 2n) |
| Tap point | per bus pair | per send: `send/N/mode` = PRE, POST or GRP; where PRE taps is per channel (`ptap`) |
| Effects | 8 slots; 1-4 fed by buses and returned on FX returns | 16 slots, always inserts (`preins/ins`, `postins/ins` = "FX3"), one strip each. Reverbs, delays and modulation only in slots 1-8 |
| Effect parameters | numbered, 0-1 | named, in their own units (`/fx/1/dcy`, `/fx/2/time` in ms); the names change with the model |
| DCA and mute groups | bitmaps | tags on the strip: `/ch/1/tags` = "#D1,#M3" |
| Meters | OSC `/meters` | not over OSC: the native protocol on TCP 2222 |
| Scenes | `/save`, `/load`, snippets | snapshots: recall with `/$ctl/lib/$actionidx` then `$action` GO; no documented save over OSC; no snippets |
| Names, colours, icons | 12 characters, 8 colours, 74 named icons | 16 characters, colours 1-12, icons by number |

A send effect on the Wing is an FX slot inserted on a bus that goes to the main mix (mix 100 %): there is nothing like
an FX return to send back into its own effect, so the X32 plan's guard 2 has no counterpart.

## The two protocols

The app talks to the desk over its **native protocol** (TCP 2222) by default, with OSC kept as a fallback until the
native one has been proved on the desk (the Desk panel's Protocol choice, or `WING_PROTOCOL=osc`). Everything above
the client (`core/link.ts`: read, write, values, link state) is the same for both: paths and values.

Why native: it is what WING Edit and Mixing Station speak, so the app sits beside them as one more of the desk's 16
connections, where OSC's single subscription would have it fight any other OSC controller. It also carries meters
(the signal check will need them) and the desk's own definition of every setting (type, range, choices, read-only).

How it works (`core/native/`):

- **Framing** (`frame.ts`): several channels on one stream. `df d1` selects the audio-engine channel; a `df` in the
  data is marked with `de` where it would otherwise read as a channel.
- **Tokens** (`tokens.ts`): a setting is a 32-bit hash. `d7 <hash> dc` asks for its value, `d7 <hash> dd` for the
  definitions of its children (`da dd` at the root), `d7 <hash> <value>` sets it. The desk sends the last form,
  unasked, to every connected client when a value changes.
- **The tree** (`tree.ts`, `definition.ts`): the app speaks in paths, so it learns the hash of each path from the
  desk's definitions, a level at a time, only for the parts of the tree it is asked about (about 1,500 requests on
  connect, before the 3,300 reads). Changes to settings it hasn't learnt are ignored.
- **Keeping alive** (`client.ts`): the desk hangs up after 10 s of silence. The app asks for the root's definitions
  every 4 s, which also tells it the desk still answers. The main process reconnects every 2 s after a hang-up.
- **Identity**: the discovery datagram sent to the desk alone (UDP 2222), since the name, model and firmware in one
  answer aren't in the tree.

Not built yet: meters (channel `df d3`, answers by UDP), and reading a whole node's values in one request (`dc` on a
node), which could replace the single reads.

## Ported so far

Connecting and reading, as far as the X32 plan's phase 1:

- `core/native/` (above) and `core/link.ts`, the interface both clients meet.
- `packages/osc`, `value.ts` (what a message's value is, for both answer shapes), `client.ts` (OSC: `/?` heartbeat,
  `/*S` renewal, requests and timeouts), `cache.ts`, `discovery.ts`, `addresses.ts`, `enums.ts`, `levels.ts` (dB),
  `readList.ts` (about 3,300 values, one read each), `reader.ts`, `status.ts`.
- `core/rig.ts`: sources (named channels and aux inputs, with their sends), destinations (named buses: outputs, FX,
  main mix, the device's return by name), the 16 FX slots (send effect on a bus, insert on a channel, or free), spare
  channels and oddities.
- The Desk and Rig panels, and the TCP and UDP relays in `electron/main.cjs`.
- `e2e/fakeWing.ts` (both protocols on one port number: reads, writes without echo, notifications, the 10 s hang-up,
  OSC's single subscription, discovery; `nativeDesk.ts` is its native side, also used by the unit tests), with
  `connect.e2e.ts` and `rig.e2e.ts`; `check.hw.ts` for the real desk (read-only).

Writing, each through `core/applier.ts` (the only writer: an allowed list of addresses, step order, every value read
back) and `core/operator.ts` (Apply, Cancel, Undo). Nothing is planned until the desk has been read in full.

- **Sends** (`core/sendPlanner.ts`, the Sends panel): send a source to a bus by the desk's names, in dB; "replace"
  asks first; `core/guards.ts` refuses a device's return sent to its own feed.
- **Effects** (`core/effects.ts` over `core/effectsCatalog.json`, `core/fxPlanner.ts`, the Effects panel): the
  desk's 65 models with their parameters by name and range, from the manual and Maillot's appendix. Loading an
  effect into a slot is confirmed first and not undoable; premium effects only load in FX 1-8; the slot on a bus
  named for a reverb or a delay stays one. Settings and the slot's mix are checked against their range and undoable.
  The Wing has no factory FX library to catalogue as the X32 has: its Library only holds presets the user saves, and
  nothing documented reads or loads them over either protocol. The VSS3 reverb's 109 presets are its `preset`
  parameter, and are in the catalogue.
- **Inserts** (`core/insertPlanner.ts`): an effect on a source goes in the highest free slot that takes it, at the
  channel's post insert point if free, else pre; 30 % mix for a reverb or delay, else 100 %. Taking it off leaves
  the slot loaded.
- **Tempo** (`core/tempo.ts`, the Tempo panel): MIDI clock in, and each delay model's `time` written in ms, as one
  beat, or the longest of a half or quarter beat that fits the model's range (`fact` then gives the note value).
- **Chat** (`core/agent.ts`, `tools.ts`, `rigSummary.ts`, `systemPrompt.ts`, the Chat panel and log): as the X32's,
  through the same planners as the panels. The Claude relay is in the main process, with the key from the Keychain
  (this app's entry, else the X32 app's). Tools: `get_state`, `send_to`, `remove_send`, `find_effects`, `insert_fx`,
  `remove_insert`, `set_fx_param`, `load_effect`, `check_path`, `check_rig`, `undo`.
- **Routing guard** (`core/routingGuard.ts`, `guard/`): a routing setting changed by mistake on the desk or in WING
  Edit (a channel's input moved to a bus, an output fed from the wrong place) is easy to make and hard to find, and
  the desk has no lock for it. So while connected the app watches the routing the rig file asks for, the same
  targets as Setup's without names, colours and levels: input sockets' widths, each channel's input and alternate
  input, send tap points and switches, a bus's main assignment and insert, what the XLR, phones and USB outs carry,
  and the
  External effect's slot. It reads them once the desk is read, looks again whenever the desk announces a change, and
  reads them again every minute. What has moved shows above the tabs with what the desk has now and what the file
  asks for; "Put it back" writes those through the applier (Setup's allowed list, every value read back), "Ignore"
  hides that state until something else moves. More than 12 at once is a desk that was never set up, not a slip:
  the notice sends that to the Setup tab, which asks for a snapshot first. The guard is paused while Setup applies.
- **Set up from the rig file** (`core/rigFile.ts`, `core/setupPlan.ts`, the Setup panel): reads
  `apps/wing/rig/studio.json`, checks the desk against it (reads only) and applies the ticked areas: each input
  socket's width (mono or a stereo pair) and the channel that takes it, names and colours (spare strips unnamed),
  each bus's tap point and send switch on every input (on, so that the level alone brings a send in; off from the
  device the bus feeds, the bus's `notFrom`; never a send's level), its master and whether it goes to the main mix,
  the XLR outs fed by a bus,
  the main mix or the monitor path (speakers with their level, or phones) on a pair of outputs,
  recording, and each effect slot inserted on its bus. Recording: a source's `track` in the file is recorded dry,
  its socket straight to those USB outputs, and the same USB inputs become its channel's alternate input, so the
  desk mixes the playback through the same strip; the main mix and the effect buses go to USB as heard. Setup
  never flips a channel to its alternate input (`in/set/altsrc`); the signal check says when one is. It never
  writes gain or phantom power. The app can't save a snapshot on
  the Wing, so Apply waits for a tick that one was saved on the desk. What the file asks for that the app doesn't
  set is listed under "By hand": phantom power, the choice of effect models,
  and the file's own list.
- **Playback** (`core/playbackPlanner.ts`, the Playback panel, the chat's `set_playback`): switches a channel
  between its input and its alternate input (`in/set/altsrc`), one channel or every channel that has an alternate
  input, which the app finds on the desk. One channel is switched at once; all of them to playback from the chat
  waits for Apply. Undoable, and the only thing written is the switch. The desk also has one global switch
  (`/io/altsw`, 1 = Alt; SETUP, Audio, Input Select), which moves only the channels set to follow it
  (`in/set/srcauto` 1, "Global" on the desk; the others are "Individual"). The app doesn't write it: a channel it
  switches is taken off it first (`srcauto` 0), so the channel's own switch decides. A channel that still follows
  it is shown by the global switch's position. Both addresses are from the Bitfocus Companion Wing module, whose
  authors checked `/io/altsw` on a Rack with firmware 3.1. The H12 app's right deck has the same switches
  (docs/h12-deck.md › Playback).
- **Signal check** (`core/pathCheck.ts`, the chat's `check_path`): follows a source to a bus or the main mix from
  the cache and lists what stops it: no input, mutes and mute groups, the fader and DCAs (post-fader sends), the
  send, the bus, and where the bus goes.

## Still to port

1. **The live trace:** meters, by a request on the native protocol's meter channel, answered by UDP (levels in
   1/256 dB). The signal check only reads settings.
2. **Effect models in the rig file:** the file gives each slot's role and its X32 settings; once the Wing's models
   are chosen by ear, name them and their settings in the file and have setup load them.
3. *(Done: setup puts the speakers and phones on the monitor path, the "MON" group, phones 1-2 and speakers 3-4,
   sets the speakers' level, `/cfg/mon/2/lvl`, and keeps both paths switched on, `/cfg/solo/mon`.)*
4. **Snapshots:** a backup before setup and recall by name, if a way to save one over either protocol turns up.

## Setup from a terminal

`WING_HOST=<address> npm run wing:setup` is the Setup panel's check without the window: it reads the desk over the
native protocol and lists every setting that differs from the rig file (exit code 1 if any does). With `-- --apply`
it applies them all through the applier with Setup's allowed list, each read back, and checks again
(`src/cli/setup.ts`). There is no snapshot tick-box here: save one on the desk first if it has work on it.

## One setting by name

`WING_HOST=<address> npm run wing:set` lists the desk settings that can be changed one at a time, with what the desk
has; `npm run wing:set -- speakers-pfl-dim 0` changes one. It is for the monitor section, which Setup leaves alone:
how far PFL and DIM turn the phones and the speakers down, and whether a channel's, a bus's or a main's solo listens
before or after the fader. Each setting has its own choices or range (`src/core/deskSettings.ts`); the write goes
through the applier with only that setting's address allowed, over the native protocol, and is read back; nothing is
written when the desk already has the value. Anything the rig file holds changes there and goes to the desk through
Setup. A change to the desk from outside the app (a script, a bare OSC message) should become a setting here or a
part of Setup instead.

## Found on the desk

2026-12-28, a Rack on firmware 3.0.5, nothing plugged in, over the native protocol:

- The discovery answer calls it "wing-rack".
- A numbered node (a channel, a socket, an FX slot) is defined with no name: its index is its step of the path.
- Every address the app uses answered (3,451 values, in under a second), with no oddities.
- Setup applied all 490 differences from the rig file and each read back; a second check matched (611 settings).
  That shows the desk takes the values, including "M" and "ST" for a socket's mode and a send's mode on every
  input at once. It doesn't show what is heard: nothing was plugged in.
- A channel shows its source's name, colour and icon, not its own, while `/ch/N/clink` is 1 (the default), and a
  socket's are blank. Setup sets it to 0 on each named channel; `$name` and `$col` then read back as written.
- The speaker monitor (`MON` 3-4 on XLR out 1-2, `/cfg/mon/2/lvl` at 0 dB) gave no sound: `/cfg/mon/2/$lvlact`
  read fully down whatever `lvl` was set to, with no solo, mute or dim on. The cause, found 2026-12-29: the
  Phones / Speaker / Both switch (`/cfg/solo/mon`: "PH", "SPK", "PH+SPK") switches each monitor path on, not only
  where a solo is heard. On "PH" the speakers' `$lvlact` is fully down, on "SPK" the phones' is, and on "PH+SPK"
  the speakers sit at `lvl` and the phones follow the front PHONES knob. The switch had been on "PH". The rig file
  has the speakers on the monitor path again, and Setup keeps the switch on "PH+SPK".

Not tried yet: OSC, the app beside Mixing Station, effects, inserts, tempo, playback switching, and anything by ear.

## To check on the desk

First session, in this order (all read-only):

1. `WING_HOST=<address> WING_CAPTURE=<folder> npm run test:wing`: connects natively, prints what the desk calls
   itself, reads every address and lists any that didn't answer, and keeps the traffic for comparing with the fake.
2. The same with `WING_PROTOCOL=osc`, to compare the two.
3. `npm run dev:wing` with Mixing Station open: move a fader on each and watch the other and the app follow.

What the app depends on that the sources don't settle:

- **Effects:** that a slot's parameters answer by the catalogue's names and ranges (open the Effects panel on a
  loaded slot: a setting showing "?" didn't answer); that a model change reads back at once; over the native
  protocol, that the definitions under `/fx/N` change with the model (the app asks for them again after a change);
  how far a written value moves when the desk rounds it to its own steps (the read-back allows half a step).
- **Native:** whether a choice from a list ("POST", "FX1") arrives as its name or its place in the list (the app
  takes either); whether the desk ends every answer with `de` (the app copes without, slowly); whether the writer is
  told of its own change; whether hashes differ between firmware versions (the app learns them each time, so it
  shouldn't matter); how long learning the tree takes over the network; that `/$syscfg/tcplock` is off when writes
  are added.
- **Setup:** that `/io/in/<group>/<n>/mode` takes "M" and "ST", and whether the second socket of a pair needs
  setting too (the app sets the first); that a channel on a stereo socket takes both sides from `in/conn/in` set to
  the first; that a send's `mode` can be written on every input at once (288 writes for the rig file's six buses).
- **Recording:** that a USB output takes a socket directly (`/io/out/USB/n/grp` "LCL", `in` the socket) and the
  main mix as "MAIN" 1 and 2; that `in/conn/altgrp` "USB" with `altin` the first of a stereo pair plays both sides;
  that the Rack's USB interface is 48 by 48 at the session's sample rate; that `in/set/altsrc` 1 switches a
  channel to its alternate input; that a channel following the global switch (`srcauto` 1) ignores its own
  `altsrc`, and whether the global switch rewrites the `altsrc` of the channels it moves (the app assumes it
  doesn't).
- **Tempo:** that the delay models' `time` is in ms and takes any value in its range.
- **Inserts:** that `postins/ins` takes "FX8" by name over both protocols, and that a slot can't be on two strips.
- What the Rack calls itself in the discovery answer ("wing-rack"?). The app doesn't check the model until this is
  known.
- The Rack's sockets, from its manual: 24 inputs, 8 XLR outputs, and no aux input or output sockets. The four rear
  headphone jacks are hardwired copies of XLR outputs 1-2, 3-4, 5-6 and 7-8; the front headphone jack is AUX OUT 7-8.
  Speakers and phones are the "MONITOR" source group, routed to any output. So the app's "Aux out" label
  (`enums.ts`, `LOCAL_OUTPUTS`) only means the front headphone jack on a Rack: to change when outputs are ported.
- Whether the Rack has 4 mains or 8.
- That an output on the "BUS" group counts each bus as two (left then right).
- Factory defaults the fake assumes: sends off at -144 and POST, channels on main 1, buses not, ch 1-24 on LCL 1-24.
- The mute group tag in `/…/tags` ("#M1"), and whether colour reads back as written (a Compact read 0 for colour 1).
- How fast the desk takes 3,300 single reads, and whether node dumps should replace them.
- **OSC only:** the single subscription alongside Companion or another OSC app.
