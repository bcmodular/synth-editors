"""Opening and saving kits in the Build view (part of App)."""
import os
from tkinter import filedialog, messagebox

import soundfile as sf

import config
from config import APP, PROJ_EXT
from kits import keep, pad_kit
from kits.pad_kit import PadKit
from sound.dsp import RATE, safe
from tr8s import t8k


class Files:
    def on_pads(self):
        """The kit in the Build view."""
        return PadKit(self.name.get(), self.slots, self.meta, self.kit, self.kept)

    def confirm_discard(self):
        """True when it is fine to replace the current kit (offers to save it first)."""
        if not self.dirty or all(s.empty() for s in self.slots):
            return True
        answer = messagebox.askyesnocancel(APP, 'Save the kit in Build as a draft first?')
        return answer is False or (answer is True and self.save_project())

    def new(self):
        if self.confirm_discard():
            self.put_on_pads(PadKit('NEW KIT', [pad_kit.Slot() for _ in t8k.SLOTS], {'colors': list(t8k.DEFAULT_COLORS)}))

    def put_on_pads(self, kit):
        for s, new in zip(self.slots, kit.slots):
            s.__dict__.update(new.__dict__)
        self.meta, self.kit, self.kept = kit.meta, kit.files, kit.kept
        if kit.kept:
            self.kit_name = kit.kept.title  # not typed: the next kit folder brings its own name
        self.name.set(kit.name)
        self.history.clear()
        self.refresh()
        self.dirty = False
        self.show_kept()

    def open(self, p=None):
        p = p or filedialog.askopenfilename(initialdir=self.drafts(), filetypes=[
            ('Drafts and kits', f'*{PROJ_EXT} *.t8k'), ('Kit Loader project', f'*{PROJ_EXT}'), ('TR-8S kit', '*.t8k')])
        if p:
            self.edit_kit(p)

    def edit_kit(self, source):
        """Put a kit on the pads: a file, or one of a set (see pad_kit.load). True when it is there."""
        title = os.path.basename(source) if isinstance(source, str) else source.name
        try:
            kit = pad_kit.load(source)
        except Exception as ex:  # any damaged file
            messagebox.showerror(APP, f'Could not open {title}:\n{ex}')
            return False
        if kit.built_in_only():
            messagebox.showinfo(APP, f'{title} has built-in sounds only: those are on the TR-8S, and are changed there. The '
                                     'Build view is for kits of samples.')
            return False
        if not self.confirm_discard():
            return False
        self.put_on_pads(kit)
        self.samples_to_files(kit)
        return True

    def samples_to_files(self, kit):
        """Save the opened kit's samples that have no file of their own as WAVs in Kit samples/<kit>, and list them beside
        the pads. Pads then point at those files."""
        pads = [(i, s) for i, s in enumerate(self.slots) if s.no_file()]
        if not pads:
            return
        d = os.path.join(config.KIT_SAMPLES, safe(kit.name))
        try:
            config.need_library()
            os.makedirs(d, exist_ok=True)
            for i, s in pads:
                s.src = self.as_file(s, os.path.join(d, f'{i + 1:02d} {t8k.SLOTS[i]} {safe(s.name)}.wav'))
        except (OSError, RuntimeError) as ex:
            messagebox.showerror(APP, f'The samples of {kit.name} could not be saved as files:\n{ex}')
        self.kit = self.kit or [s.src for _, s in pads if s.src]
        self.samples_list.show()

    @staticmethod
    def as_file(slot, path):
        sf.write(path, slot.audio, RATE, subtype='FLOAT')  # float: exactly the pad's audio, nothing lost
        return path

    @staticmethod
    def drafts():
        return os.path.join(config.KITS_DIR, keep.DRAFTS)

    def save_project(self):
        """Save the kit as it is now, to go on with later. The library only has kits that are finished."""
        if config.library_there():  # else the draft can go somewhere else
            os.makedirs(self.drafts(), exist_ok=True)
        p = filedialog.asksaveasfilename(title='Save draft', defaultextension=PROJ_EXT, initialdir=self.drafts(),
                                         filetypes=[('Kit Loader project', f'*{PROJ_EXT}')],
                                         initialfile=f'{safe(self.name.get())}{PROJ_EXT}')
        if not p:
            return False
        try:
            self.on_pads().write(p)
        except OSError as ex:
            messagebox.showerror(APP, f'Could not save the draft:\n{ex}')
            return False
        self.dirty = False
        self.show_kept()
        return True
