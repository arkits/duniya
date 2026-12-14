"""Build Meera 'Mira' Rao and her packed, editable Blender scene."""

import sys
from pathlib import Path

scripts = Path(__file__).resolve().parent
sys.path[:0] = [str(scripts / "mira"), str(scripts / "kabir")]
from model import rigging, export, hair, skin, strands
from portrait import face
from braid import hairstyle
from colaba import fit, outfit, paint

rigging("Mira", fit)
face()
hairstyle()
for part in (hair, skin, strands):
    for p in part.verts:
        p *= 0.97
    for offsets in part.shapes.values():
        for delta in offsets.values():
            delta *= 0.97
outfit()
export(paint)
