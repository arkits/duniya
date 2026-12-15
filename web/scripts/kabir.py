"""Build the playable character and bake the packed atlas with Blender 5.2."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "kabir"))
from model import export, rigging
from outfit import arms, jacket, legs, sling
from portrait import face
from groom import hairstyle

rigging()
face()
hairstyle()
jacket(trucker=True)
arms(trucker=True)
legs()
sling(hardware=True)
export()
