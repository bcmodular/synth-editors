"""Kits on the SD card, and the base kit that kits without settings of their own start from (part of App)."""
import os
import tkinter as tk
from tkinter import filedialog, messagebox

import soundfile as sf

import config
from config import APP, NEED_KIT_PARAMS
from kits import library as lib
from sound.dsp import is_audio, safe
from tr8s import t8k
from window import device
from window.device import base_params, on_device, read_device, save_kit_params
from window.look import F


class SdCard:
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

    def base_menu(self):
        params = base_params()
        name = params[:16].decode('ascii', 'replace').strip(' \0') or 'unnamed kit' if params else 'none yet'
        menu = tk.Menu(self.root, tearoff=0, font=F['base'])
        menu.add_command(label=f'New kits start from the settings of: {name}', state='disabled')
        menu.add_separator()
        own = self.picked and self.picked.settings()
        menu.add_command(label='Use the kit picked in the library', command=lambda: self.set_base(own),
                         state='normal' if own else 'disabled')
        menu.add_command(label='Choose a .t8k file…', command=self.base_from_file)
        menu.add_command(label='Choose a kit on the TR-8S (USB)…', command=self.base_from_device)
        menu.tk_popup(self.root.winfo_pointerx(), self.root.winfo_pointery())

    def set_base(self, params):
        try:
            save_kit_params(params)
        except (OSError, ValueError) as ex:
            return messagebox.showerror(APP, f'Could not save the base kit:\n{ex}')
        name = params[:16].decode('ascii', 'replace').strip(' \0')
        self.show_strip()
        messagebox.showinfo(APP, f'New kits now start from the settings of "{name}": outputs, effects, tune, decay… A kit '
                                 'with settings of its own keeps those.')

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
        slot = device.pick_kit(self.root, state, 'Base kit', 'Which kit should new kits take their settings from? '
                        'Nothing on the TR-8S changes.', 'Use', 0)
        if slot is None:
            return
        got = []
        if on_device(self, self.root, lambda dev: got.append(dev.get_data('kit', slot)), 'Reading the kit'):
            self.set_base(got[0])

    def export_sd(self, kit):
        d = self.sd_dir.get().strip()
        if not kit.settings(base_params()):
            return messagebox.showinfo(APP, NEED_KIT_PARAMS)
        root = lib.sd_root(d) if d else None
        if not root:
            return messagebox.showerror(APP, 'Pick the TR-8S SD card first (… next to "TR-8S SD card").' +
                                        (f'\nNo ROLAND/TR-8S folder found in {d} (is the card inserted?)' if d else ''))
        built = self.build(kit)
        if not built:
            return
        name, pads = built
        # kit straight into EXPORT\KIT; optional WAV copies straight into SAMPLE, kit-name prefix avoids clashes.
        # The .t8k already carries its audio: the WAVs are only for SAMPLE:Import (which would store them again).
        kit_dir, smp_dir = os.path.join(root, 'EXPORT', 'KIT'), os.path.join(root, 'SAMPLE')
        fname = safe(name)
        kit_path = os.path.join(kit_dir, f'{fname}.t8k')
        wavs = [(os.path.join(smp_dir, f'{fname}_{t8k.SLOTS[i]}_{safe(sname)}.wav'), x, rate)
                for i, (sname, x, rate) in enumerate(pads) if rate is not None] if self.save_wavs else []
        if not self.may_write(kit, kit_path, [w for w, _, _ in wavs]):
            return
        try:
            os.makedirs(kit_dir, exist_ok=True)
            t8k.write(kit_path, name, pads, **kit.file_settings(base_params()))
            self.write_wavs(smp_dir, wavs)
        except OSError as ex:
            return messagebox.showerror(APP, f'Could not export:\n{ex}')
        self.exported(kit_path, smp_dir, len(wavs))

    @staticmethod
    def write_wavs(folder, wavs):
        if wavs:
            os.makedirs(folder, exist_ok=True)
        for path, x, rate in wavs:
            sf.write(path, x, rate, subtype='PCM_16')

    def may_write(self, kit, kit_path, wavs):
        """Never over the user's own samples; over an earlier export only when they say so."""
        clash = [w for w in wavs if os.path.exists(w) and self.is_source(kit, w)]
        if clash:
            messagebox.showerror(APP, 'Export would overwrite your original sample(s):\n' + '\n'.join(clash) +
                                 '\n\nRename the kit or pick another sample folder.')
            return False
        existing = [p for p in [kit_path, *wavs] if os.path.exists(p)]
        return not existing or messagebox.askyesno(APP, 'Overwrite these files from an earlier export?\n' +
                                                   '\n'.join(os.path.basename(p) for p in existing))

    @staticmethod
    def is_source(kit, path):
        """Is this file the sample of one of the pads?"""
        # samefile, not a comparison of names: Mac and Windows disks usually treat KICK.wav and kick.wav as one file
        return any(os.path.samefile(path, s.src) for s in kit.slots if s.src and os.path.exists(s.src))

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
