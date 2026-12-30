"""Keep kit: saves the kit on the pads under its genre, as a project and as kit files for the SD card, with the kit's
code in every name (keep.py). Nothing here touches the TR-8S."""
import os
import tkinter as tk
from tkinter import messagebox, ttk

import config
import keep
import t8k
from config import APP, PROJ_EXT
from look import ACCENT, BG, DIM, F, TEXT, WARN, px
from slot import KIT_MAX, SLOT_MAX, Slot
from widgets import button, place


def keep_kit(app):
    """Ask for the genre and code, then keep the kit. True when it was kept."""
    problem = why_not(app)
    if problem:
        messagebox.showinfo(APP, problem)
        return False
    if not app.kit_params() and not choose_base(app):
        return False
    kept = KeepWindow(app).ask()
    if not kept or not may_replace(app, kept):
        return False
    app.remember()
    try:
        left_out = save(app, kept)
    except (OSError, ValueError) as ex:
        app.back()
        messagebox.showerror(APP, f'Could not keep the kit:\n{ex}')
        return False
    if left_out:
        messagebox.showwarning(APP, 'The kit is kept, but not these spares:\n' + '\n'.join(left_out[:5]) +
                               '\n\nIf their drive was not connected, connect it and keep the kit again.')
    return True


def why_not(app):
    """What stops this kit from being a kit file, or None."""
    used = [s for s in app.slots if s.audio is not None]
    if any(s.nbytes() > SLOT_MAX for s in used) or sum(s.nbytes() for s in used) > KIT_MAX:
        return 'The kit is too big for a kit file (4 MB per pad, 12 MB per kit). Turn on Fit or Mono for long pads.'
    return app.cannot_be_file()


def choose_base(app):
    """A kit file needs a base kit; offer to choose one. True when there is one now."""
    if messagebox.askokcancel(APP, 'Kit files take their outputs, effects, tune and decay from a base kit, and none is '
                                   'chosen yet.\n\nChoose a .t8k file exported from your TR-8S?'):
        app.base_from_file()
    return bool(app.kit_params())


def source(app):
    """(pack, name) of the kit folder on the pads. Without one: no pack, and the name given to the kit."""
    if app.kit:
        folder = os.path.dirname(app.kit[0])
        found = next((k for k in app.browser.lib.kits if k.path == folder), None)
        return (found.pack, found.name) if found else ('', os.path.basename(folder))
    return '', app.name.get()


def may_replace(app, kept):
    """Another kit's files are only replaced when the user says so."""
    if app.kept and app.kept.code == kept.code:
        return True
    folder = config.KITS_DIR
    files = keep.project_file(folder, kept, PROJ_EXT), keep.kit_file(folder, kept), keep.spares_file(folder, kept, 0)
    there = [os.path.basename(f) for f in files if os.path.exists(f)]
    return not there or messagebox.askyesno(APP, f'{kept.genre} already has {" and ".join(there)}. Replace?')


def spare_files(app):
    """The kit folder's sounds that are on no pad."""
    used = {s.src for s in app.slots}
    return [p for p in app.kit or [] if os.path.abspath(p) not in used]


def spare_slots(app, names):
    """(the spares as kits: [{pad: Slot}], what is wrong with those that are not in them)."""
    kits, errors = [], []
    for pads in keep.spare_kits(spare_files(app)):
        kit = {}
        for i, p in sorted(pads.items()):
            slot = Slot()
            error = app.put(slot, p) or too_long(slot, kit, p)
            if error:
                errors.append(error)
            else:
                kit[i] = slot
                slot.name = names.spare(slot.name)
        kits.append(kit)
    return [k for k in kits if k], errors


def too_long(slot, kit, path):
    """What to say when the kit file has no room for this spare, or None."""
    if slot.nbytes() > min(SLOT_MAX, KIT_MAX - sum(s.nbytes() for s in kit.values())):
        return f'{os.path.basename(path)}: too long for a kit file'


def save(app, kept):
    """Name the pads and write the files. Returns what is wrong with the spares that were left out."""
    names = keep.Names(kept.code, source(app)[0])
    name_pads(app, names)
    spares, left_out = spare_slots(app, names)
    app.name.set(kept.title)
    app.kit_name, app.kept = kept.title, kept
    files = [keep.project_file(config.KITS_DIR, kept, PROJ_EXT), keep.kit_file(config.KITS_DIR, kept)]
    os.makedirs(os.path.dirname(files[0]), exist_ok=True)
    app.write_project(files[0])
    write_kit(app, files[1], kept.title, app.slots)
    app.browser.add_kit_files(files + save_spares(app, kept, spares, left_out))
    app.refresh()
    app.dirty = False
    app.show_kept()
    return left_out


def name_pads(app, names):
    old = app.kept.code if app.kept else ''
    for s in app.slots:
        if s.audio is not None:
            s.name = names.pad(s.name if old == names.code else keep.without_code(s.name, old))


def save_spares(app, kept, spares, left_out):
    """Write the spares' kit files, in place of those from before. Returns their paths."""
    path = lambda n: keep.spares_file(config.KITS_DIR, kept, n)
    if left_out and os.path.exists(path(0)):
        return []  # what was saved with every spare is better than what can be read now
    for n, kit in enumerate(spares):
        write_kit(app, path(n), keep.spares_title(kept, n), [kit.get(i) or Slot() for i in range(len(t8k.SLOTS))])
    n = len(spares)
    while os.path.exists(path(n)):  # the kit has fewer spares than it had
        keep.remove_kit(path(n))
        n += 1
    return [path(n) for n in range(len(spares))]


def write_kit(app, path, name, slots):
    keep.write_kit(path, name, [app.t8k_slot(i, s) for i, s in enumerate(slots)],
                   **{**app.meta, 'kit': app.kit_params()})


class KeepWindow:
    """Asks for the genre, code and name, filled in from the kit, and shows the names they give."""

    def __init__(self, app):
        self.app, self.kept, self.result = app, app.kept, None
        self.codes = keep.used_codes(config.KITS_DIR, PROJ_EXT)
        pack, name = source(app)
        code = self.kept.code if self.kept else keep.unused_code(keep.kit_code(pack, name), self.codes)
        if self.kept or app.name.get() not in ('NEW KIT', '', app.kit_name):  # typed: not the kit folder's
            name = app.name.get()
        self.genre = tk.StringVar(value=self.kept.genre if self.kept else app.genre)
        self.code = tk.StringVar(value=code)
        self.name = tk.StringVar(value=keep.without_code(keep.title(code, name), code))
        top = self.top = tk.Toplevel(app.root, bg=BG, padx=px(16), pady=px(14))
        top.title('Keep kit')
        top.resizable(False, False)
        top.transient(app.root)
        box = ttk.Combobox(top, textvariable=self.genre, values=keep.genres(config.KITS_DIR), width=22, font=F['base'])
        code_box = ttk.Entry(top, textvariable=self.code, width=10, font=F['base'])
        for row, (text, field) in enumerate([('Genre', box), ('Code', code_box),
                                             ('Name', ttk.Entry(top, textvariable=self.name, width=24, font=F['base']))]):
            tk.Label(top, text=text, bg=BG, fg=DIM, font=F['base']).grid(row=row, column=0, sticky='w', pady=px(3))
            field.grid(row=row, column=1, sticky='w', padx=(px(10), 0), pady=px(3))
        self.preview = tk.Label(top, bg=BG, fg=TEXT, font=F['base'], justify='left', anchor='nw', width=46, height=5,
                                wraplength=px(360))
        self.preview.grid(row=3, column=0, columnspan=2, sticky='w', pady=px(10))
        row = tk.Frame(top, bg=BG)
        row.grid(row=4, column=0, columnspan=2, sticky='e')
        button(row, 'Cancel', top.destroy).pack(side='right')
        button(row, 'Keep', self.ok, bg=ACCENT, fg='#111').pack(side='right', padx=px(6))
        for var in (self.genre, self.code, self.name):
            var.trace_add('write', lambda *_: self.show())
        top.bind('<Return>', lambda e: self.ok())
        top.bind('<Escape>', lambda e: top.destroy())
        self.show()
        place(top, app.root)
        box.focus_set()

    def choice(self):
        """What the fields say, or None while one is empty."""
        genre = keep.clean_genre(self.genre.get())
        code = keep.clean_code(self.code.get())
        return keep.Kept(genre, code, keep.title(code, self.name.get())) if genre and code else None

    def show(self):
        new = self.choice()
        problem = self.problem(new)
        self.preview.config(text=problem or self.names(new), fg=WARN if problem else TEXT)

    def problem(self, new):
        if not new:
            return 'Give a genre and a code.'
        mine = self.kept.code if self.kept else None
        if new.code != mine and new.code in self.codes:
            return (f'{new.code} is already the code of {self.codes[new.code]}. With the same code you cannot tell '
                    'their samples apart on the TR-8S.')

    def names(self, new):
        first = next(s for s in self.app.slots if s.audio is not None)
        sound = keep.Names(new.code, source(self.app)[0]).pad(first.name)
        return f'Kit:  {new.title}\nSounds:  {sound} …\n{self.spares(new.code)}'

    def spares(self, code):
        if not self.app.kit:
            return 'No spares: this kit did not come from a kit folder.'
        n = len(spare_files(self.app))
        if not n:
            return 'No spares: every sound of the kit is on a pad.'
        return f'{n} spare{"s" if n > 1 else ""} in a kit of their own:  {code}+ …'

    def ok(self):
        self.result = self.choice()
        if self.result:
            self.app.genre = self.result.genre
            self.top.destroy()

    def ask(self):
        self.top.grab_set()
        self.top.wait_window()
        return self.result
