'use strict'

/*
  Desktop-only source resolver. The seven StreamBox tokens live in the main
  process, never in the renderer. The renderer only receives normalised
  channel objects over a narrow IPC call.
*/

const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const crypto = require('node:crypto')
const { app } = require('electron')

const RESOLVER = 'https://anime.omgcreation.in/api/resolve-link.php'
const RESOLVER_KEY = 'anitv-mobile-tv-2026'
const MAX_FEED = 30 * 1024 * 1024
const CACHE_TTL = 6 * 3600_000
const FETCH_TIMEOUT = 30_000

const SOURCES = [
  { id: 'main-streambox', name: 'JioTv Plus', uri: 'streambox://open/7580fe07fe7e827a9e5f71ae4c6d59e0' },
  { id: 'plugx-jiotv-ott', name: 'JIO TV \u2013 OTT Navigator & NS Player', uri: 'https://premiumplugx.live/jiotv/playlist.php' },
  { id: 'plugx-jiotv-tivimate', name: 'JIO TV \u2013 TiviMate', uri: 'https://premiumplugx.net' },
  { id: 'plugx-stb-ott', name: 'JIO STB \u2013 NS Player & OTT Navigator', uri: 'https://premiumplugx.live/stb/playlist.php' },
  { id: 'plugx-stb-tivimate', name: 'JIO TV+ STB \u2013 TiviMate', uri: 'https://stb.premiumplugx.net/' },
  { id: 'plugx-sonyliv', name: 'SonyLiv Playlist', uri: 'https://premiumplugx.com/sony2/playlist.php?m3u' },
  { id: 'plugx-hotstar', name: 'Hotstar Digital Playlist', uri: 'https://premiumplugx.com/notimp/hot/sutu.php?playlist=1' },
  { id: 'airtel-digital', name: 'Airtel Digital', uri: 'streambox://open/545a22f02c227ace98af6ea7c5ca8ad9' },
  { id: 'zee-network', name: 'Zee Network', uri: 'streambox://open/ce1698e8ddbe13ce6bb31899df3110a7' },
]

const hdRe = /(?:^|[^a-z0-9])(?:hd[+]?|fhd|uhd|4k|1080p?|720p?)(?:[^a-z0-9]|$)/i
const httpRe = /^https?:\/\//i

function hash(s) {
  return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 18)
}
function idFor(sourceId, value, name) {
  return 'f' + hash(sourceId + '|' + String(value || '') + '|' + String(name || ''))
}
function isHttp(v) { return typeof v === 'string' && httpRe.test(v.trim()) }
function isDash(v) { return typeof v === 'string' && /\.mpd(?:$|\?)/i.test(v) }
function firstHttp(v) {
  if (isHttp(v)) return v.trim()
  if (Array.isArray(v)) { for (const x of v) { const r = firstHttp(x); if (r) return r } }
  if (v && typeof v === 'object') { for (const x of Object.values(v)) { const r = firstHttp(x); if (r) return r } }
  return ''
}
function headersOf(v) {
  const out = {}
  if (!v || typeof v !== 'object') return out
  for (const k of Object.keys(v)) {
    if (/^(origin|host|content-length)$/i.test(k)) continue
    const val = v[k]
    if (val != null && String(val) !== '') out[k] = String(val)
  }
  return out
}
function keysOf(v) {
  const out = {}
  if (!v || typeof v !== 'object') return out
  for (const k of Object.keys(v)) {
    const val = String(v[k] == null ? '' : v[k]).toLowerCase()
    if (/^[0-9a-f]{32}$/.test(k.replace(/-/g, '')) && /^[0-9a-f]{32}$/.test(val)) out[k.replace(/-/g, '')] = val
  }
  return out
}
function clearKeyOf(text) {
  const s = String(text || '').trim()
  const m = /^([0-9a-f]{32})[:\s]([0-9a-f]{32})$/i.exec(s)
  return m ? { [m[1].toLowerCase()]: m[2].toLowerCase() } : {}
}
function channel(source, providerId, name, url, category, logo, headers, clearKeys, licenseUrl) {
  if (!name || !isHttp(url)) return null
  const n = String(name).trim()
  return {
    id: idFor(source.id, providerId, n),
    name: n,
    url: url.trim(),
    logo: String(logo || '').trim(),
    category: String(category || 'General').trim() || 'General',
    hd: hdRe.test(n),
    dash: isDash(url),
    headers: headersOf(headers),
    clearKeys: keysOf(clearKeys),
    licenseUrl: /^https?:\/\//i.test(String(licenseUrl || '')) ? String(licenseUrl).trim() : '',
  }
}
function uniq(channels) {
  const seen = new Set(), out = []
  for (const c of channels) { if (!c || seen.has(c.id)) continue; seen.add(c.id); out.push(c) }
  return out
}

function parseM3u(text, source) {
  const out = []
  let info = null, headers = {}, clearKeys = {}, licenseUrl = '', manifestType = ''
  const resetEntry = () => { headers = {}; clearKeys = {}; licenseUrl = ''; manifestType = '' }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('#EXTINF')) { info = line; resetEntry(); continue }
    if (line.startsWith('#EXTVLCOPT:')) {
      const kv = line.slice('#EXTVLCOPT:'.length)
      const i = kv.indexOf('=')
      if (i > 0) {
        const k = kv.slice(0, i).trim().toLowerCase(), v = kv.slice(i + 1).trim()
        if (k === 'http-user-agent') headers['User-Agent'] = v
        else if (k === 'http-referrer' || k === 'http-referer') headers.Referer = v
      }
      continue
    }
    if (line.startsWith('#EXTHTTP:')) {
      try {
        const h = JSON.parse(line.slice('#EXTHTTP:'.length).trim())
        if (h && typeof h === 'object' && !Array.isArray(h)) {
          for (const k of Object.keys(h)) {
            const v = String(h[k] == null ? '' : h[k])
            if (k && /^(origin|host|content-length|connection)$/i.test(k)) continue
            if (v && v.length < 8192 && !/[\r\n]/.test(v)) headers[k] = v
          }
        }
      } catch { /* malformed per-entry headers are ignored */ }
      continue
    }
    if (line.startsWith('#KODIPROP:')) {
      const kv = line.slice('#KODIPROP:'.length).trim()
      const eq = kv.indexOf('=')
      if (eq > 0) {
        const prop = kv.slice(0, eq).trim().toLowerCase(), value = kv.slice(eq + 1).trim()
        if (prop === 'inputstream.adaptive.manifest_type') manifestType = value.toLowerCase()
        if (prop === 'inputstream.adaptive.license_key') {
          if (/^https?:\/\//i.test(value)) licenseUrl = value.split('|')[0]
          for (const pair of value.split(',')) {
            const m = /^([0-9a-fA-F]{32})\s*:\s*([0-9a-fA-F]{32})/.exec(pair.trim())
            if (m) clearKeys[m[1].toLowerCase()] = m[2].toLowerCase()
          }
        }
      }
      continue
    }
    if (!line || line.startsWith('#') || !info) continue
    const inf = info; info = null
    if (!isHttp(line) || /youtube\.com|youtu\.be/i.test(line)) continue
    const comma = inf.indexOf(',', inf.lastIndexOf('"') + 1)
    let name = comma >= 0 ? inf.slice(comma + 1).replace(/\s*\[[^\]]*]/g, '').trim() : ''
    if (!name) continue
    const attr = (k) => { const m = new RegExp(k + '="([^"]*)"').exec(inf); return m ? m[1].trim() : '' }
    const c = channel(source, attr('tvg-id'), name, line, attr('group-title') || 'General', attr('tvg-logo'), headers, clearKeys, licenseUrl)
    if (c) {
      if (manifestType === 'mpd') c.dash = true
      out.push(c)
    }
  }
  return out
}

function parseJson(text, source) {
  let j
  try { j = JSON.parse(text) } catch { return [] }
  const out = []

  // 2nd source: top-level array of VOD objects.
  if (Array.isArray(j)) {
    for (const x of j) {
      if (!x || typeof x !== 'object') continue
      const c = channel(source, x.page_url || x.id || x.stream_url, x.title || x.name, x.stream_url || x.url, x.category, x.thumbnail || x.logo, {}, {})
      if (c) out.push(c)
    }
    return out
  }

  // Main source: { title, channels: [{ name, id, logo, category, url, headers, clear_keys }] }
  if (Array.isArray(j.channels)) {
    for (const x of j.channels) {
      if (!x || typeof x !== 'object') continue
      const url = x.url || x.stream_url || x.streamUrl
      const c = channel(source, x.id || x.page_url || url, x.name || x.title, url, x.category || x.group || x.language, x.logo || x.thumbnail, x.headers, x.clear_keys || x.clearKeys)
      if (c) out.push(c)
    }
    return out
  }

  // 5th source: sports matches with alpha/bravo server maps.
  if (Array.isArray(j.Matches)) {
    for (const m of j.Matches) {
      if (!m || typeof m !== 'object') continue
      const url = firstHttp(m.stream_url_alpha) || firstHttp(m.stream_url_bravo)
      const c = channel(source, m.match_id || m.match_url || url, m.title, url, 'Sports', m.cover_image, {}, clearKeyOf(m.drm_key))
      if (c) out.push(c)
    }
    return out
  }

  // 6th source: sports matches with streams + auto_streams.
  if (Array.isArray(j.matches)) {
    for (const m of j.matches) {
      if (!m || typeof m !== 'object') continue
      const auto = Object.values(m.auto_streams || {}).map((x) => x && x.streams).slice(0, 4)
      const url = firstHttp(m.streams) || firstHttp(auto)
      const c = channel(source, m.match_id || url, m.title, url, m.category || 'Sports', m.image, {}, {})
      if (c) out.push(c)
    }
    return out
  }

  return out
}

function parseFeed(text, source) {
  const t = String(text || '').trimStart()
  if (!t) return []
  if (t.startsWith('#EXTM3U')) return uniq(parseM3u(t, source))
  if (t.startsWith('{') || t.startsWith('[')) return uniq(parseJson(t, source))
  return []
}

async function readResponseLimited(r, max, tooLargeMessage) {
  if (!r.body) return Buffer.alloc(0)
  const reader = r.body.getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || !value.byteLength) continue
      total += value.byteLength
      if (total > max) {
        try { await reader.cancel() } catch { /* ignore */ }
        throw new Error(tooLargeMessage || 'response too large')
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    try { reader.releaseLock() } catch { /* ignore */ }
  }
  return Buffer.concat(chunks, total)
}

async function fetchText(url, max = MAX_FEED) {
  const u = new URL(String(url))
  if (u.protocol !== 'https:') throw new Error('not https')
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT)
  try {
    const r = await fetch(u.toString(), {
      signal: ctl.signal, redirect: 'follow',
      headers: { 'User-Agent': 'AniTV', Accept: 'application/json,text/plain,*/*' },
    })
    if (new URL(r.url).protocol !== 'https:') throw new Error('feed redirect is not https')
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const n = Number(r.headers.get('content-length') || 0)
    if (n > max) throw new Error('feed too large')
    const buf = await readResponseLimited(r, max, 'feed too large')
    return buf.toString('utf8')
  } finally { clearTimeout(timer) }
}

async function resolve(uri) {
  const token = String(uri || '').trim().replace(/^streambox:\/\/open\//i, '')
  if (!/^[0-9a-f]{32}$/i.test(token)) throw new Error('bad token')
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT)
  try {
    const r = await fetch(RESOLVER + '?token=' + token, {
      signal: ctl.signal,
      headers: { 'X-AniTV-App-Key': RESOLVER_KEY, 'User-Agent': 'AniTV', Accept: 'application/json' },
    })
    if (!r.ok) throw new Error('resolver HTTP ' + r.status)
    const j = await r.json()
    const u = String((j && j.url) || '').trim()
    if (!j || !j.ok || !isHttp(u)) throw new Error('resolver returned no URL')
    return u
  } finally { clearTimeout(timer) }
}

// Summarize token expiry across an M3U feed (one entry per #EXTINF block).
// Mirrors updates/failover/link-expiry-lib.js so desktop Source health can show link expiry.
function summarizeFeedExpiry(text) {
  const s = String(text || '')
  if (s.indexOf('#EXTINF') < 0) return null
  const now = Date.now()
  const epochMs = (v) => { const n = Number(v); if (!isFinite(n) || n <= 0) return 0; if (n >= 1e12) return Math.round(n); if (n >= 1e9) return Math.round(n * 1000); return 0 }
  const blocks = s.split(/(?=#EXTINF)/)
  if (blocks.length && blocks[0].indexOf('#EXTINF') === 0) blocks.unshift('')
  const entries = blocks.slice(1)
  let withExpiry = 0, valid = 0, expired = 0, soon = 0, minAt = 0, maxAt = 0
  const counts = Object.create(null)
  for (const raw of entries) {
    let block = raw
    try { block = decodeURIComponent(block) } catch { /* ignore */ }
    const exps = []
    let m
    const re = /~exp=(\d{9,14})/g
    while ((m = re.exec(block))) { const t = epochMs(m[1]); if (t) exps.push(t) }
    if (!exps.length) continue
    exps.sort((a, b) => a - b)
    withExpiry++
    const last = exps[exps.length - 1]
    if (last > now) { valid++; if (last - now <= 3600000) soon++ } else expired++
    if (!minAt || exps[0] < minAt) minAt = exps[0]
    if (last > maxAt) maxAt = last
    counts[last] = (counts[last] || 0) + 1
  }
  let dominantAt = 0, best = 0
  for (const k of Object.keys(counts)) if (counts[k] > best) { best = counts[k]; dominantAt = Number(k) }
  return { total: entries.length, withExpiry, valid, expired, soon, minAt, maxAt, dominantAt, checkedAt: now }
}

async function loadSource(source) {
  const url = isHttp(source.uri) ? source.uri.trim() : await resolve(source.uri)
  try { feedHosts.add(new URL(url).hostname) } catch { /* ignore */ }
  const text = await fetchText(url)
  const channels = parseFeed(text, source)
  if (!channels.length) throw new Error('no playable items')
  return { channels, expiry: summarizeFeedExpiry(text) }
}

function cacheFile() { return path.join(app.getPath('userData'), 'sources-cache-v1.json') }
function readCache() {
  try { const j = JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); return j && j.feeds ? j : null } catch { return null }
}
function writeCache(feeds) {
  try { fs.mkdirSync(path.dirname(cacheFile()), { recursive: true }); fs.writeFileSync(cacheFile(), JSON.stringify({ at: Date.now(), feeds })) } catch { /* cache is optional */ }
}

const cookieByHost = new Map()
const feedHosts = new Set()
function rememberCookies(feeds) {
  for (const feed of feeds || []) {
    for (const c of (feed && feed.channels) || []) {
      const cookie = c && c.headers && (c.headers.Cookie || c.headers.cookie)
      if (!cookie || !c.url) continue
      try { const u = new URL(c.url); if (u.protocol === 'https:') cookieByHost.set(u.hostname, String(cookie)) } catch { /* ignore */ }
    }
  }
}
function cookieFor(rawUrl) {
  try { return cookieByHost.get(new URL(String(rawUrl)).hostname) || '' } catch { return '' }
}

let pending = null
async function getSources(force) {
  const cached = readCache()
  if (!force && cached && Date.now() - Number(cached.at || 0) < CACHE_TTL) { rememberCookies(cached.feeds); return cached.feeds }
  if (pending) return pending
  pending = (async () => {
    const old = cached && cached.feeds ? cached.feeds : []
    const feeds = await Promise.all(SOURCES.map(async (source) => {
      try {
        const { channels, expiry } = await loadSource(source)
        console.log('[sources]', source.name, channels.length, expiry ? '(tokens ' + expiry.valid + '/' + expiry.total + ' valid)' : '')
        return { id: source.id, name: source.name, channels, expiry: expiry || null }
      } catch (e) {
        const previous = old.find((f) => f && f.id === source.id)
        console.warn('[sources]', source.name, 'failed:', e && e.message)
        return { id: source.id, name: source.name, channels: previous && previous.channels ? previous.channels : [], expiry: previous && previous.expiry ? previous.expiry : null, error: String((e && e.message) || 'unavailable') }
      }
    }))
    rememberCookies(feeds)
    // Cache only when at least one source refreshed successfully. If every
    // source failed, keep any older cache untouched so the next launch retries
    // instead of serving a failed/empty result for the full cache TTL.
    if (feeds.some((f) => f && !f.error)) writeCache(feeds)
    return feeds
  })().finally(() => { pending = null })
  return pending
}

function allowedHost(hostname) {
  const h = String(hostname || '').toLowerCase()
  return h === 'jio.com' || h.endsWith('.jio.com')
}

async function fetchBytes(payload) {
  const a = payload || {}
  let u
  try { u = new URL(String(a.url || '')) } catch { return { returnValue: false, errorText: 'bad URL' } }
  if (u.protocol !== 'https:' || !allowedHost(u.hostname)) return { returnValue: false, errorText: 'host not allowed' }
  const headers = {}
  const src = a.headers && typeof a.headers === 'object' ? a.headers : {}
  for (const k of Object.keys(src)) {
    if (/^(origin|host|content-length|connection)$/i.test(k)) continue
    headers[k] = String(src[k])
  }
  headers['User-Agent'] = 'plaYtv/7.1.8 (Linux;Android 11) ExoPlayerLib/1.3.1'
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 10_000)
  try {
    const r = await fetch(u.toString(), { signal: ctl.signal, headers, redirect: 'follow' })
    try {
      const final = new URL(r.url)
      if (final.protocol !== 'https:' || !allowedHost(final.hostname)) return { returnValue: false, errorText: 'redirect host not allowed' }
    } catch { return { returnValue: false, errorText: 'bad redirect' } }
    const buf = await readResponseLimited(r, 65536, 'response too large')
    return { returnValue: true, status: r.status, length: buf.length, base64: buf.toString('base64') }
  } catch (e) {
    return { returnValue: false, errorText: String((e && e.message) || 'fetch failed') }
  } finally { clearTimeout(timer) }
}

function normalizeFeed(text) {
  let j
  try { j = JSON.parse(text) } catch { return text }
  if (Array.isArray(j)) return text
  if (Array.isArray(j.channels) && j.channels.length && j.channels.every((x) => !x.url) && j.channels.some((x) => x.stream_url)) {
    return JSON.stringify({ channels: j.channels.filter((x) => x && (x.name || x.title) && isHttp(x.stream_url)).map((x) => ({ id: x.id || x.stream_url, name: x.name || x.title, url: x.stream_url, logo: x.logo || x.thumbnail || '', category: x.group || x.category || 'General' })) })
  }
  if (Array.isArray(j.Matches)) {
    return JSON.stringify({ channels: j.Matches.filter((x) => x && x.title).map((x) => ({ id: x.match_id || x.match_url || x.title, name: x.title, url: firstHttp(x.stream_url_alpha) || firstHttp(x.stream_url_bravo), logo: x.cover_image || '', category: 'Sports' })).filter((x) => isHttp(x.url)) })
  }
  if (Array.isArray(j.matches)) {
    return JSON.stringify({ channels: j.matches.filter((x) => x && x.title).map((x) => { const auto = Object.values(x.auto_streams || {}).map((a) => a && a.streams); return { id: x.match_id || x.title, name: x.title, url: firstHttp(x.streams) || firstHttp(auto), logo: x.image || '', category: x.category || 'Sports' } }).filter((x) => isHttp(x.url)) })
  }
  return text
}
/** Narrow desktop proxy for the patched TV frontend's source resolver/feed fetches.
 *  The TV code calls fetch() with User-Agent AniTV; the overlay routes only those
 *  requests here. No arbitrary renderer URL is accepted. */
async function proxyFetch(payload) {
  const a = payload || {}
  let u
  try { u = new URL(String(a.url || '')) } catch { return { ok: false, error: 'bad URL' } }
  if (u.protocol !== 'https:') return { ok: false, error: 'not https' }
  const resolverHost = new URL(RESOLVER).hostname
  const isResolver = u.hostname === resolverHost
  if (!isResolver && !feedHosts.has(u.hostname) && !cookieByHost.has(u.hostname)) {
    return { ok: false, error: 'host not allowed' }
  }
  const headers = {}
  const src = a.headers && typeof a.headers === 'object' ? a.headers : {}
  for (const k of Object.keys(src)) {
    if (/^(origin|host|content-length|connection)$/i.test(k)) continue
    headers[k] = String(src[k])
  }
  if (isResolver && !headers['X-AniTV-App-Key'] && !headers['x-anitv-app-key']) headers['X-AniTV-App-Key'] = RESOLVER_KEY
  if (!headers['User-Agent'] && !headers['user-agent']) headers['User-Agent'] = 'AniTV'
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT)
  try {
    const r = await fetch(u.toString(), { signal: ctl.signal, headers, redirect: 'follow' })
    let finalHost = ''
    try { finalHost = new URL(r.url).hostname } catch { /* ignore */ }
    if (finalHost && finalHost !== u.hostname) {
      if (!isResolver && !feedHosts.has(finalHost)) return { ok: false, error: 'redirect host not allowed' }
      if (!isResolver) feedHosts.add(finalHost)
    }
    const buf = await readResponseLimited(r, MAX_FEED, 'response too large')
    let text = buf.toString('utf8')
    if (!isResolver) text = normalizeFeed(text)
    if (isResolver) {
      try { const j = JSON.parse(text); if (j && j.url) feedHosts.add(new URL(String(j.url)).hostname) } catch { /* not a resolver reply */ }
    }
    return { ok: true, status: r.status, text, contentType: r.headers.get('content-type') || '' }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || 'fetch failed') }
  } finally { clearTimeout(timer) }
}

/* ------------------------------------------------------------------ *
 *  Desktop playback proxy (compatible with the TV helper-service URL
 *  format used by Ao(): /p/<token>/<base64url(headers)>/<upstream-url>).
 *
 *  Chromium forbids renderer code from setting Cookie / Referer / custom
 *  User-Agent and enforces CORS on media segments. The local main-process
 *  proxy forwards those headers and streams bytes for DASH/HLS playback.
 * ------------------------------------------------------------------ */
let playbackServer = null
let playbackInfo = null
const playbackTokens = new Map()
const PLAYBACK_UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const PLAYBACK_JSON_LIMIT = 32 * 1024 * 1024

function playbackHsToken (rawUrl) {
  const m = /(?:^|[?&])__hdnea__=([^&#]+)/.exec(String(rawUrl || ''))
  return m ? m[1] : ''
}
function rememberPlaybackToken (rawUrl) {
  try {
    const u = new URL(rawUrl)
    const t = playbackHsToken(rawUrl)
    if (t) playbackTokens.set(u.hostname.toLowerCase(), t)
  } catch { /* ignore */ }
}

function playbackHostAllowed (rawUrl) {
  try {
    // Test-only local media fixture opt-in (never enabled in normal runs).
    if (process.env.ASTRAX_TEST_LOCAL_MEDIA === '1' && /^http:\/\/(127\.0\.0\.1|localhost):\d+\//i.test(String(rawUrl || ''))) return true
    const u = new URL(rawUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
    if (!host) return false
    if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '::') return false
    // Loopback, "this network" and link-local (cloud metadata) stay blocked; private home-LAN hosts are
    // allowed so phone link-play / "Cast phone audio-video" (http://192.168.x.x / 10.x / 172.16-31.x) work.
    if (/^(127|0)\./.test(host) || /^169\.254\./.test(host)) return false
    if (/^(fc|fd|fe80):/i.test(host)) return false
    return true
  } catch { return false }
}

function decodePlaybackHeaders (part) {
  const out = {}
  try {
    const b64 = String(part || '').replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const obj = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out
    for (const k of Object.keys(obj)) {
      if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,80}$/.test(k)) continue
      const v = String(obj[k] == null ? '' : obj[k])
      if (!v || v.length > 4096 || /[\r\n]/.test(v)) continue
      out[k] = v
    }
  } catch { /* ignore malformed headers */ }
  return out
}

function dedupePlaybackUrl (rawUrl) {
  try {
    const qi = rawUrl.indexOf('?')
    if (qi < 0) return rawUrl
    const hi = rawUrl.indexOf('#', qi)
    const base = rawUrl.slice(0, qi)
    const query = rawUrl.slice(qi + 1, hi >= 0 ? hi : undefined)
    const hash = hi >= 0 ? rawUrl.slice(hi) : ''
    const seen = new Set()
    const kept = []
    for (const part of query.split('&')) {
      const key = part.split('=')[0]
      if ((key === '__hdnea__' || key === '__token__') && seen.has(key)) continue
      if (key === '__hdnea__' || key === '__token__') seen.add(key)
      kept.push(part)
    }
    return base + '?' + kept.join('&') + hash
  } catch { return rawUrl }
}

async function handlePlaybackRequest (req, res) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Lucifer-Final-Url',
    'Access-Control-Max-Age': '600',
  }
  const fail = (code, text) => {
    if (res.headersSent) { try { res.end() } catch {} ; return }
    try {
      res.writeHead(code, { ...cors, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(text || '')
    } catch { /* ignore */ }
  }
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      res.end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { fail(405, 'Method not allowed'); return }
    if (!playbackInfo) { fail(503, 'Proxy not ready'); return }
    const raw = String(req.url || '')
    const prefix = '/p/' + playbackInfo.token + '/'
    if (!raw.startsWith(prefix)) { fail(404, 'Not found'); return }
    const rest = raw.slice(prefix.length)
    const slash = rest.indexOf('/')
    if (slash <= 0) { fail(400, 'Bad proxy path'); return }
    const headerPart = rest.slice(0, slash)
    let target = rest.slice(slash + 1)
    if (!/^https?:\/\//i.test(target)) {
      try {
        const decoded = decodeURIComponent(target)
        if (/^https?:\/\//i.test(decoded)) target = decoded
      } catch { /* ignore */ }
    }
    if (!/^https?:\/\//i.test(target)) { fail(400, 'Bad target URL'); return }
    target = dedupePlaybackUrl(target)
    if (!playbackHostAllowed(target)) { fail(403, 'Host not allowed'); return }

    // Jio manifests redirect with an Akamai __hdnea__ token. Remember it per
    // host so follow-up manifests/segments without the query token are still
    // authorized (via Cookie and query) through this proxy.
    let targetHost = ''
    let targetOrigin = ''
    try { const tu = new URL(target); targetHost = tu.hostname.toLowerCase(); targetOrigin = tu.origin } catch { /* ignore */ }
    const ownToken = playbackHsToken(target)
    if (ownToken) playbackTokens.set(targetHost, ownToken)
    const authToken = ownToken || playbackTokens.get(targetHost) || ''
    let fetchTarget = target
    let extraAuthCookie = ''
    if (!ownToken && authToken) {
      fetchTarget = target + (target.indexOf('?') < 0 ? '?' : '&') + '__hdnea__=' + authToken
      extraAuthCookie = '__hdnea__=' + authToken
    }

    const enc = decodePlaybackHeaders(headerPart)
    const headers = {}
    for (const k of Object.keys(enc)) {
      if (/^(host|connection|content-length|transfer-encoding|upgrade|keep-alive|proxy-.*|sec-.*|accept-encoding|te|trailer|origin)$/i.test(k)) continue
      headers[k] = enc[k]
    }
    const lowerKeys = new Set(Object.keys(headers).map((k) => k.toLowerCase()))
    for (const k of ['range', 'if-range', 'if-none-match', 'if-modified-since', 'accept', 'accept-language']) {
      const v = req.headers[k]
      if (v && !lowerKeys.has(k)) { headers[k] = Array.isArray(v) ? v.join(', ') : String(v); lowerKeys.add(k) }
    }
    if (!lowerKeys.has('user-agent')) headers['User-Agent'] = PLAYBACK_UA
    // Never invent a Referer for Jio hosts: jiotvmblive.cdn.jio.com rejects
    // signed-cookie manifest/segment requests that carry a foreign Referer
    // (403). Only send headers that come from the feed / pipe metadata.
    headers['Accept-Encoding'] = 'identity'
    if (extraAuthCookie) {
      const ckKey = Object.keys(headers).find((k) => k.toLowerCase() === 'cookie')
      if (ckKey) {
        if (!String(headers[ckKey]).includes('__hdnea__')) headers[ckKey] = String(headers[ckKey]).replace(/;\s*$/, '') + '; ' + extraAuthCookie
      } else {
        headers.Cookie = extraAuthCookie
      }
    }

    const ctl = new AbortController()
    let timer = setTimeout(() => { try { ctl.abort() } catch {} }, 45000)
    const onClose = () => { try { ctl.abort() } catch {} }
    res.on('close', () => { if (!res.writableEnded) onClose() })
    let upstream
    try {
      upstream = await fetch(fetchTarget, { method: req.method, headers, redirect: 'manual', signal: ctl.signal })
    } catch (e) {
      clearTimeout(timer)
      fail(502, 'Upstream failed: ' + String((e && e.message) || e))
      return
    }
    clearTimeout(timer); timer = null

    // Preserve redirects to the caller as proxy URLs so relative segment and
    // variant URLs resolve against the final upstream host/path (for example
    // sflex.fun manifests redirecting to jiotvpllive.cdn.jio.com).
    if (upstream.status >= 300 && upstream.status < 400) {
      const loc = upstream.headers.get('location')
      try { if (upstream.body) upstream.body.cancel() } catch {}
      if (loc) {
        let next = ''
        try { next = dedupePlaybackUrl(new URL(loc, fetchTarget).toString()) } catch { next = '' }
        if (!next || !playbackHostAllowed(next)) { fail(403, 'Redirect host not allowed'); return }
        rememberPlaybackToken(next)
        const redirectPath = '/p/' + playbackInfo.token + '/' + headerPart + '/' + encodeURI(next)
        res.writeHead(302, { ...cors, Location: redirectPath, 'X-Lucifer-Final-Url': next, 'Cache-Control': 'no-store' })
        res.end()
        return
      }
    }

    const outHeaders = { ...cors, 'Cache-Control': 'no-store', 'X-Lucifer-Final-Url': fetchTarget }
    for (const k of ['content-type', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
      const v = upstream.headers.get(k)
      if (v) outHeaders[k] = v
    }
    const compressed = !!upstream.headers.get('content-encoding')
    if (!compressed) {
      const cl = upstream.headers.get('content-length')
      if (cl) outHeaders['content-length'] = cl
    }
    const ct = (upstream.headers.get('content-type') || '').toLowerCase()
    const noRange = upstream.status !== 206 && !upstream.headers.get('content-range') && !req.headers.range
    let targetPath = ''
    try { targetPath = new URL(target).pathname.toLowerCase() } catch { /* ignore */ }
    const mediaExt = /\.(mp4|m4s|m4a|m4v|webm|ts|aac|mp3|ogg|wav|vtt|srt|mpd|m3u8|m3u|key|pkey|jpg|jpeg|png|gif|webp|svg)$/.test(targetPath)
    const binaryCt = /^(video|audio|image)\//.test(ct) || /dash\+xml|mpegurl|x-mpegurl/.test(ct)
    const maybeJson = noRange && !mediaExt && !binaryCt
    if (req.method === 'HEAD') {
      res.writeHead(upstream.status, outHeaders)
      res.end()
      try { if (upstream.body) upstream.body.cancel() } catch {}
      return
    }
    // JSON-like responses may need feed normalisation. Buffer at most
    // PLAYBACK_JSON_LIMIT bytes (regardless of declared Content-Length, so
    // chunked or compressed replies cannot grow memory without bound); larger
    // bodies stream whatever was buffered plus the remainder.
    if (maybeJson && upstream.body) {
      const reader = upstream.body.getReader()
      const chunks = []
      let total = 0
      let done = false
      let overflow = null
      try {
        for (;;) {
          const r = await reader.read()
          if (r.done) { done = true; break }
          if (res.destroyed) { try { reader.cancel() } catch {} ; return }
          if (!r.value || !r.value.byteLength) continue
          if (total + r.value.byteLength > PLAYBACK_JSON_LIMIT) {
            overflow = Buffer.from(r.value)
            break
          }
          const b = Buffer.from(r.value)
          chunks.push(b)
          total += b.length
        }
      } catch {
        fail(500, 'Proxy error')
        return
      }
      if (done) {
        const buf = Buffer.concat(chunks, total)
        let text = buf.toString('utf8')
        if (buf.length <= MAX_FEED) text = normalizeFeed(text)
        outHeaders['content-length'] = Buffer.byteLength(text)
        res.writeHead(upstream.status, outHeaders)
        res.end(text)
        return
      }
      delete outHeaders['content-length']
      res.writeHead(upstream.status, outHeaders)
      for (const b of chunks) res.write(b)
      if (overflow) res.write(overflow)
      try {
        for (;;) {
          const r = await reader.read()
          if (r.done) break
          if (res.destroyed) { try { reader.cancel() } catch {} ; break }
          res.write(Buffer.from(r.value))
        }
      } catch { /* aborted or upstream error */ }
      try { res.end() } catch {}
      return
    }
    // Streaming media / manifests. Drop Content-Length when fetch may have
    // decoded the body; chunked transfer is accepted by hls.js and Shaka.
    delete outHeaders['content-length']
    res.writeHead(upstream.status, outHeaders)
    if (!upstream.body) { res.end(); return }
    const reader = upstream.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (res.destroyed) { try { reader.cancel() } catch {} ; break }
        res.write(Buffer.from(value))
      }
    } catch { /* aborted or upstream error */ }
    try { res.end() } catch {}
  } catch { fail(500, 'Proxy error') }
}

async function startPlaybackProxy () {
  if (playbackServer && playbackInfo) return playbackInfo
  const token = crypto.randomBytes(18).toString('base64url')
  const server = http.createServer((req, res) => { void handlePlaybackRequest(req, res) })
  server.keepAliveTimeout = 30000
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  playbackServer = server
  playbackInfo = { returnValue: true, port, token }
  return playbackInfo
}
function playbackProxyInfo () { return playbackInfo }

module.exports = { getSources, fetchBytes, proxyFetch, cookieFor, startPlaybackProxy, playbackProxyInfo, normalizeFeed, SOURCES, parseM3u, summarizeFeedExpiry }
