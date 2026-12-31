"""Hearing kits with the pattern buttons: each pad on the TR-8S or on this computer, and from MIDI notes. The TR-8S is borrowed
for it and given back."""
import contextlib
import os
import time
from tkinter import messagebox

import numpy as np

from bench import device_state, make_backup, tmp  # first: it sets the paths
from the_app import pick, ui
import app
from actions import audition
from kits import pad_kit
from sound import live
from tr8s import backup, kit_setup, songs, t8k
from tr8s import tr8s_usb as usb
real_device = usb.TR8S


class SpareSlot:
    """A TR-8S for auditioning: keeps what was asked of it. Anything that would save is an AttributeError."""
    TR8SError = usb.TR8SError

    def __init__(self):
        self.log, self.kit, self.playing, self.now, self.wrong = [], b'own', False, 40, False
        self.version = ('3.00', '0000')
        if self.away:
            raise usb.TR8SError('no TR-8S MIDI ports')
        SpareSlot.last = self

    follows = True  # Rx Prog Chg
    away = False  # is it not connected?

    is_playing = lambda self: self.playing
    read_kit = lambda self, k: device_state(500)['kits'][k]
    read_midi = lambda self: dict(channel=2, kit_channel=4, notes=list(range(60, 71)), programs=self.follows)
    current_kit = lambda self: self.now
    saved = {}  # {kit slot: what is saved there}, for songs
    get_data = lambda self, kind, k: self.saved.get(k, self.kit)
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


said = lambda: ui.said.cget('text')
here = lambda: (ui.groove.playing, ui.audition is not None and ui.audition.notes.playing)  # what plays: this computer, the TR-8S
bar = lambda: [it['key'] for it in ui.pat_bar.items]


def genre():
    """Press the button of the pattern that is picked: starts it, or stops it."""
    ui.play_pattern(ui.pattern)
    return ui.pattern in ui.pat_bar.lit


def check_borrowing(kits):
    # nothing plays: a click on a kit leaves the TR-8S alone. A pattern borrows it, and gives it back when it stops
    pick(kits[0])
    assert ui.audition is None and 'Press Space' in said()
    assert genre()
    dev = SpareSlot.last
    assert dev.rest() == [(0xC4, 126), 'lock', ('put', 127, kits[0].body), 'unlock', (0xC4, 127)]
    assert here() == (False, True) and 'Lain Is Gone is in kit slot 128, not saved' in said()
    time.sleep(0.3)
    assert not genre() and dev.notes(0x92) and dev.notes(0x92) == dev.notes(0x82)  # none left on
    check_given_back(dev)


def check_given_back(dev):
    assert ui.audition is None and dev.kit == b'own' and dev.now == 40 and dev.log[-2:] == ['port closed', 'closed']


def check_places(kits):
    # each kit plays where its sounds are, and the pattern goes on: built in, samples, both, and samples again
    pick(kits[1])
    assert genre() and here() == (True, False) and ui.audition is None and 'heard on this computer' in said()
    assert list(ui.sounds) == t8k.SLOTS
    pick(kits[0])
    dev, notes = SpareSlot.last, ui.audition.notes
    assert here() == (False, True) and dev.kit == kits[0].body
    pick(kits[1])
    assert here() == (True, False) and ui.audition  # kept for the next kit
    pick(kits[3])
    check_both(kits, notes, dev)
    pick(kits[1])
    assert here() == (True, False) and 'lag' not in bar()
    pick(kits[0])
    assert here() == (False, True) and not notes.mute
    check_heard_outputs(kits, dev)
    check_views(kits, dev)
    check_sent_heard(kits, dev)
    check_song_heard(kits, dev)
    genre()
    check_given_back(dev)


def check_song_heard(kits, dev):
    # a copy of a song is heard on the TR-8S in its own slot, all of it, for as long as that has the same kit; nothing is put there
    tones = [624, 625] + [30 + i for i in range(9)]
    entry = np.zeros(64, 'uint8').tobytes()
    song = backup.Kit('', 25, 'Song', tones, [f'S {i}' for i in range(11)], t8k.with_instruments(kits[3].body, kits[3].body, []))
    shelf = ui.library.shelf
    copy = shelf.add(song, {t: (entry, entry) for t in tones[:2]}, {t: np.full((900, 1), 9000, 'int16') for t in tones[:2]})
    shelf.songs[copy.kit.path] = copy = copy._replace(samples={t: dict(rate=44100, entry='') for t in tones[:2]})
    puts = lambda: [x for x in dev.log if x[0] == 'put']
    load, songs.load = songs.load, lambda kit: ('Song', [(f'S {i}', np.full((900, 1), 9000, 'int16'), 44100) if t >= 624 else
                                                         (f'S {i}', t, None) for i, t in enumerate(tones)], backup.settings(kit))
    ui.pick_kit(copy.kit)
    assert here() == (True, True)  # not known to be there: its samples play here
    pick(kits[0])
    shelf.seen[25], dev.saved = copy.mark, {25: copy.kit.body}
    n = len(puts())
    ui.pick_kit(copy.kit)
    assert here() == (False, True) and dev.now == 25 and puts()[n:] == [] and 'in its own kit slot, 2-10' in said()
    assert not ui.audition.notes.mute and not ui.along
    check_song_replaced(kits, dev, copy)
    songs.load, dev.saved, ui.replaced = load, {}, frozenset()
    os.remove(copy.kit.path)
    shelf.seen.clear()
    shelf.scan()


def check_song_replaced(kits, dev, copy):
    pick(kits[0])
    dev.saved = {25: kits[2].body}  # changed on the TR-8S since the last check
    ui.pick_kit(copy.kit)
    assert here() == (True, True) and ui.sent_slot(ui.picked) is None and dev.now == 127
    pick(kits[0])


def struck(notes, seconds):
    """[(pad, when)] of what the TR-8S is told to play in this time, from the start of the pattern."""
    came, send = [], notes.port
    stop = lambda: (notes.stop(), ui.groove.stop())
    notes.port = lambda m: (came.append((m[1] - 60, time.monotonic())) if m[0] == 0x92 else None, send(m))
    stop()
    ui.play_there()
    time.sleep(seconds)
    stop()
    notes.port = send
    return came


def check_both(kits, notes, dev):
    # a kit with samples and built-in sounds: together, in time, and the lights show all of it
    assert here() == (True, True) and ui.row_heard() is ui.strip and 'lag' in bar()
    assert t8k.kit_tones(dev.kit)[2:] == kits[3].tones[2:] and 'samples play on this computer' in said()
    came = struck(notes, 1.2)
    assert list(ui.sounds) == ['BD', 'SD'] and came and not {0, 1} & {pad for pad, _ in came}
    check_in_time(notes)
    ui.groove.now, ui.groove.pos = ui.groove.next, 0
    ui.new_hits()
    ui.groove.pos = len(ui.groove.now[1]) - 1  # once round
    notes.struck.append('CH')
    assert {'BD', 'SD', 'CH'} == set(ui.new_hits())
    ui.set_lag(500)
    assert ui.lag == 100 and notes.lag == 0.1 and 'TR-8S +100 ms' in [it['text'] for it in ui.pat_bar.items]
    ui.set_lag(0)
    ui.play_there()
    check_both_pads(dev)
    check_both_build(kits, notes, dev)


def check_both_pads(dev):
    n = len(dev.log)
    ui.audition.notes.stop()
    type(ui).play(ui, 0)  # a sample: here
    assert not dev.log[n:] or (0x92, 60) not in [x[:2] for x in dev.log[n:]]
    type(ui).play(ui, 5)
    assert (0x92, 65) in [x[:2] for x in dev.log[n:]]
    ui.play_there()


def check_in_time(notes):
    # the TR-8S's notes are where the sound of this computer is, plus the lag; also when they begin later
    for lag in (0, 40):
        ui.set_lag(lag)
        step = 60 / ui.bpm / 4
        came = struck(notes, 1)
        off = [(at - ui.groove.mark[1] - lag / 1000) / step for _, at in came]
        assert max(abs(o - round(o)) for o in off) * step < 0.012, off
    ui.groove.start()
    ui.groove.mark = 0, time.monotonic() - 1.03 * step, step * 32
    notes.start()
    time.sleep(0.2)
    assert notes.in_time(1, 0, step)[0] > 1  # not all that it missed at once
    ui.set_lag(0)


def check_both_build(kits, notes, dev):
    # in Build another sample on a pad does not send the kit again
    source, was = ui.picked.source, ui.state()
    ui.show_view(app.BUILD)
    ui.edit_kit(source)
    assert ui.along and here() == (True, True) and ui.row_heard() is ui
    n = len(dev.log)
    ui.slots[0].set('other', np.full((4410, 2), 0.25, 'float32'))
    ui.refresh()
    assert not [x for x in dev.log[n:] if x[0] == 'put'] and ui.along and notes.mute == ['BD', 'SD']
    assert ui.sounds['BD'][0] is ui.slots[0].audio
    ui.remember('x', was)
    ui.undo()
    assert here() == (True, True) and all(s.empty() for s in ui.slots)  # nothing on the pads: it plays on
    ui.show_view(app.LIBRARY)
    assert ui.along and ui.heard is ui.picked.slots and here() == (True, True)


def check_heard_outputs(kits, dev):
    # another output is heard at once, and never changes the backup
    ui.set_pad_output(2, 3)
    outputs = t8k.kit_outputs(kits[0].body)
    assert dev.kit == kit_setup.without_sends(t8k.with_outputs(kits[0].body, [*outputs[:2], 3, *outputs[3:]]), [2])
    assert ui.library.backup(kits[0].path)[0].body == kits[0].body
    ui.changed.clear()
    ui.forget_picked()
    pick(kits[0])


def check_views(kits, dev):
    # in Build the pads are what is heard, and back in the library the kit that is picked
    ui.slots[0].set('bd', np.full((4410, 2), 0.5, 'float32'))
    ui.show_view(app.BUILD)
    ui.refresh()
    assert here() == (True, False) and list(ui.sounds) == ['BD']
    ui.show_view(app.LIBRARY)
    assert here() == (False, True) and dev.kit == kits[0].body
    damaged = os.path.join(tmp, 'damaged.tr8proj')
    open(damaged, 'w').close()
    ui.pick_kit(damaged)
    assert 'could not be read' in said()


def check_sent_heard(kits, dev):
    # a kit with samples is heard on the TR-8S in the slot it was sent to, until it changes; nothing is put there
    path = os.path.join(tmp, 'sent.tr8proj')
    pad_kit.PadKit('Sent', ui.slots, dict(ui.meta), source=path).write(path)
    puts = lambda: [x for x in dev.log if x[0] == 'put']
    pick(kits[0])
    ui.pick_kit(path)
    assert here() == (True, False)
    for slot in (20, 127):  # the last one is the slot kits are put in: it gets its own kit back first
        ui.sent.slots.clear()
        ui.sent.add(path, ui.mem.state['kits'][slot])
        pick(kits[0])
        n = len(puts())
        ui.pick_kit(path)
        assert here() == (False, True) and dev.now == slot and f'in kit slot {slot + 1}, as you sent it' in said()
        assert puts()[n:] == ([] if slot == 20 else [('put', 127, b'own')])
    ui.play_pattern(0 if ui.pattern else 1)
    ui.show_view(app.BUILD)
    ui.show_view(app.LIBRARY)
    assert here() == (False, True) and not ui.along
    ui.set_pad_output(0, 6)
    assert here() == (True, False) and 'changed since you sent it' in said()
    # one with built-in sounds as well: once it is sent, none of it plays here
    pick(kits[3])
    pad_kit.PadKit('Sent', ui.picked.slots, dict(ui.meta), source=path).write(path)
    ui.forget_picked()
    ui.sent.slots.clear()
    ui.pick_kit(path)
    assert here() == (True, True)
    ui.sent.add(path, ui.mem.state['kits'][20])
    ui.there = None
    ui.pick_kit(path)
    assert here() == (False, True) and dev.now == 20 and not ui.audition.notes.mute
    ui.sent.slots.clear()
    pick(kits[0])


def check_pads(kits):
    # a pad alone also borrows it, until no pad was played for a while. Never while its own pattern plays
    pick(kits[0])
    ui.strip.pads[3][1].event_generate('<Button-1>')
    type(ui).play(ui, 4)
    dev = SpareSlot.last
    assert here() == (False, False) and (0x92, 64) in [x[:2] for x in dev.log] and dev.kit == kits[0].body and ui.letting_go
    dev.playing = True
    ui.let_go_of_tr8s()
    assert ui.audition and 'Stop the TR-8S' in said()
    dev.playing = False
    ui.let_go_of_tr8s()
    check_given_back(dev)
    pick(kits[1])
    was = SpareSlot.last
    type(ui).play(ui, 0)
    assert ui.audition is None and SpareSlot.last is was  # a sample needs no TR-8S


def check_not_there(kits):
    # without a TR-8S the samples play, and it says why the rest does not
    SpareSlot.away = True
    pick(kits[0])
    assert not genre() and here() == (False, False) and 'built-in sounds only' in said() and 'no TR-8S' in said()
    pick(kits[3])
    assert genre() and here() == (True, False) and '9 pads with a built-in sound' in said() and 'no TR-8S' in said()
    type(ui).play(ui, 5)
    assert ui.audition is None
    SpareSlot.away = False
    pick(kits[0])  # it is there now
    assert here() == (False, True)
    dev = SpareSlot.last
    dev.playing = True  # its own pattern: not in between
    n = len(dev.log)
    pick(kits[2])
    assert not [x for x in dev.log[n:] if x[0] == 'put'] and here() == (False, False) and 'Stop the TR-8S' in said()
    dev.playing = False
    assert genre() and dev.kit == kits[2].body
    genre()
    check_given_back(dev)


def check_cable(kits):
    # the cable comes out: it says that the slot may not have its own kit back, and lets go of the TR-8S
    errors, real = [], messagebox.showerror
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    pick(kits[2])
    genre()
    SpareSlot.last.wrong = True
    pick(kits[0])
    assert ui.audition is None and 'stopped answering' in errors[0] and 'Kit slot 128 may still hold' in errors[1]
    assert SpareSlot.last.log[-1] == 'closed' and not ui.pat_bar.lit
    messagebox.showerror = real


def check_stuck(kits):
    # the TR-8S is set not to follow program changes: it says so; or it does not in spite of its setting
    SpareSlot.follows = False
    pick(kits[0])
    assert not genre() and 'Rx Prog Chg to ON' in said() and ui.audition is None
    assert not [x for x in SpareSlot.last.log if x[0] == 'put']
    SpareSlot.follows = True
    genre()
    dev = SpareSlot.last
    dev.follows = False
    pick(kits[2])
    assert 'You are not hearing Techno' in said()
    dev.follows = True
    ui.library.hear_selected()
    assert 'Techno is in kit slot 128' in said()
    genre()
    check_given_back(dev)


def check_let_go():
    # a pad that is pressed is let go of on the TR-8S, also when nothing else follows: some sounds would go on for ever
    sent = []
    notes = audition.Notes(sent.append, 9, range(40, 51))
    notes.press(0)
    notes.press(1)
    time.sleep(audition.HOLD + 0.1)
    assert [m[:2] for m in sent] == [[0x99, 40], [0x89, 40], [0x99, 41], [0x89, 41]] and not notes.held


class FakeLive:
    """live.Live without a MIDI input or a sound output."""

    def __init__(self, output, port):
        if port == 'gone':
            raise ValueError('gone is not connected')
        self.sampler, self.closed, self.lag = live.Sampler(), False, None
        self.sampler.passed = lambda pad, velocity, at: self.to and self.to(pad, velocity)

    def pass_on(self, to, lag):
        self.to, self.lag = to, lag

    def close(self):
        self.closed = True


def check_midi_in(kits):
    # MIDI notes play the pads, or the kit picked in the library, with no pattern playing; and say so in the bar
    errors, real, live.Live = [], live.Live, FakeLive
    messagebox.showerror = lambda *a, **k: errors.append(a[1]) or 'ok'
    text = lambda: next(it['text'] for it in ui.pat_bar.items if it['key'] == 'midi')
    ui.show_view(app.BUILD)
    ui.set_midi('gone')
    assert 'not connected' in errors[0] and text() == 'MIDI in: off ▾'
    ui.set_midi('Port 6')
    now = ui.live
    assert text() == 'MIDI in: Port 6 ▾' and list(now.sampler.sounds) == ['BD'] and not ui.groove.playing
    check_midi_there(kits, now.sampler)
    now.sampler.note([0x99, 36, 100])
    ui.light_pattern()
    assert 'midi' in ui.pat_bar.lit
    check_not_both(now.sampler)
    ui.set_midi(None)
    assert now.closed and text() == 'MIDI in: off ▾' and 'midi' not in ui.pat_bar.lit
    check_given_back(SpareSlot.last)
    ui.dirty, live.Live = False, real


def check_not_both(sampler):
    # no pattern starts while a sequencer plays
    assert not genre() and not ui.pattern_on() and 'Stop the sequencer' in ui.build_said.cget('text')
    sampler.heard -= 3
    assert genre() and not genre()


def came(*numbers):
    """What the TR-8S gets when these pads are hit and let go."""
    SpareSlot.last.log.clear()
    for status in (0x99, 0x89):
        for n in numbers:
            ui.live.sampler.note([status, n, 90])
    return SpareSlot.last.log


def check_midi_both(kits):
    assert came(36, 38, 43) == [(0x92, 62, 90), (0x82, 62, 0)] and ui.live.lag == ui.lag / 1000
    dev = SpareSlot.last
    dev.log.clear()
    ui.live.sampler.note([0x99, 43, 90])
    pick(kits[0])  # a note that is held when the kit changes ends first
    assert dev.log[:2] == [(0x92, 62, 90), (0x82, 62, 0)]
    pick(kits[3])


def check_midi_there(kits, sampler):
    # each pad sounds where a pattern would play it: the notes for what is on the TR-8S are passed on. It is borrowed for as long
    # as MIDI in is on
    pick(kits[1])
    assert list(sampler.sounds) == t8k.SLOTS and here() == (False, False)
    pick(kits[0])
    assert sampler.sounds == {} and SpareSlot.last.kit == kits[0].body and here() == (False, False)
    assert came(36, 51) == [(0x92, 60, 90), (0x92, 70, 90), (0x82, 60, 0), (0x82, 70, 0)] and ui.live.lag is None
    ui.midi_direct = True  # they have reached the TR-8S already
    ui.update_midi()
    assert came(36) == []
    ui.midi_direct = False
    pick(kits[3])
    assert list(sampler.sounds) == ['BD', 'SD'] and ui.along
    check_midi_both(kits)
    genre()
    genre()
    assert ui.audition and here() == (False, False)
    ui.show_view(app.BUILD)
    assert list(sampler.sounds) == ['BD']


path = os.path.join(tmp, 'before.bin')
make_backup(path, {2: ('Lain Is Gone', [27] * 10 + [90]), 5: ('Mine', [624, 625] * 5 + [624]), 9: ('Techno', [27] * 11),
                   12: ('Both', [624, 625] + [30 + i for i in range(9)])})
ui.library.add_backups([path])
in_backup = ui.library.backup(path)
ui.mem.state, usb.TR8S = device_state(500), SpareSlot
audition.SWITCH = 0.001  # this one changes kits at once
for check in (check_borrowing, check_places, check_pads, check_not_there, check_cable, check_stuck):
    check(in_backup)
check_midi_in(in_backup)
check_let_go()
usb.TR8S, ui.mem.state = real_device, None
