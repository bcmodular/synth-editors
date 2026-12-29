"""TR-8S Kit Loader: build and edit Roland TR-8S .t8k kits from WAV/AIFF/FLAC samples.
Source sample files are only ever read; all processing is applied on export."""
import base64
import ctypes
import io
import json
import os
import random
import sys
import time
import tkinter as tk
import zipfile
from tkinter import filedialog, messagebox, ttk

import numpy as np
import soundfile as sf
from PIL import Image, ImageTk
from scipy import signal
from tkinterdnd2 import DND_FILES, TkinterDnD

import config
import device
import groove
import library as lib
import output
import preview
import sounds
import t8k
from browser import Browser
from config import APP, ASSETS, MAC, NEED_KIT_PARAMS, PROJ_EXT, VERSION, take_over_settings
from device import on_device, pick_slot, read_device, save_kit_params
from dsp import RATE, folder_hits, is_audio, load_audio, resample, safe
from editor import Editor
from look import (ACCENT, BG, DIM, F, FIELD, HEX, HOVER, LINE, PANEL, RAISED, TEXT, TOOLBAR, WARN, WAVE_BG, ZOOMS, px,
                  theme)
from memory import details, unused_tones
from rules import RULE_OF_THUMB, rules
from slot import KIT_MAX, PARAM_DEFAULTS, SLOT_KEYS, SLOT_MAX, Slot
from waves import paint_waves, smooth
from widgets import bind_touchpad, button, ButtonBar, Knob, Legend, wrap

KEYS = '1234567890-'  # keyboard shortcuts that play pads BD..RC

PAD_W, PAD_WAVE_H = px(210), px(60)  # pad width / waveform height at 100 %

# our sample types -> the TR-8S's own sample categories (its browser groups user samples by these)
TR8S_CATEGORY = {k: t8k.CATEGORIES.index(v) for k, v in dict(
    Kick='BD', Snare='SD', Tom='TOM', Rim='RS', Clap='HC', Cymbal='CC/RC', Ride='CC/RC', Perc='PERC1', FX='FX/HIT', Synth='SYNTH1',
    Stab='CHORD', **{'Closed hat': 'CH/OH', 'Open hat': 'CH/OH'}).items()}


class App:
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
        self.sounds, self.rendered = {}, None  # pad audio for the patterns; what the loop now playing was made from
        self.zoom = cfg.get('zoom', 1.0) if cfg.get('zoom') in ZOOMS else 1.0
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
        root.geometry(cfg.get('geometry', '1560x900'))
        root.minsize(640, 480)
        root.protocol('WM_DELETE_WINDOW', self.quit)
        if MAC:  # Cmd-Q and the menu's Quit: by default Tk exits at once, without asking or saving the settings
            root.createcommand('::tk::mac::Quit', self.quit)
        theme(root, self.zoom)

        # main actions in their own darker box, apart from the library's buttons; wraps when narrow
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

        panes = tk.PanedWindow(root, orient='horizontal', bg=LINE, sashwidth=5, bd=0)
        panes.pack(fill='both', expand=True, padx=(10, 0))
        self.browser = Browser(panes, self, cfg.get('roots', []))
        kit = ttk.Frame(panes)
        panes.add(self.browser, minsize=240, width=320)
        panes.add(kit, minsize=360)

        ram = ttk.Frame(kit, padding=(8, 0, 10, 0))
        ram.pack(fill='x')
        self.total = ttk.Label(ram)
        self.total.pack(side='right')

        sd = self.sd_bar = ButtonBar(kit, BG)
        sd.pack(fill='x', padx=(8, 10), pady=(4, 0))
        sd.add('TR-8S SD card')
        sd.add(widget=ttk.Entry(sd, font=F['base'], textvariable=self.sd_dir, width=36))
        sd.add('…', self.browse, gap=px(2))
        sd.add('Also save WAVs to SAMPLE', self.toggle_wavs, key='wavs', gap=px(12))
        sd.add('Base kit ▾', self.base_menu, gap=px(12))
        sd.light('wavs', self.save_wavs)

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
        pat.lit = {'keep'} if self.keep_to_kit else set()
        if MAC:
            pat.add(self.output_text(), self.output_menu, key='output', gap=px(12))

        # pads live in a scrolling area: as many columns as fit, more rows when narrow, never squeezed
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
        root.bind_all('<MouseWheel>', self.wheel, add='+')
        self.touch = 0  # trackpad pixels not yet scrolled
        bind_touchpad(root.bind_all, self.touchpad)
        self.cols = 0
        self.pads = []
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
        root.drop_target_register(DND_FILES)
        root.dnd_bind('<<Drop>>', lambda e: self.drop(e, None))
        root.bind_all('<Key>', self.key)
        Legend(kit, BG, text='Click a pad to select + preview (keys 1–0, -) · double-click / drag a library sample '
                             'to load it into the selected pad · Space = play / stop the pattern, which follows '
                             'your changes · Shuffle = another sample of the same type from the kit, or with Keep to '
                             'kit off, from what Search shows · '
                             'click the colored header for the TR-8S color · '
                             '{orange} = on: Mono, 22.05 kHz (half the memory), Fit (shorten to fit 1 memory block, '
                             'with a smooth fade)'
               ).pack(side='bottom', fill='x', padx=8, pady=(0, 6), before=scroller)  # packed first: never squeezed out
        self.sel = 0
        self.light_size()
        self.refresh()
        self.dirty = False

    # ---- layout ----

    def reflow(self):
        """As many pad columns as fit the width (more rows when narrow)."""
        cols = max(1, min(11, self.pad_canvas.winfo_width() // round(PAD_W * self.zoom)))
        if cols == self.cols:
            return
        for c in range(max(cols, self.cols)):
            self.grid.columnconfigure(c, weight=1 if c < cols else 0, uniform='pad' if c < cols else '')
        self.cols = cols
        for i, p in enumerate(self.pads):
            p['frame'].grid(row=i // cols, column=i % cols, sticky='nsew', padx=3, pady=3)

    def over_pads(self, e):
        """Is the pointer over the pads? (knobs, lists and other windows keep their own scrolling)"""
        w = self.root.winfo_containing(e.x_root, e.y_root)
        while w is not None and w is not self.pad_canvas:
            if isinstance(w, (Knob, ttk.Treeview, tk.Toplevel)):
                return False
            w = w.master
        return w is self.pad_canvas

    def wheel(self, e):
        if self.over_pads(e):
            self.pad_canvas.yview_scroll(-1 if e.delta > 0 else 1, 'units')

    def touchpad(self, e, dy):
        """Trackpad: the pads follow the fingers, one step per 'unit' of movement."""
        if self.over_pads(e):
            unit = max(1, self.pad_canvas.winfo_height() // 10)  # what Tk scrolls per unit
            self.touch += dy
            steps = int(self.touch / unit)
            self.touch -= steps * unit
            if steps:
                self.pad_canvas.yview_scroll(-steps, 'units')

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

    def select(self, i):
        self.sel = i
        for k, p in enumerate(self.pads):
            p['cv'].itemconfig('sel', outline=ACCENT if k == i else LINE, width=px(2) if k == i else 1)

    def key(self, e):
        if not e.char or isinstance(e.widget, (tk.Entry, ttk.Entry)):
            return
        if e.char == ' ':
            self.play_pattern(self.pattern)
        elif e.char in KEYS:
            self.play(KEYS.index(e.char))

    # ---- patterns: hear the kit in context ----

    def play_pattern(self, k):
        """Start pattern k at its own tempo (the same one again keeps the tempo set by hand), or stop it if it is
        the one playing."""
        if self.groove.playing and k == self.pattern:
            self.groove.stop()
        else:
            if k != self.pattern:
                self.pattern, self.bpm = k, groove.PATTERNS[k].bpm
            if not self.groove.playing and not self.start_groove():
                return
            self.update_groove()
        self.light_pattern()

    def start_groove(self):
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
        self.pat_bar.lit = ({self.pattern} if self.groove.playing else set()) | ({'keep'} if self.keep_to_kit else set())
        self.pat_bar.drawn = None
        self.pat_bar.lay()

    # ---- the sound output: only this app's sound moves, the Mac's own setting stays as it is ----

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

    def update_groove(self, starting=False):
        """Bring the playing loop up to date with the pads, the pattern and the tempo. Pads are processed again only
        when their audio settings changed."""
        if not self.groove.playing and not starting:
            return
        old, self.sounds = self.sounds, {}
        for pad, s in zip(t8k.SLOTS, self.slots):
            if s.audio is None:
                continue
            made = old.get(pad)
            if not made or made[0] is not s.audio or made[1] != s.params():
                x, rate = s.render()
                a = resample(x.astype('float32') / 32768, rate)
                made = s.audio, s.params(), a if a.shape[1] == 2 else a.repeat(2, axis=1)
            self.sounds[pad] = made
        key = self.pattern, self.bpm, [id(made[2]) for made in self.sounds.values()], list(self.sounds)
        if key != self.rendered:
            self.rendered = key
            self.groove.set(*groove.render(groove.PATTERNS[self.pattern], {p: m[2] for p, m in self.sounds.items()},
                                           self.bpm))

    # ---- settings ----

    @staticmethod
    def load_settings():
        try:
            with open(config.SETTINGS, encoding='utf-8') as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def quit(self):
        if not self.confirm_discard():
            return
        try:
            os.makedirs(os.path.dirname(config.SETTINGS), exist_ok=True)
            with open(config.SETTINGS, 'w', encoding='utf-8') as f:
                json.dump(dict(zoom=self.zoom, geometry=self.root.geometry(), sd_dir=self.sd_dir.get(),
                               save_wavs=self.save_wavs, output=preview.out.name, keep_to_kit=self.keep_to_kit,
                               roots=self.browser.roots), f)
        except OSError:
            pass  # settings are a convenience; never block closing
        preview.stop()
        self.groove.stop()
        self.root.destroy()

    def browse(self):
        d = filedialog.askdirectory(title='Select the TR-8S SD card (or a folder holding a copy of it)')
        if not d:
            return
        root = lib.sd_root(d)
        if not root:
            root = os.path.join(os.path.normpath(d), 'ROLAND', 'TR-8S')
            if not messagebox.askyesno(APP, f'No ROLAND/TR-8S folder in {d}.\nCards formatted by the TR-8S have one. '
                                            f'Create {root} here (e.g. for a copy of the card on your computer)?'):
                return
            os.makedirs(root, exist_ok=True)
        self.sd_dir.set(root)

    def toggle_wavs(self):
        self.save_wavs = not self.save_wavs
        self.sd_bar.light('wavs', self.save_wavs)

    # ---- pads ----

    SHORT = {'22.05 kHz': '22k', 'Shuffle': '↻'}  # for narrow pads
    PAD_BUTTONS = [[('play', '▶'), ('shuffle', 'Shuffle'), ('edit', 'Edit')], [('mono', 'Mono'), ('lo', '22.05 kHz'), ('fit', 'Fit')]]

    def draw_pad(self, i):
        """Draw pad i on its canvas: header, waveform, texts, buttons. Only when something it shows changed."""
        s, p = self.slots[i], self.pads[i]
        cv, w = p['cv'], p['cv'].winfo_width()
        if w < 20 or p['texts'] is None:
            return
        color = HEX[self.meta['colors'][i]]
        key = (w, self.zoom, color, id(s.audio), tuple(s.params().items()), p['texts'], p['spare'])
        if p['drawn'] == key:
            return
        p['drawn'] = key
        name, info, info_fg, dev, dev_fg = p['texts']
        g, line, bold = px(6), F['base'].metrics('linespace'), F['bold'].metrics('linespace')
        cv.delete('all')
        hh = bold + px(6)
        cv.create_rectangle(0, 0, w, hh, fill=color, width=0, tags='head')
        cv.create_text(g, hh / 2, anchor='w', text=f'{KEYS[i]}   {t8k.SLOTS[i]}   ·   {t8k.COLORS[self.meta["colors"][i]]}',
                       fill='#111', font=F['bold'], tags='head')
        cv.create_text(w - g, hh / 2, anchor='e', text='✕', fill='#111', font=F['bold'], tags='b:clear')
        y, wh = hh + g, round(PAD_WAVE_H * self.zoom)
        layers = [(None if s.audio is None else s.process(), 0, w - 2 * g, color)]  # what goes to the TR-8S
        smooth(cv, w - 2 * g, wh, lambda d: paint_waves(d, w - 2 * g, wh, layers), bg=WAVE_BG, x=g, y=y, key='wave')
        y += wh + px(4)
        cv.create_text(g, y, anchor='nw', text=name, fill=TEXT, font=F['bold'])
        y += bold
        t = cv.create_text(g, y, anchor='nw', text=info, fill=info_fg, font=F['base'], width=w - 2 * g)
        y = max(y + 2 * line, cv.bbox(t)[3])  # wrapped text pushes the buttons down instead of running under them
        if dev:
            t = cv.create_text(g, y, anchor='nw', text=dev, fill=dev_fg, font=F['base'], width=w - 2 * g)
            y = cv.bbox(t)[3]
        y += g
        bh = line + px(6)
        for row in self.PAD_BUTTONS:
            bw = (w - 2 * g - px(2) * (len(row) - 1)) / len(row)
            for k, (b, text) in enumerate(row):
                x0 = g + k * (bw + px(2))
                lit = b in ('mono', 'lo', 'fit') and getattr(s, b)
                dead = b == 'shuffle' and not p['spare']  # nothing left in the kit: grey, a click is one on the pad
                cv.create_rectangle(x0, y, x0 + bw, y + bh, width=0, fill=ACCENT if lit else RAISED,
                                    tags=() if dead else (f'b:{b}', 'btn', 'face', 'lit' if lit else 'off'))
                if F['base'].measure(text) > bw - px(6):
                    text = self.SHORT.get(text, text)
                cv.create_text(x0 + bw / 2, y + bh / 2, text=text, font=F['base'],
                               fill='#111' if lit else '#747474' if dead else TEXT, tags=() if dead else (f'b:{b}', 'btn'))
            y += bh + px(2)
        h = round(y + g)
        sel = i == self.sel
        cv.create_rectangle(0, 0, w - 1, h - 1, outline=ACCENT if sel else LINE, width=px(2) if sel else 1, tags='sel')
        if int(cv.cget('height')) != h:
            cv.config(height=h)

    def pad_click(self, i, e):
        """A click on pad i: its buttons, the header (TR-8S color), the ✕, or anywhere else = select and play."""
        tags = e.widget.gettags('current')
        act = next((t[2:] for t in tags if t.startswith('b:')), None)
        if act == 'clear':
            self.clear(i)
        elif act == 'play':
            self.play(i)
        elif act == 'edit':
            self.edit(i)
        elif act == 'shuffle':
            self.shuffle([i])
        elif act:
            self.toggle(i, act)
        elif 'head' in tags:
            self.pick_color(i, e)
        else:
            self.select(i)
            self.play(i)

    @staticmethod
    def pad_hover(cv, on):
        b = next((t for t in cv.gettags('current') if t.startswith('b:')), None)
        for item in cv.find_withtag(b) if b else ():
            if 'face' in cv.gettags(item) and 'off' in cv.gettags(item):
                cv.itemconfig(item, fill=HOVER if on else RAISED)

    def refresh(self):
        total = ram = 0
        for i, (s, p) in enumerate(zip(self.slots, self.pads)):
            if s.audio is not None:
                b = s.nbytes()
                total += b
                ram += lib.cost(b)
                ch = 'M' if s.mono or s.audio.shape[1] == 1 else 'ST'
                blocks = lib.cost(b) // lib.BLOCK_BYTES
                p['texts'] = (s.name.upper(), f'{s.type} · {s.length() / RATE:.2f}s · {ch}\n{b // 1024} KB · {blocks} '
                              f'block{"s" if blocks > 1 else ""} ({lib.cost(b) / lib.BYTES_PER_SECOND:.1f} s)',
                              WARN if b > SLOT_MAX else DIM, *self.device_text(s, short=True))
            else:
                p['texts'] = (s.name or '— empty —',
                              f'On the TR-8S (US {s.rom - t8k.USER_TONE + 1}): no new memory\nNo preview · send by USB'
                              if s.rom is not None and s.rom >= t8k.USER_TONE else
                              'Built-in sound · no memory\n' if s.rom is not None else
                              f'Plays built-in {t8k.DEFAULT_ROM[i][1]}\nDrop a sample to replace', DIM, '', DIM)
            p['spare'] = self.has_spare(i)
            self.draw_pad(i)
        self.total['text'] = (f'This kit {total / 2 ** 20:.2f} / 12 MB   ·   '
                              f'RAM {ram / lib.BYTES_PER_SECOND:.1f} s (whole 1.49 s blocks)')
        self.total['foreground'] = WARN if total > KIT_MAX else TEXT
        self.update_groove()
        self.select(self.sel)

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
        self.dirty = True

    def device_status(self, s):
        """(versions of this pad's library file on the TR-8S, the version matching the pad's settings or None)."""
        versions = self.uploads.on_device(s.src, self.mem.state)
        return versions, next((v for v in versions if dict(PARAM_DEFAULTS, **v['params']) == s.params()), None)

    def device_text(self, s, short=False):
        versions, match = self.device_status(s)
        if match:
            us = match['id'] - t8k.USER_TONE + 1
            return (f'✓ on TR-8S (US {us}): no new memory' if short else
                    f'✓ On the TR-8S as US {us} with exactly these settings: sending re-uses it, no new memory.'), ACCENT
        if versions:
            us = versions[-1]['id'] - t8k.USER_TONE + 1
            return (f'⚠ changed: would store a 2nd copy' if short else
                    f'⚠ This sample is on the TR-8S (US {us}) with other settings: sending it like this stores a '
                    'near-duplicate.'), WARN
        return '', DIM

    def use_device_settings(self, s):
        """Give the pad the settings its library file has on the TR-8S, so sending re-uses that copy."""
        versions = self.device_status(s)[0]
        if versions:
            for k, v in dict(PARAM_DEFAULTS, **versions[-1]['params']).items():
                setattr(s, k, v)

    def kit_params(self):
        """Kit parameters for a kit file: the opened kit's own, else the copy taken from the user's TR-8S."""
        return self.meta.get('kit') or self.base_params()

    @staticmethod
    def base_params():
        """The base kit's settings, or None if there is none yet."""
        try:
            with open(config.KIT_PARAMS, 'rb') as f:
                data = f.read()
        except OSError:
            return None
        return data if len(data) == t8k.KIT_SIZE else None

    # ---- base kit: the settings (outputs, effects, tune...) that new kit files start from ----

    def base_menu(self):
        params = self.base_params()
        name = params[:16].decode('ascii', 'replace').strip(' \0') or 'unnamed kit' if params else 'none yet'
        menu = tk.Menu(self.root, tearoff=0, font=F['base'])
        menu.add_command(label=f'New kit files start from: {name}', state='disabled')
        menu.add_separator()
        menu.add_command(label='Use the opened kit', command=lambda: self.set_base(self.meta['kit']),
                         state='normal' if self.meta.get('kit') else 'disabled')
        menu.add_command(label='Choose a .t8k file…', command=self.base_from_file)
        menu.add_command(label='Choose a kit on the TR-8S (USB)…', command=self.base_from_device)
        menu.tk_popup(self.root.winfo_pointerx(), self.root.winfo_pointery())

    def set_base(self, params):
        try:
            save_kit_params(params)
        except (OSError, ValueError) as ex:
            return messagebox.showerror(APP, f'Could not save the base kit:\n{ex}')
        name = params[:16].decode('ascii', 'replace').strip(' \0')
        messagebox.showinfo(APP, f'New kit files now start from the settings of "{name}": outputs, effects, tune, '
                                 'decay… Pad colors come from this window.\n\nThis is for .t8k files. Send to TR-8S '
                                 '(USB) still gives a new kit the settings of the slot it goes into.')

    def base_from_file(self):
        p = filedialog.askopenfilename(title='Use the settings of this kit', initialdir=config.KITS_DIR,
                                       filetypes=[('TR-8S kit', '*.t8k')])
        if not p:
            return
        try:
            params = t8k.read(p)[2]['kit']
        except Exception as ex:  # any damaged file
            return messagebox.showerror(APP, f'Could not open {os.path.basename(p)}:\n{ex}')
        self.set_base(params)

    def base_from_device(self):
        """Copy the settings of a kit on the TR-8S. Only reads."""
        state = read_device(self, self.root)
        if not state:
            return
        slot = device.pick_kit(self.root, state, 'Base kit', 'Which kit should new kit files take their settings from? '
                        'Nothing on the TR-8S changes.', 'Use', 0)
        if slot is None:
            return
        got = []
        if on_device(self, self.root, lambda dev: got.append(dev.get_data('kit', slot)), 'Reading the kit'):
            self.set_base(got[0])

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

    def pick_color(self, i, e):
        top = tk.Toplevel(self.root, bg=LINE, padx=4, pady=4)
        top.overrideredirect(True)
        top.geometry(f'+{e.x_root}+{e.y_root}')
        label = tk.Label(top, bg=LINE, fg=TEXT, font=F['base'], text=t8k.COLORS[self.meta['colors'][i]])
        label.grid(row=2, column=0, columnspan=6, sticky='w')
        for k, (cname, hx) in enumerate(zip(t8k.COLORS, HEX)):
            sw = tk.Label(top, bg=hx, width=3, cursor='hand2', bd=2,
                          relief='solid' if k == self.meta['colors'][i] else 'flat')
            sw.grid(row=k // 6, column=k % 6, padx=1, pady=1)
            sw.bind('<Enter>', lambda _, c=cname: label.config(text=c))
            sw.bind('<Button-1>', lambda _, k=k: (self.meta['colors'].__setitem__(i, k), top.destroy(), self.refresh()))
        top.bind('<FocusOut>', lambda _: top.destroy())
        top.bind('<Escape>', lambda _: top.destroy())
        top.focus_force()

    def assign(self, paths, start=None):
        if not paths:
            return messagebox.showinfo(APP, 'No WAV, AIFF or FLAC files found.')
        free = range(start, 11) if start is not None else \
            [i for i, s in enumerate(self.slots) if s.audio is None and s.rom is None]
        errors = [f'{len(paths) - len(free)} file(s) skipped: no free pads'] if len(paths) > len(free) else []
        known = []
        self.remember()
        for i, p in zip(free, paths):
            if p.startswith(Browser.TR8S):  # a sample on the TR-8S: the pad plays it as it is (USB only)
                t = next(t for t in self.mem.state['tones'] if t['id'] == int(p[len(Browser.TR8S):]))
                self.slots[i].clear()
                self.slots[i].name, self.slots[i].rom = t['name'], t['id']
                continue
            try:
                self.slots[i].set(os.path.splitext(os.path.basename(p))[0], load_audio(p), src=os.path.abspath(p))
                self.use_device_settings(self.slots[i])  # already on the TR-8S: same settings, so it is re-used
                versions = self.device_status(self.slots[i])[0]
                if versions:
                    known.append(f'  {t8k.SLOTS[i]}: {os.path.basename(p)} (US {versions[-1]["id"] - t8k.USER_TONE + 1})')
            except Exception as ex:
                errors.append(f'{os.path.basename(p)}: {ex}')
        self.refresh()
        if errors:
            messagebox.showwarning(APP, '\n'.join(errors))
        if known:
            messagebox.showinfo(APP, 'Already on the TR-8S:\n' + '\n'.join(known) + '\n\nThese pads got the same '
                                     'settings as their TR-8S copy, so sending re-uses them and costs no memory.\n\n'
                                     'Changing anything on them (start / end marker, fades, filters, Volume, '
                                     'Normalize, Mono, 22.05 kHz, Fit) makes a different sample: the TR-8S would store it '
                                     'again as a near-duplicate and use more memory. Pads show ⚠ when that happens.')

    def drop(self, e, i):
        paths = []
        for p in self.root.tk.splitlist(e.data):
            paths += sorted(os.path.join(p, f) for f in os.listdir(p)) if os.path.isdir(p) else [p]
        self.assign([p for p in paths if is_audio(p)], i)
        return e.action

    def play(self, i):
        if self.slots[i].audio is not None:
            preview.play(*self.slots[i].render())
            self.show_output()

    def edit(self, i):
        if self.slots[i].audio is not None:
            Editor(self, i)

    def toggle(self, i, key):
        s = self.slots[i]
        if s.audio is not None:
            setattr(s, key, not getattr(s, key))
            self.refresh()

    def clear(self, i):
        self.remember()
        self.slots[i].clear()
        self.refresh()

    # ---- kit files ----

    def confirm_discard(self):
        """True when it is fine to replace the current kit (offers to save the project first)."""
        if not self.dirty or not any(s.audio is not None or s.rom is not None for s in self.slots):
            return True
        answer = messagebox.askyesnocancel(APP, 'Save the current kit as a project first?')
        return answer is False or (answer is True and self.save_project())

    def new(self):
        if not self.confirm_discard():
            return
        for s in self.slots:
            s.clear()
        self.meta = {'colors': list(t8k.DEFAULT_COLORS)}
        self.history.clear()
        self.kit = None
        self.name.set('NEW KIT')
        self.refresh()
        self.dirty = False

    def load_folder(self):
        d = filedialog.askdirectory(title='Load samples from folder')
        if d:
            free = [i for i, s in enumerate(self.slots) if s.audio is None and s.rom is None]
            pads = sounds.place([os.path.join(d, f) for f in sorted(os.listdir(d)) if is_audio(f)], free, True)
            if not pads:
                return messagebox.showinfo(APP, 'No WAV, AIFF or FLAC files found.' if free else 'No free pads.')
            self.remember()
            if len(free) == len(self.slots):
                self.kit = folder_hits(d)
            errors = [e for i, p in sorted(pads.items()) if (e := self.put(self.slots[i], p))]
            self.refresh()
            if errors:
                messagebox.showwarning(APP, '\n'.join(errors))

    # ---- trying kits: kit folders, Shuffle, Back ----

    def put(self, slot, path):
        """Load a sample into a slot. Returns what went wrong, or None (then the slot is as it was)."""
        try:
            audio = load_audio(path)
        except Exception as ex:  # any damaged or missing file
            return f'{os.path.basename(path)}: {ex}'
        slot.set(os.path.splitext(os.path.basename(path))[0], audio, src=os.path.abspath(path))
        self.use_device_settings(slot)  # already on the TR-8S: same settings, so it is re-used

    def remember(self, was=None):
        """Keep the pads as they are now (or were), for Back. Pad audio is never modified, so copies share it."""
        self.history.append(was or ([dict(s.__dict__) for s in self.slots], self.name.get(), self.kit_name, self.kit))
        del self.history[:-100]

    def back(self):
        if self.history:
            pads, name, self.kit_name, self.kit = self.history.pop()
            for s, was in zip(self.slots, pads):
                s.__dict__.update(was)
            self.name.set(name)
            self.refresh()

    def load_kit(self, kit):
        """Put a kit folder's sounds on the pads that suit them, in place of what is there. Back returns to that."""
        new, errors = [Slot() for _ in t8k.SLOTS], []
        for i, p in sounds.place(kit.files).items():
            errors += filter(None, [self.put(new[i], p)])
        if all(s.audio is None for s in new):
            return messagebox.showerror(APP, f'Could not load the kit "{kit.name}". Is its drive connected?\n\n' +
                                        '\n'.join(errors[:3]))
        if [(s.src, s.rom, s.params()) for s in new] == [(s.src, s.rom, s.params()) for s in self.slots]:
            return  # a double-click: its first click loaded it
        self.remember()
        self.kit = kit.files
        for s, n in zip(self.slots, new):
            s.__dict__.update(n.__dict__)
        if self.name.get() in ('NEW KIT', self.kit_name):  # never over a name the user typed
            self.kit_name = safe(kit.name).upper()[:16].strip()
            self.name.set(self.kit_name)
        self.refresh()
        if errors:
            messagebox.showwarning(APP, '\n'.join(errors))

    def shuffle(self, pads):
        """Give these pads another sample of the same type: from the kit they came from, or with Keep to kit off, from
        what Search shows in the library. An empty pad gets its own type; with several pads, ones that play a sound of
        the TR-8S are left alone. Several pads change at random; one pad steps through what there is."""
        pads, none = list(pads), []
        was = [dict(s.__dict__) for s in self.slots], self.name.get(), self.kit_name, self.kit
        changed = False
        for i in pads:
            if len(pads) > 1 and self.slots[i].rom is not None:
                continue
            new, kind = self.another(i, step=len(pads) == 1)
            if new:
                changed = True
                self.slots[i].__dict__.update(new.__dict__)  # at once: the next pad must not take the same sample
            else:
                none.append(kind)
        if changed:
            self.remember(was)
            self.refresh()
            if len(pads) == 1:
                self.select(pads[0])
                if not self.groove.playing:
                    self.play(pads[0])
        elif none:
            self.none_left(', '.join(dict.fromkeys(none)).lower())

    def none_left(self, kinds):
        q = self.browser.q.get().strip()
        if self.keep_to_kit and self.kit:
            text = f'This kit has no other {kinds} to swap in.\n\nTurn off "Keep to kit" to shuffle from the library.'
        elif not self.browser.lib.items:
            text = 'Shuffle needs a kit folder or a library: add a sample folder first (+ Folder).'
        else:
            text = f'No other {kinds} sample could be loaded from the library' + (f' with "{q}" in Search.' if q else '.')
        messagebox.showinfo(APP, text)

    def another(self, i, step):
        """(a slot with another sample for pad i, or None; its type). Keeps the pad's Mono, 22.05 kHz and Fit."""
        s, pad = self.slots[i], t8k.SLOTS[i]
        kind = s.type if s.audio is not None else sounds.PAD_TYPES[pad]
        near = self.near(i)
        if near is None:
            kind = kind if kind != 'Other' else sounds.PAD_TYPES[pad]
            pool = self.browser.pool().get(kind, [])
            near = self.same_height(i, [p for p in random.sample(pool, min(60, len(pool)))
                                        if os.path.abspath(p) not in {x.src for x in self.slots}])
        elif step:  # on from the one it has, so that every one comes by
            near.sort(key=lambda p: (p <= (s.src or ''), p))
        else:
            random.shuffle(near)
        for p in near[:5]:  # a file may be gone or damaged
            new = Slot()
            if not self.put(new, p):
                if not self.device_status(new)[0]:
                    new.mono, new.lo, new.fit = s.mono, s.lo, s.fit
                return new, kind
        return None, kind

    def has_spare(self, i):
        """Can Shuffle offer this pad anything? Only a kit folder runs out."""
        return not (self.keep_to_kit and self.kit) or bool(self.near(i))

    def near(self, i):
        """The kit's samples of this type that are not on a pad yet, or if there are none, of a similar type. Without a
        kit: those next to the pad's own sample. None: take them from the library."""
        if not self.keep_to_kit:
            return None
        files, src = self.kit, self.slots[i].src
        if not files and src and os.path.isdir(os.path.dirname(src)):
            files = folder_hits(os.path.dirname(src))
        used = {s.src for s in self.slots}
        spare = {}
        for p in files or []:
            if os.path.abspath(p) not in used:
                spare.setdefault(lib.categorize(p), []).append(p)
        s, pad = self.slots[i], t8k.SLOTS[i]
        kind = s.type if s.audio is not None else sounds.PAD_TYPES[pad]
        near = [p for k in dict.fromkeys((kind, sounds.PAD_TYPES[pad])) for p in self.same_height(i, spare.get(k, []))]
        near = near or [p for k in sounds.SIMILAR.get(pad, ()) for p in spare.get(k, [])]
        return near if near or self.kit else None

    def same_height(self, i, paths):
        """Low toms stay low: those named as this pad's height, or else those whose name does not say."""
        s, pad = self.slots[i], t8k.SLOTS[i]
        want = s.src and sounds.height(s.src) or pad
        height = {p: sounds.height(p) if lib.categorize(p) == 'Tom' else want for p in paths}
        return [p for p in paths if height[p] == want] or [p for p in paths if height[p] is None]

    def toggle_keep(self):
        self.keep_to_kit = not self.keep_to_kit
        for i, p in enumerate(self.pads):
            p['spare'] = self.has_spare(i)
            self.draw_pad(i)
        self.light_pattern()

    def open(self, p=None):
        if not self.confirm_discard():
            return
        p = p or filedialog.askopenfilename(initialdir=config.KITS_DIR, filetypes=[
            ('Projects and kits', f'*{PROJ_EXT} *.t8k'), ('Kit Loader project', f'*{PROJ_EXT}'), ('TR-8S kit', '*.t8k')])
        if not p:
            return
        try:
            self.open_project(p) if p.lower().endswith(PROJ_EXT) else self.open_kit(p)
            self.history.clear()
            self.kit = None
            self.to_library(os.path.splitext(os.path.basename(p))[0])
        except Exception as ex:
            messagebox.showerror(APP, f'Could not open {os.path.basename(p)}:\n{ex}')
        self.refresh()
        self.dirty = False

    def open_kit(self, p):
        name, slots, meta = t8k.read(p)
        self.meta = meta
        self.name.set(name)
        for s, (sname, x, rate) in zip(self.slots, slots):
            if rate is None:
                s.clear()
                s.name, s.rom = sname, x
            else:
                s.set(sname, resample(x.astype('float32') / 32768, rate), lo=rate < RATE)

    def to_library(self, kit):
        """Save the opened kit's samples that have no file of their own as WAVs in Kit samples\\<kit>, and add that
        folder to the library, so they can be used in other kits. Pads then point at those files."""
        pads = [(i, s) for i, s in enumerate(self.slots) if s.audio is not None and not (s.src and os.path.exists(s.src))]
        if not pads:
            return
        d = os.path.join(config.KIT_SAMPLES, safe(kit))
        os.makedirs(d, exist_ok=True)
        for i, s in pads:
            s.src = os.path.join(d, f'{i + 1:02d} {t8k.SLOTS[i]} {safe(s.name)}.wav')
            sf.write(s.src, s.audio, RATE, subtype='FLOAT')  # float: exactly the pad's audio, nothing lost
        if os.path.normpath(d) in self.browser.roots:
            self.browser.rescan()
        else:
            self.browser.add_roots([d])

    # A project is a zip: project.json (settings, every pad parameter) + the untouched source audio as .npy,
    # so it reopens exactly as left even if the original sample files move or were never files (opened kits).

    def save_project(self):
        os.makedirs(config.KITS_DIR, exist_ok=True)
        p = filedialog.asksaveasfilename(title='Save project', defaultextension=PROJ_EXT, initialdir=config.KITS_DIR,
                                         filetypes=[('Kit Loader project', f'*{PROJ_EXT}')],
                                         initialfile=f'{safe(self.name.get())}{PROJ_EXT}')
        if not p:
            return False
        b64 = lambda b: base64.b64encode(b).decode() if b else None
        doc = dict(version=2, name=self.name.get(), colors=self.meta['colors'],
                   kit=b64(self.meta.get('kit')), devid=b64(self.meta.get('devid')), base=self.meta.get('base'),
                   slots=[{k: getattr(s, k) for k in SLOT_KEYS} for s in self.slots])
        tmp = p + '.tmp'  # write aside, then swap, so a failed save never destroys the previous project
        try:
            with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
                z.writestr('project.json', json.dumps(doc))
                for i, s in enumerate(self.slots):
                    if s.audio is not None:
                        buf = io.BytesIO()
                        np.save(buf, s.audio)
                        z.writestr(f'pad{i}.npy', buf.getvalue())
            os.replace(tmp, p)
        except OSError as ex:
            messagebox.showerror(APP, f'Could not save project:\n{ex}')
            return False
        self.dirty = False
        return True

    def open_project(self, p):
        with zipfile.ZipFile(p) as z:
            doc = json.loads(z.read('project.json'))
            audio = {i: np.load(io.BytesIO(z.read(f'pad{i}.npy')), allow_pickle=False)
                     for i in range(11) if f'pad{i}.npy' in z.namelist()}
        unb64 = lambda s: base64.b64decode(s) if s else None
        self.meta = {k: v for k, v in dict(colors=doc['colors'], kit=unb64(doc.get('kit')),
                                          devid=unb64(doc.get('devid')), base=doc.get('base')).items() if v is not None}
        self.name.set(doc['name'])
        for i, (s, d) in enumerate(zip(self.slots, doc['slots'])):
            s.clear()
            s.audio = audio.get(i)
            for k in SLOT_KEYS:
                if k in d:
                    setattr(s, k, d[k])
            s.fit = s.fit or d.get('cut', False)  # projects from before Fit had a tail Cut toggle

    def build(self, usb=False):
        """Checks TR-8S limits, offers 22.05 kHz only for pads that must shrink. Returns (kit name, t8k slots) or None.
        usb: the kit goes over USB, not as a file, so it may consist of built-in sounds only."""
        if not usb and any(s.audio is None and s.rom is not None and s.rom >= t8k.USER_TONE for s in self.slots):
            return messagebox.showerror(APP, 'Pads that use a sample from the TR-8S folder of the library can only '
                                             'be sent with Send to TR-8S (USB): a kit file cannot point at samples '
                                             'already on the TR-8S.')
        if not usb and not any(s.audio is not None for s in self.slots):
            # hardware test: a .t8k without audio gives "Read Error!" and leaves the TR-8S unable to write the card
            return messagebox.showerror(APP, 'Add at least one sample: the TR-8S cannot read a kit file that has '
                                             'only built-in sounds. Build that kit on the TR-8S itself.')
        others, n_others, _, k_others = self.mem.usage()
        cap = lib.DEVICE_SECONDS * lib.BYTES_PER_SECOND
        if n_others + len(self.entries()) > lib.DEVICE_SAMPLES or k_others + 1 > lib.DEVICE_KITS:
            return messagebox.showerror(APP, f'The TR-8S would go over {lib.DEVICE_SAMPLES} samples or '
                                             f'{lib.DEVICE_KITS} kits. Free some in TR-8S memory → Details (read it '
                                             'over USB first), or use fewer separate samples.')
        free = cap - others
        used = [s for s in self.slots if s.audio is not None]
        down = [s for s in used if not s.lo and s.nbytes() > SLOT_MAX]
        size = lambda s: s.nbytes(lo=True if s in down else None)
        # the kit file is limited by raw size; the TR-8S memory by whole 128 KB blocks per sample
        fits = lambda: sum(map(size, used)) <= KIT_MAX and sum(lib.cost(size(s)) for s in used) <= free
        # a pad with Fit on is one block already: downsampling it only makes it longer, not smaller
        for s in sorted((s for s in used if not s.lo and not s.fit), key=size, reverse=True):
            if fits():
                break
            if s not in down:
                down.append(s)
        if any(size(s) > SLOT_MAX for s in used) or not fits():
            return messagebox.showerror(APP, f'The kit does not fit (4 MB per pad, 12 MB per kit file, '
                                             f'{free / lib.BYTES_PER_SECOND:.1f} s free on the TR-8S) even at 22.05 kHz.\n'
                                             'Turn on Fit or Mono for long pads, move the end marker, or free memory '
                                             'in TR-8S memory → Details.')
        if down:
            pads = '\n'.join(f'  {t8k.SLOTS[self.slots.index(s)]}: {s.name}' for s in down)
            if not messagebox.askyesno(APP, f'The kit is over the TR-8S memory limit. To fit, these pads must be '
                                            f'downsampled to 22.05 kHz (half the memory, no treble above 11 kHz):\n\n'
                                            f'{pads}\n\nDownsample them and continue?'):
                return None
            for s in down:
                s.lo = True
            self.refresh()
        slots = []
        for s in self.slots:
            if s.audio is not None:
                slots.append((s.name, *s.render()))
            elif s.rom is not None:
                slots.append((s.name, s.rom, None))
            else:  # the TR-8S has no silent tone; an empty pad plays the factory built-in sound (no memory used)
                rom_id, rom_name = t8k.DEFAULT_ROM[len(slots)]
                slots.append((rom_name, rom_id, None))
        return (self.name.get().strip() or 'NEW KIT')[:16], slots

    def save(self):
        params = self.kit_params()
        if not params:
            return messagebox.showinfo(APP, NEED_KIT_PARAMS)
        kit = self.build()
        if not kit:
            return
        os.makedirs(config.KITS_DIR, exist_ok=True)
        p = filedialog.asksaveasfilename(defaultextension='.t8k', filetypes=[('TR-8S kit', '*.t8k')],
                                         initialdir=config.KITS_DIR, initialfile=f'{safe(kit[0])}.t8k')
        if not p:
            return
        try:
            t8k.write(p, *kit, **{**self.meta, 'kit': params})
        except OSError as ex:
            return messagebox.showerror(APP, f'Could not save kit:\n{ex}')
        messagebox.showinfo(APP, f'Saved {os.path.basename(p)} (+ .txt).')

    def send_usb(self):
        """Put this kit straight into a kit slot over USB. Samples already on the TR-8S (identical audio) are
        re-used instead of stored again; only new ones are uploaded. Saved on the TR-8S, no WRITE needed."""
        state = read_device(self, self.root)
        if not state:
            return
        have = {t['id'] for t in state['tones']}
        gone = [t8k.SLOTS[i] for i, s in enumerate(self.slots) if s.audio is None and s.rom is not None
                and s.rom >= t8k.USER_TONE and s.rom not in have]
        if gone:
            return messagebox.showerror(APP, f'These pads use a sample that is no longer on the TR-8S: '
                                             f'{", ".join(gone)}. Load another sample into them.')
        name = (self.name.get().strip() or 'NEW KIT')[:16]
        slot = pick_slot(self.root, state, name)
        if slot is None:
            return
        kit = self.build(usb=True)
        if not kit:
            return
        name, pads = kit
        done = dict(new=0, reused=0)

        def status(text):
            self.mem_text.show(text, fg=ACCENT)
            self.root.update()

        def work(dev):
            tones = list(state['tones'])
            ids = []
            with dev.locked(f'Kit Loader: sending {name}'):
                for i, (sname, x, rate) in enumerate(pads):
                    if rate is None:  # built-in sound
                        ids.append(x)
                        continue
                    status(f'{t8k.SLOTS[i]}: is {sname} already on the TR-8S?')
                    t = dev.find_sample(x, rate, tones)
                    if t is None:
                        tone, pcmt, data = t8k.sample_record(sname, x, rate, 0,
                                                             category=TR8S_CATEGORY.get(self.slots[i].type, 0))
                        t = dev.upload_sample(tone, pcmt, data,
                                              lambda pct, i=i: status(f'{t8k.SLOTS[i]}: uploading {sname}… {pct}%'))
                        tones.append(dev.read_tone(t))  # a second pad with the same sample re-uses this one
                        done['new'] += 1
                    else:
                        done['reused'] += 1
                    ids.append(t)
                    if self.slots[i].src:
                        self.uploads.add(self.slots[i].src, self.slots[i].params(), next(x for x in tones if x['id'] == t))
                status(f'Writing {name} into kit slot {slot + 1}…')
                params = self.meta.get('kit') or dev.get_data('kit', slot)  # new kit: keep that slot's settings
                dev.write_kit(slot, t8k.kit_body(name, ids, self.meta['colors'], params))
        if on_device(self, self.root, work, 'Sending the kit') is None:
            read_device(self, self.root)  # show what did reach the TR-8S
            return
        unused = unused_tones(self.mem.state)
        messagebox.showinfo(APP, f'{name} is in kit slot {slot + 1} and saved on the TR-8S.\n\n'
                                 f'{done["new"]} samples uploaded, {done["reused"]} already on the TR-8S and re-used, '
                                 f'{sum(1 for p in pads if p[2] is None)} built-in sounds.' +
                                 (f'\n\n{len(unused)} samples on the TR-8S are no longer used by any kit '
                                  '(TR-8S memory → Details → Delete unused samples).' if unused else ''))

    def export_sd(self):
        d = self.sd_dir.get().strip()
        params = self.kit_params()
        if not params:
            return messagebox.showinfo(APP, NEED_KIT_PARAMS)
        root = lib.sd_root(d) if d else None
        if not root:
            return messagebox.showerror(APP, 'Pick the TR-8S SD card first (… next to "TR-8S SD card").' +
                                        (f'\nNo ROLAND/TR-8S folder found in {d} (is the card inserted?)' if d else ''))
        kit = self.build()
        if not kit:
            return
        # kit straight into EXPORT\KIT; optional WAV copies straight into SAMPLE, kit-name prefix avoids clashes.
        # The .t8k already carries its audio: the WAVs are only for SAMPLE:Import (which would store them again).
        kit_dir, smp_dir = os.path.join(root, 'EXPORT', 'KIT'), os.path.join(root, 'SAMPLE')
        fname = safe(kit[0])
        kit_path = os.path.join(kit_dir, f'{fname}.t8k')
        wavs = [(os.path.join(smp_dir, f'{fname}_{t8k.SLOTS[i]}_{safe(sname)}.wav'), x, rate)
                for i, (sname, x, rate) in enumerate(kit[1]) if self.slots[i].audio is not None and self.save_wavs]
        # samefile, not a comparison of names: Mac and Windows disks usually treat KICK.wav and kick.wav as one file
        srcs = [s.src for s in self.slots if s.src and os.path.exists(s.src)]
        clash = [w for w, _, _ in wavs if os.path.exists(w) and any(os.path.samefile(w, p) for p in srcs)]
        if clash:
            return messagebox.showerror(APP, 'Export would overwrite your original sample(s):\n' + '\n'.join(clash) +
                                        '\n\nRename the kit or pick another sample folder.')
        existing = [p for p in [kit_path] + [w for w, _, _ in wavs] if os.path.exists(p)]
        if existing and not messagebox.askyesno(APP, 'Overwrite these files from an earlier export?\n' +
                                                '\n'.join(os.path.basename(p) for p in existing)):
            return
        try:
            os.makedirs(kit_dir, exist_ok=True)
            t8k.write(kit_path, *kit, **{**self.meta, 'kit': params})
            if wavs:
                os.makedirs(smp_dir, exist_ok=True)
            for w, x, rate in wavs:
                sf.write(w, x, rate, subtype='PCM_16')
        except OSError as ex:
            return messagebox.showerror(APP, f'Could not export:\n{ex}')
        self.refresh()
        loose = len([f for f in os.listdir(smp_dir) if is_audio(f)]) if wavs else 0
        warn = (f'\n\nNote: SAMPLE now holds {loose} loose files; the TR-8S only lists the first '
                f'{lib.SAMPLE_ROOT_MAX}. Move older ones into a folder.' if loose > lib.SAMPLE_ROOT_MAX else '')
        copies = (f'\nand {len(wavs)} WAV copies (processed identically) to\n  {smp_dir}\n'
                  'Do not also SAMPLE:Import them for this kit: that stores them twice.' if wavs else '')
        messagebox.showinfo(APP, f'Exported {fname}.t8k (+ .txt) to\n  {kit_dir}{copies}\n\nOn the TR-8S:\n'
                                 '1. UTILITY → Import → Kit → EXPORT → pick the kit → pick the destination slot → OK\n'
                                 '2. Save it: hold [WRITE] and press [KIT] → pick the same slot → OK\n'
                                 'Without step 2 the kit is lost at power-off, but its samples stay in memory.\n'
                                 '3. Back here, press Read TR-8S (USB) to update the memory numbers.'
                                 f'{warn}')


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
    App(root)
    root.mainloop()
