"""Writes TR-8S kit files (.t8k; their layout is in t8k.py) for the tests to read: the app only opens them."""
import os
import struct
import zlib

from tr8s import t8k


def chunk(tag, count, item, body, body_crc=True):
    h = tag + struct.pack('<6I', 0, len(body), 0, count, item, zlib.crc32(body) if body_crc else 0)
    return h + struct.pack('<I', zlib.crc32(h)), body


def write(path, name, slots, kit=None, devid=t8k.DEVID, base=t8k.BASE, colors=t8k.DEFAULT_COLORS):
    """slots: 11 x (name, int16 array (n, ch), sample rate) or (name, rom tone id, None).
    colors: 11 indices into COLORS. Also writes the .txt."""
    tone, pcmt, wave, addr, users, ids = [], [], [], base, [], []
    for i, (sname, x, rate) in enumerate(slots):
        if isinstance(x, int):
            ids.append(x)
            continue
        t, p, data = t8k.sample_record(sname, x, rate, addr, devid)
        tone.append(t)
        pcmt.append(p)
        h = b'SMPL' + struct.pack('<II', len(data), zlib.crc32(data))
        wave += [h, struct.pack('<I', zlib.crc32(h)), data]
        ids.append(t8k.USER_TONE + len(users))
        users.append(i)
        addr += len(data)
    kit = t8k.kit_body(name, ids, colors, kit)

    c = len(users)
    if not c:  # hardware test: the TR-8S fails to read a kit without samples and then cannot write the card
        raise ValueError('A kit needs at least one sample; the TR-8S cannot read kits without audio')
    parts = [chunk(b'NAME', 1, 16, kit[:16]), chunk(b'KIT ', 1, len(kit), kit),
             chunk(b'TONE', c, 36, b''.join(tone)), chunk(b'PCMT', c, 64, b''.join(pcmt)),
             chunk(b'WAVE', c, 0, b''.join(wave), body_crc=False)]
    head = b'T8K ' + struct.pack('<3I', 0, len(parts), 0) + b' ' * 16 + devid + bytes(12)
    head += struct.pack('<I', zlib.crc32(b''.join(h for h, _ in parts)))
    head += struct.pack('<I', zlib.crc32(head))
    with open(path, 'wb') as f:
        f.write(head)
        for h, b in parts:
            f.write(h + b)

    with open(os.path.splitext(path)[0] + '.txt', 'w', encoding='ascii', errors='replace', newline='\r\n') as f:
        f.write(kit_list(name, slots, users))


def kit_list(name, slots, users):
    """The text of the .txt next to a kit file. users: the pads that have a sample."""
    nm = lambda s: t8k._name(s).decode()
    lines = ['; Kit List  Version 1.00', '', '[KIT]', f'1 = "{nm(name)}"']
    for i, (sname, x, _) in enumerate(slots):
        lines.append(f'; {t8k.SLOTS[i]} "{nm(sname)}"' + (f'\t(US {users.index(i) + 1})' if i in users else ''))
    lines += [';', '', '[USER SAMPLE TONE]'] + [f'{k + 1} = "{nm(slots[i][0])}" ;\tIMPORT' for k, i in enumerate(users)]
    return '\n'.join(lines) + '\n'
