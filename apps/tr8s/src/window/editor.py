"""The sample editor: markers, fades, filters and volume of one pad."""
import math
import tkinter as tk
from tkinter import messagebox, ttk

import numpy as np
from scipy import signal

from config import APP
from kits import library as lib
from kits.slot import FADE_MAX, HPF_OFF, LPF_OFF
from sound.dsp import RATE, SLOPES, loud_range
from tr8s import t8k
from window.look import ACCENT, BG, DIM, F, GHOST, HEX, LINE, SS, TEXT, TOOLBAR, WARN, WAVE_BG, px
from window.tips import mark, Tip
from window.waves import db_to_pos, fmt_db, fmt_hz, fmt_time, magnifier_cursor, paint_waves, pos_to_db, smooth
from window.widgets import button, ButtonBar, Knob, light, place, wrap

HELP = """Drag on the waveform to move the nearest marker: S is the start, E the end.
Drag up or down on the time ruler to zoom, sideways to scroll. Double-click it to see all.
Knobs: drag up or down, or use the wheel or the arrow keys. Double-click: back to normal.
Your sample file never changes."""


class Editor(tk.Toplevel):
    """Simpler-style editor: drag the S/E markers, turn the knobs. Nothing is destructive.
    The waveform shows the result (fades, filters, Volume) over the untouched sample in gray. Dragging up/down on the
    time ruler above it zooms around the clicked point; dragging sideways scrolls."""
    GRAPH_W = px(210)  # filter graph width
    FREQS = np.geomspace(20, 20000, 200)

    def __init__(self, app, i):
        super().__init__(app.root, bg=BG)
        self.app, self.s, self.color, self.drag = app, app.slots[i], HEX[app.meta['colors'][i]], None
        self.v0, self.v1 = 0.0, float(len(self.s.audio))  # visible frames (zoom)
        self.proc = self.pending = self.later = None
        self.was = app.state()  # for Undo: the first change here makes the kit a draft
        self.title(f'Edit {t8k.SLOTS[i]} — {self.s.name}')
        place(self, app.root, (px(1120), px(500)))
        self.minsize(px(760), px(400))
        tk.Frame(self, bg=self.color, height=4).pack(fill='x')

        self.add_head()
        self.add_ruler()
        self.cv = tk.Canvas(self, height=150, bg=WAVE_BG, highlightthickness=0, cursor='sb_h_double_arrow')
        self.cv.pack(fill='both', expand=True, padx=8)
        self.cv.bind('<Configure>', lambda e: self.schedule())
        self.cv.bind('<Button-1>', self.press)
        self.cv.bind('<B1-Motion>', self.motion)

        ctl = tk.Frame(self, bg=BG)
        ctl.pack(fill='x', padx=8, pady=8)
        fade_knob = dict(to_val=lambda p: FADE_MAX * p ** 3, to_pos=lambda v: (v / FADE_MAX) ** (1 / 3), fmt=fmt_time)
        hz_knob = dict(to_val=lambda p: HPF_OFF * 1000 ** p, to_pos=lambda v: math.log(v / HPF_OFF, 1000))
        self.knobs = []
        for label, attr, kw, default in [('VOLUME', 'gain', dict(to_val=pos_to_db, to_pos=db_to_pos, fmt=fmt_db), 0.0),
                                         ('FADE IN', 'fade_in', fade_knob, 0.0), ('FADE OUT', 'fade_out', fade_knob, 0.0),
                                         ('HPF', 'hpf', dict(hz_knob, fmt=lambda v: fmt_hz(v, HPF_OFF)), HPF_OFF),
                                         ('LPF', 'lpf', dict(hz_knob, fmt=lambda v: fmt_hz(v, LPF_OFF)), LPF_OFF)]:
            k = Knob(ctl, label, get=lambda a=attr: getattr(self.s, a), put=lambda v, a=attr: setattr(self.s, a, v),
                     default=default, color=self.color, on_change=self.changed, **kw)
            k.pack(side='left', padx=(0, 14))
            self.knobs.append(k)
        col = tk.Frame(ctl, bg=BG)
        col.pack(side='left')
        self.graph = tk.Canvas(col, width=self.GRAPH_W, height=Knob.H, bg=BG, highlightthickness=0)
        self.graph.pack()
        self.fbar = ButtonBar(col, BG, gap=px(2), font='small')
        self.fbar.add('HPF', lambda: self.slope('hpf_slope'), key='hpf')
        self.fbar.add('LPF', lambda: self.slope('lpf_slope'), key='lpf')
        self.fbar.add('Linear phase', self.toggle_linear, key='linear')
        self.fbar.explain(hpf='How steep the high-pass filter is.', lpf='How steep the low-pass filter is.',
                          linear='The filters do not shift the phase of the sound.')
        self.fbar.pack(fill='x')
        self.filter_bar()
        # the sample's own spectrum (gray), so the graph shows what the filters take away
        m = self.s.audio[:RATE * 10].mean(axis=1)
        f, psd = signal.welch(m, RATE, nperseg=min(4096, len(m)))
        db = 10 * np.log10(np.interp(self.FREQS, f, psd) + 1e-12)
        self.spectrum = db - db.max()
        self.add_buttons(ctl)
        self.update_device()
        self.grab_set()

    def add_head(self):
        top = ttk.Frame(self, padding=8)
        top.pack(fill='x')
        mark(top, HELP).pack(side='left', padx=(0, 10))
        ttk.Label(top, text='Sample name').pack(side='left')
        self.nm = tk.StringVar(value=self.s.name)
        ttk.Entry(top, font=F['base'], textvariable=self.nm, width=18).pack(side='left', padx=4)
        self.nm.trace_add('write', lambda *_: self.rename())
        self.info = ttk.Label(top)
        self.info.pack(side='right')
        bar = tk.Frame(self, bg=BG)
        bar.pack(fill='x', padx=8, pady=(0, 6))
        self.dev = wrap(tk.Label(bar, bg=BG, fg=DIM, font=F['base'], anchor='w', justify='left'))
        self.dev.pack(side='left', fill='x', expand=True)
        self.dev_btn = button(bar, 'Use TR-8S settings', self.use_device)

    def add_ruler(self):
        try:
            self.ruler = tk.Canvas(self, height=px(22), bg=TOOLBAR, highlightthickness=0, cursor=magnifier_cursor())
        except tk.TclError:
            self.ruler = tk.Canvas(self, height=px(22), bg=TOOLBAR, highlightthickness=0, cursor='sizing')
        self.ruler.pack(fill='x', padx=8)
        self.ruler.bind('<Button-1>', self.zoom_press)
        self.ruler.bind('<B1-Motion>', self.zoom_drag)
        self.ruler.bind('<Double-Button-1>', lambda e: self.zoom_to(0, len(self.s.audio)))
        self.ruler.tip = Tip(self.ruler, 'Drag up or down to zoom, sideways to scroll. Double-click: see all.')

    def add_buttons(self, ctl):
        for text, cmd, tip in [('Reset', self.reset, 'The sample as it was, without any changes.'),
                               ('Trim silence', self.trim, 'Move the markers to where the sound starts and ends.'),
                               ('▶ Play', self.play, 'Hear the pad as it goes to the TR-8S.')]:
            b = button(ctl, text, cmd, padx=12, pady=4)
            b.pack(side='right', padx=(6, 0))
            b.tip = Tip(b, tip)
        self.norm = button(ctl, 'Normalize', self.toggle_norm, padx=12, pady=4)
        self.norm.pack(side='right', padx=(6, 0))
        light(self.norm, self.s.norm)
        self.norm.tip = Tip(self.norm, 'Peak to 0 dB, before Volume.')

    # ---- view: frames <-> pixels through the zoom window ----

    def f2x(self, f):
        return (f - self.v0) / (self.v1 - self.v0) * self.cv.winfo_width()

    def x2f(self, x):
        return self.v0 + max(0.0, min(1.0, x / max(1, self.cv.winfo_width()))) * (self.v1 - self.v0)

    def zoom_press(self, e):
        self.z0 = e.x, e.y, self.x2f(e.x), self.v1 - self.v0

    def zoom_drag(self, e):
        """Like Simpler: drag down = zoom in around the clicked point, up = out; sideways scrolls."""
        x0, y0, anchor, span0 = self.z0
        span = min(len(self.s.audio), max(64.0, span0 * 2 ** ((y0 - e.y) / 50)))
        v0 = anchor - e.x / max(1, self.cv.winfo_width()) * span
        self.zoom_to(v0, v0 + span)

    def zoom_to(self, v0, v1):
        n, span = len(self.s.audio), v1 - v0
        self.v0 = max(0.0, min(n - span, v0))
        self.v1 = self.v0 + span
        self.schedule()

    # ---- markers ----

    def press(self, e):
        self.drag = 'start' if abs(e.x - self.f2x(self.s.start)) <= abs(e.x - self.f2x(self.s.end)) else 'end'
        self.motion(e)

    def motion(self, e):
        f = int(self.x2f(e.x))
        if self.drag == 'start':
            self.s.start = min(f, self.s.end - 2)
        else:
            self.s.end = max(f, self.s.start + 2)
        self.changed()

    # ---- drawing: bursts of mouse events become one redraw ----

    def schedule(self):
        if not self.pending:
            self.pending = self.after_idle(self.redraw)

    def redraw(self):
        self.pending = None
        if not self.winfo_exists():
            return
        cv, s = self.cv, self.s
        cv.delete('all')
        w, h = cv.winfo_width(), cv.winfo_height()
        i0, i1 = int(self.v0), min(len(s.audio), int(math.ceil(self.v1)) + 1)
        if self.proc is None:
            self.proc = s.process()
        a0, a1 = max(i0, s.start), min(i1, s.start + len(self.proc))  # the result, where it is in view
        layers = [(s.audio[i0:i1], self.f2x(i0), self.f2x(i1), GHOST),
                  (self.proc[a0 - s.start:a1 - s.start] if a1 > a0 else None, self.f2x(a0), self.f2x(a1), self.color)]
        smooth(cv, w, h, lambda d: paint_waves(d, w, h, layers), bg=WAVE_BG, key='wave')
        xs, xe = self.f2x(s.start), self.f2x(s.end)
        for x0, x1 in ((0, xs), (xe, w)):
            if x1 > x0:
                cv.create_rectangle(max(0, x0), 0, min(w, x1), h, fill=LINE, stipple='gray50', outline='')
        end = s.start + s.length()
        fi, fo = int(s.fade_in * RATE / 1000), int(s.fade_out * RATE / 1000)
        cv.create_line(xs, h, self.f2x(min(s.start + fi, end)), 2, self.f2x(max(end - fo, s.start)), 2,
                       self.f2x(end), h, fill=TEXT, width=1)
        if end < s.end:
            cv.create_line(self.f2x(end), 0, self.f2x(end), h, fill=ACCENT, dash=(4, 3))
            cv.create_text(self.f2x(end) + 4, h - 10, text='FIT (1 block)', anchor='w', fill=ACCENT, font=F['base'])
        for x, t, side in ((xs, 'S', 1), (xe, 'E', -1)):
            cv.create_line(x, 0, x, h, fill=ACCENT, width=2)
            cv.create_polygon(x, 0, x + 14 * side, 0, x + 14 * side, 14, x, 20, fill=ACCENT, outline='')
            cv.create_text(x + 7 * side, 7, text=t, fill='#111', font=F['small_bold'])
        b = s.nbytes()
        self.info['text'] = (f'{s.length() / RATE:.3f}s of {len(s.audio) / RATE:.3f}s  ·  {b // 1024} KB  ·  '
                             f'{lib.cost(b) // lib.BLOCK_BYTES} block(s) on the TR-8S')
        self.draw_ruler()
        self.draw_filter()

    def draw_ruler(self):
        r, w = self.ruler, self.cv.winfo_width()
        r.delete('all')
        span_ms = (self.v1 - self.v0) / RATE * 1000
        step = next((t for t in (1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 30000, 60000)
                     if t / span_ms * w >= 70), 60000)
        t = math.ceil(self.v0 / RATE * 1000 / step) * step
        while t <= self.v1 / RATE * 1000:
            x = self.f2x(t * RATE / 1000)
            r.create_line(x, 14, x, 22, fill=DIM)
            r.create_text(x + 3, 9, text=fmt_time(t) if t else '0', anchor='w', fill=DIM, font=F['small'])
            t += step
        zoomed = self.v1 - self.v0 < len(self.s.audio) - 1
        hint = r.create_text(w - 6, px(11), anchor='e', fill=ACCENT, font=F['small'],
                             text=f'zoom {len(self.s.audio) / (self.v1 - self.v0):.0f}x' if zoomed else '')
        if zoomed:
            r.tag_lower(r.create_rectangle(r.bbox(hint)[0] - 10, 0, w, px(22), fill=TOOLBAR, outline=''), hint)

    def draw_filter(self):
        """HPF/LPF response (white) over the sample's spectrum: gray = before, color = after the filters."""
        g, s, W, H = self.graph, self.s, self.GRAPH_W, Knob.H
        g.delete('all')
        resp = np.zeros_like(self.FREQS)
        for on, kind, hz, slope in ((s.hpf > HPF_OFF, 'highpass', s.hpf, s.hpf_slope),
                                    (s.lpf < LPF_OFF, 'lowpass', s.lpf, s.lpf_slope)):
            if on:  # linear phase has the same magnitude, so the same curve
                _, hr = signal.sosfreqz(signal.butter(slope // 6, hz, kind, fs=RATE, output='sos'), self.FREQS, fs=RATE)
                resp += 20 * np.log10(np.abs(hr) + 1e-9)
        top, bot = px(18), H - px(16)
        xs = np.linspace(0, W, len(self.FREQS)) * SS

        def ys(db):
            return (top + (3 - np.clip(db, -60, 3)) / 63 * (bot - top)) * SS

        def paint(d):
            d.rectangle((0, top * SS, W * SS, bot * SS), fill=WAVE_BG)
            for hz in (100, 1000, 10000):
                x = math.log(hz / 20, 1000) * W * SS
                d.line((x, top * SS, x, bot * SS), fill=LINE, width=SS)
            for db, color in ((self.spectrum, GHOST), (self.spectrum + resp, self.color)):
                d.polygon(list(zip(xs, ys(db))) + [(W * SS, bot * SS), (0, bot * SS)], fill=color)
            d.line(list(zip(xs, ys(resp))), fill=TEXT, width=2 * SS, joint='curve')
        smooth(g, W, H, paint)
        g.create_text(W / 2, px(8), text='FILTER', fill=DIM, font=F['small_bold'])
        for hz, label in ((100, '100'), (1000, '1k'), (10000, '10k')):
            g.create_text(math.log(hz / 20, 1000) * W, H - px(7), text=label, fill=DIM, font=F['small'])

    def filter_bar(self):
        """Slope buttons show the current slopes; Linear phase is lit when on."""
        self.fbar.items[0]['text'] = f'HPF {self.s.hpf_slope} dB/oct'
        self.fbar.items[1]['text'] = f'LPF {self.s.lpf_slope} dB/oct'
        self.fbar.light('linear', self.s.linear)

    def slope(self, attr):
        """Next filter slope (6 → 12 → 24 → 36 → 48 → 6 dB/oct)."""
        setattr(self.s, attr, SLOPES[(SLOPES.index(getattr(self.s, attr)) + 1) % len(SLOPES)])
        self.changed()

    def toggle_linear(self):
        self.s.linear = not self.s.linear
        self.changed()

    def changed(self):
        """Redraw now; the main window and the TR-8S check follow once the mouse rests (they are slower)."""
        self.proc = None
        self.filter_bar()
        self.schedule()
        if self.later:
            self.after_cancel(self.later)
        self.later = self.after(150, self.settle)

    def settle(self):
        self.later = None
        self.told()
        self.app.refresh()
        self.update_device()

    def told(self):
        """The app hears of the first change: all of them are one step for Undo."""
        if self.was or not self.app.draft:
            self.app.change('edit a pad', self.was)
            self.was = None

    def update_device(self):
        """Is this pad's sample on the TR-8S with exactly these settings? (else sending stores another copy)"""
        text, fg = self.app.device_text(self.s)
        self.dev.config(text=text, fg=fg)
        if fg == WARN:
            self.dev_btn.pack(side='right')
        else:
            self.dev_btn.pack_forget()

    def use_device(self):
        self.app.use_device_settings(self.s)
        for k in self.knobs:
            k.draw()
        light(self.norm, self.s.norm)
        self.changed()

    def reset(self):
        self.s.reset()
        for k in self.knobs:
            k.draw()
        light(self.norm, False)
        self.changed()

    def toggle_norm(self):
        self.s.norm = not self.s.norm
        light(self.norm, self.s.norm)
        self.changed()

    def trim(self):
        try:
            self.s.start, self.s.end = loud_range(self.s.audio)
        except ValueError as ex:
            return messagebox.showinfo(APP, str(ex), parent=self)
        self.changed()

    def play(self):
        self.app.play(self.app.slots.index(self.s))

    def rename(self):
        self.s.name = self.nm.get()[:16]
        self.told()
        self.app.refresh()
