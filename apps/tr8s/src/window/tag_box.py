"""The tags of the kits selected in the list, above the samples: × takes one off, + Tag gives another."""
import tkinter as tk
from collections import Counter
from tkinter import ttk

from window.look import BG, DIM, F, px
from window.widgets import ButtonBar


class TagBox(tk.Frame):
    def __init__(self, parent, app):
        super().__init__(parent, bg=BG)
        self.app, self.kits = app, []
        head = tk.Frame(self, bg=BG)
        head.pack(fill='x', pady=(0, 4))
        tk.Label(head, text='TAGS', bg=BG, fg=DIM, font=F['small_bold']).pack(side='left')
        self.whose = tk.Label(head, bg=BG, fg=DIM, font=F['small'], anchor='w')
        self.whose.pack(side='left', padx=6)
        self.bar = ButtonBar(self, BG, font='small')
        self.bar.pack(fill='x')
        self.adder = tk.Frame(self, bg=BG)  # what + Tag opens
        self.text = tk.StringVar()
        self.entry = ttk.Entry(self.adder, font=F['base'], textvariable=self.text)
        self.entry.pack(fill='x', pady=4)
        self.others = ButtonBar(self.adder, BG, font='small')
        self.others.pack(fill='x')
        self.text.trace_add('write', lambda *_: self.show_others() if self.is_open() else None)
        self.entry.bind('<Return>', lambda e: self.add())
        self.entry.bind('<Escape>', lambda e: self.leave())
        self.entry.bind('<FocusOut>', lambda e: self.close())

    def show(self, kits):
        """A tag that only some of several kits have says how many."""
        self.kits = kits
        self.whose['text'] = 'no kit selected' if not kits else kits[0].name if len(kits) == 1 else f'{len(kits)} kits'
        counts = Counter(t for k in kits for t in k.marks.tags)
        colors = self.app.browser.tag_colors() if counts else {}
        self.bar.clear()
        self.bar.lit = {f'tag {tag}' for tag in counts if counts[tag] == len(kits)}
        self.bar.colors = {f'tag {tag}': colors[tag] for tag in counts}
        for tag in sorted(counts, key=str.lower):
            some = '' if counts[tag] == len(kits) else f' ({counts[tag]} of {len(kits)})'
            self.bar.add(f'{tag}{some}  ×', lambda tag=tag: self.app.browser.untag(tag), key=f'tag {tag}')
        self.bar.explain(**{f'tag {tag}': f'Take the tag {tag} off.' for tag in counts})
        self.bar.add('+ Tag', self.toggle, key='add')
        self.bar.explain(add='Give the selected kits a tag (T), such as Clean or Acoustic.')
        self.bar.enable('add', bool(kits))
        if self.is_open():
            self.show_others()

    # ---- giving a tag: type it, or click one that other kits have ----

    def is_open(self):
        return bool(self.adder.winfo_manager())

    def toggle(self):
        self.close() if self.is_open() else self.open()

    def open(self):
        if self.kits:
            self.adder.pack(fill='x')
            self.show_others()
            self.entry.focus_set()

    def close(self):
        self.adder.pack_forget()
        self.text.set('')

    def leave(self):
        """Back to the list, for the next kit."""
        self.close()
        self.app.browser.tree.focus_set()

    def add(self):
        """Enter: the tag that was typed. The field stays, for one more; Enter in the empty one ends it."""
        text = self.text.get()
        if not text.strip():
            return self.leave()
        self.text.set('')
        self.app.browser.new_tag(text)

    def show_others(self):
        """The tags of other kits with what was typed in them."""
        typed, browser = ' '.join(self.text.get().lower().split()), self.app.browser
        self.others.clear()
        self.others.colors = browser.tag_colors()
        for tag in browser.all_tags():
            if typed in tag.lower() and not all(tag in k.marks.tags for k in self.kits):
                self.others.add(tag, lambda tag=tag: self.pick(tag), key=tag)
        self.others.lay()

    def pick(self, tag):
        self.text.set('')
        self.app.browser.tag(tag)


class Cover(tk.Label):
    """Lies over a part of the window that has nothing to say about several kits, and keeps clicks and drops from it."""

    def __init__(self, over):
        super().__init__(over, bg=BG, fg=DIM, font=F['base'], justify='center', padx=px(20))

    def show(self, on, text=''):
        self.config(text=text)
        if on:
            self.place(x=0, y=0, relwidth=1, relheight=1)
            self.lift()
        else:
            self.place_forget()
