"""Rośliny Poly Haven (CC0) -> atlas impostorów: 8 widoków x 8 gatunków (kolor oraz normalne+alfa)."""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
SRC, OUT = sys.argv[-2:]; TILE, VIEWS, EL = 320, 8, math.radians(14)
ROWS = [("island_tree_02", ["island_tree_02_LOD0"]), ("fir_sapling_medium", ["fir_sapling_medium_a_LOD0"]), ("fir_sapling_medium", ["fir_sapling_medium_b_LOD0"]), ("searsia_lucida", ["searsia_lucida_a_LOD0"]),
        ("searsia_lucida", ["searsia_lucida_c_LOD0"]), ("wild_rooibos_bush", ["wild_rooibos_bush_a"]), ("wild_rooibos_bush", ["wild_rooibos_bush_b"]), ("grass_medium_02", ["grass_medium_02_e", "grass_medium_02_d", "grass_medium_02_c", "grass_medium_02_b"])]
C = np.zeros((TILE * 8, TILE * VIEWS, 4), np.float32); N = np.zeros_like(C); meta = []
def convert(mat):
    nt = mat.node_tree; p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"); L = nt.links; new = nt.nodes.new
    col = p.inputs["Base Color"].links[0].from_socket if p.inputs["Base Color"].links else None; al = p.inputs["Alpha"].links[0].from_socket if p.inputs["Alpha"].links else None
    ao = new("ShaderNodeAmbientOcclusion"); ao.name = "AO"; ao.samples = 4; m1 = new("ShaderNodeMapRange"); m1.inputs["To Min"].default_value = .38; L.new(ao.outputs["AO"], m1.inputs["Value"])
    mul = new("ShaderNodeVectorMath"); mul.operation = "SCALE"; L.new(m1.outputs["Result"], mul.inputs["Scale"])
    if col: L.new(col, mul.inputs[0])
    else: mul.inputs[0].default_value = p.inputs["Base Color"].default_value[:3]
    e1, e2 = new("ShaderNodeEmission"), new("ShaderNodeEmission"); L.new(mul.outputs["Vector"], e1.inputs["Color"])
    ge = new("ShaderNodeNewGeometry"); vt = new("ShaderNodeVectorTransform"); vt.vector_type = "NORMAL"; vt.convert_from = "WORLD"; vt.convert_to = "CAMERA"; L.new(ge.outputs["Normal"], vt.inputs["Vector"])
    ma = new("ShaderNodeVectorMath"); ma.operation = "MULTIPLY_ADD"; ma.inputs[1].default_value = (.5, .5, .5); ma.inputs[2].default_value = (.5, .5, .5); L.new(vt.outputs["Vector"], ma.inputs[0]); L.new(ma.outputs["Vector"], e2.inputs["Color"])
    sw = new("ShaderNodeMixShader"); sw.name = "SWITCH"; sw.inputs[0].default_value = 0; L.new(e1.outputs[0], sw.inputs[1]); L.new(e2.outputs[0], sw.inputs[2]); tr = new("ShaderNodeBsdfTransparent"); mx = new("ShaderNodeMixShader"); L.new(tr.outputs[0], mx.inputs[1]); L.new(sw.outputs[0], mx.inputs[2])
    if al: L.new(al, mx.inputs[0])
    else: mx.inputs[0].default_value = 1
    L.new(mx.outputs[0], out.inputs["Surface"])
last = None
for row, (k, names) in enumerate(ROWS):
    if k != last:
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f"{SRC}/{k}/{k}_1k.gltf"); [convert(m) for m in bpy.data.materials if m.node_tree and any(n.type == "BSDF_PRINCIPLED" for n in m.node_tree.nodes)]; last = k
        sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 24; sc.render.film_transparent = True; sc.view_settings.view_transform = "Raw"; sc.render.resolution_x = sc.render.resolution_y = TILE; sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.image_settings.color_mode = "RGBA"; sc.render.use_persistent_data = True
        cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); cam.data.type = "ORTHO"; cam.data.clip_end = 200; sc.collection.objects.link(cam); sc.camera = cam; meshes = [o for o in sc.objects if o.type == "MESH"]
    obs = []
    for o in meshes: o.hide_render = o.name not in names
    for i, nme in enumerate(names):
        o = bpy.data.objects[nme]; obs.append(o); o.location = (0, 0, 0)
        if len(names) > 1: o.location = (.17 * math.cos(i * 2.4) * (i > 0), .17 * math.sin(i * 2.4) * (i > 0), 0)
    bpy.context.view_layer.update(); P = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]; H = max(p.z for p in P); cx, cy = (0, 0) if len(names) > 1 else (sum(p.x for p in P) / 8, sum(p.y for p in P) / 8); W = 2 * max(math.hypot(p.x - cx, p.y - cy) for p in P) * .82
    for m in bpy.data.materials:
        if m.node_tree and "AO" in m.node_tree.nodes: m.node_tree.nodes["AO"].inputs["Distance"].default_value = .10 * H
    size = max(W, H * math.cos(EL) + W * .25) * 1.03; cam.data.ortho_scale = size; meta.append({"size": round(size, 3), "h": round(H, 3), "base": round(.5 - H / 2 * math.cos(EL) / size, 4)})
    for v in range(VIEWS):
        a = v / VIEWS * 2 * math.pi; d = Vector((math.sin(a) * math.cos(EL), -math.cos(a) * math.cos(EL), math.sin(EL))); cam.location = Vector((cx, cy, H / 2)) + d * 60; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        for pas, dst in ((0, C), (1, N)):
            for m in bpy.data.materials:
                if m.node_tree and "SWITCH" in m.node_tree.nodes: m.node_tree.nodes["SWITCH"].inputs[0].default_value = pas
            f = f"{SRC}/_tmp_{row}.exr"; sc.render.filepath = f; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(f, check_existing=False); px = np.empty(TILE * TILE * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
            dst[row * TILE:(row + 1) * TILE, v * TILE:(v + 1) * TILE] = px.reshape(TILE, TILE, 4)
    print("GOTOWE", names[0], meta[-1], flush=True)
def dilate(rgb, a, steps=9): # kolor rozlany pod przezroczystość, bez ciemnych obwódek
    c = np.where(a > .02, rgb / np.maximum(a, .02), 0) * (a > .02); w = (a > .02).astype(np.float32); s = 1
    for _ in range(steps):
        cc, ww = c * 1.0, w * 1.0
        for dy, dx in ((s, 0), (-s, 0), (0, s), (0, -s)): cc += np.roll(c * w, (dy, dx), (0, 1)); ww += np.roll(w, (dy, dx), (0, 1))
        fill = (w == 0) & (ww > 0); c = np.where(fill, cc / np.maximum(ww, 1e-6), c); w = np.maximum(w, fill.astype(np.float32)); s = min(s * 2, 16)
    return np.where(w > 0, c, c.sum((0, 1)) / max(w.sum(), 1))
def save(a, name, q):
    h, w = a.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(np.dstack([np.clip(a, 0, 1), np.ones((h, w, 1), np.float32)]).astype(np.float32).ravel()); im.filepath_raw = f"{OUT}/{name}.webp"; im.file_format = "WEBP"; im.save(quality=q); print("ZAPIS", name, os.path.getsize(im.filepath_raw) // 1000, "kB")
al = C[:, :, 3:4]; col = np.vstack([dilate(C[r*TILE:(r+1)*TILE, :, :3], al[r*TILE:(r+1)*TILE]) for r in range(8)])
for r in range(8): # suche krzewy i trawa wychodzą w skanach bardzo ciemne
    s = slice(r*TILE, (r+1)*TILE); w = al[s] > .5; lum = (col[s] * w).sum((0, 1)) / max(w.sum(), 1); g = max(1, (.085 if r < 5 else .13) / max(float(lum @ np.array([.3, .6, .1])), .004)); col[s] *= min(g, 9); print("JASNOSC", r, lum.round(3), round(g, 2)); nor = np.vstack([dilate(N[r*TILE:(r+1)*TILE, :, :3], N[r*TILE:(r+1)*TILE, :, 3:4]) for r in range(8)])
save(np.maximum(col, 0) ** (1 / 2.2), "veg_c", 70); save(np.dstack([nor[:, :, :2], al]), "veg_n", 70); json.dump(meta, open(f"{OUT}/veg.json", "w"))
