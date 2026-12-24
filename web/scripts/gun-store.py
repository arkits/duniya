"""macOS, Blender 5.2, Xcode command line tools and uv. From web/:
export STORE_TMP=$(mktemp -d)
uv pip install --python-version 3.13 --target "$STORE_TMP/lib" pillow
/Applications/Blender.app/Contents/MacOS/Blender -b --python-exit-code 1 -P scripts/gun-store.py
npx oxfmt src/world/open/gun-store-layout.ts
"""

import bpy
import os
import sys
import subprocess
import random
import json
import struct
from math import pi, sin, cos, ceil
from pathlib import Path
from mathutils import Vector
import numpy as np

tmp = Path(os.environ["STORE_TMP"])
sys.path.insert(0, str(tmp / "lib"))
from PIL import Image, ImageDraw, ImageFont, ImageFilter  # noqa: E402

web = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
rng = random.Random(62)
# Paint the enamel, printed ephemera and materials.
(tmp / "paint.swift").write_text("""
import AppKit
let image = NSImage(size:NSSize(width:2000,height:450))
image.lockFocus()
NSColor.black.setFill()
NSRect(x:0,y:0,width:2000,height:450).fill()
("शमशेर शस्त्र भंडार" as NSString).draw(at:NSPoint(x:10,y:30),withAttributes:[.font:NSFont(name:"DevanagariSangamMN-Bold",size:200)!, .foregroundColor:NSColor.white])
image.unlockFocus()
try! NSBitmapImageRep(data:image.tiffRepresentation!)!.representation(using:.png, properties:[:])!.write(to:URL(fileURLWithPath:"shaped.png"))
""")
subprocess.run(["swift", "paint.swift"], cwd=tmp, check=True)
hi = Image.open(tmp / "shaped.png").convert("L")
hi = hi.crop(hi.point(lambda x: 255 if x > 64 else 0).getbbox())
hi.save(tmp / "hi.png")
A = Image.new("RGB", (2048, 2048))
uv = {}
cream = "#ffe6aa"
gold = "#eeb44d"
red = "#942c20"
ink = "#211b1a"
sea = "#124442"
white = "#fffadf"


def panel(name, x, y, w, h, c):
    global im, p
    im = Image.new("RGB", (w, h), c)
    p = ImageDraw.Draw(im)
    uv[name] = (x + 3, y + 3, w - 6, h - 6)


def finish():
    x, y, *_ = list(uv.values())[-1]
    A.paste(im, (x - 3, y - 3))


def label(s, x, y, w, h, c=cream, font="Arial Black"):
    if s == "hi":
        m = hi
    else:
        f = ImageFont.truetype(
            "/System/Library/Fonts/Supplemental/" + font + ".ttf", 130
        )
        left, t, r, b = f.getbbox(s)
        m = Image.new("L", (r - left, b - t))
        ImageDraw.Draw(m).text((-left, -t), s, font=f, fill=255)
    im.paste(
        c,
        (int(x - w / 2), int(y - h / 2), int(x + w / 2), int(y + h / 2)),
        m.resize((w, h), Image.Resampling.LANCZOS),
    )


panel("sign", 0, 0, 2048, 300, "#123538")
for k, col in [(9, gold), (17, cream), (23, red)]:
    p.rounded_rectangle((k, k, 2047 - k, 299 - k), 22, outline=col, width=4)
for x in [154, 1894]:
    for r, c in [(116, gold), (109, ink), (98, red), (92, "#6e2019")]:
        p.ellipse((x - r, 150 - r, x + r, 150 + r), c)
    for u in [-1, 1]:
        p.polygon(
            [(x - 65 * u, 80), (x + 50 * u, 188), (x + 34 * u, 198), (x - 56 * u, 105)],
            white,
        )
        p.line((x + 35 * u, 190, x + 61 * u, 213), gold, 12)
        p.line((x + 14 * u, 205, x + 60 * u, 169), gold, 8)
    label("S", x, 146, 62, 82, gold, "Georgia Bold")
label("hi", 1024, 74, 540, 78, gold)
for x, s in [(492, "Estd. 1962"), (1556, "Govt. Licensed Dealers")]:
    label(s, x, 79, 230 if x < 600 else 420, 36, white, "Georgia Bold Italic")
for dy, c in [(7, red), (0, cream)]:
    label("SHAMSHER ARMS & AMMUNITION", 1024, 191 + dy, 1452, 116, c, "Georgia Bold")
p.line((304, 266, 1744, 266), gold, 4)
finish()
# Cement tile rosettes and interlocking corner stars
panel("tile", 0, 300, 256, 256, "#e7d6ac")
p.rectangle((2, 2, 253, 253), outline="#827557", width=5)
for x in (0, 256):
    for y in (0, 256):
        for r, c in [(90, sea), (68, "#d9b574"), (54, red), (38, cream)]:
            p.polygon([(x - r, y), (x, y + r), (x + r, y), (x, y - r)], c)
for i in range(8):
    a = i * pi / 4
    p.polygon(
        [
            (128 + r * cos(a + b), 128 + r * sin(a + b))
            for r, b in [(16, 0), (57, 0.33), (104, 0), (57, -0.33)]
        ],
        sea if i % 2 else "#aa5336",
    )
for r, c in [(29, cream), (22, sea), (11, gold)]:
    p.ellipse((128 - r, 128 - r, 128 + r, 128 + r), c)
finish()
for i, (name, col) in enumerate(
    [
        ("teak", (134, 67, 34)),
        ("walnut", (79, 38, 23)),
        ("oak", (175, 99, 49)),
        ("mint", (172, 196, 162)),
        ("stucco", (200, 173, 129)),
        ("felt", (19, 78, 59)),
        ("stone", (117, 104, 86)),
        ("velvet", (130, 21, 29)),
    ]
):
    noise = np.random.default_rng(i)
    a = noise.normal(0, 5, (512, 512))
    for scale, amp in [(4, 4), (32, 5), (128, 7)]:
        field = noise.normal(0, amp, (512 // scale, 512 // scale))
        a += np.array(Image.fromarray(field.astype("f")).resize((512, 512), 3))
    if i < 3:
        a += np.array(
            Image.fromarray(noise.normal(0, 13, (512, 8)).astype("f")).resize(
                (512, 512), 3
            )
        )
    if i == 4:
        a -= np.exp(-np.arange(512)[:, None] / 93) * noise.uniform(5, 75, (1, 512))
        a -= np.exp(-np.arange(511, -1, -1)[:, None] / 45) * 35
    x = i % 4 * 512
    y = 1024 + i // 4 * 512
    A.paste(
        Image.fromarray(np.clip(a[:, :, None] + col, 0, 255).astype("uint8")), (x, y)
    )
    uv[name] = (x + 5, y + 5, 502, 502)
for i, (s, c) in enumerate(
    [
        ("NO CREDIT", red),
        ("UDHAAR BAND HAI", sea),
        ("SHAMSHER", sea),
        ("SPORTING GOODS", red),
    ]
):
    panel(s, 256 + i * 448, 300, 448, 112, c)
    p.rectangle((9, 9, 438, 102), outline=gold, width=3)
    label(s, 224, 56, 386, 54)
    finish()
for i, (s, c) in enumerate(
    [
        ("FALCON", red),
        ("SULTAN", sea),
        ("TIGER", "#284567"),
        ("COBRA", "#b56722"),
        ("RANA", "#5d252a"),
        ("EAGLE", "#324a2b"),
    ]
):
    panel(i, 256 + i * 288, 412, 288, 136, c)
    p.rectangle((10, 10, 277, 125), outline=cream, width=5)
    label(s, 144, 48, 222, 46)
    label("★   •   25   •   ★", 144, 97, 146, 27, gold, "Arial Unicode")
    finish()
panel("lic", 0, 556, 328, 436, "#ecd6a1")
for k in (12, 20):
    p.rectangle((k, k, 327 - k, 435 - k), outline=ink, width=3)
label("LICENCE", 164, 70, 194, 40, ink, "Georgia Bold")
label("BOMBAY    •    No. 427", 164, 118, 215, 19, red)
for i in range(12):
    p.line((43, 159 + i * 13, rng.randrange(198, 289), 159 + i * 13), ink, 4)
p.ellipse((51, 325, 116, 390), outline=red, width=7)
p.line((175, 377, 224, 342, 210, 382, 274, 358), ink, 5)
finish()
panel("cal", 328, 556, 328, 436, white)
p.rectangle((0, 0, 328, 140), red)
label("SAGAR TEA", 164, 52, 281, 55)
label("MARCH   2001", 164, 110, 220, 28)
for i in range(31):
    x = (i + 4) % 7
    label(
        str(i + 1),
        31 + 44 * x,
        171 + 46 * ((i + 4) // 7),
        24,
        26,
        red if not x else ink,
    )
finish()
panel("clock", 656, 556, 352, 352, white)
for i in range(60):
    a = i * pi / 30
    p.line(
        (
            176 + 149 * sin(a),
            176 - 149 * cos(a),
            176 + 161 * sin(a),
            176 - 161 * cos(a),
        ),
        ink,
        3,
    )
    if i % 5 == 0:
        label(str(i // 5 or 12), 176 + 122 * sin(a), 176 - 122 * cos(a), 27, 31, ink)
p.line((99, 112, 176, 176, 286, 96), ink, 11)
p.line((176, 176, 164, 313), red, 5)
finish()
# Painted thriller one-sheet
panel("film", 1008, 556, 320, 460, "#dc5423")
p.ellipse((33, 32, 295, 294), gold)
for i in range(18):
    x = i * 19
    p.rectangle((x, rng.randrange(212, 291), x + 17, 460), ink)
p.polygon(
    [
        (5, 349),
        (62, 278),
        (135, 247),
        (89, 142),
        (105, 82),
        (170, 54),
        (243, 78),
        (262, 132),
        (226, 177),
        (217, 252),
        (317, 322),
        (320, 390),
    ],
    ink,
)
p.polygon(
    [
        (116, 126),
        (161, 100),
        (219, 120),
        (225, 160),
        (193, 231),
        (167, 246),
        (118, 212),
    ],
    "#fcab52",
)
p.polygon(
    [
        (163, 136),
        (238, 153),
        (201, 220),
        (163, 242),
        (191, 203),
        (149, 201),
        (174, 187),
    ],
    red,
)
p.line((102, 145, 227, 160), ink, 9)
for x in (108, 170):
    p.rounded_rectangle((x, 147, x + 48, 179), 12, fill=ink)
    p.line((x + 8, 165, x + 28, 151), white, 4)
p.polygon([(130, 207), (154, 190), (193, 201), (203, 222), (161, 207)], ink)
label("RAVI  RAJ    IN", 160, 29, 211, 23, white)
label("BADLA", 160, 350, 288, 99, red, "Arial Bold Italic")
label("BADLA", 156, 343, 288, 99, gold, "Arial Bold Italic")
label("A  DILSAZ  FILM", 160, 426, 222, 22)
finish()
panel("grill", 1328, 556, 320, 320, "#323734")
for x in range(0, 320, 9):
    for y in range(0, 320, 9):
        p.ellipse((x, y, x + 4, y + 4), "#ac976d")
finish()
panel("rates", 1332, 880, 312, 140, sea)
label("REPAIRS", 156, 22, 240, 22, gold)
for j, s in enumerate(
    ["CLEANING    35", "POLISH        60", "SERVICE    120", "CASH ONLY"]
):
    label(s, 156, 51 + 22 * j, 224, 12, white, "Georgia Bold")
finish()
panel("ledger", 1648, 556, 400, 320, cream)
for i in range(18):
    p.line((20, 32 + i * 15, 380, 32 + i * 15), sea, 2)
for x in (51, 271, 321):
    p.line((x, 11, x, 311), red, 3)
finish()


EXTERIOR, INTERIOR, GLASS, BLADES, DISTANT = (
    "Exterior",
    "Interior",
    "Glass",
    "FanBlades",
    "Distant",
)
parts = {k: [] for k in (EXTERIOR, INTERIOR, GLASS, BLADES, DISTANT)}
layer = INTERIOR
brass = "#dfaa56"
black = "#19191a"
steel = "#959e97"
dark = "#34403e"
trim = "#e2ca97"
WALNUT = "walnut"
TEAK = "teak"
OAK = "oak"
MINT = "mint"
PLASTER = "stucco"
solids = []
displays = {}
markers = {}


def solid(x, y, z, w, h, d, over=False):
    a = dict(x=x, y=y, z=z, w=w, h=h, d=d)
    if over:
        a["overhead"] = True
    solids.append(a)


def mark(name, x, y, z, yaw=0):
    x, y, z = (round(v, 6) for v in (x, y, z))
    markers[name] = (x, y, z, yaw)
    if name.startswith("display_"):
        displays[name[8:]] = dict(x=x, y=y, z=z, yaw=yaw)


def local(x=0, z=0, a=0):
    global ox, oz, ca, sa, angle
    ox, oz, ca, sa, angle = x, z, cos(a), sin(a), a


local()


def pos(x, y, z):
    return (ox + ca * x + sa * z, y, oz - sa * x + ca * z)


def face(points, c, group=None):
    if c is None:
        return
    if c not in uv:
        j = sum(isinstance(t, str) and t.startswith("#") for t in uv)
        x = 656 + j % 16 * 21
        y = 912 + j // 16 * 21
        assert y < 1004
        ImageDraw.Draw(A).rectangle((x, y, x + 19, y + 19), c)
        uv[c] = (x + 9, y + 9, 1, 1)
    parts[group or layer].append(([pos(*q) for q in points], c))


def rect(x, y, z, w, h, c, group=None):
    face(
        [
            (x + i * w / 2, y + j * h / 2, z)
            for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        ],
        c,
        group,
    )


def box(x, y, z, w, h, d, c, front=None, group=None, top=None):
    a, b, e = w / 2, h / 2, d / 2
    v = [
        (x + i * a, y + j * b, z + k * e)
        for k in (-1, 1)
        for j in (-1, 1)
        for i in (-1, 1)
    ]
    for order, t in zip(
        ["4576", "1023", "0154", "6732", "5137", "0462"],
        [front if front is not None else c, c, c, top or c, c, c],
    ):
        face([v[int(k)] for k in order], t, group)


def rod(a, b, r, c, n=8, end=None):
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    q = [u * cos(i * 2 * pi / n) + v * sin(i * 2 * pi / n) for i in range(n)]
    lower = [a + r * t for t in q]
    h = [b + (r if end is None else end) * t for t in q]
    for j in range(n):
        face([lower[j - 1], lower[j], h[j], h[j - 1]], c)
    face(lower[::-1], c)
    face(h, c)


def disc(x, y, z, r, d, c, n=16):
    rod((x, y, z - d / 2), (x, y, z + d / 2), r, c, n)


def frame(x, y, z, w, h, t, c):
    for s in [-1, 1]:
        box(x + s * (w - t) / 2, y, z, t, h, t, c)
        box(x, y + s * (h - t) / 2, z, w - 2 * t, t, t, c)


def pane(x, y, z, w, h):
    rect(x, y, z, w, h, white, GLASS)


def picture(x, y, z, w, h, c):
    box(x, y, z, w, h, 0.04, WALNUT, c)
    frame(x, y, z + 0.033, w, h, 0.033, brass)


def lamp(x, y, z, power, color, size, depth=0, target=None):
    data = bpy.data.lights.new("Lamp", "AREA" if depth else "POINT")
    data.energy = power
    data.color = color
    o = bpy.data.objects.new("Lamp", data)
    bpy.context.collection.objects.link(o)
    o.location = (x, -z, y)
    if depth:
        data.shape = "RECTANGLE"
        data.size = size
        data.size_y = depth
        if target:
            o.rotation_euler = (
                (Vector((target[0], -target[2], target[1])) - o.location)
                .to_track_quat("-Z", "Y")
                .to_euler()
            )
    else:
        data.shadow_soft_size = size


# Inner shell
solid(-5.3, 0, 0, 0.4, 3.8, 9)
solid(5.3, 0, 0, 0.4, 3.8, 9)
solid(0, 0, -4.3, 10.2, 3.8, 0.4)
for s in (-1, 1):
    solid(3.1 * s, 0, 4.3, 4, 3.8, 0.4)
solid(0, 2.6, 4.3, 2.2, 1.2, 0.4, True)
solid(0, 3.8, 0, 11, 5.26, 9, True)
for i in range(30):
    for j in range(24):
        x = -5.1 + i * 0.34
        z = 4.1 - j * 8.2 / 24
        face(
            [
                (x, 0, z),
                (x + 0.34, 0, z),
                (x + 0.34, 0, z - 8.2 / 24),
                (x, 0, z - 8.2 / 24),
            ],
            "tile",
        )
face(
    [(-5.1, 3.8, -4.1), (5.1, 3.8, -4.1), (5.1, 3.8, 4.1), (-5.1, 3.8, 4.1)], "#d9cda6"
)
for x, z, a, width in [
    (0, -4.1, 0, 10.2),
    (-5.1, 0, pi / 2, 8.2),
    (5.1, 0, -pi / 2, 8.2),
    (0, 4.1, pi, 10.2),
]:
    local(x, z, a)
    if a != pi:
        rect(0, 1.9, 0, width, 3.8, MINT)
    else:
        rect(0, 3.215, 0, 10.2, 1.17, MINT)
        for s in [-1, 1]:
            for u, w in [(1.46, 0.72), (4.76, 0.68)]:
                rect(s * u, 1.315, 0, w, 2.63, MINT)
            rect(s * 3.12, 0.41, 0, 2.6, 0.82, TEAK)
            box(3.12 * s, 0.81, 0.03, 2.77, 0.09, 0.28, OAK)
            frame(3.12 * s, 1.725, 0.034, 2.68, 1.89, 0.075, WALNUT)
            for j in range(3):
                box(
                    3.12 * s + (j - 1) * 0.69,
                    0.97,
                    -0.02,
                    0.56,
                    0.24,
                    0.23,
                    WALNUT,
                    j + 2,
                )
        box(0, 2.69, 0.05, 2.32, 0.176, 0.18, dark)
        mark("bell", 0, 2.64, 3.98)
        rod((0, 2.60, 0.12), (0, 2.74, 0.12), 0.10, brass, 16, 0.035)
    for y, h, d, c in [
        (3.7, 0.18, 0.10, TEAK),
        (3.58, 0.055, 0.15, OAK),
        (3.52, 0.023, 0.16, brass),
    ]:
        box(0, y, d / 2, width, h, d, c)
    if a != pi:
        box(0, 0.58, 0.026, width, 1.16, 0.05, TEAK)
        for j in range(round(width / 0.61)):
            box(
                (j + 0.5) * width / round(width / 0.61) - width / 2,
                0.57,
                0.065,
                0.045,
                1.13,
                0.04,
                WALNUT,
            )
        box(0, 1.14, 0.06, width, 0.08, 0.1, OAK)
        box(0, 0.082, 0.064, width, 0.16, 0.12, WALNUT)
local()


# Showcases, facing local +Z
def counter(w, n):
    box(0, 0.28, 0, w, 0.54, 0.72, WALNUT)
    box(0, 0.077, 0, w + 0.04, 0.14, 0.76, black)
    box(0, 0.55, 0, w + 0.04, 0.065, 0.77, OAK, top="felt")
    box(0, 0.725, -0.35, w, 0.35, 0.03, "felt")
    for y, h, c in [
        (0.15, 0.025, brass),
        (0.50, 0.034, OAK),
        (0.61, 0.035, brass),
        (0.919, 0.062, TEAK),
        (0.935, 0.012, brass),
    ]:
        for s in (-1, 1):
            box(0, y, s * 0.37, w, h, 0.038 if c != brass else 0.046, c)
    for i in range(n + 1):
        x = (i / n - 0.5) * (w - 0.05)
        for s in (-1, 1):
            box(x, 0.747, s * 0.35, 0.047, 0.344, 0.047, OAK)
        box(x, 0.919, 0, 0.046, 0.062, 0.69, TEAK)
        if i < n:
            u = x + (w - 0.05) / n / 2
            box(u, 0.326, 0.364, w / n - 0.1, 0.275, 0.023, TEAK)
            frame(u, 0.326, 0.38, w / n - 0.14, 0.225, 0.019, OAK)
            box(u, 0.34, 0.404, 0.114, 0.022, 0.025, brass)
            for k in range(3):
                box(
                    u + (k - 1) * 0.234, 0.633, 0.02, 0.206, 0.1, 0.24, red, (i + k) % 6
                )
            for k in range(5):
                rod(
                    (u - 0.15 + 0.075 * k, 0.592, 0.215),
                    (u - 0.15 + 0.075 * k, 0.68, 0.215),
                    0.021,
                    brass,
                    6,
                )
    pane(0, 0.747, 0.365, w, 0.31)
    face(
        [
            (-w / 2, 0.948, 0.35),
            (w / 2, 0.948, 0.35),
            (w / 2, 0.948, -0.35),
            (-w / 2, 0.948, -0.35),
        ],
        white,
        GLASS,
    )
    for s in [-1, 1]:
        box(s * w / 2, 0.744, 0, 0.03, 0.32, 0.7, TEAK)


def stand(name, x):
    box(x, 0.974, 0.07, 0.42, 0.046, 0.25, WALNUT, top="velvet")
    box(x, 0.988, 0.197, 0.21, 0.032, 0.009, brass)
    for s in [-1, 1]:
        u = x + s * 0.071
        rod((u, 1, 0.02), (u, 1.088, 0.08), 0.013, brass)
        rod((u, 1.085, 0.08), (u, 1.114, 0.115), 0.011, brass)
    mark("display_" + name, *pos(x, 1.145, 0.08), angle)


local(0, -2.1)
counter(7.4, 8)
solid(0, 0, -2.1, 7.46, 0.95, 0.8)
stand("pistol", -1.58)
stand("revolver", 1.6)
mark("shopkeeper", 0, 0, -3.04)
for s, names in [(1, ["ak", "smg", "rocket", "m4"]), (-1, ["talwar", "kukri", "whip"])]:
    local(-5.1 * s, 0, s * pi / 2)
    for j, name in enumerate(names):
        x = (j - (len(names) - 1) / 2) * 1.49 - 0.39 * s
        box(x, 1.975, 0.117, 1.47, 1.58, 0.11, WALNUT, "felt")
        frame(x, 1.975, 0.185, 1.46, 1.58, 0.053, OAK)
        frame(x, 1.975, 0.181, 1.33, 1.45, 0.013, brass)
        box(x, 1.34, 0.202, 1.33, 0.072, 0.048, TEAK)
        box(x, 1.35, 0.231, 0.31, 0.057, 0.013, brass)
        box(x, 2.55, 0.205, 1.35, 0.046, 0.049, TEAK)
        for i in range(7):
            disc(x + (i - 3) * 0.18, 2.55, 0.245, 0.019, 0.051, brass, 6)
        for u in (
            [-0.24, 0.24] if name not in ["smg", "kukri", "whip"] else [-0.106, 0.106]
        ):
            y = 1.85 if name != "whip" else 2.1
            disc(x + u, y, 0.265, 0.025, 0.19, brass, 8)
            rod((x + u, y, 0.35), (x + u, y + 0.044, 0.35), 0.018, brass)
        mark("display_" + name, *pos(x, 1.93, 0.297), angle)
    if s == -1:
        picture(3.44, 2.03, 0.08, 0.99, 1.49, "film")
        picture(-2.79, 2.13, 0.08, 0.87, 1.34, "rates")
    picture(
        0, 3.13, 0.064, 1.56, 0.364, "SPORTING GOODS" if s == 1 else "UDHAAR BAND HAI"
    )
    local(-4.55 * s, 0.42, s * pi / 2)
    counter(5.54, 6)
    solid(-4.55 * s, 0, 0.42, 0.81, 0.95, 5.59)
    local(-4.36 * s, 1.88 if s == 1 else 2.88, s * pi / 2)
    stand("katta" if s == 1 else "claws", 0)
local()


# Rear millwork and steel strongbox
for x in [-2.66, 2.66]:
    solid(x, 0, -3.85, 2.39, 2.96, 0.50)
    box(x, 1.47, -3.94, 2.38, 2.94, 0.28, WALNUT)
    for y, h, c in [
        (0.53, 0.99, TEAK),
        (1.04, 0.086, OAK),
        (2.9, 0.144, TEAK),
        (3, 0.066, OAK),
        (2.837, 0.02, brass),
    ]:
        box(x, y, -3.735, 2.39, h, 0.33, c)
    for i in range(4):
        u = x + (i - 1.5) * 0.577
        box(u, 0.56, -3.549, 0.523, 0.83, 0.043, WALNUT, TEAK)
        frame(u, 0.56, -3.52, 0.47, 0.77, 0.026, OAK)
        disc(u, 0.79, -3.485, 0.028, 0.058, brass, 8)
    for i in range(5):
        y = 1.123 + i * 0.34
        box(x, y, -3.681, 2.32, 0.044, 0.272, OAK)
        for j in range(8):
            u = x + (j - 3.5) * 0.272
            c = rng.randrange(6) if j % 3 == 0 else c
            for k in range(rng.choice([1, 2, 2, 2])):
                box(
                    u,
                    y + 0.088 + k * 0.134,
                    -3.666,
                    0.257,
                    0.126,
                    0.188,
                    [red, sea, ink, OAK, WALNUT, sea][c],
                    c,
                )
    for j in [-1, 0, 1]:
        box(x + 1.152 * j, 1.97, -3.66, 0.063, 1.81, 0.292, TEAK)
    for j in [-1, 1]:
        pane(x + 0.577 * j, 1.97, -3.508, 1.09, 1.71)
        box(x + 0.069 * j, 1.77, -3.472, 0.021, 0.185, 0.038, brass)
x = -4.427
solid(x, 0, -3.57, 1.06, 1.94, 0.99)
box(x, 0.955, -3.62, 1.04, 1.91, 0.88, dark)
frame(x, 0.97, -3.158, 0.992, 1.79, 0.066, black)
box(x, 0.975, -3.091, 0.875, 1.664, 0.098, "#536565")
for y in (0.35, 1.59):
    box(x + 0.44, y, -3.054, 0.088, 0.21, 0.125, steel)
disc(x, 1.11, -3.01, 0.119, 0.087, black)
for i in range(3):
    a = i * 2 * pi / 3
    rod(
        (x, 1.11, -2.96),
        (x + 0.199 * cos(a), 1.11 + 0.199 * sin(a), -2.96),
        0.025,
        steel,
    )
disc(x, 1.42, -3, 0.074, 0.093, brass)
box(x, 0.58, -3.031, 0.362, 0.105, 0.03, brass, "SHAMSHER")
picture(4.43, 2.16, -4.01, 0.827, 1.21, "cal")
picture(0, 1.755, -3.975, 0.68, 0.835, "lic")
picture(0, 3.24, -4, 1.61, 0.391, "NO CREDIT")
for s in (-1, 1):
    x = 0.94 * s
    for q in [-1, 1]:
        rod(
            (x - 0.392 * q, 1.79, -3.928),
            (x + 0.391 * q, 2.72, -3.928),
            0.04,
            steel,
            6,
            0.013,
        )
        rod((x - 0.39 * q, 1.79, -3.928), (x - 0.52 * q, 1.64, -3.928), 0.034, brass)
    for z, r, c in [
        (-3.89, 0.407, brass),
        (-3.849, 0.374, ink),
        (-3.805, 0.313, "velvet"),
        (-3.768, 0.119, brass),
    ]:
        disc(x, 2.25, z, r, 0.05, c, 24)
    for i in range(12):
        a = i * pi / 6
        disc(x + 0.343 * cos(a), 2.25 + 0.343 * sin(a), -3.81, 0.021, 0.035, brass, 6)
disc(0, 2.586, -3.93, 0.34, 0.17, WALNUT, 32)
disc(0, 2.586, -3.83, 0.308, 0.047, brass, 32)
# Map circular dial with radial UVs below.
disc(0, 2.586, -3.793, 0.283, 0.031, "clock", 40)
# Till
local(-2.91, -2.12)
for y, w, h, d, c in [
    (1, 0.785, 0.10, 0.59, WALNUT),
    (1.07, 0.744, 0.049, 0.56, brass),
    (1.15, 0.705, 0.111, 0.501, "#9f6532"),
    (1.295, 0.68, 0.19, 0.267, brass),
    (1.41, 0.709, 0.065, 0.298, "#b17c3c"),
    (1.51, 0.441, 0.163, 0.146, black),
]:
    box(0, y, -0.112 if y > 1.26 else 0, w, h, d, c, "SHAMSHER" if y == 1.51 else c)
for i in range(9):
    for j in range(3):
        y = 1.215 + j * 0.039
        u = (i - 4) * 0.065
        z = 0.212 - j * 0.071
        rod((u, 1.201, z), (u, y, z), 0.015, black, 6)
        rod((u, y, z), (u, y + 0.016, z), 0.023, cream if i < 7 else red, 8)
rod((0.35, 1.151, 0), (0.42, 1.331, 0.09), 0.018, brass)
rod((0.42, 1.331, 0.09), (0.52, 1.331, 0.09), 0.026, WALNUT)
# Bakelite telephone
local(2.57, -2.08)
box(0, 1.024, 0, 0.361, 0.145, 0.268, black)
rod((0, 1.097, 0.037), (0, 1.11, 0.037), 0.089, brass, 24)
for i in range(10):
    a = i * pi / 5
    u = 0.067 * cos(a)
    v = 0.037 + 0.067 * sin(a)
    rod((u, 1.11, v), (u, 1.115, v), 0.014, black)
rod((-0.19, 1.21, -0.083), (0.19, 1.21, -0.083), 0.037, black, 12)
for s in [-1, 1]:
    rod((s * 0.174, 1.094, -0.083), (s * 0.174, 1.236, -0.083), 0.067, black, 12, 0.05)
for i in range(16):
    a = i * pi / 16
    b = a + pi / 16
    rod(
        (0.17 + 0.124 * sin(a), 1.184 - 0.154 * i / 16, -0.086 * cos(a)),
        (0.17 + 0.124 * sin(b), 1.184 - 0.154 * (i + 1) / 16, -0.086 * cos(b)),
        0.011,
        black,
        5,
    )
local()
box(0.199, 0.967, -2.05, 0.484, 0.031, 0.298, WALNUT, top="ledger")
rod((0.31, 0.989, -1.94), (0.125, 0.989, -2.176), 0.008, black)
rod((0.65, 0.95, -2.11), (0.65, 1.111, -2.11), 0.045, steel, 16, 0.06)
rod((0.65, 1.111, -2.11), (0.65, 1.113, -2.11), 0.054, OAK, 16)
rod((-2.18, 0.95, -2.05), (-2.18, 0.987, -2.05), 0.081, brass, 16, 0.03)
rod((-2.18, 0.987, -2.05), (-2.11, 1.279, -2.05), 0.005, black)
# Radio, aerial and carry strap
local(3.253, -2.089)
box(0, 1.12, 0, 0.51, 0.34, 0.208, WALNUT, "grill")
frame(0, 1.12, 0.113, 0.512, 0.341, 0.018, brass)
box(0.149, 1.12, 0.124, 0.171, 0.298, 0.029, ink)
for y in (1.046, 1.184):
    disc(0.151, y, 0.151, 0.047, 0.045, cream)
rod((0.18, 1.289, -0.065), (0.329, 1.842, -0.065), 0.006, steel)
for s in [-1, 1]:
    box(s * 0.176, 1.341, 0, 0.018, 0.117, 0.026, black)
box(0, 1.399, 0, 0.365, 0.022, 0.026, black)
local()
for i in [-1, 1]:
    for j in [-1, 1]:
        rod(
            (1.09 + i * 0.19, 0.01, -3.1 + j * 0.19),
            (1.09 + i * 0.139, 0.674, -3.1 + j * 0.139),
            0.033,
            TEAK,
        )
rod((1.09, 0.631, -3.1), (1.09, 0.707, -3.1), 0.286, WALNUT, 20)
solid(1.09, 0, -3.1, 0.56, 0.71, 0.56)
# Lights, wiring and three-blade fan
for s in [-1, 1]:
    local()
    for z in (-2.17, 2.07):
        x = 2.7 * s
        box(x, 3.743, z, 1.747, 0.11, 0.21, steel)
        rod((x - 0.804, 3.633, z), (x + 0.804, 3.633, z), 0.045, white)
        lamp(x, 3.52, z, 65, (1, 0.967, 0.80), 1.62, 0.22)
    lamp(4.12 * s, 2.93, 0.12, 31, (1, 0.669, 0.342), 0.52)
    lamp(2.62 * s, 2.836, -2.984, 59, (1, 0.569, 0.247), 0.202)
    # Turned brass pendant and flared enamel shade
    x = 2.62 * s
    rod((x, 3.8, -2.984), (x, 3.19, -2.984), 0.012, black)
    for y, r, t, h, c in [
        (3.19, 0.049, 0.055, 0.082, brass),
        (3.108, 0.057, 0.211, 0.116, sea),
        (2.992, 0.213, 0.215, 0.019, brass),
        (2.973, 0.078, 0.056, 0.072, white),
    ]:
        rod((x, y, -2.984), (x, y - h, -2.984), r, c, 18, t)
    for z in (-2.17, 2.07):
        box(1.35 * s, 3.78, z, 2.68, 0.026, 0.028, dark)
    local(-5.1 * s, 0, s * pi / 2)
    for x in [-2.43, 2.43]:
        box(x, 3.052, 0.099, 1.48, 0.148, 0.174, TEAK)
        rod((x - 0.68, 3.046, 0.214), (x + 0.68, 3.046, 0.214), 0.037, white)
        lamp(*pos(x, 2.897, 0.44), 38, (1, 0.854, 0.57), 0.42)
local()
box(0, 3.78, 0, 0.029, 0.03, 4.34, dark)
lamp(0, 2.9, -3.13, 44, (1, 0.642, 0.312), 0.41)
lamp(0, 1.624, 4.61, 460, (0.746, 0.842, 1), 2, 2.44, (0, 0.18, 1))
for s in (-1, 1):
    lamp(3.12 * s, 1.8, 4.61, 177, (0.79, 0.91, 1), 2.4, 1.57, (3 * s, 0.5, 2))
mark("fan", 0, 3.156, 0)
for a, b, r, c in [
    (3.152, 3.8, 0.031, WALNUT),
    (3.659, 3.798, 0.129, TEAK),
    (3.084, 3.24, 0.197, WALNUT),
    (3.115, 3.143, 0.203, brass),
    (3.044, 3.093, 0.116, TEAK),
]:
    rod((0, a, 0), (0, b, 0), r, c, 20)
layer = BLADES
for i in range(3):
    local(0, 0, i * 2 * pi / 3)
    box(0.615, 0, 0, 0.894, 0.021, 0.177, TEAK)
    box(0.255, 0, 0, 0.229, 0.031, 0.081, brass)
local()
print("room", sum(len(f) - 2 for f, c in parts[INTERIOR]), flush=True)


# Street elevation and cheap silhouette
for layer in [EXTERIOR, DISTANT]:
    fine = layer == EXTERIOR
    local()
    box(0, -0.701, 0, 11, 1.398, 9, "stone")
    box(0, 6.153, 0.14, 10.44, 4.69, 8.72, PLASTER)
    box(0, 8.536, 0, 11, 0.083, 9, trim)
    box(0, -0.093, 4.72, 2.62, 0.174, 0.445, "stone")
    box(0, -0.027, 4.314, 2.2, 0.054, 0.428, "stone")
    if fine:
        for s in [-1, 1]:
            box(5.302 * s, 1.905, 0, 0.396, 3.83, 9, PLASTER)
            for u, w in [(1.46, 0.72), (4.76, 0.68)]:
                box(u * s, 1.305, 4.299, w, 2.63, 0.39, PLASTER)
            box(3.12 * s, 0.402, 4.3, 2.6, 0.836, 0.39, PLASTER)
            pane(3.12 * s, 1.725, 4.262, 2.6, 1.81)
        box(0, 1.897, -4.302, 10.23, 3.829, 0.39, PLASTER)
        box(0, 3.917, 0, 10.998, 0.213, 8.998, trim)
        box(0, 3.209, 4.297, 10.23, 1.216, 0.39, PLASTER)
        box(0, 2.635, 4.3, 2.2, 0.07, 0.398, dark)
        for s in [-1, 1]:
            box(s * 1.155, 1.304, 4.51, 0.11, 2.608, 0.137, dark)
            box(s * 1.14, 1.305, 4.596, 0.058, 2.61, 0.041, steel)
        for i in range(5):
            box(0, 2.641 + i * 0.052, 4.526, 2.21, 0.042, 0.091, steel)
        for z in [-4.4, 4.4]:
            box(0, 8.787, z, 11, 0.43, 0.2, PLASTER)
            box(0, 9.014, z, 11, 0.076, 0.199, trim)
        for s in [-1, 1]:
            box(s * 5.395, 8.783, 0, 0.21, 0.421, 8.6, PLASTER)
            box(s * 5.37, 9.02, 0, 0.26, 0.069, 8.6, trim)
    else:
        box(0, 1.899, 0, 10.99, 3.83, 8.99, PLASTER)
        rect(0, 1.3, 4.51, 2.2, 2.6, ink)
        box(0, 8.78, 0, 11, 0.448, 9, PLASTER)
    for s in [-1, 1]:
        x = 3.12 * s
        if not fine:
            rect(x, 1.725, 4.51, 2.6, 1.81, dark)
        frame(x, 1.725, 4.548, 2.755, 1.96, 0.087, WALNUT)
        box(x, 0.775, 4.544, 2.91, 0.123, 0.286, trim)
        if fine:
            box(
                x,
                0.386,
                4.514,
                2.805,
                0.693,
                0.039,
                sea,
                "SPORTING GOODS" if s < 0 else "SHAMSHER",
            )
            for j in range(-7, 8):
                box(x + j * 0.17, 1.726, 4.556, 0.028, 1.816, 0.038, black)
            for j in [-1, 0, 1]:
                box(x, 1.726 + j * 0.49, 4.583, 2.63, 0.041, 0.035, dark)
            for u in [1.458, 4.88]:
                box(u * s, 1.38, 4.512, 0.343, 2.78, 0.115, "stone")
                for y in [0.212, 2.544]:
                    box(u * s, y, 4.553, 0.416, 0.194, 0.186, trim)
    box(0, 3.622, 4.62, 10.32, 1.471, 0.253, ink, "sign")
    box(0, 2.846, 5.009, 10.33, 0.103, 0.994, sea)
    box(0, 2.749, 5.476, 10.33, 0.119, 0.087, sea)
    if fine:
        for j in range(-22, 23):
            box(j * 0.228, 2.905, 5.01, 0.032, 0.032, 0.978, "#407169")
            box(j * 0.228, 2.712, 5.486, 0.097, 0.061, 0.083, gold)
        for x in [-3.53, 0, 3.53]:
            box(x, 4.49, 4.8, 2.4, 0.085, 0.179, dark)
            for s in [-1, 1]:
                box(x + s * 0.98, 4.48, 4.669, 0.046, 0.052, 0.431, black)
            rod((x - 1.156, 4.425, 4.832), (x + 1.156, 4.425, 4.832), 0.034, white)
    # Upper flat
    for x in [-3.637, -0.884, 0.884, 3.637]:
        h = 2.51 if abs(x) < 2 else 1.776
        y = 7.38 - h / 2
        box(x, y, 4.532, 1.58, h, 0.087, WALNUT, dark)
        box(x, 7.486, 4.65, 1.813, 0.113, 0.47, "stone")
        if fine:
            frame(x, y, 4.603, 1.566, h, 0.061, sea)
            for u in [-0.36, 0.36]:
                box(
                    x + u,
                    y,
                    4.587,
                    0.651,
                    h - 0.17,
                    0.047,
                    "#293936" if x > 0 else "#536460",
                )
                box(x + u, y + 0.32, 4.62, 0.658, 0.054, 0.056, WALNUT)
            for j in range(-4, 5):
                box(x + j * 0.171, y, 4.694, 0.023, h, 0.03, dark)
            for j in [-1, 0, 1]:
                box(x, y + 0.465 * j, 4.709, 1.57, 0.036, 0.032, dark)
            box(x, 7.61, 4.566, 1.682, 0.147, 0.137, trim)
    box(0, 4.773, 4.987, 4.721, 0.216, 1.067, "stone")
    box(0, 5.806, 5.464, 4.674, 0.077, 0.084, sea)
    if fine:
        for i in range(-14, 15):
            x = i * 0.164
            box(x, 5.335, 5.464, 0.031, 0.94, 0.038, dark)
            if i % 2 == 0:
                for u in [-1, 1]:
                    rod((x, 5.002, 5.464), (x + u * 0.159, 5.312, 5.464), 0.014, sea, 5)
                    rod((x, 5.659, 5.464), (x + u * 0.159, 5.312, 5.464), 0.014, sea, 5)
        for s in [-1, 1]:
            box(2.306 * s, 5.808, 4.98, 0.069, 0.073, 0.991, dark)
            for j in range(6):
                box(2.306 * s, 5.326, 4.57 + j * 0.157, 0.033, 0.938, 0.035, sea)
        # Pots
        for x in [-1.99, -1.56, 1.74]:
            rod((x, 4.88, 4.981), (x, 5.222, 4.981), 0.121, red, 12, 0.179)
            for j in range(12):
                a = j * pi / 6
                rod(
                    (x, 5.201, 4.981),
                    (
                        x + 0.211 * cos(a),
                        5.25 + rng.random() * 0.448,
                        4.981 + 0.203 * sin(a),
                    ),
                    0.052,
                    "#455830",
                    5,
                    0.004,
                )
        box(3.637, 5.794, 4.823, 1.094, 0.665, 0.68, trim, "grill")
        frame(3.637, 5.794, 5.17, 1.063, 0.652, 0.049, steel)
        for i in [-1, 1]:
            box(3.637 + i * 0.412, 5.432, 4.827, 0.055, 0.07, 0.751, dark)
        for x in [-5.167, 4.865]:
            rod((x, 0.055, 4.643), (x, 8.62, 4.643), 0.072, "#635644")
            for j in range(6):
                box(x, 0.284 + j * 1.572, 4.603, 0.192, 0.09, 0.267, dark)
        for x, z, a in [(5.22, 0, pi / 2), (-5.22, 0, -pi / 2), (0, -4.22, pi)]:
            local(x, z, a)
            for u in [-2.67, 0, 2.67]:
                box(u, 6.357, 0.03, 1.316, 1.612, 0.078, WALNUT, dark)
                box(u, 7.246, 0.104, 1.565, 0.137, 0.345, "stone")
                frame(u, 6.357, 0.088, 1.316, 1.612, 0.053, sea)
                for j in range(-3, 4):
                    box(u + j * 0.17, 6.357, 0.125, 0.033, 1.54, 0.03, black)
            box(0, 4.16, 0.032, 8.38 if x else 10.43, 0.158, 0.1, "stone")
        local()
    else:
        box(0, 5.266, 5.421, 4.574, 0.787, 0.067, sea)
    for y in (4.579, 8.362):
        box(0, y, 4.574, 11, 0.126, 0.205, trim)


def saveimg(im, name):
    path = str(tmp / (name + ".png"))
    im.save(path)
    img = bpy.data.images.load(path)
    img.pack()
    return img


atlas = saveimg(A, "colour")


def material(name, img=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    bs.inputs["Roughness"].default_value = 0.88
    if img:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-500, 150)
        uvnode = nt.nodes.new("ShaderNodeUVMap")
        uvnode.uv_map = "Colour"
        uvnode.location = (-770, 150)
        nt.links.new(uvnode.outputs[0], tex.inputs[0])
        nt.links.new(tex.outputs[0], bs.inputs[0])
    else:
        bs.inputs[0].default_value = (0.42, 0.74, 0.71, 1)
        bs.inputs["Alpha"].default_value = 0.14
        m.use_backface_culling = False
    return m


outside = material("Enamel", atlas)
inside = material("Distemper", atlas)
glass = material("Glass")
objs = {}


def chart(points):
    if len(points) == 4:
        return [(0, 0), (1, 0), (1, 1), (0, 1)]
    # Axial end caps
    return [
        (
            0.5 + 0.5 * cos(i * 2 * pi / len(points)),
            0.5 + 0.5 * sin(i * 2 * pi / len(points)),
        )
        for i in range(len(points))
    ]


def convert(v):
    return (v[0], -v[2], v[1])


def mesh(k):
    verts = []
    faces = []
    coords = []
    for pts, c in parts[k]:
        faces.append(range(len(verts), len(verts) + len(pts)))
        verts.extend(map(convert, pts))
        x, y, w, h = uv[c]
        for u, v in chart(pts):
            if c == "clock" and len(pts) > 4:
                u, v = (
                    pts[len(coords) // 2 - faces[-1].start][i] / 0.566
                    + 0.5
                    - (2.586 / 0.566 if i else 0)
                    for i in (0, 1)
                )
            coords.extend(((x + w * u) / 2048, 1 - (y + h * (1 - v)) / 2048))
    m = bpy.data.meshes.new(k)
    m.from_pydata(verts, [], faces)
    m.update()
    m.materials.append({INTERIOR: inside, GLASS: glass}.get(k, outside))
    m.uv_layers.new(name="Colour").data.foreach_set("uv", np.array(coords, "f"))
    o = bpy.data.objects.new(k, m)
    bpy.context.collection.objects.link(o)
    objs[k] = o
    if k == BLADES:
        o.location = convert(markers["fan"])
    if k in [DISTANT, GLASS]:
        o.hide_render = True
    print(k, len(m.loop_triangles), flush=True)


for k in parts:
    if parts[k]:
        mesh(k)
# Shelf packing, with independent gutters even around small fittings
m = objs[INTERIOR].data
lm = m.uv_layers.new(name="Irradiance")
dims = []
for pts, c in parts[INTERIOR]:
    a, b, *_ = map(Vector, pts)
    w = (b - a).length
    h = (Vector(pts[-1]) - a).length
    if len(pts) > 4:
        w = h = max((Vector(t) - a).length for t in pts)
    dims.append((w, h))


def pack(density):
    sizes = [(max(2, ceil(w * density)), max(2, ceil(h * density))) for w, h in dims]
    x = y = row = 0
    boxes = {}
    for i in sorted(range(len(dims)), key=lambda i: -min(sizes[i])):
        a, b = sizes[i]
        w, h = max(a, b), min(a, b)
        if x + w + 6 > 2048:
            x = 0
            y += row
            row = 0
        if y + h + 6 > 2048:
            return
        boxes[i] = (x + 3, y + 3, w, h, b > a)
        x += w + 6
        row = max(row, h + 6)
    return boxes


for density in range(76, 20, -1):
    boxes = pack(density)
    if boxes:
        break
print("texels/m", density, flush=True)
coords = []
for i, (pts, c) in enumerate(parts[INTERIOR]):
    x, y, w, h, rotate = boxes[i]
    for u, v in chart(pts):
        if rotate:
            u, v = 1 - v, u
        coords.extend(
            ((x + 0.35 + u * (w - 0.7)) / 2048, (y + 0.35 + v * (h - 0.7)) / 2048)
        )
lm.data.foreach_set("uv", np.array(coords, "f"))
m.uv_layers.active_index = 1
lm.active_render = True
S.render.engine = "CYCLES"
S.cycles.samples = int(os.getenv("SPP", "48"))
S.cycles.max_bounces = 3
S.world = bpy.data.worlds.new("Sky")
S.world.color = (0.33, 0.38, 0.45)
S.view_settings.view_transform = "Standard"
nt = inside.node_tree
bake = nt.nodes.new("ShaderNodeTexImage")
bake.location = (-540, -250)
buf = bpy.data.images.new("Indirect", 2048, 2048, float_buffer=True)
bake.image = buf
nt.nodes.active = bake
bpy.context.view_layer.objects.active = objs[INTERIOR]
objs[INTERIOR].select_set(True)
if not os.getenv("REUSE"):
    bpy.ops.object.bake(
        type="DIFFUSE",
        pass_filter={"DIRECT", "INDIRECT"},
        margin=3,
        margin_type="EXTEND",
        uv_layer="Irradiance",
    )
    pix = np.empty(2048 * 2048 * 4, "f")
    buf.pixels.foreach_get(pix)
    pix = pix.reshape(2048, 2048, 4)[::-1, :, :3]
    print("light", np.percentile(pix, [25, 50, 75, 95, 99]), flush=True)
    np.save(tmp / "light.npy", pix)
pix = np.load(tmp / "light.npy")
for i, (pts, c) in enumerate(parts[INTERIOR]):
    x, y, w, h, _ = boxes[i]
    if c == white:
        pix[2048 - y - h - 2 : 2048 - y + 2, x - 2 : x + w + 2] = 3
light = (
    Image.fromarray((255 * np.clip(pix * 0.31, 0, 1) ** (1 / 2.2)).astype("uint8"))
    .filter(ImageFilter.MedianFilter(3))
    .filter(ImageFilter.GaussianBlur(0.85))
)
bake.image = saveimg(light, "irr")
uvnode = nt.nodes.new("ShaderNodeUVMap")
uvnode.uv_map = "Irradiance"
uvnode.location = (-780, -250)
nt.links.new(uvnode.outputs[0], bake.inputs[0])
bs = nt.nodes.get("Principled BSDF")
multiply = nt.nodes.new("ShaderNodeMixRGB")
multiply.blend_type = "MULTIPLY"
multiply.inputs[0].default_value = 1
multiply.location = (-150, 100)
nt.links.new(bs.inputs[0].links[0].from_socket, multiply.inputs[1])
nt.links.new(bake.outputs[0], multiply.inputs[2])
emit = nt.nodes.new("ShaderNodeEmission")
nt.links.new(multiply.outputs[0], emit.inputs[0])
nt.links.new(emit.outputs[0], nt.nodes.get("Material Output").inputs[0])
m.uv_layers.active_index = 0
m.uv_layers[0].active_render = True
for o in list(S.objects):
    if o.type == "LIGHT":
        bpy.data.objects.remove(o, do_unlink=True)
objs[GLASS].hide_render = False
cam = bpy.data.cameras.new("Survey")
S.camera = bpy.data.objects.new("Survey", cam)
bpy.context.collection.objects.link(S.camera)
S.cycles.samples = 6
S.cycles.use_denoising = True


def view(name, eye, focus, lens, width=640, height=400):
    o = S.camera
    o.location = convert(eye)
    cam.lens = lens
    cam.clip_start = 0.025
    o.rotation_euler = (
        (Vector(convert(focus)) - o.location).to_track_quat("-Z", "Y").to_euler()
    )
    S.render.resolution_x = width
    S.render.resolution_y = height
    S.render.resolution_percentage = 100
    S.render.filepath = str(tmp / (name + ".png"))
    bpy.ops.render.render(write_still=True)


for name, x, z in [("back", 0, -4), ("left", -5, 0), ("right", 5, 0), ("entry", 0, 4)]:
    view(name, (0, 1.65, 0), (x, 1.54, z), 14)
view("door", (0, 1.65, 4.27), (0, 1.55, -3), 22)
view("clerk", (0, 1.65, -3.01), (0, 1.37, 3), 17)


# Presentation lighting outside only
S.world.color = (0.81, 0.86, 0.94)
sun = bpy.data.lights.new("Sun", "SUN")
sun.energy = 3.35
sun.angle = 0.105
sun.color = (1, 0.835, 0.646)
o = bpy.data.objects.new("Sun", sun)
bpy.context.collection.objects.link(o)
o.rotation_euler = Vector((-0.62, 0.96, -0.61)).to_track_quat("-Z", "Y").to_euler()
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.194))
ground = bpy.context.object
paving = material("Paving")
paving.node_tree.nodes.get("Principled BSDF").inputs["Alpha"].default_value = 1
paving.node_tree.nodes.get("Principled BSDF").inputs[0].default_value = (
    0.169,
    0.142,
    0.124,
    1,
)
ground.data.materials.append(paving)
view("front", (4, 2.28, 18), (0, 4.115, 0), 32, 850, 655)


view("hero", (-1.152, 1.65, 3.696), (0.521, 1.582, -2.91), 21, 1160, 800)
view("street", (2.928, 2.41, 19.48), (0, 4.194, 0), 37, 1040, 800)
doc = Image.new("RGB", (2200, 800))
doc.paste(Image.open(tmp / "hero.png"))
doc.paste(Image.open(tmp / "street.png"), (1160, 0))
doc.save(web / "docs/gun-store.jpg", quality=90, optimize=True)
for o in (S.camera, ground, bpy.data.objects["Sun"]):
    bpy.data.objects.remove(o, do_unlink=True)
for name, (x, y, z, a) in markers.items():
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    o.location = convert((x, y, z))
    o.rotation_euler.z = a
    o.empty_display_size = 0.12
objs[DISTANT].hide_set(True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(
    filepath=str(web / "scripts/Gun-Store.blend"), compress=True
)


# Preserve the two UV channels explicitly. glTF has no baked multiply slot.
data = bytearray()
g = dict(
    asset=dict(version="2.0"),
    scene=0,
    scenes=[dict(nodes=[])],
    nodes=[],
    meshes=[],
    materials=[],
    accessors=[],
    bufferViews=[],
    images=[],
    textures=[],
    extensionsUsed=["EXT_texture_webp"],
    extensionsRequired=["EXT_texture_webp"],
)


def chunk(raw):
    g["bufferViews"].append(dict(buffer=0, byteOffset=len(data), byteLength=len(raw)))
    data.extend(raw)
    data.extend(bytes(-len(data) % 4))
    return len(g["bufferViews"]) - 1


def acc(values, size):
    arr = np.asarray(values, dtype="<f4" if size > 1 else "<u2")
    info = dict(
        bufferView=chunk(arr.tobytes()),
        count=len(arr),
        type={1: "SCALAR", 2: "VEC2", 3: "VEC3"}[size],
        componentType=5126 if size > 1 else 5123,
    )
    if size == 3:
        info.update(min=arr.min(0).tolist(), max=arr.max(0).tolist())
    g["accessors"].append(info)
    return len(g["accessors"]) - 1


for idx, (image, name) in enumerate([(A, "Enamel"), (light, "Irradiance")]):
    path = tmp / (name + ".webp")
    image.save(path, quality=94, method=5)
    g["images"].append(
        dict(name=name, mimeType="image/webp", bufferView=chunk(path.read_bytes()))
    )
    g["textures"].append(dict(extensions=dict(EXT_texture_webp=dict(source=idx))))
for k in [EXTERIOR, INTERIOR, GLASS]:
    pbr = dict(metallicFactor=0, roughnessFactor=0.86)
    materialInfo = dict(
        name={INTERIOR: "Distemper", EXTERIOR: "Enamel", GLASS: "Glass"}[k],
        pbrMetallicRoughness=pbr,
    )
    if k != GLASS:
        pbr.update(baseColorTexture=dict(index=0))
    if k == INTERIOR:
        materialInfo.update(
            emissiveTexture=dict(index=1, texCoord=1), emissiveFactor=[1, 1, 1]
        )
    if k == GLASS:
        materialInfo.update(alphaMode="BLEND", doubleSided=True)
        pbr.update(baseColorFactor=[0.42, 0.74, 0.71, 0.14], roughnessFactor=0.24)
    g["materials"].append(materialInfo)
for name, obj in objs.items():
    meshData = obj.data

    def game(v):
        return (v.x, v.z, -v.y)

    attrs = dict(
        POSITION=acc([game(v.co) for v in meshData.vertices], 3),
        NORMAL=acc([game(v.normal) for v in meshData.vertices], 3),
    )
    for j, layerUV in enumerate(meshData.uv_layers):
        values = [None] * len(meshData.vertices)
        for loop, item in zip(meshData.loops, layerUV.data):
            values[loop.vertex_index] = (item.uv.x, 1 - item.uv.y)
        attrs["TEXCOORD_" + str(j)] = acc(values, 2)
    assert len(meshData.vertices) < 65536
    indices = acc([i for tri in meshData.loop_triangles for i in tri.vertices], 1)
    prim = dict(
        attributes=attrs, indices=indices, material={INTERIOR: 1, GLASS: 2}.get(name, 0)
    )
    g["nodes"].append(
        dict(
            name=name,
            mesh=len(g["meshes"]),
            translation=[round(v, 6) for v in game(obj.location)],
        )
    )
    g["meshes"].append(dict(name=name, primitives=[prim]))
for name, (x, y, z, a) in markers.items():
    g["nodes"].append(
        dict(name=name, translation=[x, y, z], rotation=[0, sin(a / 2), 0, cos(a / 2)])
    )
g["scenes"][0]["nodes"] = list(range(len(g["nodes"])))
g["buffers"] = [dict(byteLength=len(data))]
payload = json.dumps(g, separators=(",", ":")).encode()
payload += b" " * (-len(payload) % 4)
out = web / "public/models/gun-store.glb"
out.write_bytes(
    struct.pack(
        "<4sIII4s", b"glTF", 2, 28 + len(payload) + len(data), len(payload), b"JSON"
    )
    + payload
    + struct.pack("<I4s", len(data), b"BIN\0")
    + data
)
print("GLB", out.stat().st_size)


def clean(v):
    return json.dumps(v, default=float)


layout = f"""// Generated by scripts/gun-store.py. Local +Z faces the street.
export const STORE = {{width:11,depth:9,height:8.58}};
export const storeSolids: {{x:number;y:number;z:number;w:number;h:number;d:number;overhead?:boolean}}[] = {clean(solids)};
export const displays: Record<string, {{x:number;y:number;z:number;yaw:number}}> = {clean(displays)};
export const shopkeeper = {{x:0,z:-3.04,yaw:0}};
export const fan = {{x:0,y:3.156,z:0}};
export const door = {{x:0,z:4.3,w:2.2}};
"""
(web / "src/world/open/gun-store-layout.ts").write_text(layout)
