"""The help that shows when the pointer rests on something, and the ? marks."""
import tkinter as tk
from types import SimpleNamespace

from bench import device_state, wav  # first: it sets the paths
from the_app import root, ui
import app
from window import tips, widgets
from window.editor import Editor

at = lambda x=3, y=3, state=0: SimpleNamespace(x=x, y=y, x_root=root.winfo_rootx() + x, y_root=root.winfo_rooty() + y, state=state)


def shown(tip, *where, **how):
    """The text that shows when the pointer has rested there."""
    tip.forget()
    tip.move(at(*where, **how))
    if tip.timer:
        tip.widget.after_cancel(tip.timer)
        tip.show(*where or (3, 3))
    text = tip.label and tip.label.cget('text')
    tip.forget()
    return text


def all_widgets(w):
    yield w
    for child in w.winfo_children():
        yield from all_widgets(child)


def check_tip():
    # beside the pointer and inside the window; gone after a click, and not back until the pointer has left
    frame = tk.Frame(root, width=100, height=50)
    tip = tips.Tip(frame, lambda x, y: 'left' if x < 50 else None)
    assert shown(tip, 10, 5) == 'left' and shown(tip, 60, 5) is None and shown(tip, 10, 5, state=tips.BUTTON_DOWN) is None
    tip.move(at(10, 5))
    assert tip.timer and not tip.label
    tip.show(root.winfo_rootx() + 5000, root.winfo_rooty() + 5000)
    root.update_idletasks()
    x, y = int(tip.label.place_info()['x']), int(tip.label.place_info()['y'])
    assert tip.label.master is root and x + tip.label.winfo_reqwidth() <= max(root.winfo_width(), tip.label.winfo_reqwidth())
    assert 0 <= y
    tip.hide()
    tip.move(at(12, 5))
    assert not tip.timer and not tip.label
    # by way of real events, whatever else the widget is bound to later
    frame.bind('<Motion>', lambda e: None)
    root.deiconify()  # not on the screen: the_app hides it
    frame.place(x=0, y=0)
    root.update()
    for event in ('<Leave>', '<Motion>'):
        frame.event_generate(event, x=12, y=5)
    root.withdraw()
    assert tip.timer
    frame.destroy()
    assert not tip.timer


def check_bars():
    # every text belongs to a button that is there, also a gray one
    bars = [w for w in all_widgets(root) if isinstance(w, widgets.ButtonBar)]
    for bar in bars:
        bar.placed = [(it, (40 * k, 0, 30, 20)) for k, it in enumerate(bar.items)]
        got = {str(it['key']): shown(bar.tip, 40 * k + 5, 5) for k, it in enumerate(bar.items)}
        assert {k: t for k, t in got.items() if t} == {k: t for k, t in bar.tips.items() if k in got}
    known = {k for bar in bars for k in bar.tips}
    assert {'add', 'edit', 'audition', 'send', 'read', 'base', 'hide', 'Open…'} <= known
    for bar in (ui.build_bar, ui.kit_bar, ui.map_bar, ui.browser.bar):
        assert set(bar.tips) <= {str(it['key']) for it in bar.items}
    lists = ui.library.BUTTONS.values()
    assert set(ui.library.TIPS) == {text for buttons in lists for text, _ in buttons}


def check_marks():
    # what the windows said all the time is under a ? now
    marks = [w.tip.what for w in all_widgets(root) if w.winfo_class() == 'Label' and w.cget('text') == '?' and hasattr(w, 'tip')]
    assert len(marks) == 6 and all(isinstance(m, str) and m for m in marks)
    for words in ('Space:', 'Right-click:', 'selected pad', 'Drag a kit onto a slot', 'Backups:', 'memory blocks'):
        assert sum(words in m for m in marks) == 1, words


def check_pads():
    ui.show_view(app.BUILD)
    root.update()
    ui.assign([wav('Tips', 'Kick 1.wav')], 0)
    cv = ui.pads[0]['cv']
    ui.reflow()
    ui.draw_pad(0)
    if not cv.find_all():  # a hidden window may have no size yet
        cv.winfo_width = lambda: 210
        ui.pads[0]['drawn'] = None
        ui.draw_pad(0)

    def over(tag):
        x0, y0, x1, y1 = cv.bbox(tag)
        return shown(cv.tip, (x0 + x1) // 2, (y0 + y1) // 2)
    for tag, text in (('b:play', 'Hear'), ('b:edit', 'Start, end'), ('dead:mono', 'One channel'), ('b:fit', 'one memory block'),
                      ('b:clear', 'Empty the pad')):
        assert text in over(tag), tag
    assert 'color' in shown(cv.tip, 8, 5) and shown(cv.tip, 100, 50) is None
    ui.clear(0)
    ui.pads[0]['drawn'] = None
    ui.draw_pad(0)
    assert 'Drop a sample' in shown(cv.tip, 100, 50)


def check_map():
    # the whole name of the kit in a slot, and what kind it is
    m = ui.slot_map
    ui.mem.state = device_state(500)
    m.canvas.winfo_width = lambda: 900
    m.show()
    spot = {}
    m.at = lambda x, y: spot['slot']
    for slot, words in ((0, 'A starter'), (20, 'no copy in Songs'), (127, 'auditioning')):
        spot['slot'] = slot
        assert m.tip_at(1, 1).startswith(f'{m.text(slot)}\n') and words in m.tip_at(1, 1)
    spot['slot'], m.kinds[40] = 40, 'free'
    assert m.tip_at(1, 1) == m.text(40)
    spot['slot'], m.older = 127, {127}
    assert 'newer version' in m.tip_at(1, 1)
    spot['slot'] = None
    assert m.tip_at(1, 1) is None
    del m.at, m.canvas.winfo_width
    ui.mem.state = None


def check_editor():
    ui.assign([wav('Tips', 'Kick 2.wav')], 0)
    editor = Editor(ui, 0)
    assert 'to zoom' in shown(editor.ruler.tip) and 'normal' in shown(editor.knobs[0].tip) and '0 dB' in shown(editor.norm.tip)
    editor.destroy()


check_tip()
check_bars()
check_marks()
check_pads()
check_map()
check_editor()
