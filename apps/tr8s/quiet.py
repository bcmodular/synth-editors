"""Runs the tests' windows in the background on a Mac: never shown, not in the Dock, and never taking the focus.
Call hide() before the first Tk window. E2E_SHOW=1 shows them, as in the other apps' tests."""
import ctypes
import ctypes.util
import os

from config import MAC

# what makes this a normal app with a Dock icon, and what brings it or a window to the front: these do nothing here
TO_FRONT = dict(NSApplication=['activateIgnoringOtherApps:', 'activate', 'setActivationPolicy:'],
                NSWindow=['makeKeyAndOrderFront:', 'orderFront:', 'orderFrontRegardless', 'makeKeyWindow'])
kept = []  # the functions macOS calls now: they must not be cleaned up


def hide():
    if not MAC or os.environ.get('E2E_SHOW'):
        return
    ctypes.CDLL(ctypes.util.find_library('AppKit'))
    objc = ctypes.CDLL(ctypes.util.find_library('objc'))
    for f in (objc.objc_getClass, objc.sel_registerName):
        f.restype, f.argtypes = ctypes.c_void_p, [ctypes.c_char_p]
    objc.class_getInstanceMethod.restype = ctypes.c_void_p
    objc.class_getInstanceMethod.argtypes = [ctypes.c_void_p] * 2
    objc.method_setImplementation.argtypes = [ctypes.c_void_p] * 2
    for name, methods in TO_FRONT.items():
        for method in methods:
            replace(objc, objc.objc_getClass(name.encode()), objc.sel_registerName(method.encode()))


def replace(objc, cls, method):
    """Make a method do nothing."""
    found = objc.class_getInstanceMethod(cls, method)
    if found:
        kept.append(ctypes.CFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)(lambda *a: True))
        objc.method_setImplementation(found, ctypes.cast(kept[-1], ctypes.c_void_p))


def press(widget, *keys):
    """Type these keys in a widget. That takes a window that is not withdrawn; hide() keeps it off the screen."""
    root = widget.nametowidget('.')
    root.deiconify()
    root.update()
    widget.focus_force()
    root.update()
    assert root.focus_get() is widget
    for key in keys:
        widget.event_generate(key)
    root.update()
    root.withdraw()
