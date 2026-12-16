# Wing chat control — port of the X32 app

App: `apps/wing`. A clone of `apps/x32` (plan: [x32-spec.md](x32-spec.md)) being ported to the Behringer Wing Rack,
which is to replace the X32 Rack and its SD16. The aims, the guards and the way plans are applied and read back stay
as in the X32 plan; this document covers what is different on the Wing, what has been ported, and what is left.

Nothing here has been tried on a real Wing yet. The addresses come from "WING Remote Protocols" V3.0.5-1
(Patrick-Gilles Maillot, firmware 3.0.5) and the address list in Bitfocus Companion's Wing module
(`schema/wing-definitions.jsonl`, dumped from a Wing Compact). [To check on the desk](#to-check-on-the-desk) lists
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

## Ported so far

Connecting and reading, as far as the X32 plan's phase 1:

- `core/osc.ts`, `value.ts` (what a message's value is, for both answer shapes), `client.ts` (`/?` heartbeat, `/*S`
  renewal, requests and timeouts), `cache.ts`, `discovery.ts`, `addresses.ts`, `enums.ts`, `levels.ts` (dB),
  `readList.ts` (about 3,300 values, one read each), `reader.ts`, `status.ts`.
- `core/rig.ts`: sources (named channels and aux inputs, with their sends), destinations (named buses: outputs, FX,
  main mix, the device's return by name), the 16 FX slots (send effect on a bus, insert on a channel, or free), spare
  channels and oddities.
- The Desk and Rig panels, and the UDP relay in `electron/main.cjs`.
- `e2e/fakeWing.ts` (reads, writes without echo, the single subscription, discovery), with `connect.e2e.ts` and
  `rig.e2e.ts`; `check.hw.ts` for the real desk (read-only).

## Still to port, in order

Each is the X32 app's module of the same name unless noted. Copy it from `apps/x32` when its turn comes.

1. **Sends without chat:** `planner.ts` (sendTo, removeSend), guard 1 in `guards.ts`, `applier.ts`, `operator.ts`
   and the Sends panel. Levels in dB; one strip per source, so no writing both sides of a pair. The chat's allowed
   list: `/(ch|aux)/N/send/N/(on|lvl)`.
2. **Chat:** the Claude relay, `agent.ts`, `tools.ts`, `rigSummary.ts`, the chat panel and log. Mostly unchanged.
3. **Rig file and setup:** a `rig/studio.json` for the Wing (sockets as "LCL 9", "A 5", "USB 1"; one strip per
   device; no links), `rigFile.ts`, `desired.ts`, `setupPlan.ts`, the Setup panel. The card routing module isn't
   needed: a USB output takes any source directly (`/io/out/USB/n`). The backup before applying needs a decision,
   since snapshots can't be saved over OSC as far as documented.
4. **Extra inputs:** the X32's takeover becomes the channel's alternate source (`in/conn/altgrp`, `altin`,
   `in/set/altsrc`), with 40 channels it may not be needed at all.
5. **Effects:** parameter tables by name per model, inserting a slot on a channel, and guard 3 (a slot on a bus
   keeps its model). No FX library over OSC, so no preset catalogue.
6. **Tempo:** write `/fx/N/time` in ms for the delay models (ST-DL has `fact`, as the X32's Factor).
7. **Signal check:** `pathCheck.ts` from the cache. The live trace needs meters over the native protocol.
8. **Snapshots:** recall by name, if it's wanted.

## To check on the desk

- What the Rack calls itself in the `/?` answer ("wing-rack"?). The app doesn't check the model until this is known.
- Whether the Rack has the 8 aux inputs and outputs (sources disagree), and 4 mains or 8.
- That an output on the "BUS" group counts each bus as two (left then right).
- Factory defaults the fake assumes: sends off at -144 and POST, channels on main 1, buses not, ch 1-24 on LCL 1-24.
- The mute group tag in `/…/tags` ("#M1"), and whether colour reads back as written (a Compact read 0 for colour 1).
- How fast the desk takes 3,300 single reads, and whether strip dumps should replace them.
- The single subscription alongside WING Edit and Co-Pilot: they use the native protocol, so they shouldn't take it,
  but Companion or another OSC app would. If that matters, poll.
