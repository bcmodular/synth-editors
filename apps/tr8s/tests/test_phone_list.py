"""The list of kits for the iPhone app, and what it marked meanwhile."""
import json
import os

from bench import tmp, wav  # first: it sets the paths
from the_app import ui
from drum_folders import b, dirt, drums
from kits import kit_marks, library as lib, phone_list
from window import browser

FILE = os.path.join(drums, phone_list.FILE)


def check_list():
    # written after a scan: every kit, its pads as this app places them, and what Shuffle may put there
    with open(FILE, encoding='utf-8') as f:
        kits = json.load(f)['kits']
    assert [k['folder'] for k in kits] == ['Box From Mars/WAV/Kits/01. Dirt Kit', 'Box From Mars/WAV/Kits/02. Hard Kit']
    assert kits[0]['pads'] == dict(BD='BD A.wav', SD='SD A.wav', LT='Tom Lo A.wav', MT='Tom Mid A.wav', HT='Tom Hi A.wav', RS='Rim A.wav',
                                   HC='Clap A.wav', CH='CH A.wav', OH='OH A.wav', CC='Crash A.wav', RC='Ride A.wav')
    assert kits[0]['spares']['BD'] == ['BD B.wav'] and kits[0]['spares']['RS'] == ['Cowbell A.wav']
    assert 'LT' not in kits[0]['spares'] or 'Tom Hi A.wav' not in kits[0]['spares']['LT']


def check_as_here():
    # what the list offers is what Shuffle does here
    ui.load_kit(dirt)
    offered = phone_list.entry(dirt)['spares']
    for i, pad in enumerate(offered):
        here = {os.path.basename(p) for p in ui.near(phone_list.t8k.SLOTS.index(pad))}
        assert here <= set(offered[pad]), (pad, here, offered[pad])


def check_written_once():
    # the same list is not written again: Drive would upload it each time
    os.utime(FILE, (1, 1))
    b.rescan()
    assert os.path.getmtime(FILE) == 1
    wav('Drums', 'Box From Mars', 'WAV', 'Kits', '02. Hard Kit', 'Ride 1.wav')
    b.rescan()
    with open(FILE, encoding='utf-8') as f:
        assert json.load(f)['kits'][1]['pads']['RC'] == 'Ride 1.wav'
    phone_list.write(lib.Library(kits=[dirt._replace(root=os.path.join(tmp, 'not there'))]))  # a drive that is gone


def check_marked_meanwhile():
    # marks the phone made since the last scan stay when one is added here, and show when this window is used again
    kit_marks.write(dirt.path, kit_marks.Marks(tags=('Phone',), reviewed=True))
    b.tree.selection_set(b.KIT + dirt.path)
    b.toggle_favourite()
    assert kit_marks.read(dirt.path) == kit_marks.Marks(('Phone',), True, False, True)
    kit_marks.write(dirt.path, kit_marks.Marks(hidden=True))
    b.look_again()  # only just read
    assert b.lib.kits[0].marks.favourite
    b.scanned -= browser.AWAY + 1
    b.look_again()
    assert b.lib.kits[0].marks == kit_marks.Marks(hidden=True)


check_list()
check_as_here()
check_written_once()
check_marked_meanwhile()
