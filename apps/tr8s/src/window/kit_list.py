"""The list of finished kits in the Library view: the user's own, the copies of their songs, the factory set and the kits in
backups of a TR-8S."""
import os
import time
import tkinter as tk
from tkinter import filedialog, messagebox

import config
from config import APP
from kits import keep
from tr8s import backup, songs
from window.look import ACCENT, BG, F
from window.tree_list import TreeList
from window.widgets import ButtonBar, wrap

MY_KITS = 'My kits'  # library filter: the kits added from the Build view
SONGS = 'Songs'  # library filter: copies of the song kits on the TR-8S
FACTORY = 'Factory'  # library filter: the kits of the backup picked as factory set
BACKUPS = 'Backups'  # library filter: the kits in backups of a TR-8S


class KitList(TreeList):
    TITLE = 'KIT LIBRARY'
    HELP = """Click: hear the kit
Drag it onto a kit slot to send it
Double-click: edit it in Build
TR-8S column: the kit slots it is in. Green is the same version, yellow an older one.
My kits: those you added from Build
Songs: copies of the kits in banks 2 to 8 of the TR-8S
Factory: the kits the TR-8S came with
Backups: the kits in backup files of a TR-8S"""
    TIPS = {'Delete…': 'Move the selected kits to the Trash. Your samples stay.',
            'Library folder…': '',  # it says where that is: see show_bar
            'Check TR-8S now': 'Copy the song kits that have changed on the TR-8S. Nothing on it changes.',
            '+ Backup…': 'Add a backup file (.bin) from the SD card of the TR-8S.',
            '− Remove': 'Take the backup off this list. Its file stays.',
            'Use as factory set': 'Show the kits of this backup under Factory instead.'}
    COLUMNS = dict(dev=('TR-8S', 110))
    KIT = 'kit:'  # tree id prefix of one of the user's kits: its file
    BACKUP = 'backup:'  # tree id prefix of a kit in a set: its slot (0-127), '|' and the set's path

    def __init__(self, parent, app, backups=()):
        """backups: the files."""
        super().__init__(parent, app)
        self.type = MY_KITS
        self.backups, self.backup_kits = list(backups), {}  # {file: its kits, or what is wrong with it}, once read
        self.shelf, self.song_text = songs.Shelf(config.SONGS_DIR, config.SONGS_STATE), ''
        self.shelf.scan()
        self.bar_box = tk.Frame(self, bg=BG)  # the buttons of the list that is shown
        self.bar = ButtonBar(self.bar_box, BG)
        self.bar.explain(**self.TIPS)
        self.said = wrap(tk.Label(self.bar_box, bg=BG, fg=ACCENT, font=F['small'], anchor='w', justify='left'))
        self.add_tree('Kit')
        self.tree.bind('<Double-1>', lambda e: self.app.edit_picked() if self.files() else None)
        for key in ('Delete', 'BackSpace'):  # a Mac's delete key is the second
            self.tree.bind(f'<{key}>', lambda e: self.app.delete_kits() if self.type == MY_KITS else None)
        self.tree.bind('<B1-Motion>', self.drag)
        self.tree.bind('<ButtonRelease-1>', self.release)
        self.pick(self.type)

    BUTTONS = {MY_KITS: [('Delete…', lambda self: self.app.delete_kits()),
                         ('Library folder…', lambda self: self.app.choose_library())],
               SONGS: [('Check TR-8S now', lambda self: self.app.check_songs())],
               BACKUPS: [('+ Backup…', lambda self: self.add_backup()), ('− Remove', lambda self: self.remove_backup()),
                         ('Use as factory set', lambda self: self.use_as_factory())]}

    def pick(self, t):
        self.type = t
        self.show_bar()
        super().pick(t)

    def show_bar(self):
        """The buttons above the list, for the lists that have any."""
        self.bar_box.pack_forget()
        self.bar.clear()
        self.bar.pack_forget()
        for text, act in self.BUTTONS.get(self.type, []):
            self.bar.add(text, lambda act=act: act(self))
        self.bar.explain(**{'Library folder…': f'Move your kits, songs and drafts to another folder. Now: {config.KITS_DIR}'})
        if self.bar.items:
            self.bar.pack(fill='x')
            self.bar.lay()
            self.bar_box.pack(fill='x', pady=(0, 6), after=self.chips)
        self.say_songs(self.song_text)

    def say_songs(self, text):
        """What the check for changed song kits is doing, shown in the Songs list."""
        self.song_text = text
        self.said.config(text=text)
        if text and self.type == SONGS:
            self.said.pack(fill='x', pady=(4, 0))
        else:
            self.said.pack_forget()

    def chips_fill(self):
        chips = [(MY_KITS, f'{MY_KITS} {len(self.my_kits())}'), (SONGS, f'Songs {len(self.shelf.by_slot())}')]
        if os.path.exists(config.FACTORY):
            chips.append((FACTORY, FACTORY))
        self.fill_chips([*chips, (BACKUPS, BACKUPS)])

    def add_rows(self, words):
        {MY_KITS: self.fill_kits, SONGS: self.fill_songs, FACTORY: self.fill_factory, BACKUPS: self.fill_backups}[
            self.type](words)

    def show_changes(self):
        """The kits here or on the TR-8S have changed."""
        self.chips_fill()
        self.fill()

    # ---- the user's kits ----

    @staticmethod
    def my_kits():
        return keep.library(config.KITS_DIR)

    def fill_kits(self, words):
        on, there = self.kits_on_tr8s(), self.app.sent.there(self.app.mem.state)
        for kit in self.my_kits():
            if not self.matches_words(f'{kit.name} {" ".join(kit.tags)}', words):
                continue
            text, tag = self.status(kit, there, on)
            name = '  ·  '.join([kit.name, *([', '.join(kit.tags)] if kit.tags else [])])
            self.tree.insert('', 'end', iid=f'{self.KIT}{kit.path}', text=name, values=(text,), tags=tag)
        if not self.tree.get_children():
            self.tree.insert('', 'end', iid='d:none', text='The library folder is not connected' if not config.library_there()
                             else 'No matching kits' if words else 'No kits yet: make one in Build, then Add to library')

    @staticmethod
    def status(kit, there, on):
        """(TR-8S column text, row tag): where the kit was sent, and if that version is older; or a kit of its name there."""
        slots = [(songs.place(slot), now) for slot, (path, now) in there.items() if path == kit.path]
        if slots:
            text = ', '.join(place if now else f'{place} (older)' for place, now in slots)
            return text, ('used' if all(now for _, now in slots) else 'unused',)
        return on.get(kit.name.upper(), ''), ()

    def selected_kits(self):
        """The files of the user's kits that are selected."""
        return [row[len(self.KIT):] for row in self.files() if row.startswith(self.KIT)]

    # ---- the kits of a TR-8S ----

    def backup(self, path):
        """The kits in a backup, the factory set or a copy of a song, or a text that says why there are none."""
        if path in self.shelf.songs:
            return [self.shelf.songs[path].kit]
        if path not in self.backup_kits:
            try:
                self.backup_kits[path] = backup.read_set(path) if path == config.FACTORY else backup.kits(path)
            except OSError:
                return 'not connected'  # not kept: its drive can come back
            except ValueError as ex:
                self.backup_kits[path] = str(ex)
        return self.backup_kits[path]

    def fill_backups(self, words):
        """Each backup as a folder with its kits. Search looks at the names of kits, their sounds and backups."""
        if not self.backups:
            self.tree.insert('', 'end', iid='d:none', text='Add a backup of your TR-8S: + Backup…')
        on = self.kits_on_tr8s()
        for path in self.backups:
            kits, name = self.backup(path), os.path.splitext(os.path.basename(path))[0]
            if isinstance(kits, str):
                self.tree.insert('', 'end', iid=f'd:backup|{path}', text=f'{name}  ({kits})')
                continue
            kits = [k for k in kits if self.matches_words(f'{name} {k.name} {" ".join(k.sounds)}', words)]
            folder = self.tree.insert('', 'end', iid=f'd:backup|{path}', open=bool(words) or len(self.backups) == 1,
                                      text=f'{name}  ({len(kits)} kit{"s" if len(kits) != 1 else ""})')
            for k in kits:
                self.tree.insert(folder, 'end', iid=f'{self.BACKUP}{k.slot}|{path}', text=f'{k.slot + 1:03d}  {k.name}',
                                 values=(on.get(k.name.upper(), ''),))

    def kit_sets(self):
        """The backups, and the factory set if there is one."""
        return self.backups + ([config.FACTORY] if os.path.exists(config.FACTORY) else [])

    def use_as_factory(self):
        """Keep the kits of the selected backup as the factory set, in a list of their own, and take it off this one."""
        path = self.selected_path()
        kits = path and self.backup(path)
        if not path or isinstance(kits, str):
            return messagebox.showinfo(APP, 'Select a backup first: one made on a TR-8S with only its factory kits.')
        backup.write_set(config.FACTORY, kits)
        self.backup_kits.pop(config.FACTORY, None)
        self.backups.remove(path)
        self.pick(FACTORY)

    def fill_factory(self, words):
        on, kits = self.kits_on_tr8s(), self.backup(config.FACTORY)
        if isinstance(kits, str):
            return self.tree.insert('', 'end', iid='d:none', text=f'The factory set could not be read: {kits}')
        for k in kits:
            if self.matches_words(f'{k.name} {" ".join(k.sounds)}', words):
                self.tree.insert('', 'end', iid=f'{self.BACKUP}{k.slot}|{k.path}', text=f'{k.slot + 1:03d}  {k.name}',
                                 values=(on.get(k.name.upper(), ''),))

    def fill_songs(self, words):
        """The newest copy from each kit slot, and inside it the earlier ones."""
        self.shelf.scan()
        for slot, copies in self.shelf.by_slot().items():
            copies = [s for s in copies if self.matches_words(f'{songs.place(slot)} {s.kit.name} {" ".join(s.kit.sounds)}',
                                                              words)]
            parent = ''
            for s in copies:
                date = time.strftime('%d %b %H:%M', time.localtime(s.read))
                row = self.tree.insert(parent, 'end', iid=f'{self.BACKUP}{slot}|{s.kit.path}',
                                       text=f'{date}  {s.kit.name}' if parent else f'{songs.place(slot)}  {s.kit.name}',
                                       values=('On TR-8S' if self.shelf.there(s) else
                                               'Earlier' if parent else 'Only here',))
                parent = parent or row
        if not self.tree.get_children():
            self.tree.insert('', 'end', iid='d:none', text='No matching songs' if words else
                             'No songs yet: kits in banks 2-8 are copied here')

    def kits_on_tr8s(self):
        """{NAME: '1-12, 3-08'}: the slots of the kits on the TR-8S, from the last read."""
        slots = {}
        for k in (self.app.mem.state or {}).get('kits', []):
            slots.setdefault(k['name'].strip().upper(), []).append(songs.place(k['id']))
        return {name: ', '.join(places) for name, places in slots.items()}

    # ---- the selected kit ----

    def selected(self):
        """The kit that is selected, if it is the only thing selected: a file, or one of a set (backup.Kit)."""
        files = self.files()
        if len(files) != 1:
            return None
        if files[0].startswith(self.KIT):
            return files[0][len(self.KIT):]
        slot, _, path = files[0][len(self.BACKUP):].partition('|')
        return next(k for k in self.backup(path) if k.slot == int(slot))

    def preview_one(self, row):
        """Not for each row a held arrow key passes: only where it stops."""
        self.after(250, lambda: [row] == self.files() and self.hear_selected())

    def hear_selected(self):
        """Pick the selected kit, if there is one, and hear it."""
        if self.selected():
            self.app.pick_kit(self.selected())

    def drag(self, e):
        """A kit is dragged to a kit slot of the TR-8S: the one it would go to lights up."""
        if self.dragged(e) and self.selected():
            self.tree.config(cursor='hand2')
            self.app.slot_map.aim(self.app.slot_map.at(e.x_root, e.y_root))
        return 'break' if self.dragged(e) else None

    def release(self, e):
        self.tree.config(cursor='')
        slot = self.app.slot_map.at(e.x_root, e.y_root) if self.dragged(e) and self.selected() else None
        self.app.slot_map.aim(None)
        if slot is not None:
            self.app.slot_map.select(slot)
            self.app.send_picked()

    # ---- backups ----

    def add_backup(self):
        self.add_backups(filedialog.askopenfilenames(
            title='Add TR-8S backups (on its SD card in ROLAND/TR-8S/BACKUP)', filetypes=[('TR-8S backup', '*.bin')],
            initialdir=os.path.dirname(self.backups[-1]) if self.backups else None))

    def add_backups(self, paths):
        """Add backup files to the list, each once; ones that cannot be read are refused."""
        wrong = []
        for p in dict.fromkeys(map(os.path.normpath, paths)):
            self.backup_kits.pop(p, None)  # it may have been replaced by a newer one
            kits = self.backup(p)
            if isinstance(kits, str):
                wrong.append(f'{os.path.basename(p)}: {kits}')
            elif p not in self.backups:
                self.backups.append(p)
        if paths:
            self.pick(BACKUPS)
        if wrong:
            messagebox.showerror(APP, 'Could not add:\n' + '\n'.join(wrong))

    def selected_path(self):
        """The backup that the selected row is, or is in."""
        selected = self.tree.selection()
        return next((p for p in self.backups if selected and selected[0].endswith(f'|{p}')), None)

    def remove_backup(self):
        """Take the backup of the selected row off the list; its file stays."""
        path = self.selected_path()
        if not path:
            return messagebox.showinfo(APP, 'Select a backup to take off this list. Its file is not touched.')
        self.backups.remove(path)
        self.fill()
