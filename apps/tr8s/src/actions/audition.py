"""Hearing kits with built-in sounds on the TR-8S itself: each one goes into a spare kit slot, without being saved, and a
pattern plays it over MIDI. Pads with a sample play on this computer meanwhile, in time with it. At the end the slot gets
its own kit back."""
import contextlib
import math
import threading
import time
from collections import deque
from tkinter import messagebox

from config import APP
from actions.sending import SCRATCH
from sound import groove
from tr8s import songs, t8k
from window import device

VELOCITY = {level: round(127 * level ** 0.8) for level in groove.LEVELS.values()}
PRESS = VELOCITY[max(groove.LEVELS.values())]  # a pad pressed in the window
SWITCH = 0.1  # s for the TR-8S to change to another kit
REST, RETRY = 10_000, 2_000  # ms: from the last pad that was played until the TR-8S is given back; to the next try
HOLD = 0.3  # s that a pad pressed in the window is held
SOON = 0.5  # s for the sound of this computer to begin
TRIES = 5  # so many times SWITCH, before it counts as not changed


class Replaced(Exception):
    """The kit slot has another kit now. args: was the pattern playing, or to start?"""


class Notes:
    """Plays a pattern as MIDI notes, in a thread, and single pads."""

    def __init__(self, send, channel, notes):
        self.port, self.lock, self.held = send, threading.Lock(), []  # held: the pad pressed last
        self.channel, self.notes = channel, dict(zip(t8k.SLOTS, notes))
        self.pattern, self.bpm = groove.PATTERNS[0], groove.PATTERNS[0].bpm
        self.thread, self.ending, self.problem = None, threading.Event(), None
        self.struck = deque(maxlen=64)  # the pads the pattern hit, for the window
        self.leader, self.lag, self.mute = None, 0, ()  # see follow
        self.passing, self.passed = frozenset(), set()  # the pads that notes from MIDI in play here; those held now

    def send(self, message):
        with self.lock:  # a pad can be pressed while the pattern plays
            self.port(message)

    def pass_pads(self, pads):
        """Let notes from MIDI in play these pads, and end the held ones of other pads."""
        with self.lock:
            self.passing = frozenset(pads)
            over = self.passed - self.passing
            self.passed -= over
        try:
            self.off([(self.notes[pad], 0) for pad in over])
        except Exception as ex:  # as in pass_on
            self.problem = ex

    def pass_on(self, pad, velocity):
        """A note from MIDI in, in a thread of its own; velocity 0 ends it."""
        try:
            with self.lock:
                if velocity and pad in self.passing:
                    self.port([0x90 | self.channel, self.notes[pad], velocity])
                    self.passed.add(pad)
                elif not velocity and pad in self.passed:
                    self.port([0x80 | self.channel, self.notes[pad], 0])
                    self.passed.discard(pad)
        except Exception as ex:  # the cable was pulled out: the window says so at the next kit
            self.problem = ex

    def press(self, i):
        """Play pad i (0-10) once."""
        self.release()
        self.held = held = [(self.notes[t8k.SLOTS[i]], PRESS)]
        self.on(held)
        timer = threading.Timer(HOLD, self.end_press, [held])
        timer.daemon = True
        timer.start()

    def end_press(self, held):
        """Let go of a pad, unless that was done: some sounds go on for as long as their note is held."""
        if held is self.held:
            with contextlib.suppress(Exception):  # the cable is out: the next kit says so
                self.release()

    def release(self):
        held, self.held = self.held, []
        self.off(held)

    @property
    def playing(self):
        return self.thread is not None

    def set(self, pattern, bpm):
        """Play this from the next step on."""
        self.pattern, self.bpm = pattern, bpm

    def follow(self, leader, lag, mute):
        """Keep in time with a pattern on this computer (groove.Player), `lag` seconds after it, and leave out the pads it
        plays. leader None: a time of its own."""
        self.leader, self.lag, self.mute = leader, lag, mute

    def start(self):
        self.stop()
        self.ending.clear()
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.thread.start()

    def stop(self):
        self.release()
        if self.thread:
            self.ending.set()
            self.thread.join()
            self.thread = None

    def step(self, n):
        """{pad: (note, velocity)} of step n."""
        return {pad: (self.notes[pad], VELOCITY[level]) for pad in self.pattern.pads for i, level in self.pattern.hits(pad)
                if i == n % groove.STEPS and pad not in self.mute}

    def wait_for_leader(self):
        """Its first sound takes a moment to come."""
        end = time.monotonic() + SOON
        while self.is_silent(self.leader) and time.monotonic() < end:
            if self.ending.wait(0.002):
                break

    @staticmethod
    def is_silent(leader):
        return leader is not None and leader.playing and leader.when(0) is None

    def in_time(self, n, at, length):
        """(the step to play next, when), for step n that was to come at `at`: where the leader is, if there is one."""
        due = self.leader.when(n / groove.STEPS) if self.leader else None
        if due is None:
            return n, at
        due += self.lag
        behind = (time.monotonic() - due) / length
        missed = math.ceil(behind) if behind > 0.5 else 0  # it began later than the leader, or was held up
        return n + missed, due + missed * length

    def run(self):
        self.wait_for_leader()
        on, at, n = [], time.monotonic(), 0
        try:
            while not self.ending.is_set():
                length = 60 / self.bpm / 4
                n, at = self.in_time(n, at, length)
                late = self.pattern.swing * length * (n % 2)
                if not self.until(at + late):
                    break
                self.off(on)
                step = self.step(n)
                on = list(step.values())
                self.on(on)
                self.struck.extend(step)
                at, n = max(at + length, time.monotonic() - length), n + 1  # after a hold-up: carry on, no catching up
        except Exception as ex:  # the cable was pulled out: the window says so at the next kit
            self.problem = ex
            return
        self.off(on)

    def until(self, at):
        """Wait for this time; False if the pattern is stopped. macOS can be 10 ms late after a long sleep, but not after
        very short ones."""
        if self.ending.wait(max(0, at - time.monotonic() - 0.02)):
            return False
        while time.monotonic() < at:
            time.sleep(0.0005)
        return True

    def on(self, on):
        for note, velocity in on:
            self.send([0x90 | self.channel, note, velocity])

    def off(self, on):
        for note, _ in on:
            self.send([0x80 | self.channel, note, 0])


class Audition:
    """A TR-8S (tr8s_usb.TR8S) with one kit slot to hear kits in."""

    def __init__(self, dev, slot):
        self.dev, self.slot = dev, slot
        self.midi, self.was = dev.read_midi(), dev.current_kit()
        self.own = dev.get_data('kit', slot)  # the slot's own kit, to put back
        self.port, self.kit = dev.play_port(), None  # kit: the name of the one that is heard now
        self.body = None  # what was put in the slot for it
        self.used = self.moved = False  # is another kit in the slot? was the TR-8S changed to another slot?
        self.stuck = False  # did the TR-8S stay on its kit when it was to change? Then the last kit is not what is heard
        self.notes = Notes(self.port.send_message, self.midi['channel'], self.midi['notes'])

    def select(self, slot):
        self.port.send_message([0xC0 | self.midi['kit_channel'], slot])
        self.stuck = not self.changed(slot) or self.stuck

    def changed(self, slot):
        """Wait until the TR-8S is on this slot. True also when it does not say which one it is on."""
        for _ in range(TRIES):
            time.sleep(SWITCH)
            if self.was is None or self.dev.current_kit() in (None, slot):
                return True
        return False

    def put(self, body, message):
        """Put a kit in the slot. The TR-8S is on another kit meanwhile: it may only load a kit when it changes to it."""
        self.select(self.slot - 1 if self.slot else 1)
        with self.dev.locked(message):
            self.used = True
            self.dev.put_kit(self.slot, body)

    def ready(self):
        if self.dev.is_playing():
            raise device.Playing('Stop the TR-8S first.')

    def pause(self):
        """Stop the pattern to change to another kit. Returns whether it was playing."""
        self.ready()
        playing = self.notes.playing
        self.notes.stop()
        self.notes.pass_pads(())
        if self.notes.problem:
            raise self.notes.problem
        self.kit, self.body, self.stuck = None, None, False
        return playing

    def hear(self, name, body, start):
        """Change to this kit. Stops the pattern; returns whether it is to go on: it was playing, or `start`."""
        playing = self.pause() or start
        self.put(body, f'Kit Loader: {name}')
        self.select(self.slot)
        self.kit, self.body = name, body
        return playing

    def has(self, body):
        """Is this what is in the slot, and heard?"""
        return not self.stuck and body == self.body

    def hear_slot(self, name, slot, start, body=None):
        """The same with a kit that is saved in a slot of the TR-8S. Nothing is put there. body: what must be in it."""
        playing = self.pause() or start
        if body and songs.mark(self.dev.get_data('kit', slot)) != songs.mark(body):
            raise Replaced(playing)
        if self.used and slot == self.slot:
            self.give_back()
        self.moved = True
        self.select(slot)
        self.kit = name
        return playing

    def give_back(self):
        """Give the slot its own kit back."""
        self.put(self.own, 'Kit Loader')
        self.dev.check_kit(self.slot, self.own)
        self.used = False

    def changed_kits(self):
        return self.used or self.moved

    def close(self):
        """Give the slot its own kit back, and the TR-8S the kit it was on."""
        try:
            self.notes.stop()
            self.notes.pass_pads(())
            if self.changed_kits():
                self.ready()
            if self.used:
                self.give_back()
                self.moved = True
            if self.moved:
                self.select(self.slot if self.was is None else self.was)
        finally:
            self.port.close_port()
            self.dev.close()


class Auditioning:
    """Borrowing the TR-8S to hear kits on it, and giving it back (part of App)."""
    audition = None  # while the TR-8S is borrowed
    there = None  # the pads (Slot) of the kit that was put on it last
    replaced = frozenset()  # the copies of songs that turned out to be no longer in their slot

    def borrow(self):
        """Get the TR-8S, if that is not so yet. Returns why that did not work, or None."""
        if self.audition:
            return None
        self.stop_songs()
        try:
            audition = self.open_audition()
        except Exception as ex:
            return f'The TR-8S cannot be used: {ex}'
        if audition.midi['programs'] is False:  # it would keep playing the kit it is on
            audition.close()
            return 'On the TR-8S, set UTILITY > MIDI > Rx Prog Chg to ON, then try again.'
        self.audition, self.there, self.here = audition, None, True  # until a kit is there
        return None

    def let_go_of_tr8s(self):
        """Give the TR-8S back, unless it is in use. While it plays its own pattern that has to wait."""
        if not self.audition or self.in_use():
            return
        if self.plays_itself():
            self.say(f'Stop the TR-8S: then kit slot {SCRATCH + 1} gets its own kit back.')
            return self.let_go_later(RETRY)
        self.end_audition()

    def plays_itself(self):
        """Does the TR-8S play a pattern of its own? That only matters when it was changed to another kit."""
        try:
            return self.audition.changed_kits() and self.audition.dev.is_playing()
        except Exception:  # the cable is out: end_audition says what that means
            return False

    def let_go_later(self, ms):
        if self.letting_go:
            self.root.after_cancel(self.letting_go)
        self.letting_go = self.root.after(ms, self.let_go_of_tr8s)

    letting_go = None  # the timer for that

    @staticmethod
    def open_audition():
        from tr8s import tr8s_usb  # imported here so the app still starts without the MIDI library
        dev = tr8s_usb.TR8S()
        try:
            return Audition(dev, SCRATCH)
        except Exception:
            dev.close()
            raise

    def audition_kit(self, kit, start):
        """Hear a kit (PadKit) on the TR-8S; its samples too if they are all there, or else on this computer."""
        try:
            there = self.samples_there(kit)
        except Exception as ex:
            return self.lost(ex)
        if not there and not kit.built_in():
            self.hear_here(kit, start, '')
            return self.say(f'{kit.name} is heard on this computer: its samples are no longer on the TR-8S as they were. Send '
                            'it to hear it there.')
        self.whole = kit.slots if there else None
        try:
            body = kit.body(device.base_params(), there)
        except ValueError:  # it was made here, and there is no base kit yet
            return self.hear_here(kit, start, 'Press Read TR-8S in the Library view once, then try again.')
        if self.along and self.audition.has(body):  # only its samples changed
            self.set_along(kit)
            self.there = kit.slots
            return
        self.say(f'Sending {kit.name}…')
        self.root.update_idletasks()
        self.hear_there(kit, f'in kit slot {self.audition.slot + 1}, not saved', start,
                        lambda start: self.audition.hear(kit.name, body, start))

    def samples_there(self, kit):
        """The numbers of the kit's samples on the TR-8S; None if they are not all there."""
        if not self.stored.tones(kit.sampled()):
            return None
        there = [self.stored.find(self.audition.dev, s) for s in kit.sampled()]
        return None if None in there else there

    def audition_sent(self, kit, slot, start):
        """Hear a kit of the library in the slot it was sent to, or a song in its own."""
        song = self.song(kit)
        how = f'in its own kit slot, {songs.place(slot)}' if song else f'in kit slot {slot + 1}, as you sent it'

        def change(start):
            playing = self.audition.hear_slot(kit.name, slot, start, song and song.kit.body)
            if not song and not self.stored.tones(kit.sampled()):  # sent before the app kept which samples these are
                tones = self.audition.dev.read_kit(slot)['tones']
                if tones == self.sent.slots[slot]['tones']:
                    self.stored.add_kit(self.audition.dev, tones, kit.slots)
            return playing
        self.hear_there(kit, how, start, change)

    def hear_there(self, kit, how, start, change):
        """change(start): put the TR-8S on the kit, and say whether the pattern is to play. how: where the kit is then, for
        the text."""
        start, self.there = self.listen_there() or start, None
        try:
            start = change(start)
        except device.Playing as ex:
            self.let_go_later(RETRY)
            return self.hear_here(kit, start, f'{ex} Then try again.')
        except Replaced as ex:
            self.replaced |= {kit.source.path}
            return self.hear_kit(kit, *ex.args)
        except Exception as ex:
            return self.lost(ex)
        self.there = None if self.audition.stuck else kit.slots
        self.set_along(kit)
        if start:
            self.play_there()
        mac = ' Its samples play on this computer, in time with it.' if self.along else ''
        self.say(f'{kit.name} is {how}.{mac}' if not self.audition.stuck else
                 f'You are not hearing {kit.name}: the TR-8S did not change kits. Check UTILITY > MIDI > Rx Prog Chg (ON) '
                 f'and Kit Ch ({self.audition.midi["kit_channel"] + 1}) there, then click the kit again.')

    def lost(self, ex):
        messagebox.showerror(APP, f'The TR-8S stopped answering:\n{ex}')
        self.end_audition()

    def press(self, i):
        """Play pad i of the kit that is on the TR-8S."""
        try:
            self.audition.notes.press(i)
        except Exception as ex:
            self.lost(ex)

    def put_there(self, kit):
        """Get this kit on the TR-8S to play its pads, for as long as they are played. True when it is there."""
        why = self.borrow()
        if why:
            self.say(why)
            return False
        if not self.on_tr8s() or self.there is not kit.slots:
            self.hear_on_tr8s(kit, False)
            self.update_midi()
        self.let_go_later(REST)
        return self.on_tr8s() and self.there is kit.slots

    def end_audition(self):
        """Stop, and give the slot its own kit back. Also called before anything else uses the TR-8S."""
        if not self.audition:
            return
        if self.along:
            self.groove.stop()
        ending, self.audition, self.along = self.audition, None, False
        try:
            ending.close()
            self.say('')
        except Exception as ex:
            messagebox.showerror(APP, f'Kit slot {ending.slot + 1} may still hold the last kit you heard, because giving '
                                      f'it its own kit back failed:\n{ex}\n\nNothing was saved, so switching the TR-8S off '
                                      'and on should bring it back.')
        self.update_groove()
        self.light_pattern()

    def play_notes(self):
        """The picked pattern and tempo, for the TR-8S."""
        self.audition.notes.follow(self.groove if self.along else None, self.lag / 1000, self.not_there())
        self.audition.notes.set(groove.PATTERNS[self.pattern], self.bpm)

    def not_there(self):
        """What the TR-8S leaves out: muted pads, and those that this computer plays."""
        quiet = self.quiet()
        return [pad for pad, s in zip(t8k.SLOTS, self.sounding()) if pad in quiet or (self.along and s.audio is not None)]
