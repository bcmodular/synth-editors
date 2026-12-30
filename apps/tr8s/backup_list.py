"""The library's lists of kits from a TR-8S: its backups, the factory set and the copies of its songs. And hearing a kit
of a list on the TR-8S (part of Browser)."""
import os
import time
import tkinter as tk
from tkinter import filedialog, messagebox

import backup
import config
import songs
from config import APP
from files import kit_of
from look import ACCENT, BG, F
from widgets import ButtonBar, wrap

BACKUPS = 'Backups'  # library filter: the kits in backups of a TR-8S
FACTORY = 'Factory'  # library filter: the kits of the backup picked as factory set
SONGS = 'Songs'  # library filter: copies of the song kits on the TR-8S


class BackupList:
    BACKUP = 'backup:'  # tree id prefix of a kit in a backup: its slot (0-127), '|' and the backup's path
    SONGS = SONGS

    def add_backup_bar(self, backups):
        """The buttons above the list, while it shows kits. backups: the files."""
        self.backups, self.backup_kits = list(backups), {}  # {file: its kits, or what is wrong with it}, once read
        self.shelf, self.song_text = songs.Shelf(config.SONGS_DIR, config.SONGS_STATE), ''
        self.shelf.scan()
        self.backup_box = tk.Frame(self, bg=BG)
        bar = self.backup_bar = ButtonBar(self.backup_box, BG)
        bar.pack(fill='x')
        self.said = wrap(tk.Label(self.backup_box, bg=BG, fg=ACCENT, font=F['small'], anchor='w', justify='left'))

    def show_backup_bar(self, on):
        """on: the list shows kits that can be auditioned."""
        self.backup_bar.clear()
        for text, action in {BACKUPS: [('+ Backup…', self.add_backup), ('Use as factory set', self.use_as_factory)],
                             SONGS: [('Check TR-8S now', self.app.check_songs)]}.get(self.type, []):
            self.backup_bar.add(text, action)
        self.backup_bar.add('Audition on TR-8S', self.app.toggle_audition, key='audition')
        self.backup_bar.lay()
        if not self.app.audition:
            self.say(self.song_text if self.type == SONGS else '')
        if on:
            self.backup_box.pack(fill='x', pady=(0, 6), after=self.chips)
        else:
            self.backup_box.pack_forget()

    def say_songs(self, text):
        """What the check for changed song kits is doing. Shown in the Songs list, unless a kit is being auditioned."""
        self.song_text = text
        if self.type == SONGS and not self.app.audition:
            self.say(text)

    def say(self, text):
        """What auditioning is doing, under its button."""
        self.said.config(text=text)
        if text:
            self.said.pack(fill='x', pady=(4, 0))
        else:
            self.said.pack_forget()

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
                                 values=('Kit', '', on.get(k.name, '')))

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
                                 values=('Kit', '', on.get(k.name, '')))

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
                                       values=('Kit', '', 'On TR-8S' if self.shelf.there(s) else
                                               'Earlier' if parent else 'Only here'))
                parent = parent or row
        if not self.tree.get_children():
            self.tree.insert('', 'end', iid='d:none', text='No matching songs' if words else
                             'No songs yet: kits in banks 2-8 are copied here')

    @staticmethod
    def matches_words(text, words):
        return all(w in text.lower() for w in words)

    def kits_on_tr8s(self):
        """{name: 'TR-8S 12, 40'}: the slots of the kits on the TR-8S, from the last read."""
        slots = {}
        for k in (self.app.mem.state or {}).get('kits', []):
            slots.setdefault(k['name'].strip(), []).append(str(k['id'] + 1))
        return {name: f'TR-8S {", ".join(ids)}' for name, ids in slots.items()}

    def selected_backup(self):
        """The kit of a backup that is selected, if it is the only thing selected."""
        files = self.files()
        if len(files) != 1 or not files[0].startswith(self.BACKUP):
            return None
        slot, _, path = files[0][len(self.BACKUP):].partition('|')
        return next(k for k in self.backup(path) if k.slot == int(slot))

    def selected_file(self):
        """The kit file or project that is selected, if it is the only thing selected."""
        files = self.files()
        path = files[0][len(self.KIT):] if len(files) == 1 and files[0].startswith(self.KIT) else ''
        return path if os.path.exists(path) else None  # else a kit that is only on the TR-8S

    def hear_selected(self):
        """Audition the selected kit, if there is one."""
        if not self.app.audition:
            return
        try:
            kit = self.selected_backup() or (self.selected_file() and kit_of(self.selected_file()))
        except Exception as ex:  # any damaged file
            return self.say(f'This kit could not be read: {ex}')
        if kit:
            self.app.audition_kit(kit)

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

    def selected_path(self, selected=None):
        """The backup that the selected row is, or is in."""
        selected = selected or self.tree.selection()
        return next((p for p in self.backups if selected and selected[0].endswith(f'|{p}')), None)

    def remove_backup(self, selected):
        """Take the backup of the selected row off the list; its file stays."""
        path = self.selected_path(selected)
        if not path:
            return messagebox.showinfo(APP, 'Select a backup to take off this list. Its file is not touched.')
        self.backups.remove(path)
        self.fill()
