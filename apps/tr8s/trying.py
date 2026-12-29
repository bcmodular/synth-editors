"""Putting samples and kit folders on the pads, Shuffle and Back."""
import os
import random
from tkinter import filedialog, messagebox

import library as lib
import sounds
import t8k
from browser import Browser
from config import APP
from dsp import folder_hits, is_audio, load_audio, safe
from slot import Slot


class Trying:
    def assign(self, paths, start=None):
        if not paths:
            return messagebox.showinfo(APP, 'No WAV, AIFF or FLAC files found.')
        free = range(start, 11) if start is not None else self.free_pads()
        errors = [f'{len(paths) - len(free)} file(s) skipped: no free pads'] if len(paths) > len(free) else []
        known = []
        self.remember()
        for i, p in zip(free, paths):
            if p.startswith(Browser.TR8S):  # a sample on the TR-8S: the pad plays it as it is (USB only)
                self.use_tone(i, int(p[len(Browser.TR8S):]))
                continue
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

    def use_tone(self, i, tone):
        """Give pad i a sample that is on the TR-8S."""
        t = next(t for t in self.mem.state['tones'] if t['id'] == tone)
        self.slots[i].clear()
        self.slots[i].name, self.slots[i].rom = t['name'], t['id']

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
            self.kit, self.kept = folder_hits(d), None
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
        return [dict(s.__dict__) for s in self.slots], self.name.get(), self.kit_name, self.kit, self.kept

    def remember(self, was=None):
        """Keep the pads as they are now (or were), for Back. Pad audio is never modified, so copies share it."""
        self.history.append(was or self.state())
        del self.history[:-100]

    def back(self):
        if self.history:
            pads, name, self.kit_name, self.kit, self.kept = self.history.pop()
            for s, was in zip(self.slots, pads):
                s.__dict__.update(was)
            self.name.set(name)
            self.refresh()

    def load_kit(self, kit):
        """Put a kit folder's sounds on the pads that suit them, in place of what is there. Back returns to that."""
        new = [Slot() for _ in t8k.SLOTS]
        errors = self.put_all(new, sounds.place(kit.files))
        if all(s.audio is None for s in new):
            return messagebox.showerror(APP, f'Could not load the kit "{kit.name}". Is its drive connected?\n\n' +
                                        '\n'.join(errors[:3]))
        if self.contents(new) == self.contents(self.slots):
            return  # a double-click: its first click loaded it
        self.remember()
        self.kit, self.kept = kit.files, None
        for s, n in zip(self.slots, new):
            s.__dict__.update(n.__dict__)
        if self.name.get() in ('NEW KIT', self.kit_name):  # never over a name the user typed
            self.kit_name = safe(kit.name).upper()[:16].strip()
            self.name.set(self.kit_name)
        self.refresh()
        self.warn(errors)

    @staticmethod
    def contents(slots):
        """What is on the pads, to compare."""
        return [(s.src, s.rom, s.params()) for s in slots]

    def shuffle(self, pads):
        """Give these pads another sample of the same type: from the kit they came from, or with Keep to kit off, from
        what Search shows in the library. An empty pad gets its own type; with several pads, ones that play a sound of
        the TR-8S are left alone. Several pads change at random; one pad steps through what there is."""
        pads, was = list(pads), self.state()
        single = len(pads) == 1
        if not single:
            pads = [i for i in pads if self.slots[i].rom is None]
        none = [kind for i in pads if (kind := self.swap(i, single))]
        if len(none) < len(pads):
            self.remember(was)
            self.refresh()
            if single:
                self.hear(pads[0])
        elif none:
            self.none_left(', '.join(dict.fromkeys(none)).lower())

    def swap(self, i, step):
        """Give pad i another sample, at once: the next pad must not take the same one. Returns the type there was no
        other sample of, or None."""
        new, kind = self.another(i, step)
        if not new:
            return kind
        self.slots[i].__dict__.update(new.__dict__)

    def hear(self, i):
        """Select a pad that changed, and play it unless a pattern does."""
        self.select(i)
        if not self.groove.playing:
            self.play(i)

    def none_left(self, kinds):
        q = self.browser.q.get().strip()
        if self.keep_to_kit and self.kit:
            text = f'This kit has no other {kinds} to swap in.\n\nTurn off "Keep to kit" to shuffle from the library.'
        elif not self.browser.lib.items:
            text = 'Shuffle needs a kit folder or a library: add a sample folder first (+ Folder).'
        else:
            text = f'No other {kinds} sample could be loaded from the library' + (f' with "{q}" in Search.' if q else '.')
        messagebox.showinfo(APP, text)

    def another(self, i, step):
        """(a slot with another sample for pad i, or None; its type). Keeps the pad's 22.05 kHz, Fit and,
        if its own sample is in stereo, its choice of Mono."""
        near, kind = self.near(i), self.kind(i)
        if near is None:
            kind = kind if kind != 'Other' else sounds.PAD_TYPES[t8k.SLOTS[i]]
            near = self.from_library(i, kind)
        elif step:  # on from the one it has, so that every one comes by
            src = self.slots[i].src or ''
            near.sort(key=lambda p: (p <= src, p))
        else:
            random.shuffle(near)
        return self.first_good(near[:5], self.slots[i]), kind

    def kind(self, i):
        """The type of sound on pad i, or if it has no sample, the type the pad is for."""
        s = self.slots[i]
        return s.type if s.audio is not None else sounds.PAD_TYPES[t8k.SLOTS[i]]

    def from_library(self, i, kind):
        """Some samples of this type for pad i, from what Search shows, that are not on a pad yet."""
        pool, used = self.browser.pool().get(kind, []), {s.src for s in self.slots}
        return self.same_height(i, [p for p in random.sample(pool, min(60, len(pool))) if os.path.abspath(p) not in used])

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
        """Can Shuffle offer this pad anything? Only a kit folder runs out."""
        return not (self.keep_to_kit and self.kit) or bool(self.near(i))

    def near(self, i):
        """The kit's samples of this type that are not on a pad yet, or if there are none, of a similar type. Without a
        kit: those next to the pad's own sample. None: take them from the library."""
        if not self.keep_to_kit:
            return None
        pad, spare = t8k.SLOTS[i], self.spare(i)
        same = dict.fromkeys((self.kind(i), sounds.PAD_TYPES[pad]))
        near = [p for k in same for p in self.same_height(i, spare.get(k, []))]
        near = near or [p for k in sounds.SIMILAR.get(pad, ()) for p in spare.get(k, [])]
        return near if near or self.kit else None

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

    def toggle_keep(self):
        self.keep_to_kit = not self.keep_to_kit
        for i, p in enumerate(self.pads):
            p['spare'] = self.has_spare(i)
            self.draw_pad(i)
        self.light_pattern()
