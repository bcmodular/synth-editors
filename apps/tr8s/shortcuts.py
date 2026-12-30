"""The keys for what the main window does often. The ones for playing (Space, 1-0 and -) are in app.py."""
import tkinter as tk
from tkinter import ttk

from config import MAC
from listening import BUILD, LIBRARY

HELD = 0xC if MAC else 0x4  # an event's state with Control or ⌘ held


def plain(act):
    """For a letter on its own: ⌘H hides the app, not a kit."""
    return lambda e: None if e.state & HELD else act()


class Shortcuts:
    def add_shortcuts(self):
        command = 'Command' if MAC else 'Control'
        for keys, act in {
            ('<Key-s>', '<Key-S>'): self.shuffle_key,
            (f'<{command}-Key-z>',): self.back_key,
            (f'<{command}-Key-f>',): lambda e: self.list_shown().search_box.focus_set(),
            (f'<{command}-Key-1>',): lambda e: self.show_view(BUILD),
            (f'<{command}-Key-2>',): lambda e: self.show_view(LIBRARY),
        }.items():
            for key in keys:
                self.root.bind_all(key, lambda e, act=act: act(e) if self.in_main_window(e.widget) else None)

    def in_main_window(self, widget):
        """Not in another window of the app, such as the sample editor, or while the app is busy."""
        return not self.progress and isinstance(widget, tk.Misc) and widget.winfo_toplevel() is self.root

    def list_shown(self):
        return self.library if self.view == LIBRARY else self.browser

    def for_pads(self, e):
        """Is this key for the pads, and not for a name that is being typed?"""
        return self.view == BUILD and not isinstance(e.widget, ttk.Entry)

    def shuffle_key(self, e):
        if self.for_pads(e) and not e.state & HELD:
            self.shuffle_all()

    def back_key(self, e):
        if self.for_pads(e):
            self.back()
