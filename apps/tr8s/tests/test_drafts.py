"""Drafts: the first change to a kit makes one, it saves itself, and no change to it reaches the kit it came from. Locked pads stay."""
import os
import types

import numpy as np

from bench import all_files, src, tmp, wav  # first: it sets the paths
from the_app import root, ui
from drum_folders import b, dirt, hard_kit
import config
from kits import drafts, pad_kit, trash
from tr8s import t8k

names = lambda: [s.name for s in ui.slots]
content = lambda folder: {p: open(p, 'rb').read() for p in all_files(folder)}
listed = lambda: [d.name for d in drafts.listed()]
load = lambda: pad_kit.load(drafts.listed()[0].path)


def check_begins(own):
    # looking and shuffling make no draft; dropping a sample does, with a copy of it: its file may go
    ui.load_kit(dirt)
    ui.shuffle(0)
    ui.undo()
    ui.save_draft()
    assert ui.draft is None and not listed()
    before = content(os.path.dirname(dirt.path))
    rim = wav('Desktop', 'My Rim.wav')
    ui.drop(types.SimpleNamespace(data=f'{{{rim}}}', action='copy'), 5)
    assert ui.pads and names()[5] == 'My Rim' and names()[4] == own[4] and ui.samples_list.tree.exists(rim)
    ui.toggle(0, 'fit')
    ui.set_color(3, 7)
    ui.shuffle(0)
    ui.save_draft()
    assert listed() == ['DIRT KIT'] and content(os.path.dirname(dirt.path)) == before
    os.remove(rim)
    kit = load()
    assert kit.slots[5].audio is not None and kit.slots[0].fit and kit.meta['colors'][3] == 7


def check_back():
    # another kit comes as it is; a click on the draft brings all of it back, and does not write it again
    was = names()
    ui.toggle(2, 'fit')  # not saved yet
    ui.load_kit(dirt)
    assert ui.draft is None and names()[5] == 'Rim A' and ui.meta['colors'] == t8k.DEFAULT_COLORS
    path = drafts.listed()[0].path
    ui.open_draft(path)  # its rim shot gets a file again, in the library
    assert ui.draft == path and names() == was and ui.slots[2].fit and ui.meta['colors'][3] == 7
    ui.new()
    stamp = os.stat(path).st_mtime_ns
    ui.open_draft(path)
    ui.save_draft()
    assert os.stat(path).st_mtime_ns == stamp and ui.draft_list.tree.item(path, 'tags') == ('now',)
    ui.name.set('Mine')
    ui.save_draft()
    assert listed() == ['Mine'] and drafts.listed()[0].path == path
    ui.load_kit(hard_kit)
    assert ui.name.get() == 'HARD KIT'  # the name typed was the draft's
    ui.open_draft(path)


def check_locked():
    # a kit goes around the locked pads, also after the draft was closed; without locks it takes the place of the draft
    path = ui.draft
    ui.toggle_lock(0)
    ui.toggle_lock(5)
    kick, rim, colors = ui.slots[0].audio, ui.slots[5].audio, ui.meta['colors']
    ui.load_kit(hard_kit)
    assert ui.slots[0].audio is kick and ui.slots[5].audio is rim and names()[1] == 'SD 1' and ui.slots[2].empty()
    assert ui.draft == path and ui.name.get() == 'Mine' and ui.meta['colors'] == colors and ui.meta['origin'] == dirt.path
    ui.undo()
    assert names()[1] == 'SD A' and ui.locked == {'BD', 'RS'}
    ui.load_kit(hard_kit)
    check_locks_saved(path, kick, rim)


def check_locks_saved(path, kick, rim):
    ui.new()
    assert not ui.locked and all(s.empty() for s in ui.slots)
    ui.open_draft(path)
    assert ui.locked == {'BD', 'RS'} and np.array_equal(ui.slots[0].audio, kick)
    ui.load_kit(dirt)
    assert names()[1] == 'SD A' and np.array_equal(ui.slots[5].audio, rim)
    ui.toggle_lock(0)
    ui.toggle_lock(5)
    ui.load_kit(hard_kit)
    assert ui.draft is None and names()[0] == 'BD 1' and listed() == ['Mine']


def check_undone():
    # taking back the first change takes the draft away; taking back what came after it does not
    ui.clear(0)
    ui.save_draft()
    ui.clear(1)
    assert listed() == ['HARD KIT', 'Mine']
    ui.undo()
    assert ui.draft and names()[:2] == ['', 'SD 1']
    ui.undo()
    assert ui.draft is None and ui.loaded and names()[0] == 'BD 1' and listed() == ['Mine']


def check_settings():
    # instruments of a pack's kit come along for the pads that are not locked, the rest stays
    one, other = bytes([1]) * t8k.KIT_SIZE, bytes([2]) * t8k.KIT_SIZE
    mixed, at = t8k.with_instruments(one, other, [1]), t8k.INST_OFS + t8k.INST_STRIDE
    assert mixed == one[:at] + other[at:at + t8k.INST_STRIDE] + one[at + t8k.INST_STRIDE:]


def check_finished():
    # in the library it is no draft any more; Undo makes it one again. A kit of the library that is changed is a draft too
    ui.open_draft(drafts.listed()[0].path)
    was = names()
    assert ui.add_to_library() and ui.draft is None and not listed()
    ui.undo()
    ui.save_draft()
    assert listed() == ['Mine'] and names() == was and ui.kept is None
    assert ui.add_to_library()
    kept = ui.kept
    ui.clear(3)
    ui.save_draft()
    path = ui.draft
    ui.new()
    ui.open_draft(path)
    assert ui.kept == kept and ui.dirty


def check_deleted():
    path = ui.draft
    trash.there = lambda: False  # there is no Trash in a test: it asks first
    ui.delete_drafts([path])
    assert not listed() and ui.draft is None and not ui.slots[0].empty()


def check_not_connected():
    # said once; the pads stay, and are saved when the drive is back
    warned, away = [], config.KITS_DIR + ' away'
    from tkinter import messagebox
    messagebox.showwarning = lambda *a, **k: warned.append(a[1])
    ui.load_kit(dirt)
    os.rename(config.KITS_DIR, away)
    for i in (0, 1):
        ui.clear(i)
        ui.save_draft()
    assert len(warned) == 1 and not os.path.exists(config.KITS_DIR)
    os.rename(away, config.KITS_DIR)
    ui.save_draft()
    assert listed() == ['DIRT KIT']


ui.load_kit(dirt)
check_begins(names())
check_back()
check_locked()
check_undone()
check_settings()
check_finished()
check_deleted()
check_not_connected()
