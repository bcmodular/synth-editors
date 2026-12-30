# X32 chat control: desk test checklist

What's left to try on the real X32 Rack, as of 2026-12-13. Everything below is built and passes against the fake
desk and a scripted model; the real model passes the prompt check (14 phrases). What has written to the real desk:
the setup apply and one FX library load into FX 8 (22 Nov), a snippet save, load and delete (25 Nov), and the FX 1-4
defaults (29 Nov). Tick items as you go and note
anything odd: a screenshot of the chat or the panel is enough.

**Not planned any more (2026-12-21).** The X32 was unplugged on 2026-12-19 for the Wing (`Wing Rack Patching.md` in the Music manuals folder on Google Drive (Music › Music manuals › Behringer Wing Rack)), and
the app is frozen on the assumption that the Wing replaces it. The unticked items below are kept as the record of
what was never tried on the desk, in case that is reversed.

Every plan the app applies is read back. If something doesn't read back, it stops and says what it found: that's
the most useful thing to send me.

## Setup

- [ ] Power on the desk. `npm run dev:x32`. The Desk panel says **Connected** and the first read finishes.
- [x] Every address the app reads answers (checked 25 Nov: 3,194, the new ones included).
- [ ] Re-cable for the 29 Nov layout (every socket on the channel with its number; the cabling steps are in
      docs/x32-spec.md, "Decided 29 Nov (routing review)"), then **Apply** everything in the Setup panel. Afterwards ch 15-16 are the TB-3, ch 11 the TR-8S
      kick, bus 11-12 "To SP-404" on XLR out 7-8 and bus 13-14 "To iPad" on XLR out 5-6.
- [ ] With the SD16 on AES50-A (13 Dec layout, docs/x32-spec.md, "Decided 13 Dec"): **Apply** in the Setup panel.
      Afterwards ch 7-8 (SP-404), 9-12 (TR-8S), 14 (guitar), 15-16 (TB-3), 17-19 (S-1, TD-3-MO) read the SD16, and
      ch 3-4 the JV-2080's MIX OUT on XLR in 9-10. Each is heard on its channel.
- [ ] Play tab, **Extra inputs**: switch ch 25-26 to **JV-2080 Dir1** (a JV part set to Output Assign DIR1 is heard on
      ch 25-26), and ch 29 to **TR-8S Out 3** (a TR-8S instrument on assignable out 3). Switch back; **Undo** works too.
      Then the Setup check shows no drift for a channel left taken over.
- [ ] Note: on 25 Nov the main fader was at -∞, and the TB-3's channel too. Raise them before the tests that listen.

## 1. Sends

- [ ] Chat: "send the TB-3 to the delay at -10". Applied at once; the TB-3's Delay send (ch 15-16) moves in X32-Edit.
- [ ] Chat: "send the S-1 to the SP-404". Applied at once; the SP-404 hears it on its inputs (XLR out 7-8).
- [ ] Chat: "route the TR-8S to the iPad". Applied at once (nothing else goes there); the iPad hears it. Then "route S-1 to
      the iPad": waits for Apply, because it stops the TR-8S going there.
- [ ] Chat: "send the SP-404 to the SP-404": refused (a feedback loop).
- [ ] **Undo**: the last send comes back off.
- [ ] Sends panel: **Send only this** and **Stop sending** apply at once, with no Apply step. Stopped sends go down to
      -∞ in X32-Edit and stay switched on.
- [ ] Open question to check: does writing a send to one side of a linked pair also change the other? (The app writes
      both sides, so it works either way; X32-Edit shows whether the desk mirrors it.)

## 2. Effects

- [x] FX 1-4 set to the rig file's defaults (Ambiance, Rich Plate, Hall, Stereo Delay), all read back (29 Nov; backup
      in scene 4).
- [ ] Chat: "give reverb 3 a 3 second tail". FX 3 (Hall) Decay changes in X32-Edit.
- [ ] Chat: "put a delay on the TD-3". Refused: FX 1-4 are all send effects. It should suggest the Delay bus.
- [ ] Chat: "load Vocal Plate on reverb 1". Waits for Apply; FX 1 becomes a Plate. Put it back afterwards with Apply in
      the Setup panel (preset loads aren't undoable).

## 3. Tempo

- [ ] Nome II running. The Tempo panel shows its BPM; FX 4 (Stereo Delay) is listed.
- [ ] Press **Set delays to … BPM**: FX 4's Time is an eighth, in X32-Edit. Listen for any artefact at the moment of
      the press.
- [ ] Untick FX 4, change the tempo, press again: nothing changes.

## 4. Scenes and snippets (new)

The OSC side is checked (25 Nov): the filters are writable, and save, load and delete answer as expected.

- [ ] Chat: "save this as Test snippet". Applied at once. In X32-Edit, the snippet should exist and hold the sends and
      outputs.
- [ ] Change a send by chat, then "load Test snippet". Waits for Apply; the send comes back, and the Rig panel catches
      up (the app reads the whole desk again after a load).
- [ ] Chat: "load Studio base". Waits for Apply, then the whole desk goes back to the rig file setup.

## 5. Why can't I hear it (new)

- [ ] Mute ch 17 in X32-Edit. Chat: "I can't hear the S-1 on the SP-404". It should name any send at -∞ (the mute
      doesn't count: the sampler feeds are pre-fader). Unmute.
- [ ] Play the TB-3. Chat: "trace the TB-3 to the reverb, it's playing". It reports where the signal reaches.
      Every meter position the trace uses is confirmed on the desk (25 Nov), so this tests the chat end to end. (Raising the TB-3's faders and main fader first helps.)
- [ ] Chat: "is everything still set up the way the rig file says?" It lists what differs (nothing, if you applied
      the setup).

## Done already

- Setup from the rig file applied, all read back (22 Nov). Backup in scene 1, Studio base in scene 3.
- FX library load: library 027 into FX 8 read back as the right type (22 Nov).
- The Tempo panel finds "Nome II Clock" and reads 120.0 BPM (22 Nov).
