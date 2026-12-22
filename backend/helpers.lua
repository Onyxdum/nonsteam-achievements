-- Small helpers with no Millennium dependency: base64, dates, text normalisation.

local M = {}

local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

---@param data string
---@return string
function M.base64(data)
  local out = {}
  local n = #data
  for i = 1, n, 3 do
    local a, b, c = data:byte(i, i + 2)
    local v = a * 65536 + (b or 0) * 256 + (c or 0)
    local c1 = math.floor(v / 262144) % 64
    local c2 = math.floor(v / 4096) % 64
    local c3 = math.floor(v / 64) % 64
    local c4 = v % 64
    out[#out + 1] = B64:sub(c1 + 1, c1 + 1) .. B64:sub(c2 + 1, c2 + 1)
        .. (b and B64:sub(c3 + 1, c3 + 1) or "=")
        .. (c and B64:sub(c4 + 1, c4 + 1) or "=")
  end
  return table.concat(out)
end

-- Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's algorithm).
local function days_from_civil(y, m, d)
  if m <= 2 then y = y - 1 end
  local era = math.floor(y / 400)
  local yoe = y - era * 400
  local mp = (m + 9) % 12
  local doy = math.floor((153 * mp + 2) / 5) + d - 1
  local doe = yoe * 365 + math.floor(yoe / 4) - math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
end

--- Unix seconds from a number (seconds, or milliseconds if huge) or an ISO 8601 string.
--- A string without a zone is read as UTC.
---@return number|nil
function M.to_unix(v)
  if type(v) == "number" then
    if v > 1e11 then return math.floor(v / 1000) end
    return v
  end
  if type(v) ~= "string" then return nil end
  local y, mo, d = v:match("^%s*(%d%d%d%d)-(%d%d)-(%d%d)")
  if not y then
    local n = tonumber(v)
    if n then return M.to_unix(n) end
    return nil
  end
  local h, mi, s = v:match("[T ](%d%d):(%d%d):?(%d?%d?)")
  local t = days_from_civil(tonumber(y), tonumber(mo), tonumber(d)) * 86400
      + (tonumber(h) or 0) * 3600 + (tonumber(mi) or 0) * 60 + (tonumber(s) or 0)
  local sign, oh, om = v:match("([%+%-])(%d%d):?(%d%d)%s*$")
  if sign and h then
    local off = tonumber(oh) * 3600 + tonumber(om) * 60
    if sign == "+" then t = t - off else t = t + off end
  end
  return t
end

--- Lower case, keep letters/digits (and any non-ASCII byte), drop the rest.
---@param s string
---@return string
function M.norm_name(s)
  if type(s) ~= "string" then return "" end
  return (s:lower():gsub("[%c%p%s]", ""))
end

--- Path for comparisons: no quotes, forward slashes, lower case, no trailing slash.
---@param s string
---@return string
function M.norm_path(s)
  if type(s) ~= "string" then return "" end
  s = s:gsub('"', ""):gsub("\\", "/"):lower()
  s = s:gsub("^%s+", ""):gsub("%s+$", ""):gsub("/+$", "")
  return s
end

---@param s string
---@return string
function M.basename(s)
  return (s:match("([^/]+)$") or s)
end

---@param p string
---@return string
function M.dirname(p)
  p = p:gsub("\\", "/")
  return p:match("^(.*)/[^/]*$") or "."
end

function M.is_absolute(p)
  return p:match("^%a:[/\\]") ~= nil or p:sub(1, 1) == "/" or p:sub(1, 2) == "\\\\"
end

return M
