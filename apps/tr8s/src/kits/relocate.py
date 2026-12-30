"""Moving the library to another folder: the kits, the songs, the drafts and the samples of opened kits. No window code.
Everything is copied and compared first; the old files go only when the app uses the new ones."""
import contextlib
import filecmp
import os
import shutil

from config import APP, PROJ_EXT
from kits import keep

FINDER = '.DS_Store'


def files(folder):
    """What the app has in its library folder, as paths inside it. Anything else there is not the app's to move."""
    found = []
    for d, _, names in os.walk(folder):
        inside = os.path.relpath(d, folder)
        own = inside.split(os.sep)[0] in keep.APART
        found += [os.path.normpath(os.path.join(inside, n)) for n in names if own or n.endswith(PROJ_EXT)]
    return sorted(f for f in found if os.path.basename(f) != FINDER)


def is_library(folder):
    """Only looks at the folder itself: it may be one with thousands of samples."""
    return any(n.endswith(PROJ_EXT) or n in keep.APART for n in _names(folder))


def destination(picked):
    """The folder for the library when this one is picked: one of its own in it, unless it is empty or meant for it."""
    picked = os.path.normpath(picked)
    fits = os.path.basename(picked) == APP or is_library(picked) or not set(_names(picked)) - {FINDER}
    return picked if fits else os.path.join(picked, APP)


def _names(folder):
    try:
        return os.listdir(folder)
    except FileNotFoundError:
        return []


def within(path, folder):
    """Is this the folder, or in it? Also by way of links, and when only the case differs."""
    path = os.path.realpath(path)
    while not _same(path, folder):
        path, below = os.path.dirname(path), path
        if path == below:
            return False
    return True


def _same(path, folder):
    with contextlib.suppress(FileNotFoundError):
        return os.path.samefile(path, folder)
    return False


def copy(old, new):
    """Copy the library's files, and compare them. Returns them. When that fails, the copies are removed again."""
    found, made = files(old), []
    there = [f for f in found if os.path.exists(os.path.join(new, f))]
    if there:
        raise FileExistsError(f'{there[0]} is in that folder already')
    fresh = not os.path.exists(new)
    try:
        os.makedirs(new, exist_ok=True)
        for f in found:
            made.append(f)
            _copy_file(os.path.join(old, f), os.path.join(new, f))
    except OSError:
        remove(new, made)
        if fresh:
            with contextlib.suppress(OSError):
                os.rmdir(new)
        raise
    return found


def _copy_file(source, target):
    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.copy2(source, target)
    if not filecmp.cmp(source, target, shallow=False):
        raise OSError(f'The copy of {os.path.basename(source)} is not the same')


def remove(folder, found):
    """Remove these files and the folders they leave empty. Returns what could not be removed."""
    left = []
    for f in found:
        try:
            os.remove(os.path.join(folder, f))
        except FileNotFoundError:
            pass
        except OSError:
            left.append(f)
    inside = {d for f in found for d in _above(f)}
    for d in sorted(inside, key=len, reverse=True):
        clear(os.path.join(folder, d))
    return left


def _above(f):
    """The folders a file is in, inside the library."""
    while f := os.path.dirname(f):
        yield f


def clear(folder):
    """Remove a folder that has nothing in it, but maybe a file of the Finder's."""
    with contextlib.suppress(OSError):
        if os.listdir(folder) == [FINDER]:
            os.remove(os.path.join(folder, FINDER))
        os.rmdir(folder)
