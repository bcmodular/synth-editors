# Wing chat control

A port of [the X32 app](../x32/README.md) to the Behringer Wing Rack, in progress. So far it finds the desk, connects
over the desk's native protocol (TCP 2222, the one WING Edit and Mixing Station use), reads it, and shows the rig it
works out from the desk's names: sources and their sends, buses and where they go, and the 16 FX slots.

It knows the desk's 65 effects ([src/core/effectsCatalog.json](src/core/effectsCatalog.json)): what each one is, which
slots take it, and its parameters by name with their ranges. The Rig panel names each slot's effect from it.

The Effects panel is the first thing that writes to the desk, and the only one so far: it loads an effect into an FX
slot (after Apply; the slot's old settings are gone) and sets the loaded effect's settings, each written, read back
and undoable. It may write `/fx/N/…` and nothing else. The slot on a bus named for a reverb or a delay stays one.

What differs from the X32, what is ported and what is left are in [docs/wing-spec.md](../../docs/wing-spec.md).
Nothing has been tried on a real Wing yet; the spec has the list for the first session with one.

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
