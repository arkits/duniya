"""Build the playable character from the Fort District sheet with Blender 5.2."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "kabir"))
from model import export, rigging
from outfit import arms, jacket, legs, sling
from portrait import face, hairstyle

rigging()
face()
hairstyle()
jacket()
arms()
legs()
sling()
export()
