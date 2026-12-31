"""Builds the Mac app: .venv/bin/python mac/package.py <folder>  (scripts/package-local.mjs runs it)

The bundle holds this folder's Python code and a copy of the Python and libraries it runs on here, so it needs nothing
else installed and nothing is downloaded. It is for this kind of Mac only, and signed ad hoc like the other apps."""
import json
import os
import plistlib
import shutil
import subprocess
import sys
import sysconfig

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the Python files git knows, so that one still being written stays out
TRACKED = subprocess.run(['git', 'ls-files', 'src/*.py'], cwd=HERE, capture_output=True, text=True, check=True).stdout.split()
CODE = TRACKED + ['assets', 'LICENSE', 'THIRD_PARTY_NOTICES.md']
LIB = f'python{sys.version_info.major}.{sys.version_info.minor}'
# not needed to run the app
SKIP_STDLIB = {'site-packages', 'test', 'idlelib', 'ensurepip', 'lib2to3', 'turtledemo', '__pycache__'}
SKIP_PACKAGES = ('pip', '__pycache__', 'PyInstaller', 'pyinstaller', 'altgraph', 'macholib', 'setuptools')
ICON_SIZES = [16, 32, 128, 256, 512]


def run(*cmd):
    subprocess.run(cmd, check=True)


def copy_python(to):
    """Python's own library, Tcl/Tk and the installed packages."""
    source = os.path.join(sys.base_prefix, 'lib')
    os.makedirs(to)
    for name in os.listdir(source):
        if name == LIB:
            shutil.copytree(os.path.join(source, name), os.path.join(to, name), symlinks=True,
                            ignore=lambda d, names: SKIP_STDLIB & set(names) if d.endswith(LIB) else {'__pycache__'})
        elif name.endswith('.dylib'):
            shutil.copy2(os.path.join(source, name), to)
        elif name.startswith(('tcl', 'tk', 'itcl', 'thread')):
            shutil.copytree(os.path.join(source, name), os.path.join(to, name), symlinks=True)
    packages = os.path.join(to, LIB, 'site-packages')
    shutil.copytree(sysconfig.get_path('platlib'), packages, symlinks=True,
                    ignore=lambda d, names: [n for n in names if n in ('tests', '__pycache__') or
                                             (d.endswith('site-packages') and n.startswith(SKIP_PACKAGES))])


def make_icon(to, work):
    from PIL import Image
    folder = os.path.join(work, 'icon.iconset')
    os.makedirs(folder)
    art = Image.open(os.path.join(HERE, 'assets', 'logo.png'))
    for size in ICON_SIZES:
        for scale, mark in ((1, ''), (2, '@2x')):
            art.resize((size * scale,) * 2, Image.LANCZOS).save(os.path.join(folder, f'icon_{size}x{size}{mark}.png'))
    run('iconutil', '-c', 'icns', '-o', to, folder)


def info(package):
    build = package['build']
    return dict(CFBundleName=build['productName'], CFBundleDisplayName=build['productName'],
                CFBundleExecutable=build['productName'], CFBundleIdentifier=build['appId'], CFBundleIconFile='icon.icns',
                CFBundlePackageType='APPL', CFBundleInfoDictionaryVersion='6.0',
                CFBundleShortVersionString=package['version'], CFBundleVersion=package['version'],
                LSApplicationCategoryType=build['mac']['category'], LSMinimumSystemVersion='13.0',
                NSHighResolutionCapable=True,
                NSRemovableVolumesUsageDescription='To read the sample folders you add from other drives.',
                NSLocalNetworkUsageDescription='So that Kit Audition on your iPhone finds this Mac.',
                NSBonjourServices=['_tr8skits._tcp'],
                NSDocumentsFolderUsageDescription='To keep your kits and projects.')


def build(out):
    with open(os.path.join(HERE, 'package.json'), encoding='utf-8') as f:
        package = json.load(f)
    name = package['build']['productName']
    app = os.path.join(out, 'mac-arm64' if os.uname().machine == 'arm64' else 'mac', f'{name}.app')
    work = os.path.join(out, 'work')
    for old in (os.path.dirname(app), work):
        shutil.rmtree(old, ignore_errors=True)
    os.makedirs(work)
    contents = os.path.join(app, 'Contents')
    resources, program = os.path.join(contents, 'Resources'), os.path.join(contents, 'MacOS', name)
    code = os.path.join(resources, 'app')
    os.makedirs(code)
    os.makedirs(os.path.dirname(program))
    for item in CODE:
        path, to = os.path.join(HERE, item), os.path.join(code, item)
        os.makedirs(os.path.dirname(to), exist_ok=True)
        (shutil.copytree if os.path.isdir(path) else shutil.copy2)(path, to)
    copy_python(os.path.join(resources, 'python', 'lib'))
    make_icon(os.path.join(resources, 'icon.icns'), work)
    with open(os.path.join(contents, 'Info.plist'), 'wb') as f:
        plistlib.dump(info(package), f)
    # compiled now, because the app never writes into its own bundle
    run(sys.executable, '-m', 'compileall', '-q', '-j', '0', '--invalidation-mode', 'unchecked-hash', '-s', resources,
        resources)
    run('clang', '-O2', '-Wall', '-Werror', '-mmacosx-version-min=13.0', '-o', program,
        os.path.join(HERE, 'mac', 'launcher.c'))
    with open(os.path.join(resources, 'built'), 'w') as f:  # its date says how new this build is (scripts/localApps.cjs)
        f.write(package['version'] + '\n')
    run('codesign', '--force', '--sign', '-', app)
    run('codesign', '--verify', '--strict', app)
    run(program, '--check')  # does everything it needs load, from the bundle alone?
    shutil.rmtree(work)


if __name__ == '__main__':
    build(os.path.abspath(sys.argv[1]))
