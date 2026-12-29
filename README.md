# Synth Editors

Desktop editors for the Roland TB-3 and SP-404 MK2, with Launchpad Pro Mk1 preset triggering
and CC learn. Successor to the TouchOSC layouts in
[bcmodular/touchosc-controllers](https://github.com/bcmodular/touchosc-controllers).

Also here:

- **JV-2080 editor and librarian**, with CC learn, for the Roland JV-2080 over SysEx. Design notes in
  [docs/jv2080-design.md](docs/jv2080-design.md).
- **S-1 editor**, for the Roland AIRA Compact S-1 over CCs and its USB backup drive. Reading and editing are built;
  the rest of the plan is in [docs/s1-design.md](docs/s1-design.md).
- **H12 target switcher**: picks one target synth for a Launchkey 49 Mk4 and a DOREMIDI pedal by writing routing and
  mapper settings to a CME H12MIDI Pro. Two AJAZZ key decks are its hardware switch: they choose the synth, open its
  editor, and switch its channels on the Wing and its tracks in Reaper between live and recorded. See
  [apps/h12/README.md](apps/h12/README.md).
- **Wing chat control**, for setting up and re-routing a Behringer Wing Rack in plain language ("route the S-1 to
  the sampler", "an 80s gated reverb on the drum machine"), and keeping the desk matched to a rig file. It talks the
  Wing's native protocol, with OSC as the fallback. Not yet tried on a desk. See
  [apps/wing/README.md](apps/wing/README.md).
- **X32 chat control**, the app the Wing's was ported from, for a Behringer X32 Rack over OSC. Frozen since
  2026-12-21: the studio's X32 is being replaced by the Wing. See [apps/x32/README.md](apps/x32/README.md), including
  how to set it up for your own desk.
- **TR-8S Kit Loader**, for building and trying out sample kits for the Roland TR-8S. A Python app, based on
  [TR8orS Kit Loader](https://github.com/LukaMargiani/TR8orS-Kit-Loader) by Luka Margiani (MIT). Not yet tested with a
  TR-8S. See [apps/tr8s/README.md](apps/tr8s/README.md).
- **Song Manager**, so far only a bridge to Reaper (a Lua script and a TypeScript client). See
  [apps/song-manager/README.md](apps/song-manager/README.md).

Status: the **TB-3 Editor** is released (v0.2.0, a pre-release on the
[releases page](https://github.com/bcmodular/synth-editors/releases)). The other apps are in development and have no
release: run them from source, or package them for your own Mac (below). The roadmap is in [PLAN.md](PLAN.md).

## Requirements

- Node.js 22+ (`brew install node`)
- macOS for development (the packaged editors also build for Windows, untested there)

## Development

```bash
npm install
npm run dev:tb3      # Vite dev server + Electron window
npm run dev:sp404    # SP40MORE, the SP-404 MK2 editor (the Phase 0 spike is at #spike)
npm run dev:jv2080   # JV-2080 editor and librarian
npm run dev:h12      # H12 target switcher
npm run dev:s1       # S-1 editor
npm run dev:wing     # Wing chat control (finds the desk on the network)
npm run dev:x32      # X32 chat control (frozen)
npm run dev:tr8s     # TR-8S Kit Loader (Python: set it up first, apps/tr8s/README.md)
npm test             # Vitest
npm run typecheck
```

To install the TB-3 Editor without Node, or to package a release, see
[apps/tb3/README.md](apps/tb3/README.md). The [user guide](apps/tb3/docs/user-guide.md) explains
every feature. SP40MORE, the SP-404 MK2 editor, has its own [README](apps/sp404/README.md) (installing, releasing) and
[user guide](apps/sp404/docs/user-guide.md).

On a Mac, the four editors, the H12 Target Switcher and the TR-8S Kit Loader can also be installed in `/Applications` as apps with their
own names and icons (a run from the checkout shows as "Electron"), and kept up to date on every push:

```bash
git config core.hooksPath .githooks   # once: each push repackages the apps it changes, in the background
npm run package:local                 # all six now (or: npm run package:local -- tb3 sp404)
```

A running app is never replaced: its new build waits and goes in once the app has quit, at the next push (or, for
an editor, when the H12 app's Editor key opens it). The log is `~/Library/Logs/synth-editors-package.log`.

`npm run dev:browser -w @synth-editors/tb3` serves the renderer on its own for use in Chrome,
which asks for MIDI + SysEx permission on first load.

## Layout

```
apps/tb3/            TB-3 editor (Electron main in electron/, React renderer in src/)
apps/sp404/          SP40MORE, the SP-404 MK2 editor (FX, pad mixer, scopes, controllers)
apps/jv2080/         JV-2080 editor and librarian
apps/s1/             S-1 editor (CCs, program changes and the backup drive)
apps/h12/            H12 target switcher (CME H12MIDI Pro routing over SysEx, the AJAZZ decks)
apps/wing/           Wing chat control (Electron; plain-language routing, rig file setup; a port of apps/x32)
apps/x32/            X32 chat control (frozen: the Wing replaces the X32)
apps/tr8s/           TR-8S Kit Loader (Python and Tk; its own MIT license, setup and self-test)
apps/song-manager/   Song Manager: the Reaper bridge (no app window yet)
packages/midi/       Web MIDI access, port listing, SysEx helpers
packages/osc/        OSC messages and bundles, for the X32, Wing and H12 apps
packages/launchpad/  Launchpad Pro Mk1 Programmer layout, LEDs, input parsing
packages/cc-learn/   CC assignments and takeover modes
packages/audio/      USB audio input and the scopes' pure pieces
packages/ui/         What the editors' windows share: fit zoom, value drag, the knob, dialogs, the library browser, undo history, small hooks
packages/editor-window/  Editors' main processes: one instance per profile, the window shown on a named screen
packages/window-state/   Main processes: the window's position and size kept between runs
packages/wing-net/       Main processes: the Wing's ports and finding it on the network (apps/wing, apps/h12)
```

## Credits

The SP-404 MK2 pad mixer talks to the SP-404's USB serial port using the reverse-engineered protocol notes
of the [SparkyMK2](https://github.com/TuscanPL/SparkyMK2) project (GPL-3). The code here was written from
their notes only; none of theirs is copied.

The JV-2080 editor's EFX tables use the parameter order and raw value ranges that tgoelles measured on a JV-2080
for [jv2080-max-for-live](https://github.com/tgoelles/jv2080-max-for-live) (CC BY-NC 4.0). The manual gives
neither. The measured facts are recorded in [docs/jv2080-sysex-map.md](docs/jv2080-sysex-map.md) §7; no code is
copied.
