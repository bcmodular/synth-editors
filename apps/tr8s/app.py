"""TR-8S Kit Loader: build and edit Roland TR-8S .t8k kits from WAV/AIFF/FLAC samples.
Source sample files are only ever read; all processing is applied on export."""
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
import groove
import keep
import library as lib
import output
import preview
import t8k
from audition import Auditioning
from browser import Browser
from config import APP, ASSETS, MAC, VERSION, take_over_settings
from device import read_device
from files import Files
from look import ACCENT, BG, DIM, F, FIELD, LINE, PANEL, TEXT, TOOLBAR, WARN, ZOOMS, px, theme
from keep_window import keep_kit
from listening import Listening
from memory import details
from pads import KEYS, Pads
from patterns import Patterns
from rules import RULE_OF_THUMB, rules
from sending import Sending
from song_check import SongChecking
from slot import KIT_MAX, Slot
from trying import Trying
from widgets import bind_touchpad, button, ButtonBar, Legend, wrap


class App(Pads, Patterns, Trying, Files, Sending, Auditioning, SongChecking, Listening):
    def __init__(self, root):
        cfg = self.load_settings()
        self.root, self.meta, self.dirty = root, {'colors': list(t8k.DEFAULT_COLORS)}, False
        self.slots = [Slot() for _ in t8k.SLOTS]
        self.name = tk.StringVar(value='NEW KIT')
        self.name.trace_add('write', lambda *_: setattr(self, 'dirty', True))
        old = cfg.get('kit_dir')  # settings from before the single SD folder: ...\ROLAND\TR-8S\EXPORT\KIT
        self.sd_dir = tk.StringVar(value=cfg.get('sd_dir') or (os.path.dirname(os.path.dirname(old)) if old else ''))
        self.save_wavs = cfg.get('save_wavs', False)
        self.mem = lib.Snapshot(config.MEMORY)
        self.uploads = lib.Uploads(config.UPLOADS)
        self.groove, self.pattern, self.bpm = groove.Player(preview.out), 0, groove.PATTERNS[0].bpm
        preview.out.name, preview.out.missing = cfg.get('output'), False
        self.history, self.kit_name = [], None  # pads before each kit folder, Shuffle…; the name a kit folder gave
        self.kit, self.keep_to_kit = None, cfg.get('keep_to_kit', True)  # the files of the kit folder on the pads
        self.kept, self.bank = None, cfg.get('bank', keep.BANKS[0])  # where this kit is kept (keep.Kept); the last bank
        self.sounds, self.rendered = {}, None  # pad audio for the patterns; what the loop now playing was made from
        self.audition_slot = cfg.get('audition_slot')  # the kit slot (0-127) kits were last auditioned in
        self.reading = False  # while the TR-8S is read (device.Reading)
        self.zoom = cfg.get('zoom', 1.0) if cfg.get('zoom') in ZOOMS else 1.0
        self.cols, self.pads, self.sel = 0, [], 0
        self.touch = 0  # trackpad pixels not yet scrolled
        self.set_up_window(cfg.get('geometry', '1560x900'))
        self.add_toolbar()
        self.add_memory_bar()
        self.add_kit(self.add_panes(cfg.get('roots', []), cfg.get('backups', [])))
        self.light_size()
        self.refresh()
        self.dirty = False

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
        root.dnd_bind('<<Drop>>', lambda e: self.drop(e, None))
        root.bind_all('<Key>', self.key)

    def add_toolbar(self):
        """The main actions in their own darker box, apart from the library's buttons; wraps when narrow."""
        root = self.root
        box = tk.Frame(root, bg=TOOLBAR, highlightthickness=1, highlightbackground=LINE)
        box.pack(fill='x', padx=10, pady=(10, 6))
        bar = self.bar = ButtonBar(box, TOOLBAR)
        bar.pack(fill='x', padx=8, pady=8)
        bar.add(image=self.logo_image())
        bar.add('TR-8S', fg=ACCENT, font='title_bold', gap=px(8))
        bar.add('KIT LOADER', fg=DIM, font='title', gap=px(4))
        bar.add(VERSION, fg=DIM, font='small', gap=px(6))
        for k, (text, cmd) in enumerate([('New kit', self.new), ('Open…', self.open), ('Load folder…', self.load_folder),
                          ('Save project…', self.save_project), ('Save .t8k…', self.save),
                          ('Send to TR-8S (USB)…', self.send_usb), ('Export to SD card', self.export_sd),
                          ('TR-8S rules', lambda: rules(self.root))]):
            bar.add(text, cmd, gap=px(12) if k == 0 else None)
        bar.add('Kit name', gap=px(14))
        bar.add(widget=ttk.Entry(bar, font=F['base'], textvariable=self.name, width=18))
        self.zoom_var = tk.DoubleVar(value=self.zoom)
        self.size_menu = tk.Menu(root, tearoff=0, bg=PANEL, fg=TEXT, activebackground=ACCENT, activeforeground='#111',
                                 font=F['base'])
        for z in ZOOMS:
            self.size_menu.add_radiobutton(label=f'{round(z * 100)}%', variable=self.zoom_var, value=z,
                                           command=lambda z=z: self.set_zoom(z))
        bar.add('Size', lambda: self.size_menu.tk_popup(root.winfo_pointerx(), root.winfo_pointery()), key='size',
                gap=px(14))

    def add_memory_bar(self):
        root = self.root
        wrap(tk.Label(root, bg=BG, fg=DIM, font=F['base'], anchor='w', justify='left', text=RULE_OF_THUMB)).pack(
            side='bottom', fill='x', padx=12, pady=(0, 8))
        mem = tk.Frame(root, bg=PANEL, highlightthickness=1, highlightbackground=LINE)
        mem.pack(side='bottom', fill='x', padx=10, pady=(0, 4))
        tk.Label(mem, text='TR-8S MEMORY', bg=PANEL, fg=DIM, font=F['small_bold']).pack(side='left', padx=(8, 6))
        self.mem_bar = tk.Canvas(mem, width=180, height=12, bg=FIELD, highlightthickness=0)
        self.mem_bar.pack(side='left', pady=8)
        button(mem, 'Details…', lambda: details(self)).pack(side='right', padx=6, pady=4)
        button(mem, '?', lambda: rules(self.root), padx=8).pack(side='right', padx=(0, 6), pady=4)
        button(mem, 'Read TR-8S (USB)', lambda: read_device(self, self.root)).pack(side='right', pady=4)
        self.mem_text = Legend(mem, PANEL, TEXT)  # packed after the buttons: it wraps instead of pushing them out
        self.mem_text.pack(side='left', padx=8, fill='x', expand=True)

    def add_panes(self, roots, backups):
        """The library and the kit side by side. Returns the kit's side."""
        panes = tk.PanedWindow(self.root, orient='horizontal', bg=LINE, sashwidth=5, bd=0)
        panes.pack(fill='both', expand=True, padx=(10, 0))
        self.browser = Browser(panes, self, roots, backups)
        kit = ttk.Frame(panes)
        panes.add(self.browser, minsize=240, width=320)
        panes.add(kit, minsize=360)
        return kit

    def add_kit(self, kit):
        ram = ttk.Frame(kit, padding=(8, 0, 10, 0))
        ram.pack(fill='x')
        self.total = ttk.Label(ram)
        self.total.pack(side='right')
        self.add_sd_bar(kit)
        self.add_pattern_bar(kit)
        scroller = self.add_pads(kit)
        Legend(kit, BG, text='Click a pad to select + preview (keys 1–0, -) · double-click / drag a library sample '
                             'to load it into the selected pad · Space = play / stop the pattern, which follows '
                             'your changes · Shuffle = another sample of the same type from the kit, or with Keep to '
                             'kit off, from what Search shows · '
                             'click the colored header for the TR-8S color · '
                             '{orange} = on: Mono, 22.05 kHz (half the memory), Fit (shorten to fit 1 memory block, '
                             'with a smooth fade)'
               ).pack(side='bottom', fill='x', padx=8, pady=(0, 6), before=scroller)  # packed first: never squeezed out

    def add_sd_bar(self, kit):
        sd = self.sd_bar = ButtonBar(kit, BG)
        sd.pack(fill='x', padx=(8, 10), pady=(4, 0))
        sd.add('TR-8S SD card')
        sd.add(widget=ttk.Entry(sd, font=F['base'], textvariable=self.sd_dir, width=36))
        sd.add('…', self.browse, gap=px(2))
        sd.add('Also save WAVs to SAMPLE', self.toggle_wavs, key='wavs', gap=px(12))
        sd.add('Base kit ▾', self.base_menu, gap=px(12))
        sd.light('wavs', self.save_wavs)

    def add_pattern_bar(self, kit):
        pat = self.pat_bar = ButtonBar(kit, BG)
        pat.pack(fill='x', padx=(8, 10), pady=(6, 0))
        pat.add('Play pattern')
        for k, p in enumerate(groove.PATTERNS):
            pat.add(p.name, lambda k=k: self.play_pattern(k), key=k)
        pat.add('−', lambda: self.set_bpm(self.bpm - 1), gap=px(12))
        pat.add(f'{self.bpm} BPM', key='bpm')
        pat.add('+', lambda: self.set_bpm(self.bpm + 1))
        pat.add('Shuffle all', lambda: self.shuffle(range(len(t8k.SLOTS))), gap=px(12))
        pat.add('Keep to kit', self.toggle_keep, key='keep')
        pat.add('← Back', self.back)
        pat.add('Keep this kit…', lambda: keep_kit(self), gap=px(12))
        pat.add('', key='kept', fg=DIM)
        pat.lit = {'keep'} if self.keep_to_kit else set()
        if MAC:
            pat.add(self.output_text(), self.output_menu, key='output', gap=px(12))
        pat.add(self.midi_text(), self.midi_menu, key='midi')

    def add_pads(self, kit):
        """The pads in a scrolling area: as many columns as fit, more rows when narrow, never squeezed."""
        scroller = tk.Frame(kit, bg=BG)
        scroller.pack(fill='both', expand=True, padx=(5, 0), pady=(8, 4))
        self.pad_canvas = tk.Canvas(scroller, bg=BG, highlightthickness=0)
        vbar = ttk.Scrollbar(scroller, command=self.pad_canvas.yview)
        self.pad_canvas.config(yscrollcommand=vbar.set)
        vbar.pack(side='right', fill='y')
        self.pad_canvas.pack(side='left', fill='both', expand=True)
        grid = self.grid = tk.Frame(self.pad_canvas, bg=BG)
        win = self.pad_canvas.create_window(0, 0, window=grid, anchor='nw')
        self.pad_canvas.bind('<Configure>', lambda e: (self.pad_canvas.itemconfig(win, width=e.width), self.reflow()))
        grid.bind('<Configure>', lambda e: self.pad_canvas.config(scrollregion=self.pad_canvas.bbox('all')))
        # each pad is drawn on one canvas: Windows moves and repaints every widget on each resize step, and ten
        # widgets per pad made resizing take ~0.4 s per step (one canvas: ~0.05 s)
        for i in range(len(t8k.SLOTS)):
            cv = tk.Canvas(grid, bg=PANEL, highlightthickness=0, cursor='hand2', height=px(250))
            cv.bind('<Configure>', lambda e, i=i: self.draw_pad(i))
            cv.bind('<Button-1>', lambda e, i=i: self.pad_click(i, e))
            cv.tag_bind('btn', '<Enter>', lambda e, cv=cv: self.pad_hover(cv, True))
            cv.tag_bind('btn', '<Leave>', lambda e, cv=cv: self.pad_hover(cv, False))
            cv.drop_target_register(DND_FILES)
            cv.dnd_bind('<<Drop>>', lambda e, i=i: self.drop(e, i))
            self.pads.append(dict(frame=cv, cv=cv, texts=None, spare=True, drawn=None))
        return scroller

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
        item = next(it for it in self.bar.items if it['key'] == 'size')
        item['text'] = f'Size {round(self.zoom * 100)}% ▾'
        self.bar.drawn = None
        self.bar.lay()

    def key(self, e):
        if not e.char or isinstance(e.widget, (tk.Entry, ttk.Entry)):
            return
        if e.char == ' ':
            self.play_pattern(self.pattern)
        elif e.char in KEYS:
            self.play(KEYS.index(e.char))

    # ---- settings ----

    @staticmethod
    def load_settings():
        try:
            with open(config.SETTINGS, encoding='utf-8') as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def quit(self):
        if self.reading or not self.confirm_discard():
            return
        self.end_audition()
        self.stop_songs()
        try:
            os.makedirs(os.path.dirname(config.SETTINGS), exist_ok=True)
            with open(config.SETTINGS, 'w', encoding='utf-8') as f:
                json.dump(dict(zoom=self.zoom, geometry=self.root.geometry(), sd_dir=self.sd_dir.get(),
                               save_wavs=self.save_wavs, output=preview.out.name, keep_to_kit=self.keep_to_kit,
                               bank=self.bank, roots=self.browser.roots, backups=self.browser.backups,
                               audition_slot=self.audition_slot), f)
        except OSError:
            pass  # settings are a convenience; never block closing
        self.set_midi(None)
        preview.stop()
        self.groove.stop()
        self.root.destroy()

    def refresh(self):
        for i, p in enumerate(self.pads):
            p['texts'], p['spare'] = self.pad_texts(i), self.has_spare(i)
            self.draw_pad(i)
        self.show_total()
        self.pads_changed()
        self.update_groove()
        self.select(self.sel)
        self.show_memory()
        self.dirty = True
        self.show_kept()

    def show_total(self):
        sizes = [s.nbytes() for s in self.slots if s.audio is not None]
        total, ram = sum(sizes), sum(map(lib.cost, sizes))
        self.total['text'] = (f'This kit {total / 2 ** 20:.2f} / 12 MB   ·   '
                              f'RAM {ram / lib.BYTES_PER_SECOND:.1f} s (whole 1.49 s blocks)')
        self.total['foreground'] = WARN if total > KIT_MAX else TEXT

    def show_memory(self):
        """The bar under the pads: what the TR-8S holds, and what this kit adds."""
        used, count, _, kits, add = self.memory()
        cap = lib.DEVICE_SECONDS * lib.BYTES_PER_SECOND
        over = used > cap or count > lib.DEVICE_SAMPLES or kits > lib.DEVICE_KITS
        w = self.mem_bar.winfo_reqwidth()
        self.mem_bar.delete('all')
        self.mem_bar.create_rectangle(0, 0, w * min(1, (used - add) / cap), 12, fill=DIM, width=0)
        self.mem_bar.create_rectangle(w * min(1, (used - add) / cap), 0, w * min(1, used / cap), 12,
                                      fill=WARN if over else ACCENT, width=0)
        read = (time.strftime('read %d %b %H:%M', time.localtime(self.mem.read_at)) if self.mem.state else
                'not read yet: connect it by USB and press Read TR-8S')
        self.mem_text.show(fg=WARN if over else TEXT,
                           text=f'{used / lib.BYTES_PER_SECOND:.1f} / {lib.DEVICE_SECONDS:.0f} s   ·   {count} / '
                                  f'{lib.DEVICE_SAMPLES} samples   ·   {kits} / {lib.DEVICE_KITS} kits   ·   '
                                  f'this kit adds {add / lib.BYTES_PER_SECOND:.1f} s ({{orange-text}})   ·   {read}')

    def memory(self, extra=None):
        """TR-8S totals if this kit were exported now: (bytes, samples, type Counter, kits, bytes this kit adds)."""
        if extra is None:
            extra = self.entries()
        before = self.mem.usage()[0]
        used, count, types, kits = self.mem.usage(extra)
        return used, count, types, kits, used - before

    def entries(self):
        """What importing this kit adds to the TR-8S: only pads with your samples; built-in sounds use no memory."""
        return [s.entry() for s in self.slots if s.audio is not None]


def check():
    """For the packaged app's build (mac/package.py): fails if a part that is only loaded when needed is missing."""
    import rtmidi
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
