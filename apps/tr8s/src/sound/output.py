"""Which sound output the app plays through: one picked by name, or the computer's own (macOS only for now).

A stream's callback must never end it (CallbackStop): on macOS that stops the output from the audio thread, and when the
window stops the same stream at that moment, the two wait for each other for ever. After its sound a callback goes on with
silence, until the window's thread closes the stream."""
import numpy as np

REST = 0.5  # seconds of silence after a sample: the last of it is still on its way to the output


def sound():
    import sounddevice  # imported when first needed, so the app still starts without it
    return sounddevice


def label(names):
    """Two outputs can have the same name (two equal monitors): number them so each can be picked."""
    return [n if n not in names[:i] else f'{n} ({names[:i].count(n) + 1})' for i, n in enumerate(names)]


class Output:
    """The picked output. While it is not connected, sound goes to the computer's own output and `missing` is True."""

    def __init__(self, name=None):
        self.name, self.missing = name, False
        self.stream = None  # the sample now playing
        self.over = False  # it has sounded: see let_go
        self.users = set()  # what has a stream that must survive (a pattern, live notes): the devices are not looked up again

    def devices(self):
        """{name: device number} of the stereo outputs connected now. Looking them up again takes about 10 ms and
        ends every stream; while there are `users`, the list is the one from when the first started."""
        sd = sound()
        if not self.users:
            self.stop()
            sd._terminate()
            sd._initialize()
        found = [(i, d['name'].strip()) for i, d in enumerate(sd.query_devices()) if d['max_output_channels'] >= 2]
        return dict(zip(label([name for _, name in found]), [i for i, _ in found]))

    def default(self):
        """The name of the computer's own output now."""
        return sound().query_devices(kind='output')['name'].strip()

    def device(self):
        """The device number to play on; None is the computer's own output."""
        device = self.devices().get(self.name)
        self.missing = self.name is not None and device is None
        return device

    @staticmethod
    def open(rate, callback, device, **how):
        """A started stereo stream. The device keeps its own sample rate: macOS converts."""
        stream = sound().OutputStream(samplerate=rate, channels=2, dtype='float32', device=device, callback=callback,
                                      **{'latency': 'high', **how})
        try:
            stream.start()
        except Exception:
            stream.close()
            raise
        return stream

    def play(self, a, rate):
        """Play one sample on the picked output. False if it has to go to the computer's own output instead."""
        self.stop()
        if self.name is None:
            return False
        a = a.astype('float32') / 32768 if a.dtype.kind == 'i' else a
        a = np.clip(a if a.shape[1] == 2 else a.repeat(2, axis=1), -1, 1)
        pos, self.over = 0, False

        def callback(out, frames, when, status):
            nonlocal pos
            part = a[pos:pos + frames]
            out[:len(part)], out[len(part):] = part, 0
            pos += frames
            if pos >= len(a) + REST * rate:
                self.over = True
        try:
            device = self.device()
            if device is not None:
                self.stream = self.open(rate, callback, device)
        except Exception:  # no sounddevice, or the output went away: previews are best-effort
            self.missing = True
        return self.stream is not None

    def let_go(self):
        """Close the output when the sample has sounded. Called now and then: an open output keeps the Mac awake."""
        if self.over:
            self.stop()

    def stop(self):
        self.over = False
        if self.stream:
            stream, self.stream = self.stream, None
            stream.abort(ignore_errors=True)
            stream.close(ignore_errors=True)
