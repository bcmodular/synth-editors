"""The list of kits for the iPhone app (apps/tr8s-ios): which sample goes on which pad, and which ones Shuffle may put there. So the
rules for placing samples stay in this app. No window code."""
from collections import defaultdict

from kits import library as lib
from kits import shuffled, sounds
from tr8s import t8k

_entries = {}  # {kit folder: (its files, its entry)}: placing a thousand kits takes seconds


def folders(library):
    """{the kit's name on the phone, its path in the folder that was added: library.KitFolder}. The phone cannot read packs."""
    found = {}
    for kit in (k for k in library.kits if not k.packed):
        name = shuffled.inside(kit.root, kit.path)
        found[f'{kit.root_name}/{name}' if name in found else name] = kit
    return found


def entry(name, kit):
    """A kit as it is in the list."""
    files, made = _entries.get(kit.path, (None, None))
    if files != kit.files:
        made = _placed(kit)
        _entries[kit.path] = kit.files, made
    return dict(folder=name, **made)


def _placed(kit):
    pads = sounds.place(kit.files)
    spares = {i: _spares(kit.files, pad, pads.get(i)) for i, pad in enumerate(t8k.SLOTS)}
    name = lambda path: shuffled.inside(kit.path, path)
    return dict(pads={t8k.SLOTS[i]: name(path) for i, path in sorted(pads.items())},
                spares={t8k.SLOTS[i]: [name(path) for path in paths] for i, paths in spares.items() if paths})


def _spares(files, pad, own):
    """What Shuffle may put on this pad, also what is on another one now: it may be shuffled away from there."""
    by_type = defaultdict(list)
    for path in files:
        if path != own:
            by_type[lib.categorize(path)].append(path)
    return shuffled.choices(pad, own, lib.categorize(own) if own else sounds.PAD_TYPES[pad], by_type)
