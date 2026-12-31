"""Auditioning kits on a simulated TR-8S, over its real messages: nothing is saved, and all its kits are as before."""
import os
import time

from bench import make_backup, tmp  # first: it sets the paths
from the_app import pick, ui
from simulated import SimulatedTr8s, notes, usb
from actions import audition
from sound import groove


def check_auditioning(on, program, last, **how):
    """on, program: the status bytes of notes and of kit changes. last: the kit it is on afterwards."""
    dev = SimulatedTr8s()
    dev.__dict__.update(how)
    ui.mem.state = usb.TR8S().read_all()
    before = dev.contents()
    pick(kits[0])
    ui.play_pattern(ui.pattern)
    assert ui.audition and dev.kits[127] == kits[0].body
    for kit in kits[1:]:
        pick(kit)
        assert dev.kits[127] == kit.body
        assert (f'{kit.name} is in kit slot 128' if dev.follows else f'You are not hearing {kit.name}') in ui.said.cget('text')
    time.sleep(0.2)
    ui.play_pattern(ui.pattern)
    assert dev.contents() == before and not dev.saved and dev.kit_now == last
    assert notes(dev.played, on) and sorted(notes(dev.played, on)) == sorted(notes(dev.played, on - 16))
    assert {m[0] for m in dev.played} == {on, on - 16, program}


def check_going_to_a_slot():
    # one program change, and nothing on the TR-8S is changed; slot 128 has its own kit back before it
    dev = SimulatedTr8s()
    before = dev.contents()
    ui.slot_map.select(37)
    dev.playing = 1  # its own pattern may go on
    ui.go_to_slot()
    assert dev.kit_now == 37 and dev.played == [(0xC4, 37)] and 'is on kit 3-06' in ui.said.cget('text')
    dev.playing = 0
    pick(kits[1])
    ui.play_pattern(ui.pattern)
    ui.slot_map.select(50)
    assert ui.audition and dev.kits[127] == kits[1].body
    dev.playing = 1
    ui.go_to_slot()
    assert ui.audition and dev.kit_now == 127 and 'Stop the TR-8S' in ui.said.cget('text')
    dev.playing = 0
    ui.go_to_slot()
    assert not ui.audition and dev.kit_now == 50 and dev.contents() == before and not dev.saved


def check_not_going():
    # a TR-8S that does not follow, or is set not to: it says so
    dev = SimulatedTr8s()
    before, dev.follows = dev.contents(), False
    ui.slot_map.select(3)
    ui.go_to_slot()
    assert 'did not change to 1-04' in ui.said.cget('text')
    dev.settings, played = {**dev.settings, usb.RX_PROGRAM: [0]}, len(dev.played)
    ui.go_to_slot()
    assert 'Rx Prog Chg to ON' in ui.said.cget('text') and len(dev.played) == played and dev.contents() == before


def check_timing():
    # the notes of a fast pattern stay on their steps
    came = []
    n = audition.Notes(lambda m: came.append((m[0], time.monotonic())), 9, range(60, 71))
    n.set(groove.PATTERNS[2], 174)
    n.start()
    time.sleep(2)
    n.stop()
    step, on = 60 / 174 / 4, [at for status, at in came if status == 0x99]
    off = sorted(abs((at - on[0]) / step - round((at - on[0]) / step)) * step for at in on)
    assert len(on) > 30 and off[len(off) // 2] < 0.004, off[-5:]


audition.SWITCH = 0.001
path = os.path.join(tmp, 'stock.bin')
make_backup(path, {k: (f'Stock {k}', [27 + k] * 11) for k in range(12)})
ui.library.add_backups([path])
kits = ui.library.backup(path)
check_auditioning(0x92, 0xC4, 11)
check_auditioning(0x99, 0xC9, 127, silent=True)
check_auditioning(0x92, 0xC4, 11, follows=False)
check_going_to_a_slot()
check_not_going()
check_timing()
