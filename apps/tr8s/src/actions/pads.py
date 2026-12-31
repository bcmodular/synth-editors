"""The pads on screen: drawing them, clicks, scrolling, colors, and what the TR-8S already has of them."""
import tkinter as tk
from tkinter import ttk

from kits import library as lib
from kits.slot import PARAM_DEFAULTS, SLOT_MAX
from sound import preview
from sound.dsp import RATE
from tr8s import t8k
from window.editor import Editor
from window.look import ACCENT, DIM, F, HEX, HOVER, LINE, RAISED, TEXT, UNABLE, WARN, WAVE_BG, led, px
from window.waves import paint_waves, smooth
from window.widgets import Knob

KEYS = '1234567890-'  # keyboard shortcuts that play pads BD..RC

MUTED = '#6e6e6e'  # the header and waveform of a muted pad

PAD_W, PAD_WAVE_H = px(210), px(60)  # pad width / waveform height at 100 %


class Pads:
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

    def select(self, i):
        self.sel = i
        for k in range(len(self.pads)):
            self.outline(k)

    def outline(self, i):
        """The line around pad i shows whether it is selected."""
        color, width = (ACCENT, px(2)) if i == self.sel else (LINE, 1)
        self.pads[i]['cv'].itemconfig('sel', outline=color, width=width)

    def light_led(self, i, on):
        """The light in the header of pad i."""
        self.pads[i]['cv'].itemconfig('led', fill=led(self.pad_color(i), on))

    def pad_color(self, i):
        return MUTED if self.is_muted(i) else HEX[self.meta['colors'][i]]

    def is_muted(self, i):
        return t8k.SLOTS[i] in self.muted

    SHORT = {'22.05 kHz': '22k', 'Shuffle': '↻'}  # for narrow pads
    PAD_BUTTONS = [[('play', '▶'), ('shuffle', 'Shuffle'), ('edit', 'Edit')],
                   [('mono', 'Mono'), ('lo', '22.05 kHz'), ('fit', 'Fit')]]

    TIPS = dict(clear='Empty the pad.', mute='Mute the pad in patterns (M), until you load another kit. Not saved.',
                lock='Lock the pad (L): a kit you click then goes on the other pads only.', head='Pick the color of this pad on the TR-8S.', play='Hear the pad.',
                shuffle='Another sample of the same type from the kit, one that is on no pad. The kit stays that way.',
                edit='Start, end, fades, filters and volume.', mono='One channel: half the memory.',
                lo='Half the memory, but no treble above 11 kHz: for long, dark sounds.',
                fit='Shorten the sample to what fits in one memory block, with a smooth fade.')

    def pad_tip(self, i, x, y):
        """What the thing at this place of pad i does."""
        cv = self.pads[i]['cv']
        tags = {t.rpartition(':')[2] for item in cv.find_overlapping(x, y, x, y) for t in cv.gettags(item)}
        found = next((text for key, text in self.TIPS.items() if key in tags), None)
        return found or (None if self.slots[i].name else 'Drop a sample here to replace the built-in sound.')

    def pad_texts(self, i):
        """What pad i says: (name, info, the info's color, what the TR-8S has of it, that text's color)."""
        s = self.slots[i]
        if s.audio is not None:
            b = s.nbytes()
            ch = 'M' if s.mono or s.audio.shape[1] == 1 else 'ST'
            blocks = lib.cost(b) // lib.BLOCK_BYTES
            return (s.name.upper(), f'{s.type} · {s.length() / RATE:.2f}s · {ch}\n{b // 1024} KB · {blocks} '
                    f'block{"s" if blocks > 1 else ""} ({lib.cost(b) / lib.BYTES_PER_SECOND:.1f} s)',
                    WARN if b > SLOT_MAX else DIM, *self.device_text(s, short=True))
        if s.rom is None:
            info = f'Plays built-in {t8k.DEFAULT_ROM[i][1]}\n'
        elif s.on_tr8s():
            info = f'On the TR-8S (US {s.rom - t8k.USER_TONE + 1}): no new memory\nNo preview'
        else:
            info = 'Built-in sound · no memory\n'
        return s.name or '— empty —', info, DIM, '', DIM

    def draw_pad(self, i):
        """Draw pad i on its canvas: header, waveform, texts, buttons. Only when something it shows changed."""
        s, p = self.slots[i], self.pads[i]
        cv, w = p['cv'], p['cv'].winfo_width()
        if w < 20 or p['texts'] is None:
            return
        color = self.pad_color(i)
        key = (w, self.zoom, color, id(s.audio), tuple(s.params().items()), p['texts'], p['spare'],
               self.meta['colors'][i], self.is_locked(i))
        if p['drawn'] == key:
            return
        p['drawn'] = key
        name, info, info_fg, dev, dev_fg = p['texts']
        g, line, bold = px(6), F['base'].metrics('linespace'), F['bold'].metrics('linespace')
        cv.delete('all')
        hh = bold + px(6)
        self.draw_header(i, hh)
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
            self.draw_buttons(i, row, y, bh)
            y += bh + px(2)
        h = round(y + g)
        cv.create_rectangle(0, 0, w - 1, h - 1, tags='sel')
        self.outline(i)
        if int(cv.cget('height')) != h:
            cv.config(height=h)

    def draw_header(self, i, hh):
        """The top of pad i, `hh` high: key, instrument and color, the light, the lock, M and ✕."""
        cv, g, color = self.pads[i]['cv'], px(6), self.pad_color(i)
        w = cv.winfo_width()
        cv.create_rectangle(0, 0, w, hh, fill=color, width=0, tags='head')
        r, x, k, m = px(4), w - g - px(72), w - g - px(50), w - g - px(28)
        text = f'{KEYS[i]}   {t8k.SLOTS[i]}'
        full = f'{text}   ·   {t8k.COLORS[self.meta["colors"][i]]}'
        cv.create_text(g, hh / 2, anchor='w', text=full if g + F['bold'].measure(full) < x - 2 * r else text, fill='#111',
                       font=F['bold'], tags='head')
        cv.create_oval(x - r, hh / 2 - r, x + r, hh / 2 + r, fill=led(color, False), width=0, tags=('led', 'head'))
        self.draw_lock(i, k, hh)
        cv.create_rectangle(m - px(9), px(2), m + px(9), hh - px(2), width=0, tags='b:mute',
                            fill=ACCENT if self.is_muted(i) else color)
        cv.create_text(m, hh / 2, text='M', fill='#111', font=F['bold'], tags='b:mute')
        cv.create_text(w - g, hh / 2, anchor='e', text='✕', fill='#111', font=F['bold'], tags='b:clear')

    def draw_lock(self, i, x, hh):
        """A padlock at x, closed on orange when the pad is locked."""
        cv, on, y = self.pads[i]['cv'], self.is_locked(i), hh / 2
        cv.create_rectangle(x - px(9), px(2), x + px(9), hh - px(2), width=0, tags='b:lock', fill=ACCENT if on else self.pad_color(i))
        cv.create_rectangle(x - px(5), y - px(1), x + px(5), y + px(6), fill='#111', width=0, tags='b:lock')
        left = x - px(3) if on else x + px(1)  # open: the bow stands to the side
        cv.create_line(left, y, left, y - px(4), left + px(1), y - px(6), left + px(5), y - px(6), left + px(6), y - px(4),
                       left + px(6), y - px(1 if on else 3), fill='#111', width=px(1.5), tags='b:lock')

    def draw_buttons(self, i, row, y, bh):
        """One row of pad i's buttons, `bh` high."""
        s, p, g = self.slots[i], self.pads[i], px(6)
        cv, w = p['cv'], p['cv'].winfo_width()
        bw = (w - 2 * g - px(2) * (len(row) - 1)) / len(row)
        for k, (b, text) in enumerate(row):
            x0 = g + k * (bw + px(2))
            dead = self.dead(i, b)
            lit = not dead and b in ('mono', 'lo', 'fit') and getattr(s, b)
            cv.create_rectangle(x0, y, x0 + bw, y + bh, width=0, fill=ACCENT if lit else RAISED,
                                tags=f'dead:{b}' if dead else (f'b:{b}', 'btn', 'face', 'lit' if lit else 'off'))
            if F['base'].measure(text) > bw - px(6):
                text = self.SHORT.get(text, text)
            cv.create_text(x0 + bw / 2, y + bh / 2, text=text, font=F['base'],
                           fill='#111' if lit else UNABLE if dead else TEXT, tags=() if dead else (f'b:{b}', 'btn'))

    def dead(self, i, b):
        """Has button b of pad i nothing to do? Then it is grey, and a click on it is one on the pad."""
        if b == 'shuffle':
            return not self.pads[i]['spare']  # nothing left in the kit
        audio = self.slots[i].audio
        return audio is None or (b == 'mono' and audio.shape[1] == 1)  # a built-in sound is only on the TR-8S

    def pad_click(self, i, e):
        """A click on pad i: its buttons, the header (TR-8S color), the ✕, or anywhere else = select and play."""
        tags = e.widget.gettags('current')
        act = next((t[2:] for t in tags if t.startswith('b:')), None)
        acts = dict(clear=self.clear, play=self.play, edit=self.edit, shuffle=self.shuffle, mute=self.toggle_mute,
                    lock=self.toggle_lock)
        if act in acts:
            acts[act](i)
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
            sw.bind('<Button-1>', lambda _, k=k: (top.destroy(), self.set_color(i, k)))
        top.bind('<FocusOut>', lambda _: top.destroy())
        top.bind('<Escape>', lambda _: top.destroy())
        top.focus_force()

    def set_color(self, i, color):
        self.change('pick a color')
        self.meta = {**self.meta, 'colors': [color if k == i else c for k, c in enumerate(self.meta['colors'])]}
        self.refresh()

    def play(self, i):
        """Play pad i of the kit in this view, where its sound is."""
        kit = self.kit_shown()
        there = self.on_tr8s() and self.there is kit.slots
        here = self.along or not there  # the samples
        if here and kit.slots[i].audio is not None:
            preview.play(*kit.slots[i].render())
            self.flash(i)
            self.show_output()
        elif there or kit.slots[i].rom is not None:
            self.play_there_once(kit, i)

    def play_there_once(self, kit, i):
        if self.put_there(kit):
            self.press(i)
            self.flash(i)

    def edit(self, i):
        if self.slots[i].audio is not None:
            Editor(self, i)

    def toggle(self, i, key):
        s = self.slots[i]
        if s.audio is not None:
            self.change('change a pad')
            setattr(s, key, not getattr(s, key))
            self.refresh()

    def toggle_mute(self, i):
        """Only for listening: the pad is still played by itself, and sent."""
        self.muted ^= {t8k.SLOTS[i]}
        self.draw_pad(i)
        self.update_groove()

    def clear(self, i):
        self.change('empty a pad')
        self.slots[i].clear()
        self.refresh()
