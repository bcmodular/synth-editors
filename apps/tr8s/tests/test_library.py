"""Kits in the library: adding, changing, tags, outputs and the map of kit slots; closing the app and its shortcuts."""
import json
import os
import tkinter as tk
import types as types_
from tkinter import messagebox

import numpy as np
import soundfile as sf

from bench import all_files, device_state, tmp, wav  # first: it sets the paths
from the_app import fields, root, said, ui
from drum_folders import b
import app
import config
from kits import keep, kit_marks, pad_kit, slot, trash
from kits import library as lib
from tr8s import t8k
from window import add_window, device, look, quiet, widgets
messagebox.showwarning = messagebox.showinfo = lambda *a, **k: said.append(a[1])
kept_text = lambda: next(it['text'] for it in ui.build_bar.items if it['key'] == 'kept')


def check_long_names():
    # the number at the end stays: on the TR-8S, and in a narrow list
    names = keep.Names('ABLE', 'Golden Era Hip-Hop')
    assert [names.pad(f'Kick Boomer Era {n}') for n in ('09', '10')] == ['ABLE KICK BOO 09', 'ABLE KICK BOO 10']
    assert t8k.short_name('Kick Golden Era 09') == 'Kick Golden E 09' and t8k.short_name('Tom 1') == 'Tom 1'
    assert t8k.short_name('Hihat Closed Golden') == 'Hihat Closed Gol'
    font = look.F['base']
    a, b = (widgets.cut_middle(f'Snare Golden Era {n}', font.measure('Snare Golden'), font) for n in ('07', '08'))
    assert a != b and a.endswith('07') and '…' in a and font.measure(a) <= font.measure('Snare Golden')


check_long_names()


folder = [wav('Mars Kit 01', f'{n}.wav') for n in ('BD 1', 'BD 2', 'BD 3', 'SD 1', 'CH 1', 'Cowbell 1', 'Cowbell 2')]
sf.write(folder[0], np.random.default_rng(1).uniform(-.5, .5, (4410, 2)), 44100)
mars = lib.KitFolder(os.path.dirname(folder[0]), tmp, 'Mars Kit 01', 'Mars', folder)
kept_dir, config.KITS_DIR = config.KITS_DIR, os.path.join(tmp, 'keep')
sd_dir = os.path.join(config.KITS_DIR, keep.FOR_SD)


def check_names():
    # Keep: codes and names
    assert [keep.kit_code(*k) for k in (('808 From Mars', 'Clean Kit 01'), ('SP1200 From Mars', 'Dirt Kit 12'), ('', 'My Kit'))] == \
        ['808C1', '1200D12', 'MY']
    assert keep.unused_code('808C1', {'808C1', '808C1B'}) == '808C1C' and keep.clean_code('8-08 c1') == '808C1'
    assert keep.title('808C1', '808 Clean Kit 01') == '808C1 CLEAN KIT' and keep.title('808C1', 'Clean Kit 01') == '808C1 CLEAN KIT'
    names = keep.Names('808C1', '808 From Mars')
    assert [names.pad(n) for n in ('BD A 808 Decay C 04', 'BD A 808 Decay C 05')] == \
        ['808C1 BD DECA 04', '808C1 BD DECA 05']
    assert keep.Names('808C1', '808 From Mars').pad('808C1 BD DECAY C') == '808C1 BD DECAY C'  # named once only
    assert names.spare('Cowbell') == '808C1+ COWBELL'


def check_files():
    # Keep a kit folder with one stereo sound and four spares: a project, a kit of the pads and a kit of the spares
    ui.name.set('NEW KIT')
    ui.load_kit(mars)
    assert ui.slots[0].mono and ui.slots[0].channels() == 1 and not ui.slots[1].mono  # stereo files start as mono
    ui.slots[0].mono = False
    ui.shuffle(0)
    ui.shuffle(0)
    ui.shuffle(0)
    assert ui.slots[0].name == 'BD 1' and ui.slots[0].mono  # by way of mono files, so there was no choice of stereo to keep
    on_pads = [s.src for s in ui.slots if s.audio is not None]
    assert len(add_window.spare_files(ui.on_pads())) == len(folder) - len(on_pads) > 0
    fields.update(code='m1')
    assert ui.add_to_library() and 'Kit:  M1 ' in said[-1], said[-1]
    kept = ui.kept
    project = os.path.join(config.KITS_DIR, f'{kept.title}.tr8proj')
    assert kept.code == 'M1' and ui.name.get() == kept.title and os.path.exists(project) and not ui.dirty
    assert sorted(os.listdir(sd_dir)) == sorted(f'{n}.{e}' for n in (kept.title, 'M1+ SPARES') for e in ('t8k', 'txt'))
    name, pads, _ = t8k.read(keep.kit_file(config.KITS_DIR, kept))
    mine = [p for p in pads if p[2]]
    assert name == kept.title and len(mine) == len(on_pads) and all(p[0].startswith('M1 ') for p in mine)
    assert all(p[1].shape[1] == 1 for p in mine)
    name, pads, _ = t8k.read(keep.spares_file(config.KITS_DIR, kept, 0))
    assert name == 'M1+ SPARES' and sum(bool(p[2]) for p in pads) == len(folder) - len(on_pads)
    assert all(p[0].startswith('M1+ ') for p in pads if p[2])
    assert kept_text() == 'In the library'
    lib_ = ui.library  # with the spares inside it
    row, = lib_.tree.get_children()
    assert row == f'kit:{project}' and [lib_.tree.item(i, 'text') for i in lib_.tree.get_children(row)] == ['M1+ SPARES']
    assert lib_.chips.items[0]['text'] == 'My kits 1'
    return kept, project


def check_picked(project):
    # picked in the library: heard there, its pads in the strip; Edit in Build puts it on the pads and shows them
    ui.show_view(app.LIBRARY)
    ui.library.tree.selection_set(f'kit:{project}')
    ui.library.hear_selected()
    assert ui.picked.source == project and ui.heard is ui.picked.slots and 'heard on this computer' in ui.said.cget('text')
    assert ui.strip.pads[0][1].cget('text') == 'M1 BD 1' and ui.strip.pads[2][1].cget('text') == '909 Low Tom'
    assert ui.kit_bar.dead == {'add'} and ui.slots[0].name == 'BD 1'  # the pads are left alone
    ui.edit_picked()
    assert ui.view == app.BUILD and ui.heard is None and ui.slots[0].name == 'M1 BD 1'


def check_again(kept, project):
    # open it again: still the same kit, with its spares; a swap is kept under the same names, without asking
    ui.back()
    assert ui.kept is None and ui.slots[0].name == 'BD 1' and kept_text() == ''
    ui.dirty = False
    check_picked(project)
    assert ui.kept == kept and ui.kit == folder and not ui.dirty and kept_text() == 'In the library'
    ui.shuffle(0)
    assert ui.slots[0].name == 'BD 2' and kept_text() == 'In the library, changed since'
    fields.clear()
    messagebox.askyesno = lambda *a, **k: said.append(a[1]) or False
    assert ui.add_to_library() and ui.kept == kept and ui.slots[0].name == 'M1 BD 2'
    names = [p[0] for p in t8k.read(keep.spares_file(config.KITS_DIR, kept, 0))[1] if p[2]]
    assert 'M1+ BD 1' in names and 'M1+ BD 2' not in names and len(os.listdir(sd_dir)) == 4


def check_new_copy(kept, project):
    # with another name the same kit gets that; Save as a new kit gives it a code of its own and leaves the old one alone
    fields.clear()
    fields.update(name='OTHER NAME')
    assert ui.add_to_library() and ui.kept == ('M1', 'M1 OTHER NAME')
    assert not os.path.exists(project) and len(os.listdir(sd_dir)) == 4
    fields.update(name='MARS KIT')
    assert ui.add_to_library() and ui.kept == kept and os.path.exists(project) and len(os.listdir(sd_dir)) == 4
    check_as_new(project)


def check_as_new(project):
    before = open(project, 'rb').read()
    fields.clear()
    fields.update(new=True)
    assert ui.add_to_library() and ui.kept.code == 'M1B' and ui.slots[0].name.startswith('M1B ')
    assert open(project, 'rb').read() == before and len(os.listdir(sd_dir)) == 8
    for f in all_files(config.KITS_DIR):
        if 'M1B' in f:
            os.remove(f)
    ui.dirty = fields.pop('new') is None
    assert ui.edit_kit(project)


def check_outputs(project):
    # picked for each pad or all as usual; saved with the kit, also in its kit file; Build keeps them
    ui.library.fill()
    ui.library.tree.selection_set(f'kit:{project}')
    ui.library.hear_selected()
    ui.set_outputs(pad_kit.DEFAULT_OUTPUTS)
    menus, popup = [], tk.Menu.tk_popup
    tk.Menu.tk_popup = lambda menu, x, y: menus.append(menu)
    ui.strip.menu(9)
    tk.Menu.tk_popup = popup
    labels = [menus[0].entrycget(k, 'label') for k in range(menus[0].index('end') + 1) if menus[0].type(k) != 'separator']
    assert labels[1:4] == ['MIX', 'Mono', 'ASSIGN 1'] and labels[-4:] == ['Stereo', 'ASSIGN A', 'ASSIGN B', 'ASSIGN C']
    menus[0].invoke('ASSIGN B')
    ui.set_pad_output(10, 6)
    want = [1, 2, 0, 0, 0, 0, 3, 4, 4, 8, 6]
    assert [p[2].cget('text') for p in ui.strip.pads][:3] == ['Out 1 ▾', 'Out 2 ▾', 'Mix ▾']
    assert ui.strip.pads[9][2].cget('text') == 'Out B ▾'
    assert pad_kit.load(project).outputs() == want == ui.on_pads().outputs()
    body = t8k.read(keep.kit_file(config.KITS_DIR, ui.kept))[2]['kit']
    assert t8k.kit_outputs(body) == want and body[0x16C:0x177] == bytes(want)
    plain = pad_kit.PadKit('x', [], {'kit': body})
    assert plain.outputs() == want and plain.settings() is body


def check_slot_map(project):
    # a kit dragged onto a slot goes there; once sent the list has its slot, and a change marks it as older there
    m, tree, sent_, state = ui.slot_map, ui.library.tree, [], ui.mem.state
    ui.mem.state = dict(device_state(500), kits=[dict(id=k, name='----', tones=[27] * 11) for k in range(128)])
    m.layout, viewable = lambda: (10, 20, 50, 40), m.canvas.winfo_viewable
    m.canvas.winfo_viewable = lambda: True
    x, y = m.canvas.winfo_rootx(), m.canvas.winfo_rooty()
    assert [m.at(x + a, y + b) for a, b in ((10, 20), (809, 339), (115, 61), (9, 30), (30, 19), (811, 30), (30, 341))] == [
        0, 127, 18, None, None, None, None]
    send, ui.send_kit = ui.send_kit, lambda kit, slot: sent_.append((kit.source, slot))
    ui.library.fill()
    tree.selection_set(f'kit:{project}')
    ui.library.hear_selected()
    ui.library.press_at = (x - 300, y)
    ui.library.drag(types_.SimpleNamespace(x_root=x + 115, y_root=y + 61))
    assert m.aimed == 18
    ui.library.release(types_.SimpleNamespace(x_root=x + 115, y_root=y + 61))
    assert sent_ == [(project, 18)] and m.selected == 18 and m.aimed is None
    ui.library.release(types_.SimpleNamespace(x_root=x - 100, y_root=y))  # not on a slot
    assert len(sent_) == 1
    ui.send_kit = send
    ui.mem.state['kits'][18]['name'] = ui.kept.title
    ui.sent.add(project, ui.mem.state['kits'][18])
    ui.library.fill()
    assert tree.item(f'kit:{project}', 'values')[0] == '2-03' and m.text(18) == f'2-03  {ui.kept.title}'
    ui.set_pad_output(10, 5)
    ui.library.fill()
    assert tree.item(f'kit:{project}', 'values')[0] == '2-03 (older)'
    ui.set_pad_output(10, 6)  # as it was sent
    ui.library.fill()
    assert tree.item(f'kit:{project}', 'values')[0] == '2-03'
    ui.sent.slots.clear()
    m.canvas.winfo_viewable, ui.mem.state = viewable, state
    del m.layout
    m.select(None)


def check_failures(kept):
    # a missing spare leaves the spares file from before; no spares at all removes it; a failed save changes nothing
    before = open(keep.spares_file(config.KITS_DIR, kept, 0), 'rb').read()
    ui.kit = folder + [os.path.join(tmp, 'gone', 'Rim 1.wav')]
    assert ui.add_to_library() and 'Rim 1.wav' in said[-1]
    assert open(keep.spares_file(config.KITS_DIR, kept, 0), 'rb').read() == before
    ui.kit = [s.src for s in ui.slots if s.src]
    assert ui.add_to_library() and len(os.listdir(sd_dir)) == 2
    write, keep.t8k.write = t8k.write, lambda *a, **k: open(os.path.join(tmp, 'no', 'folder'))
    errors, was = [], [s.name for s in ui.slots]
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    fields.update(code='M2')
    assert not ui.add_to_library() and errors and ui.kept == kept and [s.name for s in ui.slots] == was
    keep.t8k.write = write


def check_other():
    # another kit: its own code, a warning about a code in use, and nothing replaced without asking
    ui.load_kit(mars)
    assert ui.kept is None and ui.name.get() == 'MARS KIT 01'
    fields.update(code='M1')
    was = len(said)
    assert not ui.add_to_library() and 'already the code of' in said[was] and 'Replace?' in said[-1] and ui.kept is None
    messagebox.askyesno = lambda *a, **k: True
    for i, s in enumerate(ui.slots):
        s.clear()
    assert not ui.add_to_library() and 'pads are empty' in said[-1]


def check_tags(project):
    # the kit in the library has the tags of its kit folder: shown, and found by Search
    lib_, row = ui.library, f'kit:{project}'
    texts = lambda: [lib_.tree.item(i, 'text') for i in lib_.tree.get_children()]
    was, b.lib = b.lib, b.lib._replace(kits=[mars._replace(marks=kit_marks.Marks(('Dusty', 'Lo Fi')))])
    ui.edit_kit(project)
    fields.clear()
    ui.kit = folder
    assert ui.add_to_library() and texts() == [f'{ui.kept.title}  ·  Dusty, Lo Fi']
    b.lib = was
    assert ui.add_to_library() and pad_kit.load(project).meta['tags'] == ['Dusty', 'Lo Fi']  # its folder is not there now
    for words, found in (('dusty', 1), ('nothing', 0)):
        lib_.q.set(words)
        lib_.fill()
        assert lib_.tree.exists(row) == bool(found)
    lib_.q.set('')
    lib_.fill()


def check_shortcuts():
    # Back, Search and the views by key; not while typing, or in another window
    did, held = [], 'Command' if config.MAC else 'Control'
    ui.back = lambda: did.append('back')
    ui.add_shortcuts()
    ui.show_view(app.BUILD)
    for widget in (b.tree, b.search_box):
        quiet.press(widget, f'<{held}-Key-z>')
    assert did == ['back']
    other = device.tk.Toplevel(root)
    quiet.press(other, f'<{held}-Key-z>')
    other.destroy()
    b.q.set('')
    quiet.press(b.tree, f'<{held}-Key-2>')
    assert ui.view == app.LIBRARY and ui.list_shown() is ui.library
    quiet.press(ui.library.tree, f'<{held}-Key-z>')
    quiet.press(ui.library.tree, f'<{held}-Key-1>')
    assert ui.view == app.BUILD and did == ['back']
    focused = []
    b.search_box.focus_set = lambda: focused.append('search')
    quiet.press(b.tree, f'<{held}-Key-f>')
    b.tree.focus_set = lambda: focused.append('list')
    quiet.press(b.search_box, '<Return>')
    assert focused == ['search', 'list']
    del b.search_box.focus_set, b.tree.focus_set, ui.back
    ui.add_shortcuts()


def check_closing():
    # closing the app saves the settings, and does not ask about the pads
    was, ui.dirty, messagebox.askyesnocancel, closed = ui.dirty, True, None, []
    destroy, root.destroy = root.destroy, lambda: closed.append(json.load(open(config.SETTINGS)))
    ui.quit()
    root.destroy, ui.dirty = destroy, was
    assert closed and not {'bank', 'audition_slot'} & set(closed[0]) and closed[0]['hide_hidden'] is True


def check_deleting():
    # a kit goes with its kit file and spares, after a question; not the spares of another kit, nor the user's samples
    folder, config.KITS_DIR = config.KITS_DIR, os.path.join(tmp, 'deleting')
    sd, asked, ask = os.path.join(config.KITS_DIR, keep.FOR_SD), [], messagebox.askyesno
    os.makedirs(sd)
    blank = lambda title, code: pad_kit.PadKit(title, [slot.Slot() for _ in range(11)], {'colors': [1] * 11}, kept=(code, title))
    for title, code in (('AB ONE', 'AB'), ('ABC TWO', 'ABC'), ('PLAIN', '')):
        blank(title, code).write(os.path.join(config.KITS_DIR, f'{title}.tr8proj'))
    for name in ('AB ONE', 'AB+ SPARES', 'AB+ SPARES 2', 'ABC TWO', 'ABC+ SPARES'):
        for ending in ('.t8k', '.txt'):
            open(os.path.join(sd, name + ending), 'w').close()
    left = lambda: sorted(os.path.basename(p) for p in all_files(config.KITS_DIR) if not p.endswith('.txt'))
    one, tree, all_there = os.path.join(config.KITS_DIR, 'AB ONE.tr8proj'), ui.library.tree, left()
    ui.library.pick('My kits')
    ui.delete_kits()
    assert 'Select the kits' in said[-1] and left() == all_there
    ui.kept, ui.sent.slots[5] = keep.Kept('AB', 'AB ONE'), dict(path=one, mark='', name='x', tones=[])
    tree.selection_set(f'kit:{one}')
    ui.library.hear_selected()
    messagebox.askyesno = lambda title, text, **how: asked.append((text, how)) or len(asked) > 1
    ui.delete_kits()
    assert left() == all_there and ui.picked and ui.kept  # the answer was no
    assert 'Delete "AB ONE" for good?' in asked[0][0] and 'spares go too' in asked[0][0] and asked[0][1]['default'] == 'no'
    ui.delete_kits()
    assert left() == ['ABC TWO.t8k', 'ABC TWO.tr8proj', 'ABC+ SPARES.t8k', 'PLAIN.tr8proj'] and len(all_files(sd)) == 4
    assert ui.picked is None and ui.kept is None and 5 not in ui.sent.slots and not tree.exists(f'kit:{one}')
    # several at once, into the Trash; one that does not go is told
    bin_, trash.PROGRAM = os.path.join(tmp, 'the trash'), os.path.join(tmp, 'trash.sh')
    os.makedirs(bin_)
    with open(trash.PROGRAM, 'w') as f:
        f.write(f'#!/bin/sh\nfor f in "$@"; do case "$f" in *PLAIN*) echo locked >&2;; *) mv "$f" "{bin_}";; esac; done\n')
    os.chmod(trash.PROGRAM, 0o755)
    errors, show = [], messagebox.showerror
    messagebox.showerror = lambda title, text: errors.append(text)
    tree.selection_set(tree.get_children())
    ui.delete_kits()
    assert 'Move these 2 kits to the Trash?\nABC TWO\nPLAIN' in asked[-1][0]
    assert left() == ['PLAIN.tr8proj'] and len(os.listdir(bin_)) == 5 and 'PLAIN.tr8proj: locked' in errors[0]
    messagebox.askyesno, messagebox.showerror, trash.PROGRAM, config.KITS_DIR = ask, show, '', folder
    ui.library.pick('My kits')


def check_leaving_groups():
    # kits of an older version, sorted into groups: moved beside each other, but never over one that is there
    top = os.path.join(tmp, 'grouped')
    group, sd = os.path.join(top, '3 Real drums'), os.path.join(top, '3 Real drums', keep.FOR_SD)
    os.makedirs(sd)
    os.makedirs(os.path.join(top, 'Songs'))
    kit = pad_kit.PadKit('AB ONE', [slot.Slot() for _ in range(11)], {'colors': [1] * 11}, kept=('3 Real drums', 'AB', 'AB ONE'))
    kit.write(os.path.join(group, 'AB ONE.tr8proj'))
    for path in (os.path.join(sd, 'AB ONE.t8k'), os.path.join(sd, 'AB+ SPARES.t8k'), os.path.join(sd, '.DS_Store'),
                 os.path.join(group, 'TWO.tr8proj'), os.path.join(top, 'TWO.tr8proj')):
        with open(path, 'w') as f:
            f.write(path)
    moved = keep.leave_groups(top)
    assert (os.path.join(group, 'AB ONE.tr8proj'), os.path.join(top, 'AB ONE.tr8proj')) in moved and len(moved) == 3
    assert os.listdir(group) == ['TWO.tr8proj'] and open(os.path.join(top, 'TWO.tr8proj')).read().startswith(top)
    assert [k.name for k in keep.library(top)] == ['AB ONE', 'AB+ SPARES', 'TWO', 'TWO']
    assert pad_kit.load(os.path.join(top, 'AB ONE.tr8proj')).kept == ('AB', 'AB ONE') and not keep.leave_groups(top)
    assert keep.used_codes(top, '.tr8proj') == {'AB': 'AB ONE'}


check_names()
kept_as = check_files()
check_again(*kept_as)
check_new_copy(*kept_as)
check_outputs(kept_as[1])
check_slot_map(kept_as[1])
check_failures(kept_as[0])
check_tags(kept_as[1])
check_leaving_groups()
check_deleting()
check_closing()
check_shortcuts()
check_other()
