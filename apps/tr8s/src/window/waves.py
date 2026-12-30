"""Drawing waveforms, and values as text (times, frequencies, dB)."""
import math
import os
import struct
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageTk

from window.look import BG, LINE, SS


def wave_points(a, x0, x1, h):
    """Outline of a's waveform (mono mix, peak per pixel column) between x0 and x1, as one polygon."""
    m = np.clip(a.mean(axis=1), -1, 1)
    cols = max(1, min(int(x1 - x0), len(m)))
    edges = np.linspace(0, len(m), cols + 1).astype(int)[:-1]
    top, bot = np.maximum.reduceat(m, edges), np.minimum.reduceat(m, edges)
    xs, mid = x0 + np.arange(cols) * (x1 - x0) / cols, h / 2
    return np.concatenate([np.column_stack([xs, mid - top * mid]),
                           np.column_stack([xs[::-1], mid - bot[::-1] * mid + 1])]).ravel().tolist()


def draw_wave(cv, a, color, tag='wave'):
    cv.delete(tag)
    w, h = cv.winfo_width(), cv.winfo_height()
    cv.create_line(0, h / 2, w, h / 2, fill=LINE, tags=tag)
    if a is not None and len(a) > 1 and w > 1:
        cv.create_polygon(wave_points(a, 0, w, h), fill=color, outline=color, tags=tag)
    cv.tag_lower(tag)


def magnifier_cursor():
    """A magnifying-glass mouse cursor (Tk has none built in): written once as a Windows .cur file."""
    path = os.path.join(tempfile.gettempdir(), 'tr8ors_zoom.cur')
    if not os.path.exists(path):
        y, x = np.mgrid[:32, :32]
        d = np.hypot(x - 11, y - 11)
        glass = ((d >= 6) & (d <= 9)) | ((abs(x - y) <= 1.5) & (x >= 17) & (x <= 26))
        edge = np.zeros_like(glass)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                edge |= np.roll(np.roll(glass, dy, 0), dx, 1)
        px = np.zeros((32, 32, 4), np.uint8)  # BGRA: black glass, white outline, the rest transparent
        px[edge & ~glass] = 255
        px[glass] = (0, 0, 0, 255)
        mask = np.packbits(px[::-1, :, 3] == 0, axis=1).tobytes()
        img = struct.pack('<IiiHHIIiiII', 40, 32, 64, 1, 32, 0, 0, 0, 0, 0, 0) + px[::-1].tobytes() + mask
        with open(path, 'wb') as f:
            f.write(struct.pack('<HHHBBBBHHII', 0, 2, 1, 32, 32, 0, 0, 11, 11, len(img), 22) + img)
    return '@' + path.replace('\\', '/')


def smooth(cv, width, height, paint, bg=BG, x=0, y=0, key='photo'):
    """Draw with PIL at SS x size and shrink: Tk canvas lines, arcs and polygons are not anti-aliased."""
    width, height = max(1, round(width)), max(1, round(height))
    im = Image.new('RGB', (width * SS, height * SS), bg)
    paint(ImageDraw.Draw(im))
    setattr(cv, key, ImageTk.PhotoImage(im.resize((width, height), Image.LANCZOS), master=cv))
    cv.create_image(x, y, image=getattr(cv, key), anchor='nw')


def paint_waves(d, w, h, layers):
    """PIL painter for smooth(): the zero line, then each (audio, x0, x1, color) waveform, at SS x resolution."""
    d.line((0, h * SS / 2, w * SS, h * SS / 2), fill=LINE, width=SS)
    for a, x0, x1, color in layers:
        if a is not None and len(a) > 1 and x1 - x0 > 0:
            pts = wave_points(a, x0 * SS, x1 * SS, h * SS)
            d.polygon(list(zip(pts[0::2], pts[1::2])), fill=color, outline=color, width=SS)  # silence stays visible


def fmt_time(ms):
    return 'Off' if ms < 1 else f'{ms:.0f} ms' if ms < 1000 else f'{ms / 1000:.2f} s'


def fmt_hz(hz, off):
    return 'Off' if abs(hz - off) < 0.5 else f'{hz:.0f} Hz' if hz < 1000 else f'{hz / 1000:.1f} kHz'


def fmt_db(db):
    return '-inf dB' if db == -math.inf else f'{db:+.1f} dB'


# volume knob: -inf at the bottom, 0 dB at ~81 %, +6 dB at the top
def pos_to_db(p):
    return -math.inf if p < 0.005 else 6 + 66 * math.log10(p)


def db_to_pos(db):
    return 0.0 if db == -math.inf else min(1.0, 10 ** ((db - 6) / 66))
