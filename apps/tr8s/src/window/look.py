"""How the app looks: colors, fonts, sizes and the ttk theme."""
import ctypes
from tkinter import font as tkfont
from tkinter import ttk

from config import MAC

# Ableton-style dark gray theme; HEX follows t8k.COLORS (the TR-8S color order)
BG, PANEL, RAISED, HOVER, FIELD, LINE = '#2b2b2b', '#363636', '#454545', '#525252', '#1e1e1e', '#1a1a1a'
TEXT, DIM, ACCENT, WARN, WAVE_BG = '#d6d6d6', '#8f8f8f', '#ffab4a', '#ff5c5c', '#222222'
UNABLE = '#747474'  # the text of a button that has nothing to do
TOOLBAR = '#1f1f1f'  # darker box for the main actions
USED, UNUSED = '#3fd46b', '#ffe047'  # library: on the TR-8S and used by a kit / on it but in no kit
GHOST = '#4a4a4a'  # the untouched waveform, drawn behind the processed one
SS = 4  # supersampling for smooth (anti-aliased) knobs and graphs
HEX = ['#ff4b4b', '#ff9b3d', '#ffe047', '#b5e34a', '#3fd46b', '#4fd2f5',
       '#8fbfff', '#4a6cff', '#9d5cff', '#f74bd6', '#ff9ac9', '#eeeeee']
# text sizes at 100 %; View size scales them all (named fonts change every widget at once)
FONT_SIZES = dict(base=(10, 'normal'), small=(9, 'normal'), small_bold=(9, 'bold'), bold=(10, 'bold'),
                  text=(11, 'normal'), heading=(12, 'bold'), title=(15, 'normal'), title_bold=(15, 'bold'),
                  mono=(11, 'normal'))
ZOOMS = (0.8, 0.9, 1.0, 1.1, 1.2)
try:  # draw at the screen's real resolution; otherwise Windows stretches (blurs) the window above 100 % scaling
    ctypes.windll.shcore.SetProcessDpiAwareness(1)
    DPI = ctypes.windll.user32.GetDpiForSystem() / 96
except (AttributeError, OSError):
    DPI = 1.0

UI_FONT, MONO_FONT = ('Helvetica Neue', 'Menlo') if MAC else ('Segoe UI', 'Consolas')


def px(n):
    """Pixels at 100 % Windows scaling -> pixels on this screen (text sizes in points scale by themselves)."""
    return round(n * DPI)


F = {}  # the named fonts, made by theme()


def font_scale(root):
    """Tk 8.6 on macOS draws a point as one pixel; Tk 9 and Windows at 100 % draw 1.33. Same text size on both."""
    return 96 / 72 / float(root.tk.call('tk', 'scaling')) if MAC else 1.0


def led(color, on):
    """The color of the light in a header of this color: bright while its pad sounds, else a darker shade of the header."""
    parts = [int(color[i:i + 2], 16) for i in (1, 3, 5)]
    return '#ffffff' if on else '#' + ''.join(f'{p * 7 // 10:02x}' for p in parts)


def tint(color):
    """This color for a button that is off: mostly the gray of the others."""
    pairs = zip(*([int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (color, RAISED)))
    return '#' + ''.join(f'{(a * 3 + b * 7) // 10:02x}' for a, b in pairs)


def theme(root, zoom=1.0):
    root.configure(bg=BG)
    scale = font_scale(root)
    for key, (size, weight) in FONT_SIZES.items():
        family = MONO_FONT if key == 'mono' else UI_FONT
        F[key] = F.get(key) or tkfont.Font(root, family=family, weight=weight)
        F[key].configure(size=round(size * zoom * scale))
    s = ttk.Style(root)
    s.theme_use('clam')
    s.configure('.', background=BG, foreground=TEXT, fieldbackground=FIELD, bordercolor=LINE, lightcolor=BG,
                darkcolor=BG, insertcolor=TEXT, font=F['base'])
    s.configure('TEntry', padding=3)
    s.configure('Dim.TLabel', foreground=DIM)
    s.configure('TCheckbutton', indicatorbackground=FIELD, indicatorforeground=ACCENT, indicatorsize=px(12 * zoom))
    s.map('TCheckbutton', background=[('active', BG)], indicatorbackground=[('active', FIELD)])
    s.configure('Treeview', background=PANEL, fieldbackground=PANEL, foreground=TEXT, rowheight=px(22 * zoom),
                indent=px(13 * zoom),
                borderwidth=0)
    s.map('Treeview', background=[('selected', ACCENT)], foreground=[('selected', '#111')])
    s.configure('Treeview.Heading', background=RAISED, foreground=DIM, relief='flat', font=F['small_bold'])
    s.map('Treeview.Heading', background=[('active', HOVER)])
    s.configure('Vertical.TScrollbar', background=RAISED, troughcolor=PANEL, arrowcolor=DIM, bordercolor=PANEL)
    s.map('Vertical.TScrollbar', background=[('disabled', PANEL), ('active', HOVER)])  # clam: near white
