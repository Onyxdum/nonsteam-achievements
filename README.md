# Non-Steam Achievements

[![Millennium](https://img.shields.io/badge/Millennium-v3.8%2B-blue)](https://steambrew.app)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-blue)](#)
[![Format](https://img.shields.io/badge/Format-nonsteam--achievements%2F1-green)](schema/nonsteam-achievements-1.json)
[![License](https://img.shields.io/badge/License-MIT-orange)](LICENSE)
[![Language](https://img.shields.io/badge/Language-ES%20%7C%20EN-purple)](#)

> **Aviso / Notice:**  
> Plugin de [Millennium](https://steambrew.app) mantenido por **[Onyxdum](https://github.com/Onyxdum)**. Los logros que muestra **no son logros de Steam**: no se desbloquea nada en Steam, no se envía nada a sus servidores y solo se ven en tu ordenador (tu perfil y tus amigos no los ven).  
> A [Millennium](https://steambrew.app) plugin maintained by **[Onyxdum](https://github.com/Onyxdum)**. The achievements it shows **are not Steam achievements**: nothing is unlocked on Steam, nothing is sent to its servers, and they are only visible on your computer (your profile and friends don't see them).

---

## Español

**Logros para los juegos que añades a Steam a mano**, mostrados con **la propia interfaz de logros de Steam**. Cualquier juego, port o herramienta puede darlos escribiendo un archivo JSON sencillo; el plugin se encarga de mostrarlos y de avisar.

### Qué trae
- Literalmente logros de steam.

### Juegos compatibles
| Juego / Game | Estado / Status |
| --- | --- |
| [PvZ2Native WDRPC](https://github.com/Onyxdum/PvZ2NativeWDRPC) | 🟢 75 logros en 6 idiomas / 75 achievements in 6 languages |
| El tuyo / Yours | Ver [Para desarrolladores](#para-desarrolladores--for-developers) |

### Instalación
1. Instala [Millennium](https://steambrew.app) en Steam (probado con v3.8.0).
2. Descarga este repositorio (**Code → Download ZIP**) y descomprímelo.
3. Ejecuta el instalador:
   ```powershell
   powershell -ExecutionPolicy Bypass -File install.ps1
   ```
   Copia el plugin a `Steam\millennium\plugins\nonsteam-achievements`. Con `-Examples` copia también un juego de ejemplo.
4. En Steam, abre **Millennium → Plugins**, activa **Non-Steam Achievements** y deja que Steam recargue su interfaz.

No hace falta compilar nada. Para desinstalarlo, desactívalo en Millennium y borra la carpeta del plugin; la carpeta de logros es de los juegos, bórrala solo si quieres.

### Dónde guardan los juegos sus logros
| Sistema | Carpeta |
| --- | --- |
| Windows | `%APPDATA%\NonSteamAchievements\` |
| Linux / macOS | `$XDG_DATA_HOME/NonSteamAchievements/` (por defecto `~/.local/share/NonSteamAchievements/`) |
| Cualquiera | la variable de entorno `NONSTEAM_ACHIEVEMENTS_DIR`, si existe |

Cada `*.json` de esa carpeta es un juego. El plugin la vuelve a leer cada 2 segundos. Nombra tu archivo como un dominio invertido, por ejemplo `com.tuestudio.tujuego.json`, para que otro juego no use el mismo nombre y lo pise.

---

## English

**Achievements for the games you add to Steam by hand**, shown with **Steam's own achievement UI**. Any game, port or tool can provide them by writing a simple JSON file; the plugin takes care of showing them and of the notifications.

### What's included
- Literally steam achievements.

### Installation
1. Install [Millennium](https://steambrew.app) on Steam (tested with v3.8.0).
2. Download this repository (**Code → Download ZIP**) and unzip it.
3. Run the installer:
   ```powershell
   powershell -ExecutionPolicy Bypass -File install.ps1
   ```
   It copies the plugin to `Steam\millennium\plugins\nonsteam-achievements`. `-Examples` also copies an example game.
4. In Steam, open **Millennium → Plugins**, enable **Non-Steam Achievements** and let Steam reload its UI.

Nothing to build. To uninstall, disable it in Millennium and delete the plugin folder; the achievement folder belongs to the games, delete it only if you want to.

### Where games keep their achievements
| System | Folder |
| --- | --- |
| Windows | `%APPDATA%\NonSteamAchievements\` |
| Linux / macOS | `$XDG_DATA_HOME/NonSteamAchievements/` (default `~/.local/share/NonSteamAchievements/`) |
| Any | the `NONSTEAM_ACHIEVEMENTS_DIR` environment variable, if set |

Every `*.json` in that folder is one game. The plugin re-reads it every 2 seconds. Name your file like a reversed domain, e.g. `com.yourstudio.yourgame.json`, so another game never picks the same name and overwrites it.

---

## Formato / Format

`nonsteam-achievements/1` — un archivo por juego / one file per game ([esquema / schema](schema/nonsteam-achievements-1.json), [ejemplo / example](examples/com.example.example-game.json)).

```json
{
  "$schema": "https://raw.githubusercontent.com/Onyxdum/nonsteam-achievements/main/schema/nonsteam-achievements-1.json",
  "format": "nonsteam-achievements/1",
  "game": { "name": "Example Game", "aliases": ["Example Game (PC)"], "exe": "ExampleGame.exe" },
  "achievements": [
    {
      "id": "first_steps",
      "name": { "en": "First Steps", "es": "Primeros pasos" },
      "description": { "en": "Finish the first level.", "es": "Termina el primer nivel." },
      "icon": "icons/first-steps.png",
      "unlocked": true,
      "unlocked_at": "2026-12-20T18:42:00Z"
    },
    { "id": "collector", "name": "Collector", "unlocked": false, "progress": { "current": 32, "max": 50 } }
  ]
}
```

**`game`** — gana la coincidencia más fuerte / the strongest match wins:

| Campo / Field | Coincide si… / Matches when… |
| --- | --- |
| `shortcut_appid` | Es el appid del acceso directo. / It is the shortcut's appid. |
| `exe` | Es el ejecutable del acceso directo: un nombre (`pvz2.exe`) compara el nombre del archivo; una ruta, la ruta entera. / It is the shortcut's executable: a bare name compares the file name; a path compares the whole path. |
| `name`, `aliases` | El nombre del acceso directo es igual, sin contar mayúsculas, espacios ni signos. / The shortcut's name is equal, ignoring case, spaces and punctuation. |

**`achievements[]`**

| Campo / Field | Tipo / Type | Descripción / Description |
| --- | --- | --- |
| `id` | texto / string | **Obligatorio.** Estable: nunca lo cambies ni lo reutilices. / **Required.** Stable: never rename or reuse it. |
| `name`, `description` | texto u objeto de idiomas / string or language object | `{"es": …, "en": …}` o nombres de Steam (`"spanish"`, `"latam"`…). / or Steam language names. |
| `icon`, `icon_locked` | texto / string | Ruta relativa al JSON, absoluta, `data:image/…` o `https://…`; PNG, JPG, GIF, WebP, SVG, ICO, BMP; máx. 1 MB. / Path relative to the JSON, absolute, data or https URL; max 1 MB. |
| `icon_locked` (detalle / detail) | | Lo que se ve mientras está bloqueado: tu propio icono, tal cual, o nada y el plugin usa una copia en gris y más oscura de `icon`. Puedes mezclar las dos cosas. / What shows while it is locked: your own icon, untouched, or leave it out and the plugin uses a grey, darker copy of `icon`. You can mix both. |
| `hidden` | booleano / boolean | Oculto hasta desbloquearlo. / Hidden until unlocked. |
| `unlocked` | booleano / boolean | `true` si está desbloqueado. / `true` when unlocked. |
| `unlocked_at` | número o texto / number or string | Segundos Unix (o ms) o fecha ISO 8601 (sin zona = UTC). / Unix seconds (or ms) or ISO 8601 date (no zone = UTC). |
| `progress` | `{current, max}` | Progreso de un logro bloqueado. / Progress of a locked achievement. |

**`stats`** (opcional, desde / optional, since 1.1) — porcentajes globales / global percentages:

```json
"stats": { "url": "https://my-server.example/achievements/my-game.json" }
```

El plugin solo **lee** esa dirección (cada 30 min) y espera `{"players": 123, "percentages": {"first_steps": 41.5}}`; Steam lo muestra en su línea "El x % de los jugadores tienen este logro" y marca los raros. Sin `stats`, esa línea no sale. Quién cuenta los desbloqueos es cosa del juego y de su servidor (PvZ2Native los envía con la cuenta de Discord vinculada, una lista por cuenta, y publica solo totales).  
The plugin only **reads** that URL (every 30 min) and expects `{"players": 123, "percentages": {"first_steps": 41.5}}`; Steam shows it as its "x% of players have this achievement" line and marks rare ones. Without `stats` the line is left out. Counting unlocks is up to the game and its server (PvZ2Native sends them with the linked Discord account, one list per account, and publishes totals only).

**Si varios coinciden / When several match:** un archivo se muestra en todos los accesos directos con los que coincide mejor (dos accesos directos con el mismo nombre lo muestran los dos; para separarlos, un archivo por juego con su `exe` o `shortcut_appid`). Un acceso directo que se queda sin archivo muestra el que coincida aunque sea solo por el nombre. Si varios archivos coinciden con el mismo juego gana la coincidencia más fuerte y, a igualdad, el primero por nombre; los ajustes del plugin avisan de los descartados.  
A file is shown on every shortcut it matches best (two shortcuts with the same name both show it; to tell them apart, write one file per game with its `exe` or `shortcut_appid`). A shortcut left without a file shows one that matches it less well, even by name only. When several files match one game the strongest match wins, then the first by file name; the plugin's settings flag the ones left out.

**Avisos / Notifications:** salen cuando un logro pasa a `unlocked: true` con Steam abierto, o cuando aparece ya desbloqueado con `unlocked_at` de hace menos de 15 minutos. Los ya mostrados se recuerdan en `state.json`, dentro de la carpeta del plugin.  
They appear when an achievement turns `unlocked: true` while Steam is open, or when it first appears already unlocked with an `unlocked_at` less than 15 minutes old. Shown ones are remembered in `state.json` in the plugin folder.

## Para desarrolladores / For developers

Dar soporte es escribir ese archivo: sin SDK, sin Steam y sin red. Escríbelo entero en un archivo temporal y renómbralo encima del bueno, para que nunca se lea a medias.  
Supporting it means writing that file: no SDK, no Steam, no network. Write it to a temporary file and rename it over the real one, so it is never read half-written.

| | |
| --- | --- |
| [`writers/python`](writers/python/nonsteam_achievements.py) | Python 3.8+ |
| [`writers/csharp`](writers/csharp/NonSteamAchievements.cs) | C# (.NET 6+, Unity con / with System.Text.Json) |
| [`writers/godot`](writers/godot/non_steam_achievements.gd) | GDScript (Godot 4) |
| [`writers/cpp`](writers/cpp/nonsteam_achievements.hpp) | C++17, una cabecera, sin librería JSON / one header, no JSON library |
| [`tools/validate.py`](tools/validate.py) | Validador sin dependencias; sin argumentos revisa la carpeta de logros y sale con 1 si hay errores (útil en CI). / Dependency-free validator; no arguments = the achievement folder; exit code 1 on errors (CI-friendly). |
| [`server-example/`](server-example/stats_server.py) | Servidor de porcentajes globales de ejemplo (Python, sin dependencias). / Example global-percentages server (Python, no dependencies). |
| [`schema/`](schema/nonsteam-achievements-1.json) | JSON Schema 2020-12: añade `"$schema"` y tu editor valida y autocompleta. / Add `"$schema"` and your editor validates and completes. |

Todos los escritores eligen la carpeta correcta, conservan lo que ya había y guardan de forma segura. Probados: Python, C++ (g++ 15), C# (.NET 6) y el validador; GDScript sin probar.  
Every writer picks the right folder, keeps what was already there and saves safely. Tested: Python, C++ (g++ 15), C# (.NET 6) and the validator; GDScript untested.

### Porcentajes globales / Global percentages

El plugin solo lee `stats.url`; contar es cosa del juego y de su servidor. [`server-example/stats_server.py`](server-example/stats_server.py) hace las dos partes:  
The plugin only reads `stats.url`; counting is up to the game and its server. [`server-example/stats_server.py`](server-example/stats_server.py) does both parts:

| Ruta / Route | Uso / Use |
| --- | --- |
| `POST /achievements/v1/report` | El juego envía `{"game": "my-game", "unlocked": ["id", …]}` con la sesión del jugador. Una lista por jugador; solo **añade** logros (repetir no infla los números y una partida borrada no quita nada). / The game sends the player's list with their login. One list per player; it only **adds** (repeating never inflates, a deleted save takes nothing away). |
| `GET /achievements/v1/<game>.json` | Totales públicos: la dirección para `stats.url`. Solo números, nunca jugadores. / Public totals: the URL for `stats.url`. Numbers only, never players. |

```powershell
$env:STATS_GAMES = "my-game"
python server-example/stats_server.py add-player alice     # prints alice's token (STATS_AUTH=tokens)
python server-example/stats_server.py                      # http://127.0.0.1:8780
```

Quién es un jugador lo decides tú en `verify_player()`: trae tokens por jugador (`STATS_AUTH=tokens`, guardados como hash en `players.json`) y cuentas de Discord (`STATS_AUTH=discord` + `STATS_DISCORD_APP_IDS`); cámbialo por tu propio sistema de cuentas si lo tienes. Ponlo detrás de HTTPS (proxy inverso o túnel), porque el token viaja en una cabecera. Probado en local: informes, repeticiones, listas vacías y rechazos (token, juego e ids incorrectos).  
Who a player is is up to you in `verify_player()`: it comes with per-player tokens (`STATS_AUTH=tokens`, stored hashed in `players.json`) and Discord accounts (`STATS_AUTH=discord` + `STATS_DISCORD_APP_IDS`); swap in your own account system if you have one. Put it behind HTTPS (reverse proxy or tunnel): the token travels in a header. Tested locally: reports, repeats, empty lists and refusals (bad token, game and ids).

Ejemplo real / Real example: [PvZ2Native WDRPC](https://github.com/Onyxdum/PvZ2NativeWDRPC) (`pvz2native/src/achievements_export.cpp`).

| Versión / Version | Regla / Rule |
| --- | --- |
| `nonsteam-achievements/1` (o sin campo / or no field) | Solo gana campos opcionales; los campos desconocidos se ignoran. / Only gains optional fields; unknown fields are ignored. |
| `nonsteam-achievements/1.1` | Añade `stats` (porcentajes globales). / Adds `stats` (global percentages). |
| `nonsteam-achievements/1.x` | Se puede escribir para indicar que usas campos añadidos más tarde. / May be written to say later fields are used. |
| `nonsteam-achievements/2` | Cambio incompatible: este plugin lo rechaza con un error visible en sus ajustes. / Breaking change: this plugin refuses it with a visible error in its settings. |

## Cómo funciona / How it works

El backend lee los archivos y el frontend se los da a los propios componentes de Steam, que los dibujan como si fueran de un juego de la tienda. Todo ocurre en la interfaz local de Steam.  
The backend reads the files and the frontend hands them to Steam's own components, which draw them as if they belonged to a store game. Everything happens in Steam's local UI.

```text
game / port / tool
        │  writes <id>.json (+ icons)
        ▼
%APPDATA%\NonSteamAchievements\
        │  read every 2 s
        ▼
backend (Lua)                         shortcuts.vdf (read only)
  parse files · match shortcuts  ◄──  name / exe / appid of games added by hand
  icons → data: URLs · new unlocks
        │  Millennium IPC
        ▼
frontend (Steam SharedJSContext)
  game page sections   + "achievements" for our shortcuts
  react-query cache    ["achievements", appid, schema / user / percentages]
  NotificationStore    achievement toast (type 5)
        │
        ▼
Steam's own achievement UI (section · play bar · full page · notification)
```

| Parte / Part | De Steam / Steam's own | Notas / Notes |
| --- | --- | --- |
| Sección "Logros" / Achievements section | 🟢 Sí / Yes | El plugin la añade a los accesos directos. / The plugin adds it for shortcuts. |
| Contador de la barra / Play-bar counter | 🟢 Sí / Yes | |
| Página "Ver mis logros" / Full page | 🟢 Sí / Yes | |
| Aviso de logro / Unlock notification | 🟢 Sí / Yes | `NotificationStore` de Steam. / Steam's `NotificationStore`. |
| Aviso dentro del juego / In-game overlay | 🟡 Sin probar / Not tested | Steam lleva sus avisos al overlay si el juego se abrió desde Steam. / Steam routes its notifications to the overlay when the game was started from Steam. |
| Big Picture | 🟡 Sin probar / Not tested | |

Son partes internas del cliente de Steam y pueden cambiar con sus actualizaciones; cada pieza vuelve al dibujo propio del plugin si no se encuentra.  
These are Steam client internals and may change with its updates; each piece falls back to the plugin's own drawing when it can't be found.

El código está en [backend/](backend/) (Lua) y [frontend/index.js](frontend/index.js) (JavaScript plano, sin compilar: `install.ps1` lo copia a `.millennium/Dist/index.js`).  
The code lives in [backend/](backend/) (Lua) and [frontend/index.js](frontend/index.js) (plain JavaScript, no build: `install.ps1` copies it to `.millennium/Dist/index.js`).

## Créditos / Credits
- **Author & maintainer:** [Onyxdum](https://github.com/Onyxdum)
- **Built on:** [Millennium](https://github.com/SteamClientHomebrew/Millennium) (Lua backend and plugin API)

## Licencia / License
El código usa licencia MIT ([LICENSE](LICENSE)); los escritores de `writers/` se pueden copiar en cualquier juego, también comercial. Los iconos de ejemplo son dibujos propios: el repositorio no incluye arte de Valve. Steam es una marca de Valve Corporation; este proyecto no tiene relación con Valve ni con Millennium.  
The code is MIT-licensed ([LICENSE](LICENSE)); the `writers/` snippets may be copied into any game, commercial ones included. The example icons are original drawings: the repository contains no Valve art. Steam is a trademark of Valve Corporation; this project is not affiliated with Valve or Millennium.
