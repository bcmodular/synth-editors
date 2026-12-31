# Wing chat control

A port of the X32 app ([removed; its last version](https://github.com/bcmodular/synth-editors/blob/x32-final/apps/x32/README.md)) to the Behringer Wing Rack. It finds the desk, connects over the desk's
native protocol (TCP 2222, the one WING Edit and Mixing Station use, so they can run alongside), reads it, and works
out the rig from the desk's names: sources and their sends, buses and where they go, and the 16 FX slots.

The Play tab:

- **Chat:** ask for a send, an effect on a source, a setting, or why something is silent. It goes through the same
  plans as the panels: a change that takes something away waits for Apply. The API key is read from the Keychain
  (service "Wing Chat Control", account "anthropic-api-key"; the X32 app's entry is used if there is none). To add
  one, run `security add-generic-password -s "Wing Chat Control" -a anthropic-api-key -w`. The model is
  `claude-haiku-5-5` unless `model` is set in `config.json` in the app's data folder.
- **Tempo:** follows MIDI clock and keeps the delays' time on the beat.
- **Sends:** send a source to a bus, or stop. A device's return is never sent to its own feed.
- **Effects:** load one of the desk's 65 effects ([src/core/effectsCatalog.json](src/core/effectsCatalog.json)) into
  a slot, set its settings, or put one on a source as an insert.
- **Playback:** switch a recorded channel, or all of them, between the live input and the recording coming back
  from the DAW. A channel set to follow the desk's global Main/Alt switch is taken off it first.

The Setup tab checks the desk against [rig/studio.json](rig/studio.json) and applies what you tick: input sockets,
names and colours, send taps, bus masters, outputs (with the speakers and phones on the monitor path), recording and
each effect slot on its bus. Recording sends each
source dry from its socket to its own USB outputs and brings the same USB inputs back as the channel's alternate
input, so a recording plays through the strip it was made on. It never sets gain or phantom power, and lists what
is left to do by hand. Save a snapshot on the desk first: the app can't.

Every write is to an address on a short allowed list, and is read back.

What differs from the X32, what is ported and what is left are in [docs/wing-spec.md](../../docs/wing-spec.md).
On the real Rack the app has connected, read everything and applied Setup (2026-12-28, nothing plugged in); the
spec has what was found and what is still to check. The studio's
cabling for the Wing is in `Wing Rack Patching.md` in the Music manuals folder on Google Drive (Music › Music manuals › Behringer Wing Rack).

Not ported from the X32 app: the live trace and meters, scenes and snippets, the extra-inputs takeover, the FX preset
library (the Wing has none) and the prompt check against the real model, so the chat's prompt and tools have only
met a scripted model. The rig file's fields and the troubleshooting notes are as in the
[X32 app's README](https://github.com/bcmodular/synth-editors/blob/x32-final/apps/x32/README.md).

```bash
npm run dev:wing                              # the app; on first run it finds the desk by broadcast
npm run fake:wing                             # a fake Wing on 127.0.0.1:2230
WING_HOST=127.0.0.1:2230 npm run dev:wing     # the app, pointed at it
npm run test:e2e:wing                         # Playwright against the fake; never reaches a real desk
WING_HOST=<desk address> npm run test:wing    # read-only checks on a real desk
```

The Desk panel's Protocol choice switches to OSC (UDP 2223), kept as a fallback until the native protocol has been
proved on the desk; `WING_PROTOCOL=osc` does the same for one run. The Wing has one OSC subscription for all
clients: while this app is connected over OSC, another OSC client (Bitfocus Companion, say) stops getting updates,
and the other way round. Over the native protocol there is no such limit.

`WING_CAPTURE=1` keeps everything sent and received in `captures/` in the app's data folder.
