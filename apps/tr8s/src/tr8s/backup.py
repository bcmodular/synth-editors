"""TR-8S backup files (.bin, made with UTILITY > Backup): the kits in them and the samples those use. Only ever read.

A backup has the layout of a kit file (t8k.py) with another first word: the settings, 128 patterns, 128 kits, 1024
tones (built-in ones too, by name), 1024 sample entries, and then the whole sample memory as one SMPL chunk."""
import base64
import json
import os
import re
import struct
import zlib
from typing import NamedTuple

import numpy as np

from tr8s import t8k

KITS, TONES = 128, 1024
TONE_SIZE, PCMT_SIZE = 36, 64
NEEDED = (b'KIT ', b'TONE', b'PCMT', b'SMPL')


class Kit(NamedTuple):
    """One kit of a backup. `sounds`: the name of the sound on each pad."""
    path: str
    slot: int  # 0-127
    name: str
    tones: list
    sounds: list
    body: bytes

    def own(self):
        """The pads that play one of the user's samples."""
        return [i for i, t in enumerate(self.tones) if t >= t8k.USER_TONE]


def ascii_text(data):
    return data.decode('ascii', 'replace').rstrip(' \0')


DAMAGED = 'The backup is damaged or not complete'


def _need(ok, why):
    if not ok:
        raise ValueError(why)


def _chunks(f):
    """{tag: (where its body starts, its size, checksum)}"""
    head = f.read(0x40)
    _need(head[:4] == b'TR8S' and len(head) == 0x40, 'Not a TR-8S backup')
    _need(zlib.crc32(head[:0x3c]) == struct.unpack_from('<I', head, 0x3c)[0], DAMAGED)
    out, end = {}, os.fstat(f.fileno()).st_size
    while f.tell() < end:
        tag, chunk = read_chunk(f)
        out[tag] = chunk
        _need(sum(chunk[:2]) <= end, DAMAGED)
        f.seek(sum(chunk[:2]))
    _need(set(NEEDED) <= set(out), DAMAGED)
    return out


def read_chunk(f):
    h = f.read(32).ljust(32, b'\0')
    size, memory, _, _, crc, own = struct.unpack_from('<6I', h, 8)
    _need(own == zlib.crc32(h[:28]), DAMAGED)
    if h[:4] == b'SMPL':  # the sample memory has its size in the next field
        size = memory
    return h[:4], (f.tell(), size, crc)


def read_body(f, chunk):
    start, size, crc = chunk
    f.seek(start)
    data = f.read(size)
    _need(zlib.crc32(data) == crc, DAMAGED)
    return data


def listed_sounds(path):
    """{(kit slot, pad number): name of its sound} from the .txt the TR-8S writes next to a backup. A backup made with
    older firmware lacks the names of newer sounds in the file itself."""
    try:
        with open(os.path.splitext(path)[0] + '.txt', encoding='ascii', errors='replace') as f:
            text = f.read().partition('[KIT]')[2]
    except OSError:
        return {}
    out = {}
    for number, pads in re.findall(r'^ *(\d+) = .*\n((?:; \w\w ".*\n)+)', text, re.M):
        for pad, name in re.findall(r'^; (\w\w) "(.*?)"', pads, re.M):
            if pad in t8k.SLOTS:
                out[int(number) - 1, t8k.SLOTS.index(pad)] = name.rstrip()
    return out


def kits(path):
    """The kits in a backup, without the empty ones the TR-8S names '----'."""
    with open(path, 'rb') as f:
        chunks = _chunks(f)
        body, tone = read_body(f, chunks[b'KIT ']), read_body(f, chunks[b'TONE'])
    _need((len(body), len(tone)) == (KITS * t8k.KIT_SIZE, TONES * TONE_SIZE), 'The backup has an unknown layout')
    names = {t: ascii_text(tone[t * TONE_SIZE:][:16]) for t in range(TONES)}
    bodies, listed = [body[k * t8k.KIT_SIZE:][:t8k.KIT_SIZE] for k in range(KITS)], listed_sounds(path)

    def sound(k, i, t):
        return names.get(t) or listed.get((k, i)) or f'ROM TONE {t}'

    out = [Kit(path, k, ascii_text(kit[:16]), tones := t8k.kit_tones(kit), [sound(k, i, t) for i, t in enumerate(tones)],
               kit) for k, kit in enumerate(bodies)]
    return [kit for kit in out if kit.name.strip('-')]


def write_set(path, kits):
    """Keep kits of built-in sounds as a set of their own, without the backup they are from."""
    rows = [(k.slot, k.name, k.sounds, base64.b64encode(k.body).decode()) for k in kits if not k.own()]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(rows, f)
    os.replace(path + '.tmp', path)


def read_set(path):
    with open(path, encoding='utf-8') as f:
        rows = [(slot, name, sounds, base64.b64decode(body)) for slot, name, sounds, body in json.load(f)]
    return [Kit(path, slot, name, t8k.kit_tones(body), sounds, body) for slot, name, sounds, body in rows]


def load(kit):
    """(name, slots, meta) of a kit, as t8k.read gives them for a kit file: the user's samples with their audio."""
    if not kit.own():
        return kit.name, [(name, t, None) for t, name in zip(kit.tones, kit.sounds)], settings(kit)
    with open(kit.path, 'rb') as f:
        chunks = _chunks(f)
        pcmt = read_body(f, chunks[b'PCMT'])
        slots = [(name, *_sample(f, chunks[b'SMPL'], pcmt[t * PCMT_SIZE:])) if t >= t8k.USER_TONE else (name, t, None)
                 for t, name in zip(kit.tones, kit.sounds)]
    return kit.name, slots, settings(kit)


def settings(kit):
    """What App.meta holds for this kit."""
    return dict(kit=own_settings(kit.body), colors=t8k.kit_colors(kit.body))


def own_settings(body):
    """The data of a kit on a TR-8S, marked so that t8k.kit_body keeps the settings of the pads with a user's sample."""
    out = bytearray(body)
    for i, tone in enumerate(t8k.kit_tones(body)):
        if tone >= t8k.USER_TONE:  # byte 4 is the TR-8S's own; 0 marks a pad that has its sample settings
            out[t8k.INST_OFS + i * t8k.INST_STRIDE + 4] = 0
    return bytes(out)


def _sample(f, memory, entry):
    """(int16 array (n, ch), rate) of a user sample; it sits in the backup where it sat in the TR-8S's memory."""
    left, right, _, _, end, _, rate, ch = struct.unpack_from('<7IB', entry)
    _need(rate and ch in (1, 2), 'A sample of this kit is not in the backup')
    return np.stack([_side(f, memory, address, end + 1) for address in (left, right)[:ch]], axis=1), rate


def _side(f, memory, address, frames):
    """One channel's audio."""
    start, size, _ = memory
    at = address - t8k.BASE
    _need(0 <= at <= size - frames * 2, 'A sample of this kit is not in the backup')
    f.seek(start + at)
    return np.frombuffer(f.read(frames * 2), '<i2')
