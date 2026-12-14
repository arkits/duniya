import unreal as ue

task = ue.AssetImportTask()
task.filename = ue.Paths.convert_relative_path_to_full(ue.Paths.project_saved_dir() + "Import/Kabir.glb")
task.destination_path = "/Game/Kabir"
task.automated = True
task.replace_existing = True
task.save = True
ue.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
for asset in task.get_objects():
    ue.log("DUNIYA_IMPORTED " + asset.get_class().get_name() + " " + asset.get_path_name())
if not any(isinstance(a, ue.SkeletalMesh) for a in task.get_objects()):
    raise RuntimeError("No skeletal mesh imported")
