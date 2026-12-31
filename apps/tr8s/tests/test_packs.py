"""Roland's packs (.t8p), with made-up ones: reading them, their kits among the kit folders, on the pads and in the library,
and heard from Build on a simulated TR-8S."""
import json
import os
from tkinter import messagebox

import numpy as np

from bench import tmp, wav  # first: it sets the paths
from the_app import fields, root, said, ui
from simulated import SimulatedTr8s, usb
import app
import config
import kit_files
from actions import audition
from kits import kit_marks, pad_kit
from sound import groove, preview
from tr8s import pack, t8k
from window import kit_list


def made(name, tones):
    """A kit as the TR-8S holds it, with settings that a new kit does not have."""
    return t8k.kit_body(name, list(tones), RED, name.ljust(16).encode() + bytes([7]) * (t8k.KIT_SIZE - 16))


audition.SWITCH = 0.001
folder, b = os.path.join(tmp, 'Packs'), ui.browser
os.makedirs(folder)
path = os.path.join(folder, 'Made Up.t8p')
RED = [3] * 11
beep = (np.sin(np.arange(9000) / 9) * 9000).astype('int16')[:, None]
bodies = [made('First', range(20, 31)), made('Second/2', range(40, 51)), made('Sampled', [t8k.USER_TONE + 1, *range(21, 31)]),
          made('-' * 16, range(20, 31))]
names = {(k, i): f'Sound {k} {i}' for k in range(4) for i in range(11)}
kit_files.write_pack(path, bodies, [('Unused', beep, 44100), ('Beep\0', beep // 2, 48000)], names)
plain_kit = [wav('Packs', 'Plain Kit', f'{n}.wav') for n in ('BD 1', 'SD 1', 'CH 1', 'OH 1', 'Clap 1', 'Rim 1')]
labels = lambda: [b.tree.item(i, 'text') for i in b.kit_rows()]
text = lambda: ui.build_said.cget('text')
roms = lambda: [s.rom for s in ui.slots]


def click(name):
    b.tree.selection_set(b.KIT + next(k.path for k in b.lib.kits if k.name == name))
    b.load()


def refused(file):
    try:
        pack.kits(file)
    except ValueError:
        return True


def check_reading():
    first, second, sampled = pack.kits(path)  # an empty kit is left out
    assert (first.name, first.tones, first.sounds[10]) == ('First', list(range(20, 31)), 'Sound 0 10') and not first.own()
    assert sampled.sounds[0] == 'BEEP' and sampled.own() == [0]
    kit = pad_kit.load(sampled)
    assert [kit.slots[0].name, kit.slots[1].rom] == ['BEEP', 21] and abs(len(kit.slots[0].audio) - 9000 * 44100 / 48000) < 3
    assert pad_kit.load(second).body() == bodies[1] and pad_kit.load(first).meta['colors'] == RED
    bare = os.path.join(tmp, 'bare.t8p')  # without its .txt, and without samples
    kit_files.write_pack(bare, bodies[:1])
    assert pack.kits(bare)[0].sounds[0] == 'ROM TONE 20'


def check_damaged():
    with open(path, 'rb') as f:
        whole = f.read()
    at, bad = whole.index(b'First'), os.path.join(tmp, 'bad.t8p')
    for data in (b'', whole[:30], whole[:5000], b'T8K ' + whole[4:], whole[:at] + b'X' + whole[at + 1:]):
        with open(bad, 'wb') as f:
            f.write(data)
        assert refused(bad)
    kit_files.write_pack(bad, bodies[2:3])  # its sample is not in it
    assert refused(bad)


def check_list():
    b.add_roots([folder])
    assert labels() == ['First', 'Second/2', 'Sampled  (1)', 'Plain Kit  (6)']
    row = b.tree.parent(b.kit_rows()[0])
    assert b.tree.item(row, 'text') == 'Made Up' and b.tree.item(b.tree.parent(row), 'text') == 'Packs'
    b.q.set('made second')
    b.fill()
    assert labels() == ['Second/2']
    b.q.set('')
    b.fill()
    again = type(b.index)(config.LIBRARY)  # from the disk: the packs are not opened again
    again.load()
    assert again.library([folder]) == b.lib


def check_marks():
    # one file beside the packs; what else is in it stays, and it goes when nothing is left
    file = os.path.join(folder, kit_marks.FILE)
    kits = {k.name: k.path for k in b.lib.kits}
    b.tree.selection_set(b.KIT + kits['First'], b.KIT + kits['Second/2'])
    b.tag('Clean')
    b.tree.selection_set(b.KIT + kits['Second/2'])
    b.toggle_favourite()
    with open(file) as f:
        assert json.load(f) == {'packs': {'Made Up.t8p': {'001 First': {'tags': ['Clean']},
                                                          '002 Second-2': {'tags': ['Clean'], 'favourite': True, 'reviewed': True}}}}
    b.rescan()
    assert labels()[:2] == ['First  ·  Clean', '★ Second/2  ✓  ·  Clean']
    kit_marks.write(folder, kit_marks.Marks(('Own',)))  # the folder itself is a kit too
    assert kit_marks.read(kits['First']).tags == ('Clean',) and kit_marks.read(folder).tags == ('Own',)
    kit_marks.write(folder, kit_marks.Marks())
    b.toggle_favourite()
    b.untag('Clean')
    ui.undo()
    assert kit_marks.read(kits['Second/2']).tags == ('Clean',)
    b.untag('Clean')
    b.toggle_hidden()
    assert labels()[:2] == ['First  ·  Clean', 'Sampled  (1)']
    for name in ('Second/2', 'First'):
        kit_marks.write(kits[name], kit_marks.Marks())
    assert not os.path.exists(file)
    b.rescan()


def check_pads():
    ui.show_view(app.BUILD)
    ui.new()
    ui.meta['colors'][0] = 5
    mine = ui.meta
    click('First')
    assert roms() == list(range(20, 31)) and ui.name.get() == 'First' and ui.meta['colors'] == RED
    assert ui.slots[4].name == 'Sound 0 4'
    assert ui.on_pads().body() == bodies[0]
    click('Second/2')
    ui.undo()
    assert ui.on_pads().body() == bodies[0] and ui.name.get() == 'First'
    ui.undo()
    assert ui.meta is mine and all(s.empty() for s in ui.slots) and text() == ''
    click('Sampled')
    assert ui.audition is None and not ui.groove.playing  # nothing plays: a click only puts it on the pads
    click('Plain Kit')  # a kit folder does not get the settings of the pack's kit before it
    assert ui.meta is mine and ui.name.get() == 'PLAIN KIT' and text() == ''
    os.rename(path, path + '.away')
    problems, messagebox.showerror, was = [], lambda *a, **k: problems.append(a[1]), messagebox.showerror
    click('First')
    os.rename(path + '.away', path)
    messagebox.showerror = was
    assert len(problems) == 1 and ui.name.get() == 'PLAIN KIT' and ui.meta is mine


def check_adding():
    # to the library: with its settings, and the tags it has in the list. It opens in Build again
    click('First')
    b.tag('Clean')
    fields.clear()
    assert ui.add_to_library()
    project = os.path.join(config.KITS_DIR, 'First.tr8proj')
    kit = pad_kit.load(project)
    assert kit.body() == bodies[0] and kit.meta['tags'] == ['Clean'] and not {'packed', 'before'} & set(kit.meta)
    ui.new()
    assert ui.edit_kit(project) and ui.on_pads().body() == bodies[0] and ui.kept
    click('Sampled')
    ui.assign(plain_kit[:1], 1)  # a sample of the user's in place of a built-in sound
    said.clear()
    assert ui.add_to_library()
    kept = pad_kit.load(os.path.join(config.KITS_DIR, f'{ui.kept.title}.tr8proj'))
    assert ui.kept.title.endswith('SAMPLED') and [s.audio is not None for s in kept.slots[:3]] == [True, True, False]
    assert kept.meta['colors'] == RED and not ui.dirty


def check_audition(dev):
    ui.mem.state = usb.TR8S().read_all()
    before = dev.contents()
    ui.new()
    click('First')
    ui.play_pattern(ui.pattern)
    assert dev.kits[127] == bodies[0] and ui.audition.notes.playing
    assert 'First is in kit slot 128, not saved' in text() and ui.row_heard() is ui
    click('Second/2')
    assert dev.kits[127] == bodies[1]
    ui.play(4)
    assert (ui, 4) in ui.flashes
    ui.clear(3)  # an empty pad plays the sound that the TR-8S starts with
    assert t8k.kit_tones(dev.kits[127])[3] == t8k.DEFAULT_ROM[3][0]
    ui.undo()
    assert dev.kits[127] == bodies[1]
    return before


def check_switching(dev):
    # a kit with samples goes on here; back to a pack's kit, there
    click('Plain Kit')
    assert ui.groove.playing and not ui.audition.notes.playing and text() == ''
    assert ui.row_heard() is ui
    click('First')
    assert ui.audition.notes.playing and not ui.groove.playing and dev.kits[127] == bodies[0]
    ui.toggle_mute(1)
    assert ui.audition.notes.mute == ['SD']
    click('Sampled')  # a mute ends with its kit
    assert ui.groove.playing and ui.audition.notes.playing and list(ui.sounds) == ['BD'] and ui.audition.notes.mute == ['BD']
    assert t8k.kit_tones(dev.kits[127])[1:] == list(range(21, 31))
    click('First')
    # each view has its own kit: the TR-8S follows the view
    ui.show_view(app.LIBRARY)
    ui.library.pick(kit_list.MY_KITS)
    ui.pick_kit(os.path.join(config.KITS_DIR, 'First.tr8proj'))
    assert ui.row_heard() is ui.strip and 'First' in ui.said.cget('text')
    ui.picked.name, ui.there = 'Other', None
    ui.hear_kit(ui.picked)
    assert dev.kits[127][:5] == b'OTHER'
    ui.show_view(app.BUILD)
    assert dev.kits[127] == bodies[0] and ui.row_heard() is ui
    ui.show_view(app.LIBRARY)
    assert dev.kits[127][:5] == b'OTHER'
    ui.show_view(app.BUILD)


def check_end(dev, before):
    ui.play_pattern(ui.pattern)
    assert dev.contents() == before and not dev.saved and text() == '' and not ui.audition


check_reading()
check_damaged()
check_list()
check_marks()
check_pads()
check_adding()
tr8s = SimulatedTr8s()
as_it_was = check_audition(tr8s)
check_switching(tr8s)
check_end(tr8s, as_it_was)
