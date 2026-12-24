// Write a Non-Steam Achievements file (format nonsteam-achievements/1). C++17, header only, no JSON library.
// MIT, copy freely. Texts must be UTF-8.
//
//   nsa::File f("my-game", "My Game", "MyGame.exe");
//   f.add({"first_win", {{"en", "First Win"}, {"es", "Primera victoria"}}, {}, "icons/first_win.png"});
//   f.unlock("first_win");   // sets unlocked_at to now and saves
//
// It keeps the state you give it; on start-up, call add() for every achievement and unlock() for the
// ones the player already has (pass their real time if you know it).
#pragma once

#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <vector>

namespace nsa {

using Texts = std::map<std::string, std::string>;  // language -> text ("en", "es", ...)

struct Achievement {
    std::string id;
    Texts name, description;
    std::string icon;         // relative to the JSON file, absolute, data: or http(s)
    bool hidden = false;
    bool unlocked = false;
    long long unlocked_at = 0;  // unix seconds, 0 = unknown
    double progress = -1, progress_max = 0;
    std::string icon_locked = {};  // shown while locked; empty = the plugin makes a grey copy of icon
};

inline std::filesystem::path folder() {
    if (const char *e = std::getenv("NONSTEAM_ACHIEVEMENTS_DIR"); e && *e) return e;
#ifdef _WIN32
    if (const char *a = std::getenv("APPDATA"); a && *a) return std::filesystem::path(a) / "NonSteamAchievements";
#endif
    std::filesystem::path base;
    if (const char *x = std::getenv("XDG_DATA_HOME"); x && *x) base = x;
    else if (const char *h = std::getenv("HOME"); h && *h) base = std::filesystem::path(h) / ".local" / "share";
    return base / "NonSteamAchievements";
}

class File {
public:
    File(std::string file_id, std::string game_name, std::string exe = {})
        : path_(folder() / (file_id + ".json")), name_(std::move(game_name)), exe_(std::move(exe)) {}

    void add(Achievement a) {
        for (auto &x : list_) if (x.id == a.id) { x = std::move(a); return; }
        list_.push_back(std::move(a));
    }
    void unlock(const std::string &id, long long when = 0, bool save_now = true) {
        for (auto &x : list_) if (x.id == id && !x.unlocked) {
            x.unlocked = true;
            x.unlocked_at = when ? when : static_cast<long long>(std::time(nullptr));
            x.progress = -1;
        }
        if (save_now) save();
    }
    void set_progress(const std::string &id, double current, double max, bool save_now = true) {
        for (auto &x : list_) if (x.id == id) { x.progress = current; x.progress_max = max; }
        if (save_now) save();
    }

    /// Writes a temporary file and renames it, so a reader never sees half a file.
    bool save() const {
        std::error_code ec;
        std::filesystem::create_directories(path_.parent_path(), ec);
        std::ostringstream o;
        o << "{\n  \"format\": \"nonsteam-achievements/1\",\n  \"game\": {\"name\": " << str(name_);
        if (!exe_.empty()) o << ", \"exe\": " << str(exe_);
        o << "},\n  \"achievements\": [\n";
        for (std::size_t i = 0; i < list_.size(); ++i) {
            const Achievement &a = list_[i];
            o << "    {\"id\": " << str(a.id);
            if (!a.name.empty()) o << ", \"name\": " << texts(a.name);
            if (!a.description.empty()) o << ", \"description\": " << texts(a.description);
            if (!a.icon.empty()) o << ", \"icon\": " << str(a.icon);
            if (!a.icon_locked.empty()) o << ", \"icon_locked\": " << str(a.icon_locked);
            o << ", \"hidden\": " << (a.hidden ? "true" : "false");
            o << ", \"unlocked\": " << (a.unlocked ? "true" : "false");
            if (a.unlocked && a.unlocked_at > 0) o << ", \"unlocked_at\": " << a.unlocked_at;
            if (!a.unlocked && a.progress >= 0 && a.progress_max > 0)
                o << ", \"progress\": {\"current\": " << a.progress << ", \"max\": " << a.progress_max << "}";
            o << "}" << (i + 1 < list_.size() ? "," : "") << "\n";
        }
        o << "  ]\n}\n";
        const auto tmp = std::filesystem::path(path_).concat(".tmp");
        {
            std::ofstream f(tmp, std::ios::binary | std::ios::trunc);
            if (!(f << o.str())) return false;
        }
        std::filesystem::rename(tmp, path_, ec);  // replaces the old file
        return !ec;
    }

private:
    static std::string str(const std::string &s) {
        std::string out = "\"";
        for (unsigned char c : s) {
            if (c == '"' || c == '\\') { out += '\\'; out += static_cast<char>(c); }
            else if (c == '\n') out += "\\n";
            else if (c < 0x20) { char b[8]; std::snprintf(b, sizeof b, "\\u%04x", c); out += b; }
            else out += static_cast<char>(c);
        }
        return out + "\"";
    }
    static std::string texts(const Texts &t) {
        std::string out = "{";
        bool first = true;
        for (const auto &[k, v] : t) { if (!first) out += ", "; first = false; out += str(k) + ": " + str(v); }
        return out + "}";
    }

    std::filesystem::path path_;
    std::string name_, exe_;
    std::vector<Achievement> list_;
};

}  // namespace nsa
