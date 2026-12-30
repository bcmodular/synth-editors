"""Moving the library to another folder: nothing is lost, also when that fails, and the app goes on with the moved files."""
import dataclasses
import json
import os
import shutil
from tkinter import filedialog, messagebox

from bench import all_files, src, tmp  # first: it sets the paths
from the_app import said, ui
import config
from kits import keep, pad_kit, relocate

answers = {}  # what the next question gets
ask = lambda *a, **k: (said.append(a[1]), answers.pop('ask', True))[1]
messagebox.askyesno = messagebox.askokcancel = ask
messagebox.showinfo = messagebox.showerror = lambda *a, **k: said.append(a[1])


def content(folder):
    return {os.path.relpath(p, folder): open(p, 'rb').read() for p in all_files(folder)}


def put(*path, text='x'):
    path = os.path.join(*path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        f.write(text)
    return path


def choose(folder):
    filedialog.askdirectory = lambda **k: folder
    said.clear()
    ui.choose_library()
    return ' '.join(said)


def fill():
    """A library with a kit, a song, a draft and an opened kit's samples, and two files that are not the app's."""
    old = config.KITS_DIR
    ui.put_on_pads(pad_kit.load(src))
    ui.samples_to_files(ui.on_pads())
    kit = os.path.join(old, 'AB ONE.tr8proj')
    dataclasses.replace(ui.on_pads(), kept=keep.Kept('AB', 'AB ONE')).write(kit)
    put(old, 'Songs', '2-01 Song.tr8song')
    put(old, 'Drafts', 'idea.tr8proj')
    put(old, 'For SD card', 'AB ONE.t8k')
    put(old, 'my notes.txt')
    ui.sent.slots = {5: dict(path=kit, mark='m', name='AB ONE', tones=[1])}
    ui.uploads.files = {ui.uploads.key(ui.slots[0].src): [dict(id=624)], '/elsewhere/a.wav': [dict(id=625)]}
    ui.history.append(([dict(s.__dict__) for s in ui.slots], 'x', None, ui.kit, None))
    return old, kit


def check_where():
    # a folder of its own, unless the one picked is empty, a library, or has the app's name
    full = os.path.dirname(put(tmp, 'music', 'a.wav'))
    own = os.path.join(full, config.APP)
    assert relocate.destination(full) == own and relocate.destination(own) == own
    os.makedirs(os.path.join(tmp, 'empty'))
    assert relocate.destination(os.path.join(tmp, 'empty')) == os.path.join(tmp, 'empty')
    assert relocate.within(os.path.join(own, 'x'), full) and not relocate.within(full + ' 2', full)
    os.symlink(full, os.path.join(tmp, 'link'))
    assert relocate.within(os.path.join(tmp, 'link', 'new'), full)


def check_refused(old):
    before = content(old)
    assert choose('') == '' and config.KITS_DIR == old
    assert 'already' in choose(old) and 'already' in choose(os.path.join(old, 'Songs')) and content(old) == before
    answers['ask'] = False
    assert 'Move the library' in choose(os.path.join(tmp, 'no')) and config.KITS_DIR == old and content(old) == before
    assert not os.path.exists(os.path.join(tmp, 'no'))


def check_failures(old):
    # a copy that fails halfway, one that comes out different, and settings that can't be saved: all as it was
    before, new, real = content(old), os.path.join(tmp, 'fails'), shutil.copy2
    calls = []

    def full(a, b):
        calls.append(a)
        if len(calls) == 3:
            put(b, text='half')
            raise OSError('disk full')
        real(a, b)

    def damaged(a, b):
        put(b, text='other')

    def no_settings():
        raise OSError('no settings')

    for copy, save, why in ((full, None, 'disk full'), (damaged, None, 'not the same'), (real, no_settings, 'no settings')):
        shutil.copy2 = copy
        if save:
            ui.save_settings = save
        assert why in choose(new), said
        assert config.KITS_DIR == old and content(old) == before and not all_files(new), why
    shutil.copy2 = real
    del ui.save_settings


def check_move(old, kit):
    new, before = os.path.join(tmp, 'moved', config.APP), content(old)
    text = choose(new)
    mine = {'For SD card/AB ONE.t8k', 'my notes.txt'}
    assert config.KITS_DIR == new and content(new) == {f: b for f, b in before.items() if f not in mine}
    assert set(content(old)) == mine and 'Other files' in text  # what is not the app's stays
    check_records(new, os.path.join(new, os.path.basename(kit)))
    return new


def check_records(new, now):
    assert ui.sent.slots[5]['path'] == now and json.load(open(config.SENT))['5']['path'] == now
    assert ui.uploads.key(ui.slots[0].src) in ui.uploads.files and '/elsewhere/a.wav' in ui.uploads.files
    for src in [s.src for s in ui.slots] + [p['src'] for p in ui.history[-1][0]] + ui.kit:
        assert src.startswith(new) and os.path.exists(src)
    # a kit saved before the move finds its samples; the next start uses the folder
    assert all(s.src.startswith(new) and os.path.exists(s.src) for s in pad_kit.load(now).slots)
    assert ui.library.shelf.folder == os.path.join(new, 'Songs') and ui.load_settings()['library'] == new


def check_other_library(first):
    # a folder with a library is used as it is; nothing goes with it
    other = os.path.dirname(put(tmp, 'other', 'CD TWO.tr8proj'))
    before = content(first), content(other)
    assert 'has a library already' in choose(other) and config.KITS_DIR == other
    assert (content(first), content(other)) == before and not ui.history and ui.kept is None
    choose(first)
    assert config.KITS_DIR == first


def check_away(folder):
    # a drive that is not connected: nothing is made there, and the sent kits are remembered
    away = folder + ' away'
    os.rename(folder, away)
    ui.library.pick(ui.library.type)
    assert ui.library.tree.item('d:none', 'text') == 'The library folder is not connected'
    assert not ui.add_to_library() and not os.path.exists(folder) and ui.sent.slots
    ui.check_songs()
    assert not ui.checking and not os.path.exists(folder)
    ui.slots[0].src = None
    ui.samples_to_files(ui.on_pads())
    assert not os.path.exists(folder)
    answers['ask'] = False
    assert 'is not connected' in choose(os.path.join(tmp, 'anew')) and config.KITS_DIR == folder
    os.rename(away, folder)
    ui.library.pick(ui.library.type)
    assert not ui.library.tree.exists('d:none')


def check_usual(folder):
    # back in the usual place: no setting is needed, and that folder is made when it is not there
    config.USUAL_KITS_DIR = os.path.join(tmp, 'usual', config.APP)
    choose(config.USUAL_KITS_DIR)
    assert ui.load_settings()['library'] is None and not os.path.exists(folder)
    assert os.path.exists(os.path.join(config.USUAL_KITS_DIR, 'AB ONE.tr8proj'))


check_where()
old, kit = fill()
check_refused(old)
check_failures(old)
new = check_move(old, kit)
check_other_library(new)
check_away(new)
check_usual(new)
