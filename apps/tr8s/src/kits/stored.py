"""Which sounds of this computer are samples on the TR-8S: found by what a pad sounds like (Slot.key), and trusted only while
the TR-8S has that sample just as it was: its name, size, settings and place in the memory. No window code."""
import contextlib
import json
import os
import time

from tr8s import t8k


def entry(dev, tone):
    """What the TR-8S (tr8s_usb.TR8S) says about a sample, without its audio."""
    return (dev.get_data('tone', tone) + dev.get_data('pcmTone', tone)).hex()


class Stored:
    def __init__(self, path):
        self.path, self.sounds, self.new = path, {}, {}  # sounds: {Slot.key: (tone id, entry)}; new: {tone id: when it was sent}
        with contextlib.suppress(OSError, ValueError, KeyError, AttributeError), open(path, encoding='utf-8') as f:
            doc = json.load(f)
            self.sounds = {key: tuple(known) for key, known in doc['sounds'].items()}
            self.new = {int(t): at for t, at in doc['new'].items()}

    def save(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        with open(self.path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(dict(sounds=self.sounds, new=self.new), f)
        os.replace(self.path + '.tmp', self.path)

    def tones(self, slots):
        """The samples that these pads (Slot) are, by what is known here; None if one of them is not known, or there are none."""
        known = [self.sounds.get(s.key()) for s in slots]
        return [tone for tone, _ in known] if known and all(known) else None

    def add(self, slot, tone, now):
        """This pad is this sample. now: its entry."""
        self.sounds[slot.key()] = tone, now
        self.save()

    def sent(self, tone):
        """A new sample was sent: whatever had this number before is gone."""
        self.sounds = {key: known for key, known in self.sounds.items() if known[0] != tone}
        self.new[tone] = time.time()

    def add_song(self, song, slots):
        """The pads of a copied song (songs.Song), just as they were read from it, are the samples it was copied from; but not
        those whose number was given to another sample since."""
        current = {tone: told['entry'] for tone, told in song.samples.items() if self.new.get(tone, 0) < song.read}
        for tone, s in zip(song.kit.tones, slots):
            if tone in current and s.key() not in self.sounds:
                self.add(s, tone, current[tone])

    def add_kit(self, dev, tones, slots):
        """These pads are the samples of a kit that is on the TR-8S. tones: of its pads there."""
        pads = [(tone, s) for tone, s in zip(tones, slots) if s.audio is not None]
        if all(tone >= t8k.USER_TONE for tone, _ in pads):
            for tone, s in pads:
                self.add(s, tone, entry(dev, tone))

    def find(self, dev, slot):
        """The number of the sample on the TR-8S that this pad is, looked up there; or None."""
        tone, was = self.sounds.get(slot.key(), (None, None))
        if tone is None or entry(dev, tone) == was:
            return tone
        del self.sounds[slot.key()]
        self.save()
        return None
