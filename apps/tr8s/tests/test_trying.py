"""Trying kits: a kit folder onto the pads, its list of samples, Back and Shuffle."""
import os
import time
import types as types_
from tkinter import messagebox

import numpy as np

from bench import tmp, wav  # first: it sets the paths
from the_app import root, said, ui
from drum_folders import b, dirt, one_kit
from kits import kit_marks, library as lib
from sound import dsp
from tr8s import t8k


def check_loading():
    # a kit folder goes onto the pads that suit each sound; Back returns to what was there
    for s in ui.slots:
        s.clear()
    ui.name.set('NEW KIT')
    ui.kit = None
    ui.slots[2].set('mine', np.full((4410, 1), 0.1, 'float32'))
    ui.history.clear()
    iid = b.KIT + dirt.path
    b.tree.selection_set(iid)
    end = time.time() + 5
    while not ui.history and time.time() < end:  # a click is enough: it loads a moment later
        root.update()
        time.sleep(0.01)
    want = dict(BD='BD A', SD='SD A', LT='Tom Lo A', MT='Tom Mid A', HT='Tom Hi A', RS='Rim A', HC='Clap A', CH='CH A', OH='OH A',
                CC='Crash A', RC='Ride A')
    assert {t8k.SLOTS[i]: s.name for i, s in enumerate(ui.slots)} == want and ui.name.get() == 'DIRT KIT'
    b.load()  # the second click of a double-click changes nothing
    assert len(ui.history) == 1
    ui.back()
    assert [s.name for s in ui.slots] == ['', '', 'mine'] + [''] * 8 and ui.name.get() == 'NEW KIT' and not ui.history
    ui.back()  # nothing left: nothing happens
    # after a refill the kit is still selected: that must not load it again
    root.update()
    b.fill()
    time.sleep(0.2)
    root.update()
    assert ui.slots[2].name == 'mine'


def check_samples_list():
    # the kit's samples beside the pads: with the pads they are on; heard with a click; loaded or dragged onto a pad
    ui.load_kit(dirt)
    rows_, tree = ui.samples_list, ui.samples_list.tree
    assert set(tree.get_children()) == set(one_kit) and [tree.set(p, 'type') for p in tree.get_children()][:4] == [
        'Kick', 'Kick', 'Snare', 'Clap']
    spare_kick = one_kit[1]
    assert tree.set(one_kit[0], 'pad') == 'BD' and tree.set(spare_kick, 'pad') == '' and not tree.item(spare_kick, 'tags')
    played, play = [], rows_.play_file
    rows_.play_file = played.append
    tree.selection_set(spare_kick)
    root.update()
    assert played == [spare_kick]
    rows_.play_file = play
    ui.select(4)
    rows_.load()
    assert ui.slots[4].name == 'BD B' and tree.set(spare_kick, 'pad') == 'HT' and ui.sel == 5
    check_dragging(rows_, spare_kick)
    for _ in range(3):
        ui.back()
    assert ui.slots[2].name == 'mine' and not tree.get_children()


def check_dragging(rows_, sample):
    drag_to = lambda x, y: types_.SimpleNamespace(x_root=x, y_root=y)
    at, ui.pad_at = ui.pad_at, lambda x, y: 9 if x > 500 else None
    rows_.press_at = (10, 10)
    rows_.release(drag_to(12, 11))  # a click
    rows_.drag(drag_to(600, 10))
    assert ui.sel == 9 and ui.slots[9].name == 'Crash A'
    rows_.release(drag_to(600, 10))
    assert ui.slots[9].name == 'BD B' and rows_.tree.set(sample, 'pad') == 'HT CC'
    rows_.release(drag_to(400, 10))  # not on a pad
    ui.pad_at = at


def check_shuffle():
    # Shuffle keeps to the kit: the kit's own spare sounds of the same type, never one that is on another pad
    said = []
    messagebox.showinfo = lambda *a, **k: said.append(a[1])
    three = [wav('Trio', f'{n}.wav') for n in ('BD 1', 'BD 2', 'BD 3', 'SD 1', 'SD 2', 'CH 1', 'Tom Lo 1', 'Tom Lo 2', 'Tom Hi 1')]
    ui.load_kit(lib.KitFolder(os.path.dirname(three[0]), tmp, 'Trio', 'Trio', three))
    names = lambda: {t8k.SLOTS[i]: s.name for i, s in enumerate(ui.slots) if s.audio is not None}
    assert names() == dict(BD='BD 1', SD='SD 1', HC='SD 2', CH='CH 1', LT='Tom Lo 1', HT='Tom Hi 1', MT='Tom Lo 2'), names()
    ui.slots[0].mono = True
    steps = [(ui.shuffle(0), ui.slots[0].name)[1] for _ in range(4)]
    assert steps == ['BD 2', 'BD 3', 'BD 1', 'BD 2'] and ui.slots[0].mono  # one pad steps through all of them
    assert kit_marks.pads(os.path.dirname(three[0])) == dict(BD='BD 2.wav')
    was = names()
    ui.shuffle(1)  # its only other snare is on the clap pad
    assert names() == was and 'No other snare' in said[-1]
    ui.shuffle(t8k.SLOTS.index('HT'))
    assert names() == was  # the kit has no other high tom
    assert [p for p, x in zip(t8k.SLOTS, ui.pads) if x['spare']] == ['BD']  # the only one with something left to offer
    ui.kit = ui.kit + [wav('Trio', 'Rim 1.wav')]  # a similar sound when there is no other of the type, and back again
    ui.shuffle(1)
    assert ui.slots[1].name == 'Rim 1'
    ui.shuffle(1)
    assert ui.slots[1].name == 'SD 1'
    while ui.history:
        ui.back()
    assert ui.slots[2].name == 'mine' and ui.kit is None
    assert not os.path.exists(os.path.join(os.path.dirname(three[0]), kit_marks.FILE))  # Back takes them out again
    return three


def check_shuffle_beside(three):
    # no kit: the folder the pad's own sample is in
    ui.slots[0].set('BD 1', dsp.load_audio(three[0]), src=three[0])
    ui.shuffle(0)
    assert ui.slots[0].name == 'BD 2'
    ui.shuffle(8)  # an empty pad with nothing beside it: nothing to offer
    assert ui.slots[8].audio is None and not ui.has_spare(8)


def check_shuffle_keeps():
    # the pad's switches stay; low, mid and high toms stay apart
    ui.kit = [wav('Toms', f'{n}.wav') for n in ('Tom Lo A', 'Tom Mid A', 'Tom Hi A', 'BD 8', 'BD 9')]
    ui.slots[0].mono = ui.slots[0].fit = True
    ui.shuffle(0)
    assert ui.slots[0].name == 'BD 8' and ui.slots[0].mono and ui.slots[0].fit and not ui.slots[0].lo
    for i in (2, 3, 4):
        ui.slots[i].clear()
        ui.shuffle(i)
    assert [ui.slots[i].name for i in (2, 3, 4)] == ['Tom Lo A', 'Tom Mid A', 'Tom Hi A']
    ui.back()
    ui.back()
    assert ui.slots[3].audio is None and ui.slots[2].name == 'Tom Lo A'



check_loading()
check_samples_list()
three = check_shuffle()
check_shuffle_beside(three)
check_shuffle_keeps()
