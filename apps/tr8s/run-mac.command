#!/bin/sh
# Double-click in Finder to start the app from source (setup: see "On a Mac" in README.md)
cd "$(dirname "$0")" || exit 1
if [ ! -x .venv/bin/python ]; then
  echo 'Not set up yet: see "On a Mac" in README.md.'
  exit 1
fi
exec .venv/bin/python src/app.py
