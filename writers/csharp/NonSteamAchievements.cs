// Write a Non-Steam Achievements file (format nonsteam-achievements/1). MIT, copy freely.
// .NET 6+ / Unity 2021+ (System.Text.Json). In Unity without System.Text.Json, swap the serializer.
//
//   var file = new NonSteamAchievements.AchievementFile("my-game", "My Game", exe: "MyGame.exe");
//   file.Add("first_win", name: new() { ["en"] = "First Win", ["es"] = "Primera victoria" }, icon: "icons/first_win.png");
//   file.Unlock("first_win");   // sets unlocked_at to now and saves

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace NonSteamAchievements
{
    public sealed class Achievement
    {
        [JsonPropertyName("id")] public string Id { get; set; } = "";
        [JsonPropertyName("name")] public Dictionary<string, string>? Name { get; set; }
        [JsonPropertyName("description")] public Dictionary<string, string>? Description { get; set; }
        [JsonPropertyName("icon")] public string? Icon { get; set; }
        /// Shown while locked; null = the plugin makes a grey copy of Icon.
        [JsonPropertyName("icon_locked")] public string? IconLocked { get; set; }
        [JsonPropertyName("hidden")] public bool Hidden { get; set; }
        [JsonPropertyName("unlocked")] public bool Unlocked { get; set; }
        [JsonPropertyName("unlocked_at")] public long? UnlockedAt { get; set; }
        [JsonPropertyName("progress")] public Progress? Progress { get; set; }
    }

    public sealed class Progress
    {
        [JsonPropertyName("current")] public double Current { get; set; }
        [JsonPropertyName("max")] public double Max { get; set; }
    }

    public sealed class Game
    {
        [JsonPropertyName("name")] public string Name { get; set; } = "";
        [JsonPropertyName("exe")] public string? Exe { get; set; }
        [JsonPropertyName("aliases")] public List<string>? Aliases { get; set; }
    }

    public sealed class Document
    {
        [JsonPropertyName("format")] public string Format { get; set; } = "nonsteam-achievements/1";
        [JsonPropertyName("game")] public Game Game { get; set; } = new();
        [JsonPropertyName("achievements")] public List<Achievement> Achievements { get; set; } = new();
    }

    public sealed class AchievementFile
    {
        static readonly JsonSerializerOptions Options = new()
        {
            WriteIndented = true,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };

        public string Path { get; }
        public Document Doc { get; }

        public static string Folder()
        {
            var env = Environment.GetEnvironmentVariable("NONSTEAM_ACHIEVEMENTS_DIR");
            if (!string.IsNullOrEmpty(env)) return env;
            if (OperatingSystem.IsWindows())
                return System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "NonSteamAchievements");
            var xdg = Environment.GetEnvironmentVariable("XDG_DATA_HOME");
            if (string.IsNullOrEmpty(xdg))
                xdg = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".local", "share");
            return System.IO.Path.Combine(xdg, "NonSteamAchievements");
        }

        public AchievementFile(string fileId, string gameName, string? exe = null)
        {
            Path = System.IO.Path.Combine(Folder(), fileId + ".json");
            Doc = new Document { Game = new Game { Name = gameName, Exe = exe } };
            try   // keep earlier unlocks
            {
                if (File.Exists(Path))
                    Doc.Achievements = JsonSerializer.Deserialize<Document>(File.ReadAllText(Path))?.Achievements ?? new();
            }
            catch (Exception) { }
        }

        public void Add(string id, Dictionary<string, string>? name = null, Dictionary<string, string>? description = null,
                        string? icon = null, bool hidden = false, string? iconLocked = null)
        {
            var a = Doc.Achievements.FirstOrDefault(x => x.Id == id);
            if (a == null) { a = new Achievement { Id = id }; Doc.Achievements.Add(a); }
            a.Name = name ?? a.Name;
            a.Description = description ?? a.Description;
            a.Icon = icon ?? a.Icon;
            a.IconLocked = iconLocked ?? a.IconLocked;
            a.Hidden = hidden;
        }

        public void Unlock(string id, bool save = true)
        {
            var a = Doc.Achievements.First(x => x.Id == id);
            if (!a.Unlocked)
            {
                a.Unlocked = true;
                a.UnlockedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                a.Progress = null;
            }
            if (save) Save();
        }

        public void SetProgress(string id, double current, double max, bool save = true)
        {
            Doc.Achievements.First(x => x.Id == id).Progress = new Progress { Current = current, Max = max };
            if (save) Save();
        }

        /// Writes a temporary file and renames it, so a reader never sees half a file.
        public void Save()
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
            var tmp = Path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(Doc, Options));
            File.Move(tmp, Path, overwrite: true);
        }
    }
}
