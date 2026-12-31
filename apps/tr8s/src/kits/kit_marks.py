"""The tags of a kit folder, whether it is a favourite, hidden or reviewed, and what Shuffle put on its pads: in a small file inside the
folder, so they go where it goes.
Those of the kits in a pack (.t8p) are in such a file beside the pack."""
import json
import os
import threading
import unicodedata
from typing import NamedTuple

from tr8s import pack

PACKED = 'packs'  # in the file: {pack: {kit: its marks}}
PADS = 'pads'  # in the file: {pad: sample}
LOCK = threading.RLock()  # held from reading a file until it is written: the phone's marks come in on another thread
FILE = 'tr8s-kit.json'  # not a hidden file: those are easily lost in copying and cleaning up


class Marks(NamedTuple):
    tags: tuple = ()
    favourite: bool = False
    hidden: bool = False  # left out of the list, or grey; never a favourite too
    reviewed: bool = False  # listened to; the iPhone app (apps/tr8s-ios) leaves it out then, this one only shows it

    def starred(self, on):
        return self._replace(favourite=on, hidden=self.hidden and not on)

    def hide(self, on):
        return self._replace(hidden=on, favourite=self.favourite and not on)

    def decided(self, on):
        """Who makes a kit a favourite or hides it has listened to it. Taking that back does not undo the listening."""
        return self._replace(reviewed=self.reviewed or on)


def _content(folder):
    """What the file says, {} without one. ValueError: it is damaged, or something else."""
    try:
        with open(os.path.join(folder, FILE), encoding='utf-8') as f:
            content = json.load(f)
    except FileNotFoundError:
        return {}
    if not isinstance(content, dict):
        raise ValueError('it does not hold tags')
    return content


def check(folder):
    """OSError or ValueError: the file for this kit cannot be read, so it must not be written either."""
    packed = _in_pack(folder)
    _content(packed[0] if packed else folder)


def _in_pack(path):
    """(folder, pack, kit) for a kit in a pack (library.KitFolder.path); None for a kit folder."""
    file, kit = os.path.split(path)
    return (*os.path.split(file), kit) if pack.is_pack(file) else None


def _inner(content, key):
    """The dict under this key; an empty one if there is none."""
    found = content.get(key)
    return found if isinstance(found, dict) else {}


def read(path):
    """The Marks of a kit folder, or of a kit in a pack; none if its file cannot be read."""
    packed = _in_pack(path)
    try:
        if packed:
            folder, file, kit = packed
            return marks_in(_inner(_inner(_inner(_content(folder), PACKED), file), kit))
        return marks_in(_content(path))
    except (OSError, ValueError):
        return Marks()


def marks_in(content):
    """The Marks in what a file says."""
    tags = content.get('tags')
    tags = [t for t in tags if isinstance(t, str) and t.strip()] if isinstance(tags, list) else []
    marks = Marks(tuple(dict.fromkeys(tags)), hidden=content.get('hidden') is True, reviewed=content.get('reviewed') is True)
    return marks.starred(True) if content.get('favourite') is True else marks


def write(path, marks):
    """Save the Marks of a kit folder, or of a kit in a pack. Anything else in the file stays."""
    packed = _in_pack(path)
    with LOCK:
        if not packed:
            return _save(path, _marked(_content(path), marks))
        folder, file, kit = packed
        content = _content(folder)
        packs = _inner(content, PACKED)
        kits = _inner(packs, file)
        _save(folder, _with(content, PACKED, _with(packs, file, _with(kits, kit, _marked(_inner(kits, kit), marks)))))


def pads(folder):
    """{pad: sample} that Shuffle left in a kit folder (kits/shuffled.py); none if its file cannot be read."""
    try:
        return pads_in(_content(folder))
    except (OSError, ValueError):
        return {}


def pads_in(content):
    return {k: unicodedata.normalize('NFC', v) for k, v in _inner(content, PADS).items() if isinstance(v, str)}


def content(marks, pads):
    """What a file with only these says."""
    return _with(_marked({}, marks), PADS, pads)


def write_pads(folder, pads):
    with LOCK:
        _save(folder, _with(_content(folder), PADS, pads))


def _with(content, key, inner):
    """content with this under the key, or without the key if there is nothing in it."""
    return {**{k: v for k, v in content.items() if k != key}, **({key: inner} if inner else {})}


def _marked(content, marks):
    content = {k: v for k, v in content.items() if k not in Marks._fields}
    if marks.tags:
        content['tags'] = list(marks.tags)
    return {**content, **{k: True for k in ('favourite', 'hidden', 'reviewed') if getattr(marks, k)}}


def _save(folder, content):
    """Write a folder's file; one with nothing left in it is removed."""
    path = os.path.join(folder, FILE)
    if content:
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(content, f, ensure_ascii=False, indent=2)
        os.replace(path + '.tmp', path)
    elif os.path.exists(path):
        os.remove(path)
