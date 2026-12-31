"""Putting samples, kit folders and kits of packs on the pads, Shuffle and Back."""
import os
from tkinter import filedialog, messagebox

from config import APP
from kits import library as lib
from kits import kit_marks, pad_kit, shuffled, sounds
from kits.slot import Slot
from sound.dsp import folder_hits, is_audio, load_audio, safe
from tr8s import pack, t8k


class Trying:
    def assign(self, paths, start=None):
        if not paths:
            return messagebox.showinfo(APP, 'No WAV, AIFF or FLAC files found.')
        free = range(start, 11) if start is not None else self.free_pads()
        errors = [f'{len(paths) - len(free)} file(s) skipped: no free pads'] if len(paths) > len(free) else []
        known = []
        self.remember()
        for i, p in zip(free, paths):
            error = self.put(self.slots[i], p)
            if error:
                errors.append(error)
            else:
                known += self.known(i, p)
        self.refresh()
        self.warn(errors)
        if known:
            messagebox.showinfo(APP, 'Already on the TR-8S:\n' + '\n'.join(known) + '\n\nThese pads got the same '
                                     'settings as their TR-8S copy, so sending re-uses them and costs no memory.\n\n'
                                     'Changing anything on them (start / end marker, fades, filters, Volume, '
                                     'Normalize, Mono, 22.05 kHz, Fit) makes a different sample: the TR-8S would store it '
                                     'again as a near-duplicate and use more memory. Pads show ⚠ when that happens.')

    def free_pads(self):
        return [i for i, s in enumerate(self.slots) if s.empty()]

    @staticmethod
    def warn(errors):
        if errors:
            messagebox.showwarning(APP, '\n'.join(errors))

    def known(self, i, path):
        """A line for a pad whose sample is already on the TR-8S, in a list; else none."""
        versions = self.device_status(self.slots[i])[0]
        return [f'  {t8k.SLOTS[i]}: {os.path.basename(path)} (US {v["id"] - t8k.USER_TONE + 1})' for v in versions[-1:]]

    def drop(self, e, i):
        paths = []
        for p in self.root.tk.splitlist(e.data):
            paths += sorted(os.path.join(p, f) for f in os.listdir(p)) if os.path.isdir(p) else [p]
        self.assign([p for p in paths if is_audio(p)], i)
        return e.action

    def load_folder(self):
        d = filedialog.askdirectory(title='Load samples from folder')
        if not d:
            return
        free = self.free_pads()
        pads = sounds.place([os.path.join(d, f) for f in sorted(os.listdir(d)) if is_audio(f)], free, True)
        if not pads:
            return messagebox.showinfo(APP, 'No WAV, AIFF or FLAC files found.' if free else 'No free pads.')
        self.remember()
        if len(free) == len(self.slots):
            self.kit, self.loaded, self.kept = folder_hits(d), None, None
        errors = self.put_all(self.slots, pads)
        self.refresh()
        self.warn(errors)

    def put_all(self, slots, pads):
        """Load {pad: path} into these slots. Returns what went wrong."""
        return [e for i, p in sorted(pads.items()) if (e := self.put(slots[i], p))]

    def put(self, slot, path):
        """Load a sample into a slot, as mono: drum sounds rarely need more, and stereo takes twice the memory. Returns
        what went wrong (then the slot is as it was), or None."""
        try:
            audio = load_audio(path)
        except Exception as ex:  # any damaged or missing file
            return f'{os.path.basename(path)}: {ex}'
        slot.set(os.path.splitext(os.path.basename(path))[0], audio, src=os.path.abspath(path))
        slot.mono = audio.shape[1] > 1
        self.use_device_settings(slot)  # already on the TR-8S: same settings, so it is re-used

    def state(self):
        """What Back returns to."""
        return [dict(s.__dict__) for s in self.slots], self.name.get(), self.kit_name, self.kit, self.loaded, self.kept, self.meta

    def remember(self, was=None):
        """Keep the pads as they are now (or were), for Back. Pad audio is never modified, so copies share it."""
        self.history.append(was or self.state())
        del self.history[:-100]

    def back(self):
        if self.history:
            now = self.loaded
            pads, name, self.kit_name, self.kit, self.loaded, self.kept, self.meta = self.history.pop()
            if shuffled.differ(now, self.loaded):
                self.save_shuffle(lambda: kit_marks.write_pads(now.path, self.loaded.pads))
            for s, was in zip(self.slots, pads):
                s.__dict__.update(was)
            self.name.set(name)
            self.refresh()

    def load_kit(self, kit):
        """Put a kit folder, or a kit of a pack, on the pads in place of what is there. Back returns to that."""
        loaded, new, meta, errors = self.of_pack(kit) if kit.packed else self.of_folder(kit)
        if all(s.empty() for s in new):
            return messagebox.showerror(APP, f'Could not load the kit "{kit.name}". Is its drive connected?\n\n' +
                                        '\n'.join(errors[:3]))
        if (self.contents(new), meta.get('kit')) == (self.contents(self.slots), self.meta.get('kit')):
            return  # a double-click: its first click loaded it
        self.remember()
        self.kit, self.loaded, self.kept, self.meta = kit.files, loaded, None, meta
        for s, n in zip(self.slots, new):
            s.__dict__.update(n.__dict__)
        if self.name.get() in ('NEW KIT', self.kit_name):  # never over a name the user typed
            self.kit_name = kit.name if kit.packed else safe(kit.name).upper()[:16].strip()
            self.name.set(self.kit_name)
        self.refresh()
        self.warn(errors)

    def of_folder(self, kit):
        """(what is kept in it, pads, meta, errors) for a kit folder: its sounds on the pads that suit them, or where Shuffle left
        them, with the settings there are."""
        loaded, placed = shuffled.load(kit)
        new = [Slot() for _ in t8k.SLOTS]
        errors = self.put_all(new, placed)
        return loaded, new, self.own_meta(), errors

    def of_pack(self, kit):
        """(None, pads, meta, errors) for a kit of a pack: as it is there, with its own colors and settings."""
        file, place, _ = kit.packed
        try:
            packed = pad_kit.load(pack.kit(file, place))
        except (OSError, ValueError) as ex:
            return None, [Slot() for _ in t8k.SLOTS], self.meta, [str(ex)]
        return None, packed.slots, {**packed.meta, 'packed': kit.path, 'before': self.own_meta()}, []

    def own_meta(self):
        """The settings that a kit folder gets: never those of a pack's kit that was clicked before it."""
        return self.meta.get('before', self.meta)

    @staticmethod
    def contents(slots):
        """What is on the pads, to compare."""
        return [(s.src, s.rom, s.params()) for s in slots]

    def shuffle(self, i):
        """Give pad i another sample of its type: the next one of the kit. An empty pad gets the type it is for."""
        new, kind = self.another(i)
        if not new:
            return messagebox.showinfo(APP, f'No other {kind.lower()} of this kit could be loaded. Is its drive connected?')
        self.remember()
        self.slots[i].__dict__.update(new.__dict__)
        self.save_shuffle(lambda: self.keep_shuffle(i))
        self.refresh()
        self.hear(i)

    def keep_shuffle(self, i):
        if self.loaded:
            self.loaded = shuffled.keep(self.loaded, self.kit, i, self.slots[i].src)

    def save_shuffle(self, save):
        """Write to the kit's folder. One that cannot be written to is said once: shuffling goes on without it."""
        try:
            save()
        except (OSError, ValueError) as ex:
            if self.loaded.path not in self.unsaved:
                self.unsaved.add(self.loaded.path)
                self.warn([f'Shuffles of this kit are not saved: {kit_marks.FILE} in its folder cannot be written.', str(ex)])

    def unshuffle(self, kits):
        """Forget the shuffles kept in these kit folders. The one on the pads gets its own samples again; Back undoes that."""
        for kit in kits:
            try:
                kit_marks.write_pads(kit.path, {})
            except (OSError, ValueError) as ex:
                self.warn([f'{kit.name}: {ex}'])
            if self.loaded and self.loaded.path == kit.path:
                self.load_kit(kit)

    def hear(self, i):
        """Select a pad that changed, and play it unless a pattern does."""
        self.select(i)
        if not self.pattern_on():
            self.play(i)

    def another(self, i):
        """(a slot with another sample for pad i, or None; its type). Keeps the pad's 22.05 kHz, Fit and,
        if its own sample is in stereo, its choice of Mono."""
        src = self.slots[i].src or ''
        near = sorted(self.near(i), key=lambda p: (p <= src, p))  # on from the one it has, so that every one comes by
        return self.first_good(near[:5], self.slots[i]), self.kind(i)

    def kind(self, i):
        """The type of sound on pad i, or if it has no sample, the type the pad is for."""
        s = self.slots[i]
        return s.type if s.audio is not None else sounds.PAD_TYPES[t8k.SLOTS[i]]

    def first_good(self, paths, s):
        """A slot with the first of these samples that loads (a file may be gone or damaged), for the pad `s`, or None."""
        for p in paths:
            new = Slot()
            if not self.put(new, p):
                self.same_switches(new, s)
                return new

    def same_switches(self, new, s):
        """Give a sample the switches of the pad it goes to. Off for Mono only counts if that pad's sample is stereo."""
        if self.device_status(new)[0]:
            return  # it has the settings of its copy on the TR-8S
        stereo = s.audio is not None and s.audio.shape[1] > 1
        new.mono, new.lo, new.fit = s.mono if stereo else s.mono or new.mono, s.lo, s.fit

    def has_spare(self, i):
        """Can Shuffle offer this pad anything?"""
        return bool(self.near(i))

    def near(self, i):
        """The kit's samples of this type that are not on a pad yet, or if there are none, of a similar type. Without a
        kit: those next to the pad's own sample."""
        pad, spare = t8k.SLOTS[i], self.spare(i)
        same = dict.fromkeys((self.kind(i), sounds.PAD_TYPES[pad]))
        near = [p for k in same for p in self.same_height(i, spare.get(k, []))]
        return near or [p for k in sounds.SIMILAR.get(pad, ()) for p in spare.get(k, [])]

    def spare(self, i):
        """{type: paths} of the kit's samples that are not on a pad, or without a kit, of those next to pad i's own."""
        used, spare = {s.src for s in self.slots}, {}
        for p in self.kit or self.beside(self.slots[i].src):
            if os.path.abspath(p) not in used:
                spare.setdefault(lib.categorize(p), []).append(p)
        return spare

    @staticmethod
    def beside(src):
        """The samples in the same folder as this one."""
        folder = os.path.dirname(src or '')
        return folder_hits(folder) if os.path.isdir(folder) else []

    def same_height(self, i, paths):
        """Low toms stay low: those named as this pad's height, or else those whose name does not say."""
        s, pad = self.slots[i], t8k.SLOTS[i]
        want = s.src and sounds.height(s.src) or pad
        height = {p: sounds.height(p) if lib.categorize(p) == 'Tom' else want for p in paths}
        return [p for p in paths if height[p] == want] or [p for p in paths if height[p] is None]
