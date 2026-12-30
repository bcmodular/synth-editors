"""Self-test: python selftest.py [device-exported.t8k]  (no TR-8S needed)
Without a file it uses a made-up kit: that checks the code, but not that real TR-8S exports are read correctly.
1. reading + rewriting a real export must be byte-identical (proves checksums/offsets),
2. a new kit (mono/stereo/ROM/22.05 kHz pads, colors) must read back unchanged,
3. pad rendering (markers, fades, de-click, filters, mono, Fit, 22k) and the fit-to-RAM logic behave,
4. SD export writes the kit and its samples to the two chosen folders."""
import contextlib
import hashlib
import json
import math
import os
import struct
import sys
import tempfile
import threading
import time
import types as types_
import zlib
from tkinter import filedialog, messagebox, ttk
from collections import Counter

import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, 'src'))

from window import add_window
import app
from actions import audition
from tr8s import backup
from window import browser
import config
from window import device
from sound import dsp
from actions import flashing
from kits import keep
from window import kit_list
from kits import kit_marks
from kits import library as lib
from actions import listening
from sound import live
from window import look
from kits import pad_kit
from sound import preview
from window import quiet
from kits import slot
from tr8s import songs
from kits import sounds
from tr8s import t8k
from window import waves
from window import widgets

with open(os.path.join(HERE, 'package.json'), encoding='utf-8') as f:
    assert json.load(f)['version'] == config.VERSION  # the packaged app shows the first, the window the second

# USB protocol encoding (Roland SysEx), checked against addresses from Roland's own TR-8S config
from tr8s import tr8s_usb as usb  # noqa: E402
assert usb.enc7(624, 2) == [4, 112] and usb.dec7([4, 112]) == 624 and usb.nibbles([0, 2, 7, 0]) == 0x270
assert usb.offset(usb.offset(usb.TONE_CATEGORY[0], usb.BLOCK, 685), [0]) == [0x35, 45, 0, 0x10]  # US 62 category
assert usb.offset(usb.offset(usb.KIT_TONE[0], usb.BLOCK, 6), [0x01, 0x00], 10) == [0x10, 6, 26, 0]  # kit 7, RC
assert usb.offset(usb.UTILITY, [usb.COMMAND['deleteTone']]) == [0x50, 0, 0, 0x24]
blob = os.urandom(1312)
assert usb.unpack7(usb.pack7(list(blob))) == blob and usb.pack7([0x80, 1, 0xff]) == [0b101, 0, 1, 0x7f]
# filters: slope sets the steepness; linear phase keeps the same magnitude with no delay (zero phase)
imp = np.zeros((4096, 1), 'float32')
imp[2048] = 1
spec = lambda x: np.abs(np.fft.rfft(x[:, 0]))
f = np.fft.rfftfreq(4096, 1 / dsp.RATE)
at = lambda x, hz: spec(x)[np.argmin(abs(f - hz))]
low = {sl: at(dsp.filt(imp, 'highpass', 1000, sl), 250) for sl in dsp.SLOPES}  # two octaves below the cutoff
assert all(low[a] > low[b] for a, b in zip(dsp.SLOPES, dsp.SLOPES[1:]))  # steeper slope, less left
assert abs(20 * np.log10(low[24]) + 48) < 2  # 24 dB/oct: about -48 dB two octaves down
lin = dsp.filt(imp, 'highpass', 1000, 24, linear=True)
assert abs(at(lin, 250) - low[24]) < 1e-3 and np.argmax(abs(lin[:, 0])) == 2048  # same magnitude, peak not delayed
# a TR-8S copy sent before slopes existed (24 dB/oct, not linear) still matches a pad with those settings
old = slot.Slot()
old.set('x', imp)
assert slot.PARAM_DEFAULTS.items() <= old.params().items()

# clip guard: a pad pushed over 0 dB is turned down as a whole (same shape), never clipped
hot = slot.Slot()
hot.set('hot', (0.9 * np.sin(np.linspace(0, 40 * np.pi, 4410))).astype('float32')[:, None])
hot.gain = 6.0
x = hot.render()[0][:, 0].astype(float)
assert abs(x).max() <= 32768 and np.corrcoef(x, hot.audio[:, 0])[0, 1] > 0.9999  # a sine, not a squared-off one
assert dsp.guard(np.array([[0.5], [-1.0]])).max() == 0.5  # at or below 0 dB: untouched (bit-identical re-use)

# the kit data sent over USB is the .t8k KIT data with the pad tone ids, colors and name filled in
body = t8k.kit_body('usb kit', [624, 635] + [27] * 9, [9] * 11, bytes(1312))
assert len(body) == 1312 and body[:7] == b'USB KIT' and body[0x184:0x186] == (624).to_bytes(2, 'little')
# a user sample on a pad that was a built-in sound's gets the TR-8S's sample settings (else it is silent);
# built-in pads and pads that already held a sample (with the user's own settings) keep theirs
pad = lambda k, i: k[0x184 + i * 0x34 + 2:0x184 + (i + 1) * 0x34]
assert pad(body, 0) == pad(body, 1) == t8k.SAMPLE_PAD and pad(body, 2) == bytes(50)
mine = bytearray(body)
mine[0x184 + 2] = 0x42  # the user's own setting on a sample pad
assert pad(t8k.kit_body('x', [700] + [27] * 10, [9] * 11, bytes(mine)), 0)[0] == 0x42
broken = bytearray(mine)
broken[0x184 + 4] = 0xff  # a user sample on built-in settings (sent before this fix): repaired
assert pad(t8k.kit_body('x', [700] + [27] * 10, [9] * 11, bytes(broken)), 0) == t8k.SAMPLE_PAD
msg = usb.TR8S.__new__(usb.TR8S)
msg.dev = 0x10
assert msg._sysex(usb.DT1, [0x50, 0, 0, 0x13], [0]) == [0xF0, 0x41, 0x10, 0, 0, 0, 0x45, 0x12, 0x50, 0, 0, 0x13, 0,
                                                        usb.checksum([0x50, 0, 0, 0x13, 0]), 0xF7]
for name in ('Techno', ''):  # a sample a kit uses is never deleted, also when that kit has no name
    try:
        msg.delete_tone(624, [dict(id=0, name=name, tones=[624] + [27] * 10)])  # msg has no port: sending would fail
        raise AssertionError('deleted a sample a kit uses')
    except usb.TR8SError as ex:
        assert 'US 1 is used by' in str(ex)

quiet.hide()
tmp = tempfile.mkdtemp()
if len(sys.argv) > 1:
    src = sys.argv[1]
else:
    src = os.path.join(tmp, 'made up.t8k')
    noise = np.random.default_rng(1).integers(-9000, 9000, (5000, 1), dtype='<i2')
    noise[-1] = 0  # ends on the zero line, like the TR-8S's own samples: must pass through bit for bit
    t8k.write(src, 'made up', [(f'smp{i}', noise, 44100) for i in range(11)], kit=bytes(1312))
name, slots, meta = t8k.read(src)
out = os.path.join(tmp, os.path.basename(src))
t8k.write(out, name, slots, **meta)
assert open(out, 'rb').read() == open(src, 'rb').read(), 't8k mismatch'
txt = os.path.splitext(src)[0] + '.txt'
if os.path.exists(txt):
    assert open(out[:-4] + '.txt', 'rb').read() == open(txt, 'rb').read(), 'txt mismatch'

rng = np.random.default_rng(0)
mono, stereo = rng.integers(-32768, 32767, (1000, 1), dtype='<i2'), rng.integers(-32768, 32767, (300000, 2), dtype='<i2')
new = [('kick', mono, 44100), ('snare', stereo, 22050), ('rom', 0x10, None)] + [(f's{i}', mono, 44100) for i in range(8)]
colors = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
t8k.write(os.path.join(tmp, 'new.t8k'), 'my kit', new, kit=meta['kit'], colors=colors)
try:  # no kit parameters ship with the app: a kit file needs an opened kit's or the TR-8S's
    t8k.write(os.path.join(tmp, 'x.t8k'), 'x', new)
    raise AssertionError('kit file written without kit parameters')
except ValueError:
    pass
n2, s2, m2 = t8k.read(os.path.join(tmp, 'new.t8k'))
assert m2['colors'] == colors and meta['colors'] == t8k.DEFAULT_COLORS
assert n2 == 'MY KIT' and s2[0][0] == 'KICK' and s2[2][1] == 0x10 and s2[1][2] == 22050
assert all(np.array_equal(a[1], b[1]) for a, b in zip(new, s2))

# an untouched kit sample exports bit-identical (needed for the TR-8S to recognise it as the same sample)
s = slot.Slot()
s.set('orig', slots[1][1].astype('float32') / 32768)
assert np.array_equal(s.render()[0], slots[1][1])

# pad rendering: everything non-destructive, applied on export
ones = np.full((44100, 2), 0.5, 'float32')
s = slot.Slot()
s.set('pad', ones)
s.start, s.end, s.fade_in, s.fade_out = 100, 22150, 10, 10
x, rate = s.render()
assert rate == 44100 and x.shape == (22050, 2) and x[0, 0] == 0 and x[-1, 0] == 0 and x[441, 0] > 16000
assert np.array_equal(s.audio, ones)  # source untouched

# Fit: exactly one 128 KB block for the pad's current Mono / 22k settings, ending on the zero line
loud = np.sin(np.arange(44100 * 5) * 2 * np.pi * 110 / 44100).astype('float32')[:, None].repeat(2, 1) * 0.9
s.set('long', loud)
s.fit = True
for mono, lo, seconds in ((False, False, 0.743), (True, False, 1.486), (True, True, 2.972)):
    s.mono, s.lo = mono, lo
    x, rate = s.render()
    assert lib.cost(x.size * 2) == 131072 and x.size * 2 == s.nbytes(), (mono, lo, x.shape, s.nbytes())
    assert abs(s.length() / 44100 - seconds) < 0.001 and np.all(x[-1] == 0) and abs(int(x[-200, 0])) > 0
s.fit = s.mono = s.lo = False
assert s.nbytes() == 44100 * 5 * 4  # Fit off: the whole sound

# de-click: markers that cut into a loud sound still start and end exactly on the axis (S-curve, 3 ms)
s.start, s.end = 1000, 50000
x, _ = s.render()
assert np.all(x[0] == 0) and np.all(x[-1] == 0) and np.abs(x[300]).max() > 20000  # only the first ~3 ms touched
s.set('own end', loud[:-37])  # untouched, but the sound's own last frame is far off the axis: de-clicked too
x, _ = s.render()
assert np.all(x[-1] == 0) and abs(int(loud[-38, 0] * 32768)) > 1000
f = dsp.fade(np.ones((441, 1), 'float32'), 10, False)[:, 0]
assert f[0] == 0 and abs(f[-1] - 1) < 1e-6 and f[1] < 0.001 and abs(f[220] - 0.5) < 0.01  # S-curve, not a line
sine = np.sin(np.arange(44100) * 2 * np.pi * 5000 / 44100).astype('float32')[:, None] * 0.9
s.set('sine', sine)
s.lpf = 200.0
assert np.abs(s.render()[0][4410:]).max() < 400
s.lpf, s.hpf = slot.LPF_OFF, 200.0
assert np.abs(s.render()[0][4410:]).max() > 25000
s.hpf, s.gain = slot.HPF_OFF, -math.inf
assert not s.render()[0].any()
s.gain, s.norm = 0.0, True
s.audio = sine * 0.25
assert abs(int(np.abs(s.render()[0]).max()) - 32767) <= 1
s.gain = 6.0  # +6 dB on a normalized sample clips, never wraps
assert np.abs(s.render()[0]).max() == 32767
assert abs(waves.pos_to_db(waves.db_to_pos(0.0))) < 1e-9 and waves.pos_to_db(0) == -math.inf and waves.pos_to_db(1) == 6.0
assert dsp.loud_range(np.pad(ones, ((100, 100), (0, 0)))) == (100, 44200)
assert len(dsp.resample(np.zeros((48000, 1), 'float32'), 48000)) == 44100
assert waves.fmt_time(0) == 'Off' and waves.fmt_time(1500) == '1.50 s' and waves.fmt_hz(20000, slot.LPF_OFF) == 'Off'

# fit-to-RAM: Cut only touches pads that have it on; then only the largest pads get downsampled (user says yes)
messagebox.askyesno = lambda *a, **k: True
messagebox.showinfo = lambda *a, **k: None
config.SETTINGS, config.MEMORY = os.path.join(tmp, 'settings.json'), os.path.join(tmp, 'live.json')  # never the user's
config.UPLOADS = os.path.join(tmp, 'uploads.json')
config.LIBRARY = os.path.join(tmp, 'library_index.jsonl')
config.SENT = os.path.join(tmp, 'sent.json')
config.SONGS_STATE, config.FACTORY = os.path.join(tmp, 'songs.json'), os.path.join(tmp, 'factory.json')
config.SONGS_DIR = os.path.join(tmp, 'songs')
config.SETTINGS, real_settings = os.path.join(tmp, 'support', config.APP, 'settings.json'), config.SETTINGS
os.makedirs(os.path.join(tmp, 'support', config.OLD_APP))
for text in ('old', 'changed later'):  # the old app's settings are taken over once, and left where they are
    with open(os.path.join(tmp, 'support', config.OLD_APP, 'settings.json'), 'w') as f:
        f.write(text)
    config.take_over_settings()
    with open(config.SETTINGS) as f:
        assert f.read() == 'old'
config.SETTINGS = real_settings
config.KITS_DIR, config.KIT_SAMPLES = os.path.join(tmp, 'kits'), os.path.join(tmp, 'kits', 'Kit samples')
config.KIT_PARAMS = os.path.join(tmp, 'kit_params.bin')  # as if copied from a TR-8S
open(config.KIT_PARAMS, 'wb').write(meta['kit'])
preview.play = lambda *a: None
root = app.TkinterDnD.Tk()
root.withdraw()
ui = app.App(root)


def device_state(free_s, n_tones=0, user_kits=0):
    """A TR-8S state shaped like tr8s_usb.TR8S.read_all() returns it."""
    return dict(version=('3.00', '0CB8'), storage=dict(free_bytes=int(free_s * 88200), longest_free=0),
                tones=[dict(id=624 + i, name='x', size=10, channels=1) for i in range(n_tones)],
                kits=[dict(id=k, name=f'K{k}', tones=[624] + [27] * 10 if k < user_kits else [27] * 11)
                      for k in range(128)])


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

# sample types from file and folder names
for path, want in [('Pack/Kicks/Big 01.wav', 'Kick'), ('x/BD_909.wav', 'Kick'), ('x/Open Hat 3.wav', 'Open hat'),
                   ('x/Hats/OH_02.wav', 'Open hat'), ('Hats/hat_closed.wav', 'Closed hat'), ('x/Hi-Hat 1.aif', 'Closed hat'),
                   ('Drums/Snare/Tight.wav', 'Snare'), ('x/Clap_808.wav', 'Clap'), ('x/Ride 2.wav', 'Ride'),
                   ('Stabs/Dub Chord C.wav', 'Stab'), ('x/Shaker.flac', 'Perc'), ('x/something.wav', 'Other'),
                   ('Kicks/Kick snare layer.wav', 'Kick'),
                   # packs named after a drum or a machine, codes and run-together abbreviations
                   ('TOM From Mars/WAV/02. Kits/01. Kit/Maracas 808 TOM 07.wav', 'Perc'), ('x/OH Eighties Stab 01.wav', 'Open hat'),
                   ('Drumtrax From Mars/WAV/Snare Drumtrax C 09.wav', 'Snare'), ('x/Cowb_707_Short.wav', 'Perc'),
                   ('Racks/EFM-KCs01.wav', 'Kick'), ('Racks/EP12-XTl09.wav', 'Tom'), ('SBSnrs/lowrider/lridnr29.wav', 'Snare'),
                   ('x/dmd2_mdstysnr11.wav', 'Snare'), ('Hats/Open/01.wav', 'Open hat'), ('One Hits/zz 1.wav', 'Other'),
                   ('Synths/custom bottom.wav', 'Synth')]:
    assert sounds.categorize(path) == want, (path, lib.categorize(path))

# a pack without kits: its folder is in the list, so that it can be taken off; samples go onto the pads by dropping them
pack = os.path.join(tmp, 'My Pack')
for rel in ['Kicks/k1.wav', 'Kicks/k2.wav', 'Hats/Closed/ch1.wav', 'Hats/Open/oh1.wav', 'Stabs/stab1.wav', 'notes.txt']:
    os.makedirs(os.path.dirname(os.path.join(pack, rel)), exist_ok=True)
    if rel.endswith('.wav'):
        sf.write(os.path.join(pack, rel), rng.uniform(-0.1, 0.1, (4410, 1)), 44100)
    else:
        open(os.path.join(pack, rel), 'w').close()
browser.Browser.WAIT = True  # read the folders before going on
ui.browser.add_roots([pack, pack, os.path.join(pack, 'Kicks', 'k1.wav')])
assert ui.browser.roots == [pack]
types = Counter(it.type for it in ui.browser.lib.items)
assert types == {'Kick': 2, 'Closed hat': 1, 'Open hat': 1, 'Stab': 1}, types
assert [ui.browser.tree.item(i, 'text') for i in ui.browser.tree.get_children()] == ['My Pack  (no kits)']
ui.assign([os.path.join(pack, 'Kicks', 'k1.wav'), os.path.join(pack, 'Kicks', 'k2.wav')], 3)
assert ui.slots[3].name == 'k1' and ui.slots[4].name == 'k2' and ui.slots[3].type == 'Kick'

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
errors = []
messagebox.showerror = lambda *a, **k: errors.append(a) or 'ok'
ui.mem.state = device_state(500, 395)  # 395 + 11 pads > 400 samples
assert ui.build(ui.on_pads()) is None and '400 samples' in errors[-1][1]
ui.mem.state = device_state(500, 0, 128)  # all 128 kits already hold user samples
assert ui.build(ui.on_pads()) is None and '128 kits' in errors[-1][1]
ui.mem.state = None

# SD export from real source files living in the SAMPLE folder itself (worst case):
# originals untouched, kit audio == exported WAVs, files flat in EXPORT\KIT and SAMPLE
errors = []
messagebox.showerror = lambda *a, **k: errors.append(a) or 'ok'
tr = os.path.join(tmp, 'card', 'ROLAND', 'TR-8S')  # real card layout
kd, sd = os.path.join(tr, 'EXPORT', 'KIT'), os.path.join(tr, 'SAMPLE')
os.makedirs(sd)  # EXPORT\KIT is created by the export
srcs = []
for i in range(11):
    p = os.path.join(sd, f'src{i}.wav')
    sf.write(p, rng.uniform(-0.5, 0.5, (4410 * (i + 1), 2)), 48000, subtype='PCM_24')
    srcs.append(p)
digest = lambda: [hashlib.sha256(open(p, 'rb').read()).hexdigest() for p in srcs]
before = digest()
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
assert digest() == before, 'original samples were modified'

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

# empty pads play the factory built-in sound: no user sample, no memory, nothing counted
ui.slots[2].clear()
ui.slots[9].clear()
name, out_slots = ui.build(ui.on_pads())
assert out_slots[2] == ('909 Low Tom', 33, None) and out_slots[9] == ('909 Crash Cymbal', 40, None)
assert len(ui.on_pads().entries()) == 9
t8k.write(os.path.join(tmp, 'rom.t8k'), name, out_slots, kit=meta['kit'])
_, rs, _ = t8k.read(os.path.join(tmp, 'rom.t8k'))
assert rs[2][1] == 33 and rs[2][0] == '909 LOW TOM' and sum(1 for x in rs if x[2]) == 9  # 9 user samples in the file
# re-using a previous export as a source, then re-exporting under the same names -> refused, file intact
prev = os.path.join(sd, outs[0])
prev_hash = hashlib.sha256(open(prev, 'rb').read()).hexdigest()
ui.assign([prev], 0)
ui.slots[0].name = 'src0'
ui.export_sd(ui.on_pads())
assert errors and 'original' in errors[-1][1] and digest() == before
assert hashlib.sha256(open(prev, 'rb').read()).hexdigest() == prev_hash

# the same original under a name that differs only in case: one file on a Mac or Windows disk, so also refused
if os.path.exists(prev.upper()):
    errors.clear()
    ui.assign([os.path.join(sd, os.path.basename(prev).upper())], 0)
    ui.slots[0].name = 'src0'
    ui.export_sd(ui.on_pads())
    assert errors and 'original' in errors[-1][1]
    assert hashlib.sha256(open(prev, 'rb').read()).hexdigest() == prev_hash

# macOS metadata files next to the samples are not audio
assert dsp.is_audio('/x/Kick.WAV') and not dsp.is_audio('/x/._Kick.wav') and not dsp.is_audio('/x/notes.txt')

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


class FakeDevice:
    """Only what choosing a base kit needs: anything that writes would be an AttributeError."""
    is_playing, close = (lambda self: False), (lambda self: None)
    read_all = lambda self, progress: device_state(500)
    get_data = lambda self, kind, k: bytes([k]) * t8k.KIT_SIZE


real_device, real_pick = usb.TR8S, device.pick_kit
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


usb.TR8S = SlowDevice
assert device.on_device(ui, root, slow_work, 'Sending') and not ui.progress and not root.grab_current()
assert not [w for w in root.winfo_children() if isinstance(w, device.tk.Toplevel)]
usb.TR8S = real_device
ui.mem.state = None
if own_kit:
    ui.meta['kit'] = own_kit
open(config.KIT_PARAMS, 'wb').write(meta['kit'])

ui.forget_picked()

# project round-trip: every parameter and the source audio come back exactly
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
k2 = os.path.join(pack, 'Kicks', 'k2.wav')
# a pad that plays a sample which is only on the TR-8S (in copied songs): USB only, no new memory
ui.slots[9].name, ui.slots[9].rom = 'K1', 650
ui.refresh()
assert 'USB' in ui.pads[9]['texts'][1]
errors = []
messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
assert ui.build(ui.on_pads()) is None and 'over USB' in errors[-1]  # a kit file cannot point at TR-8S samples
messagebox.showerror = lambda *a, **k: None
ui.slots[9].clear()
ui.browser.rescan()
ui.mem.state = None

# ---- library index, kit folders, Shuffle, Back ----
def wav(*path, seconds=0.05, level=0.1):
    p = os.path.join(tmp, *path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    sf.write(p, rng.uniform(-level, level, (int(44100 * seconds), 1)), 44100)
    return p


KIT = ['BD A', 'BD B', 'SD A', 'Clap A', 'Rim A', 'CH A', 'OH A', 'Tom Hi A', 'Tom Lo A', 'Tom Mid A', 'Crash A', 'Ride A',
       'Cowbell A']
drums = os.path.join(tmp, 'Drums')
one_kit = [wav('Drums', 'Box From Mars', 'WAV', 'Kits', '01. Dirt Kit', f'{n}.wav') for n in KIT]
for n in KIT:  # the same kit again for a sampler, as another file format
    a, rate = sf.read(os.path.join(os.path.dirname(one_kit[0]), f'{n}.wav'))
    p = os.path.join(drums, 'Box From Mars', 'Maschine', 'Dirt Kit Samples', f'{n}.wav')
    os.makedirs(os.path.dirname(p), exist_ok=True)
    sf.write(p, a, rate, subtype='PCM_24')
for n in range(6):
    wav('Drums', 'Box From Mars', 'WAV', 'Hits', f'BD Hard {n}.wav')
wav('Drums', 'Box From Mars', 'WAV', 'Loops', 'BD Loop.wav')
hard = [wav('Drums', 'Box From Mars', 'WAV', 'Kits', '02. Hard Kit', f'{n}.wav') for n in
        ['BD 1', 'BD 2', 'BD 3', 'BD 4', 'BD Loop', 'SD 1', 'CH 1']]
b = ui.browser
b.roots = [drums]
b.rescan()
assert len(b.lib.items) == 2 * len(KIT) + 7 + len(hard)
dirt, hard_kit = b.lib.kits  # the plain one of the two that are the same; loops are left out
assert (dirt.name, dirt.pack, dirt.files) == ('Dirt Kit', 'Box From Mars', sorted(one_kit)) and hard_kit.name == 'Hard Kit'
assert len(hard_kit.files) == 6


def shown():
    """The names of the kits in the list."""
    return [k.name for k in b.lib.kits if b.tree.exists(b.KIT + k.path)]


def is_open(iid):
    return bool(b.tree.item(iid, 'open'))


# search: every word, in names and folders; the folders are all open then, and afterwards as they were
top, kits_in = f'd:{drums}|', f'd:{drums}|{os.path.join("Box From Mars", "WAV", "Kits")}'
assert is_open(top) and is_open(kits_in) and shown() == ['Dirt Kit', 'Hard Kit']  # what is alone in its folder is open
b.tree.item(kits_in, open=False)
b.q.set('mars hard')
b.fill()
assert shown() == ['Hard Kit'] and is_open(kits_in)
b.q.set('no such kit')
b.fill()
assert shown() == [] and b.tree.item('d:none', 'text') == 'No matching kits'
b.q.set('')
b.fill()
assert shown() == ['Dirt Kit', 'Hard Kit'] and not is_open(kits_in)
closer = next(w for w in b.winfo_children() if isinstance(w, widgets.LabelButton))
b.tree.item(kits_in, open=True)
b.tree.item(kits_in, open=False)
b.tree.item(top, open=False)
closer.invoke()  # back to how the list starts
assert is_open(top) and is_open(kits_in)

# a folder with a kit in almost every folder: all of them are kits, also those of congas only
curated = os.path.join(tmp, 'Curated')
for k_ in ('A', 'B', 'C'):
    for n in ('BD', 'SD', 'CH', 'OH', 'Rim'):
        wav('Curated', k_, f'{n} {k_}.wav')
wav('Curated', 'Congas', 'Conga 1.wav')
own_index = lib.Index(os.path.join(tmp, 'curated.jsonl'))
own_index.update([curated])
assert [k.name for k in own_index.library([curated]).kits] == ['A', 'B', 'C', 'Congas']

# tags and favourites: in a file in the kit folder, so another computer has them too
chips = lambda: [it['text'] for it in b.chips.items]
marks_file = lambda kit: os.path.join(kit.path, kit_marks.FILE)
select = lambda *kits: (b.tree.selection_set([b.KIT + k.path for k in kits]), b.show_marks())
select()
assert b.bar.dead == {'favourite', 'hide', 'tags'}
assert chips() == ['All 2', '★ 0'] and b.hide_box.cget('text') == 'Hide hidden (0)'  # no tags but the user's own
select(dirt, hard_kit)
b.toggle_tag('Clean')
select(dirt)
b.toggle_favourite()
assert b.bar.lit == {'favourite'} and not b.bar.dead
assert json.load(open(marks_file(dirt))) == dict(tags=['Clean'], favourite=True)
assert b.tree.item(b.KIT + dirt.path, 'text') == f'★ Dirt Kit  ({len(KIT)})  ·  Clean'
browser.ask_text = lambda *a: '  Lo  Fi '
b.new_tag()
browser.ask_text = lambda *a: 'lo fi'  # the same one
b.new_tag()
browser.ask_text = lambda *a: None
b.new_tag()
assert chips() == ['All 2', '★ 1', 'Clean 2', 'Lo Fi 1']
b.rescan()  # read back from the folders
assert b.lib.kits[0].marks == (('Clean', 'Lo Fi'), True, False) and b.lib.kits[1].marks == (('Clean',), False, False)
b.pick('Clean')
assert shown() == ['Dirt Kit', 'Hard Kit'] and b.chips.lit == {'Clean'}
b.pick(browser.STAR)  # favourites with one of the tags
assert shown() == ['Dirt Kit'] and b.chips.lit == {'Clean', '★'}
b.pick('Clean')
b.pick(browser.STAR)
b.pick('Lo Fi')
assert shown() == ['Dirt Kit']
b.pick('Clean')  # either tag
assert shown() == ['Dirt Kit', 'Hard Kit']
b.pick('Clean')
select(dirt)
b.toggle_tag('Lo Fi')  # the last kit with it: it leaves the list, and the tag is gone
assert shown() == [] and not b.tags
b.pick(None)
assert shown() == ['Dirt Kit', 'Hard Kit'] and b.chips.lit == {'None'}
with open(marks_file(hard_kit), 'w') as f:
    json.dump(dict(tags=['Clean', 3], note='mine'), f)
b.rescan()
select(hard_kit)
b.toggle_tag('Clean')
assert json.load(open(marks_file(hard_kit))) == dict(note='mine')  # what else is in it stays
select(dirt)
b.toggle_tag('Clean')
b.toggle_favourite()
assert not os.path.exists(marks_file(dirt))
with open(marks_file(hard_kit), 'w') as f:
    f.write('not json')
errors = []
messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
select(hard_kit)
b.toggle_favourite()  # never written over
assert 'Hard Kit' in errors[-1] and open(marks_file(hard_kit)).read() == 'not json' and not b.lib.kits[1].marks.favourite
os.remove(marks_file(hard_kit))
select()


def check_hiding():
    # a hidden kit leaves the list, and the next one is selected without being put on the pads
    loaded, load = [], b.load
    b.load = lambda: loaded.append(1)
    b.shown = (b.KIT + dirt.path,)  # so this is not a click, which would load it
    select(dirt)
    check_list_keys()
    assert shown() == ['Hard Kit'] and b.tree.selection() == (b.KIT + hard_kit.path,)
    assert json.load(open(marks_file(dirt))) == dict(hidden=True)  # no longer a favourite
    assert chips() == ['All 1', '★ 0'] and b.hide_box.cget('text') == 'Hide hidden (1)'
    b.toggle_hidden()  # the last one: the folder says so, also when the list is filled again
    said = [b.tree.item(i, 'text') for i in b.tree.get_children()]
    b.fill()
    assert shown() == [] and said == [b.tree.item(i, 'text') for i in b.tree.get_children()] and 'all hidden' in said[0]
    check_hidden_found()
    check_unhiding()
    end = time.time() + 0.2
    while time.time() < end:
        root.update()
    assert not loaded
    b.load = load


def check_list_keys():
    # F and H for the selected kit
    b.toggle_favourite()
    quiet.press(b.tree, '<Command-Key-h>' if config.MAC else '<Control-Key-h>')  # \u2318H is not for the kit
    quiet.press(b.tree, '<Key-f>')
    assert not b.lib.kits[0].marks.favourite
    quiet.press(b.tree, '<Key-F>')
    assert b.lib.kits[0].marks.favourite and not b.lib.kits[0].marks.hidden
    quiet.press(b.tree, '<Key-h>')


def check_hidden_found():
    # Search says that hidden kits match, and does not list them
    for words, note in (('kit', '2 hidden kits also match'), ('dirt', '1 hidden kit also matches')):
        b.q.set(words)
        b.fill()
        assert shown() == [] and b.tree.item(browser.ALSO, 'text') == note
    b.q.set('')
    b.fill()


def grey():
    return [row for row in b.kit_rows() if 'hidden' in b.tree.item(row, 'tags')]


def check_unhiding():
    # with the box off the hidden kits are in the list, in grey; H brings one back, also for a new list
    b.hide_box.invoke()
    assert len(grey()) == 2 and shown() == ['Dirt Kit', 'Hard Kit'] and chips()[0] == 'All 2'
    select(dirt)
    hide_text = lambda: next(it['text'] for it in b.bar.items if it['key'] == 'hide')
    assert hide_text() == 'Unhide'
    quiet.press(b.tree, '<Key-h>')
    assert hide_text() == 'Hide' and len(grey()) == 1 and not os.path.exists(marks_file(dirt))
    assert b.selected() == [b.lib.kits[0]]  # it stays where it is
    check_hiding_both()
    select(hard_kit)
    check_starring()


def check_hiding_both():
    select(dirt, hard_kit)  # one of them is hidden: hide both
    b.toggle_hidden()
    assert len(grey()) == 2 and shown() == ['Dirt Kit', 'Hard Kit']
    select(dirt)
    b.toggle_hidden()
    b.hide_box.invoke()
    assert shown() == ['Dirt Kit'] and not grey()
    b.hide_box.invoke()


def check_starring():
    # marking a hidden kit as a favourite brings it back too
    b.toggle_favourite()
    b.pick(browser.STAR)
    assert shown() == ['Hard Kit'] and json.load(open(marks_file(hard_kit))) == dict(favourite=True)
    select(hard_kit)
    b.toggle_favourite()
    b.pick(None)
    b.hide_box.invoke()
    assert shown() == ['Dirt Kit', 'Hard Kit'] and b.bar.items[1]['text'] == 'Hide'
    select()


check_hiding()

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


def check_long_names():
    # the number at the end stays: on the TR-8S, and in a narrow list
    names = keep.Names('ABLE', 'Golden Era Hip-Hop')
    assert [names.pad(f'Kick Boomer Era {n}') for n in ('09', '10')] == ['ABLE KICK BOO 09', 'ABLE KICK BOO 10']
    assert t8k.short_name('Kick Golden Era 09') == 'Kick Golden E 09' and t8k.short_name('Tom 1') == 'Tom 1'
    assert t8k.short_name('Hihat Closed Golden') == 'Hihat Closed Gol'
    font = look.F['base']
    a, b = (widgets.cut_middle(f'Snare Golden Era {n}', font.measure('Snare Golden'), font) for n in ('07', '08'))
    assert a != b and a.endswith('07') and '…' in a and font.measure(a) <= font.measure('Snare Golden')


check_long_names()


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


check_samples_list()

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
# no kit: the folder the pad's own sample is in
ui.slots[0].set('BD 1', dsp.load_audio(three[0]), src=three[0])
ui.shuffle(0)
assert ui.slots[0].name == 'BD 2'
ui.shuffle(8)  # an empty pad with nothing beside it: nothing to offer
assert ui.slots[8].audio is None and not ui.has_spare(8)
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

# the index: unchanged files are not opened again, changes are seen, a missing drive keeps its list and its folder
probed, probe = [], lib._probe
lib._probe = lambda p: probed.append(p) or probe(p)
again = lib.Index(config.LIBRARY)
again.load()
again.update([drums])
lines = open(config.LIBRARY).read().splitlines()  # an index of version 1: the same, with a fingerprint of each file
with open(config.LIBRARY, 'w') as f:
    f.write(json.dumps(dict(json.loads(lines[0]), version=1)) + '\n')
    for line in map(json.loads, lines[1:]):
        f.write(json.dumps([*line[:2], [[*x[:4], 'mark', x[4]] for x in line[2]]]) + '\n')
older = lib.Index(config.LIBRARY)
older.load()
assert older.folders == again.folders
assert not probed and len(again.library([drums]).items) == len(b.lib.items)
extra = wav('Drums', 'Box From Mars', 'WAV', 'Hits', 'SD New.wav')
os.remove(os.path.join(drums, 'Box From Mars', 'WAV', 'Hits', 'BD Hard 5.wav'))
b.rescan()
assert probed == [extra] and any(it.path == extra for it in b.lib.items) and not any('Hard 5' in it.path for it in b.lib.items)
n = len(b.lib.items)
assert '(not connected)' not in b.tree.item(top, 'text')
os.rename(drums, drums + ' away')
b.rescan()
assert len(b.lib.items) == n and b.roots == [drums]
assert '(not connected)' in b.tree.item(top, 'text') and shown() == ['Dirt Kit', 'Hard Kit']
errors.clear()
messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
names = [s.name for s in ui.slots]
ui.load_kit(b.lib.kits[0])
assert 'drive' in errors[-1] and [s.name for s in ui.slots] == names  # nothing lost
os.rename(drums + ' away', drums)
with open(config.LIBRARY, 'w') as f:
    f.write('{"version": 1, "rules": 1}\n[broken')
again = lib.Index(config.LIBRARY)
again.load()  # a damaged index is read again from the folders
again.update([drums])
assert len(again.library([drums]).items) == n
lib._probe = probe
# in the background: the window keeps working, and the newest scan wins
browser.Browser.WAIT = False
b.roots = [pack]
b.rescan()
b.roots = [drums]
b.rescan()
end = time.time() + 20
while (b.reading.cget('text') or not b.lib.items) and time.time() < end:
    root.update()
    time.sleep(0.01)
assert all(it.path.startswith(drums) for it in b.lib.items) and not b.reading.cget('text')
browser.Browser.WAIT = True
b.roots = [pack]
b.rescan()
for s in ui.slots:
    s.clear()
ui.refresh()

# pads and toolbars are drawn on canvases: real clicks on their drawn buttons must reach the right action
root.deiconify()  # drawn only once the window has a real size
root.update()
for p_ in ui.pads:
    p_['drawn'] = None
ui.refresh()
root.update()


def click(cv, tag):
    x0, y0, x1, y1 = cv.bbox(cv.find_withtag(tag)[0])
    cv.event_generate('<Motion>', x=(x0 + x1) // 2, y=(y0 + y1) // 2)
    cv.event_generate('<Button-1>', x=(x0 + x1) // 2, y=(y0 + y1) // 2)
    root.update()


ui.slots[0].set('Click', np.full((441, 1), 0.1, 'float32'))
ui.refresh()
root.update()
click(ui.pads[0]['cv'], 'b:fit')
assert ui.slots[0].fit
click(ui.pads[0]['cv'], 'b:clear')
assert ui.slots[0].audio is None
ui.size_menu.invoke(look.ZOOMS.index(1.2))  # the Size dropdown
assert ui.zoom == 1.2 and any(it['text'] == 'Size 120% ▾' for it in ui.bar.items)
ui.set_zoom(1.0)
root.withdraw()

# patterns: hits land on their steps, a pad's next hit and a closed hat cut a sound, tails carry over the loop point
from sound import groove  # noqa: E402
step = 44100 * 60 / 120 / 4
hat = groove.Pattern('t', 120, 0.5, OH='X... .... .... ....', CH='..X. .... .... ....', BD='.... .... .... .X..')
long = np.full((60000, 2), 0.5, 'float32')
first, loop = groove.render(hat, dict(OH=long))
assert len(loop) == round(step * 32) and first[0, 0] == 0.25 and first[round(step * 2) - 1, 0] == 0  # cut by CH
assert not first[round(step * 2):round(step * 16)].any()
first, loop = groove.render(hat, dict(BD=long))
at = round(13.5 * step)  # step 13 is swung half a 16th late
assert not first[:at].any() and first[at, 0] == 0.25
assert loop[0, 0] == 0.25 and first[0, 0] == 0  # the last kick still rings over the loop's start, not the first time
assert abs(groove.render(groove.PATTERNS[0], {p: np.ones((9000, 2), 'float32') for p in t8k.SLOTS})[1]).max() <= 1
assert [p.name for p in groove.PATTERNS] == ['Techno', 'House', 'DnB', 'Garage', 'Boom Bap', 'Reggae', 'Electro', 'Reggaeton',
                                             'Ambient']


def left_out(pattern):
    """The pads this pattern does not let hear well: with no hit at normal level that has at most two others on it."""
    steps = {pad: dict(pattern.hits(pad)) for pad in t8k.SLOTS}
    return [pad for pad, hits in steps.items() if not any(
        level >= groove.LEVELS['x'] and sum(i in other for other in steps.values()) <= 3 for i, level in hits.items())]


assert not {p.name: left_out(p) for p in groove.PATTERNS if left_out(p)}

# the player: seamless repeats, a new loop fades in at the same place in the bar, and stopping ends on silence
pl = groove.Player()
ramp = np.repeat(np.arange(1000, dtype='float32')[:, None], 2, axis=1)
pl.set(ramp, ramp + 1000)
out = np.zeros((300, 2), 'float32')
got = []
for _ in range(8):
    assert pl.fill(out)
    got.append(out[:, 0].copy())
got = np.concatenate(got)
assert np.array_equal(got[:1000], np.arange(1000)) and np.array_equal(got[1000:2000], np.arange(1000, 2000))
assert np.array_equal(got[2000:2400], np.arange(1000, 1400))
half = np.full((500, 2), 7, 'float32')  # twice the tempo
pl.set(half, half)
pl.fill(out)
assert out[0, 0] == 1400 and out[-1, 0] == 7 and pl.pos == 1200 + 300  # 2400 of 1000 -> 1200 of 500: same place
pl.stopping = True
assert not pl.fill(out) and out[0, 0] == 7 and out[-1, 0] == 0

# in the window: starts, follows pad changes without processing the other pads again, stops
ui.groove.start = lambda: setattr(ui.groove, 'stream', True)
ui.groove.stop = lambda: setattr(ui.groove, 'stream', None)
for s_ in ui.slots:
    s_.clear()
popups = []
messagebox.showinfo = lambda *a, **k: popups.append(a[1]) or 'ok'
ui.play_pattern(1)
assert popups and not ui.groove.playing  # nothing to play yet
messagebox.showinfo = lambda *a, **k: None
ui.slots[0].set('bd', np.full((4410, 1), 0.5, 'float32'))
ui.slots[1].set('sd', np.full((4410, 2), 0.5, 'float32'))
ui.play_pattern(1)
assert ui.groove.playing and ui.pat_bar.lit == {1} and ui.bpm == groove.PATTERNS[1].bpm
was, bd, sd_ = ui.groove.next, ui.sounds['BD'][2], ui.sounds['SD'][2]
ui.refresh()
assert ui.groove.next is was  # nothing that sounds different: the loop is left alone
ui.toggle(1, 'mono')
assert ui.groove.next is not was and ui.sounds['BD'][2] is bd and ui.sounds['SD'][2] is not sd_
ui.set_bpm(150)
assert len(ui.groove.next[1]) == round(44100 * 60 / 150 / 4 * 32)
ui.clear(1)
assert 'SD' not in ui.sounds
ui.play_pattern(1)
assert not ui.groove.playing and ui.pat_bar.lit == set()
assert [it['key'] for it in ui.pat_bar.items if it['text'].startswith('Techno')] == [0]  # a key of 0 lights up too
ui.key(type('E', (), dict(char=' ', widget=root)))
assert ui.groove.playing and ui.bpm == 150  # Space: same pattern, tempo kept
ui.play_pattern(2)
assert ui.groove.playing and ui.bpm == 174


BEAT = groove.Pattern('Beat', 134, BD='X... X... X... X...', CH='x.o. x.o. x.o. x.o.', RS='...x .... .... ....',
                      CC='X... .... .... .... .... .... .... ....')


def check_flashing():
    # the pattern that plays here flashes the pads it hits when they are heard: later than they are made, by the output's delay
    seen, outline = [], ui.outline
    ui.outline = lambda i, on: (seen.append((i, on)), outline(i, on))
    step = len(ui.groove.next[1]) / groove.STEPS
    ui.groove.now, ui.groove.stream = ui.groove.next, types_.SimpleNamespace(latency=step / groove.RATE)
    first, groove.PATTERNS[0], ui.pattern, ui.heard_to = groove.PATTERNS[0], BEAT, 0, flashing.START
    ui.sounds = dict.fromkeys(('BD', 'CH', 'RS'), (0, 0, 0))
    for at, hits in ((0.5, []), (1.5, ['BD', 'CH']), (2, []), (4.5, ['CH', 'RS']), (33.5, None), (34, [])):
        ui.groove.pos, seen[:] = round(at * step), []
        ui.look_at_pads()
        assert hits is None or [t8k.SLOTS[i] for i, on in seen if on] == hits, (at, seen)
    ui.groove.pos = round(1.2 * step)  # started again
    assert ui.pattern_hits() == ['BD', 'CH', 'CC']
    groove.PATTERNS[0] = first
    del ui.outline


def check_flash_ends():
    # a flash ends by itself, and with nothing playing the app stops looking
    color = lambda i: ui.pads[i]['cv'].itemcget('sel', 'outline')
    ui.pads[0]['cv'].create_rectangle(0, 0, 9, 9, tags='sel')  # hidden windows are not drawn
    ui.flash(0)
    assert color(0) == look.FLASH
    ui.groove.stream = None
    end = time.time() + 2
    while ui.flashes and time.time() < end:
        root.update()
    assert not ui.flashes and color(0) != look.FLASH and ui.looking is None and ui.heard_to == flashing.START
    ui.groove.stream, ui.sounds = True, {}  # as before: the pads are made again
    ui.update_groove()


def check_flashing_there():
    # notes that come in flash the pads too, and Library shows it around the instruments of the picked kit
    s = live.Sampler()
    s.begin('SD', 100, 0)
    assert flashing.taken(s.struck) == ['SD'] and not s.struck
    sent = []
    n = audition.Notes(sent.append, 9, range(40, 51))
    n.set(BEAT, 134)
    assert n.step(0) == {p: (40 + t8k.SLOTS.index(p), 127 if p != 'CH' else n.step(0)['CH'][1]) for p in ('BD', 'CH', 'CC')}
    n.start()
    time.sleep(0.1)
    n.stop()
    assert list(n.struck)[:3] == ['BD', 'CH', 'CC'] and len(sent) >= 6
    ui.library.app.strip.outline(1, True)
    assert ui.strip.boxes[1].cget('highlightbackground') == look.FLASH
    ui.strip.outline(1, False)


check_flashing()
check_flash_ends()
check_flashing_there()

# the sound output: a picked one gets previews and patterns; not connected, sound goes to the Mac's own and says so
from sound import output  # noqa: E402
assert output.label(['A', 'B', 'A']) == ['A', 'B', 'A (2)']
opened, connected = [], {'Mixer': 3}


class Out(output.Output):
    def devices(self):
        return connected

    def open(self, rate, callback, device):
        opened.append((rate, callback, device))
        return type('S', (), dict(abort=lambda *a, **k: None, close=lambda *a, **k: None))()


o = Out()
assert not o.play(np.zeros((10, 2), 'float32'), 44100) and not opened  # none picked: the Mac's own output
o.name = 'Mixer'
assert o.play(np.full((5, 1), 16384, 'int16'), 22050) and opened[0][0] == 22050 and opened[0][2] == 3
block = np.ones((4, 2), 'float32')
opened[0][1](block, 4, None, None)
assert (block == 0.5).all()  # mono on both sides
try:
    opened[0][1](block, 4, None, None)
    raise AssertionError('did not end')
except output.sound().CallbackStop:
    assert (block[:1] == 0.5).all() and not block[1:].any()  # the rest of the last block is silent
connected.clear()
assert not o.play(np.zeros((10, 2), 'float32'), 44100) and o.missing and o.stream is None
text = lambda: next((it['text'] for it in ui.pat_bar.items if it['key'] == 'output'), None)
if config.MAC:
    starts = []
    ui.groove.start = lambda: (starts.append(preview.out.name), setattr(ui.groove, 'stream', True))
    ui.set_output('Mixer')
    assert starts == ['Mixer'] and ui.groove.playing and text() == 'Output: Mixer ▾'  # goes on there
    preview.out.missing = True
    ui.show_output()
    assert text() == 'Output: Mixer (not connected) ▾'
    ui.set_output(None)
    assert text() == 'Output: Mac ▾' and ui.groove.playing
ui.groove.stop()

# keys 1..0, - play pads; typing in a text field does not
played = []
ui.play = played.append
ev = lambda c, w: type('E', (), dict(char=c, widget=w))
ui.key(ev('1', root))
ui.key(ev('-', root))
ui.key(ev('2', ttk.Entry(root)))
assert played == [0, 10]
said, fields = [], {}
messagebox.showwarning = messagebox.showinfo = lambda *a, **k: said.append(a[1])
kept_text = lambda: next(it['text'] for it in ui.build_bar.items if it['key'] == 'kept')
folder = [wav('Mars Kit 01', f'{n}.wav') for n in ('BD 1', 'BD 2', 'BD 3', 'SD 1', 'CH 1', 'Cowbell 1', 'Cowbell 2')]
sf.write(folder[0], np.random.default_rng(1).uniform(-.5, .5, (4410, 2)), 44100)
mars = lib.KitFolder(os.path.dirname(folder[0]), tmp, 'Mars Kit 01', 'Mars', folder)
kept_dir, config.KITS_DIR = config.KITS_DIR, os.path.join(tmp, 'keep')
sd_dir = os.path.join(config.KITS_DIR, keep.FOR_SD)


def answer(window):
    for k, v in fields.items():
        if k != 'new':
            getattr(window, k).set(v)
    said.append(window.preview['text'])
    window.ok(new=fields.get('new', False))
    return window.result


def check_names():
    # Keep: codes and names
    assert [keep.kit_code(*k) for k in (('808 From Mars', 'Clean Kit 01'), ('SP1200 From Mars', 'Dirt Kit 12'), ('', 'My Kit'))] == \
        ['808C1', '1200D12', 'MY']
    assert keep.unused_code('808C1', {'808C1', '808C1B'}) == '808C1C' and keep.clean_code('8-08 c1') == '808C1'
    assert keep.title('808C1', '808 Clean Kit 01') == '808C1 CLEAN KIT' and keep.title('808C1', 'Clean Kit 01') == '808C1 CLEAN KIT'
    names = keep.Names('808C1', '808 From Mars')
    assert [names.pad(n) for n in ('BD A 808 Decay C 04', 'BD A 808 Decay C 05')] == \
        ['808C1 BD DECA 04', '808C1 BD DECA 05']
    assert keep.Names('808C1', '808 From Mars').pad('808C1 BD DECAY C') == '808C1 BD DECAY C'  # named once only
    assert names.spare('Cowbell') == '808C1+ COWBELL'


def check_files():
    # Keep a kit folder with one stereo sound and four spares: a project, a kit of the pads and a kit of the spares
    ui.name.set('NEW KIT')
    ui.load_kit(mars)
    assert ui.slots[0].mono and ui.slots[0].channels() == 1 and not ui.slots[1].mono  # stereo files start as mono
    ui.slots[0].mono = False
    ui.shuffle(0)
    ui.shuffle(0)
    ui.shuffle(0)
    assert ui.slots[0].name == 'BD 1' and ui.slots[0].mono  # by way of mono files, so there was no choice of stereo to keep
    on_pads = [s.src for s in ui.slots if s.audio is not None]
    assert len(add_window.spare_files(ui.on_pads())) == len(folder) - len(on_pads) > 0
    fields.update(code='m1')
    assert ui.add_to_library() and 'Kit:  M1 ' in said[-1], said[-1]
    kept = ui.kept
    project = os.path.join(config.KITS_DIR, f'{kept.title}.tr8proj')
    assert kept.code == 'M1' and ui.name.get() == kept.title and os.path.exists(project) and not ui.dirty
    assert sorted(os.listdir(sd_dir)) == sorted(f'{n}.{e}' for n in (kept.title, 'M1+ SPARES') for e in ('t8k', 'txt'))
    name, pads, _ = t8k.read(keep.kit_file(config.KITS_DIR, kept))
    mine = [p for p in pads if p[2]]
    assert name == kept.title and len(mine) == len(on_pads) and all(p[0].startswith('M1 ') for p in mine)
    assert all(p[1].shape[1] == 1 for p in mine)
    name, pads, _ = t8k.read(keep.spares_file(config.KITS_DIR, kept, 0))
    assert name == 'M1+ SPARES' and sum(bool(p[2]) for p in pads) == len(folder) - len(on_pads)
    assert all(p[0].startswith('M1+ ') for p in pads if p[2])
    assert kept_text() == 'In the library'
    lib_ = ui.library  # with the spares inside it
    row, = lib_.tree.get_children()
    assert row == f'kit:{project}' and [lib_.tree.item(i, 'text') for i in lib_.tree.get_children(row)] == ['M1+ SPARES']
    assert lib_.chips.items[0]['text'] == 'My kits 1'
    return kept, project


def check_picked(project):
    # picked in the library: heard there, its pads in the strip; Edit in Build puts it on the pads and shows them
    ui.show_view(app.LIBRARY)
    ui.library.tree.selection_set(f'kit:{project}')
    ui.library.hear_selected()
    assert ui.picked.source == project and ui.heard is ui.picked.slots and 'heard on this computer' in ui.said.cget('text')
    assert ui.strip.pads[0][1].cget('text') == 'M1 BD 1' and ui.strip.pads[2][1].cget('text') == '909 Low Tom'
    assert ui.kit_bar.dead == {'add'} and ui.slots[0].name == 'BD 1'  # the pads are left alone
    ui.edit_picked()
    assert ui.view == app.BUILD and ui.heard is None and ui.slots[0].name == 'M1 BD 1'


def check_again(kept, project):
    # open it again: still the same kit, with its spares; a swap is kept under the same names, without asking
    ui.back()
    assert ui.kept is None and ui.slots[0].name == 'BD 1' and kept_text() == ''
    ui.dirty = False
    check_picked(project)
    assert ui.kept == kept and ui.kit == folder and not ui.dirty and kept_text() == 'In the library'
    ui.shuffle(0)
    assert ui.slots[0].name == 'BD 2' and kept_text() == 'In the library, changed since'
    fields.clear()
    messagebox.askyesno = lambda *a, **k: said.append(a[1]) or False
    assert ui.add_to_library() and ui.kept == kept and ui.slots[0].name == 'M1 BD 2'
    names = [p[0] for p in t8k.read(keep.spares_file(config.KITS_DIR, kept, 0))[1] if p[2]]
    assert 'M1+ BD 1' in names and 'M1+ BD 2' not in names and len(os.listdir(sd_dir)) == 4


def check_new_copy(kept, project):
    # with another name the same kit gets that; Save as a new kit gives it a code of its own and leaves the old one alone
    fields.clear()
    fields.update(name='OTHER NAME')
    assert ui.add_to_library() and ui.kept == ('M1', 'M1 OTHER NAME')
    assert not os.path.exists(project) and len(os.listdir(sd_dir)) == 4
    fields.update(name='MARS KIT')
    assert ui.add_to_library() and ui.kept == kept and os.path.exists(project) and len(os.listdir(sd_dir)) == 4
    check_as_new(project)


def check_as_new(project):
    before = open(project, 'rb').read()
    fields.clear()
    fields.update(new=True)
    assert ui.add_to_library() and ui.kept.code == 'M1B' and ui.slots[0].name.startswith('M1B ')
    assert open(project, 'rb').read() == before and len(os.listdir(sd_dir)) == 8
    for f in all_files(config.KITS_DIR):
        if 'M1B' in f:
            os.remove(f)
    ui.dirty = fields.pop('new') is None
    assert ui.edit_kit(project)


def check_outputs(project):
    # picked for each pad or all as usual; saved with the kit, also in its kit file; Build keeps them
    ui.library.fill()
    ui.library.tree.selection_set(f'kit:{project}')
    ui.library.hear_selected()
    ui.set_outputs(pad_kit.DEFAULT_OUTPUTS)
    ui.set_pad_output(10, 6)
    want = [1, 2, 0, 0, 0, 0, 3, 4, 4, 0, 6]
    assert [p[2].cget('text') for p in ui.strip.pads][:3] == ['Out 1 ▾', 'Out 2 ▾', 'Mix ▾']
    assert pad_kit.load(project).outputs() == want == ui.on_pads().outputs()
    body = t8k.read(keep.kit_file(config.KITS_DIR, ui.kept))[2]['kit']
    assert t8k.kit_outputs(body) == want and body[0x16C:0x177] == bytes(want)
    plain = pad_kit.PadKit('x', [], {'kit': body})
    assert plain.outputs() == want and plain.settings() is body


def check_slot_map(project):
    # a kit dragged onto a slot goes there; once sent the list has its slot, and a change marks it as older there
    m, tree, sent_, state = ui.slot_map, ui.library.tree, [], ui.mem.state
    ui.mem.state = dict(device_state(500), kits=[dict(id=k, name='----', tones=[27] * 11) for k in range(128)])
    m.layout, viewable = lambda: (10, 20, 50, 40), m.canvas.winfo_viewable
    m.canvas.winfo_viewable = lambda: True
    x, y = m.canvas.winfo_rootx(), m.canvas.winfo_rooty()
    assert [m.at(x + a, y + b) for a, b in ((10, 20), (809, 339), (115, 61), (9, 30), (30, 19), (811, 30), (30, 341))] == [
        0, 127, 18, None, None, None, None]
    send, ui.send_kit = ui.send_kit, lambda kit, slot: sent_.append((kit.source, slot))
    ui.library.fill()
    tree.selection_set(f'kit:{project}')
    ui.library.hear_selected()
    ui.library.press_at = (x - 300, y)
    ui.library.drag(types_.SimpleNamespace(x_root=x + 115, y_root=y + 61))
    assert m.aimed == 18
    ui.library.release(types_.SimpleNamespace(x_root=x + 115, y_root=y + 61))
    assert sent_ == [(project, 18)] and m.selected == 18 and m.aimed is None
    ui.library.release(types_.SimpleNamespace(x_root=x - 100, y_root=y))  # not on a slot
    assert len(sent_) == 1
    ui.send_kit = send
    ui.mem.state['kits'][18]['name'] = ui.kept.title
    ui.sent.add(project, ui.mem.state['kits'][18])
    ui.library.fill()
    assert tree.item(f'kit:{project}', 'values')[0] == '2-03' and m.text(18) == f'2-03  {ui.kept.title}'
    ui.set_pad_output(10, 5)
    ui.library.fill()
    assert tree.item(f'kit:{project}', 'values')[0] == '2-03 (older)'
    ui.set_pad_output(10, 6)  # as it was sent
    ui.library.fill()
    assert tree.item(f'kit:{project}', 'values')[0] == '2-03'
    ui.sent.slots.clear()
    m.canvas.winfo_viewable, ui.mem.state = viewable, state
    del m.layout
    m.select(None)


def check_failures(kept):
    # a missing spare leaves the spares file from before; no spares at all removes it; a failed save changes nothing
    before = open(keep.spares_file(config.KITS_DIR, kept, 0), 'rb').read()
    ui.kit = folder + [os.path.join(tmp, 'gone', 'Rim 1.wav')]
    assert ui.add_to_library() and 'Rim 1.wav' in said[-1]
    assert open(keep.spares_file(config.KITS_DIR, kept, 0), 'rb').read() == before
    ui.kit = [s.src for s in ui.slots if s.src]
    assert ui.add_to_library() and len(os.listdir(sd_dir)) == 2
    write, keep.t8k.write = t8k.write, lambda *a, **k: open(os.path.join(tmp, 'no', 'folder'))
    errors, was = [], [s.name for s in ui.slots]
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    fields.update(code='M2')
    assert not ui.add_to_library() and errors and ui.kept == kept and [s.name for s in ui.slots] == was
    keep.t8k.write = write


def check_other():
    # another kit: its own code, a warning about a code in use, and nothing replaced without asking
    ui.load_kit(mars)
    assert ui.kept is None and ui.name.get() == 'MARS KIT 01'
    fields.update(code='M1')
    was = len(said)
    assert not ui.add_to_library() and 'already the code of' in said[was] and 'Replace?' in said[-1] and ui.kept is None
    messagebox.askyesno = lambda *a, **k: True
    for i, s in enumerate(ui.slots):
        s.clear()
    assert not ui.add_to_library() and 'pads are empty' in said[-1]


def check_tags(project):
    # the kit in the library has the tags of its kit folder: shown, and found by Search
    lib_, row = ui.library, f'kit:{project}'
    texts = lambda: [lib_.tree.item(i, 'text') for i in lib_.tree.get_children()]
    was, b.lib = b.lib, b.lib._replace(kits=[mars._replace(marks=kit_marks.Marks(('Dusty', 'Lo Fi')))])
    ui.edit_kit(project)
    fields.clear()
    ui.kit = folder
    assert ui.add_to_library() and texts() == [f'{ui.kept.title}  ·  Dusty, Lo Fi']
    b.lib = was
    assert ui.add_to_library() and pad_kit.load(project).meta['tags'] == ['Dusty', 'Lo Fi']  # its folder is not there now
    for words, found in (('dusty', 1), ('nothing', 0)):
        lib_.q.set(words)
        lib_.fill()
        assert lib_.tree.exists(row) == bool(found)
    lib_.q.set('')
    lib_.fill()


def check_shortcuts():
    # Back, Search and the views by key; not while typing, or in another window
    did, held = [], 'Command' if config.MAC else 'Control'
    ui.back = lambda: did.append('back')
    ui.add_shortcuts()
    ui.show_view(app.BUILD)
    for widget in (b.tree, b.search_box):
        quiet.press(widget, f'<{held}-Key-z>')
    assert did == ['back']
    other = device.tk.Toplevel(root)
    quiet.press(other, f'<{held}-Key-z>')
    other.destroy()
    b.q.set('')
    quiet.press(b.tree, f'<{held}-Key-2>')
    assert ui.view == app.LIBRARY and ui.list_shown() is ui.library
    quiet.press(ui.library.tree, f'<{held}-Key-z>')
    quiet.press(ui.library.tree, f'<{held}-Key-1>')
    assert ui.view == app.BUILD and did == ['back']
    focused = []
    b.search_box.focus_set = lambda: focused.append('search')
    quiet.press(b.tree, f'<{held}-Key-f>')
    b.tree.focus_set = lambda: focused.append('list')
    quiet.press(b.search_box, '<Return>')
    assert focused == ['search', 'list']
    del b.search_box.focus_set, b.tree.focus_set, ui.back
    ui.add_shortcuts()


def check_closing():
    # closing the app saves the settings, and does not ask about the pads
    was, ui.dirty, messagebox.askyesnocancel, closed = ui.dirty, True, None, []
    destroy, root.destroy = root.destroy, lambda: closed.append(json.load(open(config.SETTINGS)))
    ui.quit()
    root.destroy, ui.dirty = destroy, was
    assert closed and not {'bank', 'audition_slot'} & set(closed[0]) and closed[0]['hide_hidden'] is True


def check_leaving_groups():
    # kits of an older version, sorted into groups: moved beside each other, but never over one that is there
    top = os.path.join(tmp, 'grouped')
    group, sd = os.path.join(top, '3 Real drums'), os.path.join(top, '3 Real drums', keep.FOR_SD)
    os.makedirs(sd)
    os.makedirs(os.path.join(top, 'Songs'))
    kit = pad_kit.PadKit('AB ONE', [slot.Slot() for _ in range(11)], {'colors': [1] * 11}, kept=('3 Real drums', 'AB', 'AB ONE'))
    kit.write(os.path.join(group, 'AB ONE.tr8proj'))
    for path in (os.path.join(sd, 'AB ONE.t8k'), os.path.join(sd, 'AB+ SPARES.t8k'), os.path.join(sd, '.DS_Store'),
                 os.path.join(group, 'TWO.tr8proj'), os.path.join(top, 'TWO.tr8proj')):
        with open(path, 'w') as f:
            f.write(path)
    moved = keep.leave_groups(top)
    assert (os.path.join(group, 'AB ONE.tr8proj'), os.path.join(top, 'AB ONE.tr8proj')) in moved and len(moved) == 3
    assert os.listdir(group) == ['TWO.tr8proj'] and open(os.path.join(top, 'TWO.tr8proj')).read().startswith(top)
    assert [k.name for k in keep.library(top)] == ['AB ONE', 'AB+ SPARES', 'TWO', 'TWO']
    assert pad_kit.load(os.path.join(top, 'AB ONE.tr8proj')).kept == ('AB', 'AB ONE') and not keep.leave_groups(top)
    assert keep.used_codes(top, '.tr8proj') == {'AB': 'AB ONE'}


def check_built_in(kits):
    # a kit of built-in sounds only: a project under its own name, no code and no kit file, and sent as it was
    pick(kits[0])
    assert 'press Audition' in ui.said.cget('text') and 'edit' in ui.kit_bar.dead and 'add' not in ui.kit_bar.dead
    ui.edit_picked()
    assert 'built-in sounds only' in ui.said.cget('text') and ui.view == app.LIBRARY
    before = set(all_files(config.KITS_DIR))
    fields.clear()
    messagebox.askyesno = lambda *a, **k: said.append(a[1]) or False
    ui.set_pad_output(0, 5)
    ui.add_picked()
    project = os.path.join(config.KITS_DIR, 'Lain Is Gone.tr8proj')
    assert set(all_files(config.KITS_DIR)) - before == {project} and ui.library.type == kit_list.MY_KITS
    assert keep.code_and_tags(project)[0] == '' and 'Lain Is Gone' not in keep.used_codes(config.KITS_DIR, '.tr8proj').values()
    kit = pad_kit.load(project)
    assert kit.kept == ('', 'Lain Is Gone') and kit.outputs()[0] == 5
    kit.meta['outputs'] = None
    assert kit.body() == kits[0].body  # but for the output, just as it was
    said.clear()
    pick(kits[0])
    ui.add_picked()
    assert 'Replace?' in said[-1]
    ui.changed.clear()
    ui.forget_picked()
    ui.dirty = False
    ui.edit_kit(project)
    assert 'Build view is for kits of samples' in said[-1]
    ui.new()
    check_grey()


def pick(kit):
    """Click a kit of a backup in the library."""
    ui.show_view(app.LIBRARY)
    ui.library.pick(kit_list.BACKUPS)
    ui.library.tree.selection_set(f'backup:{kit.slot}|{kit.path}')
    ui.library.hear_selected()


def check_grey():
    # pads without a sample or a kit: only what is in the header does anything
    ui.show_view(app.BUILD)
    root.update()
    ui.draw_pad(0)
    assert [b for row in ui.PAD_BUTTONS for b, _ in row if not ui.dead(0, b)] == []
    ui.slots[0].set('one side', np.zeros((9, 1), 'float32'))
    assert ui.dead(0, 'mono') and not ui.dead(0, 'lo')  # already mono
    ui.slots[0].set('two sides', np.zeros((9, 2), 'float32'))
    assert not ui.dead(0, 'mono')
    ui.new()


def all_files(folder):
    return [os.path.join(d, f) for d, _, files in os.walk(folder) for f in files]


def make_backup(path, kits):
    """A TR-8S backup with these kits: {slot: (name, tone ids)}; user sample 624 is stereo, 625 mono."""
    chunk = lambda tag, body: b''.join(t8k._chunk(tag, 1, 1, body))
    kit = bytearray(b'----'.ljust(16).ljust(t8k.KIT_SIZE, b'\1') * backup.KITS)
    for k, (name, tones) in kits.items():
        one = bytearray(t8k.kit_body('X', tones, [k % 11] * 11, bytes(range(256)) * 5 + bytes(32)))
        one[:16] = name.encode().ljust(16)
        kit[k * t8k.KIT_SIZE:(k + 1) * t8k.KIT_SIZE] = one
    tone, pcmt = bytearray(36 * backup.TONES), bytearray(64 * backup.TONES)
    tone[27 * 36:27 * 36 + 16] = b'909 Bass2       '
    memory, sounds, at = b'', [], t8k.BASE
    for t, ch in ((624, 2), (625, 1)):
        x = np.random.default_rng(t).integers(-9000, 9000, (700, ch), dtype='int16')
        x[-1] = 0  # else the pad adds its de-click fade
        one, two, data = t8k.sample_record(f'MINE {t}', x, dsp.RATE, at)
        tone[t * 36:t * 36 + 36], pcmt[t * 64:t * 64 + 64] = one, two
        memory, at = memory + data, at + len(data)
        sounds.append(x)
    head = b'SMPL' + struct.pack('<6I', 0, 0, len(memory), 104, 511, zlib.crc32(memory))
    top = b'TR8S' + struct.pack('<3I', 0, 5, 0) + b' ' * 16 + bytes(28)
    with open(path, 'wb') as f:
        f.write(top + struct.pack('<I', zlib.crc32(top)) + chunk(b'SYS ', b'x' * 9) + chunk(b'KIT ', bytes(kit)) +
                chunk(b'TONE', bytes(tone)) + chunk(b'PCMT', bytes(pcmt)) + head + struct.pack('<I', zlib.crc32(head)) +
                memory)
    return sounds


def rows(parent=''):
    return [ui.library.tree.item(i, 'text') for i in ui.library.tree.get_children(parent)]


def check_backup():
    # a backup's kits: names in small letters, sounds by name (from the .txt where the file has none), samples with audio
    path, bad = os.path.join(tmp, 'before.bin'), os.path.join(tmp, 'bad.bin')
    stereo, mono = make_backup(path, {2: ('Lain Is Gone', [27] * 10 + [90]), 5: ('Mine', [624, 625] + [27] * 9),
                                      9: ('Techno', [27] * 11)})
    with open(os.path.join(tmp, 'before.txt'), 'w', newline='\r\n') as f:
        f.write('[PATTERN]\n1-01 = "x"\n\n[KIT]\n003 = "Lain Is Gone    "\t; used\n; BD "909 Bass2       "\n; RC "WoodKick        "\n;\n')
    kits = backup.kits(path)
    assert [(k.slot, k.name) for k in kits] == [(2, 'Lain Is Gone'), (5, 'Mine'), (9, 'Techno')]
    assert kits[0].sounds == ['909 Bass2'] * 10 + ['WoodKick'] and kits[1].sounds[:2] == ['MINE 624', 'MINE 625']
    name, slots, meta = backup.load(kits[0])
    assert t8k.kit_body(name, kits[0].tones, meta['colors'], meta['kit']) == kits[0].body  # sent exactly as it was
    slots = backup.load(kits[1])[1]
    assert np.array_equal(slots[0][1], stereo) and np.array_equal(slots[1][1], mono) and slots[2] == ('909 Bass2', 27, None)
    data = bytearray(open(path, 'rb').read())
    open(bad, 'wb').write(data[:-1])
    data[5000] ^= 1
    open(bad + '2.bin', 'wb').write(data)
    show_backup(path, bad, stereo)
    return kits


def show_backup(path, bad, stereo):
    # in the window: refused when damaged, listed, found by kit or sound, opened with its settings
    errors = []
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    ui.library.add_backups([path, bad, bad + '2.bin', path])
    assert ui.library.backups == [path] and errors[0].count('damaged') == 2 and rows() == ['before  (3 kits)']
    ui.library.q.set('woodkick')
    ui.library.fill()
    assert rows(f'd:backup|{path}') == ['003  Lain Is Gone']
    ui.library.q.set('')
    ui.library.fill()
    ui.dirty = False
    ui.library.tree.selection_set(f'backup:5|{path}')
    ui.edit_picked()
    assert ui.name.get() == 'Mine' and ui.slots[1].type and np.array_equal(ui.slots[0].render()[0], stereo)
    assert ui.slots[3].rom == 27 and ui.meta['kit'][:4] == b'Mine' and not ui.dirty


class SpareSlot:
    """A TR-8S for auditioning: keeps what was asked of it. Anything that would save is an AttributeError."""
    TR8SError = usb.TR8SError

    def __init__(self):
        self.log, self.kit, self.playing, self.now, self.wrong = [], b'own', False, 40, False
        self.version = ('3.00', '0000')
        SpareSlot.last = self

    follows = True  # Rx Prog Chg

    is_playing = lambda self: self.playing
    read_kit = lambda self, k: device_state(500)['kits'][k]
    read_midi = lambda self: dict(channel=2, kit_channel=4, notes=list(range(60, 71)), programs=self.follows)
    current_kit = lambda self: self.now
    get_data = lambda self, kind, k: self.kit
    play_port = lambda self: self
    close_port = lambda self: self.log.append('port closed')
    close = lambda self: self.log.append('closed')

    def notes(self, status):
        """The notes sent with this status (0x92 on, 0x82 off), sorted."""
        return sorted(x[1] for x in self.log if x[0] == status)

    def rest(self):
        """All but the notes."""
        return [x for x in self.log if x[0] not in (0x92, 0x82)]

    def send_message(self, m):
        if m[0] == 0xC4 and self.follows:
            self.now = m[1]
        self.log.append(tuple(m))

    @contextlib.contextmanager
    def locked(self, message):
        self.log.append('lock')
        yield
        self.log.append('unlock')

    def put_kit(self, slot, body):
        if self.wrong:
            raise usb.TR8SError('cable')
        self.kit = body
        self.log.append(('put', slot, body))

    def check_kit(self, slot, body):
        assert body == self.kit


def check_audition(kits):
    # a kit goes into the spare slot while the TR-8S is on another one, then it changes to it and the pattern plays
    ui.mem.state, usb.TR8S = device_state(500), SpareSlot
    device.pick_kit = None  # always kit slot 128: it does not ask
    audition.SWITCH = 0.001  # this one changes kits at once
    pick(kits[0])
    ui.toggle_audition()
    dev, notes = SpareSlot.last, ui.audition.notes
    assert dev.rest() == [(0xC4, 126), 'lock', ('put', 127, kits[0].body), 'unlock', (0xC4, 127)]
    assert notes.playing and ui.kit_bar.lit == {'audition'} and 'not saved' in ui.said.cget('text')
    time.sleep(0.3)
    ui.play_pattern(ui.pattern)
    assert not notes.playing and dev.notes(0x92) and dev.notes(0x92) == dev.notes(0x82)  # none left on
    check_press(dev)
    check_switching(kits, dev)
    check_heard_outputs(kits, dev)
    check_refusals(kits, dev, notes)
    check_sent_heard(kits, dev)
    check_end(dev)
    check_cable(kits)
    check_stuck(kits)
    check_button(kits)
    usb.TR8S, device.pick_kit, ui.mem.state = real_device, real_pick, None


def check_press(dev):
    # its pads play on the TR-8S
    n = len(dev.log)
    ui.strip.pads[3][1].event_generate('<Button-1>')
    type(ui).play(ui, 4)  # the self-test replaced ui.play
    ui.audition.notes.stop()
    assert [x[:2] for x in dev.log[n:]] in ([(0x92, 63), (0x82, 63), (0x92, 64), (0x82, 64)], [(0x92, 64), (0x82, 64)])


def audition_text():
    return next(it['text'] for it in ui.kit_bar.items if it['key'] == 'audition')


def check_switching(kits, dev):
    # a pattern goes on where the picked kit is heard: here for one with samples, on the TR-8S for built-in sounds
    notes, pads = ui.audition.notes, [s.audio for s in ui.slots]
    here = lambda: (ui.groove.playing, notes.playing)
    notes.start()
    assert audition_text() == 'Auditioning on TR-8S'
    pick(kits[1])
    assert here() == (True, False) and [s.audio for s in ui.slots] == pads  # the pads are left alone
    assert audition_text() in ('Auditioning on Mac', 'Auditioning on computer')
    pick(kits[0])
    assert audition_text() == 'Auditioning on TR-8S'
    assert dev.kit == kits[0].body and 'Lain Is Gone is in kit slot 128' in ui.said.cget('text')
    assert here() == (False, True)
    ui.slots[0].set('bd', np.full((4410, 2), 0.5, 'float32'))
    ui.show_view(app.BUILD)
    ui.refresh()  # in Build the pads are what is heard, and back in the library the kit that is picked
    assert here() == (True, False) and list(ui.sounds) == ['BD']
    ui.show_view(app.LIBRARY)
    assert here() == (False, True)
    pick(kits[1])
    assert here() == (True, False) and list(ui.sounds) == ['BD', 'SD']
    ui.show_view(app.BUILD)
    assert here() == (True, False) and list(ui.sounds) == ['BD']
    ui.play_pattern(ui.pattern)
    pick(kits[0])
    assert here() == (False, False) and ui.on_tr8s()  # stopped stays stopped
    damaged = os.path.join(tmp, 'damaged.tr8proj')
    open(damaged, 'w').close()
    ui.pick_kit(damaged)
    assert 'could not be read' in ui.said.cget('text')


def check_heard_outputs(kits, dev):
    # another output is heard at once, and never changes the backup
    ui.set_pad_output(2, 3)
    assert dev.kit == t8k.with_outputs(kits[0].body, [*t8k.kit_outputs(kits[0].body)[:2], 3, *t8k.kit_outputs(kits[0].body)[3:]])
    assert ui.library.backup(kits[0].path)[0].body == kits[0].body
    ui.changed.clear()
    ui.forget_picked()
    ui.audition.notes.stop()


def check_sent_heard(kits, dev):
    # a kit with samples is heard on the TR-8S in the slot it was sent to, until it changes; nothing is put there
    path = os.path.join(tmp, 'sent.tr8proj')
    pad_kit.PadKit('Sent', ui.slots, dict(ui.meta), source=path).write(path)
    here, puts = lambda: (ui.groove.playing, ui.audition.notes.playing), lambda: [x for x in dev.log if x[0] == 'put']
    pick(kits[0])
    ui.pick_kit(path)
    assert not ui.on_tr8s() and 'send it there first' in ui.said.cget('text')
    for slot in (20, 127):  # the last one is the slot kits are put in: it gets its own kit back first
        ui.sent.slots.clear()
        ui.sent.add(path, ui.mem.state['kits'][slot])
        pick(kits[0])
        n = len(puts())
        ui.pick_kit(path)
        assert ui.on_tr8s() and dev.now == slot and f'in kit slot {slot + 1}, as you sent it' in ui.said.cget('text')
        assert puts()[n:] == ([] if slot == 20 else [('put', 127, b'own')])
    ui.play_pattern(0 if ui.pattern else 1)
    assert here() == (False, True)
    ui.show_view(app.BUILD)
    ui.show_view(app.LIBRARY)
    assert here() == (False, True) and ui.heard is None
    ui.audition.notes.stop()
    ui.set_pad_output(0, 6)
    assert not ui.on_tr8s() and 'send it again' in ui.said.cget('text')
    ui.sent.slots.clear()
    pick(kits[0])


def check_end(dev):
    # off: the slot has its own kit again and the TR-8S is on the kit it was on
    ui.toggle_audition()
    assert dev.kit == b'own' and dev.now == 40 and dev.log[-2:] == ['port closed', 'closed'] and ui.audition is None
    assert not ui.kit_bar.lit
    assert audition_text() == 'Audition on TR-8S'


def check_refusals(kits, dev, notes):
    # stopped by hand: it stays off for the next kit; a kit with the user's own samples is not sent; nor while it plays
    n = len(dev.log)
    pick(kits[1])
    assert len(dev.log) == n and '9 pads with a built-in sound' in ui.said.cget('text')
    dev.playing = True
    pick(kits[2])
    assert len(dev.log) == n and 'Stop the TR-8S' in ui.said.cget('text')
    dev.playing = False
    ui.library.hear_selected()
    assert dev.kit == kits[2].body and not notes.playing


def check_cable(kits):
    # the cable comes out: it says that the slot may not have its own kit back, and lets go of the TR-8S
    errors = []
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    ui.toggle_audition()
    SpareSlot.last.wrong = True
    pick(kits[0])
    assert ui.audition is None and 'stopped' in errors[0] and 'Kit slot 128 may still hold' in errors[1]
    assert SpareSlot.last.log[-1] == 'closed'


def check_stuck(kits):
    # the TR-8S does not follow program changes: it asks first, and then says so, also when it is on that slot already
    asked, SpareSlot.follows, ask = [], False, messagebox.askokcancel
    for answer in (False, True):
        messagebox.askokcancel = lambda *a, **k: asked.append(a[1]) or answer
        ui.toggle_audition()
        assert 'Rx Prog Chg' in asked[-1] and (ui.audition is not None) == answer == ('audition' in ui.kit_bar.lit)
    assert len(asked) == 2 and not [x for x in SpareSlot.last.log if x[0] == 'put' and x[2] == b'own']
    SpareSlot.last.now = 127
    pick(kits[0])
    assert 'You are not hearing Lain Is Gone' in ui.said.cget('text')
    SpareSlot.last.follows = True
    ui.library.hear_selected()
    assert 'Lain Is Gone is in kit slot 128' in ui.said.cget('text')
    ui.toggle_audition()
    assert SpareSlot.last.kit == b'own'
    SpareSlot.follows, messagebox.askokcancel = True, ask


def pressed():
    """After a press of the Audition button: (its text, is it lit, does a pattern play here, is the TR-8S in use)."""
    ui.press_audition()
    return audition_text(), 'audition' in ui.kit_bar.lit, ui.groove.playing, ui.audition is not None


def check_button(kits):
    # not auditioning: a kit whose samples are not on the TR-8S plays here, without asking for a slot; others play there
    here = f'on {listening.HERE}'
    pick(kits[1])
    assert audition_text() == f'Audition {here}' and not ui.kit_bar.lit
    assert pressed() == (f'Auditioning {here}', True, True, False)
    assert pressed() == (f'Audition {here}', False, False, False)
    ui.press_audition()
    pick(kits[0])
    assert audition_text() == 'Audition on TR-8S' and not ui.kit_bar.lit
    assert pressed() == ('Auditioning on TR-8S', True, False, True)
    pick(kits[1])
    assert pressed() == (f'Audition {here}', False, False, False)  # stops both
    check_button_sent()


def check_button_sent():
    # a kit of the user's: heard here until it is on the TR-8S, and again when it has changed since
    path = os.path.join(tmp, 'sent.tr8proj')
    ui.pick_kit(path)
    assert audition_text() == f'Audition on {listening.HERE}'
    ui.sent.add(path, ui.mem.state['kits'][20])
    ui.tr8s_changed()
    assert audition_text() == 'Audition on TR-8S'
    ui.set_pad_output(0, 5)
    assert audition_text() == f'Audition on {listening.HERE}'
    ui.sent.slots.clear()


def filled(sampler, now, *notes):
    """The block of 100 frames made at frame `now`, after these (note, frame it came in)."""
    out = np.zeros((100, 2), 'float32')
    for number, at in notes:
        sampler.note([0x99, number, 127], 10 + (at + 0.5) / live.RATE)
    sampler.fill(out, 10 + now / live.RATE)
    return out[:, 0]


def check_sampler():
    # a note sounds one block later, at its own place in it; hats choke with a short fade
    s = live.Sampler()
    s.sounds = dict(OH=np.ones((1000, 2), 'float32'), CH=np.full((30, 2), 0.5, 'float32'))
    s.since = 10
    out = filled(s, 100, (46, 40))
    assert not out[:40].any() and (out[40:] == groove.HEADROOM).all()
    assert (filled(s, 200) == groove.HEADROOM).all()
    out = filled(s, 300, (42, 210))
    assert (out[:10] == 0.5).all() and out[10] == 0.75 and (np.diff(out[10:40]) < 0).all() and 0 < out[89] < out[41]
    assert not filled(s, 400)[50:].any() and not s.voices
    assert not filled(s, 500, (36, 410)).any()  # no sound on that pad


def check_notes():
    # only note ons of the TR-8S's pads on its channel
    s = live.Sampler()
    for m in ([0x90, 46, 127], [0x99, 60, 127], [0x99, 46, 0], [0x89, 46, 64], [0xF8], [0xC9, 5]):
        s.note(m)
    assert not s.notes and [live.PADS[n] for n in (36, 38, 51)] == ['BD', 'SD', 'RC']


class FakeLive:
    """live.Live without a MIDI input or a sound output."""

    def __init__(self, output, port):
        if port == 'gone':
            raise ValueError('gone is not connected')
        self.sampler, self.closed = live.Sampler(), False

    def close(self):
        self.closed = True


def check_midi_in(kits):
    # MIDI notes play the pads, or the kit picked in the library, with no pattern playing; and say so in the bar
    errors, real, live.Live = [], live.Live, FakeLive
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    text = lambda: next(it['text'] for it in ui.pat_bar.items if it['key'] == 'midi')
    ui.groove.stop()
    ui.slots[0].set('bd', np.full((4410, 2), 0.5, 'float32'))
    ui.refresh()
    ui.set_midi('gone')
    assert 'not connected' in errors[0] and text() == 'MIDI in: off ▾'
    ui.set_midi('Port 6')
    now = ui.live
    assert text() == 'MIDI in: Port 6 ▾' and list(now.sampler.sounds) == ['BD'] and not ui.groove.playing
    check_midi_there(kits, now.sampler)
    now.sampler.note([0x99, 36, 100])
    ui.light_pattern()
    assert 'midi' in ui.pat_bar.lit
    ui.set_midi(None)
    assert now.closed and text() == 'MIDI in: off ▾' and 'midi' not in ui.pat_bar.lit
    ui.dirty, live.Live = False, real


def check_midi_there(kits, sampler):
    # silent here while the TR-8S is heard: the notes play it too
    pick(kits[1])
    assert list(sampler.sounds) == ['BD', 'SD']
    pick(kits[0])
    assert 'press Audition' in ui.said.cget('text')
    ui.mem.state, usb.TR8S = device_state(500), SpareSlot
    ui.library.tree.selection_set(())
    ui.toggle_audition()
    assert sampler.sounds == {} and not ui.first  # no pattern starts by itself: the notes play
    pick(kits[1])
    assert list(sampler.sounds) == ['BD', 'SD']
    pick(kits[0])
    assert sampler.sounds == {}
    ui.toggle_audition()
    ui.show_view(app.BUILD)
    assert list(sampler.sounds) == ['BD']
    usb.TR8S, device.pick_kit, ui.mem.state = real_device, real_pick, None


class SongSlots:
    """A TR-8S to copy songs from. It can only be read: anything else is an AttributeError."""
    TR8SError = usb.TR8SError
    is_playing = lambda self: self.playing
    close = lambda self: None

    def __init__(self, kits, sounds):
        blank = bytes(kits[0].body[16:])
        self.kits, self.asked, self.playing = [b'----'.ljust(16) + blank for _ in range(128)], [], False
        self.tone, self.pcm, self.memory, at = {}, {}, b'', t8k.BASE
        for t, x in zip((624, 625), sounds):
            self.tone[t], self.pcm[t], data = t8k.sample_record(f'MINE {t}', x, 22050, at)
            self.memory, at = self.memory + data, at + len(data)

    def get_data(self, kind, index, size=None):
        self.asked.append((kind, index))
        if kind == 'sample':  # only from where a sample starts (hardware test)
            assert index in [int.from_bytes(p[:4], 'little') for p in self.pcm.values()]
            return self.memory[index - t8k.BASE:][:size]
        return bytes(dict(kit=self.kits, tone=self.tone, pcmTone=self.pcm)[kind][index])


def look():
    """Check the songs, and wait for it. Returns the new copies."""
    before = set(ui.library.shelf.songs)
    ui.check_songs()
    while ui.checking:
        ui.checking.join()
        ui.follow_songs()
    new = [s.kit for path, s in ui.library.shelf.songs.items() if path not in before]
    return sorted((k.slot, k.name) for k in new)


def check_songs(kits):
    # stock kits are not songs until they change; a changed kit gets another copy; samples come along, and only once
    sounds = [np.random.default_rng(k).integers(-9000, 9000, (30000, ch), dtype='int16') for k, ch in enumerate((2, 1))]
    dev = SongSlots(kits, sounds)
    dev.kits[2] = dev.kits[127] = kits[1].body  # the starters and the last pad are left out
    dev.kits[16], dev.kits[17], dev.kits[40] = kits[0].body, kits[2].body, kits[1].body
    usb.TR8S = lambda: dev
    ui.library.pick(kit_list.SONGS)
    assert rows() == ['No songs yet: kits in banks 2-8 are copied here']
    assert look() == [(40, 'Mine')] and rows() == ['3-09  Mine'] and 'New copies: 3-09 Mine.' in ui.library.said.cget('text')
    check_song_samples(kits, sounds)
    dev.asked.clear()
    assert look() == [] and 'No song kit has changed' in ui.library.said.cget('text')
    changed = bytearray(kits[2].body)
    changed[:16], changed[300] = b'Nightbus'.ljust(16), changed[300] ^ 1
    dev.kits[17], dev.kits[40] = bytes(changed), kits[1].body[:300] + b'\x7e' + kits[1].body[301:]
    assert look() == [(17, 'Nightbus'), (40, 'Mine')] and not [a for a in dev.asked if a[0] == 'sample']
    assert rows() == ['2-02  Nightbus', '3-09  Mine'] and len(ui.library.shelf.by_slot()[40]) == 2
    check_song_list(dev, bytes(changed))
    check_song_stops(dev, kits)
    usb.TR8S = real_device


def check_song_samples(kits, sounds):
    name, slots, meta = songs.load(ui.library.shelf.by_slot()[40][0].kit)
    assert all(np.array_equal(s[1], x) and s[2] == 22050 for s, x in zip(slots, sounds)) and slots[2] == ('909 Bass2', 27, None)
    assert t8k.kit_body(name, kits[1].tones, meta['colors'], meta['kit'])[16:0x184] == kits[1].body[16:0x184]


def check_song_list(dev, nightbus):
    # opened as it was; no longer on the TR-8S: it stays here; what was seen is known at the next start
    b = ui.library
    top = b.tree.get_children()
    assert len(b.tree.get_children(top[1])) == 1 and b.tree.set(top[1], 'dev') == 'On TR-8S'
    ui.dirty = False
    b.tree.selection_set(top[0])
    b.hear_selected()
    assert ui.picked.body() == nightbus and ui.picked.name == 'Nightbus'
    dev.kits[17] = b'----'.ljust(16) + nightbus[16:]
    assert look() == [] and b.tree.set(top[0], 'dev') == 'Only here'
    again = songs.Shelf(config.SONGS_DIR, config.SONGS_STATE)
    again.scan()
    assert again.seen == b.shelf.seen and again.stock == b.shelf.stock and again.by_slot() == b.shelf.by_slot()
    assert set(again.stock) == {16, 17}
    open(os.path.join(config.SONGS_DIR, 'damaged' + songs.EXT), 'w').close()
    b.fill()
    assert len(rows()) == 2


def check_song_stops(dev, kits):
    # it plays, is not there, or is needed for something else: said in the list, and nothing half copied
    said = lambda: ui.library.song_text
    dev.playing = True
    assert look() == [] and 'Stop the TR-8S first' in said()
    dev.playing = False
    dev.kits[50] = kits[1].body[:16] + bytes(4) + kits[1].body[20:]
    ending = threading.Event()
    slow = dev.get_data
    dev.get_data = lambda *a: ending.wait(0.01) or slow(*a)
    ui.check_songs()
    ui.stop_songs()
    assert ui.checking is None and 'later' in said() and 50 not in ui.library.shelf.by_slot()
    ui.busy = True
    ui.check_songs()
    assert ui.checking is None
    ui.busy, dev.get_data = False, slow
    assert look() == [(50, 'Mine')] and not [f for f in os.listdir(config.SONGS_DIR) if f.endswith('.tmp')]
    ui.root.after_cancel(ui.later)


def check_factory(kits):
    # a backup as factory set: its kits of built-in sounds have their own list, also when the backup is gone
    b = ui.library
    b.pick(kit_list.BACKUPS)
    path = b.backups[0]
    b.tree.selection_set(f'd:backup|{path}')
    b.use_as_factory()
    os.rename(path, path + '.gone')
    b.backup_kits.clear()
    b.fill()
    assert b.type == kit_list.FACTORY and b.backups == [] and rows() == ['003  Lain Is Gone', '010  Techno']
    ui.dirty = False
    b.tree.selection_set(b.tree.get_children()[0])
    b.hear_selected()
    assert ui.picked.name == 'Lain Is Gone' and ui.picked.slots[10].name == 'WoodKick' and ui.picked.body() == kits[0].body
    b.q.set('woodkick')
    b.fill()
    assert rows() == ['003  Lain Is Gone']
    b.q.set('')


add_window.AddWindow.ask = answer
check_names()
kept_as = check_files()
check_again(*kept_as)
check_new_copy(*kept_as)
check_outputs(kept_as[1])
check_slot_map(kept_as[1])
check_failures(kept_as[0])
check_tags(kept_as[1])
check_leaving_groups()
check_closing()
check_shortcuts()
check_other()
in_backup = check_backup()
check_built_in(in_backup)
check_audition(in_backup)
check_sampler()
check_notes()
check_midi_in(in_backup)
check_songs(in_backup)
check_factory(in_backup)
config.KITS_DIR = kept_dir

root.destroy()
print('OK')
