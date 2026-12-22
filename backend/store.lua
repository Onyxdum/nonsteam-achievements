-- Achievement files: finding the folder, reading the files, matching them to shortcuts.

local fs      = require("fs")
local json    = require("json")
local utils   = require("utils")
local logger  = require("logger")
local helpers = require("helpers")

local M = {}

local MAX_ICON_BYTES = 1024 * 1024
local FORMAT = "nonsteam-achievements/1"
M.FORMAT = FORMAT

local function is_null(v) return v == nil or v == json.null end

--- The folder games write to. Windows: %APPDATA%\NonSteamAchievements.
--- Linux/macOS: $XDG_DATA_HOME/NonSteamAchievements (default ~/.local/share/...).
--- NONSTEAM_ACHIEVEMENTS_DIR overrides both.
function M.folder()
  local env = utils.getenv("NONSTEAM_ACHIEVEMENTS_DIR")
  if env and env ~= "" then return (env:gsub("\\", "/")) end
  local appdata = utils.getenv("APPDATA")
  if appdata and appdata ~= "" then
    return (appdata:gsub("\\", "/")) .. "/NonSteamAchievements"
  end
  local xdg = utils.getenv("XDG_DATA_HOME")
  if not xdg or xdg == "" then xdg = (utils.getenv("HOME") or ".") .. "/.local/share" end
  return xdg .. "/NonSteamAchievements"
end

local files = {}      -- path -> { mtime, size, doc, err }
local icon_cache = {} -- path -> { mtime, uri }

local function read_file(path)
  local f = io.open(path, "rb")
  if not f then return nil end
  local d = f:read("*a")
  f:close()
  return d
end

local MIME = { png = "image/png", jpg = "image/jpeg", jpeg = "image/jpeg", gif = "image/gif",
  webp = "image/webp", svg = "image/svg+xml", ico = "image/x-icon", bmp = "image/bmp" }

local known_icons = {} -- absolute icon paths referenced by the files (GetIcon reads only these)

--- An icon value as a reference: data: and http(s) URLs pass through, file paths (absolute,
--- or relative to the JSON file) become an absolute path. Icons are sent one by one later
--- (Millennium caps one reply at 8 MB, so a game's icons cannot travel in one answer).
local function icon_ref(value, json_path)
  if type(value) ~= "string" or value == "" then return nil end
  if value:match("^data:image/") or value:match("^https?://") then return value end
  local p = value:gsub("^file:///", "")
  if not helpers.is_absolute(p) then p = helpers.dirname(json_path) .. "/" .. p end
  p = p:gsub("\\", "/")
  if not fs.exists(p) then return nil end
  known_icons[p] = true
  return p
end

--- data: URL of an icon file that a scanned file refers to; nil otherwise.
function M.icon_uri(p)
  if type(p) ~= "string" then return nil end
  if p:match("^data:image/") or p:match("^https?://") then return p end
  if not known_icons[p] or not fs.exists(p) then return nil end
  local mt = fs.last_write_time(p)
  local c = icon_cache[p]
  if c and c.mtime == mt then return c.uri end
  local size = fs.file_size(p) or 0
  if size > MAX_ICON_BYTES then
    logger:warn("icon too big (" .. size .. " bytes), skipped: " .. p)
    return nil
  end
  local data = read_file(p)
  if not data then return nil end
  local ext = (p:match("%.(%w+)$") or "png"):lower()
  local uri = "data:" .. (MIME[ext] or "image/png") .. ";base64," .. helpers.base64(data)
  icon_cache[p] = { mtime = mt, uri = uri }
  return uri
end

--- Reads (or reuses) one file. Returns the entry { path, key, doc|nil, err|nil, changed }.
local function load(path)
  local mt, sz = fs.last_write_time(path), fs.file_size(path)
  local e = files[path]
  if e and e.mtime == mt and e.size == sz then
    e.changed = false
    return e
  end
  e = { path = path, key = helpers.basename(path):gsub("%.json$", ""), mtime = mt, size = sz, changed = true }
  local text = read_file(path)
  if not text then
    e.err = "cannot read file"
  else
    if text:sub(1, 3) == "\239\187\191" then text = text:sub(4) end -- UTF-8 BOM
    local ok, doc = pcall(json.decode, text)
    if not ok or type(doc) ~= "table" then
      e.err = "invalid JSON: " .. tostring(doc)
    elseif doc.format ~= nil and doc.format ~= json.null
        and not tostring(doc.format):match("^nonsteam%-achievements/1$")
        and not tostring(doc.format):match("^nonsteam%-achievements/1%.%d+$") then
      e.err = "unsupported format \"" .. tostring(doc.format) .. "\" (this plugin reads nonsteam-achievements/1)"
    elseif type(doc.achievements) ~= "table" then
      e.err = "missing \"achievements\" list"
    else
      e.doc = doc
    end
  end
  if e.err then logger:warn(path .. ": " .. e.err) end
  files[path] = e
  return e
end

--- Every *.json in the folder, read. Returns entries and whether any changed since last call.
function M.scan()
  local dir = M.folder()
  local out, any_changed, present = {}, false, {}
  local list = fs.list(dir) or {}
  table.sort(list, function(a, b) return a.name < b.name end)
  for _, ent in ipairs(list) do
    if ent.is_file and ent.name:lower():match("%.json$") then
      local p = (ent.path:gsub("\\", "/"))
      present[p] = true
      local e = load(p)
      if e.changed then any_changed = true end
      out[#out + 1] = e
    end
  end
  for p in pairs(files) do
    if not present[p] then
      files[p] = nil
      any_changed = true
    end
  end
  return out, any_changed
end

--- The names a file answers to: game.name plus game.aliases.
local function names_of(doc)
  local g = type(doc.game) == "table" and doc.game or {}
  local names = {}
  if type(g.name) == "string" then names[#names + 1] = g.name end
  if type(g.aliases) == "table" then
    for _, a in ipairs(g.aliases) do
      if type(a) == "string" then names[#names + 1] = a end
    end
  end
  return names, g
end

--- How well a file fits a shortcut: 3 = same appid, 2 = same exe, 1 = same name, 0 = no.
function M.match_score(doc, sc)
  local names, g = names_of(doc)
  if type(g.shortcut_appid) == "number" and g.shortcut_appid == sc.appid then return 3 end
  if type(g.exe) == "string" and g.exe ~= "" and sc.exe and sc.exe ~= "" then
    local want = helpers.norm_path(g.exe)
    local have = helpers.norm_path(sc.exe)
    if want:find("/", 1, true) then
      if want == have then return 2 end
    elseif want == helpers.basename(have) then
      return 2
    end
  end
  local n = helpers.norm_name(sc.name)
  if n ~= "" then
    for _, name in ipairs(names) do
      if helpers.norm_name(name) == n then return 1 end
    end
  end
  return 0
end

--- The file that belongs to a shortcut (best score wins; ties: first file by name).
function M.find_for(sc, entries)
  local best, best_score = nil, 0
  for _, e in ipairs(entries) do
    if e.doc then
      local s = M.match_score(e.doc, sc)
      if s > best_score then best, best_score = e, s end
    end
  end
  return best, best_score
end

--- One achievement in the shape the frontend uses.
local function clean(a, json_path)
  if type(a) ~= "table" then return nil end
  local id = a.id
  if is_null(id) then return nil end
  local unlocked = a.unlocked == true
  local at = (not is_null(a.unlocked_at)) and helpers.to_unix(a.unlocked_at) or nil
  local progress = nil
  if type(a.progress) == "table" and type(a.progress.max) == "number" and a.progress.max > 0 then
    progress = { current = tonumber(a.progress.current) or 0, max = a.progress.max }
  end
  return {
    id = tostring(id),
    name = (not is_null(a.name)) and a.name or tostring(id),
    description = (not is_null(a.description)) and a.description or "",
    hidden = a.hidden == true,
    unlocked = unlocked,
    unlocked_at = at or json.null,
    icon = icon_ref(a.icon, json_path) or json.null,
    icon_locked = icon_ref(a.icon_locked, json_path) or json.null,
    progress = progress or json.null,
  }
end

--- The whole file for the frontend (icons resolved).
function M.export(e)
  local list = {}
  local unlocked = 0
  for _, a in ipairs(e.doc.achievements) do
    local c = clean(a, e.path)
    if c then
      list[#list + 1] = c
      if c.unlocked then unlocked = unlocked + 1 end
    end
  end
  local g = type(e.doc.game) == "table" and e.doc.game or {}
  return {
    file = e.path,
    key = e.key,
    game = { name = (type(g.name) == "string") and g.name or e.key },
    achievements = list,
    unlocked = unlocked,
    total = #list,
  }
end

--- Unlocked achievements of an entry, without icons (cheap): id -> unix time|false.
function M.unlocked_set(e)
  local out = {}
  if not e.doc then return out end
  for _, a in ipairs(e.doc.achievements) do
    if type(a) == "table" and a.unlocked == true and not is_null(a.id) then
      local at = (not is_null(a.unlocked_at)) and helpers.to_unix(a.unlocked_at) or false
      out[tostring(a.id)] = at
    end
  end
  return out
end

function M.clean_one(e, id)
  for _, a in ipairs(e.doc.achievements) do
    if type(a) == "table" and tostring(a.id) == id then return clean(a, e.path) end
  end
  return nil
end

return M
