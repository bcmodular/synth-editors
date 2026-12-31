"""What is heard: processing samples, the patterns, the sound output and notes that come in. No window."""
import contextlib
import math
import threading
import time
import types

import numpy as np

import bench  # noqa: F401  (first: it sets the paths)
from kits import slot
from kits import library as lib
from sound import dsp, groove, live, output
from tr8s import t8k
from window import waves

opened, connected = [], {'Mixer': 3}


def check_filters():
    # filters: slope sets the steepness; linear phase keeps the same magnitude with no delay (zero phase)
    imp = np.zeros((4096, 1), 'float32')
    imp[2048] = 1
    spec = lambda x: np.abs(np.fft.rfft(x[:, 0]))
    f = np.fft.rfftfreq(4096, 1 / dsp.RATE)
    at = lambda x, hz: spec(x)[np.argmin(abs(f - hz))]
    low = {sl: at(dsp.filt(imp, 'highpass', 1000, sl), 250) for sl in dsp.SLOPES}  # two octaves below the cutoff
    assert all(low[a] > low[b] for a, b in zip(dsp.SLOPES, dsp.SLOPES[1:]))  # steeper slope, less left
    assert abs(20 * np.log10(low[24]) + 48) < 2  # 24 dB/oct: about -48 dB two octaves down
    lin = dsp.filt(imp, 'highpass', 1000, 24, linear=True)
    assert abs(at(lin, 250) - low[24]) < 1e-3 and np.argmax(abs(lin[:, 0])) == 2048  # same magnitude, peak not delayed
    # a TR-8S copy sent before slopes existed (24 dB/oct, not linear) still matches a pad with those settings
    old = slot.Slot()
    old.set('x', imp)
    assert slot.PARAM_DEFAULTS.items() <= old.params().items()


def check_guard():
    # clip guard: a pad pushed over 0 dB is turned down as a whole (same shape), never clipped
    hot = slot.Slot()
    hot.set('hot', (0.9 * np.sin(np.linspace(0, 40 * np.pi, 4410))).astype('float32')[:, None])
    hot.gain = 6.0
    x = hot.render()[0][:, 0].astype(float)
    assert abs(x).max() <= 32768 and np.corrcoef(x, hot.audio[:, 0])[0, 1] > 0.9999  # a sine, not a squared-off one
    assert dsp.guard(np.array([[0.5], [-1.0]])).max() == 0.5  # at or below 0 dB: untouched (bit-identical re-use)


def check_rendering():
    # pad rendering: everything non-destructive, applied on export
    ones = np.full((44100, 2), 0.5, 'float32')
    s = slot.Slot()
    s.set('pad', ones)
    s.start, s.end, s.fade_in, s.fade_out = 100, 22150, 10, 10
    x, rate = s.render()
    assert rate == 44100 and x.shape == (22050, 2) and x[0, 0] == 0 and x[-1, 0] == 0 and x[441, 0] > 16000
    assert np.array_equal(s.audio, ones)  # source untouched

    # Fit: exactly one 128 KB block for the pad's current Mono / 22k settings, ending on the zero line
    loud = np.sin(np.arange(44100 * 5) * 2 * np.pi * 110 / 44100).astype('float32')[:, None].repeat(2, 1) * 0.9
    s.set('long', loud)
    s.fit = True
    for mono, lo, seconds in ((False, False, 0.743), (True, False, 1.486), (True, True, 2.972)):
        s.mono, s.lo = mono, lo
        x, rate = s.render()
        assert lib.cost(x.size * 2) == 131072 and x.size * 2 == s.nbytes(), (mono, lo, x.shape, s.nbytes())
        assert abs(s.length() / 44100 - seconds) < 0.001 and np.all(x[-1] == 0) and abs(int(x[-200, 0])) > 0
    s.fit = s.mono = s.lo = False
    assert s.nbytes() == 44100 * 5 * 4  # Fit off: the whole sound


def check_ends():
    # de-click: markers that cut into a loud sound still start and end exactly on the axis (S-curve, 3 ms)
    loud = np.sin(np.arange(44100 * 5) * 2 * np.pi * 110 / 44100).astype('float32')[:, None].repeat(2, 1) * 0.9
    s = slot.Slot()
    s.set('long', loud)
    s.start, s.end = 1000, 50000
    x, _ = s.render()
    assert np.all(x[0] == 0) and np.all(x[-1] == 0) and np.abs(x[300]).max() > 20000  # only the first ~3 ms touched
    s.set('own end', loud[:-37])  # untouched, but the sound's own last frame is far off the axis: de-clicked too
    x, _ = s.render()
    assert np.all(x[-1] == 0) and abs(int(loud[-38, 0] * 32768)) > 1000
    f = dsp.fade(np.ones((441, 1), 'float32'), 10, False)[:, 0]
    assert f[0] == 0 and abs(f[-1] - 1) < 1e-6 and f[1] < 0.001 and abs(f[220] - 0.5) < 0.01  # S-curve, not a line


def check_levels():
    sine = np.sin(np.arange(44100) * 2 * np.pi * 5000 / 44100).astype('float32')[:, None] * 0.9
    s = slot.Slot()
    s.set('sine', sine)
    s.lpf = 200.0
    assert np.abs(s.render()[0][4410:]).max() < 400
    s.lpf, s.hpf = slot.LPF_OFF, 200.0
    assert np.abs(s.render()[0][4410:]).max() > 25000
    s.hpf, s.gain = slot.HPF_OFF, -math.inf
    assert not s.render()[0].any()
    s.gain, s.norm = 0.0, True
    s.audio = sine * 0.25
    assert abs(int(np.abs(s.render()[0]).max()) - 32767) <= 1
    s.gain = 6.0  # +6 dB on a normalized sample clips, never wraps
    assert np.abs(s.render()[0]).max() == 32767
    assert abs(waves.pos_to_db(waves.db_to_pos(0.0))) < 1e-9 and waves.pos_to_db(0) == -math.inf and waves.pos_to_db(1) == 6.0
    ones = np.full((44100, 2), 0.5, 'float32')
    assert dsp.loud_range(np.pad(ones, ((100, 100), (0, 0)))) == (100, 44200)
    assert len(dsp.resample(np.zeros((48000, 1), 'float32'), 48000)) == 44100
    assert waves.fmt_time(0) == 'Off' and waves.fmt_time(1500) == '1.50 s' and waves.fmt_hz(20000, slot.LPF_OFF) == 'Off'


def check_patterns():
    # patterns: hits land on their steps, a pad's next hit and a closed hat cut a sound, tails carry over the loop point
    step = 44100 * 60 / 120 / 4
    hat = groove.Pattern('t', 120, 0.5, OH='X... .... .... ....', CH='..X. .... .... ....', BD='.... .... .... .X..')
    long = np.full((60000, 2), 0.5, 'float32')
    first, loop = groove.render(hat, dict(OH=long))
    assert len(loop) == round(step * 32) and first[0, 0] == 0.25 and first[round(step * 2) - 1, 0] == 0  # cut by CH
    assert not first[round(step * 2):round(step * 16)].any()
    first, loop = groove.render(hat, dict(BD=long))
    at = round(13.5 * step)  # step 13 is swung half a 16th late
    assert not first[:at].any() and first[at, 0] == 0.25
    assert loop[0, 0] == 0.25 and first[0, 0] == 0  # the last kick still rings over the loop's start, not the first time
    assert abs(groove.render(groove.PATTERNS[0], {p: np.ones((9000, 2), 'float32') for p in t8k.SLOTS})[1]).max() <= 1
    assert [p.name for p in groove.PATTERNS] == ['Techno', 'House', 'DnB', 'Garage', 'Boom Bap', 'Reggae', 'Electro', 'Reggaeton',
                                                 'Ambient']


def left_out(pattern):
    """The pads this pattern does not let hear well: with no hit at normal level that has at most two others on it."""
    steps = {pad: dict(pattern.hits(pad)) for pad in t8k.SLOTS}
    return [pad for pad, hits in steps.items() if not any(
        level >= groove.LEVELS['x'] and sum(i in other for other in steps.values()) <= 3 for i, level in hits.items())]


def check_all_pads():
    assert not {p.name: left_out(p) for p in groove.PATTERNS if left_out(p)}


class Out(output.Output):
    def devices(self):
        return connected

    def open(self, rate, callback, device):
        opened.append((rate, callback, device))
        return object()

    def close(self, stream):
        global closed
        closed += 1


def check_player():
    # the player: seamless repeats, a new loop fades in at the same place in the bar, and stopping ends on silence
    pl = groove.Player()
    ramp = np.repeat(np.arange(1000, dtype='float32')[:, None], 2, axis=1)
    pl.set(ramp, ramp + 1000)
    out = np.zeros((300, 2), 'float32')
    got = []
    for _ in range(8):
        assert pl.fill(out)
        got.append(out[:, 0].copy())
    got = np.concatenate(got)
    assert np.array_equal(got[:1000], np.arange(1000)) and np.array_equal(got[1000:2000], np.arange(1000, 2000))
    assert np.array_equal(got[2000:2400], np.arange(1000, 1400))
    half = np.full((500, 2), 7, 'float32')  # twice the tempo
    pl.set(half, half)
    pl.fill(out)
    assert out[0, 0] == 1400 and out[-1, 0] == 7 and pl.pos == 1200 + 300  # 2400 of 1000 -> 1200 of 500: same place
    pl.stopping = True
    assert not pl.fill(out) and out[0, 0] == 7 and out[-1, 0] == 0
    # the same through its stream: after the fade it is silent, and the stream is the window's to close
    pl = groove.Player(Out())
    connected['Mixer'] = 3
    pl.set(half, half)
    pl.start()
    callback, when = opened.pop()[1], types.SimpleNamespace(currentTime=5, outputBufferDacTime=5.25)
    assert pl.when(0) is None
    callback(out, len(out), when, None)
    assert (out == 7).all() and not pl.ended
    assert abs(pl.when(0) - time.monotonic() - 0.25) < 0.05 and abs(pl.when(3) - pl.when(1) - 1000 / groove.RATE) < 1e-9
    pl.stopping = True
    callback(out, len(out), when, None)
    assert pl.ended and out[0, 0] == 7
    callback(out, len(out), None, None)
    assert not out.any()


def check_resting():
    # the output stays open between kits, silent; it is opened again when another is wanted or it stopped asking for sound
    pl, loop, out = groove.Player(Out()), np.full((500, 2), 7, 'float32'), np.zeros((300, 2), 'float32')
    connected['Mixer'], when = 3, types.SimpleNamespace(currentTime=5, outputBufferDacTime=5.25)
    pl.set(loop, loop)
    opened.clear()
    pl.start()
    callback = opened[0][1]
    callback(out, len(out), when, None)
    pl.stop()  # no audio thread here to fade it out: silent all the same
    callback(out, len(out), when, None)
    assert not pl.playing and pl.resting and not out.any() and pl.when(0) is None
    pl.start()
    callback(out, len(out), when, None)
    assert len(opened) == 1 and pl.playing and (out == 7).all() and pl.pos == 300  # from the start
    pl.output.name = 'Mixer'
    pl.start()
    assert len(opened) == 2 and opened[1][2] == 3 and closed == 1
    pl.beat -= groove.DEAD
    pl.start()
    assert len(opened) == 3 and closed == 2
    pl.stop()
    pl.let_go()
    assert pl.resting
    pl.rested -= groove.IDLE
    pl.let_go()
    assert not pl.resting and closed == 3 and not pl.output.users
    opened.clear()


def check_stuck():
    # macOS never comes back from closing a stream: the window goes on, and says it at the next start
    o, never = output.Output(), threading.Event()
    output.LIMIT = 0.05
    o.close(types.SimpleNamespace(abort=lambda **k: never.wait(), close=None))
    assert o.stuck
    began = time.monotonic()
    pl = groove.Player(o)
    for _ in range(3):
        with contextlib.suppress(output.Stuck):
            pl.start()
            raise AssertionError('it started')
    assert not pl.playing and time.monotonic() - began < 0.05  # it does not wait for it again
    never.set()
    o.stuck = False
    with contextlib.suppress(ZeroDivisionError):
        o.in_time(lambda: 1 / 0)
        raise AssertionError('no problem was passed on')
    assert o.in_time(lambda: 5) == 5


def check_labels():
    # the sound output: a picked one gets previews and patterns; not connected, sound goes to the Mac's own and says so
    assert output.label(['A', 'B', 'A']) == ['A', 'B', 'A (2)']


def check_output():
    o = Out()
    assert not o.play(np.zeros((10, 2), 'float32'), 44100) and not opened  # none picked: the Mac's own output
    o.name = 'Mixer'
    assert o.play(np.full((5, 1), 16384, 'int16'), 22050) and opened[0][0] == 22050 and opened[0][2] == 3
    block = np.ones((4, 2), 'float32')
    opened[0][1](block, 4, None, None)
    assert (block == 0.5).all()  # mono on both sides
    opened[0][1](block, 4, None, None)
    assert (block[:1] == 0.5).all() and not block[1:].any()  # the rest of the last block is silent
    # the audio thread never ends the stream, which can freeze the app: it goes on with silence, and the window closes it
    o.let_go()
    assert o.stream
    rest = np.ones((22050, 2), 'float32')
    opened[0][1](rest, len(rest), None, None)
    assert not rest.any() and o.stream
    o.let_go()
    assert o.stream is None and not o.over
    connected.clear()
    assert not o.play(np.zeros((10, 2), 'float32'), 44100) and o.missing and o.stream is None


def filled(sampler, now, *notes):
    """The block of 100 frames made at frame `now`, after these (note, frame it came in)."""
    out = np.zeros((100, 2), 'float32')
    for number, at in notes:
        sampler.note([0x99, number, 127], 10 + (at + 0.5) / live.RATE)
    sampler.fill(out, 10 + now / live.RATE)
    return out[:, 0]


def check_sampler():
    # a note sounds one block later, at its own place in it; hats choke with a short fade
    s = live.Sampler()
    s.sounds = dict(OH=np.ones((1000, 2), 'float32'), CH=np.full((30, 2), 0.5, 'float32'))
    s.since = 10
    out = filled(s, 100, (46, 40))
    assert not out[:40].any() and (out[40:] == groove.HEADROOM).all()
    assert (filled(s, 200) == groove.HEADROOM).all()
    out = filled(s, 300, (42, 210))
    assert (out[:10] == 0.5).all() and out[10] == 0.75 and (np.diff(out[10:40]) < 0).all() and 0 < out[89] < out[41]
    assert not filled(s, 400)[50:].any() and not s.voices
    assert not filled(s, 500, (36, 410)).any()  # no sound on that pad


def check_notes():
    # only note ons of the TR-8S's pads on its channel
    s = live.Sampler()
    for m in ([0x90, 46, 127], [0x99, 60, 127], [0x99, 46, 0], [0x89, 46, 64], [0xF8], [0xC9, 5]):
        s.note(m)
    assert not s.notes and [live.PADS[n] for n in (36, 38, 51)] == ['BD', 'SD', 'RC']


def check_relay():
    # notes go on to the TR-8S after the delay, in order; what comes straight back does not go round for ever
    r, came = live.Relay(), []
    r.put('BD', 100, time.monotonic())  # nothing listens
    r.to, r.delay = lambda pad, velocity: came.append((pad, velocity, time.monotonic())), 0.03
    start = time.monotonic()
    for pad, velocity, at in (('BD', 100, 0), ('SD', 90, 0.001), ('BD', 100, 0.032), ('BD', 0, 0.034), ('BD', 80, 0.08)):
        r.put(pad, velocity, start + at)
    time.sleep(0.2)
    r.close()
    assert [c[:2] for c in came] == [('BD', 100), ('SD', 90), ('BD', 0), ('BD', 80)] and 0.03 <= came[0][2] - start < 0.06, came


check_filters()
check_guard()
check_rendering()
check_ends()
check_levels()
check_patterns()
check_all_pads()
check_player()
closed = 0
check_resting()
check_stuck()
check_labels()
check_output()
check_sampler()
check_notes()
check_relay()
