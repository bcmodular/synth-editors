"""The app's name and version, and where it keeps its files. Other modules read the paths as config.NAME, so the
self-test can point them somewhere else."""
import os
import shutil
import sys

MAC = sys.platform == 'darwin'

APP = 'TR-8S Kit Loader'
OLD_APP = 'TR8orS-Kit-Loader'  # the app this one was made from; its settings are taken over once
VERSION = '0.1.0'
KITS_DIR = os.path.join(os.path.expanduser('~'), 'Documents', APP)
APP_DATA = (os.path.join(os.path.expanduser('~'), 'Library', 'Application Support') if MAC else
            os.environ.get('APPDATA', os.path.expanduser('~')))
SETTINGS = os.path.join(APP_DATA, APP, 'settings.json')
MEMORY = os.path.join(os.path.dirname(SETTINGS), 'tr8s_live.json')  # last live read of the TR-8S
LIBRARY = os.path.join(os.path.dirname(SETTINGS), 'library_index.jsonl')  # the sample folders as last read
UPLOADS = os.path.join(os.path.dirname(SETTINGS), 'tr8s_uploads.json')  # library files sent to the TR-8S
SENT = os.path.join(os.path.dirname(SETTINGS), 'sent_kits.json')  # which kits of the library were sent where
SONGS_STATE = os.path.join(os.path.dirname(SETTINGS), 'songs.json')  # what the song slots held at the last check
FACTORY = os.path.join(os.path.dirname(SETTINGS), 'factory_set.json')  # the kits of the backup picked as factory set
# kit parameters for brand-new kit files, copied from the user's own TR-8S (none ship with the app)
KIT_PARAMS = os.path.join(os.path.dirname(SETTINGS), 'kit_params_from_tr8s.bin')
NEED_KIT_PARAMS = ('A kit file needs a starting kit (effects, tune, decay…). Connect your TR-8S by USB and '
                   'press Read TR-8S once (the app copies the settings of a kit from it), or open a .t8k '
                   'exported from your TR-8S.')
PROJ_EXT = '.tr8proj'
SONGS_DIR = os.path.join(KITS_DIR, 'Songs')  # copies of the song kits on the TR-8S
KIT_SAMPLES = os.path.join(KITS_DIR, 'Kit samples')  # samples of opened kits, as library files
# logo and icon: beside src, or unpacked by PyInstaller into sys._MEIPASS for the .exe
HOME = getattr(sys, '_MEIPASS', os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ASSETS = os.path.join(HOME, 'assets')


def take_over_settings():
    """The first start under this app's own name: copy the settings and library list kept under the old one."""
    new = os.path.dirname(SETTINGS)
    old = os.path.join(os.path.dirname(new), OLD_APP)
    if os.path.isdir(old) and not os.path.exists(new):
        shutil.copytree(old, new)
