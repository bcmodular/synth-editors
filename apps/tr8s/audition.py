"""Hearing kits of built-in sounds on the TR-8S itself: each one goes into a spare kit slot, without being saved, and a
pattern plays it over MIDI. At the end the slot gets its own kit back."""
import threading
import time
from tkinter import messagebox

import device
import groove
import t8k
from config import APP

VELOCITY = {level: round(127 * level ** 0.8) for level in groove.LEVELS.values()}
PRESS = VELOCITY[max(groove.LEVELS.values())]  # a pad pressed in the window
SWITCH = 0.1  # s for the TR-8S to change to another kit
TRIES = 5  # so many times SWITCH, before it counts as not changed


class Notes:
    """Plays a pattern as MIDI notes, in a thread, and single pads."""

    def __init__(self, send, channel, notes):
        self.port, self.lock, self.held = send, threading.Lock(), []  # held: the pad pressed last
        self.channel, self.notes = channel, dict(zip(t8k.SLOTS, notes))
        self.pattern, self.bpm = groove.PATTERNS[0], groove.PATTERNS[0].bpm
        self.thread, self.ending, self.problem = None, threading.Event(), None

    def send(self, message):
        with self.lock:  # a pad can be pressed while the pattern plays
            self.port(message)

    def press(self, i):
        """Play pad i (0-10) once."""
        self.release()
        self.held = [(self.notes[t8k.SLOTS[i]], PRESS)]
        self.on(self.held)

    def release(self):
        held, self.held = self.held, []
        self.off(held)

    @property
    def playing(self):
        return self.thread is not None

    def set(self, pattern, bpm):
        """Play this from the next step on."""
        self.pattern, self.bpm = pattern, bpm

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
        """[(note, velocity), ...] of step n."""
        return [(self.notes[pad], VELOCITY[level]) for pad in self.pattern.pads for i, level in self.pattern.hits(pad)
                if i == n % groove.STEPS]

    def run(self):
        on, at, n = [], time.monotonic(), 0
        try:
            while not self.ending.is_set():
                length = 60 / self.bpm / 4
                late = self.pattern.swing * length * (n % 2)
                if not self.until(at + late):
                    break
                self.off(on)
                on = self.step(n)
                self.on(on)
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
        if self.notes.problem:
            raise self.notes.problem
        self.kit, self.stuck = None, False
        return playing

    def hear(self, name, body, start):
        """Change to this kit; the pattern pauses meanwhile. start: play the pattern also if it is not."""
        playing = self.pause() or start
        self.put(body, f'Kit Loader: {name}')
        self.select(self.slot)
        self.kit = name
        if playing:
            self.notes.start()

    def hear_slot(self, name, slot, start):
        """Change to a kit that is saved in a slot of the TR-8S. Nothing is put there."""
        playing = self.pause() or start
        if self.used and slot == self.slot:
            self.give_back()
        self.moved = True
        self.select(slot)
        self.kit = name
        if playing:
            self.notes.start()

    def give_back(self):
        """Give the slot its own kit back."""
        self.put(self.own, 'Kit Loader')
        self.dev.check_kit(self.slot, self.own)
        self.used = False

    def close(self):
        """Give the slot its own kit back, and the TR-8S the kit it was on."""
        try:
            self.notes.stop()
            if self.used or self.moved:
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
    """The Audition button and what it does (part of App)."""
    audition = None  # while kits are auditioned on the TR-8S

    def press_audition(self):
        """The button: hear the picked kit where it can be heard, or stop."""
        kit = self.picked_now()
        if self.audition:
            if self.here:
                self.groove.stop()
            self.toggle_audition()
        elif kit and self.only_here(kit):
            self.toggle_here(kit)
        else:
            self.toggle_audition()

    def toggle_audition(self):
        if self.audition:
            self.end_audition()
        else:
            self.start_audition()
        self.light_audition()

    def start_audition(self):
        state = self.mem.state or device.read_device(self, self.root)
        slot = state and self.spare_slot(state)
        if slot is None or not state:
            return
        self.stop_songs()
        try:
            self.audition = self.spare_audition(slot, state['kits'][slot])
        except Exception as ex:
            messagebox.showerror(APP, f'Could not start auditioning:\n{ex}')
            return
        if not self.kit_can_change():
            return self.end_audition()
        self.listen_there()
        self.audition_slot, self.first = slot, not self.live  # MIDI notes play it already: no pattern
        self.play_notes()
        self.say(f'Click a kit to hear it on the TR-8S, in kit slot {slot + 1}. Nothing is saved.')
        self.library.hear_selected()

    def kit_can_change(self):
        """The TR-8S has to follow program changes, or it keeps playing the kit it is on. If it does not, ask for that."""
        return self.audition.midi['programs'] is not False or messagebox.askokcancel(
            APP, 'The TR-8S is set not to change kits over MIDI, so you would keep hearing the kit it is on.\n\n'
                 'On the TR-8S, set UTILITY > MIDI > Rx Prog Chg to ON. Then press OK.')

    @staticmethod
    def spare_audition(slot, then):
        """An Audition in this slot, if its kit still is the one from the last read."""
        import tr8s_usb  # imported here so the app still starts without the MIDI library
        dev = tr8s_usb.TR8S()
        try:
            now = dev.read_kit(slot)
            if (now['name'], now['tones']) != (then['name'], then['tones']):
                raise ValueError(f'Kit slot {slot + 1} now holds "{now["name"].strip()}", not "{then["name"].strip()}". '
                                 'Press Read TR-8S (USB) first.')
            return Audition(dev, slot)
        except Exception:
            dev.close()
            raise

    def spare_slot(self, state):
        """Ask which kit slot to use. Suggests the one used last time, else the last empty one ('----')."""
        empty = [k['id'] for k in state['kits'] if not k['name'].strip(' -')]
        start = self.audition_slot if self.audition_slot is not None else (empty or [127])[-1]
        return device.pick_kit(self.root, state, 'Audition: pick a spare kit slot',
                               'Kits you click are put in this kit slot of the TR-8S to hear them there. They are not '
                               'saved, and the slot gets its own kit back when you stop.', 'Use this slot', start)

    def audition_kit(self, kit):
        """Hear a kit of built-in sounds (PadKit) on the TR-8S."""
        self.say(f'Sending {kit.name}…')
        self.root.update_idletasks()
        self.hear_there(kit, self.audition.slot, 'not saved',
                        lambda start: self.audition.hear(kit.name, kit.body(), start))

    def audition_sent(self, kit, slot):
        """Hear a kit of the library in the slot it was sent to."""
        self.hear_there(kit, slot, 'as you sent it', lambda start: self.audition.hear_slot(kit.name, slot, start))

    def hear_there(self, kit, slot, how, change):
        """change(start): put the TR-8S on the kit. how: what to say about the kit that is in the slot then."""
        start = self.listen_there() or self.first
        try:
            change(start)
        except device.Playing as ex:
            return self.say(f'{ex} Then click the kit again.')
        except Exception as ex:
            messagebox.showerror(APP, f'Auditioning stopped:\n{ex}')
            return self.toggle_audition()
        self.first = False
        self.say(f'{kit.name} is in kit slot {slot + 1}, {how}.' if not self.audition.stuck else
                 f'You are not hearing {kit.name}: the TR-8S did not change kits. Check UTILITY > MIDI > Rx Prog Chg (ON) '
                 f'and Kit Ch ({self.audition.midi["kit_channel"] + 1}) there, then click the kit again.')
        self.light_pattern()

    def press(self, i):
        """Play pad i of the kit being auditioned."""
        if not self.audition.kit:
            return
        try:
            self.audition.notes.press(i)
        except Exception as ex:
            messagebox.showerror(APP, f'Auditioning stopped:\n{ex}')
            self.toggle_audition()

    def end_audition(self):
        """Stop, and give the slot its own kit back. Also called before anything else uses the TR-8S."""
        if not self.audition:
            return
        ending, self.audition = self.audition, None
        try:
            ending.close()
            self.say('')
        except Exception as ex:
            messagebox.showerror(APP, f'Kit slot {ending.slot + 1} may still hold the last kit you heard, because giving '
                                      f'it its own kit back failed:\n{ex}\n\nNothing was saved, so switching the TR-8S off '
                                      'and on should bring it back.')
        self.light_audition()

    def light_audition(self):
        self.update_groove()
        self.light_pattern()

    def play_notes(self):
        """The picked pattern and tempo, for the TR-8S."""
        self.audition.notes.set(groove.PATTERNS[self.pattern], self.bpm)
