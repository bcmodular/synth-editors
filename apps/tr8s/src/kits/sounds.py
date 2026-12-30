"""What a sample is, worked out from its file and folder names, and which pad it suits. No UI, no file access.

Packs name the sound first ("BD 808 Sat Click", "Cowbell 808 TOM 08"), so the first word that names a drum decides, in
the file name and then in its folders, closest first. RULES_VERSION goes up with any change here, so the saved library
index works its types out again."""
import os
import re

from tr8s import t8k

RULES_VERSION = 1
HAT = 'Hat'  # a hat without 'open' or 'closed' next to it: decided from the folders, else closed

DRUMS = {
    'Kick': 'kick kicks kik kck kcks bd bassdrum kilf kilfs klf',
    'Snare': 'snare snares sd sn snr snrs brush',
    'Clap': 'clap claps clp clps cp hc handclap',
    'Rim': 'rim rims rimshot rimshots rs ss sidestick xstick',
    'Closed hat': 'ch chh hhc hhch closedhat clsdht clsdhat pedalhat beatclsd bboxclsd',
    'Open hat': 'oh ohh hho hhoh openhat ophat opnht beatopen bboxopen',
    HAT: 'hh hat hats hihat hihats hts',
    'Tom': 'tom toms tm tms lt mt ht floortom lwtom mdtom midtom hitom hghtom',
    'Ride': 'ride rides rc rd',
    'Cymbal': 'crash crashes cymbal cymbals cym cyms cc crsh splash china',
    'Perc': 'perc percs percussion shaker shakers shake shkr shkrs djembe conga congas cng cngs cgns bongo bongos '
            'cowbell cowbells cb clave claves clv clvs tamb tambo tambourine tambourines tamborine cabasa guiro timbal timbale timbales '
            'agogo ma maraca maracas whistle triangle triangles cuica quijada vibraslap woodblock tabla hnd',
}
# words that name a drum only when nothing clearer does: 'OH Eighties Stab' is a hat, 'CH Snap' too
OTHERS = {
    'Clap': 'snap snaps',
    'Rim': 'stick sticks',
    'Perc': 'block wood bell bells metal',
    'Stab': 'stab stabs chord chords hit hits orch',
    'Synth': 'synth synths lead leads bass pad pads pluck arp keys organ strings string brass piano sub',
    'FX': 'fx sfx noise riser impact sweep sweeps vox vocal vocals voice foley glitch zap laser lasers lazer blip click '
          'clicks scratch',
}
TYPE_NAMES = ['Kick', 'Snare', 'Clap', 'Rim', 'Closed hat', 'Open hat', 'Tom', 'Cymbal', 'Ride', 'Perc', 'Stab', 'Synth',
              'FX', 'Other']
STRONG = {w: t for t, words in DRUMS.items() for w in words.split()}
WEAK = {w: t for t, words in OTHERS.items() for w in words.split()}
# run-together abbreviations by their ending ('mdstysnr', 'hpfkicks'); not 'tom', which ends 'custom' and 'bottom'
ENDINGS = [(re.compile(r'.+(?:%s)$' % e), t) for e, t in (
    ('snrs?|snares?|snre', 'Snare'), ('kcks?|kicks?', 'Kick'), ('claps?|clps?', 'Clap'), ('hats', HAT),
    ('tms|toms', 'Tom'), ('perc|prc', 'Perc'), ('clvs|cowbell', 'Perc'))]
# machine-coded names, like EFM-KCs01 or EP12-XTl09: machine, two-letter sound, variation, number
CODE = re.compile(r'^[A-Z][A-Z0-9]{1,4}-\d?([A-Z]{2})[a-z]{0,2}\d+$')
CODES = dict(BD='Kick', KC='Kick', SD='Snare', SN='Snare', SR='Snare', CP='Clap', RS='Rim', CH='Closed hat',
             HH='Closed hat', OH='Open hat', XT='Tom', CC='Cymbal', CR='Cymbal', CY='Cymbal', RC='Ride', RD='Ride',
             CB='Perc', CG='Perc', CV='Perc', MA='Perc', ML='Perc', SK='Perc', TA='Perc', TR='Perc')
# phrases that would mislead: pack names ("TOM From Mars"), and "one hits" folders
NOISE = re.compile(r'.*\bfrom mars\b|\b(?:individual|one|single)[ _-]*(?:hits?|shots?)\b|\bhi[ -]?fi\b', re.I)
PHRASES = [(re.compile(r'(?<![a-z])(?:%s)(?![a-z])' % a), b) for a, b in (
    (r'bass[ _-]+drums?', 'bassdrum'), (r'snare[ _-]+drums?', 'snare'), (r'synth[ _-]+drums?', 'perc'),
    (r'hand[ _-]+claps?', 'handclap'), (r'rim[ _-]+shots?', 'rimshot'), (r'side[ _-]+stick', 'sidestick'),
    (r'hi[ _-]+hats?', 'hihat'), (r'cow[ _-]?b(?:ell)?', 'cowbell'))]
OPEN, CLOSED = {'open', 'opn'}, {'closed', 'clsd', 'cl'}


def words(part):
    """The words of one file or folder name, lower case, without the misleading phrases."""
    s = re.sub(r'(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])', ' ', NOISE.sub(' ', part)).lower()
    for pattern, word in PHRASES:
        s = pattern.sub(word, s)
    return [re.sub(r'(?<=...)adr$', '', w) for w in re.findall(r'[a-z]+', s)]


def _ending(word):
    """Type of a run-together abbreviation, or None."""
    return next((t for e, t in ENDINGS if e.match(word)), None)


def _coded(name):
    """Type in a machine-coded name, or None."""
    code = CODE.match(name)
    return CODES.get(code[1]) if code else None


def _open_or_closed(ws):
    """The type of a hat with these words around it, or None if they do not say."""
    if ws & OPEN:
        return 'Open hat'
    return 'Closed hat' if ws & CLOSED else None


def _sound(ws):
    """Type named by these words, or None: a drum word first, then an abbreviation, then the vaguer words."""
    for look in (STRONG.get, _ending, WEAK.get):
        found = next(filter(None, map(look, ws)), None)
        if found:
            return found
    return None


def categorize(path):
    """Sample type (one of TYPE_NAMES) from the file name, then up to four folders, closest first."""
    parts = os.path.normpath(os.path.splitext(path)[0]).split(os.sep)
    coded = _coded(parts[-1])
    if coded:
        return coded
    seen, hat = set(), False
    for part in reversed(parts[-5:]):
        ws = words(part)
        seen.update(ws)
        found = None if hat else _sound(ws)
        if found and found != HAT:
            return found
        hat = hat or found == HAT
        if hat and _open_or_closed(seen):
            return _open_or_closed(seen)
    return 'Closed hat' if hat else 'Other'


def is_loop(path):
    """Loops, breaks and grooves: not single hits."""
    return bool(re.search(r'loop|groove|breakbeat|\bbreaks\b|\d ?bpm', path, re.I))


# ---- pads ----

PAD_TYPES = dict(BD='Kick', SD='Snare', LT='Tom', MT='Tom', HT='Tom', RS='Rim', HC='Clap', CH='Closed hat', OH='Open hat',
                 CC='Cymbal', RC='Ride')
HEIGHTS = dict(LT={'lo', 'low', 'l', 'lt', 'floor', 'lw', 'lwtom'}, MT={'mid', 'm', 'mt', 'med', 'mdtom', 'midtom'},
               HT={'hi', 'high', 'h', 'ht', 'hitom', 'hghtom'})
# what else a pad takes when a kit has nothing of its own type for it
STAND_INS = dict(SD=('Clap', 'Rim'), HC=('Snare',), RS=('Perc',), CC=('Ride',), RC=('Cymbal', 'Perc'),
                 LT=('Perc',), MT=('Perc',), HT=('Perc',), CH=('Perc',))
# what Shuffle may swap in when the kit has no spare sound of the same type: the same, but a hat stays a hat
SIMILAR = {pad: kinds for pad, kinds in STAND_INS.items() if pad != 'CH'}
ANYWHERE = ('Perc', 'Tom', 'FX', 'Stab', 'Synth', 'Other')  # may fill any pad left; a spare kick may not


def height(path):
    """'LT', 'MT' or 'HT' for a tom whose name (or 'Tom Lo' folder) says low, mid or high, else None."""
    folder, name = os.path.split(os.path.splitext(path)[0])
    code = re.match(r'^[A-Z0-9]+-XT([lmh])\d+$', name)
    if code:
        return dict(l='LT', m='MT', h='HT')[code[1]]
    parent = words(os.path.basename(folder))
    for ws in (words(name), parent if _sound(parent) == 'Tom' else []):
        for pad, names in HEIGHTS.items():
            if names & set(ws):
                return pad
    return None


def _wishes(all_of_them):
    """(pad, does this (path, type) suit it?) in the order the pads are filled."""
    for pad in HEIGHTS:
        yield pad, lambda x, pad=pad: x[1] == 'Tom' and height(x[0]) == pad
    for pad, kind in PAD_TYPES.items():
        yield pad, lambda x, kind=kind: x[1] == kind
    for pad, kinds in STAND_INS.items():
        for kind in kinds:
            yield pad, lambda x, kind=kind: x[1] == kind
    for pad in t8k.SLOTS:
        yield pad, lambda x: all_of_them or x[1] in ANYWHERE


def place(paths, free=None, all_of_them=False):
    """Spread samples over the pads by type: {pad index: path}. Each pad first gets its own type, then a stand-in,
    then whatever is left that can go anywhere. A kit with more sounds than pads leaves some out. free: only these
    pads; all_of_them: spare kicks and hats fill the last pads too."""
    left, pads = [(p, categorize(p)) for p in paths], {}
    to_fill = set(range(len(t8k.SLOTS)) if free is None else free)
    for pad, suits in _wishes(all_of_them):
        i = t8k.SLOTS.index(pad)
        hit = next((x for x in left if suits(x)), None) if i in to_fill else None
        if hit:
            left.remove(hit)
            to_fill.remove(i)
            pads[i] = hit[0]
    return pads
