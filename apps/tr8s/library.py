"""Sample library (folder index, ready-made kits) and the TR-8S memory snapshot. No UI here."""
import hashlib
import json
import os
import re
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from typing import NamedTuple

import soundfile as sf

import sounds
import t8k
from sounds import TYPE_NAMES, categorize  # noqa: F401  (used by the window)

EXTS = ('.wav', '.aif', '.aiff', '.flac')
BYTES_PER_SECOND = 44100 * 2
# TR-8S user sample memory (Roland's own figures, confirmed live: free + used blocks = this): every sample takes
# whole 128 KB blocks (1.49 s mono), so even a 0.1 s hat costs 1.49 s.
CAPACITY, BLOCK_BYTES = 0x03300000, 0x20000
DEVICE_SECONDS, DEVICE_SAMPLES, DEVICE_KITS = CAPACITY / BYTES_PER_SECOND, 400, 128


def cost(nbytes):
    """Memory a sample of nbytes really takes on the TR-8S."""
    return -(-nbytes // BLOCK_BYTES) * BLOCK_BYTES


class Item(NamedTuple):
    """A library sample. `copy`: the same recording is also elsewhere in the library, and that one is listed instead
    when searching (packs repeat their samples for each sampler and in 'essential' collections)."""
    path: str
    root: str
    rel: str  # path inside the root
    type: str
    secs: float
    copy: bool = False


class KitFolder(NamedTuple):
    """A folder holding the sounds of one drum kit."""
    path: str
    root: str
    name: str
    pack: str
    files: list


class Library(NamedTuple):
    items: list = []
    kits: list = []  # KitFolder
    kit_files: list = []  # .t8k and project files
    folders: dict = {}  # {(root, folder inside it): [[sub-folder names], first item, end item]}, for the folder tree


INDEX_VERSION = 1
KIT_NAME = re.compile(r'\bkits?\b|\bdrum racks?\b', re.I)
KIT_SIZES = range(5, 41)  # more files than this in one folder: several kits together, or not a kit
# folders with a pack's samples repeated for one sampler or program
FOR_A_SAMPLER = re.compile(r'maschine|\bmpc ?(?:live|x|one|1000|2000|2500|5000|500)|kontakt|ableton|reason|logic|exs|battery|'
                           r'presets|elektron|sampler|\b16[ -]?bit', re.I)
BITS = re.compile(r'[ _-]*\b(?:16|24)[ -]?bit\b', re.I)


class Cancelled(Exception):
    """A newer scan was asked for."""


def _probe(path, size):
    """(length in seconds, fingerprint) of an audio file; seconds is None if it cannot be read."""
    try:
        secs = round(sf.info(path).duration, 4)
        with open(path, 'rb') as f:
            f.seek(size // 2)
            return secs, hashlib.blake2b(f.read(4096), digest_size=8).hexdigest()
    except (RuntimeError, OSError):
        return None, ''


class Index:
    """The library folders as last read, kept on disk: only new and changed files are opened again. `folders` is
    {root: {folder: [[name, size, mtime, secs, fingerprint, type], ...]}}. Everything here runs outside the window's
    thread, so it only returns new data. It is written folder by folder: one big json.dump would hold up the
    pattern player."""

    def __init__(self, path, kit_exts=()):
        self.path, self.kit_exts, self.folders = path, kit_exts, {}

    def load(self):
        try:
            with open(self.path, encoding='utf-8') as f:
                head = json.loads(next(f))
                if head['version'] != INDEX_VERSION:
                    return
                folders = {}
                for line in f:
                    root, folder, files = json.loads(line)
                    if head['rules'] != sounds.RULES_VERSION:
                        for e in files:
                            e[5] = sounds.categorize(os.path.join(folder, e[0]))
                    folders.setdefault(root, {})[folder] = files
                self.folders = folders
        except (OSError, ValueError, KeyError, IndexError, StopIteration, TypeError):
            pass  # missing or damaged: read the folders again

    def save(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            f.write(json.dumps(dict(version=INDEX_VERSION, rules=sounds.RULES_VERSION)) + '\n')
            for root, folders in self.folders.items():
                for folder, files in folders.items():
                    f.write(json.dumps([root, folder, files]) + '\n')
        os.replace(tmp, self.path)

    def update(self, roots, progress=lambda n: None, cancelled=lambda: False):
        """Read the roots again and save. A root that is not there now (a drive not plugged in) keeps its last list."""
        changed = list(self.folders) != list(roots)
        self.folders = {r: self.folders.get(r, {}) for r in roots}
        done = 0
        with ThreadPoolExecutor(4) as pool:
            for root in roots:
                if not os.path.exists(root):
                    continue
                old, new = self.folders[root], {}
                for folder, files in _walk(root, self.kit_exts):
                    if cancelled():
                        self.folders[root] = {**old, **new}  # keep what was read
                        self.save()
                        raise Cancelled
                    known = {e[0]: e for e in old.get(folder, ())}
                    fresh = [e for e in files if e[0].lower().endswith(EXTS) and
                             (e[0] not in known or known[e[0]][1:3] != e[1:3])]
                    found = dict(zip((e[0] for e in fresh),
                                     pool.map(lambda e: _probe(os.path.join(folder, e[0]), e[1]), fresh)))
                    changed |= bool(fresh) or [e[:3] for e in files] != [e[:3] for e in old.get(folder, ())]
                    new[folder] = [
                        e + [*found[e[0]], sounds.categorize(os.path.join(folder, e[0]))] if e[0] in found else
                        known.get(e[0]) or e + [None, '', 'Other'] for e in files]
                    done += len(files)
                    progress(done)
                changed |= len(new) != len(old)
                self.folders[root] = new
        if changed:
            self.save()

    def library(self, roots):
        """What the window shows, from the last read of these roots."""
        items, kits, kit_files, tree, seen, first, same = [], [], [], {}, set(), {}, {}
        plain, for_a_sampler = set(), []  # to pair a pack's sampler versions with its plain samples
        for root in roots:
            top = os.path.dirname(root) if root.lower().endswith(EXTS) else root
            for folder, files in self.folders.get(root, {}).items():
                sampler = bool(FOR_A_SAMPLER.search(folder[len(top):]))
                pack, paths, start = BITS.sub('', folder[len(top):].strip(os.sep).split(os.sep)[0]), [], len(items)
                for name, size, _, secs, mark, kind in files:
                    path = os.path.join(folder, name)
                    if path in seen:  # a file in two roots (one inside the other) is listed once
                        continue
                    seen.add(path)
                    if name.lower().endswith(self.kit_exts):
                        kit_files.append(path)
                    if secs is None:
                        continue
                    paths.append((path, secs, kind))
                    key = name.lower(), size, mark
                    other = first.get(key)
                    copy = other is not None
                    if copy and other[1] and not sampler:  # the plain copy is the one to list
                        items[other[0]] = items[other[0]]._replace(copy=True)
                        copy = False
                    if not copy:
                        first[key] = len(items), sampler
                    version = pack, name.lower(), round(secs, 3)
                    if sampler:
                        for_a_sampler.append((len(items), version))
                    else:
                        plain.add(version)
                    items.append(Item(path, root, path[len(top) + 1:], kind, secs, copy))
                if len(items) > start and top != root:
                    tree[root, ''] = [[], start, len(items)]
                elif len(items) > start:
                    _add_folder(tree, root, folder[len(top) + 1:])[1:] = start, len(items)
                kit = _kit(folder, root, top, paths)
                if kit:  # the same names and lengths: the same kit, for another sampler or at another bit depth
                    key = tuple(sorted((os.path.basename(p).lower(), round(s, 2)) for p, s, _ in paths))
                    if key not in same or (same[key][1] and not sampler):
                        same[key] = kit, sampler
        for i, version in for_a_sampler:
            if version in plain:
                items[i] = items[i]._replace(copy=True)
        kits = sorted((k for k, _ in same.values()), key=lambda k: (k.pack.lower(), k.path))
        return Library(items, kits, kit_files, tree)


def _add_folder(tree, root, rel):
    """The tree entry of a folder, added under its parents if it is new."""
    if (root, rel) not in tree:
        tree[root, rel] = [[], 0, 0]
        if rel:
            _add_folder(tree, root, os.path.dirname(rel))[0].append(os.path.basename(rel))
    return tree[root, rel]


def _walk(root, kit_exts):
    """(folder, [[name, size, mtime], ...]) for every folder under root holding samples or kit files, in name order.
    A root that is a single file gives just that file."""
    if os.path.isfile(root):
        st = os.stat(root)
        yield os.path.dirname(root), [[os.path.basename(root), st.st_size, st.st_mtime]]
        return
    todo = [root]
    while todo:
        folder, files, inside = todo.pop(), [], []
        try:
            with os.scandir(folder) as found:
                for e in found:
                    if e.name.startswith(('.', '__MACOSX')):  # hidden files, and macOS's '._' companions
                        continue
                    if e.is_dir(follow_symlinks=False):
                        inside.append(e.path)
                    elif e.name.lower().endswith(EXTS + tuple(kit_exts)):
                        st = e.stat()
                        files.append([e.name, st.st_size, st.st_mtime])
        except OSError:
            continue  # no permission, or gone meanwhile
        todo += sorted(inside, reverse=True)
        if files:
            yield folder, sorted(files)


def _kit(folder, root, top, files):
    """A KitFolder if these (path, seconds, type) are the sounds of one kit: the folder says so, or it holds a kick,
    a snare or clap, and a hat."""
    files = [(p, kind) for p, _, kind in files if not sounds.is_loop(os.path.basename(p))]
    if len(files) not in KIT_SIZES or sounds.is_loop(folder[len(top):]):
        return None
    kinds, parts = {k for _, k in files}, folder[len(top):].strip(os.sep).split(os.sep)
    whole = 'Kick' in kinds and kinds & {'Snare', 'Clap', 'Rim'} and kinds & {'Closed hat', 'Open hat'}
    named = any(KIT_NAME.search(p) for p in parts[-2:]) and kinds & set(sounds.DRUMS)
    if not (whole or named):
        return None
    name = re.sub(r'^\d+\. ', '', os.path.basename(folder))
    return KitFolder(folder, root, name, parts[0] if len(parts) > 1 else os.path.basename(top), [p for p, _ in files])


SAMPLE_ROOT_MAX = 256  # TR-8S manual: up to 256 loose files directly in ROLAND\TR-8S\SAMPLE


def sd_root(d):
    """The ROLAND\\TR-8S folder for a folder the user picked (the card, ROLAND, or TR-8S itself), or None."""
    for root in (os.path.join(d, 'ROLAND', 'TR-8S'), os.path.join(d, 'TR-8S'), d):
        if os.path.basename(os.path.normpath(root)).upper() == 'TR-8S' and os.path.isdir(root):
            return os.path.normpath(root)
    return None


class Uploads:
    """Which library files are on the TR-8S and with which pad settings: one entry per version sent (the TR-8S
    stores a sample again if any marker, fade or other setting differs). Checked against the live state, so a
    sample deleted on the TR-8S simply stops counting."""

    def __init__(self, path):
        self.path = path
        try:
            with open(path, encoding='utf-8') as f:
                self.files = json.load(f)
        except (OSError, ValueError):
            self.files = {}

    @staticmethod
    def key(src):
        return os.path.normcase(os.path.abspath(src))

    def add(self, src, params, tone):
        """Remember that `src` with pad `params` is sample `tone` (a read_tone result) on the TR-8S."""
        versions = [v for v in self.files.get(self.key(src), []) if v['params'] != params and v['id'] != tone['id']]
        versions.append(dict(params=params, id=tone['id'], name=tone['name'], size=tone['size'],
                             channels=tone['channels']))
        self.files[self.key(src)] = versions
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(self.files, f)
        os.replace(tmp, self.path)

    def on_device(self, src, state):
        """Versions of `src` that are still on the TR-8S (all remembered ones if it was never read)."""
        versions = self.files.get(self.key(src)) if src else None
        if not versions:  # most library files were never sent: skip building the lookup for them
            return []
        tones = {t['id']: t for t in state['tones']} if state else None
        return [v for v in versions
                if tones is None or (v['id'] in tones and all(tones[v['id']][k] == v[k] for k in
                                                              ('name', 'size', 'channels')))]


class Snapshot:
    """The last live read of the TR-8S over USB (tr8s_usb.TR8S.read_all), kept between sessions so the memory
    numbers are there when the TR-8S is not connected. The TR-8S itself is the truth: read it again after changes."""

    def __init__(self, path):
        self.path = path
        try:
            with open(path, encoding='utf-8') as f:
                d = json.load(f)
        except (OSError, ValueError):
            d = {}
        self.state, self.read_at = d.get('state'), d.get('read_at')

    def update(self, state):
        self.state, self.read_at = state, time.time()
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(dict(state=self.state, read_at=self.read_at), f)
        os.replace(tmp, self.path)

    def usage(self, extra=()):
        """(bytes used, samples, Counter of sample types, kits using user samples) on the TR-8S, plus `extra`
        ledger entries of a kit about to be imported. Importing a kit stores its samples again even when the
        TR-8S has them (hardware tests: two bit-identical kits each re-used only 1 of 11), so they all count."""
        used, n, types, kits = 0, 0, Counter(), 0
        if self.state:
            used = CAPACITY - self.state['storage']['free_bytes']
            n = len(self.state['tones'])
            types = Counter(categorize(t['name']) for t in self.state['tones'])
            kits = sum(1 for k in self.state['kits'] if any(t >= t8k.USER_TONE for t in k['tones']))
        return (used + sum(e['bytes'] for e in extra), n + len(extra), types + Counter(e['type'] for e in extra),
                kits + (1 if extra else 0))
