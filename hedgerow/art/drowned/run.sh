#!/bin/sh
# run.sh <kind> <workdir>: rebuild one Drowned end to end. PY = a python with bpy, numpy, scipy, pillow.
set -e; cd "$(dirname "$0")"; K=$1; W=$2; PY=${PY:-python3}; q() { nice -n 10 "$PY" "$@" 2>&1 | grep -v "^Info\|Read blend\|^Saved\|^$" || true; }
mkdir -p "$W/tex"; case "$3" in tex) ;; *) q build.py $K "$W" > "$W/$K.log"; tail -4 "$W/$K.log"; q bake.py $K "$W";; esac
q tex.py $K "$W" "$W/tex"; q pack.py $K "$W" "$W/tex" ../../client/public/models/drowned_$K.glb
