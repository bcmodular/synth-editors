"""Playing the kit in a pattern, and the sound output that everything plays through."""
import tkinter as tk
from tkinter import messagebox

from config import APP, MAC
from actions.listening import COMING, LIBRARY
from sound import groove, preview
from window.look import F, px

LAG_STEP, LAG_MAX = 5, 100  # ms


class Patterns:
    told_stuck = False  # was it said that the sound output does not answer?

    def play_pattern(self, k):
        """Start pattern k at its own tempo (the same one again keeps the tempo set by hand), or stop it if it is
        the one playing."""
        if self.pattern_on() and k == self.pattern:
            self.stop_pattern()
        elif not self.pattern_on() and self.notes_come_in(COMING):
            self.say('MIDI notes play the kit now. Stop the sequencer to play a pattern.')
        else:
            if k != self.pattern:
                self.pattern, self.bpm = k, groove.PATTERNS[k].bpm
            if not self.pattern_on():
                self.start_pattern()
            self.update_groove()
        self.light_pattern()

    def player(self):
        """What plays the patterns: the TR-8S while it is heard, else this computer."""
        return self.audition.notes if self.on_tr8s() else self.groove

    def start_pattern(self):
        if self.view == LIBRARY:
            self.picked_now()
        kit = self.kit_shown()
        if kit.empty():
            return self.say('There is no kit to play: click one in the list.')
        self.hear_kit(kit, start=True)

    def stop_pattern(self):
        self.player().stop()
        if self.along:
            self.groove.stop()
        self.let_go_of_tr8s()

    def play_there(self):
        """Start the pattern on the TR-8S, and here if this computer plays along: first, because the TR-8S follows it."""
        if self.along:
            self.start_here()
        self.play_notes()
        self.audition.notes.start()

    def start_here(self):
        """Start the pattern on this computer."""
        try:
            self.rendered = None
            self.update_groove(starting=True)
            self.groove.start()
        except Exception as ex:  # no sounddevice, or no usable audio output
            if not self.told_stuck:  # once: every kit would say it again
                messagebox.showerror(APP, f'Could not play the pattern:\n{ex}')
            self.told_stuck = preview.out.stuck
            return False
        return True

    def set_bpm(self, bpm):
        self.bpm = max(60, min(200, bpm))
        self.update_groove()
        self.light_pattern()

    def light_pattern(self):
        texts = {'bpm': f'{self.bpm} BPM', 'output': self.output_text(), 'midi': self.midi_text(),
                 'lag': f'TR-8S {self.lag:+d} ms'}
        self.show_lag()
        for it in self.pat_bar.items:
            it['text'] = texts.get(it['key'], it['text'])
        lit = {self.pattern: self.pattern_on(), 'midi': self.notes_come_in()}
        self.pat_bar.lit = {key for key, on in lit.items() if on}
        self.pat_bar.drawn = None
        self.pat_bar.lay()
        self.watch_pads()

    def show_lag(self):
        """While both play: the buttons to bring the TR-8S in time with this computer."""
        shown = any(it['key'] == 'lag' for it in self.pat_bar.items)
        if self.along and not shown:
            self.pat_bar.add('−', lambda: self.set_lag(self.lag - LAG_STEP), key='sooner', gap=px(12))
            self.pat_bar.add(key='lag')
            self.pat_bar.add('+', lambda: self.set_lag(self.lag + LAG_STEP), key='later')
        elif shown and not self.along:
            self.pat_bar.drop('sooner', 'lag', 'later')

    def set_lag(self, ms):
        """Kept in the settings: it depends on the sound output and the mixer, not on the kit."""
        self.lag = max(-LAG_MAX, min(LAG_MAX, ms))
        self.update_groove()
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
        self.groove.close()
        self.set_midi(None)  # both off before the new output is looked up
        preview.out.name, preview.out.missing = name, False
        if playing:
            (self.play_there if self.on_tr8s() else self.start_here)()
        if midi:
            self.set_midi(midi)
        self.light_pattern()

    def update_groove(self, starting=False):
        """Bring the playing loop up to date with the pads, the pattern and the tempo. Pads are processed again only
        when their audio settings changed."""
        plays = self.groove.playing or starting
        if self.on_tr8s():
            self.play_notes()
        if plays or self.live:
            self.make_sounds()
        self.update_midi()
        if plays:
            self.render_groove()

    def render_groove(self):
        key = self.pattern, self.bpm, [id(made[2]) for made in self.sounds.values()], list(self.sounds), self.chokes
        if key != self.rendered:
            self.rendered = key
            self.groove.set(*groove.render(groove.PATTERNS[self.pattern], {p: m[2] for p, m in self.sounds.items()},
                                           self.bpm, self.chokes))
