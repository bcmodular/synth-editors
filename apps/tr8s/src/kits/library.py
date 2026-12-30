"""The kit folders (an index of their samples) and the TR-8S memory snapshot. No UI here."""
import json
import os
import re
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from typing import NamedTuple

import soundfile as sf

from kits import sounds
from kits.kit_marks import Marks, read as read_marks
from kits.sounds import TYPE_NAMES, categorize  # noqa: F401  (used by the window)
from tr8s import pack, t8k

EXTS = ('.wav', '.aif', '.aiff', '.flac')
PACK = 'Pack'  # the type of a pack (.t8p) in the index; instead of its length it has [place, name, samples] of each kit
BYTES_PER_SECOND = 44100 * 2
# TR-8S user sample memory (Roland's own figures, confirmed live: free + used blocks = this): every sample takes
# whole 128 KB blocks (1.49 s mono), so even a 0.1 s hat costs 1.49 s.
CAPACITY, BLOCK_BYTES = 0x03300000, 0x20000
DEVICE_SECONDS, DEVICE_SAMPLES, DEVICE_KITS = CAPACITY / BYTES_PER_SECOND, 400, 128


def cost(nbytes):
    """Memory a sample of nbytes really takes on the TR-8S."""
    return -(-nbytes // BLOCK_BYTES) * BLOCK_BYTES


class Item(NamedTuple):
    """A sample in the kit folders."""
    path: str
    type: str
    secs: float


class KitFolder(NamedTuple):
    """A folder holding the sounds of one drum kit, or a kit of a pack (.t8p): the pack counts as a folder with folders."""
    path: str
    root: str
    name: str
    pack: str
    files: list
    marks: Marks = Marks()
    packed: tuple = None  # (the pack's file, the kit's place in it, how many samples it has)

    @property
    def root_name(self):
        return os.path.basename(self.root)

    @property
    def samples(self):
        """How many it has."""
        return self.packed[2] if self.packed else len(self.files)

    @property
    def inside(self):
        """Its path inside the root."""
        return self.path[len(self.root):].strip(os.sep)


class Library(NamedTuple):
    items: list = []
    kits: list = []  # KitFolder


INDEX_VERSION = 2  # 1: also had a fingerprint of each file
KIT_NAME = re.compile(r'\bkits?\b|\bdrum racks?\b', re.I)
KIT_SIZES = range(5, 41)  # more files than this in one folder: several kits together, or not a kit
KIT_LIBRARY = 0.75  # when this part of a root's folders are kits, all of them are: also those with only congas, say
# folders with a pack's samples repeated for one sampler or program
FOR_A_SAMPLER = re.compile(r'maschine|\bmpc ?(?:live|x|one|1000|2000|2500|5000|500)|kontakt|ableton|reason|logic|exs|battery|'
                           r'presets|elektron|sampler|\b16[ -]?bit', re.I)


class Cancelled(Exception):
    """A newer scan was asked for."""


def _probe(path):
    """The length of an audio file in seconds, or the kits of a pack; None if it cannot be read."""
    try:
        if pack.is_pack(path):
            return [[kit.slot, kit.name, len(set(kit.tones[i] for i in kit.own()))] for kit in pack.kits(path)]
        return round(sf.info(path).duration, 4)
    except (RuntimeError, OSError, ValueError):
        return None


def _type(path):
    return PACK if pack.is_pack(path) else sounds.categorize(path)


class Index:
    """The library folders as last read, kept on disk: only new and changed files are opened again. `folders` is
    {root: {folder: [[name, size, mtime, secs, type], ...]}}. Everything here runs outside the window's
    thread, so it only returns new data. It is written folder by folder: one big json.dump would hold up the
    pattern player."""

    def __init__(self, path):
        self.path, self.folders = path, {}

    def load(self):
        try:
            with open(self.path, encoding='utf-8') as f:
                head = json.loads(next(f))
                if head['version'] in (1, INDEX_VERSION):
                    self.folders = self._read(f, head['version'], old_types=head['rules'] != sounds.RULES_VERSION)
        except (OSError, ValueError, KeyError, IndexError, StopIteration, TypeError):
            pass  # missing or damaged: read the folders again

    @staticmethod
    def _read(lines, version, old_types):
        """`folders` from the lines after the first; the types again if the rules for them have changed."""
        folders = {}
        for line in lines:
            root, folder, files = json.loads(line)
            for e in files:
                if version == 1:
                    del e[4]
                if old_types:
                    e[4] = _type(os.path.join(folder, e[0]))
            folders.setdefault(root, {})[folder] = files
        return folders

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
        self.done = 0
        with ThreadPoolExecutor(4) as pool:
            for root in roots:
                if os.path.exists(root):
                    changed |= self._update_root(root, pool, progress, cancelled)
        if changed:
            self.save()

    def _update_root(self, root, pool, progress, cancelled):
        """Read one root again. Returns whether anything changed."""
        old, new, changed = self.folders[root], {}, False
        for folder, files in _walk(root):
            if cancelled():
                self.folders[root] = {**old, **new}  # keep what was read
                self.save()
                raise Cancelled
            before = old.get(folder, ())
            new[folder] = _entries(folder, files, before, pool)
            changed |= new[folder] != list(before)
            self.done += len(files)
            progress(self.done)
        self.folders[root] = new
        return changed or len(new) != len(old)

    def library(self, roots):
        """What the window shows, from the last read of these roots and the tags in the kit folders."""
        found = _Listing()
        for root in roots:
            found.add_root(root, self.folders.get(root, {}))
        return found.library()


def _entries(folder, files, before, pool):
    """The index entries of a folder's files, [name, size, mtime] each. Only what is new or changed is opened."""
    known = {e[0]: e for e in before}
    same = {(e[0], *e[1:3]) for e in before}
    fresh = [e for e in files if tuple(e) not in same]
    probed = pool.map(lambda e: _probe(os.path.join(folder, e[0])), fresh)
    found = {e[0]: [*e, p, _type(os.path.join(folder, e[0]))] for e, p in zip(fresh, probed)}
    return [found.get(e[0]) or known.get(e[0]) or e + [None, 'Other'] for e in files]


class _Folder:
    """A folder of the index. files: (path, seconds, type) of its samples."""

    def __init__(self, path, root, files):
        self.path, self.root, self.files = path, root, files
        self.inside = path[len(root):]
        self.sampler = bool(FOR_A_SAMPLER.search(self.inside))

    def kit(self):
        """It as a KitFolder, whatever is in it."""
        parts = self.inside.strip(os.sep).split(os.sep)
        name = re.sub(r'^\d+\. ', '', os.path.basename(self.path))
        return KitFolder(self.path, self.root, name, parts[0] if len(parts) > 1 else os.path.basename(self.root),
                         [p for p, _, _ in self.files])

    def found_kit(self):
        """A KitFolder if its samples are the sounds of one kit: the folder says so, or it holds a kick, a snare or clap,
        and a hat."""
        hits = _Folder(self.path, self.root, [f for f in self.files if not sounds.is_loop(os.path.basename(f[0]))])
        if len(hits.files) not in KIT_SIZES or sounds.is_loop(self.inside):
            return None
        kinds = {kind for _, _, kind in hits.files}
        return hits.kit() if _whole(kinds) or _named(self.inside.strip(os.sep).split(os.sep), kinds) else None


def _folders(root, new):
    """The folders that have samples. new: {folder: (path, seconds, type) of its files}"""
    samples = {path: [f for f in files if f[2] != PACK] for path, files in new.items()}
    return [_Folder(path, root, files) for path, files in samples.items() if files]


def _packed(root, files):
    """The kits of the packs among a folder's files, (path, its kits, PACK) each, as KitFolders."""
    return [KitFolder(os.path.join(file, f'{place + 1:03d} {name.replace(os.sep, "-")}'), root, name,
                      os.path.splitext(os.path.basename(file))[0], [], packed=(file, place, samples))
            for file, kits, kind in files if kind == PACK for place, name, samples in kits]


class _Listing:
    """A Library in the making, root by root."""

    def __init__(self):
        self.items, self.kits, self.seen = [], [], set()

    def add_root(self, root, folders):
        new = {path: self._unseen(path, entries) for path, entries in folders.items()}
        self.kits += [kit for files in new.values() for kit in _packed(root, files)]
        found = _folders(root, new)
        for folder in found:
            self.items += [Item(path, kind, secs) for path, secs, kind in folder.files]
        kits = self._kits(found)
        self.kits += [f.kit() for f in found] if len(kits) >= KIT_LIBRARY * len(found) else kits

    def _unseen(self, folder, entries):
        """(path, seconds, type) of the samples not listed yet: one in two roots (one inside the other) is listed once."""
        files = [(os.path.join(folder, name), secs, kind) for name, _, _, secs, kind in entries if secs is not None]
        files = [f for f in files if f[0] not in self.seen]
        self.seen.update(path for path, _, _ in files)
        return files

    @staticmethod
    def _kits(folders):
        """The kits among a root's folders. One that is there twice, for another sampler or at another bit depth, is listed
        once, and then not the one for a sampler."""
        kits = {}  # {names and lengths: (KitFolder, is it for a sampler?)}
        for folder in folders:
            kit = folder.found_kit()
            key = tuple(sorted((os.path.basename(p).lower(), round(s, 2)) for p, s, _ in folder.files))
            better = key not in kits or kits[key][1] > folder.sampler
            if kit and better:
                kits[key] = kit, folder.sampler
        return [kit for kit, _ in kits.values()]

    def library(self):
        kits = [k._replace(marks=read_marks(k.path)) for k in self.kits]
        return Library(self.items, sorted(kits, key=lambda k: (k.pack.lower(), k.path)))


def _walk(root):
    """(folder, [[name, size, mtime], ...]) for every folder under root holding samples or packs, in name order."""
    todo = [root]
    while todo:
        folder = todo.pop()
        try:
            files, inside = _scan(folder)
        except OSError:
            continue  # no permission, or gone meanwhile
        todo += sorted(inside, reverse=True)
        if files:
            yield folder, sorted(files)


def _scan(folder):
    """([name, size, mtime] of the samples and packs, paths of the folders) directly in a folder."""
    files, inside = [], []
    with os.scandir(folder) as found:
        for e in found:
            if e.name.startswith(('.', '__MACOSX')):  # hidden files, and macOS's '._' companions
                continue
            if e.is_dir(follow_symlinks=False):
                inside.append(e.path)
            elif e.name.lower().endswith((*EXTS, pack.EXT)):
                st = e.stat()
                files.append([e.name, st.st_size, st.st_mtime])
    return files, inside


def _whole(kinds):
    return all(kinds & part for part in ({'Kick'}, {'Snare', 'Clap', 'Rim'}, {'Closed hat', 'Open hat'}))


def _named(parts, kinds):
    return any(KIT_NAME.search(p) for p in parts[-2:]) and kinds & set(sounds.DRUMS)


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
        self.save()

    def moved(self, old, new):
        """The samples in a folder are in another one now."""
        old, new = self.key(old) + os.sep, self.key(new) + os.sep
        self.files = {new + p[len(old):] if p.startswith(old) else p: v for p, v in self.files.items()}
        self.save()

    def save(self):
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
        if not state:
            return list(versions)
        facts = lambda t: tuple(t[k] for k in ('id', 'name', 'size', 'channels'))
        there = {facts(t) for t in state['tones']}
        return [v for v in versions if facts(v) in there]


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
