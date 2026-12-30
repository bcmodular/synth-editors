"""The app in a hidden window, for the tests that use one. It makes no sound, and an error message that a test does not
expect fails it."""
import time
from tkinter import messagebox

import bench  # noqa: F401  (first: it sets the paths)
import app
from sound import preview
from window import add_window, browser, kit_list


def unexpected(title, text, **how):
    raise AssertionError(f'{title}: {text}')


messagebox.askyesno = lambda *a, **k: True
messagebox.showinfo = lambda *a, **k: None
messagebox.showerror = messagebox.showwarning = unexpected
preview.play = lambda *a: None
browser.Browser.WAIT = True  # read the folders before going on

root = app.TkinterDnD.Tk()
root.withdraw()
ui = app.App(root)
ui.groove.start = lambda: ui.groove.__dict__.update(stream=True, mark=(0, time.monotonic(), 60 / ui.bpm * 8))
ui.groove.stop = lambda: setattr(ui.groove, 'stream', None)
ui.groove.close = ui.groove.stop

said, fields = [], {}  # what the app said; what to fill in when a kit is added to the library


def answer(window):
    for k, v in fields.items():
        if k != 'new':
            getattr(window, k).set(v)
    said.append(window.preview['text'])
    window.ok(new=fields.get('new', False))
    return window.result


add_window.AddWindow.ask = answer


def pick(kit):
    """Click a kit of a backup in the library."""
    ui.show_view(app.LIBRARY)
    ui.library.pick(kit_list.BACKUPS)
    ui.library.tree.selection_set(f'backup:{kit.slot}|{kit.path}')
    ui.library.hear_selected()


def rows(parent=''):
    return [ui.library.tree.item(i, 'text') for i in ui.library.tree.get_children(parent)]
