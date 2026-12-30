"""Made-up kit folders in the Build list: two kits of a pack, one of them also for a sampler."""
import os

import soundfile as sf

from bench import tmp, wav  # first: it sets the paths
from the_app import ui

KIT = ['BD A', 'BD B', 'SD A', 'Clap A', 'Rim A', 'CH A', 'OH A', 'Tom Hi A', 'Tom Lo A', 'Tom Mid A', 'Crash A', 'Ride A',
       'Cowbell A']
drums = os.path.join(tmp, 'Drums')
one_kit = [wav('Drums', 'Box From Mars', 'WAV', 'Kits', '01. Dirt Kit', f'{n}.wav') for n in KIT]
for n in KIT:  # the same kit again for a sampler, as another file format
    a, rate = sf.read(os.path.join(os.path.dirname(one_kit[0]), f'{n}.wav'))
    p = os.path.join(drums, 'Box From Mars', 'Maschine', 'Dirt Kit Samples', f'{n}.wav')
    os.makedirs(os.path.dirname(p), exist_ok=True)
    sf.write(p, a, rate, subtype='PCM_24')
for n in range(6):
    wav('Drums', 'Box From Mars', 'WAV', 'Hits', f'BD Hard {n}.wav')
wav('Drums', 'Box From Mars', 'WAV', 'Loops', 'BD Loop.wav')
hard = [wav('Drums', 'Box From Mars', 'WAV', 'Kits', '02. Hard Kit', f'{n}.wav') for n in
        ['BD 1', 'BD 2', 'BD 3', 'BD 4', 'BD Loop', 'SD 1', 'CH 1']]
b = ui.browser
b.roots = [drums]
b.rescan()
assert len(b.lib.items) == 2 * len(KIT) + 7 + len(hard)
dirt, hard_kit = b.lib.kits  # the plain one of the two that are the same; loops are left out
assert (dirt.name, dirt.pack, dirt.files) == ('Dirt Kit', 'Box From Mars', sorted(one_kit)) and hard_kit.name == 'Hard Kit'
assert len(hard_kit.files) == 6


def shown():
    """The names of the kits in the list."""
    return [k.name for k in b.lib.kits if b.tree.exists(b.KIT + k.path)]


def is_open(iid):
    return bool(b.tree.item(iid, 'open'))
