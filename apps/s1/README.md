# S-1 Editor

An editor for the Roland AIRA Compact S-1. The S-1 has no SysEx, so the editor works from two sources: the CCs and
program changes the S-1 sends and receives, and the `.PRM` pattern files on its USB backup drive. Every value shows
whether it is live, from the last backup, or unknown.

Built so far (steps 1 and 2 of the build order in [docs/s1-design.md](../../docs/s1-design.md)):

- reading: CCs and program changes, and backups imported from the S-1's drive (IMPORT and EJECT);
- editing: knobs and switches send CCs, SEND ALL, undo and redo per pattern;
- the 8 × 8 pattern grid, which chooses a pattern by program change.

Not built: the Launchpad and CC learn, the live waveform and meter, restore to the S-1, and the sequence view.
**Nothing has been tried on the S-1 yet**: the design lists what to check, and the encodings still to confirm are
marked CHECK in `src/core/params.ts`. There is no release and no user guide.

## Running and testing

From the repo root:

```bash
npm run dev:s1          # Vite dev server + Electron window (DevTools on port 9231)
npm run test:e2e:s1     # Playwright against a fake S-1 and a folder standing in for the backup drive
npm run package:s1      # a packaged build
```

The unit tests that read real patterns need a backup in `fixtures/local/s1/`, which is gitignored.
