"""The sample library beside the pads: folders, search, types, kits and kit folders."""
import gc
import os
import queue
import threading
import time
import tkinter as tk
from collections import Counter
from tkinter import filedialog, messagebox, ttk

import soundfile as sf
from tkinterdnd2 import DND_FILES

import config
import library as lib
import preview
import sounds
import t8k
from backup_list import BACKUPS, FACTORY, SONGS, BackupList
from config import APP, PROJ_EXT
from dsp import EXTS, RATE
from look import ACCENT, BG, DIM, F, UNUSED, USED, px
from widgets import button, ButtonBar, Legend

ON_TR8S = 'On TR-8S'  # library filter: files already on the TR-8S
KITS = 'Kits'  # library filter: your kits, on the PC and on the TR-8S
KIT_FOLDERS = 'Kit folders'  # library filter: folders in the sample packs that hold one kit
MOST_ROWS = 1000  # a search or type filter lists this many samples


class Browser(tk.Frame, BackupList):
    """Sample packs: folder tree, type chips with counts, search. Click previews; double-click / Enter loads into
    the selected pad (several selected samples fill the following pads); or drag samples onto any pad.
    Drop folders or files here to add them. The TR-8S folder lists the samples on the TR-8S (from the last read);
    loading one makes the pad use it as it is, with no new memory (USB only)."""
    TR8S = 'tr8s:'  # tree id prefix of a sample on the TR-8S, e.g. 'tr8s:640'
    KIT_FOLDER = 'kits:'  # tree id prefix of a folder that holds one kit
    KIT = 'kit:'  # tree id prefix of a kit: its file path, or its name if it is only on the TR-8S


    def __init__(self, parent, app, roots, backups=()):
        super().__init__(parent, bg=BG)
        # a folder that is not there now (a drive not plugged in) stays in the library
        self.app, self.roots, self.type, self.press_at = app, [os.path.normpath(r) for r in roots], None, None
        self.lib, self.index, self.kit_files = lib.Library(), lib.Index(config.LIBRARY, ('.t8k', PROJ_EXT)), {}
        self.scan, self.scanning, self.read = 0, threading.Lock(), 0  # number of the latest scan; files it has read
        self.away = None  # library folders that were not there at the last scan
        self.matches, self.typing, self.shown = None, None, ()  # shown: the selection last previewed
        head = tk.Frame(self, bg=BG)
        head.pack(fill='x', pady=(0, 6))
        tk.Label(head, text='LIBRARY', bg=BG, fg=DIM, font=F['small_bold']).pack(side='left')
        self.reading = tk.Label(head, bg=BG, fg=ACCENT, font=F['small'])
        self.reading.pack(side='left', padx=6)
        button(head, '+ Folder', self.add).pack(side='right')
        button(head, '− Remove', self.remove).pack(side='right', padx=4)
        self.q = tk.StringVar()
        self.q.trace_add('write', lambda *_: self.search())
        search = tk.Frame(self, bg=BG)
        search.pack(fill='x')
        ttk.Label(search, text='Search').pack(side='left', padx=(0, 6))
        ttk.Entry(search, font=F['base'], textvariable=self.q).pack(side='left', fill='x', expand=True)
        self.chips = ButtonBar(self, BG, gap=px(2), font='small')
        self.chips.pack(fill='x', pady=6)
        Legend(self, BG, font='small',
               text='Click = preview · double-click / Enter = load into the selected pad · drag onto a pad · drop '
                    'folders or files here to add them. Kit folders: a click puts the whole kit on the pads. Songs, Factory, Backups: double-click = open the kit. TR-8S column: {green} = used by a kit, {yellow} = on the '
                    'TR-8S but in no kit.').pack(side='bottom', fill='x', pady=(4, 8))
        self.add_backup_bar(backups)
        button(self, 'Close all folders', self.close_all, font=F['small']).pack(side='bottom', anchor='w')
        box = tk.Frame(self, bg=BG)
        box.pack(fill='both', expand=True)
        self.tree = ttk.Treeview(box, columns=('type', 'len', 'dev'), selectmode='extended')
        for col, text in (('#0', 'Sample'), ('type', 'Type'), ('len', 'Length'), ('dev', 'TR-8S')):
            self.tree.heading(col, text=text, anchor='w')
            self.tree.column(col, minwidth=10, stretch=False, anchor='w')
        self.tree.bind('<Configure>', lambda e: self.fit_columns(e.width))
        self.tree.tag_configure('used', foreground=USED)
        self.tree.tag_configure('unused', foreground=UNUSED)
        bar = ttk.Scrollbar(box, command=self.tree.yview)
        self.tree.config(yscrollcommand=bar.set)
        bar.pack(side='right', fill='y')
        self.tree.pack(fill='both', expand=True)
        self.tree.bind('<<TreeviewSelect>>', lambda e: self.preview())
        self.tree.bind('<<TreeviewOpen>>', lambda e: self.expand(self.tree.focus()))
        self.tree.bind('<Double-1>', lambda e: self.load(self.app.sel) if self.files() else None)
        self.tree.bind('<Return>', lambda e: self.load(self.app.sel))
        self.tree.bind('<ButtonPress-1>', lambda e: setattr(self, 'press_at', (e.x_root, e.y_root)))
        self.tree.bind('<ButtonRelease-1>', self.release)
        self.tree.drop_target_register(DND_FILES)
        self.tree.dnd_bind('<<Drop>>', self.drop)
        self.rescan()

    def fit_columns(self, width):
        """Columns never show cut-off text: when the list is narrow, whole columns are hidden (Type first, then
        TR-8S, then Length) and the names get the rest of the width. Lists from a TR-8S only need its column, and kit
        folders none: they are many levels deep."""
        rest, shown = width - px(110), []
        dev = dict(dev=px(100))
        columns = {SONGS: dev, FACTORY: dev, BACKUPS: dev, KIT_FOLDERS: {}}.get(
            self.type, dict(len=px(56), dev=px(100), type=px(70)))
        for col, w in columns.items():
            if w <= rest:
                shown.append(col)
                rest -= w
                self.tree.column(col, width=w)
        cols = tuple(c for c in ('type', 'len', 'dev') if c in shown)
        if tuple(self.tree['displaycolumns']) != cols:
            self.tree['displaycolumns'] = cols or ''
        self.tree.column('#0', width=px(110) + rest)

    @property
    def items(self):
        return self.lib.items

    WAIT = False  # the self-test: finish each scan before going on

    def rescan(self):
        """Read the folders in the background; the list from last time is shown meanwhile."""
        self.scan += 1
        mine, roots, first, out = self.scan, list(self.roots), self.scan == 1, queue.SimpleQueue()

        def kit_files():
            return [os.path.join(d, f) for d, _, fs in os.walk(config.KITS_DIR) for f in fs
                    if f.lower().endswith(('.t8k', PROJ_EXT))]

        def work():
            gc.disable()  # one clean-up pass over a big library's rows is an audible gap in the pattern
            try:
                with self.scanning:  # an older scan stops first
                    if first:
                        self.index.load()
                        out.put((self.index.library(roots), kit_files()))
                    self.index.update(roots, lambda n: setattr(self, 'read', n), lambda: self.scan != mine)
                    out.put((self.index.library(roots), kit_files()))
            except lib.Cancelled:
                pass
            except Exception as ex:  # shown in the window: a thread's own errors would go unseen
                out.put(ex)
            gc.freeze()  # the library's rows are left out of later passes; they are freed without them
            gc.enable()
            out.put(None)

        self.read = 0
        thread = threading.Thread(target=work, daemon=True)
        thread.start()
        if self.WAIT:
            thread.join()
        self.follow(mine, out)

    def follow(self, mine, out):
        """Show what scan `mine` finds, until it ends or a newer one replaces it."""
        while mine == self.scan and not out.empty():
            found = out.get()
            if found is None:
                return self.reading.config(text='')
            if isinstance(found, Exception):
                messagebox.showerror(APP, f'Could not read the library folders:\n{found}')
            else:
                self.show(*found)
        if mine == self.scan:
            self.reading.config(text=f'reading… {self.read:,}' if self.read else 'reading…')
            self.after(150, lambda: self.follow(mine, out))

    def show(self, library, kit_files):
        files = {os.path.normcase(p): p for p in reversed(library.kit_files + kit_files)}
        away = [r for r in self.roots if not os.path.exists(r)]
        if (library, files, away) != (self.lib, self.kit_files, self.away):  # else leave the list, with its open folders, alone
            self.lib, self.kit_files, self.away, self.matches = library, files, away, None
            self.counts = Counter(it.type for it in library.items if not it.copy)
            self.chips_fill()
            self.fill()

    def add_kit_files(self, paths):
        """List kits that were just saved, without a scan."""
        self.show(self.lib, [*self.kit_files.values(), *paths])

    def search(self):
        """Search a moment after the last key, not on each one."""
        if self.typing:
            self.after_cancel(self.typing)
        self.typing = self.after(200, self.fill)

    def found(self):
        """Samples with every word of Search in their name or folders, each recording once."""
        words = self.q.get().lower().split()
        if not self.matches or self.matches[0] != words:
            hits = [it for it in self.items if not it.copy]
            for w in words:
                hits = [it for it in hits if w in it.rel.lower()]
            self.matches = words, hits, {}
        return self.matches[1]

    def pool(self):
        """{type: paths} of the single hits Search shows, for Shuffle."""
        hits, pool = self.found(), self.matches[2]
        if not pool:
            for it in hits:
                if self.is_hit(it):
                    pool.setdefault(it.type, []).append(it.path)
        return pool

    @staticmethod
    def is_hit(it):
        return it.type in sounds.TYPE_NAMES and it.secs <= 4 and not sounds.is_loop(it.rel)

    def device(self):
        """(TR-8S samples by tone id, Counter of how many kits use each) from the last read; empty if never read."""
        st = self.app.mem.state
        if not st:
            return {}, Counter()
        return {t['id']: t for t in st['tones']}, Counter(t for k in st['kits'] for t in set(k['tones']))

    def chips_fill(self):
        self.chips.clear()
        counts = getattr(self, 'counts', Counter())
        chips = [(None, f'All {sum(counts.values())}')] + [(t, f'{t} {counts[t]}') for t in lib.TYPE_NAMES if counts[t]]
        if self.app.mem.state:
            chips.append((ON_TR8S, f'On TR-8S {len(self.app.mem.state["tones"])}'))
        chips.append((KITS, f'Kits {len(self.kits())}'))
        if self.lib.kits:
            chips.append((KIT_FOLDERS, f'Kit folders {len(self.lib.kits)}'))
        chips.append((SONGS, f'Songs {len(self.shelf.by_slot())}'))
        if os.path.exists(config.FACTORY):
            chips.append((FACTORY, FACTORY))
        chips.append((BACKUPS, BACKUPS))
        self.chips.lit = {str(self.type)}
        for t, text in chips:
            self.chips.add(text, lambda t=t: self.pick(t), key=str(t))
        self.chips.lay()

    def pick(self, t):
        self.type = t
        self.show_backup_bar(t in (KITS, SONGS, FACTORY, BACKUPS))
        self.fit_columns(self.tree.winfo_width())
        self.chips_fill()
        self.fill()

    @staticmethod
    def status(versions, kits):
        """(TR-8S column text, row tag) for the TR-8S copies of a sample."""
        if not versions:
            return '', ()
        n = sum(kits[v['id']] for v in versions)
        us = ', '.join(str(v['id'] - t8k.USER_TONE + 1) for v in versions)
        return (f'US {us} · {n} kit{"s" if n != 1 else ""}', ('used',)) if n else (f'US {us} · no kit', ('unused',))

    def kits(self):
        """Your kits by name: {name: (kit file paths on the PC, TR-8S kit slots)}. On the TR-8S only kits with your
        samples, or with the name of a kit file, count as yours (factory kits use built-in sounds only)."""
        # shortcut: a kit file's name is its file name (the name inside is not read, to keep the list fast)
        out = {}
        for path in sorted(self.kit_files.values(), key=lambda p: not p.endswith(PROJ_EXT)):  # opens the project first
            out.setdefault(os.path.splitext(os.path.basename(path))[0].upper()[:16].strip(), ([], []))[0].append(path)
        for k in (self.app.mem.state or {}).get('kits', []):
            name = k['name'].upper().strip()
            if any(t >= t8k.USER_TONE for t in k['tones']) or name in out:
                out.setdefault(name, ([], []))[1].append(k['id'] + 1)
        return out

    def fill_kits(self, words):
        for name, (paths, slots) in sorted(self.kits().items()):
            if not self.matches_words(name, words):
                continue
            where = ' · '.join((['Computer'] if paths else []) + ([f'TR-8S {", ".join(map(str, slots))}'] if slots else []))
            self.tree.insert('', 'end', iid=f'{self.KIT}{paths[0] if paths else name}', text=name,
                             values=('Project' if paths and paths[0].endswith(PROJ_EXT) else 'Kit', '', where))

    def fill_kit_folders(self, words):
        """The kits in the folders they are in on the disk: those often say more about a kit than its name."""
        for k in self.lib.kits:
            rel = k.path[len(k.root):].strip(os.sep)
            if self.matches_words(f'{k.pack} {rel}', words):
                parent = self.folder(k.root, os.path.dirname(rel), bool(words))
                self.tree.insert(parent, 'end', iid=f'{self.KIT_FOLDER}{k.path}', text=f'{k.name}  ({len(k.files)})')
        for root in self.tree.get_children():
            self.tree.item(root, open=True)
            self.open_only(root)

    def open_only(self, folder):
        """Open what is alone in its folder, at every level: opening the outer one then shows where there is a choice."""
        inside = [i for i in self.tree.get_children(folder) if i.startswith('d:')]
        for i in inside:
            if len(self.tree.get_children(folder)) == 1:
                self.tree.item(i, open=True)
            self.open_only(i)

    def fill(self):
        self.typing = None
        was = self.tree.selection()
        opened = self.opened()
        self.tree.delete(*self.tree.get_children())
        q = self.q.get().strip().lower()
        lists = {KITS: self.fill_kits, KIT_FOLDERS: self.fill_kit_folders, SONGS: self.fill_songs,
                 FACTORY: self.fill_factory, BACKUPS: self.fill_backups}
        if self.type in lists:
            lists[self.type](q.split())
        else:
            self.fill_samples(q)
        for iid in opened:
            if self.tree.exists(iid):
                self.tree.item(iid, open=True)
                self.expand(iid)
        self.shown = tuple(i for i in was if self.tree.exists(i))  # still selected: not a click, so no preview
        self.tree.selection_set(self.shown)

    def opened(self, parent=''):
        """Open folders, outer ones first."""
        out = []
        for iid in self.tree.get_children(parent):
            if iid.startswith('d:') and self.tree.item(iid, 'open'):
                out += [iid, *self.opened(iid)]
        return out

    def row(self, parent, it):
        if not self.tree.exists(it.path):
            tones, kits = self.device()
            state = dict(tones=list(tones.values())) if self.app.mem.state else None
            text, tag = self.status(self.app.uploads.on_device(it.path, state), kits)
            self.tree.insert(parent, 'end', iid=it.path, text=os.path.basename(it.path), tags=tag,
                             values=(it.type, f'{it.secs:.2f}s', text))

    def expand(self, iid):
        """Fill a folder when it is first opened: a library can hold far more rows than the list can."""
        root, _, rel = iid[2:].partition('|')
        entry = self.lib.folders.get((root, rel))
        if not entry or not self.tree.exists(f'd:…{iid}'):
            return
        self.tree.delete(f'd:…{iid}')
        for name in entry[0]:
            self.closed(iid, root, os.path.join(rel, name))
        for it in self.items[entry[1]:entry[2]]:
            self.row(iid, it)

    def closed(self, parent, root, rel):
        """A folder row, with a placeholder inside until it is opened."""
        iid = f'd:{root}|{rel}'
        gone = not rel and root in (self.away or ())
        away = '  (not connected)' if gone else ''
        self.tree.insert(parent, 'end', iid=iid, text=os.path.basename(rel or root) + away)
        self.tree.insert(iid, 'end', iid=f'd:…{iid}', text='…')

    def fill_samples(self, q):
        if q or self.type:
            self.fill_hits(self.sent(q) if self.type == ON_TR8S else self.of_type())
        else:
            self.fill_folders()
        if self.type in (None, ON_TR8S):
            self.fill_tr8s(q)

    def sent(self, q):
        """The library's samples that are on the TR-8S."""
        uploads, state = self.app.uploads, self.app.mem.state
        sent = {p for p in uploads.files if uploads.on_device(p, state)}
        if not sent:
            return []
        words = q.split()
        return [it for it in self.items if uploads.key(it.path) in sent and all(w in it.rel.lower() for w in words)]

    def of_type(self):
        """What Search finds, of the picked type."""
        return [it for it in self.found() if self.type in (None, it.type)]

    def fill_hits(self, hits):
        for it in hits[:MOST_ROWS]:
            self.row('' if it.path == it.root else self.folder(it.root, os.path.dirname(it.rel), True), it)
        if len(hits) > MOST_ROWS:
            self.tree.insert('', 'end', iid='d:more', text=f'{len(hits) - MOST_ROWS:,} more: use Search')

    def fill_folders(self):
        """The library's folders, closed, and its single sample files."""
        for root in self.roots:
            if root.lower().endswith(EXTS):
                _, first, end = self.lib.folders.get((root, ''), ([], 0, 0))
                for it in self.items[first:end]:
                    self.row('', it)
            else:
                self.closed('', root, '')

    def fill_tr8s(self, q):
        """Every sample on the TR-8S, also ones that are not in the library, in a folder at the top."""
        tones, kits = self.device()
        if not tones:
            return
        read = time.strftime('%d %b %H:%M', time.localtime(self.app.mem.read_at))
        folder = self.tree.insert('', 0, iid='d:tr8s', open=self.type == ON_TR8S or bool(q),
                                  text=f'TR-8S samples (read {read})')
        for t in tones.values():
            if q in t['name'].lower():
                text, tag = self.status([t], kits)
                self.tree.insert(folder, 'end', iid=f'{self.TR8S}{t["id"]}', text=t['name'], tags=tag,
                                 values=(lib.categorize(t['name']), f'{t["size"] / 2 / RATE:.2f}s', text))

    def folder(self, root, rel, open_all):
        iid = f'd:{root}|{rel}'
        if not self.tree.exists(iid):
            parent = '' if not rel else self.folder(root, os.path.dirname(rel), open_all)
            self.tree.insert(parent, 'end', iid=iid, text=os.path.basename(rel or root), open=open_all)
        return iid

    def close_all(self, parent=''):
        for iid in self.tree.get_children(parent):
            self.tree.item(iid, open=False)
            self.close_all(iid)

    def files(self):
        return [i for i in self.tree.selection() if not i.startswith('d:')]

    def preview(self):
        if self.tree.selection() == self.shown:
            return
        files, self.shown = self.files(), self.tree.selection()
        if len(files) == 1:
            self.preview_one(files[0])

    def preview_one(self, row):
        """Rows that take a moment wait for a held arrow key: only where it stops."""
        if row.startswith(self.KIT_FOLDER):
            self.after(120, lambda: self.load_kit_folder(row))
        elif row.startswith((self.KIT, self.BACKUP)):
            self.after(250, lambda: [row] == self.files() and self.hear_selected())
        elif not row.startswith(self.TR8S):  # its audio is not here
            self.play_file(row)

    def play_file(self, path):
        try:
            a, sr = sf.read(path, dtype='float32', always_2d=True)
            preview.play(a[:, :2], sr)
            self.app.show_output()
        except RuntimeError:
            pass  # unreadable file: preview is best-effort

    def load_kit_folder(self, iid):
        kit = next((k for k in self.lib.kits if f'{self.KIT_FOLDER}{k.path}' == iid), None)
        if kit and iid in self.tree.selection():
            self.app.load_kit(kit)

    def load(self, pad):
        files = self.files()
        if any(f.startswith(self.KIT_FOLDER) for f in files):
            return self.load_kit_folder(files[0])
        if self.selected_backup():
            return self.app.open_backup(self.selected_backup())
        kits = [f[len(self.KIT):] for f in files if f.startswith(self.KIT)]
        if kits:
            return self.open_kit(kits[0])
        if files:
            self.app.assign(files, pad)
            self.app.select(min(pad + len(files), 10))  # next pad, so a kit can be built click by click

    def open_kit(self, path):
        """Open a kit file; a kit without one is only on the TR-8S, and then this is its name."""
        if os.path.exists(path):
            return self.app.open(path)
        messagebox.showinfo(APP, f'{path} is only on the TR-8S. Opening kits from the TR-8S is not possible yet: open its '
                                 '.t8k (export it to the SD card on the TR-8S).')

    def release(self, e):
        if not self.press_at or abs(e.x_root - self.press_at[0]) + abs(e.y_root - self.press_at[1]) < 8:
            return
        w = self.app.root.winfo_containing(e.x_root, e.y_root)
        frames = [p['frame'] for p in self.app.pads]
        while w is not None and w not in frames:
            w = w.master
        if w is not None:
            self.load(frames.index(w))

    def add_roots(self, paths):
        """Add sample folders or single sample files to the library (each once)."""
        new = [os.path.normpath(p) for p in paths if os.path.isdir(p) or p.lower().endswith(EXTS)]
        new = [p for p in dict.fromkeys(new) if p not in self.roots]
        if new:
            self.roots += new
            self.rescan()

    def drop(self, e):
        paths = self.app.root.tk.splitlist(e.data)
        self.add_backups([p for p in paths if p.lower().endswith('.bin')])
        self.add_roots(paths)
        return e.action

    def add(self):
        d = filedialog.askdirectory(title='Add a sample folder or sample pack to the library')
        if d:
            self.add_roots([d])

    def remove(self):
        sel = self.tree.selection()
        if self.type == BACKUPS:
            return self.remove_backup(sel)
        root = next((r for r in self.roots if sel and (sel[0] == r or sel[0].startswith(f'd:{r}|') or
                                                      sel[0].startswith(r + os.sep))), None)
        if not root:
            return messagebox.showinfo(APP, 'Select something inside the sample pack you want to remove from the '
                                            'library. Files on disk are not touched.')
        self.roots.remove(root)
        self.rescan()
