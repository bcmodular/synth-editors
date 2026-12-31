"""What is set for the kit picked in the library, beside its sounds: outputs, delay sends and effects of its pads, whether the
closed hat cuts the open one, the CTRL knobs and the master effect (part of App). See tr8s/kit_setup.py."""
import tkinter as tk
from tkinter import messagebox

from config import APP
from tr8s import kit_setup, t8k
from window.device import base_params
from window.look import BG, DIM, F, px
from window.widgets import ButtonBar

SETUP_TIPS = dict(
    cut='The closed hat cuts the open one off, on the TR-8S and here.',
    ctrl='What the CTRL knobs of the instruments do on the TR-8S.',
    mfx='The effect of the MASTER FX knob. It does nothing until you turn that.',
    usual='The closed hat cuts the open one, the CTRL knobs turn each pad\'s effect, LPF/HPF as master effect, delay on for all '
          'but BD, and an effect for each kind of drum. New kits have this already.')
PARTS = ('outputs', 'setup')  # of PadKit.meta: what can be set here


class KitSetup:
    def add_setup_bar(self, parent):
        bar = self.setup_bar = ButtonBar(parent, BG)
        bar.pack(fill='x', pady=(0, px(8)))
        bar.add('WHOLE KIT', fg=DIM, font='small_bold')
        bar.add('CH cuts OH', self.toggle_cut, key='cut', gap=px(8))
        bar.add('', self.ctrl_menu, key='ctrl')
        bar.add('', self.master_menu, key='mfx')
        bar.add('Default setup', lambda: self.set_up_kit(kit_setup.DEFAULTS), key='usual', gap=px(14))
        bar.explain(**SETUP_TIPS)

    def show_strip(self):
        kit = self.picked
        now = kit.setup(base_params()) if kit else None
        self.strip.show(kit, kit.outputs(base_params()) if kit else [0] * len(t8k.SLOTS), now)
        self.setup_bar.light('cut', bool(now and now['cut']))
        self.setup_bar.say('ctrl', f'CTRL knobs: {kit_setup.CTRL[now["ctrl"]] if now else "–"} ▾')
        self.setup_bar.say('mfx', f'Master FX: {master_text(now) if now else "–"} ▾')
        for key in ('cut', 'ctrl', 'mfx', 'usual'):
            self.setup_bar.enable(key, bool(kit))

    # ---- one pad ----

    def set_pad_output(self, i, output):
        """Send pad i of the picked kit to one of t8k.OUTPUTS."""
        if self.picked:
            outputs = list(self.picked.outputs(base_params()))
            outputs[i] = output
            self.set_outputs(outputs)

    def set_outputs(self, outputs):
        self.set_part('outputs', outputs)

    def toggle_delay(self, i):
        pad = t8k.SLOTS[i]
        self.set_up_kit(dict(delay={pad: not self.setup_now()['delay'][pad]}))

    def pad_fx_menu(self, i):
        pad = t8k.SLOTS[i]
        self.pick(f'Effect of {pad}:', {kind: name for kind, (name, _) in kit_setup.PAD_FX.items()}, self.setup_now()['fx'][pad],
                  lambda kind: self.set_up_kit(dict(fx={pad: kind})))

    # ---- the whole kit ----

    def toggle_cut(self):
        self.set_up_kit(dict(cut=not self.setup_now()['cut']))

    def ctrl_menu(self):
        own = self.picked.meta.get('kit')
        names = dict(enumerate(kit_setup.CTRL))
        if not own or kit_setup.read(own)['ctrl'] != kit_setup.USER:
            del names[kit_setup.USER]
        self.pick('The CTRL knobs turn:', names, self.setup_now()['ctrl'], lambda ctrl: self.set_up_kit(dict(ctrl=ctrl)))

    def master_menu(self):
        now = self.setup_now()
        self.pick('Master effect:', {None: 'Off', **{kind: name for kind, (name, _) in kit_setup.MASTER_FX.items()}},
                  now['mfx'] if now['mfx_on'] else None,
                  lambda kind: self.set_up_kit(dict(mfx_on=False) if kind is None else dict(mfx=kind, mfx_on=True)))

    def pick(self, title, names, now, act):
        """A menu to pick one of these: {what act gets: its name}."""
        menu = tk.Menu(self.root, tearoff=0, font=F['base'])
        menu.add_command(label=title, state='disabled')
        self.setup_var = tk.StringVar(value=names.get(now, ''))
        for value, name in names.items():
            menu.add_radiobutton(label=name, value=name, variable=self.setup_var, command=lambda value=value: act(value))
        menu.tk_popup(self.root.winfo_pointerx(), self.root.winfo_pointery())

    # ---- keeping it ----

    def setup_now(self):
        return self.picked.setup(base_params())

    def set_up_kit(self, change):
        """Change this about the setup of the picked kit."""
        if self.picked:
            self.set_part('setup', kit_setup.merged(self.picked.meta.get('setup') or {}, change))

    def set_part(self, part, value):
        """part: one of PARTS. Saved with a kit of the user's own; for others it is kept until the app closes."""
        kit = self.picked
        if not kit:
            return
        kit.meta[part] = value
        if kit.kept and kit.kept == self.kept:  # also open in Build: adding it again must not undo this
            self.meta[part] = value
        if self.is_mine(kit):
            self.save_parts(kit)
        else:
            self.changed.setdefault(self.place_of(kit), {})[part] = value
        self.show_strip()
        self.hear_parts(kit)

    def hear_parts(self, kit):
        if self.on_tr8s() and self.audition.kit == kit.name:
            self.there = None  # it has the settings of before
            self.hear_kit(kit)
        elif self.heard is kit.slots:
            self.cut_hats(kit)
            self.update_groove()

    def save_parts(self, kit):
        try:
            kit.write(kit.source)
        except (OSError, ValueError) as ex:
            messagebox.showerror(APP, f'The settings of this kit could not be saved:\n{ex}')
        self.library.fill()
        self.slot_map.show()


def master_text(setup):
    return kit_setup.fx_name(kit_setup.MASTER_FX, setup['mfx']) if setup['mfx_on'] else 'Off'
