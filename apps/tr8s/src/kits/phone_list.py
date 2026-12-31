"""The list of kits that the iPhone app (apps/tr8s-ios) reads: which sample goes on which pad, and which ones Shuffle may put there.
It is in the folder the kits are in, so the rules for placing samples stay in this app. No window code."""
import contextlib
import json
import os
from collections import defaultdict

from kits import library as lib
from kits import shuffled, sounds
from tr8s import t8k

_entries = {}  # {kit folder: (its files, its entry)}: placing a thousand kits takes seconds
FILE = 'tr8s-kits.json'  # the phone also finds the folder by this name


def write(library):
    """Write the list of every folder with kits, where it changed. A folder that cannot be written to is left out: then the phone
    keeps the list it has."""
    roots = defaultdict(list)
    for kit in (k for k in library.kits if not k.packed):  # the phone cannot read packs
        roots[kit.root].append(kit)
    for root, kits in roots.items():
        with contextlib.suppress(OSError):
            _save(os.path.join(root, FILE), dict(kits=[entry(kit) for kit in kits]))


def entry(kit):
    """A kit as it is in the list."""
    files, made = _entries.get(kit.path, (None, None))
    if files != kit.files:
        made = _entry(kit)
        _entries[kit.path] = kit.files, made
    return made


def _entry(kit):
    pads = sounds.place(kit.files)
    spares = {i: _spares(kit.files, pad, pads.get(i)) for i, pad in enumerate(t8k.SLOTS)}
    name = lambda path: shuffled.inside(kit.path, path)
    return dict(folder=shuffled.inside(kit.root, kit.path),
                pads={t8k.SLOTS[i]: name(path) for i, path in sorted(pads.items())},
                spares={t8k.SLOTS[i]: [name(path) for path in paths] for i, paths in spares.items() if paths})


def _spares(files, pad, own):
    """What Shuffle may put on this pad, also what is on another one now: it may be shuffled away from there."""
    by_type = defaultdict(list)
    for path in files:
        if path != own:
            by_type[lib.categorize(path)].append(path)
    return shuffled.choices(pad, own, lib.categorize(own) if own else sounds.PAD_TYPES[pad], by_type)


def _save(path, content):
    text = json.dumps(content, ensure_ascii=False, separators=(',', ':'))
    try:
        with open(path, encoding='utf-8') as f:
            if f.read() == text:
                return  # it would be uploaded again
    except (FileNotFoundError, ValueError):
        pass
    with open(path + '.tmp', 'w', encoding='utf-8') as f:
        f.write(text)
    os.replace(path + '.tmp', path)
