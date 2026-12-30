"""The controls the windows share: buttons, button bars, wrapping text and the knob."""
import math
import re
import tkinter as tk
from tkinter import ttk

from config import MAC
from window.look import ACCENT, BG, DIM, F, HOVER, PANEL, RAISED, SS, TEXT, UNABLE, px
from window.tips import Tip
from window.waves import smooth

DRAG = 8  # pixels the pointer moves before a click is a drag


class LabelButton(tk.Label):
    """A tk.Button look-alike for macOS, where native buttons ignore their colors."""

    def __init__(self, parent, command=None, activebackground=HOVER, activeforeground=TEXT, **kw):
        super().__init__(parent, **kw)
        self.command, self.over = command, False
        # a Label shows its active colors by itself while its state is 'active'
        super().config(activebackground=activebackground, activeforeground=activeforeground, disabledforeground=DIM)
        self.bind('<Enter>', lambda e: self.hover(True))
        self.bind('<Leave>', lambda e: self.hover(False))
        self.bind('<ButtonRelease-1>', self.release)

    def configure(self, cnf=None, **kw):
        if 'command' in kw:
            self.command = kw.pop('command')
            if not kw and cnf is None:
                return None
        return super().configure(cnf, **kw)

    config = configure

    def hover(self, on):
        self.over = on
        if str(self['state']) != 'disabled':
            self.config(state='active' if on else 'normal')

    def release(self, e):
        """Like a button: runs only if the pointer is still on it when the mouse button is let go."""
        if 0 <= e.x < self.winfo_width() and 0 <= e.y < self.winfo_height():
            self.invoke()

    def invoke(self):
        if self.command and str(self['state']) != 'disabled':
            return self.command()


def button(parent, text, cmd, **kw):
    look = dict(relief='flat', bd=0, bg=RAISED, fg=TEXT, font=F['base'], activebackground=HOVER, activeforeground=TEXT,
                padx=7, pady=2, cursor='hand2')
    return (LabelButton if MAC else tk.Button)(parent, text=text, command=cmd, **{**look, **kw})


def place(top, parent, size=None):
    """Open a window over the one it belongs to: left to itself, the Mac may put it on another screen."""
    top.withdraw()  # not seen anywhere else first
    top.update_idletasks()
    width, height = size or (top.winfo_reqwidth(), top.winfo_reqheight())
    over = parent.winfo_toplevel()
    x = over.winfo_rootx() + (over.winfo_width() - width) // 2
    y = over.winfo_rooty() + max(0, (over.winfo_height() - height) // 3)
    top.geometry(f'{width}x{height}+{x}+{y}')  # a screen on the left has negative places: +-900
    top.deiconify()


def cut_middle(text, width, font):
    """The text, without some of its middle if it is wider than this."""
    if font.measure(text) <= width:
        return text
    for keep in range(len(text) - 1, 1, -1):
        end = keep // 2
        short = f'{text[:keep - end].rstrip()}…{text[-end:].lstrip()}'
        if font.measure(short) <= width:
            return short
    return text[:1]


def dragged(start, e):
    """Has the pointer moved since the mouse button went down at start? Then this is a drag."""
    return bool(start) and abs(e.x_root - start[0]) + abs(e.y_root - start[1]) >= DRAG


def ask_text(parent, title, label):
    """Ask for a line of text in a small window over the one it belongs to. None: cancelled."""
    top, text, out = tk.Toplevel(parent, bg=BG, padx=px(14), pady=px(12)), tk.StringVar(), []
    top.title(title)
    top.transient(parent.winfo_toplevel())

    def done(e=None):
        out.append(text.get())
        top.destroy()
    tk.Label(top, text=label, bg=BG, fg=TEXT, font=F['base'], anchor='w').pack(fill='x')
    entry = ttk.Entry(top, font=F['base'], textvariable=text, width=28)
    entry.pack(fill='x', pady=px(8))
    row = tk.Frame(top, bg=BG)
    row.pack(anchor='e')
    button(row, 'Cancel', top.destroy).pack(side='left', padx=px(6))
    button(row, 'OK', done).pack(side='left')
    top.bind('<Return>', done)
    top.bind('<Escape>', lambda e: top.destroy())
    place(top, parent)
    entry.focus_set()
    top.grab_set()
    top.wait_window()
    return out[0] if out else None


class ButtonBar(tk.Canvas):
    """Buttons, texts, images and widgets in a row that wraps when narrow, drawn on one canvas. Windows repaints
    every real widget on each resize step (~1.5 ms each), so groups of buttons are drawn instead of being widgets."""

    def __init__(self, parent, bg, gap=4, font='base'):
        super().__init__(parent, bg=bg, highlightthickness=0, height=1)
        self.bg, self.gap, self.font, self.items, self.lit, self.drawn = bg, gap, font, [], set(), None
        self.dead = set()  # the keys of buttons that have nothing to do now: grey
        self.tips, self.placed = {}, []  # {key: what the item does}; the items and where they are
        self.bind('<Configure>', lambda e: self.lay())
        self.bind('<Button-1>', self.click)
        self.tag_bind('btn', '<Enter>', lambda e: self.hover(True))
        self.tag_bind('btn', '<Leave>', lambda e: self.hover(False))
        self.tip = Tip(self, self.tip_at)

    def add(self, text='', cmd=None, key=None, image=None, widget=None, fg=TEXT, font=None, gap=None):
        """A button when cmd is given, else a text (or image / embedded widget). gap: space before it."""
        self.items.append(dict(text=text, cmd=cmd, key=text if key is None else key, image=image, widget=widget, fg=fg,
                               font=font, gap=self.gap if gap is None else gap))
        self.drawn = None

    def explain(self, **tips):
        """What the items with these keys do: shown when the pointer rests on them."""
        self.tips.update(tips)

    def tip_at(self, x, y):
        return next((self.tips.get(str(it['key'])) for it, (left, top, w, h) in self.placed
                     if left <= x < left + w and top <= y < top + h), None)

    def clear(self):
        self.items, self.drawn = [], None

    def drop(self, *keys):
        """Take the items with these keys off."""
        self.items, self.drawn = [it for it in self.items if it['key'] not in keys], None

    def light(self, key, on):
        (self.lit.add if on else self.lit.discard)(key)
        self.drawn = None
        self.lay()

    def enable(self, key, on):
        (self.dead.discard if on else self.dead.add)(key)
        self.drawn = None
        self.lay()

    def say(self, key, text):
        """Give an item another text."""
        item = next(it for it in self.items if it['key'] == key)
        if item['text'] != text:
            item['text'], self.drawn = text, None
            self.lay()

    def lay(self):
        w = self.winfo_width()
        state = (w, tuple(sorted(map(str, self.lit))), F['base'].actual('size'), len(self.items))
        if w < 2 or state == self.drawn:
            return
        self.drawn = state
        self.delete('all')
        placed, rows = self.flow(w), {}
        self.placed = placed
        for _, (_, y, _, ih) in placed:
            rows[y] = max(rows.get(y, 0), ih)
        for it, (x, y, iw, ih) in placed:
            self.paint(it, (x, y + rows[y] / 2, iw, ih))  # the vertical centre of its line
        h = max((y + ih for y, ih in rows.items()), default=0)
        if int(self.cget('height')) != h:
            self.config(height=h)

    def font_of(self, it):
        return F[it['font'] or self.font]

    def size(self, it):
        """(width, height) of an item."""
        if it['image']:
            return it['image'].width(), it['image'].height()
        if it['widget']:
            return it['widget'].winfo_reqwidth(), it['widget'].winfo_reqheight()
        font = self.font_of(it)
        if it['cmd']:
            return font.measure(it['text']) + px(14), F['base'].metrics('linespace') + px(6)
        return font.measure(it['text']), font.metrics('linespace')

    def flow(self, w):
        """[(item, (x, y, width, height)), ...] in lines of at most w pixels."""
        placed, x, y, row = [], 0, 0, 0
        for it in self.items:
            iw, ih = self.size(it)
            if x and x + it['gap'] + iw > w:
                x, y, row = 0, y + row + self.gap, 0
            x += it['gap'] if x else 0
            placed.append((it, (x, y, iw, ih)))
            x, row = x + iw, max(row, ih)
        return placed

    def paint(self, it, box):
        """Draw an item; box: (left, vertical centre, width, height)."""
        x, cy, iw, ih = box
        if it['image']:
            self.create_image(x, cy, image=it['image'], anchor='w')
        elif it['widget']:
            self.create_window(x, cy, window=it['widget'], anchor='w')
        elif it['cmd']:
            on, dead = it['key'] in self.lit, it['key'] in self.dead
            tag = f'b:{self.items.index(it)}'
            self.create_rectangle(x, cy - ih / 2, x + iw, cy + ih / 2, width=0, fill=ACCENT if on else RAISED,
                                  tags=() if dead else (tag, 'btn', 'face', 'lit' if on else 'off'))
            self.create_text(x + iw / 2, cy, text=it['text'], fill='#111' if on else UNABLE if dead else TEXT,
                             font=self.font_of(it), tags=() if dead else (tag, 'btn'))
        else:
            self.create_text(x, cy, text=it['text'], fill=it['fg'], font=self.font_of(it), anchor='w')

    def tag(self):
        return next((t for t in self.gettags('current') if t.startswith('b:')), None)

    def click(self, e):
        t = self.tag()
        if t:
            self.items[int(t[2:])]['cmd']()

    def hover(self, on):
        t = self.tag()
        self.config(cursor='hand2' if on else '')
        for item in self.find_withtag(t) if t else ():
            if 'off' in self.gettags(item):
                self.itemconfig(item, fill=HOVER if on else RAISED)


def wrap(label):
    """Let a label's text wrap to its current width instead of being cut off."""
    def fit(e):
        w = max(100, e.width - 20)
        if str(label.cget('wraplength')) != str(w):  # ttk labels report '' until set
            label.config(wraplength=w)
    label.bind('<Configure>', fit)
    return label


def put(w, **kw):
    """configure() only what changed: Tk redraws a widget on every configure, even to the same value."""
    kw = {k: v for k, v in kw.items() if str(w.cget(k)) != str(v)}
    if kw:
        w.config(**kw)


class Legend(tk.Text):
    """Wrapping text, with what is in {braces} in orange. Read-only; as many lines tall as it needs at the current width."""

    def __init__(self, parent, bg, fg=DIM, font='base', text=''):
        super().__init__(parent, bg=bg, fg=fg, font=F[font], wrap='word', relief='flat', bd=0, highlightthickness=0,
                         height=1, cursor='arrow', takefocus=0, padx=0, pady=0)
        self.tag_configure('orange', foreground=ACCENT)
        self.bind('<Configure>', lambda e: self.fit())
        self.show(text)

    def show(self, text, fg=None):
        self.config(state='normal', **({'fg': fg} if fg else {}))
        self.delete('1.0', 'end')
        for k, part in enumerate(re.split(r'\{(.*?)\}', text)):
            self.insert('end', part, ('orange',) if k % 2 else ())
        self.config(state='disabled')
        self.fit()

    def fit(self):
        lines = self.count('1.0', 'end', 'displaylines') or (1,)
        if int(self.cget('height')) != max(1, lines[0]):
            self.config(height=max(1, lines[0]))


def light(b, on):
    """Orange box while a feature is on."""
    put(b, bg=ACCENT if on else RAISED, fg='#111' if on else TEXT, activebackground=ACCENT if on else HOVER)


def touchpad_dy(delta):
    """Vertical pixels of a <TouchpadScroll> event: the low 16 bits of its delta, signed (the high ones are dx)."""
    dy = delta & 0xffff
    return dy - 0x10000 if dy & 0x8000 else dy


def bind_touchpad(bind, act):
    """Tk 9 sends trackpad scrolling as its own event, not as <MouseWheel>; Tk 8.6 does not know the event."""
    try:
        bind('<TouchpadScroll>', lambda e: act(e, touchpad_dy(e.delta)), add='+')
    except tk.TclError:
        pass


class Knob(tk.Canvas):
    """Drag up/down, mouse wheel or arrow keys to turn; double-click resets."""
    S, H = px(62), px(90)  # dial size, whole height with the texts

    def __init__(self, parent, label, to_val, to_pos, fmt, get, put, default, color, on_change):
        super().__init__(parent, width=self.S, height=self.H, bg=BG, highlightthickness=0, takefocus=1,
                         cursor='sb_v_double_arrow')
        self.bind('<FocusIn>', lambda e: self.draw())  # the focused knob's name turns orange (keys turn it)
        self.bind('<FocusOut>', lambda e: self.draw())
        self.label, self.to_val, self.to_pos, self.fmt = label, to_val, to_pos, fmt
        self.get, self.put, self.default, self.color, self.on_change = get, put, default, color, on_change
        self.bind('<Button-1>', self.press)
        self.bind('<B1-Motion>', lambda e: self.turn(self.p0 + (self.y0 - e.y) / 150))
        self.bind('<Double-Button-1>', lambda e: self.value(self.default))
        self.bind('<MouseWheel>', lambda e: self.turn(self.to_pos(self.get()) + (0.02 if e.delta > 0 else -0.02)))
        bind_touchpad(self.bind, lambda e, dy: self.turn(self.to_pos(self.get()) + dy / 300))
        for key, d in (('<Up>', .02), ('<Right>', .02), ('<Down>', -.02), ('<Left>', -.02)):
            self.bind(key, lambda e, d=d: self.turn(self.to_pos(self.get()) + d))
        self.tip = Tip(self, 'Drag up or down, or use the wheel or the arrow keys. Double-click: back to normal.')
        self.draw()

    def press(self, e):
        self.focus_set()
        self.y0, self.p0 = e.y, self.to_pos(self.get())

    def turn(self, p):
        self.value(self.to_val(max(0.0, min(1.0, p))))

    def value(self, v):
        self.put(v)
        self.draw()
        self.on_change()

    def draw(self):
        self.delete('all')
        s, p = self.S, self.to_pos(self.get())
        cx, cy, r = s / 2 * SS, (s / 2 + px(8)) * SS, (s / 2 - px(12)) * SS
        box = (cx - r, cy - r, cx + r, cy + r)

        def paint(d):
            inner = r - px(7) * SS
            d.ellipse((cx - inner, cy - inner, cx + inner, cy + inner), fill=PANEL)
            d.arc(box, 135, 405, fill=RAISED, width=px(4) * SS)
            if p > 0.005:
                d.arc(box, 135, 135 + 270 * p, fill=self.color, width=px(4) * SS)
            ang = math.radians(135 + 270 * p)
            d.line((cx, cy, cx + (r - px(2) * SS) * math.cos(ang), cy + (r - px(2) * SS) * math.sin(ang)),
                   fill=TEXT, width=px(2) * SS)
        smooth(self, s, s + px(8), paint)
        self.create_text(s / 2, px(8), text=self.label, fill=ACCENT if self.focus_get() is self else DIM,
                         font=F['small_bold'])
        self.create_text(s / 2, self.H - px(12), text=self.fmt(self.get()), fill=TEXT, font=F['base'])
