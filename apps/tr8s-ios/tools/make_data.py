"""Writes the data the iOS app shares with the TR-8S Kit Loader: its patterns, and how its own player renders them, which
the tests hold the iOS one to. Run it after changing a pattern or render() in apps/tr8s/src/sound/groove.py:

    apps/tr8s/.venv/bin/python -B apps/tr8s-ios/tools/make_data.py           write both files
    apps/tr8s/.venv/bin/python -B apps/tr8s-ios/tools/make_data.py --check   only say whether they are up to date"""
import json
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'tr8s', 'src'))

import numpy as np  # noqa: E402  (after the path)

from sound import groove  # noqa: E402
from tr8s import t8k  # noqa: E402

PATTERNS = os.path.join(HERE, 'Core', 'Sources', 'KitCore', 'Resources', 'patterns.json')
RENDERED = os.path.join(HERE, 'Core', 'Tests', 'KitCoreTests', 'Resources', 'rendered.json')
PARTS = 32  # the loudness of each step's worth of a loop is compared


def test_sound(i):
    """A made-up sound for pad number i: a decaying wave, of another length and pitch on each pad. The same as in RenderTests.swift.
    Some are longer than the gap to their next hit, and two are longer than a quick loop."""
    t = np.arange(9000 + 17000 * i, dtype='float64')
    wave = np.sin(t * (0.02 + 0.01 * i)) * np.exp(-t / (4000 + 6000 * i))
    return np.stack([wave, wave * 0.5], axis=1).astype('float32')


def loudness(audio):
    return [round(float(np.sqrt(np.mean(np.square(part, dtype='float64')))), 6) for part in np.array_split(audio, PARTS)]


def rendered(pattern):
    first, loop = groove.render(pattern, {pad: test_sound(i) for i, pad in enumerate(t8k.SLOTS)})
    return dict(name=pattern.name, frames=len(loop), first=loudness(first), loop=loudness(loop))


def files():
    """{path: what belongs in it}"""
    patterns = [dict(name=p.name, bpm=p.bpm, swing=p.swing, pads=p.pads) for p in groove.PATTERNS]
    return {PATTERNS: json.dumps(patterns, indent=1) + '\n',
            RENDERED: json.dumps([rendered(p) for p in groove.PATTERNS]) + '\n'}


def held(path):
    try:
        with open(path, encoding='utf-8') as f:
            return f.read()
    except FileNotFoundError:
        return None


def main():
    old = [path for path, content in files().items() if held(path) != content]
    if '--check' in sys.argv:
        for path in old:
            print(f'out of date: {os.path.relpath(path, HERE)} (run tools/make_data.py)')
        sys.exit(1 if old else 0)
    for path in old:
        with open(path, 'w', encoding='utf-8') as f:
            f.write(files()[path])
        print('wrote', os.path.relpath(path, HERE))


if __name__ == '__main__':
    main()
