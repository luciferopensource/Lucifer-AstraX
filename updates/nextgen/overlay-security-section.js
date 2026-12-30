/* ------------------------------------------------------------------ *
 *  Next-Gen Extra — Security Hardening
 *  M3U / URL safety scanner, open-redirect + unsafe-link warnings,
 *  source permission review and a local blocklist guard.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferSecurity) return
  var NS = 'security'
  var prefs = Object.assign({ blockUnsafe: false, confirmRedirects: true }, NG.load(NS, {}))
  if (!Array.isArray(prefs.blocked)) prefs.blocked = []
  var stats = { urls: 0, m3u: 0, catalog: 0, blockedHits: 0, sourcesReviewed: 0, warnings: 0 }
  var SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'rb.gy', 'cutt.ly', 'is.gd', 'shorturl.at', 'rebrand.ly', 'ow.ly', 'buff.ly']
  var BAD_TLDS = ['.xyz', '.top', '.click', '.work', '.gq', '.tk', '.ml', '.cf', '.buzz', '.loan', '.rest', '.cam']
  function save() { NG.save(NS, prefs) }
  function hostEnds(host, list) { host = String(host || '').toLowerCase(); return list.some(function (d) { return host === d || host.slice(-(d.length + 1)) === '.' + d }) }
  function scanUrl(url, opts) {
    opts = opts || {}; stats.urls++
    var raw = String(url == null ? '' : url).trim(), flags = {}, reasons = [], score = 0
    if (!raw) return { risk: 'high', score: 100, reasons: ['Empty URL'], flags: { invalid: true }, url: raw, host: '', https: false }
    if (/^(javascript|data|file|blob|vbscript):/i.test(raw)) { stats.warnings++; return { risk: 'high', score: 100, reasons: ['Dangerous / unsupported scheme: ' + raw.slice(0, 24) + '…'], flags: { dangerousScheme: true }, url: raw, host: '', https: false } }
    if (!/^https?:\/\//i.test(raw)) { stats.warnings++; if (opts.tolerantLocal) return { risk: 'warn', score: 24, reasons: ['Non-HTTP source (local / other scheme)'], flags: { otherScheme: true }, url: raw, host: '', https: false }; return { risk: 'high', score: 90, reasons: ['Only http(s) links allowed'], flags: { badScheme: true }, url: raw, host: '', https: false } }
    var u; try { u = new URL(raw) } catch (e) { stats.warnings++; return { risk: 'high', score: 80, reasons: ['Malformed URL'], flags: { malformed: true }, url: raw, host: '', https: false } }
    var lower = raw.toLowerCase(), host = String(u.hostname || '').toLowerCase(), https = u.protocol === 'https:'
    if (!https) { flags.http = true; score += 20; reasons.push('Unencrypted HTTP link') }
    if (u.username || u.password) { flags.credentials = true; score += 45; reasons.push('Embedded username/password in URL') }
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.indexOf(':') >= 0 && /^\[?[0-9a-f:]+\]?$/.test(host)) { flags.ipLiteral = true; score += 15; reasons.push('IP-literal host (no domain name)') }
    if (hostEnds(host, SHORTENERS)) { flags.shortener = true; score += 28; reasons.push('URL shortener hides the real destination') }
    if (BAD_TLDS.some(function (t) { return host.slice(-t.length) === t })) { flags.suspiciousTld = true; score += 12; reasons.push('Suspicious top-level domain: ' + host.slice(host.lastIndexOf('.'))) }
    if (/\.mpd(\?|$)/i.test(raw) || /(clearkey|widevine|playready|fairplay|license|drm)/i.test(lower)) { flags.drm = true; score += 70; reasons.push('DRM / ClearKey / DASH link — blocked by streaming policy') }
    var redir = []; try { u.searchParams.forEach(function (v, k) { if (/^(url|redirect|redirect_uri|goto|next|target|r|dest|destination)$/i.test(k) && /^https?:\/\//i.test(String(v || ''))) redir.push(k) }) } catch (e) { }
    var redirRx = /[?&](url|redirect|goto|next|target|dest)=https?%3a|https?:\/\//i
    if (!redir.length && /[?&](url|redirect|redirect_uri|goto|next)=https?:\/\//i.test(raw)) redir.push('redirect')
    if (redir.length) { flags.redirect = true; score += 22; reasons.push('Open redirect parameter: ' + redir.join(', ')) }
    if (/__hdnea__|[?&](token|exp|expires|sig|signature|hdnts)=/i.test(raw)) flags.tokenLink = true
    if (/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(lower) && !flags.ipLiteral) flags.embeddedIp = true
    score = Math.min(100, score)
    var risk = score >= 45 ? 'high' : (score >= 15 ? 'warn' : 'safe')
    if (risk !== 'safe') stats.warnings++
    return { risk: risk, score: score, reasons: reasons, flags: flags, url: raw, host: host, https: https, scheme: u.protocol.replace(':', '') }
  }
  function parseM3UEntries(text) {
    var out = [], lines = String(text || '').split(/\r?\n/), name = ''
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim(); if (!line) continue
      if (line.indexOf('#EXTINF') === 0) { name = line.slice(line.lastIndexOf(',') + 1).trim() || 'Channel'; continue }
      if (line.charAt(0) === '#') continue
      out.push({ name: name || ('Channel ' + (out.length + 1)), url: line }); name = ''
    }
    return out
  }
  function scanM3U(text) {
    stats.m3u++
    var entries = parseM3UEntries(text), items = [], safe = 0, warn = 0, high = 0
    entries.forEach(function (e) { var sc = scanUrl(e.url); sc.name = e.name; items.push(sc); if (sc.risk === 'safe') safe++; else if (sc.risk === 'warn') warn++; else high++ })
    return { total: entries.length, safe: safe, warn: warn, high: high, allowed: safe + warn, failed: high, items: items, risky: items.filter(function (x) { return x.risk !== 'safe' }).slice(0, 20) }
  }
  function catalogUrls() {
    var urls = [], seen = {}, C = window.__v && window.__v.Catalog; if (!C) return urls
    function add(u) { u = String(u || ''); if (!u || seen[u]) return; seen[u] = 1; urls.push(u) }
    ;['freeChannels', 'playableChannels'].forEach(function (fn) { try { var arr = typeof C[fn] === 'function' ? C[fn]() : null; if (Array.isArray(arr)) arr.forEach(function (c) { if (!c) return; if (c.url) add(c.url); if (c.__srcMap) Object.keys(c.__srcMap).forEach(function (k) { try { add(c.__srcMap[k].url) } catch (e) { } }) }) } catch (e) { } })
    return urls
  }
  function scanCatalog() {
    stats.catalog++; var urls = catalogUrls().slice(0, 3000), safe = 0, warn = 0, high = 0, risky = []
    urls.forEach(function (u) { var sc = scanUrl(u); if (sc.risk === 'safe') safe++; else if (sc.risk === 'warn') warn++; else high++; if (sc.risk !== 'safe' && risky.length < 20) risky.push({ url: u.slice(0, 110), risk: sc.risk, reasons: sc.reasons.slice(0, 2) }) })
    return { scanned: urls.length, safe: safe, warn: warn, high: high, risky: risky }
  }
  function sources() { try { var a = window.__luciferSourceApi; if (a && typeof a.list === 'function') { var l = a.list(); if (Array.isArray(l)) return l } } catch (e) { } return [] }
  function reviewSources() {
    stats.sourcesReviewed++; var list = sources()
    return list.map(function (s) {
      var raw = String(s.uri || ''), sc = scanUrl(raw, { tolerantLocal: true })
      var scheme = /^https:/i.test(raw) ? 'https' : (/^http:/i.test(raw) ? 'http' : 'other')
      var notes = sc.reasons.slice()
      if (sc.flags.credentials) notes.push('Credentials URL me hain — source share karte waqt leak ho sakte hain')
      if (sc.flags.drm) notes.push('DRM/ClearKey source DVR/recording policy se block hoga')
      return { id: String(s.id || ''), name: String(s.name || s.id || 'Source'), host: sc.host || 'local', scheme: scheme, risk: sc.risk, score: sc.score, flags: sc.flags, reasons: notes }
    })
  }
  function normalizeBlock(url) { return String(url || '').trim() }
  function blockUrl(url) { url = normalizeBlock(url); if (!url) return false; if (prefs.blocked.indexOf(url) < 0) prefs.blocked.push(url); save(); return true }
  function unblockUrl(url) { url = normalizeBlock(url); var before = prefs.blocked.length; prefs.blocked = prefs.blocked.filter(function (x) { return x !== url }); save(); return prefs.blocked.length < before }
  function isBlocked(url) { url = normalizeBlock(url); if (prefs.blocked.indexOf(url) >= 0) { stats.blockedHits++; return true } if (prefs.blockUnsafe && scanUrl(url).risk === 'high') { stats.blockedHits++; return true } return false }
  function guardUrl(url) { var sc = scanUrl(url), blocked = isBlocked(url); return { allowed: !blocked && (sc.risk !== 'high' || !prefs.blockUnsafe), risk: sc.risk, score: sc.score, reasons: sc.reasons, blocked: blocked, scan: sc } }
  function confirmRedirect(fromUrl, toUrl) {
    var fromHost = '', toHost = ''; try { fromHost = new URL(fromUrl).hostname } catch (e) { }
    try { if (toUrl) toHost = new URL(toUrl, fromUrl).hostname } catch (e) { }
    var cross = !!toHost && toHost !== fromHost
    return { ok: true, crossHost: cross, fromHost: fromHost, toHost: toHost, needsConfirm: cross && !!prefs.confirmRedirects, message: cross ? ('Redirect ' + fromHost + ' → ' + toHost + ' (naya host)') : 'Same-host redirect' }
  }
  function setPref(k, v) { if (k in prefs) { prefs[k] = !!v; save() } return Object.assign({}, prefs) }

  NG.definePanel('security', {
    kicker: 'LUCIFER ASTRAX · SECURITY SCANNER', width: '1020px', title: 'Security Hardening',
    lead: 'M3U / URL safety scanner, unsafe redirect warnings, source permission review aur local blocklist guard.',
    tabs: function () { return [['scan', '🛡️ Scan URL / M3U'], ['catalog', '📡 Catalog & Sources'], ['blocklist', '⛔ Blocklist']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'scan'
      if (tab === 'catalog') renderCatalog(host); else if (tab === 'blocklist') renderBlock(host); else renderScan(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function badgeFor(risk) { return risk === 'safe' ? 'good' : risk === 'warn' ? 'warn' : 'bad' }
  function renderScan(host) {
    host.appendChild(NG.el('div', 'vs-ng-note', 'URL ya M3U playlist paste karke scan karein — http, credentials, shortener, suspicious TLD, redirects, DRM / ClearKey flags.'))
    var url = NG.el('input', 'vs-ng-input'); url.type = 'text'; url.id = 'ngSecUrl'; url.placeholder = 'https://… stream URL'; host.appendChild(url)
    var ta = NG.el('textarea', 'vs-ng-input'); ta.id = 'ngSecM3u'; ta.rows = 4; ta.placeholder = '#EXTM3U\n#EXTINF:-1,Movie Channel\nhttp://…'; ta.style.fontFamily = 'Consolas, monospace'; ta.style.fontSize = '11px'; host.appendChild(ta)
    var out = NG.el('div', ''); out.id = 'ngSecOut'; host.appendChild(out)
    function showUrl() { while (out.firstChild) out.removeChild(out.firstChild); var sc = scanUrl(url.value); out.appendChild(NG.row({ title: 'Risk: ' + sc.risk.toUpperCase() + ' · score ' + sc.score, desc: (sc.host || '—') + ' · ' + (sc.reasons.join(' · ') || 'No issues found'), right: sc.risk, badge: sc.risk.toUpperCase(), badgeKind: badgeFor(sc.risk) })); out.appendChild(NG.el('div', 'vs-ng-pre', JSON.stringify(sc.flags))); out.appendChild(NG.button('Block this URL', 'danger', function () { blockUrl(url.value); NG.toast('URL blocklist me add hua'); NG.refreshPanel() })) }
    function showM3u() { while (out.firstChild) out.removeChild(out.firstChild); var r = scanM3U(ta.value); out.appendChild(NG.statGrid([['Total', String(r.total)], ['Safe', String(r.safe)], ['Warnings', String(r.warn)], ['Blocked high-risk', String(r.high)]])); r.risky.slice(0, 8).forEach(function (x) { out.appendChild(NG.row({ title: (x.name || 'Channel') + ' · ' + x.risk.toUpperCase(), desc: x.url.slice(0, 70) + ' · ' + x.reasons.slice(0, 2).join(' · '), badge: x.risk.toUpperCase(), badgeKind: badgeFor(x.risk) })) }) }
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Scan URL', 'pri', showUrl)); bar.appendChild(NG.button('Scan M3U', '', showM3u)); host.appendChild(bar)
  }
  function renderCatalog(host) {
    host.appendChild(NG.el('div', 'vs-ng-note', 'Catalog ke saare stream URLs scan karein (http, credentials, shorteners, DRM) aur sources ka permission review dekhein.'))
    var bar = NG.el('div', 'vs-ng-chiprow')
    var out = NG.el('div', ''); out.id = 'ngSecCatOut'; host.appendChild(bar); host.appendChild(out)
    bar.appendChild(NG.button('Scan Catalog URLs', 'pri', function () {
      while (out.firstChild) out.removeChild(out.firstChild)
      var r = scanCatalog(); stats.catalog++
      out.appendChild(NG.statGrid([['Scanned', String(r.scanned)], ['Safe', String(r.safe)], ['Warnings', String(r.warn)], ['High risk', String(r.high)]]))
      r.risky.forEach(function (x) { out.appendChild(NG.row({ title: x.risk.toUpperCase() + ' · ' + x.url.slice(0, 60), desc: x.reasons.join(' · '), badge: x.risk.toUpperCase(), badgeKind: badgeFor(x.risk) })) })
      var srcs = reviewSources()
      out.appendChild(NG.el('div', 'vs-ng-note', 'Sources permission review (' + srcs.length + ')'))
      srcs.forEach(function (s) { out.appendChild(NG.row({ title: s.name, desc: s.host + ' · scheme ' + s.scheme + ' · ' + (s.reasons.join(' · ') || 'No issues'), right: s.risk.toUpperCase(), badge: s.risk.toUpperCase(), badgeKind: badgeFor(s.risk) })) })
    }))
    bar.appendChild(NG.button('Review Sources', '', function () {
      while (out.firstChild) out.removeChild(out.firstChild)
      reviewSources().forEach(function (s) { out.appendChild(NG.row({ title: s.name, desc: s.host + ' · scheme ' + s.scheme + ' · ' + (s.reasons.join(' · ') || 'No issues'), right: s.risk.toUpperCase(), badge: s.risk.toUpperCase(), badgeKind: badgeFor(s.risk) })) })
    }))
  }
  function renderBlock(host) {
    host.appendChild(NG.toggleRow('ngSecBlockUnsafe', 'Block high-risk URLs', 'Jab on ho to guardUrl / isBlocked high-risk URL ko block karta hai (shortener + credentials, DRM, dangerous scheme).', !!prefs.blockUnsafe, function (on) { setPref('blockUnsafe', on); NG.refreshPanel() }))
    host.appendChild(NG.toggleRow('ngSecConfirmRedir', 'Warn on cross-host redirects', 'Redirect warnings on — naya host detect hone par confirm maangta hai.', !!prefs.confirmRedirects, function (on) { setPref('confirmRedirects', on); NG.refreshPanel() }))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Blocked URLs (' + prefs.blocked.length + '). Blocklist local device par rehti hai.'))
    if (!prefs.blocked.length) host.appendChild(NG.el('div', 'vs-ng-note', 'Koi URL blocked nahi.'))
    prefs.blocked.slice(0, 20).forEach(function (u) { host.appendChild(NG.row({ title: u.slice(0, 70), desc: 'Blocked manually', right: 'Blocked', badge: 'BLOCKED', badgeKind: 'bad', onClick: function () { unblockUrl(u); NG.refreshPanel() } })) })
    host.appendChild(NG.el('div', 'vs-ng-note', 'Tip: row par tap karke unblock karein.'))
  }

  NG.addSettingsRow({ id: 'security', label: 'Security Scanner', desc: 'M3U / URL safety scanner, redirect warnings, source permission review + blocklist', value: 'Open', open: function () { NG.openPanel('security') } })
  NG.register('security', { id: 'security', title: 'Security Scanner', tag: 'SECURITY', desc: 'M3U/URL risk scanner, open-redirect warnings, source permission review and local URL blocklist.', panel: 'security', order: 95 })
  NG.refreshHubRow()
  window.__luciferSecurity = {
    open: function () { return NG.openPanel('security') }, scanUrl: scanUrl, scanM3U: scanM3U, scanCatalog: scanCatalog, reviewSources: reviewSources, parseM3UEntries: parseM3UEntries, blockUrl: blockUrl, unblockUrl: unblockUrl, isBlocked: isBlocked, guardUrl: guardUrl, confirmRedirect: confirmRedirect, setPref: setPref, prefs: function () { return Object.assign({}, prefs, { blocked: prefs.blocked.slice() }) },
    state: function () { return { prefs: { blockUnsafe: !!prefs.blockUnsafe, confirmRedirects: !!prefs.confirmRedirects, blocked: prefs.blocked.length }, stats: Object.assign({}, stats) } },
  }
})();
