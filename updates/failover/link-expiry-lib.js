/* ------------------------------------------------------------------ *
 *  Link Expiry (shared TV / Desktop overlay helper)
 *  Reads token expiry from stream/playlist URLs, cookies, headers and JWT
 *  payloads (for example Jio/Akamai `__hdnea__=st=..~exp=1798627686~..`
 *  or `?expires=...`) and summarizes expiry tokens inside M3U feeds.
 *  Exposes window.__luciferLinkExpiry (no network calls, no storage).
 * ------------------------------------------------------------------ */
;(function (root) {
  'use strict'
  var SOON_MS = 60 * 60 * 1000

  function epochMs(v) {
    var n = Number(v)
    if (!isFinite(n) || n <= 0) return 0
    if (n >= 1e14) return Math.round(n / 1000)       // microseconds
    if (n >= 1e12) return Math.round(n)              // milliseconds
    if (n >= 1e9) return Math.round(n * 1000)        // seconds
    return 0
  }
  function dateMs(v) {
    var s = String(v == null ? '' : v).trim()
    if (!s) return 0
    if (/^\d{9,13}$/.test(s)) return epochMs(s)
    var t = Date.parse(s)
    if (isFinite(t) && t > 0) return t
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s)
    if (m) { t = Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + (m[6] || '00') + 'Z'); if (isFinite(t)) return t }
    return 0
  }
  function decodeText(s) {
    s = String(s == null ? '' : s)
    for (var i = 0; i < 2; i++) { try { var d = decodeURIComponent(s.replace(/\+/g, '%20')); if (d === s) break; s = d } catch (e) { break } }
    return s
  }
  function b64urlJson(part) {
    try {
      var b = String(part).replace(/-/g, '+').replace(/_/g, '/')
      while (b.length % 4) b += '='
      var json = typeof atob === 'function' ? decodeURIComponent(escape(atob(b))) : Buffer.from(b, 'base64').toString('utf8')
      return JSON.parse(json)
    } catch (e) { return null }
  }
  // Returns all expiry timestamps (ms) found in a string, sorted ascending.
  function findAll(text) {
    var s = decodeText(text == null ? '' : text)
    if (!s) return []
    var out = []
    var m
    var reAkamai = /~exp=(\d{9,14})/g
    while ((m = reAkamai.exec(s))) { var t = epochMs(m[1]); if (t) out.push({ at: t, kind: 'token' }) }
    var reNamed = /(?:^|[?&;,\s"'~])(?:expires?|expiry|expiration|valid_until|validuntil|token_exp|tokenexp|exp)=([^&;,"'\s~]+)/gi
    while ((m = reNamed.exec(s))) {
      var raw = m[1]
      var t2 = /^\d{9,14}$/.test(raw) ? epochMs(raw) : dateMs(raw)
      if (t2) out.push({ at: t2, kind: 'param' })
    }
    var reJwt = /eyJ[A-Za-z0-9_-]{6,}\.(eyJ[A-Za-z0-9_-]{6,})\.[A-Za-z0-9_-]{4,}/g
    while ((m = reJwt.exec(s))) {
      var j = b64urlJson(m[1])
      if (j && j.exp) { var t3 = epochMs(j.exp); if (t3) out.push({ at: t3, kind: 'jwt' }) }
    }
    out.sort(function (a, b) { return a.at - b.at })
    return out
  }
  function fmt(ms) {
    if (!ms) return '\u2014'
    try {
      return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
    } catch (e) { return new Date(ms).toISOString().slice(0, 16).replace('T', ' ') }
  }
  function duration(ms) {
    ms = Math.abs(ms)
    var mins = Math.floor(ms / 60000)
    if (mins < 1) return '<1 min'
    if (mins < 60) return mins + ' min'
    var h = Math.floor(mins / 60), m = mins % 60
    if (h < 24) return h + 'h' + (m ? ' ' + m + 'm' : '')
    var d = Math.floor(h / 24), hh = h % 24
    return d + 'd' + (hh ? ' ' + hh + 'h' : '')
  }
  function leftText(left) { return left > 0 ? 'in ' + duration(left) : 'expired ' + duration(left) + ' ago' }
  function statusOf(at, now) {
    if (!at) return 'none'
    now = now || Date.now()
    if (at <= now) return 'expired'
    if (at - now <= SOON_MS) return 'soon'
    return 'valid'
  }
  // Info for one link (URL + optional headers/cookies string or object).
  function info(url, headers) {
    var text = String(url == null ? '' : url)
    if (headers) {
      if (typeof headers === 'string') text += ' ' + headers
      else if (typeof headers === 'object') {
        try { Object.keys(headers).forEach(function (k) { var v = headers[k]; if (v != null && typeof v !== 'object') text += ' ' + k + '=' + v }) } catch (e) { /* ignore */ }
      }
    }
    var all = findAll(text)
    if (!all.length) return { at: 0, status: 'none', kind: '', text: 'No expiry in link', short: 'no expiry' }
    var last = all[all.length - 1]
    var now = Date.now()
    var status = statusOf(last.at, now)
    return {
      at: last.at, first: all[0].at, status: status, kind: last.kind, count: all.length,
      text: fmt(last.at) + ' \u00b7 ' + leftText(last.at - now),
      short: status === 'expired' ? 'expired ' + duration(last.at - now) + ' ago' : 'in ' + duration(last.at - now),
    }
  }
  function infoText(inf) {
    if (!inf || inf.status === 'none' || !inf.at) return 'Expiry: not in this link'
    if (inf.status === 'expired') return '\u26a0 Expired: ' + inf.text
    if (inf.status === 'soon') return '\u23f3 Expires soon: ' + inf.text
    return 'Expires: ' + inf.text
  }
  // Summarize token expiry across an M3U playlist (one entry per #EXTINF block).
  function summarizeFeed(text) {
    var s = String(text == null ? '' : text)
    if (s.indexOf('#EXTINF') < 0) return null
    var blocks = s.split(/(?=#EXTINF)/)
    if (blocks.length && blocks[0].indexOf('#EXTINF') === 0) blocks.unshift('')
    var entries = blocks.slice(1)
    var now = Date.now()
    var total = entries.length, withExpiry = 0, valid = 0, expired = 0, soon = 0
    var minAt = 0, maxAt = 0
    var counts = Object.create(null)
    for (var i = 0; i < entries.length; i++) {
      var all = findAll(entries[i])
      if (!all.length) continue
      withExpiry++
      var last = all[all.length - 1].at
      var first = all[0].at
      if (last > now) { valid++; if (last - now <= SOON_MS) soon++ } else expired++
      if (!minAt || first < minAt) minAt = first
      if (last > maxAt) maxAt = last
      counts[last] = (counts[last] || 0) + 1
    }
    var dominantAt = 0, best = 0
    Object.keys(counts).forEach(function (k) { if (counts[k] > best) { best = counts[k]; dominantAt = Number(k) } })
    return { total: total, withExpiry: withExpiry, valid: valid, expired: expired, soon: soon, minAt: minAt, maxAt: maxAt, dominantAt: dominantAt, checkedAt: now }
  }
  function summaryStatus(sum) {
    if (!sum || !sum.total) return 'none'
    if (!sum.withExpiry) return 'none'
    if (sum.expired >= sum.valid && sum.expired > 0) return 'expired'
    if (sum.expired > 0 || sum.soon > 0) return 'soon'
    return 'valid'
  }
  // Human line for a source card. tokenSource=true for StreamBox 32-char tokens.
  function summaryText(sum, tokenSource) {
    if (!sum || !sum.total) {
      return tokenSource
        ? 'Expiry: not provided by StreamBox resolver \u2014 EXPIRED ID is shown only when it gets rejected.'
        : 'Expiry: no playlist token info yet.'
    }
    if (!sum.withExpiry) {
      return 'Expiry: no expiry token found in this playlist (' + sum.total + ' channels).'
    }
    var now = Date.now()
    if (sum.expired > 0 && sum.valid === 0) {
      return '\u26a0 All ' + totalLab(sum) + ' expired (latest ' + fmt(sum.maxAt) + ') \u2014 refresh source.'
    }
    if (sum.expired > 0) {
      return '\u26a0 ' + sum.expired + ' of ' + totalLab(sum) + ' \u00b7 ' + sum.valid + ' valid till ' + fmt(sum.maxAt) + ' (' + leftText(sum.maxAt - now) + ') \u2014 refresh source.'
    }
    var tail = sum.soon > 0 ? ' \u00b7 expiring soon' : ''
    return '\u23f1 Token expiry: all ' + totalLab(sum) + ' \u00b7 valid till ' + fmt(sum.dominantAt || sum.maxAt) + ' (' + leftText((sum.dominantAt || sum.maxAt) - now) + ')' + tail
  }
  function totalLab(sum) { return sum.withExpiry >= sum.total ? sum.total + ' channel tokens' : sum.withExpiry + '/' + sum.total + ' channel tokens' }
  function summaryStatusFor(source) { return summaryStatus(source) }

  var api = {
    findAll: findAll, info: info, infoText: infoText, summarizeFeed: summarizeFeed,
    summaryStatus: summaryStatus, summaryText: summaryText, fmt: fmt, leftText: leftText,
    epochMs: epochMs, dateMs: dateMs, SOON_MS: SOON_MS,
  }
  try { root.__luciferLinkExpiry = api } catch (e) { /* ignore */ }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this))
