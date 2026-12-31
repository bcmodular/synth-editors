"""The TR-8S Kit Loader's own phone server, without its window, on a folder of kits: for the Swift tests, and to try the app in the
simulator (README). Prints {"port", "code"}; then each line on stdin is answered with one: scan (read the folder again), code (show a new
one) and restart.

    apps/tr8s/.venv/bin/python -B apps/tr8s-ios/tools/pretend_mac.py <kit folder> [--advertise]

It answers to this computer only. With --advertise the simulator finds it as a phone finds a real Mac."""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tr8s', 'src'))
import config  # noqa: E402
from kits import library, phone_server  # noqa: E402

config.PHONE = os.path.join(tempfile.mkdtemp(), 'phone.json')  # never the user's
phone_server.PhoneServer.HOST = '127.0.0.1'
phone_server.PORT = 0
phone_server.host_name = lambda: 'localhost'
if '--advertise' not in sys.argv:
    phone_server.Advert = lambda port: type('Advert', (), dict(stop=lambda self: None))()


def scan():
    index = library.Index(config.PHONE + '.index')
    index.update([sys.argv[1]], lambda n: None, lambda: False)
    server.show(index.library([sys.argv[1]]))


def restart():
    global server
    server.stop()
    server = phone_server.PhoneServer()
    scan()
    server.start()


def code():
    return server.offer()


server = phone_server.PhoneServer()
scan()
shown = code()
print(json.dumps(dict(port=server.port, code=shown)), flush=True)
for line in sys.stdin:
    print(globals()[line.strip()]() or 'done', flush=True)
