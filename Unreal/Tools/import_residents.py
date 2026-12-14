"""Import the ten shared Mumbai crowd poses as Nanite static meshes."""
from pathlib import Path
import unreal as u

src = Path(__file__).resolve().parents[1] / "Saved" / "Residents"
for i in range(10):
    name = "Resident" + str(i)
    task = u.AssetImportTask()
    task.filename = str(src / (name + ".glb"))
    task.destination_path = "/Game/Mumbai/Residents"
    task.automated = True
    task.replace_existing = True
    task.save = True
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    mesh, = [obj for obj in task.get_objects() if isinstance(obj, u.StaticMesh)]
    assert mesh.get_name() == name
    settings = mesh.get_editor_property("nanite_settings")
    settings.set_editor_property("enabled", True)
    for prop in dir(settings):
        if prop.replace("_", "").lower() == "lerpuvs":
            settings.set_editor_property(prop, False)
            u.log(f"DUNIYA disabled interpolation of vertex IDs on {name}")
    mesh.set_editor_property("nanite_settings", settings)
    u.EditorAssetLibrary.save_loaded_asset(mesh, False)
    u.log(f"DUNIYA {mesh.get_path_name()} Nanite={mesh.get_editor_property('nanite_settings').enabled} bounds={mesh.get_bounds().box_extent}")
    assert mesh.get_editor_property("nanite_settings").enabled
