# H12 target switcher: hardware test checklist

What's left to test on the hardware, as of 2026-12-05 (sections 1–9), with the decks, Playback and Editor checks
added on 2026-12-21 (section 10: built since, none ticked yet). Tick items as you go and note anything odd. The MIDI monitor
logs each change the app makes (**App** rows) between the notes, so a screenshot of it shows what happened.

## Setup

- [ ] Power on the Thru5 and every synth. **Close HxMIDI Tools.**
- [x] `npm run dev:h12`. The H12 panel shows **Port 1 · 4.7 · Preset 1 (Main)**, and the Deck tab shows no
      "Don't power off the H12 yet" warning (`npm run test:h12` passed on 2026-11-29: no mapper without 5A).
- [ ] In the **MIDI monitor** tab, tick **Enable** (was Copy to the Mac). Play a key: **Launchkey** on ch 1 and **H12 → Mac** on the target's channel.

## Done already

- TB-3, JV-2080 (ch 6), TR-8S, S-1 play from the keys (2026-11-22).
- TD-3-MO plays on ch 5, with legato slides (MIDI IN channel set in SynthTribe; Multi Trigger off, Mode Slide).
- Volca Bass plays.
- The app reconnects on its own after an H12 power cycle (asks again for about 25 s).
- The pedal maps onto the JV-2080 (2026-11-24, once set right in DOREMIDI's tool).
- Dump and rule check read from the real H12: channels 13–14 blocked on the synth outputs (3000) and the OXI's
  filter DFFF both pass. The clock rule failed until the clock guard ran (see 1 below).
- Sync panel at first: every output's message filter 0, so every device **Own sequencer**, and the Nome II's input
  blocking Start/Stop. **All External** has since been written and read back.
- After the P-6 targets were removed (2026-11-29), the H12 moved from P-6 pads to **SP-404 pads ch 1**.

## 1. Dump first (read-only)

Before anything writes: a record of how the H12 is set, to compare against later.

- [x] **Dump and rule check › Read all**: read, with the rule checks above.
- [ ] **Save JSON** and keep the file. It isn't a picture from before any writes any more (All External is
      written), but it's the starting point for step 2's comparison.
- [x] The clock rule ✗ → ✓ (2026-12-03): **Block clock on them** (Device status › Dump) blocked clock on the 24
      inputs besides MIDI In 1 and read them back. All three rules pass, with Out 2 (the iPad) blocking ch 13–14.

## 2. Sync modes

Writes the output message filters, only their sync bits. The **Sync** panel reads each device's mode on start-up.

- [x] Before any click: every device **Own sequencer**, the Nome II's input blocking Start/Stop, no **custom** row.
- [x] **All External**, read back.
- [ ] Play the Nome II: the synths keep tempo-synced effects and arpeggiators, nothing starts.
- [ ] **Let Start/Stop through**: the input row now says it lets Start/Stop through. Play the Nome II: still nothing
      starts (all External).
- [ ] **TR-8S › Own sequencer**, then play the Nome II: the TR-8S starts and stops with it, nothing else does
      (spec test 7). Same for the TB-3.
- [ ] **TR-8S › Free**: it ignores the Nome II's tempo and Start (spec test 8).
- [ ] **Read all** again and **Save JSON**: compared with the file saved in step 1, only bits 9 and 12–15 of the message
      filters changed, and the channel filters (ch 13–14 blocked) are the same (spec test 9).
- [ ] If anything goes wrong: **Block Start/Stop again**, then **Restore** (Device status, in the H12MIDI Pro box).

## 3. Power cycle

- [ ] Switch to any target, then power-cycle the H12. Wait for the app to reconnect without **Check again**.
- [ ] The same target is still lit, the keys still play it, the sync modes are as you left them, and your HxMIDI
      Tools settings survived.

## 4. Switching back

- [ ] TD-3-MO → Volca Bass → TD-3-MO. Each switch shows an **App** row "Switched to …", and the keys follow
      (ch 5, ch 8, ch 5). If one fails: screenshot the Deck tab's result line and the monitor.

## 4b. DAW (was Off)

- [ ] **DAW**: "The keys and the pedal are off"; no synth plays from the keys. The DAW still plays a plugin with
      the Launchkey's **MIDI Out** port as the track input (not DAW Out), which already works without DAW.
- [ ] Click a target again: the keys play it, with the same pedal CC.

## 5. Targets not yet working or not yet tried

| Target | Ch | Check |
|---|---|---|
| Volca Kick | 9 | |
| iPad | 4 | On channel 4 since 2026-12-29 (AUM receives only that, so it ignores the rest of the OXI's port A): the OXI plays it, the keys not yet tried there. ✓ 2026-12-03 on channel 1, on MIDI Out 2 (TRS type B) into the Scarlett 6i6's MIDI In; Koala gets notes and clock. Background iPad apps can take the MIDI: quit them |
| SP-404 chromatic | 16 | |
| SP-404 pads ch 1 / ch 2 | 1 / 2 | SP-404 in MIDI mode B; the H12 is on ch 1 now, not yet listened to |
| SP-404 vocoder | 11 | not working last time: check the SP-404's vocoder setup and receive channel |
| JV-2080 ch 7–10 | 7–10 | each channel button; each part sounds |
| OXI | 14 | thru not working yet: which OXI USB port (host 4 = OXI ONE MKII-1) and which track listens on 14 |

For any that stay silent while **H12 → Mac** shows the right channel: check the synth's MIDI **in** channel (the
TD-3 has separate in and out channels; others may too), the cable goes into its MIDI IN, and its sound (decay,
volume).

## 6. Pedal

- [ ] **JV-2080 ch 6**, move the pedal: **Pedal** shows CC 11 on ch 1, **H12 → Mac** CC 11 on ch 6, and the JV's
      expression follows. Another JV channel (e.g. 8): CC 11 on ch 8.
- [ ] Any other target: **H12 → Mac** shows the pedal CC on the target's channel. Targets switched before
      2026-11-24 sent the pedal to the Mac only, so one may show unlit until you click it.
- [ ] Set the pedal CC to something else (e.g. 74), **Set**: an **App** row "Set the pedal to CC 74", and the next
      pedal move shows CC 74. Switch target: it stays 74.
- [ ] Note the CC you'd want on each target, in case one for all isn't enough.

## 7. Launchkey clock (the always-on passthrough: not yet tried)

- [ ] The **Launchkey clock** panel shows both ports and the Nome II's tempo, with no Start button to press.
- [ ] Arpeggiator on, hold a chord, start the Nome II: the arpeggio follows its tempo and restarts on Start.
- [ ] Unplug and replug the Launchkey: forwarding pauses and comes back without restarting the app (spec test 11).

## 8. Spec checks (docs/h12-spec.md)

- [ ] **Test 1:** on TB-3, only the TB-3 sounds from keys and pedal.
- [ ] **Test 4:** click the current target again: "Already on …: nothing written".
- [ ] **Test 2:** with the OXI playing, switch targets a few times: no stutter in the OXI or the clock.
- [ ] **Held note:** hold a note and switch target before letting go. Does it hang on the old synth? Which synths?
- [ ] **Clock:** the Nome II still drives the synths behind the Thru5.

## 9. The AJAZZ deck

- [x] **First time with the deck** in [h12-deck.md](h12-deck.md) (2026-12-01): rev 2 (0300:3010), keys upright, key
      order right, 95px pictures fit, the strip on ids 16–18 turned like the keys. Blanks on quit, Ctrl-C included.
- [ ] The OXI key.

## 10. Two decks, Editor and Playback (docs/h12-deck.md)

- [ ] **Both decks:** the left chooses the synth, the right shows its keys. If they're the wrong way round,
      **Swap decks**; the sides survive a restart.
- [ ] **One deck alone** keeps its side, and the other's keys work in the window's Deck tab.
- [ ] **Unplug and replug a deck** with the app running: it comes back with all its keys and no error left behind.
      **Recheck decks** finds one that didn't.
- [ ] **Restart the app** with the keys on DAW: the right deck shows the synth chosen before, not blanks.
- [ ] **The left deck with the window covered** or on another Space: its keys still draw.
- [ ] **Editor:** on the TB-3, JV-2080, SP-404 and S-1, the key opens that editor on the Iiyama and the pointer
      moves there; a second press brings the same window forward.
- [ ] **Playback on the Wing** (never tried on the desk): the synth's channel switches to its recording and back,
      and the right strip says which it hears. A channel following the desk's Main/Alt switch is taken off it first.
- [ ] **All:** every recorded channel switches, and back.
- [ ] **Playback in Reaper:** the same press moves the synth's tracks between their MIDI and Audio lanes. With
      Reaper closed the Wing still switches and the strip says **No answer**.
- [ ] **Reaper's record modes:** the numbers for force mono, stereo and MIDI (12, 13, 15 were from memory).

## Finish

- [ ] Untick **Enable** in the MIDI monitor; leave the target and sync modes you want.
- [ ] `npm run test:h12` with HxMIDI Tools closed (read-only): passes, no warnings.

## Bring back

- The two dump files and the rule check results.
- What the Sync panel showed at first, and whether each mode did what it says.
- Which targets work, and for those that don't, what the monitor showed.
- Whether settings survived the power cycle, and how switching back went.
- Whether notes hang when switching, and on which synths.
- Whether one pedal CC for every target is enough.
- Whether to put the Launchkey's drum pads on ch 1, so they follow the target like the keys.
- What the deck's first-time checks showed (revision, which way the labels were turned, which key lit).
- Whether the monitor's order now looks right (rows are sorted by arrival time since 2026-11-24).

## 11. The OXI's routes to the Mac (docs/h12-spec.md › OXI to the Mac)

- [ ] **OXI 1 to the Mac** on: the OXI's notes arrive on the Mac's Port 2 and its synths still play; off, they stop
      arriving. The same for **OXI 2** on Port 3.
- [ ] **Audition drums** on, from the TR-8S's page on the right deck: the TR-8S stops playing the OXI's drums, and the Kit
      Loader (MIDI in: Port 2) plays them. The TB-3, the S-1 and the other synths on OXI 1 still play. The strip says **OXI drums To Mac**.
- [ ] Quit and reopen the app with it on: it still says so. Off: the TR-8S plays the OXI's drums again.
