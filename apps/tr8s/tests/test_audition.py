"""Hearing kits on a TR-8S or on this computer, from a pattern or from MIDI notes."""
import contextlib
import os
import time
from tkinter import messagebox

import numpy as np

from bench import device_state, make_backup, tmp  # first: it sets the paths
from the_app import pick, ui
import app
from actions import audition, listening
from kits import pad_kit
from sound import live
from tr8s import t8k
from tr8s import tr8s_usb as usb
from window import device
real_device, real_pick = usb.TR8S, device.pick_kit


class SpareSlot:
    """A TR-8S for auditioning: keeps what was asked of it. Anything that would save is an AttributeError."""
    TR8SError = usb.TR8SError

    def __init__(self):
        self.log, self.kit, self.playing, self.now, self.wrong = [], b'own', False, 40, False
        self.version = ('3.00', '0000')
        SpareSlot.last = self

    follows = True  # Rx Prog Chg

    is_playing = lambda self: self.playing
    read_kit = lambda self, k: device_state(500)['kits'][k]
    read_midi = lambda self: dict(channel=2, kit_channel=4, notes=list(range(60, 71)), programs=self.follows)
    current_kit = lambda self: self.now
    get_data = lambda self, kind, k: self.kit
    play_port = lambda self: self
    close_port = lambda self: self.log.append('port closed')
    close = lambda self: self.log.append('closed')

    def notes(self, status):
        """The notes sent with this status (0x92 on, 0x82 off), sorted."""
        return sorted(x[1] for x in self.log if x[0] == status)

    def rest(self):
        """All but the notes."""
        return [x for x in self.log if x[0] not in (0x92, 0x82)]

    def send_message(self, m):
        if m[0] == 0xC4 and self.follows:
            self.now = m[1]
        self.log.append(tuple(m))

    @contextlib.contextmanager
    def locked(self, message):
        self.log.append('lock')
        yield
        self.log.append('unlock')

    def put_kit(self, slot, body):
        if self.wrong:
            raise usb.TR8SError('cable')
        self.kit = body
        self.log.append(('put', slot, body))

    def check_kit(self, slot, body):
        assert body == self.kit


def check_audition(kits):
    # a kit goes into the spare slot while the TR-8S is on another one, then it changes to it and the pattern plays
    ui.mem.state, usb.TR8S = device_state(500), SpareSlot
    device.pick_kit = None  # always kit slot 128: it does not ask
    audition.SWITCH = 0.001  # this one changes kits at once
    pick(kits[0])
    ui.toggle_audition()
    dev, notes = SpareSlot.last, ui.audition.notes
    assert dev.rest() == [(0xC4, 126), 'lock', ('put', 127, kits[0].body), 'unlock', (0xC4, 127)]
    assert notes.playing and ui.kit_bar.lit == {'audition'} and 'not saved' in ui.said.cget('text')
    time.sleep(0.3)
    ui.play_pattern(ui.pattern)
    assert not notes.playing and dev.notes(0x92) and dev.notes(0x92) == dev.notes(0x82)  # none left on
    check_press(dev)
    check_switching(kits, dev)
    check_heard_outputs(kits, dev)
    check_refusals(kits, dev, notes)
    check_sent_heard(kits, dev)
    check_end(dev)
    check_cable(kits)
    check_stuck(kits)
    check_button(kits)
    usb.TR8S, device.pick_kit, ui.mem.state = real_device, real_pick, None


def check_press(dev):
    # its pads play on the TR-8S
    n = len(dev.log)
    ui.strip.pads[3][1].event_generate('<Button-1>')
    type(ui).play(ui, 4)  # the self-test replaced ui.play
    ui.audition.notes.stop()
    assert [x[:2] for x in dev.log[n:]] in ([(0x92, 63), (0x82, 63), (0x92, 64), (0x82, 64)], [(0x92, 64), (0x82, 64)])


def audition_text():
    return next(it['text'] for it in ui.kit_bar.items if it['key'] == 'audition')


def check_switching(kits, dev):
    # a pattern goes on where the picked kit is heard: here for one with samples, on the TR-8S for built-in sounds
    notes, pads = ui.audition.notes, [s.audio for s in ui.slots]
    here = lambda: (ui.groove.playing, notes.playing)
    notes.start()
    assert audition_text() == 'Auditioning on TR-8S'
    pick(kits[1])
    assert here() == (True, False) and [s.audio for s in ui.slots] == pads  # the pads are left alone
    assert audition_text() in ('Auditioning on Mac', 'Auditioning on computer')
    pick(kits[0])
    assert audition_text() == 'Auditioning on TR-8S'
    assert dev.kit == kits[0].body and 'Lain Is Gone is in kit slot 128' in ui.said.cget('text')
    assert here() == (False, True)
    ui.slots[0].set('bd', np.full((4410, 2), 0.5, 'float32'))
    ui.show_view(app.BUILD)
    ui.refresh()  # in Build the pads are what is heard, and back in the library the kit that is picked
    assert here() == (True, False) and list(ui.sounds) == ['BD']
    ui.show_view(app.LIBRARY)
    assert here() == (False, True)
    pick(kits[1])
    assert here() == (True, False) and list(ui.sounds) == ['BD', 'SD']
    ui.show_view(app.BUILD)
    assert here() == (True, False) and list(ui.sounds) == ['BD']
    ui.play_pattern(ui.pattern)
    pick(kits[0])
    assert here() == (False, False) and ui.on_tr8s()  # stopped stays stopped
    damaged = os.path.join(tmp, 'damaged.tr8proj')
    open(damaged, 'w').close()
    ui.pick_kit(damaged)
    assert 'could not be read' in ui.said.cget('text')


def check_heard_outputs(kits, dev):
    # another output is heard at once, and never changes the backup
    ui.set_pad_output(2, 3)
    assert dev.kit == t8k.with_outputs(kits[0].body, [*t8k.kit_outputs(kits[0].body)[:2], 3, *t8k.kit_outputs(kits[0].body)[3:]])
    assert ui.library.backup(kits[0].path)[0].body == kits[0].body
    ui.changed.clear()
    ui.forget_picked()
    ui.audition.notes.stop()


def check_sent_heard(kits, dev):
    # a kit with samples is heard on the TR-8S in the slot it was sent to, until it changes; nothing is put there
    path = os.path.join(tmp, 'sent.tr8proj')
    pad_kit.PadKit('Sent', ui.slots, dict(ui.meta), source=path).write(path)
    here, puts = lambda: (ui.groove.playing, ui.audition.notes.playing), lambda: [x for x in dev.log if x[0] == 'put']
    pick(kits[0])
    ui.pick_kit(path)
    assert not ui.on_tr8s() and 'send it there first' in ui.said.cget('text')
    for slot in (20, 127):  # the last one is the slot kits are put in: it gets its own kit back first
        ui.sent.slots.clear()
        ui.sent.add(path, ui.mem.state['kits'][slot])
        pick(kits[0])
        n = len(puts())
        ui.pick_kit(path)
        assert ui.on_tr8s() and dev.now == slot and f'in kit slot {slot + 1}, as you sent it' in ui.said.cget('text')
        assert puts()[n:] == ([] if slot == 20 else [('put', 127, b'own')])
    ui.play_pattern(0 if ui.pattern else 1)
    assert here() == (False, True)
    ui.show_view(app.BUILD)
    ui.show_view(app.LIBRARY)
    assert here() == (False, True) and ui.heard is None
    ui.audition.notes.stop()
    ui.set_pad_output(0, 6)
    assert not ui.on_tr8s() and 'send it again' in ui.said.cget('text')
    ui.sent.slots.clear()
    pick(kits[0])


def check_end(dev):
    # off: the slot has its own kit again and the TR-8S is on the kit it was on
    ui.toggle_audition()
    assert dev.kit == b'own' and dev.now == 40 and dev.log[-2:] == ['port closed', 'closed'] and ui.audition is None
    assert not ui.kit_bar.lit
    assert audition_text() == 'Audition on TR-8S'


def check_refusals(kits, dev, notes):
    # stopped by hand: it stays off for the next kit; a kit with the user's own samples is not sent; nor while it plays
    n = len(dev.log)
    pick(kits[1])
    assert len(dev.log) == n and '9 pads with a built-in sound' in ui.said.cget('text')
    dev.playing = True
    pick(kits[2])
    assert len(dev.log) == n and 'Stop the TR-8S' in ui.said.cget('text')
    dev.playing = False
    ui.library.hear_selected()
    assert dev.kit == kits[2].body and not notes.playing


def check_cable(kits):
    # the cable comes out: it says that the slot may not have its own kit back, and lets go of the TR-8S
    errors = []
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    ui.toggle_audition()
    SpareSlot.last.wrong = True
    pick(kits[0])
    assert ui.audition is None and 'stopped' in errors[0] and 'Kit slot 128 may still hold' in errors[1]
    assert SpareSlot.last.log[-1] == 'closed'


def check_stuck(kits):
    # the TR-8S does not follow program changes: it asks first, and then says so, also when it is on that slot already
    asked, SpareSlot.follows, ask = [], False, messagebox.askokcancel
    for answer in (False, True):
        messagebox.askokcancel = lambda *a, **k: asked.append(a[1]) or answer
        ui.toggle_audition()
        assert 'Rx Prog Chg' in asked[-1] and (ui.audition is not None) == answer == ('audition' in ui.kit_bar.lit)
    assert len(asked) == 2 and not [x for x in SpareSlot.last.log if x[0] == 'put' and x[2] == b'own']
    SpareSlot.last.now = 127
    pick(kits[0])
    assert 'You are not hearing Lain Is Gone' in ui.said.cget('text')
    SpareSlot.last.follows = True
    ui.library.hear_selected()
    assert 'Lain Is Gone is in kit slot 128' in ui.said.cget('text')
    ui.toggle_audition()
    assert SpareSlot.last.kit == b'own'
    SpareSlot.follows, messagebox.askokcancel = True, ask


def pressed():
    """After a press of the Audition button: (its text, is it lit, does a pattern play here, is the TR-8S in use)."""
    ui.press_audition()
    return audition_text(), 'audition' in ui.kit_bar.lit, ui.groove.playing, ui.audition is not None


def check_button(kits):
    # not auditioning: a kit whose samples are not on the TR-8S plays here, without asking for a slot; others play there
    here = f'on {listening.HERE}'
    pick(kits[1])
    assert audition_text() == f'Audition {here}' and not ui.kit_bar.lit
    assert pressed() == (f'Auditioning {here}', True, True, False)
    assert pressed() == (f'Audition {here}', False, False, False)
    ui.press_audition()
    pick(kits[0])
    assert audition_text() == 'Audition on TR-8S' and not ui.kit_bar.lit
    assert pressed() == ('Auditioning on TR-8S', True, False, True)
    pick(kits[1])
    assert pressed() == (f'Audition {here}', False, False, False)  # stops both
    check_button_sent()


def check_button_sent():
    # a kit of the user's: heard here until it is on the TR-8S, and again when it has changed since
    path = os.path.join(tmp, 'sent.tr8proj')
    ui.pick_kit(path)
    assert audition_text() == f'Audition on {listening.HERE}'
    ui.sent.add(path, ui.mem.state['kits'][20])
    ui.tr8s_changed()
    assert audition_text() == 'Audition on TR-8S'
    ui.set_pad_output(0, 5)
    assert audition_text() == f'Audition on {listening.HERE}'
    ui.sent.slots.clear()


class FakeLive:
    """live.Live without a MIDI input or a sound output."""

    def __init__(self, output, port):
        if port == 'gone':
            raise ValueError('gone is not connected')
        self.sampler, self.closed = live.Sampler(), False

    def close(self):
        self.closed = True


def check_midi_in(kits):
    # MIDI notes play the pads, or the kit picked in the library, with no pattern playing; and say so in the bar
    errors, real, live.Live = [], live.Live, FakeLive
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    text = lambda: next(it['text'] for it in ui.pat_bar.items if it['key'] == 'midi')
    ui.groove.stop()
    ui.slots[0].set('bd', np.full((4410, 2), 0.5, 'float32'))
    ui.refresh()
    ui.set_midi('gone')
    assert 'not connected' in errors[0] and text() == 'MIDI in: off ▾'
    ui.set_midi('Port 6')
    now = ui.live
    assert text() == 'MIDI in: Port 6 ▾' and list(now.sampler.sounds) == ['BD'] and not ui.groove.playing
    check_midi_there(kits, now.sampler)
    now.sampler.note([0x99, 36, 100])
    ui.light_pattern()
    assert 'midi' in ui.pat_bar.lit
    ui.set_midi(None)
    assert now.closed and text() == 'MIDI in: off ▾' and 'midi' not in ui.pat_bar.lit
    ui.dirty, live.Live = False, real


def check_midi_there(kits, sampler):
    # silent here while the TR-8S is heard: the notes play it too
    pick(kits[1])
    assert list(sampler.sounds) == ['BD', 'SD']
    pick(kits[0])
    assert 'press Audition' in ui.said.cget('text')
    ui.mem.state, usb.TR8S = device_state(500), SpareSlot
    ui.library.tree.selection_set(())
    ui.toggle_audition()
    assert sampler.sounds == {} and not ui.first  # no pattern starts by itself: the notes play
    pick(kits[1])
    assert list(sampler.sounds) == ['BD', 'SD']
    pick(kits[0])
    assert sampler.sounds == {}
    ui.toggle_audition()
    ui.show_view(app.BUILD)
    assert list(sampler.sounds) == ['BD']
    usb.TR8S, device.pick_kit, ui.mem.state = real_device, real_pick, None


path = os.path.join(tmp, 'before.bin')
make_backup(path, {2: ('Lain Is Gone', [27] * 10 + [90]), 5: ('Mine', [624, 625] + [27] * 9), 9: ('Techno', [27] * 11)})
ui.library.add_backups([path])
in_backup = ui.library.backup(path)
check_audition(in_backup)
check_midi_in(in_backup)
