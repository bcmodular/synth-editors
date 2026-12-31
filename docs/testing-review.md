# Testing review

> Since this was written: the X32 app was removed on 2026-12-31 (tag `x32-final`), and its tests with it. The
> figures below still include it.

Written 2026-12-30, from the code, the git history and one timed run of every suite. It answers two questions:
are we testing things that no longer change, and are we running the tests too often? Both are partly true, and
the cost is almost all in the end-to-end suites. Nothing here has been changed yet: the last section lists what
to decide.

## Where the time goes

| | Tests | Time |
|---|---|---|
| Typecheck | whole repo | 3 s |
| Unit tests (`npm test`) | 1,526 in 196 files | 11 s |
| TR-8S tests (`npm run test:tr8s`) | about 127 in 16 files | 15 s |
| End-to-end, all seven suites | 299 | 10 min |

The unit tests are not a cost worth managing: all of them run in the time one end-to-end test file takes.
Every end-to-end test starts the app afresh (about two seconds each, one at a time), so those suites are where
both suspicions apply.

| App | Source lines | Unit tests | E2E tests | E2E time | Commits, last 14 days | Hardware suite |
|---|---|---|---|---|---|---|
| TR-8S | 8,600 | about 127 (own runner) | none | | 53 | none (the tests can't reach a TR-8S) |
| Wing | 6,400 | 251 | 52 | 1.7 min | 33 | read-only |
| H12 | 5,300 | 192 | 47 | 1.8 min | 21 | read-only |
| JV-2080 | 13,200 | 174 | 50 | 1.6 min | 6 | yes, restores the sound |
| SP-404 | 12,100 | 211 | 55 | 2.1 min | 5 | none |
| TB-3 | 8,700 | 174 | 42 | 56 s | 4 | yes, restores the sound |
| S-1 | 1,800 | 34 | 14 | 9 s | 4 | none |
| X32 (frozen) | 5,900 | 172 | 39 (1 failing) | 1.8 min | 3 | read-only |

## a) Are we testing things that aren't changing?

Yes, and it matters only for the end-to-end tests.

- **Unit tests.** 119 of the 183 test files that sit beside a source file test code that hasn't changed in three
  weeks or more, and 132 test code that has had two commits or fewer, ever. That is what settled pure logic
  looks like (SysEx encoding, patch layouts, parameter tables), and it costs 11 seconds. Leave them alone.
- **TB-3.** Its 42 end-to-end tests were last touched on 16 November. The app has had four commits in two weeks,
  all from work shared across the editors (the shared packages, window memory).
- **SP-404.** 52 of its 55 end-to-end tests date from 11–16 November. The three newer ones are the undo tests of
  27 December.
- **S-1.** 14 tests, each file committed once, on 5–6 December.
- **X32.** Frozen on the assumption that the Wing replaces it, with 39 end-to-end and 172 unit tests. 24 of its test files have a
  twin of the same name in `apps/wing`, since the Wing app is a port. One of its end-to-end tests fails today, twice
  running ("a rename on the desk changes the rig without a restart", `rig.e2e.ts`). I haven't looked into why, since
  the app is frozen; it shows that the suite isn't being run and that nobody has missed it.
- **JV-2080 and H12.** Mixed: `performance`, `write`, `deck` and `targets` are active; `cc`, `library`, `clock`,
  `check` and `sync` have been still for a month.

So about 150 of the 299 end-to-end tests (TB-3, SP-404, S-1 and X32) cover apps that are settled or frozen, and
another 30 or so cover settled corners of the active ones.

One caution before cutting. On 21–28 December I moved the library browser, undo history, knob and window code
out of four editors into shared packages. That work touched every settled app, and the settled suites were the
only evidence it hadn't broken them. They were worth having that week. The lesson I take is that they earn
their keep for wide refactors and not for ordinary feature work, which is an argument for running them rarely
rather than deleting them all.

## b) Are we running them too often?

Yes. There is no CI on push (the two workflows are release builds), so tests run only when a session runs
them, and the rule in `CLAUDE.md` is all or nothing: "the unit tests, the typecheck and the changed app's e2e
suite". In practice:

- A change to one corner of an app runs that app's whole suite. For the JV-2080's Performance tab this week I
  ran all 50 tests twice (after building and after a code-health refactor) and 25 of them a third time before
  committing: about four minutes for a change that the 17 Performance tests could have covered.
- A change to a shared package runs every app that uses it. `packages/ui` meant the TB-3, JV-2080, SP-404 and
  S-1 suites each time: about five minutes a round, several rounds per change.
- Suites are re-run after refactors that only reshape code already tested (the code-health splits), where the
  typecheck and unit tests are the relevant check.

What the runs found is thin. In the work of 21–28 December no end-to-end run failed. The mistakes were caught
by the typecheck (a wrong import and a type) and by the code-health check. I can't speak for sessions I
wasn't in, so treat that as one week's sample.

## What the fakes can't tell us

Every end-to-end suite runs against a fake device that we wrote from our own reading of the protocol. The
docs record several things that only the hardware showed:

- the JV-2080 editor sent program changes on channel 1 while the studio JV listens on 6, and "learnt" every
  patch clicked as the one already loaded;
- DT1s from the JV during an audition were applied to the patch being edited (found by the hardware suite);
- the TB-3 dropping messages sent too close together over USB.

This supports your leaning. For anything that touches a device, ten minutes with the hardware finds more than
another fake-backed test, and the open "check on the device" lists (D1–D8 in
[remaining-topics.md](remaining-topics.md)) are a bigger risk than any missing automated test.

## Ideas

In the order I'd do them. The first four change when tests run and remove nothing.

### 1. A smoke set per app

Tag four to six end-to-end tests in each app `@smoke`: it launches, finds the fake device, one edit reaches
the device, one file is saved and reopened, undo works. Playwright runs them with `--grep @smoke` in about
15 seconds per app. The smoke set becomes the default check for a change to an app; the full suite becomes
something you ask for.

### 2. Run by area, not by app

Most spec files map onto a folder: `performance.e2e.ts` onto `src/performance/`, `mixer.e2e.ts` onto
`src/mixer/`, `deck.e2e.ts` onto `src/deck/`. The rule would be: run the spec files for the area changed, plus
the smoke set. The full suite runs only when the change is to `core/`, the device link, the Electron main
process, or before a release. This can be a rule I follow or a small script (`npm run check`) that reads the
git diff and picks; I'd start with the rule and write the script only if the rule gets misapplied.

### 3. Shared packages: their own tests plus smoke

A change to `packages/ui` or the other shared packages runs the package's unit tests and each consumer's smoke
set, not four full suites. A full run of the consumers is for a change of the kind made on 21–28 December
(moving code between apps and packages), which is rare.

### 4. Stop running the frozen and settled suites routinely

- **X32:** take its end-to-end suite out of any routine. It runs only if `apps/x32` itself changes (and its failing
  test gets looked at then, or never). Its unit
  tests can stay in `npm test` (they cost about a second) or be excluded for tidiness.
- **TB-3, SP-404, S-1:** smoke set only, unless the change is in the area a spec file covers.

### 5. Fewer new end-to-end tests

This is the one that matches your preference most directly. A rule for new work:

- **Pure logic gets a unit test.** Cheap, fast, and it stays useful (the SP-404's desk snapshot, the JV's mode
  check).
- **UI behaviour gets a "what to try" list, not a test.** At the end of a change I give you five or so lines
  aimed at what changed and what it could have disturbed, and you try them, on the hardware where it matters.
- **An end-to-end test is written only when one of these holds:**
  1. it guards something that writes to a device's memory or could lose your work (see idea 7);
  2. it covers a failure path that is awkward to produce by hand (no reply from the device, a half-written
     slot, a file that won't save);
  3. it pins a bug that actually happened.

By that rule the eight end-to-end tests I added this week for SP-404 undo and the JV's Performance tab would
have been two or three: the mode strip holding edits back while the JV is in the wrong mode (a failure path),
and perhaps one undo test per app. Colours following the route and BACK UP AGAIN showing a new name are things
you would see in ten seconds.

### 6. Thin the settled suites, once

Go through the TB-3 and SP-404 lists together and mark each test keep, smoke or retire. Candidates to retire
are tests of how something looks or of a single control doing its one job, for example in the TB-3 "the
distortion type list fits in the window", "DRAWN goes back to the picture", "a reverb knob sets the TB-3"; in
the SP-404 "firmware 5.52 shows quietly", "the Equalizer's gains are readouts under its drawing, not knobs",
"SPECTROGRAM swaps the spectrum for a scrolling spectrogram". Candidates to keep are the ones about what is
sent and when: "opening a set sends nothing", "recalling a slot sends only what differs", "relaunching reopens
the set and sends nothing", "MUTE sends level 0 and shows the remembered level". I'd expect each suite to
roughly halve. This is optional if ideas 1–4 are adopted, since a suite that rarely runs costs little; its
benefit is less to keep in step when the UI changes.

### 7. A protected list that is never trimmed

Some tests protect the hardware's state and your data, not features. They stay, and run whenever their area
changes:

- H12: the switcher refusing settings outside its allowed lists and bit masks, read-back after writes,
  skipping writes that match (flash wear);
- JV-2080: the USER backup before any write, the original never replaced, write and read-back, the copy kept
  when a slot changed on the JV;
- TR-8S: auditioning never saving and giving slot 128 its kit back, song copies only reading, sending;
- Wing: the guard, and Setup's diff before apply;
- TB-3 and JV-2080: the hardware suites restoring the sound afterwards.

### 8. Hardware suites: keep, run on purpose

They are the automated tests with the best record, and they exist for only the TB-3 and JV-2080 (plus the
read-only checks). Run them before a release and after a change to the device link or protocol code, not as
part of "done" for every change. Today's rule says to run them whenever the device is connected.

### 9. TR-8S: leave as it is

It is the most active app (53 commits in two weeks), its tests take 15 seconds, run hidden and need no device.
The only change is idea 5 for new work.

### 10. Later, if the suites still feel slow

Each test launches the app. Sharing one launch across a file's read-only tests would roughly halve the time.
Not worth doing if ideas 1–4 mean the full suites run a few times a month.

## What "done" could say instead

For `CLAUDE.md`, replacing the current sentence:

> A change is done when the typecheck and unit tests pass, the app's smoke set passes, and the end-to-end files
> for the area changed pass. Run an app's full suite for a change to its `core/`, its device link or its main
> process, for a change that moves code between apps and packages, and before a release. Run a hardware suite
> before a release and after a change to the device link, with the user's go-ahead. Don't re-run end-to-end
> tests after a refactor that the typecheck and unit tests cover. For UI behaviour, give the user a short list
> of what to try instead of adding an end-to-end test, unless it guards device memory or user data, covers a
> failure path, or pins a bug that happened.

## What it would save

A typical single-app change today: typecheck, unit tests and one full suite, two or three times, so three to
six minutes of waiting, and about fifteen for a shared-package change. With ideas 1–5: about 30 seconds for
typecheck, unit tests and smoke, plus 20–40 seconds for one or two area files.

What it gives up: a regression in a settled corner of a settled app would be found by you using the app, or at
the next full run before a release, rather than at the commit that caused it. Given how these apps are used
(by you, in the studio, with the installed build replaced on every push), that seems a fair trade.

## To decide

| # | Decision | Suggest |
|---|---|---|
| 1 | Smoke sets, and run by area (ideas 1–3) | Do |
| 2 | X32's suite out of routine; TB-3, SP-404, S-1 smoke only (idea 4) | Do |
| 3 | The rule for new end-to-end tests, with "what to try" lists (idea 5) | Do |
| 4 | Thin the TB-3 and SP-404 suites together (idea 6) | Optional; an hour's review |
| 5 | The protected list (idea 7): anything to add or remove | Confirm |
| 6 | Hardware suites only on purpose (idea 8) | Do |
| 7 | The new wording for "done" in `CLAUDE.md` | After 1–3 and 6 |
