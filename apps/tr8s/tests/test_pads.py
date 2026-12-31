"""The pads: their buttons and keys, patterns that play the kit, and the flash of a pad that sounds."""
import time
import types as types_
from tkinter import messagebox, ttk

import numpy as np

from the_app import root, ui  # first: it sets the paths
import config
from actions import audition, flashing
from sound import groove, live, preview
from tr8s import t8k
from window import look

BEAT = groove.Pattern('Beat', 134, BD='X... X... X... X...', CH='x.o. x.o. x.o. x.o.', RS='...x .... .... ....',
                      CC='X... .... .... .... .... .... .... ....')


def check_drawn():
    # pads and toolbars are drawn on canvases: real clicks on their drawn buttons must reach the right action
    root.deiconify()  # drawn only once the window has a real size
    root.update()
    for p_ in ui.pads:
        p_['drawn'] = None
    ui.refresh()
    root.update()


def click(cv, tag):
    x0, y0, x1, y1 = cv.bbox(cv.find_withtag(tag)[0])
    cv.event_generate('<Motion>', x=(x0 + x1) // 2, y=(y0 + y1) // 2)
    cv.event_generate('<Button-1>', x=(x0 + x1) // 2, y=(y0 + y1) // 2)
    root.update()


def check_buttons():
    ui.slots[0].set('Click', np.full((441, 1), 0.1, 'float32'))
    ui.refresh()
    root.update()
    click(ui.pads[0]['cv'], 'b:fit')
    assert ui.slots[0].fit
    click(ui.pads[0]['cv'], 'b:clear')
    assert ui.slots[0].audio is None
    ui.size_menu.invoke(look.ZOOMS.index(1.2))  # the Size dropdown
    assert ui.zoom == 1.2 and any(it['text'] == 'Size 120% ▾' for it in ui.bar.items)
    ui.set_zoom(1.0)
    root.withdraw()


def check_mute():
    # a muted pad is left out of patterns, until it gets another sound
    for i, name in enumerate(('bd', 'sd')):
        ui.slots[i].set(name, np.full((4410, 1), 0.5, 'float32'))
    ui.refresh()
    ui.play_pattern(1)
    ui.toggle_mute(0)
    ui.refresh()
    assert ui.muted == {'BD'} and list(ui.sounds) == ['SD'] and ui.slots[0].audio is not None
    ui.slots[0].set('bd 2', np.full((4410, 1), 0.4, 'float32'))
    ui.refresh()
    assert not ui.muted and list(ui.sounds) == ['BD', 'SD']
    ui.play_pattern(1)


def check_playing():
    # in the window: starts, follows pad changes without processing the other pads again, stops
    for s_ in ui.slots:
        s_.clear()
    ui.play_pattern(1)
    assert not ui.groove.playing and 'no kit to play' in ui.build_said.cget('text') and ui.pat_bar.lit == set()
    ui.slots[0].set('bd', np.full((4410, 1), 0.5, 'float32'))
    ui.slots[1].set('sd', np.full((4410, 2), 0.5, 'float32'))
    ui.play_pattern(1)
    assert ui.groove.playing and ui.pat_bar.lit == {1} and ui.bpm == groove.PATTERNS[1].bpm
    was, bd, sd_ = ui.groove.next, ui.sounds['BD'][2], ui.sounds['SD'][2]
    ui.refresh()
    assert ui.groove.next is was  # nothing that sounds different: the loop is left alone
    ui.toggle(1, 'mono')
    assert ui.groove.next is not was and ui.sounds['BD'][2] is bd and ui.sounds['SD'][2] is not sd_
    ui.set_bpm(150)
    assert len(ui.groove.next[1]) == round(44100 * 60 / 150 / 4 * 32)
    ui.clear(1)
    assert 'SD' not in ui.sounds
    ui.play_pattern(1)
    assert not ui.groove.playing and ui.pat_bar.lit == set()
    assert [it['key'] for it in ui.pat_bar.items if it['text'].startswith('Techno')] == [0]  # a key of 0 lights up too
    ui.key(type('E', (), dict(char=' ', widget=root)))
    assert ui.groove.playing and ui.bpm == 150  # Space: same pattern, tempo kept
    ui.play_pattern(2)
    assert ui.groove.playing and ui.bpm == 174


def check_flashing():
    # the pattern that plays here lights the pads it hits when they are heard: later than they are made, by the output's delay
    seen, light = [], ui.light_led
    ui.light_led = lambda i, on: (seen.append((i, on)), light(i, on))
    step = len(ui.groove.next[1]) / groove.STEPS
    ui.groove.now, ui.groove.stream = ui.groove.next, types_.SimpleNamespace(latency=step / groove.RATE)
    first, groove.PATTERNS[0], ui.pattern, ui.heard_to = groove.PATTERNS[0], BEAT, 0, flashing.START
    ui.sounds = dict.fromkeys(('BD', 'CH', 'RS'), (0, 0, 0))
    for at, hits in ((0.5, []), (1.5, ['BD', 'CH']), (2, []), (4.5, ['CH', 'RS']), (33.5, None), (34, [])):
        ui.groove.pos, seen[:] = round(at * step), []
        ui.look_at_pads()
        assert hits is None or [t8k.SLOTS[i] for i, on in seen if on] == hits, (at, seen)
    ui.groove.pos = round(1.2 * step)  # started again
    assert ui.pattern_hits() == ['BD', 'CH', 'CC']
    groove.PATTERNS[0] = first
    del ui.light_led


def check_flash_ends():
    # a flash ends by itself, and with nothing playing the app stops looking
    color = lambda i: ui.pads[i]['cv'].itemcget('led', 'fill')
    ui.pads[0]['cv'].create_oval(0, 0, 9, 9, tags='led')  # hidden windows are not drawn
    ui.flash(0)
    own = look.HEX[ui.meta['colors'][0]]
    assert color(0) == look.led(own, True) != look.led(own, False) != own
    ui.groove.stream = None
    end = time.time() + 2
    while ui.flashes and time.time() < end:
        root.update()
    assert not ui.flashes and color(0) == look.led(own, False) and ui.looking is None and ui.heard_to == flashing.START
    ui.groove.stream, ui.sounds = True, {}  # as before: the pads are made again
    ui.update_groove()


def check_flashing_there():
    # notes that come in light the pads too, and Library shows it at the instruments of the picked kit
    s = live.Sampler()
    s.begin('SD', 100, 0)
    assert flashing.taken(s.struck) == ['SD'] and not s.struck
    sent = []
    n = audition.Notes(sent.append, 9, range(40, 51))
    n.set(BEAT, 134)
    assert n.step(0) == {p: (40 + t8k.SLOTS.index(p), 127 if p != 'CH' else n.step(0)['CH'][1]) for p in ('BD', 'CH', 'CC')}
    n.start()
    time.sleep(0.1)
    n.stop()
    n.press(0)
    assert sent[-1][0] == 0x99
    n.press(1)
    time.sleep(audition.HOLD + 0.1)  # no pad stays held: some sounds would go on for ever
    assert [m[:2] for m in sent[-4:]] == [[0x99, 40], [0x89, 40], [0x99, 41], [0x89, 41]] and not n.held
    assert list(n.struck)[:3] == ['BD', 'CH', 'CC'] and len(sent) >= 6
    lamp = lambda: ui.strip.lamps[1].itemcget('led', 'fill')
    ui.strip.light_led(1, True)
    assert lamp() == look.led(ui.strip.colors[1], True)
    ui.strip.light_led(1, False)
    assert lamp() == look.led(ui.strip.colors[1], False)


def check_picked_output():
    text = lambda: next((it['text'] for it in ui.pat_bar.items if it['key'] == 'output'), None)
    if config.MAC:
        starts = []
        ui.groove.start = lambda: (starts.append(preview.out.name), setattr(ui.groove, 'stream', True))
        ui.set_output('Mixer')
        assert starts == ['Mixer'] and ui.groove.playing and text() == 'Output: Mixer ▾'  # goes on there
        preview.out.missing = True
        ui.show_output()
        assert text() == 'Output: Mixer (not connected) ▾'
        ui.set_output(None)
        assert text() == 'Output: Mac ▾' and ui.groove.playing
    ui.groove.stop()


def check_keys():
    # keys 1..0, - play pads; typing in a text field does not
    played = []
    ui.play = played.append
    ev = lambda c, w: type('E', (), dict(char=c, widget=w))
    ui.key(ev('1', root))
    ui.key(ev('-', root))
    ui.key(ev('2', ttk.Entry(root)))
    assert played == [0, 10]


check_drawn()
check_buttons()
check_mute()
check_playing()
check_flashing()
check_flash_ends()
check_flashing_there()
check_picked_output()
check_keys()
