"""Syncs with Kit Audition, the iPhone app (apps/tr8s-ios), over the home network: it gives out the kits and their samples, and takes
marks. Only files that are samples of the kits in the Build list can be read, and only the kits' tr8s-kit.json written.

Pairing: this app shows a code, which is typed on the phone once. Both make a key from it, and the code itself is never sent. Every
request and answer is signed with the key, and none counts twice, so nobody without it can read or change anything here. They are not
encrypted: who can listen in on the network can hear samples go by. No window code."""
import contextlib
import ctypes
import hashlib
import hmac
import json
import os
import queue
import secrets
import socket
import socketserver
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, urlsplit

import config
from kits import merge, phone_list, shuffled

SERVICE = '_tr8skits._tcp'  # what the phone looks for
PORT = 52808  # or another, if something else has it
LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # none that look like another
CODE = 12  # letters: 60 bits
ROUNDS = 200_000  # makes each guess at a code slow
GONE = 40  # s without a word from the phone: the app is not open there any more
MOST = 20_000_000  # bytes in a request


def new_code():
    return ''.join(secrets.choice(LETTERS) for _ in range(CODE))


def key_of(code):
    return hashlib.pbkdf2_hmac('sha256', code.encode(), b'Kit Audition', ROUNDS)


def sign(key, *parts):
    """Of texts and bytes; each part is hashed first, so that none can run into the next."""
    hashes = [hashlib.sha256(p.encode() if isinstance(p, str) else p).digest() for p in parts]
    return hmac.new(key, b''.join(hashes), hashlib.sha256).hexdigest()


class PhoneServer:
    HOST = ''  # the tests: only this computer

    def __init__(self):
        self.folders = None  # {kit's name on the phone: library.KitFolder}; None: not read yet
        self.key = self.offered = None  # of the paired phone; of the code that is shown now
        self.marked = queue.SimpleQueue()  # lists of kit folders whose marks the phone changed
        self.seen, self.listed = None, (None, None)  # when the phone last asked; the kits it got the list of, and that list's hash
        self.session, self.used, self.guard = secrets.token_hex(16), set(), threading.Lock()
        self.http = self.advert = None
        self.port = PORT
        with contextlib.suppress(OSError, ValueError, KeyError, TypeError), open(config.PHONE, encoding='utf-8') as f:
            kept = json.load(f)
            self.key, self.port = bytes.fromhex(kept['key']), int(kept['port'])

    def show(self, library):
        """These are the kits now."""
        folders = phone_list.folders(library)
        if self.key:
            for name, kit in folders.items():  # placed ahead: the phone would have to wait for it
                phone_list.entry(name, kit)
        self.folders = folders

    # ---- on and off ----

    def start(self):
        if self.http:
            return
        try:
            self.http = Server((self.HOST, self.port), Request)
        except OSError:
            self.http = Server((self.HOST, 0), Request)
        self.http.phone, self.port = self, self.http.server_port
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.advert = Advert(self.port)

    def stop(self):
        http, self.http = self.http, None
        if http:
            self.advert.stop()
            http.shutdown()
            http.server_close()

    # ---- pairing ----

    def offer(self):
        """A new code to type on the phone. The one paired now stays so until the new one has used it."""
        code = new_code()
        self.offered = key_of(code)
        self.start()
        return code

    def end_offer(self):
        self.offered = None
        if not self.key:
            self.stop()

    def is_here(self):
        """Is the app open on the phone? It asks every few seconds then."""
        return self.seen is not None and time.monotonic() - self.seen < GONE

    def forget(self):
        self.key = self.seen = None
        with contextlib.suppress(FileNotFoundError):
            os.remove(config.PHONE)
        self.end_offer()

    def _pair(self):
        self.key, self.offered = self.offered, None
        os.makedirs(os.path.dirname(config.PHONE), exist_ok=True)
        with open(os.open(config.PHONE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as f:
            json.dump(dict(key=self.key.hex(), port=self.port), f)

    def key_for(self, nonce, signature, *parts):
        """The key that this request is signed with; None: with none that counts, or it was here before."""
        fits = lambda key: hmac.compare_digest(sign(key, self.session, nonce, *parts).encode(), signature.encode())
        with self.guard:
            if nonce in self.used:
                return None
            key = next((key for key in (self.key, self.offered) if key and fits(key)), None)
            if key:
                self.used.add(nonce)
                self.seen = time.monotonic()
                if key == self.offered:
                    self._pair()
            return key

    # ---- what the phone asks ----

    def answer(self, what, body):
        """(status, content) for a request that is signed."""
        folders, url = self.folders, urlsplit(what)
        if url.path == '/here':  # is this the right Mac, and does it know this phone? And has the list changed?
            return 200, _json(dict(list=self.listed[1] if self.listed[0] is folders else None))
        if folders is None:
            return 503, b'the kit folders are still being read'
        if url.path == '/kits':
            content = _json(dict(kits=[phone_list.entry(name, kit) for name, kit in folders.items()]))
            self.listed = folders, hashlib.sha256(content).hexdigest()
            return 200, content
        if url.path == '/sample':
            return self._sample(folders, dict(parse_qsl(url.query)))
        if url.path == '/marks':
            return 200, _json(self._marks(folders, json.loads(body)['changed']))
        return 404, b'no such thing'

    @staticmethod
    def _sample(folders, wanted):
        kit = folders.get(wanted.get('kit'))
        path = kit and next((p for p in kit.files if shuffled.inside(kit.path, p) == wanted.get('name')), None)
        if not path:
            return 404, b'not in the kit'
        try:
            with open(path, 'rb') as f:
                return 200, f.read()
        except OSError as ex:
            return 404, str(ex).encode()

    def _marks(self, folders, changed):
        """Take the changes, {kit: {last, now}}, then tell the marks of all kits. missing: kits that are not here; failed: {kit: why}."""
        sent = {name: [merge.from_json(change[k]) for k in ('last', 'now')] for name, change in changed.items()}
        failed = self._take({name: (folders[name].path, *both) for name, both in sent.items() if name in folders})
        marks = {name: merge.to_json(merge.read(kit.path)) for name, kit in folders.items()}
        return dict(marks={name: m for name, m in marks.items() if m}, missing=sorted(sent.keys() - folders.keys()), failed=failed)

    def _take(self, changed):
        """Put {kit: (folder, last, now)} in the kits' files. Returns {kit: why} for those that could not be written."""
        failed, new = {}, []
        for name, (folder, last, now) in changed.items():
            try:
                if merge.take(folder, last, now):
                    new.append(folder)
            except (OSError, ValueError) as ex:
                failed[name] = str(ex)
        if new:
            self.marked.put(new)
        return failed


def _json(content):
    return json.dumps(content, ensure_ascii=False, separators=(',', ':')).encode()


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        """Without HTTPServer's own part: it looks up this Mac's name, which held up the window for a minute on some networks."""
        socketserver.TCPServer.server_bind(self)
        self.server_port = self.server_address[1]

    def handle_error(self, request, client_address):
        pass  # the phone went away in the middle


class Request(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'  # one connection for many samples
    timeout = 60
    disable_nagle_algorithm = True

    def do_GET(self):
        phone, size = self.server.phone, int(self.headers.get('Content-Length', 0))
        if not 0 <= size <= MOST:
            self.close_connection = True
            return self.reply(413, b'')
        body = self.rfile.read(size)
        if self.path == '/hello':
            return self.reply(200, _json(dict(session=phone.session)))
        nonce = self.headers.get('X-Nonce', '')
        if self.headers.get('X-Session') != phone.session:
            return self.reply(409, b'')  # this app was started again: the phone says hello again
        key = phone.key_for(nonce, self.headers.get('X-Signature', ''), self.command, self.path, body)
        if not key:
            return self.reply(403, b'')
        try:
            status, content = phone.answer(self.path, body)
        except (ValueError, KeyError, TypeError, AttributeError):
            status, content = 400, b'not understood'
        self.reply(status, content, sign(key, nonce, str(status), content))

    do_POST = do_GET

    def reply(self, status, content, signature=''):
        self.send_response(status)
        self.send_header('Content-Length', str(len(content)))
        self.send_header('X-Signature', signature)
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, *args):
        pass


class Advert:
    """Tells the network that this Mac is here (Bonjour), with its name and port. macOS ends it with this app, however that ends."""

    def __init__(self, port):
        self.dns = self.ref = None
        with contextlib.suppress(OSError, AttributeError):  # not a Mac: the phone finds it only where it was before
            dns, ref = ctypes.CDLL('/usr/lib/libSystem.B.dylib'), ctypes.c_void_p()
            told = b''.join(bytes([len(t)]) + t for t in [f'host={host_name()}'.encode(), f'port={port}'.encode()])
            failed = dns.DNSServiceRegister(ctypes.byref(ref), 0, 0, None, SERVICE.encode(), None, None, ctypes.c_uint16(socket.htons(port)),
                                            ctypes.c_uint16(len(told)), told, None, None)
            if not failed:
                self.dns, self.ref = dns, ref

    def stop(self):
        if self.ref:
            self.dns.DNSServiceRefDeallocate(self.ref)
            self.ref = None


def host_name():
    """This Mac's name on the home network: 'Studio-Mac.local'."""
    said = subprocess.run(['/usr/sbin/scutil', '--get', 'LocalHostName'], capture_output=True, text=True)
    return (said.stdout.strip() or socket.gethostname().split('.')[0]) + '.local'
