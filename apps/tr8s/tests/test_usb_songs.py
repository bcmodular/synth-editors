"""Copying songs from a simulated TR-8S, over its real messages, also when replies get lost or damaged: nothing on it changes."""
import os

import numpy as np

from bench import make_backup, tmp  # first: it sets the paths
from the_app import rows, ui
import config
from actions import audition
from simulated import SimulatedTr8s
from tr8s import backup, songs, t8k
from window import kit_list

SONG = 88


def look():
    """Check the songs and wait for it. Returns what the app says, after "Checked at ..."."""
    before = dev.contents()
    ui.check_songs()
    while ui.checking:
        ui.checking.join()
        ui.follow_songs()
    assert dev.contents() == before
    return ui.library.song_text


def tweak(k, at=700):
    """Another setting in kit slot k."""
    dev.kits[k] = dev.kits[k][:at] + bytes([dev.kits[k][at] ^ 3]) + dev.kits[k][at + 1:]


def check_copies():
    # the one kit with samples is copied, just as a backup has it; then only what changes
    assert 'New copies: 6-09 Mine.' in look()
    assert 'No song kit has changed' in look()
    copied, there = songs.load(ui.library.shelf.by_slot()[SONG][0].kit), backup.load(backup.kits(path)[0])
    assert copied[0] == there[0] and copied[2] == there[2]
    assert all(a[0] == b[0] and a[2] == b[2] and np.array_equal(a[1], b[1]) for a, b in zip(copied[1], there[1]))
    dev.kits[16] = b'Nightbus'.ljust(16) + dev.kits[0][16:]
    tweak(16)
    assert 'New copies: 2-01 Nightbus.' in look() and rows() == ['2-01  Nightbus', '6-09  Mine']
    tweak(16)
    tweak(SONG)
    assert 'New copies: 2-01 Nightbus, 6-09 Mine.' in look()


def check_faults():
    # a lost or damaged reply stops it, and the next time the copy is made; other messages and pieces do no harm
    for fault, why in (('corrupt', 'Corrupt reply'), ('drop', 'not checked'), ('stray', '2-01 Nightbus'), ('pieces', '2-01 Nightbus')):
        tweak(16)
        count = len(ui.library.shelf.songs)
        dev.fault, dev.every = fault, 40
        assert why in look(), fault
        dev.fault = None
        look()
        assert len(ui.library.shelf.songs) == count + 1, fault
        assert not [f for f in os.listdir(config.SONGS_DIR) if f.endswith('.tmp')]
    assert 'No song kit has changed' in look()


def check_heard():
    # a song is heard in its slot; with another output in the one for trying kits, with its own samples and unsaved
    audition.SWITCH = 0.001
    before = dev.contents()
    ui.show_view('library')
    ui.pick_kit(ui.library.shelf.by_slot()[SONG][0].kit)
    ui.play_pattern(0)
    assert ui.on_tr8s() and dev.kit_now == SONG and dev.contents() == before
    ui.set_pad_output(0, 5)
    assert ui.on_tr8s() and not ui.along and dev.kit_now == 127
    assert t8k.kit_tones(dev.kits[127]) == t8k.kit_tones(dev.kits[SONG]) and t8k.kit_outputs(dev.kits[127])[0] == 5
    ui.play_pattern(0)
    assert dev.contents() == before


def check_not_there():
    dev.dead = {'TR-8S CTRL', 'TR-8S'}
    assert 'No answer from a TR-8S' in look()
    dev.ports = ('Other',)
    assert 'no TR-8S MIDI ports' in look()


path = os.path.join(tmp, 'one.bin')
make_backup(path, {SONG: ('Mine', [624, 625] + [27] * 9)})
dev = SimulatedTr8s()
dev.load(path)
ui.library.add_backups([path])  # it names the built-in sounds
ui.library.pick(kit_list.SONGS)
check_copies()
check_faults()
check_heard()
check_not_there()
