-- Reader for Steam's binary shortcuts.vdf (the list of games added by hand).
-- Read only: this plugin never writes Steam's files.

local fs      = require("fs")
local logger  = require("logger")
local helpers = require("helpers")

local M = {}

local function u32le(s, pos)
  local a, b, c, d = s:byte(pos, pos + 3)
  return a + b * 256 + c * 65536 + d * 16777216
end

local function parse_map(s, pos)
  local t = {}
  while pos <= #s do
    local ty = s:byte(pos)
    pos = pos + 1
    if ty == 8 then return t, pos end
    local z = s:find("\0", pos, true)
    if not z then error("unterminated key") end
    local key = s:sub(pos, z - 1):lower()
    pos = z + 1
    if ty == 0 then
      t[key], pos = parse_map(s, pos)
    elseif ty == 1 then
      local z2 = s:find("\0", pos, true)
      if not z2 then error("unterminated string") end
      t[key] = s:sub(pos, z2 - 1)
      pos = z2 + 1
    elseif ty == 2 then
      t[key] = u32le(s, pos)
      pos = pos + 4
    elseif ty == 3 then -- float32, not needed
      pos = pos + 4
    elseif ty == 7 then -- uint64
      pos = pos + 8
    else
      error("unknown type " .. tostring(ty))
    end
  end
  return t, pos
end

local cache = {} -- path -> { mtime, size, list }

--- Every shortcut of every Steam user on this computer: { appid, name, exe, start_dir }.
---@return table[]
function M.shortcuts(steam_path)
  local out, seen = {}, {}
  local users = fs.list(steam_path .. "/userdata") or {}
  for _, u in ipairs(users) do
    if u.is_directory then
      local p = u.path .. "/config/shortcuts.vdf"
      if fs.exists(p) then
        local mt, sz = fs.last_write_time(p), fs.file_size(p)
        local c = cache[p]
        if not c or c.mtime ~= mt or c.size ~= sz then
          c = { mtime = mt, size = sz, list = {} }
          local f = io.open(p, "rb")
          if f then
            local data = f:read("*a")
            f:close()
            local ok, root = pcall(function()
              local pos = 1
              local ty = data:byte(pos)
              if ty ~= 0 then error("not a map") end
              local z = data:find("\0", pos + 1, true)
              local t = parse_map(data, z + 1)
              return t
            end)
            if ok and type(root) == "table" then
              for _, sc in pairs(root) do
                if type(sc) == "table" and sc.appid then
                  local exe = sc.exe or ""
                  c.list[#c.list + 1] = {
                    appid = sc.appid,
                    name = sc.appname or "",
                    exe = exe:gsub('"', ""),
                    start_dir = (sc.startdir or ""):gsub('"', ""),
                  }
                end
              end
            else
              logger:warn("could not read " .. p .. ": " .. tostring(root))
            end
          end
          cache[p] = c
        end
        for _, sc in ipairs(c.list) do
          if not seen[sc.appid] then
            seen[sc.appid] = true
            out[#out + 1] = sc
          end
        end
      end
    end
  end
  return out
end

function M.by_appid(steam_path, appid)
  for _, sc in ipairs(M.shortcuts(steam_path)) do
    if sc.appid == appid then return sc end
  end
  return nil
end

M.norm_path = helpers.norm_path
return M
