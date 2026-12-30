'use strict'

/*
 * Desktop auto-updater for Lucifer AstraX.
 *
 * - Fetches the shared Lucifer AstraX update manifest (same latest.json used by the
 *   Android APK and TV apps).
 * - Compares the manifest's platforms.windows.version with app.getVersion().
 * - Sends the update offer to the renderer overlay, which shows the in-app
 *   Later / Update popup.
 * - Download + SHA-256 verification in the main process; then a detached
 *   helper runs the NSIS installer silently (/S) and relaunches the app.
 */
const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawn } = require('node:child_process')

const DEFAULT_MANIFEST = 'https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json'
const BETA_MANIFEST = 'https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/beta.json'
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000
const AUTO_POLL_MS = 2 * 60 * 1000
const MAX_BYTES = 350 * 1024 * 1024

let getWin = () => null
let checking = false
let downloading = false
let pendingInfo = null
let pendingReady = null
let pendingInstaller = ''
let installing = false
let installOnQuit = false
let updateWatching = false
let state = {}
let autoScheduled = false

function stateFile() { return path.join(app.getPath('userData'), 'update-state.json') }
function loadState() {
  try { state = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {} } catch { state = {} }
}
function saveState() {
  try { fs.writeFileSync(stateFile(), JSON.stringify(state)) } catch { /* private profile */ }
}
function testOverride() { return !!process.env.LUCIFER_UPDATE_URL }
function autoInstallEnabled() {
  return process.env.LUCIFER_AUTO_INSTALL === '1' || state.autoInstall === true
}
function setAutoInstall(enabled) {
  state.autoInstall = !!enabled
  saveState()
  return state.autoInstall
}

function manifestUrl() {
  const env = process.env.LUCIFER_UPDATE_URL
  if (env && /^https?:\/\//i.test(env.trim())) return env.trim()
  const stored = state.manifestUrl
  if (typeof stored === 'string' && /^https?:\/\//i.test(stored.trim())) return stored.trim()
  return state.channel === 'beta' ? BETA_MANIFEST : DEFAULT_MANIFEST
}

function getChannel() { return state.channel === 'beta' ? 'beta' : 'stable' }
function setChannel(channel) {
  const next = channel === 'beta' ? 'beta' : 'stable'
  state.channel = next
  saveState()
  return next
}

function send(channel, payload) {
  try {
    const win = getWin()
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  } catch { /* window closed */ }
}

function parts(v) {
  return String(v || '').trim().replace(/^[vV]/, '').split('.').map((x) => {
    const m = /^(\d+)/.exec(x)
    return m ? Number(m[1]) : 0
  })
}
function newer(remote, local) {
  const a = parts(remote), b = parts(local)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0
    if (x !== y) return x > y
  }
  return false
}

function publicInfo(info) {
  return {
    version: String(info.version || ''),
    notes: String(info.notes || ''),
    size: Number(info.size) || 0,
    sha256: String(info.sha256 || ''),
    file: String(info.file || ''),
    current: app.getVersion(),
  }
}

function cleanupOldUpdateTemp() {
  try {
    const dir = app.getPath('temp')
    const cutoff = Date.now() - 10 * 60 * 1000
    for (const name of fs.readdirSync(dir)) {
      if (!/^lucifer-(?:desktop-update-\d+\.exe|update-\d+\.cmd)$/i.test(name)) continue
      const file = path.join(dir, name)
      try {
        const st = fs.statSync(file)
        if (st.isFile() && st.mtimeMs < cutoff) fs.unlinkSync(file)
      } catch { /* still in use or already gone */ }
    }
  } catch { /* temp cleanup is best-effort */ }
}

function init(options = {}) {
  getWin = typeof options.getWindow === 'function' ? options.getWindow : () => null
  loadState()
  cleanupOldUpdateTemp()
}

function setWatching(playing) {
  updateWatching = !!playing
  return updateWatching
}

function scheduleAutoCheck() {
  if (autoScheduled) return
  autoScheduled = true
  const auto = autoInstallEnabled()
  const delay = Number(process.env.LUCIFER_UPDATE_CHECK_DELAY_MS)
  const wait = Number.isFinite(delay) && delay >= 0 ? delay : (auto ? 2500 : 6000)
  const timer = setTimeout(() => {
    const last = Number(state.lastCheck) || 0
    if (!auto && last && Date.now() - last < CHECK_INTERVAL_MS) return
    check({ manual: false }).catch(() => {})
  }, wait)
  if (timer.unref) timer.unref()
  const poll = setInterval(() => {
    if (pendingInfo && !autoInstallEnabled()) return
    check({ manual: false }).catch(() => {})
  }, auto ? AUTO_POLL_MS : 6 * 60 * 60 * 1000)
  if (poll.unref) poll.unref()
}

async function check({ manual = false } = {}) {
  if (checking) return { status: 'checking' }
  const auto = autoInstallEnabled()
  const last = Number(state.lastCheck) || 0
  if (!manual && !auto && last && Date.now() - last < CHECK_INTERVAL_MS) {
    return { status: 'throttled' }
  }
  checking = true
  try {
    const res = await fetch(manifestUrl(), {
      cache: 'no-store',
      headers: { 'User-Agent': 'LuciferUpdater/' + app.getVersion(), Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const manifest = await res.json()
    state.lastCheck = Date.now()
    saveState()
    const info = manifest && manifest.platforms && manifest.platforms.windows
    if (info && info.url && info.version && newer(info.version, app.getVersion())) {
      pendingInfo = info
      if (autoInstallEnabled()) {
        // Update Experience 2.0: auto mode downloads in the background only.
        // It never launches the installer or quits the app; the renderer shows
        // "Update ready" actions once the download is verified.
        const started = startDownload()
        if (started && started.ok) return { status: started.ready ? 'ready' : 'downloading', version: String(info.version), current: app.getVersion() }
        send('lucifer:update-error', { message: (started && started.error) || 'Could not start background update download' })
        return { status: 'error', message: (started && started.error) || 'Could not start background update download' }
      }
      const offer = publicInfo(info)
      send('lucifer:update-available', offer)
      return { status: 'available', version: String(info.version), current: app.getVersion() }
    }
    return { status: 'current', version: app.getVersion() }
  } catch (e) {
    return { status: 'error', message: String((e && e.message) || e) }
  } finally {
    checking = false
  }
}

function dismiss() {
  pendingInfo = null
}

function cleanTemp(file) {
  try { if (file && fs.existsSync(file)) fs.unlinkSync(file) } catch { /* ignore */ }
}

async function downloadOnly(info) {
  const url = String(info.url || '')
  if (!/^https?:\/\//i.test(url)) throw new Error('Update URL is not valid')
  const sha = String(info.sha256 || '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error('Update manifest has no SHA-256')
  const out = path.join(app.getPath('temp'), `lucifer-desktop-update-${Date.now()}.exe`)
  send('lucifer:update-progress', { phase: 'downloading', percent: 0, received: 0, total: Number(info.size) || 0 })
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'LuciferUpdater/' + app.getVersion() },
      signal: AbortSignal.timeout(10 * 60 * 1000),
    })
    if (!res.ok || !res.body) throw new Error('Download failed (HTTP ' + res.status + ')')
    const declared = Number(res.headers.get('content-length')) || Number(info.size) || 0
    if (declared > MAX_BYTES) throw new Error('Update file is too large')
    const hash = crypto.createHash('sha256')
    let received = 0, lastSent = 0, lastPct = -1
    const fh = await fs.promises.open(out, 'w')
    try {
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value || !value.byteLength) continue
        received += value.byteLength
        if (received > MAX_BYTES) throw new Error('Update file is too large')
        hash.update(value)
        await fh.write(value)
        const total = declared || Number(info.size) || 0
        const percent = total > 0 ? Math.min(100, Math.floor(received * 100 / total)) : 0
        const now = Date.now()
        if (percent !== lastPct && (percent === 100 || now - lastSent >= 90)) {
          lastPct = percent; lastSent = now
          send('lucifer:update-progress', { phase: 'downloading', percent, received, total })
        }
      }
    } finally {
      await fh.close().catch(() => {})
    }
    if (Number(info.size) > 0 && received !== Number(info.size)) {
      throw new Error('Update size mismatch')
    }
    send('lucifer:update-progress', { phase: 'verifying', percent: 100, received, total: received })
    const got = hash.digest('hex')
    if (got !== sha) {
      throw new Error('Update verification failed (SHA-256 mismatch)')
    }
    const st = fs.statSync(out)
    if (!st.isFile() || st.size !== received) throw new Error('Update file could not be verified')
    // Verified download is kept ready — the installer only runs on explicit
    // user action ("Restart & install" or "Install on next restart").
    pendingInstaller = out
    pendingReady = publicInfo(info)
    send('lucifer:update-progress', { phase: 'ready', percent: 100, received, total: received })
    send('lucifer:update-ready', pendingReady)
  } catch (e) {
    cleanTemp(out)
    throw e
  }
}

function spawnInstallerHelper(installer) {
  const exe = app.getPath('exe')
  const scriptPath = path.join(app.getPath('temp'), `lucifer-update-${Date.now()}.cmd`)
  const q = (s) => '"' + String(s).replace(/"/g, '""') + '"'
  const lines = [
    '@echo off',
    'ping 127.0.0.1 -n 3 >nul',
    `start "" /wait ${q(installer)} /S`,
    `start "" ${q(exe)}`,
    `del /f /q ${q(installer)} >nul 2>&1`,
    '',
  ]
  fs.writeFileSync(scriptPath, lines.join('\r\n'), 'utf8')
  try {
    const child = spawn('cmd.exe', ['/d', '/s', '/c', scriptPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    child.unref()
    return true
  } catch (e) {
    send('lucifer:update-error', { message: 'Could not start the installer' })
    return false
  }
}

/**
 * Install the downloaded update.
 * options.mode = 'now' (default) or 'next-restart'.
 * Never auto-quits while playback is active unless force === true.
 */
function installUpdate(options = {}) {
  if (installing) return { ok: true, installing: true }
  if (!pendingInstaller || !pendingReady || !fs.existsSync(pendingInstaller)) {
    return { ok: false, error: 'No downloaded update is ready. Check for updates again.' }
  }
  const mode = options && options.mode === 'next-restart' ? 'next-restart' : 'now'
  if (mode === 'next-restart') {
    installOnQuit = true
    send('lucifer:update-scheduled', { version: pendingReady.version || '', mode: 'next-restart' })
    return { ok: true, scheduled: true, version: pendingReady.version || '' }
  }
  if (updateWatching && !(options && options.force === true)) {
    return { ok: false, deferred: true, error: 'watching', message: 'Playback chal raha hai — update restart nahi kiya.' }
  }
  const started = spawnInstallerHelper(pendingInstaller)
  if (!started) return { ok: false, error: 'Could not start the installer' }
  installing = true
  installOnQuit = false
  setTimeout(() => {
    try { app.quit() } catch { app.exit(0) }
  }, 700)
  return { ok: true, installing: true, version: pendingReady.version || '' }
}

/** Called from main's will-quit hook. Spawns the installer only when the user
 * chose "Install on next restart" during this session. */
function installOnQuitIfReady() {
  if (installing || !installOnQuit || !pendingInstaller || !pendingReady) return false
  if (!fs.existsSync(pendingInstaller)) { installOnQuit = false; return false }
  if (updateWatching) return false
  const started = spawnInstallerHelper(pendingInstaller)
  if (started) installing = true
  return started
}

function startDownload() {
  if (downloading) return { ok: false, error: 'Download already in progress' }
  if (pendingInstaller && pendingReady && fs.existsSync(pendingInstaller)) return { ok: true, ready: true }
  if (!pendingInfo) return { ok: false, error: 'No update is pending' }
  const info = pendingInfo
  downloading = true
  downloadOnly(info).catch((e) => {
    downloading = false
    send('lucifer:update-error', { message: String((e && e.message) || e) })
  }).then(() => {
    downloading = false
  })
  return { ok: true }
}

function getState() {
  return {
    ready: pendingReady,
    installerReady: !!(pendingInstaller && pendingReady && fs.existsSync(pendingInstaller)),
    downloading,
    installOnQuit,
    waitingForRestart: installOnQuit,
    watching: updateWatching,
    current: app.getVersion(),
  }
}

module.exports = { init, scheduleAutoCheck, check, dismiss, startDownload, installUpdate, installOnQuitIfReady, getState, setWatching, publicInfo, getChannel, setChannel, autoInstallEnabled, setAutoInstall }
