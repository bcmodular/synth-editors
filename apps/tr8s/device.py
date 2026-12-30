"""Working with a connected TR-8S from the window: reading it, and picking one of its kits."""
import os
import tkinter as tk
from tkinter import messagebox

import config
import t8k
from config import APP
from look import ACCENT, BG, DIM, F, FIELD, PANEL, TEXT, px
from widgets import button, place


class Playing(Exception):
    """The TR-8S's own pattern is running, so nothing can be sent."""


def save_kit_params(params):
    """Keep these kit settings as the base of new kit files (written aside first: never half a file)."""
    if len(params) != t8k.KIT_SIZE:
        raise ValueError('Not the settings of a TR-8S kit')
    os.makedirs(os.path.dirname(config.KIT_PARAMS), exist_ok=True)
    tmp = config.KIT_PARAMS + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(params)
    os.replace(tmp, config.KIT_PARAMS)


class Reading:
    """The small window that shows how far reading the TR-8S is. The app keeps drawing meanwhile, but takes no clicks."""
    WIDTH = px(300)

    def __init__(self, app, parent):
        self.app, self.parent = app, parent
        top = self.top = tk.Toplevel(parent, bg=BG, padx=px(16), pady=px(14))
        top.title('TR-8S')
        top.resizable(False, False)
        top.protocol('WM_DELETE_WINDOW', lambda: None)
        self.text = tk.Label(top, text='Reading the TR-8S…', bg=BG, fg=TEXT, font=F['base'], anchor='w')
        self.text.pack(fill='x')
        self.bar = tk.Canvas(top, width=self.WIDTH, height=px(10), bg=FIELD, highlightthickness=0)
        self.bar.pack(pady=(px(8), px(8)))
        tk.Label(top, text='Nothing on the TR-8S changes.', bg=BG, fg=DIM, font=F['small'], anchor='w').pack(fill='x')

    def __enter__(self):
        self.app.reading = True  # no quitting either
        self.closing = self.parent.protocol('WM_DELETE_WINDOW')
        self.parent.protocol('WM_DELETE_WINDOW', lambda: None)
        place(self.top, self.parent)
        self.top.update()
        if self.top.winfo_viewable():
            self.top.grab_set()
        self.top.focus_set()
        return self.show

    def __exit__(self, *_):
        self.app.reading = False
        self.parent.protocol('WM_DELETE_WINDOW', self.closing)
        self.top.destroy()

    def show(self, part):
        """part: 0-1."""
        self.text.config(text=f'Reading the TR-8S… {part:.0%}')
        self.bar.delete('all')
        self.bar.create_rectangle(0, 0, self.WIDTH * part, px(10), fill=ACCENT, width=0)
        self.top.update()


def read_everything(app, parent, dev):
    with Reading(app, parent) as show:
        return dev.read_all(show)


def on_device(app, parent, work, what):
    """Open the TR-8S over USB, run work(dev), read the whole machine back and keep that as the memory snapshot.
    Problems are reported, never raised. Returns the live state, or None."""
    app.end_audition()  # one at a time, and with the audition slot's own kit back in it
    app.stop_songs()
    app.busy = True
    parent.config(cursor='watch')
    parent.update_idletasks()
    try:
        import tr8s_usb  # imported here so the app still starts without the MIDI library
        dev = tr8s_usb.TR8S()
        try:
            if dev.is_playing():
                messagebox.showerror(APP, 'Stop the TR-8S first.', parent=parent)
                return None
            work(dev)
            state = read_everything(app, parent, dev)
            if not os.path.exists(config.KIT_PARAMS):  # one-time copy from the user's own TR-8S (an empty "----" kit if any)
                k = next((k['id'] for k in state['kits'] if k['name'].strip('-') == ''), 0)
                save_kit_params(dev.get_data('kit', k))
        finally:
            dev.close()
    except Exception as ex:
        messagebox.showerror(APP, f'{what} over USB failed:\n{ex}', parent=parent)
        return None
    finally:
        app.busy = False
        parent.config(cursor='')
    app.mem.update(state)
    app.refresh()
    app.browser.chips_fill()
    app.browser.fill()
    return state


def read_device(app, parent):
    return on_device(app, parent, lambda dev: None, 'Reading the TR-8S')


def pick_slot(parent, state, name):
    """Ask which of the 128 kit slots to put the kit in; returns 0-127 or None. Suggests the slot that already
    holds a kit with this name (sending again updates it), else the last slot."""
    start = next((k['id'] for k in state['kits'] if k['name'].upper() == name.upper()), 127)
    return pick_kit(parent, state, 'Send to TR-8S: pick a kit slot',
                    f'Which kit slot should "{name}" go into? The kit now in that slot is replaced (its samples stay '
                    'on the TR-8S until you delete unused samples).', 'Send', start,
                    lambda k, top: messagebox.askyesno(APP, f'Replace kit slot {k["id"] + 1} ({k["name"]}) with '
                                                            f'"{name}"?', parent=top))


def pick_kit(parent, state, title, text, action, start, confirm=lambda k, top: True):
    """List the 128 kits on the TR-8S and return the chosen one's slot (0-127), or None. confirm(kit, window)."""
    tones = {t['id'] for t in state['tones']}
    top = tk.Toplevel(parent, bg=BG, padx=12, pady=12)
    top.title(title)
    top.transient(parent)
    tk.Label(top, bg=BG, fg=TEXT, font=F['base'], justify='left', wraplength=410,
             text=text).pack(fill='x', pady=(0, 8))
    box = tk.Listbox(top, bg=PANEL, fg=TEXT, selectbackground=ACCENT, selectforeground='#111', font=F['mono'],
                     highlightthickness=0, activestyle='none')
    for k in state['kits']:
        mine = sum(1 for t in set(k['tones']) if t in tones)
        box.insert('end', f'{k["id"] + 1:3d}  {k["name"]:<16}  ' + (f'{mine} of your samples' if mine else 'built-in'))
    box.selection_set(start)
    box.see(start)
    box.pack(fill='both', expand=True)
    result = []

    def ok():
        sel = box.curselection()
        if sel and confirm(state['kits'][sel[0]], top):
            result.append(sel[0])
            top.destroy()
    row = tk.Frame(top, bg=BG)
    row.pack(fill='x', pady=(8, 0))
    button(row, 'Cancel', top.destroy).pack(side='right')
    button(row, action, ok).pack(side='right', padx=6)
    box.bind('<Double-1>', lambda e: ok())
    place(top, parent, (px(440), px(520)))
    top.grab_set()
    top.wait_window()
    return result[0] if result else None
