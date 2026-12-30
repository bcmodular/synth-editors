"""What goes wrong while a kit is sent to a simulated TR-8S, over its real messages."""
from the_app import said, ui  # first: it sets the paths
from simulated import SimulatedTr8s
from usb_kits import SLOT, changes, fill_pads, send


def check_faults():
    # what goes wrong is said, with the panel free again; the kit slot changes only if the kit itself was sent
    for fault, why, *slots in (('no lock', 'refused to lock its panel'), ('full', 'does not fit'),
                               ('no slots', 'Not enough free sample memory or slots'),
                               ('refuse sample', 'refused the sample transfer'), ('reject', 'rejected the sample transfer'),
                               ('wrong tone', 'US 1 does not match'), ('refuse kit', 'refused the kit transfer'),
                               ('wrong kit', 'Kit slot 61 does not match', SLOT)):
        dev = SimulatedTr8s()
        dev.fault = fault
        with changes(dev, *slots):
            assert why in send(ui.on_pads()), (fault, said)


fill_pads()
check_faults()
