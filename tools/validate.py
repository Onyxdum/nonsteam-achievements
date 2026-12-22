#!/usr/bin/env python3
"""Check Non-Steam Achievements files (format nonsteam-achievements/1). Python 3.8+, no dependencies.

    python tools/validate.py                 # every *.json in the achievement folder
    python tools/validate.py my-game.json    # one or more files

Exit code 0 = no errors (warnings allowed), 1 = errors.
"""
import json
import os
import re
import sys
from pathlib import Path

MAX_ICON = 1024 * 1024
ICON_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico", ".bmp"}
FORMAT_RE = re.compile(r"^nonsteam-achievements/(\d+)(\.\d+)?$")
ISO_RE = re.compile(r"^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?")


def folder():
    if os.environ.get("NONSTEAM_ACHIEVEMENTS_DIR"):
        return Path(os.environ["NONSTEAM_ACHIEVEMENTS_DIR"])
    if sys.platform == "win32" and os.environ.get("APPDATA"):
        return Path(os.environ["APPDATA"]) / "NonSteamAchievements"
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "NonSteamAchievements"


def check_text(v, where, errors):
    if v is None or isinstance(v, str):
        return
    if isinstance(v, dict) and v and all(isinstance(x, str) for x in v.values()):
        return
    errors.append(f"{where}: must be a string or an object of language -> string")


def check_icon(v, base, where, errors, warnings):
    if v is None:
        return
    if not isinstance(v, str) or not v:
        errors.append(f"{where}: must be a non-empty string")
        return
    if v.startswith("data:"):
        if not v.startswith("data:image/"):
            errors.append(f"{where}: data URLs must be images")
        return
    if re.match(r"^https?://", v):
        warnings.append(f"{where}: web icons need a connection and may be blocked; a local file is safer")
        return
    p = Path(v[8:] if v.startswith("file:///") else v)
    if not p.is_absolute():
        p = base / p
    if not p.is_file():
        errors.append(f"{where}: file not found: {p}")
    elif p.stat().st_size > MAX_ICON:
        errors.append(f"{where}: {p.name} is {p.stat().st_size} bytes (max {MAX_ICON})")
    elif p.suffix.lower() not in ICON_EXT:
        warnings.append(f"{where}: unusual icon type {p.suffix}")


def validate(path: Path):
    errors, warnings = [], []
    raw = path.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        warnings.append("file starts with a UTF-8 BOM (accepted, but better without)")
        raw = raw[3:]
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        return [f"not valid UTF-8: {e}"], warnings
    try:
        doc = json.loads(text)
    except ValueError as e:
        return [f"invalid JSON: {e}"], warnings
    if not isinstance(doc, dict):
        return ["the top level must be an object"], warnings

    stem = path.name[:-5] if path.name.lower().endswith(".json") else path.stem
    if "." not in stem:
        warnings.append(f'file name "{path.name}" may clash with another game: use a reversed domain, e.g. "com.yourstudio.{stem}.json"')

    fmt = doc.get("format")
    if fmt is None:
        warnings.append('no "format": readers assume "nonsteam-achievements/1"')
    else:
        m = FORMAT_RE.match(str(fmt))
        if not m:
            errors.append(f'"format" must look like "nonsteam-achievements/1", got {fmt!r}')
        elif m.group(1) != "1":
            errors.append(f"format major version {m.group(1)} is not supported by format-1 readers")

    game = doc.get("game")
    if game is None:
        errors.append('no "game": the file cannot be matched to a Steam shortcut')
    elif not isinstance(game, dict):
        errors.append('"game" must be an object')
    else:
        if not any(game.get(k) for k in ("name", "exe", "shortcut_appid", "aliases")):
            errors.append('"game" needs at least one of name, aliases, exe, shortcut_appid')
        for k in ("name", "exe"):
            if k in game and (not isinstance(game[k], str) or not game[k]):
                errors.append(f'game.{k} must be a non-empty string')
        if "aliases" in game and not (isinstance(game["aliases"], list) and all(isinstance(a, str) and a for a in game["aliases"])):
            errors.append("game.aliases must be a list of non-empty strings")
        sid = game.get("shortcut_appid")
        if sid is not None and not (isinstance(sid, int) and 2**31 <= sid < 2**32):
            errors.append("game.shortcut_appid must be a non-Steam shortcut appid (2147483648..4294967295)")

    stats = doc.get("stats")
    if stats is not None:
        if not isinstance(stats, dict) or not isinstance(stats.get("url"), str) or not re.match(r"^https?://", stats["url"]):
            errors.append('"stats" must be {"url": "https://..."}')
        elif stats["url"].startswith("http://") and not re.match(r"^http://(localhost|127\.0\.0\.1)[:/]", stats["url"]):
            warnings.append('"stats.url" is plain http: prefer https')

    achs = doc.get("achievements")
    if not isinstance(achs, list):
        errors.append('"achievements" must be a list')
        return errors, warnings
    if not achs:
        warnings.append("no achievements")
    seen = set()
    for i, a in enumerate(achs):
        where = f"achievements[{i}]"
        if not isinstance(a, dict):
            errors.append(f"{where}: must be an object")
            continue
        aid = a.get("id")
        if not isinstance(aid, (str, int)) or isinstance(aid, bool) or aid == "":
            errors.append(f"{where}: needs an \"id\" (string or integer)")
        else:
            where = f"achievements[{i}] ({aid})"
            if str(aid) in seen:
                errors.append(f"{where}: duplicate id")
            seen.add(str(aid))
        check_text(a.get("name"), where + ".name", errors)
        check_text(a.get("description"), where + ".description", errors)
        if a.get("name") is None:
            warnings.append(f"{where}: no name, the id will be shown")
        for k in ("icon", "icon_locked"):
            check_icon(a.get(k), path.parent, f"{where}.{k}", errors, warnings)
        for k in ("hidden", "unlocked"):
            if k in a and not isinstance(a[k], bool):
                errors.append(f"{where}.{k}: must be true or false")
        at = a.get("unlocked_at")
        if at is not None:
            if isinstance(at, bool) or not (isinstance(at, (int, float)) and at >= 0 or isinstance(at, str) and ISO_RE.match(at)):
                errors.append(f"{where}.unlocked_at: must be unix seconds/milliseconds or an ISO 8601 date")
            if a.get("unlocked") is not True:
                warnings.append(f"{where}: unlocked_at is set but unlocked is not true")
        elif a.get("unlocked") is True:
            warnings.append(f"{where}: unlocked without unlocked_at (no date is shown and no toast on first read)")
        pr = a.get("progress")
        if pr is not None:
            ok = isinstance(pr, dict) and isinstance(pr.get("current"), (int, float)) and isinstance(pr.get("max"), (int, float)) and pr["max"] > 0
            if not ok:
                errors.append(f"{where}.progress: must be {{\"current\": number, \"max\": number > 0}}")
    return errors, warnings


def main(argv):
    files = [Path(p) for p in argv] or sorted(folder().glob("*.json"))
    if not files:
        print(f"no files in {folder()}")
        return 0
    bad = 0
    for f in files:
        errors, warnings = validate(f)
        status = "ERROR" if errors else "ok"
        print(f"{status:5}  {f}")
        for e in errors:
            print(f"       error:   {e}")
        for w in warnings:
            print(f"       warning: {w}")
        bad += bool(errors)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
