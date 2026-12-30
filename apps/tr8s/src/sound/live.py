"""Playing a kit on this computer from MIDI notes, such as those a sequencer sends to the TR-8S. No window code."""
import time
from collections import deque

import numpy as np

from sound import groove
from tr8s import t8k, tr8s_notes

RATE = groove.RATE
BLOCK = 256  # frames: a note sounds one block after it came in, always as late as the one before
CUT = int(RATE * groove.CUT_MS / 1000)
PADS = dict(zip(tr8s_notes.NOTE_NUMBERS, t8k.SLOTS))


class Voice:
    """One sound that is playing."""

    def __init__(self, pad, audio, level, start):
        """start: the frame of the next block it starts at."""
        self.pad, self.audio, self.level, self.start, self.pos = pad, audio, level, start, 0

    def cut(self, at):
        """End with a short fade from this frame of the next block."""
        end = self.pos + max(0, at - self.start)
        rest = self.audio[self.pos:end + CUT].copy()
        n = max(0, len(rest) - (end - self.pos))
        rest[len(rest) - n:] *= np.linspace(1, 0, n, dtype='float32')[:, None]
        self.audio, self.pos = rest, 0

    def add(self, out):
        """Mix in the next block. False when the sound has ended."""
        part = self.audio[self.pos:self.pos + len(out) - self.start]
        out[self.start:self.start + len(part)] += part * self.level
        self.pos, self.start = self.pos + len(part), 0
        return self.pos < len(self.audio)


class Sampler:
    """The pads' sounds, played by notes. `note` runs in the MIDI thread, `fill` in the audio thread; the window replaces
    `sounds` ({pad: (frames, 2) audio}) at any moment, and what is sounding rings on."""

    def __init__(self):
        self.sounds, self.notes, self.voices = {}, deque(), []
        self.struck = deque(maxlen=64)  # the pads that were hit, for the window
        self.since, self.heard = time.monotonic(), 0  # when the last block was made; when the last note came in

    def note(self, message, now=None):
        """A MIDI message: a note on for one of the TR-8S's pads plays it."""
        if message[0] != 0x90 | tr8s_notes.CHANNEL:
            return
        _, number, velocity = message
        if velocity and number in PADS:
            self.heard = time.monotonic() if now is None else now
            self.notes.append((self.heard, PADS[number], velocity))

    def fill(self, out, now):
        out[:] = 0
        since, self.since = self.since, now
        while self.notes:
            at, pad, velocity = self.notes.popleft()
            self.begin(pad, velocity, min(max(0, int((at - since) * RATE)), len(out) - 1))
        self.voices = [v for v in self.voices if v.add(out)]
        np.clip(out, -1, 1, out=out)

    def begin(self, pad, velocity, at):
        self.struck.append(pad)
        for v in self.voices:
            if pad in (v.pad, groove.CHOKES.get(v.pad)):
                v.cut(at)
        audio = self.sounds.get(pad)
        if audio is not None:
            level = (velocity / 127) ** 1.25 * groove.HEADROOM  # the patterns' levels, the other way round
            self.voices.append(Voice(pad, audio, level, at))


def ports():
    """The MIDI inputs of this computer."""
    import rtmidi  # imported here so the app still starts without the MIDI library
    midi = rtmidi.MidiIn()
    try:
        return midi.get_ports()
    finally:
        midi.delete()


class Live:
    """A Sampler between a MIDI input and the sound output (output.Output)."""

    def __init__(self, output, port):
        import rtmidi
        self.output, self.sampler, self.midi = output, Sampler(), rtmidi.MidiIn()
        try:
            names = self.midi.get_ports()
            if port not in names:
                raise ValueError(f'{port} is not connected')
            self.stream = output.open(RATE, lambda out, *_: self.sampler.fill(out, time.monotonic()), output.device(),
                                      latency='low', blocksize=BLOCK)
        except Exception:
            self.midi.delete()
            raise
        output.users.add(self)
        self.midi.set_callback(lambda event, _: self.sampler.note(event[0]))
        self.midi.open_port(names.index(port))

    def close(self):
        self.midi.cancel_callback()
        self.midi.close_port()
        self.midi.delete()
        self.output.users.discard(self)
        self.stream.stop(ignore_errors=True)
        self.stream.close(ignore_errors=True)
