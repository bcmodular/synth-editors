"""The kit folders in Build: what is a kit and what is a sample, search, tags, favourites, hiding, and the index."""
import json
import os
import time
from tkinter import messagebox

from bench import make_pack, tmp, wav  # first: it sets the paths
from the_app import root, said, ui
from drum_folders import KIT, b, dirt, drums, hard_kit, is_open, shown
import config
from kits import kit_marks, sounds
from kits import library as lib
from sound import dsp
from window import browser, quiet, widgets

top, kits_in = f'd:{drums}|', f'd:{drums}|{os.path.join("Box From Mars", "WAV", "Kits")}'
chips = lambda: [it['text'] for it in b.chips.items]
tag_box = lambda: [it['text'] for it in ui.samples_list.tags.bar.items]
marks_file = lambda kit: os.path.join(kit.path, kit_marks.FILE)
select = lambda *kits: (b.tree.selection_set([b.KIT + k.path for k in kits]), b.show_marks())


def check_old_settings():
    config.SETTINGS, real_settings = os.path.join(tmp, 'support', config.APP, 'settings.json'), config.SETTINGS
    os.makedirs(os.path.join(tmp, 'support', config.OLD_APP))
    for text in ('old', 'changed later'):  # the old app's settings are taken over once, and left where they are
        with open(os.path.join(tmp, 'support', config.OLD_APP, 'settings.json'), 'w') as f:
            f.write(text)
        config.take_over_settings()
        with open(config.SETTINGS) as f:
            assert f.read() == 'old'
    config.SETTINGS = real_settings


def check_types():
    # sample types from file and folder names
    for path, want in [('Pack/Kicks/Big 01.wav', 'Kick'), ('x/BD_909.wav', 'Kick'), ('x/Open Hat 3.wav', 'Open hat'),
                       ('x/Hats/OH_02.wav', 'Open hat'), ('Hats/hat_closed.wav', 'Closed hat'), ('x/Hi-Hat 1.aif', 'Closed hat'),
                       ('Drums/Snare/Tight.wav', 'Snare'), ('x/Clap_808.wav', 'Clap'), ('x/Ride 2.wav', 'Ride'),
                       ('Stabs/Dub Chord C.wav', 'Stab'), ('x/Shaker.flac', 'Perc'), ('x/something.wav', 'Other'),
                       ('Kicks/Kick snare layer.wav', 'Kick'),
                       # packs named after a drum or a machine, codes and run-together abbreviations
                       ('TOM From Mars/WAV/02. Kits/01. Kit/Maracas 808 TOM 07.wav', 'Perc'), ('x/OH Eighties Stab 01.wav', 'Open hat'),
                       ('Drumtrax From Mars/WAV/Snare Drumtrax C 09.wav', 'Snare'), ('x/Cowb_707_Short.wav', 'Perc'),
                       ('Racks/EFM-KCs01.wav', 'Kick'), ('Racks/EP12-XTl09.wav', 'Tom'), ('SBSnrs/lowrider/lridnr29.wav', 'Snare'),
                       ('x/dmd2_mdstysnr11.wav', 'Snare'), ('Hats/Open/01.wav', 'Open hat'), ('One Hits/zz 1.wav', 'Other'),
                       ('Synths/custom bottom.wav', 'Synth')]:
        assert sounds.categorize(path) == want, (path, lib.categorize(path))


def check_audio_files():
    # macOS metadata files next to the samples are not audio
    assert dsp.is_audio('/x/Kick.WAV') and not dsp.is_audio('/x/._Kick.wav') and not dsp.is_audio('/x/notes.txt')


def check_search():
    # search: every word, in names and folders; the folders are all open then, and afterwards as they were
    assert is_open(top) and is_open(kits_in) and shown() == ['Dirt Kit', 'Hard Kit']  # what is alone in its folder is open
    b.tree.item(kits_in, open=False)
    b.q.set('mars hard')
    b.fill()
    assert shown() == ['Hard Kit'] and is_open(kits_in)
    b.q.set('no such kit')
    b.fill()
    assert shown() == [] and b.tree.item('d:none', 'text') == 'No matching kits'
    b.q.set('')
    b.fill()
    assert shown() == ['Dirt Kit', 'Hard Kit'] and not is_open(kits_in)
    closer = next(w for w in b.winfo_children() if isinstance(w, widgets.LabelButton))
    b.tree.item(kits_in, open=True)
    b.tree.item(kits_in, open=False)
    b.tree.item(top, open=False)
    closer.invoke()  # back to how the list starts
    assert is_open(top) and is_open(kits_in)


def check_curated():
    # a folder with a kit in almost every folder: all of them are kits, also those of congas only
    curated = os.path.join(tmp, 'Curated')
    for k_ in ('A', 'B', 'C'):
        for n in ('BD', 'SD', 'CH', 'OH', 'Rim'):
            wav('Curated', k_, f'{n} {k_}.wav')
    wav('Curated', 'Congas', 'Conga 1.wav')
    own_index = lib.Index(os.path.join(tmp, 'curated.jsonl'))
    own_index.update([curated])
    assert [k.name for k in own_index.library([curated]).kits] == ['A', 'B', 'C', 'Congas']


def check_tags():
    # tags and favourites: in a file in the kit folder, so another computer has them too
    select()
    assert b.bar.dead == {'favourite', 'reviewed', 'hide'}
    assert chips() == ['All 2', '★ 0'] and b.hide_box.cget('text') == 'Hide hidden (0)'  # no tags but the user's own
    select(dirt, hard_kit)
    b.tag('Clean')
    assert tag_box() == ['Clean  ×', '+ Tag'] and ui.several
    select(dirt)
    assert not ui.several
    b.toggle_favourite()
    assert b.bar.lit == {'favourite', 'reviewed'} and not b.bar.dead
    assert json.load(open(marks_file(dirt))) == dict(tags=['Clean'], favourite=True, reviewed=True)
    assert b.tree.item(b.KIT + dirt.path, 'text') == f'★ Dirt Kit  ({len(KIT)})  ✓  ·  Clean'
    b.new_tag('  Lo  Fi ')
    b.new_tag('lo fi')  # the same one
    b.new_tag(' ')
    assert chips() == ['All 2', '★ 1', 'Clean 2', 'Lo Fi 1']
    b.rescan()  # read back from the folders
    assert b.lib.kits[0].marks == (('Clean', 'Lo Fi'), True, False, True) and b.lib.kits[1].marks == (('Clean',), False, False, False)


def check_undo_marks():
    # only what was done goes back: the phone tagged one of the kits meanwhile
    before = kit_marks.read(dirt.path), kit_marks.read(hard_kit.path)
    select(dirt, hard_kit)
    assert tag_box() == ['Clean  ×', 'Lo Fi (1 of 2)  ×', '+ Tag']
    b.untag('Clean')
    b.toggle_hidden()
    assert shown() == []
    kit_marks.write(hard_kit.path, kit_marks.read(hard_kit.path)._replace(tags=('Phone',)))
    ui.undo()
    assert shown() == ['Dirt Kit', 'Hard Kit'] and len(b.selected()) == 2
    ui.undo()
    assert kit_marks.read(dirt.path) == before[0]._replace(tags=('Lo Fi', 'Clean'))
    assert kit_marks.read(hard_kit.path) == before[1]._replace(tags=('Phone', 'Clean'))
    kit_marks.write(dirt.path, before[0])
    kit_marks.write(hard_kit.path, before[1])
    b.rescan()


def check_tag_filter():
    # picked tags: kits with any of them; the star leaves the favourites among those
    b.pick('Clean')
    assert shown() == ['Dirt Kit', 'Hard Kit'] and b.chips.lit == {'Clean'}
    b.pick(browser.STAR)  # favourites with one of the tags
    assert shown() == ['Dirt Kit'] and b.chips.lit == {'Clean', '★'}
    b.pick('Clean')
    b.pick(browser.STAR)
    b.pick('Lo Fi')
    assert shown() == ['Dirt Kit']
    b.pick('Clean')  # either tag
    assert shown() == ['Dirt Kit', 'Hard Kit']
    b.pick('Clean')
    select(dirt)
    b.untag('Lo Fi')  # the last kit with it: it leaves the list, and the tag is gone
    assert shown() == [] and not b.tags
    b.pick(None)
    assert shown() == ['Dirt Kit', 'Hard Kit'] and b.chips.lit == {'None'}


def check_other_marks():
    with open(marks_file(hard_kit), 'w') as f:
        json.dump(dict(tags=['Clean', 3], note='mine'), f)
    b.rescan()
    select(hard_kit)
    b.untag('Clean')
    assert json.load(open(marks_file(hard_kit))) == dict(note='mine')  # what else is in it stays
    select(dirt)
    b.untag('Clean')
    b.toggle_favourite()
    assert kit_marks.read(dirt.path) == kit_marks.Marks(reviewed=True)  # no favourite any more, but still listened to
    b.toggle_reviewed()
    assert not os.path.exists(marks_file(dirt))
    with open(marks_file(hard_kit), 'w') as f:
        f.write('not json')
    errors = []
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    select(hard_kit)
    b.toggle_favourite()  # never written over
    assert 'Hard Kit' in errors[-1] and open(marks_file(hard_kit)).read() == 'not json' and not b.lib.kits[1].marks.favourite
    os.remove(marks_file(hard_kit))
    select()


def check_reviewed():
    # R: a mark for the iPhone app, which leaves the kit out; here it stays in the list, whatever else it is
    select(dirt)
    quiet.press(b.tree, '<Key-r>')
    b.toggle_favourite()
    assert json.load(open(marks_file(dirt))) == dict(favourite=True, reviewed=True) and shown() == ['Dirt Kit', 'Hard Kit']
    assert b.tree.item(b.KIT + dirt.path, 'text') == f'★ Dirt Kit  ({len(KIT)})  ✓'
    b.rescan()
    assert b.lib.kits[0].marks.reviewed and not b.lib.kits[1].marks.reviewed
    select(dirt, hard_kit)  # one of them is: both
    b.toggle_reviewed()
    assert all(k.marks.reviewed for k in b.lib.kits)
    b.toggle_reviewed()
    select(dirt)
    b.toggle_favourite()
    assert not os.path.exists(marks_file(dirt)) and not os.path.exists(marks_file(hard_kit))
    select()


def check_hiding():
    # a hidden kit leaves the list, and the next one is selected without being put on the pads
    loaded, load = [], b.load
    wait(0.2)  # the clicks of the checks before this one load a kit after 120 ms
    b.load = lambda: loaded.append(1)
    b.shown = (b.KIT + dirt.path,)  # so this is not a click, which would load it
    select(dirt)
    check_list_keys()
    assert shown() == ['Hard Kit'] and b.tree.selection() == (b.KIT + hard_kit.path,)
    assert json.load(open(marks_file(dirt))) == dict(hidden=True, reviewed=True)  # no longer a favourite
    assert chips() == ['All 1', '★ 0'] and b.hide_box.cget('text') == 'Hide hidden (1)'
    b.toggle_hidden()  # the last one: the folder says so, also when the list is filled again
    said = [b.tree.item(i, 'text') for i in b.tree.get_children()]
    b.fill()
    assert shown() == [] and said == [b.tree.item(i, 'text') for i in b.tree.get_children()] and 'all hidden' in said[0]
    check_hidden_found()
    check_unhiding()
    wait(0.2)
    assert not loaded
    b.load = load


def wait(seconds):
    end = time.time() + seconds
    while time.time() < end:
        root.update()


def check_list_keys():
    # F and H for the selected kit
    b.toggle_favourite()
    quiet.press(b.tree, '<Command-Key-h>' if config.MAC else '<Control-Key-h>')  # \u2318H is not for the kit
    quiet.press(b.tree, '<Key-f>')
    assert not b.lib.kits[0].marks.favourite
    quiet.press(b.tree, '<Key-F>')
    assert b.lib.kits[0].marks.favourite and not b.lib.kits[0].marks.hidden
    quiet.press(b.tree, '<Key-h>')


def check_hidden_found():
    # Search says that hidden kits match, and does not list them
    for words, note in (('kit', '2 hidden kits also match'), ('dirt', '1 hidden kit also matches')):
        b.q.set(words)
        b.fill()
        assert shown() == [] and b.tree.item(browser.ALSO, 'text') == note
    b.q.set('')
    b.fill()


def grey():
    return [row for row in b.kit_rows() if 'hidden' in b.tree.item(row, 'tags')]


def check_unhiding():
    # with the box off the hidden kits are in the list, in grey; H brings one back, also for a new list
    b.hide_box.invoke()
    assert len(grey()) == 2 and shown() == ['Dirt Kit', 'Hard Kit'] and chips()[0] == 'All 2'
    select(dirt)
    hide_text = lambda: next(it['text'] for it in b.bar.items if it['key'] == 'hide')
    assert hide_text() == 'Unhide'
    quiet.press(b.tree, '<Key-h>')
    assert hide_text() == 'Hide' and len(grey()) == 1 and kit_marks.read(dirt.path) == kit_marks.Marks(reviewed=True)
    assert b.selected() == [b.lib.kits[0]]  # it stays where it is
    check_hiding_both()
    select(hard_kit)
    check_starring()


def check_hiding_both():
    select(dirt, hard_kit)  # one of them is hidden: hide both
    b.toggle_hidden()
    assert len(grey()) == 2 and shown() == ['Dirt Kit', 'Hard Kit']
    select(dirt)
    b.toggle_hidden()
    b.hide_box.invoke()
    assert shown() == ['Dirt Kit'] and not grey()
    b.hide_box.invoke()


def check_starring():
    # marking a hidden kit as a favourite brings it back too
    b.toggle_favourite()
    b.pick(browser.STAR)
    assert shown() == ['Hard Kit'] and json.load(open(marks_file(hard_kit))) == dict(favourite=True, reviewed=True)
    select(hard_kit)
    b.toggle_favourite()
    b.pick(None)
    b.hide_box.invoke()
    assert shown() == ['Dirt Kit', 'Hard Kit'] and b.bar.items[2]['text'] == 'Hide'
    select()


def check_index():
    # the index: unchanged files are not opened again, changes are seen, a missing drive keeps its list and its folder
    probed, probe = [], lib._probe
    lib._probe = lambda p: probed.append(p) or probe(p)
    again = lib.Index(config.LIBRARY)
    again.load()
    again.update([drums])
    lines = open(config.LIBRARY).read().splitlines()  # an index of version 1: the same, with a fingerprint of each file
    with open(config.LIBRARY, 'w') as f:
        f.write(json.dumps(dict(json.loads(lines[0]), version=1)) + '\n')
        for line in map(json.loads, lines[1:]):
            f.write(json.dumps([*line[:2], [[*x[:4], 'mark', x[4]] for x in line[2]]]) + '\n')
    older = lib.Index(config.LIBRARY)
    older.load()
    assert older.folders == again.folders
    assert not probed and len(again.library([drums]).items) == len(b.lib.items)
    extra = wav('Drums', 'Box From Mars', 'WAV', 'Hits', 'SD New.wav')
    os.remove(os.path.join(drums, 'Box From Mars', 'WAV', 'Hits', 'BD Hard 5.wav'))
    b.rescan()
    assert probed == [extra] and any(it.path == extra for it in b.lib.items) and not any('Hard 5' in it.path for it in b.lib.items)
    n = len(b.lib.items)
    return n


def check_missing_drive(n):
    errors = []  # a missing drive
    assert '(not connected)' not in b.tree.item(top, 'text')
    os.rename(drums, drums + ' away')
    b.rescan()
    assert len(b.lib.items) == n and b.roots == [drums]
    assert '(not connected)' in b.tree.item(top, 'text') and shown() == ['Dirt Kit', 'Hard Kit']
    errors.clear()
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    names = [s.name for s in ui.slots]
    ui.load_kit(b.lib.kits[0])
    assert 'drive' in errors[-1] and [s.name for s in ui.slots] == names  # nothing lost
    os.rename(drums + ' away', drums)
    with open(config.LIBRARY, 'w') as f:
        f.write('{"version": 1, "rules": 1}\n[broken')
    again = lib.Index(config.LIBRARY)
    again.load()  # a damaged index is read again from the folders
    again.update([drums])
    assert len(again.library([drums]).items) == n


def check_background():
    # in the background: the window keeps working, and the newest scan wins
    browser.Browser.WAIT = False
    pack = make_pack()
    b.roots = [pack]
    b.rescan()
    b.roots = [drums]
    b.rescan()
    end = time.time() + 20
    while (b.reading.cget('text') or not b.lib.items) and time.time() < end:
        root.update()
        time.sleep(0.01)
    assert all(it.path.startswith(drums) for it in b.lib.items) and not b.reading.cget('text')
    browser.Browser.WAIT = True
    b.roots = [pack]
    b.rescan()
    for s in ui.slots:
        s.clear()
    ui.refresh()


check_old_settings()
check_types()
check_audio_files()
check_search()
check_curated()
check_tags()
check_undo_marks()
check_tag_filter()
check_other_marks()
check_reviewed()
check_hiding()
n = check_index()
check_missing_drive(n)
check_background()
