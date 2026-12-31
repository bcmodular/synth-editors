# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Code Health guidance for the CodeScene MCP tools: @AGENTS.md

## Project Overview

Desktop editors for the Roland TB-3, SP-404 MK2, JV-2080 and S-1, with the studio's H12 and Wing apps. Successor to
the TouchOSC layouts in [bcmodular/touchosc-controllers](https://github.com/bcmodular/touchosc-controllers).
This repo is public. The roadmap is in [PLAN.md](PLAN.md); design notes and to-do lists are in `docs/`.

```
apps/tb3/            TB-3 editor: Electron main in electron/, React + TS renderer in src/, Playwright e2e in e2e/
apps/sp404/          SP40MORE, the SP-404 MK2 editor: FX, pad mixer over serial, scopes, controllers (docs/sp404-design.md)
apps/jv2080/         JV-2080 editor and librarian (docs/jv2080-design.md; to do: docs/jv2080-remaining.md)
apps/h12/            H12 target switcher: H12 check, target switching, clock forwarder, AJAZZ deck (docs/h12-spec.md)
apps/wing/           Wing Rack chat control over its native protocol; Setup applied on the desk, the rest not yet tried (docs/wing-spec.md)
apps/s1/             S-1 editor: reads and sends CCs, reads program changes and the backup drive (steps 1–2 built: docs/s1-design.md)
apps/tr8s/           TR-8S Kit Loader: Python and Tk, not Electron; based on Luka Margiani's TR8orS Kit Loader (apps/tr8s/README.md)
apps/tr8s-ios/       Kit Audition, the TR-8S Kit Loader's iPhone companion: Swift; kits from the Kit Loader over Wi-Fi (apps/tr8s-ios/README.md)
apps/song-manager/   Song Manager: only the Reaper bridge so far, no app window (apps/song-manager/README.md)
packages/midi/       Web MIDI access, port listing, SysEx helpers
packages/osc/        OSC 1.0 encode and decode, for apps/h12 (apps/wing takes only its argument type, in its fake desk)
packages/launchpad/  Launchpad Pro Mk1 Programmer layout, LEDs, input parsing
packages/cc-learn/   CC assignments, takeover modes
packages/audio/      USB audio input and the scopes' pure pieces (meters, spectrum, spectrogram)
packages/ui/         What the editors' windows share: fit zoom, value drag, the knob, dialogs, the library browser, undo history, small hooks (each app styles them)
packages/editor-window/  Editors' main processes: one instance per profile, the window shown on a named screen
packages/window-state/   Every app's main process: the window's position and size kept between runs
packages/wing-net/       The Wing's ports and finding it on the network, for the main processes of apps/wing and apps/h12
```

## Commands

Node is at `/opt/homebrew/bin`; add it to `PATH` in non-interactive shells. Run scripts from the repo root.

```bash
npm run dev:tb3                                   # Vite dev server + Electron window
npm test                                          # Vitest unit tests
npm run typecheck
npm run test:e2e                                  # Playwright against a fake TB-3
npm run test:e2e:sp404                            # Playwright against a fake SP-404
npm run test:e2e:jv2080                           # Playwright against a fake JV-2080
npm run test:e2e:h12                              # Playwright against a fake H12, fake decks, a fake Wing and Reaper
npm run test:e2e:wing                             # Playwright against a fake Wing (e2e/fakeWing.ts)
npm run test:e2e:s1                               # Playwright against a fake S-1 and a fake backup drive
TB3_PORT="H12MIDI-Pro Port 6" npm run test:tb3    # Playwright against the real TB-3 (restores its sound afterwards)
npm run test:jv2080                               # the same against the real JV-2080 (JV_PORT, default H12 Port 7)
npm run test:h12                                  # the read-only check on the real H12
npm run dev:tr8s                                  # TR-8S Kit Loader (Python: setup in apps/tr8s/README.md)
npm run test:tr8s                                 # its tests (15 s, hidden), without a TR-8S; npm test doesn't cover it
npm run test:tr8s-ios                             # Kit Audition's core (Swift, on the Mac), and whether its patterns are up to date
npm run test:wing                                 # read-only checks on the real Wing
WING_HOST=192.168.0.192 npm run wing:set          # the Wing's named settings and their values; `-- <setting> <value>` changes one
WING_HOST=192.168.0.192 npm run wing:setup        # what differs between the Wing and the rig file; `-- --apply` applies it (Setup's code)
```

The four editors, the H12 app and the TR-8S Kit Loader are also installed in `/Applications` as packaged apps (TB-3
Editor, JV-2080 Editor, SP40MORE, S-1 Editor, H12 Target Switcher, TR-8S Kit Loader); the H12 deck's Launch App key opens the editors.
`.githooks/pre-push` (`git config core.hooksPath .githooks`) repackages the apps a push changes, in the background
(`scripts/package-local.mjs`, log in `~/Library/Logs/synth-editors-package.log`); `npm run package:local` does all
six at once. A running app keeps its old build until it has quit.

The e2e tests run with the window hidden and out of the Dock; `E2E_SHOW=1` shows it, to watch a test.
A change is done when the typecheck, the unit tests and the changed app's e2e suite pass. Don't re-run e2e tests after a
refactor that the typecheck and unit tests cover. Run a hardware suite before a release and after a change to the device
link or protocol code, with the user's go-ahead. The user often has `npm run dev:tb3`
open and tests on the hardware as work goes along, so keep the app runnable between commits.

A test has to earn its place ([docs/testing-review.md](docs/testing-review.md)): add one only for a failure you wouldn't
see by using the app (wrong bytes on the wire, a write to a device or to the user's files, more cases than a hand check
covers), and don't add a test file beside every new source file. Tests that could prevent corruption on the hardware
matter most. For UI behaviour, give the user a short "what to try" list instead.

## TB-3 editor

- `src/core/` is pure logic (params, SysEx, patch encode/decode, patch sets) with vitest tests beside it.
- `src/editor/` holds the React editor; `useSession` owns the session state (slots, active patch, morph).
- `src/ui/` holds generic controls (faders, dialogs, tooltips).
- The TB-3 talks Roland SysEx (DT1 to write, RQ1 to read back). In the studio it is on MIDI channel 2, behind the
  H12MIDI-Pro interface on Port 6, or on its own USB port (`TB3_PORT="TB-3"`, with Roland's driver). Over USB it drops
  messages that arrive too close together, so every send goes through `editor/pacer.ts`.
- End-to-end tests (`apps/tb3/e2e/`): `tb3.ts` is the harness. It gives each test a throwaway profile and library,
  reads the TB-3 back with RQ1, and restores the TB-3's sound at the end. `fakeTb3.ts` stands in for the hardware.
  With real hardware, a debug app instance must stub `MIDIOutput.prototype.send` before selecting any port.

## H12 target switcher

- Requirements are in `docs/h12-spec.md`. Read it before starting; it lists the only H12 settings the app may change.
- Build order: a read-only check (done: finds the SysEx port, reads firmware and preset), a test of whether the
  Launchkey's arpeggiator follows clock sent to its USB MIDI port (done: it does), target switching (built; on test
  on the hardware), the clock forwarder (built: always on, Nome II to the Launchkey), sync modes (built; All External
  written on the hardware, the other modes not yet tried) and a read-only dump with a rule check (read on the hardware; the clock guard ran on it 2026-12-03, all rules pass).
- Two AJAZZ AKP153E decks (`docs/h12-deck.md`) are the hardware switch, over WebHID in the renderer (`src/deck/`):
  the same keys as the window's Deck tab, from `src/core/deckPair.ts` (the keys themselves are in `core/deckLayout.ts`).
  The left chooses the synth and the right has its keys, Keys → here and Launch App; a press goes through the same calls
  as a click. The main process tells them apart by serial (`electron/deckRoles.cjs`); one alone keeps its side.
  `e2e/fakeDeck.ts` stands in for them (one deck is the left).
- The right deck's Playback and All keys switch channels on the Wing Rack to their recordings and back, over OSC
  (`electron/wing.cjs`, `src/core/wingPlayback.ts`; docs/h12-deck.md › Playback). Nothing else is written to the Wing.
  The same press switches the synth's tracks in Reaper between their MIDI and Audio lanes, over its web remote
  (`electron/reaper.cjs`, `src/core/reaperLanes.ts`, `reaper/synth-lanes.lua`; address and action ID in `src/reaper.json`).
- The right deck's Launch App key opens the synth's editor on the Iiyama (`electron/editors.cjs`): the editors take a single-instance
  lock and `--show-on=<screen>` through `packages/editor-window`. For the makers' own apps (`electron/makersApps.json`) a
  helper with the Accessibility permission moves the window (`native/WindowPlacer.swift`; any change to it loses the permission).
- Only `src/core/switcher.ts` writes to the H12, and it refuses any setting outside its allowed list:
  `SWITCH_SETTINGS` (`core/targets.ts`) for targets, `SYNC_SETTINGS` (`core/sync.ts`) for sync modes,
  `OXI_SETTINGS` (`core/oxi.ts`) for the OXI's routes to the Mac and Audition drums, and
  `CLOCK_GUARD_SETTINGS` (`core/clockGuard.ts`) for blocking clock on inputs other than the Nome II's; the last three's
  entries carry a bit mask (a write changing any other bit is refused). All H12 traffic goes through one queue
  (`settings/useWriter.ts`). Findings on the real H12 are in `apps/h12/README.md`.
- `src/core/` is pure logic (frames, encodings, the port probe) with vitest tests beside it; `src/hub/` is Web MIDI
  and React. `e2e/fakeH12.ts` stands in for the hub; `npm run test:h12` runs the check on the real one (read-only).
- The spec suggests a native MIDI library (`@julusian/midi`) in the Electron main process. The other apps use Web MIDI
  through `packages/midi`. Prefer `packages/midi` for SysEx. The clock test forwarded the Nome II's clock through Web
  MIDI without audible problems, so only use a native library if the forwarder turns out not to be good enough.
- Never write to the H12 without reading back afterwards, and skip writes that match current values (flash wear).
  HxMIDI Tools must be closed while the app writes.

## TR-8S Kit Loader

- Keep the credit and licence: `apps/tr8s/LICENSE` has Luka Margiani's MIT notice and covers only that folder. Never add
  the original's logo.
- On the TR-8S, reading, auditioning, and sending a kit (new or changed, with its outputs) work (2026-12-30); deleting
  and optimising are not yet tried there. Don't send, delete or optimise on it until the user has made a backup.
- `tr8s/backup.py` reads the TR-8S's own backups. Never commit a backup or anything decoded from one, nor
  a `.t8p` pack (`tr8s/pack.py`, read only) or anything from one. Auditioning
  (`actions/audition.py`) must never save on the TR-8S, and must give slot 128, which it always uses, its own kit back.
  The pattern buttons borrow the TR-8S when a kit has built-in sounds, and give it back when they stop (`actions/listening.py`).
- `tr8s/songs.py` copies changed song kits from the TR-8S at the start (works, 2026-12-30). It must only read, and never
  delete or replace a copy. Never commit the factory set or a copy (`.tr8song`).
- `package:local` packages it with its own script, `apps/tr8s/mac/package.py`: the Python and libraries of its `.venv`
  go into the bundle, started by `mac/launcher.c`. It takes the Python files git knows. The version is in both
  `package.json` and `src/config.py`.
- The code is in `src/`: `app.py`, `config.py` and five folders (`window/`, `actions/`, `kits/`, `sound/`, `tr8s/`; README › Code
  layout). Imports start at `src/`: `from kits import library as lib`. `tests/run.py` runs every `tests/test_*.py` in its own
  process. The tests use made-up kits only, and can't reach a real TR-8S (`bench.py` blocks MIDI).
- The window has two views: Build (`window/build_view.py`: kit folders, the kit's samples, pads) and Library (`window/library_view.py`:
  finished kits, outputs, the map of kit slots, sending). They pass a kit as a `PadKit` (`kits/pad_kit.py`). `app.py` has the
  `App` class, made of mixins (README › Code layout): give a method a name no other part has.
- Tags, favourites, hidden and reviewed kits, and what Shuffle put on a kit's pads (`kits/shuffled.py`) are in `tr8s-kit.json` in the user's kit folders, or beside their packs (`kits/kit_marks.py`): the only file the app writes there. Hold `kit_marks.LOCK` from reading that file until writing it: the iPhone's marks come in on another thread.
- A source kit's own file only gets marks and shuffles. Any other change to the pads goes through `change()` (`actions/drafting.py`), which
  makes them a draft; `remember()` alone is for what replaces the pads.
- MIDI in passes notes on to the TR-8S over USB (`sound/live.py`, `Relay`). This app never writes to the H12: a route for it belongs in `apps/h12`.
- Help goes beside the pointer or under a **?** (`window/tips.py`), never permanently in a window; what is happening now stays visible.
- A sound stream's callback never ends its stream (`CallbackStop`): that froze the app on 2026-12-30 (`sound/output.py`).
  Closing one can hang inside macOS too: open and close streams only through `Output.open` / `Output.close`, which never keep the
  window waiting, and don't stop a pattern's stream from kit to kit (`groove.Player` keeps it open, silent).
- Read paths as `config.NAME`, never `from config import NAME`: the tests point them elsewhere.

## Kit Audition (iPhone)

- Its patterns, and the loudness its player is tested against, come from `apps/tr8s/src/sound/groove.py`: after changing a pattern or
  `render` there, run `apps/tr8s/.venv/bin/python -B apps/tr8s-ios/tools/make_data.py`.
- `Core/` is a Swift package without a window, tested on the Mac; `App/` is SwiftUI. `Marks.swift` follows the rules of
  `apps/tr8s/src/kits/kit_marks.py` and `shuffled.py`, and `tr8s-kit.json` is the only file the app may ever write in a kit folder of the user's.
- It syncs with the Kit Loader over Wi-Fi: `apps/tr8s/src/kits/phone_server.py` and `merge.py`, `Core/`'s `MacLink` and `Mirror`. Only samples of
  listed kits may be read and only `tr8s-kit.json` written, each request signed. The Swift tests run against that server itself
  (`tools/pretend_mac.py`); after changing either side, run both suites. Tests bind to 127.0.0.1 and don't advertise: else macOS asks.
- `LoopSource.fill` runs on the audio thread: no waiting for locks, no memory taken or freed there.

## Conventions

- The code is **not** Prettier-formatted (lines run to about 120 columns). Don't run Prettier.
- CodeScene can't score `.cjs` files (`apps/tb3/electron/`).
- `fixtures/local/` holds gitignored third-party patches. Never commit them or anything decoded from them.
  Never open `.tosc` files.
- Commit on `main` in small, sensible steps and push.
