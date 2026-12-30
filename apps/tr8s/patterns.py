"""Playing the kit in a pattern, and the sound output that everything plays through."""
import tkinter as tk
from tkinter import messagebox

import groove
import preview
import t8k
from config import APP, MAC
from dsp import resample
from look import F


class Patterns:
    def play_pattern(self, k):
        """Start pattern k at its own tempo (the same one again keeps the tempo set by hand), or stop it if it is
        the one playing."""
        if self.player().playing and k == self.pattern:
            self.player().stop()
        else:
            if k != self.pattern:
                self.pattern, self.bpm = k, groove.PATTERNS[k].bpm
            if not self.player().playing and not self.start_groove():
                return
            self.update_groove()
        self.light_pattern()

    def player(self):
        """What plays the patterns: the TR-8S while kits are auditioned on it, else this computer."""
        return self.audition.notes if self.audition else self.groove

    def start_groove(self):
        if self.audition:
            self.play_notes()
            self.audition.notes.start()
            return True
        if not any(s.audio is not None for s in self.slots):
            messagebox.showinfo(APP, 'Load some samples first. Patterns play the samples on the pads; pads with a '
                                     'built-in sound are silent, because that sound is only on the TR-8S.')
            return False
        try:
            self.rendered = None
            self.update_groove(starting=True)
            self.groove.start()
        except Exception as ex:  # no sounddevice, or no usable audio output
            messagebox.showerror(APP, f'Could not play the pattern:\n{ex}')
            return False
        return True

    def set_bpm(self, bpm):
        self.bpm = max(60, min(200, bpm))
        self.update_groove()
        self.light_pattern()

    def light_pattern(self):
        for it in self.pat_bar.items:
            if it['key'] == 'bpm':
                it['text'] = f'{self.bpm} BPM'
            elif it['key'] == 'output':
                it['text'] = self.output_text()
        self.pat_bar.lit = ({self.pattern} if self.player().playing else set()) | ({'keep'} if self.keep_to_kit else set())
        self.pat_bar.drawn = None
        self.pat_bar.lay()

    def show_kept(self):
        """Next to Keep: the genre this kit is kept in, and whether it has changed since."""
        item = next(it for it in self.pat_bar.items if it['key'] == 'kept')
        text = f'Kept in {self.kept.genre}' + (', changed since' if self.dirty else '') if self.kept else ''
        if item['text'] != text:
            item['text'] = text
            self.light_pattern()

    @staticmethod
    def output_text():
        return f"Output: {preview.out.name or 'Mac'}{' (not connected)' if preview.out.missing else ''} ▾"

    def show_output(self):
        """The button says so when the picked output turned out not to be connected, or is back."""
        if MAC and next(it for it in self.pat_bar.items if it['key'] == 'output')['text'] != self.output_text():
            self.light_pattern()

    def output_menu(self):
        try:
            names, default = list(preview.out.devices()), preview.out.default()
        except Exception as ex:  # no sounddevice, or no sound output at all
            messagebox.showerror(APP, f'Could not list the sound outputs:\n{ex}')
            return
        preview.out.missing = preview.out.name is not None and preview.out.name not in names
        self.light_pattern()
        menu = tk.Menu(self.root, tearoff=0, font=F['base'])
        menu.add_command(label="Play this app's sound through:", state='disabled')
        self.output_var = tk.StringVar(value=preview.out.name or '')
        for name in ['', *names, *([preview.out.name] if preview.out.missing else [])]:
            text = name or f'The Mac\'s sound output (now {default})'
            menu.add_radiobutton(label=text + (' (not connected)' if name and name not in names else ''), value=name,
                                 variable=self.output_var, command=lambda name=name: self.set_output(name or None))
        menu.tk_popup(self.root.winfo_pointerx(), self.root.winfo_pointery())

    def set_output(self, name):
        """Play through this output from now on (None: the Mac's own). A pattern that is playing starts again there."""
        preview.stop()
        preview.out.name, preview.out.missing = name, False
        if self.groove.playing:
            self.groove.stop()
            self.start_groove()
        self.light_pattern()

    @staticmethod
    def sound(s, made):
        """A pad's sound for the patterns: (its sample, its settings, stereo audio made from them). `made`: the one it had
        before, or None; that one is kept if nothing changed."""
        if made and made[0] is s.audio and made[1] == s.params():
            return made
        x, rate = s.render()
        a = resample(x.astype('float32') / 32768, rate)
        return s.audio, s.params(), a if a.shape[1] == 2 else a.repeat(2, axis=1)

    def update_groove(self, starting=False):
        """Bring the playing loop up to date with the pads, the pattern and the tempo. Pads are processed again only
        when their audio settings changed."""
        if self.audition:
            return self.play_notes()
        if not self.groove.playing and not starting:
            return
        old = self.sounds
        self.sounds = {pad: self.sound(s, old.get(pad)) for pad, s in zip(t8k.SLOTS, self.slots) if s.audio is not None}
        key = self.pattern, self.bpm, [id(made[2]) for made in self.sounds.values()], list(self.sounds)
        if key != self.rendered:
            self.rendered = key
            self.groove.set(*groove.render(groove.PATTERNS[self.pattern], {p: m[2] for p, m in self.sounds.items()},
                                           self.bpm))
