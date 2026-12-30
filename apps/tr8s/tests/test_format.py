"""Kit files, the kit data sent over USB, and the USB protocol. No window."""
import json
import os

import numpy as np

from bench import HERE, meta, name, rng, slots, src, tmp  # first: it sets the paths
import config
import kit_files
from kits import slot
from tr8s import t8k
from tr8s import tr8s_usb as usb

with open(os.path.join(HERE, 'package.json'), encoding='utf-8') as f:
    assert json.load(f)['version'] == config.VERSION  # the packaged app shows the first, the window the second


# USB protocol encoding (Roland SysEx), checked against addresses from Roland's own TR-8S config
assert usb.enc7(624, 2) == [4, 112] and usb.dec7([4, 112]) == 624 and usb.nibbles([0, 2, 7, 0]) == 0x270
assert usb.offset(usb.offset(usb.TONE_CATEGORY[0], usb.BLOCK, 685), [0]) == [0x35, 45, 0, 0x10]  # US 62 category
assert usb.offset(usb.offset(usb.KIT_TONE[0], usb.BLOCK, 6), [0x01, 0x00], 10) == [0x10, 6, 26, 0]  # kit 7, RC
assert usb.offset(usb.UTILITY, [usb.COMMAND['deleteTone']]) == [0x50, 0, 0, 0x24]
blob = os.urandom(1312)
assert usb.unpack7(usb.pack7(list(blob))) == blob and usb.pack7([0x80, 1, 0xff]) == [0b101, 0, 1, 0x7f]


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


out = os.path.join(tmp, os.path.basename(src))
kit_files.write(out, name, slots, **meta)
assert open(out, 'rb').read() == open(src, 'rb').read(), 't8k mismatch'
txt = os.path.splitext(src)[0] + '.txt'
if os.path.exists(txt):
    assert open(out[:-4] + '.txt', 'rb').read() == open(txt, 'rb').read(), 'txt mismatch'

rng = np.random.default_rng(0)
mono, stereo = rng.integers(-32768, 32767, (1000, 1), dtype='<i2'), rng.integers(-32768, 32767, (300000, 2), dtype='<i2')
new = [('kick', mono, 44100), ('snare', stereo, 22050), ('rom', 0x10, None)] + [(f's{i}', mono, 44100) for i in range(8)]
colors = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
kit_files.write(os.path.join(tmp, 'new.t8k'), 'my kit', new, kit=meta['kit'], colors=colors)
try:  # no kit parameters ship with the app: a kit file needs an opened kit's or the TR-8S's
    kit_files.write(os.path.join(tmp, 'x.t8k'), 'x', new)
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
