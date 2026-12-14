"""Procedural textures for the Gateway of India / Taj waterfront (gateway.js).

Run:  python3 -m venv /tmp/v && /tmp/v/bin/pip install pillow numpy
      /tmp/v/bin/python scripts/gateway-textures.py
Writes public/gateway/*.jpg|png. Every texture tiles seamlessly.
"""

import os
import numpy as np
from PIL import Image, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "gateway")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(1924)


def noise(n, scales=(4, 8, 16, 32, 64, 128), falloff=0.55, seed=None):
    """Tileable fractal value noise in [0,1], n x n."""
    r = np.random.default_rng(seed) if seed is not None else rng
    acc = np.zeros((n, n))
    amp, tot = 1.0, 0.0
    for s in scales:
        g = r.random((s, s))
        g = np.vstack([g, g[:1]])
        g = np.hstack([g, g[:, :1]])
        img = Image.fromarray((g * 255).astype(np.uint8)).resize(
            (n + n // s, n + n // s), Image.BICUBIC
        )
        a = np.asarray(img, dtype=float)[:n, :n] / 255
        acc += a * amp
        tot += amp
        amp *= falloff
    acc /= tot
    return (acc - acc.min()) / (acc.max() - acc.min() + 1e-9)


def save(arr, name, q=88):
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    mode = "RGBA" if arr.shape[-1] == 4 else "RGB"
    img = Image.fromarray(arr, mode)
    p = os.path.join(OUT, name)
    if name.endswith(".png"):
        img.save(p, optimize=True)
    else:
        img.save(p, quality=q, optimize=True, progressive=True)
    print("wrote", p, img.size)


def shade(height, light=(-0.55, 0.65, 0.52), strength=6.0):
    """Lambert-shade a tileable height field (relief look)."""
    gy, gx = np.gradient(np.pad(height, 1, mode="wrap"))
    gx, gy = gx[1:-1, 1:-1] * strength, gy[1:-1, 1:-1] * strength
    nz = 1 / np.sqrt(gx**2 + gy**2 + 1)
    l = np.array(light) / np.linalg.norm(light)
    return np.clip(-gx * nz * l[0] + gy * nz * l[1] + nz * l[2], 0, 1)


def ashlar(n, base, var, courses, seed, joint_dark=0.55, streaks=0.18):
    """Coursed ashlar: blocks in running bond, chisel noise, weathering streaks.
    Returns (rgb, height)."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:n, 0:n] / n
    ch = 1 / courses
    row = np.floor(y / ch).astype(int)
    rgb = np.zeros((n, n, 3))
    hgt = np.zeros((n, n))
    fine = noise(n, (32, 64, 128, 256), 0.7, seed + 1)
    blot = noise(n, (4, 8, 16), 0.6, seed + 2)
    for k in range(courses):
        m = row == k
        nb = r.choice([2, 3, 3, 4])
        cuts = np.sort(r.random(nb - 1)) * 0.7 + 0.15
        cuts = np.concatenate([[0], np.sort((cuts + r.random()) % 1), [1]])
        off = r.random()
        xs = (x + off) % 1
        idx = np.searchsorted(cuts, xs, side="right") - 1
        for b in range(len(cuts) - 1):
            mb = m & (idx == b)
            tint = base * (1 + (r.random(3) - 0.5) * var * 0.35 + (r.random() - 0.5) * var) * (0.9 + 0.18 * r.random())
            rgb[mb] = tint
        # joints
        vy = np.abs(((y - k * ch) / ch) - 0.0)
        ex = np.minimum(np.abs(y - k * ch), np.abs(y - (k + 1) * ch)) * n
        dx = np.min(np.abs(xs[..., None] - cuts[None, None, :]), axis=-1)
        dx = np.minimum(dx, 1 - dx) * n
        j = np.minimum(ex, dx)
        bevel = np.clip(j / 4.0, 0, 1)
        hgt[m] = bevel[m]
        del vy
    rgb *= (0.84 + 0.3 * fine)[..., None]
    rgb *= (0.88 + 0.22 * blot)[..., None]
    rgb *= (joint_dark + (1 - joint_dark) * np.clip(hgt * 1.4, 0, 1))[..., None]
    # rain streaks: vertical, tileable
    st = noise(n, (64, 128), 0.8, seed + 3)
    st = np.asarray(
        Image.fromarray((st * 255).astype(np.uint8)).resize((n, n // 8)).resize((n, n), Image.BICUBIC),
        dtype=float,
    ) / 255
    rgb *= (1 - streaks * np.clip((st - 0.45) * 2.5, 0, 1))[..., None]
    h = hgt * 0.6 + fine * 0.4
    return rgb, h


# 1) Gateway yellow basalt ashlar: 4 m tile, 9 courses ~ 0.44 m
rgb, h = ashlar(1024, np.array([178, 154, 118.0]), 0.12, 9, 11)
lit = shade(h, strength=3.0)
save(rgb * (0.8 + 0.3 * lit)[..., None], "ashlar.jpg")
save(np.repeat((h * 255)[..., None], 3, -1), "ashlar-bump.jpg", 82)

# 2) Taj grey basalt: darker, cooler blocks with cream joints
rgb, h = ashlar(1024, np.array([118, 112, 104.0]), 0.12, 12, 21, joint_dark=1.2, streaks=0.25)
save(rgb * (0.85 + 0.25 * shade(h, strength=3.0))[..., None], "basalt.jpg")

# 3) Flagstone paving: 2 m tile, big slabs in running bond, beige-grey
n = 1024
y, x = np.mgrid[0:n, 0:n] / n
rows = 4
row = np.floor(y * rows).astype(int)
rgb = np.zeros((n, n, 3))
hj = np.ones((n, n))
r = np.random.default_rng(5)
for k in range(rows):
    m = row == k
    off = (k % 2) * 0.25 + r.random() * 0.1
    xs = (x + off) % 1
    cols = 2 if k % 2 else 3
    cuts = np.linspace(0, 1, cols + 1)
    idx = np.minimum((xs * cols).astype(int), cols - 1)
    for b in range(cols):
        mb = m & (idx == b)
        g = 0.78 + 0.32 * r.random()
        warm = r.random() * 0.12
        rgb[mb] = np.array([150 + 30 * warm, 142 + 12 * warm, 130]) * g
    dy = np.minimum(np.abs(y * rows - k), np.abs(y * rows - k - 1)) * n / rows
    dx = np.min(np.abs(xs[..., None] - cuts[None, None, :]), axis=-1) * n
    hj[m] = np.clip(np.minimum(dx, dy)[m] / 3.0, 0, 1)
fine = noise(n, (32, 64, 128, 256), 0.75, 7)
blot = noise(n, (4, 8, 16), 0.6, 8)
grime = noise(n, (8, 16, 32), 0.5, 9)
rgb *= (0.82 + 0.3 * fine)[..., None]
rgb *= (0.86 + 0.24 * blot)[..., None]
rgb *= (0.45 + 0.55 * hj)[..., None]
# dark gum spots and wet patches
spots = (noise(n, (128, 256), 0.9, 10) > 0.83) * 0.25
rgb *= (1 - spots * (grime > 0.5))[..., None]
save(rgb * (0.88 + 0.18 * shade(hj * 0.7 + fine * 0.3, strength=2))[..., None], "paving.jpg")

# 4) Carved frieze band (1024 x 256): rosettes in panels, lotus fringe.
w, hh = 1024, 256
y, x = np.mgrid[0:hh, 0:w].astype(float)
height = np.zeros((hh, w))
panel = w / 4
cx = (x % panel) - panel / 2
cy = y - hh * 0.46
rr = np.hypot(cx, cy)
ang = np.arctan2(cy, cx)
ros = np.clip(1 - rr / 92, 0, 1)
petals = 0.5 + 0.5 * np.cos(ang * 8)
height += np.where(rr < 92, 0.45 + 0.4 * petals * ros + 0.4 * (rr < 22), 0)
height += np.where((rr > 92) & (rr < 102), 0.65, 0)
# square panel frame
fx = np.abs(cx) > panel / 2 - 10
fy = (y < 18) | ((y > 196) & (y < 214))
height = np.maximum(height, np.where(fx | fy, 0.85, 0))
# lotus fringe at bottom
lx = (x % 32) - 16
lotus = np.clip(1 - np.hypot(lx / 14, (y - 214) / 38), 0, 1)
height = np.maximum(height, np.where(y > 214, lotus * 0.9, 0))
height = Image.fromarray((height * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))
height = np.asarray(height, dtype=float) / 255
lit = shade(height, light=(-0.4, 0.75, 0.5), strength=14)
grain = noise(1024, (32, 64, 128), 0.7, 12)[:hh, :]
base = np.array([178, 154, 118.0])
occl = 0.62 + 0.38 * np.clip(height * 2, 0, 1)
fr = base * ((0.55 + 0.6 * lit) * occl * (0.88 + 0.2 * grain))[..., None]
save(fr, "frieze.jpg")

# 5) Jali lattice (RGBA, 512): interlocking hexagonal-star grille, holes transparent.
n = 512
y, x = np.mgrid[0:n, 0:n] / n * 4  # 4 cells per tile
fx, fy = x % 1 - 0.5, y % 1 - 0.5
d1 = np.abs(fx) + np.abs(fy)
d2 = np.maximum(np.abs(fx), np.abs(fy))
star = np.minimum(np.abs(d1 - 0.42), np.abs(d2 - 0.31))
ring = np.abs(np.hypot(fx, fy) - 0.17)
bar = np.minimum(star, ring)
bar = np.minimum(bar, np.minimum(np.abs(fx), np.abs(fy)) * 1.6 + 0.02 * (np.hypot(fx, fy) < 0.12))
solid = bar < 0.075
edge = np.clip(1 - bar / 0.075, 0, 1)
col = np.array([178, 154, 118.0]) * (0.7 + 0.35 * edge)[..., None]
alpha = solid * 255
save(np.dstack([col, alpha]), "jali.png")

# 6) Terracotta dome tiles (512): fish-scale shingles with vertical ribs.
n = 512
y, x = np.mgrid[0:n, 0:n] / n
rows = 16
cols = 16
ry = y * rows
k = np.floor(ry)
fx = (x * cols + (k % 2) * 0.5) % 1 - 0.5
fy = ry - k
scale = np.hypot(fx * 1.2, fy * 1.0 - 0.05)
edge = np.clip((scale - 0.42) * 10, 0, 1)
hue = noise(n, (8, 16, 32), 0.6, 14)
c = np.array([170, 74, 54.0]) * (0.78 + 0.32 * hue)[..., None]
c *= (1 - 0.45 * edge)[..., None] * (0.85 + 0.25 * (1 - fy))[..., None]
rib = np.abs(((x * 8) % 1) - 0.5) < 0.03
c[rib] = np.array([214, 196, 160.0]) * 0.9
save(c, "dome.jpg")

# 7) Ferry hull planking / painted steel (512): white paint with rust bleed.
n = 512
y, x = np.mgrid[0:n, 0:n] / n
plank = np.abs(((y * 10) % 1) - 0.5) > 0.47
rust = noise(n, (8, 16, 32, 64), 0.65, 15)
bleed = 0.5 * np.clip((rust - 0.7) * 3, 0, 1) * np.clip(1 - y * 0.6, 0, 1)
c = np.array([228, 226, 218.0]) * (0.92 + 0.08 * noise(n, (64, 128), 0.7, 16))[..., None]
c = c * (1 - bleed[..., None]) + np.array([132, 84, 52.0]) * bleed[..., None]
c[plank] *= 0.82
save(c, "hull.jpg")

# 8) Pontoon deck planks (512): weathered teak boards with nail lines, 2 m tile.
n = 512
y, x = np.mgrid[0:n, 0:n] / n
boards = 10
bi = np.floor(x * boards)
r = np.random.default_rng(31)
tone = r.random(boards)[bi.astype(int)]
off = r.random(boards)[bi.astype(int)]
grain = noise(n, (4, 8, 64, 128), 0.6, 32)
streak = np.asarray(
    Image.fromarray((noise(n, (32, 64, 128), 0.7, 33) * 255).astype(np.uint8)).resize((n // 16, n)).resize((n, n), Image.BICUBIC),
    dtype=float,
) / 255
gap = np.abs((x * boards) % 1 - 0.5) > 0.46
butt = np.abs(((y + off) * 2) % 1) < 0.008
c = np.array([118, 92, 66.0]) * (0.7 + 0.25 * tone + 0.15 * streak + 0.1 * grain)[..., None]
c[gap | butt] *= 0.35
save(c, "planks.jpg")
