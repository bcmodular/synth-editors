"""Sending a kit to a simulated TR-8S, over its real messages: what arrives, what is stored again, and hearing it there."""
import os
import struct

import numpy as np

from bench import make_backup, tmp  # first: it sets the paths
from the_app import said, ui
from simulated import SimulatedTr8s, usb
from usb_kits import SLOT, changes, fill_pads, send
from actions import audition
from kits import pad_kit
from tr8s import backup, kit_setup, t8k


def check_arrived(dev, kit):
    """Every pad plays the sound that the app made for it."""
    ids = t8k.kit_tones(dev.kits[SLOT])
    for t, (name, x, rate) in zip(ids, kit.sounds()):
        if rate is None:
            assert t == x
        else:
            assert np.array_equal(dev.audio(t), x) and int.from_bytes(dev.pcm[t][24:28], 'little') == rate
    assert t8k.kit_body(kit.tr8s_name(), ids, kit.meta['colors'], dev.kits[SLOT]) == dev.kits[SLOT]


def check_sending():
    # all samples are new, then all are there already, then one is: at 22.05 kHz it is another sample
    dev = SimulatedTr8s()
    fill_pads()
    with changes(dev, SLOT):
        assert '11 samples uploaded, 0 already on the TR-8S' in send(ui.on_pads())
    assert 'Replace it with "First"?' in said[0] and 'A copy of "KIT 060"' in said[0]
    assert ('kit', SLOT) in dev.saved and sorted(n for kind, n in dev.saved if kind == 'tone') == sorted(dev.tone)
    check_arrived(dev, ui.on_pads())
    with changes(dev):
        assert '0 samples uploaded, 11 already on the TR-8S' in send(ui.on_pads())
    assert len(dev.tone) == 11 and len(said) == 1  # the same kit again: it does not ask
    ui.slots[4].clear()
    ui.toggle(1, 'lo')
    ui.name.set('Second')
    with changes(dev, SLOT):
        assert '1 samples uploaded, 9 already on the TR-8S and re-used, 1 built-in' in send(ui.on_pads())
    assert '2 samples on the TR-8S are not used by any kit' in said[-1]
    check_arrived(dev, ui.on_pads())
    dev.playing = 1
    with changes(dev):
        assert send(ui.on_pads()) == 'Stop the TR-8S first.'


def check_from_backup():
    # kits of a backup arrive as they are there: built-in sounds byte for byte, own samples with the numbers they get here
    path = os.path.join(tmp, 'one.bin')
    make_backup(path, {2: ('Stock', [27] * 10 + [90]), 5: ('Mine', [624, 625] + [27] * 9)})
    stock, mine = backup.kits(path)
    dev = SimulatedTr8s()
    send(pad_kit.load(stock))
    assert dev.kits[SLOT] == stock.body and not dev.tone
    kit = pad_kit.load(stock)
    kit.meta['outputs'] = list(range(len(t8k.OUTPUTS))) + [0]
    send(kit)
    moved = kit_setup.without_sends(t8k.with_outputs(stock.body, kit.meta['outputs']), range(1, 10))
    assert dev.kits[SLOT] == moved != stock.body
    assert t8k.kit_outputs(dev.kits[SLOT]) == [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0]
    send(pad_kit.load(mine))
    ids = t8k.kit_tones(dev.kits[SLOT])
    assert ids[2:] == mine.tones[2:] and set(ids[:2]) == set(dev.tone)
    assert t8k.kit_body(mine.name, ids, pad_kit.load(mine).meta['colors'], mine.body)[16:] == dev.kits[SLOT][16:]


def full_reads(work):
    """How often the whole TR-8S is read for this."""
    read_all, count = usb.TR8S.read_all, []
    usb.TR8S.read_all = lambda self, progress=None: count.append(1) or read_all(self, progress)
    try:
        work()
    finally:
        usb.TR8S.read_all = read_all
    return len(count)


def check_quick():
    # the TR-8S is read in full only when its samples changed since the last time
    dev = SimulatedTr8s()
    fill_pads()
    assert full_reads(lambda: send(ui.on_pads())) == 1
    ui.name.set('Again')
    assert full_reads(lambda: send(ui.on_pads())) == 0 and len(dev.tone) == 11
    assert ui.mem.state == usb.TR8S().read_all()
    # another sample got the number of one of them, with the same name and size: it is not taken for it
    t = t8k.kit_tones(dev.kits[SLOT])[0]
    start, _, size = struct.unpack_from('<3I', dev.pcm[t])
    dev.memory[dev.top] = bytes(size)
    dev.pcm[t] = struct.pack('<2I', dev.top, dev.top) + dev.pcm[t][8:]
    dev.top += t8k.BLOCK
    assert full_reads(lambda: send(ui.on_pads())) == 1 and len(dev.tone) == 12
    check_arrived(dev, ui.on_pads())
    return dev


def check_heard(dev):
    # a kit whose samples are all there is heard there, also with other outputs; nothing is saved. Else it plays here
    ui.show_view('build')
    before = dev.contents()
    ui.play_pattern(0)
    ids = t8k.kit_tones(before[0][SLOT])
    assert ui.on_tr8s() and not ui.along and t8k.kit_tones(dev.kits[127]) == ids
    ui.toggle(1, 'lo')  # that sample is not there
    assert ui.groove.playing and not ui.on_tr8s()
    ui.toggle(1, 'lo')
    assert ui.on_tr8s() and t8k.kit_tones(dev.kits[127]) == ids
    ui.play_pattern(0)
    assert dev.contents() == before
    check_heard_library(dev, ids)
    assert ui.audition is None and dev.kits == before[0]


def check_heard_library(dev, ids):
    path = os.path.join(tmp, 'heard.tr8proj')
    ui.on_pads().write(path)
    ui.show_view('library')
    ui.pick_kit(path)
    ui.play_pattern(0)
    ui.set_pad_output(0, 3)
    assert ui.on_tr8s() and t8k.kit_outputs(dev.kits[127])[0] == 3 and t8k.kit_tones(dev.kits[127]) == ids
    ui.play_pattern(0)
    dev.pcm[ids[0]] = dev.pcm[ids[1]]  # replaced on the TR-8S since
    ui.forget_picked()
    ui.pick_kit(path)
    ui.play_pattern(0)
    assert ui.groove.playing and not ui.on_tr8s() and 'no longer on the TR-8S' in ui.said.cget('text')
    ui.play_pattern(0)
    ui.set_midi(None)


audition.SWITCH = 0.001
check_sending()
check_from_backup()
check_heard(check_quick())
