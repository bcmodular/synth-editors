"""The Library view: the finished kits, the kit slots of the TR-8S, and what can be done with the kit that is picked (part
of App)."""
import os
import subprocess
import tkinter as tk
from tkinter import messagebox, ttk

import config
from config import APP, PROJ_EXT
from actions.listening import BUILD
from kits import keep, pad_kit, trash
from tr8s import t8k
from window.add_window import add_kit
from window.device import base_params, read_device
from window.kit_list import KitList, MY_KITS
from window.kit_strip import KitStrip
from window.look import ACCENT, BG, DIM, F, LINE, px
from window.slot_map import HELP, SlotMap
from window.tips import mark
from window.widgets import ButtonBar, wrap

KIT_TIPS = dict(edit='Put the kit on the pads in the Build view.', add='Put a copy of this kit with your own.',
                outputs='Kick to output 1, snare to 2, clap to 3, hats to 4, and the rest to the mix.',
                audition='Hear the kit with the pattern, without saving it. On the TR-8S it goes into kit slot 128.',
                send='Save the kit in the selected kit slot of the TR-8S, over USB.')
MAP_TIPS = dict(read='Read what is on the TR-8S. Connect it by USB, not in Storage mode. Nothing on it changes.',
                base='The kit whose effects, tune and decay new kits start from.')


class LibraryView:
    picked = None  # the kit (PadKit) picked in the library

    def add_library(self, parent, backups):
        panes = tk.PanedWindow(parent, orient='horizontal', bg=LINE, sashwidth=5, bd=0)
        panes.pack(fill='both', expand=True, padx=(10, 0))
        right = ttk.Frame(panes, padding=(8, 0, 10, 0))
        self.changed = {}  # outputs picked here for kits that are not the user's own: {where the kit is: outputs}
        self.add_kit_bar(right)
        self.strip = KitStrip(right, self.play, self.set_pad_output)
        self.strip.pack(fill='x', pady=(px(6), px(8)))
        self.map_bar = ButtonBar(right, BG)
        self.map_bar.pack(fill='x', pady=(0, px(4)))
        self.map_bar.add('KIT SLOTS ON THE TR-8S', fg=DIM, font='small_bold')
        self.map_bar.add(widget=mark(self.map_bar, HELP), gap=px(6))
        self.map_bar.add('', key='slot', gap=px(12))
        self.map_bar.add('Read TR-8S (USB)', lambda: read_device(self, self.root), key='read', gap=px(12))
        self.map_bar.add('Base kit ▾', self.base_menu, key='base')
        self.map_bar.explain(**MAP_TIPS)
        self.add_memory_bar(right)  # at the bottom: packed before the map, which gets what is left
        self.slot_map = SlotMap(right, self)
        self.slot_map.pack(fill='both', expand=True)
        self.library = KitList(panes, self, backups)
        panes.add(self.library, minsize=240, width=340)
        panes.add(right, minsize=360)
        self.show_picked()

    def add_kit_bar(self, parent):
        bar = self.kit_bar = ButtonBar(parent, BG)
        bar.pack(fill='x')
        bar.add('', key='name', font='heading')
        bar.add('Edit in Build', self.edit_picked, key='edit', gap=px(14))
        bar.add('Add to My kits…', self.add_picked, key='add')
        bar.add('Default assignments', lambda: self.set_outputs(list(pad_kit.DEFAULT_OUTPUTS)), key='outputs')
        bar.add('Audition on TR-8S', self.press_audition, key='audition')
        bar.add('Send to TR-8S', self.send_picked, key='send')
        bar.explain(**KIT_TIPS)
        self.said = wrap(tk.Label(parent, bg=BG, fg=ACCENT, font=F['small'], anchor='w', justify='left', text=' '))
        self.said.pack(fill='x', pady=(px(4), 0))

    def say(self, text):
        """What is happening with the kit of the view that is shown: under its buttons, or above the pads."""
        if self.view == BUILD or not text:
            self.build_said.config(text=text)
        if self.view != BUILD or not text:
            self.said.config(text=text or ' ')

    def tr8s_changed(self):
        """Something else is on the TR-8S, or known about it."""
        self.library.show_changes()
        self.slot_map.show()
        self.show_picked()

    # ---- the picked kit ----

    def pick_kit(self, source):
        """Pick a kit of the library, a file or one of a set (see pad_kit.load), and hear it."""
        if self.load_picked(source):
            self.hear_kit(self.picked)

    def load_picked(self, source):
        if self.picked is not None and self.picked.source == source:
            return True
        try:
            kit = pad_kit.load(source)
        except Exception as ex:  # any damaged file
            self.say(f'This kit could not be read: {ex}')
            return False
        if self.place_of(kit) in self.changed:
            kit.meta['outputs'] = self.changed[self.place_of(kit)]
        self.picked = kit
        self.show_picked()
        return True

    def picked_now(self):
        """The selected kit: a click on it may be too short ago for it to be picked. None: there is none."""
        source = self.library.selected()
        return self.picked if source is None or self.load_picked(source) else None

    def forget_picked(self):
        """Its file has changed: it is read again when it is needed."""
        self.picked = None
        self.show_picked()

    @staticmethod
    def place_of(kit):
        return kit.source if isinstance(kit.source, str) else (kit.source.path, kit.source.slot)

    @staticmethod
    def is_mine(kit):
        """Is it one of the user's kits, whose changes are saved?"""
        return isinstance(kit.source, str) and kit.source.endswith(PROJ_EXT)

    def show_picked(self):
        kit, slot = self.picked, self.slot_map.selected
        self.kit_bar.say('name', kit.name if kit else 'No kit picked')
        for key, on in dict(edit=kit, add=kit and not self.is_mine(kit), outputs=kit, send=kit).items():
            self.kit_bar.enable(key, bool(on))
        self.kit_bar.say('send', 'Send to TR-8S' if slot is None else f'Send to {self.slot_map.text(slot).split()[0]}')
        self.map_bar.say('slot', '' if slot is None else self.slot_map.text(slot))
        self.show_where()
        self.show_strip()
        self.show_memory()

    def show_strip(self):
        self.strip.show(self.picked, self.picked.outputs(base_params()) if self.picked else [0] * len(t8k.SLOTS))

    # ---- its outputs ----

    def set_pad_output(self, i, output):
        """Send pad i of the picked kit to MIX (0) or ASSIGN 1-6."""
        if self.picked:
            outputs = list(self.picked.outputs(base_params()))
            outputs[i] = output
            self.set_outputs(outputs)

    def set_outputs(self, outputs):
        kit = self.picked
        if not kit:
            return
        kit.meta['outputs'] = outputs
        if kit.kept and kit.kept == self.kept:  # also open in Build: adding it again must not undo this
            self.meta['outputs'] = outputs
        if self.is_mine(kit):
            self.save_outputs(kit)
        else:
            self.changed[self.place_of(kit)] = outputs
        self.show_strip()
        self.show_where()  # a kit that was sent is another version now
        if self.on_tr8s() and self.audition.kit == kit.name:
            self.hear_kit(kit)

    def save_outputs(self, kit):
        try:
            kit.write(kit.source)
        except (OSError, ValueError) as ex:
            messagebox.showerror(APP, f'The outputs could not be saved:\n{ex}')
        self.library.fill()
        self.slot_map.show()

    # ---- what can be done with it ----

    def edit_picked(self):
        kit = self.picked_now()
        if not kit:
            return
        if self.edit_kit(kit.source):
            if kit.meta.get('outputs'):
                self.meta['outputs'] = kit.meta['outputs']
            self.show_view(BUILD)

    def add_picked(self):
        """Put a kit of the songs, the factory set or a backup with the user's own."""
        kit = self.picked_now()
        if kit and add_kit(self, kit):
            self.forget_picked()
            self.library.pick(MY_KITS)

    def delete_kits(self):
        """Move the selected kits of the user's own to the Trash."""
        kits = self.library.selected_kits()
        if not kits:
            return messagebox.showinfo(APP, 'Select the kits to delete first.')
        if not messagebox.askyesno(APP, delete_question(kits), icon='warning', default='no'):
            return
        try:
            trash.throw_away(kits)
        except (OSError, subprocess.SubprocessError) as ex:
            messagebox.showerror(APP, f'Not everything could be deleted:\n{ex}')
        self.forget_deleted([f for f in kits if not os.path.exists(f)])

    def forget_deleted(self, files):
        self.sent.forget(files)
        if self.kept and keep.project_file(config.KITS_DIR, self.kept, PROJ_EXT) in files:
            self.kept = None  # it is still on the pads in Build, as a kit that is not in the library
            self.show_kept()
        if self.picked and self.picked.source in files:
            self.picked = None
        self.tr8s_changed()

    def send_picked(self):
        kit, slot = self.picked_now(), self.slot_map.selected
        if not kit:
            self.say('Pick a kit in the list first.')
        elif slot is None:
            self.say('Click the kit slot it should go to, or drag the kit onto one.')
        else:
            self.send_kit(kit, slot)


def delete_question(kits):
    names = [os.path.splitext(os.path.basename(kit))[0] for kit in kits]
    what = f'"{names[0]}"' if len(names) == 1 else f'these {len(names)} kits'
    listed = '' if len(names) == 1 else '\n' + '\n'.join(names[:10]) + ('\n…' if len(names) > 10 else '')
    ask = f'Move {what} to the Trash?' if trash.there() else f'Delete {what} for good? This cannot be undone.'
    return f'{ask}{listed}\n\nYour samples stay, and so does what is on the TR-8S.'
