"""The drafts: kits that are being built, each in a file of its own in the library folder, with a copy of its samples. The app
saves them by itself. No window code."""
import functools
import json
import os
import zipfile
from typing import NamedTuple

import config
from config import PROJ_EXT
from kits import keep
from sound.dsp import safe


class Draft(NamedTuple):
    path: str
    name: str
    changed: float  # when


def folder():
    return os.path.join(config.KITS_DIR, keep.DRAFTS)


def is_draft(path):
    return isinstance(path, str) and os.path.dirname(path) == folder()


def new_path(name):
    """Where a new draft goes. The file keeps this name, also when the kit gets another one."""
    stem, n = safe(name.strip()) or 'NEW KIT', 1
    while os.path.exists(path := os.path.join(folder(), f'{stem}{f" {n}" if n > 1 else ""}{PROJ_EXT}')):
        n += 1
    return path


def listed():
    """The drafts, the one that changed last first."""
    try:
        paths = [e.path for e in os.scandir(folder()) if e.name.endswith(PROJ_EXT) and not e.name.startswith('.')]
        found = [Draft(p, _name(p, os.path.getmtime(p)), os.path.getmtime(p)) for p in paths]
    except OSError:  # there are none yet, or the drive is not connected
        return []
    return sorted(found, key=lambda d: (-d.changed, d.path))


@functools.lru_cache(maxsize=None)
def _name(path, _):
    try:
        with zipfile.ZipFile(path) as z:
            return json.loads(z.read('project.json'))['name']
    except (OSError, ValueError, KeyError, zipfile.BadZipFile):
        return os.path.basename(path)[:-len(PROJ_EXT)]  # a click on it says what is wrong
