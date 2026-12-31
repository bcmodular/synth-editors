"""Add to library: saves a kit in the library, with the kit's code in the names of its sounds (keep.py). Nothing here
touches the TR-8S."""
import os
import tkinter as tk
from tkinter import messagebox, ttk

import config
from config import APP, PROJ_EXT
from kits import keep
from window.look import ACCENT, BG, DIM, F, TEXT, WARN, px
from window.widgets import button, place


def add_kit(app, kit):
    """Ask for the code and name, then put the kit (PadKit) in the library. True when it is there."""
    if kit.empty():
        messagebox.showinfo(APP, 'The pads are empty: put a kit on them first.')
        return False
    if not config.library_there():
        messagebox.showinfo(APP, f'The library folder is not connected: {config.KITS_DIR}')
        return False
    kept = AddWindow(app, kit).ask()
    if not kept or not may_replace(kit, kept):
        return False
    try:
        save(app, kit, kept)
    except (OSError, ValueError) as ex:
        messagebox.showerror(APP, f'Could not add the kit to the library:\n{ex}')
        return False
    return True


def kit_folder(app, kit):
    """The kit folder or kit of a pack (library.KitFolder) the kit was made from, or None if it is not in the list now."""
    folder = kit.meta.get('origin') or (os.path.dirname(kit.files[0]) if kit.files else kit.meta.get('packed'))
    return next((k for k in app.browser.lib.kits if k.path == folder), None)


def source(app, kit):
    """(pack, name) of the kit folder the kit was made from. Without one: no pack, and the name given to the kit."""
    found = kit_folder(app, kit)
    if found:
        return found.pack, found.name
    return '', os.path.basename(os.path.dirname(kit.files[0])) if kit.files else kit.name


def tags(app, kit):
    """The tags the kit has in the library: those of its kit folder now, or without that, those it had."""
    found = kit_folder(app, kit)
    if found:
        return list(found.marks.tags)
    return kit.meta.get('tags') if kit.kept else None


def same_kit(old, new):
    """Is this the kit from before, added again? Its code tells, or without one, all of it."""
    return old == new or bool(old and new.code) and old.code == new.code


def may_replace(kit, kept):
    """Another kit is only replaced when the user says so."""
    if same_kit(kit.kept, kept):
        return True
    there = os.path.exists(keep.project_file(config.KITS_DIR, kept, PROJ_EXT))
    return not there or messagebox.askyesno(APP, f'The library already has {kept.title}. Replace?')


def save(app, kit, kept):
    """Write the project, and give the kit the names it has in the library. When it fails, both are as they were."""
    was = kit.name, kit.kept, [s.name for s in kit.slots]
    kit.meta['tags'] = tags(app, kit)
    if kept.code:
        name_pads(kit, keep.Names(kept.code, source(app, kit)[0]))
    kit.name, kit.kept = kept.title, kept
    try:
        kit.write(keep.project_file(config.KITS_DIR, kept, PROJ_EXT))
    except (OSError, ValueError):
        kit.name, kit.kept, names = was
        for s, name in zip(kit.slots, names):
            s.name = name
        raise
    replace_old(app, was[1], kept)


def replace_old(app, old, kept):
    """The kit's project of before is gone when it has another name now."""
    if old == kept or old is None:
        return
    if same_kit(old, kept):
        app.sent.moved(*(keep.project_file(config.KITS_DIR, k, PROJ_EXT) for k in (old, kept)))
        keep.remove_old(config.KITS_DIR, old, kept)


def name_pads(kit, names):
    old = kit.kept.code if kit.kept else ''
    for s in kit.sampled():
        s.name = names.pad(s.name if old == names.code else keep.without_code(s.name, old))


class AddWindow:
    """Asks for the code and name, filled in from the kit, and shows the names they give."""

    def __init__(self, app, kit):
        self.app, self.kit, self.kept, self.result = app, kit, kit.kept, None
        self.samples = bool(kit.sampled())  # without them there is nothing to give a code
        self.codes = keep.used_codes(config.KITS_DIR, PROJ_EXT)
        code, name = self.suggestion() if self.samples else ('', kit.name)
        self.code, self.name = tk.StringVar(value=code), tk.StringVar(value=name)
        top = self.top = tk.Toplevel(app.root, bg=BG, padx=px(16), pady=px(14))
        top.title('Add to library')
        top.resizable(False, False)
        top.transient(app.root)
        name = ttk.Entry(top, textvariable=self.name, width=24, font=F['base'])
        fields = [('Name', name)]
        if self.samples:
            fields.insert(0, ('Code', ttk.Entry(top, textvariable=self.code, width=10, font=F['base'])))
        for row, (text, field) in enumerate(fields):
            tk.Label(top, text=text, bg=BG, fg=DIM, font=F['base']).grid(row=row, column=0, sticky='w', pady=px(3))
            field.grid(row=row, column=1, sticky='w', padx=(px(10), 0), pady=px(3))
        self.preview = tk.Label(top, bg=BG, fg=TEXT, font=F['base'], justify='left', anchor='nw', width=46, height=3,
                                wraplength=px(360))
        self.preview.grid(row=3, column=0, columnspan=2, sticky='w', pady=px(10))
        row = tk.Frame(top, bg=BG)
        row.grid(row=4, column=0, columnspan=2, sticky='e')
        button(row, 'Cancel', top.destroy).pack(side='right')
        again = bool(self.kept and self.samples)  # from the library: with its code it is the same kit, else a new one
        if again:
            button(row, 'Save as a new kit', lambda: self.ok(new=True)).pack(side='right', padx=(px(6), 0))
        button(row, 'Update' if again else 'Add', self.ok, bg=ACCENT, fg='#111').pack(side='right', padx=px(6))
        for var in (self.code, self.name):
            var.trace_add('write', lambda *_: self.show())
        top.bind('<Return>', lambda e: self.ok())
        top.bind('<Escape>', lambda e: top.destroy())
        self.show()
        place(top, app.root)
        name.focus_set()
        name.select_range(0, 'end')

    def suggestion(self):
        """(code, name without it) for a kit with samples."""
        pack, name = source(self.app, self.kit)
        code = self.kept.code if self.kept else ''
        code = code or keep.unused_code(keep.kit_code(pack, name), self.codes)
        if self.kept or self.kit.name not in ('NEW KIT', '', self.app.kit_name):  # typed: not the kit folder's
            name = self.kit.name
        return code, keep.without_code(keep.title(code, name), code)

    def choice(self):
        """What the fields say, or None while one is empty."""
        code = keep.clean_code(self.code.get())
        title = keep.title(code, self.name.get()) if self.samples else self.name.get().strip()[:keep.NAME_MAX].strip()
        return keep.Kept(code, title) if title and (code or not self.samples) else None

    def show(self):
        new = self.choice()
        problem = self.problem(new)
        self.preview.config(text=problem or self.names(new), fg=WARN if problem else TEXT)

    def problem(self, new):
        if not new:
            return 'Give a code and a name.' if self.samples else 'Give a name.'
        mine = self.kept.code if self.kept else None
        if new.code != mine and new.code in self.codes:
            return (f'{new.code} is already the code of {self.codes[new.code]}. With the same code you cannot tell '
                    'their samples apart on the TR-8S.')

    def names(self, new):
        if not self.samples:
            return f'Kit:  {new.title}'
        sound = keep.Names(new.code, source(self.app, self.kit)[0]).pad(self.kit.sampled()[0].name)
        return f'Kit:  {new.title}\nSounds:  {sound} …'

    def ok(self, new=False):
        """new: not the kit from before, so not its code either."""
        if new and keep.clean_code(self.code.get()) == self.kept.code:
            self.code.set(keep.unused_code(self.kept.code, {*self.codes, self.kept.code}))
        self.result = self.choice()
        if self.result:
            self.top.destroy()

    def ask(self):
        self.top.grab_set()
        self.top.wait_window()
        return self.result
