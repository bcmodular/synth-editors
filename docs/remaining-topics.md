# Remaining topics

What the review of 21 Dec 2026 found that is still open, for deciding what to tackle and what to defer.
The **Suggest** column is Claude's proposal; fill in **Decision** (do, defer or drop).

Sections A and B were checked against the code on 22 Dec. Sections C to E come from the review's per-app audits,
which were only spot-checked, so treat single items there as leads.

Already done since the review: the docs pass, `packages/osc`, `packages/ui`, `packages/window-state` (now in every
app), the one editor list, and A1 and A2 (22 Dec): finding the Wing is in `packages/wing-net` for both apps, and the
H12's tests take the Wing's fake desk as `@synth-editors/wing/fake`, a declared dependency. Each app keeps its own
few lines that pass packets between the desk and its page. A3 (27 Dec): the library browser, the library
folder and tree helpers, the undo history and the edit queue are in `packages/ui`; TB-3 and JV-2080 keep their kinds
of file, their snapshot of the session and their drag types. Dropped: the shared chat package for the X32 and Wing apps, since `apps/x32` is frozen.

## A. Shared code still duplicated

| # | Topic | What it is | Size | Suggest | Decision |
|---|---|---|---|---|---|
| A4 | CC-learn glue written per editor | `useCcLearn`, `ccTargets` and `CcSettings` differ by 75 to 123 lines between TB-3 and JV-2080; SP-404 has a third version | Medium | Defer until the S-1 needs it (C4), then extract while adding it | |
| A5 | `Knob` per app | Four copies of one knob that drifted: SP-404's was adapted for the JV-2080, the TB-3's follows the JV-2080's, and the S-1 has its own. The interaction is the same; TB-3 adds the value ring, sizes and a bipolar centre, JV-2080 adds `min`, a CC target and a colour. Nothing conflicts | Medium | Do: one knob in `packages/ui` taking both sets of options. Each app's look needs checking by eye, which the e2e suites don't do | Do (27 Dec): one knob without the value ring for all four editors. To confirm before the TB-3 loses its ring: that this is meant for the TB-3 too |

## B. Features one app has and another lacks

| # | Topic | What it is | Size | Suggest | Decision |
|---|---|---|---|---|---|
| B1 | Undo in the SP-404 editor | TB-3 and JV-2080 have undo; SP40MORE has none | Medium | Do: the shared undo history is in `packages/ui` now | |
| B2 | Hardware test runs for SP-404 and S-1 | There is `test:tb3` and `test:jv2080`, but nothing that runs a suite against the real SP-404 or S-1 | Medium each | Do for the S-1 with C4; defer the SP-404 | |
| B3 | Reaper in two places | The H12 app switches lanes over Reaper's web remote; Song Manager has a fuller bridge. The deck's blank keys kept for Reaper (arm, plugins) are where they could meet | Large | Defer until Song Manager has an app window | |

## C. Build work left, per app

| # | App | What is left | Suggest | Decision |
|---|---|---|---|---|
| C1 | TB-3 | Code signing; morph stays experimental | Defer | |
| C2 | SP-404 | Mix scenes to a file; an on-screen control for storing defaults; a first release (the README points at releases that don't exist) | Do the release; the rest after | |
| C3 | JV-2080 | Performance tab: undo, a "JV is in Patch mode" strip, a "Back up again" button, route colours on the strips. 75 EFX parameters still show raw values. Whole-bank `.syx` | Do the Performance to-dos; defer the rest | |
| C4 | S-1 | Steps 3 to 6: Launchpad and CC learn, audio meter, restore, sequence strip, single-pattern library | Do: the app furthest from finished | |
| C5 | H12 | Capture on the deck; blank keys kept for Reaper; restore from a dump; saved sync presets | Defer until D5 is through | |
| C6 | Wing | Meters and trace; effect models and the monitor path in setup; scenes; takeover; a live check of the prompt | Defer until D6: nothing has run on the desk | |
| C7 | X32 | "UI from the log" phase; modulation and dynamics effect tables | Drop while the app is frozen | |
| C8 | Song Manager | Everything but the Reaper bridge; there is no app window | Needs a plan first | |

## D. Hardware checks left

None of these can be done from the code; each needs you at the device.

| # | App | What is untried | Suggest | Decision |
|---|---|---|---|---|
| D1 | TB-3 | Hot-unplug; the Windows build | Defer | |
| D2 | SP-404 | Phases 3 and 4, the scopes and the firmware reply | Do before the release in C2 | |
| D3 | JV-2080 | 9 unticked checks, plus the USER writes and the 9 Dec work | Do: USER writes change the JV's memory | |
| D4 | S-1 | Everything: nothing has been tried on the S-1 | Do before C4 goes further | |
| D5 | H12 | Most of `docs/h12-test-checklist.md`, including section 10 (two decks, Editor, Playback); Wing playback has never run on the desk | Do | |
| D6 | Wing | Everything: never tried on a real Wing | Do first of all, since the Wing is assumed to replace the X32 | |
| D7 | X32 | 23 of 25 checklist boxes | Drop: the desk is unplugged | |
| D8 | All apps | Window memory was added to seven apps on 21 Dec; only the TB-3 editor was opened by hand. The late-display handling is untried in SP-404, X32 and Wing | Notice in passing | |

## E. Decisions waiting on you

| # | App | Question | Decision |
|---|---|---|---|
| E1 | JV-2080 | Items 4 to 9 in `docs/jv2080-remaining.md` | |
| E2 | SP-404 | Whether to go ahead with the firmware patch for pad sends (`docs/sp404-sends-research.md`) | |
| E3 | H12 | Whether capture gets its own key or Playback cycles through three states | |
| E4 | Wing | Native protocol or OSC as the default | |
| E5 | Docs | User guides for the JV-2080 and S-1: each has a README now, but only SP-404 has a guide | |

## Suggested order

1. D6 and D5: the Wing and the H12's Wing playback on the real desk. Everything in C5 and C6 waits on what they show.
2. B1: undo for the SP-404, on the shared history.
3. D4, then C4: the S-1 on its hardware, then its remaining steps (with A4 and B2).
4. D3 and the Performance to-dos in C3.
