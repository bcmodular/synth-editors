"""Playing one sample: through the picked sound output, or else the computer's own."""
import os
import subprocess
import sys
import tempfile

import soundfile as sf

from config import MAC
from sound import output

if sys.platform == 'win32':
    import winsound

PREVIEW = os.path.join(tempfile.gettempdir(), 'tr8s_kit_loader_preview.wav')

player = None  # the running afplay process (macOS)
out = output.Output()  # where all sound goes


def stop():
    """Stop the current preview, so its file can be overwritten."""
    global player
    out.stop()
    if not MAC:
        winsound.PlaySound(None, 0)
    elif player:
        player.kill()
        player.wait()
        player = None


def play(a, rate):
    global player
    stop()
    if len(a) and not out.play(a, rate):
        sf.write(PREVIEW, a, rate, subtype='PCM_16')
        if MAC:
            player = subprocess.Popen(['/usr/bin/afplay', PREVIEW], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            winsound.PlaySound(PREVIEW, winsound.SND_FILENAME | winsound.SND_ASYNC)
