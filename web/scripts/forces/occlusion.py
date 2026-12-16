"""Short-range ambient occlusion for seams and layered equipment, run in Blender."""

import sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from math import cos, sin, sqrt

path = sys.argv[-1]
with np.load(path) as data:
    pos, normals, faces = data["p"], data["n"], data["f"]
tree = BVHTree.FromPolygons(pos.tolist(), faces.tolist(), all_triangles=True)
samples = []
for k in range(32):
    a = k * 2.399963
    r = sqrt((k + 0.5) / 32)
    samples.append(Vector((r * cos(a), r * sin(a), sqrt(1 - r * r))))
result = []
for p, n in zip(pos, normals):
    normal = Vector(n)
    if normal.length < 0.01:
        result.append(1)
        continue
    origin = Vector(p) + normal * 0.002
    basis = normal.to_track_quat("Z", "Y")
    shade = 0
    for ray in samples:
        distance = tree.ray_cast(origin, basis @ ray, 0.102)[3]
        if distance is not None:
            shade += 1 - distance / 0.102
    result.append(max(0.23, 1 - shade / 30))
np.save(path + ".npy", result)
