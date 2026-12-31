"""Audition patterns: short drum loops played with the samples on the pads. No UI here.

A pattern is rendered to one loop in memory (render); Player repeats it and swaps in a new one at the same place in
the bar when a pad, the pattern or the tempo changes, so kits can be changed while they play."""
import math
import time

import numpy as np

from sound.output import Output
from tr8s import t8k

RATE = t8k.RATE
STEPS = 32  # two bars of 16ths
LEVELS = {'X': 1.0, 'x': 0.7, 'o': 0.35}  # accent, normal, ghost; any other character is a rest
HEADROOM = 0.5  # pads add up: half level leaves room for several at once
IDLE = 20  # seconds the output stays open after a stop
DEAD = 0.5  # seconds without a request for sound: the output is gone
CUT_MS = 3  # fade where a sound is cut by its next hit
CHOKES = {'OH': 'CH'}  # a closed hat cuts the open one


class Pattern:
    """name, tempo, swing (how late every second 16th is, in 16ths) and one or two bars of 16 steps per pad."""

    def __init__(self, name, bpm, swing=0.0, **pads):
        self.name, self.bpm, self.swing, self.pads = name, bpm, swing, {}
        for pad, bars in pads.items():
            steps = bars.replace(' ', '')
            if pad not in t8k.SLOTS or len(steps) not in (16, STEPS):
                raise ValueError(f'{name}: {pad} needs 16 or {STEPS} steps')
            self.pads[pad] = steps * (STEPS // len(steps))

    def hits(self, pad):
        """[(step, level), ...]"""
        return [(i, LEVELS[c]) for i, c in enumerate(self.pads.get(pad, '')) if c in LEVELS]

    def struck(self, since, until):
        """The pads hit between these two places, in times round the loop from its first start (Player.place)."""
        at = lambda i: (i + self.swing * (i % 2)) / STEPS
        return [pad for pad in self.pads
                if any(until >= at(i) and math.floor(until - at(i)) > math.floor(since - at(i)) for i, _ in self.hits(pad))]


# every pattern hits all 11 pads, each at least once at full or normal level and with no more than two others, so that an
# audition leaves none out
PATTERNS = [
    Pattern('Techno', 140,
            BD='X... X... X... X...',
            LT='..x. .... ..x. ...o',
            MT='...x .... .x.. ....',
            HT='.... ..x. .... .x..',
            CH='oxox oxox oxox ox.. oxox oxox oxox oxox',
            RC='..X. ..X. ..X. .... ..X. ..X. ..X. ..X.',
            OH='.... .... .... ..X. .... .... .... ....',
            HC='.... .... .... .... .... X... .... x...',
            RS='.... ...x .... .... .... ...x ...x ....',
            SD='.... .... .... .... .... .... .... o.xX',
            CC='X... .... .... .... .... .... .... ....'),
    Pattern('House', 121, 0.2,
            BD='X... X... X... X...',
            HC='.... x... .... x...',
            RS='X..x ..x. ..x. x...',
            SD='.... .... .... .... .... .... .... .x.x',
            CH='..xo ..xo ..xo ..xo',
            LT='.... ...x .... .... .... ...x .... ..x.',
            MT='.... .... .... .x.. .... .... .... ....',
            HT='.... .... ..x. .... .... .... ..x. ...x',
            OH='.... .... .... ..x.',
            CC='.... .... .... .... X... .... .... ....',
            RC='.... .... .... .... .x.. .x.. .x.. ....'),
    Pattern('DnB', 174,
            BD='X... .... ..X. ....',
            SD='.... X..o .o.. X..o',
            CH='x.o. x.o. x.o. x.o.',
            OH='.... .... .... .... .... .... .... ..x.',
            RC='..x. X.x. X.x. X.x. X.x. ..x. X.x. X.x.',
            RS='...x .... .... .... ...x .... .... ....',
            HC='.... .... .... .... .... X... .... ....',
            HT='.... .... .... .... .... .... .x.. ....',
            MT='.... .... .... .... .... .... ...x ....',
            LT='.... .... .... .... .... .... .... .x.x',
            CC='X... .... .... .... .... .... .... ....'),
    Pattern('Garage', 132, 0.3,
            BD='X... .... ..X. .... X..x .... ..X. ....',
            SD='.... X... .... X...',
            HC='.... x... .... x... .... x... .... x..o',
            CH='..xo ..x. x.xo ..xo',
            OH='.... .... .... .... .... ..x. .... ....',
            RS='...x .... .x.. ...x ...x ..x. .x.. ....',
            HT='.... .... .... .... .... .... ...x ....',
            MT='.... .... .... .... .... .... .... .x..',
            LT='.... ...x .... .... .... .... .... ...x',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... .... .... x... .... x... ....'),
    Pattern('Boom Bap', 90, 0.35,  # a swung break: kick and snare up front, ghost snares between
            BD='X... ...x ..X. .... X..x .... ..X. .x..',
            SD='.... X..o .o.. X... .... X..o .o.. X...',
            CH='x.xo x.x. x.xo x.x. x.xo x.x. x.xo x...',
            OH='.... .... .... .... .... .... .... ..x.',
            RS='...x .... .... ..x. .... .... .... ....',
            HC='.... .... .... .... .... .... .... X...',
            HT='.... .... ...x .... .... .... .... ....',
            MT='.... .... .... .... .... .... ...x ....',
            LT='.... .... .... ...x .... .... .... ...x',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... .... .... ..x. ..x. .... ....'),
    Pattern('Reggae', 76, 0.3,  # one drop: kick and rim together on 2 and 4, nothing on 1; ride on the offbeats
            BD='.... X... .... X...',
            RS='.... X..x ..x. X... .... X..x .x.. X...',
            CH='x.xo x.xo x.xo x... x.xo x.xo x.xo ....',
            OH='.... .... .... ..x. .... .... .... ....',
            RC='.... .... .... .... ..x. ..x. ..x. ....',
            HC='.... .... .... .... .... .... .... X...',
            SD='.... .... .... ...x .... .... .... .X..',
            HT='.x.. .... .... .... .... .... ...x ....',
            MT='.... .... .x.. .... .x.. .... .... ..x.',
            LT='.... .... ...x .... .... .... .... ...X',
            CC='X... .... .... .... .... .... .... ....'),
    Pattern('Electro', 126,  # the broken 808 kick of early electro, with a run of toms
            BD='X... ..X. ..X. .... X... ..X. ...X ..X.',
            SD='.... X... .... X...',
            HC='.... .... .... .... .... X... .... X.x.',
            CH='x.xx ..xx x.xx ..x. x.xx ..xx x.xx ..x.',
            OH='.... .x.. .... .... .... .x.. .... ....',
            RS='...x .... .x.. .x.. ...x .... .x.. ....',
            HT='.... .... .... ...x .... .... x... ....',
            MT='.... .... .... .... .x.. .... ..x. ....',
            LT='.... .... .... .... .... .... .... .x.x',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... x... .... .... ...x .... ....'),
    Pattern('Reggaeton', 94,  # dembow: 3-3-2 over a kick on every beat
            BD='X... X... X... X...',
            SD='...X ..X. ...X ..X. ...X ..X. ...X ....',
            HC='.... .... .... .... .... .... .... ..X.',
            CH='x.x. x.x. x.x. x... x.x. x.x. x.x. x...',
            OH='.... .... .... .... .... ...x .... ....',
            RS='.x.. .... .x.. .... .x.. .... .... ....',
            HT='.... .... .... .x.. .... .... .... .x..',
            MT='.... .... .... ...x .... .... .... ....',
            LT='.... .... .... .... .... .... .... ...X',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... .... .... x... x... .... ....'),
    Pattern('Ambient', 112, 0.12,  # early Aphex Twin: a soft, shuffled break that rolls on under the pads
            BD='X... ...x ..X. .... X... ...x ..X. .x..',
            SD='.... X... .... X..o .... X... .... X...',
            CH='x.xo x.xo x.xo x.x. x.xo x.xo x.xo x...',
            OH='.... .... .... ...x .... .... .... ..x.',
            RC='..x. ..x. ..x. ..x. ..x. ..x. ..x. ....',
            RS='...x .... .x.. .... ...x .... .x.. ....',
            HC='.... .... .... .... .... .... .... X...',
            HT='.... .... ...x .... .... .... .... ....',
            MT='.... .x.. .... .... .... .... ...x ....',
            LT='.... .... .... .x.. .... .x.. .... ....',
            CC='X... .... .... .... .... .... .... ....'),
]


def render(pattern, sounds, bpm=None, chokes=CHOKES):
    """(first, loop): the pattern as float32 stereo at 44.1 kHz. `sounds` maps pads to (frames, 2) audio; pads that are
    missing are silent. chokes: {pad: the one that cuts it}. In `loop` the sounds still ringing at the end carry on over its
    start; `first` is the same without them, for the first time round."""
    step = RATE * 60 / (bpm or pattern.bpm) / 4
    size = round(step * STEPS)
    first, tails = np.zeros((size, 2), 'float32'), np.zeros((size, 2), 'float32')

    def times(pad):
        return [(round((i + pattern.swing * (i % 2)) * step), level) for i, level in pattern.hits(pad)]

    fade = np.linspace(1, 0, int(RATE * CUT_MS / 1000), dtype='float32')[:, None]
    for pad, sound in sounds.items():
        hits = times(pad)
        stops = [t for t, _ in hits] + ([t for t, _ in times(chokes[pad])] if pad in chokes else [])
        for at, level in hits:
            room = min((t - at) % size or size for t in stops)  # until its next hit, or the pad that cuts it
            a = sound[:room] * (level * HEADROOM)
            if len(sound) > room:
                n = min(len(fade), len(a))
                a[-n:] *= fade[-n:]
            here = min(len(a), size - at)
            first[at:at + here] += a[:here]
            tails[:len(a) - here] += a[here:]
    loop = first + tails
    peak = max(np.abs(first).max(), np.abs(loop).max())
    return (first / peak, loop / peak) if peak > 1 else (first, loop)


class Player:
    """Repeats a rendered loop on the picked sound output. That stays open for a while after a stop, silent, for the next
    start: going from kit to kit does not open and close it each time (see output.py). The UI thread calls set / start / stop; `fill` runs in the
    audio thread and only copies, so drawing the window does not make it stutter."""

    def __init__(self, output=None):
        self.output = output or Output()
        self.stream = self.next = None
        self.now, self.pos = None, 0
        self.stopping = self.ended = False  # asked to fade out; has done so
        self.resting = None  # the stream, while it is open but nothing plays
        self.opened, self.beat = None, 0  # the output it was opened for; when it last asked for sound
        self.rested = 0  # since when it rests
        self.mark = None  # (a place, when it is heard, how long once round takes), for `when`

    @property
    def playing(self):
        return self.stream is not None

    def place(self):
        """How far the sound that is heard now is: 1.25 is a quarter into the second time round, less than 0 not heard yet.
        None while nothing plays."""
        if not self.playing or self.now is None:
            return None
        return (self.pos - getattr(self.stream, 'latency', 0) * RATE) / len(self.now[1])

    def when(self, place):
        """The time (time.monotonic) at which this place is heard. None while that is not known."""
        mark = self.mark  # read once: the audio thread replaces it
        if not self.playing or mark is None:
            return None
        at, heard, length = mark
        return heard + (place - at) * length

    def note_time(self, frames, when):
        """Remember when the end of the block that was just made is heard. The output says when it plays the block; the
        moment it asks for one is up to 8 ms off."""
        size = len(self.now[1])
        ahead = max(0, when.outputBufferDacTime - when.currentTime)
        self.mark = self.pos / size, time.monotonic() + ahead + frames / RATE, size / RATE

    def set(self, first, loop):
        """Play this from now on, from the same place in the bar."""
        self.next = first, loop

    def start(self):
        self.stop()
        if not self.usable():
            self.close()
            self.resting = self.open()
        self.now, self.pos, self.stopping, self.mark = None, 0, False, None
        self.stream, self.resting = self.resting, None
        self.ended = False  # from here on it sounds

    def usable(self):
        """Is the output open that is wanted now, and does it still ask for sound? It does not after it was unplugged."""
        now = self.output.name, False
        return self.resting is not None and self.opened == now and time.monotonic() - self.beat < DEAD

    def open(self):
        """A stream that is silent until `ended` is False."""
        device, self.ended = self.output.device(), True

        def callback(out, frames, when, status):
            self.beat = time.monotonic()
            if self.ended:
                out[:] = 0  # never CallbackStop: see output.py
            else:
                self.ended = not self.fill(out)
                if self.now is not None:
                    self.note_time(frames, when)
        stream = self.output.open(RATE, callback, device)
        self.opened, self.beat = (self.output.name, self.output.missing), time.monotonic()
        self.output.users.add(self)
        return stream

    def stop(self):
        """Fades out over one block. The output stays open: see let_go."""
        if self.stream:
            self.stopping = True
            end = time.monotonic() + 0.3
            while not self.ended and time.monotonic() < end:
                time.sleep(0.005)
            self.ended = True
            self.resting, self.stream, self.rested = self.stream, None, time.monotonic()

    def close(self):
        """Stop, and close the output."""
        self.stop()
        if self.resting:
            self.output.close(self.resting)
            self.resting = None
        self.output.users.discard(self)

    def let_go(self):
        """Close the output when nothing has played for a while. Called now and then: an open output keeps the Mac awake."""
        if self.resting and time.monotonic() - self.rested > IDLE:
            self.close()

    def take(self, frames):
        """The next `frames` of the current loop; after its first time round, with the tails."""
        out, done = np.zeros((frames, 2), 'float32'), 0
        first, loop = self.now
        while done < frames:
            source = first if self.pos < len(first) else loop
            at = self.pos % len(loop)
            n = min(frames - done, len(loop) - at)
            out[done:done + n] = source[at:at + n]
            done, self.pos = done + n, self.pos + n
        return out

    def fill(self, out):
        """Write the next block; False when it was the last one."""
        new = self.next  # read once: the UI thread can replace it at any moment
        if self.now is None:
            self.now = new
        if self.now is None:
            out[:] = 0
            return not self.stopping
        start = self.pos
        out[:] = self.take(len(out))
        ramp = np.linspace(0, 1, len(out), dtype='float32')[:, None]
        if new is not self.now:  # crossfade to the new loop at the same place in the bar
            before, self.now = len(self.now[1]), new
            self.pos = round(start / before * len(new[1]))
            out[:] = out * (1 - ramp) + self.take(len(out)) * ramp
        if self.stopping:
            out[:] = out * (1 - ramp)
        return not self.stopping
