"""Putting the TR-8S on one of its own kits from the map of kit slots, with a program change (part of App). Nothing on it is
changed or saved."""
from actions.audition import on_slot
from tr8s import songs


def switch(dev, slot):
    """Put the TR-8S (tr8s_usb.TR8S) on this kit slot. Returns what to say about it."""
    midi, place = dev.read_midi(), songs.place(slot)
    if midi['programs'] is False:
        return 'On the TR-8S, set UTILITY > MIDI > Rx Prog Chg to ON, then try again.'
    port = dev.play_port()
    try:
        port.send_message([0xC0 | midi['kit_channel'], slot])
        if on_slot(dev, slot):
            return f'The TR-8S is on kit {place}.'
        return (f'The TR-8S did not change to {place}. Check UTILITY > MIDI > Rx Prog Chg (ON) and Kit Ch '
                f'({midi["kit_channel"] + 1}) there.')
    finally:
        port.close_port()


class Switching:
    def go_to_slot(self):
        """Put the TR-8S on the kit slot that is selected in the map."""
        slot = self.slot_map.selected
        if slot is None or self.busy:
            return
        if self.audition and self.plays_itself():
            return self.say('Stop the TR-8S first: kit slot 128 has to get its own kit back.')
        self.end_audition()  # it would go back to the kit it was on
        self.stop_songs()
        self.say(f'Changing to {songs.place(slot)}…')
        self.root.update_idletasks()
        try:
            from tr8s import tr8s_usb  # imported here so the app still starts without the MIDI library
            dev = tr8s_usb.TR8S()
            try:
                self.say(switch(dev, slot))
            finally:
                dev.close()
        except Exception as ex:  # no TR-8S, or the cable was pulled out
            self.say(f'The TR-8S cannot be used: {ex}')
