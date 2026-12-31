"""Marks changed on the iPhone and here meanwhile, put together: each mark, tag and shuffled pad by itself. What changed on one side
only counts; where both changed the same thing in different ways, the phone's does. Kit Audition remembers how the marks were when it
last synced (`last`), so nothing about this is kept here, and doing it twice changes nothing more."""
from typing import NamedTuple

from kits import kit_marks
from kits.kit_marks import Marks


class Kept(NamedTuple):
    """Everything kept in a kit folder's file."""
    marks: Marks = Marks()
    pads: dict = {}  # {pad: sample} that Shuffle left


def read(folder):
    return Kept(kit_marks.read(folder), kit_marks.pads(folder))


def merge(last, phone, here):
    """The new Kept, from three."""
    old, new, marks = last.marks, phone.marks, here.marks
    if new.favourite != old.favourite:
        marks = marks.starred(new.favourite)
    if new.hidden != old.hidden:
        marks = marks.hide(new.hidden)
    if new.reviewed != old.reviewed:
        marks = marks._replace(reviewed=new.reviewed)
    return Kept(marks._replace(tags=_tags(old.tags, new.tags, marks.tags)), _pads(last.pads, phone.pads, here.pads))


def _tags(last, phone, here):
    kept = [t for t in here if t in phone or t not in last]
    return (*kept, *(t for t in phone if t not in last and t not in kept))


def _pads(last, phone, here):
    changed = {pad for pad in {*last, *phone} if phone.get(pad) != last.get(pad)}
    return {**{pad: sample for pad, sample in here.items() if pad not in changed},
            **{pad: sample for pad, sample in phone.items() if pad in changed}}


def take(folder, last, phone):
    """Put what changed on the phone, or what Undo puts back, in a kit's file. Returns whether that changed it. OSError or ValueError: it could not."""
    with kit_marks.LOCK:
        kit_marks.check(folder)
        here = read(folder)
        both = merge(last, phone, here)
        if both == here:
            return False
        kit_marks.write(folder, both.marks)
        if both.pads != here.pads:  # never for a kit in a pack
            kit_marks.write_pads(folder, both.pads)
        return True


def to_json(kept):
    """As in the file."""
    return kit_marks.content(kept.marks, kept.pads)


def from_json(content):
    if not isinstance(content, dict):
        raise ValueError('not the marks of a kit')
    return Kept(kit_marks.marks_in(content), kit_marks.pads_in(content))
