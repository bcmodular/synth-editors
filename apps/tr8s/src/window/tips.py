"""Help that is only there when it is asked for: a text beside the pointer when it rests on something, and the ? marks."""
import tkinter as tk

from window.look import DIM, F, FIELD, HOVER, RAISED, TEXT, px

REST, SOON = 700, 150  # ms the pointer rests before its text shows: on a control, on a ? mark
BUTTON_DOWN = 0x100  # an event's state while the mouse button is held


class Tip:
    """A widget's text beside the pointer. what: the text, or a function of the place in the widget (x, y) that gives the
    text for what is there, or None. The text is drawn inside the window, so it cannot take the focus or land on another
    screen."""

    def __init__(self, widget, what, delay=REST):
        self.widget, self.what, self.delay = widget, what, delay
        self.text = self.timer = self.label = None  # text: for what the pointer is on now, shown or not
        tag = f'Tip{widget}'  # events reach the tip beside the widget's own bindings, whichever are made later
        widget.bindtags((tag, *widget.bindtags()))
        for event, act in (('<Enter>', self.move), ('<Motion>', self.move), ('<Leave>', lambda e: self.forget()),
                           ('<Button>', lambda e: self.hide()), ('<MouseWheel>', lambda e: self.hide()),
                           ('<Destroy>', lambda e: self.hide())):
            widget.bind_class(tag, event, act)

    def move(self, e):
        text = self.what(e.x, e.y) if callable(self.what) else self.what
        if text == self.text or e.state & BUTTON_DOWN:
            return
        self.forget()
        self.text = text
        if text:
            self.timer = self.widget.after(self.delay, lambda: self.show(e.x_root, e.y_root))

    def show(self, x_root, y_root):
        """Under the pointer, or above it where there is no room."""
        self.hide()
        top = self.widget.winfo_toplevel()
        label = self.label = tk.Label(top, text=self.text, bg=FIELD, fg=TEXT, font=F['base'], justify='left', padx=px(8),
                                      pady=px(6), wraplength=px(340), highlightthickness=1, highlightbackground=HOVER)
        x, y, w, h = x_root - top.winfo_rootx(), y_root - top.winfo_rooty(), label.winfo_reqwidth(), label.winfo_reqheight()
        under = y + px(20)
        label.place(x=max(0, min(x + px(10), top.winfo_width() - w)),
                    y=under if under + h <= top.winfo_height() else max(0, y - px(8) - h))
        label.lift()

    def hide(self):
        """Not again until the pointer is on something else."""
        if self.timer:
            self.widget.after_cancel(self.timer)
        if self.label:
            self.label.destroy()
        self.timer = self.label = None

    def forget(self):
        self.hide()
        self.text = None


def mark(parent, text):
    """A ? that shows this text while the pointer is on it."""
    label = tk.Label(parent, text='?', bg=RAISED, fg=DIM, font=F['small_bold'], padx=px(5), cursor='question_arrow')
    label.tip = Tip(label, text, SOON)
    return label
