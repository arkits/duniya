"""blender -b web/scripts/fleet/WaterTanker.blend --python web/scripts/fleet/export-tank.py
Then run node web/scripts/fleet.mjs to assemble the fleet with its shared cabs.
"""

from pathlib import Path
import bpy

bpy.ops.object.select_all(action="DESELECT")
parts = bpy.data.collections["Water tank and fittings"].all_objects
for part in parts:
    part.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
bpy.context.object.name = "WaterTank"
bpy.context.object.parent = None
bpy.ops.export_scene.gltf(
    filepath=str(Path(__file__).with_name("water-tank.glb")),
    use_selection=True,
    export_apply=True,
)
