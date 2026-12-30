"""Moving files to the Trash. No window code."""
import os
import subprocess

PROGRAM = '/usr/bin/trash'  # comes with macOS 15 and later


def there():
    """Is there a Trash to use? Without one, files are deleted for good."""
    return os.path.exists(PROGRAM)


def throw_away(paths):
    """Raises OSError when not all of them are gone."""
    if there():
        done = subprocess.run([PROGRAM, *paths], capture_output=True, text=True, timeout=30)
        why = done.stderr.strip()
    else:
        why = ''
        for path in paths:
            os.remove(path)
    left = [os.path.basename(p) for p in paths if os.path.exists(p)]
    if left:
        raise OSError(f'{", ".join(left)}: {why or "still there"}')
