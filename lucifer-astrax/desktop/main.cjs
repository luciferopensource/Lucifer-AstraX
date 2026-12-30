'use strict'

// Never let a closed terminal / broken stdout pipe crash the desktop app.
// Node/Electron otherwise raises "Uncaught Exception: Error: EPIPE: broken pipe,
// write" the next time the main process logs (for example `[sources] ...`).
function guardConsoleStream(stream) {
  try {
    if (!stream || typeof stream.on !== 'function') return
    stream.on('error', () => { /* ignore EPIPE / closed stdout or stderr */ })
  } catch { /* ignore */ }
}
guardConsoleStream(process.stdout)
guardConsoleStream(process.stderr)
for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
  try {
    const original = console[method]
    if (typeof original !== 'function' || original.__astraXGuarded) continue
    const safe = function (...args) {
      try { return original.apply(console, args) } catch { return undefined }
    }
    safe.__astraXGuarded = true
    console[method] = safe
  } catch { /* ignore */ }
}

const { app, BrowserWindow, protocol, session, ipcMain, shell, dialog, Tray, Menu, nativeImage, screen, clipboard } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const https = require('node:https')
const dns = require('node:dns')
const { pathToFileURL } = require('node:url')
const { spawn, execFileSync } = require('node:child_process')
const sources = require('./sources.cjs')
const updater = require('./updater.cjs')
const remoteLib = require('./remote-server.cjs')

const APP_ID = 'com.lucifer.desktop'
const WEB_ROOT = path.join(__dirname, 'web')
const ICON = path.join(__dirname, 'assets', 'icon.png')
const DEVTOOLS = process.env.LUCIFER_DEVTOOLS === '1'
// The app keeps its original internal custom scheme so existing installs retain the same web origin
// (localStorage: appearance, sources, favourites and profiles survive the rebrand).
const APP_SCHEME = ['vis', 'taar'].join('')

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
])

app.setAppUserModelId(APP_ID)
app.setName('Lucifer AstraX')
// Keep the existing user-data directory for upgrades, but use the new name for
// a clean install. This preserves appearance, favourites and source cache.
const appDataRoot = app.getPath('appData')
const astraUserData = path.join(appDataRoot, 'Lucifer AstraX')
// One-time folder migration: keep saved data from earlier app names, then use only "Lucifer AstraX".
const earlierUserData = [path.join(appDataRoot, 'LUCIFER OPEN SOURCE IPTV'), path.join(appDataRoot, ['Vis', 'taar'].join('') + ' Desktop')]
for (const oldDir of earlierUserData) {
  try { if (!fs.existsSync(astraUserData) && fs.existsSync(oldDir)) fs.renameSync(oldDir, astraUserData) } catch (e) { /* keep using the existing folder below */ }
}
const leftoverUserData = earlierUserData.find((d) => fs.existsSync(d))
app.setPath('userData', leftoverUserData && !fs.existsSync(astraUserData) ? leftoverUserData : astraUserData)
// Test / portable override (keeps automated tests away from real user data).
if (process.env.LUCIFER_USER_DATA) app.setPath('userData', process.env.LUCIFER_USER_DATA)
if (process.env.ASTRAX_USER_DATA) app.setPath('userData', process.env.ASTRAX_USER_DATA)

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  let win = null
  const allWindows = new Set()
  let recording = null
  let recordTray = null
  const activeDownloads = new Map()
  let downloadSeq = 0
  const desktopSettingsFile = () => path.join(app.getPath('userData'), 'desktop-settings.json')
  const defaultDownloadDirectory = () => path.join(app.getPath('downloads'), 'Lucifer AstraX')
  const desktopSettings = { downloadDir: '' }
  try {
    const saved = JSON.parse(fs.readFileSync(desktopSettingsFile(), 'utf8'))
    if (saved && typeof saved.downloadDir === 'string' && saved.downloadDir.trim()) desktopSettings.downloadDir = saved.downloadDir.trim()
  } catch { /* first run */ }
  const saveDesktopSettings = () => {
    try {
      fs.mkdirSync(path.dirname(desktopSettingsFile()), { recursive: true })
      fs.writeFileSync(desktopSettingsFile(), JSON.stringify(desktopSettings, null, 2), 'utf8')
    } catch (e) { try { console.error('[settings] save:', e.message) } catch { /* ignore */ } }
  }
  // Download manager: active jobs are tracked in activeDownloads; finished
  // downloads are kept in a small persistent history for the Downloads panel.
  const downloadHistoryFile = () => path.join(app.getPath('userData'), 'download-history.json')
  let downloadHistory = []
  try {
    const hist = JSON.parse(fs.readFileSync(downloadHistoryFile(), 'utf8'))
    if (Array.isArray(hist)) downloadHistory = hist.filter((x) => x && typeof x.id === 'string').slice(0, 30)
  } catch { /* first run */ }
  const saveDownloadHistory = () => {
    try {
      fs.mkdirSync(path.dirname(downloadHistoryFile()), { recursive: true })
      fs.writeFileSync(downloadHistoryFile(), JSON.stringify(downloadHistory.slice(0, 30), null, 2), 'utf8')
    } catch { /* ignore */ }
  }
  const windowFor = (event) => {
    try {
      const w = event && event.sender ? BrowserWindow.fromWebContents(event.sender) : null
      return w && !w.isDestroyed() ? w : win
    } catch { return win }
  }
  updater.init({ getWindow: () => win })

  // ----- Startup guard / Safe Mode + Crash Diagnostics -----
  // A launch is "pending" until the renderer reports a healthy boot. If the
  // app dies before that twice in a row, the next launch starts in Safe Mode
  // (visual extras off) so a bad skin/motion setting cannot brick the app.
  const startupGuardFile = () => path.join(app.getPath('userData'), 'startup-guard.json')
  let startupGuard = { pending: false, failures: 0, starts: 0, safeMode: false, lastCrash: null, lastHealthyAt: 0, lastSafeModeAt: 0 }
  try {
    const savedGuard = JSON.parse(fs.readFileSync(startupGuardFile(), 'utf8'))
    if (savedGuard && typeof savedGuard === 'object') startupGuard = Object.assign(startupGuard, savedGuard)
  } catch { /* first run */ }
  const saveStartupGuard = () => {
    try {
      fs.mkdirSync(path.dirname(startupGuardFile()), { recursive: true })
      fs.writeFileSync(startupGuardFile(), JSON.stringify(startupGuard, null, 2), 'utf8')
    } catch { /* ignore */ }
  }
  if (startupGuard.pending === true) startupGuard.failures = Math.max(0, Number(startupGuard.failures) || 0) + 1
  else startupGuard.failures = 0
  startupGuard.starts = (Number(startupGuard.starts) || 0) + 1
  startupGuard.pending = true
  let safeModeActive = startupGuard.failures >= 2
  startupGuard.safeMode = safeModeActive
  if (safeModeActive) startupGuard.lastSafeModeAt = Date.now()
  saveStartupGuard()

  // Phone Remote & Sync LAN server (HTTP on the home network, see remote-server.cjs).
  let remoteServer = null
  const remoteClientsFile = () => path.join(app.getPath('userData'), 'remote-clients.json')
  const loadRemoteClients = () => {
    try {
      const a = JSON.parse(fs.readFileSync(remoteClientsFile(), 'utf8'))
      return Array.isArray(a) ? a : []
    } catch { return [] }
  }
  const saveRemoteClients = (clients) => {
    try {
      fs.mkdirSync(path.dirname(remoteClientsFile()), { recursive: true })
      fs.writeFileSync(remoteClientsFile(), JSON.stringify((clients || []).map((c) => ({ token: c.token, name: c.name, addedAt: c.addedAt }))), 'utf8')
    } catch (e) { console.error('[remote] save clients:', e.message) }
  }
  const remoteWeb = (expr) => {
    try {
      if (!win || win.isDestroyed()) return Promise.resolve('')
      return Promise.resolve(win.webContents.executeJavaScript(expr, true)).catch(() => '')
    } catch { return Promise.resolve('') }
  }
  const publicRemoteInfo = (info) => {
    const out = Object.assign({}, info || {})
    out.clients = Array.isArray(out.clients) ? out.clients.map((c) => ({ name: c.name, addedAt: c.addedAt })) : []
    return out
  }
  const ensureRemote = () => {
    if (remoteServer) return remoteServer
    remoteServer = remoteLib.createRemoteServer({
      tvName: 'Lucifer AstraX on ' + (os.hostname() || 'Windows'),
      platform: 'windows',
      version: app.getVersion(),
      dispatch: (cmd) => remoteWeb('window.__luciferRemote && window.__luciferRemote.receive(' + JSON.stringify(cmd) + ')'),
      getSync: () => remoteWeb('(window.__luciferRemote && typeof window.__luciferRemote.exportSync === "function") ? window.__luciferRemote.exportSync() : ""'),
      getState: async () => {
        const r = await remoteWeb('(window.__luciferRemote && typeof window.__luciferRemote.getState === "function") ? window.__luciferRemote.getState() : {}')
        if (r && typeof r === 'object') return r
        try { return JSON.parse(String(r || '{}')) } catch { return {} }
      },
      onClientsChanged: (clients) => saveRemoteClients(clients),
      log: (m) => console.log('[remote] ' + m),
    })
    return remoteServer
  }
  app.on('second-instance', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show(); win.focus()
  })

  const mime = (p) => ({
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
  })[path.extname(p).toLowerCase()] || 'application/octet-stream'

  const csp = [
    "default-src 'self' " + APP_SCHEME + ":",
    "script-src 'self' " + APP_SCHEME + ":",
    "style-src 'self' 'unsafe-inline' " + APP_SCHEME + ":",
    "img-src 'self' data: blob: https: " + APP_SCHEME + ":",
    "media-src 'self' data: blob: https: http: " + APP_SCHEME + ":",
    "connect-src 'self' https: wss: http: " + APP_SCHEME + ":",
    "font-src 'self' data: " + APP_SCHEME + ":",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ')

  async function serve(req) {
    try {
      const u = new URL(req.url)
      if (u.host !== 'app') return new Response('Not found', { status: 404 })
      let rel = decodeURIComponent(u.pathname || '/')
      if (rel === '/' || rel === '') rel = '/index.html'
      const file = path.normalize(path.join(WEB_ROOT, rel))
      if (file !== WEB_ROOT && !file.startsWith(WEB_ROOT + path.sep)) return new Response('Not found', { status: 404 })
      const data = await fs.promises.readFile(file)
      const headers = {
        'Content-Type': mime(file),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': file.endsWith('index.html') ? 'no-store' : 'no-cache',
      }
      if (file.endsWith('.html')) headers['Content-Security-Policy'] = csp
      return new Response(data, { status: 200, headers })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  }

  function createWindow() {
    const w = new BrowserWindow({
      title: 'Lucifer AstraX',
      width: 1600, height: 900,
      minWidth: 960, minHeight: 540,
      backgroundColor: '#07080a',
      autoHideMenuBar: true,
      show: false,
      icon: ICON,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        devTools: DEVTOOLS || !app.isPackaged,
        spellcheck: false,
      },
    })
    allWindows.add(w)
    if (!win) win = w

    w.once('ready-to-show', () => { try { w.show() } catch { /* closed */ } })
    w.on('page-title-updated', (event) => { event.preventDefault(); w.setTitle('Lucifer AstraX') })
    w.on('closed', () => {
      allWindows.delete(w)
      try { if (recording && recording.owner === w.webContents) finishRecording() } catch { /* ignore */ }
      try { for (const job of activeDownloads.values()) if (job.owner === w.webContents) { job.cancelled = true; try { job.req && job.req.destroy() } catch { /* ignore */ } try { job.ws && job.ws.destroy() } catch { /* ignore */ } } } catch { /* ignore */ }
      if (win === w) win = allWindows.values().next().value || null
    })
    const sendFullscreen = () => {
      if (!w.isDestroyed()) w.webContents.send('lucifer:fullscreen-changed', w.isFullScreen())
    }
    w.on('enter-full-screen', sendFullscreen)
    w.on('leave-full-screen', sendFullscreen)

    w.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//i.test(url)) shell.openExternal(url).catch(() => {})
      return { action: 'deny' }
    })
    w.webContents.on('will-navigate', (event, url) => {
      if (url.startsWith(APP_SCHEME + '://app/')) return
      event.preventDefault()
      if (/^https:\/\//i.test(url)) shell.openExternal(url).catch(() => {})
    })
    w.webContents.on('will-attach-webview', (event) => event.preventDefault())
    w.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      if (input.key === 'F11') {
        event.preventDefault()
        w.setFullScreen(!w.isFullScreen())
        return
      }
      // Escape leaves fullscreen before the renderer can interpret it as Back.
      if (input.key === 'Escape' && w.isFullScreen()) {
        event.preventDefault()
        w.setFullScreen(false)
        return
      }
      // Keep Chromium's page shortcuts out of a TV-style app.
      if (input.key === 'F5' || input.key === 'F12' || (input.control && /^r$/i.test(input.key)) || (input.control && input.shift && /^i$/i.test(input.key))) {
        event.preventDefault()
      }
    })

    w.loadURL(APP_SCHEME + '://app/index.html').catch((e) => {
      console.error('[lucifer] failed to load app:', e.message)
    })
    w.webContents.once('did-finish-load', () => {
      if (w === win) { try { updater.scheduleAutoCheck() } catch { /* updater is optional */ } }
    })
    w.webContents.on('render-process-gone', (_event, details) => {
      try {
        startupGuard.lastCrash = { at: Date.now(), reason: String((details && details.reason) || ''), exitCode: Number(details && details.exitCode) || 0 }
        saveStartupGuard()
      } catch { /* ignore */ }
    })
    return w
  }

  /* -------- desktop mini-player window mode, multi-window, tray recording -------- */
  function miniEnterFor(event) {
    const w = windowFor(event)
    if (!w) return { ok: false, error: 'no window' }
    if (w.__miniState && w.__miniState.active) return { ok: true, active: true, bounds: w.getBounds() }
    const wasFull = w.isFullScreen()
    const restore = wasFull ? w.getNormalBounds() : w.getBounds()
    if (wasFull) { try { w.setFullScreen(false) } catch { /* ignore */ } }
    const area = screen.getDisplayMatching(restore).workArea
    const width = 480
    const height = 270
    const x = Math.round(area.x + area.width - width - 24)
    const y = Math.round(area.y + area.height - height - 24)
    w.__miniState = { active: true, restore, wasFull }
    try {
      w.setMinimumSize(320, 180)
      if (w.isResizable && !w.isResizable()) w.setResizable(true)
      w.setAspectRatio(0)
      w.setAlwaysOnTop(true, 'floating')
      w.setContentSize(width, height)
      const b = w.getBounds()
      w.setPosition(Math.round(area.x + area.width - b.width - 18), Math.round(area.y + area.height - b.height - 18))
      w.setResizable(false)
    } catch (e) { /* ignore */ }
    try { w.webContents.send('lucifer:mini-player-changed', { active: true }) } catch { /* ignore */ }
    return { ok: true, active: true, bounds: w.getBounds() }
  }
  function miniExitFor(event) {
    const w = windowFor(event)
    if (!w) return { ok: false, error: 'no window' }
    const st = w.__miniState
    if (!st || !st.active) return { ok: true, active: false, bounds: w.getBounds() }
    w.__miniState = null
    try {
      w.setAlwaysOnTop(false)
      w.setAspectRatio(0)
      w.setResizable(true)
      w.setMinimumSize(960, 540)
      if (st.wasFull) w.setFullScreen(true)
      else w.setBounds(st.restore)
    } catch (e) { /* ignore */ }
    try { w.webContents.send('lucifer:mini-player-changed', { active: false, bounds: w.getBounds() }) } catch { /* ignore */ }
    return { ok: true, active: false, bounds: w.getBounds() }
  }
  function recordingsDirectory() {
    const dir = path.join(app.getPath('videos'), 'Lucifer AstraX')
    try { fs.mkdirSync(dir, { recursive: true }) } catch { /* ignore */ }
    return dir
  }
  function destroyRecordTray() {
    if (recordTray) { try { recordTray.destroy() } catch { /* ignore */ } }
    recordTray = null
  }
  function createRecordTray(owner, channelName, filePath) {
    destroyRecordTray()
    try {
      let img = nativeImage.createFromPath(ICON)
      if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 })
      recordTray = new Tray(img)
      const label = channelName ? String(channelName).slice(0, 40) : 'Channel'
      recordTray.setToolTip('Lucifer AstraX — Recording: ' + label)
      const menu = Menu.buildFromTemplate([
        { label: 'Recording: ' + label, enabled: false },
        { type: 'separator' },
        { label: 'Stop recording', click: () => { try { if (owner && !owner.isDestroyed()) owner.send('lucifer:record-command', 'stop') } catch { /* ignore */ } } },
        { label: 'Open recordings folder', click: () => { try { shell.openPath(recordingsDirectory()) } catch { /* ignore */ } } },
        { label: 'Show Lucifer AstraX', click: () => { try { const w = BrowserWindow.fromWebContents(owner); if (w) { if (w.__miniState && w.__miniState.active) miniExitFor({ sender: owner }); w.show(); w.focus() } } catch { /* ignore */ } } },
        { type: 'separator' },
        { label: 'Quit Lucifer AstraX', click: () => { app.quit() } },
      ])
      recordTray.setContextMenu(menu)
      recordTray.on('double-click', () => { try { const w = BrowserWindow.fromWebContents(owner); if (w) { w.show(); w.focus() } } catch { /* ignore */ } })
    } catch (e) { recordTray = null }
  }
  function finishRecording() {
    const r = recording
    recording = null
    destroyRecordTray()
    if (!r) return null
    try { r.stream.end() } catch { /* ignore */ }
    return r.filePath
  }

  /* -------- Diagnostics + VOD download helpers (TV/Desktop overlay) -------- */
  function downloadDirectory() {
    const custom = String(desktopSettings.downloadDir || '').trim()
    const dir = custom && path.isAbsolute(custom) ? custom : defaultDownloadDirectory()
    try { fs.mkdirSync(dir, { recursive: true }) } catch { /* ignore */ }
    return dir
  }
  function downloadDirectoryInfo() {
    const custom = String(desktopSettings.downloadDir || '').trim()
    const dir = downloadDirectory()
    return { ok: true, path: dir, custom: !!(custom && path.isAbsolute(custom)), defaultPath: defaultDownloadDirectory() }
  }
  function safeFileName(raw) {
    let v = String(raw == null ? '' : raw).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '')
    if (!v) v = 'video'
    return v.slice(0, 48)
  }
  function sendDownloadEvent(owner, data) {
    try { if (owner && !owner.isDestroyed()) owner.send('lucifer:download-event', data) } catch { /* ignore */ }
  }
  function downloadSnapshotOf(job) {
    const now = Date.now()
    const elapsedMs = Math.max(0, now - job.startedAt)
    const total = Number(job.total) || 0
    const received = Number(job.received) || 0
    const unit = job.unit || 'bytes'
    const pct = total > 0 ? Math.min(100, Math.round(received * 100 / total)) : 0
    let etaSec = null
    if (total > 0 && received < total) {
      if (unit === 'bytes' && job.rate > 0) etaSec = Math.max(0, Math.ceil((total - received) / job.rate))
      else if (unit === 'segments' && received > 0) etaSec = Math.max(0, Math.ceil(elapsedMs * (total - received) / received / 1000))
    } else if (total > 0 && received >= total) etaSec = 0
    return {
      id: job.id, name: job.title || job.baseName, filename: job.baseName,
      status: job.cancelled ? 'cancelling' : 'active', phase: job.phase || 'preparing',
      percent: pct, received, total, unit, bytes: Number(job.bytes) || 0,
      rate: Math.round(job.rate || 0), etaSec, elapsedMs, startedAt: job.startedAt,
      dir: job.dir, path: job.path || '', message: '',
    }
  }
  function recordDownloadHistory(entry) {
    downloadHistory = [entry].concat(downloadHistory.filter((x) => x.id !== entry.id)).slice(0, 30)
    saveDownloadHistory()
  }
  function finishDownloadJob(job, status, extra) {
    try { if (job.ws && !job.ws.destroyed) job.ws.destroy() } catch { /* ignore */ }
    activeDownloads.delete(job.id)
    const endedAt = Date.now()
    const elapsedMs = Math.max(0, endedAt - job.startedAt)
    const x = extra || {}
    const size = Number(x.size) || 0
    const entry = Object.assign({
      id: job.id, name: job.title || job.baseName,
      filename: path.basename(job.path || job.baseName),
      path: job.path || '', dir: job.dir, status,
      startedAt: job.startedAt, endedAt, elapsedMs,
      size, received: Number(job.received) || 0, total: Number(job.total) || 0,
      unit: job.unit || 'bytes', bytes: Number(x.size) || Number(job.bytes) || 0,
      avgRate: elapsedMs > 0 ? Math.round((size || Number(job.bytes) || 0) * 1000 / elapsedMs) : 0,
      error: '', percent: status === 'done' ? 100 : (job.total > 0 ? Math.min(100, Math.round((job.received || 0) * 100 / job.total)) : 0),
      message: '',
    }, x)
    entry.filename = path.basename(entry.path || job.baseName || 'video')
    if (status === 'done') entry.message = 'Downloaded ' + entry.filename + ' \u00b7 ' + (size / 1048576).toFixed(1) + ' MB'
    else if (status === 'cancelled') { entry.error = ''; entry.message = 'Download cancelled' }
    else { entry.error = String(x.error || x.message || 'Download failed'); entry.message = entry.error }
    recordDownloadHistory(entry)
    sendDownloadEvent(job.owner, Object.assign({}, entry, { status }))
    return entry
  }
  function requestHeadersFor(payload) {
    const h = {}
    const src = (payload && payload.headers) || {}
    for (const k of Object.keys(src)) {
      if (/^(host|content-length|connection|accept-encoding|transfer-encoding|upgrade|keep-alive)$/i.test(k)) continue
      const v = src[k]
      if (v != null && String(v) !== '') h[k] = String(v)
    }
    if (!Object.keys(h).some((k) => /^user-agent$/i.test(k))) h['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) LuciferAstraX/2.0'
    return h
  }
  function probeHttpHop(urlStr, headers, isHlsGuess) {
    return new Promise((resolve) => {
      let u
      try { u = new URL(urlStr) } catch { resolve({ error: 'Invalid URL' }); return }
      const lib = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null
      if (!lib) { resolve({ error: 'Unsupported protocol ' + u.protocol }); return }
      const h = Object.assign({}, headers || {})
      if (!Object.keys(h).some((k) => /^user-agent$/i.test(k))) h['User-Agent'] = 'Mozilla/5.0 LuciferAstraX-Diagnostics'
      if (!isHlsGuess && !Object.keys(h).some((k) => /^range$/i.test(k))) h['Range'] = 'bytes=0-2047'
      const start = Date.now()
      let done = false
      const finish = (v) => { if (done) return; done = true; resolve(v) }
      let req
      try {
        req = lib.request(u, { method: 'GET', headers: h, timeout: 9000 }, (res) => {
          const limit = isHlsGuess ? 262144 : 4096
          const chunks = []
          let total = 0
          const out = { status: res.statusCode, message: res.statusMessage, headers: res.headers, body: '', elapsedMs: Date.now() - start, url: u.toString() }
          if (u.protocol === 'https:') {
            try {
              const sock = res.socket
              const cert = sock.getPeerCertificate ? sock.getPeerCertificate() : null
              out.tls = {
                protocol: sock.getProtocol ? sock.getProtocol() : '',
                cipher: sock.getCipher ? ((sock.getCipher() || {}).name || '') : '',
                subject: cert && cert.subject ? cert.subject.CN : '',
                issuer: cert && cert.issuer ? cert.issuer.CN : '',
                validTo: cert ? cert.valid_to : '',
              }
            } catch (e) { out.tls = { error: e.message } }
          }
          res.on('data', (c) => {
            if (done) return
            const remain = limit - total
            if (remain > 0) { const take = c.length > remain ? c.slice(0, remain) : c; chunks.push(take); total += take.length }
            if (total >= limit) { try { res.destroy() } catch { /* ignore */ } out.body = Buffer.concat(chunks).toString('utf8'); finish(out) }
          })
          res.on('end', () => { out.body = Buffer.concat(chunks).toString('utf8'); finish(out) })
          res.on('error', (err) => { out.error = (err.code ? err.code + ': ' : '') + err.message; finish(out) })
        })
      } catch (e) { finish({ error: e.message, elapsedMs: Date.now() - start }); return }
      req.on('timeout', () => { try { req.destroy(new Error('Request timed out')) } catch { /* ignore */ } })
      req.on('error', (err) => finish({ error: (err.code ? err.code + ': ' : '') + err.message, elapsedMs: Date.now() - start }))
      req.end()
    })
  }
  async function diagnosePayload(payload) {
    const checks = []
    const push = (status, label, detail) => checks.push({ status, label, detail: String(detail == null ? '' : detail) })
    const p = payload || {}
    const url = String(p.url || '').trim()
    push('INFO', 'Channel', String(p.channelName || 'Channel') + (p.category ? ' · ' + p.category : '') + (p.vod ? ' · VOD' : '') + (p.source ? ' · ' + p.source : ''))
    if (!/^https?:\/\//i.test(url)) {
      push('FAIL', 'Stream', 'No direct HTTP stream URL resolved for this channel/source. Check StreamBox source health or try a Free TV playlist link.')
      return { checks }
    }
    let u
    try { u = new URL(url) } catch { push('FAIL', 'Stream', 'Invalid stream URL'); return { checks } }
    push('INFO', 'Stream', 'Type: ' + (p.dash || /\.mpd(\?|$)/i.test(url) ? 'DASH' : (url.split('?')[0].toLowerCase().endsWith('.m3u8') ? 'HLS' : 'Progressive/Other')) + ' · headers=' + Object.keys(p.headers || {}).length + ' · ' + u.protocol + '//' + u.host + u.pathname)
    const keyCount = Array.isArray(p.clearKeys) ? p.clearKeys.length : (Number(p.clearKeys) || 0)
    const drmDone = { v: false }
    if (keyCount > 0) { push('OK', 'DRM / keys', 'ClearKey keys embedded: ' + keyCount + ' key(s). Playback can decrypt; recording/download of DRM-protected streams is blocked.'); drmDone.v = true }
    else if (p.licenseUrl) { let lh = '?'; try { lh = new URL(p.licenseUrl).host } catch { /* ignore */ } push('WARN', 'DRM / keys', 'ClearKey license fetch required from ' + lh + '. A successful token/ClearKey exchange is needed to play.'); drmDone.v = true }
    else if (p.dash || /\.mpd(\?|$)/i.test(url)) { push('FAIL', 'DRM / keys', 'DASH stream without ClearKey keys or license URL — cannot decrypt.'); drmDone.v = true }
    // DNS
    try {
      const t = Date.now()
      const addrs = await dns.promises.lookup(u.hostname, { all: true })
      push(addrs.length ? 'OK' : 'FAIL', 'DNS', u.hostname + ' · ' + addrs.map((a) => a.address).join(', ') + ' (' + (Date.now() - t) + ' ms)')
    } catch (e) { push('FAIL', 'DNS', 'Lookup failed: ' + (e.code || e.message)) }
    // HTTP/TLS with redirects
    let current = url
    let body = ''
    let hls = false
    for (let hop = 0; hop < 6; hop++) {
      const guess = current.split('?')[0].toLowerCase().endsWith('.m3u8')
      const r = await probeHttpHop(current, p.headers || {}, guess)
      if (r.error) { push('FAIL', 'HTTP', 'Connection failed: ' + r.error); return { checks } }
      if (r.tls) {
        if (r.tls.error) push('WARN', 'TLS', 'TLS connected but certificate info unavailable: ' + r.tls.error)
        else push('OK', 'TLS', (r.tls.protocol || 'TLS') + ' · cipher ' + (r.tls.cipher || '?') + ' · cert ' + (r.tls.subject || '?') + ' · issuer ' + (r.tls.issuer || '?') + (r.tls.validTo ? ' · expires ' + r.tls.validTo : ''))
      } else {
        push('OK', 'TLS', 'Plain HTTP (no TLS) · connected in ' + r.elapsedMs + ' ms')
      }
      const ct = String(r.headers['content-type'] || '')
      hls = guess || /mpegurl|m3u8/i.test(ct)
      body = r.body || ''
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.location
        if (!loc) { push('FAIL', 'HTTP', 'HTTP ' + r.status + ' redirect with no Location header'); return { checks } }
        let next
        try { next = new URL(loc, current) } catch { push('FAIL', 'HTTP', 'Bad redirect Location'); return { checks } }
        push('INFO', 'HTTP redirect', 'HTTP ' + r.status + ' · ' + next.host + next.pathname)
        current = next.toString()
        continue
      }
      const ok = r.status >= 200 && r.status < 300
      let hint = ''
      if (r.status === 401 || r.status === 403) hint = ' · request rejected (token, cookie, Referer or geo/DRM restriction)'
      else if (r.status === 404) hint = ' · stream URL not found / expired'
      else if (r.status === 458) hint = ' · JioTV session/token rejected'
      else if (r.status >= 500) hint = ' · source server error'
      const parts = ['Status ' + r.status + (r.message ? ' ' + r.message : ''), 'Content-Type: ' + (ct || 'unknown')]
      if (r.headers['content-length']) parts.push('length=' + r.headers['content-length'])
      if (r.headers['accept-ranges']) parts.push('ranges=' + r.headers['accept-ranges'])
      if (r.headers['location'] && !ok) parts.push('Location: ' + r.headers['location'])
      push(ok ? 'OK' : 'FAIL', 'HTTP', parts.join(' · ') + ' · ' + r.elapsedMs + ' ms' + hint)
      break
    }
    if (hls && body) {
      let segments = 0, variants = 0, keysFound = 0, maps = 0, endlist = false, keyMethod = ''
      for (const raw of body.split(/\r?\n/)) {
        const l = raw.trim()
        if (l.startsWith('#EXT-X-STREAM-INF')) variants++
        else if (l.startsWith('#EXT-X-KEY')) {
          keysFound++
          const mi = l.indexOf('METHOD=')
          if (mi >= 0) { const e = l.indexOf(',', mi); keyMethod = (e > 0 ? l.substring(mi + 7, e) : l.substring(mi + 7)).trim() }
        } else if (l.startsWith('#EXT-X-MAP')) maps++
        else if (l.startsWith('#EXT-X-ENDLIST')) endlist = true
        else if (l && !l.startsWith('#')) segments++
      }
      push('OK', 'HLS playlist', (variants > 0 ? 'Master playlist with ' + variants + ' variant(s)' : 'Media playlist with ' + segments + ' segment(s)') + (endlist ? ' · VOD/ENDLIST' : ' · live/sliding window') + (maps > 0 ? ' · fMP4 map' : ''))
      if (!drmDone.v) {
        if (keysFound > 0 && keyMethod && !/^NONE$/i.test(keyMethod)) push('WARN', 'DRM / keys', 'Playlist uses #EXT-X-KEY METHOD=' + keyMethod + ' · encrypted HLS; recording/download blocked and playback may need a key server.')
        else push('OK', 'DRM / keys', 'Clear HLS playlist (no EXT-X-KEY / license) · free stream; DVR/download should work.')
      }
    }
    return { checks }
  }

  function fetchDownloadBuffer(urlStr, headers, job, maxBytes) {
    return new Promise((resolve, reject) => {
      const fail = (e) => reject(e instanceof Error ? e : new Error(String(e)))
      if (job && job.cancelled) { fail(new Error('cancelled')); return }
      let u
      try { u = new URL(urlStr) } catch { fail(new Error('Invalid URL')); return }
      const lib = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null
      if (!lib) { fail(new Error('Unsupported URL ' + u.protocol)); return }
      const h = Object.assign({}, headers || {})
      if (!/^https?:\/\//i.test(String(headers && headers.__url || '')) && !Object.keys(h).some((k) => /^user-agent$/i.test(k))) h['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) LuciferAstraX/2.0'
      const req = lib.get(u, { headers: h, timeout: 25000 }, (res) => {
        if (job && job.cancelled) { res.resume(); fail(new Error('cancelled')); return }
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          let next
          try { next = new URL(res.headers.location, u).toString() } catch { fail(new Error('Bad redirect')); return }
          fetchDownloadBuffer(next, headers, job, maxBytes).then(resolve, reject)
          return
        }
        if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); fail(new Error('HTTP ' + res.statusCode)); return }
        const chunks = []; let total = 0
        res.on('data', (c) => {
          total += c.length
          if (total > maxBytes) { try { req.destroy() } catch { /* ignore */ } fail(new Error('Response too large')); return }
          chunks.push(c)
        })
        res.on('end', () => resolve(Buffer.concat(chunks)))
        res.on('error', (e) => fail(new Error(job && job.cancelled ? 'cancelled' : e.message)))
      })
      if (job) job.req = req
      req.on('timeout', () => { try { req.destroy(new Error('timeout')) } catch { /* ignore */ } })
      req.on('error', (e) => fail(new Error(job && job.cancelled ? 'cancelled' : (e.code || e.message))))
    })
  }
  function downloadDirectToFile(urlStr, partPath, headers, job, onProgress) {
    return new Promise((resolve, reject) => {
      if (job.cancelled) { reject(new Error('cancelled')); return }
      let u
      try { u = new URL(urlStr) } catch { reject(new Error('Invalid URL')); return }
      const lib = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null
      if (!lib) { reject(new Error('Unsupported URL')); return }
      const h = Object.assign({}, headers || {})
      const req = lib.get(u, { headers: h, timeout: 30000 }, (res) => {
        if (job.cancelled) { res.resume(); reject(new Error('cancelled')); return }
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          let next
          try { next = new URL(res.headers.location, u).toString() } catch { reject(new Error('Bad redirect')); return }
          downloadDirectToFile(next, partPath, headers, job, onProgress).then(resolve, reject)
          return
        }
        if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return }
        const total = Number(res.headers['content-length']) || 0
        let received = 0
        const ws = fs.createWriteStream(partPath)
        job.ws = ws
        res.on('data', (c) => { received += c.length; onProgress(received, total) })
        res.on('error', (e) => reject(new Error(job.cancelled ? 'cancelled' : e.message)))
        ws.on('error', (e) => reject(e))
        ws.on('finish', () => resolve({ bytes: received, total }))
        res.pipe(ws)
      })
      job.req = req
      req.on('timeout', () => { try { req.destroy(new Error('timeout')) } catch { /* ignore */ } })
      req.on('error', (e) => reject(new Error(job.cancelled ? 'cancelled' : (e.code || e.message))))
    })
  }
  function parseMediaPlaylist(text, baseUrl) {
    const out = { segments: [], maps: [], encrypted: false, encryption: '', endList: false }
    for (const raw of String(text || '').split(/\r?\n/)) {
      const l = raw.trim()
      if (!l) continue
      if (l.startsWith('#EXT-X-KEY:')) {
        const mi = l.indexOf('METHOD=')
        if (mi >= 0) { const e = l.indexOf(',', mi); const m = (e > 0 ? l.substring(mi + 7, e) : l.substring(mi + 7)).trim(); if (m && !/^NONE$/i.test(m)) { out.encrypted = true; out.encryption = m } }
      } else if (l.startsWith('#EXT-X-MAP:')) {
        const i = l.indexOf('URI="'); if (i >= 0) { const start = i + 5, end = l.indexOf('"', start); if (end > start) { try { out.maps.push(new URL(l.substring(start, end), baseUrl).toString()) } catch { /* ignore */ } } }
      } else if (l.startsWith('#EXT-X-ENDLIST')) out.endList = true
      else if (!l.startsWith('#')) { try { out.segments.push(new URL(l, baseUrl).toString()) } catch { /* ignore */ } }
    }
    return out
  }
  function pickHlsVariant(text, baseUrl) {
    const lines = String(text || '').split(/\r?\n/)
    let best = null, bestBw = -1
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim()
      if (!l.startsWith('#EXT-X-STREAM-INF')) continue
      let bw = 0
      const m = /BANDWIDTH=(\d+)/.exec(l); if (m) bw = Number(m[1]) || 0
      for (let j = i + 1; j < lines.length; j++) {
        const u = lines[j].trim(); if (!u || u.startsWith('#')) continue
        try { const abs = new URL(u, baseUrl).toString(); if (bw >= bestBw) { bestBw = bw; best = abs } } catch { /* ignore */ }
        break
      }
    }
    return best
  }
  function sniffHlsUrl(urlStr, headers, job) {
    return new Promise((resolve) => {
      let done = false
      const finish = (v) => { if (done) return; done = true; resolve(!!v) }
      if (job && job.cancelled) { finish(false); return }
      let u
      try { u = new URL(urlStr) } catch { finish(false); return }
      const lib = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null
      if (!lib) { finish(false); return }
      const h = Object.assign({}, headers || {})
      if (!Object.keys(h).some((k) => /^user-agent$/i.test(k))) h['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) LuciferAstraX/2.0'
      if (!Object.keys(h).some((k) => /^range$/i.test(k))) h['Range'] = 'bytes=0-2047'
      let req
      try {
        req = lib.get(u, { headers: h, timeout: 12000 }, (res) => {
          if (job && job.cancelled) { res.resume(); finish(false); return }
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume()
            let next
            try { next = new URL(res.headers.location, u).toString() } catch { finish(false); return }
            sniffHlsUrl(next, headers, job).then(finish, () => finish(false))
            return
          }
          if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); finish(false); return }
          const ct = String(res.headers['content-type'] || '').toLowerCase()
          if (/mpegurl|m3u8/.test(ct)) { res.resume(); finish(true); return }
          let sample = ''
          const check = () => {
            if (done) return true
            const t = sample.trimStart()
            if (t.length < 7 && t.indexOf('\n') < 0) return false
            const ok = /^#EXTM3U/i.test(t)
            try { req.destroy() } catch { /* ignore */ }
            try { res.destroy() } catch { /* ignore */ }
            finish(ok)
            return true
          }
          res.on('data', (c) => {
            if (sample.length < 64) {
              sample += c.toString('utf8', 0, Math.min(c.length, 64 - sample.length))
              check()
            }
          })
          res.on('end', () => { if (!done) finish(/^#EXTM3U/i.test(sample.trimStart())) })
          res.on('error', () => finish(false))
        })
        req.on('error', () => finish(false))
        req.on('timeout', () => { try { req.destroy() } catch { /* ignore */ } finish(false) })
        if (job) job.req = req
      } catch { finish(false) }
    })
  }
  function startDownloadJob(owner, payload) {
    const url = String((payload && payload.url) || '').trim()
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Stream URL is not downloadable' }
    const keys = Array.isArray(payload.clearKeys) ? payload.clearKeys.length : 0
    if ((payload && payload.dash) || /\.mpd(\?|$)/i.test(url) || keys > 0 || (payload && payload.licenseUrl)) return { ok: false, error: 'DRM / ClearKey / DASH / license-protected streams cannot be downloaded' }
    const id = 'dl' + Date.now().toString(36) + (++downloadSeq)
    const name = safeFileName(payload.name || 'video')
    const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14)
    const cleanPath = url.split('?')[0].toLowerCase()
    const now = Date.now()
    const job = {
      id, owner, title: String(payload.name || name).slice(0, 90), payload, headers: requestHeadersFor(payload),
      cancelled: false, req: null, ws: null, baseName: name + '_' + stamp,
      isHls: /\.(m3u8|m3u)$/.test(cleanPath), dir: downloadDirectory(),
      lastEvent: 0, path: '', startedAt: now, phase: 'preparing', received: 0, total: 0,
      unit: 'bytes', bytes: 0, rate: 0, lastRateAt: now, lastRateBytes: 0,
    }
    activeDownloads.set(id, job)
    runDownloadJob(job).catch((e) => {
      try { if (job.ws) job.ws.destroy() } catch { /* ignore */ }
      try { if (job.partPath) fs.unlinkSync(job.partPath) } catch { /* ignore */ }
      const msg = String((e && e.message) || e)
      finishDownloadJob(job, job.cancelled ? 'cancelled' : 'error', { error: job.cancelled ? '' : msg, message: job.cancelled ? 'Download cancelled' : msg })
    })
    return { ok: true, id, name: job.baseName, title: job.title }
  }
  async function runDownloadJob(job) {
    const progress = (received, total, unit, bytes) => {
      const now = Date.now()
      const totalN = Number(total) || 0
      if (now - job.lastEvent < 300 && received < totalN) return
      job.lastEvent = now
      job.received = received; job.total = totalN; job.unit = unit || 'bytes'
      if (typeof bytes === 'number') job.bytes = bytes
      else if (job.unit === 'bytes') job.bytes = received
      const dt = now - (job.lastRateAt || job.startedAt)
      const db = Math.max(0, (job.bytes || 0) - (job.lastRateBytes || 0))
      if (dt >= 200 && db > 0) {
        const inst = db * 1000 / dt
        job.rate = job.rate > 0 ? job.rate * 0.55 + inst * 0.45 : inst
        job.lastRateAt = now; job.lastRateBytes = job.bytes || 0
      }
      sendDownloadEvent(job.owner, Object.assign({}, downloadSnapshotOf(job), { status: 'progress' }))
    }
    if (!job.isHls) {
      try { if (await sniffHlsUrl(job.payload.url, job.headers, job)) job.isHls = true } catch { /* ignore */ }
    }
    if (job.cancelled) throw new Error('cancelled')
    if (!job.isHls) {
      const clean = job.payload.url.split('?')[0].toLowerCase()
      const dot = clean.lastIndexOf('.')
      let ext = '.mp4'
      if (dot > clean.lastIndexOf('/')) { const e = clean.substring(dot); if (/^\.(mp4|m4v|webm|mkv|mov|ts)$/.test(e)) ext = e }
      job.path = path.join(job.dir, job.baseName + ext)
      job.partPath = job.path + '.part'
      job.phase = 'downloading'
      sendDownloadEvent(job.owner, Object.assign({}, downloadSnapshotOf(job), { status: 'progress' }))
      await downloadDirectToFile(job.payload.url, job.partPath, job.headers, job, progress)
    } else {
      let playlistUrl = job.payload.url
      let text = (await fetchDownloadBuffer(playlistUrl, job.headers, job, 1024 * 1024)).toString('utf8')
      if (/#EXT-X-STREAM-INF/.test(text)) {
        const variant = pickHlsVariant(text, playlistUrl)
        if (!variant) throw new Error('HLS master playlist has no variant')
        playlistUrl = variant
        text = (await fetchDownloadBuffer(playlistUrl, job.headers, job, 1024 * 1024)).toString('utf8')
      }
      const pl = parseMediaPlaylist(text, playlistUrl)
      if (pl.encrypted) throw new Error('Encrypted HLS (' + pl.encryption + ') cannot be downloaded')
      if (!pl.segments.length) throw new Error('HLS playlist has no segments')
      const firstSeg = pl.segments[0].split('?')[0].toLowerCase()
      const fmp4 = pl.maps.length > 0 || /\.(m4s|mp4)$/.test(firstSeg)
      job.path = path.join(job.dir, job.baseName + (fmp4 ? '.mp4' : '.ts'))
      job.partPath = job.path + '.part'
      job.phase = 'segments'; job.unit = 'segments'; job.total = pl.segments.length; job.received = 0
      const ws = fs.createWriteStream(job.partPath)
      job.ws = ws
      let wsErr = null
      ws.on('error', (e) => { wsErr = e })
      const write = (buf) => new Promise((resolve, reject) => {
        if (wsErr) { reject(wsErr); return }
        ws.write(buf, (err) => { if (err) reject(err); else if (wsErr) reject(wsErr); else resolve() })
      })
      if (fmp4 && pl.maps.length) {
        const init = await fetchDownloadBuffer(pl.maps[0], job.headers, job, 64 * 1024 * 1024)
        await write(init); job.bytes = (job.bytes || 0) + init.length
      }
      for (let i = 0; i < pl.segments.length; i++) {
        if (job.cancelled) throw new Error('cancelled')
        const seg = await fetchDownloadBuffer(pl.segments[i], job.headers, job, 512 * 1024 * 1024)
        await write(seg)
        job.bytes = (job.bytes || 0) + seg.length
        progress(i + 1, pl.segments.length, 'segments', job.bytes)
      }
      await new Promise((resolve, reject) => {
        if (wsErr) { reject(wsErr); return }
        ws.once('error', reject)
        ws.end(() => { if (wsErr) reject(wsErr); else resolve() })
      })
    }
    if (job.cancelled) throw new Error('cancelled')
    if (!fs.existsSync(job.partPath) || fs.statSync(job.partPath).size <= 0) throw new Error('No data was downloaded')
    try { if (fs.existsSync(job.path)) fs.unlinkSync(job.path) } catch { /* ignore */ }
    fs.renameSync(job.partPath, job.path)
    const size = fs.statSync(job.path).size
    if (job.unit === 'bytes') { job.received = size; job.total = Math.max(size, job.total || 0) }
    finishDownloadJob(job, 'done', { size, path: job.path, filename: path.basename(job.path) })
  }

  app.whenReady().then(async () => {
    try { await sources.startPlaybackProxy() } catch (e) { console.error('[playback-proxy] failed to start:', e && e.message) }
    protocol.handle(APP_SCHEME, serve)
    // Synchronous helper-service descriptor used by the renderer's
    // PalmServiceBridge compatibility shim (desktop-overlay.js).
    ipcMain.on('lucifer:proxy-info', (event) => {
      event.returnValue = sources.playbackProxyInfo() || { returnValue: false }
    })
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    // Provider cookies for the configured StreamBox DASH feeds. Chromium blocks
    // renderer-set Cookie headers, so the main process attaches them only for
    // hosts that actually appeared in a configured source feed.
    session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
      const cookie = sources.cookieFor(details.url)
      if (cookie) {
        details.requestHeaders.Cookie = cookie
      }
      callback({ requestHeaders: details.requestHeaders })
    })
    ipcMain.handle('lucifer:sources', (_e, force) => sources.getSources(force === true))
    ipcMain.handle('lucifer:fetch-bytes', (_e, payload) => sources.fetchBytes(payload))
    ipcMain.handle('lucifer:proxy-fetch', (_e, payload) => sources.proxyFetch(payload))
    ipcMain.handle('lucifer:version', () => app.getVersion())
    // Sync bridge so the preload can expose Safe Mode before overlay scripts boot.
    ipcMain.on('lucifer:safe-mode', (event) => {
      try {
        event.returnValue = {
          active: safeModeActive,
          failures: Number(startupGuard.failures) || 0,
          starts: Number(startupGuard.starts) || 0,
          lastCrash: startupGuard.lastCrash || null,
          lastHealthyAt: Number(startupGuard.lastHealthyAt) || 0,
          lastSafeModeAt: Number(startupGuard.lastSafeModeAt) || 0,
          version: app.getVersion(),
        }
      } catch { event.returnValue = { active: false, failures: 0, version: app.getVersion() } }
    })
    ipcMain.on('lucifer:safe-healthy', () => {
      try {
        // Renderer booted far enough to run UI: clear the crash streak for the
        // next launch. Current launch stays in Safe Mode if it started there.
        const changed = startupGuard.pending || startupGuard.failures || startupGuard.safeMode
        startupGuard.pending = false
        startupGuard.failures = 0
        startupGuard.safeMode = false
        startupGuard.lastHealthyAt = Date.now()
        if (changed) saveStartupGuard()
      } catch { /* ignore */ }
    })
    ipcMain.handle('lucifer:safe-mode-exit', () => {
      try {
        safeModeActive = false
        startupGuard.pending = false
        startupGuard.failures = 0
        startupGuard.safeMode = false
        saveStartupGuard()
        return { ok: true }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:diagnostics-meta', () => ({
      version: app.getVersion(), platform: process.platform, arch: process.arch, electron: process.versions.electron || '', node: process.versions.node || '',
      safeMode: { active: safeModeActive, failures: Number(startupGuard.failures) || 0, starts: Number(startupGuard.starts) || 0, lastCrash: startupGuard.lastCrash || null, lastHealthyAt: Number(startupGuard.lastHealthyAt) || 0 },
      userData: app.getPath('userData'),
    }))
    ipcMain.handle('lucifer:update-channel-get', () => updater.getChannel())
    ipcMain.handle('lucifer:update-channel-set', (_e, channel) => updater.setChannel(channel))
    ipcMain.handle('lucifer:diagnose', async (_e, payload) => {
      try { return await diagnosePayload(payload || {}) } catch (e) { return { checks: [{ status: 'FAIL', label: 'Diagnostics', detail: String((e && e.message) || e) }] } }
    })
    ipcMain.handle('lucifer:download-start', (event, payload) => {
      try { return startDownloadJob(event.sender, payload || {}) } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.on('lucifer:download-cancel', (event, id) => {
      try {
        const job = activeDownloads.get(String(id || ''))
        if (!job || job.owner !== event.sender) return
        job.cancelled = true
        try { if (job.req) job.req.destroy() } catch { /* ignore */ }
        try { if (job.ws) job.ws.destroy() } catch { /* ignore */ }
        sendDownloadEvent(job.owner, Object.assign({}, downloadSnapshotOf(job), { status: 'cancelling', message: 'Cancelling\u2026' }))
      } catch { /* ignore */ }
    })
    ipcMain.handle('lucifer:download-list', () => {
      try {
        const active = []
        for (const job of activeDownloads.values()) active.push(downloadSnapshotOf(job))
        active.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))
        const history = downloadHistory.slice(0, 30).map((x) => Object.assign({}, x, { exists: !!(x.path && fs.existsSync(x.path)) }))
        return { ok: true, dir: downloadDirectory(), dirInfo: downloadDirectoryInfo(), active, history }
      } catch (e) { return { ok: false, error: String((e && e.message) || e), active: [], history: [] } }
    })
    ipcMain.handle('lucifer:download-remove', (_e, id) => {
      downloadHistory = downloadHistory.filter((x) => x.id !== String(id || ''))
      saveDownloadHistory()
      return { ok: true }
    })
    ipcMain.handle('lucifer:download-clear-history', () => {
      downloadHistory = []
      saveDownloadHistory()
      return { ok: true }
    })
    ipcMain.handle('lucifer:download-open', async (_e, id) => {
      try {
        const item = downloadHistory.find((x) => x.id === String(id || ''))
        if (!item) return { ok: false, error: 'Download not found' }
        if (item.status !== 'done') return { ok: false, error: 'Download did not finish' }
        if (!item.path || !fs.existsSync(item.path)) return { ok: false, error: 'File no longer exists' }
        const err = await shell.openPath(item.path)
        return { ok: !err, error: err || '' }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:download-reveal', (_e, id) => {
      try {
        const item = downloadHistory.find((x) => x.id === String(id || ''))
        if (item && item.path && fs.existsSync(item.path)) { shell.showItemInFolder(item.path); return { ok: true } }
        return { ok: false, error: 'File no longer exists' }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:open-downloads', async () => {
      try { const dir = downloadDirectory(); const err = await shell.openPath(dir); return { ok: !err, path: dir, error: err || '' } } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:download-dir-get', () => downloadDirectoryInfo())
    ipcMain.handle('lucifer:download-dir-choose', async (event) => {
      try {
        const parent = BrowserWindow.fromWebContents(event.sender) || win
        const opts = {
          title: 'Choose download folder',
          defaultPath: downloadDirectory(),
          buttonLabel: 'Use this folder',
          properties: ['openDirectory', 'createDirectory'],
        }
        const res = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
        if (!res || res.canceled || !res.filePaths || !res.filePaths[0]) return { ok: false, canceled: true, ...downloadDirectoryInfo() }
        const chosen = path.resolve(res.filePaths[0])
        try { fs.mkdirSync(chosen, { recursive: true }); fs.accessSync(chosen, fs.constants.W_OK) } catch (e) {
          return { ok: false, canceled: false, error: 'Folder is not writable: ' + String((e && e.message) || e), ...downloadDirectoryInfo() }
        }
        desktopSettings.downloadDir = chosen
        saveDesktopSettings()
        return { ok: true, changed: true, ...downloadDirectoryInfo() }
      } catch (e) { return { ok: false, error: String((e && e.message) || e), ...downloadDirectoryInfo() } }
    })
    ipcMain.handle('lucifer:download-dir-reset', () => {
      desktopSettings.downloadDir = ''
      saveDesktopSettings()
      return { ok: true, changed: true, ...downloadDirectoryInfo() }
    })
    ipcMain.handle('lucifer:toggle-fullscreen', (event) => { const w = windowFor(event); if (w) w.setFullScreen(!w.isFullScreen()); return w ? w.isFullScreen() : false })
    ipcMain.handle('lucifer:is-fullscreen', (event) => { const w = windowFor(event); return !!(w && w.isFullScreen()) })
    // Multi-window, always-on-top mini player, system-tray recording.
    ipcMain.handle('lucifer:new-window', () => {
      try { const w = createWindow(); return { ok: true, count: allWindows.size, id: w && w.id } } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:mini-enter', (event) => miniEnterFor(event))
    ipcMain.handle('lucifer:mini-exit', (event) => miniExitFor(event))
    ipcMain.handle('lucifer:mini-state', (event) => { const w = windowFor(event); return { active: !!(w && w.__miniState && w.__miniState.active), bounds: w ? w.getBounds() : null } })
    ipcMain.handle('lucifer:record-start', (event, payload) => {
      try {
        const w = windowFor(event)
        if (!w) return { ok: false, error: 'no window' }
        if (recording) finishRecording()
        const rawName = String((payload && payload.name) || 'Channel').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'Channel'
        const now = new Date()
        const pad = (n) => String(n).padStart(2, '0')
        const stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds())
        const filePath = path.join(recordingsDirectory(), 'LuciferAstraX_' + rawName + '_' + stamp + '.webm')
        const stream = fs.createWriteStream(filePath, { flags: 'w' })
        stream.on('error', (err) => { console.error('[record] stream:', err.message) })
        recording = { owner: event.sender, filePath, stream, startedAt: Date.now(), name: rawName }
        createRecordTray(event.sender, (payload && payload.name) || rawName, filePath)
        return { ok: true, path: filePath }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.on('lucifer:record-chunk', (event, chunk) => {
      try {
        if (!recording || recording.owner !== event.sender) return
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : chunk)
        if (buf.length) recording.stream.write(buf)
      } catch { /* ignore */ }
    })
    ipcMain.handle('lucifer:record-stop', (event) => {
      try {
        if (!recording || (event && recording.owner !== event.sender)) return { ok: false, error: 'not recording' }
        const p = finishRecording()
        return { ok: true, path: p }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:open-videos', async () => {
      try { const dir = recordingsDirectory(); const err = await shell.openPath(dir); return { ok: !err, path: dir, error: err || '' } } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    // Clipboard shortcuts for the desktop text fields when the TV focus (not
    // the text caret) currently owns the keyboard.
    ipcMain.handle('lucifer:edit-paste', (event) => { const w = windowFor(event); if (w) w.webContents.paste(); return true })
    ipcMain.handle('lucifer:edit-copy', (event) => { const w = windowFor(event); if (w) w.webContents.copy(); return true })
    ipcMain.handle('lucifer:copy-text', (event, text) => { try { clipboard.writeText(String(text || '')); return true } catch (err) { return false } })
    ipcMain.handle('lucifer:edit-cut', (event) => { const w = windowFor(event); if (w) w.webContents.cut(); return true })
    ipcMain.handle('lucifer:edit-select-all', (event) => { const w = windowFor(event); if (w) w.webContents.selectAll(); return true })
    // Auto-update: manifest check, Later/Update UI in the overlay, download + silent install.
    ipcMain.handle('lucifer:check-updates', () => updater.check({ manual: true }))
    ipcMain.handle('lucifer:download-update', () => updater.startDownload())
    ipcMain.handle('lucifer:install-update', (_e, options) => updater.installUpdate(options || {}))
    ipcMain.handle('lucifer:update-state', () => updater.getState())
    ipcMain.on('lucifer:update-activity', (_e, playing) => { try { updater.setWatching(!!playing) } catch { /* ignore */ } })
    ipcMain.on('lucifer:update-later', () => updater.dismiss())

    // Open the current stream in a native external player (mpv / VLC) without a shell.
    ipcMain.handle('lucifer:open-external-player', async (_event, payload) => {
      try {
        const p = payload && typeof payload === 'object' ? payload : {}
        const url = String(p.url || '').trim()
        if (!/^https?:\/\//i.test(url) || url.length > 4096) return { ok: false, error: 'This stream URL cannot be opened externally.' }
        let headers = {}
        if (p.headers && typeof p.headers === 'object') {
          for (const k of Object.keys(p.headers).slice(0, 24)) {
            const key = String(k || '').trim()
            const val = String(p.headers[k] == null ? '' : p.headers[k]).replace(/[\r\n]/g, ' ').trim()
            if (/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/.test(key) && val.length <= 2048) headers[key] = val
          }
        }
        const ua = headers['User-Agent'] || ''
        const ref = headers['Referer'] || headers['Referrer'] || ''
        const extraHeaders = Object.keys(headers).filter((k) => !/^(user-agent|referer|referrer)$/i.test(k)).map((k) => k + ': ' + headers[k])
        const pf = process.env.ProgramFiles || 'C:\\Program Files'
        const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
        const local = process.env.LOCALAPPDATA || ''
        const candidates = [
          { id: 'mpv', names: ['mpv.exe', 'mpv'], paths: [path.join(pf, 'mpv', 'mpv.exe'), path.join(pf86, 'mpv', 'mpv.exe'), path.join(local, 'Programs', 'mpv', 'mpv.exe'), path.join(pf, 'mpv.net', 'mpvnet.exe')] },
          { id: 'vlc', names: ['vlc.exe', 'vlc'], paths: [path.join(pf, 'VideoLAN', 'VLC', 'vlc.exe'), path.join(pf86, 'VideoLAN', 'VLC', 'vlc.exe')] },
        ]
        let chosen = null
        for (const cand of candidates) {
          for (const f of cand.paths) { if (f && fs.existsSync(f)) { chosen = { id: cand.id, exe: f }; break } }
          if (chosen) break
          for (const n of cand.names) {
            try {
              const out = execFileSync('where.exe', [n], { encoding: 'utf8', timeout: 3000, windowsHide: true }).split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
              if (out[0] && fs.existsSync(out[0])) { chosen = { id: cand.id, exe: out[0] }; break }
            } catch { /* not installed */ }
          }
          if (chosen) break
        }
        if (!chosen) return { ok: false, error: 'No supported external player found. Install VLC or mpv.' }
        let args = []
        if (chosen.id === 'mpv') {
          args.push('--force-window=yes', '--keep-open=no')
          if (ua) args.push('--user-agent=' + ua)
          if (ref) args.push('--referrer=' + ref)
          for (const h of extraHeaders) args.push('--http-header-fields=' + h)
          args.push('--', url)
        } else {
          if (ua) args.push('--http-user-agent=' + ua)
          args.push(url)
        }
        const child = spawn(chosen.exe, args, { detached: true, stdio: 'ignore', windowsHide: false, shell: false })
        child.on('error', (e) => console.warn('[external] launch error:', e.message))
        child.unref()
        return { ok: true, player: chosen.id === 'mpv' ? 'mpv' : 'VLC', headersTransferred: chosen.id === 'mpv' ? extraHeaders.length + (ua ? 1 : 0) + (ref ? 1 : 0) : (ua ? 1 : 0) }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })

    // Watch Together / Party (LAN host using the existing remote server transport).
    const ensurePartyHost = async () => {
      const srv = ensureRemote()
      if (!srv.isRunning()) {
        await srv.start({ clients: loadRemoteClients() })
      }
      return srv
    }
    ipcMain.handle('lucifer:party-host', async (_event, req) => {
      try {
        const srv = await ensurePartyHost()
        if (!srv.isRunning()) return { ok: false, error: 'The LAN party service is not running. Enable Phone Remote & Sync or connect to Wi-Fi.' }
        if (typeof srv.partyHostCreate !== 'function') return { ok: false, error: 'Party hosting is not available in this build.' }
        return srv.partyHostCreate(req || {})
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:party-host-sync', (_event, payload) => {
      try { return remoteServer && typeof remoteServer.partyHostSync === 'function' ? remoteServer.partyHostSync(payload || {}) : { ok: false } } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:party-host-status', (_event, payload) => {
      try { return remoteServer && typeof remoteServer.partyHostStatus === 'function' ? remoteServer.partyHostStatus(payload || {}) : { ok: false } } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:party-host-stop', (_event, payload) => {
      try { return remoteServer && typeof remoteServer.partyHostStop === 'function' ? remoteServer.partyHostStop(payload || {}) : { ok: false } } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })

    // Phone Remote & Sync IPC.
    ipcMain.handle('lucifer:remote-start', async () => {
      try {
        const srv = ensureRemote()
        const startOpts = srv.isRunning() ? {} : { clients: loadRemoteClients() }
        return publicRemoteInfo(await srv.start(startOpts))
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:remote-stop', () => {
      try { return publicRemoteInfo(ensureRemote().stop()) } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:remote-info', () => {
      try { return publicRemoteInfo(ensureRemote().info(false)) } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:remote-forget-all', () => {
      try { return publicRemoteInfo(ensureRemote().forgetAll()) } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:remote-save-file', async (_e, payload) => {
      try {
        const json = String((payload && payload.json) || '')
        if (!json || json.length > 512 * 1024) return { ok: false, error: 'Invalid backup data' }
        const name = String((payload && payload.name) || 'lucifer-sync.json').replace(/[^A-Za-z0-9._-]/g, '_')
        const safeName = name.toLowerCase().endsWith('.json') ? name : name + '.json'
        const picked = await dialog.showSaveDialog(win, {
          title: 'Export Lucifer AstraX sync backup',
          defaultPath: path.join(app.getPath('documents'), safeName),
          filters: [{ name: 'Lucifer AstraX sync backup', extensions: ['json'] }],
        })
        if (picked.canceled || !picked.filePath) return { ok: false, canceled: true }
        fs.writeFileSync(picked.filePath, json, 'utf8')
        return { ok: true, path: picked.filePath }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })
    ipcMain.handle('lucifer:remote-open-file', async () => {
      try {
        const picked = await dialog.showOpenDialog(win, {
          title: 'Import Lucifer AstraX sync backup',
          properties: ['openFile'],
          filters: [{ name: 'Lucifer AstraX sync backup', extensions: ['json'] }],
        })
        if (picked.canceled || !picked.filePaths || !picked.filePaths[0]) return { ok: false, canceled: true }
        const stat = fs.statSync(picked.filePaths[0])
        if (stat.size > 512 * 1024) return { ok: false, error: 'Backup file is too large' }
        return { ok: true, json: fs.readFileSync(picked.filePaths[0], 'utf8') }
      } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
    })

    void sources.getSources(true).catch(() => {})
    createWindow()
    app.on('will-quit', () => { try { updater.installOnQuitIfReady() } catch (e) {} try { if (remoteServer) remoteServer.stop() } catch (e) {} try { if (recording) finishRecording() } catch (e) {} })
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
  })

  app.on('window-all-closed', () => app.quit())
}
