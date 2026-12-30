"""Making a kit fit, the SD card, the base kit, projects, and what is on the TR-8S already."""
import hashlib
import math
import os
from collections import Counter
from tkinter import filedialog, messagebox

import numpy as np
import soundfile as sf

from bench import device_state, make_pack, meta, rng, src, tmp  # first: it sets the paths
from the_app import root, ui
import config
from kits import slot
from kits import library as lib
from tr8s import t8k
from tr8s import tr8s_usb as usb
from window import device, look

pack = make_pack()
errors = []  # what the app says went wrong
messagebox.showerror = lambda *a, **k: errors.append(a) or 'ok'
real_device, real_pick = usb.TR8S, device.pick_kit


def check_fit():
    # fit-to-RAM: Cut only touches pads that have it on; then only the largest pads get downsampled (user says yes)
    for i in range(11):
        ui.slots[i].set(f'long{i}', np.zeros((44100 * (10 if i < 2 else 1), 2), 'float32'))
    # 50 s left on the TR-8S; in whole 128 KB blocks the kit takes 2 x 20.8 s (10 s stereo) + 9 x 3.0 s (1 s stereo)
    # = 68.3 s; downsampling the two long pads brings it to 47.5 s
    ui.mem.state = device_state(50)
    name, out_slots = ui.build(ui.on_pads())
    assert [s.lo for s in ui.slots[:3]] == [True, True, False]
    assert len(out_slots[0][1]) == 220500 and out_slots[0][2] == 22050
    for s in ui.slots:
        s.lo = False
    ui.slots[0].fit = ui.slots[1].fit = True  # 2 x 1 block + 9 x 2 blocks = 29.7 s: fits without downsampling
    name, out_slots = ui.build(ui.on_pads())
    assert not any(s.lo for s in ui.slots) and len(out_slots[0][1]) == ui.slots[0].fit_frames()
    assert len(out_slots[2][1]) == 44100 and ui.slots[2].fit is False
    ui.mem.state = None


def check_pack():
    # a pack without kits: its folder is in the list, so that it can be taken off; samples go onto the pads by dropping them
    ui.browser.add_roots([pack, pack, os.path.join(pack, 'Kicks', 'k1.wav')])
    assert ui.browser.roots == [pack]
    types = Counter(it.type for it in ui.browser.lib.items)
    assert types == {'Kick': 2, 'Closed hat': 1, 'Open hat': 1, 'Stab': 1}, types
    assert [ui.browser.tree.item(i, 'text') for i in ui.browser.tree.get_children()] == ['My Pack  (no kits)']
    ui.assign([os.path.join(pack, 'Kicks', 'k1.wav'), os.path.join(pack, 'Kicks', 'k2.wav')], 3)
    assert ui.slots[3].name == 'k1' and ui.slots[4].name == 'k2' and ui.slots[3].type == 'Kick'


def check_memory():
    # memory snapshot: live numbers read over USB, kept between sessions; whole 128 KB blocks; limits block export
    e1 = ui.slots[3].entry()
    assert e1 == dict(name='k1', type='Kick', bytes=131072)
    assert lib.cost(1) == lib.cost(131072) == 131072 and lib.cost(131073) == 262144
    assert e1['bytes'] == 131072  # a 0.1 s mono sample still takes a whole block
    snap = lib.Snapshot(os.path.join(tmp, 'snap.json'))
    assert snap.usage() == (0, 0, Counter(), 0) and snap.state is None
    real = device_state(429.5, 82, 4)  # numbers read from the real TR-8S: 82 samples, 4 kits on them
    real['storage']['free_bytes'] = 37879808
    snap.update(real)
    used, n, _, k = lib.Snapshot(snap.path).usage()  # survives a restart
    assert used == 15597568 and n == 82 and k == 4
    used, n, types, k = snap.usage([e1, e1])  # every import stores its samples again
    assert used == 15597568 + 2 * 131072 and n == 84 and k == 5 and types['Kick'] == 2
    ui.mem.state = device_state(500, 395)  # 395 + 11 pads > 400 samples
    assert ui.build(ui.on_pads()) is None and '400 samples' in errors[-1][1]
    ui.mem.state = device_state(500, 0, 128)  # all 128 kits already hold user samples
    assert ui.build(ui.on_pads()) is None and '128 kits' in errors[-1][1]
    ui.mem.state = None
    errors.clear()


def check_export():
    # SD export from real source files living in the SAMPLE folder itself (worst case):
    # originals untouched, kit audio == exported WAVs, files flat in EXPORT\KIT and SAMPLE
    tr = os.path.join(tmp, 'card', 'ROLAND', 'TR-8S')  # real card layout
    kd, sd = os.path.join(tr, 'EXPORT', 'KIT'), os.path.join(tr, 'SAMPLE')
    os.makedirs(sd)  # EXPORT\KIT is created by the export
    srcs = []
    for i in range(11):
        p = os.path.join(sd, f'src{i}.wav')
        sf.write(p, rng.uniform(-0.5, 0.5, (4410 * (i + 1), 2)), 48000, subtype='PCM_24')
        srcs.append(p)
    before = digests(srcs)
    for s in ui.slots:
        s.clear()
    ui.assign(srcs)
    for s in ui.slots:  # heavy processing on every pad
        s.mono, s.fit, s.norm, s.gain, s.fade_in, s.fade_out, s.hpf, s.start = True, True, True, -3.0, 5, 50, 100.0, 50
    ui.slots[3].lo = True
    assert lib.sd_root(os.path.join(tmp, 'card')) == tr and lib.sd_root(tmp) is None
    ui.sd_dir.set(os.path.join(tmp, 'card'))  # picking the card itself is enough
    ui.name.set('sd test')
    assert not ui.save_wavs  # default: only the kit (it carries its own audio)
    ui.export_sd(ui.on_pads())
    assert not errors, errors
    assert sorted(os.listdir(kd)) == ['sd test.t8k', 'sd test.txt'] and len(os.listdir(sd)) == 11  # just the sources
    ui.save_wavs = True
    ui.export_sd(ui.on_pads())  # overwrite question answered yes by the stub
    assert not errors, errors
    outs = sorted(f for f in os.listdir(sd) if f.startswith('sd test_'))
    assert len(outs) == 11 and not any(os.path.isdir(os.path.join(sd, f)) for f in os.listdir(sd))
    _, kslots, _ = t8k.read(os.path.join(kd, 'sd test.t8k'))
    for i, (sname, x, rate) in enumerate(kslots):
        w, wr = sf.read(os.path.join(sd, f'sd test_{t8k.SLOTS[i]}_{sname.lower()}.wav'), dtype='int16', always_2d=True)
        assert wr == rate and np.array_equal(w, x), f'pad {i}: kit and WAV differ'
    assert kslots[3][2] == 22050
    assert digests(srcs) == before, 'original samples were modified'
    return sd, outs[0], srcs, before


def check_no_samples():
    # a kit without any sample is refused (the TR-8S cannot read it): by the app and by the writer
    try:
        t8k.write(os.path.join(tmp, 'none.t8k'), 'none', [(n, t, None) for t, n in t8k.DEFAULT_ROM], kit=meta['kit'])
        raise AssertionError('kit without samples was written')
    except ValueError:
        pass
    kept = [(s.name, s.audio) for s in ui.slots]
    for s in ui.slots:
        s.clear()
    assert ui.build(ui.on_pads()) is None and 'at least one sample' in errors[-1][1]
    for s, (nm, a) in zip(ui.slots, kept):
        if a is not None:
            s.set(nm, a)


def check_empty_pads():
    # empty pads play the factory built-in sound: no user sample, no memory, nothing counted
    ui.slots[2].clear()
    ui.slots[9].clear()
    name, out_slots = ui.build(ui.on_pads())
    assert out_slots[2] == ('909 Low Tom', 33, None) and out_slots[9] == ('909 Crash Cymbal', 40, None)
    assert len(ui.on_pads().entries()) == 9
    t8k.write(os.path.join(tmp, 'rom.t8k'), name, out_slots, kit=meta['kit'])
    _, rs, _ = t8k.read(os.path.join(tmp, 'rom.t8k'))
    assert rs[2][1] == 33 and rs[2][0] == '909 LOW TOM' and sum(1 for x in rs if x[2]) == 9  # 9 user samples in the file


def check_own_original(card):
    # re-using a previous export as a source, then re-exporting under the same names -> refused, file intact
    sd, name, srcs, before = card
    prev = os.path.join(sd, name)
    prev_hash = hashlib.sha256(open(prev, 'rb').read()).hexdigest()
    ui.assign([prev], 0)
    ui.slots[0].name = 'src0'
    ui.export_sd(ui.on_pads())
    assert errors and 'original' in errors[-1][1] and digests(srcs) == before
    assert hashlib.sha256(open(prev, 'rb').read()).hexdigest() == prev_hash

    # the same original under a name that differs only in case: one file on a Mac or Windows disk, so also refused
    if os.path.exists(prev.upper()):
        errors.clear()
        ui.assign([os.path.join(sd, os.path.basename(prev).upper())], 0)
        ui.slots[0].name = 'src0'
        ui.export_sd(ui.on_pads())
        assert errors and 'original' in errors[-1][1]
        assert hashlib.sha256(open(prev, 'rb').read()).hexdigest() == prev_hash


def check_base_kit():
    # base kit: its settings reach a new kit file; a damaged file is refused and leaves the old one in place
    based = bytearray(range(256)) * 5 + bytearray(32)
    based[:16] = b'OUTPUTS'.ljust(16)
    own_kit = ui.meta.pop('kit', None)
    ui.picked = ui.on_pads()
    ui.set_base(bytes(based))
    assert device.base_params() == bytes(based)
    filedialog.askopenfilename = lambda **k: src
    ui.base_from_file()
    assert device.base_params() == meta['kit']
    ui.set_base(bytes(based))
    errors.clear()
    ui.set_base(b'short')
    assert errors and device.base_params() == bytes(based)
    body = t8k.kit_body('new', [624] * 11, [0] * 11, ui.on_pads().settings(device.base_params()))
    kit_wide = [i for i in range(16, t8k.INST_OFS) if not t8k.COLOR_OFS <= i < t8k.COLOR_OFS + 11]
    assert all(body[i] == based[i] for i in kit_wide)  # outputs, effects...: everything outside the pads and colors
    return own_kit


def digests(paths):
    return [hashlib.sha256(open(p, 'rb').read()).hexdigest() for p in paths]


class FakeDevice:
    """Only what choosing a base kit needs: anything that writes would be an AttributeError."""
    is_playing, close = (lambda self: False), (lambda self: None)
    read_all = lambda self, progress: device_state(500)
    get_data = lambda self, kind, k: bytes([k]) * t8k.KIT_SIZE


def check_base_from_device():
    usb.TR8S, device.pick_kit = FakeDevice, lambda *a, **k: 56
    ui.base_from_device()
    assert device.base_params() == bytes([56]) * t8k.KIT_SIZE
    usb.TR8S, device.pick_kit = real_device, real_pick


# work on the TR-8S and reading it show how far they are; meanwhile the app takes no clicks and does not quit, and the
# window it was started from does not close
def check_progress(text, note):
    window, = [w for w in root.winfo_children() if isinstance(w, device.tk.Toplevel)]
    texts = [w.cget('text') for w in window.winfo_children() if isinstance(w, device.tk.Label)]
    assert texts[0] == text and note in texts[1] and ui.progress
    assert root.grab_current() is window or not window.winfo_viewable()
    ui.quit()
    root.tk.call(root.protocol('WM_DELETE_WINDOW'))


class SlowDevice(FakeDevice):
    def read_all(self, progress):
        progress(0.5)
        check_progress('Reading the TR-8S… 50%', 'Nothing on the TR-8S changes')
        return device_state(500)


def slow_work(dev):
    ui.progress.show('BD: uploading', 0.1)
    check_progress('BD: uploading', 'Leave the TR-8S on')


def check_progress_shown(own_kit):
    usb.TR8S = SlowDevice
    assert device.on_device(ui, root, slow_work, 'Sending') and not ui.progress and not root.grab_current()
    assert not [w for w in root.winfo_children() if isinstance(w, device.tk.Toplevel)]
    usb.TR8S = real_device
    ui.mem.state = None
    if own_kit:
        ui.meta['kit'] = own_kit
    open(config.KIT_PARAMS, 'wb').write(meta['kit'])


def check_project():
    # every parameter and the source audio come back exactly
    ui.forget_picked()
    proj = os.path.join(tmp, 'p.tr8proj')
    filedialog.asksaveasfilename = lambda **k: proj
    ui.slots[5].gain, ui.meta['colors'][5] = -math.inf, 9
    ui.name.set('proj kit')
    assert ui.save_project() and not ui.dirty
    want = [{k: getattr(s, k) for k in slot.SLOT_KEYS} for s in ui.slots]
    audio = [s.audio for s in ui.slots]
    for s in ui.slots:
        s.clear()
    ui.dirty = False
    assert ui.edit_kit(proj)
    got = [{k: getattr(s, k) for k in slot.SLOT_KEYS} for s in ui.slots]
    for g, w in zip(got, want):
        if not (w['src'] and os.path.exists(w['src'])):
            w['src'] = g['src']  # a sample without a file has one now
    assert got == want, [(k, g[k], w[k]) for g, w in zip(got, want) for k in g if g[k] != w[k]]
    assert all((a is None and s.audio is None) or np.array_equal(a, s.audio) for a, s in zip(audio, ui.slots))
    assert ui.name.get() == 'proj kit' and ui.meta['colors'][5] == 9


def check_known_samples():
    # library files on the TR-8S: remembered per settings, checked against the live state; loading one again
    # applies its TR-8S settings (so it is re-used); changing a setting warns that a 2nd copy would be stored
    kick = os.path.join(pack, 'Kicks', 'k1.wav')
    up = lib.Uploads(os.path.join(tmp, 'up2.json'))
    tone = dict(id=640, name='K1', size=4410 * 2, channels=1)
    up.add(kick, dict(start=10, fit=True), tone)
    state = device_state(500, 0)
    state['tones'] = [dict(tone)]
    assert up.on_device(kick, state)[0]['id'] == 640 and up.on_device(kick, None)  # never read: trust what was sent
    assert lib.Uploads(up.path).on_device(kick, state)  # survives a restart
    state['tones'][0]['size'] = 99  # US 17 now holds something else (deleted + re-used slot)
    assert not up.on_device(kick, state) and not up.on_device(os.path.join(pack, 'Kicks', 'k2.wav'), state)
    ui.uploads = lib.Uploads(os.path.join(tmp, 'up3.json'))
    ui.mem.state = device_state(500, 0)
    for s_ in ui.slots:
        s_.clear()
    ui.assign([kick], 0)
    pad = ui.slots[0]
    pad.end, pad.fade_out = 3000, 20.0
    ui.uploads.add(kick, pad.params(), dict(id=650, name='K1', size=6000, channels=1))
    ui.mem.state['tones'] = [dict(id=650, name='K1', size=6000, channels=1)]
    assert ui.device_text(pad)[0].startswith('✓ On the TR-8S as US 27')
    pad.end = 2500  # a shorter end marker: a different sample for the TR-8S
    assert ui.device_text(pad)[1] == look.WARN and 'near-duplicate' in ui.device_text(pad)[0]
    assert '2nd copy' in ui.device_text(pad, short=True)[0]
    popups = []
    messagebox.showinfo = lambda *a, **k: popups.append(a[1]) or 'ok'
    ui.assign([kick], 1)  # loading the file again takes the settings it has on the TR-8S
    assert popups and 'Already on the TR-8S' in popups[-1] and 'US 27' in popups[-1] and 'near-duplicate' in popups[-1]
    messagebox.showinfo = lambda *a, **k: None
    assert ui.slots[1].end == 3000 and ui.slots[1].fade_out == 20.0 and ui.device_text(ui.slots[1])[1] == look.ACCENT


def check_only_there():
    # a pad that plays a sample which is only on the TR-8S (in copied songs): USB only, no new memory
    ui.slots[9].name, ui.slots[9].rom = 'K1', 650
    ui.refresh()
    assert 'USB' in ui.pads[9]['texts'][1]
    assert ui.build(ui.on_pads()) is None and 'over USB' in errors[-1][1]  # a kit file cannot point at TR-8S samples
    ui.slots[9].clear()
    ui.browser.rescan()
    ui.mem.state = None


check_fit()
check_pack()
check_memory()
card = check_export()
check_no_samples()
check_empty_pads()
check_own_original(card)
own_kit = check_base_kit()
check_base_from_device()
check_progress_shown(own_kit)
check_project()
check_known_samples()
check_only_there()
