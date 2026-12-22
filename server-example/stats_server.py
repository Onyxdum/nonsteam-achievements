#!/usr/bin/env python3
"""Example global-percentages server for Non-Steam Achievements. Python 3.8+, standard library only. MIT.

It does the two things a game needs for Steam's "x % of players have this achievement" line:

    POST /achievements/v1/report          the game sends a player's unlocked ids (needs a player login)
         {"game": "my-game", "unlocked": ["first_win", "secret_ending"]}
    GET  /achievements/v1/<game>.json     public totals, the URL to put in the game file's "stats"
         {"format": "nonsteam-achievements-stats/1", "game": "...", "players": 120,
          "updated": 1797924690, "percentages": {"first_win": 85.0}}

Rules: one list per player and game; a report only ADDS ids (repeating it never inflates the numbers, and a
deleted or older save never takes achievements away); only totals are published, never players.

Who is a player is up to you: see verify_player(). Two ways come with it (STATS_AUTH):
  - "tokens"  (default): X-Player-Id + Authorization: Bearer <token>; players.json in the data folder maps
              each id to the SHA-256 of its token (python stats_server.py add-player <id> prints a token).
  - "discord": X-Discord-Id + Authorization: Bearer <Discord OAuth token>, checked with Discord; only tokens
              issued to your application ids (STATS_DISCORD_APP_IDS) count.
Replace it with your own account system (Steam OpenID, your game's login...) if you have one.

Settings (environment):  STATS_GAMES="my-game,other-game" (required)   STATS_DATA=./stats-data
                         STATS_PORT=8780   STATS_BIND=127.0.0.1   STATS_AUTH=tokens|discord
                         STATS_DISCORD_APP_IDS=123,456 (discord mode)
Run it behind HTTPS (a reverse proxy or a tunnel such as Cloudflare Tunnel): tokens travel in a header.
"""
import hashlib
import json
import os
import re
import secrets
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

GAMES = {g.strip() for g in os.environ.get("STATS_GAMES", "").split(",") if g.strip()}
DATA_DIR = os.environ.get("STATS_DATA", "./stats-data")
PORT = int(os.environ.get("STATS_PORT", "8780"))
BIND = os.environ.get("STATS_BIND", "127.0.0.1")
AUTH = os.environ.get("STATS_AUTH", "tokens")
DISCORD_APP_IDS = {x.strip() for x in os.environ.get("STATS_DISCORD_APP_IDS", "").split(",") if x.strip()}

ID_RE = re.compile(r"^[A-Za-z0-9_.\-]{1,64}$")
PLAYER_RE = re.compile(r"^[A-Za-z0-9_.\-]{1,64}$")
MAX_IDS = 1000
MAX_BODY = 64 * 1024
RATE_WINDOW, RATE_MAX = 60, 60  # requests per IP per minute

LOCK = threading.Lock()
DATA = None          # {"games": {game: {"players": {player: {"unlocked": [...], "ts": n}}}}}
VERSION = 0
PUBLIC_CACHE = {}    # game -> (VERSION, body)
RATE = {}
DISCORD_CACHE = {}   # sha256(token) -> (player id, checked at)


def data_path(name):
    return os.path.join(DATA_DIR, name)


def load():
    global DATA
    if DATA is None:
        try:
            with open(data_path("stats.json"), encoding="utf-8") as f:
                DATA = json.load(f)
        except (OSError, ValueError):
            DATA = {}
        DATA.setdefault("games", {})
    return DATA


def save():
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp = data_path("stats.json.tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(DATA, f, separators=(",", ":"))
    os.replace(tmp, data_path("stats.json"))


# ------------------------------------------------------------------ who is the player
def players_file():
    try:
        with open(data_path("players.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def verify_player(headers):
    """The player id of this request, or None. Replace this with your own login if you have one."""
    auth = headers.get("Authorization", "").strip()
    if not auth.lower().startswith("bearer "):
        return None
    token = auth[7:].strip()
    if not 10 <= len(token) <= 512:
        return None
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()

    if AUTH == "tokens":
        player = headers.get("X-Player-Id", "").strip()
        if not PLAYER_RE.match(player):
            return None
        want = players_file().get(player, "")
        return player if want and secrets.compare_digest(want, digest) else None

    if AUTH == "discord":
        player = headers.get("X-Discord-Id", "").strip()
        if not re.match(r"^[0-9]{15,22}$", player) or not DISCORD_APP_IDS:
            return None
        cached = DISCORD_CACHE.get(digest)
        if cached and cached[0] == player and time.time() - cached[1] < 3600:
            return player
        req = urllib.request.Request("https://discord.com/api/v10/oauth2/@me",
                                     headers={"Authorization": "Bearer " + token, "User-Agent": "nsa-stats/1"})
        try:
            with urllib.request.urlopen(req, timeout=8) as r:
                grant = json.loads(r.read().decode("utf-8"))
        except (urllib.error.URLError, ValueError, OSError):
            return None
        real = str((grant.get("user") or {}).get("id", ""))
        app = str((grant.get("application") or {}).get("id", ""))
        if real != player or app not in DISCORD_APP_IDS:
            return None
        DISCORD_CACHE[digest] = (player, time.time())
        return player
    return None


# ------------------------------------------------------------------ counting
def report(player, body):
    game = str(body.get("game", ""))
    ids = body.get("unlocked")
    if game not in GAMES:
        return 404, {"error": "unknown_game"}
    if not isinstance(ids, list) or len(ids) > MAX_IDS or not all(isinstance(i, str) and ID_RE.match(i) for i in ids):
        return 400, {"error": "bad_list"}
    global VERSION
    with LOCK:
        players = load()["games"].setdefault(game, {}).setdefault("players", {})
        entry = players.get(player) or {}
        merged = sorted(set(ids) | set(entry.get("unlocked", [])))  # only ever adds
        if merged != entry.get("unlocked"):
            players[player] = {"unlocked": merged, "ts": int(time.time())}
            VERSION += 1
            save()
    return 200, {"ok": True}


def public(game):
    with LOCK:
        cached = PUBLIC_CACHE.get(game)
        if cached and cached[0] == VERSION:
            return cached[1]
        players = load()["games"].get(game, {}).get("players", {})
        counts = {}
        for entry in players.values():
            for i in entry.get("unlocked", []):
                counts[i] = counts.get(i, 0) + 1
        total = len(players)
        body = json.dumps({
            "format": "nonsteam-achievements-stats/1",
            "game": game,
            "players": total,
            "updated": int(time.time()),
            "percentages": {i: round(100.0 * n / total, 1) for i, n in sorted(counts.items())} if total else {},
        }, separators=(",", ":")).encode("utf-8")
        PUBLIC_CACHE[game] = (VERSION, body)
        return body


# ------------------------------------------------------------------ HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = "nsa-stats/1"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    def rate_ok(self):
        ip, now = self.client_address[0], time.time()
        with LOCK:
            hits = [t for t in RATE.get(ip, []) if now - t < RATE_WINDOW]
            if len(hits) >= RATE_MAX:
                RATE[ip] = hits
                return False
            hits.append(now)
            RATE[ip] = hits
        return True

    def send(self, code, payload, cache=None):
        body = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        if cache:
            self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if not (path.startswith("/achievements/v1/") and path.endswith(".json")):
            return self.send(404, {"error": "not_found"})
        game = path[len("/achievements/v1/"):-len(".json")]
        if game not in GAMES:
            return self.send(404, {"error": "unknown_game"})
        if not self.rate_ok():
            return self.send(429, {"error": "rate_limit_exceeded"})
        self.send(200, public(game), cache="public, max-age=300")

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/achievements/v1/report":
            return self.send(404, {"error": "not_found"})
        if not self.rate_ok():
            return self.send(429, {"error": "rate_limit_exceeded"})
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0 or length > MAX_BODY:
            return self.send(413 if length > 0 else 400, {"error": "bad_body"})
        raw = self.rfile.read(length)
        player = verify_player(self.headers)
        if player is None:
            return self.send(401, {"error": "not_signed_in"})
        try:
            body = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            body = None
        if not isinstance(body, dict):
            return self.send(400, {"error": "bad_json"})
        code, answer = report(player, body)
        self.send(code, answer)


def add_player(player):
    """Creates (or replaces) a player's token for STATS_AUTH=tokens and prints it once."""
    if not PLAYER_RE.match(player):
        sys.exit("player id: letters, digits, _ . - (1-64)")
    os.makedirs(DATA_DIR, exist_ok=True)
    players = players_file()
    token = secrets.token_urlsafe(32)
    players[player] = hashlib.sha256(token.encode("utf-8")).hexdigest()
    tmp = data_path("players.json.tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(players, f, indent=1)
    os.replace(tmp, data_path("players.json"))
    print(token)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "add-player":
        add_player(sys.argv[2])
        sys.exit(0)
    if not GAMES:
        sys.exit("set STATS_GAMES (comma-separated game ids, the same names the URL uses)")
    if AUTH not in ("tokens", "discord"):
        sys.exit("STATS_AUTH must be tokens or discord")
    print("nonsteam-achievements stats server on http://%s:%d (games: %s, auth: %s, data: %s)"
          % (BIND, PORT, ", ".join(sorted(GAMES)), AUTH, os.path.abspath(DATA_DIR)), flush=True)
    ThreadingHTTPServer((BIND, PORT), Handler).serve_forever()
