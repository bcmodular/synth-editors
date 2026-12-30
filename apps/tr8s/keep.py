"""The library of finished kits: a kit's group, its short code, the names it gives the sounds, and the files it is kept as.
No window code.

The TR-8S has one list of samples for all kits and doesn't record which kit a sample came from, so the names carry the
kit's code: '808C1 BD DECAY' is on a pad, '808C1+ COWBELL' is a spare (a sound of the kit folder that is not). A kit of
built-in sounds only has no code: it is kept as a project under its own name."""
import json
import os
import re
import zipfile
from typing import NamedTuple

import sounds
import t8k
from config import PROJ_EXT
from dsp import safe

# the groups: kits are sorted by how they sound, not by genre, as many suit several genres
BANKS = ['1 Clean machines', '2 Processed machines', '3 Real drums', '4 Everything else']
FOR_SD = 'For SD card'  # in each group's folder: the files to copy to the card's EXPORT/KIT
DRAFTS = 'Drafts'  # kits that are being built
APART = {'Kit samples', DRAFTS, 'Songs'}  # the app's own folders next to the groups
NAME_MAX, CODE_MAX = 16, 7  # names on the TR-8S; a code leaves room for a sound after it, with its + and space
# words of a pack's name that say nothing about it
PLAIN = {'from', 'mars', 'the', 'and', 'kit', 'kits', 'wav', 'samples'}


class Kept(NamedTuple):
    """Where a kit is kept and as what. title: the kit's name on the TR-8S, starting with its code.
    code '': a kit of built-in sounds only."""
    bank: str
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


def clean_bank(text):
    """The bank as a folder name, or '' when it cannot be one."""
    bank = re.sub(r'[^\w &-]', '', text).strip()
    return '' if bank in APART | {FOR_SD} else bank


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

def banks(folder):
    """The groups to choose from: the usual ones, and any other folder of kits there is."""
    mine = sorted(e.name for e in os.scandir(folder) if e.is_dir() and not e.name.startswith('.')) \
        if os.path.isdir(folder) else []
    return BANKS + [b for b in mine if b not in BANKS and b not in APART]


class Found(NamedTuple):
    """A kit in the library. group: '' for one beside the groups."""
    group: str
    name: str
    path: str


def library(folder):
    """The kits in the library: the projects, and the kit files that have none, such as those of the spares."""
    found = {'.t8k': {}, PROJ_EXT: {}}
    for d, inside, files in os.walk(folder):
        if d == folder:
            inside[:] = [i for i in inside if i not in APART]
        group = '' if d == folder else os.path.relpath(d, folder).split(os.sep)[0]
        for ending, kits in found.items():
            names = [f[:-len(ending)] for f in files if f.endswith(ending)]
            kits.update({(group, n): Found(group, n, os.path.join(d, n + ending)) for n in names})
    kits = {**found['.t8k'], **found[PROJ_EXT]}  # a project takes the place of its kit file
    return sorted(kits.values(), key=lambda k: (k.group, k.name.upper()))


def used_codes(folder, ending):
    """{code: kit name} of the projects kept so far."""
    projects = [os.path.join(d, f) for d, _, files in os.walk(folder) for f in files if f.endswith(ending)]
    codes = {project_code(p): os.path.basename(p)[:-len(ending)] for p in projects}
    return {code: name for code, name in codes.items() if code}


def project_code(path):
    """The code a project was kept with, or '' without one."""
    try:
        with zipfile.ZipFile(path) as z:
            return (json.loads(z.read('project.json')).get('kept') or ['', ''])[1]
    except (OSError, ValueError, KeyError, zipfile.BadZipFile):
        return ''  # damaged: no reason to stop the next kit


def project_file(folder, kept, ending):
    return os.path.join(folder, kept.bank, safe(kept.title) + ending)


def kit_file(folder, kept):
    return os.path.join(folder, kept.bank, FOR_SD, f'{kept.title}.t8k')


def spares_title(kept, n):
    return f'{kept.code}+ SPARES' + (f' {n + 1}' if n else '')


def spares_file(folder, kept, n):
    return os.path.join(folder, kept.bank, FOR_SD, f'{spares_title(kept, n)}.t8k')


def remove_old(folder, kept, new):
    """A kit has moved to another group or has another name: remove its files of before, now that the new ones are there."""
    if kept.bank != new.bank:
        n = 0
        while os.path.exists(spares_file(folder, kept, n)):
            remove_kit(spares_file(folder, kept, n))
            n += 1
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
