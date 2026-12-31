"""Buduje odrzutowiec, rozkłada UV, wypala mapy pomocnicze i maluje tekstury (kolor, normalne+maska, AO/szorstkość/metal).
blender --background --factory-startup --python tools/bake_jet.py -- NAZWA WYJSCIE [rozdzielczosc]"""
import bpy, sys, os, math, json, time
import numpy as np
A = sys.argv[sys.argv.index("--") + 1:]; NAME, OUT, RES = A[0], A[1], int(A[2]) if len(A) > 2 else 4096
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jetkit as K, jets
T0 = time.time(); say = lambda *a: print("KROK", NAME, "%.0fs" % (time.time() - T0), *a, flush=True)
K.reset(); J = jets.ALL[NAME](); objs = J["objs"]; hull = [o for o in objs if o.data.materials[0].name == "hull"]
KINDS = ["misc", "body", "wing", "strake", "fin", "stab", "canard", "nozzle", "nozin", "missile", "pod", "frame"]
for i, o in enumerate(hull): o["pid"] = float(i + 1)
# --- UV wspólnego atlasu
bpy.ops.object.select_all(action="DESELECT")
for o in hull: o.data.uv_layers.new(name="UVMap"); o.select_set(True)
bpy.context.view_layer.objects.active = hull[0]; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.0012, area_weight=.2)
bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0016, rotate=True); bpy.ops.object.mode_set(mode="OBJECT"); say("UV")
# --- wypalanie map
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.world = bpy.data.worlds.new("w"); sc.cycles.device = "CPU" # na karcie graficznej wypalanie potrafi się zawiesić
mat = K.MATS["hull"]; nt = mat.node_tree; N_, L_ = nt.nodes, nt.links; out = next(n for n in N_ if n.type == "OUTPUT_MATERIAL"); em = N_.new("ShaderNodeEmission"); tex = N_.new("ShaderNodeTexImage"); N_.active = tex; geo = N_.new("ShaderNodeNewGeometry"); L_.new(em.outputs[0], out.inputs["Surface"])
at = N_.new("ShaderNodeAttribute"); at.attribute_type = "GEOMETRY"; at.attribute_name = "pid"; ao = N_.new("ShaderNodeAmbientOcclusion"); ao.samples = 8; ao.inputs["Distance"].default_value = 1.1; bev = N_.new("ShaderNodeBevel"); bev.samples = 6; bev.inputs["Radius"].default_value = .022; dot = N_.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"; L_.new(bev.outputs[0], dot.inputs[0]); L_.new(geo.outputs["Normal"], dot.inputs[1])
cp = [] # jedna wspólna siatka do wypalania: wielokrotnie szybciej niż część po części
for i, o in enumerate(hull):
    a = o.data.attributes.new("pid", "FLOAT", "FACE"); a.data.foreach_set("value", np.full(len(o.data.polygons), i + 1, np.float32)); c = o.copy(); c.data = o.data.copy(); sc.collection.objects.link(c); cp.append(c); o.hide_render = True
for o in objs:
    if o.data.materials[0].name == "glass": o.hide_render = True
bk = K.join(cp, "bk")
def bake(sock, spp, res=RES):
    im = bpy.data.images.new("b", res, res, alpha=True, float_buffer=True); im.colorspace_settings.name = "Non-Color"; im.generated_color = (0, 0, 0, 0); tex.image = im; [L_.remove(l) for l in list(em.inputs["Color"].links)]; L_.new(sock, em.inputs["Color"]); sc.cycles.samples = spp
    bpy.ops.object.bake(type="EMIT", margin=8 * res // 2048, margin_type="EXTEND", use_clear=True); a = np.empty(res * res * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(res, res, 4)
PID = np.rint(bake(at.outputs["Fac"], 1)[:, :, 0]).astype(np.int16); pos = bake(geo.outputs["Position"], 1)[:, :, :3]; nor = bake(geo.outputs["Normal"], 1)[:, :, :3]; HR = RES // 2
AO = bake(ao.outputs["AO"], 10, HR)[:, :, 0]; EDGE = 1 - bake(dot.outputs["Value"], 6, HR)[:, :, 0]; up2 = lambda a: a.repeat(RES // HR, 0).repeat(RES // HR, 1); bpy.data.objects.remove(bk); say("mapy")
# --- napisy eksploatacyjne w rzucie z góry i z boku
def decals():
    s2 = bpy.data.scenes.new("d"); w = bpy.data.worlds.new("k"); s2.world = w; w.use_nodes = True; next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0, 0, 0, 1); m = bpy.data.materials.new("t"); m.use_nodes = True; e = m.node_tree.nodes.new("ShaderNodeEmission"); m.node_tree.links.new(e.outputs[0], next(n for n in m.node_tree.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    rs = np.random.default_rng(5); W = ["NIE STAWAC", "RATUNEK", "UWAGA WLOT", "PALIWO", "TLEN", "NIE DOTYKAC", "ZACZEP TU", "OLEJ", "HYDR", "ZASILANIE 28V", "PODNOSIC TU", "NIE PCHAC"]; R = []
    for plane in (0, 1):
        for i in range(70):
            c = bpy.data.curves.new("t", "FONT"); c.body = W[rs.integers(len(W))] + ("\n" + "-" * rs.integers(4, 12) if rs.random() < .4 else ""); c.size = rs.choice([.07, .09, .12]); o = bpy.data.objects.new("t", c); c.materials.append(m); s2.collection.objects.link(o); o.location = (rs.uniform(-9, 8), rs.uniform(-5.5, 5.5) if plane == 0 else rs.uniform(-1.0, 1.0), plane * 50)
        cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); cam.data.type = "ORTHO"; cam.data.ortho_scale = 20; cam.location = (0, 0, plane * 50 + 5); cam.data.clip_end = 20; s2.collection.objects.link(cam); s2.camera = cam; s2.render.engine = "CYCLES"; s2.cycles.samples = 4; s2.cycles.use_denoising = False; s2.view_settings.view_transform = "Raw"; s2.render.resolution_x, s2.render.resolution_y = 3200, 2240 if plane == 0 else 480; s2.render.image_settings.file_format = "PNG"; f = os.path.join(bpy.app.tempdir, f"dec{plane}.png"); s2.render.filepath = f; bpy.ops.render.render(write_still=True, scene=s2.name); im = bpy.data.images.load(f, check_existing=False); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); R.append(a.reshape(im.size[1], im.size[0], 4)[:, :, 0])
    [bpy.data.objects.remove(o) for o in list(s2.objects)]; bpy.data.scenes.remove(s2); return R
DEC = decals(); say("napisy")
# --- malowanie: tylko teksele należące do modelu
ok = PID > 0; I = np.nonzero(ok); P = pos[I]; X, Y, Z = P[:, 0], P[:, 1], P[:, 2]; Nn = nor[I]; pid = PID[I]; ax, az = np.abs(Nn[:, 0]), Nn[:, 2]; ao_, ed = up2(AO)[I], np.clip(up2(EDGE)[I] * 9, 0, 1); n = len(X); kindOf = np.array([0] + [KINDS.index(o["kind"]) if o["kind"] in KINDS else 0 for o in hull], np.int8); kind = kindOf[pid]; rg = np.random.default_rng(sum(map(ord, NAME))); is_ = lambda *k: np.isin(kind, [KINDS.index(q) for q in k])
LAT = rg.random((64, 64, 64), np.float32)
def noise(x, y, z): # szum wartości 3D
    i, j, k = (np.floor(v).astype(np.int32) for v in (x, y, z)); f, g, h = ((lambda t: t * t * (3 - 2 * t))((v - q).astype(np.float32)) for v, q in ((x, i), (y, j), (z, k))); i &= 63; j &= 63; k &= 63; i1, j1, k1 = (i + 1) & 63, (j + 1) & 63, (k + 1) & 63
    m = lambda a, b, t: a + (b - a) * t; return m(m(m(LAT[i, j, k], LAT[i1, j, k], f), m(LAT[i, j1, k], LAT[i1, j1, k], f), g), m(m(LAT[i, j, k1], LAT[i1, j, k1], f), m(LAT[i, j1, k1], LAT[i1, j1, k1], f), g), h)
def fbm(s, o=3, ofs=0.): return sum((.5 ** (q + 1)) * noise(X * s * 2 ** q + ofs + q * 7, Y * s * 2 ** q + q * 3, Z * s * 2 ** q + ofs) for q in range(o)) / (1 - .5 ** o)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
n1, n2, n3, n4 = fbm(.55, 3), fbm(2.6, 3, 11), fbm(11, 2, 23), fbm(38, 2, 5); say("szum")
G = np.full(n, 9., np.float32); H = np.zeros(n, np.float32); PAN = np.zeros(n, np.int64) # odległość od linii blach, wysokość, numer panelu
top = np.abs(az) > .62; U = np.where(top, X, Z); body = is_("body"); wings = is_("wing", "strake", "fin", "stab", "canard")
def groove(mask, d): G[mask] = np.minimum(G[mask], d)
y1, y0 = J["nose"], -J["tail"]; fr = [y1 - .95]
while fr[-1] > y0: fr.append(fr[-1] - rg.uniform(.42, .95))
fr = np.array(fr[::-1], np.float32); bay = np.clip(np.searchsorted(fr, Y), 0, len(fr)); near = np.minimum(np.abs(Y - fr[np.clip(bay - 1, 0, len(fr) - 1)]), np.abs(Y - fr[np.clip(bay, 0, len(fr) - 1)])); groove(body, near[body])
LG = np.sort(rg.uniform(.12, 2.6, (len(fr) + 1, 4)), 1).astype(np.float32); LG[:, 0] = rg.uniform(.10, .5, len(LG)); LZ = np.sort(rg.uniform(-1.1, 1.0, (len(fr) + 1, 3)), 1).astype(np.float32)
for q in range(4): m = body & top; groove(m, np.abs(np.abs(X[m]) - LG[bay[m], q])); PAN[m] += (np.abs(X[m]) > LG[bay[m], q]) * 7
for q in range(3): m = body & ~top; groove(m, np.abs(Z[m] - LZ[bay[m], q])); PAN[m] += (Z[m] > LZ[bay[m], q]) * 13
PAN[body] += bay[body] * 101 + (top[body] * 1009) + (X[body] > 0) * 5003 + (az[body] > 0) * 20011
S_, C_ = np.zeros(n, np.float32), np.zeros(n, np.float32) # rozpiętość 0..1, cięciwa 0..1
for i, o in enumerate(hull):
    if "plan" not in o: continue
    m = pid == i + 1
    if not m.any(): continue
    pl = np.array(o["plan"], np.float32).reshape(-1, 3); s = np.abs(P[m, o["axis"]]); od = np.argsort(pl[:, 0]); pl = pl[od]; le, te = np.interp(s, pl[:, 0], pl[:, 1]), np.interp(s, pl[:, 0], pl[:, 2]); span = pl[-1, 0] - pl[0, 0]; t = (s - pl[0, 0]) / span; c = (le - Y[m]) / np.maximum(le - te, .05); S_[m] = t; C_[m] = c
    if o["kind"] == "strake" or span < .7: continue
    d = np.full(m.sum(), 9., np.float32); ch = le - te; sp = [.085, .24, .47, .70] if o["kind"] in ("wing", "fin") else [.09, .55]; pn = np.zeros(m.sum(), np.int64)
    for q in sp: d = np.minimum(d, np.abs(c - q) * ch); pn += (c > q)
    nr = max(2, int(span / .62)); rb = np.linspace(0, 1, nr + 1)[1:-1] + rg.uniform(-.03, .03, nr - 1)
    for q in rb: d = np.minimum(d, np.where((c > .085) & ((pn + int(q * 50)) % 3 != 0), np.abs(t - q) * span, 9)); pn += (t > q) * 11
    G[m] = d; PAN[m] = pn + i * 977 + (Nn[m, 2 if o["axis"] == 0 else 0] > 0) * 40009
# włazy i klapki na śrubach
for q in range(95):
    onb = q < 60; w, h = rg.uniform(.07, .24), rg.uniform(.09, .34); cy = rg.uniform(y0 + 1.6, y1 - 1.4) if onb else rg.uniform(y0 + 1.5, 2); tp = rg.random() < .5 if onb else True; cx = rg.uniform(-1.5, 1.5) if tp and onb else rg.uniform(-.7, .6) if onb else rg.choice([-1, 1]) * rg.uniform(1.6, J["half"] - .6); sg = rg.choice([-1, 1])
    m = np.nonzero((np.abs(Y - cy) < h + .06) & (np.abs(U - cx) < w + .06) & (body if onb else wings) & (top == tp) & ((az if tp else Nn[:, 0]) * sg > 0) & ((X * sg > 0) if not tp else True))[0]
    if len(m) < 50: continue
    a, b = np.abs(U[m] - cx) - w + .04, np.abs(Y[m] - cy) - h + .04; sd = np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - .04; G[m] = np.where(sd < .01, np.abs(sd), G[m]); PAN[m] = np.where(sd < 0, 900000 + q, PAN[m])
    al = np.where(a > b, Y[m], U[m]); r = np.hypot(sd + .028, (np.mod(al, .062) - .031)); H[m] -= .0016 * sm(.0085, .004, r)
gl = sm(.0088, .0030, G) # rowek
rv = np.hypot(G - .030, np.mod(np.where(near < np.abs(G) + .002, U, Y), .048) - .024); riv = sm(.0075, .003, rv) * (body | wings) * (G < .06); PH = np.sin(PAN.astype(np.float64) * 12.9898) * 43758.5453; PH = (PH - np.floor(PH)).astype(np.float32); PH2 = np.mod(PH * 91.7, 1)
H += -.0034 * gl + .0009 * riv + (PH - .5) * .0004 + (n2 - .5) * .0050 * (body | wings) * np.clip(G / .10, 0, 1) # rowki, nity, lekko pofalowana blacha
say("blachy")
# --- barwy (liniowe)
hx = lambda s: np.array([int(s[i:i+2], 16) / 255 for i in (1, 3, 5)], np.float32) ** 2.2
SCH = dict(jastrzab=("#6e777d", "#525b61", "#8a9297", "#596064", .12, .50), husarz=("#5b6164", "#50565a", "#62686b", "#4d5356", .30, .44), wicher=("#7d888f", "#75808a", "#87929a", "#646d73", .10, .48), grom=("#7b8c98", "#4f606e", "#8f9ca5", "#3e464c", .12, .50))[NAME]
c1, c2, c3, cr = map(hx, SCH[:4]); metal = np.full(n, SCH[4], np.float32); rough = np.full(n, SCH[5], np.float32); mix = lambda a, b, t: a + (b - a) * t[:, None]
camo = sm(.50, .515, n1 + (n2 - .5) * .10) if NAME == "grom" else sm(.0, .06, .55 - np.abs(Y + 1.0) * .16 - np.abs(X) * .06 + (n1 - .5) * .5) if NAME == "jastrzab" else sm(.45, .55, n1)
C = mix(np.repeat(c1[None], n, 0), c2, camo); C = mix(C, np.repeat(c3[None], n, 0), sm(-.25, -.55, az)); rad = body & (Y > y1 - 1.62); C[rad] = cr; rough[rad] += .06; metal[rad] = .02
if NAME == "husarz": C = mix(C, np.repeat(hx("#767d80")[None], n, 0), sm(.055, .045, G) * .55) # jaśniejsze taśmy na łączeniach
if NAME == "wicher": m = wings & (C_ < .045); C[m] = hx("#9aa0a3"); metal[m] = .7; rough[m] = .36
C *= (1 + (PH - .5) * .15 + (n1 - .5) * .22 + (n3 - .5) * .10)[:, None]; rough += (PH2 - .5) * .12 + (n2 - .5) * .16
# kolor gracza
sl = S_ + (C_ - .5) * .10; M = np.zeros(n, np.float32); w_ = is_("wing"); M[w_] = (sm(.600, .604, sl) * sm(.804, .800, sl) + sm(.836, .840, sl) * sm(.864, .860, sl))[w_]; f_ = is_("fin") & (Z > .35); M[f_] = sm(.0, .01, Z[f_] - (1.15 if NAME in ("husarz", "grom") else 1.75) + (Y[f_] + 5) * -.42) if True else 0; M[f_] *= sm(.0, .008, np.abs(S_[f_] - .86) - .012); s_ = is_("stab", "canard"); M[s_] = sm(.60, .605, S_[s_] + C_[s_] * .12)
eyeY = -J["eye"][2]; sp = body & top & (az > 0) & (Y < eyeY - 3.6); M[sp] = np.maximum(M[sp], sm(.0, .006, .145 + .02 * (eyeY - Y[sp]) * .4 - np.abs(X[sp])) * sm(-.0, .02, Y[sp] - y0 - 2.2)); sd_ = body & ~top & (Y > eyeY - 3.4) & (Y < y1 - 1.75); q = (Y[sd_] - (eyeY - 3.4)) / (y1 - 1.75 - eyeY + 3.4); zc = -.02 + .10 * (1 - q); M[sd_] = np.maximum(M[sd_], sm(.0, .005, .012 + .085 * (1 - q) - np.abs(Z[sd_] - zc)))
M *= 1 - sm(.60, .66, n3 * .5 + n4 * .5) * .5 * sm(.5, .62, n2); rough = np.where(M > .5, rough - .07, rough)
# gorąca sekcja, dysze, pociski
ny = max(z[2] for z in J["noz"]); hotY = -ny + 1.9; hot = body & (Y < hotY + (n2 - .5) * .02) & (np.min([np.hypot(X - z[0], Z) for z in J["noz"]], 0) < J["noz"][0][3] * 1.75) & (NAME != "husarz"); tint = lambda v: np.stack([.36 + .10 * np.sin(v * 6.3), .33 + .05 * np.sin(v * 6.3 + 1.2), .32 + .09 * np.sin(v * 6.3 + 2.6)], 1).astype(np.float32); C[hot] = tint(n2 * .9 + PH * .8)[hot] * (.72 + .5 * PH2[hot])[:, None]; metal[hot] = .88; rough[hot] = .34 + .14 * n3[hot]; M[hot] = 0
nz = is_("nozzle"); ang = np.arctan2(Z, X - np.sign(X) * abs(J["noz"][0][0])); pt = np.mod(np.sin(np.floor(ang * 7.3) * 78.233) * 43758.5, 1).astype(np.float32); C[nz] = tint(n2 * .5 + pt * .25 + .4)[nz] * (.42 + .22 * pt[nz])[:, None]; metal[nz] = .92; rough[nz] = .36 + .2 * n3[nz]
ni = is_("nozin"); C[ni] = np.array([.30, .27, .235], np.float32) * (.35 + .9 * n2[ni])[:, None]; metal[ni] = .2; rough[ni] = .8; ms = is_("missile"); C[ms] = np.array([.50, .51, .50], np.float32) * (.9 + .2 * n3[ms])[:, None]; metal[ms] = .05; rough[ms] = .42; fy = Y - np.where(ms, np.where(np.abs(X) > J["half"] - .9, J["nose"] * 0 + Y.max(initial=0, where=ms & (np.abs(X) > J["half"] - .9)) if (ms & (np.abs(X) > J["half"] - .9)).any() else 0, Y.max(initial=-9, where=ms & (np.abs(X) <= J["half"] - .9)) if (ms & (np.abs(X) <= J["half"] - .9)).any() else 0), 0); a = ms & (fy > -.13); C[a] = (.02, .02, .025); rough[a] = .12; a = ms & (np.abs(fy + .95) < .035); C[a] = (.55, .36, .03); a = ms & (np.abs(fy + 1.75) < .035); C[a] = (.16, .07, .02)
# zużycie: brud w rowkach i zakamarkach, zacieki z wiatrem, okopcenie, odpryski na krawędziach
dirt = np.exp(-G / .022) * (.35 + .65 * n2) * .50 + (1 - np.clip(ao_, 0, 1)) * (.35 + .5 * n1) * .62; stv = noise(U * 17 + 3, Y * .55 + PH * 5, np.where(top, 0, 9.) + X * .1); dist = np.where(body, np.mod(fr[np.clip(bay, 0, len(fr) - 1)] - Y, 1.), C_); streak = sm(.60, .86, stv) * np.exp(-dist * 2.2) * (.35 + .65 * n1) * (1 + .8 * (az < -.3)); streak *= (body | wings) & ~rad
soot = np.clip(1 - (Y + ny - .2) / 1.9, 0, 1) ** 1.5 * (body | is_("fin", "stab", "nozzle")) * (.25 + .9 * n2) * .62; dark = np.clip(dirt + streak * .42 + soot, 0, .86); C = mix(C, C * .22 + np.array([.010, .0085, .007], np.float32), dark); rough += dark * .22; metal *= 1 - dark * .6
C *= (1 - gl * .50)[:, None]; chip = sm(.50, .66, ed * (.55 + .9 * n3) + (n4 - .5) * .30) * (body | wings | is_("pod", "frame", "misc")) * (NAME != "husarz" or 0.35); le = wings & (C_ < .03); chip = np.where(wings & (C_ > .06) & (C_ < .97), 0, chip); chip = np.maximum(chip, le * sm(.60, .72, n3 * .6 + n4 * .4) * .8); C = mix(C, np.repeat(np.array([[.36, .36, .355]], np.float32), n, 0), chip * .6); metal = mix(metal[:, None], np.full((n, 1), .9, np.float32), chip)[:, 0]; rough = mix(rough[:, None], np.full((n, 1), .33, np.float32), chip)[:, 0]; M *= 1 - chip
u = np.clip(((Y + 10) / 20 * 3200).astype(np.int32), 0, 3199); u = np.where(~top & (Nn[:, 0] < 0), 3199 - u, u); v = np.where(top, ((X + 7) / 14 * 2240).astype(np.int32), ((Z + 1.5) / 3 * 480).astype(np.int32)); dc = np.where(top, DEC[0][np.clip(v, 0, 2239), u], DEC[1][np.clip(v, 0, 479), u]) * (body | is_("wing")) * ~hot * (G > .02) * (np.abs(Z) < 1.5); lum = C.mean(1); C = mix(C, np.where(lum[:, None] > .10, .012, .45).astype(np.float32) * np.ones((1, 3), np.float32), np.clip(dc, 0, 1) * .75); M *= 1 - np.clip(dc, 0, 1)
fmk = is_("frame"); C[fmk] = np.array([.035, .037, .04]); rough[fmk] = .5; say("malowanie")
# --- mapy wynikowe
px = math.sqrt(sum(p.area for o in hull for p in o.data.polygons) / ok.sum()); h = np.zeros((RES, RES), np.float32); h[I] = H; g = lambda ax: (np.roll(h, -1, ax) - np.roll(h, 1, ax)) * ((np.roll(PID, -1, ax) == PID) & (np.roll(PID, 1, ax) == PID) & (np.abs(np.roll(pos, -1, ax) - np.roll(pos, 1, ax)).sum(2) < px * 6)) / (2 * px); nx, ny_ = -g(1), -g(0); l = 1 / np.sqrt(nx * nx + ny_ * ny_ + 1)
def put(cols, fill): r = np.empty((RES, RES, len(cols)), np.float32); r[:] = fill; [r[:, :, k].__setitem__(I, c) for k, c in enumerate(cols)]; return r
def save(a, name, q):
    s = a.shape[0]; im = bpy.data.images.new(name, s, s, alpha=False); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(np.dstack([np.clip(a, 0, 1), np.ones((s, s, 1), np.float32)]).astype(np.float32).ravel()); im.filepath_raw = f"{OUT}/{name}.webp"; im.file_format = "WEBP"; im.save(quality=q); print("ZAPIS", name, s, os.path.getsize(im.filepath_raw) // 1000, "kB", flush=True)
half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4; av = C.mean(0) ** (1 / 2.2)
save(put(list(np.clip(C, 0, 1).T ** (1 / 2.2)), av), f"{NAME}_c", 72); mm = np.zeros((RES, RES), np.float32); mm[I] = M; save(np.dstack([nx * l * .5 + .5, ny_ * l * .5 + .5, mm]), f"{NAME}_n", 74); save(half(put([np.clip(ao_, 0, 1), np.clip(rough, .08, 1), np.clip(metal, 0, 1)], (1, .5, .1))), f"{NAME}_m", 72)
# --- eksport siatek
[L_.remove(l) for l in list(em.outputs[0].links)]; b = next(q for q in N_ if q.type == "BSDF_PRINCIPLED"); L_.new(b.outputs[0], out.inputs["Surface"]); movers = [o for o in hull if "mover" in o]; stat = [o for o in hull if "mover" not in o]; hin = {}
low = []
for o in hull: c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); low.append(c)
low = K.join(low, "low"); K.apply(low, "DECIMATE", ratio=.30); K.finish(low, 46); K.join(stat, "hull"); by = {}
for o in movers: hin[o["mover"]] = [round(v, 4) for v in o["hinge"]]; o.name = "mv_" + o["mover"]
for o in objs:
    try: mt = o.data.materials[0].name
    except ReferenceError: continue
    if mt != "hull": by.setdefault(mt, []).append(o)
for k, v in by.items(): K.join(v, k)
bpy.ops.object.select_all(action="SELECT"); bpy.ops.export_scene.gltf(filepath=f"{OUT}/{NAME}.glb", export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_materials="EXPORT", export_image_format="NONE", export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=15, export_draco_normal_quantization=10, export_draco_texcoord_quantization=14)
json.dump({k: J[k] for k in ("id", "name", "tip", "half", "noz", "eye", "nose", "tail", "num")} | {"hinges": hin}, open(f"{OUT}/{NAME}.json", "w"), ensure_ascii=False); print("ZAPIS glb", os.path.getsize(f"{OUT}/{NAME}.glb") // 1000, "kB trojkaty", {o.name: K.tris(o) for o in bpy.context.scene.objects if o.type == "MESH"}); say("koniec")
