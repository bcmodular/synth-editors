"""Playing the kit in a pattern, and the sound output that everything plays through."""
import tkinter as tk
from tkinter import messagebox

import groove
import preview
from config import APP, MAC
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
        return self.audition.notes if self.on_tr8s() else self.groove

    def start_groove(self):
        if self.on_tr8s():
            self.play_notes()
            self.audition.notes.start()
            return True
        if not any(s.audio is not None for s in self.sounding()):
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
        texts = {'bpm': f'{self.bpm} BPM', 'output': self.output_text(), 'midi': self.midi_text()}
        for it in self.pat_bar.items:
            it['text'] = texts.get(it['key'], it['text'])
        lit = {self.pattern: self.player().playing, 'keep': self.keep_to_kit, 'midi': self.notes_come_in()}
        self.pat_bar.lit = {key for key, on in lit.items() if on}
        self.pat_bar.drawn = None
        self.pat_bar.lay()

    def show_kept(self):
        """Next to Keep: the bank this kit is kept for, and whether it has changed since."""
        item = next(it for it in self.pat_bar.items if it['key'] == 'kept')
        text = f'Kept in {self.kept.bank}' + (', changed since' if self.dirty else '') if self.kept else ''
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
        playing, midi = self.groove.playing, self.midi_in if self.live else None
        self.groove.stop()
        self.set_midi(None)  # both off before the new output is looked up
        preview.out.name, preview.out.missing = name, False
        if playing:
            self.start_groove()
        if midi:
            self.set_midi(midi)
        self.light_pattern()

    def update_groove(self, starting=False):
        """Bring the playing loop up to date with the pads, the pattern and the tempo. Pads are processed again only
        when their audio settings changed."""
        plays = self.groove.playing or starting
        if self.on_tr8s():
            self.play_notes()
        elif plays or self.live:
            self.make_sounds()
        self.update_midi()
        if plays:
            self.render_groove()

    def render_groove(self):
        key = self.pattern, self.bpm, [id(made[2]) for made in self.sounds.values()], list(self.sounds)
        if key != self.rendered:
            self.rendered = key
            self.groove.set(*groove.render(groove.PATTERNS[self.pattern], {p: m[2] for p, m in self.sounds.items()},
                                           self.bpm))
