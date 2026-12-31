"""What all tests share: the app's code on the path, its files in a temporary folder (never the user's), a kit file to read
and made-up samples. Import this before any of the app's modules."""
import os
import struct
import sys
import tempfile
import zlib
from types import SimpleNamespace

import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, 'src'))


def no_midi():
    raise AssertionError('a test reached for a real MIDI port')


sys.modules['rtmidi'] = SimpleNamespace(MidiIn=no_midi, MidiOut=no_midi)  # so that no test can reach a real TR-8S

import config  # noqa: E402
from kits import trash  # noqa: E402
from sound import dsp  # noqa: E402
from tr8s import backup, t8k  # noqa: E402
import kit_files  # noqa: E402
from window import quiet  # noqa: E402

quiet.hide()
trash.PROGRAM = ''  # never the user's Trash
tmp = tempfile.mkdtemp()
rng = np.random.default_rng(0)

config.SETTINGS, config.MEMORY = os.path.join(tmp, 'settings.json'), os.path.join(tmp, 'live.json')  # never the user's
config.UPLOADS = os.path.join(tmp, 'uploads.json')
config.LIBRARY = os.path.join(tmp, 'library_index.jsonl')
config.PHONE = os.path.join(tmp, 'phone.json')
config.SENT = os.path.join(tmp, 'sent.json')
config.STORED = os.path.join(tmp, 'stored.json')
config.SONGS_STATE, config.FACTORY = os.path.join(tmp, 'songs.json'), os.path.join(tmp, 'factory.json')
config.SONGS_DIR = os.path.join(tmp, 'songs')
config.KITS_DIR, config.KIT_SAMPLES = os.path.join(tmp, 'kits'), os.path.join(tmp, 'kits', 'Kit samples')
os.mkdir(config.KITS_DIR)  # as chosen by the user: the app doesn't make that one
config.KIT_PARAMS = os.path.join(tmp, 'kit_params.bin')  # as if copied from a TR-8S

if len(sys.argv) > 1:
    src = sys.argv[1]  # a kit file exported by a TR-8S
else:
    src = os.path.join(tmp, 'made up.t8k')
    noise = np.random.default_rng(1).integers(-9000, 9000, (5000, 1), dtype='<i2')
    noise[-1] = 0  # ends on the zero line, like the TR-8S's own samples: must pass through bit for bit
    kit_files.write(src, 'made up', [(f'smp{i}', noise, 44100) for i in range(11)], kit=bytes(1312))
name, slots, meta = t8k.read(src)
open(config.KIT_PARAMS, 'wb').write(meta['kit'])


def device_state(free_s, n_tones=0, user_kits=0):
    """A TR-8S state shaped like tr8s_usb.TR8S.read_all() returns it."""
    return dict(version=('3.00', '0CB8'), storage=dict(free_bytes=int(free_s * 88200), longest_free=0),
                tones=[dict(id=624 + i, name='x', size=10, channels=1) for i in range(n_tones)],
                kits=[dict(id=k, name=f'K{k}', tones=[624] + [27] * 10 if k < user_kits else [27] * 11)
                      for k in range(128)])


def wav(*path, seconds=0.05, level=0.1):
    p = os.path.join(tmp, *path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    sf.write(p, rng.uniform(-level, level, (int(44100 * seconds), 1)), 44100)
    return p


def make_pack():
    """A pack without kits. Returns its folder."""
    pack = os.path.join(tmp, 'My Pack')
    for rel in ['Kicks/k1.wav', 'Kicks/k2.wav', 'Hats/Closed/ch1.wav', 'Hats/Open/oh1.wav', 'Stabs/stab1.wav', 'notes.txt']:
        os.makedirs(os.path.dirname(os.path.join(pack, rel)), exist_ok=True)
        if rel.endswith('.wav'):
            sf.write(os.path.join(pack, rel), rng.uniform(-0.1, 0.1, (4410, 1)), 44100)
        else:
            open(os.path.join(pack, rel), 'w').close()
    return pack


def all_files(folder):
    return [os.path.join(d, f) for d, _, files in os.walk(folder) for f in files]


def make_backup(path, kits):
    """A TR-8S backup with these kits: {slot: (name, tone ids)}; user sample 624 is stereo, 625 mono."""
    chunk = lambda tag, body: b''.join(kit_files.chunk(tag, 1, 1, body))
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
