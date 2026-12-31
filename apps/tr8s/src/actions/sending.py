"""Getting a kit to the TR-8S over USB: does it fit, and putting it in a kit slot (part of App)."""
from dataclasses import replace
from tkinter import messagebox

from config import APP
from kits import library as lib
from kits.slot import KIT_MAX, SLOT_MAX
from kits.stored import entry
from tr8s import backup, kit_setup, songs, t8k
from window.device import base_params, on_device, read_device
from window.memory import details, unused_tones

SCRATCH = 127  # the kit slot (0-127) for trying things: replaced without asking
# our sample types -> the TR-8S's own sample categories (its browser groups user samples by these)
TR8S_CATEGORY = {k: t8k.CATEGORIES.index(v) for k, v in dict(
    Kick='BD', Snare='SD', Tom='TOM', Rim='RS', Clap='HC', Cymbal='CC/RC', Ride='CC/RC', Perc='PERC1', FX='FX/HIT', Synth='SYNTH1',
    Stab='CHORD', **{'Closed hat': 'CH/OH', 'Open hat': 'CH/OH'}).items()}


class Sending:
    def to_shrink(self, kit, free):
        """The pads that must go to 22.05 kHz for the kit to fit in the TR-8S's `free` bytes; None if even that is not
        enough."""
        used = kit.sampled()
        down = [s for s in used if not s.lo and s.nbytes() > SLOT_MAX]
        sizes = lambda: [s.nbytes(lo=True if s in down else None) for s in used]
        for s in self.could_shrink(used, down):
            if self.fits(sizes(), free):
                break
            down.append(s)
        return down if self.fits(sizes(), free) and max(sizes(), default=0) <= SLOT_MAX else None

    @staticmethod
    def could_shrink(used, down):
        """The other pads that 22.05 kHz would make smaller, largest first."""
        # a pad with Fit on is one block already: downsampling it only makes it longer, not smaller
        more = [s for s in used if not (s.lo or s.fit or s in down)]
        return sorted(more, key=lambda s: s.nbytes(), reverse=True)

    @staticmethod
    def fits(sizes, free):
        """A kit is limited by raw size; the TR-8S memory by whole 128 KB blocks per sample."""
        return sum(sizes) <= KIT_MAX and sum(map(lib.cost, sizes)) <= free

    def shrink(self, kit, down):
        """Ask before these pads go to 22.05 kHz. False: the user would rather not."""
        pads = '\n'.join(f'  {t8k.SLOTS[kit.slots.index(s)]}: {s.name}' for s in down)
        if not messagebox.askyesno(APP, f'The kit is over the TR-8S memory limit. To fit, these pads must be '
                                        f'downsampled to 22.05 kHz (half the memory, no treble above 11 kHz):\n\n'
                                        f'{pads}\n\nDownsample them and continue?'):
            return False
        for s in down:
            s.lo = True
        self.refresh()
        return True

    @staticmethod
    def refuse(why):
        """Say why there is no kit. Returns None: the dialog's own answer, 'ok', would pass for a kit."""
        messagebox.showerror(APP, why)

    def build(self, kit):
        """Checks TR-8S limits, offers 22.05 kHz only for pads that must shrink. Returns (kit name, its sounds) or None."""
        others, n_others, _, k_others = self.mem.usage()
        if n_others + len(kit.entries()) > lib.DEVICE_SAMPLES or k_others + 1 > lib.DEVICE_KITS:
            return self.refuse(f'The TR-8S would go over {lib.DEVICE_SAMPLES} samples or '
                               f'{lib.DEVICE_KITS} kits. Free some in TR-8S memory → Details (read it '
                               'over USB first), or use fewer separate samples.')
        free = lib.DEVICE_SECONDS * lib.BYTES_PER_SECOND - others
        down = self.to_shrink(kit, free)
        if down is None:
            return self.refuse(f'The kit does not fit (4 MB per pad, 12 MB per kit, '
                               f'{free / lib.BYTES_PER_SECOND:.1f} s free on the TR-8S) even at 22.05 kHz.\n'
                               'Turn on Fit or Mono for long pads, move the end marker, or free memory '
                               'in TR-8S memory → Details.')
        if down and not self.shrink(kit, down):
            return None
        return kit.tr8s_name(), kit.sounds()

    def send_kit(self, kit, slot):
        """Put a kit (PadKit) straight into a kit slot over USB. Samples already on the TR-8S (identical audio) are
        re-used instead of stored again; only new ones are uploaded. Saved on the TR-8S, no WRITE needed."""
        state = on_device(self, self.root, lambda dev: self.as_it_was(dev, kit, slot), 'Reading the TR-8S')
        if not state or not self.may_send(kit, slot, state):
            return
        built = self.build(kit)
        if not built:
            return
        name, pads = built
        sent = dict(tones=list(state['tones']), new=0, reused=0)

        def work(dev):
            self.keep_copy(dev, slot)
            with dev.locked(f'Kit Loader: sending {name}'):
                ids = [self.send_pad(dev, i, (pad, s), sent) for i, (pad, s) in enumerate(zip(pads, kit.slots))]
                self.progress.show(f'Writing {name} into kit slot {songs.place(slot)}…', 1)
                params = self.settings_for(kit, dev.get_data('kit', slot), self.is_update(kit, state['kits'][slot]),
                                           self.sent.set_up(slot, kit.source))
                dev.write_kit(slot, replace(kit, name=name).data(ids, params))
            return self.now_there(dev, state, slot, sent['tones'])
        if on_device(self, self.root, work, 'Sending the kit') is None:
            read_device(self, self.root)  # show what did reach the TR-8S
            return
        if isinstance(kit.source, str):
            self.sent.add(kit.source, self.mem.state['kits'][slot])
        self.tr8s_changed()
        self.is_sent(name, slot, sent, sum(1 for p in pads if p[2] is None))

    def as_it_was(self, dev, kit, slot):
        """What is on the TR-8S, without reading all of it: as at the last read, but for this kit slot. None if its samples
        changed since then: the free memory, or a sample that the kit has only there."""
        state = self.mem.state
        if not state or dev.read_storage() != state['storage']:
            return None
        listed = {t['id']: t for t in state['tones']}
        if any(dev.read_tone(s.rom) != listed.get(s.rom) for s in kit.slots if s.on_tr8s()):
            return None
        return self.now_there(dev, state, slot, state['tones'])

    @staticmethod
    def now_there(dev, state, slot, tones):
        """The state after a change to this kit slot, and maybe new samples. tones: all there are now."""
        kits = [dev.read_kit(slot) if k['id'] == slot else k for k in state['kits']]
        return dict(version=dev.version, storage=dev.read_storage(), kits=kits, tones=sorted(tones, key=lambda t: t['id']))

    def may_send(self, kit, slot, state):
        """Can the pads play, and may what is in the slot be replaced?"""
        return self.all_there(kit, state) and self.may_replace(kit, slot, state['kits'][slot])

    @staticmethod
    def all_there(kit, state):
        """Are the samples there that pads play on the TR-8S?"""
        have = {t['id'] for t in state['tones']}
        gone = [t8k.SLOTS[i] for i, s in enumerate(kit.slots) if s.on_tr8s() and s.rom not in have]
        if gone:
            messagebox.showerror(APP, f'These pads use a sample that is no longer on the TR-8S: {", ".join(gone)}. '
                                      'Load another sample into them.')
        return not gone

    def may_replace(self, kit, slot, there):
        """there: what the TR-8S has in the slot."""
        name = there['name'].strip()
        if slot == SCRATCH or not name.strip('-'):
            return True
        if self.is_update(kit, there):
            return True
        return messagebox.askyesno(APP, f'{songs.place(slot)} holds "{name}". Replace it with "{kit.tr8s_name()}"?\n\nA copy '
                                        f'of "{name}" goes to Songs first, unless a backup or the factory set has it.')

    @staticmethod
    def is_update(kit, there):
        """Is this kit in the slot already, maybe in another version?"""
        return there['name'].strip().upper() == kit.tr8s_name().upper()

    @staticmethod
    def settings_for(kit, there, update, set_up):
        """The kit data to fill in. A kit without settings of its own keeps those it was given on the TR-8S since it was
        sent there, or else starts from the base kit. set_up: did it have the default setup when it was sent? One from before
        that was in the app gets it now."""
        if kit.meta.get('kit') or not update:
            return kit.settings(base_params() or there)
        there = backup.own_settings(there)
        return kit.on_top(there if set_up else kit_setup.apply(there, kit_setup.DEFAULTS))

    def keep_copy(self, dev, slot):
        """Copy the kit in the slot to the songs before it is replaced, if it is not on this computer yet. The one
        for trying things is not copied."""
        if slot == SCRATCH:
            return
        self.progress.show(f'Keeping a copy of kit slot {songs.place(slot)}…')
        songs.Check(dev, self.library.shelf, self.known_sounds()).keep(slot)

    def is_sent(self, name, slot, sent, built_in):
        text = (f'{name} is in kit slot {songs.place(slot)} and saved on the TR-8S.\n\n{sent["new"]} samples uploaded, '
                f'{sent["reused"]} already on the TR-8S and re-used, {built_in} built-in sounds.')
        unused = len(unused_tones(self.mem.state))
        if not unused:
            messagebox.showinfo(APP, text)
        elif messagebox.askyesno(APP, f'{text}\n\n{unused} sample{"s" if unused > 1 else ""} on the TR-8S '
                                      f'{"are" if unused > 1 else "is"} not used by any kit. Open TR-8S memory to clean up?'):
            details(self)

    def send_pad(self, dev, i, pad, sent):
        """Make sure pad i's sample is on the TR-8S. pad: what it plays (PadKit.sounds) and its Slot. Returns its number
        there; keeps in `sent` what that took, and the samples there are now."""
        ((name, x, rate), s), tones = pad, sent['tones']
        if rate is None:  # a sound that is on the TR-8S
            return x
        done = lambda pct, text: self.progress.show(f'{t8k.SLOTS[i]}: {text}', (i + pct / 100) / len(t8k.SLOTS))
        done(0, f'is {name} already on the TR-8S?')
        t = self.stored.find(dev, s)
        if t is None:  # the slow way: by its audio
            t = dev.find_sample(x, rate, tones)
        sent['new' if t is None else 'reused'] += 1
        if t is None:
            record = t8k.sample_record(name, x, rate, 0, category=TR8S_CATEGORY.get(s.type, 0))
            t = dev.upload_sample(*record, lambda pct: done(pct, f'uploading {name}… {pct}%'))
            tones.append(dev.read_tone(t))  # a second pad with the same sample re-uses this one
            self.stored.sent(t)
        self.stored.add(s, t, entry(dev, t))
        if s.src:
            self.uploads.add(s.src, s.params(), next(x for x in tones if x['id'] == t))
        return t
