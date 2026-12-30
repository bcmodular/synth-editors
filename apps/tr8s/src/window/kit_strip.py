"""The kit picked in the library, pad by pad: its sounds, and the output of the TR-8S each one goes to."""
import tkinter as tk

from tr8s import t8k
from window.look import BG, DIM, F, HEX, PANEL, TEXT, led, px
from window.widgets import button, light, put


def output_name(output):
    return f'Out {t8k.OUTPUTS[output]}' if output else 'Mix'


class KitStrip(tk.Frame):
    """play(i) is called for a click on pad i, assign(i, output) when an output is picked for it."""

    def __init__(self, parent, play, assign):
        super().__init__(parent, bg=BG)
        self.assign, self.pads, self.lamps, self.now = assign, [], [], [0] * len(t8k.SLOTS)
        self.colors = [PANEL] * len(t8k.SLOTS)
        for i, pad in enumerate(t8k.SLOTS):
            self.columnconfigure(i, weight=1, uniform='pad')
            box = tk.Frame(self, bg=PANEL)
            box.grid(row=0, column=i, sticky='nsew', padx=(0 if i == 0 else px(3), 0))
            head = tk.Label(box, text=pad, fg='#111', font=F['small_bold'], cursor='hand2')
            lamp = tk.Canvas(head, width=px(8), height=px(8), highlightthickness=0, cursor='hand2')
            lamp.create_oval(0, 0, px(8) - 1, px(8) - 1, width=0, tags='led')
            sound = tk.Label(box, bg=PANEL, fg=TEXT, font=F['small'], cursor='hand2', height=2, width=1, anchor='n')
            sound.bind('<Configure>', lambda e, w=sound: put(w, wraplength=max(20, e.width - 4)))
            output = button(box, '', lambda i=i: self.menu(i), font=F['small'], padx=2)
            head.pack(fill='x')
            sound.pack(fill='x', pady=px(3))
            output.pack(fill='x', padx=px(3), pady=(0, px(3)))
            for w in (head, lamp, sound):
                w.bind('<Button-1>', lambda e, i=i: play(i))
            self.pads.append((head, sound, output))
            self.lamps.append(lamp)
        self.show(None, self.now)

    def light_led(self, i, on):
        """The light in the header of an instrument."""
        self.lamps[i].itemconfig('led', fill=led(self.colors[i], on))

    def show(self, kit, outputs):
        """kit: a PadKit, or None. outputs: of each pad."""
        self.now = outputs
        self.colors = [HEX[c] for c in kit.meta['colors']] if kit else [PANEL] * len(t8k.SLOTS)
        for i, (head, sound, output) in enumerate(self.pads):
            put(head, bg=self.colors[i] if kit else DIM)
            put(self.lamps[i], bg=self.colors[i])
            self.light_led(i, False)
            if kit:
                self.lamps[i].place(relx=1, rely=0.5, x=-px(4), anchor='e')
            else:
                self.lamps[i].place_forget()
            put(sound, text=(kit.slots[i].name or t8k.DEFAULT_ROM[i][1]) if kit else '')
            put(output, text=output_name(outputs[i]) + ' ▾' if kit else '–')
            light(output, bool(kit and outputs[i]))

    def menu(self, i):
        menu = tk.Menu(self, tearoff=0, font=F['base'])
        menu.add_command(label=f'{t8k.SLOTS[i]} goes to:', state='disabled')
        self.picked = tk.IntVar(value=self.now[i])
        for title, names in (('', ['MIX']), ('Mono', t8k.MONO), ('Stereo', t8k.STEREO)):
            if title:
                menu.add_separator()
                menu.add_command(label=title, state='disabled')
            for name in names:
                output = t8k.OUTPUTS.index(name)
                menu.add_radiobutton(label=f'ASSIGN {name}' if output else name, value=output, variable=self.picked,
                                     command=lambda output=output: self.assign(i, output))
        menu.tk_popup(self.winfo_pointerx(), self.winfo_pointery())
