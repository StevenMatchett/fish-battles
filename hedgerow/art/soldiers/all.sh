#!/bin/sh
# Rebuilds every soldier asset. SOL_OUT: a scratch folder; PY: a python with bpy, numpy, scipy, pillow.
set -e; cd "$(dirname "$0")"; mkdir -p "$SOL_OUT/r"
[ -f "$SOL_OUT/tunic.npz" ] || $PY cloth.py
$PY rig.py > /dev/null; $PY build.py; $PY paint.py
