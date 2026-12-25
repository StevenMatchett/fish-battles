"""Packs the raw outputs of clouds.c / bake_volume.c for the client: pack.py <workdir> <client/public/tex>"""
import gzip, sys
import numpy as np
from PIL import Image

work, out = sys.argv[1:3]
for name, w, q in (("day", 4096, 88), ("night", 2048, 86)):
    a = np.fromfile(f"{work}/{name}.raw", np.uint8).reshape(w // 4 * 3, w)
    Image.fromarray(a).convert("RGB").save(f"{out}/sky_{name}.webp", quality=q, method=6)
vol = np.fromfile(f"{work}/vol.bin", np.uint8)
with open(f"{out}/sky_volume.bin", "wb") as f:
    f.write(gzip.compress(vol.tobytes(), 9, mtime=0))
