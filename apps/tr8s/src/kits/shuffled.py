"""Which sample Shuffle put on which pad of a kit folder: kept in the folder (kit_marks), so the kit loads that way again, also in the
iPhone app (apps/tr8s-ios). Only the pads that differ from how the app itself places the kit's samples."""
import os
import unicodedata
from typing import NamedTuple

from kits import kit_marks, sounds
from tr8s import t8k


class Loaded(NamedTuple):
    """The kit folder on the pads, and what is kept in it: {pad: a file, from the folder's path}."""
    path: str
    pads: dict


def differ(one, other):
    """Is it the same kit folder, shuffled in another way?"""
    return bool(one and other) and one.path == other.path and one.pads != other.pads


def inside(folder, path):
    """A sample's name in the file, the same on every computer: 'Kicks/BD 1.wav'."""
    return unicodedata.normalize('NFC', os.path.relpath(path, folder).replace(os.sep, '/'))


def choices(pad, src, kind, by_type):
    """The samples that Shuffle may put on a pad with this sample of this kind, of those in {type: paths}: the same type, or if there
    are none, a similar one."""
    same = dict.fromkeys((kind, sounds.PAD_TYPES[pad]))
    near = [p for k in same for p in _same_height(pad, src, by_type.get(k, []))]
    return near or [p for k in sounds.SIMILAR.get(pad, ()) for p in by_type.get(k, [])]


def _same_height(pad, src, paths):
    """Low toms stay low: those named as this pad's height, or else those whose name does not say."""
    want = src and sounds.height(src) or pad
    height = {p: sounds.height(p) if sounds.categorize(p) == 'Tom' else want for p in paths}
    return [p for p in paths if height[p] == want] or [p for p in paths if height[p] is None]


def load(kit):
    """(Loaded, {pad index: path}) for a library.KitFolder. A sample that is not in the kit any more doesn't count."""
    kept = kit_marks.pads(kit.path)
    files = {inside(kit.path, p): p for p in kit.files}
    shuffled = {t8k.SLOTS.index(pad): files[name] for pad, name in kept.items() if pad in t8k.SLOTS and name in files}
    return Loaded(kit.path, kept), {**sounds.place(kit.files), **shuffled}


def keep(loaded, files, i, sample):
    """Keep that pad i now has this sample; as the app places it, there is nothing to keep. Returns the new Loaded."""
    if os.path.commonpath([loaded.path, sample]) != loaded.path:
        return loaded
    own = sounds.place(files).get(i)
    with kit_marks.LOCK:
        pads = {k: v for k, v in kit_marks.pads(loaded.path).items() if k != t8k.SLOTS[i]}
        if own != sample:
            pads[t8k.SLOTS[i]] = inside(loaded.path, sample)
        kit_marks.write_pads(loaded.path, pads)
    return loaded._replace(pads=pads)
