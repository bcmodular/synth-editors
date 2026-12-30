"""The library of finished kits: a kit's short code, the names it gives the sounds, and the files it is kept as.
No window code.

The TR-8S has one list of samples for all kits and doesn't record which kit a sample came from, so the names carry the
kit's code: '808C1 BD DECAY' is on a pad, '808C1+ COWBELL' is a spare (a sound of the kit folder that is not). A kit of
built-in sounds only has no code: it is kept as a project under its own name."""
import contextlib
import functools
import itertools
import json
import os
import re
import zipfile
from typing import NamedTuple

from config import PROJ_EXT
from kits import sounds
from sound.dsp import safe
from tr8s import t8k

# folders that older versions sorted the kits into
OLD_GROUPS = ['1 Clean machines', '2 Processed machines', '3 Real drums', '4 Everything else']
FOR_SD = 'For SD card'  # the files to copy to the card's EXPORT/KIT
DRAFTS = 'Drafts'  # kits that are being built
APART = {'Kit samples', DRAFTS, 'Songs'}  # the app's own folders of other things
NAME_MAX, CODE_MAX = 16, 7  # names on the TR-8S; a code leaves room for a sound after it, with its + and space
# words of a pack's name that say nothing about it
PLAIN = {'from', 'mars', 'the', 'and', 'kit', 'kits', 'wav', 'samples'}


class Kept(NamedTuple):
    """What a kit is in the library. title: the kit's name on the TR-8S, starting with its code.
    code '': a kit of built-in sounds only."""
    code: str
    title: str


def words(text):
    return re.findall(r'[A-Z0-9]+', text.upper())


def telling(text):
    return [w for w in words(text) if w.lower() not in PLAIN]


# ---- codes ----

def pack_code(pack):
    """'808 From Mars' 808, 'SP1200 From Mars' 1200, 'Drumulator From Mars' DRU, 'Vinyl Drum Machines' VDM."""
    ws = telling(pack)
    machine = next((w for w in ws if re.search(r'\d', w)), None)
    if machine:
        digits = re.sub(r'\D', '', machine)
        short = machine if len(machine) <= 4 else machine[0] + digits
        return short if len(short) <= 4 else digits[:4]
    return ''.join(w[0] for w in ws)[:4] if len(ws) > 1 else ''.join(ws)[:3]


def kit_code(pack, name):
    """A short code for a kit: its pack, the initials of its name, and the number it ends with."""
    ws, start = telling(name), pack_code(pack)
    number = str(int(ws.pop())) if ws and ws[-1].isdigit() else ''
    if not start:  # no pack to go by: more of the name itself
        start, ws = ''.join(ws)[:4], []
    return (start + ''.join(w[0] for w in ws)[:2] + number)[:CODE_MAX] or 'KIT'


def unused_code(code, used):
    """The code, or if another kit has it, with a letter after it."""
    endings = [''] + [chr(c) for c in range(ord('B'), ord('Z') + 1)]
    return next((c for e in endings if (c := code[:CODE_MAX - len(e)] + e) not in used), code)


def clean_code(text):
    return ''.join(words(text))[:CODE_MAX]


# ---- names ----

def without_code(name, code):
    """A name without the code in front of it, as it was before the kit was kept."""
    return re.sub(rf'^{re.escape(code)}\+? ', '', name.upper()) if code else name.upper()


def title(code, name):
    """The kit's name with its code: whole words, as many as fit, without what the code already says: the
    machine it starts with and the number it ends with."""
    ws = words(without_code(name, code))
    ws = drop(ws, 0, lambda w: len(w) > 1 and w in code)
    ws = drop(ws, -1, lambda w: w.isdigit() and code.endswith(str(int(w))))
    room = NAME_MAX - len(code) - 1
    return f'{code} {whole_words(ws, room)}'.strip()


def drop(ws, i, says_little):
    """The words without word i if it says little, but never without the only one."""
    return [w for w in ws if w is not ws[i]] if len(ws) > 1 and says_little(ws[i]) else ws


def whole_words(ws, room):
    while len(ws) > 1 and len(' '.join(ws)) > room:
        ws = ws[:-1]
    return ' '.join(ws)[:room]


class Names:
    """The names of a kit's sounds, each with the kit's code and no two alike: '808C1 BD DECAY C'."""

    def __init__(self, code, pack):
        self.code, self.taken = code, set()
        self.pack = telling(pack)  # left out of the names: the code says it

    def pad(self, name):
        return self.unlike(f'{self.code} ', name)

    def spare(self, name):
        return self.unlike(f'{self.code}+ ', name)

    def unlike(self, start, name):
        room = NAME_MAX - len(start)
        text = self.short(name, room)
        new, n = start + t8k.short_name(text, room).strip(), 2
        while new in self.taken:
            new, n = start + numbered(text, n, room), n + 1
        self.taken.add(new)
        return new

    def short(self, name, room):
        """The name without what says least: the pack's name, a number in front, and the letter after the sound
        ('BD A'). A name given by this before stays as it is."""
        rest = without_code(name, self.code)
        if rest != name.upper() and len(rest) <= room:
            return rest
        ws = [w for w in words(rest) if w not in self.pack] or words(rest) or ['SOUND']
        ws = drop(ws, 0, str.isdigit)
        return ' '.join(ws[:1] + ws[2:] if len(ws) > 2 and re.fullmatch('[A-Z]', ws[1]) else ws)


def numbered(text, n, room):
    """The text with a number after it, set apart from one it ends with: 'TOM LO2', 'CR7-2'."""
    short = text[:room - len(str(n))].strip()
    return f'{text[:room - len(str(n)) - 1].strip()}-{n}' if short[-1:].isdigit() else f'{short}{n}'


# ---- spares ----

def spare_kits(files):
    """The spare sounds as kits: a list of {pad: path}, each sound on the pad that suits it best."""
    left, kits = list(files), []
    while left:
        kits.append(sounds.place(left, all_of_them=True))
        left = [f for f in left if f not in kits[-1].values()]
    return kits


# ---- files ----

class Found(NamedTuple):
    """A kit in the library."""
    name: str
    path: str
    tags: tuple = ()


def library(folder):
    """The kits in the library: the projects, and the kit files that have none, such as those of the spares."""
    paths = list(kit_paths(folder))
    projects = [Found(name, path, code_and_tags(path)[1]) for name, ending, path in paths if ending == PROJ_EXT]
    names = {p.name for p in projects}
    others = [Found(name, path) for name, ending, path in paths if ending == '.t8k' and name not in names]
    return sorted(projects + others, key=lambda k: (k.name.upper(), k.path))


def kit_paths(folder):
    """(name, ending, path) of every file in the library, without the app's own folders of other things."""
    for d, inside, files in os.walk(folder):
        if d == folder:
            inside[:] = [i for i in inside if i not in APART]
        for name, ending in map(os.path.splitext, files):
            yield name, ending, os.path.join(d, name + ending)


def leave_groups(folder):
    """Older versions sorted the kits into groups: move those into the library itself. A file stays where it is when there
    is one of its name already. Returns [(old path, new path), ...]."""
    moved = []
    for group in OLD_GROUPS:
        for inside in (FOR_SD, ''):
            old, new = os.path.join(folder, group, inside), os.path.join(folder, inside)
            moved += move_files(os.path.normpath(old), os.path.normpath(new))
    return moved


def move_files(old, new):
    """Move the kits in a folder to another one, and remove the folder when nothing is left in it."""
    if not os.path.isdir(old):
        return []
    moved = []
    with contextlib.suppress(OSError):  # what could not be moved is still in the library where it is
        os.makedirs(new, exist_ok=True)
        for name in sorted(os.listdir(old)):
            there = os.path.join(new, name)
            if name.endswith((PROJ_EXT, '.t8k', '.txt')) and not os.path.exists(there):
                os.rename(os.path.join(old, name), there)
                moved.append((os.path.join(old, name), there))
        if os.listdir(old) == ['.DS_Store']:  # the Finder's
            os.remove(os.path.join(old, '.DS_Store'))
        os.rmdir(old)
    return moved


def used_codes(folder, ending):
    """{code: kit name} of the projects kept so far."""
    projects = [os.path.join(d, f) for d, _, files in os.walk(folder) for f in files if f.endswith(ending)]
    codes = {code_and_tags(p)[0]: os.path.basename(p)[:-len(ending)] for p in projects}
    return {code: name for code, name in codes.items() if code}


def of_doc(doc):
    """The Kept in a project's settings; older versions put the kit's group before it."""
    return Kept(*doc['kept'][-2:])


def code_and_tags(path):
    """The code a project was kept with, '' without one, and the tags of the kit folder it was made from."""
    return _code_and_tags(path, os.path.getmtime(path) if os.path.exists(path) else 0)


@functools.lru_cache(maxsize=None)
def _code_and_tags(path, _):
    try:
        with zipfile.ZipFile(path) as z:
            doc = json.loads(z.read('project.json'))
            return of_doc(doc).code if doc.get('kept') else '', tuple(doc.get('tags', ()))
    except (OSError, ValueError, KeyError, zipfile.BadZipFile):
        return '', ()  # damaged: no reason to stop the next kit


def project_file(folder, kept, ending):
    return os.path.join(folder, safe(kept.title) + ending)


def kit_file(folder, kept):
    return os.path.join(folder, FOR_SD, f'{kept.title}.t8k')


def spares_title(kept, n):
    return f'{kept.code}+ SPARES' + (f' {n + 1}' if n else '')


def spares_file(folder, kept, n):
    return os.path.join(folder, FOR_SD, f'{spares_title(kept, n)}.t8k')


def files_of(path):
    """All files of a kit in the library: its project, its kit file and its spares. For a kit file: just that one."""
    stem, ending = os.path.splitext(path)
    kits = [path]
    if ending == PROJ_EXT:
        kits.append(os.path.join(os.path.dirname(path), FOR_SD, os.path.basename(stem) + '.t8k'))
        kits += spares_of(path)
    files = [f for kit in kits for f in (kit, os.path.splitext(kit)[0] + '.txt')]
    return [f for f in files if os.path.exists(f)]


def spares_of(path):
    """The kit files with the spares of a project, unless another project has its code too."""
    folder, code = os.path.dirname(path), code_and_tags(path)[0]
    same = [p for _, ending, p in kit_paths(folder) if ending == PROJ_EXT and code_and_tags(p)[0] == code]
    if not code or len(same) > 1:
        return []
    paths = (spares_file(folder, Kept(code, ''), n) for n in itertools.count())
    return list(itertools.takewhile(os.path.exists, paths))


def remove_old(folder, kept, new):
    """A kit has another name: remove its files of before, now that the new ones are there."""
    if project_file(folder, kept, PROJ_EXT) != project_file(folder, new, PROJ_EXT):
        remove_kit(kit_file(folder, kept))
        remove_kit(project_file(folder, kept, PROJ_EXT))


def write_kit(path, name, pads, **settings):
    """Write a kit file aside first, so that a failed save leaves the kit file that was there."""
    aside = os.path.splitext(path)[0] + '.part.t8k'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    t8k.write(aside, name, pads, **settings)
    for ending in ('.t8k', '.txt'):
        os.replace(os.path.splitext(aside)[0] + ending, os.path.splitext(path)[0] + ending)


def remove_kit(path):
    """Remove a kit file and its .txt, or a project."""
    for file in (path, os.path.splitext(path)[0] + '.txt'):
        if os.path.exists(file):
            os.remove(file)
