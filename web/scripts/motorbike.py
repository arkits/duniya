"""Build Duniya's parallel twin roadster. Run blender -b -P scripts/motorbike.py.

+Y is the nose, +Z up, metres. The wheel centres, grips and pegs match
physics.ts and the IK targets in rider.ts. Each rigid part is a single mesh.
"""

import os
from math import atan2, cos, sin, tau, copysign
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
R = 0.318
front, rear = 0.68, -0.67

# sRGB, metallic, roughness. Store the last two in the unused UV channel
# so polished, cast and rubber finishes on a wheel spin in one draw.
steel = ("c2c4c4", 0.84, 0.24)
alloy = ("898783", 0.65, 0.36)
gold = ("e3ae68", 0.68, 0.25)
cast = ("47474b", 0.49, 0.46)
frame = ("25262a", 0.40, 0.35)
seal = ("111215", 0.04, 0.72)
rubber = ("242426", 0.06, 0.81)
hide = ("3e2a23", 0.07, 0.63)
lining = ("8f7057", 0.14, 0.5)
enamel = ("ffffff", 0.38, 0.25)
amber = ("ff8a23", 0.09, 0.18)
lamp = ("fff2cb", 0.08, 0.16)
glass = ("7991a4", 0.77, 0.09)
red = ("da1413", 0.1, 0.21)


class Part:
    def __init__(self, name, origin=(0, 0, 0), tilt=0, parent=None):
        self.name, self.origin, self.tilt = name, Vector(origin), tilt
        self.parent = parent  # turns with this part, which is built first
        self.vertices, self.faces, self.surfaces = [], [], []

    def face(self, indices, surface, smooth=True):
        self.faces.append(indices)
        self.surfaces.append((surface, smooth))

    def skin(self, rows, surface, caps=True, loop=False):
        """Join successive cross-sections wound CCW looking back along the path."""
        first = len(self.vertices)
        n = len(rows[0])
        for row in rows:
            self.vertices.extend(Vector(p) - self.origin for p in row)
        for i in range(len(rows) if loop else len(rows) - 1):
            a, b = first + n * i, first + n * ((i + 1) % len(rows))
            for j in range(n):
                k = (j + 1) % n
                self.face((a + j, a + k, b + k, b + j), surface)
        if caps and not loop:
            self.face(tuple(reversed(range(first, first + n))), surface, False)
            self.face(tuple(range(len(self.vertices) - n, len(self.vertices))), surface, False)

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        assert not mesh.validate()
        tint = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        uv = mesh.uv_layers.new(name="Finish")
        for face, ((hexcode, metal, rough), smooth) in zip(mesh.polygons, self.surfaces):
            face.use_smooth = smooth
            color = tuple(v / 255 for v in bytes.fromhex(hexcode)) + (1.0,)
            for i in face.loop_indices:
                tint.data[i].color_srgb = color
                uv.data[i].uv = (metal, 1 - rough)  # glTF flips V
        material = bpy.data.materials.new("ec2521" if self.name == "TailLamp" else self.name)
        material.diffuse_color = (1, 1, 1, 1)
        mesh.materials.append(material)
        obj = bpy.data.objects.new(self.name, mesh)
        obj.location = self.origin
        obj.rotation_euler.x = self.tilt
        if self.parent:
            obj.parent = bpy.data.objects[self.parent.name]
            obj.location = self.origin - self.parent.origin
        bpy.context.collection.objects.link(obj)


def circle(n):
    return [(cos(i * tau / n), sin(i * tau / n)) for i in range(n)]


def pipe(part, points, radius, surface, n=8, guide=None):
    """Parallel transport the cross section around bends, including shock coils."""
    path = list(map(Vector, points))
    sections = []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(0, i - 1)]).normalized()
        if guide is None:
            guide = d.orthogonal()
        v = d.cross(guide).normalized()
        guide = v.cross(d)
        r = radius[i] if isinstance(radius, list) else radius
        sections.append([p + r * (x * guide + y * v) for x, y in circle(n)])
    part.skin(sections, surface)


def rod(part, a, b, r, surface, n=10):
    pipe(part, [a, b], r, surface, n)


def signed_pow(x, e):
    return copysign(abs(x) ** e, x)


def loft(part, sections, surface, power=0.72, n=20):
    # y, half width, underside, top, optional lateral centre
    part.skin(
        [
            [
                (
                    (row[4] if len(row) > 4 else 0) + row[1] * signed_pow(x, power),
                    row[0],
                    (row[3] + row[2] - (row[3] - row[2]) * signed_pow(z, power)) * 0.5,
                )
                for x, z in circle(n)
            ]
            for row in sections
        ],
        surface,
    )


def oval(part, p, r, surface, n=12):
    x, y, z = p
    a, b, c = r
    loft(
        part,
        [
            (y + b * sin(t), a * cos(t), z - c * cos(t), z + c * cos(t), x)
            for t in [-1.52, -1.1, -0.6, 0, 0.6, 1.1, 1.52]
        ],
        surface,
        1,
        n,
    )


def wheel(y):
    part = Part("WheelFront" if y > 0 else "WheelRear", (0, y, R))
    w = 0.059 if y > 0 else 0.092

    def polar(x, r, a):
        return (x, y + r * cos(a), R + r * sin(a))

    def lathe(profile, surface, n=48):
        # Closed profile, traversed from left to right on the outer wall.
        part.skin(
            [[polar(x, r, tau * i / n) for x, r in reversed(profile)] for i in range(n)],
            surface,
            loop=True,
        )

    lathe(
        [
            (-w * 0.67, 0.208),
            (-w * 0.94, 0.239),
            (-w, 0.267),
            (-w * 0.86, 0.292),
            (-w * 0.59, 0.308),
            (-w * 0.30, 0.316),
            (0, R),
            (w * 0.30, 0.316),
            (w * 0.59, 0.308),
            (w * 0.86, 0.292),
            (w, 0.267),
            (w * 0.94, 0.239),
            (w * 0.67, 0.208),
        ],
        rubber,
    )
    # Chevron tread, progressively swept back at the shoulder.
    for s in (-1, 1):
        for i in range(38):
            a = tau * (i + (0 if s > 0 else 0.5)) / 38
            rows = []
            for f, r, bend in (
                (0.07, 0.318, 0),
                (0.31, 0.316, 0.04),
                (0.62, 0.306, 0.068),
                (0.87, 0.291, 0.115),
            ):
                rows.append(
                    [
                        polar(s * f * w, r + dr, a + bend + da * s)
                        for dr, da in (
                            (0.0009, -0.009),
                            (0.0009, 0.009),
                            (-0.004, 0.009),
                            (-0.004, -0.009),
                        )
                    ]
                )
            part.skin(rows, seal, False)
        x = 0.043 * s
        lathe(
            [(x - 0.004, 0.209), (x - 0.004, 0.217), (x + 0.004, 0.217), (x + 0.004, 0.209)], steel
        )
        lathe(
            [(x - 0.002, 0.202), (x - 0.002, 0.206), (x + 0.002, 0.206), (x + 0.002, 0.202)], gold
        )
    lathe([(-0.042, 0.195), (-0.042, 0.217), (0.042, 0.217), (0.042, 0.195)], frame)
    rod(part, (-0.064, y, R), (0.064, y, R), 0.058, cast, 20)
    # Five split spokes, brushed discs, rivets and vent slots.
    for i in range(5):
        a = tau * i / 5
        for s in (-1, 1):
            pipe(
                part,
                [
                    polar(0, 0.048, a),
                    polar(0, 0.099, a + 0.06 * s),
                    polar(0, 0.165, a + 0.28 * s),
                    polar(0, 0.201, a + 0.31 * s),
                ],
                [0.021, 0.018, 0.011, 0.013],
                cast,
                7,
            )
    x = 0.061
    lathe(
        [(x - 0.003, 0.095), (x - 0.003, 0.137), (x + 0.003, 0.137), (x + 0.003, 0.095)], alloy, 36
    )
    for i in range(6):
        a = tau * i / 6
        rod(part, polar(x, 0.034, a), polar(x, 0.11, a + 0.17), 0.011, cast, 6)
        rod(part, polar(0.062, 0.091, a + 0.15), polar(0.071, 0.091, a + 0.15), 0.006, gold, 6)
    for i in range(24):
        a = tau * i / 24
        rod(part, polar(0.064, 0.118, a), polar(0.065, 0.118, a), 0.006, frame, 6)
    if y < 0:
        rod(part, (-0.113, y, R), (-0.063, y, R), 0.088, alloy, 24)
        for i in range(8):
            a = tau * i / 8
            rod(part, polar(-0.114, 0.058, a), polar(-0.116, 0.058, a), 0.016, frame, 8)
    part.build()


wheel(front)
wheel(rear)
body = Part("Chassis")
paint = Part("Enamel")
fork = Part("Fork", (0, front, R))
tail = Part("TailLamp")

# Sectioned tank with a narrow waist at the saddle. Raised twin sweep lines
# and winged brass medallions wrap onto both sides.
tank = [
    (-0.094, 0.055, 0.719, 0.786),
    (-0.061, 0.10, 0.684, 0.815),
    (0.018, 0.143, 0.652, 0.867),
    (0.108, 0.18, 0.636, 0.914),
    (0.193, 0.19, 0.638, 0.939),
    (0.261, 0.185, 0.656, 0.945),
    (0.335, 0.162, 0.686, 0.931),
    (0.394, 0.117, 0.72, 0.898),
    (0.422, 0.056, 0.757, 0.863),
]
loft(paint, tank, enamel, 0.82, 32)
for side in (-1, 1):
    for h, r in ((0.09, 0.0045), (0.21, 0.002)):
        pipe(
            body,
            [
                (
                    side * width * (1 - h ** (2 / 0.82)) ** (0.82 / 2),
                    y,
                    (lo + hi + h * (hi - lo)) * 0.5,
                )
                for y, width, lo, hi in tank
            ],
            r,
            gold,
            6,
        )
    x = side * 0.19
    for offset, r, c in (
        (0, 0.049, steel),
        (0.006, 0.042, frame),
        (0.009, 0.03, gold),
        (0.012, 0.019, cast),
    ):
        rod(body, (x, 0.193, 0.801), (x + side * (0.004 + offset), 0.193, 0.801), r, c, 20)
    for i in range(3):
        rod(
            body,
            (x, 0.16, 0.804 - 0.008 * i),
            (side * (0.156 + 0.008 * i), 0.056 + 0.022 * i, 0.821 - 0.012 * i),
            0.0035,
            gold,
            6,
        )
for z, r, c in ((0.94, 0.045, seal), (0.946, 0.04, steel), (0.953, 0.03, alloy)):
    rod(body, (0, 0.23, z - 0.006), (0, 0.23, z + 0.003), r, c, 24)
rod(body, (-0.009, 0.23, 0.956), (0.009, 0.23, 0.956), 0.002, seal)

# Low scooped tuck-and-roll saddle and a raised pillion with stitched piping.
seat = [
    (-0.807, 0.066, 0.733, 0.795),
    (-0.774, 0.119, 0.724, 0.827),
    (-0.681, 0.148, 0.713, 0.838),
    (-0.49, 0.161, 0.705, 0.831),
    (-0.414, 0.154, 0.701, 0.82),
    (-0.336, 0.148, 0.688, 0.795),
    (-0.215, 0.151, 0.683, 0.778),
    (-0.146, 0.139, 0.683, 0.781),
    (-0.064, 0.12, 0.699, 0.804),
    (-0.017, 0.083, 0.724, 0.82),
]
loft(body, seat, hide, 0.57)
for s in (-1, 1):
    pipe(
        body, [(s * w * 0.94, y, 0.28 * lo + 0.72 * hi) for y, w, lo, hi in seat], 0.003, lining, 6
    )
for i in range(14):
    y = -0.742 + i * 0.047
    a, b = next((a, b) for a, b in zip(seat, seat[1:]) if a[0] <= y <= b[0])
    _, w, lo, hi = [u + (v - u) * (y - a[0]) / (b[0] - a[0]) for u, v in zip(a, b)]
    pipe(
        body,
        [
            (w * s, y, hi - (hi - lo) * 0.5 * (1 - (1 - abs(s) ** (2 / 0.57)) ** (0.57 / 2)))
            for s in [-0.94, -0.77, -0.56, 0, 0.56, 0.77, 0.94]
        ],
        0.003,
        ("2e211e", 0, 0.66),
        5,
    )
loft(
    paint,
    [
        (-0.855, 0.088, 0.663, 0.73),
        (-0.783, 0.134, 0.639, 0.756),
        (-0.613, 0.143, 0.646, 0.739),
        (-0.465, 0.126, 0.671, 0.72),
    ],
    enamel,
)
loft(
    paint,
    [
        (-0.433, 0.104, 0.594, 0.699),
        (-0.364, 0.142, 0.513, 0.706),
        (-0.222, 0.152, 0.495, 0.712),
        (-0.10, 0.143, 0.54, 0.716),
        (-0.055, 0.114, 0.671, 0.714),
    ],
    enamel,
)
for s in (-1, 1):
    x = s * 0.105
    # Tubular steel cradle and triangulated swingarm.
    pipe(
        body,
        [
            (x, -0.464, 0.708),
            (x, -0.267, 0.338),
            (x, -0.197, 0.227),
            (x, -0.143, 0.213),
            (x, 0.218, 0.213),
            (x, 0.284, 0.231),
            (x, 0.325, 0.31),
            (x, 0.394, 0.814),
        ],
        0.022,
        frame,
    )
    rod(body, (x, -0.762, 0.701), (x, 0.395, 0.778), 0.021, frame)
    rod(body, (x, -0.646, 0.699), (x, -0.736, 0.607), 0.012, steel)
    rod(body, (x, -0.37, 0.668), (x, -0.035, 0.341), 0.019, cast)
    rod(body, (s * 0.125, rear, R), (s * 0.125, -0.088, 0.367), 0.029, cast)
    rod(body, (s * 0.125, rear, R), (s * 0.125, -0.301, 0.46), 0.014, frame)
    rod(body, (s * 0.075, rear, R), (s * 0.156, rear, R), 0.02, steel, 8)
    # Rear coil-overs with a single continuous spring and preload collars.
    base = Vector((0.137 * s, -0.605, 0.33))
    axis = Vector((0.137 * s, -0.447, 0.709)) - base
    rod(body, base, base + axis, 0.016, steel)
    rod(body, base, base + 0.33 * axis, 0.027, cast)
    for u in (0.29, 0.91):
        rod(body, base + axis * u, base + axis * (u + 0.045), 0.039, alloy)
    cross = axis.normalized().cross(X)
    pipe(
        body,
        [
            base
            + axis * (0.32 + 0.60 * j / 90)
            + 0.031 * (X * cos(tau * j / 10) + cross * sin(tau * j / 10))
            for j in range(91)
        ],
        0.0065,
        steel,
        6,
    )
    # Pillion rail and separate folding footrests.
    pipe(
        body,
        [
            (0.13 * s, -0.445, 0.694),
            (0.17 * s, -0.48, 0.776),
            (0.176 * s, -0.719, 0.792),
            (0.162 * s, -0.792, 0.798),
            (0.106 * s, -0.824, 0.803),
            (0, -0.828, 0.803),
        ],
        0.011,
        steel,
    )
    rod(body, (s * 0.114, -0.356, 0.548), (s * 0.17, -0.447, 0.41), 0.015, alloy)
    rod(body, (s * 0.166, -0.447, 0.41), (s * 0.225, -0.447, 0.41), 0.016, seal)
    rod(body, (s * 0.104, -0.08, 0.317), (s * 0.247, -0.08, 0.317), 0.018, seal)
    for i in range(6):
        x = (0.18 + i * 0.012) * s
        rod(body, (x, -0.08, 0.317), (x + s * 0.006, -0.08, 0.317), 0.021, rubber)
    for i in range(3):
        rod(
            body,
            (s * 0.151, -0.284, 0.609 + i * 0.023),
            (s * 0.151, -0.17, 0.615 + i * 0.023),
            0.006,
            frame,
            6,
        )

# Exposed chain, gearbox with finned twin barrels and polished inspection covers.
for f in (-1, 1):
    rod(body, (-0.112, rear, R + f * 0.088), (-0.112, -0.11, 0.356 + f * 0.048), 0.01, cast)
rod(body, (-0.114, -0.11, 0.356), (-0.096, -0.11, 0.356), 0.052, frame, 18)
loft(
    body,
    [
        (-0.171, 0.095, 0.312, 0.416),
        (-0.108, 0.14, 0.249, 0.466),
        (0.009, 0.152, 0.234, 0.491),
        (0.149, 0.137, 0.264, 0.472),
        (0.227, 0.115, 0.318, 0.432),
    ],
    cast,
)
for s in (-1, 1):
    for y, z, r in ((-0.042, 0.365, 0.099), (0.115, 0.377, 0.061)):
        for a, b, k, c in (
            (0.087, 0.155, 1, alloy),
            (0.155, 0.164, 0.91, frame),
            (0.164, 0.171, 0.73, steel),
            (0.171, 0.175, 0.55, cast),
        ):
            rod(body, (a * s, y, z), (b * s, y, z), r * k, c, 20)
        for i in range(6):
            a = tau * i / 6
            rod(
                body,
                (0.164 * s, y + r * 0.8 * cos(a), z + r * 0.8 * sin(a)),
                (0.17 * s, y + r * 0.8 * cos(a), z + r * 0.8 * sin(a)),
                0.005,
                steel,
                6,
            )
    p = Vector((0.076 * s, 0.106, 0.411))
    axis = Vector((0, 0.23, 0.973))
    rod(body, p, p + axis * 0.226, 0.087, frame, 12)
    for i in range(9):
        h = 0.046 + 0.019 * i
        rod(body, p + axis * h, p + axis * (h + 0.007), 0.099, alloy, 12)
    rod(body, p + axis * 0.213, p + axis * 0.241, 0.089, steel, 12)
    rod(body, p + axis * 0.237, p + axis * 0.25, 0.077, cast, 12)
    pipe(
        body,
        [
            (s * 0.077, 0.181, 0.59),
            (s * 0.078, 0.247, 0.584),
            (s * 0.076, 0.297, 0.552),
            (s * 0.073, 0.309, 0.502),
            (s * 0.075, 0.303, 0.322),
            (s * 0.091, 0.276, 0.27),
            (s * 0.128, 0.19, 0.242),
            (0.158, 0.062, 0.227),
            (0.179, -0.184, 0.231),
        ],
        0.023,
        steel,
        12,
        X,
    )
# Staggered twin upswept cans with recessed baffles and rolled bright rims.
for i in range(2):
    a = Vector((0.196, -0.348 + i * 0.036, 0.283 + i * 0.102))
    b = Vector((0.216, -0.875 + i * 0.048, 0.372 + i * 0.102))
    pipe(
        body,
        [(0.179, -0.184, 0.231), (0.193, -0.262, 0.244 + i * 0.081), a],
        [0.023, 0.025, 0.041],
        steel,
        12,
    )
    axis = b - a
    for start, end, r, c in (
        (0, 1, 0.048, frame),
        (0.04, 0.086, 0.05, steel),
        (0.83, 0.892, 0.05, alloy),
        (0.956, 1.02, 0.051, steel),
        (1.02, 1.03, 0.041, seal),
        (1.03, 1.04, 0.029, alloy),
        (1.04, 1.044, 0.024, seal),
    ):
        rod(body, a + start * axis, a + end * axis, r, c, 20)
    rod(body, a + 0.08 * axis + X * 0.045, a + 0.79 * axis + X * 0.045, 0.009, alloy)


# Pressed guards with a rolled edge. The front one, the fork, bars, dials and
# headlamp all turn together about a raked line through the front axle, which
# passes through the middle of the bars.
def guard(part, y, start, end, width, c):
    rows = []
    for i in range(25):
        angle = start + (end - start) * i / 24
        profile = [
            (-1, 0.336),
            (-0.94, 0.348),
            (-0.68, 0.36),
            (0, 0.364),
            (0.68, 0.36),
            (0.94, 0.348),
            (1, 0.336),
        ]
        profile += [(u, r - 0.007) for u, r in reversed(profile)]
        rows.append(
            [(u * width, y + r * cos(angle), R + r * sin(angle)) for u, r in reversed(profile)]
        )
    part.skin(rows, c)


guard(fork, front, 0.59, 2.67, 0.078, cast)
guard(body, rear, 0.58, 2.12, 0.105, frame)
steering = Vector((0, -0.232, 0.678))
axle = Vector((0, front, R))
# The headstock stays with the frame, between two yokes across the fork.
rod(body, axle + steering * 0.75, axle + steering * 0.95, 0.032, frame, 16)
for t, r in ((0.725, 0.022), (0.975, 0.018)):
    rod(fork, axle + steering * t - X * 0.098, axle + steering * t + X * 0.098, r, alloy, 12)
for s in (-1, 1):
    origin = Vector((s * 0.098, front, R))
    for lo, hi, r, c in (
        (-0.035, 0.41, 0.031, cast),
        (0.37, 0.42, 0.034, alloy),
        (0.42, 0.77, 0.019, steel),
        (0.725, 1, 0.028, frame),
        (0.969, 1.01, 0.03, alloy),
    ):
        rod(fork, origin + steering * lo, origin + steering * hi, r, c, 12)
    rod(fork, (s * 0.068, front, R), (s * 0.131, front, R), 0.023, steel, 8)
    for i in range(8):
        j = 0.435 + i * 0.033
        pipe(
            fork,
            [origin + steering * t for t in (j, j + 0.015, j + 0.03)],
            [0.023, 0.03, 0.023],
            rubber,
            10,
        )
    rod(fork, (s * 0.083, 0.6, 0.563), (s * 0.071, 0.67, 0.658), 0.008, steel)
    for z, t in ((0.785, 0.78), (0.81, 0.92)):
        rod(body, (s * 0.105, 0.39, z), axle + steering * t, 0.02, frame)
    # Swept bars, switchgear, bar ends, mirrors, levers and cables.
    pipe(
        fork,
        [
            (0, 0.447, 0.994),
            (s * 0.115, 0.447, 0.994),
            (s * 0.19, 0.4, 1.048),
            (s * 0.238, 0.372, 1.048),
            (s * 0.363, 0.35, 1.048),
        ],
        0.015,
        steel,
        12,
        Z,
    )
    rod(fork, (s * 0.20, 0.386, 1.048), (s * 0.24, 0.372, 1.048), 0.031, frame)
    # The button on the left is the horn (hornButtons in rider.ts).
    a = Vector((s * 0.226, 0.38, 1.048))
    d = Vector((0, -0.7, 0.7))
    rod(fork, a + d * 0.036, a + d * 0.047, 0.009, red if s < 0 else steel, 12)
    rod(fork, (s * 0.24, 0.372, 1.048), (s * 0.363, 0.35, 1.048), 0.021, rubber)
    rod(fork, (s * 0.36, 0.35, 1.048), (s * 0.373, 0.347, 1.048), 0.02, steel)
    pipe(
        fork,
        [(s * 0.209, 0.393, 1.05), (s * 0.25, 0.436, 1.04), (s * 0.361, 0.405, 1.025)],
        0.006,
        steel,
    )
    pipe(
        fork,
        [
            (s * 0.203, 0.395, 1.046),
            (s * 0.158, 0.36, 0.933),
            (s * 0.085, 0.393, 0.919),
            (s * 0.082, 0.436, 0.857),
            (s * 0.109, 0.514, 0.717),
        ],
        0.005,
        seal,
    )
    pipe(
        fork,
        [(s * 0.213, 0.393, 1.05), (s * 0.246, 0.426, 1.161), (s * 0.315, 0.433, 1.204)],
        0.008,
        frame,
    )
    oval(fork, (s * 0.316, 0.438, 1.213), (0.074, 0.023, 0.052), frame)
    oval(fork, (s * 0.316, 0.426, 1.213), (0.065, 0.014, 0.043), glass)
    # Small round indicators with amber lenses.
    for part, y, z, d in ((fork, 0.56, 0.801, 1), (body, -0.806, 0.703, -1)):
        x = s * 0.186
        rod(part, (0, y, z), (x, y, z), 0.011, frame)
        rod(part, (x, y - 0.027 * d, z), (x, y + 0.025 * d, z), 0.034, cast, 14)
        rod(part, (x, y + 0.025 * d, z), (x, y + 0.039 * d, z), 0.029, amber, 14)

rod(fork, (0.079, 0.6, 0.367), (0.079, 0.586, 0.425), 0.029, gold)
pipe(fork, [(0.085, 0.586, 0.425), (0.104, 0.56, 0.67), (0.104, 0.50, 0.712)], 0.005, seal)
# Round instrument pods, headlamp and fluted reflector.
for x, r in ((-0.053, 0.052), (0.058, 0.04)):
    p = Vector((x, 0.466, 1.008))
    d = Vector((0, -0.6, 0.8))
    rod(fork, p - d * 0.052, p + d * 0.038, r, cast, 20)
    rod(fork, p + d * 0.03, p + d * 0.046, r * 1.05, steel, 20)
    rod(fork, p + d * 0.044, p + d * 0.048, r * 0.90, seal, 20)
    face = p + d * 0.049
    if x > 0:
        rod(fork, face, face + X * r * 0.63, 0.003, amber, 6)
        continue
    # The speedometer. Its needle turns about its own upright, facing the
    # rider (animateVehicle), and the scale sweeps the same 4.6 rad.
    for i in range(9):
        a = 4.6 * (i / 8 - 0.5)
        mark = sin(a) * X + cos(a) * Vector((0, 0.8, 0.6))
        rod(fork, face + mark * r * 0.68, face + mark * r * 0.84, 0.0013, lamp, 4)
    needle = Part("BikeNeedle", face + d * 0.002, -atan2(0.8, 0.6), fork)
    rod(needle, needle.origin - Z * 0.009, needle.origin + Z * r * 0.7, 0.0018, amber, 6)
    rod(needle, needle.origin, needle.origin - Y * 0.003, 0.006, steel, 12)
for a, b, r, c in (
    (0.449, 0.615, 0.119, frame),
    (0.592, 0.627, 0.126, steel),
    (0.625, 0.634, 0.115, cast),
    (0.634, 0.64, 0.107, lamp),
):
    rod(fork, (0, a, 0.91), (0, b, 0.91), r, c, 32)
for i in range(-6, 7):
    h = (0.103**2 - (i * 0.015) ** 2) ** 0.5
    rod(fork, (i * 0.015, 0.641, 0.91 - h), (i * 0.015, 0.641, 0.91 + h), 0.0016, steel, 5)
# Tail tidy, angular red lens and number plate support.
loft(
    body,
    [(-0.888, 0.089, 0.671, 0.735), (-0.849, 0.122, 0.65, 0.758), (-0.791, 0.104, 0.662, 0.731)],
    frame,
)
loft(
    tail,
    [(-0.899, 0.075, 0.695, 0.724), (-0.89, 0.098, 0.683, 0.734), (-0.875, 0.104, 0.678, 0.739)],
    red,
    0.52,
)
for s in (-1, 1):
    rod(body, (s * 0.095, -0.806, 0.681), (s * 0.075, -0.934, 0.541), 0.011, frame)
    rod(body, (s * 0.095, -0.806, 0.681), (s * 0.097, -0.916, 0.611), 0.01, cast)
loft(body, [(-0.938, 0.127, 0.524, 0.535), (-0.908, 0.127, 0.635, 0.646)], alloy, 0.21, 12)

for part in [body, paint, tail, fork, needle]:
    part.build()
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath("public/motorbike.glb"),
    export_format="GLB",
    export_vertex_color="ACTIVE",
)
