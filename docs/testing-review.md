# Testing review

First written 2026-12-30 and rewritten on 2026-12-31, after the cuts it led to. It says what the rule for a test
is now, what was cut, what was not looked at, and what is left to decide. The first version, with the
measurements behind it, is in the git history of this file.

## The rule

A test has to earn its place. One stays when all three hold:

1. it catches a specific failure;
2. you wouldn't see that failure by using the app: wrong bytes on the wire, a write to a device or to your
   files, or more cases than a hand check covers;
3. the failure could plausibly happen.

Tests that could prevent corruption on the hardware matter most. Tests of what is plain on screen (labels,
layouts, lists, help, drawings, a control doing its one job) go.

## Where the suites stand

| | Before | Now | Time now |
|---|---|---|---|
| Typecheck | whole repo | whole repo | 3 s |
| Unit tests (`npm test`) | 1,527 in 197 files | 602 in 110 files | about 1 s |
| End-to-end, all suites | 299 in seven suites | 132 in six suites | about 4 min in all |
| TR-8S tests (`npm run test:tr8s`) | 167 checks in 20 files | 133 in 17 files | 8 s |
| Kit Audition (`npm run test:tr8s-ios`) | 32 | 21 | 3 s, and the build |

| App | Unit tests | E2E tests | E2E time |
|---|---|---|---|
| Wing | 263 → 151 | 52 → 27 | 0.9 min |
| H12 | 192 → 117 | 47 → 23 | 41 s |
| JV-2080 | 360 → 91 | 50 → 32 | 1.1 min |
| SP-404 | 211 → 93 | 55 → 21 | 48 s |
| TB-3 | 190 → 80 | 42 → 23 | 21 s |
| S-1 | 34 → 21 | 14 → 6 | 5 s |
| Shared packages | 70 → 35 | | |
| Song Manager | 14, not reviewed | none | |
| X32 | 172 → removed | 39 → removed | |

Every remaining test passed on 2026-12-31: the typecheck, the unit tests and all six end-to-end suites against
their fake devices. No hardware suite was run.

## What was done

- **The X32 app was removed**, with its tests and docs. The tag `x32-final` keeps it; `PLAN.md` has the command
  that brings it back.
- **Unit tests were cut by the rule.** What stayed: wire formats (SysEx, serial frames, OSC, the Wing's native
  protocol, the decks' HID packets), parameter offsets, everything that decides what is written to a device and
  what is refused, the user's files (patches, sets, sessions, backups, the rig file), pacing, and the session
  cases that could drop the patch being edited. What went: display formats, help and drawings, tables restated
  as tests, controller layers, connection status and plain undo and redo.
- **End-to-end tests were cut by the same rule.** What stayed: what the fake device received, refusals, files
  written, and failures that are awkward to cause by hand (a device that doesn't answer, a wrong checksum, a
  deck unplugged while drawing).
- **How carefully.** For the JV-2080's unit tests I read each test before cutting. For everything else I chose
  from the titles. A kept test may be weaker than its title, and a cut one stronger.

## Cuts you may want to question

- H12: which deck is the left one; 12 of the 15 deck tests, including blanking the decks on quit.
- Wing: discovery, the 10 s keep-alive, most of the signal-path check (2 of 7 unit tests kept).
- SP-404: every Launchpad, Launchkey, BCR and CC-learn test; preset and morph behaviour; the scopes.
- TB-3: the Launchpad tests, and undo of morph and of a run of edits.
- JV-2080: CC learn, and reading in a patch chosen on the JV's panel.
- TR-8S Kit Loader: which sample goes on which pad (now only tested through the phone's list), muting a pad, and that every pattern plays every pad.
- Shared packages: the spectrum, spectrogram and waveform pieces, and the tempo readout.

Any of these comes back with `git checkout <commit>~1 -- <file>`; the commits are named per app ("unit tests
kept only for…", "end-to-end tests cut to…").

## What the fakes can't tell us

Every end-to-end suite runs against a fake device written from our own reading of the protocol. Three faults
were found only on the hardware: the JV-2080 editor sending program changes on the wrong channel, DT1s from the
JV during an audition landing in the patch being edited, and the TB-3 dropping messages sent too close together.
For anything that touches a device, ten minutes with the hardware finds more than another fake-backed test.
The open "check on the device" lists (D1–D8 in [remaining-topics.md](remaining-topics.md)) are a bigger risk
than any missing automated test.

## What happened to the first version's ideas

| Idea | Now |
|---|---|
| Smoke sets per app | Not needed, I think: each suite is now 6 to 32 tests and at most 1.1 min |
| Run by area, not by app | Only worth it for the JV-2080 and the Wing, the two 1.1 min suites |
| Stop running the X32's suite | Done: the app is removed |
| Thin the settled suites | Done, for all six apps |
| Fewer new end-to-end tests | The rule in `CLAUDE.md` |
| A protected list | Replaced by the rule: what protects a device or your files is what was kept |
| Hardware suites on purpose | In `CLAUDE.md`'s "done" wording |
| One app launch per test file | Not worth doing at these sizes |

## Still open

### 1. Write the rule into `CLAUDE.md`

Done on 2026-12-31: the rule and a new "done" sentence are in `CLAUDE.md` › Commands. Hardware suites now run before
a release and after a change to the device link or protocol code, not whenever the device is connected.

### 2. Unit tests under 1 s

Done on 2026-12-31: the unit tests report about 0.9 s (1.3 s with start-up), from 6 s. The four files that waited on
real timeouts run on a fake clock or skip the applier's pause, and test files share workers (`vitest.config.ts`).
A test file must now leave nothing behind for the next: fake timers back to real, mocks restored, servers stopped.
The Wing's `cli/setup` test lost its third run (a second `--apply` writing nothing); it is still the slowest, at
about 0.6 s, since it reads the fake desk over TCP.

### 3. Dead code left by the cuts

Done on 2026-12-31. The harnesses lost the helpers only deleted tests used (22 of them: the SP-404's controller
helpers, the H12's second-deck helpers, the JV-2080's controller and panel-patch helpers). The fake devices keep their
controller ports, since the apps look for them. 13 exports in the apps' and packages' source that nothing used
went too. 21 more are used only by a test (captured frames and test fixtures, mostly) and stay.

### 4. The TR-8S Kit Loader, Kit Audition and Song Manager

The first two were reviewed on 2026-12-31, each test read before cutting:

- **TR-8S Kit Loader.** What stayed: all that is sent to the TR-8S or refused, slot 128 given back, notes let go of, copies
  of songs, the user's files (kits, drafts, marks, moving the library, deleting), the phone's sync, the samples made
  for export, and the sound output that once froze the app. What went: help texts, drawing and clicks on pads, the
  lights, shortcuts, search and filters in the lists, and loading and shuffling a kit in the window (what a shuffle
  writes in a kit folder is still tested).
- **Kit Audition.** What stayed: marks in the user's folders, the sync against the real server, the loop on the audio thread,
  and that patterns sound as on the Mac. What went: the filter, the made-up kits, how Shuffle steps, and the lights.
- **Its windows.** Two of the TR-8S test files still put a window on the screen for up to 0.8 s, behind the others: a call of
  Tk's that `src/window/quiet.py` did not block. It does now.


Not reviewed: **Song Manager**, 14 unit tests, another session's current work.

### 5. The Wing's native and OSC paths

Done on 2026-12-31, by removing the OSC path itself: it was a fallback from before the Rack arrived, and nothing
used it. Six end-to-end tests ran a second time over OSC; they and the OSC client's unit tests went with it.

### 6. The hardware checks

D1–D8 in [remaining-topics.md](remaining-topics.md) are unchanged by any of this, and are where the real risk is.

## To decide

| # | Decision | Suggest |
|---|---|---|
| 1 | The rule and the new "done" wording in `CLAUDE.md` | Done |
| 2 | Unit tests under 1 s: fake timers in four files, shared workers | Done |
| 3 | Strip the fakes' unused helpers, and look for source code nothing uses | Done |
| 4 | Review the TR-8S, Kit Audition and Song Manager tests by the same rule | Done but for the Song Manager, when its session is done |
| 5 | OSC half of the Wing's end-to-end tests down to a connection and one write | Done: the OSC path is removed |
| 6 | Bring back any of the cuts listed above | Your call |
