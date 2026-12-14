import bpy, math, os
from mathutils import Vector

b = bpy
mats = {}


def mat(c):
    if c not in mats:
        m = b.data.materials.new(c)
        m.diffuse_color = tuple((v / 255) ** 2.2 for v in bytes.fromhex(c)) + (1,)
        m.metallic = 0.65 if c in [chrome, glass, paint] else 0.13
        m.roughness = 0.18 if c in [chrome, glass, paint, yellow] else 0.55
        m.use_nodes = True
        shader = m.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = m.diffuse_color
        shader.inputs["Roughness"].default_value = m.roughness
        shader.inputs["Metallic"].default_value = m.metallic
        mats[c] = m
    return mats[c]


chrome, glass, paint, yellow, rubber, red, light = (
    "bac2bf",
    "324859",
    "191c22",
    "ffb600",
    "19181b",
    "ec2521",
    "fff2d5",
)


def part(c, r):
    o = b.context.object
    o.data.materials.append(mat(c))
    if r:
        mod = o.modifiers.new("rolled edge", "BEVEL")
        mod.width = r
        mod.segments = 3 if r > 0.018 else 1
        o.modifiers.new("normals", "WEIGHTED_NORMAL")
    return o


def box(x, y, z, w, d, h, c, r=0.015):
    b.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    o = b.context.object
    o.dimensions = (w, d, h)
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return part(c, r)


def rod(a, e, r, c, r2=None):
    v = Vector(e) - Vector(a)
    b.ops.mesh.primitive_cone_add(
        vertices=24 if r > 0.09 else 10,
        radius1=r,
        radius2=r2 or r,
        depth=v.length,
        location=(Vector(a) + Vector(e)) / 2,
    )
    o = part(c, min(0.008, r * 0.2))
    o.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    return o


# Rounded horizontal sections describe the changing width and rake of each panel.
def shell(rows, c):
    vertices = []
    faces = []
    n = 28
    for z, w, back, front, r in rows:
        for j, (x, y) in enumerate(
            [
                (w - r, front - r),
                (-w + r, front - r),
                (-w + r, back + r),
                (w - r, back + r),
            ]
        ):
            for i in range(7):
                a = (j + i / 6) * math.pi / 2
                vertices.append((x + math.cos(a) * r, y + math.sin(a) * r, z))
        k = len(vertices) - n
        if k:
            for i in range(n):
                a = k + i
                e = k + (i + 1) % n
                faces.append((a - n, e - n, e, a))
    faces.extend([tuple(reversed(range(n))), tuple(range(k, k + n))])
    mesh = b.data.meshes.new("coachwork")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(mat(c))
    for p in list(mesh.polygons)[:-2]:
        p.use_smooth = True
    o = b.data.objects.new("shell", mesh)
    b.context.collection.objects.link(o)
    return o


def wheel(x, y, s, r=0.318):
    before = set(b.context.scene.objects)
    z = r
    a = Vector((x, y, z))

    def disc(off, dep, radius, c):
        t = a + Vector((off * s, 0, 0))
        rod(t, t + Vector((dep * s, 0, 0)), radius * r, c)

    disc(-0.095, 0.19, 1, rubber)
    disc(0.095, 0.006, 0.87, "27282a")
    disc(0.101, 0.012, 0.651, chrome)
    disc(0.113, 0.01, 0.596, "515356")
    disc(0.123, 0.018, 0.35, chrome)
    for i in range(10):
        t = i * math.pi / 5
        box(
            x + s * 0.126,
            y + 0.46 * r * math.sin(t),
            z + 0.46 * r * math.cos(t),
            0.017,
            0.019,
            0.32 * r,
            chrome,
            0.006,
        ).rotation_euler.x = -t
    for i in range(5):
        t = i * math.tau / 5
        p = Vector(
            (x + s * 0.14, y + 0.22 * r * math.sin(t), z + 0.22 * r * math.cos(t))
        )
        rod(p, p + Vector((s * 0.012, 0, 0)), 0.012, "424242")
    # Each wheel turns about its axle. Bake rim and tyre colours into one draw call.
    b.ops.object.select_all(action="DESELECT")
    for o in set(b.context.scene.objects) - before:
        o.select_set(True)
    b.context.view_layer.objects.active = o
    b.ops.object.convert(target="MESH")
    b.ops.object.join()
    o = b.context.object
    b.context.scene.cursor.location = a
    b.ops.object.origin_set(type="ORIGIN_CURSOR")
    b.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.name = "Wheel"
    colors = o.data.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
    for p in o.data.polygons:
        tint = o.data.materials[p.material_index].diffuse_color
        for i in p.loop_indices:
            colors.data[i].color = tint
    o.data.materials.clear()
    o.data.materials.append(mat("ffffff"))


def text(label, y, z, size, c, side=-1):
    b.ops.object.text_add(
        location=(0, y, z), rotation=(math.pi / 2, 0, math.pi if side == 1 else 0)
    )
    o = part(c, 0)
    o.data.align_x = "CENTER"
    o.data.align_y = "CENTER"
    o.data.body = label
    o.data.size = size
    o.data.extrude = 0.0018


def plate(y, z, s, number):
    box(0, y, z, 0.536, 0.032, 0.14, rubber, 0.014)
    box(0, y + s * 0.017, z, 0.51, 0.012, 0.116, "e9a618", 0.006)
    text(number, y + s * 0.025, z, 0.076, "15130f", s)


def save(n):
    b.ops.object.select_all(action="DESELECT")
    for o in b.context.scene.objects:
        if not o.name.startswith(("Wheel", "RoofRack")):
            o.select_set(True)
    b.context.view_layer.objects.active = next(
        o for o in b.context.selected_objects if o.type == "MESH"
    )
    b.ops.object.convert(target="MESH")
    b.ops.object.join()
    b.ops.object.transform_apply(location=True, rotation=True, scale=True)
    b.ops.export_scene.gltf(
        filepath=os.path.abspath("public/" + n + ".glb"),
        export_format="GLB",
        export_vertex_color="ACTIVE",
    )
    b.ops.object.select_all(action="SELECT")
    b.ops.object.delete()


if __name__ == "__main__":
    b.ops.object.select_all(action="SELECT")
    b.ops.object.delete()
    paint = "24262a"
    glass = "43545a"
    yellow = "e6a21a"
    chrome = "a9aaab"
    body = shell(
        [
            (0.224, 0.762, -1.96, 1.98, 0.27),
            (0.29, 0.834, -2.068, 2.085, 0.258),
            (0.438, 0.867, -2.127, 2.137, 0.255),
            (0.54, 0.876, -2.129, 2.139, 0.25),
            (0.61, 0.86, -2.083, 2.104, 0.233),
            (0.798, 0.867, -2.055, 2.053, 0.204),
            (0.875, 0.852, -2.042, 2.011, 0.204),
            (0.93, 0.796, -1.997, 1.861, 0.207),
            (0.982, 0.721, -1.791, 1.264, 0.239),
            (1.002, 0.696, -1.41, 1.11, 0.24),
        ],
        paint,
    )
    for y in [-1.34, 1.353]:
        b.ops.mesh.primitive_cylinder_add(
            vertices=48,
            radius=0.366,
            depth=2.25,
            location=(0, y, 0.316),
            rotation=(0, math.pi / 2, 0),
        )
        cutter = b.context.object
        m = body.modifiers.new("wheel arch", "BOOLEAN")
        m.object = cutter
        m.operation = "DIFFERENCE"
        b.context.view_layer.objects.active = body
        b.ops.object.modifier_apply(modifier=m.name)
        b.data.objects.remove(cutter, do_unlink=True)
        for s in [-1, 1]:
            wheel(s * 0.749, y, s)
            box(s * 0.709, y - 0.33, 0.225, 0.21, 0.018, 0.219, rubber)
            for i in range(12):

                def edge(t):
                    return (s * 0.869, y + 0.365 * math.cos(t), 0.316 + 0.365 * math.sin(t))

                rod(edge(math.pi * i / 12), edge(math.pi * (i + 1) / 12), 0.012, "494b4f")
    shell(
        [
            (0.925, 0.813, -1.578, 1.337, 0.195),
            (0.981, 0.809, -1.558, 1.312, 0.194),
            (1.41, 0.687, -1.065, 0.697, 0.19),
            (1.456, 0.665, -0.982, 0.624, 0.194),
        ],
        glass,
    )
    shell(
        [
            (1.404, 0.693, -1.088, 0.71, 0.165),
            (1.438, 0.704, -1.051, 0.688, 0.18),
            (1.48, 0.68, -1.02, 0.645, 0.21),
            (1.509, 0.582, -0.94, 0.58, 0.263),
            (1.522, 0.49, -0.837, 0.473, 0.245),
        ],
        yellow,
    )
    for s in [-1, 1]:
        for a, e, r in [
            ((-1.518, 0.953), (-1.02, 1.435), 0.067),
            ((1.265, 0.948), (0.665, 1.429), 0.043),
            ((-0.132, 0.948), (-0.179, 1.441), 0.05),
            ((-1.104, 0.953), (-0.802, 1.425), 0.021),
        ]:
            rod(
                (s * 0.789, a[0], a[1]),
                (s * 0.67, e[0], e[1]),
                r,
                yellow if r > 0.052 else paint,
            )
        rod((s * 0.812, -1.411, 0.947), (s * 0.812, 1.204, 0.947), 0.016, chrome)
        for y in [-1.12, -0.132, 1.06]:
            rod((s * 0.878, y, 0.57), (s * 0.849, y, 0.902), 0.007, "090909")
            if y < 1:
                box(s * 0.87, y + 0.139, 0.827, 0.04, 0.183, 0.033, chrome, 0.014)
        box(s * 0.875, 0, 0.539, 0.018, 2.0, 0.05, rubber)
        box(s * 0.872, 0, 0.563, 0.018, 2.0, 0.011, chrome, 0.004)
        rod((s * 0.775, 0.985, 0.982), (s * 0.936, 0.91, 1.048), 0.027, paint)
        box(s * 0.949, 0.92, 1.068, 0.201, 0.132, 0.115, paint, 0.054)
        box(s * 0.949, 0.854, 1.068, 0.166, 0.011, 0.073, chrome, 0.005)
        box(0, s * 2.127, 0.473, 1.43, 0.049, 0.074, rubber, 0.028)
        box(0, s * 2.152, 0.499, 1.34, 0.018, 0.018, chrome, 0.007)
        box(s * 0.589, -2.064, 0.767, 0.428, 0.067, 0.174, "430d0b", 0.038)
        box(s * 0.589, -2.099, 0.78, 0.391, 0.02, 0.113, "a71512", 0.01)
        for j in range(6):
            box(s * 0.589, -2.111, 0.734 + j * 0.017, 0.376, 0.005, 0.005, "e83727", 0.002)
        box(s * 0.468, -2.117, 0.737, 0.116, 0.009, 0.037, light, 0.004)
        box(s * 0.708, -2.116, 0.809, 0.117, 0.008, 0.038, "da6523", 0.003)
        box(s * 0.59, 2.066, 0.747, 0.409, 0.086, 0.171, chrome, 0.036)
        for x in [0.49, 0.659]:
            rod((s * x, 2.098, 0.76), (s * x, 2.116, 0.76), 0.067, light)
        box(s * 0.549, 2.107, 0.399, 0.203, 0.05, 0.058, light)
        # Rubber windscreen gasket, brightwork, wipers and a split sun visor.
        rod((s*.587,1.298,.979),(s*.506,.692,1.414),.016,rubber)
        rod((s*.595,1.302,.974),(s*.506,.695,1.412),.006,chrome)
        rod((s*.659,-1.572,.978),(s*.558,-1.067,1.421),.011,rubber)
        rod((s*.33,1.31,.988),(s*.33-.18,1.225,1.064),.008,rubber)
        rod((s*.33-.33,1.239,1.054),(s*.33+.072,1.201,1.08),.008,rubber)
        box(s*.34,.537,1.376,.412,.05,.082,rubber,.02)
        # Two front seats, headrests and door cards visible through the glass.
        box(s*.362,-.222,1.073,.548,.169,.333,rubber,.073).rotation_euler.x=.19
        box(s*.362,-.271,1.281,.273,.111,.151,rubber,.048)
        box(s*.362,-1.01,1.126,.284,.119,.124,rubber,.042)
        box(s*.74,-.109,1.01,.032,2.21,.076,rubber,.012)
        for x in [.49,.659]:
            rod((s*x,2.103,.76),(s*x,2.115,.76),.083,rubber)
            rod((s*x,2.114,.76),(s*x,2.119,.76),.075,chrome)
            rod((s*x,2.119,.76),(s*x,2.122,.76),.058,light)
            for i in range(-3,4):
                rod((s*x+i*.014,2.123,.723),(s*x+i*.014,2.123,.797),.002,chrome)
        box(s*.63,2.094,.611,.192,.047,.055,"da6523",.009)
        box(s*.628,2.118,.611,.052,.006,.048,light,.004)
        rack_start=set(b.context.scene.objects)
        for y in [-0.746, 0.395]:
            rod((s * 0.55, y, 1.48), (s * 0.55, y, 1.58), 0.016, chrome)
        rod((s * 0.55, -0.86, 1.566), (s * 0.55, 0.48, 1.566), 0.018, chrome)
        rod((s * 0.55, -0.86, 1.645), (s * 0.55, 0.48, 1.645), 0.011, chrome)
        for j in range(5):
            y = -0.86 + j * 0.335
            rod((s * 0.55, y, 1.566), (s * 0.55, y, 1.645), 0.01, chrome)
        for o in set(b.context.scene.objects)-rack_start: o.name="RoofRack"
    box(0,.806,.993,1.352,.413,.099,rubber,.041)
    box(0,-1.14,1.007,1.362,.514,.094,rubber,.038)
    box(0,.6,1.318,.228,.041,.064,rubber,.015)
    box(0,.59,1.376,.024,.024,.123,rubber,.008)
    box(0,2.114,.739,.8,.054,.217,rubber,.014)
    box(0,2.167,.739,.092,.016,.068,chrome,.01)
    box(0,2.179,.739,.071,.013,.048,"430d0b",.008)
    for j in range(6):
        box(0, 2.144, 0.66 + j * 0.03, 0.74, 0.025, 0.013, chrome, 0.005)
    rack_start=set(b.context.scene.objects)
    for i in range(6):
        box(0, -0.86 + i * 0.268, 1.56, 1.12, 0.023, 0.023, chrome, 0.008)
    for o in set(b.context.scene.objects)-rack_start: o.name="RoofRack"
    for i in range(7):
        box(
            0,
            -1.531 + i * 0.057,
            1.013 + i * 0.05,
            1.15 - i * 0.03,
            0.008,
            0.005,
            "555049",
            0.001,
        )
    rod((-0.58, -2.07, 0.27), (-0.58, -2.152, 0.27), 0.039, chrome)
    rod((-0.58, -2.152, 0.27), (-0.58, -2.153, 0.27), 0.031, rubber)
    box(0, -2.073, 0.829, 0.686, 0.038, 0.026, chrome)
    box(0, -2.066, 0.733, 0.593, 0.089, 0.165, paint)
    text("S A G A R", -2.087, 0.885, 0.046, chrome)
    plate(-2.114, 0.727, -1, "MH 04 AT 8351")
    plate(2.163, 0.532, 1, "MH 04 AT 8351")
    rack_start=set(b.context.scene.objects)
    box(0, 0.44, 1.627, 0.39, 0.151, 0.147, yellow, 0.027)
    text("TAXI", 0.361, 1.631, 0.101, rubber)
    text("TAXI", 0.519, 1.631, 0.101, rubber, 1)
    b.ops.object.select_all(action="DESELECT")
    for o in b.context.scene.objects:
        if o.name.startswith("RoofRack") or o not in rack_start: o.select_set(True)
    b.context.view_layer.objects.active=next(o for o in b.context.selected_objects if o.type=="MESH")
    b.ops.object.convert(target="MESH")
    b.ops.object.join()
    b.context.object.name="RoofRack"
    b.ops.object.transform_apply(location=True,rotation=True,scale=True)
    save("kaali")
    # Auto rickshaw with a rolled canvas hood and tubular cabin frame
    shell(
        [
            (0.235, 0.598, -1.297, 0.851, 0.187),
            (0.36, 0.723, -1.374, 0.91, 0.205),
            (0.57, 0.731, -1.38, 0.925, 0.205),
            (0.627, 0.688, -1.325, 0.91, 0.18),
        ],
        paint,
    )
    shell(
        [
            (0.52, 0.712, -1.386, -0.672, 0.13),
            (0.99, 0.728, -1.383, -0.694, 0.155),
            (1.106, 0.698, -1.344, -0.712, 0.15),
        ],
        paint,
    )
    shell(
        [
            (1.025, 0.734, -1.39, -0.74, 0.144),
            (1.667, 0.714, -1.318, -0.799, 0.166),
            (1.814, 0.653, -1.244, -0.825, 0.163),
        ],
        rubber,
    )
    shell(
        [
            (1.68, 0.762, -1.353, 1.074, 0.19),
            (1.786, 0.765, -1.329, 1.049, 0.18),
            (1.891, 0.692, -1.267, 0.984, 0.244),
            (1.94, 0.548, -1.17, 0.89, 0.247),
            (1.959, 0.395, -1.01, 0.71, 0.24),
        ],
        rubber,
    )
    shell(
        [(1.668, 0.766, -1.355, 1.079, 0.19), (1.739, 0.764, -1.352, 1.081, 0.19)], yellow
    )
    shell(
        [
            (0.53, 0.602, 0.721, 1.291, 0.18),
            (0.934, 0.691, 0.741, 1.266, 0.183),
            (1.12, 0.686, 0.764, 1.204, 0.196),
        ],
        yellow,
    )
    shell([(1.108, 0.674, 0.872, 1.204, 0.151), (1.69, 0.637, 0.814, 1.066, 0.115)], glass)
    box(0, -1.361, 1.382, 0.97, 0.054, 0.403, paint, 0.026).rotation_euler.x = -0.108
    box(0, -1.391, 1.382, 0.882, 0.028, 0.333, glass, 0.013).rotation_euler.x = -0.108
    for i in range(6):
        box(0, -1.394, 0.539 + i * 0.044, 0.761, 0.016, 0.018, rubber, 0.006)
    box(0, -0.62, 0.783, 1.28, 0.49, 0.182, "623e28", 0.078)
    box(0, -0.795, 0.975, 1.23, 0.15, 0.31, "623e28", 0.068)
    box(0, 0.24, 0.795, 0.58, 0.44, 0.383, paint, 0.075)
    for s in [-1, 1]:
        wheel(0.669 * s, -0.803, s, 0.266)
        for y in [-0.733, 0.146, 0.899]:
            rod((0.669 * s, y, 0.564), (0.669 * s, y, 1.741), 0.024, chrome)
        rod((0.69 * s, -0.73, 0.778), (0.69 * s, 0.15, 0.778), 0.021, chrome)
        box(s * 0.69, -0.263, 0.65, 0.06, 0.82, 0.241, paint, 0.029)
        box(s * 0.69, -0.263, 0.758, 0.063, 0.82, 0.021, yellow)
        box(s * 0.72, 0.42, 0.303, 0.143, 0.559, 0.044, chrome)
        box(s * 0.526, -1.382, 0.779, 0.12, 0.057, 0.283, chrome)
        for j, c in enumerate([light, red, yellow]):
            box(s * 0.526, -1.413, 0.697 + j * 0.083, 0.101, 0.024, 0.074, c)
        rod((s * 0.44, 1.216, 0.871), (s * 0.44, 1.298, 0.871), 0.129, chrome)
        rod((s * 0.44, 1.298, 0.871), (s * 0.44, 1.31, 0.871), 0.1, light)
        rod((s * 0.61, 1.06, 1.128), (s * 0.85, 1.04, 1.354), 0.013, chrome)
        box(s * 0.85, 1.039, 1.34, 0.137, 0.1, 0.211, rubber, 0.045)
        rod((s * 0.12, 1.093, 0.29), (s * 0.12, 0.951, 0.738), 0.029, chrome)
    wheel(0, 1.09, 1, 0.272)
    plate(-1.399, 0.91, -1, "MH 02 CT 5214")
    text("M U M B A I", -1.398, 1.093, 0.06, chrome)
    save("auto")
