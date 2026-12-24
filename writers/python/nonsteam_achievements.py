"""Write a Non-Steam Achievements file (format nonsteam-achievements/1). Public domain / MIT, copy freely.

    from nonsteam_achievements import AchievementFile
    f = AchievementFile("my-game", name="My Game", exe="MyGame.exe")
    f.add("first_win", name={"en": "First Win", "es": "Primera victoria"}, icon="icons/first_win.png")
    f.unlock("first_win")      # sets unlocked_at to now and saves
"""
import json
import os
import sys
import time
from pathlib import Path


def achievements_folder() -> Path:
    if os.environ.get("NONSTEAM_ACHIEVEMENTS_DIR"):
        return Path(os.environ["NONSTEAM_ACHIEVEMENTS_DIR"])
    if sys.platform == "win32" and os.environ.get("APPDATA"):
        return Path(os.environ["APPDATA"]) / "NonSteamAchievements"
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "NonSteamAchievements"


class AchievementFile:
    def __init__(self, file_id: str, name: str, exe: str = None, aliases=None):
        self.path = achievements_folder() / f"{file_id}.json"
        self.doc = {"format": "nonsteam-achievements/1", "game": {"name": name}, "achievements": []}
        if exe:
            self.doc["game"]["exe"] = exe
        if aliases:
            self.doc["game"]["aliases"] = list(aliases)
        if self.path.exists():  # keep earlier unlocks
            try:
                old = json.loads(self.path.read_text(encoding="utf-8"))
                self.doc["achievements"] = old.get("achievements", [])
            except (OSError, ValueError):
                pass

    def _find(self, ach_id):
        return next((a for a in self.doc["achievements"] if a.get("id") == ach_id), None)

    def add(self, ach_id, name=None, description=None, icon=None, hidden=False, icon_locked=None):
        """icon_locked: shown while locked; without it the plugin makes a grey copy of icon."""
        a = self._find(ach_id) or {"id": ach_id, "unlocked": False}
        given = {"name": name, "description": description, "icon": icon, "icon_locked": icon_locked}
        a.update({k: v for k, v in given.items() if v is not None})
        a["hidden"] = hidden
        if a not in self.doc["achievements"]:
            self.doc["achievements"].append(a)

    def unlock(self, ach_id, when=None, save=True):
        a = self._find(ach_id)
        if a is None:
            raise KeyError(ach_id)
        if not a.get("unlocked"):
            a["unlocked"] = True
            a["unlocked_at"] = int(when if when is not None else time.time())
            a.pop("progress", None)
        if save:
            self.save()

    def set_progress(self, ach_id, current, maximum, save=True):
        a = self._find(ach_id)
        if a is None:
            raise KeyError(ach_id)
        a["progress"] = {"current": current, "max": maximum}
        if save:
            self.save()

    def save(self):
        """Write to a temporary file and rename it, so a reader never sees half a file."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self.doc, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, self.path)
