/* ------------------------------------------------------------------ *
 *  Advanced TV / Desktop add-ons (2.1.0):
 *  - Diagnostics (HTTP / DNS+TLS / DRM keys / copy logs)
 *  - Desktop VOD download + DVR record timer
 *  - Beta/Stable update channel + Accessibility (high contrast, larger
 *    text, captions on by default) + extra HUD / settings rows.
 *  Loaded right after overlay-tvpro-section.js inside the same closure.
 * ------------------------------------------------------------------ */

if (typeof tpPrefs.highContrast !== 'boolean') tpPrefs.highContrast = false
if (typeof tpPrefs.largeText !== 'boolean') tpPrefs.largeText = false
if (typeof tpPrefs.captionsDefault !== 'boolean') tpPrefs.captionsDefault = false
if (tpPrefs.recordTimer !== 15 && tpPrefs.recordTimer !== 30 && tpPrefs.recordTimer !== 60) tpPrefs.recordTimer = 0
if (tpPrefs.updateChannel !== 'beta') tpPrefs.updateChannel = 'stable'

var TP2_UPD_KEY = 'lucifer.tv.update.channel'
var TP2_LAST_UPDATE_KEY = 'lucifer.tv.update.lastCheck.v1'

function tp2EnsureStyle() {
  if (document.getElementById('vs-tp2-style')) return
  try { tpEnsureStyle() } catch (e) { /* ignore */ }
  var st = document.createElement('style')
  st.id = 'vs-tp2-style'
  st.textContent = [
    'html.vs-high-contrast{--bg:#000!important;--bg2:#000!important;--surface:#0a0a0a!important;--surface2:#151515!important;--card:#0a0a0a!important;--text:#fff!important;--text2:#f2f2f2!important;--muted:#cfcfcf!important;--accent:#ffe600!important;--accent2:#00e5ff!important;--hair:#80ffffff!important;--fill:#262626!important;--dim:#bdbdbd!important}',
    'html.vs-high-contrast .screen,html.vs-high-contrast .screen *{text-shadow:none!important}',
    'html.vs-high-contrast .card,html.vs-high-contrast .srow,html.vs-high-contrast .sitem,html.vs-high-contrast .vs-fam-card,html.vs-high-contrast .vs-sc-card,html.vs-high-contrast .vs-lib-row{border-color:rgba(255,255,255,.55)!important}',
    'html.vs-high-contrast .focus{outline:3px solid #ffe600!important;outline-offset:2px}',
    'html.vs-large-text{--vs-font-scale:1.2!important}',
    '.screen.player .hud .ctl{flex-wrap:wrap!important;justify-content:center!important;max-width:1840px!important;row-gap:8px!important}',
    '.vs-diag-screen{background:var(--bg)!important;color:var(--text);overflow:hidden!important;padding:0!important}',
    '.vs-diag-scroll{position:absolute;left:54px;right:54px;top:128px;bottom:0;overflow-y:auto;padding:4px 6px 50px 2px}',
    '.vs-diag-top{display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}',
    '.vs-diag-ch{font-size:24px;font-weight:750;flex:1;min-width:300px}',
    '.vs-diag-sub{font-size:15px;color:var(--text2);margin-top:2px}',
    '.vs-diag-btn{padding:10px 18px;border-radius:14px;background:var(--fill);border:1px solid var(--hair);font-size:17px;font-weight:700;cursor:pointer;color:var(--text)}',
    '.vs-diag-btn.primary{background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018;border-color:transparent}',
    '.vs-diag-btn.focus,.vs-diag-btn:hover{background:#fff;color:#0a0d12}',
    '.vs-diag-card{display:flex;gap:14px;align-items:flex-start;padding:14px 18px;border-radius:18px;background:var(--surface2);border:1px solid var(--hair);margin-bottom:10px}',
    '.vs-diag-badge{min-width:62px;text-align:center;font-size:13px;font-weight:800;letter-spacing:.05em;padding:5px 8px;border-radius:10px;background:rgba(255,255,255,.08)}',
    '.vs-diag-badge.ok{color:#5df2a4;background:rgba(53,208,127,.18)}',
    '.vs-diag-badge.fail{color:#ff8096;background:rgba(255,92,122,.2)}',
    '.vs-diag-badge.warn{color:#ffcf7a;background:rgba(255,184,77,.2)}',
    '.vs-diag-badge.info{color:#8ce9ff;background:rgba(56,232,255,.16)}',
    'html[data-vs-theme="light"] .vs-diag-badge{background:rgba(12,18,28,.06)}',
    'html[data-vs-theme="light"] .vs-diag-badge.ok{color:#047857;background:rgba(4,120,87,.12)}',
    'html[data-vs-theme="light"] .vs-diag-badge.fail{color:#b4232c;background:rgba(180,35,44,.12)}',
    'html[data-vs-theme="light"] .vs-diag-badge.warn{color:#92400e;background:rgba(180,83,9,.14)}',
    'html[data-vs-theme="light"] .vs-diag-badge.info{color:#0b5c8a;background:rgba(31,111,229,.12)}',
    '.vs-diag-label{font-size:19px;font-weight:700}',
    '.vs-diag-detail{font-size:15px;color:var(--text2);line-height:1.45;margin-top:2px;white-space:pre-wrap;word-break:break-word}',
    '.vs-diag-logs{margin-top:16px;padding:14px 16px;border-radius:16px;background:var(--surface2);border:1px solid var(--hair);font:13px/1.45 ui-monospace,Consolas,monospace;color:var(--text2);white-space:pre-wrap;word-break:break-word;max-height:360px;overflow:auto}',
    '.vs-diag-empty{padding:30px 8px;font-size:19px;color:var(--muted)}',
  ].join('\n')
  document.head.appendChild(st)
}

/* ---------------- Accessibility + update channel ---------------- */
function tp2ApplyAccess() {
  try {
    document.documentElement.classList.toggle('vs-high-contrast', !!tpPrefs.highContrast)
    document.documentElement.classList.toggle('vs-large-text', !!tpPrefs.largeText)
  } catch (e) { /* ignore */ }
  try { if (window.__luciferI18n && window.__luciferI18n.apply) window.__luciferI18n.apply(document.body) } catch (e) { /* ignore */ }
}
function tp2SetUpdateChannel(ch) {
  tpPrefs.updateChannel = ch === 'beta' ? 'beta' : 'stable'
  tpSavePrefs()
  try {
    localStorage.setItem(TP2_UPD_KEY, tpPrefs.updateChannel)
    localStorage.removeItem(TP2_LAST_UPDATE_KEY)
  } catch (e) { /* ignore */ }
  try { if (tpIsDesktop() && window.vistaarDesktop && window.vistaarDesktop.setUpdateChannel) Promise.resolve(window.vistaarDesktop.setUpdateChannel(tpPrefs.updateChannel)).catch(function () {}) } catch (e) { /* ignore */ }
  return tpPrefs.updateChannel
}
function tp2UpdateChannelLabel() { return tpPrefs.updateChannel === 'beta' ? famTr('Beta') : famTr('Stable') }

/* ---------------- Diagnostics log + engine ---------------- */
var TP2_LOGS = []
function tp2Now() {
  try { return new Date().toLocaleTimeString('en-GB', { hour12: false }) + '.' + String(new Date().getMilliseconds()).padStart(3, '0') } catch (e) { return new Date().toISOString().slice(11, 23) }
}
function tp2Log(tag, msg) {
  var line = '[' + tp2Now() + '] [' + tag + '] ' + String(msg == null ? '' : msg).slice(0, 500)
  TP2_LOGS.push(line)
  if (TP2_LOGS.length > 220) TP2_LOGS.shift()
}
function tp2LogsText() { return TP2_LOGS.join('\n') }
function tp2InstallHooks() {
  try {
    var pe = window.__luciferPlaybackError
    if (typeof pe === 'function' && !pe.__vsTp2Diag) {
      var wrapErr = function (ch, err) {
        try { tp2Log('player-error', (ch && ch.name ? ch.name : 'channel') + ': ' + String(err == null ? '' : err).slice(0, 220)) } catch (e) { /* ignore */ }
        try { return pe.apply(this, arguments) } catch (e) { /* ignore */ }
      }
      wrapErr.__vsTp2Diag = true
      window.__luciferPlaybackError = wrapErr
    }
  } catch (e) { /* ignore */ }
  try {
    var ft = window.__luciferFailoverTake
    if (typeof ft === 'function' && !ft.__vsTp2Diag) {
      var wrapFt = function (ch, err) {
        try { tp2Log('failover', (ch && ch.name ? ch.name : 'channel') + ' failed: ' + String(err == null ? '' : err).slice(0, 180)) } catch (e) { /* ignore */ }
        return ft.apply(this, arguments)
      }
      wrapFt.__vsTp2Diag = true
      window.__luciferFailoverTake = wrapFt
    }
  } catch (e) { /* ignore */ }
  // Wrap compile-time hooks that may be installed after overlay load.
  try {
    if (window.__luciferPlaybackTracks && !window.__luciferPlaybackTracks.__vsTp2Diag) {
      var oldTracks = window.__luciferPlaybackTracks
      var wTracks = function () {
        try { var b = window.__luciferPlayerBridge; var t = b && b.tech; var n = t && typeof t.levels === 'function' ? t.levels().length : 0; if (n > 1) tp2Log('tracks', 'HLS levels=' + n + ' · audio=' + (b.audioTracks ? b.audioTracks.length : 0) + ' · text=' + (b.textTracks ? b.textTracks.length : 0)) } catch (e) { /* ignore */ }
        try { return oldTracks.apply(this, arguments) } catch (e) { /* ignore */ }
      }
      wTracks.__vsTp2Diag = true
      window.__luciferPlaybackTracks = wTracks
    }
  } catch (e) { /* ignore */ }
}

function tp2VodMeta(meta) {
  if (!meta) return false
  if (meta.vod) return true
  try { if (scIsVod(meta.ch)) return true } catch (e) { /* ignore */ }
  try { if (meta.ch && /\.(mp4|m4v|webm|mov|mkv)(\?|$)/i.test(String(meta.ch.url || ''))) return true } catch (e) { /* ignore */ }
  return false
}
function tp2PlaybackSeekable() {
  try {
    var b = window.__luciferPlayerBridge
    var v = b && b.video
    if (!v) return false
    var t = b.tech
    if (t) {
      try { if (typeof t.isLive === 'function' && t.isLive()) return false } catch (e) { /* ignore */ }
      try { if (t.shaka && typeof t.shaka.isLive === 'function' && t.shaka.isLive()) return false } catch (e) { /* ignore */ }
      try {
        var h = t.hls
        if (h) {
          var sc = h.streamController
          if (sc && sc.levelDetails && sc.levelDetails.live) return false
          var lv = h.levels || []
          for (var i = 0; i < lv.length; i++) if (lv[i] && lv[i].details && lv[i].details.live) return false
        }
      } catch (e) { /* ignore */ }
    }
    var d = Number(v.duration)
    if (!isFinite(d) || d <= 0) return false
    try {
      if (v.seekable && v.seekable.length) {
        var s = Number(v.seekable.start(0)), e = Number(v.seekable.end(v.seekable.length - 1))
        if (isFinite(s) && isFinite(e) && e > s && (e - s) < Math.min(d * 0.9, d - 5)) return false
      }
    } catch (e) { /* ignore */ }
    return d >= 10
  } catch (e) { return false }
}
function tp2Downloadable(meta) {
  if (meta && tp2VodMeta(meta)) return true
  return tp2PlaybackSeekable()
}
function tp2SourcePayload(meta) {
  var ch = meta && meta.ch ? meta.ch : {}
  var srcId = String(ch.__srcCurrent || '')
  var map = ch.__srcMap || {}
  var ref = (srcId && map[srcId]) ? map[srcId] : null
  if (!ref) {
    var ids = ch.__srcIds || Object.keys(map)
    if (ids && ids.length) { srcId = String(ids[0]); ref = map[srcId] || null }
  }
  if (!ref) ref = { url: ch.url || '', headers: ch.headers || {}, ua: ch.ua || '', ref: ch.ref || '', clearKeys: ch.clearKeys || {}, licenseUrl: ch.licenseUrl || '' }
  var url = String(ref.url || ch.url || '')
  var headers = {}
  var h = ref.headers || {}
  for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k) && h[k] != null && String(h[k]) !== '') headers[k] = String(h[k])
  if (ref.ua) headers['User-Agent'] = String(ref.ua)
  if (ref.ref) headers['Referer'] = String(ref.ref)
  var keys = []
  var ck = ref.clearKeys || ch.clearKeys || {}
  for (var kk in ck) if (Object.prototype.hasOwnProperty.call(ck, kk)) keys.push(String(kk))
  var sourceName = ''
  try { scSourceList().forEach(function (s) { if (s.id === srcId || s.id === 'free') { if (s.id === srcId || !sourceName) sourceName = s.name } }) } catch (e) { /* ignore */ }
  if (meta && meta.sourceNames && meta.sourceNames.length && !sourceName) sourceName = meta.sourceNames.join(', ')
  return {
    id: String(meta && meta.id || ''), channelName: String(meta && meta.name || 'Channel'), category: String(meta && meta.category || ''),
    language: String(meta && meta.language || ''), vod: tp2VodMeta(meta), source: sourceName || srcId || 'Free TV',
    url: url, headers: headers, clearKeys: keys, licenseUrl: String(ref.licenseUrl || ''),
    dash: !!ref.dash || /\.mpd(\?|$)/i.test(url),
  }
}
function tp2Restriction(p) {
  if (!p || !/^https?:\/\//i.test(String(p.url || ''))) return 'This source is not a direct HTTP stream (StreamBox resolved link required).'
  if ((p.clearKeys && p.clearKeys.length) || p.licenseUrl) return 'DRM / ClearKey protected stream: download is not allowed on this platform.'
  if (p.dash || /\.mpd(\?|$)/i.test(p.url)) return 'DASH stream: download/recording is not supported on this device.'
  return ''
}

function tp2JsDiagnose(payload) {
  var checks = []
  function push(status, label, detail) { checks.push({ status: status, label: label, detail: String(detail == null ? '' : detail) }) }
  push('INFO', 'Channel', (payload.channelName || 'Channel') + (payload.category ? ' · ' + payload.category : '') + (payload.vod ? ' · VOD' : '') + (payload.source ? ' · ' + payload.source : ''))
  if (!/^https?:\/\//i.test(String(payload.url || ''))) {
    push('FAIL', 'Stream', 'No direct HTTP stream URL resolved for this channel/source. Check Sources / StreamBox health or Free TV playlist.')
    return Promise.resolve(checks)
  }
  var u
  try { u = new URL(payload.url) } catch (e) { push('FAIL', 'Stream', 'Invalid URL'); return Promise.resolve(checks) }
  push('INFO', 'Stream', 'Type: ' + (payload.dash ? 'DASH' : (payload.url.split('?')[0].toLowerCase().slice(-5) === '.m3u8' ? 'HLS' : 'Progressive/Other')) + ' · headers=' + Object.keys(payload.headers || {}).length + ' · ' + u.protocol + '//' + u.host + u.pathname)
  push('INFO', 'DNS', 'WebView cannot inspect DNS directly on ' + (isTV ? 'this TV' : 'this platform') + '; use Windows desktop diagnostics for full DNS/TLS detail.')
  push('INFO', 'TLS / HTTP', 'Testing the URL with browser fetch…')
  var keys = (payload.clearKeys || []).length
  var drmDone = false
  if (keys > 0) { push('OK', 'DRM / keys', 'ClearKey keys embedded: ' + keys + ' key(s). Playback can decrypt; recording/download blocked.'); drmDone = true }
  else if (payload.licenseUrl) { push('WARN', 'DRM / keys', 'ClearKey license URL configured — playback needs a successful token/ClearKey exchange.'); drmDone = true }
  else if (payload.dash) { push('FAIL', 'DRM / keys', 'DASH stream without ClearKey keys/license URL — cannot decrypt.'); drmDone = true }
  var t0 = Date.now()
  return fetch(payload.url, { method: 'GET', headers: payload.headers || {}, cache: 'no-store' }).then(function (res) {
    var ct = res.headers && res.headers.get ? (res.headers.get('content-type') || '') : ''
    var isHls = payload.url.split('?')[0].toLowerCase().slice(-5) === '.m3u8' || /mpegurl|m3u8/i.test(ct)
    var ms = Date.now() - t0
    push(res.ok ? 'OK' : 'FAIL', 'HTTP', 'Status ' + res.status + ' ' + (res.statusText || '') + ' · Content-Type: ' + (ct || 'unknown') + ' · ' + ms + ' ms')
    if (!res.ok) return ''
    if (isHls) return res.text(); else { try { res.body && res.body.cancel && res.body.cancel() } catch (e) { /* ignore */ } return '' }
  }).then(function (body) {
    if (!body) return checks
    var segs = 0, vars = 0, keysFound = 0, maps = 0, endList = false, keyMethod = ''
    body.split(/\r?\n/).forEach(function (raw) {
      var l = raw.trim()
      if (l.indexOf('#EXT-X-STREAM-INF') === 0) vars++
      else if (l.indexOf('#EXT-X-KEY') === 0) { keysFound++; var mi = l.indexOf('METHOD='); if (mi >= 0) { var e = l.indexOf(',', mi); keyMethod = (e > 0 ? l.substring(mi + 7, e) : l.substring(mi + 7)).trim() } }
      else if (l.indexOf('#EXT-X-MAP') === 0) maps++
      else if (l.indexOf('#EXT-X-ENDLIST') === 0) endList = true
      else if (l && l.charAt(0) !== '#') segs++
    })
    push('OK', 'HLS playlist', (vars > 0 ? 'Master playlist with ' + vars + ' variant(s)' : 'Media playlist with ' + segs + ' segment(s)') + (endList ? ' · VOD/ENDLIST' : ' · live/sliding window') + (maps > 0 ? ' · fMP4 map' : ''))
    if (!drmDone) {
      if (keysFound > 0 && keyMethod && keyMethod.toUpperCase() !== 'NONE') push('WARN', 'DRM / keys', 'Playlist uses #EXT-X-KEY METHOD=' + keyMethod + ' — encrypted HLS; recording/download blocked, playback may need the key server.')
      else push('OK', 'DRM / keys', 'Clear HLS playlist (no EXT-X-KEY / license) — free stream; DVR/download should work.')
    }
    return checks
  }).catch(function (err) {
    push('FAIL', 'HTTP', 'Browser fetch failed (' + String(err && err.message || err) + '). This is often CORS or a network/TLS error; DNS/TLS/HTTP status can be inspected on Windows desktop.')
    return checks
  })
}
function tp2RunDiagnostics(meta) {
  var payload = tp2SourcePayload(meta)
  tp2Log('diagnostics', 'Checking ' + payload.channelName + ' · ' + payload.source + ' · ' + (payload.url ? (function () { try { return new URL(payload.url).host } catch (e) { return 'invalid URL' } })() : 'no URL'))
  if (tpIsDesktop() && window.vistaarDesktop && typeof window.vistaarDesktop.diagnose === 'function') {
    return Promise.resolve(window.vistaarDesktop.diagnose(payload)).then(function (res) {
      if (res && Array.isArray(res.checks) && res.checks.length) return res.checks
      return tp2JsDiagnose(payload)
    }).catch(function () { return tp2JsDiagnose(payload) })
  }
  return tp2JsDiagnose(payload)
}

function tp2CopyText(text) {
  return new Promise(function (resolve) {
    try {
      if (window.AndroidTV && typeof window.AndroidTV.copyToClipboard === 'function') {
        window.AndroidTV.copyToClipboard(String(text || ''))
        resolve(true); return
      }
    } catch (e) { /* ignore */ }
    try {
      if (window.vistaarDesktop && typeof window.vistaarDesktop.copyText === 'function') {
        Promise.resolve(window.vistaarDesktop.copyText(String(text || ''))).then(function (ok) { resolve(!!ok) }).catch(function () { resolve(tp2CopyFallback(text)) })
        return
      }
    } catch (e) { /* ignore */ }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        Promise.resolve(navigator.clipboard.writeText(String(text || ''))).then(function () { resolve(true) }).catch(function () { resolve(tp2CopyFallback(text)) })
        return
      }
    } catch (e) { /* ignore */ }
    resolve(tp2CopyFallback(text))
  })
}
function tp2CopyFallback(text) {
  try {
    var ta = document.createElement('textarea')
    ta.value = String(text || '')
    ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0'
    document.body.appendChild(ta)
    ta.focus(); ta.select()
    var ok = false
    try { ok = document.execCommand('copy') } catch (e) { ok = false }
    document.body.removeChild(ta)
    return ok
  } catch (e) { return false }
}

var tp2DiagReturn = null
var tp2DiagTargetId = ''
var tpLastDiagId = ''
function tp2OpenDiagnostics(id) {
  try {
    var app = window.__v && window.__v.App
    if (app && app.name !== 'vsdiagnostics') tp2DiagReturn = { name: app.name || 'home', params: app.params ? JSON.parse(JSON.stringify(app.params)) : undefined, id: (app.params && app.params.id) || '' }
  } catch (e) { tp2DiagReturn = null }
  var chosen = id || (tp2DiagReturn && tp2DiagReturn.id) || tpCurrentId || ''
  tp2DiagTargetId = String(chosen)
  if (chosen) tpLastDiagId = String(chosen)
  try { window.__v.App.go('vsdiagnostics', { id: tp2DiagTargetId || tpCurrentId || '' }) } catch (e) { /* ignore */ }
}
function tp2ResolveDiagMeta(params) {
  var id = params && params.id ? String(params.id) : (tp2DiagTargetId || tpCurrentId || tpLastDiagId || '')
  var m = id ? tpFindMeta(id) : null
  if (!m) {
    var list = tpLiveMetas()
    if (list.length) m = list[0]
  }
  return m
}
function diagnosticsScreen(params) {
  tp2EnsureStyle()
  scEnsureStyle()
  slCloseModal(false)
  var meta = tp2ResolveDiagMeta(params)
  var root = document.createElement('div')
  root.className = 'screen vs-diag-screen'
  root.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="vsDiagBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(famTr('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(famTr('Playback diagnostics')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-diag-scroll">' +
      '<div class="vs-diag-top"><div><div class="vs-diag-ch" id="vsDiagCh"></div><div class="vs-diag-sub">' + scEsc(famTr("Why isn't this channel playing? HTTP status, DNS/TLS, DRM keys and logs")) + '</div></div>' +
        '<div class="vs-diag-btn primary" data-f role="button" id="vsDiagRun">' + scEsc(famTr('Run again')) + '</div>' +
        '<div class="vs-diag-btn" data-f role="button" id="vsDiagCopy">' + scEsc(famTr('Copy logs')) + '</div></div>' +
      '<div id="vsDiagList"></div>' +
      '<div class="vs-diag-logs" id="vsDiagLogs"></div>' +
    '</div>'
  var list = root.querySelector('#vsDiagList')
  var logsEl = root.querySelector('#vsDiagLogs')
  var chEl = root.querySelector('#vsDiagCh')
  var reportText = ''
  var running = false
  function statusClass(st) { st = String(st || '').toUpperCase(); if (st === 'OK') return 'ok'; if (st === 'FAIL') return 'fail'; if (st === 'WARN') return 'warn'; return 'info' }
  function renderChecks(checks) {
    var html = ''
    ;(checks || []).forEach(function (c) {
      html += '<div class="vs-diag-card"><div class="vs-diag-badge ' + statusClass(c.status) + '">' + scEsc(c.status || 'INFO') + '</div>' +
        '<div><div class="vs-diag-label">' + scEsc(famTr(c.label || '')) + '</div><div class="vs-diag-detail">' + scEsc(c.detail || '') + '</div></div></div>'
    })
    list.innerHTML = html || '<div class="vs-diag-empty">' + scEsc(famTr('No diagnostics data.')) + '</div>'
    try { famI18nApply(list) } catch (e) { /* ignore */ }
  }
  function buildReport(checks) {
    var lines = ['Lucifer AstraX diagnostics', 'Channel: ' + (meta ? meta.name : '—'), 'Time: ' + new Date().toISOString(), '']
    ;(checks || []).forEach(function (c) { lines.push('[' + c.status + '] ' + famTr(c.label || '') + ': ' + (c.detail || '')) })
    lines.push('', '--- Playback logs ---', tp2LogsText())
    reportText = lines.join('\n')
    logsEl.textContent = reportText
  }
  function run() {
    if (running) return
    running = true
    if (!meta) {
      chEl.textContent = famTr('No channel selected')
      list.innerHTML = '<div class="vs-diag-empty">' + scEsc(famTr('Open a channel and try Diagnose from the player or Playback diagnostics from Settings.')) + '</div>'
      logsEl.textContent = tp2LogsText()
      running = false
      return
    }
    chEl.textContent = meta.name + '  ·  ' + (meta.category || '') + (meta.quality ? ' · ' + meta.quality : '')
    list.innerHTML = '<div class="vs-diag-card"><div class="vs-diag-badge info">…</div><div><div class="vs-diag-label">' + scEsc(famTr('Running diagnostics…')) + '</div><div class="vs-diag-detail">' + scEsc(famTr('Checking HTTP, DNS/TLS, DRM keys and playlist…')) + '</div></div></div>'
    logsEl.textContent = tp2LogsText()
    tp2RunDiagnostics(meta).then(function (checks) {
      running = false
      if (!document.body.contains(root)) return
      renderChecks(checks)
      buildReport(checks)
    }).catch(function (err) {
      running = false
      if (!document.body.contains(root)) return
      var checks = [{ status: 'FAIL', label: 'Diagnostics', detail: String(err && err.message || err) }]
      renderChecks(checks); buildReport(checks)
    })
  }
  function goBack() {
    var ret = tp2DiagReturn
    if (ret && ret.name === 'player' && meta) {
      // Resume the channel cleanly.
      var from = ret.params && ret.params.from ? ret.params.from : { name: 'home', params: {} }
      tpPlayMeta(meta, { from: from })
      return
    }
    if (ret && ret.name && ret.name !== 'vsdiagnostics') {
      try { window.__v.App.go(ret.name, ret.params || undefined); return } catch (e) { /* ignore */ }
    }
    try { window.__v.App.go('settings') } catch (e) { /* ignore */ }
  }
  root.querySelector('#vsDiagBack').addEventListener('click', goBack)
  root.querySelector('#vsDiagRun').addEventListener('click', run)
  root.querySelector('#vsDiagCopy').addEventListener('click', function () {
    tp2CopyText(reportText || tp2LogsText()).then(function (ok) { toast(ok ? famTr('Logs copied') : famTr('Copy failed')) })
  })
  var screen = {
    el: root,
    mount: function () {
      tp2EnsureStyle()
      run()
      setTimeout(function () { try { var b = root.querySelector('#vsDiagRun'); if (b && window.__v && window.__v.focus) window.__v.focus(b) } catch (e) { /* ignore */ } }, 50)
    },
    unmount: function () {},
    onBack: function () { goBack(); return true },
    onKey: function () { return false },
  }
  return screen
}

/* ---------------- Desktop VOD download ---------------- */
var tpDownload = { active: false, id: '', name: '', percent: 0 }
var tp2DownloadFolder = { path: '', defaultPath: '', custom: false, loaded: false }
function tp2DownloadFolderDesc() {
  var p = tp2DownloadFolder.path || tp2DownloadFolder.defaultPath || ''
  return p ? ('Downloaded movies are saved in: ' + p + ' — click to choose another folder.') : 'Choose where downloaded movies are saved.'
}
function tp2ApplyDownloadFolderInfo(r) {
  if (!r || !r.path) return
  tp2DownloadFolder.path = String(r.path)
  tp2DownloadFolder.defaultPath = String(r.defaultPath || '')
  tp2DownloadFolder.custom = !!r.custom
  tp2DownloadFolder.loaded = true
}
function tp2LoadDownloadFolder() {
  if (!tpIsDesktop() || !window.vistaarDesktop || !window.vistaarDesktop.getDownloadFolder) return
  try {
    Promise.resolve(window.vistaarDesktop.getDownloadFolder()).then(function (r) {
      if (!r || !r.path) return
      var wasLoaded = tp2DownloadFolder.loaded
      tp2ApplyDownloadFolderInfo(r)
      if (!wasLoaded && document.querySelector('.screen.vs-tvpro-screen [data-tpkey="downloadFolder"]')) {
        tpFocusKey = 'downloadFolder'
        try { tpRenderScreen() } catch (e) { /* ignore */ }
      }
    }).catch(function () { /* ignore */ })
  } catch (e) { /* ignore */ }
}
function tp2OnDownloadEvent(ev) {
  if (!ev || !ev.id || ev.id !== tpDownload.id) return
  if (ev.status === 'progress') {
    tpDownload.percent = Number(ev.percent) || 0
    return
  }
  var wasActive = tpDownload.active
  tpDownload.active = false
  tpDownload.id = ''
  tpDownload.percent = 0
  if (ev.status === 'done') toast(famTr('Downloaded') + ': ' + (ev.filename || ev.path || ''))
  else if (ev.status === 'cancelled') toast(famTr('Download cancelled'))
  else if (ev.status === 'error') toast(famTr('Download failed') + ': ' + (ev.message || ''))
  if (wasActive) tp2SyncExtraHud(true)
}
function tpDownloadVod() {
  if (!tpIsDesktop()) { toast(famTr('VOD download is available on Windows desktop (use phone Downloads for VOD)')); return }
  if (tpDownload.active) {
    try { window.vistaarDesktop.downloadCancel(tpDownload.id) } catch (e) { /* ignore */ }
    toast(famTr('Cancelling download…'))
    return
  }
  var meta = tpCurrentMeta()
  if (!meta || !tp2Downloadable(meta)) { toast(famTr('Download is only available for VOD titles')); return }
  var p = tp2SourcePayload(meta)
  var why = tp2Restriction(p)
  if (why) { tp2Log('download', 'Refused: ' + why); toast(famTr(why)); return }
  tp2Log('download', 'Start VOD download: ' + meta.name + ' host=' + (function () { try { return new URL(p.url).host } catch (e) { return '?' } })())
  try {
    Promise.resolve(window.vistaarDesktop.downloadStart({ url: p.url, name: meta.name, headers: p.headers, clearKeys: p.clearKeys, licenseUrl: p.licenseUrl, dash: p.dash })).then(function (res) {
      if (!res || !res.ok) { toast(famTr('Download failed') + ': ' + ((res && res.error) || '')); return }
      tpDownload.active = true; tpDownload.id = res.id; tpDownload.name = meta.name; tpDownload.percent = 0
      toast(famTr('Download started') + ': ' + meta.name)
      tp2SyncExtraHud(true)
    }).catch(function (e) { toast(famTr('Download failed') + ': ' + String(e && e.message || e)) })
  } catch (e) { toast(famTr('Download failed')); }
}

/* ---------------- HUD additions (Diagnose + Download) ---------------- */
var TP2_ICON_INFO = 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z'
var TP2_ICON_DL = 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z'
function tp2EnsureExtraHudButtons() {
  if (typeof isPlayer !== 'function' || !isPlayer()) return
  var ctl = document.querySelector('.screen.player .ctl, .screen.player .hud .ctl')
  if (!ctl || typeof pbMakeHudBtn !== 'function') return
  if (!ctl.querySelector('[data-tp-hud="diag"]')) {
    var bd = pbMakeHudBtn(TP2_ICON_INFO, famTr('Diagnose'), function () {
      var m = tpCurrentMeta()
      tp2OpenDiagnostics(m ? m.id : null)
    })
    bd.setAttribute('data-tp-hud', 'diag'); bd.setAttribute('title', famTr('Diagnose'))
    ctl.appendChild(bd)
  }
  if (tpIsDesktop() && !ctl.querySelector('[data-tp-hud="download"]')) {
    var bdl = pbMakeHudBtn(TP2_ICON_DL, famTr('Download'), function () { tpDownloadVod() })
    bdl.setAttribute('data-tp-hud', 'download'); bdl.setAttribute('title', famTr('Download VOD'))
    ctl.appendChild(bdl)
  }
}
function tp2SyncExtraHud(force) {
  try {
    var ctl = document.querySelector('.screen.player .ctl, .screen.player .hud .ctl')
    if (!ctl) return
    var dl = ctl.querySelector('[data-tp-hud="download"]')
    if (dl) {
      var meta = tpCurrentMeta()
      var show = tpIsDesktop() && ((meta && tp2Downloadable(meta)) || tpDownload.active)
      dl.style.display = show ? '' : 'none'
      var lbl = dl.querySelector('.vs-pb-lbl')
      var txt = tpDownload.active ? (famTr('Downloading') + (tpDownload.percent ? ' ' + tpDownload.percent + '%' : '…')) : famTr('Download')
      if (lbl && lbl.textContent !== txt) lbl.textContent = txt
      dl.classList.toggle('vs-rec-on', !!tpDownload.active)
    }
  } catch (e) { /* ignore */ }
}

/* ---------------- Extra controls rows + actions ---------------- */
var tp2BaseRenderScreen = tpRenderScreen
var tp2BaseRunRowAction = tpRunRowAction
function tp2RowHtml(key, label, desc, value, toggleOn) {
  var valueHtml = value != null ? '<div class="vs-fam-rowval">' + scEsc(value) + '</div>' : ''
  var toggle = toggleOn != null ? '<div class="vs-fam-toggle' + (toggleOn ? ' on' : '') + '"></div>' : ''
  return '<div class="vs-fam-row" data-f role="button" data-tpact="' + key + '" data-tpkey="' + key + '"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr(label)) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr(desc)) + '</div></div>' + valueHtml + toggle + '</div>'
}
function tp2AppendExtraRows() {
  var host = document.querySelector('.screen.vs-tvpro-screen .vs-fam-sec')
  if (!host || host.querySelector('[data-tp2-extra]')) return
  var h = '<div data-tp2-extra="1">'
  h += tp2RowHtml('updateChannel', 'Update channel', 'Stable releases or beta pre-release builds (beta uses updates/beta.json)', famTr(tpPrefs.updateChannel === 'beta' ? 'Beta' : 'Stable'))
  h += tp2RowHtml('highContrast', 'High contrast', 'Stronger colors, pure black/white text and brighter accents', null, !!tpPrefs.highContrast)
  h += tp2RowHtml('largeText', 'Larger text', 'Scale text and menus by about 120% for easier reading', null, !!tpPrefs.largeText)
  h += tp2RowHtml('captionsDefault', 'Captions on by default', 'Automatically show available subtitles in the player', null, !!tpPrefs.captionsDefault)
  if (tpIsDesktop()) {
    var tl = tpPrefs.recordTimer === 15 ? '15 min' : (tpPrefs.recordTimer === 30 ? '30 min' : (tpPrefs.recordTimer === 60 ? '60 min' : famTr('Off')))
    h += tp2RowHtml('recordTimer', 'DVR recording timer', 'Automatically stop recording after the chosen duration', famTr(tl))
    h += tp2RowHtml('downloadFolder', 'Download folder', tp2DownloadFolderDesc(), famTr(tp2DownloadFolder.custom ? 'Custom' : 'Default'))
    if (tp2DownloadFolder.custom) h += tp2RowHtml('resetDownloadFolder', 'Reset download folder', 'Return to the default Downloads\\Lucifer AstraX folder', famTr('Reset'))
    h += tp2RowHtml('openDownloads', 'Open downloads folder', 'Show downloaded VOD files in Explorer', famTr('Downloads'))
  }
  h += tp2RowHtml('diagnose', 'Diagnostics', "Why isn't this channel playing? HTTP status, DNS/TLS, DRM keys and copyable logs", famTr('Run'))
  h += '</div>'
  host.insertAdjacentHTML('beforeend', h)
  try { famI18nApply(host) } catch (e) { /* ignore */ }
}
tpRenderScreen = function () {
  tp2BaseRenderScreen()
  tp2EnsureStyle()
  tp2AppendExtraRows()
}
tpRunRowAction = function (key) {
  if (key === 'updateChannel') {
    tp2SetUpdateChannel(tpPrefs.updateChannel === 'beta' ? 'stable' : 'beta')
    tpFocusKey = key
    tpRenderScreen()
    toast(famTr('Update channel') + ': ' + tp2UpdateChannelLabel())
    return
  }
  if (key === 'highContrast' || key === 'largeText' || key === 'captionsDefault') {
    tpPrefs[key] = !tpPrefs[key]
    tpSavePrefs()
    tp2ApplyAccess()
    tpFocusKey = key
    tpRenderScreen()
    return
  }
  if (key === 'recordTimer') {
    var opts = [0, 15, 30, 60]
    var idx = opts.indexOf(tpPrefs.recordTimer)
    tpPrefs.recordTimer = opts[(idx + 1) % opts.length]
    tpRecordDeadline = 0
    tpSavePrefs()
    tpFocusKey = key
    tpRenderScreen()
    return
  }
  if (key === 'downloadFolder') {
    if (!tpIsDesktop() || !window.vistaarDesktop || !window.vistaarDesktop.chooseDownloadFolder) return
    try {
      Promise.resolve(window.vistaarDesktop.chooseDownloadFolder()).then(function (res) {
        if (!res || res.canceled) return
        if (!res.ok) { toast(famTr('Could not set download folder') + (res.error ? ': ' + res.error : '')); return }
        tp2ApplyDownloadFolderInfo(res)
        tpFocusKey = 'downloadFolder'
        tpRenderScreen()
        toast(famTr('Download folder changed') + ': ' + res.path)
      }).catch(function (e) { toast(famTr('Could not set download folder') + ': ' + String(e && e.message || e)) })
    } catch (e) { /* ignore */ }
    return
  }
  if (key === 'resetDownloadFolder') {
    if (!tpIsDesktop() || !window.vistaarDesktop || !window.vistaarDesktop.resetDownloadFolder) return
    try {
      Promise.resolve(window.vistaarDesktop.resetDownloadFolder()).then(function (res) {
        if (!res || !res.ok) { toast(famTr('Could not reset download folder')); return }
        tp2ApplyDownloadFolderInfo(res)
        tpFocusKey = 'downloadFolder'
        tpRenderScreen()
        toast(famTr('Download folder reset') + ': ' + res.path)
      }).catch(function () { toast(famTr('Could not reset download folder')) })
    } catch (e) { /* ignore */ }
    return
  }
  if (key === 'openDownloads') {
    if (tpIsDesktop() && window.vistaarDesktop && window.vistaarDesktop.openDownloadsFolder) Promise.resolve(window.vistaarDesktop.openDownloadsFolder()).catch(function () {})
    return
  }
  if (key === 'diagnose') { tp2OpenDiagnostics(null); return }
  return tp2BaseRunRowAction(key)
}

/* ---------------- Settings row for Diagnostics ---------------- */
var tp2BaseEnsureSettingsRows = tpEnsureSettingsRows
function tp2EnsureDiagSettingsRow() {
  var main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen, .screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-tvpro-screen, .screen.vs-diag-screen')) return
  var rowsHost = main.lastElementChild
  if (!rowsHost) return
  var tpRow = rowsHost.querySelector('[data-vs-tprow]') || rowsHost.querySelector('[data-vs-tvpro-row]')
  if (!tpRow) return
  // Refresh the TV & Desktop Controls description to mention the new options.
  var ds = tpRow.querySelector('.ds')
  if (ds) {
    var desc = 'Quick zapping, voice search, Watch Next, decoder, mini player, PiP, accessibility, updates and recording'
    if (ds.textContent !== desc) ds.textContent = desc
  }
  var row = rowsHost.querySelector('[data-vs-diag-row]')
  if (!row) {
    row = tpRow.cloneNode(true)
    row.setAttribute('data-vs-diag-row', '1')
    row.removeAttribute('data-vs-tprow'); row.removeAttribute('data-vs-tvpro-row')
    row.setAttribute('data-f', ''); row.classList.remove('focus', 'on')
    var lb = row.querySelector('.lb'); var dd = row.querySelector('.ds'); var val = ensureRowValue(row, false)
    if (lb) lb.textContent = 'Diagnostics'
    if (dd) dd.textContent = "Why isn't a channel playing? HTTP status, DNS/TLS, DRM keys and copyable logs"
    var m = tpCurrentMeta() || tpLastDiagId ? tpFindMeta(tpCurrentMeta() && tpCurrentMeta().id || tpLastDiagId) : null
    if (!m) m = tpLiveMetas()[0] || null
    val.textContent = m ? m.name : 'Run'
    row.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); tp2OpenDiagnostics(null) })
    tpRow.parentNode.insertBefore(row, tpRow.nextSibling)
  }
  try { famI18nApply(row) } catch (e) { /* ignore */ }
}
window.__luciferTvPro.ensureSettingsRows = function () { tp2BaseEnsureSettingsRows(); tp2EnsureDiagSettingsRow() }
window.__luciferTvPro.refreshSettingsRows = function () { try { tp2BaseEnsureSettingsRows(); tp2EnsureDiagSettingsRow() } catch (e) { /* ignore */ } }

/* ---------------- DVR timer + init ---------------- */
var tpRecordDeadline = 0
function tp2Tick() {
  try { tp2InstallHooks() } catch (e) { /* ignore */ }
  try { tp2SyncExtraHud(false) } catch (e) { /* ignore */ }
  try { var appNow = window.__v && window.__v.App; if (appNow && appNow.name === 'player' && appNow.params && appNow.params.id) tpLastDiagId = String(appNow.params.id) } catch (e) { /* ignore */ }
  try {
    if (tpRecording) {
      if (tpPrefs.recordTimer > 0) {
        if (!tpRecordDeadline) tpRecordDeadline = Date.now() + tpPrefs.recordTimer * 60000
        if (Date.now() >= tpRecordDeadline) {
          tpRecordDeadline = 0
          tpStopRecording(true)
          toast(famTr('DVR recording timer finished') + ' · ' + tpPrefs.recordTimer + ' min')
        }
      } else tpRecordDeadline = 0
    } else tpRecordDeadline = 0
  } catch (e) { /* ignore */ }
}
var tp2BaseEnsureHudButtons = tpEnsureHudButtons
tpEnsureHudButtons = function () {
  tp2BaseEnsureHudButtons()
  tp2EnsureExtraHudButtons()
}
function tp2Init() {
  tp2EnsureStyle()
  tp2ApplyAccess()
  tp2LoadDownloadFolder()
  try { localStorage.setItem(TP2_UPD_KEY, tpPrefs.updateChannel) } catch (e) { /* ignore */ }
  if (tpIsDesktop() && window.vistaarDesktop) {
    try { if (window.vistaarDesktop.setUpdateChannel) Promise.resolve(window.vistaarDesktop.setUpdateChannel(tpPrefs.updateChannel)).catch(function () {}) } catch (e) { /* ignore */ }
    try { if (window.vistaarDesktop.onDownloadEvent) window.vistaarDesktop.onDownloadEvent(tp2OnDownloadEvent) } catch (e) { /* ignore */ }
  }
  try {
    whenApp(function () {
      var app = window.__v && window.__v.App
      if (!app) return
      if (!app.__vsDiagRegistered) {
        app.register('vsdiagnostics', diagnosticsScreen)
        app.__vsDiagRegistered = true
      }
    })
  } catch (e) { /* ignore */ }
  tp2InstallHooks()
  setInterval(tp2Tick, 500)
  setTimeout(tp2Tick, 400)
}
window.__luciferTvPro.captionsDefault = function () { return !!tpPrefs.captionsDefault }
window.__luciferTvPro.openDiagnostics = tp2OpenDiagnostics
window.__luciferTvPro.updateChannel = function () { return tpPrefs.updateChannel }
window.__luciferTvPro.setUpdateChannel = tp2SetUpdateChannel
window.__luciferTvPro.downloadVod = tpDownloadVod
window.__luciferTvPro.downloadState = function () { return { active: tpDownload.active, id: tpDownload.id, name: tpDownload.name, percent: tpDownload.percent } }
window.__luciferDiag = { open: tp2OpenDiagnostics, logs: tp2LogsText, _logs: TP2_LOGS }
tp2Init()
