"""The 128 kit slots of the TR-8S in the Library view, a row for each bank: what is in them, and where a kit would go."""
import tkinter as tk

from actions.sending import SCRATCH
from tr8s import songs
from window.look import ACCENT, BG, DIM, F, LINE, PANEL, RAISED, TEXT, px
from window.tips import Tip

BANKS, PADS = 8, 16
STARTERS = range(PADS)  # bank 1
# what a kit slot is for or holds: (its text, its color)
KINDS = dict(starter=('A starter', '#2f4a63'), song=('A song: there is a copy in Songs', '#52406b'),
             other=('Another kit: there is no copy in Songs', RAISED), free=('', PANEL),
             scratch=('For auditioning: replaced without asking', '#66522a'))
OLDER = '↑'  # a kit whose version in the library is newer
HELP = f"""Drag a kit onto a slot, or click a slot and press Send.
Blue: starters, in bank 1
Purple: songs
Gray: other kits, or empty when dark
Brown: slot 128, for auditioning
{OLDER} The library has a newer version"""


def cut(text, width):
    """As much of the text as fits."""
    while len(text) > 1 and F['small'].measure(text) > width:
        text = text[:-1]
    return text


class SlotMap(tk.Frame):
    def __init__(self, parent, app):
        super().__init__(parent, bg=BG)
        self.app, self.selected, self.aimed = app, None, None  # aimed: the slot a kit is dragged over
        self.canvas = tk.Canvas(self, bg=BG, highlightthickness=0, height=px(300), cursor='hand2')
        self.canvas.pack(fill='both', expand=True)
        self.kinds, self.older = {}, set()  # {slot: its kind} and the slots with an older version, as shown
        self.canvas.tip = Tip(self.canvas, self.tip_at)
        self.canvas.bind('<Configure>', lambda e: self.show())
        self.canvas.bind('<Button-1>', lambda e: self.select(self.at(e.x_root, e.y_root)))
        self.canvas.bind('<Double-1>', lambda e: self.app.send_picked())

    def layout(self):
        """(the left and top of the cells, a cell's width, its height)"""
        left, top = F['small_bold'].measure('8') + px(10), F['small_bold'].metrics('linespace') + px(2)
        return left, top, (self.canvas.winfo_width() - left) / PADS, (self.canvas.winfo_height() - top) / BANKS

    def at(self, x_root, y_root):
        """The kit slot (0-127) under this point of the screen, or None."""
        left, top, w, h = self.layout()
        x, y = x_root - self.canvas.winfo_rootx() - left, y_root - self.canvas.winfo_rooty() - top
        inside = self.canvas.winfo_viewable() and 0 <= x < w * PADS and 0 <= y < h * BANKS
        return int(y // h) * PADS + int(x // w) if inside else None

    def select(self, slot):
        self.selected = slot
        self.show()
        self.app.show_picked()

    def aim(self, slot):
        if slot != self.aimed:
            self.aimed = slot
            self.show()

    def kits(self):
        return (self.app.mem.state or {}).get('kits', [])

    def text(self, slot):
        """What is in this kit slot, for the line above the map."""
        name = next((k['name'].strip() for k in self.kits() if k['id'] == slot), '')
        return f'{songs.place(slot)}  {name.strip("-") or "empty"}' if self.kits() else songs.place(slot)

    @staticmethod
    def kind(slot, name, copied):
        """copied: the slots whose kit is in Songs."""
        if slot == SCRATCH:
            return 'scratch'
        if not name.strip('- '):
            return 'free'
        return 'starter' if slot in STARTERS else 'song' if slot in copied else 'other'

    def show(self):
        if self.canvas.winfo_width() < 20:
            return
        self.canvas.delete('all')
        left, top, w, h = self.layout()
        shelf = self.app.library.shelf
        copied = {slot for slot, copies in shelf.by_slot().items() if any(map(shelf.there, copies))}
        self.older = {slot for slot, (_, now) in self.app.sent.there(self.app.mem.state).items() if not now}
        self.show_numbers()
        for slot, name in enumerate([k['name'].strip() for k in self.kits()] or [''] * BANKS * PADS):
            kind = self.kinds[slot] = self.kind(slot, name, copied)
            box = left + slot % PADS * w, top + slot // PADS * h, w, h
            self.cell(slot, box, KINDS[kind][1], (f'{OLDER} ' if slot in self.older else '') + name.strip('-'))

    def show_numbers(self):
        left, top, w, h = self.layout()
        for bank in range(BANKS):
            self.canvas.create_text(0, top + (bank + 0.5) * h, anchor='w', text=bank + 1, fill=DIM, font=F['small_bold'])
        for pad in range(PADS):
            self.canvas.create_text(left + (pad + 0.5) * w, 0, anchor='n', text=pad + 1, fill=DIM, font=F['small_bold'])

    def cell(self, slot, box, color, name):
        x, y, w, h = box
        line, on = F['small'].metrics('linespace'), slot in (self.selected, self.aimed)
        self.canvas.create_rectangle(x + 1, y + 1, x + w - 2, y + h - 2, fill=color, outline=ACCENT if on else LINE,
                                     width=px(2) if on else 1)
        for k, text in enumerate(self.wrapped(name, w - px(9), max(1, int((h - px(6)) // line)))):
            self.canvas.create_text(x + px(5), y + px(4) + k * line, anchor='nw', text=text, fill=TEXT, font=F['small'])

    @staticmethod
    def wrapped(name, width, rows):
        """The name in at most this many lines; words that are too long are cut off."""
        lines = []
        for word in name.split():
            if lines and F['small'].measure(f'{lines[-1]} {word}') <= width:
                lines[-1] += f' {word}'
            else:
                lines.append(word)
        return [cut(text, width) for text in lines[:rows]]

    def tip_at(self, x, y):
        """What is in the kit slot at this place: the map cuts long names."""
        slot = self.at(self.canvas.winfo_rootx() + x, self.canvas.winfo_rooty() + y)
        if slot is None:
            return None
        older = '\nThe library has a newer version.' if slot in self.older else ''
        return '\n'.join(filter(None, (self.text(slot), KINDS[self.kinds[slot]][0]))) + older if slot in self.kinds else None
