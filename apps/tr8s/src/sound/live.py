"""Playing a kit from MIDI notes, such as those a sequencer sends to the TR-8S: samples on this computer, and what is on the TR-8S
there, with the notes passed on to it. No window code."""
import queue
import threading
import time
from collections import deque

import numpy as np

from sound import groove
from tr8s import t8k, tr8s_notes

RATE = groove.RATE
BLOCK = 256  # frames: a note sounds one block after it came in, always as late as the one before
ECHO = 0.015  # s: no one plays a pad again so soon
CUT = int(RATE * groove.CUT_MS / 1000)
PADS = dict(zip(tr8s_notes.NOTE_NUMBERS, t8k.SLOTS))
ON, OFF = 0x90 | tr8s_notes.CHANNEL, 0x80 | tr8s_notes.CHANNEL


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
        self.chokes = groove.CHOKES  # the pads that cut another one
        self.struck = deque(maxlen=64)  # the pads that were hit, for the window
        self.passed = lambda pad, velocity, at: None  # gets every note too, velocity 0 when it ends (Relay.put)
        self.since, self.heard = time.monotonic(), 0  # when the last block was made; when the last note came in

    def note(self, message, now=None):
        """A MIDI message: a note on for one of the TR-8S's pads plays it."""
        if message[0] not in (ON, OFF) or message[1] not in PADS:
            return
        pad, velocity = PADS[message[1]], message[2] if message[0] == ON else 0
        now = time.monotonic() if now is None else now
        if velocity:
            self.heard = now
            self.notes.append((now, pad, velocity))
        self.passed(pad, velocity, now)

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
            if pad in (v.pad, self.chokes.get(v.pad)):
                v.cut(at)
        audio = self.sounds.get(pad)
        if audio is not None:
            level = (velocity / 127) ** 1.25 * groove.HEADROOM  # the patterns' levels, the other way round
            self.voices.append(Voice(pad, audio, level, at))


class Relay:
    """Passes notes on to the TR-8S, in a thread: `delay` s after they came in, for the samples on this computer take a moment."""

    def __init__(self):
        self.to, self.delay = None, 0  # to(pad, velocity): audition.Notes.pass_on, while the TR-8S is heard
        self.waiting = queue.SimpleQueue()
        self.last = {}  # {pad: when it was passed on}
        threading.Thread(target=self.run, daemon=True).start()

    def put(self, pad, velocity, at):
        to = self.to
        if to is None or self.is_echo(pad, velocity, at):
            return
        self.waiting.put((at + self.delay, to, pad, velocity))
        if velocity:
            self.last[pad] = at + self.delay

    def is_echo(self, pad, velocity, at):
        """Did the TR-8S, or a hub, send back what it just got? Passed on again, that would never end."""
        return velocity and 0 <= at - self.last.get(pad, -1) < ECHO

    def close(self):
        self.to = None
        self.waiting.put(None)

    def run(self):
        while note := self.waiting.get():
            at, to, pad, velocity = note
            while (rest := at - time.monotonic()) > 0:
                time.sleep(rest - 0.02 if rest > 0.03 else 0.0005)  # macOS can be 10 ms late after a long sleep
            to(pad, velocity)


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
        self.relay = Relay()
        self.sampler.passed = self.relay.put
        try:
            names = self.midi.get_ports()
            if port not in names:
                raise ValueError(f'{port} is not connected')
            self.stream = output.open(RATE, lambda out, *_: self.sampler.fill(out, time.monotonic()), output.device(),
                                      latency='low', blocksize=BLOCK)
        except Exception:
            self.midi.delete()
            self.relay.close()
            raise
        output.users.add(self)
        self.midi.set_callback(lambda event, _: self.sampler.note(event[0]))
        self.midi.open_port(names.index(port))

    def pass_on(self, to, lag):
        """Pass the notes on to this (see Relay). lag: s after the samples here are heard, or None when none are."""
        self.relay.delay = 0 if lag is None else max(0, BLOCK / RATE + self.stream.latency + lag)
        self.relay.to = to

    def close(self):
        self.midi.cancel_callback()
        self.midi.close_port()
        self.midi.delete()
        self.relay.close()
        self.output.users.discard(self)
        self.output.close(self.stream)
