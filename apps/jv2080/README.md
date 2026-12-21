# JV-2080 Editor

A patch editor and librarian for the Roland JV-2080, over SysEx:

- every patch parameter, with the four tones side by side, EFX (a drawing for every type), chorus and reverb;
- a library of `.syx` patches and 16-slot sets, with audition, undo and CC learn;
- BROWSE, for all 768 of the JV's named patches, and WRITE to a USER slot (the USER bank is backed up first);
- a Performance tab: parts 6–10 on a desk with three EFX buses, kept as `.jvperf` files.

There is no release and no user guide yet. The (i) buttons in the app explain each section.

| Document | What it has |
| --- | --- |
| [docs/jv2080-design.md](../../docs/jv2080-design.md) | The design and its phases |
| [docs/jv2080-performance-design.md](../../docs/jv2080-performance-design.md) | USER writes and the Performance tab, and what is left on them |
| [docs/jv2080-remaining.md](../../docs/jv2080-remaining.md) | What is left: mostly checks on the JV |
| [docs/jv2080-sysex-map.md](../../docs/jv2080-sysex-map.md) | The SysEx reference, checked against Roland's manual |

## Running and testing

From the repo root:

```bash
npm run dev:jv2080                 # Vite dev server + Electron window (DevTools on port 9230)
npm run test:e2e:jv2080            # Playwright against a fake JV-2080
npm run test:jv2080                # the same on the real JV (JV_PORT, default "H12MIDI-Pro Port 5")
npm run package:jv2080             # Mac DMGs; add -- --win for a Windows installer
```

The hardware tests send the JV their own patch first and put the JV's back at the end. The tests that write to USER
memory and the Performance tab's tests only run against the fake.

The app is unsigned, as the TB-3 Editor is: the first open of a packaged build needs the extra step in
[apps/tb3/README.md](../tb3/README.md).
