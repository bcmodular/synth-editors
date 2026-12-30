"""A TR-8S as tr8s_usb.py meets it over MIDI: it takes and gives the same messages, keeps kits and samples, and can go wrong
in the ways a real one or its cable can. Its time is simulated, so that a transfer of minutes takes no time."""
import functools
import struct
from types import SimpleNamespace

import numpy as np

import bench  # noqa: F401  (first: it sets the paths)
from tr8s import backup, t8k
from tr8s import tr8s_usb as usb

SAMPLES = range(usb.MIN_TONE, usb.MAX_TONE + 1)
UTILITY = usb.dec7(usb.UTILITY)
STRAY = [[0xFE], [0x90, 60, 1], [0xF0, 1, 2, 0xF7],  # other messages on the same cable, one of them another DT1
         [0xF0, 0x41, 0x10, *usb.MODEL, usb.DT1, 1, 2, 3, 4, 5, usb.checksum([1, 2, 3, 4, 5]), 0xF7]]


class Clock:
    """Stands in for the time module in tr8s_usb.py."""
    now = 0.0

    def monotonic(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds


class Port:
    """rtmidi's MidiIn and MidiOut, on the simulated TR-8S that was connected last."""
    name, close_port, ignore_types = None, (lambda self: None), (lambda self, **which: None)

    def get_ports(self):
        return Port.device.ports

    def open_port(self, number):
        self.name = self.get_ports()[number]

    def get_message(self):
        queue = Port.device.queue
        return (queue.pop(0), 0) if queue else None

    def send_message(self, message):
        Port.device.receive(self.name, list(message))


usb.time, usb.rtmidi = Clock(), SimpleNamespace(MidiIn=Port, MidiOut=Port)


def nibbles(value, count):
    return [value >> 4 * (count - 1 - i) & 15 for i in range(count)]


@functools.cache
def parameter(address):
    """What a request in the temporary area is for: (name in tr8s_usb.py, kit or tone number, pad), or None."""
    for name in ('KIT_NAME', 'KIT_TONE', 'TONE_NAME', 'TONE_CATEGORY', 'TONE_TYPE', 'TONE_ADDRESS', 'TONE_SIZE', 'TONE_CHANNEL'):
        number, rest = divmod(usb.dec7(address) - usb.dec7(getattr(usb, name)[0]), usb.dec7(usb.BLOCK))
        pad, rest = divmod(rest, 128)
        if 0 <= number <= usb.MAX_TONE and not rest and (not pad or name == 'KIT_TONE'):
            return name, number, pad
    return None


class SimulatedTr8s:
    """fault: what goes wrong. For a reply: 'drop', 'corrupt', 'stray' or 'pieces', in every `every`th one. For a change:
    'no lock', 'full', 'no slots', 'refuse <kind>', 'reject' or 'wrong <kind>' (what is read back is not what was sent)."""
    ports = ('Other', 'TR-8S', 'TR-8S CTRL')
    fault, every, replies = None, 0, 0
    playing, panel_locked, kit_now = 0, 0, 11
    silent = False  # does it leave requests for its settings unanswered?
    follows = True  # does it change kits over MIDI?
    settings = {usb.PATTERN_CHANNEL: [2], usb.KIT_CHANNEL: [4], usb.RX_PROGRAM: [1],
                **{usb.NOTES + 2 * i: nibbles(70 + i, 2) for i in range(11)}}

    def __init__(self):
        self.queue, self.played, self.saved, self.dead = [], [], [], set()  # dead: ports that do not answer
        self.kits = [self.stock_kit(k) for k in range(128)]
        self.tone, self.pcm, self.memory, self.top = {}, {}, {}, 0xD00000
        self.transfer = None  # (kind, [slot or address, count or size], what has come in)
        Port.device = self
        actions = dict(version=lambda d: b'3.000CB8', playing=lambda d: [self.playing], lock=self.lock, display=lambda d: [0],
                       freeArea=self.free_area, freeToneCount=lambda d: usb.enc7(0 if self.fault == 'no slots' else self.free(), 2),
                       freeTone=lambda d: usb.enc7(next(t for t in SAMPLES if t not in self.tone), 2))
        self.actions = {usb.COMMAND[name]: act for name, act in actions.items()}

    @staticmethod
    def stock_kit(k):
        return t8k.kit_body(f'KIT {k:03d}', [30 + i for i in range(11)], [1 + i for i in range(11)], bytes([k % 100]) * t8k.KIT_SIZE)

    def contents(self):
        """All that must stay as it is when the TR-8S is only read, or only plays."""
        return list(self.kits), dict(self.tone), dict(self.pcm), dict(self.memory), self.panel_locked, list(self.saved)

    def load(self, path):
        """Take the kits and samples of a backup."""
        with open(path, 'rb') as f:
            chunks = backup._chunks(f)
            kits, tone, pcm = (backup.read_body(f, chunks[tag]) for tag in (b'KIT ', b'TONE', b'PCMT'))
            f.seek(chunks[b'SMPL'][0])
            memory = f.read(chunks[b'SMPL'][1])
        self.kits = [kits[k * t8k.KIT_SIZE:][:t8k.KIT_SIZE] for k in range(128)]
        for t in SAMPLES:
            if any(tone[t * 36:][:36]):
                self.tone[t], self.pcm[t] = tone[t * 36:][:36], pcm[t * 64:][:64]
                start, _, size = struct.unpack_from('<3I', self.pcm[t])
                self.memory[start] = memory[start - t8k.BASE:][:size * self.pcm[t][28]]

    # ---- messages ----

    def receive(self, port, message):
        if message[0] != 0xF0:
            return self.play(port, message)
        assert usb.checksum(message[8:-2]) == message[-2], 'a message with a wrong checksum was sent'
        if port not in self.dead:
            command, address, data = message[7], message[8:12], message[12:-2]
            (self.request if command == usb.RQ1 else self.change)(address, data)

    def play(self, port, message):
        """Notes and program changes come in on the main port."""
        assert port == 'TR-8S'
        self.played.append(tuple(message))
        if message[0] & 0xF0 == 0xC0 and self.follows:
            self.kit_now = message[1]

    def reply(self, address, data):
        body = [*address, *data]
        message = [0xF0, 0x41, 0x10, *usb.MODEL, usb.DT1, *body, usb.checksum(body), 0xF7]
        self.replies += 1
        fault = self.fault if self.every and self.replies % self.every == 0 else None
        if fault == 'corrupt':
            message[-2] ^= 1
        if fault == 'stray':
            self.queue += STRAY
        if fault == 'pieces':
            self.queue += [message[i:i + 7] for i in range(0, len(message), 7)]
        elif fault != 'drop':
            self.queue.append(message)

    # ---- requests ----

    def request(self, address, _):
        if address[0] < 2:
            if not self.silent:
                self.reply(address, [self.kit_now] if address == usb.CURRENT_KIT else self.settings.get(address[3], [0]))
            return
        name, number, pad = parameter(tuple(address))
        self.reply(address, self.of_kit(name, number, pad) if name.startswith('KIT') else self.of_sample(name, number))

    def of_kit(self, name, k, pad):
        return self.kits[k][:16] if name == 'KIT_NAME' else nibbles(t8k.kit_tones(self.kits[k])[pad], 4) + [0] * 12

    def of_sample(self, name, t):
        if t not in self.tone:
            return [0] * getattr(usb, name)[1]
        start, _, size = struct.unpack_from('<3I', self.pcm[t])
        return dict(TONE_TYPE=[2], TONE_NAME=self.tone[t][:16], TONE_CATEGORY=[self.tone[t][16]], TONE_ADDRESS=nibbles(start, 8),
                    TONE_SIZE=nibbles(size, 8), TONE_CHANNEL=[self.pcm[t][28]])[name]

    # ---- changes ----

    def change(self, address, data):
        step = usb.dec7(address) - UTILITY
        kind = lambda table: next((k for k, at in table.items() if at == step), None)
        if step in self.actions:
            self.reply(address, self.actions[step](data))
        elif kind(usb.WRITE):
            self.saved.append((kind(usb.WRITE), usb.dec7(data)))
        elif kind(usb.SEND):
            self.transfer = kind(usb.SEND), [usb.dec7(data[i:i + 4]) for i in (0, 4)], bytearray()
            self.reply(address, [self.fault == f'refuse {kind(usb.SEND)}'])
        elif kind(usb.GET):
            self.reply(address, [0])
            self.give(kind(usb.GET), usb.dec7(data[:4]), usb.dec7(data[4:8]))
        else:
            assert 128 <= step < 139, f'an unknown change was sent: {address}'
            self.take(usb.unpack7(data))

    def lock(self, data):
        if data[0] and self.fault == 'no lock':
            return [1]
        self.panel_locked = data[0]
        return [0]

    def free(self):
        return len(SAMPLES) - len(self.tone)

    def free_area(self, _):
        room = 5 if self.fault == 'full' else usb.MAX_ADDRESS + 1 - self.top
        return usb.enc7(room, 4) * 2 + usb.enc7(self.top, 4)

    def give(self, kind, index, size):
        """Send a kit, an entry of a sample, or audio."""
        if kind == 'sample':  # a real one gives nothing useful from the middle of a sample
            assert index in self.memory
            data = self.memory[index][:size].ljust(size, b'\0')
        else:
            data = self.kits[index] if kind == 'kit' else self.table(kind).get(index, bytes(usb.SIZE[kind]))
        if self.fault == f'wrong {kind}':
            data = bytes([data[0] ^ 1]) + data[1:]
        for chunk in usb.chunks(data):
            self.reply(usb.offset(usb.UTILITY, [1, len(chunk).bit_length() - 1]), usb.pack7(chunk))

    def table(self, kind):
        return self.tone if kind == 'tone' else self.pcm

    def take(self, chunk):
        """The next piece of what is being sent to it."""
        kind, (index, size), got = self.transfer
        got += chunk
        size = size if kind == 'sample' else usb.SIZE[kind]
        percent = 101 if self.fault == 'reject' and 2 * len(got) > size else 100 * len(got) // size
        if percent == 100:
            self.keep(kind, index, bytes(got))
        self.reply(usb.offset(usb.UTILITY, usb.PROGRESS), [percent])

    def keep(self, kind, index, data):
        assert self.panel_locked, 'changed without locking the panel'
        if kind == 'kit':
            self.kits[index] = data
        elif kind == 'sample':
            self.memory[index], self.top = data, max(self.top, index + len(data))
        else:
            self.table(kind)[index] = data

    def audio(self, t):
        """The sound of sample t, as int16 (frames, channels)."""
        start, _, size = struct.unpack_from('<3I', self.pcm[t])
        return np.frombuffer(self.memory[start][:size * self.pcm[t][28]], '<i2').reshape(self.pcm[t][28], size // 2).T


def notes(played, status):
    return [m[1] for m in played if m[0] == status]

