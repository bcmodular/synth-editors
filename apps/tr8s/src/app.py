"""TR-8S Kit Loader: build Roland TR-8S kits from WAV/AIFF/FLAC samples.
Source sample files are only ever read; all processing is applied to what goes to the TR-8S."""
import contextlib
import ctypes
import json
import os
import sys
import time
import tkinter as tk
from tkinter import ttk

import numpy as np
import soundfile as sf
from PIL import Image, ImageTk
from scipy import signal
from tkinterdnd2 import DND_FILES, TkinterDnD

import config
from config import APP, ASSETS, MAC, VERSION, take_over_settings
from actions.audition import Auditioning
from actions.base_kit import BaseKit
from actions.drafting import Drafting
from actions.files import Files
from actions.flashing import Flashing
from actions.library_folder import LibraryFolder
from actions.listening import BUILD, LIBRARY, Listening
from actions.pads import KEYS, Pads
from actions.patterns import Patterns
from actions.phone import Phone
from actions.sending import Sending
from actions.shortcuts import Shortcuts
from actions.switching import Switching
from actions.trying import Trying
from actions.undoing import Undoing
from kits import keep
from kits import library as lib
from kits.sent import Sent
from kits.stored import Stored
from kits.slot import Slot
from sound import groove, output, preview
from tr8s import t8k
from tr8s.song_check import SongChecking
from window.build_view import BuildView
from window.library_view import LibraryView
from window.look import ACCENT, DIM, F, FIELD, LINE, PANEL, TEXT, TOOLBAR, WARN, ZOOMS, px, theme
from window.memory import details
from window.rules import RULE_OF_THUMB, rules
from window.setup_bar import KitSetup
from window.tips import Tip
from window.widgets import bind_touchpad, button, ButtonBar, Legend

VIEWS = {BUILD: 'Build', LIBRARY: 'Library'}
PAD_KEYS = dict(m='toggle_mute', M='toggle_mute', l='toggle_lock', L='toggle_lock')


class App(BuildView, LibraryView, Pads, Patterns, Trying, Files, Sending, BaseKit, Auditioning, SongChecking, Listening,
          Flashing, Shortcuts, LibraryFolder, Phone, Undoing, Drafting, KitSetup, Switching):
    def __init__(self, root):
        cfg = self.load_settings()
        if cfg.get('library'):
            config.use_library(cfg['library'])
        self.root, self.meta, self.dirty = root, {'colors': list(t8k.DEFAULT_COLORS)}, False
        self.slots = [Slot() for _ in t8k.SLOTS]
        self.name = tk.StringVar(value='NEW KIT')
        self.name.trace_add('write', lambda *_: self.name_typed())
        self.mem = lib.Snapshot(config.MEMORY)
        self.uploads = lib.Uploads(config.UPLOADS)
        self.sent = Sent(config.SENT)
        self.stored = Stored(config.STORED)
        for old, new in keep.leave_groups(config.KITS_DIR):
            self.sent.moved(old, new)
        self.groove, self.pattern, self.bpm = groove.Player(preview.out), 0, groove.PATTERNS[0].bpm
        preview.out.name, preview.out.missing = cfg.get('output'), False
        self.history, self.kit_name = [], None  # undoing.Step for each thing done; the name a kit folder gave
        self.kit = None  # the files of the kit folder on the pads
        self.loaded = None  # that folder, if it is one of the list, and what Shuffle left there (shuffled.Loaded)
        self.unsaved = set()  # folders that could not take a shuffle: said once
        self.kept = None  # what the kit is in the library (keep.Kept)
        self.view = BUILD
        self.sounds, self.rendered = {}, None  # pad audio for the patterns; what the loop now playing was made from
        self.progress = None  # device.Progress, while something is done on the TR-8S
        self.zoom = cfg.get('zoom', 1.0) if cfg.get('zoom') in ZOOMS else 1.0
        self.midi_direct = cfg.get('midi_direct', False)
        self.lag = cfg.get('lag', 0)  # ms that the TR-8S plays after this computer, when both do
        self.cols, self.pads, self.sel = 0, [], 0
        self.muted = set()  # pads of the kit in Build that patterns and MIDI notes leave out: never saved
        self.several = False  # are several kits selected in Build? Then its pads and samples are covered
        self.touch = 0  # trackpad pixels not yet scrolled
        self.start_phone()
        self.set_up_window(cfg.get('geometry', '1560x900'))
        self.add_top()
        self.frames = {view: ttk.Frame(root) for view in VIEWS}
        self.add_build(self.frames[BUILD], cfg.get('roots', []), cfg.get('hide_hidden', True))
        self.add_library(self.frames[LIBRARY], cfg.get('backups', []))
        self.light_size()
        self.show_view(LIBRARY if cfg.get('view') == LIBRARY else BUILD)
        self.refresh()
        self.dirty = False
        self.let_go_of_sound()
        self.follow_phone()

    def let_go_of_sound(self):
        preview.out.let_go()
        self.groove.let_go()
        self.root.after(1000, self.let_go_of_sound)

    # ---- the window ----

    def set_up_window(self, geometry):
        root = self.root
        root.title(f'{APP} {VERSION}')
        try:  # own taskbar entry with our icon (not Python's) when run as a script
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP)
        except (AttributeError, OSError):
            pass
        self.logo_src = Image.open(os.path.join(ASSETS, 'logo.png'))
        if MAC:  # .ico files are Windows only
            self.icon = ImageTk.PhotoImage(self.logo_src.resize((256, 256), Image.LANCZOS), master=root)
            root.iconphoto(True, self.icon)
        else:
            root.iconbitmap(default=os.path.join(ASSETS, 'icon.ico'))  # every window of the app
        root.geometry(geometry)
        root.minsize(640, 480)
        root.protocol('WM_DELETE_WINDOW', self.quit)
        if MAC:  # Cmd-Q and the menu's Quit: by default Tk exits at once, without asking or saving the settings
            root.createcommand('::tk::mac::Quit', self.quit)
        theme(root, self.zoom)
        root.bind_all('<MouseWheel>', self.wheel, add='+')
        bind_touchpad(root.bind_all, self.touchpad)
        root.drop_target_register(DND_FILES)
        root.dnd_bind('<<Drop>>', self.drop_files)
        root.bind_all('<Key>', self.key)
        self.add_shortcuts()

    def add_top(self):
        """What both views share, in a darker box: the choice of view, the patterns, and where the sound goes."""
        root = self.root
        box = tk.Frame(root, bg=TOOLBAR, highlightthickness=1, highlightbackground=LINE)
        box.pack(fill='x', padx=10, pady=(10, 8))
        bar = self.bar = ButtonBar(box, TOOLBAR)
        bar.pack(fill='x', padx=8, pady=(8, 0))
        bar.add(image=self.logo_image())
        bar.add('TR-8S', fg=ACCENT, font='title_bold', gap=px(8))
        bar.add('KIT LOADER', fg=DIM, font='title', gap=px(4))
        bar.add(VERSION, fg=DIM, font='small', gap=px(6))
        for view, text in VIEWS.items():
            bar.add(text, lambda view=view: self.show_view(view), key=view, font='heading',
                    gap=px(20) if view == BUILD else None)
        self.zoom_var = tk.DoubleVar(value=self.zoom)
        self.size_menu = tk.Menu(root, tearoff=0, bg=PANEL, fg=TEXT, activebackground=ACCENT, activeforeground='#111',
                                 font=F['base'])
        for z in ZOOMS:
            self.size_menu.add_radiobutton(label=f'{round(z * 100)}%', variable=self.zoom_var, value=z,
                                           command=lambda z=z: self.set_zoom(z))
        bar.add('Size', lambda: self.size_menu.tk_popup(root.winfo_pointerx(), root.winfo_pointery()), key='size',
                gap=px(20))
        bar.add('iPhone…', self.phone_window, key='phone')
        bar.explain(phone='Listen to these kits on an iPhone, with Kit Audition.')
        bar.explain(build='Make a kit from samples (⌘1).' if MAC else 'Make a kit from samples (Ctrl+1).')
        self.add_pattern_bar(box)

    def add_pattern_bar(self, box):
        pat = self.pat_bar = ButtonBar(box, TOOLBAR)
        pat.pack(fill='x', padx=8, pady=8)
        pat.add('Play pattern')
        for k, p in enumerate(groove.PATTERNS):
            pat.add(p.name, lambda k=k: self.play_pattern(k), key=k)
        pat.add('−', lambda: self.set_bpm(self.bpm - 1), gap=px(12))
        pat.add(f'{self.bpm} BPM', key='bpm')
        pat.add('+', lambda: self.set_bpm(self.bpm + 1))
        if MAC:
            pat.add(self.output_text(), self.output_menu, key='output', gap=px(12))
        pat.add(self.midi_text(), self.midi_menu, key='midi')
        pat.explain(midi='Play the kit from a sequencer or keyboard: the notes sound where a pattern would, on this computer or the TR-8S.')
        where = f'The TR-8S and this {"Mac" if MAC else "computer"} play this kit together. If you hear the TR-8S too '
        pat.explain(sooner=where + 'late, press this.', later=where + 'early, press this.',
                    lag='How much later than this computer the TR-8S gets its notes.')

    def show_view(self, view):
        self.view = view
        for name, frame in self.frames.items():
            self.bar.light(name, name == view)
            if name != view:
                frame.pack_forget()
        self.frames[view].pack(fill='both', expand=True)
        self.follow_view()

    def add_memory_bar(self, parent):
        mem = tk.Frame(parent, bg=PANEL, highlightthickness=1, highlightbackground=LINE)
        mem.pack(side='bottom', fill='x', pady=8)
        tk.Label(mem, text='TR-8S MEMORY', bg=PANEL, fg=DIM, font=F['small_bold']).pack(side='left', padx=(8, 6))
        self.mem_bar = tk.Canvas(mem, width=180, height=12, bg=FIELD, highlightthickness=0)
        self.mem_bar.pack(side='left', pady=8)
        button(mem, 'Details…', lambda: details(self)).pack(side='right', padx=6, pady=4)
        more = button(mem, '?', lambda: rules(self.root), padx=8)
        more.pack(side='right', padx=(0, 6), pady=4)
        self.mem_bar.tip, more.tip = Tip(self.mem_bar, RULE_OF_THUMB), Tip(more, RULE_OF_THUMB + ' Click for all the rules.')
        self.mem_text = Legend(mem, PANEL, TEXT)  # packed after the buttons: it wraps instead of pushing them out
        self.mem_text.pack(side='left', padx=8, fill='x', expand=True)

    def set_zoom(self, z):
        """View size 80-120 %: all text, list rows, pad width and waveform height follow at once."""
        self.zoom = z
        theme(self.root, z)
        for p in self.pads:
            p['drawn'] = None  # sizes follow the fonts
        self.cols = 0
        self.reflow()
        self.logo_image()
        self.light_size()
        self.refresh()

    def logo_image(self):
        """The logo for the toolbar, a little taller than the title at this view size, so its colors read on
        the dark toolbar."""
        size = px(46 * self.zoom)
        self.logo_img = ImageTk.PhotoImage(self.logo_src.resize((size, size), Image.LANCZOS), master=self.root)
        if self.bar.items:
            self.bar.items[0]['image'], self.bar.drawn = self.logo_img, None
        return self.logo_img

    def light_size(self):
        self.zoom_var.set(self.zoom)
        self.bar.say('size', f'Size {round(self.zoom * 100)}% ▾')

    def drop_files(self, e):
        """Files dropped beside the pads and lists: samples for the pads, or backups for the library."""
        if self.view == BUILD:
            return e.action if self.several else self.drop(e, None)
        self.library.add_backups([p for p in self.root.tk.splitlist(e.data) if p.lower().endswith('.bin')])
        return e.action

    def key(self, e):
        if not e.char or isinstance(e.widget, (tk.Entry, ttk.Entry)):
            return
        if e.char == ' ':
            self.play_pattern(self.pattern)
        elif e.char in KEYS and not self.several:
            self.play(KEYS.index(e.char))
        elif e.char in PAD_KEYS:
            self.pad_key(e, getattr(self, PAD_KEYS[e.char]))

    # ---- settings ----

    @staticmethod
    def load_settings():
        try:
            with open(config.SETTINGS, encoding='utf-8') as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def save_settings(self):
        library = None if config.KITS_DIR == config.USUAL_KITS_DIR else config.KITS_DIR
        os.makedirs(os.path.dirname(config.SETTINGS), exist_ok=True)
        with open(config.SETTINGS + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(dict(zoom=self.zoom, geometry=self.root.geometry(), output=preview.out.name,
                           roots=self.browser.roots, hide_hidden=self.browser.hide_hidden.get(),
                           backups=self.library.backups, view=self.view, library=library, lag=self.lag,
                           midi_direct=self.midi_direct), f)
        os.replace(config.SETTINGS + '.tmp', config.SETTINGS)

    def quit(self):
        if self.progress:
            return
        self.save_draft()
        self.end_audition()
        self.stop_songs()
        self.phone.stop()
        with contextlib.suppress(OSError):  # settings are a convenience; never block closing
            self.save_settings()
        self.set_midi(None)
        preview.stop()
        self.groove.close()
        self.root.destroy()

    def refresh(self):
        self.keep_mutes()
        for i, p in enumerate(self.pads):
            p['texts'], p['spare'] = self.pad_texts(i), self.has_spare(i)
            self.draw_pad(i)
        self.show_total()
        self.samples_list.show()
        self.pads_changed()
        self.update_groove()
        self.select(self.sel)
        self.show_memory()
        self.dirty = True
        self.save_later()
        self.show_kept()

    def show_memory(self):
        """The bar in the Library view: what the TR-8S holds, and what the picked kit adds."""
        used, count, _, kits, add = self.memory()
        cap = lib.DEVICE_SECONDS * lib.BYTES_PER_SECOND
        over = used > cap or count > lib.DEVICE_SAMPLES or kits > lib.DEVICE_KITS
        w = self.mem_bar.winfo_reqwidth()
        self.mem_bar.delete('all')
        self.mem_bar.create_rectangle(0, 0, w * min(1, (used - add) / cap), 12, fill=DIM, width=0)
        self.mem_bar.create_rectangle(w * min(1, (used - add) / cap), 0, w * min(1, used / cap), 12,
                                      fill=WARN if over else ACCENT, width=0)
        read = (time.strftime('read %d %b %H:%M', time.localtime(self.mem.read_at)) if self.mem.state else
                'not read yet')
        self.mem_text.show(fg=WARN if over else TEXT,
                           text=f'{used / lib.BYTES_PER_SECOND:.1f} / {lib.DEVICE_SECONDS:.0f} s   ·   {count} / '
                                  f'{lib.DEVICE_SAMPLES} samples   ·   {kits} / {lib.DEVICE_KITS} kits   ·   '
                                  f'{{the picked kit adds {add / lib.BYTES_PER_SECOND:.1f} s}}   ·   {read}')

    def memory(self, extra=None):
        """TR-8S totals if the picked kit were sent now: (bytes, samples, type Counter, kits, bytes it adds)."""
        if extra is None:
            extra = self.picked.entries() if self.picked else []
        before = self.mem.usage()[0]
        used, count, types, kits = self.mem.usage(extra)
        return used, count, types, kits, used - before


def check():
    """For the packaged app's build (mac/package.py): fails if a part that is only loaded when needed is missing."""
    from window import quiet
    import rtmidi
    quiet.hide()
    root = TkinterDnD.Tk()
    root.withdraw()
    Image.open(os.path.join(ASSETS, 'logo.png')).load()
    rtmidi.get_compiled_api()
    outputs = len(output.sound().query_devices())
    missing = [m.__name__ for m in (np, sf, signal, rtmidi) if not m.__file__.startswith(sys.prefix)]
    if missing:
        raise SystemExit(f'Loaded from outside the app: {missing}')
    print(f'{APP} {VERSION}: Python {sys.version.split()[0]}, Tk {root.tk.call("info", "patchlevel")}, '
          f'{outputs} sound devices, all parts load')
    root.destroy()


if __name__ == '__main__':
    if sys.argv[1:] == ['--check']:
        sys.exit(check())
    take_over_settings()
    root = TkinterDnD.Tk()
    ui = App(root)
    root.after(1500, ui.check_songs)
    root.mainloop()
    if preview.out.stuck:  # everything is saved, and a normal exit would wait for the sound output for ever
        os._exit(0)
