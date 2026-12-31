"""Which kits of the library were sent to which kit slots of the TR-8S, and in which version. No window code."""
import contextlib
import json
import os
import zipfile
import zlib


def mark(path):
    """What a kit in a file comes down to: another mark is another version."""
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:  # what is in it, not when it was written
            return ' '.join(f'{e.filename}:{e.CRC:08x}' for e in z.infolist())
    with open(path, 'rb') as f:
        return f'{zlib.crc32(f.read()):08x}'


class Sent:
    def __init__(self, path):
        self.path, self.slots, self.marks = path, {}, {}  # slots: {kit slot: its kit}; marks: {(path, time): mark}
        with contextlib.suppress(OSError, ValueError, AttributeError), open(path, encoding='utf-8') as f:
            self.slots = {int(k): kit for k, kit in json.load(f).items()}

    def save(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        with open(self.path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(self.slots, f)
        os.replace(self.path + '.tmp', self.path)

    def add(self, path, kit):
        """The kit in this file was sent. kit: what the TR-8S says is in the slot now ({id, name, tones})."""
        self.slots[kit['id']] = dict(path=path, mark=self.mark(path), name=kit['name'], tones=kit['tones'], set_up=True)
        self.save()

    def set_up(self, slot, path):
        """Did this kit get its setup (tr8s/kit_setup.py) when it was sent to this slot? Older versions did not send one."""
        was = self.slots.get(slot, {})
        return was.get('path') == path and was.get('set_up', False)

    def moved(self, old, new):
        """A kit's file has another name now."""
        self.moved_all({old: new})

    def moved_all(self, paths):
        """paths: {old: new}"""
        for kit in self.slots.values():
            kit['path'] = paths.get(kit['path'], kit['path'])
        self.save()

    def forget(self, paths):
        """These kits are no longer in the library."""
        self.slots = {k: kit for k, kit in self.slots.items() if kit['path'] not in paths}
        self.save()

    def mark(self, path):
        """The kit's mark now; read again only when its file changed. None: it is gone."""
        try:
            key = path, os.stat(path).st_mtime_ns
            if key not in self.marks:
                self.marks[key] = mark(path)
            return self.marks[key]
        except (OSError, zipfile.BadZipFile):
            return None

    def there(self, state):
        """{kit slot: (path, is it the version of now?)} of the kits that are still where they were sent, by what the
        last read (state) says. Without those whose file is not there now."""
        out = {}
        for k in (state or {}).get('kits', []):
            was = self.slots.get(k['id'])
            same = was and (was['name'], was['tones']) == (k['name'], k['tones'])
            if same and os.path.exists(was['path']):
                out[k['id']] = was['path'], was['mark'] == self.mark(was['path'])
        return out
