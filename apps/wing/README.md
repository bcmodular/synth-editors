# Wing chat control

A port of [the X32 app](../x32/README.md) to the Behringer Wing Rack, in progress. So far it finds the desk, connects
over OSC (UDP 2223), reads it, and shows the rig it works out from the desk's names: sources and their sends, buses
and where they go, and the 16 FX slots. It writes nothing to the desk yet.

What differs from the X32, what is ported and what is left are in [docs/wing-spec.md](../../docs/wing-spec.md).
Nothing has been tried on a real Wing yet.

```bash
npm run dev:wing                              # the app; on first run it finds the desk by broadcast
npm run fake:wing                             # a fake Wing on 127.0.0.1:2223
WING_HOST=127.0.0.1:2223 npm run dev:wing     # the app, pointed at it
npm run test:e2e:wing                         # Playwright against the fake; never reaches a real desk
WING_HOST=<desk address> npm run test:wing    # read-only checks on a real desk
```

The Wing has one OSC subscription for all clients: while this app is connected, another OSC client (Bitfocus
Companion, say) stops getting updates, and the other way round.
