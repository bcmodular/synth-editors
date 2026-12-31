"""The setup of a kit (tr8s/kit_setup.py) in what reaches a simulated TR-8S: every byte that is not part of what was set stays."""
import os

from bench import make_backup, meta, tmp  # first: it sets the paths
from the_app import app, ui
from simulated import SimulatedTr8s
from usb_kits import SLOT, fill_pads, send
from kits import pad_kit
from tr8s import backup, kit_setup, t8k

PADS = t8k.SLOTS
send_at = lambda pad, which: t8k.INST_OFS + PADS.index(pad) * t8k.INST_STRIDE + which
fx_at = lambda pad: 0x3C0 + PADS.index(pad) * 32


def differ(a, b):
    assert len(a) == len(b) == t8k.KIT_SIZE
    return {i for i in range(len(a)) if a[i] != b[i]}


def check_each_setting():
    # one setting changes its own bytes and no others
    kit = bytes([77]) * t8k.KIT_SIZE
    assert kit_setup.apply(kit, {}) == kit
    for change, at in [(dict(cut=True), {0x180}), (dict(ctrl=5), {0x11C}), (dict(mfx_on=False), {0xA1}),
                       (dict(mfx=12), {0xA0, *range(0xB4, 0xCD)}), (dict(delay=dict(LT=False)), {send_at('LT', 8)}),
                       (dict(fx=dict(RC=6)), {fx_at('RC'), *range(fx_at('RC') + 4, fx_at('RC') + 29)})]:
        new = kit_setup.apply(kit, change)
        assert differ(kit, new) == at, change
        now = kit_setup.read(new)
        assert all(now[k] == v if not isinstance(v, dict) else v.items() <= now[k].items() for k, v in change.items())
    assert max(len(values) for kinds in (kit_setup.PAD_FX, kit_setup.MASTER_FX) for _, values in kinds.values()) <= kit_setup.PARAMS
    adjusted = bytearray(kit_setup.apply(kit, dict(fx=dict(BD=3), delay=dict(BD=True))))
    adjusted[fx_at('BD') + 5], adjusted[send_at('BD', 8)] = 99, 50  # on the TR-8S
    assert kit_setup.apply(bytes(adjusted), dict(fx=dict(BD=3), delay=dict(BD=True))) == adjusted


def check_new_kit(dev, project):
    # a kit of samples arrives with the default setup, and only that is new
    fill_pads()
    ui.on_pads().write(project)
    kit = pad_kit.load(project)
    kit.meta['outputs'] = pad_kit.DEFAULT_OUTPUTS
    send(kit)
    there = dev.kits[SLOT]
    now = kit_setup.read(there)
    assert now == {**kit_setup.DEFAULTS, 'delay': {pad: pad in ('LT', 'MT', 'HT', 'RS', 'CC', 'RC') for pad in PADS}}
    assert [there[send_at(pad, 7)] for pad in PADS] == [0] * 11 and there[send_at('LT', 8)] == 224
    assert there[0x180] == 8 and there[0x11C] == 5 and there[0xA0:0xA2] == bytes([12, 1]) and there[0xB4:0xBA] == bytes([0, 128, 128, 2, 40, 1])
    assert (there[0x44], there[0x46], there[0x6C], there[0x6E]) == (2, 0, 0, 0)
    ours = {*range(16), *range(0x2A, 0x35), 0x44, 0x46, 0x6C, 0x6E, 0xA0, 0xA1, *range(0xB4, 0xCD), 0x11C, *range(0x16C, 0x177), 0x180}
    assert {i for i in differ(there, meta['kit']) if i < t8k.INST_OFS} <= ours
    return kit


def check_sent_again(dev, kit):
    # what was adjusted on the TR-8S stays, but for what was picked here; a kit sent by an older version gets the setup
    there = bytearray(dev.kits[SLOT])
    there[0x11C], there[send_at('LT', 7)], there[fx_at('RS') + 5] = 1, 90, 30
    dev.kits[SLOT] = bytes(there)
    kit.meta['setup'] = dict(delay=dict(MT=False, SD=True), fx=dict(CC=12))
    kit.meta['outputs'] = [1, 0, *pad_kit.DEFAULT_OUTPUTS[2:]]
    send(kit)
    new = dev.kits[SLOT]
    changed = {i for i in differ(new, there) if not t8k.INST_OFS <= i < 0x3C0 or (i - t8k.INST_OFS) % 0x34 != 4}
    assert changed <= {0x16D, send_at('MT', 8), send_at('SD', 8), *range(fx_at('CC'), fx_at('CC') + 29)}
    assert new[send_at('SD', 8)] == 224 and new[send_at('MT', 8)] == 0 and new[fx_at('CC')] == 12 and new[0x11C] == 1
    ui.sent.slots[SLOT].pop('set_up')
    send(kit)
    assert dev.kits[SLOT][0x11C] == 5 and dev.kits[SLOT][send_at('LT', 7)] == 90


def check_own_settings(dev):
    # a kit that has settings of its own is only changed where something is picked, also when a sample is put on a pad
    path = os.path.join(tmp, 'own.bin')
    make_backup(path, {2: ('Stock', [27] * 11)})
    stock, = backup.kits(path)
    kit = pad_kit.load(stock)
    kit.meta['setup'] = dict(cut=True, fx=dict(OH=6))
    send(kit)
    assert differ(dev.kits[SLOT], stock.body) <= {0x180, *range(fx_at('OH'), fx_at('OH') + 29)}
    kit.slots[2] = ui.slots[2]
    kit.meta['setup'] = dict(delay=dict(LT=True))
    send(kit)
    assert kit.setup()['delay']['LT'] and dev.kits[SLOT][send_at('LT', 8)] == stock.body[send_at('LT', 8)] > 0


def check_window(project):
    # set in the library: saved with the kit, and part of what is sent
    ui.show_view(app.LIBRARY)
    ui.pick_kit(project)
    ui.toggle_cut()
    ui.toggle_delay(2)
    ui.set_up_kit(dict(fx=dict(BD=1), mfx_on=False))
    kit = pad_kit.load(project)
    assert kit.meta['setup'] == dict(cut=False, delay=dict(LT=False), fx=dict(BD=1), mfx_on=False)
    assert kit.setup(meta['kit'])['fx']['BD'] == 1 and ui.chokes == {}
    ui.set_pad_output(3, 7)
    assert not ui.setup_now()['delay']['MT'] and str(ui.strip.setups[3][1]['state']) == 'disabled'
    ui.set_pad_output(3, 0)
    assert ui.setup_now()['delay']['MT']  # back in the mix: as it was
    ui.set_up_kit(kit_setup.DEFAULTS)
    assert ui.setup_now() == kit_setup.DEFAULTS and ui.chokes


check_each_setting()
simulated, project = SimulatedTr8s(), os.path.join(tmp, 'set up.tr8proj')
check_sent_again(simulated, check_new_kit(simulated, project))
check_own_settings(simulated)
check_window(project)
