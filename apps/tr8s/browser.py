"""The kit folders beside the pads in the Build view: search, tags, favourites and hidden kits."""
import gc
import os
import queue
import threading
import tkinter as tk
from collections import Counter
from tkinter import filedialog, messagebox, ttk

from tkinterdnd2 import DND_FILES

import config
import kit_marks
import library as lib
import sounds
from config import APP
from look import BG, DIM, F, px
from shortcuts import plain
from tree_list import TreeList
from widgets import ask_text, button, ButtonBar, Legend

STAR = '★'
ALSO = 'd:also'  # the row that says how many hidden kits match the search


class Browser(TreeList):
    """Kit folders in the folders they are in on the disk. A click puts a kit on the pads. The row of filters: favourites,
    and the kits with any of the tags that are on. Hidden kits are left out, or grey. Drop folders here to add them."""
    TITLE = 'KIT FOLDERS'
    KIT = 'kit:'  # tree id prefix of a kit: its folder

    def __init__(self, parent, app, roots, hide_hidden=True):
        super().__init__(parent, app)
        # a folder that is not there now (a drive not plugged in) stays in the list; older versions had single files too
        self.roots = [r for r in map(os.path.normpath, roots) if not r.lower().endswith(lib.EXTS)]
        self.lib, self.index = lib.Library(), lib.Index(config.LIBRARY)
        self.scan, self.scanning, self.read = 0, threading.Lock(), 0  # number of the latest scan; files it has read
        self.away, self.pooled = None, None  # away: folders that were not there at the last scan
        self.marked = {}  # {kit folder: Marks} given since the last scan began: it may have read the ones before
        self.tags, self.favourites = set(), False  # the filters that are on
        self.hide_hidden = tk.BooleanVar(value=hide_hidden)  # off: they are in the list, in grey
        button(self.head, '+ Folder', self.add).pack(side='right')
        button(self.head, '− Remove', self.remove).pack(side='right', padx=4)
        self.bar = ButtonBar(self, BG)
        self.bar.pack(fill='x', pady=(0, 6))
        self.bar.add(f'{STAR} Favourite', self.toggle_favourite, key='favourite')
        self.bar.add('Hide', self.toggle_hidden, key='hide')
        self.bar.add('Tags ▾', self.menu, key='tags')
        self.hide_box = ttk.Checkbutton(self.bar, variable=self.hide_hidden, command=self.refill, takefocus=False)
        self.bar.add(widget=self.hide_box, key='hidden', gap=px(12))
        Legend(self, BG, font='small',
               text='Click = put the kit on the pads and hear it · Favourite (F), Hide (H) and Tags are for the selected kits '
                    '(⌘-click or ⇧-click for more than one), also with a right-click · drop folders here to add them'
               ).pack(side='bottom', fill='x', pady=(4, 8))
        self.add_tree('Kit')
        self.tree.tag_configure('hidden', foreground=DIM)
        self.tree.bind('<Double-1>', lambda e: self.load())
        self.tree.bind('<Return>', lambda e: self.load())
        for keys, act in (('hH', self.toggle_hidden), ('fF', self.toggle_favourite)):
            for key in keys:
                self.tree.bind(f'<Key-{key}>', plain(act))
        for right in ('<Button-2>', '<Button-3>'):  # which one a right-click is depends on the system and its Tk
            self.tree.bind(right, self.right_click)
        self.tree.bind('<<TreeviewSelect>>', lambda e: self.show_marks(), add='+')
        self.tree.drop_target_register(DND_FILES)
        self.tree.dnd_bind('<<Drop>>', self.drop)
        self.chips_fill()
        self.show_marks()
        self.rescan()

    # ---- reading the folders ----

    WAIT = False  # the self-test: finish each scan before going on

    def rescan(self):
        """Read the folders in the background; the list from last time is shown meanwhile."""
        self.scan += 1
        mine, roots, first, out = self.scan, list(self.roots), self.scan == 1, queue.SimpleQueue()

        def work():
            gc.disable()  # one clean-up pass over a big library's rows is an audible gap in the pattern
            try:
                with self.scanning:  # an older scan stops first
                    if first:
                        self.index.load()
                        out.put(self.index.library(roots))
                    self.index.update(roots, lambda n: setattr(self, 'read', n), lambda: self.scan != mine)
                    out.put(self.index.library(roots))
            except lib.Cancelled:
                pass
            except Exception as ex:  # shown in the window: a thread's own errors would go unseen
                out.put(ex)
            gc.freeze()  # the library's rows are left out of later passes; they are freed without them
            gc.enable()
            out.put(None)

        self.read, self.marked = 0, {}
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
                messagebox.showerror(APP, f'Could not read the kit folders:\n{found}')
            else:
                self.show(found)
        if mine == self.scan:
            self.reading.config(text=f'reading… {self.read:,}' if self.read else 'reading…')
            self.after(150, lambda: self.follow(mine, out))

    def show(self, library):
        away = [r for r in self.roots if not os.path.exists(r)]
        library = self.with_marks(library)
        if (library, away) != (self.lib, self.away):  # else leave the list, with its open folders, alone
            self.lib, self.away = library, away
            self.chips_fill()
            self.fill()

    def with_marks(self, library):
        return library._replace(kits=[k._replace(marks=self.marked.get(k.path, k.marks)) for k in library.kits])

    # ---- the list ----

    def chips_fill(self):
        """All, favourites and each tag, with how many there are."""
        kits = [k for k in self.lib.kits if self.may_show(k)]
        counts = Counter(t for k in kits for t in k.marks.tags)
        self.tags &= {*counts}
        self.fill_chips([(None, f'All {len(kits)}'), (STAR, f'{STAR} {sum(k.marks.favourite for k in kits)}'),
                         *((t, f'{t} {counts[t]}') for t in self.all_tags() if counts[t])])
        self.hide_box.config(text=f'Hide hidden ({sum(k.marks.hidden for k in self.lib.kits)})')
        self.bar.drawn = None  # the box has another width
        self.bar.lay()

    def all_tags(self):
        return sorted({t for k in self.lib.kits for t in k.marks.tags}, key=str.lower)

    def lit(self):
        return {*self.tags, *([STAR] if self.favourites else [])} or {None}

    def pick(self, t):
        """Turn a filter on or off; All turns off all of them."""
        if t is None:
            self.tags, self.favourites = set(), False
        elif t == STAR:
            self.favourites = not self.favourites
        else:
            self.tags ^= {t}
        self.refill()

    def refill(self):
        self.chips_fill()
        self.fill()

    def narrowed(self):
        return super().narrowed() or bool(self.tags) or self.favourites

    def may_show(self, kit):
        return not (kit.marks.hidden and self.hide_hidden.get())

    def is_listed(self, kit, words):
        return self.may_show(kit) and self.passes(kit.marks) and self.found(kit, words)

    def passes(self, marks):
        """Do the filters for favourites and tags leave a kit with these Marks?"""
        return (marks.favourite or not self.favourites) and (not self.tags or bool(self.tags & set(marks.tags)))

    def found(self, kit, words):
        return self.matches_words(f'{kit.root_name} {kit.inside} {" ".join(kit.marks.tags)}', words)

    def listed(self):
        """The kits that Search and the filters leave."""
        words = self.words()
        return [k for k in self.lib.kits if self.is_listed(k, words)]

    def fill(self):
        self.pooled = None
        super().fill()

    def add_rows(self, words):
        """The kits in the folders they are in on the disk: those often say more about a kit than its name."""
        for k in self.listed():
            parent = self.folder(k.root, os.path.dirname(k.inside), self.narrowed())
            self.tree.insert(parent, 'end', iid=f'{self.KIT}{k.path}', **self.look(k))
        self.add_notes(words)

    def add_notes(self, words):
        """What the list says when folders, or all of it, are empty, and which hidden kits Search finds."""
        if not self.narrowed():
            self.add_empty_roots()
        elif not self.tree.get_children():
            self.tree.insert('', 'end', iid='d:none', text='No matching kits')
        also = sum(not self.may_show(k) and self.found(k, words) for k in self.lib.kits) if words else 0
        if also:
            self.tree.insert('', 'end', iid=ALSO, text=f'{also} hidden kit{"s" if also > 1 else ""} also match'
                                                       f'{"" if also > 1 else "es"}')

    def add_empty_roots(self):
        """Also list the folders without kits: they can be removed then."""
        used = {k.root for k in self.lib.kits}
        for root in self.roots:
            if not self.tree.exists(f'd:{root}|'):
                note = '  (all hidden)' if root in used else '  (no kits)'
                self.tree.item(self.folder(root, '', False), text=self.root_text(root, note))

    def root_text(self, root, note=''):
        return os.path.basename(root) + ('  (not connected)' if root in (self.away or ()) else note)

    @staticmethod
    def look(kit):
        """The text of a kit's row, and its color."""
        tags = f'  ·  {", ".join(kit.marks.tags)}' if kit.marks.tags else ''
        star = f'{STAR} ' if kit.marks.favourite else ''
        return dict(text=f'{star}{kit.name}  ({len(kit.files)}){tags}', tags=('hidden',) if kit.marks.hidden else ())

    def folder(self, root, rel, open_all):
        iid = f'd:{root}|{rel}'
        if not self.tree.exists(iid):
            parent = '' if not rel else self.folder(root, os.path.dirname(rel), open_all)
            self.tree.insert(parent, 'end', iid=iid, text=os.path.basename(rel) or self.root_text(root),
                             open=open_all)
        return iid

    def start_open(self, rows):
        for root in rows:
            self.tree.item(root, open=True)
            self.open_only(root)

    def open_only(self, folder):
        """Open what is alone in its folder, at every level: opening the outer one then shows where there is a choice."""
        inside = [i for i in self.tree.get_children(folder) if i.startswith('d:')]
        for i in inside:
            if len(self.tree.get_children(folder)) == 1:
                self.tree.item(i, open=True)
            self.open_only(i)

    def pool(self):
        """{type: paths} of the single hits in the listed kits, for Shuffle: never of hidden ones."""
        if self.pooled is None:
            self.pooled, folders = {}, {k.path for k in self.listed() if not k.marks.hidden}
            for it in self.lib.items:
                if os.path.dirname(it.path) in folders and self.is_hit(it):
                    self.pooled.setdefault(it.type, []).append(it.path)
        return self.pooled

    @staticmethod
    def is_hit(it):
        return it.secs <= 4 and not sounds.is_loop(os.path.basename(it.path))

    # ---- the selected kits ----

    def selected(self):
        rows = set(self.files())
        return [k for k in self.lib.kits if f'{self.KIT}{k.path}' in rows] if rows else []

    def preview_one(self, row):
        self.after(120, lambda: [row] == self.files() and self.load())  # not each row a held arrow key passes

    def load(self):
        kits = self.selected()
        if len(kits) == 1:
            self.app.load_kit(kits[0])

    def show_marks(self):
        """The buttons above the list, for what is selected now."""
        kits = self.selected()
        for key in ('favourite', 'hide', 'tags'):
            self.bar.enable(key, bool(kits))
        self.bar.light('favourite', bool(kits) and all(k.marks.favourite for k in kits))
        self.bar.say('hide', 'Unhide' if self.all_hidden() else 'Hide')

    def toggle_favourite(self):
        on = not all(k.marks.favourite for k in self.selected())
        self.mark(lambda m: m.starred(on))

    def all_hidden(self):
        kits = self.selected()
        return bool(kits) and all(k.marks.hidden for k in kits)

    def toggle_hidden(self):
        """Hide the selected kits, or if they all are, bring them back."""
        on = not self.all_hidden()
        self.mark(lambda m: m.hide(on))

    def toggle_tag(self, tag):
        """Give the selected kits this tag, or if they all have it, take it off."""
        on = not all(tag in k.marks.tags for k in self.selected())
        self.mark(lambda m: m._replace(tags=tuple(t for t in m.tags if t != tag) + ((tag,) if on else ())))

    def new_tag(self):
        tag = ' '.join((ask_text(self, 'New tag', 'Tag for the selected kits:') or '').split())
        if tag:
            tag = next((t for t in self.all_tags() if t.lower() == tag.lower()), tag)
            self.mark(lambda m: m._replace(tags=m.tags if tag in m.tags else (*m.tags, tag)))

    def mark(self, change):
        """Change the Marks of the selected kits, in their folders and in the list."""
        failed = []
        for kit in self.selected():
            marks = change(kit.marks)
            try:
                kit_marks.write(kit.path, marks)
                self.marked[kit.path] = marks
            except (OSError, ValueError) as ex:
                failed.append(f'{kit.name}: {ex}')
        self.lib = self.with_marks(self.lib)
        self.show_marked()
        if failed:
            messagebox.showerror(APP, f'Could not save this in {kit_marks.FILE} in the kit folder:\n' + '\n'.join(failed[:5]))

    def show_marked(self):
        """Only the rows of the selected kits change: the list stays where it is. When they leave it, the next kit is
        selected, but not put on the pads."""
        words, self.pooled = self.words(), None
        gone = [k for k in self.selected() if not self.is_listed(k, words)]
        for k in self.selected():
            self.tree.item(f'{self.KIT}{k.path}', **self.look(k))
        if gone:
            self.take_off([f'{self.KIT}{k.path}' for k in gone])
            self.add_notes(words)
        self.chips_fill()
        self.show_marks()

    def take_off(self, rows):
        """Take the rows of these kits off the list, and select the next kit if none is selected then."""
        after = self.next_to(rows)
        for row in rows:
            folder = self.tree.parent(row)
            self.tree.delete(row)
            while folder and not self.tree.get_children(folder):
                empty, folder = folder, self.tree.parent(folder)
                self.tree.delete(empty)
        if self.tree.exists(ALSO):  # it is counted again
            self.tree.delete(ALSO)
        if after and not self.files():
            self.shown = (after,)  # not a click, so no preview
            self.tree.selection_set(self.shown)
            self.tree.focus(after)
            self.tree.see(after)

    def next_to(self, rows):
        """The kit after the last of these rows in the list, or else the one before; None without any."""
        kits, rows = self.kit_rows(), set(rows)
        last = max(i for i, row in enumerate(kits) if row in rows)
        rest = kits[last + 1:] + [row for row in kits[last::-1] if row not in rows]
        return rest[0] if rest else None

    def kit_rows(self, parent=''):
        """The rows of all kits, from top to bottom."""
        return [row for i in self.tree.get_children(parent) for row in ([i] if i.startswith(self.KIT) else self.kit_rows(i))]

    def menu(self):
        kits = self.selected()
        if not kits:
            return
        menu, self.ticks = tk.Menu(self, tearoff=0, font=F['base']), []
        rows = [(f'{STAR} Favourite', all(k.marks.favourite for k in kits), self.toggle_favourite),
                ('Hidden', self.all_hidden(), self.toggle_hidden)]
        rows += [(t, all(t in k.marks.tags for k in kits), lambda t=t: self.toggle_tag(t)) for t in self.all_tags()]
        for text, on, act in rows:
            self.ticks.append(tk.BooleanVar(value=on))  # kept: a menu does not keep its variables
            menu.add_checkbutton(label=text, variable=self.ticks[-1], command=act)
        menu.insert_separator(2)
        if len(rows) > 2:
            menu.add_separator()
        menu.add_command(label='New tag…', command=self.new_tag)
        menu.tk_popup(self.winfo_pointerx(), self.winfo_pointery())

    def right_click(self, e):
        """The menu for the kit under the pointer, or for the selected ones if it is one of them. Does not load it."""
        row = self.tree.identify_row(e.y)
        if row.startswith(self.KIT):
            if row not in self.tree.selection():
                self.shown = (row,)
                self.tree.selection_set(self.shown)
            self.menu()

    # ---- the folders ----

    def add_roots(self, paths):
        """Add folders with kits to the list (each once)."""
        new = [p for p in dict.fromkeys(os.path.normpath(p) for p in paths if os.path.isdir(p)) if p not in self.roots]
        if new:
            self.roots += new
            self.rescan()

    def drop(self, e):
        self.add_roots(self.app.root.tk.splitlist(e.data))
        return e.action

    def add(self):
        d = filedialog.askdirectory(title='Add a folder with drum kits: a folder for each kit')
        if d:
            self.add_roots([d])

    def remove(self):
        row = next(iter(self.tree.selection()), None)
        while row and self.tree.parent(row):
            row = self.tree.parent(row)
        root = next((r for r in self.roots if row == f'd:{r}|'), None)
        if not root:
            return messagebox.showinfo(APP, 'Select the folder you want to take off this list, or anything in it. Files on '
                                            'disk are not touched.')
        self.roots.remove(root)
        self.rescan()
