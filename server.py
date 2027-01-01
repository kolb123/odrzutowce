"""Serwer wyścigów odrzutowców. Sam Python 3.10+, bez dodatkowych pakietów.

    python server.py            -> http://localhost:8080 (tylko ten komputer / tunel)
    python server.py --lan      -> dostępny też dla innych w tej samej sieci
    python server.py --online   -> tworzy publiczny link przez cloudflared (dla znajomych z internetu)
    python server.py --port 9000
"""
import argparse, asyncio, base64, hashlib, json, math, mimetypes, os, random, re, shutil, struct, subprocess, sys, time, unicodedata
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = (Path(__file__).parent / "public").resolve()
MAX_PLAYERS = 12
MAX_FRAME = 4096
TICK = 1 / 25
COUNTDOWN = 6.0        # s od wciśnięcia startu do zielonego światła
FINISH_GRACE = 60.0    # s na dolecenie po pierwszym na mecie
RESULTS = 14.0
RACE_LIMIT = 900.0
CHAT_LEN = 120
MIN_LAP = 62.0         # s; tor ma 28 km, więc szybciej się nie da nawet na samym dopalaczu
LAP_ROAD = 21000.0     # m (razem z tajnymi skrótami), które maszyna musi naprawdę przelecieć, żeby okrążenie trafiło do rekordów
RECORDS = Path(__file__).parent / "rekordy-2.json"   # czasy z krótszego toru zostają w rekordy.json
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("model/gltf-binary", ".glb")

now = lambda: time.monotonic()


def asset_version():
    """Skrót stanu katalogu assets: zmiana pliku zmienia adresy, więc kopie w pamięci podręcznej są zawsze aktualne."""
    return hashlib.sha1(repr(sorted((f.name, f.stat().st_size, f.stat().st_mtime_ns) for f in (ROOT / "assets").rglob("*") if f.is_file())).encode()).hexdigest()[:10]


def clean(text, limit):
    """Cudzy tekst: bez znaków sterujących, niewidocznych i odwracających kierunek, najwyżej 2 znaki łączące z rzędu."""
    out, marks = [], 0
    for ch in unicodedata.normalize("NFC", str(text)[:limit * 4]):
        cat = unicodedata.category(ch)
        if ch.isspace() or ch in "\u115f\u1160\u2800\u3164\uffa0": ch = " "
        elif cat in ("Cc", "Cf", "Cs", "Co", "Zl", "Zp"): continue
        marks = marks + 1 if cat in ("Mn", "Me") else 0
        if marks <= 2: out.append(ch)
    return " ".join("".join(out).split())[:limit].strip()


def number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and abs(x) < 1e7 and math.isfinite(x)


class Bucket:
    """Limit częstotliwości: `size` naraz, potem jedna sztuka co `every` sekund."""
    def __init__(self, size, every): self.size, self.every, self.left, self.at = size, every, float(size), now()
    def take(self):
        t = now(); self.left = min(self.size, self.left + (t - self.at) / self.every); self.at = t
        if self.left < 1: return False
        self.left -= 1; return True


class Records:
    """10 najlepszych okrążeń i wyścigów (osobno dla każdej długości), po jednym wyniku na pseudonim."""
    RACES = ("1", "2", "3", "5")

    def __init__(self, path):
        self.path, self.dirty, self.locked, self.warned = Path(path), False, False, False
        self.laps, self.races = [], {k: [] for k in self.RACES}
        try: raw = json.loads(self.path.read_text("utf-8"))
        except FileNotFoundError: return
        except (ValueError, RecursionError):          # uszkodzony plik odkładamy na bok, nie kasujemy
            bad = self.path.with_name(self.path.stem + "-uszkodzone.json")
            try: os.replace(self.path, bad); print(f"The records file was damaged. Copy: {bad.name}. Starting a new table.", flush=True)
            except OSError: self.locked = True
            return
        except OSError as e:                           # nie da się odczytać: nie nadpisujemy
            self.locked = True; print(f"Cannot read the records ({e}). New ones will not be saved.", flush=True); return
        if not isinstance(raw, dict): return
        races = raw.get("races") if isinstance(raw.get("races"), dict) else {}
        self.laps = self.tidy(raw.get("laps"), MIN_LAP)
        for k in self.RACES: self.races[k] = self.tidy(races.get(k), MIN_LAP * int(k))

    @staticmethod
    def tidy(rows, least):
        """Tylko poprawne wpisy; plik mógł ktoś zmienić ręcznie."""
        best = {}
        for r in rows if isinstance(rows, list) else []:
            if not isinstance(r, dict) or not number(r.get("time")) or r["time"] < least: continue
            name = clean(r.get("name", ""), 16); jet = r.get("jet")
            row = {"name": name or "Pilot", "time": round(float(r["time"]), 3), "jet": jet % 4 if isinstance(jet, int) else 0, "date": clean(r.get("date", ""), 10)}
            key = row["name"].casefold()
            if key not in best or row["time"] < best[key]["time"]: best[key] = row
        return sorted(best.values(), key=lambda r: r["time"])[:10]

    def add(self, kind, p, value):
        """kind: "lap" albo liczba okrążeń wyścigu. Zwraca miejsce 1–10 albo None."""
        rows = self.laps if kind == "lap" else self.races[kind]
        row = {"name": p.name, "time": round(float(value), 3), "jet": p.jet, "date": time.strftime("%Y-%m-%d")}
        new = self.tidy(rows + [row], MIN_LAP if kind == "lap" else MIN_LAP * int(kind))
        place = next((i for i, r in enumerate(new, 1) if r["name"].casefold() == p.name.casefold() and r["time"] == row["time"]), None)
        if place is None or new == rows: return None
        if kind == "lap": self.laps = new
        else: self.races[kind] = new
        self.dirty = True; return place

    def view(self): return {"t": "rec", "laps": self.laps, "races": self.races}

    def write(self, text):
        """Zapis atomowy: najpierw plik tymczasowy, potem podmiana, więc nigdy nie zostaje pół pliku."""
        tmp = self.path.with_name(self.path.name + ".tmp")
        with open(tmp, "w", encoding="utf-8") as f: f.write(text); f.flush(); os.fsync(f.fileno())
        os.replace(tmp, self.path)

    def save(self):
        if not self.dirty or self.locked: return
        self.dirty = False
        try: self.write(json.dumps({"laps": self.laps, "races": self.races}, ensure_ascii=False, indent=1))
        except OSError as e:
            self.dirty = True
            if not self.warned: self.warned = True; print(f"Cannot save the records ({e}). Will try again.", flush=True)

    async def keeper(self):
        while True:
            await asyncio.sleep(1)
            if self.dirty and not self.locked: await asyncio.to_thread(self.save)


class Socket:
    """Minimalny WebSocket po stronie serwera (RFC 6455)."""
    def __init__(self, reader, writer):
        self.r, self.w, self.closed = reader, writer, False

    async def recv(self):
        """Zwraca tekst albo None po zamknięciu."""
        buf, started = b"", False
        while True:
            h = await self.r.readexactly(2)
            fin, op, masked, n = h[0] & 0x80, h[0] & 15, h[1] & 0x80, h[1] & 127
            if n == 126: n = struct.unpack(">H", await self.r.readexactly(2))[0]
            elif n == 127: n = struct.unpack(">Q", await self.r.readexactly(8))[0]
            if not masked or n > MAX_FRAME or len(buf) + n > MAX_FRAME:
                return None
            mask = await self.r.readexactly(4)
            data = await self.r.readexactly(n)
            data = bytes(b ^ mask[i & 3] for i, b in enumerate(data))
            if op == 8: return None
            if op == 9: self.send_raw(10, data[:125]); continue
            if op == 10: continue
            if op == 0 and not started: return None
            started = True
            buf += data
            if fin: return buf.decode("utf-8", "replace")

    def send_raw(self, op, data):
        if self.closed or self.w.is_closing(): return
        n = len(data)
        head = bytes([0x80 | op, n]) if n < 126 else struct.pack(">BBH", 0x80 | op, 126, n) if n < 65536 \
            else struct.pack(">BBQ", 0x80 | op, 127, n)
        # zbyt wolne łącze: porzuć pakiet pozycji zamiast kolejkować bez końca
        if op == 1 and self.w.transport.get_write_buffer_size() > 256_000: return
        self.w.write(head + data)

    def send(self, obj):
        self.send_raw(1, json.dumps(obj, separators=(",", ":")).encode())


# ---- mapa z polami: walka w powietrzu -------------------------------------------------
GUN_DAMAGE, GUN_RANGE = 4, 1900.0
MISSILES, RELOAD = 2, 30.0        # dwie rakiety, każda wraca po 30 s
FLARES, FLARE_RELOAD = 3, 20.0    # trzy wyrzuty flar, każdy wraca po 20 s
SAFE, BOT_DOWN = 4.0, 5.0         # s ochrony po starcie; s do powrotu zestrzelonego bota
BOT_NAMES = ["Bot Spark", "Bot Eaglet", "Bot Eagle", "Bot Kite", "Bot Hawk", "Bot Kestrel", "Bot Falcon"]


def add(a, b, k=1.0): return (a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def unit(a):
    l = math.sqrt(dot(a, a)) or 1.0
    return (a[0] / l, a[1] / l, a[2] / l)


def attitude(fwd, up):
    """Kwaternion maszyny: dziób w -z, pion kabiny w +y."""
    r = unit(cross(fwd, up)); u = cross(r, fwd); b = (-fwd[0], -fwd[1], -fwd[2])
    m = (r[0], u[0], b[0], r[1], u[1], b[1], r[2], u[2], b[2]); t = m[0] + m[4] + m[8]
    if t > 0: s = math.sqrt(t + 1) * 2; return ((m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4)
    if m[0] > m[4] and m[0] > m[8]: s = math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return (s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s)
    if m[4] > m[8]: s = math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return ((m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s)
    s = math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return ((m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s)


class Fighter:
    """Stan walki wspólny dla gracza i bota."""
    def arm(self):
        self.hp, self.kills, self.deaths, self.alive, self.safe, self.hurt_by, self.hurt_at, self.healed = 100.0, 0, 0, False, 0.0, None, -99.0, 0.0
        self.slots, self.flares, self.gun = [0.0] * MISSILES, [0.0] * FLARES, Bucket(12, .046)

    def ammo(self, t): return {"t": "ammo", "slots": [round(max(0.0, r - t), 1) for r in self.slots], "flares": [round(max(0.0, r - t), 1) for r in self.flares]}

    def pos(self): return self.state[:3] if self.state else None
    def vel(self): return self.state[3:6] if self.state else (0, 0, 0)


class Player(Fighter):
    def __init__(self, pid, sock):
        self.id, self.sock = pid, sock
        self.name, self.color, self.num, self.jet = "Pilot", 0, 1, 0
        self.state, self.fresh = None, False
        self.racing, self.time, self.best = False, None, None
        # droga liczona z nadsyłanych pozycji, do sprawdzania rekordów
        self.road, self.spare, self.moved = 0.0, 0.0, now()
        self.lap_road, self.lap_at, self.race_road = 0.0, now(), 0.0
        self.talk, self.react, self.ask = Bucket(5, 1.6), Bucket(4, .9), Bucket(4, 2)
        self.arm()

    def move(self, d):
        """Dolicza przelecianą drogę, ale nie szybciej niż 460 m/s: przeskoki się nie liczą."""
        t = now(); self.spare = min(2000.0, self.spare + 460 * (t - self.moved)); self.moved = t
        if self.state:
            step = min(self.spare, math.dist(self.state[:3], d[:3])); self.spare -= step; self.road += step
        self.state, self.fresh = d, True

    def info(self):
        return {"id": self.id, "name": self.name, "color": self.color, "num": self.num, "jet": self.jet,
                "racing": self.racing, "time": self.time, "best": self.best}


class Game:
    def __init__(self):
        self.players, self.next_id = {}, 1
        self.records, self.stale = None, False    # stale = stan pokoju zmienił się i trzeba go rozesłać
        self.phase = "free"          # free -> count -> race -> results -> free
        self.start_at = self.end_at = 0.0
        self.laps, self.bots, self.seed = 2, 3, 1
        self.grid = []

    def room(self):
        return {"t": "room", "phase": self.phase, "startAt": self.start_at, "endAt": self.end_at,
                "laps": self.laps, "bots": self.bots, "seed": self.seed, "grid": self.grid,
                "players": [p.info() for p in self.players.values()]}

    def cast(self, obj):
        data = json.dumps(obj, separators=(",", ":")).encode()
        for p in self.players.values(): p.sock.send_raw(1, data)

    def begin(self):
        self.phase, self.start_at, self.end_at = "count", now() + COUNTDOWN, 0.0
        self.seed = random.randrange(1, 1 << 30)
        self.grid = list(self.players)
        random.shuffle(self.grid)
        for p in self.players.values(): p.racing, p.time, p.best, p.race_road = True, None, None, p.road
        self.cast(self.room())

    def results(self):
        self.phase, self.end_at = "results", now() + RESULTS
        self.cast(self.room())

    def check_done(self):
        """Koniec, gdy nikt już nie jest w trasie."""
        if self.phase in ("count", "race"):
            racers = [p for p in self.players.values() if p.racing]
            if not racers: self.to_free()
            elif all(p.time is not None for p in racers): self.results()

    def to_free(self):
        self.phase, self.end_at, self.grid = "free", 0.0, []
        for p in self.players.values(): p.racing = False
        self.cast(self.room())

    def handle(self, p, m):
        t = m.get("t")
        if t == "s":
            d = m.get("d")
            if isinstance(d, list) and len(d) == 16 and all(number(x) for x in d): p.move(d)
        elif t == "ping":
            p.sock.send({"t": "pong", "c": m.get("c") if isinstance(m.get("c"), (int, float)) else 0, "s": now()})
        elif t == "hello":
            p.name = clean(m.get("name", ""), 16) or f"Pilot {p.id}"
            p.color = int(m["color"]) % 8 if isinstance(m.get("color"), int) else 0
            p.jet = int(m["jet"]) % 4 if isinstance(m.get("jet"), int) else 0
            self.stale = True
        elif t == "cfg" and self.phase == "free":
            if m.get("laps") in (1, 2, 3, 5): self.laps = m["laps"]
            if m.get("bots") in range(0, 8): self.bots = int(m["bots"])
            self.stale = True
        elif t == "start" and self.phase == "free":
            self.begin()
        elif t == "fin" and self.phase == "race" and p.racing and p.time is None:
            v, b = m.get("time"), m.get("best")
            real = now() - self.start_at
            if isinstance(v, (int, float)) and 20 < v < real + 2:
                p.time = round(float(v), 3)
                p.best = round(float(b), 3) if isinstance(b, (int, float)) and 0 < b < 1e4 else None
                if not self.end_at: self.end_at = now() + FINISH_GRACE
                self.cast(self.room())
                if v > real - 4 and p.road - p.race_road > LAP_ROAD * self.laps: self.record(str(self.laps), p, v)
                self.check_done()
        elif t == "lap":
            v, spent = m.get("time"), now() - p.lap_at
            if number(v) and v >= MIN_LAP:
                fair = spent > v - 2 and p.road - p.lap_road > LAP_ROAD   # tyle czasu i drogi naprawdę minęło
                p.lap_at, p.lap_road = now(), p.road
                if fair: self.record("lap", p, v)
        elif t == "chat" and isinstance(m.get("text"), str):
            text = clean(m["text"], CHAT_LEN)
            if not text: return
            if not p.talk.take(): p.sock.send({"t": "slow"}); return
            self.cast({"t": "chat", "id": p.id, "name": p.name, "color": p.color, "text": text})
        elif t == "react" and m.get("k") in (0, 1, 2, 3) and p.react.take():
            self.cast({"t": "react", "id": p.id, "name": p.name, "color": p.color, "k": int(m["k"])})
        elif t == "rec" and self.records and p.ask.take():
            p.sock.send(self.records.view())

    def record(self, kind, p, value):
        place = self.records.add(kind, p, value) if self.records else None
        if place:
            self.cast({"t": "best", "id": p.id, "name": p.name, "kind": kind, "time": round(float(value), 3), "place": place})
            self.cast(self.records.view())

    async def loop(self):
        while True:
            await asyncio.sleep(TICK)
            t = now()
            if self.phase == "count" and t >= self.start_at:
                self.phase = "race"; self.cast(self.room())
            elif self.phase == "race" and ((self.end_at and t > self.end_at) or t > self.start_at + RACE_LIMIT):
                self.results()
            elif self.phase == "results" and t > self.end_at:
                self.to_free()
            if self.stale: self.stale = False; self.cast(self.room())   # najwyżej raz na takt, nawet gdy ktoś zasypuje serwer
            snap = {}
            for p in self.players.values():
                if p.fresh: snap[p.id] = p.state; p.fresh = False
            if snap and len(self.players) > 1: self.cast({"t": "snap", "p": snap})


class Bot(Fighter):
    """Prosty pilot: goni, celuje z wyprzedzeniem, ucieka, gdy ktoś siedzi mu na ogonie. Leci nad domami, więc nie musi znać terenu."""
    def __init__(self, i):
        self.id, self.name, self.color, self.num, self.jet = 1000 + i, BOT_NAMES[i % 7], (i * 3 + 2) % 8, 90 + i, i % 4
        self.skill, self.bot, self.racing, self.time, self.best = .75 + .25 * ((i * 5) % 7) / 6, True, False, None, None
        self.state = None; self.arm(); self.spawn(now())

    def spawn(self, t):
        a = random.uniform(0, math.tau); self.p = (math.cos(a) * 3300, random.uniform(260, 620), math.sin(a) * 3300); self.d = unit((-math.cos(a), 0, -math.sin(a)))
        self.u, self.w, self.v, self.acc = (0, 1, 0), (0, 0, 0), 230.0, (0, 0, 0)
        self.hp, self.alive, self.safe, self.back, self.target, self.think, self.evade, self.fire = 100.0, True, t + SAFE, 0.0, None, 0.0, 0.0, False
        self.burst, self.next_msl = 0.0, t + random.uniform(20, 50); self.pack(t)

    def pack(self, t):
        q = attitude(self.d, self.u); v = [c * self.v for c in self.d]
        self.state = [round(x, 2) for x in self.p] + [round(x, 2) for x in v] + [round(x, 1) for x in self.acc] + [round(x, 4) for x in q] + [0, (1 if self.v > 262 else 0) | (0 if self.alive else 2) | (16 if self.fire else 0), round(t, 3)]

    def choose(self, arena, t):
        best, score = None, 1e9
        for e in arena.fighters():
            if e is self or not e.alive or not e.state or t < e.safe: continue
            d = math.dist(self.p, e.pos()); crowd = sum(1 for b in arena.foes if b is not self and b.target is e)
            s = d * (.75 if not getattr(e, "bot", False) else 1.0) * (1 + .55 * crowd) * random.uniform(.8, 1.2)
            if s < score: best, score = e, s
        self.target, self.think = best, t + random.uniform(4, 9)

    def step(self, arena, t, dt):
        if not self.alive:
            if t >= self.back: self.spawn(t)
            return
        e = self.target
        if t > self.think or not e or not e.alive or not e.state: self.choose(arena, t); e = self.target
        want, self.fire, fast = self.d, False, False
        if e:
            ep, ev = e.pos(), e.vel(); to = add(ep, self.p, -1); dist = math.sqrt(dot(to, to)) or 1; lead = add(add(to, ev, dist / 1250), self.d, -self.v * dist / 1250); want = unit(lead); fast = dist > 1300
            if dist < 170: want = unit(add(self.d, self.u, .9))                         # za blisko: odskok
            ang = math.acos(max(-1.0, min(1.0, dot(self.d, want))))
            if ang < .11 and 120 < dist < 1000 and t > e.safe and t > self.evade:
                self.burst += dt
                if self.burst % 2.6 < 1.5:                                                # serie z przerwami
                    self.fire = True; aim = (1 - ang / .11) * (1 - dist / 1250) * self.skill
                    if random.random() < 20 * dt * aim * .5: arena.wound(e, GUN_DAMAGE, self, "gun", t)
            if t > self.next_msl and ang < .35 and 600 < dist < 2600 and t > e.safe and not any(m["to"] is e for m in arena.flying.values()):
                self.next_msl = t + random.uniform(45, 95); arena.launch(self, e, list(add(self.p, self.d, 9)), [c * self.v for c in self.d], t)
        # ktoś na ogonie: ostry unik w losową stronę
        if t > self.evade:
            for o in arena.fighters():
                if o is self or not o.alive or not o.state: continue
                r = add(self.p, o.pos(), -1); l = math.sqrt(dot(r, r)) or 1
                if l < 900 and dot(unit(o.vel()), r) / l > .985 and random.random() < dt * .55 * self.skill: self.evade = t + random.uniform(1.6, 3.0); self.jink = unit((random.uniform(-1, 1), random.uniform(-.35, .5), random.uniform(-1, 1))); break
        if t < self.evade: want = unit(add(self.jink, self.d, .25)); fast = True
        # granice mapy i wysokości
        edge = max(abs(self.p[0]), abs(self.p[2]))
        if edge > 4000: want = unit(add(want, unit((-self.p[0], 0, -self.p[2])), (edge - 4000) / 160))
        arc = 1 - math.sqrt(max(0.0, 1 - self.d[1] ** 2)); save = False; flat = math.hypot(self.d[0], self.d[2]) or 1e-3   # arc: ile wysokości zajmie wyprowadzenie
        if self.p[1] < 135 + (620 * arc if self.d[1] < 0 else 0): want = unit((self.d[0] / flat, .45, self.d[2] / flat)); save = True   # prosto do góry, bez skręcania
        elif self.p[1] > 1500 - (620 * arc if self.d[1] > 0 else 0): want = unit((self.d[0] / flat, -.3, self.d[2] / flat))
        # obrót toru lotu z bezwładnością
        c = max(-1.0, min(1.0, dot(self.d, want))); ang = math.acos(c); ax = cross(self.d, want); l = math.sqrt(dot(ax, ax)); rate = min(ang * 2.3, .68 if save else (.42 + .15 * self.skill) * (1.08 if t < self.evade else 1)); goal = tuple(x / l * rate for x in ax) if l > 1e-5 else (0, 0, 0)
        k = 1 - math.exp(-dt * 5.5); self.w = add(self.w, add(goal, self.w, -1), k); d0 = self.d; self.d = unit(add(self.d, cross(self.w, self.d), dt)); self.v += ((278 if fast else 232) - self.v) * (1 - math.exp(-dt * .6))
        self.acc = tuple((a - b) / dt * self.v for a, b in zip(self.d, d0)); lift = add(self.acc, (0, 9.81, 0)); lift = add(lift, self.d, -dot(lift, self.d)); self.u = unit(add(self.u, add(unit(lift), self.u, -1), 1 - math.exp(-dt * 3.4))); self.u = unit(add(self.u, self.d, -dot(self.u, self.d)))
        self.p = add(self.p, self.d, self.v * dt); self.pack(t)


class Arena(Game):
    """Walka bez rund: wchodzisz, strzelasz, wracasz. Trafienia graczy liczy strzelec, rakiety ten, w kogo lecą; serwer pilnuje limitów."""
    def __init__(self):
        super().__init__(); self.bots, self.foes, self.flying, self.shots = 4, [], {}, 1

    def fighters(self): return [*self.players.values(), *self.foes]
    def who(self, i): return self.players.get(i) or next((b for b in self.foes if b.id == i), None)

    def room(self):
        r = super().room(); r["map"] = "fields"
        r["players"] = [{"id": p.id, "name": p.name, "color": p.color, "num": p.num, "jet": p.jet, "racing": False, "time": None, "best": None, "bot": hasattr(p, "bot"), "hp": round(p.hp), "k": p.kills, "d": p.deaths} for p in self.fighters()]
        return r

    def begin(self): pass
    def check_done(self): pass

    def wound(self, p, dmg, by, how, t):
        if not p.alive or t < p.safe: return
        p.hp, p.hurt_by, p.hurt_at = p.hp - dmg, by, t
        if p.hp > 0: self.cast({"t": "hp", "id": p.id, "hp": round(p.hp), "by": by.id}); return
        self.fell(p, by, how, t)

    def fell(self, p, by, how, t):
        p.hp, p.alive = 0.0, False; p.deaths += 1; p.back = t + BOT_DOWN
        if by and by is not p: by.kills += 1
        if hasattr(p, "bot"): p.fire = False; p.pack(t)
        self.cast({"t": "kill", "id": p.id, "by": by.id if by else 0, "k": how}); self.stale = True

    def launch(self, by, to, pos, vel, t):
        m = {"id": self.shots, "by": by, "to": to, "at": t}; self.shots += 1
        m["eta"] = t + 1 + math.dist(pos, to.pos()) / 530; m["flare"] = t + (m["eta"] - t) * random.uniform(.45, .7) if hasattr(to, "bot") and random.random() < .4 else None; self.flying[m["id"]] = m
        self.cast({"t": "msl", "id": m["id"], "by": by.id, "to": to.id, "p": [round(x, 1) for x in pos], "v": [round(x, 1) for x in vel]})

    def land(self, m, hit, t):
        self.flying.pop(m["id"], None); self.cast({"t": "mend", "id": m["id"], "hit": bool(hit)})
        if hit: self.wound(m["to"], 100, m["by"], "missile", t)

    def handle(self, p, m):
        t, kind = now(), m.get("t")
        if kind == "spawn":
            if p.alive: return
            p.hp, p.alive, p.safe, p.hurt_by = 100.0, True, t + SAFE, None; self.cast({"t": "hp", "id": p.id, "hp": 100, "by": 0}); self.stale = True
            p.slots, p.flares = [0.0] * MISSILES, [0.0] * FLARES; p.sock.send(p.ammo(t))   # nowa maszyna startuje z pełnym zapasem
        elif kind == "down":
            if p.alive: self.fell(p, p.hurt_by if t - p.hurt_at < 12 else None, "crash", t)
        elif kind == "hit":
            e, n = self.who(m.get("to")), m.get("n")
            if not isinstance(n, int) or isinstance(n, bool) or not p.alive or not e or e is p or not p.state or not e.state: return
            if math.dist(p.pos(), e.pos()) > GUN_RANGE: return
            n = sum(1 for _ in range(min(max(n, 0), 12)) if p.gun.take())
            if n: p.safe = 0.0; self.wound(e, GUN_DAMAGE * n, p, "gun", t)
        elif kind == "fire":
            e, pos, vel = self.who(m.get("to")), m.get("p"), m.get("v")
            slot = next((i for i, r in enumerate(p.slots) if t >= r), None)
            if slot is None or not p.alive or not e or e is p or not e.alive or not p.state or not e.state or not all(isinstance(q, list) and len(q) == 3 and all(number(x) for x in q) for q in (pos, vel)): return
            if math.dist(pos, p.pos()) > 400 or math.dist(p.pos(), e.pos()) > 5000: return
            p.slots[slot] = t + RELOAD; p.safe = 0.0; p.sock.send(p.ammo(t)); self.launch(p, e, pos, vel, t)
        elif kind == "flare":
            i = next((i for i, r in enumerate(p.flares) if t >= r), None)
            if i is None or not p.alive: return
            p.flares[i] = t + FLARE_RELOAD; p.sock.send(p.ammo(t)); self.cast({"t": "flr", "id": p.id})
        elif kind == "mres":
            f = self.flying.get(m.get("id"))
            if f and p is (f["by"] if hasattr(f["to"], "bot") else f["to"]) and t - f["at"] > .25: self.land(f, m.get("hit") is True, t)
        elif kind == "cfg":
            if m.get("bots") in range(0, 8): self.bots = int(m["bots"]); self.stale = True
        elif kind in ("s", "ping", "hello", "chat", "react"): super().handle(p, m)

    async def loop(self):
        last = now()
        while True:
            await asyncio.sleep(TICK); t = now(); dt = min(.1, max(.001, t - last)); last = t
            if not self.players:
                if self.foes: self.foes, self.flying = [], {}
                continue
            while len(self.foes) < self.bots: self.foes.append(Bot(len(self.foes))); self.stale = True
            while len(self.foes) > self.bots: self.foes.pop(); self.stale = True
            for b in self.foes: b.step(self, t, dt)
            for m in list(self.flying.values()):
                if m["flare"] and t > m["flare"]: m["flare"] = None; self.cast({"t": "flr", "id": m["to"].id})   # bot broni się flarami
                if hasattr(m["by"], "bot") and hasattr(m["to"], "bot"):
                    if t > m["eta"]: self.land(m, random.random() < .55, t)
                elif t - m["at"] > 13: self.land(m, False, t)
            for p in self.fighters():                       # powolna naprawa, gdy nikt nie strzela
                if p.alive and p.hp < 100 and t - p.hurt_at > 10 and t - p.healed > .5: p.hp = min(100.0, p.hp + 3); p.healed = t; self.cast({"t": "hp", "id": p.id, "hp": round(p.hp), "by": 0})
            if self.stale: self.stale = False; self.cast(self.room())
            snap = {b.id: b.state for b in self.foes}
            for p in self.players.values():
                if p.fresh: snap[p.id] = p.state; p.fresh = False
            if snap: self.cast({"t": "snap", "p": snap})


game, arena = Game(), Arena()


async def play(reader, writer, key, game):
    accept = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
    writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                  f"Sec-WebSocket-Accept: {accept}\r\n\r\n").encode())
    sock = Socket(reader, writer)
    if len(game.players) >= MAX_PLAYERS:
        sock.send({"t": "full"}); sock.send_raw(8, b""); await writer.drain(); return
    p = Player(game.next_id, sock)
    game.next_id += 1
    used = {q.num for q in game.players.values()}
    p.num = next(i for i in range(1, 99) if i not in used)
    game.players[p.id] = p
    sock.send({"t": "welcome", "id": p.id, "now": now()})
    game.cast(game.room())
    if game.records: sock.send(game.records.view())
    try:
        while (text := await sock.recv()) is not None:
            try:
                m = json.loads(text)
                if isinstance(m, dict): game.handle(p, m)
            except (ValueError, TypeError, OverflowError, RecursionError): continue   # złe dane nie zrywają gry
    finally:
        sock.closed = True; p.alive = False
        game.players.pop(p.id, None)
        game.cast({"t": "bye", "id": p.id})
        game.cast(game.room())
        game.check_done()


async def client(reader, writer):
    try:
        req = (await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 15)).decode("latin1")
        line, *rest = req.split("\r\n")
        method, target, _ = line.split(" ", 2)
        head = {k.strip().lower(): v.strip() for k, _, v in (h.partition(":") for h in rest if h)}
        url = urlsplit(target); path = unquote(url.path)
        if path == "/ws" and "sec-websocket-key" in head:
            return await play(reader, writer, head["sec-websocket-key"], arena if "map=fields" in url.query else game)
        f = (ROOT / (path.lstrip("/") or "index.html")).resolve()
        ok = method in ("GET", "HEAD") and f.is_relative_to(ROOT) and f.is_file()
        body = f.read_bytes() if ok else b"404"
        if ok and f.name == "index.html": body = body.replace(b"__V__", asset_version().encode())
        # pliki z wersją w adresie przeglądarka może trzymać u siebie: drugie wejście do gry jest szybkie
        cache = "public, max-age=604800, immutable" if ok and path.startswith("/assets/") and url.query == "v=" + asset_version() else "no-cache"
        kind = (mimetypes.guess_type(f.name)[0] or "application/octet-stream") if ok else "text/plain"
        if kind.startswith("text/"): kind += "; charset=utf-8"
        writer.write((f"HTTP/1.1 {'200 OK' if ok else '404 Not Found'}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\n"
                      f"Cache-Control: {cache}\r\n" "X-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n").encode())
        if method != "HEAD": writer.write(body)
        await writer.drain()
    except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError, ConnectionError, ValueError, OSError):
        pass
    finally:
        try: writer.close()
        except Exception: pass


def die_with_me(pid):
    """Windows: proces potomny ginie razem z serwerem, nawet po nagłym zamknięciu (Job Object)."""
    if os.name != "nt": return
    import ctypes
    from ctypes import wintypes as w
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.CreateJobObjectW.restype = k.OpenProcess.restype = w.HANDLE
    k.CreateJobObjectW.argtypes = [w.LPVOID, w.LPCWSTR]; k.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
    k.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, w.LPVOID, w.DWORD]; k.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    class Basic(ctypes.Structure):
        _fields_ = [("a", w.LARGE_INTEGER), ("b", w.LARGE_INTEGER), ("flags", w.DWORD), ("c", ctypes.c_size_t), ("d", ctypes.c_size_t),
                    ("e", w.DWORD), ("f", ctypes.c_size_t), ("g", w.DWORD), ("h", w.DWORD)]
    class Extended(ctypes.Structure):
        _fields_ = [("basic", Basic), ("io", ctypes.c_ulonglong * 6), ("m", ctypes.c_size_t * 4)]
    info = Extended(); info.basic.flags = 0x2000          # KILL_ON_JOB_CLOSE
    job = die_with_me.job = k.CreateJobObjectW(None, None)
    ok = k.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)) and k.AssignProcessToJobObject(job, k.OpenProcess(0x0101, False, pid))
    if not ok: print("Note: after closing the game, check that cloudflared has stopped too.", flush=True)


async def tunnel(port):
    """Uruchamia cloudflared, wypisuje link i pilnuje, żeby tunel działał."""
    exe = shutil.which("cloudflared") or next((p for p in (os.path.join(os.environ.get(v, ""), "cloudflared", "cloudflared.exe")
                                               for v in ("ProgramFiles(x86)", "ProgramFiles")) if os.path.isfile(p)), None)
    if not exe:
        print("cloudflared is missing. Install it: winget install Cloudflare.cloudflared", flush=True); return
    print("Creating a link for your friends...", flush=True)
    p = await asyncio.create_subprocess_exec(exe, "tunnel", "--no-autoupdate", "--url", f"http://localhost:{port}",
                                             stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
    die_with_me(p.pid)
    url, tail, up = None, [], False
    try:
        async for line in p.stderr:
            text = line.decode("utf-8", "replace").strip(); tail = (tail + [text])[-6:]
            if not url and (m := re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", text)): url = m[0]
            if url and not up and "Registered tunnel connection" in text:
                up = True
                print(f"\n  LINK FOR FRIENDS:  {url}\n\n  It works while this window is open. It changes after every restart.", flush=True)
                if sys.stdout.isatty() and os.name == "nt":
                    subprocess.run("clip", input=url.encode(), check=False); print("  Copied to the clipboard.\n", flush=True)
        print("The tunnel closed:\n  " + "\n  ".join(tail), flush=True)
    finally:
        if p.returncode is None: p.terminate()


async def main():
    a = argparse.ArgumentParser()
    a.add_argument("--port", type=int, default=8080)
    a.add_argument("--lan", action="store_true", help="let players from the same network in")
    a.add_argument("--online", action="store_true", help="create a public link (cloudflared)")
    a.add_argument("--rekordy", type=Path, default=RECORDS, help="records file")
    a = a.parse_args()
    try: srv = await asyncio.start_server(client, "0.0.0.0" if a.lan else "127.0.0.1", a.port)
    except OSError:
        print(f"Port {a.port} is in use. The game is probably running in another window: close it and try again."); return
    game.records = Records(a.rekordy)
    print(f"Game running: http://localhost:{a.port}   (Ctrl+C to stop)", flush=True)
    try:
        async with srv:
            await asyncio.gather(srv.serve_forever(), game.loop(), arena.loop(), game.records.keeper(), *([tunnel(a.port)] if a.online else []))
    finally: game.records.save()

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try: asyncio.run(main())
    except KeyboardInterrupt: pass
