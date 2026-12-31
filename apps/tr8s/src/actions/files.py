"""Opening kits in the Build view (part of App)."""
import os
from tkinter import filedialog, messagebox

import soundfile as sf

import config
from config import APP, PROJ_EXT
from kits import drafts, pad_kit
from kits.pad_kit import PadKit
from sound.dsp import RATE, safe
from tr8s import t8k


class Files:
    def on_pads(self):
        """The kit in the Build view."""
        return PadKit(self.name.get(), self.slots, self.meta, self.kit, self.kept, locked=self.locked)

    def new(self):
        self.put_on_pads(PadKit('NEW KIT', [pad_kit.Slot() for _ in t8k.SLOTS], {'colors': list(t8k.DEFAULT_COLORS)}))

    def put_on_pads(self, kit):
        """Put a kit on the pads that is not in the list of kit folders. What was there is a draft, if it was changed."""
        self.save_draft()
        self.remember(f'open {kit.name}')
        self.leave_draft()
        self.browser.let_go()
        for s, new in zip(self.slots, kit.slots):
            s.__dict__.update(new.__dict__)
        self.meta, self.kit, self.loaded, self.kept = kit.meta, kit.files, None, kit.kept
        if kit.kept:
            self.kit_name = kit.kept.title  # not typed: the next kit folder brings its own name
        if drafts.is_draft(kit.source):
            self.draft, self.locked = kit.source, kit.locked
        self.set_name(kit.name)
        self.refresh()
        self.dirty, self.saved = self.draft is not None, self.draft_content()
        self.draft_list.show()
        self.show_kept()

    def open(self, p=None):
        p = p or filedialog.askopenfilename(initialdir=config.KITS_DIR, filetypes=[
            ('Kits', f'*{PROJ_EXT} *.t8k'), ('Kit Loader project', f'*{PROJ_EXT}'), ('TR-8S kit', '*.t8k')])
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
