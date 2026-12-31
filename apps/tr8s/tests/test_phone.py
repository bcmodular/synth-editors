"""Syncing with the iPhone app: the list of kits, who may ask, and marks made on both sides."""
import hashlib
import http.client
import json
import os
import urllib.parse

from bench import tmp  # first: it sets the paths
from the_app import root, ui
from drum_folders import b, dirt, hard_kit
import config
from kits import kit_marks, library as lib, merge, phone_list, phone_server
from kits.kit_marks import Marks
from kits.merge import Kept

phone_server.PhoneServer.HOST = '127.0.0.1'
phone_server.Advert = lambda port: type('Advert', (), dict(stop=lambda self: None))()  # nothing on the network
DIRT, HARD = 'Box From Mars/WAV/Kits/01. Dirt Kit', 'Box From Mars/WAV/Kits/02. Hard Kit'
phone = ui.phone


def no_lookup(*args):
    raise AssertionError('looking up a name on the network can take a minute, with the window waiting')


phone_server.socket.getfqdn = no_lookup


class Client:
    """The phone's side of it."""

    def __init__(self, code):
        self.key, self.count, self.session = phone_server.key_of(code), 0, json.loads(self.send('GET', '/hello')[1])['session']

    def send(self, method, what, body=b'', headers=None):
        line = http.client.HTTPConnection('127.0.0.1', phone.port, timeout=10)
        line.request(method, what, body, headers or {})
        answer = line.getresponse()
        return answer.status, answer.read(), answer.getheader('X-Signature')

    def ask(self, what, body=None, nonce=None):
        self.count += 1
        nonce, method, sent = nonce or f'{id(self)}-{self.count}', 'GET' if body is None else 'POST', json.dumps(body).encode() if body else b''
        status, content, signature = self.send(method, what, sent, {
            'X-Session': self.session, 'X-Nonce': nonce, 'X-Signature': phone_server.sign(self.key, self.session, nonce, method, what, sent)})
        if status != 403:
            assert signature == phone_server.sign(self.key, nonce, str(status), content)
        return status, content


def sync(client, **changed):
    names = dict(dirt=DIRT, hard=HARD)
    status, content = client.ask('/marks', dict(changed={names.get(k, k): dict(last=v[0], now=v[1]) for k, v in changed.items()}))
    assert status == 200, content
    return json.loads(content)


def check_pairing():
    # nothing is open until a code is shown; the first phone that knows the code is the one, also after a restart
    assert not phone.http and not os.path.exists(config.PHONE)
    ui.phone_window()
    code = ''.join(w['text'] for w in ui.pairing.winfo_children() if w.winfo_class() == 'Label' and '  ' in w['text']).replace(' ', '')
    assert len(code) == phone_server.CODE
    assert Client('A' * 12).ask('/kits')[0] == 403 and ui.pairing
    client = Client(code)
    assert not phone.is_here() and client.ask('/here')[0] == 200 and phone.is_here()
    ui.follow_phone()
    assert not ui.pairing and phone_server.PhoneServer().key == client.key
    assert os.stat(config.PHONE).st_mode & 0o77 == 0
    return client


def check_only_the_phone(client):
    # a request without the key, changed on the way, or sent a second time is refused
    assert client.send('GET', '/kits')[0] == 409
    assert client.ask('/here', nonce='once')[0] == 200 and client.ask('/here', nonce='once')[0] == 403
    signed = {'X-Session': client.session, 'X-Nonce': 'n', 'X-Signature': phone_server.sign(client.key, client.session, 'n', 'GET', '/here', b'')}
    assert client.send('GET', '/kits', headers=signed)[0] == 403
    # a window with a new code, closed again: the phone stays paired
    ui.phone_window()
    ui.pairing.destroy()
    assert client.ask('/here')[0] == 200


def check_list(client):
    known = lambda: json.loads(client.ask('/here')[1])['list']
    assert known() is None
    listed = client.ask('/kits')[1]
    assert known() == hashlib.sha256(listed).hexdigest()  # the phone gets the list again only when it is another
    phone.show(b.lib)
    assert known() is None
    kits = json.loads(listed)['kits']
    assert [k['folder'] for k in kits] == [DIRT, HARD]
    assert kits[0]['pads'] == dict(BD='BD A.wav', SD='SD A.wav', LT='Tom Lo A.wav', MT='Tom Mid A.wav', HT='Tom Hi A.wav', RS='Rim A.wav',
                                   HC='Clap A.wav', CH='CH A.wav', OH='OH A.wav', CC='Crash A.wav', RC='Ride A.wav')
    assert kits[0]['spares']['BD'] == ['BD B.wav'] and kits[0]['spares']['RS'] == ['Cowbell A.wav']
    # what the list offers is what Shuffle does here
    ui.load_kit(dirt)
    for i, pad in enumerate(phone_list.t8k.SLOTS):
        assert {os.path.basename(p) for p in ui.near(i)} <= set(kits[0]['spares'].get(pad, [])), pad
    # two folders with a kit of the same name
    other = dirt._replace(root=os.path.join(tmp, 'Other'), path=os.path.join(tmp, 'Other', DIRT))
    assert list(phone_list.folders(lib.Library(kits=[dirt, other]))) == [DIRT, f'Other/{DIRT}']


def check_samples(client):
    ask = lambda kit, name: client.ask('/sample?' + urllib.parse.urlencode(dict(kit=kit, name=name)))
    with open(dirt.files[0], 'rb') as f:
        assert ask(DIRT, os.path.basename(dirt.files[0])) == (200, f.read())
    kit_marks.write(dirt.path, Marks(reviewed=True))
    for kit, name in ((DIRT, kit_marks.FILE), (DIRT, '../02. Hard Kit/BD 1.wav'), ('..', 'x'), (DIRT, dirt.files[0])):  # only samples of the kit
        assert ask(kit, name)[0] == 404
    kit_marks.write(dirt.path, Marks())


def check_merge():
    m = lambda *tags, pads=None, **on: Kept(Marks(tags, **on), pads or {})
    for last, phone_has, here, both in (
            (m(), m('A', reviewed=True), m('B', favourite=True), m('B', 'A', reviewed=True, favourite=True)),
            (m('A', 'B'), m('A'), m('A', 'B', 'C'), m('A', 'C')),  # taken off on the phone
            (m('A', 'B'), m('A', 'B'), m('B'), m('B')),  # taken off here
            (m(), m(hidden=True), m(favourite=True), m(hidden=True)),  # not both: the phone's
            (m(favourite=True), m(favourite=True), m(hidden=True), m(hidden=True)),
            (m(pads=dict(BD='1', SD='1')), m(pads=dict(BD='2')), m(pads=dict(BD='3', SD='1', CH='4')), m(pads=dict(BD='2', CH='4')))):
        assert merge.merge(last, phone_has, here) == both, both
        assert merge.merge(last, phone_has, both) == both  # the answer got lost, so the phone sends it again


def check_marks(client):
    # what is not of the apps stays in the file; the list here shows it
    with open(os.path.join(dirt.path, kit_marks.FILE), 'w', encoding='utf-8') as f:
        json.dump(dict(tags=['Here'], later=1), f)
    b.rescan()
    said = sync(client, dirt=({}, dict(tags=['Phone'], reviewed=True, pads=dict(BD='BD B.wav'))), gone=({}, dict(hidden=True)))
    assert said == dict(marks={DIRT: dict(tags=['Here', 'Phone'], reviewed=True, pads=dict(BD='BD B.wav'))}, missing=['gone'], failed={})
    with open(os.path.join(dirt.path, kit_marks.FILE), encoding='utf-8') as f:
        assert json.load(f)['later'] == 1
    ui.follow_phone()
    assert b.lib.kits[0].marks == Marks(('Here', 'Phone'), reviewed=True)
    assert '✓' in b.tree.item(b.KIT + dirt.path, 'text')
    # a mark made here, on top of what the phone just did
    kit_marks.write(dirt.path, Marks(('Here',), reviewed=True))
    b.tree.selection_set(b.KIT + dirt.path)
    b.toggle_favourite()
    assert sync(client)['marks'][DIRT]['tags'] == ['Here'] and kit_marks.read(dirt.path).favourite
    # a damaged file is left alone, and the phone hears why
    with open(os.path.join(hard_kit.path, kit_marks.FILE), 'w', encoding='utf-8') as f:
        f.write('{ half')
    assert HARD in sync(client, hard=({}, dict(hidden=True)))['failed']
    with open(os.path.join(hard_kit.path, kit_marks.FILE), encoding='utf-8') as f:
        assert f.read() == '{ half'
    assert client.ask('/marks', dict(changed=[1]))[0] == 400


def check_forget(client):
    ui.phone_window()
    ui.forget_phone()
    assert not phone.http and not ui.pairing and not os.path.exists(config.PHONE)
    assert phone_server.PhoneServer().key is None


client = check_pairing()
check_only_the_phone(client)
check_list(client)
check_samples(client)
check_merge()
check_marks(client)
check_forget(client)
