"""Export the saved character scene without rebuilding or saving over it."""

from pathlib import Path

import bpy


def export_player(name):
    web = Path(__file__).resolve().parent.parent
    slug = name.lower()
    scene = web / "scripts" / slug / f"{name}.blend"
    bpy.ops.wm.open_mainfile(filepath=str(scene), load_ui=False, use_scripts=False)

    # Only the playable rig and its meshes belong in the GLB. Leave reference
    # objects, lights and cameras available in the working scene.
    rig = bpy.data.objects[name]
    rig.data.pose_position = "REST"
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for obj in rig.children_recursive:
        if obj.type == "MESH" and obj.visible_get():
            obj.select_set(True)
    bpy.context.view_layer.update()
    result = bpy.ops.export_scene.gltf(
        filepath=str(web / "public" / f"{slug}.glb"),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_morph_normal=True,
        export_vertex_color="ACTIVE",
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"Could not export {scene}")
