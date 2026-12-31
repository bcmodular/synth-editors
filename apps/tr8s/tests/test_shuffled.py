"""What Shuffle put on a kit's pads: kept in the kit folder, and taken out again."""
import json
import os
from tkinter import messagebox

from bench import tmp, wav  # first: it sets the paths
from the_app import ui
from drum_folders import b, dirt
from kits import kit_marks, library as lib

MIXED = os.path.join(tmp, 'Mixed')
MIXED_FILE = os.path.join(MIXED, kit_marks.FILE)
mixed = [os.path.join('Kicks', 'BD 1.wav'), os.path.join('Kicks', 'BD 2.wav'), 'BD é.wav', 'SD 1.wav', 'CH 1.wav']


def kept():
    return json.load(open(MIXED_FILE))


def on_pads():
    """The samples of BD and SD."""
    return [os.path.relpath(s.src, MIXED) for s in ui.slots[:2]]


def check_shuffle_stays():
    # a kit loads as Shuffle left it, here or on the phone; the rest of the file stays
    kit = lib.KitFolder(MIXED, tmp, 'Mixed', 'Mixed', [wav('Mixed', n) for n in mixed])
    with open(MIXED_FILE, 'w') as f:
        json.dump(dict(reviewed=True, pads=dict(BD='BD e\u0301.wav', SD='gone.wav', XX='SD 1.wav', CH=3)), f)
    ui.load_kit(kit)
    assert on_pads() == [mixed[2], mixed[3]]  # also with an accent stored as two characters; a sample that is gone does not count
    kit_marks.write_pads(MIXED, dict(BD='Kicks/BD 2.wav', SD='gone.wav'))
    ui.load_kit(kit)
    assert on_pads() == [mixed[1], mixed[3]]
    ui.shuffle(0)
    assert on_pads()[0] == mixed[2] and kept() == dict(reviewed=True, pads=dict(BD='BD é.wav', SD='gone.wav'))
    return kit


def check_shuffle_undone(kit):
    # with Undo, and with Reset shuffled pads, which Undo takes back too
    ui.undo()
    assert on_pads()[0] == mixed[1] and kept()['pads']['BD'] == 'Kicks/BD 2.wav'
    assert b.shuffled([kit, dirt]) == [kit]
    ui.unshuffle([kit])
    assert on_pads()[0] == mixed[0] and kept() == dict(reviewed=True)
    ui.undo()
    assert on_pads()[0] == mixed[1] and kept()['pads']['BD'] == 'Kicks/BD 2.wav'


def check_shuffle_unsaved():
    # a damaged file is never written over, and that is said once
    with open(MIXED_FILE, 'w') as f:
        f.write('not json')
    warned = []
    messagebox.showwarning = lambda *a, **k: warned.append(a[1])
    ui.shuffle(0)
    ui.shuffle(0)
    assert len(warned) == 1 and open(MIXED_FILE).read() == 'not json'


check_shuffle_undone(check_shuffle_stays())
check_shuffle_unsaved()
