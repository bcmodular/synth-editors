"""Looking for changed song kits on the TR-8S while the app is used: at the start, and when asked (part of App)."""
import os
import threading
import time

import config
from tr8s import songs
from tr8s.songs import place

AGAIN = 60_000  # ms: after a check that was stopped, or could not start


class Work(threading.Thread):
    """Runs a songs.Check. The window reads .part (0-1) and, once it has ended, .new or .problem."""

    def __init__(self, shelf, known):
        super().__init__(daemon=True)
        self.shelf, self.known = shelf, known
        self.ending, self.part, self.new, self.problem = threading.Event(), 0, [], None

    def run(self):
        try:
            from tr8s import tr8s_usb  # imported here so the app still starts without the MIDI library
            dev = tr8s_usb.TR8S()
            try:
                if dev.is_playing():
                    raise ValueError('Stop the TR-8S first')
                self.new = songs.Check(dev, self.shelf, self.known, self.ending.is_set).run(
                    lambda part: setattr(self, 'part', part))
            finally:
                dev.close()
        except Exception as ex:  # shown in the Songs list: a thread's own errors would go unseen
            self.problem = ex


class SongChecking:
    checking = None  # the Work, while there is one
    later = None  # the timer of the next try
    busy = False  # while something else uses the TR-8S (device.on_device)

    def check_songs(self):
        """Look for new and changed song kits, in the background."""
        if self.checking:
            return
        if self.busy or self.audition:
            return self.check_later()
        try:
            known = self.known_kits()
        except OSError as ex:
            return self.library.say_songs(str(ex))
        self.checking = Work(self.library.shelf, known)
        self.checking.start()
        self.follow_songs()

    def check_later(self):
        self.library.say_songs('The TR-8S is in use here: the song kits are checked later.')
        if self.later:
            self.root.after_cancel(self.later)
        self.later = self.root.after(AGAIN, self.check_songs)

    def known_kits(self):
        """What the backups and the factory set tell. The first check takes kits on the TR-8S that are the same as one of
        those as not a song, so it needs every backup."""
        away = [os.path.basename(p) for p in self.library.kit_sets() if not os.path.exists(p)]
        if away and self.library.shelf.stock is None:
            raise OSError(f'For the first check, connect the drive with the backup {away[0]}, or take it off the Backups '
                          'list.')
        return self.known_sounds()

    def known_sounds(self):
        """What the backups that are connected and the factory set tell. The copies that are compared with them need the
        library, so without it this fails."""
        config.need_library()
        sets = [self.library.backup(p) for p in self.library.kit_sets()]
        return songs.Known.of([k for kits in sets if not isinstance(kits, str) for k in kits])

    def follow_songs(self):
        work = self.checking
        if work is None:
            return
        if work.is_alive():
            self.library.say_songs(f'Looking for changed song kits on the TR-8S… {work.part:.0%}')
            self.root.after(150, self.follow_songs)
            return
        self.checking, self.replaced = None, frozenset()
        self.library.say_songs(self.found_songs(work))
        self.library.show_changes()

    @staticmethod
    def found_songs(work):
        if work.problem:
            return f'The song kits were not checked: {work.problem}'
        at = time.strftime('%H:%M', time.localtime(work.shelf.checked))
        copied = ', '.join(f'{place(s.kit.slot)} {s.kit.name}' for s in work.new)
        return f'Checked at {at}. ' + (f'New copies: {copied}.' if copied else 'No song kit has changed.')

    def stop_songs(self):
        """Let go of the TR-8S, for something else that needs it."""
        work, self.checking = self.checking, None
        if work:
            work.ending.set()
            work.join()
            self.check_later()
