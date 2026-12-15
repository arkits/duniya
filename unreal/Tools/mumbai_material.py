"""Build the native Mumbai material graphs in the editor commandlet."""
from pathlib import Path
import unreal as u

lib = u.MaterialEditingLibrary
assets = u.EditorAssetLibrary
white = assets.load_asset("/Engine/EngineResources/WhiteSquareTexture")


def create(name, masked=False):
    global mat
    path = "/Game/Mumbai/" + name
    if assets.does_asset_exist(path):
        mat = assets.load_asset(path)
        lib.delete_all_material_expressions(mat)
    else:
        mat = u.AssetToolsHelpers.get_asset_tools().create_asset(
            name, "/Game/Mumbai", u.Material, u.MaterialFactoryNew())
    mat.set_editor_property("two_sided", masked)
    if masked:
        mat.set_editor_property("blend_mode", u.BlendMode.BLEND_MASKED)
        mat.set_editor_property("opacity_mask_clip_value", 0.36)


def node(kind, **params):
    e = lib.create_material_expression(mat, getattr(u, "MaterialExpression" + kind), 0, 0)
    for k, v in params.items():
        e.set_editor_property(k, v)
    return e


def combine(op, a, b):
    c = node(op)
    assert lib.connect_material_expressions(a, "", c, "A")
    assert lib.connect_material_expressions(b, "", c, "B")
    return c


def output(a, key, channel=""):
    assert lib.connect_material_property(a, channel, getattr(u.MaterialProperty, "MP_" + key)), key


def scalar(name, default):
    return node("ScalarParameter", parameter_name=name, default_value=default)


def texture(name):
    return node("TextureObjectParameter", parameter_name=name, texture=white)


def shader(filename, inputs, outputs):
    ports, extra = [], []
    for key in inputs:
        port = u.CustomInput()
        port.set_editor_property("input_name", key)
        ports.append(port)
    for key, size in outputs.items():
        port = u.CustomOutput()
        port.set_editor_property("output_name", key)
        port.set_editor_property("output_type", getattr(u.CustomMaterialOutputType, "CMOT_FLOAT" + str(size)))
        extra.append(port)
    source = Path(__file__).with_name(filename + ".hlsl").read_text(encoding="utf-8")
    expr = node("Custom", description=filename, code=source, inputs=ports,
                output_type=u.CustomMaterialOutputType.CMOT_FLOAT3, additional_outputs=extra)
    for key, e in inputs.items():
        src, channel = e if isinstance(e, tuple) else (e, "")
        assert lib.connect_material_expressions(src, channel, expr, key), key
    return expr


def save():
    lib.layout_material_expressions(mat)
    assets.save_loaded_asset(mat, False)
    u.log("DUNIYA saved " + mat.get_path_name())


def scanned(name, channel):
    filename = f"{name}_{channel}_2k"
    path = "/Game/Mumbai/Scans/" + filename
    if not assets.does_asset_exist(path):
        source = Path(__file__).resolve().parents[1] / "Saved" / "Scans" / (filename + ".jpg")
        if not source.is_file():
            raise FileNotFoundError(source)
        task = u.AssetImportTask()
        task.filename = str(source)
        task.destination_path = "/Game/Mumbai/Scans"
        task.automated = True
        task.save = True
        u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    tex = assets.load_asset(path)
    compression, sampler = {
        "diff": ("TC_DEFAULT", "SAMPLERTYPE_COLOR"),
        "nor_dx": ("TC_NORMALMAP", "SAMPLERTYPE_NORMAL"),
        "arm": ("TC_MASKS", "SAMPLERTYPE_MASKS"),
    }[channel]
    tex.set_editor_property("compression_settings", getattr(u.TextureCompressionSettings, compression))
    tex.set_editor_property("srgb", channel == "diff")
    assets.save_loaded_asset(tex)
    return node("TextureObject", texture=tex, sampler_type=getattr(u.MaterialSamplerType, sampler))


create("M_Canopy")
mat.set_editor_property("two_sided", True)
mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE)
mat.set_editor_property("used_with_instanced_static_meshes", True)
mat.set_editor_property("used_with_nanite", True)
branch = node("TextureCoordinate", coordinate_index=2)
crown = shader("Canopy", dict(UV=node("TextureCoordinate"), Attributes=branch,
               Variation=node("TextureCoordinate", coordinate_index=3),
               Bark=scanned("bark_brown_01", "diff"), BarkNormal=scanned("bark_brown_01", "nor_dx")),
               dict(ShadeNormal=3, Transmission=3))
output(crown, "BASE_COLOR")
output(crown, "NORMAL", "ShadeNormal")
output(crown, "SUBSURFACE_COLOR", "Transmission")
output(scalar("Roughness", .71), "ROUGHNESS")
sway = shader("Breeze", dict(WorldPos=node("WorldPosition"), Attributes=branch, Seconds=node("Time")), {})
output(sway, "WORLD_POSITION_OFFSET")
save()

for name, scan in [("M_Road", "worn_asphalt"), ("M_Beach", "playground_sand")]:
    create(name)
    ground = shader("MumbaiGround", dict(
        AlbedoRGB=node("TextureSampleParameter2D", parameter_name="Albedo", texture=white),
        Tint=node("VertexColor"), WorldPos=node("WorldPosition"), SurfaceId=scalar("SurfaceId", 1),
        Asphalt=texture("Asphalt"), Patina=texture("Patina"), Patches=texture("Patches"),
        Relief=texture("Relief"), SurfaceUV=node("TextureCoordinate"),
        ScanColor=scanned(scan, "diff"), ScanNormal=scanned(scan, "nor_dx"), ScanARM=scanned(scan, "arm")),
        dict(GlossRough=1, BumpNormal=3, Occlusion=1))
    output(ground, "BASE_COLOR")
    output(ground, "NORMAL", "BumpNormal")
    output(ground, "ROUGHNESS", "GlossRough")
    output(ground, "AMBIENT_OCCLUSION", "Occlusion")
    save()

create("M_Glass")
mat.set_editor_property("blend_mode", u.BlendMode.BLEND_TRANSLUCENT)
mat.set_editor_property("translucency_lighting_mode", u.TranslucencyLightingMode.TLM_SURFACE_PER_PIXEL_LIGHTING)
glass = shader("VehicleGlass", dict(
    Tint=node("VertexColor"), ViewDir=node("CameraVectorWS"), PanelNormal=node("VertexNormalWS"),
    Local=node("TextureCoordinate", coordinate_index=2), Asphalt=texture("Asphalt"),
    Patina=texture("Patina")), dict(GlossRough=1, Coverage=1))
output(glass, "BASE_COLOR")
output(glass, "OPACITY", "Coverage")
output(glass, "ROUGHNESS", "GlossRough")
output(scalar("Specular", .72), "SPECULAR")
save()

create("M_Coachwork")
mat.set_editor_property("two_sided", True)
mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_CLEAR_COAT)
tex = node("TextureSampleParameter2D", parameter_name="Albedo", texture=white)
vehicle = shader("Coachwork", dict(
    BaseTint=combine("Multiply", tex, node("VertexColor")), SurfaceId=scalar("SurfaceId", 5),
    BaseRough=scalar("Roughness", .55), Metal=scalar("Metal", .08),
    Finish=node("TextureCoordinate", coordinate_index=1), Local=node("TextureCoordinate", coordinate_index=2),
    Deck=node("TextureCoordinate", coordinate_index=3), PanelNormal=node("VertexNormalWS"),
    Asphalt=texture("Asphalt"), Patina=texture("Patina")),
    dict(GlossRough=1, MetallicOut=1, ClearLayer=1, LayerRough=1, BumpNormal=3))
output(vehicle, "BASE_COLOR")
output(vehicle, "ROUGHNESS", "GlossRough")
output(vehicle, "METALLIC", "MetallicOut")
output(vehicle, "NORMAL", "BumpNormal")
output(vehicle, "CUSTOM_DATA0", "ClearLayer")
output(vehicle, "CUSTOM_DATA1", "LayerRough")
save()

create("M_Surface", True)
tex = node("TextureSampleParameter2D", parameter_name="Albedo", texture=white)
vertex = node("VertexColor")
base = combine("Multiply", tex, vertex)
surface = shader("MumbaiSurface", dict(AlbedoRGB=tex, Tint=vertex, WorldPos=node("WorldPosition"), Seconds=node("Time"),
                 SurfaceId=scalar("SurfaceId", 0), BaseRough=scalar("Roughness", .75),
                 Asphalt=texture("Asphalt"), Patina=texture("Patina"), Patches=texture("Patches"),
                 Relief=texture("Relief"), SurfaceUV=node("TextureCoordinate")),
                 dict(GlossRough=1, BumpNormal=3, Occlusion=1, SignalGlow=3))
output(surface, "BASE_COLOR")
output(tex, "OPACITY_MASK", "A")
output(surface, "ROUGHNESS", "GlossRough")
output(surface, "NORMAL", "BumpNormal")
output(surface, "AMBIENT_OCCLUSION", "Occlusion")
output(scalar("Metal", 0), "METALLIC")
glow = node("Add")
assert lib.connect_material_expressions(surface, "SignalGlow", glow, "A")
assert lib.connect_material_expressions(combine("Multiply", base, scalar("Emission", 0)), "", glow, "B")
output(glow, "EMISSIVE_COLOR")
save()

create("M_ArabianSea")
sea = shader("ArabianSea", dict(WorldPos=node("WorldPosition"), Seconds=node("Time"),
             Breeze=texture("Breeze")), dict(Ripple=3))
output(sea, "BASE_COLOR")
output(sea, "NORMAL", "Ripple")
output(scalar("Roughness", .16), "ROUGHNESS")
output(scalar("Specular", .28), "SPECULAR")
save()

def skeletal(name, masked=False):
    create(name, masked)
    mat.set_editor_property("used_with_skeletal_mesh", True)
    bind = node("VertexInterpolator")
    assert lib.connect_material_expressions(node("PreSkinnedPosition"), "", bind, "")
    return bind


def kabir_tex(name):
    tex = assets.load_asset("/Game/Kabir/Kabir/Textures/" + name)
    sampler = "SAMPLERTYPE_NORMAL" if name.endswith("_nrm") else "SAMPLERTYPE_COLOR"
    return node("TextureSample", texture=tex, sampler_type=getattr(u.MaterialSamplerType, sampler))


def fabric(name):
    path = "/Game/Mumbai/" + name
    if not assets.does_asset_exist(path):
        task = u.AssetImportTask()
        task.filename = str(Path(__file__).resolve().parents[2] / "web" / "scripts" / "source" / (name + ".jpg"))
        task.destination_path = "/Game/Mumbai"
        task.automated = True
        task.save = True
        u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    return node("TextureObject", texture=assets.load_asset(path))


bind = skeletal("M_KabirSkin")
mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_SUBSURFACE)
skin = shader("KabirSkin", dict(BindPose=bind, UV=node("TextureCoordinate"),
              Complexion=node("TextureObject", texture=assets.load_asset("/Game/Kabir/Kabir/Textures/skin_col")),
              Albedo=kabir_tex("skin_col"), Detail=kabir_tex("skin_nrm")),
              dict(GlossRough=1, Reflectance=1, Density=1, BumpNormal=3, Transmission=3, EyeLight=3))
output(skin, "EMISSIVE_COLOR", "EyeLight")
output(skin, "BASE_COLOR")
output(skin, "NORMAL", "BumpNormal")
output(skin, "ROUGHNESS", "GlossRough")
output(skin, "SPECULAR", "Reflectance")
output(skin, "SUBSURFACE_COLOR", "Transmission")
output(skin, "OPACITY", "Density")
blink = shader("KabirBlink", dict(Rest=node("PreSkinnedPosition"), UV=node("TextureCoordinate"),
               Blink=scalar("Blink", 0)), {})
world = node("Transform", transform_source_type=u.MaterialVectorCoordTransformSource.TRANSFORMSOURCE_LOCAL,
             transform_type=u.MaterialVectorCoordTransform.TRANSFORM_WORLD)
assert lib.connect_material_expressions(blink, "", world, "")
output(world, "WORLD_POSITION_OFFSET")
save()

bind = skeletal("M_KabirHair", True)
strands = kabir_tex("hair_strands")
hair = shader("KabirHair", dict(BindPose=bind, UV=node("TextureCoordinate"), Strands=strands, Mask=(strands, "A"),
              Side=node("TwoSidedSign")), dict(GlossRough=1, Coverage=1, ShadeNormal=3, Scatter=3))
output(hair, "NORMAL", "ShadeNormal")
output(hair, "EMISSIVE_COLOR", "Scatter")
output(hair, "BASE_COLOR")
output(hair, "OPACITY_MASK", "Coverage")
output(hair, "ROUGHNESS", "GlossRough")
output(scalar("Specular", .115), "SPECULAR")
save()

bind = skeletal("M_Jacket")
mat.set_editor_property("two_sided", True)
jacket = shader("KabirJacket", dict(BindPose=bind, UV=node("TextureCoordinate"),
                Cloth=kabir_tex("cloth_col"), Detail=kabir_tex("cloth_nrm"), Twill=fabric("trucker")),
                dict(GlossRough=1, BumpNormal=3))
output(jacket, "BASE_COLOR")
output(jacket, "NORMAL", "BumpNormal")
output(jacket, "ROUGHNESS", "GlossRough")
output(scalar("Specular", .28), "SPECULAR")
save()

for slot, image in [("Denim", "jeans"), ("Leather", "leather")]:
    bind = skeletal("M_Kabir" + slot)
    gear = shader("KabirGear", dict(BindPose=bind, UV=node("TextureCoordinate"),
                  Leather=scalar("Leather", float(slot == "Leather")), Fabric=fabric(image),
                  Albedo=kabir_tex(slot.lower()+"_col"), Detail=kabir_tex(slot.lower()+"_nrm")),
                  dict(GlossRough=1, Metal=1, BumpNormal=3))
    output(gear, "BASE_COLOR")
    output(gear, "NORMAL", "BumpNormal")
    output(gear, "ROUGHNESS", "GlossRough")
    output(gear, "METALLIC", "Metal")
    save()

create("M_Resident")
coords = [node("TextureCoordinate", coordinate_index=i) for i in range(4)]
custom = [node("PerInstanceCustomData", data_index=i) for i in range(4)]
colors = [node("VertexInterpolator") for _ in range(3)]
for pin, src in zip(colors, custom):
    assert lib.connect_material_expressions(src, "", pin, "")
tex = node("TextureSampleParameter2D", parameter_name="Albedo", texture=white)
garment = shader("ResidentCloth", dict(AlbedoRGB=tex, UV=coords[0], Pose=coords[3], Rest=coords[3],
                 Red=colors[0], Green=colors[1], Blue=colors[2]), {})
output(garment, "BASE_COLOR")
output(scalar("Roughness", .79), "ROUGHNESS")
motion = shader("ResidentMotion", dict(PoseIndex=scalar("PoseIndex", 0), VertexID=coords[2],
                Motion=texture("Motion"), Seconds=node("Time"), Phase=custom[3]), {})
world = node("Transform",
             transform_source_type=u.MaterialVectorCoordTransformSource.TRANSFORMSOURCE_INSTANCE,
             transform_type=u.MaterialVectorCoordTransform.TRANSFORM_WORLD)
assert lib.connect_material_expressions(motion, "", world, "")
output(world, "WORLD_POSITION_OFFSET")
mat.set_editor_property("used_with_instanced_static_meshes", True)
mat.set_editor_property("used_with_nanite", True)
save()
