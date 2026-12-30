"""Writes TR-8S kit files (.t8k; their layout is in t8k.py) and packs (.t8p) for the tests to read: the app only opens them."""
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
    users, ids = [], []
    for i, (sname, x, rate) in enumerate(slots):
        if isinstance(x, int):
            ids.append(x)
            continue
        ids.append(t8k.USER_TONE + len(users))
        users.append(i)
    kit = t8k.kit_body(name, ids, colors, kit)

    if not users:  # hardware test: the TR-8S fails to read a kit without samples and then cannot write the card
        raise ValueError('A kit needs at least one sample; the TR-8S cannot read kits without audio')
    write_file(path, b'T8K ', [chunk(b'NAME', 1, 16, kit[:16]), chunk(b'KIT ', 1, len(kit), kit),
                               *sample_chunks([slots[i] for i in users], devid, base)], devid)
    write_list(path, kit_list(name, slots, users))


def sample_chunks(samples, devid=t8k.DEVID, base=t8k.BASE):
    """samples: (name, int16 array (n, ch), sample rate) of each."""
    tone, pcmt, wave, addr = [], [], [], base
    for name, x, rate in samples:
        t, p, data = t8k.sample_record(name, x, rate, addr, devid)
        tone.append(t)
        pcmt.append(p)
        h = b'SMPL' + struct.pack('<II', len(data), zlib.crc32(data))
        wave += [h, struct.pack('<I', zlib.crc32(h)), data]
        addr += len(data)
    c = len(samples)
    return [chunk(b'TONE', c, 36, b''.join(tone)), chunk(b'PCMT', c, 64, b''.join(pcmt)),
            chunk(b'WAVE', c, 0, b''.join(wave), body_crc=False)]


def write_pack(path, bodies, samples=(), names=None):
    """bodies: the data of its kits. samples: as for sample_chunks. names: {(kit, pad): sound}, for its .txt."""
    parts = [chunk(b'NAME', 1, 16, b'A pattern       '), chunk(b'PTN ', 1, 64, bytes(64)),
             chunk(b'KIT ', len(bodies), t8k.KIT_SIZE, b''.join(bodies)), *(sample_chunks(samples) if samples else [])]
    write_file(path, b'T8P ', parts, t8k.DEVID)
    if names is not None:
        lines = ['[PATTERN]', '[KIT]']
        for k, body in enumerate(bodies):
            lines.append(f'{k + 1:2} = "{body[:16].decode()}"\t; used in Pattern 1')
            lines += [f'; {pad} "{names[k, i]:16}"' for i, pad in enumerate(t8k.SLOTS) if (k, i) in names]
            lines.append(';')
        write_list(path, '\n'.join(lines))


def write_file(path, word, parts, devid):
    head = word + struct.pack('<3I', 0, len(parts), 0) + b' ' * 16 + devid + bytes(12)
    head += struct.pack('<I', zlib.crc32(b''.join(h for h, _ in parts)))
    head += struct.pack('<I', zlib.crc32(head))
    with open(path, 'wb') as f:
        f.write(head)
        for h, b in parts:
            f.write(h + b)


def write_list(path, text):
    """The .txt beside the file."""
    with open(os.path.splitext(path)[0] + '.txt', 'w', encoding='ascii', errors='replace', newline='\r\n') as f:
        f.write(text)


def kit_list(name, slots, users):
    """The text of the .txt next to a kit file. users: the pads that have a sample."""
    nm = lambda s: t8k._name(s).decode()
    lines = ['; Kit List  Version 1.00', '', '[KIT]', f'1 = "{nm(name)}"']
    for i, (sname, x, _) in enumerate(slots):
        lines.append(f'; {t8k.SLOTS[i]} "{nm(sname)}"' + (f'\t(US {users.index(i) + 1})' if i in users else ''))
    lines += [';', '', '[USER SAMPLE TONE]'] + [f'{k + 1} = "{nm(slots[i][0])}" ;\tIMPORT' for k, i in enumerate(users)]
    return '\n'.join(lines) + '\n'
