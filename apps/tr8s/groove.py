"""Audition patterns: short drum loops played with the samples on the pads. No UI here.

A pattern is rendered to one loop in memory (render); Player repeats it and swaps in a new one at the same place in
the bar when a pad, the pattern or the tempo changes, so kits can be changed while they play."""
import math
import time

import numpy as np

import t8k
from output import Output, sound

RATE = t8k.RATE
STEPS = 32  # two bars of 16ths
LEVELS = {'X': 1.0, 'x': 0.7, 'o': 0.35}  # accent, normal, ghost; any other character is a rest
HEADROOM = 0.5  # pads add up: half level leaves room for several at once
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
    Pattern('Techno 1', 134,
            BD='X... X... X... X...',
            SD='.... .... .... .... .... .... .... .x.X',
            CH='x.o. x.o. x.o. x.o.',
            OH='..x. ..x. ..x. ..x.',
            HC='.... X... .... X...',
            RS='...x ..x. .... .x.. ...x ..x. ..x. .x..',
            LT='.... .... .... .... .... .... ...x ....',
            MT='.... .... .... ...x .... .... .... ....',
            HT='.... .... .x.. .... .... .... .x.. ....',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... .... .... .x.. .x.. .... ....'),
    Pattern('Techno 2', 140,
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
    Pattern('House 1', 124, 0.1,
            BD='X... X... X... X...',
            HC='.... X... .... X...',
            SD='.... .... .... .... .... .... .... .o.x',
            CH='xo.o xo.o xo.o xo.o',
            OH='..X. ..X. ..X. ..X.',
            RS='...x ..x. ...x ....',
            LT='.... .... .... .... .... .... .... .x..',
            MT='.... .... .... .... .... .... ...x ....',
            HT='.... .... .... ...x .... .... .x.. ....',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... .... .... ..x. ..x. ..x. ..x.'),
    Pattern('House 2', 121, 0.2,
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
    Pattern('DnB 1', 174,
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
    Pattern('DnB 2', 172, 0.08,
            BD='X.x. .... ..xx .... X.x. .... ..X. ....',
            SD='.... X..o .o.. X..o .... X..o .o.. ..X.',
            CH='x.x. x.x. x.x. x.x.',
            OH='.... .... .... ..x. .... .... .... ....',
            RS='.... .... .... .... ...x .... .... x...',
            HC='.... .... .... X... .... .... .... ....',
            HT='.... .... .... .... .... .... .... ...x',
            MT='.... .... .... .... .... .... .... .x..',
            LT='.... .... .... .... .... .... ...x ....',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... .... .... .... ..x. x... ....'),
    Pattern('Garage 1', 132, 0.3,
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
    Pattern('Garage 2', 130, 0.25,
            BD='X... X... X... X...',
            HC='.... X... .... X...',
            SD='.... ...o .o.. .... .... ...o .o.. ..xx',
            CH='.x.o .x.o .x.o .x.o',
            OH='..X. ..X. ..X. ..X.',
            RS='...x ..x. .... x... ...x ..x. ..x. ....',
            MT='.... .... .... .... .... .... ...x .x..',
            HT='.... .... ...x .... .... .... .... ....',
            LT='.... .... .... ...x .... .... .... ....',
            CC='X... .... .... .... .... .... .... ....',
            RC='.... .... .... .... x... .... x... ....'),
    Pattern('Reggae', 74, 0.15,  # one drop: nothing on 1, kick and rim together on 3
            BD='.... .... X... ....',
            RS='.... .... X... .... .... .... X..x ....',
            CH='o.x. o.x. o.x. o.x. o.x. o.x. o.x. ....',
            OH='.... .... .... ..x. .... .... .... ....',
            RC='.... .... .... .... x... x... .... ....',
            HC='.... .... .... .... .... ..x. .... ....',
            SD='.... .... .... .... .... .... .... X...',
            HT='.... .... .... .... .... .... .... .x..',
            MT='.... .... .... .... .... .... .... ..x.',
            LT='.... .... .... .... .... .... .... ...X',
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
    Pattern('Ambient', 80, 0.1,  # sparse: nearly every sound is on its own, and rings
            BD='X... .... ..x. .... X... .... .... ....',
            SD='.... .... .... .... .... .... X... ....',
            HC='.... .... x... .... .... .... .... ....',
            RS='...x .... .... .... .... .... .... .x..',
            CH='.... .... .... .x.o ...x .... ..x. ....',
            OH='.... .... .... .... .... .x.. .... ....',
            LT='.... ..x. .... .... .... .... .... ....',
            MT='.... .... .... x... .... .... .... ....',
            HT='.... .... .... .... ..x. .... .... ....',
            RC='.... x... .... .... .... ...x .... ....',
            CC='.... .... .... .... .... .... .... ..X.'),
]


def render(pattern, sounds, bpm=None):
    """(first, loop): the pattern as float32 stereo at 44.1 kHz. `sounds` maps pads to (frames, 2) audio; pads that are
    missing are silent. In `loop` the sounds still ringing at the end carry on over its start; `first` is the same
    without them, for the first time round."""
    step = RATE * 60 / (bpm or pattern.bpm) / 4
    size = round(step * STEPS)
    first, tails = np.zeros((size, 2), 'float32'), np.zeros((size, 2), 'float32')

    def times(pad):
        return [(round((i + pattern.swing * (i % 2)) * step), level) for i, level in pattern.hits(pad)]

    fade = np.linspace(1, 0, int(RATE * CUT_MS / 1000), dtype='float32')[:, None]
    for pad, sound in sounds.items():
        hits = times(pad)
        stops = [t for t, _ in hits] + ([t for t, _ in times(CHOKES[pad])] if pad in CHOKES else [])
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
    """Repeats a rendered loop on the picked sound output. The UI thread calls set / start / stop; `fill` runs in the
    audio thread and only copies, so drawing the window does not make it stutter."""

    def __init__(self, output=None):
        self.output = output or Output()
        self.stream = self.next = None
        self.now, self.pos, self.stopping = None, 0, False

    @property
    def playing(self):
        return self.stream is not None

    def place(self):
        """How far the sound that is heard now is: 1.25 is a quarter into the second time round, less than 0 not heard yet.
        None while nothing plays."""
        if not self.playing or self.now is None:
            return None
        return (self.pos - getattr(self.stream, 'latency', 0) * RATE) / len(self.now[1])

    def set(self, first, loop):
        """Play this from now on, from the same place in the bar."""
        self.next = first, loop

    def start(self):
        self.stop()
        device = self.output.device()
        self.now, self.pos, self.stopping = None, 0, False

        def callback(out, frames, when, status):
            if not self.fill(out):
                raise sound().CallbackStop
        self.stream = self.output.open(RATE, callback, device)
        self.output.users.add(self)

    def stop(self):
        """Fades out over one block, then closes the output."""
        if self.stream:
            self.stopping = True
            end = time.monotonic() + 0.3
            while self.stream.active and time.monotonic() < end:
                time.sleep(0.005)
            self.stream.stop()
            self.stream.close()
            self.stream = None
            self.output.users.discard(self)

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
