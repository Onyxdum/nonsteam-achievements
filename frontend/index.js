// Non-Steam Achievements: frontend (runs in Steam's SharedJSContext).
// Plain JavaScript, no build step: install.ps1 copies this file to .millennium/Dist/index.js.
// Everything is drawn with this plugin's own markup, styles and icons.

const pluginName = "nonsteam-achievements";

(function initPluginGlobals() {
  window.PLUGIN_LIST = window.PLUGIN_LIST || {};
  window.PLUGIN_LIST[pluginName] = window.PLUGIN_LIST[pluginName] || {};
  window.MILLENNIUM_PLUGIN_SETTINGS_STORE = window.MILLENNIUM_PLUGIN_SETTINGS_STORE || {};
  window.MILLENNIUM_PLUGIN_SETTINGS_STORE[pluginName] = window.MILLENNIUM_PLUGIN_SETTINGS_STORE[pluginName] || {};
  window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS = window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS || {};
})();

const NSA = (function () {
  "use strict";

  const SHORTCUT_MIN_APPID = 0x80000000; // games added by hand have appids >= 2^31
  const POLL_MS = 2000;
  const TICK_MS = 600;
  const TOAST_MS = 6000;
  const DESKTOP = "SP Desktop_uid0";

  // ---------------------------------------------------------------- backend calls
  async function call(method, data) {
    const raw = await Millennium.callServerMethod(pluginName, method, { payload: JSON.stringify(data || {}) });
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (v && v.error) throw new Error(v.error);
    return v;
  }

  // ---------------------------------------------------------------- language
  const STEAM_LANG = {
    en: "english", es: "spanish", "es-419": "latam", fr: "french", de: "german", it: "italian",
    pt: "portuguese", "pt-br": "brazilian", ru: "russian", ja: "japanese", ko: "koreana",
    zh: "schinese", "zh-cn": "schinese", "zh-tw": "tchinese", pl: "polish", tr: "turkish", nl: "dutch",
  };
  function locale() {
    const l = window.LocalizationManager && window.LocalizationManager.m_rgLocalesToUse;
    return (l && l[0]) || navigator.language || "en";
  }
  const UI = {
    es: {
      title: "Logros", unlockedOf: (u, t, p) => `Has desbloqueado ${u} de ${t} (${p}%)`,
      unlockedAt: (d) => `Desbloqueado el ${d}`, locked: "Bloqueado", hidden: "Logro oculto",
      hiddenDesc: "Sigue jugando para descubrirlo.", toastTitle: "¡Logro desbloqueado!",
      stat: "LOGROS", local: "Solo en este ordenador · no son logros de Steam",
      showAll: (n) => `Mostrar los ${n} logros`, showLess: "Mostrar menos",
      folder: "Carpeta de logros", open: "Abrir carpeta", test: "Probar aviso", files: "Archivos",
      none: "No hay archivos todavía. Copia uno de ejemplo o haz que tu juego escriba uno aquí.",
      matches: "Se muestra en", nomatch: "Sin juego añadido que coincida", error: "Error",
      discarded: (game, winner) => `No se usa en ${game}: gana ${winner}.json (cámbiale el nombre o usa "exe" / "shortcut_appid")`,
      reload: "Volver a leer", testName: "Aviso de prueba", testDesc: "Así se verá un logro nuevo.",
    },
    en: {
      title: "Achievements", unlockedOf: (u, t, p) => `You've unlocked ${u} of ${t} (${p}%)`,
      unlockedAt: (d) => `Unlocked ${d}`, locked: "Locked", hidden: "Hidden achievement",
      hiddenDesc: "Keep playing to find out.", toastTitle: "Achievement unlocked!",
      stat: "ACHIEVEMENTS", local: "Only on this computer · not Steam achievements",
      showAll: (n) => `Show all ${n} achievements`, showLess: "Show less",
      folder: "Achievement folder", open: "Open folder", test: "Test toast", files: "Files",
      none: "No files yet. Copy an example or have your game write one here.",
      matches: "Shown on", nomatch: "No added game matches", error: "Error",
      discarded: (game, winner) => `Not used on ${game}: ${winner}.json wins (rename it or use "exe" / "shortcut_appid")`,
      reload: "Reload", testName: "Test toast", testDesc: "This is how a new achievement looks.",
    },
  };
  function ui() {
    const l = locale().toLowerCase();
    return UI[l] || UI[l.split("-")[0]] || UI.en;
  }
  /** A text from a file: a string, or { "<lang>": "text" } with locale or Steam language keys. */
  function txt(v) {
    if (v == null) return "";
    if (typeof v !== "object") return String(v);
    const l = locale().toLowerCase(), base = l.split("-")[0];
    const keys = [l, base, STEAM_LANG[l], STEAM_LANG[base], "en", "english"];
    for (const k of keys) if (k && typeof v[k] === "string") return v[k];
    const first = Object.values(v).find((x) => typeof x === "string");
    return first || "";
  }
  function fmtDate(sec) {
    try {
      return new Date(sec * 1000).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
    } catch (e) {
      return new Date(sec * 1000).toLocaleString();
    }
  }

  // ---------------------------------------------------------------- own icons
  const ICON_DEFAULT = "data:image/svg+xml;utf8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a8f3c"/><stop offset="1" stop-color="#2f5a2a"/></linearGradient></defs><rect width="64" height="64" rx="6" fill="url(#g)"/><circle cx="32" cy="30" r="17" fill="none" stroke="#e8f3c8" stroke-width="3"/><path d="M32 18l3.6 7.4 8.1 1.1-5.9 5.7 1.4 8-7.2-3.8-7.2 3.8 1.4-8-5.9-5.7 8.1-1.1z" fill="#e8f3c8"/><path d="M24 46h16l-2 8H26z" fill="#e8f3c8" opacity=".8"/></svg>`);
  const ICON_LOCKED = "data:image/svg+xml;utf8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="6" fill="#2a2f38"/><rect x="20" y="29" width="24" height="19" rx="3" fill="#6b7383"/><path d="M25 29v-5a7 7 0 0114 0v5" fill="none" stroke="#6b7383" stroke-width="4"/><circle cx="32" cy="38" r="2.6" fill="#2a2f38"/></svg>`);
  const ICON_STAT = `<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 15.5L7 22l5-2.5 5 2.5-1.5-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;

  // ---------------------------------------------------------------- styles
  const CSS = `
.nsa-section{margin:0 0 16px 0;padding:16px 18px;border-radius:4px;background:rgba(14,20,27,.72);color:#c7d0da;font-family:inherit}
.nsa-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:10px}
.nsa-title{font-size:14px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#e9eef4}
.nsa-note{font-size:11px;color:#7f8b99}
.nsa-summary{font-size:13px;margin-bottom:6px}
.nsa-bar{height:6px;border-radius:3px;background:#27313d;overflow:hidden;margin-bottom:14px}
.nsa-bar>div{height:100%;background:linear-gradient(90deg,#78b43c,#b9e06a);border-radius:3px}
.nsa-list{display:flex;flex-direction:column;gap:6px}
.nsa-row{display:flex;align-items:center;gap:12px;padding:8px;border-radius:3px;background:rgba(255,255,255,.035)}
.nsa-row img{width:52px;height:52px;border-radius:4px;flex:none;object-fit:cover}
.nsa-row.locked.tint img{filter:grayscale(1) brightness(.6)}
.nsa-txt{flex:1;min-width:0}
.nsa-name{font-size:14px;font-weight:600;color:#eef2f6}
.nsa-row.locked .nsa-name{color:#9aa5b1}
.nsa-desc{font-size:12px;color:#8f9ba8;margin-top:2px}
.nsa-when{font-size:11px;color:#7f8b99;white-space:nowrap;text-align:right}
.nsa-prog{display:flex;align-items:center;gap:8px;margin-top:5px;font-size:11px;color:#8f9ba8}
.nsa-prog .nsa-bar{flex:1;max-width:220px;height:4px;margin:0}
.nsa-more{margin-top:10px;font-size:12px;color:#9fd06a;cursor:pointer;user-select:none}
.nsa-more:hover{color:#d7f2a8}
.nsa-stat{display:flex;align-items:center;gap:8px;margin-left:24px;color:#c7d0da}
.nsa-stat .nsa-stat-l{font-size:10px;letter-spacing:.06em;color:#8f9ba8;text-transform:uppercase}
.nsa-stat .nsa-stat-v{font-size:13px}
.nsa-toasts{position:fixed;right:16px;bottom:16px;z-index:100000;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.nsa-toast{display:flex;align-items:center;gap:12px;width:320px;padding:10px 12px;border-radius:6px;background:linear-gradient(135deg,#1f2a33,#151b22);border:1px solid #3d5a2a;box-shadow:0 8px 24px rgba(0,0,0,.55);color:#dfe6ee;font-family:"Motiva Sans",Arial,sans-serif;transform:translateY(24px);opacity:0;transition:transform .35s ease,opacity .35s ease}
.nsa-toast.in{transform:none;opacity:1}
.nsa-toast img{width:54px;height:54px;border-radius:4px;flex:none}
.nsa-toast .nsa-t1{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:#a6d86e}
.nsa-toast .nsa-t2{font-size:14px;font-weight:700;color:#fff;margin-top:1px}
.nsa-toast .nsa-t3{font-size:11px;color:#8f9ba8;margin-top:2px}
.nsa-panel{color:#c7d0da;font-size:13px;line-height:1.45}
.nsa-panel h3{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#8f9ba8;margin:14px 0 6px}
.nsa-panel code{user-select:text;background:#0e1319;padding:2px 6px;border-radius:3px;word-break:break-all}
.nsa-panel .nsa-btns{display:flex;gap:8px;margin-top:10px}
.nsa-panel button{background:#3d4450;color:#fff;border:0;border-radius:2px;padding:6px 14px;cursor:pointer}
.nsa-panel button:hover{background:#56627a}
.nsa-panel .nsa-file{padding:6px 8px;margin:4px 0;background:rgba(255,255,255,.04);border-radius:3px}
.nsa-panel .nsa-err{color:#e2766a}
`;
  function ensureStyle(doc) {
    if (doc.getElementById("nsa-style")) return;
    const s = doc.createElement("style");
    s.id = "nsa-style";
    s.textContent = CSS;
    doc.head.appendChild(s);
  }

  function el(doc, tag, cls, text) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------------------------------------------------------------- Steam's own containers
  const classCache = {};
  function cls(key, test) {
    if (!classCache[key]) {
      try { classCache[key] = window.MILLENNIUM_API.findClassModule(test) || null; } catch (e) { classCache[key] = null; }
    }
    return classCache[key];
  }
  const playBar = () => cls("play", (m) => m.GameStatsSection && m.GameStat && m.PlayBar);
  const columns = () => cls("cols", (m) => m.LeftColumn && m.RightColumn && m.ColumnContainer);

  // ---------------------------------------------------------------- Steam's native achievements UI
  // Steam's game page draws its "Achievements" section, the play-bar counter and the full
  // achievements page from react-query data under ["achievements", appid, ...]. For our
  // shortcuts we put the file's achievements there (locally, nothing reaches Steam's servers)
  // and let Steam's own components draw them. Each piece falls back to our own drawing when
  // the client changes and a hook cannot be found.
  const native = {
    games: new Map(),      // appid -> exported game from the backend
    built: new Map(),      // appid -> { schema, pct, user } objects we put in the cache
    sectionsPatched: false,
    iconPatched: false,
    qc: null,
    failedAt: 0,
  };
  window.__nsaApps = native.games;

  function fnv(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return (h % 2000000000) + 1;
  }

  function steamid() {
    try { return window.App.m_CurrentUser.strSteamID || ""; } catch (e) { return ""; }
  }

  function steamLanguage() {
    const l = locale().toLowerCase();
    return STEAM_LANG[l] || STEAM_LANG[l.split("-")[0]] || "english";
  }

  /** The file's achievements in the shapes Steam's queries hold. */
  function buildNative(g) {
    const list = Array.isArray(g.achievements) ? g.achievements : Object.values(g.achievements || {});
    const sid = steamid();
    const achs = [], user = {};
    let n = 0;
    for (const a of list) {
      const key = fnv(g.key + "|" + a.id);
      achs.push({
        internal_key: key, api_name: a.id, name: txt(a.name), description: txt(a.description),
        hidden: !!a.hidden, archived: false,
        icon_achieved: a.icon || ICON_DEFAULT,
        icon_unachieved: a.icon_locked || ICON_LOCKED,
        groupid: 0,
        min_progress: a.progress ? 0 : undefined, max_progress: a.progress ? a.progress.max : undefined,
      });
      user[key] = { internal_key: key, unlocked: !!a.unlocked, unlock_time: a.unlocked ? (a.unlocked_at || 0) : 0 };
      if (a.progress && !a.unlocked) user[key].progress = a.progress.current;
      if (a.unlocked) n++;
    }
    const schema = {
      appid: g.appid, language: steamLanguage(), schema_hash: 0, schema_version: 5,
      groups: [{ id: 0, name: "", archived: false, ispublic: true, developeronly: false, dlcappid: 0, order: -1, achievements: achs }],
    };
    // Global percentages only where the game's stats server gave one: without a number Steam leaves its
    // "x % of players" line out instead of showing a made-up 0 %.
    const known = (g.stats && g.stats.percentages) || {};
    const pct = { percentages: {} };
    for (let i = 0; i < list.length; i++) {
      const v = known[list[i].id];
      if (typeof v === "number" && isFinite(v)) pct.percentages[achs[i].internal_key] = v;
    }
    const ua = {
      appid: g.appid, steamid: sid, schema_hash: 0, achievements: user,
      groups: { 0: { groupid: 0, is_achievable: true, completed_achievements: n, is_completed: n === achs.length } },
    };
    return { schema, pct, user: ua, sid };
  }

  function fiberOf(node) {
    const k = node && Object.keys(node).find((x) => x.startsWith("__reactFiber") || x.startsWith("__reactContainer"));
    return k ? node[k] : null;
  }

  /** Walks the main window's React tree (breadth first, bounded) for a fiber that passes `test`. */
  function findFiber(doc, test, limit = 20000) {
    // Any element React owns, then up to the top of its tree (providers sit above the page).
    let f = null;
    for (const e of doc.querySelectorAll("body *")) { f = fiberOf(e); if (f) break; }
    if (f && f.stateNode && f.stateNode.current) f = f.stateNode.current;
    while (f && f.return) f = f.return;
    const queue = f ? [f] : [];
    for (let i = 0; i < queue.length && i < limit; i++) {
      const x = queue[i];
      try { if (test(x)) return x; } catch (e) { /* keep looking */ }
      if (x.child) queue.push(x.child);
      if (x.sibling) queue.push(x.sibling);
    }
    return null;
  }

  function patchSections() {
    if (native.sectionsPatched) return true;
    let RJ = null;
    try { RJ = window.MILLENNIUM_API.findModuleExport((e) => typeof e === "function" && e.prototype && typeof e.prototype.GetSections === "function"); } catch (e) { /* */ }
    if (!RJ) return false;
    const orig = RJ.prototype.__nsaOrig || RJ.prototype.GetSections;
    RJ.prototype.__nsaOrig = orig;
    RJ.prototype.GetSections = function (overview, details) {
      const s = orig.call(this, overview, details);
      try {
        if (overview && native.games.has(overview.appid) && !s.has("achievements")) {
          const n = new Set(s);
          n.add("achievements");
          this.m_setSectionsMemo = n;
          return n;
        }
      } catch (e) { /* leave Steam's list alone */ }
      return s;
    };
    native.sectionsPatched = true;
    return true;
  }

  /** Steam turns icon file names into its CDN/cache URLs; ours are already full URLs. */
  function patchIcons(doc) {
    if (native.iconPatched) return true;
    const f = findFiber(doc, (x) => x.memoizedProps && x.memoizedProps.value && typeof x.memoizedProps.value.fnGetAchievementIconURL === "function");
    if (!f) return false;
    const v = f.memoizedProps.value;
    if (!v.__nsa) {
      const orig = v.fnGetAchievementIconURL;
      v.fnGetAchievementIconURL = (appid, file) =>
        (typeof file === "string" && /^(data:|https?:|blob:)/.test(file)) ? file : orig(appid, file);
      const origLocal = v.fnFetchLocalUserAchievements;
      if (typeof origLocal === "function") {
        v.fnFetchLocalUserAchievements = (appid, sid) => {
          const b = native.built.get(appid);
          return b ? Promise.resolve(b.user) : origLocal(appid, sid);
        };
      }
      v.__nsa = true;
    }
    native.iconPatched = true;
    return true;
  }

  function queryClient(doc) {
    if (native.qc) return native.qc;
    const f = findFiber(doc, (x) => x.memoizedProps && x.memoizedProps.client && typeof x.memoizedProps.client.getQueryCache === "function");
    native.qc = f ? f.memoizedProps.client : null;
    return native.qc;
  }

  /** Puts (or keeps) our data in Steam's query cache for one shortcut. */
  function feed(appid) {
    const qc = native.qc, b = native.built.get(appid);
    if (!qc || !b) return;
    const set = (k, v) => { if (qc.getQueryData(k) !== v) qc.setQueryData(k, v); };
    set(["achievements", appid, "schema_v2"], b.schema);
    set(["achievements", appid, "globalpercentages"], b.pct);
    set(["achievements", appid, "user_achievements", b.sid], b.user);
    set(["achievements", appid, "local_user_achievements", b.sid], b.user);
  }

  // Icons travel one by one (Millennium caps a reply at 8 MB) and become blob: URLs.
  let iconCache = new Map(); // backend path -> blob: URL
  function dataUriToBlobUrl(uri) {
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(uri);
    if (!m) return uri;
    const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: m[1] }));
  }
  async function resolveIcons(games) {
    const next = new Map();
    const refs = new Set();
    for (const g of games) {
      for (const a of (Array.isArray(g.achievements) ? g.achievements : Object.values(g.achievements || {}))) {
        for (const k of ["icon", "icon_locked"]) {
          const v = a[k];
          if (typeof v === "string" && v && !/^(data:|https?:|blob:)/.test(v)) refs.add(v);
        }
      }
    }
    const todo = [...refs];
    const workers = Array.from({ length: 4 }, async () => {
      while (todo.length) {
        const ref = todo.shift();
        if (iconCache.has(ref)) { next.set(ref, iconCache.get(ref)); continue; }
        try {
          const r = await call("GetIcon", { path: ref });
          if (r.uri) next.set(ref, dataUriToBlobUrl(r.uri));
        } catch (e) { /* the default icon will be used */ }
      }
    });
    await Promise.all(workers);
    for (const [ref, url] of iconCache) if (!next.has(ref) || next.get(ref) !== url) { try { URL.revokeObjectURL(url); } catch (e) { /* */ } }
    iconCache = next;
    for (const g of games) {
      for (const a of (Array.isArray(g.achievements) ? g.achievements : Object.values(g.achievements || {}))) {
        for (const k of ["icon", "icon_locked"]) {
          const v = a[k];
          if (typeof v === "string" && v && !/^(data:|https?:|blob:)/.test(v)) a[k] = next.get(v) || null;
        }
      }
    }
  }

  // Locked icons: a game may give its own (icon_locked); otherwise a greyed, darker copy of the icon is
  // made here, like the grey icons Steam games ship for achievements not unlocked yet.
  let grayCache = new Map(); // icon URL -> blob: URL of its grey copy
  function grayOf(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || 64, h = img.naturalHeight || 64;
          const c = document.createElement("canvas");
          c.width = w; c.height = h;
          const g = c.getContext("2d");
          g.filter = "grayscale(1) brightness(0.55) contrast(0.9)";
          g.drawImage(img, 0, 0, w, h);
          c.toBlob((b) => resolve(b ? URL.createObjectURL(b) : null), "image/png");
        } catch (e) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  async function makeLockedIcons(games) {
    const next = new Map();
    for (const g of games) {
      for (const a of (Array.isArray(g.achievements) ? g.achievements : Object.values(g.achievements || {}))) {
        if (a.icon_locked || !a.icon || a.unlocked) continue;
        let url = next.get(a.icon) || grayCache.get(a.icon);
        if (!url) url = await grayOf(a.icon);
        if (url) { next.set(a.icon, url); a.icon_locked = url; }
      }
    }
    for (const [src, url] of grayCache) if (next.get(src) !== url) { try { URL.revokeObjectURL(url); } catch (e) { /* */ } }
    grayCache = next;
  }

  async function loadGames() {
    const r = await call("GetAll", {});
    const games = Array.isArray(r.games) ? r.games : Object.values(r.games || {});
    await resolveIcons(games);
    await makeLockedIcons(games);
    native.games.clear();
    native.built.clear();
    for (const g of games) {
      native.games.set(g.appid, g);
      native.built.set(g.appid, buildNative(g));
    }
    if (native.qc) for (const id of native.games.keys()) feed(id);
  }

  /** true when Steam's own components can draw this page. */
  function nativeReady(doc) {
    const ok = patchSections() && queryClient(doc) && patchIcons(doc);
    return !!ok;
  }

  // ---------------------------------------------------------------- library page (own drawing, fallback)
  const page = { appid: 0, revision: -1, loading: false, data: null, expanded: false, renderedKey: "", nativeKey: "" };
  let revision = 0;

  function currentAppid() {
    const loc = window.MainWindowBrowserManager && window.MainWindowBrowserManager.m_lastLocation;
    const m = loc && loc.pathname && loc.pathname.match(/\/library\/app\/(\d+)/);
    return m ? Number(m[1]) : 0;
  }

  function appName(appid) {
    try { return window.appStore.GetAppOverviewByAppID(appid).display_name || ""; } catch (e) { return ""; }
  }

  async function load(appid) {
    page.loading = true;
    try {
      const r = await call("GetAchievements", { appid, name: appName(appid) });
      if (r.found) await resolveIcons([r.data]);
      if (currentAppid() === appid) {
        page.data = r.found ? r.data : null;
        page.appid = appid;
        page.revision = revision;
        page.renderedKey = "";
      }
    } catch (e) {
      console.error("[nonsteam-achievements] load failed", e);
      page.appid = appid;
      page.revision = revision;
      page.data = null;
    } finally {
      page.loading = false;
    }
  }

  function sorted(list) {
    const unlocked = list.filter((a) => a.unlocked).sort((a, b) => (b.unlocked_at || 0) - (a.unlocked_at || 0));
    const locked = list.filter((a) => !a.unlocked);
    return unlocked.concat(locked);
  }

  function row(doc, a, t) {
    const hide = a.hidden && !a.unlocked;
    const r = el(doc, "div", "nsa-row" + (a.unlocked ? "" : a.icon_locked ? " locked" : " locked tint"));
    const img = el(doc, "img");
    img.src = a.unlocked ? (a.icon || ICON_DEFAULT) : (a.icon_locked || (hide ? ICON_LOCKED : a.icon) || ICON_LOCKED);
    img.onerror = () => { img.onerror = null; img.src = a.unlocked ? ICON_DEFAULT : ICON_LOCKED; };
    r.appendChild(img);
    const tx = el(doc, "div", "nsa-txt");
    tx.appendChild(el(doc, "div", "nsa-name", hide ? t.hidden : txt(a.name)));
    tx.appendChild(el(doc, "div", "nsa-desc", hide ? t.hiddenDesc : txt(a.description)));
    if (!a.unlocked && a.progress && !hide) {
      const p = el(doc, "div", "nsa-prog");
      const bar = el(doc, "div", "nsa-bar");
      const fill = el(doc, "div");
      fill.style.width = Math.max(0, Math.min(100, (a.progress.current / a.progress.max) * 100)) + "%";
      bar.appendChild(fill);
      p.appendChild(bar);
      p.appendChild(el(doc, "span", null, `${a.progress.current} / ${a.progress.max}`));
      tx.appendChild(p);
    }
    r.appendChild(tx);
    r.appendChild(el(doc, "div", "nsa-when", a.unlocked ? (a.unlocked_at ? t.unlockedAt(fmtDate(a.unlocked_at)) : "") : t.locked));
    return r;
  }

  function buildSection(doc, d) {
    const t = ui();
    const list = sorted(Array.isArray(d.achievements) ? d.achievements : Object.values(d.achievements || {}));
    const pct = d.total ? Math.floor((d.unlocked / d.total) * 100) : 0;
    const s = el(doc, "div", "nsa-section");
    s.id = "nsa-section";
    const head = el(doc, "div", "nsa-head");
    head.appendChild(el(doc, "div", "nsa-title", t.title));
    head.appendChild(el(doc, "div", "nsa-note", t.local));
    s.appendChild(head);
    s.appendChild(el(doc, "div", "nsa-summary", t.unlockedOf(d.unlocked, d.total, pct)));
    const bar = el(doc, "div", "nsa-bar");
    const fill = el(doc, "div");
    fill.style.width = pct + "%";
    bar.appendChild(fill);
    s.appendChild(bar);
    const box = el(doc, "div", "nsa-list");
    const LIMIT = 8;
    const shown = page.expanded ? list : list.slice(0, LIMIT);
    for (const a of shown) box.appendChild(row(doc, a, t));
    s.appendChild(box);
    if (list.length > LIMIT) {
      const more = el(doc, "div", "nsa-more", page.expanded ? t.showLess : t.showAll(list.length));
      more.onclick = () => { page.expanded = !page.expanded; page.renderedKey = ""; render(); };
      s.appendChild(more);
    }
    return s;
  }

  function buildStat(doc, d) {
    const t = ui();
    const s = el(doc, "div", "nsa-stat");
    s.id = "nsa-stat";
    const ic = el(doc, "div");
    ic.innerHTML = ICON_STAT; // our own constant markup
    s.appendChild(ic);
    const col = el(doc, "div");
    col.appendChild(el(doc, "div", "nsa-stat-l", t.stat));
    col.appendChild(el(doc, "div", "nsa-stat-v", `${d.unlocked} / ${d.total}`));
    s.appendChild(col);
    return s;
  }

  function removeOurs(doc) {
    for (const id of ["nsa-section", "nsa-stat"]) {
      const e = doc.getElementById(id);
      if (e) e.remove();
    }
  }

  function render() {
    const popup = window.g_PopupManager && window.g_PopupManager.GetExistingPopup(DESKTOP);
    if (!popup || !popup.window) return;
    const doc = popup.window.document;
    ensureStyle(doc);
    const appid = currentAppid();
    if (!appid || appid < SHORTCUT_MIN_APPID) { removeOurs(doc); page.nativeKey = ""; return; }

    if (native.games.has(appid) && nativeReady(doc)) {
      removeOurs(doc);
      feed(appid);
      const key = `${appid}|${revision}`;
      if (page.nativeKey !== key) {
        // The page may have been drawn before our data arrived: ask it to pick its sections again.
        const f = findFiber(doc, (x) => x.stateNode && typeof x.stateNode.GetSections === "function" && x.stateNode.props && x.stateNode.props.overview && x.stateNode.props.overview.appid === appid);
        if (f) { f.stateNode.forceUpdate(); page.nativeKey = key; }
      }
      return;
    }

    if ((page.appid !== appid || page.revision !== revision) && !page.loading) {
      if (page.appid !== appid) { removeOurs(doc); page.expanded = false; page.data = null; }
      load(appid).then(render);
      return;
    }
    const d = page.appid === appid ? page.data : null;
    if (!d) { removeOurs(doc); return; }
    const key = `${appid}|${page.revision}|${page.expanded}|${locale()}`;

    const c = columns();
    const left = c && doc.querySelector("." + c.LeftColumn);
    if (left) {
      const cur = doc.getElementById("nsa-section");
      if (!cur || cur.parentElement !== left || page.renderedKey !== key) {
        if (cur) cur.remove();
        left.insertBefore(buildSection(doc, d), left.firstChild);
      }
    }
    const pb = playBar();
    const stats = pb && doc.querySelector("." + pb.GameStatsSection);
    if (stats) {
      const cur = doc.getElementById("nsa-stat");
      if (!cur || cur.parentElement !== stats || page.renderedKey !== key) {
        if (cur) cur.remove();
        stats.appendChild(buildStat(doc, d));
      }
    }
    if (left || stats) page.renderedKey = key;
  }

  // ---------------------------------------------------------------- toasts
  /** Windows a toast can be drawn in: the main Steam window, plus any in-game overlay window. */
  function toastDocs() {
    const out = [];
    try {
      for (const p of window.g_PopupManager.GetPopups()) {
        const name = p.m_strName || p.name || "";
        if (!p.window || !p.window.document) continue;
        if (name === DESKTOP || /overlay/i.test(name)) out.push(p.window.document);
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  /** Steam's own achievement notification (the client's toast, and the in-game overlay toast
   *  when the game runs with the overlay). Local only: nothing is reported to Steam. */
  let nextNotificationId = 1900000000;
  function nativeToast(a) {
    const N = window.NotificationStore;
    const target = N && N.GetNotificationTargets && N.GetNotificationTargets()[5];
    if (!target || !target.proto || typeof target.proto.fromObject !== "function" || !a.appid) return false;
    const msg = target.proto.fromObject({
      achievement_id: String(a.id || ""), appid: a.appid, name: txt(a.name), description: txt(a.description),
      image_url: a.icon || ICON_DEFAULT, achieved: true,
      rtime_unlocked: a.unlocked_at || Math.floor(Date.now() / 1000),
      current_progress: 0, max_progress: 0, min_progress: 0, global_achieved_pct: 0,
    });
    N.OnNotification(nextNotificationId++, 5, msg.serializeBinary());
    return true;
  }

  function showToast(a) {
    try { if (nativeToast(a)) return; } catch (e) { console.warn("[nonsteam-achievements] native toast failed", e); }
    const t = ui();
    for (const doc of toastDocs()) {
      ensureStyle(doc);
      let box = doc.getElementById("nsa-toasts");
      if (!box) {
        box = el(doc, "div", "nsa-toasts");
        box.id = "nsa-toasts";
        doc.body.appendChild(box);
      }
      const n = el(doc, "div", "nsa-toast");
      const img = el(doc, "img");
      img.src = a.icon || ICON_DEFAULT;
      img.onerror = () => { img.onerror = null; img.src = ICON_DEFAULT; };
      n.appendChild(img);
      const tx = el(doc, "div");
      tx.appendChild(el(doc, "div", "nsa-t1", t.toastTitle));
      tx.appendChild(el(doc, "div", "nsa-t2", txt(a.name)));
      tx.appendChild(el(doc, "div", "nsa-t3", a.game ? String(a.game) : txt(a.description)));
      n.appendChild(tx);
      box.appendChild(n);
      requestAnimationFrame(() => requestAnimationFrame(() => n.classList.add("in")));
      setTimeout(() => { n.classList.remove("in"); setTimeout(() => n.remove(), 400); }, TOAST_MS);
    }
    playChime();
  }

  function playChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = playChime.ctx || (playChime.ctx = new Ctx());
      const now = ctx.currentTime;
      [659.25, 987.77].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + i * 0.12);
        g.gain.exponentialRampToValueAtTime(0.08, now + i * 0.12 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.5);
        o.connect(g).connect(ctx.destination);
        o.start(now + i * 0.12);
        o.stop(now + i * 0.12 + 0.55);
      });
    } catch (e) { /* sound is optional */ }
  }

  let queue = Promise.resolve();
  function queueToast(a) {
    queue = queue.then(() => { showToast(a); return new Promise((r) => setTimeout(r, 900)); });
  }

  let pollOnce = false;
  async function poll() {
    try {
      const r = await call("Poll", {});
      if (r.revision !== revision || !pollOnce) {
        pollOnce = true;
        await loadGames().catch((e) => console.error("[nonsteam-achievements] GetAll failed", e));
        revision = r.revision;
        render();
      }
      const ev = Array.isArray(r.events) ? r.events : Object.values(r.events || {});
      for (const a of ev) queueToast(a);
    } catch (e) {
      console.error("[nonsteam-achievements] poll failed", e);
    }
  }

  // ---------------------------------------------------------------- settings panel
  function SettingsPanel() {
    const R = window.SP_REACT;
    const h = R.createElement;
    const [st, setSt] = R.useState(null);
    const t = ui();
    const refresh = () => call("GetStatus", {}).then(setSt).catch((e) => setSt({ error: String(e) }));
    R.useEffect(() => { refresh(); }, []);
    if (!st) return h("div", { className: "nsa-panel" }, "…");
    if (st.error) return h("div", { className: "nsa-panel nsa-err" }, st.error);
    const files = Array.isArray(st.files) ? st.files : Object.values(st.files || {});
    return h("div", { className: "nsa-panel" },
      h("h3", null, t.folder),
      h("code", null, st.folder),
      h("div", { className: "nsa-btns" },
        h("button", {
          onClick: async () => {
            await call("EnsureFolder", {});
            const p = st.folder.replace(/\//g, "\\");
            window.SteamClient.System.OpenLocalDirectoryInSystemExplorer(p);
          },
        }, t.open),
        h("button", {
          onClick: () => {
            const first = native.games.values().next().value;
            queueToast({ id: "nsa_test", appid: first ? first.appid : null, name: t.testName, description: t.testDesc, game: "Non-Steam Achievements" });
          },
        }, t.test),
        h("button", { onClick: refresh }, t.reload)),
      h("h3", null, `${t.files} (${files.length})`),
      files.length === 0 ? h("div", null, t.none) : null,
      ...files.map((f) => {
        const arr = (v) => (Array.isArray(v) ? v : Object.values(v || {}));
        const used = arr(f.used_for), dropped = arr(f.discarded_for);
        return h("div", { className: "nsa-file", key: f.file },
          h("div", null, h("b", null, f.game || f.key), f.total != null ? `  ·  ${f.unlocked} / ${f.total}` : ""),
          h("div", { style: { fontSize: "11px", opacity: 0.7 } }, f.file),
          f.error ? h("div", { className: "nsa-err" }, `${t.error}: ${f.error}`)
            : h("div", null, used.length ? `${t.matches}: ` + used.map((x) => `${x.name} (${x.by})`).join(", ")
              : (dropped.length ? "" : t.nomatch)),
          ...dropped.map((x) => h("div", { className: "nsa-err", key: "d" + x.appid }, t.discarded(x.name, x.winner))));
      }));
  }

  function PanelIcon() {
    const h = window.SP_REACT.createElement;
    return h("div", { style: { width: "16px", height: "16px", marginRight: "5px" }, dangerouslySetInnerHTML: { __html: ICON_STAT } });
  }

  // ---------------------------------------------------------------- start
  function start() {
    setInterval(render, TICK_MS);
    setInterval(poll, POLL_MS);
    poll();
    console.log("[nonsteam-achievements] frontend started");
    return { title: "Non-Steam Achievements", icon: window.SP_REACT.createElement(PanelIcon), content: window.SP_REACT.createElement(SettingsPanel) };
  }

  return { start, showToast: queueToast, render, call };
})();

(async function ExecutePluginModule() {
  for (let i = 0; i < 600 && (typeof Millennium === "undefined" || !window.SP_REACT || !window.g_PopupManager); i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  const panel = NSA.start();
  Object.assign(window.PLUGIN_LIST[pluginName], { default: () => panel, NSA, __millennium_internal_plugin_name_do_not_use_or_change__: pluginName });
  window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS[pluginName] = panel;
  try { MILLENNIUM_BACKEND_IPC.postMessage(1, { pluginName }); } catch (e) { /* older Millennium */ }
})();
