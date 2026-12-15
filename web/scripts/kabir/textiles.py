"""Bake Fort District's cut garment patterns into the character's packed atlas."""

from math import pi

import bpy
import numpy as np

# Pixel rectangles in the shared atlas, with a 352 px X offset.
# Leave padding for mipmaps and keep the eyes, hair, skin and watch clear.
PATTERNS = {
    "back": (370, 18, 552, 578),
    "front": (950, 18, 286, 578),
    "leg": (1260, 18, 310, 646),
    "sleeve": (370, 620, 432, 404),
    "cuff": (370, 1048, 432, 72),
    "pocket": (830, 620, 132, 128),
    "flap": (830, 772, 132, 66),
    "cargo": (988, 620, 146, 178),
    "collar": (1160, 690, 95, 278),
    "placket": (1280, 690, 44, 564),
    "tee": (1350, 690, 170, 565),
    "snap": (1218, 1000, 40, 40),
    "belt": (831, 865, 81, 420),
    "pouch": (370, 1144, 430, 344),
    "boots": (1716, 1230, 500, 262),
    "arm": (1870, 732, 190, 240),
}


def uv(piece, u, v):
    x, y, w, h = PATTERNS[piece]
    return x + u * w, y + v * h


def swatch(path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    pixels = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    return pixels.reshape(h, w, 4)[::-1, :, :3]


def smooth(t):
    f = np.clip(t, 0, 1)
    return f * f * (3 - 2 * f)


def line(d, width):
    return np.exp(-((d / width) ** 2))


def stitch(field, d, along, weight=1):
    """Felled seam with edge wear, a recessed join and two rows of thread."""
    field *= 1 + weight * (
        0.13 * line(d, 7) - 0.52 * line(d, 1.3) + 0.18 * line(d - 1.7, 1.1)
    )
    thread = smooth(1.2 + 1.9 * np.sin(along * 1.55))
    field += weight * line(abs(d) - 3.3, 0.82) * (0.12 + 0.48 * thread)


def bake_clothes(sheet, swatches, warm, trucker=False):
    twill = swatch(swatches / "trucker.jpg")
    jeans = swatch(swatches / "jeans.jpg")
    leather = swatch(swatches / "leather.jpg")
    y, x = np.mgrid[-64:64, -64:64] / 52.5
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    dial = 0.15 + 0.59 * line(r - 0.83, 0.064) + 0.34 * line(r - 0.94, 0.026)
    dial += 0.72 * line(np.sin(6 * a), 0.16) * line(r - 0.66, 0.092)
    dial += 0.68 * (
        line(x + 0.57 * y, 0.026) * line(y + 0.26, 0.27)
        + line(y + 0.42 * x, 0.04) * line(x + 0.18, 0.18)
    )
    sheet[1021:1149, 2122:2250, :3] = dial[..., None] * [0.88, 0.84, 0.73]
    rng = np.random.default_rng(451)
    jacket = np.array([0.283, 0.308, 0.339] if trucker else [0.324, 0.341, 0.292])
    indigo = np.array([0.193, 0.222, 0.249])
    for piece, (left, top, w, h) in PATTERNS.items():
        y, x = np.mgrid[: h + 1, : w + 1]
        u, v = x / w, y / h
        # A clean piece of cotton inside the yoke supplies real slubs,
        # thread grain and soft wrinkles, without baked-in fasteners.
        fabric = twill[(293 + v * 607).astype(int), (270 + u * 476).astype(int)]
        grain = rng.normal(size=x.shape)
        field = (
            0.69
            + 2.03 * fabric[:, :, 1]
            + 0.038 * grain
            + 0.035 * np.sin(2.36 * x + 1.7 * y)
        )
        dye = jacket
        if trucker and piece == "back":
            # Fit the entire trucker back to the rounded panel. Keep the
            # waist tabs on the back, before the material turns the corner.
            across = 2 * u - 1
            px = np.clip(0.5 + 0.74 * across, 0.005, 0.995)
            py = np.interp(v, [0, 0.225, 0.93, 1], [0.005, 0.22, 0.922, 0.995])
            weave = twill[(py * 1023).astype(int), (px * 1023).astype(int)]
            field = 0.53 + 3.45 * weave[:, :, 1] + 0.032 * grain
            side = smooth((abs(across) - 0.63) * 8)
            field = field * (1 - side) + 0.76 * side
            field -= 0.18 * line(v - 0.33, 0.19) * side
            # Keep the copper thread and fasteners warm through the wash.
            brass = np.maximum(weave[:, :, 0] - weave[:, :, 2], 0)
            dye = jacket + brass[..., None] * [0.54, 0.24, -0.21]
        elif piece in ("front", "back"):
            width = abs(2 * u - 1) if piece == "back" else u
            side = width**2
            # Soft pulls from the armhole, waist and under the waistband.
            field += 0.085 * np.sin(29 * v + 7 * width) * side + 0.067 * np.sin(
                28 * width + 6 * v
            )
            field -= 0.21 * side * line(v - 0.31, 0.19)
            field += 0.11 * np.sin(76 * v + 6 * width) * line(v - 0.83, 0.09)
            stitch(field, y - h * (0.235 - 0.058 * width**1.4), x)
            stitch(field, y - h + 36, x)
            stitch(field, y - h + 6, x, 0.8)
            panel = (
                0.64 - 0.14 * v + 0.04 * np.sin(7 * v)
                if piece == "back"
                else 0.51 - 0.12 * v
            )
            stitch(
                field,
                (width - panel) * 275,
                y,
                0.9 * smooth((v - 0.19) * 32) * smooth((0.94 - v) * 50),
            )
            # Match both side joins under the arms.
            field = field * (1 - smooth((width - 0.89) * 9)) + 0.76 * smooth(
                (width - 0.89) * 9
            )
            if piece == "front":
                field -= 0.17 * line(x - 10, 13)
                field -= 0.14 * line(v - 0.414, 0.12) * line(width - 0.28, 0.26)
        elif piece in ("sleeve", "cuff"):
            a = 2 * pi * u
            if piece == "sleeve":
                field += 0.06 * np.cos(5 * a + 5 * v) - 0.16 * line(v - 0.985, 0.048)
                field -= 0.13 * line(v - 0.08, 0.08)
                stitch(field, x - w * 0.76 + 9 * np.sin(4 * v), y, 0.88)
                stitch(field, y - 56 - 9 * np.cos(a), x, 0.82)
            else:
                dye = jacket * 1.16
                field += 0.095 * np.cos(4 * a + v) - 0.24 * line(y - 33, 4)
                stitch(field, y - 7, x)
                stitch(field, y - 39, x, 0.67)
                stitch(field, y - 58, x, 0.77)
        elif piece in ("pocket", "cargo", "flap", "placket", "collar"):
            if piece == "cargo":
                dye = indigo
                field += 0.09 * np.cos(u * 3 * pi) - 0.24 * line(y - 47, 6)
                stitch(field, y - 42, x, 1.1)
            if piece == "pocket":
                field -= 0.27 * line(y - 31, 18)
                field += 0.092 * line(x - w / 2, 13)
                stitch(field, x - w / 2 - 7, y, 0.52)
                stitch(field, x - w / 2 + 7, y, 0.52)
            if piece == "flap":
                field += 0.095 - 0.079 * np.sin(x * 0.09)
            if piece == "collar":
                field += 0.05 - 0.27 * line(x, 13)
            if piece == "placket":
                field -= 0.1
                # Metal zipper teeth at the opening.
                field += 0.68 * line(x - 5, 2.3) * smooth(0.55 + np.sin(1.71 * y))
            stitch(field, x - w + 5, y)
            if piece not in ("collar", "placket"):
                stitch(field, x - 5, y)
            if piece != "placket":
                stitch(field, y - h + 5, x)
        elif piece == "leg":
            # Inseam to inseam. Sample the whole back pocket on the rear
            # quadrant, and carry the knee folds around the side seam.
            front = u < 0.5
            px = np.where(front, u * 2, 2 - 2 * u)
            py = np.where(
                front, np.interp(v, [0, 0.29, 0.53, 1], [497, 636, 917, 1522]), v * 1518
            )
            wash = jeans[py.astype(int), (36 + px * 694).astype(int)]
            field = (
                0.57
                + 1.46 * wash[:, :, 1]
                + 0.031 * grain
                + 0.051 * np.sin(2.55 * x + 1.86 * y)
            )
            field += 0.13 * line(v - 0.48, 0.15) * line(u - 0.24, 0.18)
            field -= 0.17 * line(v, 0.091) + 0.16 * line(v - 1, 0.05)
            stitch(field, x - w / 2, y, 0.86)
            stitch(field, y - h + 7, x)
            dye = indigo
            if trucker:
                field += 0.19 * line(v - 0.34, 0.29) * line(u - 0.75, 0.17)
                field += 0.15 * line(v - 0.27, 0.18) * line(u - 0.25, 0.16)
        elif piece == "tee":
            # Broken screen print on a faded charcoal jersey.
            r = np.hypot(x - 85, y - 193)
            ink = (
                0.42 * line(r - 62, 3)
                + 0.35 * line(r - 54, 1.6)
                + 0.45 * smooth((43 - r) / 3) * smooth(np.sin(y * 0.33) * 2)
            )
            ink *= smooth(0.69 + grain)
            dye = np.array([0.229, 0.194, 0.165]) + ink[..., None] * [0.75, 0.57, 0.39]
            field = 0.87 + 0.08 * np.sin(y * 0.083 + 3 * u) + 0.038 * grain
            if trucker:
                field += 0.89 * smooth((v - 0.76) * 6)
                field += 0.12 * np.sin(85 * v + 4 * u) * line(v - 0.81, 0.15)
            stitch(field, y - h + 7, x, 0.8)
        elif piece == "arm":
            dye = warm
            field = (
                0.92
                + 0.04 * grain
                - 0.13 * line(v - 0.07, 0.13)
                + 0.045 * np.cos(4 * pi * u)
            )
            field -= 0.075 * line(v - 0.65, 0.04)
            field += 0.09 * line(u - 0.75, 0.15) * smooth((v - 0.64) * 8)
        elif piece == "snap":
            r = np.hypot(2 * u - 1, 2 * v - 1)
            dye = np.array([0.51, 0.474, 0.38])
            field = (
                0.84
                + 0.49 * line(r - 0.71, 0.085)
                - 0.42 * line(r - 0.51, 0.082)
                - 0.36 * line(r - 0.96, 0.11)
                + 0.07 * grain
            )
        else:
            span = 193 if piece == "belt" else 1007
            dye = leather[(v * 1007).astype(int), (u * span).astype(int)] * np.array(
                [0.95, 1.04, 1.1]
            ) + [0.037, 0.028, 0.023]
            field = 1 + 0.029 * grain
            if trucker:
                # Burnished saddle leather, paler along creases and piping.
                dye = dye * [0.74, 0.94, 1.04] + [0.086, 0.077, 0.062]
            if piece == "belt":
                field += 0.11 * line(x - w * 0.5, w * 0.34)
                stitch(field, x - 7, y)
                stitch(field, x - w + 7, y)
                for row in (185, 331, 342):
                    stitch(field, y - row, x, 0.75)
            if piece == "pouch":
                rim = (
                    np.power(abs(2 * u - 1), 4) + np.power(abs(2 * v - 1), 4)
                ) ** 0.25
                field += 0.13 * line(rim - 0.74, 0.1) - 0.19 * smooth((rim - 0.79) * 6)
                if trucker:
                    field += 0.24 * line(rim - 0.76, 0.042)
                    field += 0.15 * line(v - 0.55, 0.16) * line(u - 0.44, 0.34)
                    field -= 0.22 * line(rim - 0.91, 0.036)
                stitch(field, (rim - 0.82) * 180, x + y)
                # Recessed zip and staggered brass teeth.
                d = y - h * 0.33 - 8 * np.sin(4 * u)
                ends = smooth((u - 0.115) * 75) * smooth((0.885 - u) * 75)
                field -= 0.72 * line(d, 10) * ends
                stitch(field, d - 13, x, ends)
                stitch(field, d + 13, x, ends)
                teeth = (
                    ends
                    * line(abs(d) - 3, 3.2)
                    * smooth(0.66 + np.sin(1.43 * x + np.sign(d)))
                )
                if trucker:
                    teeth *= 1.8
                dye = dye + teeth[..., None] * np.array([0.92, 0.77, 0.51])
            if piece == "boots":
                field += 0.19 * line(v - 0.67, 0.17) - 0.22 * line(y - h + 9, 5)
                stitch(field, x - w * 0.25, y, 0.7)
                stitch(field, x - w * 0.75, y, 0.7)
                stitch(field, y - h + 12, x)
                stitch(field, y - h * 0.62 + 20 * np.cos(2 * pi * u), x)
                field *= 1 - 0.71 * smooth((v - 0.85) * 45)
        if piece in ("sleeve", "leg", "cuff", "arm", "boots"):
            # Duplicate the hidden seam texel and bleed into its border.
            blend = smooth((0.042 - np.minimum(u, 1 - u)) / 0.042)
            field += blend * ((field[:, 0] + field[:, -1])[:, None] * 0.5 - field)
            if dye.ndim == 3:
                dye += blend[..., None] * (
                    (dye[:, 0] + dye[:, -1])[:, None, :] * 0.5 - dye
                )
        rgb = np.clip(field[..., None] * dye, 0, 1)
        sheet[top - 8 : top + h + 9, left - 8 : left + w + 9, :3] = np.pad(
            rgb, ((8, 8), (8, 8), (0, 0)), mode="edge"
        )
