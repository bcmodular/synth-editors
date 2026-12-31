"""The Build view: the sample folders, and the 11 pads of the kit that is being made (part of App)."""
import tkinter as tk
from tkinter import ttk

from tkinterdnd2 import DND_FILES

from kits import library as lib
from kits.slot import KIT_MAX
from tr8s import t8k
from window.add_window import add_kit
from window.browser import Browser
from window.draft_list import DraftList
from window.kit_samples import KitSamples
from window.look import ACCENT, BG, DIM, F, LINE, PANEL, TEXT, WARN, px
from window.tag_box import Cover
from window.tips import Tip, mark
from window.widgets import ButtonBar, wrap

PADS_HELP = """Click a pad: select it and hear it
1 to 0, and -: play the pads
Space: play or stop the pattern, which follows your changes
Drop samples from the Finder on a pad, or drag them there from the list
Lock a pad with the padlock, or L: a kit you click goes on the other pads
Click the colored header: the pad's color on the TR-8S"""
BAR_TIPS = {
    'New kit': 'Empty the pads.',
    'Open…': 'A kit of the library, or a .t8k file.',
    'Load folder…': 'Put the samples of a folder on the pads, by type.',
    'add': 'It is finished: put it in the Library view, from where it goes to the TR-8S. It is no draft any more then.'}


class BuildView:
    def add_build(self, parent, roots, hide_hidden):
        self.add_build_bar(parent)
        panes = tk.PanedWindow(parent, orient='horizontal', bg=LINE, sashwidth=5, bd=0)
        panes.pack(fill='both', expand=True, padx=(10, 0))
        kit = ttk.Frame(panes)
        self.samples_list, self.pads_cover = KitSamples(panes, self), None
        left = ttk.Frame(panes)
        self.draft_list = DraftList(left, self)
        self.draft_list.pack(fill='x')
        self.browser = Browser(left, self, roots, hide_hidden)
        self.browser.pack(fill='both', expand=True)
        panes.add(left, minsize=240, width=320)
        panes.add(self.samples_list, minsize=150, width=px(290))
        panes.add(kit, minsize=360)
        head = ttk.Frame(kit, padding=(8, 0, 10, 0))
        head.pack(fill='x')
        mark(head, PADS_HELP).pack(side='left')
        self.total = ttk.Label(head, anchor='e')
        self.total.pack(side='right')
        self.total.tip = Tip(self.total, 'What the kit takes in the memory of the TR-8S. Each sample takes whole blocks of '
                                         '1.49 s.')
        self.build_said = wrap(tk.Label(head, bg=BG, fg=ACCENT, font=F['small'], anchor='w', justify='left'))
        self.build_said.pack(side='left', fill='x', expand=True, padx=px(8))
        self.add_pads(kit)
        self.pads_cover = Cover(kit)
        self.show_undo()
        self.draft_list.show()

    def kits_selected(self, kits):
        """The kits selected in the list are others, or marked in another way. The pads and samples are those of one kit."""
        self.samples_list.tags.show(kits)
        if self.pads_cover:
            self.several = len(kits) > 1
            self.samples_list.cover.show(self.several)
            self.pads_cover.show(self.several, f'{len(kits)} kits are selected.\nSelect one to see its pads.')
            for key in ('add', 'Load folder…'):
                self.build_bar.enable(key, not self.several)

    def add_build_bar(self, parent):
        bar = self.build_bar = ButtonBar(parent, BG)
        bar.pack(fill='x', padx=10, pady=(0, 8))
        for text, act in [('New kit', self.new), ('Open…', self.open), ('Load folder…', self.load_folder)]:
            bar.add(text, act)
        bar.add('Kit name', gap=px(14))
        bar.add(widget=ttk.Entry(bar, font=F['base'], textvariable=self.name, width=18))
        bar.add('Undo', self.undo, key='undo', gap=px(14))
        bar.add('Add to library…', self.add_to_library, key='add', gap=px(14))
        bar.add('', key='kept', fg=DIM)
        bar.explain(**BAR_TIPS)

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
            cv.tip = Tip(cv, lambda x, y, i=i: self.pad_tip(i, x, y))
            cv.drop_target_register(DND_FILES)
            cv.dnd_bind('<<DropEnter>>', lambda e, i=i: (self.select(i), e.action)[1])
            cv.dnd_bind('<<Drop>>', lambda e, i=i: self.drop(e, i))
            self.pads.append(dict(frame=cv, cv=cv, texts=None, spare=True, drawn=None))

    def pad_at(self, x_root, y_root):
        """The number of the pad under this point of the screen, or None."""
        w, frames = self.root.winfo_containing(x_root, y_root), [p['frame'] for p in self.pads]
        return frames.index(w) if w in frames else None

    def show_total(self):
        sizes = [s.nbytes() for s in self.slots if s.audio is not None]
        total, ram = sum(sizes), sum(map(lib.cost, sizes))
        self.total['text'] = (f'This kit {total / 2 ** 20:.2f} / 12 MB   ·   '
                              f'RAM {ram / lib.BYTES_PER_SECOND:.1f} s')
        self.total['foreground'] = WARN if total > KIT_MAX else TEXT

    def add_to_library(self):
        """Put a finished copy of the kit on the pads in the library, or update the one that is there. True
        when it is."""
        kit, was = self.on_pads(), self.state()
        if not add_kit(self, kit):
            return False
        self.remember('the kit\'s name and place', was)
        self.drop_draft()
        self.kept, self.kit_name = kit.kept, kit.name  # not typed: the next kit folder brings its own name
        self.set_name(kit.name)
        self.refresh()
        self.dirty = False
        self.show_kept()
        self.forget_picked()
        self.tr8s_changed()
        return True

    def show_kept(self):
        """Next to Add to library: the group the kit is in there, and whether it has changed since."""
        self.build_bar.say('add', 'Update in library…' if self.kept else 'Add to library…')
        self.build_bar.say('kept', 'In the library' + (', changed since' if self.dirty else '') if self.kept else 'Draft' if self.draft else '')
