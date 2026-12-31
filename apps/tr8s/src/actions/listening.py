"""Hearing a kit in the pattern that plays, or from MIDI notes: each pad where its sound is, on the TR-8S or on this computer
(part of App)."""
import time
import tkinter as tk
from tkinter import messagebox

from config import APP
from sound import groove, live
from sound.dsp import resample
from tr8s import backup, t8k
from window.device import base_params
from window.look import F


COMING = 2  # s: a sequencer that played a note so lately is still playing
BUILD, LIBRARY = 'build', 'library'  # the two views of the window


class Listening:
    heard = None  # the pads (Slot) of the kit that is heard; None: those in Build
    chokes = groove.CHOKES  # which pads cut another one in that kit
    here = False  # while the TR-8S is borrowed: is only this computer heard?
    along = False  # while the TR-8S is heard: does this computer play the kit's samples along with it?
    whole = None  # the pads (Slot) of the kit whose samples the TR-8S plays as well, from its own memory
    pad_samples = None  # the samples on the TR-8S that the pads in Build were at the last look
    looked = ()  # what was on the pads at the last look: their audio and sounds, and the kit's settings
    live = None  # live.Live, while MIDI notes play the kit
    midi_in = None  # the MIDI input picked last
    midi_direct = False  # do its notes reach the TR-8S without this app too? Then they are not passed on

    def on_tr8s(self):
        return self.audition is not None and not self.here

    def sounding(self):
        """The pads of the kit that is heard."""
        return self.heard or self.slots

    def kit_shown(self):
        """The kit that the view is about: the picked one, or the one on the pads."""
        return self.picked if self.view == LIBRARY and self.picked else self.on_pads()

    def pattern_on(self):
        return self.player().playing

    def in_use(self):
        """Is there anything that plays the kit: a pattern, or MIDI notes?"""
        return self.live is not None or self.pattern_on()

    # ---- which kit, and where ----

    def hear_kit(self, kit, start=False):
        """Hear a kit (PadKit) in the pattern that plays, or `start` it: each pad where its sound is. The TR-8S is borrowed
        when it is needed; while nothing plays it is left alone."""
        self.heard = kit.slots
        self.cut_hats(kit)
        if not (start or self.in_use()):
            self.along = False
            self.say('' if self.view == BUILD else f'Press Space, or a pattern, to hear {kit.name}.')
        else:
            why = self.borrow() if self.needs_tr8s(kit) else 'here'
            if why:
                self.hear_here(kit, start, '' if why == 'here' else why)
            else:
                self.hear_on_tr8s(kit, start)
        self.update_groove()
        self.light_pattern()

    def cut_hats(self, kit):
        """Does the closed hat cut the open one in this kit? Then it does here too."""
        self.chokes = groove.CHOKES if kit.setup(base_params())['cut'] else {}
        if self.live:
            self.live.sampler.chokes = self.chokes

    def needs_tr8s(self, kit):
        """Are there sounds of this kit on the TR-8S? Built-in ones, or all of it."""
        return kit.built_in() or self.sent_slot(kit) is not None or self.stored.tones(kit.sampled()) is not None

    def song(self, kit):
        """The copy of a song kit (songs.Song) that this is, if the TR-8S has it in its own slot, just like this; or None."""
        if not isinstance(kit.source, backup.Kit):
            return None
        if self.is_replaced(kit) or self.place_of(kit) in self.changed:  # changed: it is set up in another way here
            return None
        shelf = self.library.shelf
        song = shelf.songs.get(kit.source.path)
        return song if song and shelf.there(song) else None

    def is_replaced(self, kit):
        """Is it the copy of a song whose slot turned out to have another version?"""
        return isinstance(kit.source, backup.Kit) and kit.source.path in self.replaced

    def sent_slot(self, kit):
        """The kit slot that has this kit with samples, just as it is in the library; or None."""
        if not kit.sampled():
            return None
        if song := self.song(kit):
            return song.kit.slot
        there = self.sent.there(self.mem.state).items()
        return next((slot for slot, (path, now) in there if now and path == kit.source), None)

    def hear_here(self, kit, start, why):
        """Hear this computer from now on. why: the reason that the TR-8S is not heard, if it should be."""
        playing = kit.sampled() and (start or self.pattern_on())
        if self.on_tr8s():
            self.audition.notes.stop()
        self.here, self.along = True, False
        if playing and not self.groove.playing:
            self.start_here()
        self.say(self.told_here(kit, why))

    def told_here(self, kit, why):
        """What to say about a kit that this computer plays. In Build only when that is not all there is to hear."""
        if not kit.sampled():
            return f'{kit.name} has built-in sounds only. {why}'
        silent = sum(s.audio is None and s.rom is not None for s in kit.slots)
        if silent:
            return f'You hear {kit.name} without {silent} pad{"s" if silent > 1 else ""} with a built-in sound. {why}'
        if self.view == BUILD:
            return ''
        return f'{kit.name} is heard on this computer.{self.told_older(kit)}'

    def told_older(self, kit):
        if self.is_replaced(kit):
            return ' The TR-8S has another version in its slot now.'
        older = any(path == kit.source for path, _ in self.sent.there(self.mem.state).values())
        return ' It has changed since you sent it to the TR-8S.' if older else ''

    def hear_on_tr8s(self, kit, start):
        """Hear this kit on the TR-8S, which is borrowed: it may be there still, from before this computer was heard."""
        slot = self.sent_slot(kit)
        if self.there is kit.slots:
            start = self.listen_there() or start if self.here else start
            self.set_along(kit)
            if start:
                self.play_there()
        elif slot is None:
            self.audition_kit(kit, start)
        else:
            self.audition_sent(kit, slot, start)

    def set_along(self, kit):
        """The TR-8S plays this kit now: play its samples here with it, if they are not there."""
        self.along = kit.mixed() and self.whole is not kit.slots and self.sent_slot(kit) is None

    def listen_there(self):
        """Hear the TR-8S from now on. Returns whether a pattern was playing here."""
        playing = self.groove.playing
        self.groove.stop()
        self.here, self.along = False, False
        return playing

    def quiet(self):
        """The pads that patterns and MIDI notes leave out: the ones muted in Build, while that kit is heard."""
        return self.muted if self.sounding() is self.slots else set()

    def on_pads_now(self):
        """What makes it this kit with these sounds."""
        return [self.meta.get('kit'), *(s.rom if s.audio is None else s.audio for s in self.slots)]

    def keep_mutes(self):
        """A mute ends with the kit, or when its pad gets another sound: that one is to be heard."""
        same = [a is b for a, b in zip(self.on_pads_now(), self.looked)]
        self.muted = {pad for pad, stays in zip(t8k.SLOTS, same[1:]) if stays and same[0] and pad in self.muted}

    def pads_changed(self):
        """Another kit or other sounds on the pads in Build are what the user wants to hear now."""
        now, was = self.on_pads_now(), self.pad_samples
        self.pad_samples = self.stored.tones([s for s in self.slots if s.audio is not None])  # other settings make another sample
        same_sounds = len(now) == len(self.looked) and all(a is b for a, b in zip(now, self.looked))
        if same_sounds and self.pad_samples == was:
            return
        self.looked = now
        if self.there is self.slots:
            self.there = None  # the TR-8S has the kit of before
        if self.view == BUILD:
            self.follow_view()

    def follow_view(self):
        """Hear what the view that is shown now is about. A pattern goes on."""
        kit = self.kit_shown()
        if not kit.empty():
            return self.hear_kit(kit)
        if not self.on_tr8s():  # else that plays on: there is nothing to hear instead
            self.heard = None
        self.say('')
        self.update_groove()
        self.light_pattern()

    @staticmethod
    def sound(s, made):
        """A pad's sound for the patterns: (its sample, its settings, stereo audio made from them). `made`: the one it had
        before, or None; that one is kept if nothing changed."""
        same = made is not None and made[0] is s.audio
        if same and made[1] == s.params():
            return made
        x, rate = s.render()
        a = resample(x.astype('float32') / 32768, rate)
        return s.audio, s.params(), a if a.shape[1] == 2 else a.repeat(2, axis=1)

    def make_sounds(self):
        """The audio of the pads that play on this computer."""
        old, quiet = self.sounds, self.quiet()
        self.sounds = {pad: self.sound(s, old.get(pad)) for pad, s in zip(t8k.SLOTS, self.sounding())
                       if s.audio is not None and pad not in quiet}

    # ---- MIDI notes ----

    def update_midi(self):
        """Let the MIDI notes play what a pattern would: samples here, and what is on the TR-8S there."""
        there = self.on_tr8s()
        passes = self.live and there and not self.notes_go_there()
        if self.audition:
            self.audition.notes.pass_pads(set(t8k.SLOTS) - {*self.not_there()} if passes else ())
        if self.live:
            self.live.sampler.sounds = {} if there and not self.along else {pad: made[2] for pad, made in self.sounds.items()}
            self.live.pass_on(self.audition.notes.pass_on if passes else None, self.lag / 1000 if self.along else None)

    def notes_go_there(self):
        """Does the TR-8S have the notes already? Also when they are its own."""
        return self.midi_direct or 'TR-8S' in self.midi_in

    def midi_text(self):
        return f'MIDI in: {self.midi_in if self.live else "off"} ▾'

    def midi_menu(self):
        try:
            names = live.ports()
        except Exception as ex:  # no MIDI library
            return messagebox.showerror(APP, f'Could not list the MIDI inputs:\n{ex}')
        menu = tk.Menu(self.root, tearoff=0, font=F['base'])
        menu.add_command(label='Play the kit from the notes for the TR-8S (channel 10) on:', state='disabled')
        self.midi_var = tk.StringVar(value=self.midi_in if self.live else '')
        for name in ['', *names]:
            menu.add_radiobutton(label=name or 'Off', value=name, variable=self.midi_var,
                                 command=lambda name=name: self.set_midi(name or None))
        menu.add_separator()
        self.direct_var = tk.BooleanVar(value=self.midi_direct)
        menu.add_checkbutton(label='These notes also reach the TR-8S directly', variable=self.direct_var, command=self.set_direct)
        menu.tk_popup(self.root.winfo_pointerx(), self.root.winfo_pointery())

    def set_direct(self):
        """Kept in the settings: it depends on the cables."""
        self.midi_direct = self.direct_var.get()
        self.update_midi()

    def set_midi(self, port):
        """Play the kit from this MIDI input; None: stop."""
        if self.live:
            self.live.close()
            self.live = None
        if port:
            self.midi_in = port
            try:
                self.live = live.Live(self.groove.output, port)
            except Exception as ex:
                messagebox.showerror(APP, f'Could not play from MIDI:\n{ex}')
            else:
                self.follow_midi()
                self.follow_view()
        elif not self.pattern_on():
            self.let_go_of_tr8s()
        self.update_groove()
        self.light_pattern()

    def follow_midi(self, lit=False):
        """The button is lit while notes come in."""
        if not self.live:
            return
        now = self.notes_come_in()
        if now != lit:
            self.light_pattern()
        self.root.after(200, lambda: self.follow_midi(now))

    def notes_come_in(self, within=0.5):
        return self.live is not None and time.monotonic() - self.live.sampler.heard < within
