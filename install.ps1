# Copies the plugin into Millennium's plugin folder.
# Usage: powershell -ExecutionPolicy Bypass -File install.ps1 [-SteamPath "C:\Program Files (x86)\Steam"] [-Examples]
#   -Examples  also copies examples\ into the achievement folder (%APPDATA%\NonSteamAchievements).
# Then enable "Non-Steam Achievements" in Steam > Millennium > Plugins (Steam reloads its UI).
param(
  [string]$SteamPath = "",
  [switch]$Examples
)
$ErrorActionPreference = "Stop"
$src = $PSScriptRoot

if (-not $SteamPath) {
  $SteamPath = (Get-ItemProperty -Path "HKCU:\Software\Valve\Steam" -Name SteamPath -ErrorAction SilentlyContinue).SteamPath
}
if (-not $SteamPath -or -not (Test-Path $SteamPath)) { throw "Steam folder not found; pass -SteamPath." }
$plugins = Join-Path $SteamPath "millennium\plugins"
if (-not (Test-Path $plugins)) {
  $plugins = Join-Path $SteamPath "plugins"   # older Millennium releases
  if (-not (Test-Path $plugins)) { throw "Millennium is not installed in $SteamPath." }
}

$dst = Join-Path $plugins "nonsteam-achievements"
New-Item -ItemType Directory -Force -Path (Join-Path $dst "backend") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $dst ".millennium\Dist") | Out-Null
Copy-Item (Join-Path $src "plugin.json") $dst -Force
Copy-Item (Join-Path $src "README.md") $dst -Force -ErrorAction SilentlyContinue
Copy-Item (Join-Path $src "backend\*.lua") (Join-Path $dst "backend") -Force
Copy-Item (Join-Path $src "frontend\index.js") (Join-Path $dst ".millennium\Dist\index.js") -Force
Write-Host "Installed to $dst"

if ($Examples) {
  $dir = if ($env:NONSTEAM_ACHIEVEMENTS_DIR) { $env:NONSTEAM_ACHIEVEMENTS_DIR } else { Join-Path $env:APPDATA "NonSteamAchievements" }
  New-Item -ItemType Directory -Force -Path (Join-Path $dir "icons") | Out-Null
  Copy-Item (Join-Path $src "examples\com.example.example-game.json") $dir -Force
  Copy-Item (Join-Path $src "examples\icons\*") (Join-Path $dir "icons") -Force
  Write-Host "Example copied to $dir"
}
