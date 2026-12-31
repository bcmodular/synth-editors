"""Choosing the folder the library is in, and moving the library there (part of App)."""
import contextlib
import os
from tkinter import filedialog, messagebox

import config
from config import APP
from kits import relocate


def short(path):
    """The path as people write it: '~/Documents/…'."""
    home = os.path.expanduser('~')
    return '~' + path[len(home):] if path.startswith(home + os.sep) else path


class LibraryFolder:
    def choose_library(self):
        self.save_draft()
        picked = filedialog.askdirectory(title=f'Where should the library be? Now: {short(config.KITS_DIR)}')
        if not picked:
            return
        old, new = config.KITS_DIR, relocate.destination(picked)
        if relocate.within(new, old):
            return messagebox.showinfo(APP, f'The library is in {short(old)} already. Pick a folder outside it.')
        instead = self.instead_of_moving(old, new)
        if instead:
            if messagebox.askyesno(APP, instead, default='no'):
                self.switch_library(new)
        elif messagebox.askokcancel(APP, f'Move the library to {short(new)}?\n\nYour kits, songs and drafts go from '
                                         f'{short(old)} to there.'):
            self.move_library(old, new)

    @staticmethod
    def instead_of_moving(old, new):
        """The question to ask when the library can't be moved there."""
        if relocate.is_library(new):
            return (f'{short(new)} has a library already. Use that one?\n\nThe kits in {short(old)} stay there, and are '
                    'not in the list any more.')
        if not config.library_there():
            return (f'{short(old)} is not connected, so nothing can be moved from it. Start an empty library in '
                    f'{short(new)}?')
        return None

    def move_library(self, old, new):
        """Copy everything, use it, and only then remove the old files."""
        self.end_audition()
        self.stop_songs()  # it may be writing a copy of a song
        self.root.config(cursor='watch')
        self.root.update_idletasks()
        try:
            found = relocate.copy(old, new)
            if not self.switch_library(new, found):
                relocate.remove(new, found)
                return
            left = relocate.remove(old, found)
            relocate.clear(old)
        except OSError as ex:
            return messagebox.showerror(APP, f'The library was not moved, and is still in {short(old)}:\n{ex}')
        finally:
            self.root.config(cursor='')
        also = f'\n\nOther files are still in {short(old)}.' if os.path.exists(old) else ''
        messagebox.showinfo(APP, f'The library is in {short(new)} now.' +
                            (f'\n\nThese old files could not be removed: {", ".join(left[:5])}' if left else also))

    def switch_library(self, new, moved=()):
        """Use the library in this folder. moved: the files that came along from the one of before. False: it failed,
        and the old one is still used."""
        old, old_samples = config.KITS_DIR, config.KIT_SAMPLES
        self.end_audition()
        self.stop_songs()
        config.use_library(new)
        try:
            os.makedirs(new, exist_ok=True)
            self.save_settings()
        except OSError as ex:
            config.use_library(old)
            messagebox.showerror(APP, f'The library is still in {short(old)}:\n{ex}')
            return False
        if moved:
            with contextlib.suppress(OSError):  # the library is in its new place already; they are saved again later
                self.sent.moved_all({os.path.join(old, f): os.path.join(new, f) for f in moved})
            with contextlib.suppress(OSError):
                self.uploads.moved(old_samples, config.KIT_SAMPLES)
            self.follow_files(old + os.sep, new + os.sep)
        else:
            self.kept, self.draft, self.locked = None, None, frozenset()  # not in this library, nor are those Undo would bring
            self.history.clear()
            self.show_undo()
        self.library.shelf.folder = config.SONGS_DIR
        self.library.shelf.scan()
        self.library.show_bar()  # its help says where the library is
        self.changed.clear()
        self.picked = None
        self.show_kept()
        self.draft_list.show()
        self.tr8s_changed()
        return True

    def follow_files(self, old, new):
        """The draft on the pads and the samples of an opened kit have moved too."""
        now = lambda p: new + p[len(old):] if p and p.startswith(old) else p
        pads = [s.__dict__ for s in self.slots] + [pad for step in self.history for pad in step.pad_dicts()]
        for pad in pads:
            pad['src'] = now(pad['src'])
        self.kit = self.kit and list(map(now, self.kit))
        self.draft, self.saved = now(self.draft), None
        self.history = [step.moved(now) for step in self.history]
        self.samples_list.show()
