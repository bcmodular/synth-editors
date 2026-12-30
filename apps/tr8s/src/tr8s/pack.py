"""Roland's packs for the TR-8S (.t8p, what UTILITY > Export > Pattern writes): the kits in them and their samples. Only
ever read, and without their patterns.

A pack has the layout of a kit file (t8k.py) with another first word: the names of its patterns, the patterns, any number of
kits, and the samples that the kits use, if any."""
import os
import struct
import zlib

from tr8s import backup, t8k

EXT = '.t8p'


def is_pack(path):
    return path.lower().endswith(EXT)


def _need(ok):
    if not ok:
        raise ValueError('The pack is damaged or not complete')


def _open(f):
    """{tag: (where its body starts, its size, checksum)}"""
    head, end = f.read(0x40), os.fstat(f.fileno()).st_size
    if head[:4] != b'T8P ':
        raise ValueError('Not a TR-8S pack (.t8p)')
    _need(len(head) == 0x40 and zlib.crc32(head[:0x3c]) == struct.unpack_from('<I', head, 0x3c)[0])
    chunks = {}
    for _ in range(struct.unpack_from('<I', head, 8)[0]):
        tag, chunk = backup.read_chunk(f)
        chunks[tag] = chunk
        _need(sum(chunk[:2]) <= end)
        f.seek(sum(chunk[:2]))
    _need(b'KIT ' in chunks and chunks[b'KIT '][1] % t8k.KIT_SIZE == 0)
    return chunks


def _tones(f, chunks):
    """The names of its samples."""
    data = backup.read_body(f, chunks[b'TONE']) if b'TONE' in chunks else b''
    return [backup.ascii_text(data[at:at + 16]) for at in range(0, len(data), backup.TONE_SIZE)]


def kits(path):
    """The kits in a pack (backup.Kit; slot: their place in it), without empty ones. The file itself has only the names of
    its samples: those of built-in sounds are in the .txt that comes with it."""
    with open(path, 'rb') as f:
        chunks = _open(f)
        data, names = backup.read_body(f, chunks[b'KIT ']), _tones(f, chunks)
    listed, found = backup.listed_sounds(path), []
    for k in range(len(data) // t8k.KIT_SIZE):
        body = data[k * t8k.KIT_SIZE:][:t8k.KIT_SIZE]
        tones = t8k.kit_tones(body)
        _need(max(tones) < t8k.USER_TONE + len(names))
        sounds = [names[t - t8k.USER_TONE] if t >= t8k.USER_TONE else listed.get((k, i)) or f'ROM TONE {t}'
                  for i, t in enumerate(tones)]
        found.append(backup.Kit(path, k, backup.ascii_text(body[:16]), tones, sounds, body))
    return [kit for kit in found if kit.name.strip('-')]


def kit(path, place):
    """The kit at this place in a pack."""
    found = next((k for k in kits(path) if k.slot == place), None)
    _need(found)
    return found


def load(kit):
    """(name, slots, meta) of a kit in a pack, like backup.load."""
    samples = _samples(kit.path) if kit.own() else []
    slots = [samples[t - t8k.USER_TONE] if t >= t8k.USER_TONE else (name, t, None) for t, name in zip(kit.tones, kit.sounds)]
    return kit.name, slots, backup.settings(kit)


def _samples(path):
    with open(path, 'rb') as f:
        chunks = _open(f)
        tone, pcmt = (backup.read_body(f, chunks[tag]) for tag in (b'TONE', b'PCMT'))
        start, size, _ = chunks[b'WAVE']  # it has no checksum of its own
        f.seek(start)
        wave = f.read(size)
    try:
        found = t8k.read_samples(len(tone) // backup.TONE_SIZE, tone, pcmt, wave)
    except (struct.error, ValueError):
        found = []
    _need(found)
    return [(name.rstrip(' \0'), audio, rate) for name, audio, rate in found]
