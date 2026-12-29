"""Getting the kit to the TR-8S: as a kit file, over USB or on the SD card; and the base kit of new kit files."""
import os
import tkinter as tk
from tkinter import filedialog, messagebox

import soundfile as sf

import config
import device
import library as lib
import t8k
from config import APP, NEED_KIT_PARAMS
from device import on_device, pick_slot, read_device, save_kit_params
from dsp import is_audio, safe
from look import ACCENT, F
from memory import unused_tones
from slot import KIT_MAX, SLOT_MAX

# our sample types -> the TR-8S's own sample categories (its browser groups user samples by these)
TR8S_CATEGORY = {k: t8k.CATEGORIES.index(v) for k, v in dict(
    Kick='BD', Snare='SD', Tom='TOM', Rim='RS', Clap='HC', Cymbal='CC/RC', Ride='CC/RC', Perc='PERC1', FX='FX/HIT', Synth='SYNTH1',
    Stab='CHORD', **{'Closed hat': 'CH/OH', 'Open hat': 'CH/OH'}).items()}


class Sending:
    def browse(self):
        d = filedialog.askdirectory(title='Select the TR-8S SD card (or a folder holding a copy of it)')
        if not d:
            return
        root = lib.sd_root(d)
        if not root:
            root = os.path.join(os.path.normpath(d), 'ROLAND', 'TR-8S')
            if not messagebox.askyesno(APP, f'No ROLAND/TR-8S folder in {d}.\nCards formatted by the TR-8S have one. '
                                            f'Create {root} here (e.g. for a copy of the card on your computer)?'):
                return
            os.makedirs(root, exist_ok=True)
        self.sd_dir.set(root)

    def toggle_wavs(self):
        self.save_wavs = not self.save_wavs
        self.sd_bar.light('wavs', self.save_wavs)

    def kit_params(self):
        """Kit parameters for a kit file: the opened kit's own, else the copy taken from the user's TR-8S."""
        return self.meta.get('kit') or self.base_params()

    @staticmethod
    def base_params():
        """The base kit's settings, or None if there is none yet."""
        try:
            with open(config.KIT_PARAMS, 'rb') as f:
                data = f.read()
        except OSError:
            return None
        return data if len(data) == t8k.KIT_SIZE else None

    def base_menu(self):
        params = self.base_params()
        name = params[:16].decode('ascii', 'replace').strip(' \0') or 'unnamed kit' if params else 'none yet'
        menu = tk.Menu(self.root, tearoff=0, font=F['base'])
        menu.add_command(label=f'New kit files start from: {name}', state='disabled')
        menu.add_separator()
        menu.add_command(label='Use the opened kit', command=lambda: self.set_base(self.meta['kit']),
                         state='normal' if self.meta.get('kit') else 'disabled')
        menu.add_command(label='Choose a .t8k file…', command=self.base_from_file)
        menu.add_command(label='Choose a kit on the TR-8S (USB)…', command=self.base_from_device)
        menu.tk_popup(self.root.winfo_pointerx(), self.root.winfo_pointery())

    def set_base(self, params):
        try:
            save_kit_params(params)
        except (OSError, ValueError) as ex:
            return messagebox.showerror(APP, f'Could not save the base kit:\n{ex}')
        name = params[:16].decode('ascii', 'replace').strip(' \0')
        messagebox.showinfo(APP, f'New kit files now start from the settings of "{name}": outputs, effects, tune, '
                                 'decay… Pad colors come from this window.\n\nThis is for .t8k files. Send to TR-8S '
                                 '(USB) still gives a new kit the settings of the slot it goes into.')

    def base_from_file(self):
        p = filedialog.askopenfilename(title='Use the settings of this kit', initialdir=config.KITS_DIR,
                                       filetypes=[('TR-8S kit', '*.t8k')])
        if not p:
            return
        try:
            params = t8k.read(p)[2]['kit']
        except Exception as ex:  # any damaged file
            return messagebox.showerror(APP, f'Could not open {os.path.basename(p)}:\n{ex}')
        self.set_base(params)

    def base_from_device(self):
        """Copy the settings of a kit on the TR-8S. Only reads."""
        state = read_device(self, self.root)
        if not state:
            return
        slot = device.pick_kit(self.root, state, 'Base kit', 'Which kit should new kit files take their settings from? '
                        'Nothing on the TR-8S changes.', 'Use', 0)
        if slot is None:
            return
        got = []
        if on_device(self, self.root, lambda dev: got.append(dev.get_data('kit', slot)), 'Reading the kit'):
            self.set_base(got[0])

    def cannot_be_file(self):
        """Why this kit cannot be a kit file, or None. (Over USB it may consist of the TR-8S's own sounds only.)"""
        if any(s.on_tr8s() for s in self.slots):
            return ('Pads that use a sample from the TR-8S folder of the library can only be sent with Send to TR-8S '
                    '(USB): a kit file cannot point at samples already on the TR-8S.')
        if all(s.audio is None for s in self.slots):
            # hardware test: a .t8k without audio gives "Read Error!" and leaves the TR-8S unable to write the card
            return ('Add at least one sample: the TR-8S cannot read a kit file that has only built-in sounds. Build '
                    'that kit on the TR-8S itself.')

    def to_shrink(self, free):
        """The pads that must go to 22.05 kHz for the kit to fit in the TR-8S's `free` bytes; None if even that is not
        enough."""
        used = [s for s in self.slots if s.audio is not None]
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
        """The kit file is limited by raw size; the TR-8S memory by whole 128 KB blocks per sample."""
        return sum(sizes) <= KIT_MAX and sum(map(lib.cost, sizes)) <= free

    def shrink(self, down):
        """Ask before these pads go to 22.05 kHz. False: the user would rather not."""
        pads = '\n'.join(f'  {t8k.SLOTS[self.slots.index(s)]}: {s.name}' for s in down)
        if not messagebox.askyesno(APP, f'The kit is over the TR-8S memory limit. To fit, these pads must be '
                                        f'downsampled to 22.05 kHz (half the memory, no treble above 11 kHz):\n\n'
                                        f'{pads}\n\nDownsample them and continue?'):
            return False
        for s in down:
            s.lo = True
        self.refresh()
        return True

    @staticmethod
    def t8k_slot(i, s):
        """Pad i as t8k wants it: (name, audio, rate), or (name, number, None) for a sound of the TR-8S."""
        if s.audio is not None:
            return s.name, *s.render()
        if s.rom is not None:
            return s.name, s.rom, None
        rom, name = t8k.DEFAULT_ROM[i]  # the TR-8S has no silent tone; an empty pad plays the factory built-in sound
        return name, rom, None

    @staticmethod
    def refuse(why):
        """Say why there is no kit. Returns None: the dialog's own answer, 'ok', would pass for a kit."""
        messagebox.showerror(APP, why)

    def build(self, usb=False):
        """Checks TR-8S limits, offers 22.05 kHz only for pads that must shrink. Returns (kit name, t8k slots) or None.
        usb: the kit goes over USB, not as a file."""
        why = None if usb else self.cannot_be_file()
        if why:
            return self.refuse(why)
        others, n_others, _, k_others = self.mem.usage()
        if n_others + len(self.entries()) > lib.DEVICE_SAMPLES or k_others + 1 > lib.DEVICE_KITS:
            return self.refuse(f'The TR-8S would go over {lib.DEVICE_SAMPLES} samples or '
                               f'{lib.DEVICE_KITS} kits. Free some in TR-8S memory → Details (read it '
                               'over USB first), or use fewer separate samples.')
        free = lib.DEVICE_SECONDS * lib.BYTES_PER_SECOND - others
        down = self.to_shrink(free)
        if down is None:
            return self.refuse(f'The kit does not fit (4 MB per pad, 12 MB per kit file, '
                               f'{free / lib.BYTES_PER_SECOND:.1f} s free on the TR-8S) even at 22.05 kHz.\n'
                               'Turn on Fit or Mono for long pads, move the end marker, or free memory '
                               'in TR-8S memory → Details.')
        if down and not self.shrink(down):
            return None
        return self.tr8s_name(), [self.t8k_slot(i, s) for i, s in enumerate(self.slots)]

    def tr8s_name(self):
        return (self.name.get().strip() or 'NEW KIT')[:16]

    def save(self):
        params = self.kit_params()
        if not params:
            return messagebox.showinfo(APP, NEED_KIT_PARAMS)
        kit = self.build()
        if not kit:
            return
        os.makedirs(config.KITS_DIR, exist_ok=True)
        p = filedialog.asksaveasfilename(defaultextension='.t8k', filetypes=[('TR-8S kit', '*.t8k')],
                                         initialdir=config.KITS_DIR, initialfile=f'{safe(kit[0])}.t8k')
        if not p:
            return
        try:
            t8k.write(p, *kit, **{**self.meta, 'kit': params})
        except OSError as ex:
            return messagebox.showerror(APP, f'Could not save kit:\n{ex}')
        messagebox.showinfo(APP, f'Saved {os.path.basename(p)} (+ .txt).')

    def send_usb(self):
        """Put this kit straight into a kit slot over USB. Samples already on the TR-8S (identical audio) are
        re-used instead of stored again; only new ones are uploaded. Saved on the TR-8S, no WRITE needed."""
        state = read_device(self, self.root)
        if not state:
            return
        gone = self.gone(state)
        if gone:
            return messagebox.showerror(APP, f'These pads use a sample that is no longer on the TR-8S: '
                                             f'{", ".join(gone)}. Load another sample into them.')
        slot = pick_slot(self.root, state, self.tr8s_name())
        if slot is None:
            return
        kit = self.build(usb=True)
        if not kit:
            return
        name, pads = kit
        sent = dict(tones=list(state['tones']), new=0, reused=0)

        def work(dev):
            with dev.locked(f'Kit Loader: sending {name}'):
                ids = [self.send_pad(dev, i, pad, sent) for i, pad in enumerate(pads)]
                self.status(f'Writing {name} into kit slot {slot + 1}…')
                params = self.meta.get('kit') or dev.get_data('kit', slot)  # new kit: keep that slot's settings
                dev.write_kit(slot, t8k.kit_body(name, ids, self.meta['colors'], params))
        if on_device(self, self.root, work, 'Sending the kit') is None:
            read_device(self, self.root)  # show what did reach the TR-8S
            return
        self.is_sent(name, slot, sent, sum(1 for p in pads if p[2] is None))

    def gone(self, state):
        """The pads that use a sample that is no longer on the TR-8S."""
        have = {t['id'] for t in state['tones']}
        return [t8k.SLOTS[i] for i, s in enumerate(self.slots) if s.on_tr8s() and s.rom not in have]

    def is_sent(self, name, slot, sent, built_in):
        unused = unused_tones(self.mem.state)
        messagebox.showinfo(APP, f'{name} is in kit slot {slot + 1} and saved on the TR-8S.\n\n'
                                 f'{sent["new"]} samples uploaded, {sent["reused"]} already on the TR-8S and re-used, '
                                 f'{built_in} built-in sounds.' +
                                 (f'\n\n{len(unused)} samples on the TR-8S are no longer used by any kit '
                                  '(TR-8S memory → Details → Delete unused samples).' if unused else ''))

    def status(self, text):
        self.mem_text.show(text, fg=ACCENT)
        self.root.update()

    def send_pad(self, dev, i, pad, sent):
        """Make sure pad i's sample is on the TR-8S. Returns its number there; keeps in `sent` what that took, and the
        samples there are now."""
        (name, x, rate), s, tones = pad, self.slots[i], sent['tones']
        if rate is None:  # a sound that is on the TR-8S
            return x
        self.status(f'{t8k.SLOTS[i]}: is {name} already on the TR-8S?')
        t = dev.find_sample(x, rate, tones)
        sent['new' if t is None else 'reused'] += 1
        if t is None:
            record = t8k.sample_record(name, x, rate, 0, category=TR8S_CATEGORY.get(s.type, 0))
            t = dev.upload_sample(*record, lambda pct: self.status(f'{t8k.SLOTS[i]}: uploading {name}… {pct}%'))
            tones.append(dev.read_tone(t))  # a second pad with the same sample re-uses this one
        if s.src:
            self.uploads.add(s.src, s.params(), next(x for x in tones if x['id'] == t))
        return t

    def export_sd(self):
        d = self.sd_dir.get().strip()
        params = self.kit_params()
        if not params:
            return messagebox.showinfo(APP, NEED_KIT_PARAMS)
        root = lib.sd_root(d) if d else None
        if not root:
            return messagebox.showerror(APP, 'Pick the TR-8S SD card first (… next to "TR-8S SD card").' +
                                        (f'\nNo ROLAND/TR-8S folder found in {d} (is the card inserted?)' if d else ''))
        kit = self.build()
        if not kit:
            return
        # kit straight into EXPORT\KIT; optional WAV copies straight into SAMPLE, kit-name prefix avoids clashes.
        # The .t8k already carries its audio: the WAVs are only for SAMPLE:Import (which would store them again).
        kit_dir, smp_dir = os.path.join(root, 'EXPORT', 'KIT'), os.path.join(root, 'SAMPLE')
        fname = safe(kit[0])
        kit_path = os.path.join(kit_dir, f'{fname}.t8k')
        wavs = [(os.path.join(smp_dir, f'{fname}_{t8k.SLOTS[i]}_{safe(sname)}.wav'), x, rate)
                for i, (sname, x, rate) in enumerate(kit[1]) if rate is not None] if self.save_wavs else []
        if not self.may_write(kit_path, [w for w, _, _ in wavs]):
            return
        try:
            os.makedirs(kit_dir, exist_ok=True)
            t8k.write(kit_path, *kit, **{**self.meta, 'kit': params})
            self.write_wavs(smp_dir, wavs)
        except OSError as ex:
            return messagebox.showerror(APP, f'Could not export:\n{ex}')
        self.refresh()
        self.exported(kit_path, smp_dir, len(wavs))

    @staticmethod
    def write_wavs(folder, wavs):
        if wavs:
            os.makedirs(folder, exist_ok=True)
        for path, x, rate in wavs:
            sf.write(path, x, rate, subtype='PCM_16')

    def may_write(self, kit_path, wavs):
        """Never over the user's own samples; over an earlier export only when they say so."""
        clash = [w for w in wavs if os.path.exists(w) and self.is_source(w)]
        if clash:
            messagebox.showerror(APP, 'Export would overwrite your original sample(s):\n' + '\n'.join(clash) +
                                 '\n\nRename the kit or pick another sample folder.')
            return False
        existing = [p for p in [kit_path, *wavs] if os.path.exists(p)]
        return not existing or messagebox.askyesno(APP, 'Overwrite these files from an earlier export?\n' +
                                                   '\n'.join(os.path.basename(p) for p in existing))

    def is_source(self, path):
        """Is this file the sample of one of the pads?"""
        # samefile, not a comparison of names: Mac and Windows disks usually treat KICK.wav and kick.wav as one file
        return any(os.path.samefile(path, s.src) for s in self.slots if s.src and os.path.exists(s.src))

    @staticmethod
    def exported(kit_path, smp_dir, wavs):
        """Say what was written, and how to import it on the TR-8S."""
        kit_dir = os.path.dirname(kit_path)
        loose = len([f for f in os.listdir(smp_dir) if is_audio(f)]) if wavs else 0
        warn = (f'\n\nNote: SAMPLE now holds {loose} loose files; the TR-8S only lists the first '
                f'{lib.SAMPLE_ROOT_MAX}. Move older ones into a folder.' if loose > lib.SAMPLE_ROOT_MAX else '')
        copies = (f'\nand {wavs} WAV copies (processed identically) to\n  {smp_dir}\n'
                  'Do not also SAMPLE:Import them for this kit: that stores them twice.' if wavs else '')
        messagebox.showinfo(APP, f'Exported {os.path.basename(kit_path)} (+ .txt) to\n  {kit_dir}{copies}\n\nOn the TR-8S:\n'
                                 '1. UTILITY → Import → Kit → EXPORT → pick the kit → pick the destination slot → OK\n'
                                 '2. Save it: hold [WRITE] and press [KIT] → pick the same slot → OK\n'
                                 'Without step 2 the kit is lost at power-off, but its samples stay in memory.\n'
                                 '3. Back here, press Read TR-8S (USB) to update the memory numbers.'
                                 f'{warn}')
