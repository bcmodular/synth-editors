"""The iPhone app (Kit Audition): pairing it, and showing the marks it makes."""
import tkinter as tk

from config import MAC
from kits.phone_server import PhoneServer
from window.look import ACCENT, BG, DIM, F, TEXT, px
from window.widgets import button, place

LOOK = 500  # ms between looks for what the phone did


class Phone:
    def start_phone(self):
        """Only once a phone is paired: until then this app opens nothing to the network."""
        self.phone, self.pairing = PhoneServer(), None
        self.phone_shown = False  # does the button say that a phone is there?
        if self.phone.key:
            self.phone.start()

    def follow_phone(self):
        while not self.phone.marked.empty():
            self.browser.marked_on_phone(self.phone.marked.get())
        if self.pairing and not self.phone.offered:
            self.pairing.destroy()  # the phone has used the code
        if self.phone.is_here() != self.phone_shown:
            self.phone_shown = not self.phone_shown
            self.bar.say('phone', 'iPhone connected' if self.phone_shown else 'iPhone…')
            self.bar.light('phone', self.phone_shown)
        self.root.after(LOOK, self.follow_phone)

    def phone_window(self):
        """The code to pair a phone with."""
        if self.pairing:
            return self.pairing.lift()
        top = self.pairing = tk.Toplevel(self.root, bg=BG, padx=px(18), pady=px(14))
        top.title('Kit Audition on an iPhone')
        top.transient(self.root)
        say = lambda text, color=TEXT, font='base': tk.Label(top, text=text, bg=BG, fg=color, font=F[font], justify='left', anchor='w')
        code = self.phone.offer()
        say(f'On the iPhone, on the same Wi-Fi as this {"Mac" if MAC else "computer"}, choose\n'
            'Connect to the Mac in Kit Audition, and type this code:').pack(fill='x')
        say('  '.join(code[i:i + 4] for i in range(0, len(code), 4)), ACCENT, 'title_bold').pack(pady=px(12))
        say('An iPhone is paired. A new one takes its place.' if self.phone.key else 'This window closes when they are connected.',
            DIM).pack(fill='x')
        row = tk.Frame(top, bg=BG)
        row.pack(anchor='e', pady=(px(12), 0))
        if self.phone.key:
            button(row, 'Forget the iPhone', self.forget_phone).pack(side='left', padx=px(6))
        button(row, 'Close', top.destroy).pack(side='left')
        top.bind('<Escape>', lambda e: top.destroy())
        top.bind('<Destroy>', lambda e: e.widget is top and self.end_pairing())
        place(top, self.root)

    def end_pairing(self):
        self.pairing = None
        self.phone.end_offer()

    def forget_phone(self):
        self.phone.forget()
        self.pairing.destroy()
