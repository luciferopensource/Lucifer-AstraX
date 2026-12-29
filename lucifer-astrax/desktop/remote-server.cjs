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

function cleanHttpUrl(raw) {
  const s = String(raw == null ? '' : raw).trim()
  if (!s || s.length > 2048 || /[\s\u0000-\u001f\u007f]/.test(s)) return ''
  try {
    const u = new URL(s)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return ''
    if (!u.hostname) return ''
    return u.href
  } catch (e) { return '' }
}

function cleanTitle(raw, fallback) {
  let s = String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!s) s = fallback === undefined || fallback === null ? '' : String(fallback).slice(0, 80)
  return s
}

function titleFallback(url) {
  try { return new URL(url).pathname.split('/').filter(Boolean).pop() || '' } catch (e) { return '' }
}

function clampSec(raw) {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(Math.min(86400, n) * 10) / 10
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

  /* Watch Together / Party relay (LAN-only, host-authoritative). A room is created
   * by the host device over the existing helper server; guests on the same Wi-Fi
   * join with the 6-digit room code and poll the host's playback clock. No stream
   * URLs, headers or tokens are ever included in the party state. */
  let party = null
  let partySeq = 1
  const PARTY_EMOJIS = new Set(['\u2764\ufe0f', '\ud83d\ude02', '\ud83d\udd25', '\ud83d\udc4f', '\ud83d\ude2e', '\ud83d\ude0d', '\ud83c\udf89', '\ud83d\udc4d'])
  const PARTY_ACTIONS = new Set(['play', 'pause', 'toggle', 'seek', 'seekRel'])
  function partyInviteUrl(addr, code) {
    return 'lucifer-party://join?addr=' + encodeURIComponent(addr || '') + '&code=' + encodeURIComponent(code || '')
  }
  function partyPrune() {
    if (!party) return
    const now = Date.now()
    for (const [token, g] of party.guests) {
      if (now - (Number(g.lastSeen) || 0) > 20000) party.guests.delete(token)
    }
    if (Array.isArray(party.reactions)) party.reactions = party.reactions.filter((r) => now - (Number(r.at) || 0) <= 20000).slice(-40)
    if (Array.isArray(party.controls)) party.controls = party.controls.slice(-40)
    if (now - (Number(party.updatedAt) || 0) > 10 * 60 * 1000 && party.guests.size === 0) party = null
  }
  function partyHostCreate(req) {
    partyPrune()
    if (!running || !ip || !port) return { ok: false, error: 'party_service_not_running' }
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
    const room = crypto.randomBytes(8).toString('hex')
    const hostToken = crypto.randomBytes(16).toString('hex')
    const addr = ip + ':' + port
    const r = req && typeof req === 'object' ? req : {}
    const init = r.state && typeof r.state === 'object' ? r.state : r
    party = {
      code, room, hostToken, host: tvName,
      state: {
        name: String(init.name || '').slice(0, 160), id: String(init.id || '').slice(0, 80), tvgId: String(init.tvgId || '').slice(0, 80),
        live: !!init.live, position: Math.max(0, Number(init.position) || 0), paused: !!init.paused,
        duration: Math.max(0, Number(init.duration) || 0), time: Date.now(),
      },
      guests: new Map(), controls: [], reactions: [], createdAt: Date.now(), updatedAt: Date.now(),
    }
    log('party created room ' + room + ' code ' + code)
    return { ok: true, code, room, addr, host: tvName, token: hostToken, invite: partyInviteUrl(addr, code), controls: [], reactions: [] }
  }
  function partyHostSync(payload) {
    partyPrune()
    if (!party) return { ok: false, error: 'no_room' }
    const p = payload && typeof payload === 'object' ? payload : {}
    if (String(p.room || '') !== party.room || String(p.code || '') !== party.code) return { ok: false, error: 'room_mismatch' }
    const s = p.state && typeof p.state === 'object' ? p.state : {}
    party.state = {
      name: String(s.name || '').slice(0, 160),
      id: String(s.id || '').slice(0, 80),
      tvgId: String(s.tvgId || '').slice(0, 80),
      live: !!s.live,
      position: Math.max(0, Number(s.position) || 0),
      paused: !!s.paused,
      duration: Math.max(0, Number(s.duration) || 0),
      time: Date.now(),
    }
    party.updatedAt = Date.now()
    return { ok: true }
  }
  function partyHostStatus(payload) {
    partyPrune()
    if (!party) return { ok: false, error: 'no_room' }
    const obj = payload && typeof payload === 'object' ? payload : null
    const room = typeof payload === 'string' ? payload : String((obj && obj.room) || '')
    if (room && room !== party.room) return { ok: false, error: 'room_mismatch' }
    const guests = Array.from(party.guests.values()).map((g) => ({ name: g.name, joinedAt: g.joinedAt }))
    const consume = !(obj && obj.peek === true)
    const controls = consume ? party.controls.splice(0) : party.controls.slice()
    const addr = ip + ':' + port
    return {
      ok: true, participants: 1 + guests.length, guests, state: party.state, room: party.room, code: party.code,
      addr, invite: partyInviteUrl(addr, party.code), controls, reactions: party.reactions.slice(),
    }
  }
  function partyHostStop(payload) {
    if (!party) return { ok: true }
    const p = payload && typeof payload === 'object' ? payload : {}
    if (p.room && String(p.room) !== party.room) return { ok: false, error: 'room_mismatch' }
    party = null
    return { ok: true }
  }
  function partyJoin(body) {
    partyPrune()
    if (!party) return { ok: false, error: 'no_party' }
    const given = String(body && body.code != null ? body.code : '').replace(/\D/g, '').slice(0, 6)
    const a = Buffer.from(given, 'utf8'), b = Buffer.from(party.code, 'utf8')
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, error: 'wrong_code' }
    if (party.guests.size >= 15) return { ok: false, error: 'room_full' }
    const name = cleanName(body && body.name, 'Guest')
    const token = crypto.randomBytes(16).toString('hex')
    party.guests.set(token, { token, name, joinedAt: Date.now(), lastSeen: Date.now() })
    log('party guest joined ' + name)
    return { ok: true, token, room: party.room, host: tvName, addr: ip + ':' + port }
  }
  function partyIdentify(tokenRaw) {
    partyPrune()
    if (!party) return { ok: false, error: 'no_party' }
    const token = cleanToken(tokenRaw)
    if (!token) return { ok: false, error: 'unauthorized' }
    const isHost = token === party.hostToken
    const guest = party.guests.get(token)
    if (!guest && !isHost) return { ok: false, error: 'unauthorized' }
    if (guest) guest.lastSeen = Date.now()
    return { ok: true, isHost, guest, name: isHost ? tvName : guest.name, party }
  }
  function partyGuestState(tokenRaw) {
    const who = partyIdentify(tokenRaw)
    if (!who.ok) return who
    const p = who.party
    return {
      ok: true, state: p.state, room: p.room, host: tvName, participants: 1 + p.guests.size,
      reactions: p.reactions.slice(), serverTime: Date.now(), code: p.code,
    }
  }
  function partyGuestReact(tokenRaw, emojiRaw) {
    const who = partyIdentify(tokenRaw)
    if (!who.ok) return who
    const emoji = String(emojiRaw == null ? '' : emojiRaw).trim().slice(0, 8)
    if (!PARTY_EMOJIS.has(emoji)) return { ok: false, error: 'bad_emoji' }
    const r = { id: partySeq++, emoji, name: who.name, at: Date.now() }
    who.party.reactions.push(r)
    if (who.party.reactions.length > 40) who.party.reactions.splice(0, who.party.reactions.length - 40)
    who.party.updatedAt = Date.now()
    return { ok: true, reaction: r }
  }
  function partyGuestControl(tokenRaw, body) {
    const who = partyIdentify(tokenRaw)
    if (!who.ok) return who
    const b = body && typeof body === 'object' ? body : {}
    const action = String(b.action || '').trim()
    if (!PARTY_ACTIONS.has(action)) return { ok: false, error: 'bad_action' }
    let value = 0
    if (action === 'seek' || action === 'seekRel') {
      value = Number(b.positionSec != null ? b.positionSec : b.deltaSec)
      if (!Number.isFinite(value)) return { ok: false, error: 'bad_position' }
      value = Math.max(-86400, Math.min(86400, value))
    }
    const c = { id: partySeq++, action, value, from: who.name, at: Date.now() }
    who.party.controls.push(c)
    if (who.party.controls.length > 40) who.party.controls.splice(0, who.party.controls.length - 40)
    who.party.updatedAt = Date.now()
    return { ok: true, control: c }
  }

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
    if (path.startsWith('/api/party/')) {
      // Browser-based Watch Together clients join from other LAN origins.
      try {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Lucifer-Token')
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Max-Age', '600')
      } catch (e) { /* ignore */ }
      if (method === 'OPTIONS') { try { res.writeHead(204); res.end() } catch (e) {} return }
    }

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

    // Watch Together / Party endpoints (LAN-only; guests join with the room code).
    if (method === 'POST' && path === '/api/party/join') {
      readJson(req, res).then((body) => {
        if (body == null) return
        const r = partyJoin(body)
        jsonBody(res, r.ok ? 200 : (r.error === 'no_party' ? 404 : (r.error === 'wrong_code' ? 403 : 400)), r)
      })
      return
    }
    if (method === 'GET' && path === '/api/party/state') {
      const r = partyGuestState(u.searchParams.get('token') || '')
      jsonBody(res, r.ok ? 200 : (r.error === 'no_party' ? 404 : 401), r)
      return
    }
    if (method === 'POST' && path === '/api/party/leave') {
      readJson(req, res).then((body) => {
        if (body == null) return
        const token = cleanToken(body && body.token)
        if (party && token) party.guests.delete(token)
        jsonBody(res, 200, { ok: true })
      })
      return
    }
    if (method === 'POST' && path === '/api/party/react') {
      readJson(req, res).then((body) => {
        if (body == null) return
        const r = partyGuestReact(body && body.token, body && body.emoji)
        jsonBody(res, r.ok ? 200 : (r.error === 'no_party' ? 404 : (r.error === 'unauthorized' ? 401 : 400)), r)
      })
      return
    }
    if (method === 'POST' && path === '/api/party/control') {
      readJson(req, res).then((body) => {
        if (body == null) return
        const r = partyGuestControl(body && body.token, body)
        jsonBody(res, r.ok ? 200 : (r.error === 'no_party' ? 404 : (r.error === 'unauthorized' ? 401 : 400)), r)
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
      if (path === '/api/copilot') {
        const query = String(body.query == null ? body.query : body.query).replace(/\s+/g, ' ').trim().slice(0, 140)
        pushCommand({ type: 'copilot', text: query, from: client.name, at: Date.now() })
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
      if (path === '/api/play') {
        const url = cleanHttpUrl(body.url)
        if (!url) { jsonBody(res, 400, { ok: false, error: 'invalid_url' }); return }
        const title = cleanTitle(body.title, 'Phone link')
        const positionSec = clampSec(body.positionSec)
        pushCommand({ type: 'play', url, title, positionSec, from: client.name, at: Date.now() })
        jsonBody(res, 200, { ok: true, kind: 'play', title })
        return
      }
      if (path === '/api/handoff') {
        const channelId = cleanTitle(body.channelId, '').slice(0, 80)
        const name = cleanTitle(body.name, '')
        const url = cleanHttpUrl(body.url)
        const logo = cleanHttpUrl(body.logo)
        if (!name && !url && !channelId) { jsonBody(res, 400, { ok: false, error: 'bad_handoff' }); return }
        const cmd = {
          type: 'handoff', channelId, name, url, logo,
          positionSec: clampSec(body.positionSec), durationSec: clampSec(body.durationSec),
          live: body.live !== false, from: client.name, at: Date.now(),
        }
        pushCommand(cmd)
        jsonBody(res, 200, { ok: true, kind: 'handoff', channel: name || titleFallback(url) || channelId })
        return
      }
      if (path === '/api/cast') {
        const url = cleanHttpUrl(body.url)
        if (!url) { jsonBody(res, 400, { ok: false, error: 'invalid_url' }); return }
        const title = cleanTitle(body.title, 'Phone media')
        const mime = cleanTitle(body.mime, '').slice(0, 60)
        pushCommand({ type: 'cast', url, title, mime, from: client.name, at: Date.now() })
        jsonBody(res, 200, { ok: true, kind: 'cast', title })
        return
      }
      if (path === '/api/stopcast') {
        pushCommand({ type: 'stopcast', from: client.name, at: Date.now() })
        jsonBody(res, 200, { ok: true })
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
    party = null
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
    partyHostCreate,
    partyHostSync,
    partyHostStatus,
    partyHostStop,
    partyGuestState,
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
