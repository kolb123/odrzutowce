"""Serwer wyścigów odrzutowców. Sam Python 3.10+, bez dodatkowych pakietów.

    python server.py            -> http://localhost:8080 (tylko ten komputer / tunel)
    python server.py --lan      -> dostępny też dla innych w tej samej sieci
    python server.py --online   -> tworzy publiczny link przez cloudflared (dla znajomych z internetu)
    python server.py --port 9000
"""
import argparse, asyncio, base64, hashlib, json, math, mimetypes, os, random, re, shutil, struct, subprocess, sys, time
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
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("model/gltf-binary", ".glb")

now = lambda: time.monotonic()


def asset_version():
    """Skrót stanu katalogu assets: zmiana pliku zmienia adresy, więc kopie w pamięci podręcznej są zawsze aktualne."""
    return hashlib.sha1(repr(sorted((f.name, f.stat().st_size, f.stat().st_mtime_ns) for f in (ROOT / "assets").rglob("*") if f.is_file())).encode()).hexdigest()[:10]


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


class Player:
    def __init__(self, pid, sock):
        self.id, self.sock = pid, sock
        self.name, self.color, self.num, self.jet = "Pilot", 0, 1, 0
        self.state, self.fresh = None, False
        self.racing, self.time, self.best = False, None, None

    def info(self):
        return {"id": self.id, "name": self.name, "color": self.color, "num": self.num, "jet": self.jet,
                "racing": self.racing, "time": self.time, "best": self.best}


class Game:
    def __init__(self):
        self.players, self.next_id = {}, 1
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
        for p in self.players.values(): p.racing, p.time, p.best = True, None, None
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
            if isinstance(d, list) and len(d) == 16 and all(
                    isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) and abs(x) < 1e7 for x in d):
                p.state, p.fresh = d, True
        elif t == "ping":
            p.sock.send({"t": "pong", "c": m.get("c") if isinstance(m.get("c"), (int, float)) else 0, "s": now()})
        elif t == "hello":
            name = re.sub(r"[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2066-\u2069]", "", str(m.get("name", "")))
            p.name = name.strip()[:16] or f"Pilot {p.id}"
            p.color = int(m["color"]) % 8 if isinstance(m.get("color"), int) else 0
            p.jet = int(m["jet"]) % 4 if isinstance(m.get("jet"), int) else 0
            self.cast(self.room())
        elif t == "cfg" and self.phase == "free":
            if m.get("laps") in (1, 2, 3, 5): self.laps = m["laps"]
            if m.get("bots") in range(0, 8): self.bots = int(m["bots"])
            self.cast(self.room())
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
                self.check_done()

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
            snap = {}
            for p in self.players.values():
                if p.fresh: snap[p.id] = p.state; p.fresh = False
            if snap and len(self.players) > 1: self.cast({"t": "snap", "p": snap})


game = Game()


async def play(reader, writer, key):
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
    try:
        while (text := await sock.recv()) is not None:
            try: m = json.loads(text)
            except ValueError: continue
            if isinstance(m, dict): game.handle(p, m)
    finally:
        sock.closed = True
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
            return await play(reader, writer, head["sec-websocket-key"])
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
    if not ok: print("Uwaga: po zamknięciu gry sprawdź, czy cloudflared też się wyłączył.", flush=True)


async def tunnel(port):
    """Uruchamia cloudflared, wypisuje link i pilnuje, żeby tunel działał."""
    exe = shutil.which("cloudflared") or next((p for p in (os.path.join(os.environ.get(v, ""), "cloudflared", "cloudflared.exe")
                                               for v in ("ProgramFiles(x86)", "ProgramFiles")) if os.path.isfile(p)), None)
    if not exe:
        print("Brak programu cloudflared. Zainstaluj go: winget install Cloudflare.cloudflared", flush=True); return
    print("Tworzę link dla znajomych...", flush=True)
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
                print(f"\n  LINK DLA ZNAJOMYCH:  {url}\n\n  Działa, dopóki to okno jest otwarte. Po ponownym uruchomieniu będzie inny.", flush=True)
                if sys.stdout.isatty() and os.name == "nt":
                    subprocess.run("clip", input=url.encode(), check=False); print("  Skopiowany do schowka.\n", flush=True)
        print("Tunel się zamknął:\n  " + "\n  ".join(tail), flush=True)
    finally:
        if p.returncode is None: p.terminate()


async def main():
    a = argparse.ArgumentParser()
    a.add_argument("--port", type=int, default=8080)
    a.add_argument("--lan", action="store_true", help="wpuść graczy z tej samej sieci")
    a.add_argument("--online", action="store_true", help="utwórz publiczny link (cloudflared)")
    a = a.parse_args()
    try: srv = await asyncio.start_server(client, "0.0.0.0" if a.lan else "127.0.0.1", a.port)
    except OSError:
        print(f"Port {a.port} jest zajęty. Gra pewnie już działa w innym oknie: zamknij je i spróbuj ponownie."); return
    print(f"Gra działa: http://localhost:{a.port}   (Ctrl+C kończy)", flush=True)
    async with srv:
        await asyncio.gather(srv.serve_forever(), game.loop(), *([tunnel(a.port)] if a.online else []))

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try: asyncio.run(main())
    except KeyboardInterrupt: pass
