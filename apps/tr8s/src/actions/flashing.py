"""A light in the header of each pad (Build) or instrument (Library) shows when it sounds (part of App)."""
import time

from actions.listening import BUILD
from sound import groove
from tr8s import t8k

EVERY = 20  # ms between looks at what sounds, while something plays
FLASH = 0.16  # s
START = -1e-6  # just before the first step


class Flashing:
    flashes = {}  # {(its row of pads, pad number): when it ends}
    struck_at = {}  # {pad number: when it sounded last}
    heard_to = START  # the place in the pattern up to which its hits were shown
    looking = None  # the next look, while anything plays

    def flash(self, i, now=None):
        """Pad i sounds now. When it is hit fast its light is on for less long, so that each hit shows."""
        now = time.monotonic() if now is None else now
        gap, self.struck_at = now - self.struck_at.get(i, 0), {**self.struck_at, i: now}
        row = self.row_heard()
        if row:
            row.light_led(i, True)
            self.flashes = {**self.flashes, (row, i): now + min(FLASH, gap / 2)}
            self.watch_pads()

    def row_heard(self):
        """What shows the kit that is heard, in this view: the pads, the row of the picked kit, or None."""
        heard = self.sounding()
        if self.view == BUILD:
            return self if heard is self.slots else None
        return self.strip if self.picked and heard is self.picked.slots else None

    def watch_pads(self):
        if self.looking is None:
            self.looking = self.root.after(EVERY, self.look_at_pads)

    def look_at_pads(self):
        """Flash what sounded since the last look, and end the flashes that are over."""
        self.looking, now = None, time.monotonic()
        for pad in self.new_hits():
            self.flash(t8k.SLOTS.index(pad), now)
        for (row, i), end in list(self.flashes.items()):
            if end <= now:
                row.light_led(i, False)
                del self.flashes[row, i]
        if any((self.flashes, self.live, self.pattern_on())):
            self.watch_pads()

    def new_hits(self):
        """The pads that sounded since the last look, from the pattern or from MIDI notes."""
        here = [pad for pad in self.pattern_hits() if pad in self.sounds]
        there = taken(self.audition.notes.struck) if self.audition else []
        notes = taken(self.live.sampler.struck) if self.live else []
        return dict.fromkeys(here + there + [pad for pad in notes if self.on_tr8s() or pad in self.sounds])

    def pattern_hits(self):
        """The hits of the pattern that plays on this computer."""
        place = self.groove.place()
        if place is None or place < self.heard_to - 0.02:  # stopped, or started again
            self.heard_to = START
        if place is None or place <= self.heard_to:
            return []
        since, self.heard_to = self.heard_to, place
        return groove.PATTERNS[self.pattern].struck(since, place)


def taken(struck):
    """Empty a queue that another thread fills."""
    return [struck.popleft() for _ in range(len(struck))]
