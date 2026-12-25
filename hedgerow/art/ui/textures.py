"""Paper and sprayed-stencil textures for the menus, made from noise. python textures.py"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as blur

OUT = os.path.join(os.path.dirname(__file__), '../../client/public/ui')
rng = np.random.default_rng(1944)
N = 512
tile = lambda s: (lambda a: (a - a.mean()) / a.std())(blur(rng.standard_normal((N, N)), s, mode='wrap'))

# paper: mottled pulp, long fibres, foxing
paper = tile(0.7) * 2.2 + tile(4) * 2.0 + tile(38) * 4.0
fibres = np.zeros((N, N))
for _ in range(420):
    x, y, a, n = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 6.28), int(rng.uniform(10, 38))
    for _ in range(n):
        fibres[int(y) % N, int(x) % N] += 1
        a += rng.normal(0, 0.16); x += np.cos(a); y += np.sin(a)
paper -= blur(fibres, 0.6, mode='wrap') * 16
spots = np.clip(tile(9) - 2.3, 0, 1)
rgb = np.stack([213 + paper, 203 + paper * 1.02 - spots * 16, 176 + paper * 1.1 - spots * 34], -1)
Image.fromarray(np.clip(rgb, 0, 255).astype('uint8')).save(f'{OUT}/paper.webp', quality=62)

# spray: alpha mask that eats specks out of stencilled lettering
dry = np.clip((tile(1.1) * 0.55 + tile(7) * 0.75 + 2.0) * 2.4, 0.0, 1)
a = (255 * (0.18 + 0.82 * dry)).astype('uint8')
Image.fromarray(np.dstack([np.full_like(a, 255)] * 3 + [a]), 'RGBA').save(f'{OUT}/spray.webp', quality=50, alpha_quality=60)
