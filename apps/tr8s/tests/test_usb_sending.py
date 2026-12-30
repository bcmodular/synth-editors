"""Sending a kit to a simulated TR-8S, over its real messages: what arrives, and what is stored again."""
import os

import numpy as np

from bench import make_backup, tmp  # first: it sets the paths
from the_app import said, ui
from simulated import SimulatedTr8s
from usb_kits import SLOT, changes, fill_pads, send
from kits import pad_kit
from tr8s import backup, t8k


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
    assert dev.kits[SLOT] == t8k.with_outputs(stock.body, kit.meta['outputs']) != stock.body
    assert t8k.kit_outputs(dev.kits[SLOT]) == [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0]
    send(pad_kit.load(mine))
    ids = t8k.kit_tones(dev.kits[SLOT])
    assert ids[2:] == mine.tones[2:] and set(ids[:2]) == set(dev.tone)
    assert t8k.kit_body(mine.name, ids, pad_kit.load(mine).meta['colors'], mine.body)[16:] == dev.kits[SLOT][16:]


check_sending()
check_from_backup()
