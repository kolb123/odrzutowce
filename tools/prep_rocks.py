"""Skany głazów Poly Haven (CC0) -> jeden lekki GLB."""
import bpy, sys, os
SRC, OUT = sys.argv[-2:]; bpy.ops.wm.read_factory_settings(use_empty=True)
for k in ("namaqualand_boulder_02", "namaqualand_boulder_03", "boulder_01"): bpy.ops.import_scene.gltf(filepath=f"{SRC}/{k}/{k}_1k.gltf")
for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT"); n = sum(len(p.vertices) - 2 for p in o.data.polygons); m = o.modifiers.new("d", "DECIMATE"); m.ratio = 1500 / n; bpy.ops.object.modifier_apply(modifier="d")
    k = 1 / max(o.dimensions); o.scale = (k, k, k); bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); print("GLAZ", o.name, len(o.data.polygons), [round(x, 2) for x in o.dimensions]); o.select_set(False)
for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]: # uproszczona wersja na dystans
    c = o.copy(); c.data = o.data.copy(); c.name = "low_" + o.name; bpy.context.collection.objects.link(c); bpy.context.view_layer.objects.active = c
    m = c.modifiers.new("d", "DECIMATE"); m.ratio = .14; bpy.ops.object.select_all(action="DESELECT"); c.select_set(True); bpy.ops.object.modifier_apply(modifier="d"); print("DALEKI", c.name, len(c.data.polygons))
for im in bpy.data.images:
    if im.size[0] > 512: im.scale(512, 512)
bpy.ops.export_scene.gltf(filepath=f"{OUT}/rocks.glb", export_format="GLB", export_image_format="WEBP", export_image_quality=80, export_tangents=False); print("ZAPIS rocks", os.path.getsize(f"{OUT}/rocks.glb") // 1000, "kB")
