"""The TR-8S memory window: its samples and kits, deleting samples, and Optimize."""
import time
import tkinter as tk
from tkinter import messagebox, ttk

import library as lib
import t8k
from config import APP
from device import on_device, read_device
from look import BG, DIM, F, PANEL, TEXT, px
from widgets import button


def unused_tones(state):
    in_use = {t for k in state['kits'] for t in k['tones']}
    return [t for t in state['tones'] if t['id'] not in in_use]


def details(app):
    """TR-8S memory window: what is on the machine (read live over USB) and tools to clean it up."""
    top = tk.Toplevel(app.root, bg=BG, padx=12, pady=12)
    top.title('TR-8S memory')
    top.geometry(f'{px(760)}x{px(820)}')
    tk.Label(top, bg=BG, fg=DIM, justify='left', wraplength=670, font=F['base'],
             text=f'The TR-8S keeps every imported sample in one shared memory: {lib.DEVICE_SECONDS:.0f} s (mono, '
                  f'44.1 kHz) and {lib.DEVICE_SAMPLES} samples for all {lib.DEVICE_KITS} kits. Every sample takes '
                  'whole 1.49 s blocks: up to 1.48 s mono (or 0.74 s stereo) is one block. Importing a kit stores '
                  'its samples again even if the TR-8S already has them. Connect the TR-8S by USB (not Storage '
                  'mode) to read it; reading changes nothing.').pack(fill='x')

    usb = tk.Frame(top, bg=PANEL, padx=8, pady=6)
    usb.pack(fill='x', pady=8)
    report = tk.Label(usb, bg=PANEL, fg=TEXT, justify='left', anchor='nw', wraplength=480, font=F['base'])
    report.pack(side='left', fill='both', expand=True)
    acts = tk.Frame(usb, bg=PANEL)
    acts.pack(side='right', anchor='n')

    box = tk.Frame(top, bg=BG)
    box.pack(fill='x')
    tree = ttk.Treeview(box, columns=('n', 'secs'), selectmode='none', height=6)
    for col, text, w in (('#0', 'Kits using your samples', 420), ('n', 'Samples', 80), ('secs', 'Memory', 90)):
        tree.heading(col, text=text, anchor='w')
        tree.column(col, width=w, anchor='w')
    tree.pack(fill='x')

    head = tk.Frame(top, bg=BG)
    head.pack(fill='x', pady=(10, 2))
    tk.Label(head, bg=BG, fg=DIM, font=F['small_bold'], text='SAMPLES ON THE TR-8S  (select one or more)').pack(
        side='left')
    box2 = tk.Frame(top, bg=BG)
    box2.pack(fill='both', expand=True)
    samples = ttk.Treeview(box2, columns=('mem', 'kits'), selectmode='extended')
    for col, text, w in (('#0', 'Sample', 230), ('mem', 'Memory', 110), ('kits', 'Used by', 340)):
        samples.heading(col, text=text, anchor='w')
        samples.column(col, width=w, anchor='w')
    bar = ttk.Scrollbar(box2, command=samples.yview)
    samples.config(yscrollcommand=bar.set)
    bar.pack(side='right', fill='y')
    samples.pack(fill='both', expand=True)
    types = tk.Label(top, bg=BG, fg=TEXT, justify='left', anchor='w', wraplength=670, font=F['base'])
    types.pack(fill='x', pady=(8, 0))

    def status(text):
        report.config(text=text)
        top.update()

    def show():
        st = app.mem.state
        tree.delete(*tree.get_children())
        samples.delete(*samples.get_children())
        for b in (del_btn, opt_btn, sel_btn):
            b.config(state='normal' if st else 'disabled')
        if not st:
            report.config(text='Not read yet. Connect the TR-8S by USB and press Read TR-8S.')
            types.config(text='')
            return
        tones = {t['id']: t for t in st['tones']}
        used, n, counts, kits = app.mem.usage()
        lines = [f'TR-8S firmware {st["version"][0]}, '
                 + time.strftime('read %d %b %H:%M', time.localtime(app.mem.read_at)),
                 f'{used / lib.BYTES_PER_SECOND:.1f} / {lib.DEVICE_SECONDS:.0f} s used · {n} / {lib.DEVICE_SAMPLES} '
                 f'samples · {kits} of 128 kits use your samples']
        sto = st['storage']
        if sto['longest_free'] < sto['free_bytes']:
            lines.append(f'Fragmented: the largest free gap is {sto["longest_free"] / lib.BYTES_PER_SECOND:.1f} s '
                         'of the free memory. Optimize joins the gaps.')
        unused = unused_tones(st)
        if unused:
            secs = sum(lib.cost(t['size'] * t['channels']) for t in unused) / lib.BYTES_PER_SECOND
            lines.append(f'⚠ {len(unused)} sample{"s" if len(unused) > 1 else ""} ({secs:.1f} s) not used by any kit: '
                         + ', '.join(f'US {t["us"]} {t["name"]}' for t in unused))
        report.config(text='\n'.join(lines))
        for k in st['kits']:
            mine = sorted({t for t in k['tones'] if t in tones})
            if mine:
                mem = sum(lib.cost(tones[t]['size'] * tones[t]['channels']) for t in mine) / lib.BYTES_PER_SECOND
                tree.insert('', 'end', text=f'{k["id"] + 1:3d}  {k["name"]}', values=(len(mine), f'{mem:.1f} s'))
        for t in st['tones']:
            users = [f'{k["id"] + 1} {k["name"]}' for k in st['kits'] if t['id'] in k['tones']]
            cost = lib.cost(t['size'] * t['channels'])
            samples.insert('', 'end', iid=str(t['id']), text=f'US {t["us"]:<4} {t["name"]}',
                           values=(f'{cost // lib.BLOCK_BYTES} block{"s" if cost > lib.BLOCK_BYTES else ""} '
                                   f'({cost / lib.BYTES_PER_SECOND:.1f} s)', ', '.join(users) or 'no kit (unused)'))
        types.config(text='Samples on the TR-8S by type: ' +
                          (' · '.join(f'{t} {counts[t]}' for t in lib.TYPE_NAMES if counts[t]) or '—'))

    def read():
        read_device(app, top)
        show()

    def delete_unused():
        unused = unused_tones(app.mem.state)
        if not unused:
            return messagebox.showinfo(APP, 'Every sample on the TR-8S is used by a kit. Read the TR-8S again if '
                                            'you changed it since.', parent=top)
        secs = sum(lib.cost(t['size'] * t['channels']) for t in unused) / lib.BYTES_PER_SECOND
        if not messagebox.askyesno(APP, f'Delete these {len(unused)} samples from the TR-8S? No kit uses them '
                                        f'({secs:.1f} s of memory). This cannot be undone.\n\n' +
                                        ', '.join(f'US {t["us"]} {t["name"]}' for t in unused), parent=top):
            return

        def work(dev):
            kits = [dev.read_kit(k) for k in range(128)]  # fresh: respects a kit changed on the TR-8S since
            with dev.locked('Kit Loader: deleting samples'):
                for k, t in enumerate(unused, 1):
                    status(f'Deleting {k} / {len(unused)}: US {t["us"]} {t["name"]}…')
                    dev.delete_tone(t['id'], kits)  # refuses any sample a kit uses
        if on_device(app, top, work, 'Deleting samples') is None:
            read_device(app, top)  # show what did get deleted
        show()

    def delete_selected():
        ids = [int(i) for i in samples.selection()]
        if not ids:
            return messagebox.showinfo(APP, 'Select one or more samples in the list first.', parent=top)
        st = app.mem.state
        chosen = [t for t in st['tones'] if t['id'] in ids]
        affected = []
        for k in st['kits']:
            pads = [f'{t8k.SLOTS[i]} → {t8k.DEFAULT_ROM[i][1]}' for i, t in enumerate(k['tones']) if t in ids]
            if pads:
                affected.append(f'  Kit {k["id"] + 1} "{k["name"]}":  ' + ', '.join(pads))
        secs = sum(lib.cost(t['size'] * t['channels']) for t in chosen) / lib.BYTES_PER_SECOND
        samples_text = '\n'.join(f'  US {t["us"]} {t["name"]}' for t in chosen)
        if affected:
            text = (f'⚠ {"These samples are" if len(chosen) > 1 else "This sample is"} used by '
                    f'{len(affected)} kit{"s" if len(affected) > 1 else ""}. Deleting will switch those pads to the '
                    'default built-in sound:\n\n' + '\n'.join(affected) + '\n\n')
        else:
            text = ''
        text += (f'Delete {len(chosen)} sample{"s" if len(chosen) > 1 else ""} from the TR-8S ({secs:.1f} s of '
                 f'memory)? This cannot be undone.\n\n{samples_text}')
        if not (messagebox.askyesno if not affected else messagebox.askokcancel)(APP, text, parent=top,
                                                                                  icon='warning' if affected else 'question'):
            return

        def work(dev):
            with dev.locked('Kit Loader: deleting samples'):
                dev.delete_samples(ids, status)
        if on_device(app, top, work, 'Deleting samples') is None:
            read_device(app, top)  # show what did get deleted
        show()

    def optimize():
        sto = app.mem.state['storage']
        if sto['longest_free'] >= sto['free_bytes']:
            return messagebox.showinfo(APP, 'Nothing to optimize: the free memory is already in one piece. Read the '
                                            'TR-8S again if you changed it since.', parent=top)
        if not messagebox.askyesno(APP, "Optimize joins the free gaps in the sample memory. Roland's advice: make a "
                                        'backup first, and never switch the TR-8S off while it runs (it can take '
                                        'minutes). Start Optimize now?', parent=top):
            return

        def work(dev):
            with dev.locked('Kit Loader: optimizing'):
                dev.optimize(lambda pct: status(f'Optimizing… {pct}%  (do not switch the TR-8S off)'))
        on_device(app, top, work, 'Optimize')
        show()

    button(acts, 'Read TR-8S (USB)', read).pack(fill='x', pady=1)
    del_btn = button(acts, 'Delete unused samples…', delete_unused)
    del_btn.pack(fill='x', pady=1)
    opt_btn = button(acts, 'Optimize…', optimize)
    opt_btn.pack(fill='x', pady=1)
    sel_btn = button(head, 'Delete selected…', delete_selected)
    sel_btn.pack(side='right')
    for key in ('<Delete>', '<BackSpace>'):  # the Mac's delete key sends BackSpace
        samples.bind(key, lambda e: delete_selected())
    show()
