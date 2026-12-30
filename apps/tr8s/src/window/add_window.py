"""Add to library: saves a kit in the library, as a project and as kit files for the SD card, with the kit's code in
every name (keep.py). A kit of built-in sounds only becomes just a project. Nothing here touches the TR-8S."""
import os
import tkinter as tk
from tkinter import messagebox, ttk

import config
from config import APP, PROJ_EXT
from kits import keep
from kits.pad_kit import PadKit
from kits.slot import KIT_MAX, SLOT_MAX, Slot
from tr8s import t8k
from window.device import base_params
from window.look import ACCENT, BG, DIM, F, TEXT, WARN, px
from window.widgets import button, place


def add_kit(app, kit):
    """Ask for the code and name, then put the kit (PadKit) in the library. True when it is there."""
    problem = why_not(app, kit)
    if problem:
        messagebox.showinfo(APP, problem)
        return False
    if not has_base(app, kit):
        return False
    kept = AddWindow(app, kit).ask()
    if not kept or not may_replace(kit, kept):
        return False
    try:
        left_out = save(app, kit, kept)
    except (OSError, ValueError) as ex:
        messagebox.showerror(APP, f'Could not add the kit to the library:\n{ex}')
        return False
    if left_out:
        messagebox.showwarning(APP, 'The kit is in the library, but not these spares:\n' + '\n'.join(left_out[:5]) +
                               '\n\nIf their drive was not connected, connect it and add the kit again.')
    return True


def why_not(app, kit):
    """What stops this kit from being added, or None."""
    if kit.empty():
        return 'The pads are empty: put a kit on them first.'
    if kit.built_in_only():
        return None  # a project only: the TR-8S cannot read a kit file without samples
    return too_big([s.nbytes() for s in kit.sampled()]) or app.cannot_be_file(kit)


def too_big(sizes):
    if sum(sizes) > KIT_MAX or max(sizes, default=0) > SLOT_MAX:
        return 'The kit is too big for a kit file (4 MB per pad, 12 MB per kit). Turn on Fit or Mono for long pads.'


def has_base(app, kit):
    """Is there a base kit, or none needed? Offers to choose one."""
    return not kit.sampled() or bool(kit.settings(base_params())) or choose_base(app)


def choose_base(app):
    """A kit file needs a base kit; offer to choose one. True when there is one now."""
    if messagebox.askokcancel(APP, 'Kits take their effects, tune and decay from a base kit, and none is chosen yet.\n\n'
                                   'Choose a .t8k file exported from your TR-8S? (Read TR-8S in the Library view also '
                                   'gives one.)'):
        app.base_from_file()
    return bool(base_params())


def kit_folder(app, kit):
    """The kit folder (library.KitFolder) the kit was made from, or None if it is not in the list now."""
    folder = os.path.dirname(kit.files[0]) if kit.files else None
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
    """Another kit's files are only replaced when the user says so."""
    if same_kit(kit.kept, kept):
        return True
    folder = config.KITS_DIR
    files = [keep.project_file(folder, kept, PROJ_EXT)]
    if kept.code:
        files += keep.kit_file(folder, kept), keep.spares_file(folder, kept, 0)
    there = [os.path.basename(f) for f in files if os.path.exists(f)]
    return not there or messagebox.askyesno(APP, f'The library already has {" and ".join(there)}. Replace?')


def spare_files(kit):
    """The kit folder's sounds that are on no pad."""
    used = {s.src for s in kit.slots}
    return [p for p in kit.files or [] if os.path.abspath(p) not in used]


def spare_slots(app, kit, names):
    """(the spares as kits: [{pad: Slot}], what is wrong with those that are not in them)."""
    kits, errors = [], []
    for pads in keep.spare_kits(spare_files(kit)):
        spares = {}
        for i, p in sorted(pads.items()):
            slot = Slot()
            error = app.put(slot, p) or too_long(slot, spares, p)
            if error:
                errors.append(error)
            else:
                spares[i] = slot
                slot.name = names.spare(slot.name)
        kits.append(spares)
    return [k for k in kits if k], errors


def too_long(slot, kit, path):
    """What to say when the kit file has no room for this spare, or None."""
    if slot.nbytes() > min(SLOT_MAX, KIT_MAX - sum(s.nbytes() for s in kit.values())):
        return f'{os.path.basename(path)}: too long for a kit file'


def save(app, kit, kept):
    """Write the files, and give the kit the names it has in the library. Returns what is wrong with the spares that were
    left out. When it fails, the kit and the library are as they were."""
    was = kit.name, kit.kept, [s.name for s in kit.slots]
    kit.meta['tags'] = tags(app, kit)
    left_out = []
    try:
        if kept.code:
            names = keep.Names(kept.code, source(app, kit)[0])
            name_pads(kit, names)
            spares, left_out = spare_slots(app, kit, names)
        kit.name, kit.kept = kept.title, kept
        if kept.code:
            write_kit(keep.kit_file(config.KITS_DIR, kept), kit)
            save_spares(kit, spares, left_out)
        kit.write(keep.project_file(config.KITS_DIR, kept, PROJ_EXT))
    except (OSError, ValueError):
        kit.name, kit.kept, names = was
        for s, name in zip(kit.slots, names):
            s.name = name
        raise
    replace_old(app, was[1], kept)
    return left_out


def replace_old(app, old, kept):
    """The kit's files of before are gone when it has another name now."""
    if old == kept or old is None:
        return
    if same_kit(old, kept):
        app.sent.moved(*(keep.project_file(config.KITS_DIR, k, PROJ_EXT) for k in (old, kept)))
        keep.remove_old(config.KITS_DIR, old, kept)


def name_pads(kit, names):
    old = kit.kept.code if kit.kept else ''
    for s in kit.sampled():
        s.name = names.pad(s.name if old == names.code else keep.without_code(s.name, old))


def save_spares(kit, spares, left_out):
    """Write the spares' kit files, in place of those from before."""
    path = lambda n: keep.spares_file(config.KITS_DIR, kit.kept, n)
    if left_out and os.path.exists(path(0)):
        return  # what was saved with every spare is better than what can be read now
    for n, pads in enumerate(spares):
        slots = [pads.get(i) or Slot() for i in range(len(t8k.SLOTS))]
        write_kit(path(n), PadKit(keep.spares_title(kit.kept, n), slots, kit.meta))
    n = len(spares)
    while os.path.exists(path(n)):  # the kit has fewer spares than it had
        keep.remove_kit(path(n))
        n += 1


def write_kit(path, kit):
    keep.write_kit(path, kit.name, kit.sounds(), **kit.file_settings(base_params()))


def save_again(kit):
    """Something was changed about a kit in the library: write its files again."""
    kit.write(kit.source)
    code = kit.kept.code if kit.kept else ''
    if code and kit.settings(base_params()):
        write_kit(keep.kit_file(config.KITS_DIR, kit.kept), kit)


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
        self.preview = tk.Label(top, bg=BG, fg=TEXT, font=F['base'], justify='left', anchor='nw', width=46, height=5,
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
            return (f'Kit:  {new.title}\nBuilt-in sounds only: it can be sent over USB. The TR-8S cannot read a kit file '
                    'without samples.')
        sound = keep.Names(new.code, source(self.app, self.kit)[0]).pad(self.kit.sampled()[0].name)
        return f'Kit:  {new.title}\nSounds:  {sound} …\n{self.spares(new.code)}'

    def spares(self, code):
        if not self.kit.files:
            return 'No spares: this kit did not come from a kit folder.'
        n = len(spare_files(self.kit))
        if not n:
            return 'No spares: every sound of the kit is on a pad.'
        return f'{n} spare{"s" if n > 1 else ""} in a kit of their own:  {code}+ …'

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
