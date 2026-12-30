"""The base kit: the kit whose settings (effects, tune, decay…) kits without settings of their own start from (part of App)."""
import os
import tkinter as tk
from tkinter import filedialog, messagebox

import config
from config import APP
from tr8s import t8k
from window import device
from window.device import base_params, on_device, read_device, save_kit_params
from window.look import F


class BaseKit:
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
