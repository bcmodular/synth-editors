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
| Unit tests (`npm test`) | 1,527 in 197 files | 609 in 112 files | 6 s |
| End-to-end, all suites | 299 in seven suites | 138 in six suites | about 4 min in all |
| TR-8S tests (`npm run test:tr8s`) | about 127 | not reviewed | 15 s |

| App | Unit tests | E2E tests | E2E time |
|---|---|---|---|
| Wing | 263 → 158 | 52 → 33 | 1.1 min |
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
| Smoke sets per app | Not needed, I think: each suite is now 6 to 33 tests and at most 1.1 min |
| Run by area, not by app | Only worth it for the JV-2080 and the Wing, the two 1.1 min suites |
| Stop running the X32's suite | Done: the app is removed |
| Thin the settled suites | Done, for all six apps |
| Fewer new end-to-end tests | Followed in practice; not yet written into `CLAUDE.md` |
| A protected list | Replaced by the rule: what protects a device or your files is what was kept |
| Hardware suites on purpose | Still to decide |
| One app launch per test file | Not worth doing at these sizes |

## Still open

### 1. Write the rule into `CLAUDE.md`

The rule is in a session memory, not in the repo, so another session or contributor won't follow it. The
"done" sentence also still says to run a hardware suite whenever the device is connected. Suggested wording:

> A test has to earn its place: add one only for a failure you wouldn't see by using the app (wrong bytes on the
> wire, a write to a device or to the user's files, more cases than a hand check covers), and don't add a test
> file beside every new source file. For UI behaviour, give the user a short "what to try" list instead.
> A change is done when the typecheck, the unit tests and the changed app's end-to-end suite pass. Don't re-run
> end-to-end tests after a refactor that the typecheck and unit tests cover. Run a hardware suite before a
> release and after a change to the device link or protocol code, with the user's go-ahead.

### 2. Unit tests under 1 s

Four files wait on real timeouts and take about 10 s between them, nearly all of the test time: the Wing's `cli/setup` (5.7 s),
the SP-404's `mixer/session` (2.3 s), the H12's `core/hub` (1.6 s) and the Wing's `core/deskSettings` (0.6 s).
All four cover writes, so they stay; fake timers would make them instant. Sharing workers between test files
(`isolate: false`) removes most of the rest. Measured before the cuts, the two together gave 0.7 s. The risk is
test files sharing module state; one run showed none.

### 3. Dead code left by the cuts

- The fake devices and harnesses still have helpers that only deleted tests used (the fake BCR, Launchpad and
  audio input, for example).
- Some source code may now be used by nothing but a deleted test. I haven't checked.

### 4. Suites not reviewed

- **TR-8S Kit Loader:** about 127 tests in its own runner, 15 s. It is under active work in another session.
- **Kit Audition (iPhone):** its Swift tests.
- **Song Manager:** 14 unit tests, also another session's current work.

### 5. The Wing's native and OSC paths

Several Wing end-to-end tests run twice, once per protocol. OSC is the fallback now. Running the OSC half only
for the connection and one write would take about ten tests off that suite.

### 6. The hardware checks

D1–D8 in [remaining-topics.md](remaining-topics.md) are unchanged by any of this, and are where the real risk is.

## To decide

| # | Decision | Suggest |
|---|---|---|
| 1 | The rule and the new "done" wording in `CLAUDE.md` | Do |
| 2 | Unit tests under 1 s: fake timers in four files, shared workers | Do; about an hour |
| 3 | Strip the fakes' unused helpers, and look for source code nothing uses | Do |
| 4 | Review the TR-8S, Kit Audition and Song Manager tests by the same rule | When their sessions are done |
| 5 | OSC half of the Wing's end-to-end tests down to a connection and one write | Optional |
| 6 | Bring back any of the cuts listed above | Your call |
