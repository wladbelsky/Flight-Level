# Bake js/data/terrain.js (tools/build_terrain.py) in Docker; the Python packages live in a Docker volume.
#   powershell -ExecutionPolicy Bypass -File tools/build_terrain.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cmd = 'test -x /venv/bin/python || python -m venv /venv; /venv/bin/pip install -q --disable-pip-version-check numpy pillow && /venv/bin/python -u tools/build_terrain.py'
docker run --rm -v "${root}:/work" -v flightlevel-pyenv:/venv -w /work python:3.12-slim bash -c $cmd
exit $LASTEXITCODE
