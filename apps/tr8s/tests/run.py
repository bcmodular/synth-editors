"""Runs the tests, without a TR-8S: python tests/run.py [name...] [exported-kit.t8k]
Each test_*.py runs in a process of its own, a few at a time, with the app's windows hidden. Names pick the tests to run.
Without a kit file they use a made-up one: that checks the code, but not that real TR-8S exports are read correctly."""
import glob
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

TESTS = os.path.dirname(os.path.abspath(__file__))
AT_ONCE = min(6, max(1, (os.cpu_count() or 2) // 2))  # the notes of patterns are timed: not with a busy computer
LIMIT = 120  # s for one test


def run(path, kit):
    """(did it pass, what it printed, how long it took in s)"""
    start = time.monotonic()
    try:
        done = subprocess.run([sys.executable, '-B', path, *kit], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              text=True, encoding='utf-8', timeout=LIMIT, env={**os.environ, 'PYTHONIOENCODING': 'utf-8'})
        # an error in a click or a timer does not end the process: Tk only prints it
        passed, said = done.returncode == 0 and 'Traceback' not in done.stdout, done.stdout
    except subprocess.TimeoutExpired as ex:
        passed, said = False, f'{ex.stdout or ""}\nnot done after {LIMIT} s'
    return passed, said, time.monotonic() - start


def picked(names):
    """The test files with one of these words in their name; all of them without words."""
    found = sorted(glob.glob(os.path.join(TESTS, 'test_*.py')), key=lambda path: not re.search('usb|audition', path))  # the slow ones first
    return [path for path in found if not names or any(name in os.path.basename(path) for name in names)]


def main(args):
    kit = [os.path.abspath(a) for a in args if a.lower().endswith('.t8k')]
    tests = picked([a for a in args if not a.lower().endswith('.t8k')])
    failed = 0
    with ThreadPoolExecutor(AT_ONCE) as pool:
        for path, (passed, said, took) in zip(tests, pool.map(lambda path: run(path, kit), tests)):
            print(f'{"ok    " if passed else "FAILED"}  {os.path.basename(path)[5:-3]}  ({took:.1f} s)')
            if not passed:
                print(said)
            failed += not passed
    print(f'{failed} of {len(tests)} failed' if failed or not tests else 'OK')
    return bool(failed or not tests)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
