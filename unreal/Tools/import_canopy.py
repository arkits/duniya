"""Bake the street tree variants as reusable Nanite meshes."""
from pathlib import Path
import unreal as u

src = Path(__file__).resolve().parents[1] / "Saved" / "Canopy"
for i in range(3):
    name = "RainTree" + str(i)
    task = u.AssetImportTask()
    task.filename = str(src / (name + ".glb"))
    task.destination_path = "/Game/Mumbai/Canopy"
    task.automated = True
    task.replace_existing = True
    task.save = True
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    mesh, = [obj for obj in task.get_objects() if isinstance(obj, u.StaticMesh)]
    settings = mesh.get_editor_property("nanite_settings")
    settings.set_editor_property("enabled", True)
    settings.set_editor_property("shape_preservation", u.NaniteShapePreservation.PRESERVE_AREA)
    mesh.set_editor_property("nanite_settings", settings)
    u.EditorAssetLibrary.save_loaded_asset(mesh, False)
    u.log(f"DUNIYA {mesh.get_path_name()} Nanite={mesh.get_editor_property('nanite_settings').enabled}")
    assert mesh.get_editor_property("nanite_settings").enabled
