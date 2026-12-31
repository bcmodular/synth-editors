"""The drafts, above the kit folders in the Build view."""
import time
import tkinter as tk
from tkinter import ttk

from kits import drafts
from window.look import ACCENT, BG, DIM, F, px
from window.tips import mark
from window.widgets import button

HELP = """The kits you are building. Change a kit on the pads, or lock a pad, and it becomes a draft: the kit it came from stays as it is.
Drafts are saved by themselves.
Click: go on with it
Delete: move it to the Trash
Add to library: it is finished, and leaves this list"""
ROWS = 6  # more than these scroll


class DraftList(tk.Frame):
    def __init__(self, parent, app):
        super().__init__(parent, bg=BG)
        self.app, self.shown = app, ()  # shown: the selection that is on the pads, or was put there by the app
        head = tk.Frame(self, bg=BG)
        head.pack(fill='x', pady=(0, 6))
        tk.Label(head, text='DRAFTS', bg=BG, fg=DIM, font=F['small_bold']).pack(side='left')
        mark(head, HELP).pack(side='left', padx=6)
        self.delete_button = button(head, 'Delete', self.delete)
        self.box = tk.Frame(self, bg=BG)
        tree = self.tree = ttk.Treeview(self.box, columns=('changed',), show='tree', selectmode='extended', height=1)
        tree.column('#0', width=px(180), minwidth=10)
        tree.column('changed', width=px(70), minwidth=10, stretch=False, anchor='e')
        tree.tag_configure('now', foreground=ACCENT)
        self.bar = ttk.Scrollbar(self.box, command=tree.yview)
        tree.config(yscrollcommand=self.bar.set)
        tree.pack(side='left', fill='x', expand=True)
        tree.bind('<<TreeviewSelect>>', lambda e: self.selected())
        for key in ('<Delete>', '<BackSpace>'):
            tree.bind(key, lambda e: self.delete())

    def show(self):
        """The drafts as they are on the disk now. The one on the pads is orange."""
        found = drafts.listed()
        was = set(self.tree.selection())
        self.tree.delete(*self.tree.get_children())
        for d in found:
            self.tree.insert('', 'end', iid=d.path, text=d.name or '(no name)', values=(when(d.changed),),
                             tags=('now',) if d.path == self.app.draft else ())
        self.select([d.path for d in found if d.path in was])
        self.tree.config(height=max(1, min(ROWS, len(found))))
        self.bar.pack(side='right', fill='y') if len(found) > ROWS else self.bar.pack_forget()
        self.box.pack(fill='x', pady=(0, px(12))) if found else self.box.pack_forget()
        self.delete_button.pack(side='right') if found else self.delete_button.pack_forget()

    def select(self, paths):
        """Select these without a click."""
        self.shown = tuple(paths)
        self.tree.selection_set(self.shown)

    def selected(self):
        now = self.tree.selection()
        if now != self.shown:
            self.shown = now
            if len(now) == 1:
                self.after(120, lambda: self.tree.selection() == now and self.app.open_draft(now[0]))  # not each row an arrow key passes

    def delete(self):
        paths = self.tree.selection() or ([self.app.draft] if self.app.draft else [])
        paths = [p for p in paths if self.tree.exists(p)]
        if paths:
            self.app.delete_drafts(paths)


def when(t):
    """The time for today, else the day."""
    then, now = time.localtime(t), time.localtime()
    return time.strftime('%H:%M' if then[:3] == now[:3] else '%-d %b', then)
