<p align="center"><img src="assets/logo.png" width="128" alt="TR-8S Kit Loader icon"></p>

<h1 align="center">TR-8S Kit Loader</h1>

An app for building and trying out sample kits for the **Roland TR-8S**, on the Mac.

**Based on [TR8orS Kit Loader](https://github.com/LukaMargiani/TR8orS-Kit-Loader) by Luka Margiani** (MIT license), a
Windows app. The kit format, the USB protocol, the sample editor and most of the window are his work. This version is
separate from his: please don't report its problems to him. It adds:

- running on macOS;
- looping patterns to hear a kit in context, through a sound output of your choice;
- kit folders, Shuffle and Back, for trying kits quickly;
- sorting samples by what their names say, and a saved index for large libraries;
- a base kit for new kit files;
- Keep, which saves a kit you like under the TR-8S bank it suits, with a code in its sample names.

> **Only partly tested with a TR-8S.** Reading it and auditioning kits work. Sending, deleting, optimizing and kit files
> come from the original, which was tested on one, but have not been tried in this version. Make a backup on the TR-8S
> (**UTILITY → Backup**) and copy its SD card before you send, delete or optimize anything.

Drop in your own WAV, AIFF or FLAC one-shots and trim, fade, filter and shrink them. Then send the kit straight to the
TR-8S over USB, or save it as a `.t8k` kit file for the SD card. The app always knows how much of the TR-8S sample
memory you are using, so kits never fail to load because the memory is full.

![Main window](docs/main-window.png)

> TR-8S Kit Loader is an independent project. It is not made, endorsed or supported by Roland Corporation.
> "Roland", "TR-8S" and "AIRA" are trademarks of Roland Corporation, used here only to describe what the app works with.

---

## Contents

- [What it does](#what-it-does)
- [Install](#install)
- [Quick start](#quick-start)
- [The main window](#the-main-window)
- [The sample editor](#the-sample-editor)
- [The sample library](#the-sample-library)
- [Getting kits onto the TR-8S](#getting-kits-onto-the-tr-8s)
- [TR-8S memory: the rules that matter](#tr-8s-memory-the-rules-that-matter)
- [Managing the TR-8S memory](#managing-the-tr-8s-memory)
- [Projects and files](#projects-and-files)
- [Keyboard and mouse](#keyboard-and-mouse)
- [Troubleshooting](#troubleshooting)
- [Building from source](#building-from-source)
- [How this was made](#how-this-was-made)
- [License](#license)

---

## What it does

- **11 pads**, one for each TR-8S instrument (BD, SD, LT, MT, HT, RS, HC, CH, OH, CC, RC), each in its TR-8S color.
  Pads you leave empty play the built-in 909 sound for that instrument.
- **Drag and drop** samples or folders onto the pads, or load a whole folder at once. Each file goes to a pad that suits
  its name.
- **A sample editor** in the style of Ableton's Simpler, with:
  - draggable start and end markers;
  - fade-in and fade-out;
  - high-pass and low-pass filters;
  - volume from −∞ to +6 dB;
  - a Normalize toggle;
  - Trim silence.
- **Memory savers on every pad:**
  - **Mono** halves the size of a stereo sample (stereo files start with it on);
  - **22.05 kHz** halves it again;
  - **Fit** shortens a sample to one memory block with a smooth fade.
- **Click-free.** Every cut ends with a short fade, so there are no clicks when a sound stops.
- **Your files are never changed.** Samples are only ever read. All editing is applied to the copy that goes into the
  kit.
- **Send to the TR-8S over USB.** The app:
  - uploads only the samples that aren't on the TR-8S yet (samples already on it are re-used, not duplicated);
  - writes the kit into the slot you choose;
  - keeps the kit after a power cycle.
- **Save `.t8k` kit files** for the TR-8S SD card. You can also open and edit existing `.t8k` files, including kits
  exported from a TR-8S.
- **Copies of your song kits.** At the start, kits in banks 2-8 that have changed are copied to the computer.
- **Kits from your backups.** Add the backups your TR-8S made on its SD card, search their kits by name or sound, open one
  to change it or send it to a slot, or hear kits one after another on the TR-8S itself.
- **Memory tracking.** After one USB read, the memory bar shows the TR-8S's real memory: samples, kits and free blocks.
  It also shows how much the current kit would add.
- **A sample library.** Add your sample folders once, then browse and search them, filtered by type (kick, snare, hat…).
  Samples that are already on the TR-8S are marked.
- **Clean-up tools** for the TR-8S:
  - list every user sample and which kits use it;
  - delete selected samples, with a warning that names each affected kit;
  - delete all unused samples;
  - optimize (defragment) the memory.
- **Resizable.** The pads re-flow into more rows when the window is narrow. Size presets go from 80 % to 120 %.

## Install

There is no download: run it from source or make a Mac app of it, as in [Building from source](#building-from-source).

### For USB: install the Roland driver

USB features need Roland's **TR-8S driver** (download it from Roland's TR-8S support page). After installing
it:

- connect the TR-8S with a USB cable and switch it on (normal mode, **not** Storage mode);
- leave **UTILITY → MIDI → Device ID** at **17** (the factory setting);
- close any other program that uses the TR-8S over MIDI (a DAW, for example) while the app talks to it.

Without the driver you can still do everything except USB: build kits, edit samples and save `.t8k` files for the SD
card.

## Quick start

### Kit straight to the TR-8S (recommended)

1. Connect the TR-8S by USB and press **Read TR-8S (USB)** at the bottom of the window. The memory bar now shows the
   real memory of your TR-8S.
2. Drag samples onto the pads, or click **Load folder…**.
3. Look at the orange part of the memory bar: that is what this kit adds. If it is too much, press **Mono**, **22.05 kHz**
   or **Fit** on the long pads.
4. Type a **Kit name**, click **Send to TR-8S (USB)…**, and pick the kit slot to write to.

It takes about 9 seconds per memory block to upload new samples. Samples that are already on the TR-8S are re-used
and take no time.

### Kit to the SD card

1. Press **Read TR-8S (USB)** once, ever. The app copies one kit's settings (effects, tune, decay…) from your TR-8S, and
   brand-new kit files start from those settings. (You can skip this if you only edit `.t8k` files exported from your
   TR-8S.)
2. Build the kit as above.
3. Set the **TR-8S SD card** folder (the card's drive, or its `ROLAND\TR-8S` folder) and click **Export to SD card**.
   You can also save a `.t8k` anywhere with **Save .t8k…**.
4. On the TR-8S: **UTILITY → Import → Kit → EXPORT**, pick the kit, pick the destination slot, then **OK**.

## The main window

![Main window](docs/main-window.png)

### Toolbar (the dark box at the top)

| Button | What it does |
|---|---|
| **New kit** | Empties all pads. |
| **Open…** | Opens a project (`.tr8proj`) or a TR-8S kit (`.t8k`). The samples of an opened kit appear on the pads and can be edited. |
| **Load folder…** | Loads the samples in a folder onto the free pads that suit them: kicks on BD, snares on SD, and so on. |
| **Save project…** | Saves the kit as a project: pads, settings and links to your sample files. You choose where. |
| **Save .t8k…** | Writes a TR-8S kit file anywhere you like. |
| **Send to TR-8S (USB)…** | Uploads the kit to a kit slot on the TR-8S. |
| **Export to SD card** | Writes the kit straight into `ROLAND\TR-8S\EXPORT\KIT` on the SD card. |
| **TR-8S rules** | All the memory and format rules, in plain language. |
| **Kit name** | Up to 16 characters, shown on the TR-8S display. |
| **Size** | A dropdown, 80–120 %: makes all text, pads and lists smaller or larger. |

The toolbar wraps onto a second line when the window is narrow.

### Pads

Each pad shows:

- its key (1–0, -), its instrument and its TR-8S color. Click the colored header to change the color; the color is
  saved in the kit;
- **✕**, which empties the pad (it then plays the built-in 909 sound);
- the waveform, which you click to select the pad and hear it;
- the sample name and type, and its length, size and memory blocks;
- a line about the TR-8S when the same sample is already on it;
- **▶** (play), **Shuffle** (another sample of the same type), **Edit** (opens the editor), and the three toggles **Mono**, **22.05 kHz** and **Fit**. A toggle is
  orange when it is on. On a pad without a sample, all but Shuffle are grey: a built-in sound is only on the TR-8S.
  Mono is grey for a sample that is mono already.
  **▶** works there while you [audition](#hearing-kits-on-the-tr-8s) that kit.

### Patterns

**Play pattern** loops a two-bar beat with the samples on the pads: two each of techno, house, DnB and garage. It keeps
playing while you load other samples or change pads, so you hear each change in context. **−** / **+** set the tempo;
click the lit pattern, or press **Space**, to stop.

- Pads with a built-in sound are silent: those sounds are only on the TR-8S.
- You hear the samples as they are sent, without the TR-8S's own tune, decay, level and effects.
- **Output ▾** (macOS) sends the app's sound, patterns and previews alike, to an audio interface or mixer of your
  choice; the Mac's own sound setting stays as it is. It uses the first two channels of that output. While the chosen
  output is not connected, sound goes to the Mac's own output and the button says so.
- **MIDI in ▾** plays the kit from a sequencer or keyboard instead: pick the MIDI input it comes in on. The app listens
  for the TR-8S's own notes on channel 10, so a sequencer that plays the TR-8S needs no changes, only a copy of its MIDI
  sent to the computer. The button is lit while notes come in. Turn the TR-8S down, or you hear both. The app is silent
  while you audition a built-in kit, because the notes play that on the TR-8S.
- The patterns are plain text in `groove.py`: add your own there. They are not sent to the TR-8S.

### Trying kits: kit folders, Shuffle, Back

Start a pattern, then:

- **Kit folders** (a chip in the library) lists the folders in your sample packs that hold one kit, inside the folders
  they are in on the disk, with the number of hits after the name. Click one, or move with the arrow keys, to put its
  sounds on the pads that suit them. It replaces the kit on the pads. A folder counts as a kit when it has 5 to 40
  single hits and is called a kit, or has a kick, a snare or clap, and a hat. Kits repeated for several samplers are
  listed once. With more sounds than pads, some are left out.
- **Shuffle** on a pad swaps its sample for another of the same type from the same kit folder, stepping through the ones
  not on a pad yet; low toms stay low where the names say so. **Shuffle all** does it for every pad, at random, and
  fills empty ones. Where the kit has no spare one of the
  same type, a similar one takes its place (clap and snare, rim and percussion, crash and ride), and with none of those
  either the sound stays and the pad's Shuffle is grey. Without a kit folder, a pad's samples come
  from the folder its own sample is in. Pads set to a sound of the TR-8S are left alone.
- **Keep to kit** off makes Shuffle pick at random from the whole library instead: from what **Search** shows, so type
  `sp1200` there to shuffle only those. Either way it never offers a sample that is already on a pad.
- **← Back** undoes the last kit folder, Shuffle, sample load or ✕, up to 100 steps. Changes made with Edit, Mono, 22.05 kHz
  or Fit since that step go too.

### Keeping a kit

**Keep this kit…** saves the kit on the pads for later. Nothing is sent to the TR-8S. Choose a bank, check the code
and the name, and press Return. The banks sort kits by how they sound, not by genre, as many suit several genres:
**1 Clean machines**, **2 Processed machines**, **3 Real drums** and **4 Everything else**. You can also type one of your
own. Keep saves three things in `Documents/TR-8S Kit Loader/<bank>/`:

- a **project**, to go on editing here;
- in `For SD card`, a **kit file** with the sounds on the pads;
- in `For SD card`, a second kit file, **SPARES**, with the kit folder's sounds that are on no pad (two if there are
  many). The TR-8S imports only samples that a pad uses, so spares need pads of their own.

To put them on the TR-8S, copy the files from `For SD card` to `ROLAND/TR-8S/EXPORT/KIT` on its SD card and import them
there. Import the spares only if you want them: they use a kit slot and memory like any kit. Once imported, the spares'
kit can be overwritten; its samples stay, and any kit can use them.

A kit of **built-in sounds only**, such as most kits from a backup, is kept as just a project, under its own name and
without a code: the TR-8S can't read a kit file without samples. Open it and use **Send to TR-8S (USB)…**.

**The code** tells you on the TR-8S which kit a sample belongs to, as the TR-8S doesn't record that itself. It is short,
made from the pack and the kit, and starts every name: `808C1 BD DECAY C` is on a pad of the kit `808C1 CLEAN KIT`, and
`808C1+ COWBELL A` is one of its spares. You can change it in the window, which warns when another kept kit has it.

Next to the button you see where the kit is kept, and whether it has changed since. Keep it again to update its files.
With another bank, name or code you get new files, and the old ones stay. In the library, **Kits** lists them all; a
kept kit opens as its project, with its spares still there for Shuffle.

### Memory bar

At the bottom: *used / 606 s*, *samples / 400*, *kits / 128*, and how much the current kit adds (in orange).

- **Read TR-8S (USB)** reads the real state of your TR-8S.
- **?** explains the bar.
- **Details…** opens the TR-8S memory window ([Managing the TR-8S memory](#managing-the-tr-8s-memory)).

## The sample editor

Click **Edit** on a pad.

![Sample editor](docs/sample-editor.png)

- **The waveform shows the result.** The untouched sample is drawn in gray, and in front of it, in the pad's color, is
  exactly what goes to the TR-8S: fades, filters, Volume and Normalize included. You see a fade-out make the tail
  shrink, or a high-pass filter take the low end out of a kick. The pads show this result too (without the fade
  lines).
- **S / E markers.** Drag on the waveform to move the nearest marker (S = start, E = end). The darkened parts are cut
  off.
- **Zoom (like Simpler).** Point at the time ruler above the waveform: the cursor becomes a magnifying glass. Click a
  spot and drag **down to zoom in** on it, **up to zoom out**, and sideways to scroll. Double-click the ruler to see
  the whole sample again. Use it to place the markers exactly.
- **Knobs:** drag up or down, use the mouse wheel or the arrow keys, or double-click to reset. The name of the knob the
  arrow keys control turns orange.
  - **Volume:** −∞ to +6 dB, default 0 dB.
  - **Fade in / Fade out:** smooth S-curve fades, also shown as the white line.
  - **HPF / LPF:** high-pass and low-pass filters. Under the filter graph, **HPF … dB/oct** and **LPF … dB/oct**
    switch each filter's slope (6, 12, 24, 36 or 48 dB/oct; 24 is the default). **Linear phase** keeps the phase
    intact, but it can smear the attack of a hit with a faint pre-echo, so try it by ear.
- **Filter graph** (next to the knobs): the white line is the HPF/LPF response. Gray is the sample's own frequency
  spectrum, and the colored part is what is left after the filters.
- **Normalize:** when on, the sample is raised to full level (peak 0 dB) before the volume knob.
- **Clip guard (always on):** if the edits push the sample over 0 dB (cutting the lows can make it louder, and so can
  Volume above 0 dB), the whole sample is turned down until its peak is at 0 dB, so it never distorts. A sample that
  stays at or below 0 dB is not changed.
- **Trim silence:** moves the markers to where the sound starts and ends.
- **Play** previews exactly what will go into the kit. **Reset** undoes all edits.
- The top line shows the new length, the size and how many TR-8S memory blocks the sample takes.
- If this sample is already on your TR-8S with other settings, the editor says so. **Use TR-8S settings** switches to
  those settings, so the sample on the TR-8S can be re-used instead of uploaded again.

Every edit is applied in the same way to the `.t8k`, the USB upload and the optional WAV copies. Your original file
never changes.

## The sample library

The panel on the left.

- **+ Folder** adds a sample folder (it is scanned, including sub-folders). You can also **drag folders or single
  files from Explorer** onto the library. **− Remove** removes the selected folder or file from the library; it never
  deletes files.
- **Samples of opened kits join the library.** When you open a `.t8k` kit (or a project whose samples are no longer on
  your PC), its samples are saved as WAV files in `Documents\TR-8S Kit Loader\Kit samples\<kit name>` and that
  folder is added to the library, so you can use them in other kits.
- Folders start closed. **Close all folders** (under the list) closes any you opened.
- The folders are read in the background, and the result is kept: the first read of a very large library takes a minute
  or two, later ones only look for changes. A folder on a drive that is not connected stays in the library.
- **Search** filters by the words you type, in file and folder names. Searches, types and counts show each recording
  once, also when a pack repeats it for several samplers; the folders show every file. Long results stop at 1000. The **type chips** (Kick, Snare, Closed hat…) filter by type and show how many samples of
  each type you have. Types come from file and folder names (`sounds.py`).
- **Click** a sample to preview it. **Double-click** it, or press **Enter**, to load it into the selected pad. You can
  also drag it onto any pad.
- **The TR-8S samples folder** (at the top of the list, after a USB read) lists every user sample on your TR-8S, also
  ones that are not in your library. Load one into a pad like any other sample: the pad then plays that sample as it
  is, using no new memory. Such pads can only be sent with **Send to TR-8S (USB)**, since a kit file cannot point at
  samples already on the TR-8S. These samples cannot be previewed, because their audio is on the TR-8S, not on your PC.
  The **On TR-8S** chip shows only what is on the TR-8S.
- **The Kits chip** lists your kits: the `.t8k` and `.tr8proj` files in your library folders and in
  `Documents\TR-8S Kit Loader`, and the kits on the TR-8S that use your samples (factory kits are left out). The
  TR-8S column says where each kit is: `PC`, `TR-8S 12` (kit slot 12), or `PC · TR-8S 12` for both. Kits are matched
  by name (a kit file's file name). Double-click a kit file to open it.
- **The Backups chip** lists the kits in backups of a TR-8S, see [Kits from a backup](#kits-from-a-backup).
- **The TR-8S column** tells you where a sample is used:
  - <b>green</b>, for example `US 12 · 3 kits`: on the TR-8S and used by kits;
  - <b>yellow</b>, `US 12 · no kit`: on the TR-8S, but no kit uses it (it still takes memory);
  - empty: not on the TR-8S.
- When you load a sample that is already on the TR-8S, the app uses the same settings automatically so the copy on the
  TR-8S can be re-used. If a *similar* sample is on it (the same file with other settings, for example), the app warns
  you.

## Kits from a backup

A backup made on the TR-8S (**UTILITY → Backup**) holds all its kits and samples. Click the **Backups** chip, then
**+ Backup…**, and pick one or more `.bin` files (on the SD card, or a copy of it, in `ROLAND/TR-8S/BACKUP`). The app only
reads them where they are; keep the `.txt` next to each one, as it names sounds an older backup leaves out.

- **Search** finds kits by their name, the names of their sounds, or the backup's name.
- **Double-click** a kit, or press **Enter**, to put it on the pads with all its settings. Then change what you like, and use
  **Send to TR-8S (USB)…**. Built-in sounds are silent in the app, because they are only on the TR-8S.
- **− Remove** takes the selected backup off the list. Its file stays.
- **Use as factory set** is for a backup made on a TR-8S with only its factory kits. Its kits move to a list of their own,
  **Factory**, and are kept by the app, so they are there without the backup's drive. Kits that use samples are left out.

## Copies of your song kits

The **Songs** list holds copies of the kits in banks 2-8 of the TR-8S (kits 17–127; the last one, 128, is left for trying
kits). When the app starts with a TR-8S connected and stopped, it reads those kits in the background and copies the ones
that are new or have changed, with their samples. **Check TR-8S now** does it again. The TR-8S is only read.

- A changed kit gets a new copy. The earlier ones stay, inside the newest: click its arrow. The app never deletes a copy.
- **Double-click** a kit to put it on the pads, for example to send it back with **Send to TR-8S (USB)…**.
- The TR-8S column says whether the copy is the same as the kit in that slot at the last check. **Only here**: that kit is
  no longer in the slot.
- At the first check, kits that are the same as one in your backups or the factory set are not taken as songs, until they
  change. So add your backups first; without any, every kit in those banks is copied.
- Patterns and system settings are not copied. For those, make a backup on the TR-8S.

### Hearing kits on the TR-8S

This works in **Backups**, **Factory**, **Songs** and **Kits**, for kits of built-in sounds.

1. Stop the TR-8S, and press **Audition on TR-8S**. Pick a spare kit slot.
2. Click a kit, or go through the list with the arrow keys. Each one is put in that slot, and the TR-8S changes to it and
   plays the picked pattern. The pattern buttons, the tempo and the space bar now work on the TR-8S.
3. Double-click the kit you are hearing to put it on the pads. **▶**, a click on a pad and the keys 1–0 and - then play its
   sounds on the TR-8S.
4. Press the button again to stop. The slot gets its own kit back, and the TR-8S goes back to the kit it was on. Until
   then the slot keeps the last kit you heard, also when you pick other kits on the TR-8S.

Nothing is saved on the TR-8S. It must follow program changes (**UTILITY → MIDI → Rx Prog Chg: ON**).

Kits that use your own samples are heard on the computer. Click one in the same list, or put samples on the pads, and a
pattern that is playing goes on there; click a kit of built-in sounds and it goes on on the TR-8S. The kit's pads with a
built-in sound are silent on the computer. Your own pads stay as they are until you double-click a kit.

## Getting kits onto the TR-8S

### Over USB (best)

**Send to TR-8S (USB)…** asks for a kit slot (1–128) and shows what is in each slot. Then it:

1. checks the memory and refuses kits that do not fit;
2. uploads only the samples that are not on the TR-8S yet;
3. writes the kit into the slot and checks that it arrived.

A new kit keeps the kit settings (effects, tune, decay…) of the slot it goes into. A kit you opened from a `.t8k` keeps
its own.

### Over the SD card

- **Import always duplicates.** Every time you import a kit, its samples are added to the TR-8S again, even if they
  are already there. Importing the same kit twice uses twice the memory. USB doesn't have this problem.
- Format the card in the TR-8S (**UTILITY → SD CARD FORMAT**). Kits go in `ROLAND\TR-8S\EXPORT\KIT`.
- **Also save WAVs to SAMPLE** (off by default) also writes the processed samples to `ROLAND\TR-8S\SAMPLE`, for the
  TR-8S's own sample import.
- Don't import a kit with no samples. The TR-8S rejects it (Read Error), and the app won't create one.

## TR-8S memory: the rules that matter

The TR-8S has **400 sample slots** and **408 memory blocks**. Each block is 128 KB, which is 1.49 s of mono audio at
44.1 kHz; together they hold 606 s.

- **Every sample uses whole blocks.** A 0.1 s hi-hat still uses one full block (1.49 s). One-shots fill the 400 slots
  long before they fill the memory.
- **Mono up to 1.48 s or stereo up to 0.74 s = 1 block.** Longer or stereo sounds take more blocks.
- **Mono** halves a stereo sample. **22.05 kHz** halves it again (it sounds a little duller). **Fit** shortens a sample
  to exactly one block, with a smooth fade at the end.
- **The same sample with other settings is another copy.** Mono, 22.05 kHz, trims, fades, filters and volume all
  change the audio, so they make a new sample on the TR-8S.
- **Empty pads cost nothing.** They play the built-in 909 sound.
- Deleting samples can leave gaps. **Optimize** packs the memory together again.

All of this is also inside the app, under **TR-8S rules**.

## Managing the TR-8S memory

**Details…** (next to the memory bar) opens the TR-8S memory window. It shows the following, after a USB read:

- **Memory:** used and free blocks, the slot count, and whether the memory is fragmented.
- **Kits using your samples:** each kit, with its number of samples and how much memory they use.
- **Samples on the TR-8S:** every user sample, with its size and the kits that use it.
  - Select one or more samples and click **Delete selected…** (or press Delete). If any kit uses a selected sample, the
    warning lists each kit by number and name, and the pads that change. For example:
    `Kit 3 "MY KIT": BD → 909 Bass Drum`. Those pads switch to the built-in 909 sound.
- **Delete unused samples…** deletes the samples that no kit uses.
- **Optimize…** defragments the memory. It says "Nothing to optimize" when there are no gaps.

While the app works on the TR-8S, the TR-8S display shows a "Kit Loader" message and its panel is locked. Don't switch it off
during an upload, delete or optimize.

## Projects and files

| File | What it is |
|---|---|
| `*.tr8proj` | A project: kit name, colors, every pad's settings and a copy of its untouched sample, so it opens without the original files. |
| `*.t8k` | A TR-8S kit file, the same format the TR-8S exports. |
| `%APPDATA%\TR-8S Kit Loader\` | The app's own data: settings (window size, zoom, SD folder, library folders), the last TR-8S read, which library files were uploaded, and the kit settings copied from your TR-8S. Delete this folder to reset the app. |
| `Documents\TR-8S Kit Loader\` | Default folder for projects and kits. |
| `Documents\TR-8S Kit Loader\<bank>\` | Kits saved with **Keep this kit…**: projects, and kit files in `For SD card`. |
| `Documents\TR-8S Kit Loader\Songs\` | Copies of the song kits on the TR-8S (`.tr8song`): one file for each version of a kit, with its samples. |
| `Documents\TR-8S Kit Loader\Kit samples\` | The samples of kits you opened, as WAV files, so the library can use them. |

Nothing is sent anywhere except to your TR-8S over USB. The app never connects to the internet.

## Keyboard and mouse

| Key / action | What it does |
|---|---|
| **1 2 3 4 5 6 7 8 9 0 -** | Play the 11 pads (BD … RC) |
| Click a pad | Select it and preview it |
| Drag files or a folder onto a pad | Load them: the first goes on that pad, the rest on the pads after it |
| Drag files onto an empty part of the window | Load them onto the free pads |
| Mouse wheel over the pads | Scroll the pads |
| Library: click / double-click / Enter | Preview / load into the selected pad |
| Editor knobs: drag, wheel, arrows, double-click | Change / fine-tune / reset |
| TR-8S memory window: Delete | Delete the selected samples |

## Troubleshooting

**"No answer from a TR-8S over USB"**

- Is the Roland TR-8S driver installed? Is the cable a data cable?
- The TR-8S must be in normal mode, not Storage mode.
- Set **UTILITY → MIDI → Device ID** to 17.
- Close any other program that uses the TR-8S (a DAW, Roland's own tools).

**"A kit file needs a starting kit"**
: Press **Read TR-8S (USB)** once with your TR-8S connected, or open a `.t8k` exported from your TR-8S first. The app
  ships with no kit data of its own.

**The TR-8S shows Read Error when importing**
: The kit has no samples, or the card is damaged. Format the card in the TR-8S and export again.

**The memory bar says "not read yet"**
: Press **Read TR-8S (USB)**. Until then the app counts only the current kit.

**Memory full**
: Use **Mono**, **22.05 kHz** or **Fit** on long or stereo pads, or delete unused samples under **Details…**.

## Building from source

On Windows (this version is untested there) you need Python 3.12 or later.

```bash
pip install -r requirements.txt
```

```bash
python app.py
```

### On a Mac

Runs from source on Apple Silicon. Use Python 3.12 with Tk: python-rtmidi 1.5.8 has no ready-made Mac build for newer
versions.

```
python3.12 -m venv .venv
.venv/bin/python -m pip install numpy scipy soundfile tkinterdnd2 python-rtmidi pillow sounddevice
```

Then double-click `run-mac.command`, or run `.venv/bin/python app.py`. Settings are kept in
`~/Library/Application Support/TR-8S Kit Loader/`. The first start copies them from the original app's folder, if it is there.

**Base kit ▾** chooses the kit whose settings (outputs, effects, tune, decay…) new `.t8k` files start from. Sending a
new kit over USB still keeps the settings of the slot it goes into.

### As a Mac app

From the root of the repo, once the steps above are done:

```bash
npm run package:local -- tr8s
```

This builds **TR-8S Kit Loader** with the Python and libraries in `.venv`, and installs it in `/Applications`. The app
needs nothing else, and shares its settings with a run from source. If it is running, the new build goes in after it has
quit, the next time apps are packaged. It is made for the Mac it is built on and isn't notarized, so it isn't meant for
passing on. macOS may ask again after an update whether it can read your sample drive.

### Building on Windows

To build the one-file `.exe` (written to `dist\`):

```bash
build.bat
```

The self-test needs no TR-8S. Pass it a `.t8k` exported from a TR-8S:

```bash
python selftest.py path\to\exported-kit.t8k
python selftest.py   (made-up kit: checks the code, not a real export)
```

### Code layout

| File | What it holds |
|---|---|
| `app.py` | The window. Its `App` class is made of the five parts below, `Auditioning`, `Listening` and `SongChecking` |
| `pads.py`, `patterns.py`, `trying.py`, `files.py`, `sending.py` | The pads on screen; playing patterns; loading samples, kit folders and Shuffle; opening and saving; kit files, USB and SD card |
| `browser.py`, `editor.py`, `memory.py`, `rules.py` | The library, the sample editor, the TR-8S memory window and the rules window |
| `backup.py`, `backup_list.py` | Reading TR-8S backups, and the factory set; the Backups, Factory and Songs lists |
| `songs.py`, `song_check.py` | Copies of the song kits on the TR-8S; looking for changed ones in the background |
| `audition.py` | Hearing the kits of a backup on the TR-8S: the spare slot, and patterns as MIDI notes |
| `listening.py`, `live.py`, `tr8s_notes.py` | Whether a kit is heard on the TR-8S or the computer; playing it from MIDI notes; the TR-8S's notes and channel |
| `keep.py`, `keep_window.py` | Keeping a kit: codes, names and files; its window and saving |
| `device.py` | Reading a connected TR-8S and picking one of its kits |
| `slot.py`, `dsp.py`, `preview.py` | One pad and its settings; the audio processing; playing one sample |
| `look.py`, `widgets.py`, `waves.py` | Colors and fonts; shared controls; drawing waveforms |
| `config.py` | Name, version and where the app keeps its files |
| `t8k.py` | Reading and writing the `.t8k` kit format |
| `tr8s_usb.py` | Talking to the TR-8S over USB MIDI (SysEx) |
| `groove.py` | The audition patterns: rendering and playing the loop |
| `output.py` | The sound output the app plays through |
| `library.py` | The saved index of the sample library, kit folders and memory accounting |
| `sounds.py` | What a sample is, from its name, and which pad it suits |
| `mac/` | Building the Mac app: `package.py`, and the program that starts it (`launcher.c`) |
| `selftest.py` | End-to-end tests without hardware |
| `assets/` | The icon (`logo.png`, and `icon.ico` for Windows) |
| `docs/TECHNICAL.md` | The file format, the USB protocol and the hardware findings |

## How this was made

Luka Margiani made the original with [Claude](https://claude.com/claude-code), and tested it on a real TR-8S. The
changes in this version were made with Claude too.

## License

MIT, for this folder: see [LICENSE](LICENSE), which keeps Luka Margiani's copyright notice. Third-party components and
their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The original's logo is not covered by its
MIT license and is not used here.
