-- Non-Steam Achievements: backend.
-- Reads achievement files that games write, matches them to the shortcuts in Steam's
-- shortcuts.vdf and answers the frontend. It never talks to Steam's servers and never
-- touches real Steam achievements.

local logger     = require("logger")
local millennium = require("millennium")
local json       = require("json")
local fs         = require("fs")
local utils      = require("utils")
local store      = require("store")
local vdf        = require("vdf")
local http       = require("http")

local STATE_PATH = fs.parent_path(utils.get_backend_path()) .. "/state.json"
local NEW_WINDOW = 15 * 60 -- an unlock this recent (seconds) still gets a toast when first seen

local state = { notified = {} } -- "<file key>|<id>" -> true
local seen_this_run = {}        -- file key -> true once scanned in this Steam session
local revision = 0

-- Global percentages ("stats": {"url": ...} in a game's file): the developer's server publishes
-- {"players": n, "percentages": {"<achievement id>": %}}. Read only (a GET, nothing sent), at most every
-- STATS_TTL seconds per URL; a failed read keeps the last good answer.
local STATS_TTL = 30 * 60
local stats_cache = {} -- url -> { at, data|nil }

local function stats_url(doc)
  local st = type(doc.stats) == "table" and doc.stats or nil
  local url = st and st.url
  if type(url) ~= "string" or not url:match("^https?://[%w%.%-:]+/") or #url > 300 then return nil end
  return url
end

--- Refreshes one URL when due. Returns true when its numbers changed.
local function stats_refresh(url, force)
  local c = stats_cache[url]
  local now = os.time()
  if c and not force and now - c.at < STATS_TTL then return false end
  stats_cache[url] = { at = now, data = c and c.data or nil }
  local ok, res = pcall(http.get, url, { timeout = 8, user_agent = "nonsteam-achievements/1",
    headers = { Accept = "application/json" } })
  if not ok or not res or res.status ~= 200 or type(res.body) ~= "string" or #res.body > 1024 * 1024 then
    logger:warn("stats: could not read " .. url .. " (" .. tostring(res and res.status or res) .. ")")
    return false
  end
  local ok2, doc = pcall(json.decode, res.body)
  if not ok2 or type(doc) ~= "table" or type(doc.percentages) ~= "table" then
    logger:warn("stats: bad answer from " .. url)
    return false
  end
  local pct = {}
  for id, v in pairs(doc.percentages) do
    local n = tonumber(v)
    if type(id) == "string" and n and n >= 0 and n <= 100 then pct[id] = n end
  end
  local data = { players = tonumber(doc.players) or json.null, percentages = pct }
  local changed = json.encode(data) ~= json.encode(c and c.data or {})
  stats_cache[url].data = data
  return changed
end

--- The cached stats of a file (fetched the first time), or nil.
local function stats_for(doc)
  local url = stats_url(doc)
  if not url then return nil end
  if not stats_cache[url] then stats_refresh(url) end
  return stats_cache[url] and stats_cache[url].data or nil
end

local function load_state()
  local f = io.open(STATE_PATH, "r")
  if not f then return end
  local ok, t = pcall(json.decode, f:read("*a"))
  f:close()
  if ok and type(t) == "table" and type(t.notified) == "table" then state = t end
end

local function save_state()
  local tmp = STATE_PATH .. ".tmp"
  local f = io.open(tmp, "w")
  if not f then return end
  f:write(json.encode(state))
  f:close()
  fs.rename(tmp, STATE_PATH)
end

local function steam_path()
  return (millennium.steam_path():gsub("\\", "/"))
end

--- JSON with every non-ASCII character written as \uXXXX: Millennium hands the frontend the
--- returned bytes as Latin-1, so raw UTF-8 would arrive garbled ("DÃ­a" instead of "Día").
local function ascii_json(s)
  return (s:gsub("[\192-\247][\128-\191]*", function(c)
    local ok, out = pcall(function()
      local b1, cp = c:byte(1), nil
      if b1 < 224 then
        cp = (b1 - 192) * 64 + (c:byte(2) - 128)
      elseif b1 < 240 then
        cp = (b1 - 224) * 4096 + (c:byte(2) - 128) * 64 + (c:byte(3) - 128)
      else
        cp = (b1 - 240) * 262144 + (c:byte(2) - 128) * 4096 + (c:byte(3) - 128) * 64 + (c:byte(4) - 128)
      end
      if cp >= 0x10000 then
        cp = cp - 0x10000
        return string.format("\\u%04x\\u%04x", 0xD800 + math.floor(cp / 1024), 0xDC00 + cp % 1024)
      end
      return string.format("\\u%04x", cp)
    end)
    return ok and out or "?"
  end))
end

local function rpc(fn)
  return function(payload)
    local ok, data = pcall(json.decode, payload or "{}")
    if not ok or type(data) ~= "table" then data = {} end
    local ok2, result = pcall(fn, data)
    if not ok2 then
      logger:error("rpc failed: " .. tostring(result))
      return json.encode({ error = tostring(result) })
    end
    return ascii_json(json.encode(result == nil and {} or result))
  end
end

--- appid of the shortcut a file belongs to (best match) and how strong the match is, or nil.
local function appid_for(e, shortcuts)
  local best, best_score = nil, 0
  for _, sc in ipairs(shortcuts) do
    local s = store.match_score(e.doc, sc)
    if s > best_score then best, best_score = sc.appid, s end
  end
  return best, best_score
end

local BY = { "name", "exe", "shortcut_appid" }

--- Which file each shortcut shows. A file goes to every shortcut it matches best (two shortcuts with the same
--- name both get it); when several files match one shortcut, the strongest match wins (shortcut_appid > exe >
--- name), then the first file by name. A shortcut left without a file takes the one it matches less well (a second
--- copy of a game wrote its own exe in the file they share), the same file GetAchievements finds. Returns { { appid, name, win = {score, entry}, discarded = {...} } }.
local function assign(entries, shortcuts)
  local cands, order = {}, {}
  for _, e in ipairs(entries) do
    if e.doc then
      local best, scores = 0, {}
      for _, sc in ipairs(shortcuts) do
        local sc_score = store.match_score(e.doc, sc)
        scores[#scores + 1] = { sc = sc, s = sc_score }
        if sc_score > best then best = sc_score end
      end
      if best > 0 then
        for _, it in ipairs(scores) do
          if it.s == best then
            local id = it.sc.appid
            if not cands[id] then cands[id] = {}; order[#order + 1] = id end
            table.insert(cands[id], { score = best, entry = e, sc = it.sc })
          end
        end
      end
    end
  end
  for _, sc in ipairs(shortcuts) do
    if not cands[sc.appid] then
      local e, s = store.find_for(sc, entries)
      if e then
        cands[sc.appid] = { { score = s, entry = e, sc = sc } }
        order[#order + 1] = sc.appid
      end
    end
  end
  local out = {}
  for _, id in ipairs(order) do
    local list = cands[id]
    local win = list[1] -- entries come sorted by file name: the first one wins a tie
    for i = 2, #list do
      if list[i].score > win.score then win = list[i] end
    end
    local discarded = {}
    for _, c in ipairs(list) do
      if c ~= win then discarded[#discarded + 1] = c end
    end
    out[#out + 1] = { appid = id, name = win.sc.name, win = win, discarded = discarded }
  end
  return out
end

--- Checks every file for achievements that became unlocked. The first time a file is seen
--- (in this Steam session) its old unlocks are only remembered, unless they are very recent.
local function poll()
  local entries, changed = store.scan()
  for _, e in ipairs(entries) do
    local url = e.doc and stats_url(e.doc)
    if url and stats_cache[url] and stats_refresh(url) then changed = true end
  end
  if changed then revision = revision + 1 end
  local events, dirty = {}, false
  local now = os.time()
  local shortcuts = nil
  for _, e in ipairs(entries) do
    if e.doc then
      local known_file = seen_this_run[e.key]
      for id, at in pairs(store.unlocked_set(e)) do
        local k = e.key .. "|" .. id
        if not state.notified[k] then
          state.notified[k] = true
          dirty = true
          local fresh = type(at) == "number" and (now - at) < NEW_WINDOW and (now - at) > -NEW_WINDOW
          if known_file or fresh then
            local a = store.clean_one(e, id)
            if a then
              a.game = (type(e.doc.game) == "table" and type(e.doc.game.name) == "string") and e.doc.game.name or e.key
              a.key = e.key
              a.icon = store.icon_uri(a.icon) or json.null -- one icon: small enough to send inline
              a.icon_locked = json.null
              shortcuts = shortcuts or assign(entries, vdf.shortcuts(steam_path()))
              a.appid = json.null
              for _, g in ipairs(shortcuts) do
                if g.win.entry == e then a.appid = g.appid; break end
              end
              events[#events + 1] = a
            end
          end
        end
      end
      seen_this_run[e.key] = true
    end
  end
  if dirty then save_state() end
  return events
end

local function find_shortcut(data)
  local appid = tonumber(data.appid)
  local sc = appid and vdf.by_appid(steam_path(), appid) or nil
  if not sc then
    sc = { appid = appid or -1, name = data.name or "", exe = "" }
  elseif (sc.name or "") == "" then
    sc.name = data.name or ""
  end
  return sc
end

---------------------------------------------------------------------------------------
-- Functions the frontend calls (each takes one JSON string and returns one).

--- { appid, name } -> { found, folder, data? }
function GetAchievements(payload)
  return rpc(function(data)
    local entries = store.scan()
    local sc = find_shortcut(data)
    local e, score = store.find_for(sc, entries)
    if not e then return { found = false, folder = store.folder() } end
    local out = store.export(e)
    out.matched_by = ({ "name", "exe", "shortcut_appid" })[score]
    return { found = true, folder = store.folder(), data = out }
  end)(payload)
end

--- {} -> { revision, games[] }: every shortcut that has a file, with its achievements.
--- See assign() for which file each shortcut gets.
function GetAll(payload)
  return rpc(function()
    local entries = store.scan()
    local shortcuts = vdf.shortcuts(steam_path())
    local games = {}
    for _, g in ipairs(assign(entries, shortcuts)) do
      local e = g.win.entry
      local x = store.export(e)
      x.appid = g.appid
      x.stats = stats_for(e.doc) or json.null
      games[#games + 1] = x
    end
    return { revision = revision, games = games }
  end)(payload)
end

--- { path } -> { uri|null }: one icon as a data: URL (only icons the files refer to).
function GetIcon(payload)
  return rpc(function(data)
    return { uri = store.icon_uri(data.path) or json.null }
  end)(payload)
end

--- {} -> { revision, events[] } : called every few seconds.
function Poll(payload)
  return rpc(function()
    local events = poll()
    return { revision = revision, events = events }
  end)(payload)
end

--- {} -> folder, every file with its errors and the shortcut it belongs to.
function GetStatus(payload)
  return rpc(function()
    local entries = store.scan()
    local shortcuts = vdf.shortcuts(steam_path())
    local used, dropped = {}, {} -- entry -> { {appid, name, by[, winner]} }
    for _, g in ipairs(assign(entries, shortcuts)) do
      used[g.win.entry] = used[g.win.entry] or {}
      table.insert(used[g.win.entry], { appid = g.appid, name = g.name, by = BY[g.win.score] })
      for _, c in ipairs(g.discarded) do
        dropped[c.entry] = dropped[c.entry] or {}
        table.insert(dropped[c.entry], { appid = g.appid, name = g.name, by = BY[c.score], winner = g.win.entry.key })
      end
    end
    local list = {}
    for _, e in ipairs(entries) do
      local item = { file = e.path, key = e.key, error = e.err or json.null, matches = {},
        used_for = used[e] or {}, discarded_for = dropped[e] or {} }
      if e.doc then
        local x = store.export(e)
        item.game = x.game.name
        item.unlocked = x.unlocked
        item.total = x.total
        for _, sc in ipairs(shortcuts) do
          local s = store.match_score(e.doc, sc)
          if s > 0 then
            item.matches[#item.matches + 1] = { appid = sc.appid, name = sc.name, by = BY[s] }
          end
        end
      end
      list[#list + 1] = item
    end
    return { folder = store.folder(), format = store.FORMAT, files = list, shortcuts = #shortcuts }
  end)(payload)
end

--- {} -> creates the folder if missing (so "open folder" has something to open).
function EnsureFolder(payload)
  return rpc(function()
    local ok, err = fs.create_directories(store.folder())
    return { folder = store.folder(), ok = ok ~= nil, error = err or json.null }
  end)(payload)
end

---------------------------------------------------------------------------------------

local function on_load()
  load_state()
  fs.create_directories(store.folder())
  logger:info("achievement folder: " .. store.folder())
  millennium.ready()
end

local function on_frontend_loaded()
  logger:info("frontend loaded")
end

local function on_unload()
  save_state()
end

return {
  on_load = on_load,
  on_frontend_loaded = on_frontend_loaded,
  on_unload = on_unload,
}
