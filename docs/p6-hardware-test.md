# P-6 editor — listening test on the hardware

The app this was written for was deleted before it was run (see [p6-design.md](p6-design.md)); it's kept for
whoever picks the P-6 up again, from the code at commit `6086f1c`.

A script for checking the granular controls on the real P-6 by ear (the display is contextual, so values are judged
by sound, and where possible against something you can hear exactly: an octave, a count of seconds, the meter).
Note what you hear under each step, or just tell Claude the step numbers that didn't behave.

The P-6 can't be read back, so the app can't restore the sound it changes. Work on a pattern you don't mind
changing, and don't write it afterwards if you want it back as it was.

## 0. Setup

1. P-6: firmware 1.02 or later for the granular channel (4). On older firmware, choose channel 15 in the app.
2. P-6: put a long, steady sample on the granular voice (a held chord or pad sound, several seconds, no gaps), and
   keep a note sounding while you test: hold a key, or a pattern with one long note looping.
3. App: `npm run dev:p6`. Top strip: MIDI **P-6 MIDI IN**, channel **4**, audio **P-6**. The meter should move with
   the sound.
4. App: **INIT**, then **SEND ALL**. This puts every control at the app's starting point: filter off, level 0 dB,
   pan centre, speed 0, amp envelope on with a fast attack.
5. To set a value: drag a fader, use the wheel for single steps, Shift-drag for fine, double-click for the default.
   Hover a fader to see its CC number.

## 1. Link

1. Drag **LEVEL** down and up. → The volume follows. If nothing happens, try channel 15, then check the P-6's MIDI
   settings (granular channel, USB MIDI in).

## 2. Pitch (exact by ear)

These show whether a signed control's centre and scale are right.

1. **COARSE** to +12. → Exactly an octave up (play the same key against a pad playing the sample, or just compare
   by memory). −12: an octave down. +7: a fifth up. Back to +0: the original pitch.
2. **FINE** to +100. → The same pitch as COARSE +1 (a semitone up). −100: a semitone down. +0: no change.
3. **DETUNE** 0 → 100. → From clean to a wide, wobbling chorus. 0 should be dead clean.

If COARSE +12 is not an octave (say it's a sixth, or an octave and a bit), the 0–127 mapping isn't the even spread
the app assumes. Note roughly what interval you got.

## 3. Head

1. **SPEED** at +0.00. → The sound freezes on one spot (no movement through the sample).
2. **SPEED** +1.00. → Moves through the sample at its normal speed (like the pad playing it). −1.00: the same,
   backwards. +4.00 / −4.00: fast forwards and backwards. Is +0.00 really frozen, or does it creep?
3. With SPEED at +0.00, **POSITION** 0 → 100%. → Scrubs from the start of the sample to the end. At 100%: right at
   the end, or short of it?

## 4. Grains

Keep SPEED at +0.00 so only the grains change.

1. **GRAINS** 0.5 → 8.0. → From sparse and stuttery to dense and smooth.
2. **SIZE** low → high. → From buzzy, short blips to long, smooth grains.
3. **SHAPE** OFF → 50 → 100. → OFF clicky (square grains), 50 smooth. Somewhere around 1–49 vs 51–100 the grains
   should change from fading out to fading in.
4. **SPREAD** 0 → 100. → From one spot to a smear around it.
5. **TIMING JIT** 0 → 100. → From a regular pulse to an irregular one (clearest with GRAINS low).
6. **REVERSE** 0 → 100%. → From all grains forwards to all backwards (clearest with SIZE high).
7. **TIME KF** 0 vs 255: play a low note and a high note at each. → At one end, grain length follows the key.
8. **START** COLD, then retrigger the note. → Grains build up. HOT, retrigger. → Full straight away.

## 5. Envelope

1. **AMP** ON, **MODE** ADSR, **ATTACK** 2.00 s, retrigger. → A swell of about two seconds (count it).
   ATTACK 5.00 s: about five.
2. **RELEASE** 2.00 s, let go of the note. → Fades over about two seconds.
3. **SUSTAIN** 0, DECAY 1.00 s. → Dies away about a second after the attack while you hold the note.
4. **MODE** ADR. → Plays through attack, decay and release without holding. **CYCLIC**: repeats.
5. **AMP** OFF. → The envelope no longer shapes the volume (steady while held).

If the times are badly off (2.00 s swells in half a second, say), note the times you counted.

## 6. Filter

1. **TYPE** through each: OFF (unchanged), LPF (duller), BPF (thin, nasal), HPF (no bass), PKG (a boosted band).
   → Five distinct sounds, in that order.
2. **TYPE** LPF, **CUTOFF** 0 → 255. → Muffled to open. **RESO** up: a whistling peak at the cutoff.
3. **ENV DEPTH** up with ATTACK at 1.00 s and the cutoff low. → The filter opens as the envelope rises.
4. **KEY F** 0 vs 255: play low and high notes. → At 255 the high notes are brighter.
5. **VELO** 0 vs 255: play soft and hard. → At 255 harder notes are brighter.

## 7. Mixer (with the meter)

1. **LEVEL** at 100 (0 dB): note the meter's level. 127 (+12.0 dB). → The meter reads about 12 dB higher. 50
   (−6.0 dB). → About 6 dB lower than at 100.
2. **AUTO PAN** OFF, **PAN** L64. → Only the left bar moves. R63: only the right. C: both the same.
3. **AUTO PAN** through ALT, SWING, RND. → Three different kinds of movement between the bars.
4. **LEVEL JIT** 0 → 100. → From steady to grains at uneven volumes.
5. **BUS** A, B, EFFECT. → Note what changes (depends on the P-6's bus setup; EFFECT may need the bus effect on).
6. **DLY LEVEL** and **REV LEVEL** up (DELAY · REVERB section), then **SEND DLY** and **SEND REV** 0 → 255.
   → Echoes, then reverb, fade in.

## 8. Delay and reverb

With the sends up and the sample short or staccato:

1. **DLY TIME** 740 ms. → Echoes about ¾ s apart. 370 ms: twice as close. (If the P-6 has delay sync on, this
   picks note values instead: note which.)
2. **REV TIME** 0 → 255. → Short room to long tail.

## 9. Lo-Fi

1. **LO-FI** ON. → Grittier. **AMOUNT** 0 → 127: what changes, and is 0 already lo-fi?

## 10. Sample select (answers an open question)

The CC has 64 values; the app assumes 8 per bank (A-1 … H-8), but the P-6 has 6 pads per bank.

1. **SAMPLE** A-1 to A-6. → Each of bank A's pads in turn.
2. **SAMPLE** A-7 and A-8. → What plays? (Bank B's first pads, silence, or A-6 again?)
3. **SAMPLE** B-1. → Bank B pad 1, or something else?

## 11. Slots and morph

1. Set a sound, store it in slot 1 (click an empty slot). Change it a lot, store in slot 2.
2. Click slot 1 to recall it, **MORPH** ON, click slot 2 to make it the target, **AMOUNT** 0 → 1. → A smooth blend from slot 1's sound to slot 2's (switches like
   the filter type jump halfway).
3. **AUDITION**, hold slot 1. → Slot 1's sound while held; the live sound returns on letting go.

## 12. Finish

Reload the pattern on the P-6 without writing it, if you want the sound you started with.
