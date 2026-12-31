"""The samples of the kit that is on the pads, between the kit folders and the pads: to hear them, and to drag them onto
an instrument."""
import os
import tkinter as tk
from tkinter import ttk

import soundfile as sf

from kits import library as lib
from kits import sounds
from sound import preview
from tr8s import t8k
from window.look import BG, DIM, F, USED, px
from window.tag_box import Cover, TagBox
from window.tips import mark
from window.widgets import cut_middle, dragged

HELP = """Click: hear it
Drag it onto a pad
Double-click or Enter: load it into the selected pad
Green: it is on a pad"""


class KitSamples(tk.Frame):
    def __init__(self, parent, app):
        super().__init__(parent, bg=BG)
        self.app, self.press_at, self.shown = app, None, ()  # shown: the selection last played
        self.tags = TagBox(self, app)
        self.tags.pack(fill='x', pady=(0, px(12)))
        head = tk.Frame(self, bg=BG)
        head.pack(fill='x', pady=(0, 6))
        tk.Label(head, text='SAMPLES IN THIS KIT', bg=BG, fg=DIM, font=F['small_bold']).pack(side='left')
        mark(head, HELP).pack(side='left', padx=6)
        box = tk.Frame(self, bg=BG)
        box.pack(fill='both', expand=True)
        tree = self.tree = ttk.Treeview(box, columns=('type', 'pad'), selectmode='extended', show=('tree', 'headings'))
        for col, text, width in (('#0', 'Sample', 130), ('type', 'Type', 84), ('pad', 'Pad', 48)):
            tree.heading(col, text=text, anchor='w')
            tree.column(col, width=px(width), minwidth=10, stretch=col == '#0', anchor='w')
        tree.tag_configure('used', foreground=USED)
        bar = ttk.Scrollbar(box, command=tree.yview)
        tree.config(yscrollcommand=bar.set)
        bar.pack(side='right', fill='y')
        tree.pack(fill='both', expand=True)
        self.cover = Cover(box)
        tree.bind('<Configure>', lambda e: self.after_idle(self.fit_names))
        tree.bind('<<TreeviewSelect>>', lambda e: self.play_selected())
        tree.bind('<Double-1>', lambda e: self.load())
        tree.bind('<Return>', lambda e: self.load())
        tree.bind('<ButtonPress-1>', lambda e: setattr(self, 'press_at', (e.x_root, e.y_root)))
        tree.bind('<B1-Motion>', self.drag)
        tree.bind('<ButtonRelease-1>', self.release)

    def paths(self):
        """The kit's samples, and those on the pads that are not of it: dropped there, or of another kit."""
        kit = {os.path.abspath(p): p for p in self.app.kit or ()}
        return [*kit.values(), *(s.src for s in self.app.slots if s.src and s.src not in kit)]

    def show(self):
        """All of them by type, with the pads they are on."""
        kinds = {p: lib.categorize(p) for p in self.paths()}
        paths = tuple(sorted(kinds, key=lambda p: (sounds.TYPE_NAMES.index(kinds[p]), p.lower())))
        if paths != self.tree.get_children():
            self.tree.delete(*self.tree.get_children())
            for p in paths:
                self.tree.insert('', 'end', iid=p, values=(kinds[p], ''))
            self.fit_names()
        pads = {}
        for pad, s in zip(t8k.SLOTS, self.app.slots):
            pads.setdefault(s.src, []).append(pad)
        for p in paths:
            on = pads.get(os.path.abspath(p), ())
            self.tree.set(p, 'pad', ' '.join(on))
            self.tree.item(p, tags=('used',) if on else ())

    def fit_names(self):
        """Names that are too long lose their middle: the end often has the number that tells them apart."""
        room = self.tree.column('#0', 'width') - px(30)
        for p in self.tree.get_children():
            self.tree.item(p, text=cut_middle(os.path.splitext(os.path.basename(p))[0], room, F['base']))

    def play_selected(self):
        selected, was = self.tree.selection(), self.shown
        self.shown = selected
        if len(selected) == 1 and selected != was:
            self.play_file(selected[0])

    def play_file(self, path):
        try:
            a, sr = sf.read(path, dtype='float32', always_2d=True)
            preview.play(a[:, :2], sr)
            self.app.show_output()
        except RuntimeError:
            pass  # unreadable file: preview is best-effort

    def load(self):
        """Load into the selected pad, several samples into it and the ones after it, and select the next."""
        files, pad = self.tree.selection(), self.app.sel
        if files:
            self.app.assign(files, pad)
            self.app.select(min(pad + len(files), len(t8k.SLOTS) - 1))
        return 'break'

    def drag(self, e):
        """The pad under the pointer is selected: that is where the sample goes."""
        if not dragged(self.press_at, e):
            return
        self.tree.config(cursor='hand2')
        pad = self.app.pad_at(e.x_root, e.y_root)
        if pad is not None and pad != self.app.sel:
            self.app.select(pad)

    def release(self, e):
        self.tree.config(cursor='')
        pad = self.app.pad_at(e.x_root, e.y_root) if dragged(self.press_at, e) else None
        if pad is not None and self.tree.selection():
            self.app.assign(self.tree.selection(), pad)
            self.app.select(pad)
