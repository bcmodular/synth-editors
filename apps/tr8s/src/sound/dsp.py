"""Sample files and the audio processing. Audio is float32 arrays shaped (frames, channels) at 44.1 kHz."""
import math
import os

import numpy as np
import soundfile as sf
from scipy import signal

from kits import library as lib
from kits import sounds
from tr8s import t8k

RATE, LO_RATE = t8k.RATE, 22050
EXTS = lib.EXTS
FIT_FADE_MS, DECLICK_MS = 30, 3  # fade where Fit shortens a sound; tiny fade on any edge cut into one
SLOPES = (6, 12, 24, 36, 48)  # filter slopes in dB/oct (Butterworth order = slope / 6)


def resample(a, sr, to=RATE):
    if sr == to:
        return a
    g = math.gcd(sr, to)
    return signal.resample_poly(a, to // g, sr // g, axis=0).astype('float32')


def load_audio(path):
    a, sr = sf.read(path, dtype='float32', always_2d=True)
    if len(a) < 2:
        raise ValueError('file has no audio')
    return resample(a[:, :2], sr)


def fade(a, ms, out):
    """Fade in / out over `ms` with an S-curve (raised cosine): no corner at either end, so no click, and a
    fade-out always lands exactly on zero."""
    n = min(len(a), int(RATE * ms / 1000))
    if n <= 0:
        return a
    r = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n, dtype='float32')))[:, None]
    a = a.copy()
    if out:
        a[-n:] *= r[::-1]
    else:
        a[:n] *= r
    return a


def filt(a, kind, hz, slope=24, linear=False):
    """Butterworth filter, slope 6-48 dB/oct. linear: the same magnitude with no phase shift (applied in the
    frequency domain), which keeps phase intact but can smear a hit's attack with a faint pre-echo."""
    sos = signal.butter(slope // 6, hz, kind, fs=RATE, output='sos')
    if not linear:
        return signal.sosfilt(sos, a, axis=0).astype('float32')
    n = 1 << (2 * len(a) - 1).bit_length()  # zero padding, so the response's tails do not wrap around
    h = np.abs(signal.sosfreqz(sos, np.fft.rfftfreq(n, 1 / RATE), fs=RATE)[1])
    return np.fft.irfft(np.fft.rfft(a, n, axis=0) * h[:, None], n, axis=0)[:len(a)].astype('float32')


def guard(a):
    """Clip guard: audio over 0 dB (e.g. after cutting the lows, or Volume above 0 dB) is turned down as a whole so
    its peak is 0 dB, instead of being clipped (distorted). Audio at or below 0 dB is left untouched."""
    peak = np.abs(a).max() if len(a) else 0.0
    return a / peak if peak > 1 else a


def loud_range(a, db=-60):
    loud = np.nonzero(np.abs(a).max(axis=1) > 10 ** (db / 20))[0]
    if len(loud) < 2:
        raise ValueError('Sample is silent')
    return int(loud[0]), int(loud[-1]) + 1


def is_audio(name):
    """Audio file by name; '._' files are macOS metadata, left on memory cards next to the real ones."""
    return name.lower().endswith(EXTS) and not os.path.basename(name).startswith('._')


def folder_hits(d):
    """The samples directly in this folder, without its loops."""
    return [os.path.join(d, f) for f in sorted(os.listdir(d)) if is_audio(f) and not sounds.is_loop(f)]


def safe(name):
    return ''.join(c if c.isalnum() or c in '-_ ' else '_' for c in name).strip() or 'KIT'
