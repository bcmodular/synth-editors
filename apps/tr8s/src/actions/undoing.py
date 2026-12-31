"""Undo: what was done last to the pads or to the marks of kits, one step after the other."""
from typing import NamedTuple

from config import MAC
from kits import kit_marks, merge, shuffled

STEPS = 100


class Step(NamedTuple):
    what: str  # 'hide Dirt Kit'
    pads: tuple = None  # App.state() from before it, if it changed the pads
    marks: tuple = ()  # (kit's path, Kept before, Kept after) for each kit that it marked


def kits_text(kits):
    return kits[0].name if len(kits) == 1 else f'{len(kits)} kits'


class Undoing:
    def state(self):
        """The pads and all that belongs to them."""
        return [dict(s.__dict__) for s in self.slots], self.name.get(), self.kit_name, self.kit, self.loaded, self.kept, self.meta

    def remember(self, what, was=None):
        """The pads are about to change, or were like this before. Pad audio is never modified, so copies share it."""
        self.add_step(Step(what, was or self.state()))

    def add_step(self, step):
        self.history.append(step)
        del self.history[:-STEPS]
        self.show_undo()

    def undo(self):
        if not self.history:
            return
        step = self.history.pop()
        if step.marks:
            self.undo_marks(step.marks)
        if step.pads:
            self.undo_pads(*step.pads)
        self.show_undo()

    def undo_pads(self, pads, name, *rest):
        now = self.loaded
        self.kit_name, self.kit, self.loaded, self.kept, self.meta = rest
        if shuffled.differ(now, self.loaded):
            self.save_shuffle(lambda: kit_marks.write_pads(now.path, self.loaded.pads))
        for s, was in zip(self.slots, pads):
            s.__dict__.update(was)
        self.name.set(name)
        self.refresh()

    def undo_marks(self, marks):
        """Only what the step changed goes back: the iPhone may have marked the same kits since."""
        errors = []
        for path, before, after in marks:
            try:
                merge.take(path, after, before)
            except (OSError, ValueError) as ex:
                errors.append(f'{path}: {ex}')
        self.browser.show_undone([path for path, _, _ in marks])
        self.warn(errors[:5])

    def show_undo(self):
        """The button says what it would undo."""
        self.build_bar.enable('undo', bool(self.history))
        what = f'Undo: {self.history[-1].what}' if self.history else 'Nothing to undo'
        self.build_bar.explain(undo=f'{what} ({"⌘" if MAC else "Ctrl+"}Z).')
