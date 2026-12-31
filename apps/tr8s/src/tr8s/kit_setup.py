"""What a kit is set up like beside its sounds: whether the closed hat cuts the open one, what the CTRL knobs do, the master
effect, and the delay send and effect of each pad. Reading and changing that in a kit's data (t8k.KIT_SIZE bytes). No window
code.

A setup is a dict with all or some of: cut (bool), ctrl (a place in CTRL), mfx (a key of MASTER_FX), mfx_on (bool),
delay ({pad: bool}) and fx ({pad: a key of PAD_FX})."""
from tr8s.t8k import INST_OFS, INST_STRIDE, SLOTS

REVERB_OFS, DELAY_OFS = 0x44, 0x6C  # type, and their levels (what the knobs of the TR-8S set):
REVERB_LEVEL, DELAY_LEVEL = 0x46, 0x6E
HALL_1, PLAIN_DELAY = 2, 0
MFX_OFS, MFX_ON, MFX_PARAMS = 0xA0, 0xA1, 0xB4  # its type, its switch; which parameter its knob turns, and the parameters
CTRL_OFS = 0x11C
MUTE_OFS = 0x178  # 11 bytes, one per pad: the pad that cuts it, from 1 (BD); 0: none
REVERB_SEND, DELAY_SEND = 7, 8  # in a pad's record
FX_OFS, FX_STRIDE = 0x3C0, 32  # the effect of each pad: its type, and 4 bytes on the same as for the master effect
PARAMS = 25  # bytes: which parameter the knob turns, and 24 parameters

OH, CH = SLOTS.index('OH'), SLOTS.index('CH')
DELAY = 224  # what a delay send is when it is on: as in most of the factory kits
CTRL = ('Off', 'Pan', 'Reverb send', 'Delay send', 'LFO depth', 'Inst FX', 'User')
USER = CTRL.index('User')  # another one for each pad: only in kits that have it already

# {type: (name, the values it starts with: which parameter the knob turns, and the parameters)}, in the order of the
# TR-8S's own list. Where the knob goes from dry to wet it starts dry, and a filter or boost starts flat.
_DRIVE = (0, 0, 192, 45, 64, 128, 214, 174, 128, 214, 214)
_COMP = (0, 0, 158, 49, 8, 47, 3, 0)
_CUT, _FLAT = (0, 0, 128, 2, 40, 1), (0, 128, 128, 2, 40, 1)
PAD_FX = {
    12: ('Thru', (0,)), 6: ('HPF', _CUT), 5: ('LPF', _CUT), 7: ('LPF/HPF', _FLAT), 9: ('H Boost', (0, 0, 128, 40)),
    8: ('L Boost', (0, 0, 128, 40)), 10: ('L/H Boost', (0, 128, 128, 40)), 11: ('Isolator', (0, 0, 0, 255, 0)),
    4: ('Transient', (0, 128, 255, 0)), 0: ('Comp', _COMP), 1: ('Drive', _DRIVE),
    3: ('Comp+Drv', (0, 0, 255, 255, *_COMP[2:], *_DRIVE[2:])), 2: ('Crusher', (0, 0, 255, 128)),
    13: ('Saturator', (0, 11, 0, 65, 24, 3, 88, 24, 4, 203, 24, 4, 149, 24, 5, 12, 48, 255, 255)),
    14: ('Freq shift', (0, 128, 128, 255)), 15: ('Ring mod', (0, 0, 128, 255)), 16: ('Spread', (0, 128, 0, 255))}
MASTER_FX = {
    11: ('HPF', _CUT), 10: ('LPF', _CUT), 12: ('LPF/HPF', _FLAT), 14: ('H Boost', (0, 0, 128, 40)),
    13: ('L Boost', (0, 0, 128, 40)), 15: ('L/H Boost', (0, 128, 128, 40)), 16: ('Isolator', (2, 255, 0, 0, 0)),
    8: ('Transient', (0, 0, 255, 0)), 9: ('Transient 2', (0, 0, 255, 0, 3, 0, 0, 214, 0)),
    0: ('Comp', (0, 0, 10, 20, 28, 46, 11, 4)), 1: ('Drive', (0, 0, 128, 45, 64, 128, 214, 174, 128, 214, 214)),
    2: ('Overdrive', (0, 0, 128, 128, 45)), 3: ('Distortion', (0, 0, 128, 128, 45)), 4: ('Fuzz', (0, 0, 128, 128, 45)),
    5: ('Crusher', (0, 0, 255, 128)), 6: ('Phaser', (0, 0, 128, 128, 32, 128, 2, 1)),
    7: ('Flanger', (0, 0, 128, 128, 128, 128, 0, 0, 1)), 17: ('SBF', (1, 128, 128, 128, 1, 255)), 18: ('Noise', (0, 0, 214, 0))}
NO_START = {19: 'Fattener', 20: 'Vinyl sim'}  # master effects whose first values are not known: shown, but not to pick

_PAD_DEFAULT = dict(BD=3, SD=3, LT=3, MT=3, HT=3, RS=7, HC=7, CH=6, OH=6, CC=6, RC=6)
DEFAULTS = dict(cut=True, ctrl=CTRL.index('Inst FX'), mfx=12, mfx_on=True, delay={pad: pad != 'BD' for pad in SLOTS},
                fx=_PAD_DEFAULT)


def fx_name(kinds, kind):
    return kinds[kind][0] if kind in kinds else NO_START.get(kind, f'FX {kind}')


def _send(i, which):
    return INST_OFS + i * INST_STRIDE + which


def read(kit):
    """The whole setup of a kit."""
    return dict(cut=kit[MUTE_OFS + OH] == CH + 1, ctrl=min(kit[CTRL_OFS], USER), mfx=kit[MFX_OFS], mfx_on=bool(kit[MFX_ON]),
                delay={pad: bool(kit[_send(i, DELAY_SEND)]) for i, pad in enumerate(SLOTS)},
                fx={pad: kit[FX_OFS + i * FX_STRIDE] for i, pad in enumerate(SLOTS)})


def merged(setup, more):
    """The setup with `more` on top of it: for the pads that one names."""
    return {**setup, **{k: {**setup.get(k, {}), **v} if isinstance(v, dict) else v for k, v in more.items()}}


def apply(kit, setup):
    """The kit's data with this setup. What is so already keeps its finer settings: a delay send of another size, or an effect
    that was adjusted on the TR-8S."""
    now, out = read(kit), bytearray(kit)
    new = merged(now, setup)
    if new['cut'] != now['cut']:
        out[MUTE_OFS + OH] = CH + 1 if new['cut'] else 0
    if new['ctrl'] != now['ctrl']:
        out[CTRL_OFS] = new['ctrl']
    if new['mfx_on'] != now['mfx_on']:
        out[MFX_ON] = new['mfx_on']
    if new['mfx'] != now['mfx']:
        _put_fx(out, (MFX_OFS, MFX_PARAMS), new['mfx'], MASTER_FX)
    _put_pads(out, now, new)
    return bytes(out)


def _put_pads(out, now, new):
    for i, pad in enumerate(SLOTS):
        if new['delay'][pad] != now['delay'][pad]:
            out[_send(i, DELAY_SEND)] = DELAY if new['delay'][pad] else 0
        if new['fx'][pad] != now['fx'][pad]:
            at = FX_OFS + i * FX_STRIDE
            _put_fx(out, (at, at + 4), new['fx'][pad], PAD_FX)


def _put_fx(out, places, kind, kinds):
    """places: of its type, and of its parameters."""
    at, params = places
    out[at] = kind
    out[params:params + PARAMS] = bytes(kinds[kind][1]).ljust(PARAMS, b'\0')


def start(base):
    """What a new kit starts from: the base kit with the default setup, its effects at their first values, and dry until the
    reverb or delay knob is turned. No pad sends to the reverb."""
    out = bytearray(base)
    out[REVERB_OFS], out[DELAY_OFS], out[REVERB_LEVEL], out[DELAY_LEVEL] = HALL_1, PLAIN_DELAY, 0, 0
    out[MFX_OFS] = 0xFF  # no effect: so that apply sets it afresh
    for i in range(len(SLOTS)):
        out[_send(i, REVERB_SEND)] = out[_send(i, DELAY_SEND)] = 0
        out[FX_OFS + i * FX_STRIDE] = 0xFF
    return apply(bytes(out), DEFAULTS)


def without_sends(kit, pads):
    """The kit with nothing going from these pads (0-10) to the reverb and delay: those come out of the mix."""
    out = bytearray(kit)
    for i in pads:
        out[_send(i, REVERB_SEND)] = out[_send(i, DELAY_SEND)] = 0
    return bytes(out)


def with_delay_of(kit, other):
    """The kit with the delay sends of `other`."""
    out = bytearray(kit)
    for i in range(len(SLOTS)):
        out[_send(i, DELAY_SEND)] = other[_send(i, DELAY_SEND)]
    return bytes(out)
