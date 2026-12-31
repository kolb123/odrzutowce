"""Zestaw do modelowania odrzutowców w Blenderze: płynne bryły (remesh), profile lotnicze, dysze, kabina.
Układ: +Y przód, +Z góra, metry. W grze (glTF) przód to -Z."""
import bpy, bmesh, math
from mathutils import Vector, Matrix

MATS = {}
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear()
    for n, c, m, r in (("hull", (.42, .45, .48), .2, .5), ("glass", (.08, .06, .03), .5, .05), ("dark", (.012, .012, .014), 0, .9), ("glow", (1, .4, .1), 0, 1), ("navR", (1, .03, .02), 0, .4),
                       ("navG", (.02, 1, .2), 0, .4), ("strip", (.55, .9, .5), 0, .5), ("screen", (.05, .5, .4), 0, .3), ("cock", (.05, .05, .055), 0, .7), ("lens", (.02, .02, .03), .9, .05)):
        x = bpy.data.materials.new(n); x.use_nodes = True; b = next(q for q in x.node_tree.nodes if q.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Metallic"].default_value = m; b.inputs["Roughness"].default_value = r
        if n == "glass": b.inputs["Alpha"].default_value = .5
        if n in ("glow", "navR", "navG", "strip", "screen"): b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = 3
        MATS[n] = x

def link(bm, name, mat="hull", kind="misc", sharp=35, col=None, recalc=True):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(MATS[mat]); finish(o, sharp); o["kind"] = kind
    if mat == "cock":
        a = me.color_attributes.new("C", "BYTE_COLOR", "CORNER"); c = (*(col or (.05, .05, .055)), 1)
        for d in a.data: d.color = c
    return o
def finish(o, sharp=35):
    bm = bmesh.new(); bm.from_mesh(o.data)
    for f in bm.faces: f.smooth = True
    for e in bm.edges: e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp))
    bm.to_mesh(o.data); bm.free()

def skin(bm, rings, closed=True, cap=(True, True)):
    vs = [[bm.verts.new(p) for p in r] for r in rings]; n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n if closed else n - 1): j = (i + 1) % n; bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap[0]: bm.faces.new(vs[0])
    if cap[1]: bm.faces.new(vs[-1])
    return vs
def spline(st, k=6):
    st = [tuple(s) + ((2, 2) if len(s) == 5 else (s[5],) if len(s) == 6 else ()) for s in st]; out = []
    for i in range(len(st) - 1):
        p = [st[max(i-1, 0)], st[i], st[i+1], st[min(i+2, len(st)-1)]]
        for j in range(k):
            t = j / k; out.append(tuple(.5 * (2*b + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (3*b-a-3*c+d)*t**3) for a, b, c, d in zip(*p)))
    return out + [st[-1]]
def ring(s, x=0, rake=0, n=48, grow=0):
    y, w, ht, hb, zc, et, eb = s; out = []
    for i in range(n):
        a = 2 * math.pi * i / n; c, q = math.cos(a), math.sin(a); e = et if q > 0 else eb; px = (max(w, .001) + grow) * math.copysign(abs(c) ** (2 / e), c); pz = (max(ht if q > 0 else hb, .001) + grow) * math.copysign(abs(q) ** (2 / e), q); out.append((x + px, y + rake * pz, zc + pz))
    return out
def loft(st, x=0, rake=None, k=6, n=48, name="loft", mat="hull", kind="misc", cap=(True, True), grow=0):
    bm = bmesh.new(); S = spline(st, k); skin(bm, [ring(s, x, (rake[0] * max(0, 1 - i / rake[1]) if rake else 0), n, grow) for i, s in enumerate(S)], cap=cap); return link(bm, name, mat, kind)

def activate(o):
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **kw):
    activate(o); m = o.modifiers.new("m", kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier="m")
def join(obs, name=None):
    activate(obs[0])
    for o in obs: o.select_set(True)
    if len(obs) > 1: bpy.ops.object.join()
    if name: obs[0].name = name
    return obs[0]
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def fuse(obs, voxel=.035, smooth=8, cuts=(), target=17000, name="body"):
    """Zlewa bryły w jedną, wygładza przejścia, wycina wloty i kabinę, redukuje siatkę."""
    o = join(obs, name); apply(o, "REMESH", mode="VOXEL", voxel_size=voxel, adaptivity=0); apply(o, "SMOOTH", factor=.5, iterations=smooth); finish(o, 180)
    apply(o, "DECIMATE", ratio=min(1, target * 1.6 / tris(o)))
    for c in cuts:
        n = len(o.data.vertices)
        for s in ("EXACT", "MANIFOLD", "FLOAT"):
            keep = o.data.copy(); apply(o, "BOOLEAN", operation="DIFFERENCE", object=c, solver=s)
            if len(o.data.vertices) != n and len(o.data.polygons) > 1000: break
            print("WYCIECIE nieudane", c.name, s, len(o.data.vertices), n); o.data = keep
        bpy.data.objects.remove(c)
    apply(o, "DECIMATE", ratio=min(1, target / tris(o))); finish(o, 42); o["kind"] = "body"; return o

def foil(le, te, thick, up, a=0., b=1., n=8):
    """Wycinek profilu między ułamkami cięciwy a..b (osobne lotki i klapy)."""
    le, te, up = Vector(le), Vector(te), Vector(up).normalized(); c = (te - le).length; xs = [a + (b - a) * (1 - math.cos(math.pi * i / n)) / 2 for i in range(n + 1)] if a == 0 else [a + (b - a) * i / 4 for i in range(5)]
    f = lambda x: max(.0025 / c, 5 * thick * (.2969 * math.sqrt(x) - .126 * x - .3516 * x * x + .2843 * x ** 3 - .1036 * x ** 4)) * c
    return [le.lerp(te, x) + up * f(x) for x in xs] + [le.lerp(te, x) - up * f(x) for x in reversed(xs[1:] if a == 0 else xs)]
def lerp3(p, q, t): return tuple(a + (b - a) * t for a, b in zip(p, q))
def wing(name, secs, up, kind="wing", hinge=None, flaps=(), spans=9, mirror=True, tip=True):
    """secs: [(LE, TE, grubość)]. hinge(t, cięciwa) -> ułamek cięciwy. flaps: [(t0, t1, nazwa)] ruchome. Zwraca listę obiektów."""
    acc = [0]
    for a, b in zip(secs, secs[1:]): acc.append(acc[-1] + (Vector(b[0]) - Vector(a[0])).cross(Vector((0, 1, 0))).length)
    def at(t):
        d = t * acc[-1]; i = next((i for i in range(len(secs) - 1) if d <= acc[i+1] + 1e-9), len(secs) - 2); f = (d - acc[i]) / (acc[i+1] - acc[i]); a, b = secs[i], secs[i+1]; return lerp3(a[0], b[0], f), lerp3(a[1], b[1], f), a[2] + (b[2] - a[2]) * f
    out = []; knots = sorted({i / spans for i in range(spans + 1)} | {d / acc[-1] for d in acc} | {t for f in flaps for t in f[:2]})
    for sx in ((1, -1) if mirror else (1,)):
        M = lambda p: (p[0] * sx, p[1], p[2]); U = (up[0] * sx, up[1], up[2])
        def piece(nm, ts, a, b, kd, mov=None, gap=0):
            bm = bmesh.new(); R = []
            for i, t in enumerate(ts):
                tt = t + (gap if i == 0 else -gap if i == len(ts) - 1 else 0); L, T, th = at(tt); c = (Vector(T) - Vector(L)).length; h = hinge(tt, c) if hinge else 1; R.append(foil(M(L), M(T), th, U, 0 if a is None else h + .006 / c * 2, h if b is None else 1))
            if tip and ts[-1] == 1 and a is None: L, T, th = at(1); R.append(foil(M(lerp3(L, T, .012)), M(lerp3(T, L, .006)), th * .45, U, 0, h if b is None else 1)); R[-1] = [p + (Vector(M(at(1)[0])) - Vector(M(at(.97)[0]))).normalized() * .035 for p in R[-1]]
            skin(bm, R); o = link(bm, nm, "hull", kd, 48); out.append(o)
            ax = 2 if abs(up[0]) > .7 else 0; o["axis"] = ax; o["plan"] = [v for L, T, th in secs for v in (L[ax], L[1], T[1])] # rzut skrzydła: rozpiętość, natarcie, spływ
            if mov:
                o["mover"] = mov + ("R" if sx > 0 else "L") if mirror else mov; p0, p1 = [Vector(M(lerp3(*at(t)[:2], hinge(t, (Vector(at(t)[1]) - Vector(at(t)[0])).length)))) for t in (ts[0], ts[-1])]; o["hinge"] = [*p0, *p1]
            return o
        tag = ("R" if sx > 0 else "L") if mirror else ""
        if not hinge: piece(name + tag, knots, None, 1, kind)
        else:
            piece(name + tag, knots, None, None, kind); t0 = 0
            for f0, f1, nm in list(flaps) + [(1, 1, None)]:
                if f0 - t0 > .02: piece(name + "te" + tag, [t for t in knots if t0 - 1e-9 <= t <= f0 + 1e-9], 1, 1, kind)
                if nm: piece(nm + tag, [t for t in knots if f0 - 1e-9 <= t <= f1 + 1e-9], 1, 1, kind, nm, .004)
                t0 = f1
    return out
def allmoving(name, secs, up, pivot, mirror=True, kind="stab"):
    out = wing(name, secs, up, kind, spans=6, mirror=mirror)
    for o in out: s = -1 if o.name.endswith("L") else 1; o["mover"] = o.name; o["hinge"] = [secs[0][0][0] * s, pivot, secs[0][0][2], secs[-1][0][0] * s, pivot, secs[-1][0][2]]
    return out

def cyl(name, pts, x=0, z=0, n=20, mat="hull", kind="misc", cap=(True, True), sharp=35): # bryła obrotowa: [(y, r)]
    bm = bmesh.new(); skin(bm, [[(x + max(r, .001) * math.cos(2*math.pi*i/n), y, z + max(r, .001) * math.sin(2*math.pi*i/n)) for i in range(n)] for y, r in pts], cap=cap); return link(bm, name, mat, kind, sharp)
def box(name, c, s, mat="hull", kind="misc", rot=(0, 0, 0), bevel=0, col=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES", profile=.6)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rot[2], 3, "Z") @ Matrix.Rotation(rot[1], 3, "Y") @ Matrix.Rotation(rot[0], 3, "X"), verts=bm.verts); bmesh.ops.translate(bm, vec=c, verts=bm.verts); return link(bm, name, mat, kind, 35, col)
def tube(name, pts, r, mat="hull", kind="misc", n=10, col=None):
    bm = bmesh.new(); P = [Vector(p) for p in pts]; R = []
    for i, p in enumerate(P):
        t = (P[min(i+1, len(P)-1)] - P[max(i-1, 0)]).normalized(); a = t.orthogonal().normalized() if i == 0 else (a - t * a.dot(t)).normalized(); b = t.cross(a); q = r[i] if isinstance(r, (list, tuple)) else r; R.append([p + (a * math.cos(2*math.pi*k/n) + b * math.sin(2*math.pi*k/n)) * q for k in range(n)])
    skin(bm, R); return link(bm, name, mat, kind, 50, col)
def ball(name, c, r, mat="hull", kind="misc", col=None, seg=20):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg * 2 // 3, radius=1); bmesh.ops.scale(bm, vec=r if isinstance(r, tuple) else (r, r, r), verts=bm.verts); bmesh.ops.translate(bm, vec=c, verts=bm.verts); return link(bm, name, mat, kind, 60, col)

def nozzle(x, z, y0, r0, r1, L, n=15, saw=0.):
    """Dysza: osobne płatki z uszczelnieniami, wnętrze, stabilizator płomienia i tarcza żaru."""
    out = []; P = lambda r, a, y: (x + r * math.cos(a), y, z + r * math.sin(a))
    out.append(cyl("nozring", [(y0 + .10, r0 * 1.0), (y0 + .05, r0 * 1.035), (y0 - .03, r0 * 1.035), (y0 - .06, r0 * .985)], x, z, 48, kind="nozzle", cap=(False, False)))
    bm = bmesh.new(); prof = [(0, r0 * .99), (.22, r0 * 1.0), (.5, r0 * .955 + r1 * .03), (.8, (r0 + r1 * 2) / 3), (1, r1)]
    for i in range(n):
        for k, (w, dr, ys) in enumerate(((.80, 0, 0), (.5, -.016, .02))): # płatek i głębsza uszczelka między płatkami
            c = 2 * math.pi * (i + k * .5) / n; h = math.pi / n * w; O, I = [], []
            for f, r in prof: O.append([P(r + dr, c + q * h, y0 - f * (L - ys)) for q in (-1, -.4, .4, 1)]); I.append([P(r + dr - .022, c + q * h, y0 - f * (L - ys)) for q in (1, .4, -.4, -1)])
            if saw and k == 0: O.append([P(r1 * .985, c + q * h * .12, y0 - L - saw) for q in (-1, -.4, .4, 1)]); I.append([P(r1 * .985 - .02, c + q * h * .12, y0 - L - saw) for q in (1, .4, -.4, -1)])
            skin(bm, [a + b for a, b in zip(O, I)])
    out.append(link(bm, "petals", "hull", "nozzle", 25))
    out.append(cyl("nozin", [(y0 - L * .99, r1 - .025), (y0 - L * .55, r1 * .86), (y0 - L * .3, r1 * .80), (y0 + .1, r0 * .84), (y0 + .9, r0 * .82), (y0 + 1.25, r0 * .80)], x, z, 40, kind="nozin", cap=(False, False)))
    bm = bmesh.new() # pierścienie i ramiona stabilizatora płomienia
    for rr in (r0 * .62, r0 * .34): skin(bm, [[P(rr + .022 * math.cos(q), 2*math.pi*i/32, y0 + .62 + .03 * math.sin(q)) for q in (0, 1.57, 3.14, 4.71)] for i in range(33)], cap=(False, False))
    for i in range(12): a = 2*math.pi*i/12; skin(bm, [[P(r, a + s / r, y) for s, y in ((-.012, y0 + .6), (.012, y0 + .6), (.012, y0 + .68), (-.012, y0 + .68))] for r in (r0 * .12, r0 * .80)])
    out.append(link(bm, "holder", "hull", "nozin", 40)); out.append(cyl("burner", [(y0 + .74, r0 * .81), (y0 + .74, .01)], x, z, 32, "glow", "glow", cap=(False, True))); return out

def missile(x, z, y0, L=2.9, r=.064, roll=.785, rail=None):
    out = [cyl("msl", [(y0, .004), (y0 - .05, r * .5), (y0 - .16, r * .86), (y0 - .3, r), (y0 - L + .05, r), (y0 - L, r * .85)], x, z, 18, kind="missile")]; bm = bmesh.new()
    for yy, c0, c1, h in ((y0 - .42, .30, .10, .15), (y0 - L + .62, .55, .38, .20)):
        for i in range(4):
            a = roll + i * math.pi / 2; d = Vector((math.cos(a), 0, math.sin(a))); u = d.cross(Vector((0, 1, 0))); B = Vector((x, 0, z)); skin(bm, [foil(B + d * r * .9 + Vector((0, yy, 0)), B + d * r * .9 + Vector((0, yy - c0, 0)), .05, u, n=4), foil(B + d * (r + h) + Vector((0, yy - c0 + c1, 0)), B + d * (r + h) + Vector((0, yy - c0, 0)), .05, u, n=4)])
    out.append(link(bm, "mslfin", "hull", "missile", 40))
    if rail: out.append(box("rail", (x + rail[0], y0 - L * .55, z + rail[1]), (.07 if rail[1] else .06, L * .72, .10), kind="missile", bevel=.015))
    return out

SUIT, GLOVE, BELT, HELM, GREY, BLACK = (.075, .085, .055), (.03, .03, .032), (.10, .095, .07), (.42, .43, .42), (.085, .09, .095), (.012, .012, .014)
def cockpit(ys, z, w=.36):
    """Fotel wyrzucany, pilot, tablica z ekranami, HUD, konsole. ys = położenie fotela, z = wysokość krawędzi burty."""
    b = lambda n, c, s, col=GREY, rot=(0, 0, 0), bev=.012, mat="cock": box(n, (c[0], ys + c[1], z + c[2]), s, mat, "cock", rot, bev, col); o = []
    o += [b("floor", (0, .55, -.72), (w * 1.9, 2.3, .04), BLACK), b("back", (0, -.52, -.30), (w * 1.8, .05, .85), BLACK)]
    for s in (-1, 1):
        o.append(b("console", (s * w * .80, .45, -.36), (w * .42, 1.25, .5), (.045, .047, .05)))
        for i in range(9): o.append(b("knob", (s * w * (.70 + .2 * (i % 2)), .05 + i * .11, -.10), (.035, .05, .035), ((.35, .33, .30), (.10, .10, .10), (.4, .08, .04))[i % 3], bev=.006))
        o.append(b("rails", (s * .13, -.40, .02), (.05, .08, 1.15), (.12, .12, .12), (-.22, 0, 0)))
    o += [b("panel", (0, 1.05, -.25), (w * 1.75, .10, .50), (.03, .031, .034), (.18, 0, 0), .03), b("glare", (0, 1.10, .02), (w * 1.55, .42, .05), BLACK, (.05, 0, 0), .02), b("seatpan", (0, .10, -.50), (.44, .50, .18), (.07, .075, .06), bev=.04), b("seatback", (0, -.24, -.08), (.42, .13, .86), (.07, .075, .06), (-.22, 0, 0), .04), b("headrest", (0, -.36, .36), (.30, .14, .24), (.05, .05, .05), (-.22, 0, 0), .04), b("seatbox", (0, -.44, .40), (.40, .12, .32), (.11, .115, .11), (-.22, 0, 0), .03)]
    for x, zz, sw in ((-w * .52, -.2, .17), (w * .52, -.2, .17), (0, -.27, .15)): o.append(b("mfd", (x, .985, zz), (sw, .012, sw), mat="screen", rot=(.18, 0, 0), bev=0))
    o += [b("hud1", (0, 1.02, .15), (.17, .012, .17), mat="lens", rot=(-.62, 0, 0), bev=0), b("hudbase", (0, 1.06, .05), (.15, .22, .06), BLACK)]
    T = lambda n, pts, r, col: o.append(tube(n, [(x, ys + y, z + q) for x, y, q in pts], r, "cock", "cock", 12, col)); B = lambda n, c, r, col, mat="cock": o.append(ball(n, (c[0], ys + c[1], z + c[2]), r, mat, "cock", col))
    T("torso", [(0, -.03, -.42), (0, -.06, -.25), (0, -.10, -.05), (0, -.13, .10), (0, -.14, .17)], [.15, .165, .185, .155, .07], SUIT)
    for s in (-1, 1):
        T("arm", [(s * .17, -.12, .07), (s * .245, -.05, -.10), (s * .25, .12, -.22), (s * .235, .34, -.20)], [.062, .055, .047, .036], SUIT); B("hand", (s * .235, .39, -.19), (.042, .055, .04), GLOVE); T("leg", [(s * .09, .05, -.42), (s * .13, .45, -.33), (s * .12, .85, -.55)], [.09, .075, .055], SUIT); T("belt", [(s * .10, .035, .10), (s * .09, .085, -.08), (s * .05, .11, -.26)], .018, BELT)
    T("stick", [(.235, .40, -.30), (.235, .40, -.16)], .016, BLACK); B("vest", (0, .035, -.10), (.15, .09, .15), (.05, .058, .04)); B("neck", (0, -.12, .20), .07, SUIT)
    B("helmet", (0, -.10, .335), (.135, .160, .150), HELM); B("visor", (0, -.045, .345), (.122, .125, .085), None, "lens"); B("mask", (0, .055, .265), (.055, .065, .062), BLACK); T("hose", [(0, .08, .24), (.05, .13, .14), (.10, .10, .0), (.13, .04, -.12)], .017, BLACK); return o
def canopy(st, frames, kind="glass"):
    out = [loft(st, name="canopy", mat="glass", kind="glass", k=7, n=44)]; S = spline(st, 10)
    for y in frames:
        i = min(range(len(S)), key=lambda i: abs(S[i][0] - y)); s = S[i]; bm = bmesh.new(); R = [ring((s[0] + d, *s[1:]), n=44, grow=g) for d, g in ((.055, -.02), (.05, .014), (-.05, .014), (-.055, -.02))]; skin(bm, R, cap=(False, False)); out.append(link(bm, "bow", "hull", "frame", 40))
    return out
def nav(x, y, z, tail=None):
    o = [ball("navL", (-x, y, z), (.035, .08, .035), "navR", "nav", seg=10), ball("navR", (x, y, z), (.035, .08, .035), "navG", "nav", seg=10)]; return o
def dischargers(pts): return [tube("wick", [p, (p[0], p[1] - .22, p[2])], [.010, .004], "dark", "wick", 5) for p in pts]
