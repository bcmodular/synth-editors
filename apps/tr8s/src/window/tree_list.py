"""What the lists of both views share: the heading, Search, the row of types, and a tree that keeps its open folders and
its selection when it is filled again."""
import tkinter as tk
from tkinter import ttk

from window.look import ACCENT, BG, DIM, F, UNUSED, USED, px
from window.tips import mark
from window.widgets import button, ButtonBar, dragged


class TreeList(tk.Frame):
    TITLE = HELP = ''
    COLUMNS = {}  # {column: (heading, width)}, the one to go last first

    def __init__(self, parent, app):
        super().__init__(parent, bg=BG)
        self.app, self.type, self.press_at = app, None, None
        self.typing, self.shown = None, ()  # shown: the selection last previewed
        self.known = set()  # the outer rows shown so far
        self.before = None  # while a search or filter opens every folder: the folders that were open before it
        self.head = tk.Frame(self, bg=BG)
        self.head.pack(fill='x', pady=(0, 6))
        tk.Label(self.head, text=self.TITLE, bg=BG, fg=DIM, font=F['small_bold']).pack(side='left')
        mark(self.head, self.HELP).pack(side='left', padx=6)
        self.reading = tk.Label(self.head, bg=BG, fg=ACCENT, font=F['small'])
        self.reading.pack(side='left')
        self.q = tk.StringVar()
        self.q.trace_add('write', lambda *_: self.search())
        search = tk.Frame(self, bg=BG)
        search.pack(fill='x')
        ttk.Label(search, text='Search').pack(side='left', padx=(0, 6))
        self.search_box = ttk.Entry(search, font=F['base'], textvariable=self.q)
        self.search_box.bind('<Return>', lambda e: self.to_list())
        self.search_box.pack(side='left', fill='x', expand=True)
        self.chips = ButtonBar(self, BG, gap=px(2), font='small')
        self.chips.pack(fill='x', pady=6)

    def add_tree(self, name):
        """The tree with its columns. name: the heading of the first."""
        button(self, 'Close all folders', self.close_all, font=F['small']).pack(side='bottom', anchor='w', pady=(4, 8))
        box = tk.Frame(self, bg=BG)
        box.pack(fill='both', expand=True)
        tree = self.tree = ttk.Treeview(box, columns=tuple(self.COLUMNS), selectmode='extended')
        for col, text in [('#0', name), *((c, heading) for c, (heading, _) in self.COLUMNS.items())]:
            tree.heading(col, text=text, anchor='w')
            tree.column(col, minwidth=10, stretch=False, anchor='w')
        tree.bind('<Configure>', lambda e: self.fit_columns(e.width))
        tree.tag_configure('used', foreground=USED)
        tree.tag_configure('unused', foreground=UNUSED)
        bar = ttk.Scrollbar(box, command=tree.yview)
        tree.config(yscrollcommand=bar.set)
        bar.pack(side='right', fill='y')
        tree.pack(fill='both', expand=True)
        tree.bind('<<TreeviewSelect>>', lambda e: self.preview())
        tree.bind('<ButtonPress-1>', lambda e: setattr(self, 'press_at', (e.x_root, e.y_root)))

    def to_list(self):
        """From Search to what it found, for the arrow keys."""
        rows = self.tree.selection() or self.tree.get_children()
        if rows:
            self.tree.focus(rows[0])
        self.tree.focus_set()

    def columns(self):
        """The columns to show, if there is room."""
        return self.COLUMNS

    def fit_columns(self, width):
        """Columns never show cut-off text: when the list is narrow, whole columns are hidden (the last ones first) and the
        names get the rest of the width."""
        rest, shown = width - px(110), []
        for col, (_, w) in self.columns().items():
            if px(w) <= rest:
                shown.append(col)
                rest -= px(w)
                self.tree.column(col, width=px(w))
        if tuple(self.tree['displaycolumns']) != tuple(shown):
            self.tree['displaycolumns'] = shown or ''
        self.tree.column('#0', width=px(110) + rest)

    def fill_chips(self, chips):
        """chips: [(type, text), ...]"""
        self.chips.clear()
        self.chips.lit = set(map(str, self.lit()))
        for t, text in chips:
            self.chips.add(text, lambda t=t: self.pick(t), key=str(t))
        self.chips.lay()

    def lit(self):
        """The types that are on."""
        return {self.type}

    def pick(self, t):
        self.type = t
        self.fit_columns(self.tree.winfo_width())
        self.chips_fill()
        self.fill()

    def search(self):
        """Search a moment after the last key, not on each one."""
        if self.typing:
            self.after_cancel(self.typing)
        self.typing = self.after(200, self.fill)

    def words(self):
        """What is in Search."""
        return self.q.get().strip().lower().split()

    def narrowed(self):
        """Are only some of the rows shown? Then every folder is open."""
        return bool(self.words())

    def fill(self):
        self.typing = None
        was, opened = self.tree.selection(), self.to_open()
        self.tree.delete(*self.tree.get_children())
        self.add_rows(self.words())
        new = set(self.tree.get_children()) - self.known
        self.known |= new
        self.start_open(new)
        for iid in opened:
            if self.tree.exists(iid):
                self.tree.item(iid, open=True)
        self.shown = tuple(i for i in was if self.tree.exists(i))  # still selected: not a click, so no preview
        self.tree.selection_set(self.shown)

    def to_open(self):
        """The folders to open after the list is filled again: the open ones, or after a search, those from before it."""
        opened = self.opened()
        if self.narrowed():
            self.before = opened if self.before is None else self.before
        elif self.before is not None:
            opened, self.before = self.before, None
        return opened

    def opened(self, parent=''):
        """Open folders, outer ones first."""
        out = []
        for iid in self.tree.get_children(parent):
            if iid.startswith('d:') and self.tree.item(iid, 'open'):
                out += [iid, *self.opened(iid)]
        return out

    def close_all(self, parent=''):
        for iid in self.tree.get_children(parent):
            self.tree.item(iid, open=False)
            self.close_all(iid)
        if not parent:
            self.start_open(self.tree.get_children())

    def start_open(self, rows):
        """Open what is open at first in these outer rows."""

    @staticmethod
    def matches_words(text, words):
        return all(w in text.lower() for w in words)

    def files(self):
        return [i for i in self.tree.selection() if not i.startswith('d:')]

    def preview(self):
        if self.tree.selection() == self.shown:
            return
        files, self.shown = self.files(), self.tree.selection()
        if len(files) == 1:
            self.preview_one(files[0])

    def dragged(self, e):
        return dragged(self.press_at, e)
