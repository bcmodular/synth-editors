"""The keys for what the main window does often. The ones for playing (Space, 1-0 and -) are in app.py."""
import tkinter as tk
from tkinter import ttk

from config import MAC
from actions.listening import BUILD, LIBRARY

HELD = 0xC if MAC else 0x4  # an event's state with Control or ⌘ held


def plain(act):
    """For a letter on its own: ⌘H hides the app, not a kit."""
    return lambda e: None if e.state & HELD else act()


class Shortcuts:
    def add_shortcuts(self):
        command = 'Command' if MAC else 'Control'
        for key, act in {
            'z': self.undo_key,
            'f': lambda e: self.list_shown().search_box.focus_set(),
            '1': lambda e: self.show_view(BUILD),
            '2': lambda e: self.show_view(LIBRARY),
        }.items():
            self.root.bind_all(f'<{command}-Key-{key}>',
                               lambda e, act=act: act(e) if self.in_main_window(e.widget) else None)

    def in_main_window(self, widget):
        """Not in another window of the app, such as the sample editor, or while the app is busy."""
        return not self.progress and isinstance(widget, tk.Misc) and widget.winfo_toplevel() is self.root

    def list_shown(self):
        return self.library if self.view == LIBRARY else self.browser

    def pad_key(self, e, act):
        """A letter for the selected pad."""
        if self.view == BUILD and not self.several:
            plain(lambda: act(self.sel))(e)

    def undo_key(self, e):
        if self.view == BUILD and not isinstance(e.widget, ttk.Entry):  # not for a name that is being typed
            self.undo()
