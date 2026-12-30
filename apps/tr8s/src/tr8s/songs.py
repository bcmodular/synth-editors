"""Copies of the song kits on the TR-8S, kept on this computer: each kit as the TR-8S gives it, and its samples. A kit that
has changed gets a new copy beside the old ones. The TR-8S is only read. No window code."""
import contextlib
import hashlib
import io
import json
import os
import struct
import time
import zipfile
from typing import NamedTuple

import numpy as np

from sound.dsp import safe
from tr8s import backup, t8k

EXT = '.tr8song'
SLOTS = range(16, 127)  # banks 2-8, but for the last pad (kit 128): that one is for trying kits. Bank 1: starters
LARGEST = 1 << 26  # bytes: the TR-8S's whole sample memory


class Stopped(Exception):
    """Something else needs the TR-8S."""


class Song(NamedTuple):
    """One copy of a kit."""
    kit: backup.Kit
    read: float  # when
    mark: str  # what its settings and samples come down to: another mark is another version
    samples: dict  # {tone id: what the TR-8S says about that sample}


def place(slot):
    """Kit slot 0-127 as bank and pad: '2-03'."""
    return f'{slot // 16 + 1}-{slot % 16 + 1:02d}'


def read(path):
    with zipfile.ZipFile(path) as z:
        doc, body = json.loads(z.read('song.json')), z.read('kit.bin')
    kit = backup.Kit(path, doc['slot'], doc['name'], t8k.kit_tones(body), doc['sounds'], body)
    return Song(kit, doc['read'], doc['mark'], {int(t): s for t, s in doc['samples'].items()})


def load(kit):
    """(name, slots, meta) of a copied kit, like backup.load."""
    with zipfile.ZipFile(kit.path) as z:
        rates = {int(t): s['rate'] for t, s in json.loads(z.read('song.json'))['samples'].items()}

        def pad(tone, name):
            if tone < t8k.USER_TONE:
                return name, tone, None
            if f'{tone}.npy' not in z.namelist():
                raise ValueError(f'{name} was not on the TR-8S any more when this kit was copied')
            return name, np.load(io.BytesIO(z.read(f'{tone}.npy')), allow_pickle=False), rates[tone]

        slots = [pad(t, name) for t, name in zip(kit.tones, kit.sounds)]
    return kit.name, slots, backup.settings(kit)


def mark(body, samples=()):
    """See Song.mark. Leaves out what the TR-8S changes by itself: byte 4 of each pad, and where a sample sits."""
    body = bytearray(body)
    for i in range(len(t8k.SLOTS)):
        body[t8k.INST_OFS + i * t8k.INST_STRIDE + 4] = 0
    return hashlib.sha1(bytes(body) + b''.join(tone + pcmt[8:] for tone, pcmt in samples)).hexdigest()


class Shelf:
    """The folder with the copies, and what was in each kit slot at the last check."""

    def __init__(self, folder, state):
        self.folder, self.state, self.songs = folder, state, {}  # songs: {path: Song}
        self.seen, self.stock, self.checked = {}, None, None
        with contextlib.suppress(OSError, ValueError, KeyError, AttributeError), open(state, encoding='utf-8') as f:
            doc = json.load(f)
            self.seen, self.stock = ({int(k): m for k, m in doc[part].items()} for part in ('seen', 'stock'))
            self.checked = doc['checked']

    def save(self):
        os.makedirs(os.path.dirname(self.state), exist_ok=True)
        with open(self.state + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(dict(seen=self.seen, stock=self.stock, checked=self.checked), f)
        os.replace(self.state + '.tmp', self.state)

    def scan(self):
        """Read the copies that are new in the folder. A damaged one is left out."""
        paths = [os.path.join(self.folder, f) for f in _names(self.folder) if f.endswith(EXT)]
        self.songs = {p: s for p, s in list(self.songs.items()) if p in paths}
        for p in paths:
            if p not in self.songs:
                with contextlib.suppress(OSError, ValueError, KeyError, zipfile.BadZipFile):
                    self.songs[p] = read(p)

    def by_slot(self):
        """{slot: its copies, the newest first}"""
        out = {}
        for song in sorted(self.songs.values(), key=lambda s: -s.read):
            out.setdefault(song.kit.slot, []).append(song)
        return dict(sorted(out.items()))

    def there(self, song):
        """Was it in its slot, just like this, at the last check?"""
        return self.seen.get(song.kit.slot) == song.mark

    def add(self, kit, found, audio):
        """Write a new copy. found: Check.samples of this kit; audio: {tone id: int16 array (n, ch)}."""
        now = time.time()
        doc = dict(name=kit.name, slot=kit.slot, read=now, sounds=kit.sounds,
                   mark=mark(kit.body, found.values()), samples={t: describe(*s) for t, s in found.items()})
        stamp = time.strftime('%Y-%m-%d %H%M%S', time.localtime(now))
        path = os.path.join(self.folder, f'{place(kit.slot)} {safe(kit.name)} {stamp}{EXT}')
        while os.path.exists(path):  # an earlier copy is never replaced
            path = path[:-len(EXT)] + '+' + EXT
        os.makedirs(self.folder, exist_ok=True)
        with zipfile.ZipFile(path + '.tmp', 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('song.json', json.dumps(doc))
            z.writestr('kit.bin', kit.body)
            for t, x in audio.items():
                buf = io.BytesIO()
                np.save(buf, x)
                z.writestr(f'{t}.npy', buf.getvalue())
        os.replace(path + '.tmp', path)
        self.songs[path] = read(path)
        return self.songs[path]


def _names(folder):
    try:
        return os.listdir(folder)
    except OSError:
        return []


def describe(tone, pcmt):
    """What song.json says about a sample. entry: the same for the same sample in the same place."""
    return dict(name=backup.ascii_text(tone[:16]), rate=struct.unpack_from('<I', pcmt, 24)[0], entry=(tone + pcmt).hex())


class Known(NamedTuple):
    """What the backups on this computer tell about the kits on the TR-8S."""
    stock: set  # marks of kits that are not songs, for the first check
    names: dict  # {tone id: name} of built-in sounds

    @classmethod
    def of(cls, kits):
        return cls({mark(k.body) for k in kits if not k.own()},
                   {t: name for k in kits for t, name in zip(k.tones, k.sounds)})


class Check:
    """One look at the song kits of a TR-8S (tr8s_usb.TR8S)."""

    def __init__(self, dev, shelf, known, stop=lambda: False):
        self.dev, self.shelf, self.known, self.stop = dev, shelf, known, stop
        self.entries = {}  # {tone id: its TONE and PCMT entry}

    def run(self, progress=lambda part: None):
        """Copy the kits that are new or changed. Returns the copies. What was copied before a stop is kept."""
        first, stock, seen, new = self.shelf.stock is None, {}, {}, []
        self.shelf.scan()
        latest = {slot: songs[0].mark for slot, songs in self.shelf.by_slot().items()}
        for n, slot in enumerate(SLOTS):
            progress(n / len(SLOTS))
            body = self.get('kit', slot)
            found = self.samples(body)
            seen[slot] = now = mark(body, found.values())
            if first and now in self.known.stock:
                stock[slot] = now
            if not self.is_song(body, now, stock if first else self.shelf.stock, slot) or latest.get(slot) == now:
                continue
            new.append(self.copy(slot, body, found))
        self.shelf.seen, self.shelf.checked = seen, time.time()
        self.shelf.stock = stock if first else self.shelf.stock
        self.shelf.save()
        return new

    def keep(self, slot):
        """Copy the kit in this slot, unless it is empty or this computer has it."""
        body = self.get('kit', slot)
        found = self.samples(body)
        now = mark(body, found.values())
        self.shelf.scan()
        have = self.known.stock | {song.mark for song in self.shelf.songs.values()}
        if self.is_song(body, now, {}, slot) and now not in have:
            self.copy(slot, body, found)

    @staticmethod
    def is_song(body, now, stock, slot):
        """Not an empty kit ('----'), and not the one that was there before there were songs."""
        return bool(backup.ascii_text(body[:16]).strip('- ')) and stock.get(slot) != now

    def get(self, *what):
        if self.stop():
            raise Stopped
        return self.dev.get_data(*what)

    def samples(self, body):
        """{tone id: (TONE entry, PCMT entry)} of the user's samples in a kit."""
        own = [t for t in dict.fromkeys(t8k.kit_tones(body)) if t >= t8k.USER_TONE]
        for t in own:
            if t not in self.entries:
                self.entries[t] = self.get('tone', t), self.get('pcmTone', t)
        return {t: self.entries[t] for t in own}

    def copy(self, slot, body, found):
        audio = {t: x for t, entry in found.items() if (x := self.audio(*entry)) is not None}
        names = {**self.known.names, **{t: backup.ascii_text(tone[:16]) for t, (tone, _) in found.items()}}
        tones = t8k.kit_tones(body)
        sounds = [names.get(t, f'ROM TONE {t}') for t in tones]
        return self.shelf.add(backup.Kit('', slot, backup.ascii_text(body[:16]), tones, sounds, body), found, audio)

    def audio(self, tone, pcmt):
        """The audio of a sample: from an earlier copy that has it, else from the TR-8S. None: it is not there. It is read in
        one go: the TR-8S refuses to send a part from the middle of a sample (hardware test)."""
        left, right, _, _, end, _, _, ch = struct.unpack_from('<7IB', pcmt)
        if ch not in (1, 2) or (end + 1) * 2 > LARGEST:
            return None
        copied = self.copied((tone + pcmt).hex())
        if copied is not None:
            return copied
        size = (end + 1) * 2
        if ch == 1 or right == left + size:
            data = self.get('sample', left, size * ch)
        else:
            data = self.get('sample', left, size) + self.get('sample', right, size)
        return np.frombuffer(data, '<i2').reshape(ch, -1).T.copy()

    def copied(self, entry):
        for path, song in list(self.shelf.songs.items()):  # the window may add to them meanwhile
            for t, sample in song.samples.items():
                if sample['entry'] == entry:
                    with zipfile.ZipFile(path) as z:
                        return np.load(io.BytesIO(z.read(f'{t}.npy')), allow_pickle=False)
        return None
