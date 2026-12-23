'use strict'

const { app, BrowserWindow, protocol, session, ipcMain, shell, dialog } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const sources = require('./sources.cjs')
const updater = require('./updater.cjs')
const remoteLib = require('./remote-server.cjs')

const APP_ID = 'com.vistaar.desktop'
const WEB_ROOT = path.join(__dirname, 'web')
const ICON = path.join(__dirname, 'assets', 'icon.png')
const DEVTOOLS = process.env.VISTAAR_DEVTOOLS === '1'

protocol.registerSchemesAsPrivileged([{
  scheme: 'vistaar',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}])

app.setAppUserModelId(APP_ID)
app.setName('Lucifer AstraX')
// Keep the existing user-data directory for upgrades, but use the new name for
// a clean install. This preserves appearance, favourites and source cache.
const legacyUserData = path.join(app.getPath('appData'), 'Vistaar Desktop')
const oldLuciferUserData = path.join(app.getPath('appData'), 'LUCIFER OPEN SOURCE IPTV')
const astraUserData = path.join(app.getPath('appData'), 'Lucifer AstraX')
app.setPath('userData', fs.existsSync(oldLuciferUserData) ? oldLuciferUserData : fs.existsSync(legacyUserData) ? legacyUserData : astraUserData)
// Test / portable override (keeps automated tests away from real user data).
if (process.env.LUCIFER_USER_DATA) app.setPath('userData', process.env.LUCIFER_USER_DATA)
if (process.env.ASTRAX_USER_DATA) app.setPath('userData', process.env.ASTRAX_USER_DATA)

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  let win = null
  updater.init({ getWindow: () => win })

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
    "default-src 'self' vistaar:",
    "script-src 'self' vistaar:",
    "style-src 'self' 'unsafe-inline' vistaar:",
    "img-src 'self' data: blob: https: vistaar:",
    "media-src 'self' data: blob: https: vistaar: http://127.0.0.1:*",
    "connect-src 'self' https: wss: vistaar: http://127.0.0.1:*",
    "font-src 'self' data: vistaar:",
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
    win = new BrowserWindow({
      title: 'Lucifer AstraX',
      width: 1600, height: 900,
      minWidth: 1280, minHeight: 720,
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

    win.once('ready-to-show', () => win.show())
    win.on('page-title-updated', (event) => { event.preventDefault(); win.setTitle('Lucifer AstraX') })
    win.on('closed', () => { win = null })
    const sendFullscreen = () => {
      if (win && !win.isDestroyed()) win.webContents.send('vistaar:fullscreen-changed', win.isFullScreen())
    }
    win.on('enter-full-screen', sendFullscreen)
    win.on('leave-full-screen', sendFullscreen)

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//i.test(url)) shell.openExternal(url).catch(() => {})
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (event, url) => {
      if (url.startsWith('vistaar://app/')) return
      event.preventDefault()
      if (/^https:\/\//i.test(url)) shell.openExternal(url).catch(() => {})
    })
    win.webContents.on('will-attach-webview', (event) => event.preventDefault())
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      if (input.key === 'F11') {
        event.preventDefault()
        win.setFullScreen(!win.isFullScreen())
        return
      }
      // Escape leaves fullscreen before the renderer can interpret it as Back.
      if (input.key === 'Escape' && win.isFullScreen()) {
        event.preventDefault()
        win.setFullScreen(false)
        return
      }
      // Keep Chromium's page shortcuts out of a TV-style app.
      if (input.key === 'F5' || input.key === 'F12' || (input.control && /^r$/i.test(input.key)) || (input.control && input.shift && /^i$/i.test(input.key))) {
        event.preventDefault()
      }
    })

    win.loadURL('vistaar://app/index.html').catch((e) => {
      console.error('[vistaar] failed to load app:', e.message)
    })
    win.webContents.once('did-finish-load', () => {
      try { updater.scheduleAutoCheck() } catch { /* updater is optional */ }
    })
  }

  app.whenReady().then(async () => {
    try { await sources.startPlaybackProxy() } catch (e) { console.error('[playback-proxy] failed to start:', e && e.message) }
    protocol.handle('vistaar', serve)
    // Synchronous helper-service descriptor used by the renderer's
    // PalmServiceBridge compatibility shim (desktop-overlay.js).
    ipcMain.on('vistaar:proxy-info', (event) => {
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
    ipcMain.handle('vistaar:sources', (_e, force) => sources.getSources(force === true))
    ipcMain.handle('vistaar:fetch-bytes', (_e, payload) => sources.fetchBytes(payload))
    ipcMain.handle('vistaar:proxy-fetch', (_e, payload) => sources.proxyFetch(payload))
    ipcMain.handle('vistaar:version', () => app.getVersion())
    ipcMain.handle('vistaar:toggle-fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); return win ? win.isFullScreen() : false })
    ipcMain.handle('vistaar:is-fullscreen', () => !!(win && win.isFullScreen()))
    // Clipboard shortcuts for the desktop text fields when the TV focus (not
    // the text caret) currently owns the keyboard.
    ipcMain.handle('vistaar:edit-paste', () => { if (win) win.webContents.paste(); return true })
    ipcMain.handle('vistaar:edit-copy', () => { if (win) win.webContents.copy(); return true })
    ipcMain.handle('vistaar:edit-cut', () => { if (win) win.webContents.cut(); return true })
    ipcMain.handle('vistaar:edit-select-all', () => { if (win) win.webContents.selectAll(); return true })
    // Auto-update: manifest check, Later/Update UI in the overlay, download + silent install.
    ipcMain.handle('vistaar:check-updates', () => updater.check({ manual: true }))
    ipcMain.handle('vistaar:download-update', () => updater.startDownload())
    ipcMain.on('vistaar:update-later', () => updater.dismiss())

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

    void sources.getSources(false).catch(() => {})
    createWindow()
    app.on('will-quit', () => { try { if (remoteServer) remoteServer.stop() } catch (e) {} })
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
  })

  app.on('window-all-closed', () => app.quit())
}
