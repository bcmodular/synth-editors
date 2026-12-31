"""One pad: its sample, and the settings applied to it on the way to the TR-8S."""
import hashlib
import os

import numpy as np

from kits import library as lib
from sound.dsp import DECLICK_MS, FIT_FADE_MS, LO_RATE, RATE, fade, filt, guard, resample
from tr8s import t8k

SLOT_MAX, KIT_MAX = 4 << 20, 12 << 20
HPF_OFF, LPF_OFF, FADE_MAX = 20.0, 20000.0, 10000.0
# pad settings that change the audio sent: any difference means the TR-8S stores another copy
PARAM_KEYS = ('mono', 'lo', 'fit', 'start', 'end', 'fade_in', 'fade_out', 'hpf', 'lpf', 'gain', 'norm', 'hpf_slope',
              'lpf_slope', 'linear')
# settings added later: copies sent before them were made with these values
PARAM_DEFAULTS = dict(hpf_slope=24, lpf_slope=24, linear=False)
SLOT_KEYS = ('name', 'rom', 'src', 'type', 'mono', 'lo', 'fit', 'start', 'end', 'fade_in', 'fade_out', 'hpf', 'lpf',
             'hpf_slope', 'lpf_slope', 'linear',
             'gain', 'norm')


class Slot:
    """One pad. `audio` is never modified; everything else is applied to what goes to the TR-8S (non-destructive)."""

    hashed = None, ''  # audio, and what it comes down to

    def __init__(self):
        self.clear()

    def clear(self):
        self.name, self.audio, self.rom, self.src, self.type = '', None, None, None, 'Other'
        self.mono = self.lo = self.fit = False
        self.reset()

    def set(self, name, audio, lo=False, src=None):
        self.clear()
        self.name, self.audio, self.lo, self.src = t8k.short_name(name), audio, lo, src
        self.type = lib.categorize(src or name)
        self.reset()

    def empty(self):
        return self.audio is None and self.rom is None

    def on_tr8s(self):
        """Does the pad play a user sample that is on the TR-8S already?"""
        return self.audio is None and self.rom is not None and self.rom >= t8k.USER_TONE

    def entry(self):
        """What sending this pad adds to the TR-8S (if it is not there yet)."""
        return dict(name=self.name, type=self.type, bytes=lib.cost(self.nbytes()))

    def reset(self):
        """Editor parameters back to neutral."""
        self.start, self.end = 0, 0 if self.audio is None else len(self.audio)
        self.fade_in = self.fade_out = 0.0
        self.hpf, self.lpf = HPF_OFF, LPF_OFF
        self.gain, self.norm = 0.0, False
        for k, v in PARAM_DEFAULTS.items():
            setattr(self, k, v)

    def channels(self):
        return 1 if self.mono else self.audio.shape[1]

    def params(self):
        return {k: getattr(self, k) for k in PARAM_KEYS}

    def key(self):
        """What the pad's sample comes down to, with all that is applied to it: the same for the same sound on the TR-8S."""
        if self.hashed[0] is not self.audio:
            self.hashed = self.audio, hashlib.sha1(np.ascontiguousarray(self.audio)).hexdigest()
        settings = [float(v) for v in self.params().values()]
        return hashlib.sha1(f'{self.hashed[1]} {self.audio.shape} {settings}'.encode()).hexdigest()

    def fit_frames(self, lo=None):
        """Longest length (44.1 kHz frames) that fits in one 128 KB block with this pad's Mono / 22.05 kHz settings:
        1.48 s mono, 0.74 s stereo, twice that at 22.05 kHz."""
        rate = LO_RATE if (self.lo if lo is None else lo) else RATE
        return int(lib.BLOCK_BYTES // (2 * self.channels()) * RATE / rate) - 4  # margin for resampling

    def length(self, lo=None):
        """Frames (at 44.1 kHz) that go to the TR-8S: start to end marker, shortened by Fit if it is on."""
        n = self.end - self.start
        return min(n, self.fit_frames(lo)) if self.fit else n

    def no_file(self):
        """Has it a sample that is not (or no longer) in a file?"""
        return self.audio is not None and not os.path.exists(self.src or '')

    def nbytes(self, lo=None):
        """Bytes this pad takes on the TR-8S (before rounding up to whole blocks)."""
        rate = LO_RATE if (self.lo if lo is None else lo) else RATE
        return int(self.length(lo) * rate / RATE) * self.channels() * 2

    def process(self):
        """Float audio as it goes to the TR-8S, before the 22.05 kHz resample and the 16-bit conversion."""
        a = self.audio[self.start:self.end]
        if self.mono:
            a = a.mean(axis=1, keepdims=True)
        if self.hpf > HPF_OFF:
            a = filt(a, 'highpass', self.hpf, self.hpf_slope, self.linear)
        if self.lpf < LPF_OFF:
            a = filt(a, 'lowpass', self.lpf, self.lpf_slope, self.linear)
        peak = np.abs(a).max() if self.norm else 0
        a = a * (10 ** (self.gain / 20) / (peak if peak > 0 else 1))  # -inf dB -> silence
        n = self.length()
        if n < len(a):  # Fit: shorten to one block and fade the new end out
            a = fade(a[:n], FIT_FADE_MS, True)
        a = fade(fade(a, self.fade_in, False), self.fade_out, True)
        # de-click: a start marker that cuts into the sound, and any end that is not on the zero line (end marker or
        # the sample's own last frame), get a tiny fade, so playback starts and stops on the axis. A sample that
        # already ends on zero and is otherwise untouched stays bit-identical (needed to recognise it on the TR-8S).
        if self.start > 0 and self.fade_in < DECLICK_MS:
            a = fade(a, DECLICK_MS, False)
        if self.fade_out < DECLICK_MS and (self.end < len(self.audio) or np.abs(a[-1]).max() * 32768 >= 0.5):
            a = fade(a, DECLICK_MS, True)
        return guard(a)

    def render(self):
        """(int16 array, sample rate) exactly as it goes to the TR-8S."""
        a = self.process()
        rate = LO_RATE if self.lo else RATE
        # x32768 (not 32767): an untouched 16-bit sample comes back bit-identical, so the TR-8S can match it
        return np.clip((guard(resample(a, RATE, rate)) * 32768).round(), -32768, 32767).astype('<i2'), rate
