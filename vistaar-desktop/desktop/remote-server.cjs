'use strict'
/*
 * Lucifer AstraX - LAN phone remote & sync server (Node).
 *
 * Used by the Windows desktop Electron main process and the LG webOS helper
 * service. Android TV has an equivalent Kotlin implementation with the same
 * HTTP JSON protocol.
 *
 * Security model:
 *  - binds 0.0.0.0 on the home LAN, accepts requests only from private /
 *    loopback / link-local addresses;
 *  - new phones must pair with the 6-digit code shown in the TV QR (5 wrong
 *    tries lock pairing for 60 seconds);
 *  - paired phones receive a random 32-hex token sent in X-Lucifer-Token;
 *  - owner methods (Luna / IPC) can list/forget clients; phone endpoints never
 *    expose tokens.
 */
const http = require('node:http')
const crypto = require('node:crypto')
const os = require('node:os')
const dgram = require('node:dgram')

const SERVICE = 'lucifer-remote'
const PROTOCOL = 1
const PREFERRED_PORT = 47831
const PORT_TRIES = 6
const MAX_BODY = 512 * 1024
const LOCK_MS = 60_000
const LOCK_FAILS = 5
const MAX_CLIENTS = 16
const HKDF = /^[0-9a-f]{32}$/

function isPrivateIPv4(ip) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip || '')) return false
  const p = ip.split('.').map(Number)
  if (p.some((n) => n < 0 || n > 255)) return false
  if (p[0] === 10) return true
  if (p[0] === 127) return true
  if (p[0] === 192 && p[1] === 168) return true
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true
  if (p[0] === 169 && p[1] === 254) return true
  return false
}

function isPrivateRemote(addr) {
  let a = String(addr || '')
  if (a.startsWith('::ffff:')) a = a.slice(7)
  if (a === '::1') return true
  if (isPrivateIPv4(a)) return true
  const low = a.toLowerCase()
  if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80:')) return true
  return false
}

function normalizeRemote(addr) {
  let a = String(addr || '')
  if (a.startsWith('::ffff:')) a = a.slice(7)
  return a
}

function scoreInterface(name, addr) {
  const n = String(name || '').toLowerCase()
  let s = 0
  if (/docker|veth|br-|virbr|vmware|vmnet|vbox|virtualbox|hyper-v|vethernet|tailscale|zerotier|wireguard|loopback|tun\d|tap\d|utun/.test(n)) s += 50
  if (/^192\.168\./.test(addr)) s += 0
  else if (/^10\./.test(addr)) s += 1
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(addr)) s += 2
  else s += 10
  if (!/^192\.168\./.test(addr) && !/^10\./.test(addr) && !/^172\./.test(addr)) s += 20
  return s
}

function collectLanAddresses() {
  const out = []
  try {
    const ifs = os.networkInterfaces()
    for (const name of Object.keys(ifs)) {
      for (const it of ifs[name] || []) {
        const fam = typeof it.family === 'string' ? it.family : (it.family === 4 ? 'IPv4' : '')
        if (fam !== 'IPv4' || it.internal) continue
        const addr = String(it.address || '')
        if (!isPrivateIPv4(addr)) continue
        out.push({ name, addr, score: scoreInterface(name, addr) })
      }
    }
  } catch (e) { /* ignore */ }
  out.sort((a, b) => a.score - b.score || a.addr.localeCompare(b.addr))
  return out
}

/** Best guess for the LAN IPv4 the phone can reach. */
function chooseLanAddress() {
  const list = collectLanAddresses()
  if (!list.length) return ''
  // Prefer the interface the OS would use to reach the internet (without
  // sending a packet: UDP connect only selects a route).
  try {
    const sock = dgram.createSocket('udp4')
    let picked = ''
    try {
      sock.connect(53, '8.8.8.8', () => {
        try { picked = sock.address().address || '' } catch (e) { picked = '' }
      })
      // dgram connect callback is async; wait briefly with a sync-ish busy check
      // is not possible cleanly, so use a cached helper below instead.
    } finally {
      setTimeout(() => { try { sock.close() } catch (e) {} }, 1500).unref?.()
    }
  } catch (e) { /* ignore */ }
  return list[0].addr
}

function chooseLanAddressAsync(callback) {
  const list = collectLanAddresses()
  const fallback = list.length ? list[0].addr : ''
  let done = false
  const finish = (ip) => {
    if (done) return
    done = true
    callback(ip || fallback)
  }
  try {
    const sock = dgram.createSocket('udp4')
    const timer = setTimeout(() => { try { sock.close() } catch (e) {} ; finish(fallback) }, 300)
    sock.on('error', () => { clearTimeout(timer); try { sock.close() } catch (e) {} ; finish(fallback) })
    sock.connect(53, '8.8.8.8', () => {
      clearTimeout(timer)
      let ip = ''
      try { ip = sock.address().address || '' } catch (e) { ip = '' }
      try { sock.close() } catch (e) {}
      if (ip && isPrivateIPv4(ip) && ip !== '127.0.0.1' && list.some((x) => x.addr === ip)) finish(ip)
      else finish(fallback)
    })
  } catch (e) { finish(fallback) }
}

function normalizeUri(raw) {
  const s = String(raw == null ? '' : raw).trim()
  if (/^[0-9a-f]{32}$/i.test(s)) return 'streambox://open/' + s.toLowerCase()
  const m = /^streambox:\/\/open\/([0-9a-f]{32})\/?$/i.exec(s)
  return m ? 'streambox://open/' + m[1].toLowerCase() : ''
}

function cleanName(raw, fallback) {
  const s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, 48)
  if (s) return s
  return fallback === undefined || fallback === null ? 'Phone' : String(fallback).slice(0, 48)
}

function cleanToken(raw) {
  const s = String(raw == null ? '' : raw).trim().toLowerCase()
  return HKDF.test(s) ? s : ''
}

function jsonBody(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8')
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Connection': 'close',
  })
  res.end(body)
}

function textBody(res, code, type, text) {
  const body = Buffer.from(String(text), 'utf8')
  res.writeHead(code, {
    'Content-Type': type,
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Connection': 'close',
  })
  res.end(body)
}

function readJson(req, res) {
  return new Promise((resolve) => {
    let size = 0
    const chunks = []
    let aborted = false
    req.on('data', (c) => {
      if (aborted) return
      size += c.length
      if (size > MAX_BODY) {
        aborted = true
        jsonBody(res, 413, { ok: false, error: 'too_large' })
        try { req.destroy() } catch (e) {}
        resolve(null)
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (aborted) return
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) { resolve({}); return }
      try {
        const o = JSON.parse(text)
        resolve(o && typeof o === 'object' && !Array.isArray(o) ? o : {})
      } catch (e) {
        jsonBody(res, 400, { ok: false, error: 'bad_json' })
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

function pairPage(info) {
  const url = `http://${info.ip}:${info.port}/pair?c=${encodeURIComponent(info.code)}`
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Lucifer AstraX Phone Remote</title><style>html,body{margin:0;height:100%;background:#07080a;color:#f4f4f5;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    'main{max-width:520px;margin:0 auto;padding:40px 24px}h1{font-size:32px;margin:0 0 8px}.b{color:#f4d68c;font-size:13px;letter-spacing:.16em;text-transform:uppercase;font-weight:700}' +
    'p{color:#a1a1aa}.card{margin-top:24px;background:#141821;border:1px solid #ffffff22;border-radius:24px;padding:24px}.code{font-size:44px;font-weight:800;letter-spacing:.22em;margin:10px 0 4px}.mono{font-family:Consolas,monospace;color:#f4f4f5;word-break:break-all}</style></head><body><main>' +
    '<div class="b">Lucifer AstraX</div><h1>Phone Remote &amp; Sync</h1><p>Scan the QR on your TV with the Lucifer AstraX Android app to pair, or enter this TV address and code there.</p>' +
    `<div class="card"><p>TV address</p><div class="mono">${info.ip}:${info.port}</div><p style="margin-top:18px">Pairing code</p><div class="code">${info.code}</div><p>Open the Lucifer AstraX app → Settings → Phone remote &amp; sync → Enter code.</p></div>` +
    `<p style="margin-top:18px" class="mono">${url}</p></main></body></html>`
}

function createRemoteServer(options) {
  const opts = options || {}
  const tvName = cleanName(opts.tvName, 'Lucifer AstraX TV')
  const platform = String(opts.platform || 'tv')
  const version = String(opts.version || '')
  const dispatch = typeof opts.dispatch === 'function' ? opts.dispatch : null
  const getSync = typeof opts.getSync === 'function' ? opts.getSync : null
  const getState = typeof opts.getState === 'function' ? opts.getState : null
  const onClientsChanged = typeof opts.onClientsChanged === 'function' ? opts.onClientsChanged : null
  const log = typeof opts.log === 'function' ? opts.log : () => {}

  let server = null
  let port = 0
  let ip = ''
  let code = ''
  let running = false
  let fails = 0
  let lockedUntil = 0
  let starting = null
  let queue = []
  let syncCache = ''
  let syncWaiters = []
  let stateCache = { screen: '', title: '', channel: '', playing: false }
  const clients = new Map()

  function normalizeClients(list) {
    const out = []
    if (Array.isArray(list)) {
      for (const c of list) {
        if (!c || typeof c !== 'object') continue
        const token = cleanToken(c.token)
        if (!token || clients.has(token)) continue
        const name = cleanName(c.name, 'Phone')
        const addedAt = Number(c.addedAt) > 0 ? Number(c.addedAt) : Date.now()
        clients.set(token, { token, name, addedAt })
        out.push(token)
        if (clients.size >= MAX_CLIENTS) break
      }
    }
    return out
  }

  function clientList(withTokens) {
    return Array.from(clients.values()).sort((a, b) => a.addedAt - b.addedAt).map((c) => {
      const o = { name: c.name, addedAt: c.addedAt }
      if (withTokens) o.token = c.token
      return o
    })
  }

  function notifyClients() {
    if (!onClientsChanged) return
    try { onClientsChanged(clientList(true)) } catch (e) { log('clients callback: ' + e.message) }
  }

  function info(withTokens) {
    return {
      ok: true,
      running,
      ip,
      port,
      code,
      url: running && ip && port ? `http://${ip}:${port}/pair?c=${code}` : '',
      tvName,
      platform,
      version,
      clients: clientList(withTokens === true),
      protocol: PROTOCOL,
    }
  }

  function newCode() {
    return String(crypto.randomInt(0, 1000000)).padStart(6, '0')
  }

  function newToken() {
    return crypto.randomBytes(16).toString('hex')
  }

  function pushCommand(cmd) {
    if (dispatch) {
      Promise.resolve().then(() => dispatch(cmd)).catch((e) => log('dispatch: ' + (e && e.message || e)))
    } else {
      queue.push(cmd)
      if (queue.length > 200) queue.splice(0, queue.length - 200)
    }
  }

  function takeCommands() {
    const out = queue
    queue = []
    return out
  }

  function waitForSync() {
    return new Promise((resolve) => {
      let done = false
      const finish = (value) => {
        if (done) return
        done = true
        resolve(value)
      }
      const timer = setTimeout(() => {
        syncWaiters = syncWaiters.filter((w) => w !== finish)
        finish('')
      }, 4500)
      const wrapped = (value) => { clearTimeout(timer); finish(value) }
      syncWaiters.push(wrapped)
      if (syncCache) wrapped(syncCache)
    })
  }

  function setSync(json) {
    const text = String(json == null ? '' : json)
    if (text.length > MAX_BODY) return false
    syncCache = text
    const waiters = syncWaiters
    syncWaiters = []
    for (const w of waiters) { try { w(syncCache) } catch (e) {} }
    return true
  }

  async function currentSync() {
    if (getSync) {
      try {
        const r = await getSync()
        if (r != null && r !== '') {
          if (typeof r === 'string') return r
          return JSON.stringify(r)
        }
      } catch (e) { log('getSync: ' + (e && e.message || e)) }
    }
    if (syncCache) return syncCache
    return await waitForSync()
  }

  async function currentState() {
    if (getState) {
      try {
        const s = await getState()
        if (s && typeof s === 'object') return s
      } catch (e) { /* ignore */ }
    }
    return stateCache
  }

  function clientFromReq(req) {
    const token = cleanToken(req.headers['x-lucifer-token'])
    if (!token) return null
    return clients.get(token) || null
  }

  function handle(req, res) {
    const remote = normalizeRemote(req.socket && req.socket.remoteAddress)
    if (!isPrivateRemote(remote)) {
      jsonBody(res, 403, { ok: false, error: 'lan_only' })
      return
    }
    let u
    try { u = new URL(req.url || '/', 'http://localhost') } catch (e) { jsonBody(res, 400, { ok: false, error: 'bad_url' }); return }
    const path = u.pathname
    const method = String(req.method || 'GET').toUpperCase()

    if (method === 'GET' && path === '/api/hello') {
      jsonBody(res, 200, { ok: true, service: SERVICE, protocol: PROTOCOL, tv: { name: tvName, platform, version } })
      return
    }
    if (method === 'GET' && path === '/pair') {
      textBody(res, 200, 'text/html; charset=utf-8', pairPage({ ip, port, code }))
      return
    }
    if (method === 'POST' && path === '/api/pair') {
      const now = Date.now()
      if (now < lockedUntil) {
        jsonBody(res, 429, { ok: false, error: 'locked', wait: Math.ceil((lockedUntil - now) / 1000) })
        return
      }
      readJson(req, res).then((body) => {
        if (body == null) return
        const given = String(body.code == null ? '' : body.code).replace(/\D/g, '').slice(0, 6)
        const a = Buffer.from(given, 'utf8'); const b = Buffer.from(code, 'utf8')
        const ok = a.length === b.length && crypto.timingSafeEqual(a, b)
        if (!ok) {
          fails++
          if (fails >= LOCK_FAILS) { fails = 0; lockedUntil = now + LOCK_MS }
          jsonBody(res, 401, { ok: false, error: 'wrong_code' })
          return
        }
        fails = 0
        if (clients.size >= MAX_CLIENTS) {
          jsonBody(res, 409, { ok: false, error: 'too_many_clients' })
          return
        }
        const token = newToken()
        const name = cleanName(body.name, 'Lucifer AstraX Phone')
        const addedAt = Date.now()
        clients.set(token, { token, name, addedAt })
        notifyClients()
        log('paired ' + name)
        jsonBody(res, 200, { ok: true, token, tv: { name: tvName, platform, version, host: ip, port } })
      })
      return
    }

    // Everything below requires a paired token.
    const client = clientFromReq(req)
    if (!client) {
      jsonBody(res, 401, { ok: false, error: 'unauthorized' })
      return
    }

    if (method === 'GET' && path === '/api/state') {
      currentState().then((state) => {
        jsonBody(res, 200, {
          ok: true,
          tv: { name: tvName, platform, version, host: ip, port },
          client: { name: client.name },
          clients: clientList(false),
          state: state || {},
        })
      })
      return
    }

    if (method === 'GET' && path === '/api/sync/export') {
      currentSync().then((raw) => {
        if (!raw) { jsonBody(res, 503, { ok: false, error: 'sync_not_ready' }); return }
        let sync = null
        try { sync = JSON.parse(raw) } catch (e) { sync = null }
        if (!sync || sync.schema !== 'lucifer.sync.v1') {
          jsonBody(res, 503, { ok: false, error: 'sync_not_ready' })
          return
        }
        jsonBody(res, 200, { ok: true, sync })
      })
      return
    }

    if (method !== 'POST') {
      jsonBody(res, 404, { ok: false, error: 'not_found' })
      return
    }

    readJson(req, res).then((body) => {
      if (body == null) return
      if (path === '/api/key') {
        const key = String(body.key || '').trim().toLowerCase()
        const allowed = new Set(['up', 'down', 'left', 'right', 'ok', 'back', 'home', 'menu', 'chup', 'chdown', 'play', 'pause', 'volup', 'voldown', 'mute'])
        if (!allowed.has(key)) { jsonBody(res, 400, { ok: false, error: 'bad_key' }); return }
        pushCommand({ type: 'key', key, from: client.name, at: Date.now() })
        jsonBody(res, 200, { ok: true })
        return
      }
      if (path === '/api/search') {
        const query = String(body.query == null ? '' : body.query).replace(/\s+/g, ' ').trim().slice(0, 80)
        pushCommand({ type: 'search', text: query, from: client.name, at: Date.now() })
        jsonBody(res, 200, { ok: true })
        return
      }
      if (path === '/api/streambox') {
        const uri = normalizeUri(body.uri)
        if (!uri) { jsonBody(res, 400, { ok: false, error: 'invalid_link' }); return }
        const name = cleanName(body.name, '')
        const mode = body.mode === 'add' ? 'add' : 'replace-main'
        pushCommand({ type: 'streambox', uri, name, mode, from: client.name, at: Date.now() })
        jsonBody(res, 200, { ok: true, uri })
        return
      }
      if (path === '/api/sync/import') {
        const sync = body.sync
        if (!sync || typeof sync !== 'object' || sync.schema !== 'lucifer.sync.v1') {
          jsonBody(res, 400, { ok: false, error: 'bad_sync' })
          return
        }
        pushCommand({ type: 'sync', sync, from: client.name, at: Date.now() })
        jsonBody(res, 200, { ok: true })
        return
      }
      jsonBody(res, 404, { ok: false, error: 'not_found' })
    })
  }

  function listenOn(s, p) {
    return new Promise((resolve) => {
      let settled = false
      const onErr = (e) => {
        if (settled) return
        settled = true
        try { s.close() } catch (x) {}
        resolve({ ok: false, error: e })
      }
      s.once('error', onErr)
      s.listen(p, '0.0.0.0', () => {
        if (settled) return
        settled = true
        try { s.removeListener('error', onErr) } catch (e) {}
        resolve({ ok: true, port: s.address().port })
      })
    })
  }

  async function start(startOpts) {
    if (running && server) return info(true)
    if (starting) return starting
    const o = startOpts || {}
    if (Array.isArray(o.clients)) normalizeClients(o.clients)
    if (!code) code = newCode()
    lockedUntil = 0; fails = 0
    starting = (async () => {
      const hostIp = await new Promise((resolve) => {
        if (o.hostAddress) return resolve(String(o.hostAddress))
        chooseLanAddressAsync((a) => resolve(a))
      })
      if (!hostIp) {
        const err = 'This device is not on a private home network.'
        log(err)
        return { ok: false, error: err, running: false }
      }
      ip = hostIp
      let lastErr = null
      for (let i = 0; i < PORT_TRIES; i++) {
        const s = http.createServer((req, res) => {
          try { handle(req, res) } catch (e) {
            log('handle: ' + (e && e.message || e))
            try { jsonBody(res, 500, { ok: false, error: 'server_error' }) } catch (x) {}
          }
        })
        s.on('clientError', (err, socket) => { try { socket.destroy() } catch (e) {} })
        const r = await listenOn(s, PREFERRED_PORT + i)
        if (r.ok) {
          server = s; port = r.port; running = true
          log(`listening ${ip}:${port} code ${code}`)
          return info(true)
        }
        lastErr = r.error
      }
      // Last resort: ephemeral port.
      {
        const s = http.createServer((req, res) => {
          try { handle(req, res) } catch (e) {
            log('handle: ' + (e && e.message || e))
            try { jsonBody(res, 500, { ok: false, error: 'server_error' }) } catch (x) {}
          }
        })
        const r = await listenOn(s, 0)
        if (r.ok) {
          server = s; port = r.port; running = true
          log(`listening ${ip}:${port} code ${code}`)
          return info(true)
        }
        lastErr = r.error || lastErr
      }
      const err = 'Could not open the remote port' + (lastErr && lastErr.code ? ' (' + lastErr.code + ')' : '') + '.'
      log(err)
      return { ok: false, error: err, running: false }
    })()
    try { return await starting } finally { starting = null }
  }

  function stop() {
    if (server) { try { server.close() } catch (e) {} }
    if (typeof server?.closeAllConnections === 'function') { try { server.closeAllConnections() } catch (e) {} }
    server = null; port = 0; running = false
    return info(false)
  }

  function forgetAll() {
    clients.clear()
    notifyClients()
    return info(false)
  }

  function removeClient(tokenRaw) {
    const token = cleanToken(tokenRaw)
    if (token && clients.delete(token)) notifyClients()
    return info(false)
  }

  function setState(state) {
    if (state && typeof state === 'object') {
      stateCache = {
        screen: String(state.screen || '').slice(0, 40),
        title: String(state.title || '').slice(0, 120),
        channel: String(state.channel || '').slice(0, 120),
        playing: !!state.playing,
      }
    }
    return true
  }

  return {
    start,
    stop,
    info,
    forgetAll,
    removeClient,
    setSync,
    takeCommands,
    setState,
    isRunning: () => running,
  }
}

module.exports = {
  createRemoteServer,
  normalizeUri,
  isPrivateIPv4,
  isPrivateRemote,
  chooseLanAddressAsync,
}
