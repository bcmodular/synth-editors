"""Backups of a TR-8S, the factory set, kits of built-in sounds, and copies of songs."""
import os
import threading
from tkinter import messagebox

import numpy as np

from bench import all_files, make_backup, tmp  # first: it sets the paths
from the_app import fields, pick, root, rows, said, ui
import app
import config
from kits import keep, pad_kit
from tr8s import backup, songs, t8k
from tr8s import tr8s_usb as usb
from window import kit_list
real_device = usb.TR8S
messagebox.showwarning = messagebox.showinfo = lambda *a, **k: said.append(a[1])


def check_backup():
    # a backup's kits: names in small letters, sounds by name (from the .txt where the file has none), samples with audio
    path, bad = os.path.join(tmp, 'before.bin'), os.path.join(tmp, 'bad.bin')
    stereo, mono = make_backup(path, {2: ('Lain Is Gone', [27] * 10 + [90]), 5: ('Mine', [624, 625] + [27] * 9),
                                      9: ('Techno', [27] * 11)})
    with open(os.path.join(tmp, 'before.txt'), 'w', newline='\r\n') as f:
        f.write('[PATTERN]\n1-01 = "x"\n\n[KIT]\n003 = "Lain Is Gone    "\t; used\n; BD "909 Bass2       "\n; RC "WoodKick        "\n;\n')
    kits = backup.kits(path)
    assert [(k.slot, k.name) for k in kits] == [(2, 'Lain Is Gone'), (5, 'Mine'), (9, 'Techno')]
    assert kits[0].sounds == ['909 Bass2'] * 10 + ['WoodKick'] and kits[1].sounds[:2] == ['MINE 624', 'MINE 625']
    name, slots, meta = backup.load(kits[0])
    assert t8k.kit_body(name, kits[0].tones, meta['colors'], meta['kit']) == kits[0].body  # sent exactly as it was
    slots = backup.load(kits[1])[1]
    assert np.array_equal(slots[0][1], stereo) and np.array_equal(slots[1][1], mono) and slots[2] == ('909 Bass2', 27, None)
    data = bytearray(open(path, 'rb').read())
    open(bad, 'wb').write(data[:-1])
    data[5000] ^= 1
    open(bad + '2.bin', 'wb').write(data)
    show_backup(path, bad, stereo)
    return kits


def show_backup(path, bad, stereo):
    # in the window: refused when damaged, listed, found by kit or sound, opened with its settings
    errors = []
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    ui.library.add_backups([path, bad, bad + '2.bin', path])
    assert ui.library.backups == [path] and errors[0].count('damaged') == 2 and rows() == ['before  (3 kits)']
    ui.library.q.set('woodkick')
    ui.library.fill()
    assert rows(f'd:backup|{path}') == ['003  Lain Is Gone']
    ui.library.q.set('')
    ui.library.fill()
    ui.dirty = False
    ui.library.tree.selection_set(f'backup:5|{path}')
    ui.edit_picked()
    assert ui.name.get() == 'Mine' and ui.slots[1].type and np.array_equal(ui.slots[0].render()[0], stereo)
    assert ui.slots[3].rom == 27 and ui.meta['kit'][:4] == b'Mine' and not ui.dirty


def check_built_in(kits):
    # a kit of built-in sounds only: a project under its own name, no code, and sent as it was
    pick(kits[0])
    assert 'press Audition' in ui.said.cget('text') and 'edit' not in ui.kit_bar.dead and 'add' not in ui.kit_bar.dead
    ui.edit_picked()
    assert ui.view == app.BUILD and [s.rom for s in ui.slots] == kits[0].tones and 'press Audition' in ui.build_said.cget('text')
    pick(kits[0])
    before = set(all_files(config.KITS_DIR))
    fields.clear()
    messagebox.askyesno = lambda *a, **k: said.append(a[1]) or False
    ui.set_pad_output(0, 5)
    ui.add_picked()
    project = os.path.join(config.KITS_DIR, 'Lain Is Gone.tr8proj')
    assert set(all_files(config.KITS_DIR)) - before == {project} and ui.library.type == kit_list.MY_KITS
    assert keep.code_and_tags(project)[0] == '' and 'Lain Is Gone' not in keep.used_codes(config.KITS_DIR, '.tr8proj').values()
    kit = pad_kit.load(project)
    assert kit.kept == ('', 'Lain Is Gone') and kit.outputs()[0] == 5
    kit.meta['outputs'] = None
    assert kit.body() == kits[0].body  # but for the output, just as it was
    said.clear()
    pick(kits[0])
    ui.add_picked()
    assert 'Replace?' in said[-1]
    ui.changed.clear()
    ui.forget_picked()
    ui.dirty = False
    ui.edit_kit(project)
    assert ui.on_pads().body() == pad_kit.load(project).body()
    ui.new()
    check_grey()


def check_grey():
    # pads without a sample or a kit: only what is in the header does anything
    ui.show_view(app.BUILD)
    root.update()
    ui.draw_pad(0)
    assert [b for row in ui.PAD_BUTTONS for b, _ in row if not ui.dead(0, b)] == []
    ui.slots[0].set('one side', np.zeros((9, 1), 'float32'))
    assert ui.dead(0, 'mono') and not ui.dead(0, 'lo')  # already mono
    ui.slots[0].set('two sides', np.zeros((9, 2), 'float32'))
    assert not ui.dead(0, 'mono')
    ui.new()


class SongSlots:
    """A TR-8S to copy songs from. It can only be read: anything else is an AttributeError."""
    TR8SError = usb.TR8SError
    is_playing = lambda self: self.playing
    close = lambda self: None

    def __init__(self, kits, sounds):
        blank = bytes(kits[0].body[16:])
        self.kits, self.asked, self.playing = [b'----'.ljust(16) + blank for _ in range(128)], [], False
        self.tone, self.pcm, self.memory, at = {}, {}, b'', t8k.BASE
        for t, x in zip((624, 625), sounds):
            self.tone[t], self.pcm[t], data = t8k.sample_record(f'MINE {t}', x, 22050, at)
            self.memory, at = self.memory + data, at + len(data)

    def get_data(self, kind, index, size=None):
        self.asked.append((kind, index))
        if kind == 'sample':  # only from where a sample starts (hardware test)
            assert index in [int.from_bytes(p[:4], 'little') for p in self.pcm.values()]
            return self.memory[index - t8k.BASE:][:size]
        return bytes(dict(kit=self.kits, tone=self.tone, pcmTone=self.pcm)[kind][index])


def look():
    """Check the songs, and wait for it. Returns the new copies."""
    before = set(ui.library.shelf.songs)
    ui.check_songs()
    while ui.checking:
        ui.checking.join()
        ui.follow_songs()
    new = [s.kit for path, s in ui.library.shelf.songs.items() if path not in before]
    return sorted((k.slot, k.name) for k in new)


def check_songs(kits):
    # stock kits are not songs until they change; a changed kit gets another copy; samples come along, and only once
    sounds = [np.random.default_rng(k).integers(-9000, 9000, (30000, ch), dtype='int16') for k, ch in enumerate((2, 1))]
    dev = SongSlots(kits, sounds)
    dev.kits[2] = dev.kits[127] = kits[1].body  # the starters and the last pad are left out
    dev.kits[16], dev.kits[17], dev.kits[40] = kits[0].body, kits[2].body, kits[1].body
    usb.TR8S = lambda: dev
    ui.library.pick(kit_list.SONGS)
    assert rows() == ['No songs yet: kits in banks 2-8 are copied here']
    assert look() == [(40, 'Mine')] and rows() == ['3-09  Mine'] and 'New copies: 3-09 Mine.' in ui.library.said.cget('text')
    check_song_samples(kits, sounds)
    dev.asked.clear()
    assert look() == [] and 'No song kit has changed' in ui.library.said.cget('text')
    changed = bytearray(kits[2].body)
    changed[:16], changed[300] = b'Nightbus'.ljust(16), changed[300] ^ 1
    dev.kits[17], dev.kits[40] = bytes(changed), kits[1].body[:300] + b'\x7e' + kits[1].body[301:]
    assert look() == [(17, 'Nightbus'), (40, 'Mine')] and not [a for a in dev.asked if a[0] == 'sample']
    assert rows() == ['2-02  Nightbus', '3-09  Mine'] and len(ui.library.shelf.by_slot()[40]) == 2
    check_song_list(dev, bytes(changed))
    check_song_stops(dev, kits)
    usb.TR8S = real_device


def check_song_samples(kits, sounds):
    name, slots, meta = songs.load(ui.library.shelf.by_slot()[40][0].kit)
    assert all(np.array_equal(s[1], x) and s[2] == 22050 for s, x in zip(slots, sounds)) and slots[2] == ('909 Bass2', 27, None)
    assert t8k.kit_body(name, kits[1].tones, meta['colors'], meta['kit'])[16:0x184] == kits[1].body[16:0x184]


def check_song_list(dev, nightbus):
    # opened as it was; no longer on the TR-8S: it stays here; what was seen is known at the next start
    b = ui.library
    top = b.tree.get_children()
    assert len(b.tree.get_children(top[1])) == 1 and b.tree.set(top[1], 'dev') == 'On TR-8S'
    ui.dirty = False
    b.tree.selection_set(top[0])
    b.hear_selected()
    assert ui.picked.body() == nightbus and ui.picked.name == 'Nightbus'
    dev.kits[17] = b'----'.ljust(16) + nightbus[16:]
    assert look() == [] and b.tree.set(top[0], 'dev') == 'Only here'
    again = songs.Shelf(config.SONGS_DIR, config.SONGS_STATE)
    again.scan()
    assert again.seen == b.shelf.seen and again.stock == b.shelf.stock and again.by_slot() == b.shelf.by_slot()
    assert set(again.stock) == {16, 17}
    open(os.path.join(config.SONGS_DIR, 'damaged' + songs.EXT), 'w').close()
    b.fill()
    assert len(rows()) == 2


def check_song_stops(dev, kits):
    # it plays, is not there, or is needed for something else: said in the list, and nothing half copied
    said = lambda: ui.library.song_text
    dev.playing = True
    assert look() == [] and 'Stop the TR-8S first' in said()
    dev.playing = False
    dev.kits[50] = kits[1].body[:16] + bytes(4) + kits[1].body[20:]
    ending = threading.Event()
    slow = dev.get_data
    dev.get_data = lambda *a: ending.wait(0.01) or slow(*a)
    ui.check_songs()
    ui.stop_songs()
    assert ui.checking is None and 'later' in said() and 50 not in ui.library.shelf.by_slot()
    ui.busy = True
    ui.check_songs()
    assert ui.checking is None
    ui.busy, dev.get_data = False, slow
    assert look() == [(50, 'Mine')] and not [f for f in os.listdir(config.SONGS_DIR) if f.endswith('.tmp')]
    ui.root.after_cancel(ui.later)


def check_factory(kits):
    # a backup as factory set: its kits of built-in sounds have their own list, also when the backup is gone
    b = ui.library
    b.pick(kit_list.BACKUPS)
    path = b.backups[0]
    b.tree.selection_set(f'd:backup|{path}')
    b.use_as_factory()
    os.rename(path, path + '.gone')
    b.backup_kits.clear()
    b.fill()
    assert b.type == kit_list.FACTORY and b.backups == [] and rows() == ['003  Lain Is Gone', '010  Techno']
    ui.dirty = False
    b.tree.selection_set(b.tree.get_children()[0])
    b.hear_selected()
    assert ui.picked.name == 'Lain Is Gone' and ui.picked.slots[10].name == 'WoodKick' and ui.picked.body() == kits[0].body
    b.q.set('woodkick')
    b.fill()
    assert rows() == ['003  Lain Is Gone']
    b.q.set('')


in_backup = check_backup()
check_built_in(in_backup)
check_songs(in_backup)
check_factory(in_backup)
