"""The TR-8S memory window: its samples and kits, deleting samples, and Optimize."""
import time
import tkinter as tk
from tkinter import messagebox, ttk

from config import APP
from kits import library as lib
from tr8s import t8k
from window.device import on_device, read_device
from window.look import BG, DIM, F, PANEL, TEXT, px
from window.widgets import button, place


def unused_tones(state):
    in_use = {t for k in state['kits'] for t in k['tones']}
    return [t for t in state['tones'] if t['id'] not in in_use]


def seconds(tones):
    """Memory these samples take on the TR-8S, in seconds of mono sound."""
    return sum(lib.cost(t['size'] * t['channels']) for t in tones) / lib.BYTES_PER_SECOND


def names(tones):
    return [f'US {t["us"]} {t["name"]}' for t in tones]


def plural(n, word='s'):
    return word if n > 1 else ''


def summary(mem):
    """The report at the top: what the TR-8S holds, as last read."""
    st, sto, unused = mem.state, mem.state['storage'], unused_tones(mem.state)
    used, n, _, kits = mem.usage()
    lines = [f'TR-8S firmware {st["version"][0]}, ' + time.strftime('read %d %b %H:%M', time.localtime(mem.read_at)),
             f'{used / lib.BYTES_PER_SECOND:.1f} / {lib.DEVICE_SECONDS:.0f} s used · {n} / {lib.DEVICE_SAMPLES} '
             f'samples · {kits} of 128 kits use your samples']
    if sto['longest_free'] < sto['free_bytes']:
        lines.append(f'Fragmented: the largest free gap is {sto["longest_free"] / lib.BYTES_PER_SECOND:.1f} s '
                     'of the free memory. Optimize joins the gaps.')
    if unused:
        lines.append(f'⚠ {len(unused)} sample{plural(len(unused))} ({seconds(unused):.1f} s) not used by any kit: '
                     + ', '.join(names(unused)))
    return '\n'.join(lines)


def pads_using(kit, ids):
    """For the question before deleting: what each pad of this kit that uses one of these samples will play."""
    return [f'{t8k.SLOTS[i]} → {t8k.DEFAULT_ROM[i][1]}' for i, t in enumerate(kit['tones']) if t in ids]


def delete_question(chosen, affected):
    """The question before deleting these samples; affected: a line for each kit that uses one."""
    text = (f'Delete {len(chosen)} sample{plural(len(chosen))} from the TR-8S ({seconds(chosen):.1f} s of '
            'memory)? This cannot be undone.\n\n' + '\n'.join(f'  {name}' for name in names(chosen)))
    if not affected:
        return text
    return (f'⚠ {"These samples are" if len(chosen) > 1 else "This sample is"} used by '
            f'{len(affected)} kit{plural(len(affected))}. Deleting will switch those pads to the '
            'default built-in sound:\n\n' + '\n'.join(affected) + '\n\n' + text)


def table(parent, columns, **options):
    """A list with these (column, heading, width)."""
    tree = ttk.Treeview(parent, columns=[c for c, _, _ in columns[1:]], **options)
    for col, text, w in columns:
        tree.heading(col, text=text, anchor='w')
        tree.column(col, width=w, anchor='w')
    return tree


def details(app):
    """TR-8S memory window: what is on the machine (read live over USB) and tools to clean it up."""
    MemoryWindow(app)


class MemoryWindow:
    def __init__(self, app):
        self.app = app
        self.top = top = tk.Toplevel(app.root, bg=BG, padx=12, pady=12)
        top.title('TR-8S memory')
        place(top, app.root, (px(760), px(820)))
        tk.Label(top, bg=BG, fg=DIM, justify='left', wraplength=670, font=F['base'],
                 text=f'The TR-8S keeps every imported sample in one shared memory: {lib.DEVICE_SECONDS:.0f} s (mono, '
                      f'44.1 kHz) and {lib.DEVICE_SAMPLES} samples for all {lib.DEVICE_KITS} kits. Every sample takes '
                      'whole 1.49 s blocks: up to 1.48 s mono (or 0.74 s stereo) is one block. Importing a kit stores '
                      'its samples again even if the TR-8S already has them. Connect the TR-8S by USB (not Storage '
                      'mode) to read it; reading changes nothing.').pack(fill='x')
        self.add_report()
        self.add_kits()
        self.add_samples()
        self.types = tk.Label(top, bg=BG, fg=TEXT, justify='left', anchor='w', wraplength=670, font=F['base'])
        self.types.pack(fill='x', pady=(8, 0))
        self.show()

    def add_report(self):
        usb = tk.Frame(self.top, bg=PANEL, padx=8, pady=6)
        usb.pack(fill='x', pady=8)
        self.report = tk.Label(usb, bg=PANEL, fg=TEXT, justify='left', anchor='nw', wraplength=480, font=F['base'])
        self.report.pack(side='left', fill='both', expand=True)
        acts = tk.Frame(usb, bg=PANEL)
        acts.pack(side='right', anchor='n')
        button(acts, 'Read TR-8S (USB)', self.read).pack(fill='x', pady=1)
        self.tools = [button(acts, 'Delete unused samples…', self.delete_unused),
                      button(acts, 'Optimize…', self.optimize)]  # only when the TR-8S has been read
        for b in self.tools:
            b.pack(fill='x', pady=1)

    def add_kits(self):
        box = tk.Frame(self.top, bg=BG)
        box.pack(fill='x')
        self.kits = table(box, [('#0', 'Kits using your samples', 420), ('n', 'Samples', 80), ('secs', 'Memory', 90)],
                          selectmode='none', height=6)
        self.kits.pack(fill='x')

    def add_samples(self):
        head = tk.Frame(self.top, bg=BG)
        head.pack(fill='x', pady=(10, 2))
        tk.Label(head, bg=BG, fg=DIM, font=F['small_bold'], text='SAMPLES ON THE TR-8S  (select one or more)').pack(
            side='left')
        self.tools.append(button(head, 'Delete selected…', self.delete_selected))
        self.tools[-1].pack(side='right')
        box = tk.Frame(self.top, bg=BG)
        box.pack(fill='both', expand=True)
        self.samples = table(box, [('#0', 'Sample', 230), ('mem', 'Memory', 110), ('kits', 'Used by', 340)],
                             selectmode='extended')
        bar = ttk.Scrollbar(box, command=self.samples.yview)
        self.samples.config(yscrollcommand=bar.set)
        bar.pack(side='right', fill='y')
        self.samples.pack(fill='both', expand=True)
        for key in ('<Delete>', '<BackSpace>'):  # the Mac's delete key sends BackSpace
            self.samples.bind(key, lambda e: self.delete_selected())

    # ---- what it shows ----

    def status(self, text, part=0):
        self.app.progress.show(text, part)

    def show(self):
        st = self.app.mem.state
        self.kits.delete(*self.kits.get_children())
        self.samples.delete(*self.samples.get_children())
        for b in self.tools:
            b.config(state='normal' if st else 'disabled')
        if not st:
            self.report.config(text='Not read yet. Connect the TR-8S by USB and press Read TR-8S.')
            self.types.config(text='')
            return
        self.report.config(text=summary(self.app.mem))
        self.show_kits(st)
        for t in st['tones']:
            self.show_sample(t, st['kits'])
        counts = self.app.mem.usage()[2]
        self.types.config(text='Samples on the TR-8S by type: ' +
                               (' · '.join(f'{t} {counts[t]}' for t in lib.TYPE_NAMES if counts[t]) or '—'))

    def show_kits(self, st):
        for k in st['kits']:
            mine = [t for t in st['tones'] if t['id'] in k['tones']]
            if mine:
                self.kits.insert('', 'end', text=f'{k["id"] + 1:3d}  {k["name"]}',
                                 values=(len(mine), f'{seconds(mine):.1f} s'))

    def show_sample(self, t, kits):
        users = [f'{k["id"] + 1} {k["name"]}' for k in kits if t['id'] in k['tones']]
        blocks = lib.cost(t['size'] * t['channels']) // lib.BLOCK_BYTES
        self.samples.insert('', 'end', iid=str(t['id']), text=f'US {t["us"]:<4} {t["name"]}',
                            values=(f'{blocks} block{plural(blocks)} ({seconds([t]):.1f} s)',
                                    ', '.join(users) or 'no kit (unused)'))

    # ---- the buttons ----

    def tell(self, text):
        messagebox.showinfo(APP, text, parent=self.top)

    def read(self):
        read_device(self.app, self.top)
        self.show()

    def delete(self, work):
        """Run `work`, which deletes samples, and show what is on the TR-8S then, also when it failed halfway."""
        if on_device(self.app, self.top, work, 'Deleting samples') is None:
            read_device(self.app, self.top)  # show what did get deleted
        self.show()

    def delete_unused(self):
        unused = unused_tones(self.app.mem.state)
        if not unused:
            return self.tell('Every sample on the TR-8S is used by a kit. Read the TR-8S again if '
                             'you changed it since.')
        if not messagebox.askyesno(APP, f'Delete these {len(unused)} samples from the TR-8S? No kit uses them '
                                        f'({seconds(unused):.1f} s of memory). This cannot be undone.\n\n' +
                                        ', '.join(names(unused)), parent=self.top):
            return

        def work(dev):
            kits = [dev.read_kit(k) for k in range(128)]  # fresh: respects a kit changed on the TR-8S since
            with dev.locked('Kit Loader: deleting samples'):
                for k, t in enumerate(unused, 1):
                    self.status(f'Deleting {k} / {len(unused)}: US {t["us"]} {t["name"]}…', (k - 1) / len(unused))
                    dev.delete_tone(t['id'], kits)  # refuses any sample a kit uses
        self.delete(work)

    def delete_selected(self):
        ids = [int(i) for i in self.samples.selection()]
        if not ids:
            return self.tell('Select one or more samples in the list first.')
        st = self.app.mem.state
        affected = [f'  Kit {k["id"] + 1} "{k["name"]}":  ' + ', '.join(pads_using(k, ids))
                    for k in st['kits'] if pads_using(k, ids)]
        text = delete_question([t for t in st['tones'] if t['id'] in ids], affected)
        if affected:
            sure = messagebox.askokcancel(APP, text, parent=self.top, icon='warning')
        else:
            sure = messagebox.askyesno(APP, text, parent=self.top, icon='question')
        if not sure:
            return

        def work(dev):
            with dev.locked('Kit Loader: deleting samples'):
                dev.delete_samples(ids, self.status)
        self.delete(work)

    def optimize(self):
        sto = self.app.mem.state['storage']
        if sto['longest_free'] >= sto['free_bytes']:
            return self.tell('Nothing to optimize: the free memory is already in one piece. Read the '
                             'TR-8S again if you changed it since.')
        if not messagebox.askyesno(APP, "Optimize joins the free gaps in the sample memory. Roland's advice: make a "
                                        'backup first, and never switch the TR-8S off while it runs (it can take '
                                        'minutes). Start Optimize now?', parent=self.top):
            return

        def work(dev):
            with dev.locked('Kit Loader: optimizing'):
                dev.optimize(lambda pct: self.status(f'Optimizing… {pct}%', pct / 100))
        on_device(self.app, self.top, work, 'Optimize')
        self.show()
