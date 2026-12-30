"""The tags of a kit folder, and whether it is a favourite or hidden: in a small file inside the folder, so they go where it goes."""
import json
import os
from typing import NamedTuple

FILE = 'tr8s-kit.json'  # not a hidden file: those are easily lost in copying and cleaning up
TAGS = ['Clean', 'Processed', 'Acoustic']  # to start with: any other tag can be made


class Marks(NamedTuple):
    tags: tuple = ()
    favourite: bool = False
    hidden: bool = False  # left out of the list; never a favourite too

    def starred(self, on):
        return self._replace(favourite=on, hidden=self.hidden and not on)

    def hide(self, on):
        return self._replace(hidden=on, favourite=self.favourite and not on)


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


def read(folder):
    """The Marks of a kit folder; none if its file cannot be read."""
    try:
        content = _content(folder)
    except (OSError, ValueError):
        return Marks()
    tags = content.get('tags')
    tags = [t for t in tags if isinstance(t, str) and t.strip()] if isinstance(tags, list) else []
    marks = Marks(tuple(dict.fromkeys(tags)), hidden=content.get('hidden') is True)
    return marks.starred(True) if content.get('favourite') is True else marks


def write(folder, marks):
    """Save the Marks of a kit folder. Anything else in its file stays; a file with nothing left in it is removed."""
    path = os.path.join(folder, FILE)
    content = {k: v for k, v in _content(folder).items() if k not in Marks._fields}
    if marks.tags:
        content['tags'] = list(marks.tags)
    content.update({k: True for k in ('favourite', 'hidden') if getattr(marks, k)})
    if content:
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(content, f, ensure_ascii=False, indent=2)
        os.replace(path + '.tmp', path)
    elif os.path.exists(path):
        os.remove(path)
