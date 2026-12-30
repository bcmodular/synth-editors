"""Where a kit is heard: on the TR-8S or on this computer, and from a pattern or from MIDI notes (part of App)."""
import time
import tkinter as tk
from tkinter import messagebox

from config import APP, MAC
from sound import live
from sound.dsp import resample
from tr8s import t8k
from window.look import F


HERE = 'Mac' if MAC else 'computer'
BUILD, LIBRARY = 'build', 'library'  # the two views of the window


class Listening:
    heard = None  # the pads (Slot) to hear on this computer: those of the kit picked in the library; None: those in Build
    here = False  # while auditioning: is this computer heard, not the TR-8S?
    looked = ()  # what was on the pads at the last look: their audio and sounds, and the kit's settings
    live = None  # live.Live, while MIDI notes play the kit
    midi_in = None  # the MIDI input picked last

    def on_tr8s(self):
        return self.audition is not None and not self.here

    def sounding(self):
        """The pads that play on this computer."""
        return self.heard or self.slots

    def sounding_now(self):
        """The pads of the kit that is heard, wherever that is. None: that is not known."""
        return self.there if self.on_tr8s() else self.sounding()

    def hear_kit(self, kit):
        """Hear a kit (PadKit): one of built-in sounds on the TR-8S; one with samples there too if it was sent
        there, else here."""
        slot = self.slot_there(kit)
        if slot is not None:
            self.audition_sent(kit, slot)
        elif kit.sampled():
            self.hear_here(kit)
        elif self.audition and kit.built_in_only():
            self.audition_kit(kit)
        else:
            self.say(f'{kit.name} has built-in sounds only: press Audition on TR-8S to hear it there.')

    def slot_there(self, kit):
        """While auditioning: the kit slot that has this kit with samples, just as it is in the library; or None."""
        return self.sent_slot(kit) if self.audition else None

    def only_here(self, kit):
        """Can this kit be heard on this computer only? It has samples that are not on the TR-8S."""
        return bool(kit.sampled()) and self.sent_slot(kit) is None

    def sent_slot(self, kit):
        if not kit.sampled():
            return None
        there = self.sent.there(self.mem.state).items()
        return next((slot for slot, (path, now) in there if now and path == kit.source), None)

    def plays_here(self, kit):
        return bool(kit.sampled()) and self.slot_there(kit) is None

    def why_here(self, kit):
        """While auditioning: what to do to hear this kit on the TR-8S."""
        if not self.audition:
            return ''
        older = any(path == kit.source for path, _ in self.sent.there(self.mem.state).values())
        return f' To hear it on the TR-8S, send it {"again: it has changed since" if older else "there first"}.'

    def hear_here(self, kit):
        start = self.audition is not None and self.first
        self.first = False
        self.heard = kit.slots
        self.listen_here(start)
        self.say(self.told_here(kit, len(kit.slots) - len(kit.sampled())) +
                 ('' if self.player().playing or self.live else ' Press Space to play a pattern.') + self.why_here(kit))

    @staticmethod
    def told_here(kit, silent):
        without = f', without {silent} pad{"s" if silent > 1 else ""} with a built-in sound' if silent else ''
        return f'{kit.name} is heard on this computer{without}.'

    def listen_here(self, start=False):
        """Hear this computer from now on. A pattern that plays on the TR-8S goes on here."""
        playing = self.player().playing or start
        if self.on_tr8s():
            self.audition.notes.stop()
        self.here = True
        self.show_where()
        if playing and not self.groove.playing:
            self.start_groove()
        self.update_groove()
        self.light_pattern()

    def listen_there(self):
        """Hear the TR-8S from now on. Returns whether a pattern was playing here."""
        playing = self.groove.playing
        self.groove.stop()
        self.here, self.heard = False, None
        self.show_where()
        self.update_groove()
        return playing

    def toggle_here(self, kit):
        """Start or stop a pattern with this kit on this computer."""
        if self.playing_here(kit):
            self.groove.stop()
            self.light_pattern()
        else:
            self.heard = kit.slots
            self.listen_here(start=True)

    def playing_here(self, kit):
        return self.groove.playing and self.sounding() is kit.slots

    def show_where(self):
        """The Audition button of each view says where its kit is heard, or would be."""
        for bar, kit in (self.kit_bar, self.picked), (self.build_bar, self.on_pads()):
            here, on = (self.here, True) if self.audition else self.where(kit)
            bar.say('audition', f'{"Auditioning" if on else "Audition"} on {HERE if here else "TR-8S"}')
            bar.light('audition', on)

    def where(self, kit):
        """(is this computer the place to hear this kit? does it play now?), while nothing is auditioned on the TR-8S."""
        here = kit is not None and self.only_here(kit)
        return here, here and self.playing_here(kit)

    def pads_changed(self):
        """Another kit or other sounds on the pads in Build are what the user wants to hear now."""
        now = [self.meta.get('kit'), *(s.rom if s.audio is None else s.audio for s in self.slots)]
        if len(now) == len(self.looked) and all(a is b for a, b in zip(now, self.looked)):
            return
        self.looked = now
        if self.there is self.slots:
            self.there = None  # the TR-8S has the kit of before
        if self.view == BUILD:
            self.follow_view()

    def follow_view(self):
        """Hear what the view that is shown now is about: the pads, or the kit picked in the library. A pattern goes on."""
        kit = self.picked if self.view == LIBRARY and self.picked else self.on_pads()
        here = self.plays_here(kit)
        self.heard = kit.slots if here and kit is self.picked else None
        if self.view == BUILD:
            self.say(self.told_pads(kit) if here else '')
        if here and self.on_tr8s():
            self.listen_here()
        elif not here and not kit.empty():
            self.back_to_tr8s(kit)
        self.update_groove()
        self.light_pattern()

    def told_pads(self, kit):
        """What to say about the pads in Build that play on this computer: only when that is not all there is to hear."""
        silent = sum(s.audio is None and s.rom is not None for s in kit.slots)
        return self.told_here(kit, silent) + self.why_here(kit) if silent or self.audition else ''

    def back_to_tr8s(self, kit):
        """Hear this kit on the TR-8S: it may be there still, from before this computer was heard."""
        if not self.audition or self.there is not kit.slots:
            self.hear_kit(kit)
        elif self.here and self.listen_there():
            self.audition.notes.start()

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
        old = self.sounds
        self.sounds = {pad: self.sound(s, old.get(pad)) for pad, s in zip(t8k.SLOTS, self.sounding()) if s.audio is not None}

    # ---- MIDI notes ----

    def update_midi(self):
        """Give the MIDI notes the same sounds; none while the TR-8S is heard, because the notes play it too."""
        if self.live:
            self.live.sampler.sounds = {} if self.on_tr8s() else {pad: made[2] for pad, made in self.sounds.items()}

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
        menu.tk_popup(self.root.winfo_pointerx(), self.root.winfo_pointery())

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

    def notes_come_in(self):
        return self.live is not None and time.monotonic() - self.live.sampler.heard < 0.5
