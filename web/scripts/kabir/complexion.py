"""Paint the head and iris in UV space, independent of scene illumination."""

from pathlib import Path

import numpy as np
from textiles import line, smooth, swatch

SKIN = np.array([0.639, 0.433, 0.336])


def brow_rows(d, y, h):
    # The eye loops stretch as they wrap over the orbital rim. Compress
    # the painted brow around its arch to leave clear skin on the upper lid.
    arch = 277 + 0.0026 * (np.clip(d, 36, 150) - 106) ** 2
    band = smooth((y - 210) / 52) * smooth((320 - y) / 26) * smooth((195 - d) / 30)
    sample_y = y + np.clip(0.34 * (y - arch) - 1.8, -8, 5) * band
    return np.clip(sample_y * h / 1024, 0, h - 1).astype(int)


def lid_shade(d, y):
    width = line(d - 96, 46)
    crease = 298 + 0.006 * (d - 106) ** 2
    trough = 350 + 0.0018 * (d - 94) ** 2
    return (
        1
        - width * (0.24 * line(y - crease, 3.4) + 0.07 * line(y - trough, 4.2))
        + 0.10 * width * line(y - 342, 2.6)
    )


def bake_skin(sheet):
    rng = np.random.default_rng(209)
    # Register the new diffuse to the head's UV landmarks. Keep the
    # continuous temple, ear and jaw on a single island through the nape.
    source = swatch(Path(__file__).with_name("skin.png"))
    j, i = np.mgrid[2:710, 1586:2400]
    x = (i - 1596) / 0.78 - 512
    y = (j - 12) / 0.67
    d = abs(x)

    def tint(rgb, f):
        diffuse[:] += (np.asarray(rgb) - diffuse) * np.clip(f, 0, 1)[..., None]

    h, w = source.shape[:2]
    rows = brow_rows(d, y, h)
    cols = np.clip((x + 512) / 1024 * w, 0, w - 1).astype(int)
    diffuse = source[rows, cols] * [0.955, 1.05, 1.17]
    pores = rng.normal(size=x.shape)
    # Occlusion under the lower lip, jaw and upper lid. Avoid extending the
    # beard shadow from the mandible onto the sternomastoid.
    shade = (
        1
        - 0.14 * line(y - 534, 9) * line(d, 46)
        - 0.18 * line(y - 634, 54) * line(d, 126)
    )
    shade += 0.36 * line(y - 309, 20) * line(d - 97, 62)
    shade -= 0.24 * line(y - 460 - 0.0034 * d**2, 14) * smooth((105 - d) / 22)
    edge = 536 - 62 * smooth((d - 40) / 98) - 69 * smooth((d - 145) / 89)
    beard = (
        smooth((y - edge + 7 * pores + 18) / 56)
        * smooth((631 - 0.38 * d - y) / 53)
        * smooth((267 - d) / 46)
    )
    diffuse *= (shade * lid_shade(d, y))[..., None]
    tint([0.096, 0.07, 0.054], beard * (0.17 + 0.41 * rng.random(x.shape)))
    # Fade the short roots at the temples, over each ear and at the nape.
    hairline = (
        198
        + 5 * np.sin(0.061 * x)
        + 54 * smooth((d - 103) / 94)
        + 64 * smooth((d - 190) / 49)
        + 52 * line(d - 242, 14)
        + 86 * smooth((d - 344) / 84)
        - 52 * line(d - 304, 39)
    )
    fade = 24 + 55 * smooth((d - 175) / 82)
    roots = smooth(
        (hairline - y + 15 + 2.8 * pores + 1.2 * np.sin(2.6 * x + y * 0.35)) / fade
    )
    tint([0.098, 0.073, 0.062], roots * (0.96 + 0.045 * pores))
    sheet[2:710, 1586:2400, :3] = diffuse
    bake_eyes(sheet, radius=1.12)


def bake_eyes(sheet, radius=1.12, lift=0):
    # Sclera, limbal ring, amber radial fibres and pupil.
    def tint(rgb, f):
        diffuse[:] += (np.asarray(rgb) - diffuse) * np.clip(f, 0, 1)[..., None]

    y, x = np.mgrid[-72:72, -72:72] / 3.14
    y += lift
    r = np.hypot(x, y) * radius
    a = np.arctan2(y, x)
    diffuse = (
        np.array([0.675, 0.615, 0.57])
        * (0.91 - 0.28 * smooth((r - 4) / 10) - 0.21 * smooth((-y + 1) / 6))[..., None]
    )
    fibres = (
        0.81 + 0.16 * np.sin(63 * a + np.sin(7 * r)) + 0.19 * np.sin(113 * a + 0.91 * r)
    )
    fibres *= 0.62 + 0.54 * line(r - 4.3, 1.48)
    tint(np.array([0.265, 0.159, 0.101]) * fibres[..., None], smooth((6.7 - r) / 0.72))
    tint([0.048, 0.032, 0.029], smooth((3.37 - r) / 0.56) + 0.89 * line(r - 6.21, 0.59))
    tint(
        [0.99, 0.98, 0.94],
        1.12 * line(x + 2.2, 0.9) * line(y + 0.74, 0.84)
        + 0.45 * line(x - 2, 0.54) * line(y - 2.9, 0.46),
    )
    sheet[758:902, 1684:1828, :3] = diffuse
