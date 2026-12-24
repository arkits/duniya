#!/usr/bin/env python3
"""Draw the weapons' silhouettes for the HUD, the wheel and the price cards.

    pip install pillow numpy
    python3 scripts/silhouettes.py

Reads public/models/arsenal.glb and writes public/weapons/*.webp, white on
clear, muzzle to the right as in the hand-drawn ones of the first weapons.
"""
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
HEIGHT, SCALE = 144, 4
# Across the picture and up it, as directions in the model.
SIDE = ((0, 0, -1), (0, 1, 0))
VIEWS = {
    "katta": ("katta", SIDE),
    "revolver": ("revolver", SIDE),
    "ak": ("ak", SIDE),
    "m4": ("m4", SIDE),
    "rocket": ("rocket", SIDE),
    "talwar": ("talwar", ((0, 1, 0), (0, 0, 1))),
    "whip": ("whip_coil", ((1, 0, 0), (0, 0, -1))),
    "claws": ("claws", ((-0.35, 0.05, -0.94), (0.28, 0.95, -0.05))),
}


def load(path):
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + size])
    blob = data[28 + size :]

    def accessor(index, kind, width):
        a = gltf["accessors"][index]
        view = gltf["bufferViews"][a["bufferView"]]
        at = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = view.get("byteStride", width * np.dtype(kind).itemsize)
        raw = np.frombuffer(blob, np.uint8, a["count"] * stride, at)
        raw = raw.reshape(a["count"], stride)[:, : width * np.dtype(kind).itemsize]
        return raw.copy().view(kind).reshape(a["count"], width)

    def triangles(name):
        node = next(n for n in gltf["nodes"] if n["name"] == name)
        out = []
        for part in gltf["meshes"][node["mesh"]]["primitives"]:
            points = accessor(part["attributes"]["POSITION"], "<f4", 3)
            wide = gltf["accessors"][part["indices"]]["componentType"] == 5125
            index = accessor(part["indices"], "<u4" if wide else "<u2", 1)
            out.append(points[index.reshape(-1, 3)])
        return np.concatenate(out)

    return triangles


def main():
    triangles = load(ROOT / "public/models/arsenal.glb")
    out = ROOT / "public/weapons"
    out.mkdir(exist_ok=True)
    for kind, (node, axes) in VIEWS.items():
        flat = triangles(node) @ np.array(axes, float).T
        low, high = flat.min((0, 1)), flat.max((0, 1))
        big = HEIGHT * SCALE
        k = min(big / (high[1] - low[1]), 2.4 * big / (high[0] - low[0]))
        width, height = np.ceil((high - low) * k).astype(int) + 2 * SCALE
        flat = (flat - low) * k + SCALE
        flat[..., 1] = height - flat[..., 1]
        mask = Image.new("L", (int(width), int(height)))
        draw = ImageDraw.Draw(mask)
        for t in flat:
            draw.polygon([tuple(p) for p in t], fill=255, outline=255)
        mask = mask.resize((mask.width // SCALE, mask.height // SCALE), Image.LANCZOS)
        image = Image.new("RGBA", mask.size, "white")
        image.putalpha(mask)
        image.save(out / f"{kind}.webp", lossless=True)
        print(kind, image.size, (out / f"{kind}.webp").stat().st_size)


main()
