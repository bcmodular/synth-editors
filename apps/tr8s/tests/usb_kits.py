"""Sending the kit on the pads to a simulated TR-8S (simulated.py)."""
import contextlib
from tkinter import messagebox

from bench import rng  # first: it sets the paths
from the_app import said, ui
from tr8s import t8k

SLOT = 60
messagebox.showinfo = messagebox.showerror = messagebox.askyesno = lambda title, text, **how: said.append(text) or True
messagebox.askokcancel = messagebox.askyesno


@contextlib.contextmanager
def changes(dev, *slots):
    """Only these kit slots may change, and the panel is free again afterwards."""
    before = list(dev.kits)
    yield
    assert [k for k in range(128) if dev.kits[k] != before[k]] == list(slots) and not dev.panel_locked


def send(kit):
    said.clear()
    ui.library.shelf.songs.clear()
    ui.send_kit(kit, SLOT)
    return said[-1]


def fill_pads():
    for i, s in enumerate(ui.slots):
        s.set(f'{t8k.SLOTS[i]} one', rng.uniform(-0.5, 0.5, (3000 + 500 * i, 1 + i % 2)).astype('float32'))
    ui.name.set('First')
