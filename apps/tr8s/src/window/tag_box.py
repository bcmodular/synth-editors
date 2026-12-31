"""The tags of the kits selected in the list, above the samples: × takes one off, + Tag gives another."""
import tkinter as tk
from collections import Counter

from window.look import BG, DIM, F, px
from window.widgets import ButtonBar


class TagBox(tk.Frame):
    def __init__(self, parent, app):
        super().__init__(parent, bg=BG)
        self.app = app
        head = tk.Frame(self, bg=BG)
        head.pack(fill='x', pady=(0, 4))
        tk.Label(head, text='TAGS', bg=BG, fg=DIM, font=F['small_bold']).pack(side='left')
        self.whose = tk.Label(head, bg=BG, fg=DIM, font=F['small'], anchor='w')
        self.whose.pack(side='left', padx=6)
        self.bar = ButtonBar(self, BG, font='small')
        self.bar.pack(fill='x')

    def show(self, kits):
        """A tag that only some of several kits have says how many."""
        self.whose['text'] = 'no kit selected' if not kits else kits[0].name if len(kits) == 1 else f'{len(kits)} kits'
        counts = Counter(t for k in kits for t in k.marks.tags)
        self.bar.clear()
        for tag in sorted(counts, key=str.lower):
            some = '' if counts[tag] == len(kits) else f' ({counts[tag]} of {len(kits)})'
            self.bar.add(f'{tag}{some}  ×', lambda tag=tag: self.app.browser.untag(tag), key=f'tag {tag}')
        self.bar.explain(**{f'tag {tag}': f'Take the tag {tag} off.' for tag in counts})
        self.bar.add('+ Tag', self.menu, key='add')
        self.bar.explain(add='Give the selected kits a tag, such as Clean or Acoustic.')
        self.bar.enable('add', bool(kits))

    def menu(self):
        """The tags that other kits have, and a new one."""
        browser = self.app.browser
        kits, menu = browser.selected(), tk.Menu(self, tearoff=0, font=F['base'])
        others = [t for t in browser.all_tags() if not all(t in k.marks.tags for k in kits)]
        for tag in others:
            menu.add_command(label=tag, command=lambda tag=tag: browser.tag(tag))
        if others:
            menu.add_separator()
        menu.add_command(label='New tag…', command=browser.new_tag)
        menu.tk_popup(self.winfo_pointerx(), self.winfo_pointery())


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
