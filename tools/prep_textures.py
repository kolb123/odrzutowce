"""Poly Haven (CC0) -> lekkie tekstury gry. blender --background --factory-startup --python prep_textures.py -- ZRODLA WYJSCIE"""
import bpy, sys, json, math, os
import numpy as np
SRC, OUT = sys.argv[-2:]
def load(p):
    im = bpy.data.images.load(p); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[:, :, :3]
def save(a, name, q):
    h, w = a.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.dstack([a, np.ones((h, w, 1), np.float32)]).astype(np.float32).ravel()); im.filepath_raw = os.path.join(OUT, name + ".webp"); im.file_format = "WEBP"; im.save(quality=q); print("ZAPIS", name, a.shape, os.path.getsize(im.filepath_raw) // 1000, "kB")
def blur(a, sigma): # okresowe rozmycie gaussowskie
    h, w = a.shape[:2]; fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None]; g = np.exp(-2 * (math.pi * sigma) ** 2 * (fx * fx + fy * fy)); return np.dstack([np.fft.ifft2(np.fft.fft2(a[:, :, c]) * g).real for c in range(3)])
mean = {}
for i, k in enumerate(("cliff_side", "rock_face", "dry_ground_rocks", "aerial_grass_rock", "dry_river_pebbles")):
    d, n, r = (load(f"{SRC}/{k}/{k}_{m}_2k.jpg") for m in ("diff", "nor_gl", "arm"))
    lin = d ** 2.2; low = blur(lin, 330); avg = lin.mean((0, 1)); f = (avg / np.maximum(low, .004)) ** .75; lin = np.clip(lin * f, 0, 1) # wyrównanie plam, żeby nie było widać powtórzeń
    mean[k] = [round(float(x), 4) for x in lin.mean((0, 1))]; half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    nn = np.dstack([n[:, :, 0], n[:, :, 1], r[:, :, 0]]); save(lin ** (1 / 2.2), f"g{i}_c", 68); save(nn if i == 0 else half(nn), f"g{i}_n", 66 if i == 0 else 78)
s = load(f"{SRC}/sky/kloofendal_48d_partly_cloudy_puresky_4k.hdr"); h, w = s.shape[:2]; lum = s @ np.array([.2126, .7152, .0722], np.float32)
y, x = np.unravel_index(np.argmax(np.where(np.arange(h)[:, None] > h / 2, lum, 0)), lum.shape); core = lum > lum.max() * .3; ys, xs = np.nonzero(core); y, x = ys.mean(), xs.mean()
el, az = (y / h - .5) * 180, (x / w) * 360; up = s[h // 2 - 32:]; hor = s[h // 2 + 6:h // 2 + 40].mean((0, 1)); print("SLONCE elewacja", el, "u", x / w, "max", lum.max(), "horyzont", hor, "zenit", s[-200:].mean((0, 1)), "mediana", np.median(up.reshape(-1, 3), 0))
save(np.clip(up / 2.0, 0, 1) ** .45, "sky", 90)
json.dump({"mean": mean, "sunEl": round(el, 3), "sunU": round(x / w, 5), "horizon": [round(float(v), 4) for v in hor], "skyV0": (h // 2 - 32) / h}, open(f"{OUT}/env.json", "w"))
