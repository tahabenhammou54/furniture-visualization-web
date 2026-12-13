# Builds the visitor from MakeHuman CC0 assets with MPFB and exports a GLB.
import bpy, os, sys, traceback
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService
from bl_ext.blender_org.mpfb.services.exportservice import ExportService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService
out = sys.argv[sys.argv.index('--') + 1]
D = LocationService.get_user_data()
def log(*a): print("AVATAR", *a, flush=True)
try:
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    macro = TargetService.get_default_macro_info_dict()
    macro.update({"gender": 0.0, "age": 0.5, "muscle": 0.45, "weight": 0.42, "height": 0.5, "proportions": 0.6, "cupsize": 0.4, "firmness": 0.5})
    macro["race"] = {"asian": 0.1, "caucasian": 0.8, "african": 0.1}
    base = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    log("basemesh", base.name, len(base.data.vertices))
    HumanService.set_character_skin(os.path.join(D, "skins/young_caucasian_female/young_caucasian_female.mhmat"), base, skin_type="GAMEENGINE")
    HumanService.add_builtin_rig(base, "game_engine")
    rig = base.parent
    log("rig", rig and rig.name, rig and len(rig.data.bones))
    assets = [
        ("eyes/low-poly/low-poly.mhclo", "Eyes"),
        ("eyebrows/mindfront_eyebrows_03/mindfront_eyebrows_03.mhclo", "Eyebrows"),
        ("eyelashes/eyelashes02/eyelashes02.mhclo", "Eyelashes"),
        ("hair/ponytail01/ponytail01.mhclo", "Hair"),
        ("clothes/toigo_fisherman_sweater/toigo_fisherman_sweater.mhclo", "Clothes"),
        ("clothes/toigo_wool_pants/toigo_wool_pants.mhclo", "Clothes"),
        ("clothes/shoes04/shoes04.mhclo", "Clothes"),
    ]
    for path, kind in assets:
        o = HumanService.add_mhclo_asset(os.path.join(D, path), base, asset_type=kind, subdiv_levels=0, material_type="GAMEENGINE")
        log("added", kind, o.name, len(o.data.vertices), "parent", o.parent and o.parent.name)
    # lift the clothes a few millimetres off the body so skin does not poke through when the joints bend
    for o in bpy.data.objects:
        if o.type == 'MESH' and ('sweater' in o.name or 'pants' in o.name):
            m = o.modifiers.new("Lift", 'DISPLACE'); m.strength = 0.010 if 'sweater' in o.name else 0.002; m.mid_level = 0.0
            while o.modifiers[0] != m: bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_move_up(modifier=m.name)
    TargetService.bake_targets(base)
    ExportService.bake_modifiers_remove_helpers(base, bake_masks=True, bake_subdiv=False, remove_helpers=True, also_proxy=True)
    for o in bpy.data.objects:
        log("obj", o.type, o.name, "verts", len(o.data.vertices) if o.type == 'MESH' else '-', "mods", [m.type for m in o.modifiers] if o.type == 'MESH' else '', "mats", [m.name for m in o.data.materials] if o.type == 'MESH' else '')
    for n in ["Root", "pelvis", "upperarm_l", "lowerarm_l", "hand_l", "head", "thigh_l", "calf_l", "foot_l"]:
        b = rig.data.bones[n]; log("bone", n, [round(v, 3) for v in (rig.matrix_world @ b.head_local)])
    zs = [(base.matrix_world @ v.co).z for v in base.data.vertices]; log("body z", round(min(zs), 3), round(max(zs), 3))
    for img in bpy.data.images:
        log("image", img.name, tuple(img.size), img.filepath)
        if max(img.size) > 1024:
            k = 1024 / max(img.size); img.scale(int(img.size[0] * k), int(img.size[1] * k))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(out)[0] + ".blend")
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_animations=False, export_skins=True,
                              export_image_format='WEBP', export_image_quality=82, export_yup=True, export_morph=False, export_tangents=False)
    log("exported", out, os.path.getsize(out))
except Exception:
    traceback.print_exc()
    log("FAILED")
