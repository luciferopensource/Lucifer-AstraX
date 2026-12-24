/* ------------------------------------------------------------------ *
 *  Phone Remote & Sync (Android TV / LG webOS / Windows desktop)
 *  QR pairing, phone remote keys/search/volume, StreamBox source push,
 *  and portable sync (sources + favourites + appearance/settings).
 *  The Tizen widget cannot listen on the LAN (platform limitation), so it
 *  explains that clearly instead of offering a dead QR.
 * ------------------------------------------------------------------ */
const REMOTE_SCHEMA = 'lucifer.sync.v1'
const REMOTE_ENABLED_KEY = 'lucifer.remote.enabled.v1'
const REMOTE_CLIENTS_KEY = 'lucifer.remote.clients.v1'
let remoteInfoCache = null
let remoteBusyStart = null
let remoteDialog = null
let remoteLastPushedSync = ''
let remoteLoopTimer = 0
let remotePollCount = 0
let remoteLoopBusy = false
let remoteRetryTimer = 0
let remoteBackupQrMode = false

function remoteHostKind() {
  if (window.AndroidTV && typeof window.AndroidTV.lunaCall === 'function') return 'androidtv'
  if (window.vistaarDesktop && typeof window.vistaarDesktop.remoteStart === 'function') return 'desktop'
  if (isTV && typeof window.PalmServiceBridge === 'function') return 'webos'
  return 'unsupported'
}

function remoteUnsupportedText() {
  return 'Phone remote needs a local pairing server, which Samsung Tizen web widgets cannot host. It works on Android TV, LG webOS and Windows. On the phone, use Export / Import backup to move data manually.'
}

function remoteUnsupportedInfo() {
  return { ok: false, running: false, returnValue: false, error: remoteUnsupportedText(), unsupported: true }
}

function remoteDeviceInfo() {
  let platform = 'tv'
  if (window.AndroidTV) platform = 'androidtv'
  else if (window.vistaarDesktop) platform = 'windows'
  else if (isTV && typeof window.PalmServiceBridge === 'function') platform = 'webos'
  else if (typeof navigator !== 'undefined' && /Tizen/i.test(navigator.userAgent || '')) platform = 'tizen'
  let name = platform === 'windows' ? 'Lucifer AstraX on Windows'
    : platform === 'webos' ? 'Lucifer AstraX on LG webOS'
    : platform === 'androidtv' ? 'Lucifer AstraX on Android TV'
    : platform === 'tizen' ? 'Lucifer AstraX on Tizen'
    : 'Lucifer AstraX TV'
  let version = (window.__v && window.__v.version) || (window.LuciferTVUpdater && window.LuciferTVUpdater.version) || ''
  return { name: name, platform: platform, version: version }
}

function remoteLoadStoredClients() {
  try {
    const a = JSON.parse(localStorage.getItem(REMOTE_CLIENTS_KEY) || '[]')
    return Array.isArray(a) ? a : []
  } catch { return [] }
}
function remoteSaveStoredClients(list) {
  try {
    localStorage.setItem(REMOTE_CLIENTS_KEY, JSON.stringify((list || []).map((c) => ({ token: c.token, name: c.name, addedAt: c.addedAt }))))
  } catch { /* ignore */ }
}

function remoteLunaAndroid(method, payload) {
  try {
    const raw = window.AndroidTV.lunaCall('luna://com.luciferopensource.iptv/' + method, JSON.stringify(payload || {}))
    const j = JSON.parse(raw || '{}')
    return Promise.resolve(j)
  } catch (e) {
    return Promise.resolve({ ok: false, returnValue: false, running: false, error: String((e && e.message) || e) })
  }
}

function remoteLunaWebOS(method, payload) {
  return new Promise((resolve) => {
    let done = false
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v) }
    const timer = setTimeout(() => finish({ ok: false, returnValue: false, running: false, error: 'The TV helper service did not answer.' }), 4500)
    try {
      const b = new window.PalmServiceBridge()
      b.onservicecallback = (raw) => {
        let j = {}
        try { j = JSON.parse(raw || '{}') } catch (e) { j = { ok: false, returnValue: false, error: 'Bad helper reply' } }
        finish(j)
      }
      b.call('luna://com.luciferopensource.iptv.webos.service/' + method, JSON.stringify(payload || {}))
    } catch (e) {
      clearTimeout(timer)
      finish({ ok: false, returnValue: false, running: false, error: String((e && e.message) || e) })
    }
  })
}

function remoteHostCall(method, payload) {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return Promise.resolve(remoteUnsupportedInfo())
  if (kind === 'androidtv') return remoteLunaAndroid(method, payload)
  if (kind === 'webos') return remoteLunaWebOS(method, payload)
  if (kind === 'desktop') {
    const api = window.vistaarDesktop
    try {
      if (method === 'remoteStart' && typeof api.remoteStart === 'function') return Promise.resolve(api.remoteStart())
      if (method === 'remoteStop' && typeof api.remoteStop === 'function') return Promise.resolve(api.remoteStop())
      if (method === 'remoteInfo' && typeof api.remoteInfo === 'function') return Promise.resolve(api.remoteInfo())
      if (method === 'remoteForgetAll' && typeof api.remoteForgetAll === 'function') return Promise.resolve(api.remoteForgetAll())
    } catch (e) {
      return Promise.resolve({ ok: false, running: false, error: String((e && e.message) || e) })
    }
    return Promise.resolve({ ok: false, running: false, error: 'Unsupported remote call' })
  }
  return Promise.resolve(remoteUnsupportedInfo())
}

function remoteStartServer() {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return Promise.resolve(remoteUnsupportedInfo())
  if (remoteBusyStart) return remoteBusyStart
  const payload = kind === 'webos' ? { clients: remoteLoadStoredClients() } : {}
  remoteBusyStart = remoteHostCall('remoteStart', payload).then((info) => {
    if (!info) info = { ok: false, running: false, error: 'No reply from the remote service.' }
    if (info.running && info.returnValue !== false && info.ok !== false) {
      remoteInfoCache = info
      if (kind === 'webos' && Array.isArray(info.clients)) remoteSaveStoredClients(info.clients)
    } else {
      remoteInfoCache = Object.assign({}, info, { ok: false, running: false })
    }
    return remoteInfoCache
  }).catch((e) => {
    remoteInfoCache = { ok: false, running: false, error: String((e && e.message) || e) }
    return remoteInfoCache
  }).then((info) => { remoteBusyStart = null; return info })
  return remoteBusyStart
}

function remoteEnsureStarted(markEnabled) {
  const kind = remoteHostKind()
  if (kind === 'unsupported') {
    remoteInfoCache = remoteUnsupportedInfo()
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
    return Promise.resolve(remoteInfoCache)
  }
  if (markEnabled) {
    try { localStorage.setItem(REMOTE_ENABLED_KEY, '1') } catch { /* ignore */ }
  }
  return remoteStartServer().then((info) => {
    if (info && info.running) {
      remoteLastPushedSync = ''
      remoteScheduleLoop(0)
    } else if (kind === 'webos' && remoteEnabledFlag()) {
      if (remoteRetryTimer) clearTimeout(remoteRetryTimer)
      remoteRetryTimer = setTimeout(() => { remoteRetryTimer = 0; if (remoteEnabledFlag()) remoteStartServer().then(() => { remoteScheduleLoop(0); remoteRenderRemoteRow(); if (remoteDialog) remoteRenderDialogInfo() }) }, 4000)
    }
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
    return info
  })
}

function remoteEnabledFlag() {
  try { return localStorage.getItem(REMOTE_ENABLED_KEY) === '1' } catch { return false }
}

function remoteScheduleLoop(delay) {
  if (remoteLoopTimer) clearTimeout(remoteLoopTimer)
  remoteLoopTimer = 0
  const kind = remoteHostKind()
  if (kind === 'unsupported') return
  remoteLoopTimer = setTimeout(remoteLoopTick, typeof delay === 'number' ? delay : (kind === 'webos' ? 380 : 2500))
}

function remoteLoopTick() {
  remoteLoopTimer = 0
  const kind = remoteHostKind()
  if (kind === 'unsupported') return
  if (!remoteEnabledFlag() && !remoteDialog) return
  if (remoteLoopBusy) { remoteScheduleLoop(kind === 'webos' ? 380 : 2500); return }
  remoteLoopBusy = true
  const p = kind === 'webos' ? remotePollOnce() : remoteInfoOnce()
  Promise.resolve(p).catch(() => {}).then(() => {
    remoteLoopBusy = false
    remoteScheduleLoop(kind === 'webos' ? 380 : 2500)
  })
}

function remotePollOnce() {
  if (remoteHostKind() !== 'webos') return Promise.resolve()
  remotePollCount++
  return remoteHostCall('remotePoll', { state: remoteGetState() }).then((info) => {
    if (!info || info.ok === false || info.returnValue === false || info.running === false) {
      remoteInfoCache = Object.assign({ running: false }, info || {})
      if (remoteEnabledFlag() && !remoteBusyStart) return remoteStartServer()
      return
    }
    if (Array.isArray(info.clients)) remoteSaveStoredClients(info.clients)
    remoteInfoCache = info
    let changed = false
    if (Array.isArray(info.commands) && info.commands.length) {
      for (let i = 0; i < info.commands.length; i++) {
        try { remoteReceive(info.commands[i]) } catch (e) { /* ignore bad command */ }
      }
      changed = true
    }
    if (changed || remotePollCount % 2 === 0 || remoteLastPushedSync === '') {
      let fresh = ''
      try { fresh = remoteExportSync() } catch (e) { fresh = '' }
      if (fresh && fresh !== remoteLastPushedSync) {
        return remoteHostCall('remoteSync', { json: fresh }).then((ok) => {
          if (ok && ok.returnValue !== false) remoteLastPushedSync = fresh
          remoteRenderRemoteRow()
          if (remoteDialog) remoteRenderDialogInfo()
        })
      }
    }
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
  })
}

function remoteInfoOnce() {
  const kind = remoteHostKind()
  if (kind === 'webos' || kind === 'unsupported') return Promise.resolve()
  return remoteHostCall('remoteInfo', {}).then((info) => {
    if (info && info.returnValue !== false) {
      remoteInfoCache = info
      if (!info.running && remoteEnabledFlag() && !remoteBusyStart) {
        return remoteStartServer().then(() => { remoteRenderRemoteRow(); if (remoteDialog) remoteRenderDialogInfo() })
      }
    }
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
  })
}

/* ------------------------------------------------------------------ *
 *  Sync snapshot (portable JSON schema lucifer.sync.v1)
 * ------------------------------------------------------------------ */
function remoteNormName(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase()
}

function remoteExportSync() {
  const v = window.__v
  const cat = v && v.Catalog
  let sources = []
  try { sources = readSourceList() } catch { sources = [] }
  let active = 'all'
  try { active = String(localStorage.getItem('msSource') || 'all').trim() || 'all' } catch { active = 'all' }
  const favsRaw = (() => { try { return localStorage.getItem('favs') || '' } catch { return '' } })()
  const favIds = favsRaw.split(',').map((x) => x.trim()).filter(Boolean)
  let favOrder = []
  try { favOrder = (localStorage.getItem('favOrder') || '').split(',').map((x) => x.trim()).filter(Boolean) } catch { favOrder = [] }
  const ordered = favOrder.filter((id, i) => favIds.indexOf(id) >= 0 && favOrder.indexOf(id) === i)
    .concat(favIds.filter((id) => favOrder.indexOf(id) < 0))
  const nameById = Object.create(null)
  try {
    if (cat) {
      const add = (arr) => { if (!Array.isArray(arr)) return; for (let i = 0; i < arr.length; i++) { const c = arr[i]; if (c && c.id && c.name && !nameById[c.id]) nameById[c.id] = String(c.name) } }
      if (typeof cat.freeChannels === 'function') add(cat.freeChannels())
      if (typeof cat.playableChannels === 'function') add(cat.playableChannels())
      if (typeof cat.favourites === 'function') add(cat.favourites())
      if (Array.isArray(cat.all)) add(cat.all)
    }
  } catch { /* best effort */ }
  const favourites = []
  for (let i = 0; i < ordered.length; i++) {
    const id = ordered[i]
    if (nameById[id]) favourites.push({ name: nameById[id], id: id })
  }
  const appearance = {
    family: prefs.family, style: prefs.style, size: prefs.size, theme: prefs.theme,
    glass: !!prefs.glass, glassIntensity: prefs.glassIntensity, glassLiquid: prefs.glassLiquid, glassBlur: prefs.glassBlur,
  }
  const tvSettings = {}
  try {
    for (const k of ['langs', 'langsDone', 'genres', 'freeOnly', 'startTab']) {
      const val = localStorage.getItem(k)
      if (val !== null) tvSettings[k] = String(val).slice(0, 400)
    }
  } catch { /* ignore */ }
  const dev = remoteDeviceInfo()
  return JSON.stringify({
    schema: REMOTE_SCHEMA,
    exportedAt: new Date().toISOString(),
    device: { name: dev.name, platform: dev.platform, version: dev.version },
    sources: sources,
    activeSources: active,
    favourites: favourites,
    appearance: appearance,
    tvSettings: tvSettings,
  })
}

function remoteApplyAppearance(a) {
  if (!a || typeof a !== 'object') return false
  const next = {}
  if (FAMILIES[a.family]) next.family = a.family
  if (STYLES[a.style]) next.style = a.style
  const size = Number(a.size)
  if (SIZES.indexOf(size) >= 0) next.size = size
  if (THEMES[a.theme]) next.theme = a.theme
  if (typeof a.glass === 'boolean') next.glass = a.glass
  const clamp = (v, fallback) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback }
  if (a.glassIntensity !== undefined) next.glassIntensity = clamp(a.glassIntensity, prefs.glassIntensity)
  if (a.glassLiquid !== undefined) next.glassLiquid = clamp(a.glassLiquid, prefs.glassLiquid)
  if (a.glassBlur !== undefined) next.glassBlur = clamp(a.glassBlur, prefs.glassBlur)
  savePrefs(next)
  try { refreshAppearanceRows() } catch { /* ignore */ }
  return true
}

function remoteApplySources(sync) {
  if (!Array.isArray(sync.sources) || !sync.sources.length) return false
  const seenId = Object.create(null)
  const seenUri = Object.create(null)
  const list = []
  for (let i = 0; i < sync.sources.length; i++) {
    const raw = sync.sources[i]
    if (!raw || typeof raw !== 'object') continue
    const uri = normalizeSourceUri(raw.uri)
    if (!uri || seenUri[uri]) continue
    let id = String(raw.id == null ? '' : raw.id).trim()
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/i.test(id) || seenId[id]) id = 'src-remote-' + (list.length + 1) + '-' + Date.now().toString(36)
    seenId[id] = 1
    seenUri[uri] = 1
    list.push({ id: id, name: cleanSourceName(raw.name, 'StreamBox'), uri: uri })
  }
  if (!list.length) return false
  applyManagedSourceList(list, null)
  const valid = Object.create(null)
  for (let i = 0; i < list.length; i++) valid[list[i].id] = 1
  let ids = []
  const rawActive = String(sync.activeSources || 'all').trim()
  if (rawActive && rawActive !== 'all') {
    ids = rawActive.split(',').map((x) => x.trim()).filter((id, idx, arr) => id && valid[id] && arr.indexOf(id) === idx)
  }
  const chosen = ids.length && ids.length !== list.length ? ids.join(',') : 'all'
  try {
    const api = window.__vistaarSourceApi
    if (api && typeof api.apply === 'function') api.apply(chosen)
  } catch { /* ignore */ }
  return true
}

function remoteApplyFavourites(favourites) {
  if (!Array.isArray(favourites)) return false
  const v = window.__v
  const cat = v && v.Catalog
  if (!cat) return false
  let current = []
  try { current = (localStorage.getItem('favs') || '').split(',').map((x) => x.trim()).filter(Boolean) } catch { current = [] }
  if (!favourites.length) {
    try { if (typeof cat.clearFavs === 'function') cat.clearFavs() } catch { /* ignore */ }
    try { localStorage.removeItem('favs'); localStorage.removeItem('favOrder'); localStorage.removeItem('favNames') } catch { /* ignore */ }
    return true
  }
  const pool = []
  try {
    if (typeof cat.freeChannels === 'function') { const a = cat.freeChannels() || []; for (let i = 0; i < a.length; i++) pool.push(a[i]) }
    if (typeof cat.playableChannels === 'function') { const a = cat.playableChannels() || []; for (let i = 0; i < a.length; i++) pool.push(a[i]) }
    if (Array.isArray(cat.all)) { for (let i = 0; i < cat.all.length; i++) pool.push(cat.all[i]) }
  } catch { /* ignore */ }
  const byName = Object.create(null)
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i]
    if (!c || !c.id || !c.name) continue
    const key = remoteNormName(c.name)
    if (key && !byName[key]) byName[key] = c.id
  }
  const matched = []
  const seen = Object.create(null)
  for (let i = 0; i < favourites.length; i++) {
    const f = favourites[i]
    const nm = typeof f === 'string' ? f : (f && (f.name || f.label)) || ''
    const key = remoteNormName(nm)
    const id = key ? byName[key] : ''
    if (id && !seen[id]) { seen[id] = 1; matched.push(id) }
  }
  if (!matched.length) return false
  try {
    for (let i = 0; i < current.length; i++) {
      const id = current[i]
      if (matched.indexOf(id) < 0 && typeof cat.isFav === 'function' && typeof cat.toggleFav === 'function' && cat.isFav(id)) cat.toggleFav(id)
    }
    for (let i = 0; i < matched.length; i++) {
      const id = matched[i]
      if (typeof cat.isFav === 'function' && typeof cat.toggleFav === 'function' && !cat.isFav(id)) cat.toggleFav(id)
    }
  } catch { /* ignore */ }
  try {
    localStorage.setItem('favs', matched.join(','))
    localStorage.setItem('favOrder', matched.join(','))
    let names = {}
    try { names = JSON.parse(localStorage.getItem('favNames') || '{}') || {} } catch { names = {} }
    const nextNames = {}
    for (let i = 0; i < matched.length; i++) if (names[matched[i]]) nextNames[matched[i]] = names[matched[i]]
    if (Object.keys(nextNames).length) localStorage.setItem('favNames', JSON.stringify(nextNames))
    else localStorage.removeItem('favNames')
  } catch { /* ignore */ }
  return true
}

function remoteApplyTvSettings(ts) {
  if (!ts || typeof ts !== 'object') return false
  let any = false
  try {
    for (const k of ['langs', 'langsDone', 'genres', 'freeOnly', 'startTab']) {
      if (typeof ts[k] === 'string' && ts[k].length <= 400) { localStorage.setItem(k, ts[k]); any = true }
    }
  } catch { /* ignore */ }
  return any
}

function remoteImportSync(input) {
  let data = input
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { return { ok: false, error: 'That is not valid sync JSON.' } }
  }
  if (!data || typeof data !== 'object' || data.schema !== REMOTE_SCHEMA) return { ok: false, error: 'Unsupported sync backup (expected lucifer.sync.v1).' }
  const applied = { sources: false, favourites: false, appearance: false, settings: false, favouritesSkipped: false }
  try { if (Array.isArray(data.sources) && data.sources.length) applied.sources = remoteApplySources(data) } catch { /* ignore */ }
  try {
    if (Array.isArray(data.favourites)) {
      applied.favourites = remoteApplyFavourites(data.favourites)
      if (!applied.favourites && data.favourites.length) applied.favouritesSkipped = true
    }
  } catch { /* ignore */ }
  try { if (data.appearance && typeof data.appearance === 'object') applied.appearance = remoteApplyAppearance(data.appearance) } catch { /* ignore */ }
  try { if (data.tvSettings && typeof data.tvSettings === 'object') applied.settings = remoteApplyTvSettings(data.tvSettings) } catch { /* ignore */ }
  try { if (remoteDialog) remoteRenderDialogInfo() } catch { /* ignore */ }
  let msg = 'Synced from phone'
  if (applied.sources) msg += ' - sources'
  if (applied.favourites) msg += ' - favourites'
  if (applied.appearance) msg += ' - appearance'
  if (applied.settings) msg += ' - settings'
  if (applied.favouritesSkipped) msg += ' (some favourites not found on this TV)'
  toast(msg)
  return { ok: true, applied: applied }
}

function remoteGetState() {
  let screen = ''
  let playing = false
  try {
    if (window.__v && window.__v.App && window.__v.App.name) screen = String(window.__v.App.name)
    const vid = document.querySelector('.screen.player video')
    playing = !!(vid && !vid.paused)
  } catch { /* ignore */ }
  return { screen: screen, title: '', channel: '', playing: playing }
}

/* ------------------------------------------------------------------ *
 *  Remote command execution (from phone via native server)
 * ------------------------------------------------------------------ */
function remoteKeyEvent(type, code) {
  const target = document.body || document.documentElement
  if (!target) return
  let ev
  try {
    ev = new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Unidentified' })
  } catch (e) {
    ev = document.createEvent('Event')
    ev.initEvent(type, true, true)
  }
  try {
    Object.defineProperty(ev, 'keyCode', { get: () => code })
    Object.defineProperty(ev, 'which', { get: () => code })
  } catch (e) { /* old engine fallback */ }
  try { target.dispatchEvent(ev) } catch (e) { /* ignore */ }
}

function remoteTapKey(code, holdUpMs) {
  remoteKeyEvent('keydown', code)
  setTimeout(() => { try { remoteKeyEvent('keyup', code) } catch (e) {} }, typeof holdUpMs === 'number' ? holdUpMs : 35)
}

function remoteVolumeBy(delta) {
  if (playerVideo) {
    try { adjustVolume(delta); return true } catch (e) { /* ignore */ }
  }
  toast('Volume controls work while a channel is playing')
  return false
}
function remoteToggleMute() {
  if (playerVideo) {
    try { toggleMute(); return true } catch (e) { /* ignore */ }
  }
  toast('Mute works while a channel is playing')
  return false
}

const REMOTE_KEY_CODES = { left: 37, up: 38, right: 39, down: 40, ok: 13, back: 461, chup: 427, chdown: 428, play: 415, pause: 19 }

function remoteHandleKey(key) {
  const k = String(key || '').trim().toLowerCase()
  if (k === 'volup') return remoteVolumeBy(5)
  if (k === 'voldown') return remoteVolumeBy(-5)
  if (k === 'mute') return remoteToggleMute()
  if (k === 'home') {
    try { if (srcEditUi) closeSourceEdit(false) } catch { /* ignore */ }
    try { if (srcUi) closeSourceManager(false) } catch { /* ignore */ }
    try { if (window.__v && window.__v.App && typeof window.__v.App.go === 'function') window.__v.App.go('home') } catch { /* ignore */ }
    return true
  }
  if (k === 'menu') {
    try { if (window.__v && window.__v.App && typeof window.__v.App.go === 'function') window.__v.App.go('settings') } catch { /* ignore */ }
    return true
  }
  if (k === 'back' && remoteDialog) { closeRemoteDialog(true); return true }
  const code = REMOTE_KEY_CODES[k]
  if (!code) return false
  remoteTapKey(code, k === 'ok' ? 40 : 35)
  return true
}

function remoteTypeSearchQuery(q) {
  const text = String(q || '').slice(0, 60)
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    let code = 0
    if (/[a-zA-Z]/.test(ch)) code = ch.toUpperCase().charCodeAt(0)
    else if (/[0-9]/.test(ch)) code = 48 + (ch.charCodeAt(0) - 48)
    else if (ch === ' ') code = 32
    if (!code) continue
    ;((c) => {
      setTimeout(() => {
        remoteKeyEvent('keydown', c)
        setTimeout(() => { try { remoteKeyEvent('keyup', c) } catch (e) {} }, 15)
      }, i * 22)
    })(code)
  }
}

function remoteSearch(text) {
  const v = window.__v
  if (!v || !v.App || typeof v.App.go !== 'function') return false
  try {
    if (srcEditUi) closeSourceEdit(false)
    if (srcUi) closeSourceManager(false)
    v.App.go('search')
  } catch (e) { return false }
  const q = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 60)
  if (q) {
    setTimeout(() => { remoteTypeSearchQuery(q); toast('Search from phone: ' + q) }, 260)
  } else {
    toast('Search opened from phone')
  }
  return true
}

function remoteSendStreamBox(uriRaw, nameRaw, modeRaw) {
  const uri = normalizeSourceUri(uriRaw)
  if (!uri) { toast('Phone sent an invalid StreamBox link'); return { ok: false, error: 'invalid_link' } }
  const isAdd = modeRaw === 'add'
  const list = readSourceList()
  const mainId = 'main-streambox'
  const dup = list.find((s) => s.uri === uri && s.id !== (isAdd ? '' : mainId))
  if (dup) {
    toast('StreamBox link already used by "' + dup.name + '"')
    return { ok: false, error: 'duplicate', name: dup.name }
  }
  const nm = cleanSourceName(nameRaw, '')
  let next = []
  let changedId = mainId
  if (!isAdd) {
    const idx = list.findIndex((s) => s.id === mainId)
    if (idx >= 0) {
      next = list.map((s) => s.id === mainId ? { id: mainId, name: nm || s.name, uri: uri } : s)
    } else {
      next = [{ id: mainId, name: nm || 'Main StreamBox', uri: uri }].concat(list)
    }
  } else {
    changedId = 'src-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)
    while (list.some((s) => s.id === changedId)) changedId += 'x'
    next = list.concat([{ id: changedId, name: nm || 'StreamBox', uri: uri }])
  }
  applyManagedSourceList(next, 'row:' + changedId)
  if (isAdd) {
    try {
      const activeRaw = String(localStorage.getItem('msSource') || 'all').trim()
      if (activeRaw && activeRaw !== 'all') {
        const ids = activeRaw.split(',').map((x) => x.trim()).filter(Boolean)
        if (ids.length && ids.indexOf(changedId) < 0) {
          ids.push(changedId)
          const api = window.__vistaarSourceApi
          if (api && typeof api.apply === 'function') api.apply(ids.join(','))
        }
      }
    } catch { /* ignore */ }
  }
  toast(isAdd ? 'New StreamBox source received from phone' : 'StreamBox link updated from phone')
  return { ok: true, id: changedId }
}

function remoteHandleText(text) {
  const q = String(text == null ? '' : text).trim()
  if (!q) return false
  try {
    if (window.__v && window.__v.App && window.__v.App.name === 'search') {
      remoteTypeSearchQuery(q)
      return true
    }
  } catch { /* ignore */ }
  return remoteSearch(q)
}

function remoteReceive(cmd) {
  if (!cmd || typeof cmd !== 'object') return { ok: false, error: 'bad_command' }
  const type = String(cmd.type || '').toLowerCase()
  if (type === 'key') return { ok: remoteHandleKey(cmd.key) }
  if (type === 'search') return { ok: remoteSearch(cmd.text || '') }
  if (type === 'text') return { ok: remoteHandleText(cmd.text || '') }
  if (type === 'streambox') return remoteSendStreamBox(cmd.uri, cmd.name, cmd.mode)
  if (type === 'sync') return remoteImportSync(cmd.sync)
  return { ok: false, error: 'unknown_command' }
}

/* ------------------------------------------------------------------ *
 *  Remote dialog + Settings row
 * ------------------------------------------------------------------ */
function remoteStatusLabel() {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return 'Tizen: not available'
  const info = remoteInfoCache
  if (info && info.running) {
    const n = Array.isArray(info.clients) ? info.clients.length : 0
    return 'On - ' + (n ? (n === 1 ? '1 phone' : n + ' phones') : 'no phones')
  }
  if (info && info.error && remoteBusyStart) return 'Starting...'
  if (info && info.error) return 'Error'
  return remoteEnabledFlag() ? 'Starting...' : 'Off'
}

function remoteRenderRemoteRow() {
  try { ensureRemoteRow() } catch { /* ignore */ }
}

function ensureRemoteRow() {
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-remote-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-remote-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus')
    row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'Phone Remote & Sync'
    if (desc) desc.textContent = 'Scan the TV QR on the Lucifer AstraX phone app: remote, StreamBox links and sync'
    value.textContent = remoteStatusLabel()
    row.addEventListener('click', () => { openRemoteDialog() })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    const now = remoteStatusLabel()
    if (value.textContent !== now) value.textContent = now
  }
}

function remoteEnsureStyle() {
  if (document.getElementById('vs-remote-style')) return
  const st = document.createElement('style')
  st.id = 'vs-remote-style'
  st.textContent = [
    '.vs-remote-dlg{width:1240px!important;max-width:calc(100vw - 120px);box-sizing:border-box;padding:34px 44px 30px!important}',
    '.vs-remote-dlg h3{font-size:34px!important;margin:0 0 8px!important}',
    '.vs-remote-dlg .vs-remote-lead{font-size:19px!important;line-height:1.35;color:var(--muted);margin:0 0 20px!important;max-width:1100px}',
    '.vs-remote-grid{display:flex;align-items:center;gap:34px;margin:8px 0 20px}',
    '.vs-remote-qr{flex:0 0 360px;width:360px;height:360px;border-radius:20px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;color:#111;text-align:center;font-size:18px;line-height:1.35;padding:10px;box-sizing:border-box}',
    '.vs-remote-qr svg{display:block;width:100%!important;height:100%!important}',
    '.vs-remote-qr-empty{padding:22px;color:#222;font-weight:600}',
    '.vs-remote-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}',
    '.vs-remote-status{font-size:24px;font-weight:650;color:var(--text)}',
    '.vs-remote-status.bad{color:#ff8b80}',
    '.vs-remote-code{font-size:21px;color:var(--text2)}',
    '.vs-remote-code b{font-family:Consolas,monospace;font-size:36px;letter-spacing:.14em;color:var(--text);margin-left:12px}',
    '.vs-remote-addr{font-size:20px;color:var(--text2);font-family:Consolas,monospace;word-break:break-all}',
    '.vs-remote-clients{font-size:19px;color:var(--muted);line-height:1.35}',
    '.vs-remote-note{font-size:16px;color:var(--muted);line-height:1.35;margin-top:4px}',
    '.vs-remote-actions{display:flex;justify-content:flex-end;gap:14px;flex-wrap:wrap}',
    '.vs-remote-actions .btn{flex:0 0 auto!important;margin-left:0!important;min-width:150px;padding-left:24px!important;padding-right:24px!important;font-size:20px!important;min-height:58px}',
    'html.vs-tv .vs-remote-actions .btn{font-size:22px!important}',
  ].join('\n')
  document.head.appendChild(st)
}

function remoteQrSvg(text, px, ecl) {
  try {
    const qr = qrcode(0, ecl || 'M')
    qr.addData(String(text))
    qr.make()
    const n = qr.getModuleCount()
    const border = 4
    const size = n + border * 2
    let d = ''
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) d += 'M' + (c + border) + ',' + (r + border) + 'h1v1h-1z'
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" width="' + px + '" height="' + px + '" shape-rendering="crispEdges" aria-label="Pairing QR code"><rect width="' + size + '" height="' + size + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>'
  } catch (e) {
    return ''
  }
}

function remoteBackupCode() {
  try {
    const json = remoteExportSync()
    if (!json) return ''
    let b = btoa(unescape(encodeURIComponent(String(json))))
    b = b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    return 'ASTRAX-BACKUP1:' + b
  } catch { return '' }
}

function remoteClientNames(info) {
  if (!info || !Array.isArray(info.clients)) return []
  return info.clients.map((c) => String((c && c.name) || 'Phone')).filter(Boolean)
}

function remoteRenderDialogInfo() {
  const ui = remoteDialog
  if (!ui) return
  const kind = remoteHostKind()
  const info = remoteInfoCache
  ui.exportBtn && (ui.exportBtn.style.display = kind === 'desktop' ? '' : 'none')
  ui.importBtn && (ui.importBtn.style.display = kind === 'desktop' ? '' : 'none')
  if (ui.backupQrBtn) ui.backupQrBtn.textContent = remoteBackupQrMode ? 'Pairing QR' : 'Backup QR'
  if (remoteBackupQrMode) {
    const code = remoteBackupCode()
    ui.status.classList.remove('bad')
    if (!code || code.length > 2300) {
      ui.status.textContent = 'Backup is too large for a QR code'
      ui.status.classList.add('bad')
      ui.code.textContent = ''
      ui.addr.textContent = ''
      ui.clients.textContent = 'Use Export backup on desktop, or push phone data from the Lucifer AstraX phone app (Sync & backup).'
      ui.qr.innerHTML = '<div class="vs-remote-qr-empty">Backup too large for QR. Use a backup file instead.</div>'
      ui.qrUrl = ''
      return
    }
    const key = 'backup:' + code
    if (ui.qrUrl !== key) {
      const svg = remoteQrSvg(code, 340, 'L')
      if (svg) { ui.qr.innerHTML = svg; ui.qrUrl = key }
    }
    ui.status.textContent = 'Backup QR ready - scan with the Lucifer AstraX phone app'
    ui.code.innerHTML = 'Backup snapshot<b>' + code.length + ' chars</b>'
    ui.addr.textContent = 'Sources, favourites, appearance and settings'
    ui.clients.textContent = 'On the phone: Phone remote & sync \u2192 Import backup QR.'
    return
  }
  if (kind === 'unsupported' || (info && info.unsupported)) {
    ui.status.textContent = 'Phone Remote not supported on this TV'
    ui.status.classList.add('bad')
    ui.code.textContent = ''
    ui.addr.textContent = ''
    ui.clients.textContent = 'Android TV, LG webOS and Windows can pair with the phone app. On Samsung Tizen, use Export / Import backup in the phone app to move data manually.'
    ui.qr.innerHTML = '<div class="vs-remote-qr-empty">Tizen web widgets cannot host a local pairing server.</div>'
    ui.qrUrl = ''
    return
  }
  if (!info) {
    ui.status.textContent = 'Starting TV remote server...'
    ui.status.classList.remove('bad')
    ui.code.textContent = ''
    ui.addr.textContent = ''
    ui.clients.textContent = ''
    if (!ui.qr.querySelector('svg')) ui.qr.innerHTML = '<div class="vs-remote-qr-empty">Preparing pairing QR...</div>'
    return
  }
  ui.status.classList.remove('bad')
  if (!info.running) {
    ui.status.textContent = info.error ? ('Remote unavailable: ' + info.error) : 'Remote server is starting...'
    if (info.error) ui.status.classList.add('bad')
    ui.code.textContent = ''
    ui.addr.textContent = ''
    ui.clients.textContent = ''
    ui.qr.innerHTML = '<div class="vs-remote-qr-empty">' + (info.error ? 'QR unavailable. Make sure the TV is connected to your home Wi-Fi.' : 'Preparing pairing QR...') + '</div>'
    ui.qrUrl = ''
    return
  }
  ui.status.textContent = 'Remote is on - scan with Lucifer AstraX phone app'
  const code = String(info.code || '')
  ui.code.innerHTML = 'Pairing code<b>' + (code.length === 6 ? code.slice(0, 3) + ' ' + code.slice(3) : code) + '</b>'
  ui.addr.textContent = 'TV address  ' + String(info.ip || '') + ':' + String(info.port || '')
  const names = remoteClientNames(info)
  if (!names.length) ui.clients.textContent = 'No phones paired yet.'
  else {
    const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? ' +' + (names.length - 4) + ' more' : '')
    ui.clients.textContent = 'Paired phones (' + names.length + '): ' + shown
  }
  const url = String(info.url || '')
  if (url && url !== ui.qrUrl) {
    const svg = remoteQrSvg(url, 340)
    if (svg) { ui.qr.innerHTML = svg; ui.qrUrl = url }
  }
}

function openRemoteDialog() {
  if (remoteDialog) { remoteRenderDialogInfo(); return }
  remoteBackupQrMode = false
  const screen = $('.screen') || document.getElementById('app') || document.body
  remoteEnsureStyle()
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-remote-bg'
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-remote-dlg'
  const h = document.createElement('h3'); h.textContent = 'Phone Remote & Sync'
  const lead = document.createElement('p'); lead.className = 'vs-remote-lead'
  lead.textContent = 'Scan this QR with the Lucifer AstraX phone app on the same Wi-Fi. Use the phone as a remote (D-pad, volume, channels, search), send StreamBox IDs/links without TV typing, and sync sources, favourites and settings between devices.'
  const grid = document.createElement('div'); grid.className = 'vs-remote-grid'
  const qr = document.createElement('div'); qr.className = 'vs-remote-qr'
  const info = document.createElement('div'); info.className = 'vs-remote-info'
  const status = document.createElement('div'); status.className = 'vs-remote-status'
  const code = document.createElement('div'); code.className = 'vs-remote-code'
  const addr = document.createElement('div'); addr.className = 'vs-remote-addr'
  const clients = document.createElement('div'); clients.className = 'vs-remote-clients'
  const note = document.createElement('div'); note.className = 'vs-remote-note'
  note.textContent = 'Only works on your home network. Scanning the QR pairs this phone once; the phone keeps a private access token. Use "Forget all phones" to revoke every paired device.'
  info.appendChild(status); info.appendChild(code); info.appendChild(addr); info.appendChild(clients); info.appendChild(note)
  grid.appendChild(qr); grid.appendChild(info)
  const actions = document.createElement('div'); actions.className = 'bs vs-remote-actions'
  const mkBtn = (label, cls, fn) => {
    const b = document.createElement('div')
    b.className = 'btn' + (cls ? ' ' + cls : '')
    b.setAttribute('data-f', '')
    b.setAttribute('role', 'button')
    b.textContent = label
    b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(ev) })
    actions.appendChild(b)
    return b
  }
  const backupQrBtn = mkBtn('Backup QR', 'ghost', () => {
    remoteBackupQrMode = !remoteBackupQrMode
    if (remoteDialog) remoteDialog.qrUrl = ''
    remoteRenderDialogInfo()
  })
  let exportBtn = null, importBtn = null
  if (remoteHostKind() === 'desktop') {
    exportBtn = mkBtn('Export backup', 'ghost', () => remoteDesktopExport())
    importBtn = mkBtn('Import backup', 'ghost', () => remoteDesktopImport())
  }
  const forgetBtn = mkBtn('Forget all phones', 'ghost', () => remoteForgetAll())
  const doneBtn = mkBtn('Done', '', () => closeRemoteDialog(true))
  dlg.appendChild(h); dlg.appendChild(lead); dlg.appendChild(grid); dlg.appendChild(actions)
  bg.appendChild(dlg); screen.appendChild(bg)
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch { prevFocus = null }
  remoteDialog = { bg: bg, dlg: dlg, qr: qr, status: status, code: code, addr: addr, clients: clients, backupQrBtn: backupQrBtn, exportBtn: exportBtn, importBtn: importBtn, forgetBtn: forgetBtn, doneBtn: doneBtn, prevFocus: prevFocus, qrUrl: '' }
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
  try { if (window.__v && typeof window.__v.focus === 'function') window.__v.focus(doneBtn) } catch { /* ignore */ }
  bg.addEventListener('click', (ev) => { if (ev.target === bg) closeRemoteDialog(true) })
  remoteEnsureStarted(true).then(() => { remoteRenderDialogInfo(); remoteRenderRemoteRow() })
  remoteRenderDialogInfo()
}

function closeRemoteDialog(restoreFocus) {
  const ui = remoteDialog
  if (!ui) return
  remoteDialog = null
  remoteBackupQrMode = false
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch { /* ignore */ }
  try {
    const api = window.__vistaarSourceApi
    const screen = $('.screen') || document.getElementById('app')
    if (api && api.scope) api.scope(screen || document)
    if (restoreFocus !== false && ui.prevFocus && document.contains(ui.prevFocus) && window.__v && typeof window.__v.focus === 'function') window.__v.focus(ui.prevFocus)
  } catch { /* ignore */ }
}

function remoteForgetAll() {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return
  remoteHostCall('remoteForgetAll', {}).then((info) => {
    if (info && info.returnValue !== false) remoteInfoCache = info
    if (kind === 'webos') remoteSaveStoredClients([])
    remoteRenderDialogInfo()
    remoteRenderRemoteRow()
    toast('Paired phones forgotten')
  }).catch(() => toast('Could not forget phones'))
}

function remoteDesktopExport() {
  const api = window.vistaarDesktop
  if (!api || typeof api.remoteSaveFile !== 'function') { toast('Backup export is not available'); return }
  let json = ''
  try { json = remoteExportSync() } catch (e) { json = '' }
  if (!json) { toast('Nothing to export'); return }
  const d = new Date()
  const name = 'lucifer-astraX-sync-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json'
  Promise.resolve(api.remoteSaveFile({ json: json, name: name })).then((res) => {
    if (res && res.ok) toast('Backup saved')
    else if (!res || !res.canceled) toast((res && res.error) || 'Export failed')
  }).catch((e) => toast('Export failed'))
}

function remoteDesktopImport() {
  const api = window.vistaarDesktop
  if (!api || typeof api.remoteOpenFile !== 'function') { toast('Backup import is not available'); return }
  Promise.resolve(api.remoteOpenFile()).then((res) => {
    if (!res || !res.ok) {
      if (!res || !res.canceled) toast((res && res.error) || 'Import failed')
      return
    }
    const r = remoteImportSync(res.json)
    if (!r.ok) toast(r.error || 'Invalid backup file')
  }).catch(() => toast('Import failed'))
}

window.__luciferRemote = {
  receive: remoteReceive,
  exportSync: remoteExportSync,
  importSync: remoteImportSync,
  getState: remoteGetState,
  status: remoteStatusLabel,
  open: openRemoteDialog,
  close: closeRemoteDialog,
  forgetAll: remoteForgetAll,
  _test: {
    key: remoteHandleKey, search: remoteSearch, streamBox: remoteSendStreamBox, sync: remoteImportSync,
    poll: remotePollOnce, exportSync: remoteExportSync, qrSvg: remoteQrSvg, hostKind: remoteHostKind,
    backupCode: remoteBackupCode, setBackupMode: (v) => { remoteBackupQrMode = !!v; if (remoteDialog) remoteDialog.qrUrl = ''; remoteRenderDialogInfo() },
  },
}

setTimeout(() => {
  try {
    if (remoteEnabledFlag() && remoteHostKind() !== 'unsupported' && !remoteDialog) {
      remoteEnsureStarted(false).then(() => { if (remoteDialog) remoteRenderDialogInfo() })
    }
  } catch { /* ignore */ }
}, 2600)
