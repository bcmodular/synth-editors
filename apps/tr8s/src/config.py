"""The app's name and version, and where it keeps its files. Other modules read the paths as config.NAME, so the
self-test can point them somewhere else."""
import os
import shutil
import sys

MAC = sys.platform == 'darwin'

APP = 'TR-8S Kit Loader'
OLD_APP = 'TR8orS-Kit-Loader'  # the app this one was made from; its settings are taken over once
VERSION = '0.1.0'
KITS_DIR = USUAL_KITS_DIR = os.path.join(os.path.expanduser('~'), 'Documents', APP)  # another: use_library
APP_DATA = (os.path.join(os.path.expanduser('~'), 'Library', 'Application Support') if MAC else
            os.environ.get('APPDATA', os.path.expanduser('~')))
SETTINGS = os.path.join(APP_DATA, APP, 'settings.json')
MEMORY = os.path.join(os.path.dirname(SETTINGS), 'tr8s_live.json')  # last live read of the TR-8S
LIBRARY = os.path.join(os.path.dirname(SETTINGS), 'library_index.jsonl')  # the sample folders as last read
UPLOADS = os.path.join(os.path.dirname(SETTINGS), 'tr8s_uploads.json')  # library files sent to the TR-8S
SENT = os.path.join(os.path.dirname(SETTINGS), 'sent_kits.json')  # which kits of the library were sent where
STORED = os.path.join(os.path.dirname(SETTINGS), 'tr8s_samples.json')  # which sounds are which samples on the TR-8S
PHONE = os.path.join(os.path.dirname(SETTINGS), 'phone.json')  # the iPhone that may sync, and the port it finds
SONGS_STATE = os.path.join(os.path.dirname(SETTINGS), 'songs.json')  # what the song slots held at the last check
FACTORY = os.path.join(os.path.dirname(SETTINGS), 'factory_set.json')  # the kits of the backup picked as factory set
# kit parameters for new kits, copied from the user's own TR-8S (none ship with the app)
KIT_PARAMS = os.path.join(os.path.dirname(SETTINGS), 'kit_params_from_tr8s.bin')
PROJ_EXT = '.tr8proj'
SONGS, SAMPLES = 'Songs', 'Kit samples'  # folders in the library
SONGS_DIR = os.path.join(KITS_DIR, SONGS)  # copies of the song kits on the TR-8S
KIT_SAMPLES = os.path.join(KITS_DIR, SAMPLES)  # samples of opened kits, as library files
# logo and icon: beside src, or unpacked by PyInstaller into sys._MEIPASS for the .exe
HOME = getattr(sys, '_MEIPASS', os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ASSETS = os.path.join(HOME, 'assets')


def use_library(folder):
    """Keep the library in this folder."""
    global KITS_DIR, SONGS_DIR, KIT_SAMPLES
    KITS_DIR, SONGS_DIR, KIT_SAMPLES = folder, os.path.join(folder, SONGS), os.path.join(folder, SAMPLES)


def library_there():
    """Is the library's folder there? One the user chose may be on a drive that is not connected: it must not be made anew
    then. The usual one is made when it is needed."""
    return KITS_DIR == USUAL_KITS_DIR or os.path.isdir(KITS_DIR)


def need_library():
    if not library_there():
        raise OSError(f'The library folder is not connected: {KITS_DIR}')


def sample_now(path):
    """Where a sample of an opened kit is, when the library has moved since its path was saved."""
    _, found, inside = (path or '').rpartition(f'{os.sep}{SAMPLES}{os.sep}')
    now = os.path.join(KIT_SAMPLES, inside)
    return now if found and not os.path.exists(path) and os.path.exists(now) else path


def take_over_settings():
    """The first start under this app's own name: copy the settings and library list kept under the old one."""
    new = os.path.dirname(SETTINGS)
    old = os.path.join(os.path.dirname(new), OLD_APP)
    if os.path.isdir(old) and not os.path.exists(new):
        shutil.copytree(old, new)
