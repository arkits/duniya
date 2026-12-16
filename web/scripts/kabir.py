"""Export Kabir's editable Blender scene for the web game."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_player import export_player

export_player("Kabir")
