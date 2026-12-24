#!/usr/bin/env node
'use strict'
/*
 * Builds updates/epg/epg-india.json — a compact EPG index for the free
 * (iptv-org) Indian channel playlist used by Lucifer AstraX on every platform.
 *
 * Sources are public XMLTV guides:
 *   - Open-EPG India (https://www.open-epg.com/files/india.xml.gz)
 *   - OTT EPG / JioTV (https://raw.githubusercontent.com/mitthu786/tvepg/main/epg.xml.gz)
 *   - BDIX-IPTV EPG (https://raw.githubusercontent.com/saeidrahmanbd/BDIX-IPTV/main/epg/epg.xml)
 *   - IPTV-EPG.org India (https://iptv-epg.org/files/epg-in.xml.gz)
 *
 * Usage: node updates/epg/build-epg.cjs
 * Output: updates/epg/epg-india.json
 */
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

const PLAYLIST_URL = 'https://iptv-org.github.io/iptv/countries/in.m3u'
const SOURCES = [
  { name: 'open-epg', url: 'https://www.open-epg.com/files/india.xml.gz', gz: true },
  { name: 'tvepg', url: 'https://raw.githubusercontent.com/mitthu786/tvepg/main/epg.xml.gz', gz: true },
  { name: 'bdix', url: 'https://raw.githubusercontent.com/saeidrahmanbd/BDIX-IPTV/main/epg/epg.xml', gz: false },
  { name: 'iptv-epg', url: 'https://iptv-epg.org/files/epg-in.xml.gz', gz: true },
]
const OUT = path.join(__dirname, 'epg-india.json')
const NOW = process.env.EPG_NOW ? Date.parse(process.env.EPG_NOW) : Date.now()
const WINDOW_PAST_MS = 4 * 3600 * 1000
const WINDOW_FUTURE_MS = 40 * 3600 * 1000

function log(...a) { console.log('[epg]', ...a) }

function decodeXml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
}

function cleanText(s, max) {
  const t = decodeXml(s).replace(/\s+/g, ' ').trim()
  return max && t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t
}

function normId(v) {
  return String(v || '').trim().toLowerCase().replace(/@[^@]*$/, '').replace(/[^a-z0-9]+/g, '')
}

function normName(v) {
  return cleanText(v)
    .toLowerCase()
    .replace(/^in\s*-\s*/i, '')
    .replace(/\.in$/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(uhd|fhd|hd|sd|4k|1080p|720p|576p|480p|360p)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, '')
}

function parseXmltvTime(raw) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*([+-])(\d{2})(\d{2}))?$/.exec(String(raw || '').trim())
  if (!m) return NaN
  const [, y, mo, d, h, mi, se = '00', sign, oh = '00', om = '00'] = m
  let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se)
  if (sign) {
    const off = (+oh * 60 + +om) * 60000
    ms -= sign === '+' ? off : -off
  }
  return ms
}

function parseAttrs(raw) {
  const out = {}
  const re = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g
  let m
  while ((m = re.exec(String(raw || '')))) out[m[1].toLowerCase()] = m[2]
  return out
}

function parseXmltv(xml, sourceName) {
  const channels = []
  const channelRe = /<channel\b([^>]*)>([\s\S]*?)<\/channel>/g
  let m
  while ((m = channelRe.exec(xml))) {
    const attrs = parseAttrs(m[1])
    if (!attrs.id) continue
    const names = []
    const dnRe = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/g
    let n
    while ((n = dnRe.exec(m[2]))) {
      const name = cleanText(n[1])
      if (name) names.push(name)
    }
    channels.push({ id: attrs.id, names })
  }

  const byId = new Map()
  const progs = new Map()
  const progRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g
  const minStart = NOW - WINDOW_PAST_MS
  const maxStart = NOW + WINDOW_FUTURE_MS
  let count = 0
  while ((m = progRe.exec(xml))) {
    const attrs = parseAttrs(m[1])
    const ch = attrs.channel
    if (!ch) continue
    const start = parseXmltvTime(attrs.start)
    const end = parseXmltvTime(attrs.stop)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    if (end < minStart || start > maxStart) continue
    const body = m[2]
    const titleM = /<title\b[^>]*>([\s\S]*?)<\/title>/.exec(body)
    const title = cleanText(titleM ? titleM[1] : '', 160)
    if (!title) continue
    let list = progs.get(ch)
    if (!list) { list = []; progs.set(ch, list) }
    list.push([Math.floor(start / 1000), Math.floor(end / 1000), title])
    count++
  }

  const entries = []
  for (const ch of channels) {
    const list = progs.get(ch.id)
    if (!list || !list.length) continue
    list.sort((a, b) => a[0] - b[0])
    // Drop exact duplicate slots (same start/end/title) and overlapping duplicates.
    const clean = []
    for (const p of list) {
      const prev = clean[clean.length - 1]
      if (prev && prev[0] === p[0] && prev[1] === p[1] && prev[2] === p[2]) continue
      clean.push(p)
    }
    entries.push({ source: sourceName, id: ch.id, names: ch.names, programmes: clean })
  }
  log(sourceName, 'channels', entries.length, 'programmes in window', count)
  return entries
}

async function fetchBuffer(url, gz) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 120000)
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'LuciferAstraX-EPG/1.0' } })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const buf = Buffer.from(await res.arrayBuffer())
    return gz ? zlib.gunzipSync(buf) : buf
  } finally { clearTimeout(timer) }
}

function parsePlaylist(text) {
  const out = []
  const lines = String(text || '').split(/\r?\n/)
  let pending = null
  for (const line of lines) {
    if (line.startsWith('#EXTINF')) {
      const idM = /tvg-id="([^"]*)"/i.exec(line)
      const comma = line.lastIndexOf(',')
      const name = comma >= 0 ? line.slice(comma + 1).trim() : ''
      pending = { tvgId: idM ? idM[1].trim() : '', name }
    } else if (line.trim() && !line.startsWith('#') && pending) {
      out.push(pending)
      pending = null
    }
  }
  return out
}

async function main() {
  const playlistText = (await fetchBuffer(PLAYLIST_URL, false)).toString('utf8')
  const playlist = parsePlaylist(playlistText)
  log('playlist channels', playlist.length)

  const playlistKeys = new Set()
  for (const ch of playlist) {
    const id = normId(ch.tvgId)
    const name = normName(ch.name)
    if (id) playlistKeys.add('id:' + id)
    if (name) playlistKeys.add('name:' + name)
  }

  const results = await Promise.allSettled(SOURCES.map(async (s) => {
    try {
      const buf = await fetchBuffer(s.url, s.gz)
      const text = buf.toString('utf8')
      return parseXmltv(text, s.name)
    } catch (e) {
      log('source failed', s.name, e.message)
      return []
    }
  }))
  const entries = []
  for (const r of results) if (r.status === 'fulfilled') entries.push(...r.value)
  if (!entries.length) throw new Error('No EPG source produced programmes')

  // Pick the richest programme list per (source channel entry); then map keys.
  const bestByKey = new Map()
  function consider(key, entry) {
    if (!key || key === 'id:' || key === 'name:') return
    if (entry.source !== 'tvepg' && !playlistKeys.has(key)) return
    const prev = bestByKey.get(key)
    if (!prev || entry.programmes.length > prev.programmes.length) bestByKey.set(key, entry)
  }
  for (const e of entries) {
    const id = normId(e.id)
    if (id) consider('id:' + id, e)
    for (const n of e.names) {
      const nn = normName(n)
      if (nn) consider('name:' + nn, e)
    }
  }

  const channels = []
  const indexByEntry = new Map()
  const keys = {}
  for (const [key, entry] of bestByKey) {
    let idx = indexByEntry.get(entry)
    if (idx === undefined) {
      idx = channels.length
      indexByEntry.set(entry, idx)
      channels.push({ n: entry.names[0] || entry.id, p: entry.programmes })
    }
    keys[key] = idx
  }

  // Ensure every playlist channel lookup key resolves via normalised variants.
  // (Keys already include all matched id:/name: aliases.)
  const matchedPlaylist = new Set()
  for (const ch of playlist) {
    const id = normId(ch.tvgId)
    const name = normName(ch.name)
    if ((id && keys['id:' + id] != null) || (name && keys['name:' + name] != null)) matchedPlaylist.add(ch.tvgId + '|' + ch.name)
  }

  const data = {
    schema: 1,
    generatedAt: new Date(NOW).toISOString(),
    source: 'open-epg + tvepg + bdix + iptv-epg',
    channels,
    keys,
  }
  const json = JSON.stringify(data)
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, json + '\n')
  const totalProgs = channels.reduce((n, c) => n + c.p.length, 0)
  log('matched playlist channels', matchedPlaylist.size, 'of', playlist.length)
  log('wrote', OUT, json.length, 'bytes;', channels.length, 'channels;', totalProgs, 'programmes')
}

main().catch((e) => { console.error('[epg] build failed:', e && e.message || e); process.exit(1) })
