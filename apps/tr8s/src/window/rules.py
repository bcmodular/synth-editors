"""The TR-8S rules window: what its sample memory can hold."""
import tkinter as tk
from tkinter import ttk

from window.look import ACCENT, BG, F, PANEL, TEXT, px
from window.widgets import place

RULE_OF_THUMB = ('How the TR-8S stores samples: 400 sample slots and 408 memory blocks (1.49 s each). A short hit '
                 '(mono up to 1.48 s, stereo up to 0.74 s) takes 1 block, so with one-shots you run out of slots '
                 'before you run out of memory. Longer or stereo sounds take more blocks.   ? = all the rules')

# (heading, text) for the TR-8S rules window; every number here was measured on the hardware or is Roland's own
RULES = [
    ('Sample memory', 'The TR-8S has one shared memory for all user samples: 408 blocks of 128 KB, 606 seconds in '
     'total (mono, 44.1 kHz). Every kit uses this same pool.'),
    ('Sample slots', 'There are 400 sample slots (US 1 to US 400), also shared by all kits. Each imported sample '
     'takes one slot, however short it is.'),
    ('Blocks: what one sample costs', 'Every sample takes whole blocks, rounded up:\n'
     '• mono up to 1.48 s = 1 block\n• stereo up to 0.74 s = 1 block\n• 22.05 kHz mono up to 2.97 s = 1 block\n'
     '• a 1.6 s stereo sound = 3 blocks\nA 0.1 s hi-hat costs a full block. Each pad shows its blocks.'),
    ('Slots run out first for one-shots', 'With 408 blocks and 400 slots, 400 short one-shots (1 block each) all '
     'fit. You only run out of memory before slots when samples are long or stereo.'),
    ('Making samples smaller', 'Mono halves a stereo sample. Fit (per pad) shortens it to exactly what fits in one '
     'block for its current Mono / 22.05 kHz settings, with a smooth 30 ms fade-out; it follows those settings, so turning '
     'Mono on doubles the length Fit allows. The end marker shortens a sample to any length you choose: whatever '
     'is after it is removed, not silenced, and a fade-out happens inside what is left. 22.05 kHz halves memory again '
     'but removes treble above 11 kHz, so use it for long, dark sounds.'),
    ('No clicks', 'All fades use an S-curve, so they start and end without a corner. Wherever the start marker, end '
     'marker or Fit cuts into a sound, and wherever a sample\'s own end is not on the zero line, a 3 ms fade is '
     'added (unless your own fade is longer), so every sample ends exactly on the zero line. A sample that already '
     'ends on zero and that you leave untouched is sent bit-for-bit, so the TR-8S can recognise it.'),
    ('Kits', 'There are 128 kit slots. A kit is just 11 pads pointing at sounds. Built-in sounds (the 808, 909, '
     '707… voices) use no sample memory at all. An empty pad here plays the built-in 909 sound for that pad.'),
    ('Sending kits over USB (best)', 'Send to TR-8S (USB) puts the kit straight into the kit slot you pick and '
     'saves it, no WRITE needed. Before uploading a pad, the app checks whether an identical sample is already on '
     'the TR-8S (it compares the audio) and re-uses it, so a sample used in many kits is stored once. Only new '
     'samples are uploaded (about 9 s per 1.49 s block). Over USB a kit may use built-in sounds only. A new kit '
     'keeps the kit settings (effects, tune, decay…) of the slot it goes into; an opened kit keeps its own.'),
    ('Importing kits (.t8k from the SD card)', 'Importing a kit always stores all of its samples again, even if '
     'the TR-8S already has identical ones (tested on the hardware). Importing the same kit twice uses the memory '
     'twice. A kit file needs at least one sample: a kit with only built-in sounds gives "Read Error!".'),
    ('After importing: WRITE', 'An imported kit only lives in the edit buffer. Hold [WRITE] and press [KIT], pick '
     'the slot, OK. Without that the kit is lost at power-off, but its samples stay in memory unused.'),
    ('File limits', 'Up to 4 MB per pad and 12 MB per kit file. The TR-8S takes samples up to about 180 s '
     '(mono, 44.1 kHz) each.'),
    ('Unused samples and Optimize', 'Samples no kit uses still take memory. Delete them (TR-8S memory → Delete '
     'unused samples, or UTILITY → SAMPLE:Delete, by number). TR-8S memory also lists every sample: select any and '
     'Delete selected; pads of kits that used a deleted sample switch to the built-in 909 sound for that pad. Deleting leaves gaps; Optimize joins them. Back up '
     'first and never switch off during Optimize.'),
    ('Same sample, other settings = another copy', 'The TR-8S re-uses a sample only if the audio is exactly '
     'the same. The same kick with a different end marker, fade, filter, Volume, Mono, 22.05 kHz or Fit is a different '
     'sample, and sending it stores a near-duplicate. The library marks files already on the TR-8S (TR-8S column, '
     '"On TR-8S" filter). Loading one onto a pad applies the settings it has on the TR-8S automatically; a pad shows '
     '✓ while it matches and ⚠ once you change it ("Use TR-8S settings" in the editor puts it back). Samples sent '
     'before this check existed are not marked until they are sent again.'),
    ('USB connection', 'Connect the TR-8S by USB normally (not Storage mode), stopped, with no other program using '
     'its MIDI ports. Device ID must match (default 17). Reading the TR-8S changes nothing on it.'),
    ('SD card', 'Format the card in the TR-8S (UTILITY → SD CARD FORMAT). Kits go in ROLAND/TR-8S/EXPORT/KIT. '
     'SAMPLE holds up to 256 loose files, or folders of up to 256 files each (no deeper folders). Eject the card on '
     'your computer before unplugging Storage mode.'),
]


def rules(parent):
    """The TR-8S rules: everything about its memory, slots and imports in one readable window."""
    top = tk.Toplevel(parent, bg=BG, padx=12, pady=12)
    top.title('TR-8S rules')
    place(top, parent, (px(620), px(640)))
    text = tk.Text(top, bg=PANEL, fg=TEXT, wrap='word', relief='flat', padx=14, pady=10, font=F['text'],
                   spacing1=2, spacing3=2, highlightthickness=0)
    bar = ttk.Scrollbar(top, command=text.yview)
    text.config(yscrollcommand=bar.set)
    bar.pack(side='right', fill='y')
    text.pack(fill='both', expand=True)
    text.tag_config('h', foreground=ACCENT, font=F['heading'], spacing1=10)
    for heading, body in RULES:
        text.insert('end', heading + '\n', 'h')
        text.insert('end', body + '\n')
    text.config(state='disabled')  # read-only, but still selectable and scrollable
