"""The Build view: the sample folders, and the 11 pads of the kit that is being made (part of App)."""
import tkinter as tk
from tkinter import ttk

from tkinterdnd2 import DND_FILES

import library as lib
import t8k
from add_window import add_kit
from browser import Browser
from kit_samples import KitSamples
from look import BG, DIM, F, LINE, PANEL, TEXT, WARN, px
from slot import KIT_MAX
from widgets import ButtonBar, Legend


class BuildView:
    def add_build(self, parent, roots):
        self.add_build_bar(parent)
        panes = tk.PanedWindow(parent, orient='horizontal', bg=LINE, sashwidth=5, bd=0)
        panes.pack(fill='both', expand=True, padx=(10, 0))
        self.browser = Browser(panes, self, roots)
        kit = ttk.Frame(panes)
        self.samples_list = KitSamples(panes, self)
        panes.add(self.browser, minsize=240, width=320)
        panes.add(self.samples_list, minsize=150, width=px(290))
        panes.add(kit, minsize=360)
        self.total = ttk.Label(kit, padding=(8, 0, 10, 0), anchor='e')
        self.total.pack(fill='x')
        scroller = self.add_pads(kit)
        Legend(kit, BG, text='Click a pad to select + preview (keys 1–0, -) · Space = play / stop the pattern, which follows '
                             'your changes · Shuffle = another sample of the same type from the kit, or with Keep to kit off, '
                             'from the kits in the list · click the colored header for the TR-8S color · {orange} = on: Mono, '
                             '22.05 kHz (half the memory), Fit (shorten to fit 1 memory block, with a smooth fade)'
               ).pack(side='bottom', fill='x', padx=8, pady=(0, 6), before=scroller)  # packed first: never squeezed out

    def add_build_bar(self, parent):
        bar = self.build_bar = ButtonBar(parent, BG)
        bar.pack(fill='x', padx=10, pady=(0, 8))
        for text, act in [('New kit', self.new), ('Open…', self.open), ('Load folder…', self.load_folder),
                          ('Save draft…', self.save_project)]:
            bar.add(text, act)
        bar.add('Kit name', gap=px(14))
        bar.add(widget=ttk.Entry(bar, font=F['base'], textvariable=self.name, width=18))
        bar.add('Shuffle all', lambda: self.shuffle(range(len(t8k.SLOTS))), gap=px(14))
        bar.add('Keep to kit', self.toggle_keep, key='keep')
        bar.add('← Back', self.back)
        bar.add('Add to library…', self.add_to_library, key='add', gap=px(14))
        bar.add('', key='kept', fg=DIM)
        bar.light('keep', self.keep_to_kit)

    def add_pads(self, kit):
        """The pads in a scrolling area: as many columns as fit, more rows when narrow, never squeezed."""
        scroller = tk.Frame(kit, bg=BG)
        scroller.pack(fill='both', expand=True, padx=(5, 0), pady=(8, 4))
        self.pad_canvas = tk.Canvas(scroller, bg=BG, highlightthickness=0)
        vbar = ttk.Scrollbar(scroller, command=self.pad_canvas.yview)
        self.pad_canvas.config(yscrollcommand=vbar.set)
        vbar.pack(side='right', fill='y')
        self.pad_canvas.pack(side='left', fill='both', expand=True)
        grid = self.grid = tk.Frame(self.pad_canvas, bg=BG)
        win = self.pad_canvas.create_window(0, 0, window=grid, anchor='nw')
        self.pad_canvas.bind('<Configure>', lambda e: (self.pad_canvas.itemconfig(win, width=e.width), self.reflow()))
        grid.bind('<Configure>', lambda e: self.pad_canvas.config(scrollregion=self.pad_canvas.bbox('all')))
        # each pad is drawn on one canvas: Windows moves and repaints every widget on each resize step, and ten
        # widgets per pad made resizing take ~0.4 s per step (one canvas: ~0.05 s)
        for i in range(len(t8k.SLOTS)):
            cv = tk.Canvas(grid, bg=PANEL, highlightthickness=0, cursor='hand2', height=px(250))
            cv.bind('<Configure>', lambda e, i=i: self.draw_pad(i))
            cv.bind('<Button-1>', lambda e, i=i: self.pad_click(i, e))
            cv.tag_bind('btn', '<Enter>', lambda e, cv=cv: self.pad_hover(cv, True))
            cv.tag_bind('btn', '<Leave>', lambda e, cv=cv: self.pad_hover(cv, False))
            cv.drop_target_register(DND_FILES)
            cv.dnd_bind('<<Drop>>', lambda e, i=i: self.drop(e, i))
            self.pads.append(dict(frame=cv, cv=cv, texts=None, spare=True, drawn=None))
        return scroller

    def pad_at(self, x_root, y_root):
        """The number of the pad under this point of the screen, or None."""
        w, frames = self.root.winfo_containing(x_root, y_root), [p['frame'] for p in self.pads]
        return frames.index(w) if w in frames else None

    def show_total(self):
        sizes = [s.nbytes() for s in self.slots if s.audio is not None]
        total, ram = sum(sizes), sum(map(lib.cost, sizes))
        self.total['text'] = (f'This kit {total / 2 ** 20:.2f} / 12 MB   ·   '
                              f'RAM {ram / lib.BYTES_PER_SECOND:.1f} s (whole 1.49 s blocks)')
        self.total['foreground'] = WARN if total > KIT_MAX else TEXT

    def add_to_library(self):
        """Put a finished copy of the kit on the pads in the library, or update the one that is there. True
        when it is."""
        kit, was = self.on_pads(), self.state()
        if not add_kit(self, kit):
            return False
        self.remember(was)
        self.kept, self.kit_name = kit.kept, kit.name  # not typed: the next kit folder brings its own name
        self.name.set(kit.name)
        self.refresh()
        self.dirty = False
        self.show_kept()
        self.forget_picked()
        self.tr8s_changed()
        return True

    def show_kept(self):
        """Next to Add to library: the group the kit is in there, and whether it has changed since."""
        self.build_bar.say('add', 'Update in library…' if self.kept else 'Add to library…')
        self.build_bar.say('kept', f'In {self.kept.bank}' + (', changed since' if self.dirty else '') if self.kept else '')
