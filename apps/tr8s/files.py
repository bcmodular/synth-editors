"""Opening and saving: kit files and projects."""
import base64
import io
import json
import os
import zipfile
from tkinter import filedialog, messagebox

import numpy as np
import soundfile as sf

import backup
import config
import keep
import songs
import t8k
from config import APP, PROJ_EXT
from dsp import RATE, resample, safe
from slot import SLOT_KEYS


def kit_of(path):
    """The kit in one of the user's files, as a backup.Kit to audition. One with samples is only marked as such."""
    name = os.path.splitext(os.path.basename(path))[0]
    with_samples = backup.Kit(path, 0, name, [t8k.USER_TONE], [], b'')
    if not path.endswith(PROJ_EXT):
        return with_samples  # a kit file always has some
    with zipfile.ZipFile(path) as z:
        if any(n.endswith('.npy') for n in z.namelist()):
            return with_samples
        doc = json.loads(z.read('project.json'))
    tones = [rom[0] if s['rom'] is None else s['rom'] for s, rom in zip(doc['slots'], t8k.DEFAULT_ROM)]
    body = t8k.kit_body(doc['name'], tones, doc['colors'], base64.b64decode(doc.get('kit') or ''))
    return backup.Kit(path, 0, doc['name'], tones, [s['name'] for s in doc['slots']], body)


class Files:
    def confirm_discard(self):
        """True when it is fine to replace the current kit (offers to save the project first)."""
        if not self.dirty or all(s.empty() for s in self.slots):
            return True
        answer = messagebox.askyesnocancel(APP, 'Save the current kit as a project first?')
        return answer is False or (answer is True and self.save_project())

    def new(self):
        if not self.confirm_discard():
            return
        for s in self.slots:
            s.clear()
        self.meta = {'colors': list(t8k.DEFAULT_COLORS)}
        self.history.clear()
        self.kit = self.kept = None
        self.name.set('NEW KIT')
        self.refresh()
        self.dirty = False

    def open(self, p=None):
        if not self.confirm_discard():
            return
        p = p or filedialog.askopenfilename(initialdir=config.KITS_DIR, filetypes=[
            ('Projects and kits', f'*{PROJ_EXT} *.t8k'), ('Kit Loader project', f'*{PROJ_EXT}'), ('TR-8S kit', '*.t8k')])
        if not p:
            return
        self.opened(lambda: self.open_project(p) if p.lower().endswith(PROJ_EXT) else self.show_kit(*t8k.read(p)),
                    os.path.splitext(os.path.basename(p))[0], os.path.basename(p))

    def open_backup(self, kit):
        """Put a kit of a backup, the factory set or the songs (backup.Kit) on the pads."""
        load = songs.load if kit.path.endswith(songs.EXT) else backup.load
        if self.confirm_discard():
            self.opened(lambda: self.show_kit(*load(kit)), kit.name, kit.name)

    def opened(self, show, name, title):
        """Run show(), which puts a kit on the pads, and what follows it."""
        try:
            show()
            self.history.clear()
            self.to_library(name)
        except Exception as ex:
            messagebox.showerror(APP, f'Could not open {title}:\n{ex}')
        self.refresh()
        self.dirty = False
        self.show_kept()

    def show_kit(self, name, slots, meta):
        self.meta, self.kit, self.kept = meta, None, None
        self.name.set(name)
        for s, (sname, x, rate) in zip(self.slots, slots):
            if rate is None:
                s.clear()
                s.name, s.rom = sname, x
            else:
                s.set(sname, resample(x.astype('float32') / 32768, rate), lo=rate < RATE)

    def to_library(self, kit):
        """Save the opened kit's samples that have no file of their own as WAVs in Kit samples\\<kit>, and add that
        folder to the library, so they can be used in other kits. Pads then point at those files."""
        pads = [(i, s) for i, s in enumerate(self.slots) if s.audio is not None and not (s.src and os.path.exists(s.src))]
        if not pads:
            return
        d = os.path.join(config.KIT_SAMPLES, safe(kit))
        os.makedirs(d, exist_ok=True)
        for i, s in pads:
            s.src = os.path.join(d, f'{i + 1:02d} {t8k.SLOTS[i]} {safe(s.name)}.wav')
            sf.write(s.src, s.audio, RATE, subtype='FLOAT')  # float: exactly the pad's audio, nothing lost
        if os.path.normpath(d) in self.browser.roots:
            self.browser.rescan()
        else:
            self.browser.add_roots([d])

    # A project is a zip: project.json (settings, every pad parameter) + the untouched source audio as .npy,
    # so it reopens exactly as left even if the original sample files move or were never files (opened kits).

    def save_project(self):
        os.makedirs(config.KITS_DIR, exist_ok=True)
        p = filedialog.asksaveasfilename(title='Save project', defaultextension=PROJ_EXT, initialdir=config.KITS_DIR,
                                         filetypes=[('Kit Loader project', f'*{PROJ_EXT}')],
                                         initialfile=f'{safe(self.name.get())}{PROJ_EXT}')
        if not p:
            return False
        try:
            self.write_project(p)
        except OSError as ex:
            messagebox.showerror(APP, f'Could not save project:\n{ex}')
            return False
        self.dirty = False
        self.show_kept()
        return True

    def write_project(self, p):
        b64 = lambda b: base64.b64encode(b).decode() if b else None
        doc = dict(version=2, name=self.name.get(), colors=self.meta['colors'],
                   kit=b64(self.meta.get('kit')), devid=b64(self.meta.get('devid')), base=self.meta.get('base'),
                   kept=self.kept, kit_files=self.kit,  # the kit folder it came from: for Shuffle and the spares
                   slots=[{k: getattr(s, k) for k in SLOT_KEYS} for s in self.slots])
        tmp = p + '.tmp'  # write aside, then swap, so a failed save never destroys the previous project
        with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('project.json', json.dumps(doc))
            for i, s in enumerate(self.slots):
                if s.audio is not None:
                    buf = io.BytesIO()
                    np.save(buf, s.audio)
                    z.writestr(f'pad{i}.npy', buf.getvalue())
        os.replace(tmp, p)

    def open_project(self, p):
        with zipfile.ZipFile(p) as z:
            doc = json.loads(z.read('project.json'))
            audio = {i: np.load(io.BytesIO(z.read(f'pad{i}.npy')), allow_pickle=False)
                     for i in range(11) if f'pad{i}.npy' in z.namelist()}
        unb64 = lambda s: base64.b64decode(s) if s else None
        self.meta = {k: v for k, v in dict(colors=doc['colors'], kit=unb64(doc.get('kit')),
                                          devid=unb64(doc.get('devid')), base=doc.get('base')).items() if v is not None}
        self.name.set(doc['name'])
        self.kit, self.kept = doc.get('kit_files'), keep.Kept(*doc['kept']) if doc.get('kept') else None
        if self.kept:
            self.kit_name = self.kept.title  # not typed: the next kit folder brings its own name
        for i, (s, d) in enumerate(zip(self.slots, doc['slots'])):
            s.clear()
            s.audio = audio.get(i)
            for k in SLOT_KEYS:
                if k in d:
                    setattr(s, k, d[k])
            s.fit = s.fit or d.get('cut', False)  # projects from before Fit had a tail Cut toggle
