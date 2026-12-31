"""A kit as this app works on it: a Slot for each pad, its settings, and where it is from. It can be read from a project,
a kit file, a backup, a pack, the factory set or a copied song, and written as a project. No window code."""
import base64
import io
import json
import os
import zipfile
from dataclasses import dataclass

import numpy as np

import config
from config import PROJ_EXT
from kits import keep
from kits.slot import SLOT_KEYS, Slot
from sound.dsp import RATE, resample
from tr8s import backup, kit_setup, pack, songs, t8k

# where each instrument goes with "Default assignments" (places in t8k.OUTPUTS), in the order of t8k.SLOTS
DEFAULT_OUTPUTS = [1, 2, 0, 0, 0, 0, 3, 4, 4, 0, 0]


@dataclass(eq=False)
class PadKit:
    """meta: colors, and what the kit brought along: kit (its data on the TR-8S), devid, base, outputs and setup (kit_setup; both only what was set here), tags (of its kit folder),
    packed (library.KitFolder.path, for a kit of a pack) and origin (that path of the kit a draft began with, once others were loaded into it).
    files: the kit folder it was made from. kept: where it is in the library (keep.Kept). source: what it was read from.
    locked: the pads of a draft that stay when a kit is loaded."""
    name: str
    slots: list
    meta: dict
    files: list = None
    kept: tuple = None
    source: object = None
    locked: frozenset = frozenset()

    def sampled(self):
        """The pads with a sample of the user's."""
        return [s for s in self.slots if s.audio is not None]

    def empty(self):
        return all(s.empty() for s in self.slots)

    def built_in_only(self):
        return not any(s.audio is not None or s.on_tr8s() for s in self.slots)

    def built_in(self):
        """Has it sounds that are only on the TR-8S?"""
        return any(s.audio is None and s.rom is not None for s in self.slots)

    def mixed(self):
        """Has it both samples of the user's and sounds that are only on the TR-8S?"""
        return bool(self.sampled()) and self.built_in()

    def entries(self):
        """What importing this kit adds to the TR-8S: only pads with samples; built-in sounds use no memory."""
        return [s.entry() for s in self.sampled()]

    def tr8s_name(self):
        return (self.name.strip() or 'NEW KIT')[:16]

    def outputs(self, base=None):
        """The output of each pad. base: the kit data it starts from when it has none of its own."""
        return self.meta.get('outputs') or t8k.kit_outputs(self.meta.get('kit') or base or bytes(t8k.KIT_SIZE))

    def settings(self, base=None):
        """The kit data for the TR-8S, before its name, colors and sounds are filled in; None without any."""
        own = self.meta.get('kit')
        return self.on_top(own or kit_setup.start(base)) if own or base else None

    def on_top(self, params):
        """This kit data with what was set here: the outputs, and the setup. A pad that goes to an output of its own sends nothing
        to the reverb and delay, which would still come out of the mix; but in a kit with settings of its own only if it was
        moved there."""
        was = t8k.kit_outputs(params)
        now = self.meta.get('outputs') or was
        if now != was:
            params = t8k.with_outputs(params, now)
        setup = {**(self.meta.get('setup') or {}), 'delay': self.delays(was, now)}
        apart = [i for i, output in enumerate(now) if output and (output != was[i] or not self.meta.get('kit'))]
        return kit_setup.without_sends(kit_setup.apply(params, setup), apart)

    def delays(self, was, now):
        """{pad: is its delay on?} of the pads in the mix, where that was set here. One that comes back to the mix gets what a
        new kit has. was, now: the outputs."""
        usual = {} if self.meta.get('kit') else {pad: kit_setup.DEFAULTS['delay'][pad] for i, pad in enumerate(t8k.SLOTS) if was[i]}
        picked = (self.meta.get('setup') or {}).get('delay', {})
        return {pad: on for pad, on in {**usual, **picked}.items() if not now[t8k.SLOTS.index(pad)]}

    def setup(self, base=None):
        """How the kit is set up (kit_setup.read). base: as for outputs."""
        return kit_setup.read(self.settings(base or bytes(t8k.KIT_SIZE)))

    def sounds(self):
        """What goes to the TR-8S for each pad: (name, audio, rate), or (name, number, None) for a sound that is there."""
        return [rendered(i, s) for i, s in enumerate(self.slots)]

    def body(self, base=None, there=None):
        """The kit as the TR-8S holds it. there: the numbers its samples have on the TR-8S, in the order of the pads. Without
        them pads with a sample get the factory built-in sound: it is not sent."""
        tones = [rom[0] if s.rom is None else s.rom for s, rom in zip(self.slots, t8k.DEFAULT_ROM)]
        if there:
            samples = iter(there)
            tones = [tone if s.audio is None else next(samples) for s, tone in zip(self.slots, tones)]
        return self.data(tones, self.settings(base))

    def data(self, tones, settings):
        """The kit data for the TR-8S. tones: the number of each pad's sound there."""
        body = t8k.kit_body(self.name, tones, self.meta['colors'], settings)
        return kit_setup.with_delay_of(body, settings)  # a sample on a pad for the first time brings a record without one

    # A project is a zip: project.json (settings, every pad parameter) + the untouched source audio as .npy,
    # so it reopens exactly as left even if the original sample files move or were never files (opened kits).

    def write(self, path, quick=False):
        """quick: larger, for a file that is written again and again."""
        b64 = lambda b: base64.b64encode(b).decode() if b else None
        doc = dict(version=2, name=self.name, colors=self.meta['colors'], outputs=self.meta.get('outputs'),
                   setup=self.meta.get('setup'),
                   kit=b64(self.meta.get('kit')), devid=b64(self.meta.get('devid')), base=self.meta.get('base'),
                   kept=self.kept, kit_files=self.files,  # the kit folder it came from: for Shuffle
                   slots=[{k: getattr(s, k) for k in SLOT_KEYS} for s in self.slots])
        if self.meta.get('tags'):
            doc['tags'] = self.meta['tags']
        doc.update({k: v for k, v in dict(origin=self.meta.get('origin'), locked=sorted(self.locked)).items() if v})
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + '.tmp'  # write aside, then swap, so a failed save never destroys the previous project
        with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED, compresslevel=1 if quick else None) as z:
            z.writestr('project.json', json.dumps(doc))
            for i, s in enumerate(self.slots):
                if s.audio is not None:
                    buf = io.BytesIO()
                    np.save(buf, s.audio)
                    z.writestr(f'pad{i}.npy', buf.getvalue())
        os.replace(tmp, path)


def rendered(i, s):
    if s.audio is not None:
        return s.name, *s.render()
    if s.rom is not None:
        return s.name, s.rom, None
    rom, name = t8k.DEFAULT_ROM[i]  # the TR-8S has no silent tone; an empty pad plays the factory built-in sound
    return name, rom, None


def load(source):
    """The kit in a project or kit file (a path), or one of a backup, a pack, the factory set or the songs (backup.Kit)."""
    if isinstance(source, backup.Kit):
        return of_sounds(source, *_reader(source.path).load(source))
    return read_project(source) if source.lower().endswith(PROJ_EXT) else of_sounds(source, *t8k.read(source))


def _reader(path):
    return songs if path.endswith(songs.EXT) else pack if pack.is_pack(path) else backup


def of_sounds(source, name, sounds, meta):
    return PadKit(name, [slot_of(*sound) for sound in sounds], meta, source=source)


def slot_of(name, x, rate):
    """A pad with this sound: (name, audio, rate), or (name, number, None) for one of the TR-8S."""
    s = Slot()
    if rate is None:
        s.name, s.rom = name, x
    else:
        s.set(name, resample(x.astype('float32') / 32768, rate), lo=rate < RATE)
    return s


def read_project(path):
    with zipfile.ZipFile(path) as z:
        doc, names = json.loads(z.read('project.json')), z.namelist()
        slots = [project_slot(d, z.read(f'pad{i}.npy') if f'pad{i}.npy' in names else None)
                 for i, d in enumerate(doc['slots'])]
    unb64 = lambda s: base64.b64decode(s) if s else None
    meta = dict(colors=doc['colors'], kit=unb64(doc.get('kit')), devid=unb64(doc.get('devid')), base=doc.get('base'),
                outputs=doc.get('outputs'), setup=doc.get('setup'), tags=doc.get('tags'), origin=doc.get('origin'))
    files = doc.get('kit_files') and [config.sample_now(p) for p in doc['kit_files']]
    return PadKit(doc['name'], slots, {k: v for k, v in meta.items() if v is not None}, files,
                  keep.of_doc(doc) if doc.get('kept') else None, path, frozenset(doc.get('locked', ())))


def project_slot(d, audio):
    s = Slot()
    s.audio = None if audio is None else np.load(io.BytesIO(audio), allow_pickle=False)
    for k in SLOT_KEYS:
        if k in d:
            setattr(s, k, d[k])
    s.src = config.sample_now(s.src)
    s.fit = s.fit or d.get('cut', False)  # projects from before Fit had a tail Cut toggle
    return s
