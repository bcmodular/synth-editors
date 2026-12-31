"""Drafts: the first change to the kit on the pads makes it one, and it is saved by itself from then on. The kit it came from stays
as it is. Its locked pads stay when another kit is loaded (part of App)."""
import contextlib
import os
from tkinter import messagebox

import config
from actions.undoing import Step
from config import APP
from kits import drafts, trash
from tr8s import t8k

SAVE = 700  # ms after the last change


class Drafting:
    draft = None  # the file of the draft on the pads
    locked = frozenset()  # its pads that stay when a kit is loaded
    saving = None  # the timer for it
    saved = None  # what its file holds (draft_content)
    told_unsaved = False  # was it said that drafts cannot be saved?
    named, naming = 'NEW KIT', False  # the kit's name before what is typed now; is the app itself changing it?

    def change(self, what, was=None):
        """The pads are about to change, or were like `was` before: from now on they are a draft."""
        was, made = was or self.state(), None
        if not self.draft:
            made = self.draft = drafts.new_path(self.name.get())
            self.loaded = None
            self.browser.let_go()
        self.add_step(Step(what, was, made=made))

    def set_name(self, name):
        self.naming = True
        self.name.set(name)
        self.naming, self.named = False, name

    def name_typed(self):
        if self.naming or self.name.get() == self.named:
            return
        if not self.draft:
            self.change('name the kit', self.state()._replace(name=self.named))
        self.dirty, self.named = True, self.name.get()
        self.save_later()
        self.show_kept()

    # ---- saving ----

    def draft_content(self):
        """What is in the draft, to see whether that has changed."""
        pads = [(s.name, s.src, id(s.audio), s.rom, s.params()) for s in self.slots]
        return self.draft, self.name.get(), pads, {**self.meta, 'colors': list(self.meta['colors'])}, self.locked, self.kept, self.kit

    def save_later(self):
        if self.saving:
            self.root.after_cancel(self.saving)
        self.saving = self.root.after(SAVE, self.save_draft) if self.draft else None

    def save_draft(self):
        """Save the draft on the pads now, if it has changed."""
        if self.saving:
            self.root.after_cancel(self.saving)
            self.saving = None
        now = self.draft_content()
        if not self.draft or now == self.saved:
            return
        try:
            config.need_library()
            self.on_pads().write(self.draft, quick=True)
        except OSError as ex:
            if not self.told_unsaved:
                self.told_unsaved = True
                messagebox.showwarning(APP, f'This draft is not saved:\n{ex}')
            return
        self.saved, self.told_unsaved = now, False
        self.draft_list.show()

    def leave_draft(self):
        """Another kit comes on the pads. The draft stays in the list."""
        self.save_draft()
        self.draft, self.locked = None, frozenset()

    def drop_draft(self):
        """The pads are not a draft any more, and its file goes."""
        if self.draft:
            self.remove_draft(self.draft)
            self.draft, self.locked = None, frozenset()

    def remove_draft(self, path):
        self.saved = None
        with contextlib.suppress(OSError):  # it was never saved, or its drive is out: then it stays in the list
            os.remove(path)
        self.draft_list.show()

    def open_draft(self, path):
        if path != self.draft and not self.edit_kit(path):
            self.draft_list.show()

    def delete_drafts(self, paths):
        if not trash.there() and not messagebox.askyesno(APP, f'Delete {len(paths)} draft(s) for good? This cannot be undone.',
                                                         default='no'):
            return
        if self.draft in paths:
            self.save_draft()
        try:
            trash.throw_away(paths)
        except (OSError, trash.subprocess.TimeoutExpired) as ex:
            messagebox.showerror(APP, f'Could not delete the draft:\n{ex}')
        if self.draft and not os.path.exists(self.draft):  # what is on the pads stays there, but is no draft any more
            self.draft, self.locked, self.saved = None, frozenset(), None
            self.refresh()
        self.draft_list.show()

    # ---- locked pads ----

    def is_locked(self, i):
        return t8k.SLOTS[i] in self.locked

    def toggle_lock(self, i):
        pad = t8k.SLOTS[i]
        self.change(f'{"unlock" if self.is_locked(i) else "lock"} {pad}')
        self.locked ^= {pad}
        self.refresh()

    def load_around(self, kit, new, meta):
        """Put these pads of a kit of the list on the ones that are not locked. Name, colors and outputs stay the draft's."""
        free = [i for i in range(len(t8k.SLOTS)) if not self.is_locked(i)]
        pick = lambda slots: self.contents([slots[i] for i in free])
        if pick(new) == pick(self.slots):
            return
        self.change(f'load {kit.name}')
        origin = self.meta.get('origin') or (os.path.dirname(self.kit[0]) if self.kit else self.meta.get('packed'))
        mine, theirs = self.meta.get('kit'), meta.get('kit') if kit.packed else None
        settings = t8k.with_instruments(mine, theirs, free) if mine and theirs else mine or theirs
        self.meta = {**self.meta, **({'kit': settings} if settings else {}), **({'origin': origin} if origin else {})}
        self.kit, self.kit_name = kit.files, None  # its name is the draft's own now
        for i in free:
            self.slots[i].__dict__.update(new[i].__dict__)
        self.refresh()
