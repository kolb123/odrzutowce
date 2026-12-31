"""Buduje model odrzutowca i zapisuje go do GLB.
Użycie: blender --background --factory-startup --python make_jet.py -- wyjscie.glb [podglad.png]
Układ: +Y = przód, +Z = góra, metry. W grze (glTF) przód to -Z."""
import bpy, bmesh, sys, math
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

MATS = {}
def mat(name, color, metal=0.0, rough=0.5, alpha=1.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Alpha"].default_value = alpha
    if emit:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emit
    MATS[name] = m
mat("hull", (.36, .39, .42), .35, .45)
mat("glass", (.10, .08, .04), .6, .06, .55)
mat("metal", (.16, .15, .14), .95, .38)
mat("dark", (.012, .012, .014), 0, .9)
mat("glow", (1, .42, .12), 0, 1, 1, 6)
mat("pilot", (.85, .85, .82), 0, .35)
mat("navR", (1, .03, .02), 0, .4, 1, 8)
mat("navG", (.02, 1, .2), 0, .4, 1, 8)

def uv_and_finish(bm, name, material, sharp=32, origin=None, flat=False):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.smooth = not flat
        top = abs(f.normal.z) > .55
        for l in f.loops:
            c = l.vert.co
            if top:   # rzut z góry: v 0.32..1
                l[uv].uv = ((c.y + 10) / 20, .32 + .68 * (c.x + 7) / 14)
            else:     # rzut z boku: v 0..0.32
                l[uv].uv = ((c.y + 10) / 20, .32 * (c.z + 1.6) / 6)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp):
            e.smooth = False
    if origin:
        for v in bm.verts: v.co -= Vector(origin)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(MATS[material])
    ob = bpy.data.objects.new(name, me)
    if origin: ob.location = origin
    bpy.context.collection.objects.link(ob)
    return ob

def skin(bm, rings, closed=True, cap=(True, True)):
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap[0]: bm.faces.new(vs[0])
    if cap[1]: bm.faces.new(vs[-1])
    return vs

def section(y, w, ht, hb, zc, e, x=0.0, rake=0.0, n=36):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        px = w * math.copysign(abs(c) ** (2 / e), c)
        h = ht if s > 0 else hb
        pz = h * math.copysign(abs(s) ** (2 / e), s)
        out.append((x + px, y + rake * pz, zc + pz))
    return out

def interp(st, k=5):
    """Gładkie (Catmull-Rom) zagęszczenie przekrojów."""
    out = []
    for i in range(len(st) - 1):
        p0, p1, p2, p3 = st[max(i-1, 0)], st[i], st[i+1], st[min(i+2, len(st)-1)]
        for j in range(k):
            t = j / k
            out.append(tuple(.5 * (2*b + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (3*b-a-3*c+d)*t**3)
                             for a, b, c, d in zip(p0, p1, p2, p3)))
    out.append(st[-1])
    return out

# --- kadłub -----------------------------------------------------------
body = [ # y, pół-szer., góra, dół, oś z, wykładnik
    (9.9, .02, .02, .02, -.22, 2), (9.2, .17, .15, .15, -.20, 2), (8.2, .37, .32, .32, -.14, 2),
    (6.8, .62, .52, .52, -.05, 2.1), (5.2, .84, .66, .68, 0, 2.2), (3.6, .98, .86, .74, 0, 2.3),
    (1.8, 1.05, 1.02, .76, 0, 2.3), (-.5, 1.08, .98, .74, 0, 2.3), (-3.0, 1.0, .82, .66, .02, 2.3),
    (-5.6, .72, .55, .48, .05, 2.2), (-7.4, .38, .24, .22, .05, 2), (-8.6, .10, .07, .07, .05, 2)]
bm = bmesh.new()
skin(bm, [section(*s) for s in interp(body)])
uv_and_finish(bm, "fuselage", "hull")

# --- gondole silników z wlotami ---------------------------------------
nac = [(3.3, .50, .62, .66, -.22, 7), (2.2, .60, .68, .70, -.22, 6), (.4, .76, .74, .72, -.18, 4),
       (-2.4, .84, .74, .72, -.10, 3), (-5.0, .78, .70, .70, -.04, 2.3), (-7.0, .68, .68, .68, 0, 2)]
for sx in (-1, 1):
    bm = bmesh.new()
    st = interp(nac)
    rings = []
    for i, s in enumerate(st):
        rk = .55 * max(0, 1 - i / 6)
        rings.append(section(s[0], *s[1:], x=sx * 1.36, rake=rk))
    skin(bm, rings, cap=(False, True))
    uv_and_finish(bm, "nacelle", "hull")
    # ciemne wnętrze wlotu
    bm = bmesh.new()
    skin(bm, [section(3.3, .50, .62, .66, -.22, 7, x=sx*1.36, rake=.55),
              section(3.2, .45, .57, .61, -.22, 7, x=sx*1.36, rake=.55),
              section(1.2, .42, .50, .52, -.2, 3, x=sx*1.36)], cap=(False, True))
    uv_and_finish(bm, "intake", "dark")
    # dysza: płatki na zewnątrz, wnętrze, tarcza żaru
    def ring(y, r, petal=0.0, n=40):
        return [(sx*1.36 + (r + petal*(i % 2))*math.cos(2*math.pi*i/n), y,
                 (r + petal*(i % 2))*math.sin(2*math.pi*i/n)) for i in range(n)]
    bm = bmesh.new()
    skin(bm, [ring(-6.9, .69), ring(-7.15, .72), ring(-7.2, .69, .015), ring(-7.9, .64, .02), ring(-8.55, .52, .02),
              ring(-8.55, .47), ring(-7.8, .40), ring(-7.1, .46)], cap=(False, False))
    uv_and_finish(bm, "nozzle", "metal", flat=True)
    bm = bmesh.new()
    skin(bm, [ring(-7.12, .46), ring(-7.1, .02)], cap=(False, True))
    uv_and_finish(bm, "burner", "glow")

# --- powierzchnie nośne -----------------------------------------------
def airfoil(le, te, thick, up, n=9):
    """Profil między krawędzią natarcia i spływu (NACA symetryczny)."""
    le, te, up = Vector(le), Vector(te), Vector(up).normalized()
    c = (te - le).length
    xs = [(1 - math.cos(math.pi * i / n)) / 2 for i in range(n + 1)]
    f = lambda x: 5*thick*c*(.2969*math.sqrt(x) - .126*x - .3516*x*x + .2843*x**3 - .1036*x**4)
    pts = [le.lerp(te, x) + up*f(x) for x in xs]
    pts += [le.lerp(te, x) - up*f(x) for x in reversed(xs[1:-1])]
    return pts

def surface(name, secs, up, origin=None):
    bm = bmesh.new()
    skin(bm, [airfoil(l, t, th, up) for l, t, th in secs])
    return uv_and_finish(bm, name, "hull", sharp=50, origin=origin)

for sx, tag in ((-1, "L"), (1, "R")):
    X = lambda x, y, z: (sx*x, y, z)
    # napływ + skrzydło
    surface("lex"+tag, [(X(.55, 6.0, .10), X(.55, 1.0, .10), .010), (X(1.05, 4.7, .10), X(1.05, 0, .10), .016),
                        (X(2.05, 1.9, .10), X(2.05, -1.5, .10), .03)], (0, 0, 1))
    surface("wing"+tag, [(X(1.2, 2.3, .08), X(1.2, -4.5, .08), .045), (X(2.05, 1.55, .08), X(2.05, -4.4, .08), .045),
                         (X(6.15, -2.35, -.06), X(6.15, -4.25, -.06), .04), (X(6.4, -2.75, -.07), X(6.4, -4.2, -.07), .03)], (0, 0, 1))
    # prowadnica i zasobnik smugowy na końcówce
    bm = bmesh.new()
    pod = [(-.9, .01, .01, .01, -.07, 2), (-1.3, .07, .07, .07, -.07, 2), (-1.8, .09, .09, .09, -.07, 2),
           (-4.4, .09, .09, .09, -.07, 2), (-4.8, .06, .06, .06, -.07, 2)]
    skin(bm, [section(*s, x=sx*6.5, n=14) for s in pod])
    uv_and_finish(bm, "pod"+tag, "hull")
    # stateczniki poziome (ruchome, oś w zawiasie)
    surface("stab"+tag, [(X(1.75, -5.3, -.02), X(1.75, -8.2, -.02), .04), (X(4.25, -7.5, -.12), X(4.25, -9.0, -.12), .03)],
            (0, 0, 1), origin=X(1.75, -7.0, -.02))
    # stateczniki pionowe, odchylone na zewnątrz
    cant = Vector((math.cos(math.radians(22)), 0, -math.sin(math.radians(22)) * 1))
    nrm = (sx*cant.x, 0, cant.z)
    surface("fin"+tag, [(X(1.62, -3.0, .45), X(1.62, -7.0, .45), .045), (X(2.72, -5.7, 3.25), X(2.72, -7.55, 3.25), .035),
                        (X(2.78, -6.1, 3.4), X(2.78, -7.5, 3.4), .025)], nrm)
    # płetwy podkadłubowe
    surface("ventral"+tag, [(X(1.6, -4.4, -.6), X(1.6, -6.2, -.6), .04), (X(1.95, -5.3, -1.35), X(1.95, -6.3, -1.35), .04)],
            (sx*.9, 0, .4))
    # światła nawigacyjne
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=.075)
    for v in bm.verts: v.co += Vector(X(6.42, -2.7, .0))
    uv_and_finish(bm, "nav"+tag, "navR" if sx < 0 else "navG")

# --- kabina -----------------------------------------------------------
can = [(7.35, .03, .03, .02, .42, 2), (6.9, .30, .22, .1, .44, 2), (6.1, .50, .56, .15, .46, 2.1),
       (5.1, .57, .80, .15, .50, 2.1), (4.1, .54, .74, .15, .58, 2.1), (3.2, .42, .50, .15, .68, 2), (2.3, .12, .16, .1, .86, 2)]
bm = bmesh.new()
skin(bm, [section(*s, n=32) for s in interp(can, 6)])
uv_and_finish(bm, "canopy", "glass", sharp=80)
# ramy owiewki
for y, w, h, z in ((6.32, .47, .50, .46), (3.75, .505, .67, .61)):
    bm = bmesh.new()
    a = section(y+.05, w+.012, h+.014, .1, z, 2.1, n=40)
    b = section(y-.05, w+.018, h+.018, .1, z, 2.1, n=40)
    skin(bm, [a, b], cap=(False, False))
    uv_and_finish(bm, "frame", "hull")
# fotel, pilot, tablica
def box(name, c, s, m):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x*s[0]+c[0], v.co.y*s[1]+c[1], v.co.z*s[2]+c[2]))
    uv_and_finish(bm, name, m)
box("seat", (0, 4.25, .78), (.44, .22, .82), "dark")
box("panel", (0, 6.0, .60), (.62, .3, .34), "dark")
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=.165)
for v in bm.verts: v.co = Vector((v.co.x, v.co.y*1.15 + 4.58, v.co.z + 1.02))
uv_and_finish(bm, "helmet", "pilot")
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=.14)
for v in bm.verts: v.co = Vector((v.co.x*1.02, v.co.y*.9 + 4.67, v.co.z*.8 + 1.02))
uv_and_finish(bm, "visor", "dark")
bm = bmesh.new()
skin(bm, [section(4.75, .24, .2, .3, .62, 2.5, n=16), section(4.35, .27, .24, .3, .62, 2.5, n=16)])
uv_and_finish(bm, "torso", "dark")
# rurka Pitota, anteny, światełko ogona
bm = bmesh.new()
skin(bm, [section(10.9, .008, .008, .008, -.22, 2, n=8), section(9.7, .03, .03, .03, -.22, 2, n=8)])
uv_and_finish(bm, "pitot", "metal")
surface("antenna", [((0, 1.4, 1.0), (0, .7, 1.0), .08), ((0, 1.0, 1.42), (0, .72, 1.42), .08)], (1, 0, 0))
surface("antenna2", [((0, 4.6, -.65), (0, 4.0, -.65), .08), ((0, 4.3, -1.0), (0, 4.02, -1.0), .08)], (1, 0, 0))

# połącz nieruchome części o tym samym materiale (mniej wywołań rysowania)
groups = {}
for o in list(bpy.context.scene.objects):
    if o.name.startswith("stab"): continue
    groups.setdefault(o.data.materials[0].name, []).append(o)
for name, obs in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    obs[0].name = "jet_" + name
# zagęszczenie siatki i wypalenie okluzji (zakamarki) w kolorach wierzchołków
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 48
sc.world = sc.world or bpy.data.worlds.new("w"); sc.world.light_settings.distance = 2.2
hulls = [o for o in sc.objects if o.data.materials and o.data.materials[0].name in ("hull", "metal")]
for o in hulls:
    bm = bmesh.new(); bm.from_mesh(o.data)
    for lim in (1.3, .75, .5):
        long = [e for e in bm.edges if e.calc_length() > lim]
        if long: bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    at = o.data.color_attributes.new("AO", "BYTE_COLOR", "CORNER"); o.data.color_attributes.active_color = at
for o in hulls:
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
bpy.ops.export_scene.gltf(filepath=args[0], export_format="GLB", export_yup=True, export_vertex_color="ACTIVE")
print("TRIS", sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.context.scene.objects))

if len(args) > 1:
    sc = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 4
    sun.rotation_euler = (.7, .4, .3); sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    for n in w.node_tree.nodes:
        if n.type == "BACKGROUND": n.inputs[0].default_value = (.35, .5, .7, 1)
    sc.render.resolution_x, sc.render.resolution_y = 1000, 560
    for i, loc in enumerate([(-13, 15, 6.5), (-10, -18, 6)]):
        cam.location = loc
        cam.rotation_euler = (Vector((0, .5, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = args[1].replace(".png", f"{i}.png")
        bpy.ops.render.render(write_still=True)
