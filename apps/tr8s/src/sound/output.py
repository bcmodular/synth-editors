"""Which sound output the app plays through: one picked by name, or the computer's own (macOS only for now).

A stream's callback must never end it (CallbackStop): on macOS that stops the output from the audio thread, and when the
window stops the same stream at that moment, the two wait for each other for ever. After its sound a callback goes on with
silence, until the window closes the stream.

macOS can do the same when a stream is stopped just as the audio thread reports that it runs (30 December 2026). So whatever
opens or closes a stream does that in a thread of its own, and the window does not wait for it for longer than LIMIT."""
import threading

import numpy as np

LIMIT = 2  # seconds for the computer to open or close a stream; it takes 0.1
REST = 0.5  # seconds of silence after a sample: the last of it is still on its way to the output


def sound():
    import sounddevice  # imported when first needed, so the app still starts without it
    return sounddevice


def label(names):
    """Two outputs can have the same name (two equal monitors): number them so each can be picked."""
    return [n if n not in names[:i] else f'{n} ({names[:i].count(n) + 1})' for i, n in enumerate(names)]


class Stuck(OSError):
    """The computer's sound does not answer this app any more. Only starting the app again helps."""

    def __init__(self):
        super().__init__('The sound output stopped responding. Quit the app and open it again to hear samples.')


class Output:
    """The picked output. While it is not connected, sound goes to the computer's own output and `missing` is True."""

    def __init__(self, name=None):
        self.name, self.missing = name, False
        self.stream = None  # the sample now playing
        self.over = False  # it has sounded: see let_go
        self.stuck = False  # see Stuck
        self.users = set()  # what has a stream that must survive (a pattern, live notes): the devices are not looked up again

    def in_time(self, work):
        """Do this in a thread of its own and return what it returns. Stuck if it does not end, and from then on always."""
        if self.stuck:
            raise Stuck
        done = {}

        def run():
            try:
                done['result'] = work()
            except Exception as ex:  # for the thread that waits
                done['problem'] = ex
        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        thread.join(LIMIT)
        if thread.is_alive():
            self.stuck = True
            raise Stuck
        if 'problem' in done:
            raise done['problem']
        return done['result']

    def devices(self):
        """{name: device number} of the stereo outputs connected now. Looking them up again takes about 10 ms and
        ends every stream; while there are `users`, the list is the one from when the first started."""
        if not self.users:
            self.stop()
            self.in_time(self.look_again)
        listed = self.in_time(lambda: sound().query_devices())
        found = [(i, d['name'].strip()) for i, d in enumerate(listed) if d['max_output_channels'] >= 2]
        return dict(zip(label([name for _, name in found]), [i for i, _ in found]))

    @staticmethod
    def look_again():
        sound()._terminate()
        sound()._initialize()

    def default(self):
        """The name of the computer's own output now."""
        return self.in_time(lambda: sound().query_devices(kind='output'))['name'].strip()

    def device(self):
        """The device number to play on; None is the computer's own output."""
        device = self.devices().get(self.name)
        self.missing = self.name is not None and device is None
        return device

    def open(self, rate, callback, device, **how):
        return self.in_time(lambda: self.started(rate, callback, device, **how))

    def close(self, stream):
        try:
            self.in_time(lambda: (stream.abort(ignore_errors=True), stream.close(ignore_errors=True)))
        except Stuck:
            pass  # it is left as it is: opening the next one says so

    @staticmethod
    def started(rate, callback, device, **how):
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
            self.close(stream)
