"""Run Blender in background with -P scripts/bus.py from project root."""

import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from models import (
    box,
    wheel,
    rod,
    text,
    plate,
    save,
    shell,
    mat,
    mats,
    chrome,
    rubber,
    glass,
    light,
    yellow,
    b,
    part,
)
from mathutils import Vector
from math import pi, sin, cos
from random import Random


b.ops.object.select_all(action="SELECT")
b.ops.object.delete()
red = "a73829"
ivory = "e3d3b2"
box(0, 0, 0.62, 2.24, 9.88, 0.39, rubber, 0.12)
# The belt line, roof cap and window posts are independent. Looking
# through the glass reveals the seats, straps and the opposite street.
ochre = "d6ae52"
vinyl = "4b4437"
teal = "34584e"
shell(
    [
        (0.52, 1.15, -4.98, 4.98, 0.24),
        (0.66, 1.214, -5.015, 5.015, 0.185),
        (1.59, 1.22, -5.022, 5.022, 0.17),
        (1.655, 1.22, -5.022, 5.022, 0.17),
    ],
    red,
)
shell(
    [
        (2.646, 1.221, -5.02, 5.02, 0.175),
        (2.732, 1.226, -5.022, 5.022, 0.19),
        (2.83, 1.217, -5.003, 5.003, 0.225),
        (2.956, 1.159, -4.987, 4.987, 0.235),
        (3.062, 1.049, -4.936, 4.936, 0.265),
        (3.12, 0.863, -4.853, 4.853, 0.28),
        (3.152, 0.49, -4.785, 4.785, 0.31),
    ],
    ivory,
)
shell([(2.643, 1.227, -5.024, 5.024, 0.176), (2.786, 1.229, -5.024, 5.024, 0.183)], red)
# Replace the interior part of the solid sill with window-level seatbacks.
box(0, 0, 1.657, 2.3, 9.89, 0.026, vinyl)
box(0, 0, 2.647, 2.3, 9.85, 0.028, vinyl)
for y in [-2.92, 0.24, 3.18]:
    box(0, y, 3.147, 0.85, 0.7, 0.068, chrome, 0.032)
    box(0, y, 3.182, 0.72, 0.62, 0.04, ivory)
    box(0, y, 2.62, 0.29, 0.76, 0.032, light)
# Opacity lives in the GLB so tools and browsers see the same open cabin.
pane = mat(glass)
pane.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.48
pane.surface_render_method = "BLENDED"
pane.use_backface_culling = True


# Lamps that the game switches on (vehicles/vehicle-visuals.ts finds them by
# name). The side of an indicator is the driver's.
def lamp(name, colour):
    mats[name] = mat(colour).copy()
    mats[name].name = name
    return name


indicator = {
    -1: lamp("IndicatorLeft", "a5540d"),
    1: lamp("IndicatorRight", "a5540d"),
}
reversing = lamp("ReversingLamp", "8b908f")


def window(x, y, z, w, h, side=False):
    # Radiused, pressed metal window surrounds, inset gaskets and single panes.
    def coord(u, v, d):
        if side:
            return (x + (d if x > 0 else -d), y + u, z + v)
        return (x + u, y + (d if y > 0 else -d), z + v)

    def pts(inset, d):
        a = w / 2 - inset
        c = h / 2 - inset
        r = max(0.028, 0.103 - inset)
        return [
            coord(sx * (a - r) + r * cos(t), sz * (c - r) + r * sin(t), d)
            for j, (sx, sz) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
            for t in [(j + i / 5) * pi / 2 for i in range(6)]
        ]

    loops = [
        (0, 0),
        (0.015, 0.019),
        (0.027, 0.024),
        (0.039, 0.023),
        (0.046, 0.015),
        (0.062, 0.009),
        (0.067, -0.011),
    ]
    verts = sum([pts(*q) for q in loops], [])
    faces = []
    for j in range(len(loops) - 1):
        for i in range(24):
            k = j * 24 + i
            t = j * 24 + (i + 1) % 24
            faces.append((k, t, t + 24, k + 24))
    faces.append(tuple(range(len(verts) - 24, len(verts))))
    if (side and x < 0) or (not side and y > 0):
        faces = [f[::-1] for f in faces]
    mesh = b.data.meshes.new("Window reveals")
    mesh.from_pydata(verts, [], faces)
    for color in (rubber, chrome, glass):
        mesh.materials.append(mat(color))
    for poly in mesh.polygons:
        poly.material_index = (
            2 if poly.index == len(faces) - 1 else int(poly.index // 24 in (1, 2, 3))
        )
    ob = b.data.objects.new("Window frame", mesh)
    b.context.collection.objects.link(ob)


def rear(y):
    """The back: the stripes come round from the sides, one half of the window
    is the emergency exit, and the lamps stand in a column at each corner."""
    for z, h, colour in ((1.48, 0.146, "deb74a"), (1.32, 0.113, "365d42")):
        shell(
            [(z + a * h / 2, 1.231, -5.033, -4.62, 0.181) for a in (-1, 1)],
            colour,
        )
    for h in (1.68, 1.83, 1.98):
        rod((-1.1, y - 0.069, h), (1.1, y - 0.069, h), 0.016, chrome)
    text("4382 / C", y - 0.0175, 1.477, 0.103, vinyl)
    b.context.object.location.x = -0.82

    # The exit is hung from the top and opens with the red lever.
    for x in (0.15, 0.94):
        box(x, y - 0.02, 2.69, 0.13, 0.03, 0.05, chrome, 0.008)
        rod((x - 0.07, y - 0.036, 2.672), (x + 0.07, y - 0.036, 2.672), 0.012, chrome)
    text("EMERGENCY  EXIT", y - 0.008, 2.725, 0.062, ivory)
    b.context.object.location.x = 0.545
    box(0.545, y - 0.035, 1.6, 0.2, 0.03, 0.06, chrome, 0.01)
    rod((0.6, y - 0.05, 1.6), (0.6, y - 0.075, 1.6), 0.02, chrome)
    rod((0.62, y - 0.075, 1.6), (0.47, y - 0.075, 1.6), 0.014, "c4261c")

    # The route again, in a box of its own on the dome.
    box(0, y + 0.035, 2.892, 0.6, 0.103, 0.3, chrome, 0.04)
    box(0, y, 2.896, 0.54, 0.04, 0.246, rubber)
    text("124", y - 0.026, 2.898, 0.2, ivory)

    # Boot lid: a pressed panel with its hinges, catch and enamel plaque.
    box(0, y - 0.002, 1.056, 1.42, 0.03, 0.388, vinyl, 0.012)
    box(0, y - 0.012, 1.056, 1.394, 0.03, 0.362, red, 0.014)
    for x in (-0.5, 0.5):
        box(x, y - 0.024, 1.232, 0.12, 0.024, 0.05, chrome, 0.006)
    box(0, y - 0.022, 1.075, 1.02, 0.03, 0.25, vinyl, 0.014)
    box(0, y - 0.03, 1.075, 0.98, 0.034, 0.212, ivory, 0.014)
    text("B.E.S.T.", y - 0.049, 1.07, 0.19, red)
    rod((0.6, y - 0.03, 0.93), (0.6, y - 0.05, 0.93), 0.032, chrome)
    box(0.6, y - 0.056, 0.93, 0.016, 0.014, 0.056, chrome, 0.004)

    # Stop, turn and reversing lamps, with a reflector underneath.
    for j in (-1, 1):
        box(j * 0.94, y, 0.985, 0.205, 0.095, 0.56, rubber, 0.03)
        for z, colour in ((1.165, "ec2521"), (0.99, indicator[j]), (0.83, reversing)):
            rod((j * 0.94, y - 0.02, z), (j * 0.94, y - 0.058, z), 0.082, chrome)
            rod((j * 0.94, y - 0.03, z), (j * 0.94, y - 0.072, z), 0.07, colour)
        box(j * 0.94, y - 0.05, 0.733, 0.15, 0.012, 0.03, "8f1712", 0.003)

    # Silencer pipe, and an eye to be towed by.
    rod((0.62, y + 0.4, 0.4), (0.62, y - 0.07, 0.4), 0.045, vinyl)
    rod((0.62, y - 0.066, 0.4), (0.62, y - 0.074, 0.4), 0.034, rubber)
    for x in (-0.05, 0.05):
        box(x, y - 0.12, 0.56, 0.022, 0.09, 0.09, vinyl, 0.008)
    rod((-0.08, y - 0.135, 0.56), (0.08, y - 0.135, 0.56), 0.014, chrome)


for s in (-1, 1):
    x = s * 1.22
    box(x, 0, 1.48, 0.024, 9.8, 0.146, "deb74a")
    box(x, 0, 1.32, 0.028, 9.8, 0.113, "365d42")
    for h in (0.735, 1.599, 2.767):
        box(x, 0, h, 0.046, 9.81, 0.037, chrome)
    for a in [-1, 1]:
        box(1.106 * s, a * 4.902, 2.148, 0.227, 0.234, 1.043, red, 0.081)
    rod((s * 0.436, -4.81, 2.47), (s * 0.436, 4.81, 2.47), 0.024, chrome)
    for i in range(10):
        y = -4.365 + 0.97 * i
        door = s == -1 and i in (1, 9)
        box(x - s * 0.041, y - 0.485, 2.155, 0.082, 0.091, 1.058, red)
        if i == 9:
            box(x - s * 0.041, y + 0.485, 2.155, 0.082, 0.091, 1.058, red)
        for j in [-0.232, 0.232] if door else [0]:
            window(x, y + j, 2.155, 0.46 if door else 0.943, 1.062, True)
            if door:
                box(x + s * 0.026, y + j, 1.035, 0.064, 0.452, 1.212, rubber)
                box(x + s * 0.056, y + j, 1.111, 0.04, 0.398, 0.969, red)
                box(x + s * 0.052, y + j, 0.43, 0.187, 0.464, 0.071, chrome)
        if not door:
            for h in (1.772, 1.874, 2.399):
                rod(
                    (x + s * 0.036, y - 0.454, h),
                    (x + s * 0.036, y + 0.454, h),
                    0.014,
                    chrome,
                )
            box(x + s * 0.004, y + 0.04, 2.143, 0.024, 0.022, 0.966, chrome, 0.003)
            box(x + s * 0.016, y - 0.484, 1.071, 0.008, 0.014, 0.503, vinyl, 0)
            box(x + s * 0.019, y - 0.484, 1.601, 0.012, 0.037, 0.046, chrome, 0.003)
            # Leaning paired seats and curved passenger grab rails.
            seat_y = y - 0.203
            # The driver sits by himself, far enough back to reach the wheel.
            if s == 1 and i == 9:
                box(0.78, 3.845, 1.86, 0.5, 0.11, 0.5, vinyl, 0.05).rotation_euler.x = (
                    0.146
                )
                continue
            box(
                s * 0.803,
                seat_y,
                1.783,
                0.687,
                0.107,
                0.452,
                teal if i % 3 else vinyl,
                0.047,
            ).rotation_euler.x = 0.146
            rod(
                (s * 0.474, seat_y - 0.04, 2.021),
                (s * 1.13, seat_y - 0.04, 2.021),
                0.018,
                chrome,
            )
            if i % 2:
                rod((s * 0.46, seat_y, 1.63), (s * 0.46, seat_y, 2.679), 0.023, ochre)
            else:
                rod((s * 0.436, y, 2.47), (s * 0.436, y, 2.29), 0.016, vinyl)
                for a in [-1, 1]:
                    rod(
                        (s * 0.436, y, 2.29),
                        (s * 0.436, y + a * 0.085, 2.166),
                        0.013,
                        ochre,
                    )
                rod(
                    (s * 0.436, y - 0.085, 2.166),
                    (s * 0.436, y + 0.085, 2.166),
                    0.014,
                    ochre,
                )
    for y in [-4.44, -2.06, 2.03, 4.24]:
        box(x + s * 0.024, y, 0.863, 0.026, 0.144, 0.073, rubber, 0.009)
        box(x + s * 0.04, y, 0.863, 0.02, 0.12, 0.046, ochre, 0.008)
    for y in [-4.635, 4.635]:
        box(x + s * 0.01, y, 2.707, 0.021, 0.168, 0.068, indicator[s], 0.007)
    for y in (-3.15, 2.98):
        wheel(s * 1.159, y, s, 0.497)
        for k in range(14):
            a = k * pi / 14
            e = a + pi / 14
            rod(
                (s * 1.245, y + 0.551 * cos(a), 0.49 + 0.551 * sin(a)),
                (s * 1.245, y + 0.551 * cos(e), 0.49 + 0.551 * sin(e)),
                0.036,
                rubber,
            )
        box(s * 1.095, y - 0.569, 0.41, 0.269, 0.04, 0.49, rubber)
    for i in range(3):
        box(s * 1.223, 0, 0.92 + i * 0.089, 0.023, 4.67, 0.022, "743028")
    box(s * 1.16, 4.78, 2.59, 0.56, 0.05, 0.044, rubber)
    box(s * 1.433, 4.78, 2.415, 0.134, 0.125, 0.386, rubber, 0.052)
    # Enamel fleet plaque, side louvres and opening tool lockers.
    box(x + s * 0.042, 0, 1.423, 0.046, 1.384, 0.429, vinyl, 0.021)
    box(x + s * 0.05, 0, 1.423, 0.06, 1.32, 0.385, ivory, 0.03)
    for side in [-1, 1]:
        for z in [1.298, 1.546]:
            rod(
                (x + s * 0.078, side * 0.589, z),
                (x + s * 0.087, side * 0.589, z),
                0.014,
                chrome,
            )
    for y in [-1.73, 1.67]:
        box(x + s * 0.019, y, 1.146, 0.022, 0.146, 0.051, vinyl, 0.009)
        box(x + s * 0.031, y, 1.15, 0.017, 0.119, 0.019, chrome, 0.006)
    box(x + s * 0.016, -4.454, 1.01, 0.025, 0.681, 0.407, vinyl, 0.01)
    for k in range(7):
        box(x + s * 0.033, -4.454, 0.84 + k * 0.056, 0.037, 0.648, 0.039, red, 0.007)
    for y in [-2.93, 3.13]:
        text("4382 / C", y, 1.477, 0.103, vinyl)
        badge = b.context.object
        badge.location.x = x + s * 0.019
        badge.rotation_euler.z = s * pi / 2
    # Small flaked edges on the skirt and a row of raised rivets.
    rng = Random(87 + s)
    verts = []
    faces = []

    def patch(y, z, w, h, x):
        i = len(verts)
        verts.extend(
            [
                (x, y - w, z - h * 0.58),
                (x, y + w * 0.63, z - h),
                (x, y + w, z + h * 0.45),
                (x, y - w * 0.86, z + h),
            ]
        )
        faces.append((i, i + 1, i + 2, i + 3) if s > 0 else (i + 3, i + 2, i + 1, i))

    for k in range(180):
        yy = rng.uniform(-4.74, 4.74)
        if min(abs(yy + 3.15), abs(yy - 2.98)) < 0.59:
            continue
        patch(
            yy,
            0.634 + 0.16 * rng.random() ** 3,
            0.004 + rng.random() ** 3 * 0.041,
            0.002 + rng.random() * 0.006,
            s * 1.218,
        )
    for k in range(63):
        patch(-4.65 + 0.15 * k, 1.578, 0.007, 0.007, s * 1.222)
    mesh = b.data.meshes.new("Skirt wear")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat(vinyl))
    mesh.materials.append(mat(chrome))
    for poly in list(mesh.polygons)[-63:]:
        poly.material_index = 1
    ob = b.data.objects.new("Skirt wear", mesh)
    b.context.collection.objects.link(ob)
    text("B.E.S.T.", 0, 1.42, 0.265, red)
    o = b.context.object
    o.location.x = x + s * 0.085
    o.rotation_euler.z = s * pi / 2
    if s == 1:
        # The cab: a cowl under the windscreen, the wheel on its column and a
        # half-height bulkhead between the driver and the front bench. The
        # wheel is where vehicles/cabin-layout.ts has it.
        box(0.72, 4.8, 1.745, 0.84, 0.26, 0.19, vinyl, 0.05)
        box(0.78, 4.71, 1.862, 0.36, 0.13, 0.09, rubber, 0.03)
        centre = Vector((0.78, 4.57, 1.86))
        axis = Vector((0, -cos(0.6), sin(0.6)))
        b.ops.mesh.primitive_torus_add(
            major_radius=0.172,
            minor_radius=0.014,
            major_segments=32,
            minor_segments=6,
            location=centre,
            rotation=(pi / 2 - 0.6, 0, 0),
        )
        part(rubber, 0)
        rod(centre - axis * 0.2, centre + axis * 0.02, 0.024, rubber, 0.04)
        for a in (0.1, pi - 0.1, -pi / 2):
            out = Vector((cos(a), sin(a) * sin(0.6), sin(a) * cos(0.6)))
            rod(centre, centre + out * 0.168, 0.013, rubber)
        box(0.8, 3.74, 1.79, 0.72, 0.03, 0.25, teal, 0.01)
        for h in (1.95, 2.12, 2.29):
            rod((0.45, 3.74, h), (1.15, 3.74, h), 0.012, chrome)
        rod((0.45, 3.74, 1.66), (0.45, 3.74, 2.64), 0.018, ochre)
        # Across the aisle, a panel ahead of the bench keeps it off the step.
        box(-0.788, 3.94, 1.766, 0.704, 0.04, 0.26, teal, 0.008)
        rod((-0.436, 3.94, 1.66), (-0.436, 3.94, 2.47), 0.016, ochre)
        for h in (1.895, 1.99):
            rod((-0.436, 3.94, h), (-1.14, 3.94, h), 0.016, chrome)
    y = 5.018 * s
    box(0, y, 2.144, 0.084, 0.073, 1.034, red)
    box(0, y, 1.599, 2.23, 0.052, 0.041, chrome)
    for j in [-1, 1]:
        window(j * 0.544, y, 2.149, 1.08, 1.062)
        if s < 0:
            continue
        box(j * 0.938, y, 0.935, 0.41, 0.095, 0.23, rubber)
        for u in (0.855, 1.021):
            rod((u * j, y, 0.94), (u * j, y + 0.07, 0.94), 0.074, light)
        box(j * 0.98, y + 0.012, 1.12, 0.21, 0.05, 0.1, rubber, 0.014)
        box(j * 0.98, y + 0.034, 1.12, 0.176, 0.028, 0.068, indicator[j], 0.01)
    if s > 0:
        for j in (-1, 1):
            # Wipers, parked along the foot of the glass.
            rod((j * 0.8, y + 0.03, 1.6), (j * 0.8, y + 0.07, 1.6), 0.026, rubber)
            rod(
                (j * 0.8, y + 0.062, 1.6), (j * 0.53, y + 0.056, 1.715), 0.011, rubber
            )
            rod(
                (j * 0.2, y + 0.044, 1.694), (j * 0.86, y + 0.044, 1.736), 0.011, rubber
            )
        # The blind with the route and where it ends.
        box(0, y - 0.035, 2.882, 2.06, 0.103, 0.372, chrome, 0.048)
        box(0, y, 2.888, 1.988, 0.04, 0.324, rubber)
        text("124   COLABA DEPOT", y + 0.026, 2.89, 0.162, ivory, s)
        for k in range(6):
            box(0, y, 1.055 + k * 0.057, 1.24, 0.046, 0.036, rubber)
    else:
        rear(y)
    box(0, y + s * 0.081, 0.599, 2.346, 0.053, 0.064, chrome)
    box(0, y, 0.58, 2.454, 0.196, 0.222, rubber, 0.06)
    plate(y + s * 0.09, 0.782, s, "MH 01 LA 4382")
save("best")
