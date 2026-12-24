# Write a Non-Steam Achievements file (format nonsteam-achievements/1). Godot 4. MIT, copy freely.
#
#   var ach := NonSteamAchievements.new("my-game", "My Game", "MyGame.exe")
#   ach.add("first_win", {"en": "First Win", "es": "Primera victoria"}, {}, "icons/first_win.png")
#   ach.unlock("first_win")   # sets unlocked_at to now and saves
class_name NonSteamAchievements
extends RefCounted

var path: String
var doc: Dictionary

static func folder() -> String:
	var env := OS.get_environment("NONSTEAM_ACHIEVEMENTS_DIR")
	if env != "":
		return env
	if OS.get_name() == "Windows":
		return OS.get_environment("APPDATA").path_join("NonSteamAchievements")
	var xdg := OS.get_environment("XDG_DATA_HOME")
	if xdg == "":
		xdg = OS.get_environment("HOME").path_join(".local/share")
	return xdg.path_join("NonSteamAchievements")

func _init(file_id: String, game_name: String, exe: String = "") -> void:
	path = folder().path_join(file_id + ".json")
	doc = {"format": "nonsteam-achievements/1", "game": {"name": game_name}, "achievements": []}
	if exe != "":
		doc["game"]["exe"] = exe
	if FileAccess.file_exists(path):  # keep earlier unlocks
		var old = JSON.parse_string(FileAccess.get_file_as_string(path))
		if old is Dictionary and old.get("achievements") is Array:
			doc["achievements"] = old["achievements"]

func _find(id: String):
	for a in doc["achievements"]:
		if str(a.get("id")) == id:
			return a
	return null

# icon_locked: shown while locked; empty = the plugin makes a grey copy of icon.
func add(id: String, name = null, description = null, icon: String = "", hidden := false, icon_locked: String = "") -> void:
	var a = _find(id)
	if a == null:
		a = {"id": id, "unlocked": false}
		doc["achievements"].append(a)
	if name != null and not (name is Dictionary and name.is_empty()):
		a["name"] = name
	if description != null and not (description is Dictionary and description.is_empty()):
		a["description"] = description
	if icon != "":
		a["icon"] = icon
	if icon_locked != "":
		a["icon_locked"] = icon_locked
	a["hidden"] = hidden

func unlock(id: String, save_now := true) -> void:
	var a = _find(id)
	if a == null:
		push_error("unknown achievement " + id)
		return
	if not a.get("unlocked", false):
		a["unlocked"] = true
		a["unlocked_at"] = int(Time.get_unix_time_from_system())
		a.erase("progress")
	if save_now:
		save()

func set_progress(id: String, current: float, maximum: float, save_now := true) -> void:
	var a = _find(id)
	if a != null:
		a["progress"] = {"current": current, "max": maximum}
	if save_now:
		save()

# Writes a temporary file and renames it, so a reader never sees half a file.
func save() -> void:
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var tmp := path + ".tmp"
	var f := FileAccess.open(tmp, FileAccess.WRITE)
	if f == null:
		return
	f.store_string(JSON.stringify(doc, "  "))
	f.close()
	if FileAccess.file_exists(path):
		DirAccess.remove_absolute(path)
	DirAccess.rename_absolute(tmp, path)
