<p align="center"><img src="assets/logo.png" width="128" alt="TR-8S Kit Loader icon"></p>

<h1 align="center">TR-8S Kit Loader</h1>

An app for building and trying out sample kits for the **Roland TR-8S**, on the Mac.

**Based on [TR8orS Kit Loader](https://github.com/LukaMargiani/TR8orS-Kit-Loader) by Luka Margiani** (MIT license), a
Windows app. The kit format, the USB protocol, the sample editor and most of the window are his work. This version is
separate from his: please don't report its problems to him. It adds:

- running on macOS;
- looping patterns to hear a kit in context, through a sound output of your choice;
- kit folders, Shuffle and Undo, for trying kits quickly;
- sorting samples by what their names say, and a saved index for large libraries;
- a base kit for new kits;
- a Build view for making kits and a Library view for the finished ones and the TR-8S's kit slots;
- tags and favourites for kit folders, hiding the ones you don't want, an output for each instrument, and a kit's setup (delay sends, effects, CTRL knobs).

> **Only partly tested with a TR-8S.** Reading it, auditioning kits, and sending kits with their outputs work. The kit setup is not yet tried there. Deleting samples and optimizing
> come from the original, which was tested on one, but have not been tried in this version. Make a backup on the TR-8S
> (**UTILITY → Backup**) and copy its SD card before you send, delete or optimize anything.

Pick a drum kit from your sample folders, or drop in your own WAV, AIFF or FLAC one-shots, and trim, fade, filter and shrink
them. Add the kit to your library, and send it from there to the TR-8S over USB. The app always knows how much of the TR-8S sample memory you are using, so kits never fail to load because the memory
is full.

![Main window](docs/main-window.png)

> TR-8S Kit Loader is an independent project. It is not made, endorsed or supported by Roland Corporation.
> "Roland", "TR-8S" and "AIRA" are trademarks of Roland Corporation, used here only to describe what the app works with.

---

## Contents

- [What it does](#what-it-does)
- [Install](#install)
- [Quick start](#quick-start)
- [The main window](#the-main-window)
- [Build](#build)
- [The sample editor](#the-sample-editor)
- [Library](#library)
- [Kits from a backup](#kits-from-a-backup)
- [Copies of your song kits](#copies-of-your-song-kits)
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
  - writes the kit into the slot you drag it to, and keeps a copy of the kit that was there;
  - keeps the kit after a power cycle.
- **Opens `.t8k` kit files**, such as kits exported from a TR-8S. It doesn't write them.
- **Roland's packs (`.t8p`).** The kits in them are listed with your kit folders: hear them, swap in your own samples, and
  add them to your library.
- **Copies of your song kits.** At the start, kits in banks 2-8 that have changed are copied to the computer.
- **Kits from your backups.** Add the backups your TR-8S made on its SD card, search their kits by name or sound, send one
  to a slot, or hear kits one after another on the TR-8S itself.
- **Memory tracking.** After one USB read, the memory bar shows the TR-8S's real memory: samples, kits and free blocks.
  It also shows how much the picked kit would add.
- **Kit folders.** Add the folders with your drum kits once, then search them, and filter them by tag and favourite.
- **Outputs.** Pick MIX, a mono output (ASSIGN 1–6) or a stereo one (ASSIGN A–C) for each instrument, or set all of them with one button.
- **Kit setup.** Whether the closed hat cuts the open one, what the CTRL knobs do, the master effect, and each pad's effect and delay.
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

Without the driver you can still build kits, edit samples and hear them on the computer.

## Quick start

1. In **Build**, click **+ Folder** and add a folder with drum kits. Click a kit: it goes on the pads. Or drag samples onto
   the pads.
2. Change what you like: that makes it a [draft](#drafts), which saves itself. When it is finished, click **Add to library…**.
3. In **Library**, connect the TR-8S by USB and press **Read TR-8S (USB)**. The map shows its 128 kit slots, and the memory
   bar its real memory.
4. Drag the kit from the list onto a slot.

It takes about 9 seconds per memory block to upload new samples. Samples that are already on the TR-8S are re-used
and take no time: such a kit is sent in a few seconds. The app reads all of the TR-8S (10 seconds) only when its samples have changed
since the last time.

## The main window

The window has two views. **Build** is for making a kit from samples and hearing it on the computer. **Library** is for the
finished kits and what is on the TR-8S. Switch between them at the top; a pattern goes on playing.

| At the top of both views | What it does |
|---|---|
| **Build**, **Library** | Which view is shown. |
| **Size** | 80–120 %: makes all text, pads and lists smaller or larger. |
| **Play pattern**, **−** / **+** | See [Patterns](#patterns). |
| **Output ▾**, **MIDI in ▾** | Where the sound goes, and playing the kit from a sequencer. |

Rest the pointer on a button to see what it does, or on a **?** for how that part of the window works.

## Build

![Build](docs/main-window.png)

From left to right: your drafts and kit folders, the samples in the kit on the pads, and the pads.

| Button | What it does |
|---|---|
| **New kit** | Empties all pads. A draft stays in the list. |
| **Open…** | Opens a kit of the library (`.tr8proj`) or a TR-8S kit (`.t8k`). The samples of an opened kit appear on the pads and can be edited. |
| **Load folder…** | Loads the samples in a folder onto the free pads that suit them: kicks on BD, snares on SD, and so on. |
| **Kit name** | Up to 16 characters, shown on the TR-8S display. |
| **Undo** | See [Trying kits](#trying-kits-kit-folders-shuffle-undo). |
| **Add to library…** | Puts a finished copy of the kit in the [library](#adding-a-kit-to-the-library). |

### Drafts

The kit folders are what you build from; a draft is what you are building.

- **The first change makes a draft:** drop a sample on a pad, edit or empty one, lock one, change a color, the name or a switch. The kit
  it came from stays as it is. Clicking through kits makes none, and neither does Shuffle on a kit folder, which
  [the kit keeps itself](#trying-kits-kit-folders-shuffle-undo).
- **It saves itself**, with a copy of every sample, its settings, colors, name and locks. The files are in `Drafts` in the library folder.
- **Click** a draft to go on with it. The one on the pads is orange. **Delete**, or the Delete key, moves the selected ones to the Trash.
- **Lock pads** with the padlock in their header, or **L** for the selected pad. A kit you click then goes on the *other* pads of the
  draft: keep a kick you like and try the rest of every kit around it. A pad that kit has no sound for gets empty. Colors, name and
  outputs stay the draft's. With no pad locked, a kit you click takes the place of the draft, which stays in the list.
- **Add to library…** finishes it: it leaves the drafts. **Undo** brings it back. A kit from the library that you change is a draft too, until
  you press **Update in library…**.
- Drafts are not on the iPhone.

### Kit folders

- **+ Folder** adds a folder, with everything in it. You can also drag folders from the Finder onto the list. **− Remove**
  takes the folder that the selected row is in off the list; it never deletes files.
- **Click** a kit, or move with the arrow keys, to put its sounds on the pads that suit them, in place of the kit that is
  there. With more sounds than pads, some are left out: they are in the list next to it.
- **Search** looks at the names of kits, their folders and their tags. All folders are open while you search, and
  afterwards as they were. **Close all folders** closes the ones you opened.
- **Tags** are in the box above the kit's samples. Select a kit, or several with ⌘-click or ⇧-click: **+ Tag**, or the **T** key, opens a
  field: type a tag and press Enter, or click one that other kits have. **Esc** closes it. A click on a kit's tag takes it off. Each tag has
  a color of its own, worked out from its name, the same as on the iPhone. With several kits, a tag says how many of them have it.
  A tag that no kit has is gone. A kit you add to the library takes the tags of its folder along.
- **With several kits selected**, the samples and pads are covered: they are those of one kit.
- **★ Favourite**, or the **F** key, marks the selected kits, or unmarks them if they all are. A favourite is also marked as reviewed,
  and so is a kit you hide; taking the star or Hide back leaves it reviewed.
- **Hide**, or the **H** key, takes the selected kits off the list, for kits you don't expect to use. The next kit is selected
  then, but not put on the pads. Nothing is deleted. Untick **Hide hidden** to see them
  in grey: select one and press **Unhide**, or **H** again. While they are off the list, Search says how many of them match.
  A kit is a favourite or hidden, not both.
- **✓ Reviewed**, or the **R** key, puts a ✓ behind the selected kits: you have listened to them. They stay
  in this list, but [Kit Audition](../tr8s-ios/README.md), the iPhone app, leaves them out.
- **iPhone…**, at the top, connects Kit Audition over Wi-Fi. It copies these kits, and marks and shuffles go both ways while this app is
  open. The button is orange, **iPhone connected**, while Kit Audition is open on the phone. Kits in packs stay here.
- **The row of filters** has **★** and every tag, with how many kits have them. With several tags on, you see the kits that
  have any of them; with ★ as well, only the favourites among those. **All** turns the filters off.
- Tags, favourites, shuffles and what is hidden or reviewed are saved in `tr8s-kit.json` in the kit's own folder, so they go along when you copy or move it. It is
  the only file the app writes there.
- **What counts as a kit:** a folder with 5 to 40 single hits that is called a kit, or has a kick, a snare or clap, and a
  hat. Kits repeated for several samplers are listed once. If at least three quarters of the folders with samples in a
  folder you added are kits, the app takes it for a collection of kits, and lists the others too, such as one with only
  congas.
- The folders are read in the background when the app starts, and the result is kept: the first read of a very large one
  takes a minute or two, later ones only look for changes. A folder on a drive that is not connected stays in the list.

### Packs (`.t8p`)

Packs from Roland, and patterns exported with **UTILITY → Export**, have kits in them. Put them in a folder and add that with
**+ Folder**: each pack is in the list as a folder with its kits. Search, tags, favourites and Hide work on those too; they are
saved in a `tr8s-kit.json` beside the packs.

- **Click** a kit to put it on the pads as it is in the pack, with its colors, effects and outputs. A kit folder that you
  click after it does not get those.
- Start a [pattern](#patterns) to hear it. Most kits have built-in sounds only, which play
  [on the TR-8S](#hearing-kits-on-the-tr-8s). A number after the name is how many samples the kit has: those play on the
  computer, together with the TR-8S.
- Drag samples of your own onto any pad, then press **Add to library…**.
- Keep the `.txt` that came with a pack beside it: the names of the built-in sounds are only in there.
- The patterns in a pack are not used, and the pack itself never changes. One that is damaged is not listed.

### Samples in this kit

Every sample of the kit on the pads, and those you put there yourself, by type, with the pads it is on. **Click** one to hear it, **drag** it onto an instrument
(the pad under the pointer is outlined), or **double-click** it to load it into the selected pad.

### Pads

Each pad shows:

- its key (1–0, -), its instrument and its TR-8S color. Click the colored header to change the color; the color is
  saved in the kit;
- **M**, or the **M** key for the selected pad, which mutes it: patterns, and MIDI notes that this app plays, leave it out. The pad is gray then, and you can
  still click it to hear it. It ends when you load another kit or put another sound on the pad. It is not saved, and a kit is sent with all its pads;
- a padlock, or the **L** key for the selected pad, which [locks it](#drafts);
- **✕**, which empties the pad (it then plays the built-in 909 sound);
- the waveform, which you click to select the pad and hear it;
- the sample name and type, and its length, size and memory blocks;
- a line about the TR-8S when the same sample is already on it. A sample that is on it already gets the same settings when
  you load it, so that the copy there can be re-used, and the app warns you about a *similar* one (other settings);
- **▶** (play), **Shuffle** (another sample of the same type from the kit), **Edit** (opens the editor), and the three toggles **Mono**, **22.05 kHz** and **Fit**. A toggle is
  orange when it is on. On a pad without a sample, all but Shuffle are grey: a built-in sound is only on the TR-8S.
  Shuffle is grey when the kit has no other sample for the pad.
  Mono is grey for a sample that is mono already.

### Patterns

**Play pattern** loops a two-bar beat with the kit on the pads, or in Library with the kit you picked: techno,
house, DnB, garage, boom bap, reggae, electro, reggaeton and ambient. Every pattern plays all 11 instruments, so you
hear the whole kit each time round. It keeps playing while you load other samples or change pads, so you hear each change in context. A small light in a pad's
header comes on when it sounds; in Library, the instruments in the row above the kit slots have one. **−** / **+** set the tempo;
click the lit pattern, or press **Space**, to stop.

- Each pad plays where its sound is: samples on the computer, built-in sounds on the TR-8S, which has to be connected. See
  [Hearing kits on the TR-8S](#hearing-kits-on-the-tr-8s).
- You hear the samples as they are sent, without the TR-8S's own tune, decay, level and effects.
- **Output ▾** (macOS) sends the app's sound, patterns and previews alike, to an audio interface or mixer of your
  choice; the Mac's own sound setting stays as it is. It uses the first two channels of that output. While the chosen
  output is not connected, sound goes to the Mac's own output and the button says so.
- **MIDI in ▾** plays the kit from a sequencer or keyboard instead: pick the MIDI input it comes in on. The app listens
  for the TR-8S's own notes on channel 10 (BD 36, SD 38, LT 43, MT 47, HT 50, RS 37, HC 39, CH 42, OH 46, CC 49, RC 51). The button is lit
  while notes come in. Each pad sounds where a pattern would play it: samples on the computer, and for what is on the TR-8S the app
  passes the notes on over USB, in time with the samples. While notes come in, no pattern starts.
- So send the sequencer's notes to the computer **instead of** the TR-8S. If they reach the TR-8S as well, it plays them twice: tick
  **These notes also reach the TR-8S directly** in the menu, and the app passes none on. The TR-8S then also plays sounds of its own for the pads
  with a sample.
- The patterns are plain text in `src/sound/groove.py`: add your own there. They are not sent to the TR-8S.

### Trying kits: kit folders, Shuffle, Undo

Start a pattern, then:

- **Click a kit folder**, or a kit of a pack, or move through them with the arrow keys.
- **Shuffle** on a pad swaps its sample for another of the same type from the same kit folder, stepping through the ones
  not on a pad yet; low toms stay low where the names say so. On an empty pad
  it finds one for that instrument. Where the kit has no spare one of the
  same type, a similar one takes its place (clap and snare, rim and percussion, crash and ride), and with none of those
  either the sound stays and the pad's Shuffle is grey. Without a kit folder, a pad's samples come
  from the folder its own sample is in.
- **A kit stays as you shuffled it:** the next time it loads that way, also in [Kit Audition](../tr8s-ios/README.md), and shuffles made
  there load here. For the kit's own pads, use **Reset shuffled pads** in the right-click menu of the list. Any
  other change, and Shuffle on a kit of a pack, makes a [draft](#drafts).
- **Undo**, or **⌘Z**, takes back what you did last, up to 100 steps: a kit folder or samples you loaded, Shuffle, ✕, Mono, 22.05 kHz, Fit,
  and also favourites, tags, and kits you hid or reviewed. Its tip says what is next. All you do in one Edit window is one step.
  Taking back the change that began a draft takes the draft away. A mark that the iPhone made meanwhile stays.

### Adding a kit to the library

**Add to library…** puts a finished copy of the kit in the library. Nothing is sent to the TR-8S. Check the
code and the name, and press Return. The kit keeps the tags of its kit folder, so **Search** in the library finds it by
those. It is saved in `Documents/TR-8S Kit Loader/`, with a copy of the samples on its pads. The kit folder's other sounds
stay where they are: open the kit in Build to swap one in.

**Changing it later.** Pick it in the library and press **Edit in Build**. The copy in the library stays as it is until you
press **Update in library…**; then choose **Update**, or **Save as a new kit** to keep both. Its tags are
then those its kit folder has now. Next to the button you see that the kit is in the library, and whether you have changed
it since.

**The code** tells you on the TR-8S which kit a sample belongs to, as the TR-8S doesn't record that itself. It is short,
made from the pack and the kit, and starts every name: `808C1 BD DECAY C` is on a pad of the kit `808C1 CLEAN KIT`. You can change it in the window, which warns when another kit has it.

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

Your original file never changes.

## Library

![Library](docs/library-window.png)

On the left the kits, on the right the one you picked and the TR-8S.

- **My kits** has the kits you added, with their tags. **Songs**, **Factory** and **Backups** have the
  kits of your TR-8S, see below. **Search** looks at names and tags, and in the last three also at the sounds.
- **Click** a kit to pick it. While a [pattern](#patterns) plays you hear it at once, on the computer or
  [on the TR-8S](#hearing-kits-on-the-tr-8s). **Double-click** a kit to edit it.
- **Delete…** in **My kits**, or the Delete key, moves the selected kits to the Trash. It asks
  first. Your samples stay, and so does what is on the TR-8S. (Without macOS 15 or later there is no Trash: it says so, and
  the files are deleted for good.)
- **Library folder…** in **My kits** moves the library, with its songs and drafts, to a folder you pick; normally it is
  `Documents/TR-8S Kit Loader`. Everything is copied and compared before the old files go. If the folder you pick has a
  library already, the app offers to use that one instead. On a drive that isn't connected, the library shows as not
  connected, and nothing can be added until it is back. Don't move the folder in the Finder: the app wouldn't find it.
- **The TR-8S column** has the slots a kit is in. **(older)** means you have changed the kit since you sent it.

### The picked kit

Its 11 instruments are in a row: click one to hear it. The button under each one is its output: **MIX**, a mono one
(**ASSIGN 1–6**) or a stereo one (**ASSIGN A–C**). The stereo ones use the same six jacks, in pairs.
**Default assignments** sets BD to 1, SD to 2, HC to 3, CH and OH to 4, and the rest to MIX (`DEFAULT_OUTPUTS` in
`pad_kit.py`). For your own kits this is saved right away; for the others it is kept until you close the app, or for good
with **Add to My kits…**.

Under that are the pad's **effect** (INST FX) and its **Delay** button: on or off, a send of 224 or 0. A pad with an output of
its own sends nothing to the reverb and delay, which would still come out of the mix; back in the mix it has its delay again.

The row below is for the whole kit:

| Button | What it does |
|---|---|
| **CH cuts OH** | The closed hat cuts the open one off, on the TR-8S and in the patterns here. |
| **CTRL knobs ▾** | What the CTRL knobs of the instruments turn. **User**, another one for each pad, is only offered for a kit that has it. |
| **Master FX ▾** | The effect of the MASTER FX knob, or **Off**. |
| **Default setup** | All of it as below. |

A new kit made from samples has the default setup, and starts dry:

| | Default |
|---|---|
| Hats | CH cuts OH |
| CTRL knobs | Inst FX: each pad's own effect |
| Pad effects | Comp+Drv on BD, SD and the toms; LPF/HPF on RS and HC; HPF on the hats and cymbals |
| Master FX | LPF/HPF, on |
| Delay | On for every pad in the mix but BD; the type is Delay, its level 0 |
| Reverb | No sends; the type is Hall 1, its level 0 |

Filters, boosts and effects with a dry/wet balance start where they do nothing, until you turn their knob. Others, such as
Saturator, are heard at once. A kit with settings of its own (from a backup, a song, a pack or a `.t8k`) is only changed where
you pick something. Picking an effect gives it its first values; finer settings are for the TR-8S or TR-EDITOR.

| Button | What it does |
|---|---|
| **Edit in Build** | Puts the kit on the pads in Build. |
| **Add to My kits…** | Keeps a kit of the songs, the factory set or a backup with your own. One of built-in sounds has no code. |
| **Send to …** | Sends the kit to the selected slot. |

### The kit slots

After **Read TR-8S (USB)**, the map shows what is in the 128 kit slots, 16 to a row as in the TR-8S's pattern banks: bank 1
for starters, banks 2–8 for songs, and the last slot, 8-16, as a scratch slot. Slots whose kit is copied to **Songs** have
their own color. **↑** marks a kit that is newer in your library. Rest the pointer on a slot for its full name and what kind it is.

**Drag a kit onto a slot** to send it, or click the slot and press **Send to …**. If there is another kit in the slot, the app
asks first, and copies that kit to **Songs** unless a backup or the factory set has it. In the scratch slot it replaces the kit
without asking or copying.

Click a slot and press **Go to …** to put the TR-8S on that kit: a program change over USB, also while its pattern plays. Nothing
on the TR-8S is changed, but write what you edited in the kit it is on first. It needs **UTILITY → MIDI → Rx Prog Chg** on.
A pattern that the app plays on the TR-8S stops.

### Memory bar

At the bottom: *used / 606 s*, *samples / 400*, *kits / 128*, and how much the picked kit adds (in orange).

- **?** has the rules of the memory.
- **Details…** opens the TR-8S memory window ([Managing the TR-8S memory](#managing-the-tr-8s-memory)).

## Kits from a backup

A backup made on the TR-8S (**UTILITY → Backup**) holds all its kits and samples. In **Library**, click **Backups**, then
**+ Backup…**, and pick one or more `.bin` files (on the SD card, or a copy of it, in `ROLAND/TR-8S/BACKUP`). The app only
reads them where they are; keep the `.txt` next to each one, as it names sounds an older backup leaves out.

- **Search** finds kits by their name, the names of their sounds, or the backup's name.
- Send a kit as it is, or press **Add to My kits…** to keep it with your own.
- **− Remove** takes the selected backup off the list. Its file stays.
- **Use as factory set** is for a backup made on a TR-8S with only its factory kits. Its kits move to a list of their own,
  **Factory**, and are kept by the app, so they are there without the backup's drive. Kits that use samples are left out.

## Copies of your song kits

The **Songs** list holds copies of the kits in banks 2-8 of the TR-8S (kits 17–127; the last one, 128, is left for trying
kits). When the app starts with a TR-8S connected and stopped, it reads those kits in the background and copies the ones
that are new or have changed, with their samples. **Check TR-8S now** does it again. The TR-8S is only read.

- A changed kit gets a new copy. The earlier ones stay, inside the newest: click its arrow. The app never deletes a copy.
- Drag a kit onto a slot to send it back.
- The TR-8S column says whether the copy is the same as the kit in that slot at the last check. **Only here**: that kit is
  no longer in the slot.
- At the first check, kits that are the same as one in your backups or the factory set are not taken as songs, until they
  change. So add your backups first; without any, every kit in those banks is copied.
- Patterns and system settings are not copied. For those, make a backup on the TR-8S.

### Hearing kits on the TR-8S

Press a [pattern](#patterns), in Build or in Library, and click through the kits. There is nothing to switch on: the app plays each
sound where it is.

| Kit | Where you hear it |
|---|---|
| Built-in sounds only | On the TR-8S, in kit slot 128, the scratch slot. |
| Your own samples only, not (all) on the TR-8S | On the computer. |
| Both | Together: the built-in sounds on the TR-8S, the samples on the computer, in time with each other. |
| One you have sent, and not changed since | On the TR-8S, all of it, in the slot it is in. |
| Any other whose samples are all on the TR-8S, also with other outputs or colors | On the TR-8S, in kit slot 128. |
| A song that is still in its slot | On the TR-8S, all of it, in that slot. The app reads the slot first; if it has another version now, the copy plays as above. |

1. On the TR-8S, set **UTILITY → MIDI → Rx Prog Chg** to **ON**. With it off, the TR-8S keeps playing the kit it is on;
   the app says so. The TR-8S forgets this when it is switched off, unless you write its system settings.
2. Stop the TR-8S, and press a pattern, or **Space**. The lit pattern shows that it plays.
3. Click a kit, or go through the list with the arrow keys. The TR-8S needs about a second for each.
4. Click an instrument, or use the keys 1–0 and -, to play one sound, also without a pattern.
5. Press the lit pattern to stop. The slot gets its own kit back, and the TR-8S goes back to the kit it was on. After single
   sounds that happens when you have played none for 10 seconds, and with **MIDI in** on when you turn it off.

Nothing is saved on the TR-8S. Without a TR-8S you hear the samples only, and a line says why.

**When both play,** you need to hear both: the computer's output and the TR-8S. If one is a little early, press **−** or **+** beside
**TR-8S +0 ms**, which is next to the patterns then, until they sound together. The app remembers it. The samples sound as you will
send them, but without the TR-8S's tune, decay, level and effects, and the balance between the two is up to your mixer.
Add the kit to the library and send it to hear it exactly.

## Getting kits onto the TR-8S

### Over USB (best)

Drag a kit from the library onto a [kit slot](#the-kit-slots). The app:

1. checks the memory and refuses kits that do not fit;
2. copies the kit that is in the slot, if this computer does not have it yet;
3. uploads only the samples that are not on the TR-8S yet;
4. writes the kit into the slot and checks that it arrived.

A small window shows how far it is. Until it is done, the rest of the app takes no clicks.

Afterwards it says how many samples no kit uses any more, and offers to open the memory window.

A kit made from samples starts from the settings (tune, decay, finer settings…) of the **base kit**, with the
[default setup](#the-picked-kit). Send it again to the slot it is
in, and it keeps what you changed about those settings on the TR-8S, but for what you picked for it here. A kit from a backup, a song or a `.t8k` has settings of
its own. **Base kit ▾**, above the map, chooses the base kit; at first it is one the app copies when it reads the TR-8S.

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

All of this is also inside the app, behind the **?** next to the memory bar.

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
| `*.tr8proj` | A kit in the library, or a draft: kit name, colors, every pad's settings and a copy of its untouched sample, so it opens without the original files. |
| `*.t8k` | A TR-8S kit file, the same format the TR-8S exports. |
| `*.t8p` | A pack of patterns and their kits, from Roland or exported from a TR-8S. |
| `%APPDATA%\TR-8S Kit Loader\` | The app's own data: settings (window size, zoom, kit folders), the last TR-8S read, which kits were sent to which slot, the key of a connected iPhone (`phone.json`), which library files were uploaded, and the kit settings copied from your TR-8S. Delete this folder to reset the app. |
| `tr8s-kit.json` | In a kit folder: its tags, and whether it is a favourite, hidden or reviewed, and the samples that Shuffle put on its pads. Beside packs: the same for the kits in them, without the shuffles. |
| `Documents\TR-8S Kit Loader\` | The kits in the library. **Library folder…** moves this folder and the ones below. Older versions also wrote kit files in `For SD card`, which the app doesn't use any more. Older versions sorted them into groups; the app moves those kits here when it starts. |
| `Documents\TR-8S Kit Loader\Drafts\` | [Drafts](#drafts), saved by the app itself. |
| `Documents\TR-8S Kit Loader\Songs\` | Copies of the song kits on the TR-8S (`.tr8song`): one file for each version of a kit, with its samples. |
| `Documents\TR-8S Kit Loader\Kit samples\` | The samples of kits you opened, as WAV files. |

Nothing is sent anywhere except to your TR-8S over USB, and to your iPhone over Wi-Fi if you connect one. The app never connects to the
internet.

## Keyboard and mouse

| Key / action | What it does |
|---|---|
| **1 2 3 4 5 6 7 8 9 0 -** | Play the 11 pads (BD … RC) |
| Click a pad | Select it and preview it |
| Drag files or a folder onto a pad | Load them: the first goes on that pad, the rest on the pads after it |
| Drag files onto an empty part of the window | Load them onto the free pads |
| Mouse wheel over the pads | Scroll the pads |
| Kit folder: click / ⌘-click, ⇧-click / right-click | Put it on the pads / select several / favourite, hide and reviewed |
| M (in Build) | Mute the selected pad in patterns, or bring it back |
| Kit folder: F | Mark the selected kits as favourites, or unmark them if they all are |
| Kit folder: T | Give the selected kits a tag |
| Kit folder: H | Hide the selected kits, or bring them back if they all are |
| Kit folder: R | Mark the selected kits as reviewed, or unmark them if they all are |
| ⌘Z (in Build) | Undo |
| ⌘F | Search in the list; Enter goes from there to the list |
| ⌘1 / ⌘2 | Build / Library (on Windows, all of these are with Ctrl) |
| Sample in this kit: click / double-click / drag | Hear it / load it into the selected pad / load it into that instrument |
| Kit in the library: click / double-click / drag onto a slot | Hear it / edit it in Build / send it |
| Kit in My kits: Delete | Move the selected kits to the Trash |
| Editor knobs: drag, wheel, arrows, double-click | Change / fine-tune / reset |
| TR-8S memory window: Delete | Delete the selected samples |

## Troubleshooting

**"No answer from a TR-8S over USB"**

- Is the Roland TR-8S driver installed? Is the cable a data cable?
- The TR-8S must be in normal mode, not Storage mode.
- Set **UTILITY → MIDI → Device ID** to 17.
- Close any other program that uses the TR-8S (a DAW, Roland's own tools).

**The memory bar says "not read yet"**
: Press **Read TR-8S (USB)**. Until then the app counts only the picked kit.

**Memory full**
: Use **Mono**, **22.05 kHz** or **Fit** on long or stereo pads, or delete unused samples under **Details…**.

## Building from source

On Windows (this version is untested there) you need Python 3.12 or later.

```bash
pip install -r requirements.txt
```

```bash
python src/app.py
```

### On a Mac

Runs from source on Apple Silicon. Use Python 3.12 with Tk: python-rtmidi 1.5.8 has no ready-made Mac build for newer
versions.

```
python3.12 -m venv .venv
.venv/bin/python -m pip install numpy scipy soundfile tkinterdnd2 python-rtmidi pillow sounddevice
```

Then double-click `run-mac.command`, or run `.venv/bin/python src/app.py`. Settings are kept in
`~/Library/Application Support/TR-8S Kit Loader/`. The first start copies them from the original app's folder, if it is there.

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

### Tests

They need no TR-8S, and take about 15 seconds:

```bash
python tests/run.py
```

Words pick the tests to run (`python tests/run.py library pads`). The kits are made up. To check that a real export is
read correctly too, add a `.t8k` exported from a TR-8S.

### Code layout

The app's code is in `src/`, and its tests in `tests/`. `src/app.py` is the window: its `App` class is made of parts from
`actions/`, and of `SongChecking`. `src/config.py` has the name, the version and where the app keeps its files.

| `src/window/` | What is on screen |
|---|---|
| `build_view.py`, `library_view.py` | The two views |
| `tree_list.py`, `browser.py`, `kit_list.py` | What the two lists share; the kit folders in Build; the kits in Library |
| `kit_samples.py`, `tag_box.py`, `tag_colors.py` | The list of samples in a kit; the tags above it; the color of each tag |
| `kit_strip.py`, `setup_bar.py`, `slot_map.py` | In Library: the picked kit, pad by pad; its outputs and setup; the map of kit slots |
| `editor.py`, `memory.py`, `rules.py`, `add_window.py` | The windows: the sample editor, the TR-8S memory, the rules, adding a kit to the library |
| `device.py` | Reading a connected TR-8S and picking one of its kits |
| `look.py`, `widgets.py`, `tips.py`, `waves.py` | Colors and fonts; shared controls; the help beside the pointer; drawing waveforms |
| `quiet.py` | Keeps the tests' windows hidden on a Mac |

| `src/actions/` | What the window can do |
|---|---|
| `pads.py`, `patterns.py`, `flashing.py` | The pads on screen; playing patterns; the light in a pad's header when it sounds |
| `trying.py`, `undoing.py`, `files.py`, `shortcuts.py` | Loading samples, kit folders and Shuffle; Undo; opening and saving; the keys |
| `library_folder.py` | Choosing the library's folder, and moving it there |
| `phone.py` | Connecting the iPhone app, and showing the marks it makes |
| `sending.py`, `switching.py`, `base_kit.py` | Kits to the TR-8S over USB; putting it on one of its kits; the kit whose settings new ones start from |
| `audition.py`, `listening.py` | Hearing kits on the TR-8S in slot 128; whether a kit is heard there, on the computer or on both |

| `src/kits/` | Kits and samples |
|---|---|
| `pad_kit.py`, `slot.py` | A kit as the app works on it, whatever it was read from; one pad and its settings |
| `library.py`, `sounds.py` | The saved index of the kit folders, and memory accounting; what a sample is, from its name, and which pad it suits |
| `keep.py`, `relocate.py`, `kit_marks.py`, `shuffled.py`, `sent.py`, `stored.py`, `trash.py` | The library's files; copying them to another folder; tags, favourites and hidden kits; what Shuffle left on a kit's pads; which kits were sent where; which sounds are samples on the TR-8S; the Trash |
| `phone_server.py`, `phone_list.py`, `merge.py` | The iPhone app: answering it over Wi-Fi; the list of kits; putting together marks made on both sides |

| `src/sound/` | Sound on the computer |
|---|---|
| `dsp.py`, `preview.py`, `output.py` | The audio processing; playing one sample; the sound output |
| `groove.py`, `live.py` | The audition patterns; playing a kit from MIDI notes |

| `src/tr8s/` | The TR-8S and its files |
|---|---|
| `tr8s_usb.py`, `tr8s_notes.py` | Talking to it over USB MIDI (SysEx); its notes and channel |
| `t8k.py`, `pack.py`, `backup.py` | Reading `.t8k` kit files; reading packs; reading backups, and the factory set |
| `kit_setup.py` | A kit's setup in its data: delay sends, effects, CTRL knobs, hats |
| `songs.py`, `song_check.py` | Copies of its song kits; looking for changed ones in the background |

| Elsewhere | |
|---|---|
| `tests/` | `run.py` runs the `test_*.py` files. `simulated.py` is a TR-8S that answers over MIDI; the others set up the app and made-up kits |
| `mac/` | Building the Mac app: `package.py`, and the program that starts it (`launcher.c`) |
| `assets/` | The icon (`logo.png`, and `icon.ico` for Windows) |
| `docs/TECHNICAL.md` | The file format, the USB protocol and the hardware findings |

## How this was made

Luka Margiani made the original with [Claude](https://claude.com/claude-code), and tested it on a real TR-8S. The
changes in this version were made with Claude too.

## License

MIT, for this folder: see [LICENSE](LICENSE), which keeps Luka Margiani's copyright notice. Third-party components and
their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The original's logo is not covered by its
MIT license and is not used here.
