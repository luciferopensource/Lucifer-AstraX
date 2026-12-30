/* Smart Stream Doctor (TV / Desktop overlay):
 * - Watches the live player for stalls / buffering and automatically fails over:
 *     1. quality step-down (HLS levels / DASH variants): "HD 1080p slow tha, 720p pe switch kar diya"
 *     2. next source mirror for StreamBox channels (reuses the Sources panel switch + position restore)
 * - "Fix My Stream" one-tap action (HUD pill, stats panel, player error card): picks the healthiest
 *   mirror / best fitting quality from measured speed, or cleanly reloads the stream.
 * - Live stats HUD: resolution, bitrate, buffer ahead, measured speed, dropped frames, mirror,
 *   plus the doctor state (healthy / slow / buffering) and the last fix.
 * Self-contained module appended after the main overlay; talks to the app through
 * window.__luciferPlayerBridge, window.__luciferAstraPlayer and window.__luciferSourceHealth.
 * -------------------------------------------------------------------------- */
;(function () {
  if (window.__luciferDoctorInstalled) return
  window.__luciferDoctorInstalled = true

  var DOC_KEY = 'lucifer.doctor.v1'
  var CFG = { enabled: true, autoFailover: true, hudOpen: false, stallMs: 1900, softMs: 750, stallWindowMs: 30000, cooldownMs: 9000, maxAuto: 4 }
  try {
    var rawCfg = JSON.parse(localStorage.getItem(DOC_KEY) || '{}')
    if (rawCfg && typeof rawCfg === 'object') {
      if (typeof rawCfg.enabled === 'boolean') CFG.enabled = rawCfg.enabled
      if (typeof rawCfg.autoFailover === 'boolean') CFG.autoFailover = rawCfg.autoFailover
      if (typeof rawCfg.hudOpen === 'boolean') CFG.hudOpen = rawCfg.hudOpen
    }
  } catch (e) { /* ignore */ }
  function docSaveCfg() { try { localStorage.setItem(DOC_KEY, JSON.stringify({ enabled: CFG.enabled, autoFailover: CFG.autoFailover, hudOpen: CFG.hudOpen })) } catch (e) { /* ignore */ } }

  var doc = {
    key: '', channel: null, tech: null, video: null,
    started: false, lastTime: null, lastProgressAt: 0,
    stallStart: 0, softAt: 0, stalls: [], episodes: 0,
    actions: [], lastAction: null, lastFix: null, autoCount: 0,
    cooldownUntil: 0, deadAt: 0, fixAt: 0, bannerText: '', bannerKind: '', bannerUntil: 0,
    stats: null, state: 'idle', el: {}, hudRefs: {}, boundVideos: typeof WeakSet === 'function' ? new WeakSet() : null,
    lastHudPaint: 0, tickTimer: 0, leftAt: 0,
  }

  function docNow() { return Date.now() }
  function docClamp(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)) }
  function docEl(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e }
  function docSvg(path, size) {
    var s = size || 20
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" aria-hidden="true" focusable="false" fill="currentColor"><path d="' + path + '"/></svg>'
  }

  /* ------------------------------------------------------------------ *
   *  Formatting helpers (pure - exposed for tests)
   * ------------------------------------------------------------------ */
  function docQualityTag(h) {
    h = Math.round(Number(h) || 0)
    if (h <= 0) return ''
    return (h >= 720 ? 'HD ' : '') + h + 'p'
  }
  function docQualityShort(h) {
    h = Math.round(Number(h) || 0)
    return h > 0 ? h + 'p' : ''
  }
  function docQualityMessage(fromH, toH) {
    var f = docQualityTag(fromH) || 'Stream'
    var t = docQualityShort(toH) || 'lower quality'
    return f + ' slow tha, ' + t + ' pe switch kar diya'
  }
  function docFmtRate(bps) {
    var b = Number(bps) || 0
    if (b <= 0) return '\u2014'
    if (b >= 1000000) return (b / 1000000).toFixed(b >= 10000000 ? 0 : 1) + ' Mbps'
    if (b >= 1000) return Math.round(b / 1000) + ' kbps'
    return Math.round(b) + ' bps'
  }
  function docFmtSec(sec) {
    var s = Number(sec)
    if (!isFinite(s) || s < 0) s = 0
    return (s >= 10 ? String(Math.round(s)) : s.toFixed(1)) + 's'
  }
  function docFmtCount(n) { n = Math.round(Number(n) || 0); return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n) }

  /* ------------------------------------------------------------------ *
   *  Player / engine readers
   * ------------------------------------------------------------------ */
  function docBridge() {
    var b = window.__luciferPlayerBridge
    if (!b || !b.video || !document.contains(b.video)) return null
    if (!document.querySelector('.screen.player')) return null
    return b
  }
  function docBufferedAhead(video) {
    if (!video) return 0
    try {
      var t = Number(video.currentTime) || 0, b = video.buffered
      if (!b || !b.length) return 0
      for (var i = 0; i < b.length; i++) {
        if (t >= b.start(i) - 0.25 && t <= b.end(i) + 0.25) return Math.max(0, b.end(i) - t)
      }
      if (t < b.start(0)) return Math.max(0, b.start(0) - t)
      return 0
    } catch (e) { return 0 }
  }
  function docLevels(tech) {
    var out = []
    try {
      if (tech && tech.hls && typeof tech.levels === 'function') {
        var lv = tech.levels() || []
        for (var i = 0; i < lv.length; i++) out.push({ index: lv[i].index, height: Number(lv[i].height) || 0, bitrate: Number(lv[i].bitrate) || 0 })
        out.sort(function (a, b) { return b.height - a.height || b.bitrate - a.bitrate })
        return out
      }
      if (tech && tech.shaka && tech.shaka.getVariantTracks) {
        var seen = {}, trs = tech.shaka.getVariantTracks() || []
        for (var j = 0; j < trs.length; j++) {
          var h = Number(trs[j].height) || 0
          if (!h || seen[h]) continue
          seen[h] = 1
          out.push({ index: trs[j].id, height: h, bitrate: Number(trs[j].bandwidth) || 0, raw: trs[j] })
        }
        out.sort(function (a, b) { return b.height - a.height || b.bitrate - a.bitrate })
      }
    } catch (e) { /* ignore */ }
    return out
  }
  function docHeight(tech, video, ch) {
    try {
      if (tech && tech.hls && tech.hls.levels && tech.hls.currentLevel >= 0 && tech.hls.levels[tech.hls.currentLevel]) {
        var h = Number(tech.hls.levels[tech.hls.currentLevel].height) || 0
        if (h) return h
      }
      if (tech && tech.shaka && tech.shaka.getVariantTracks) {
        var act = (tech.shaka.getVariantTracks() || []).filter(function (t) { return t.active })[0]
        if (act && Number(act.height)) return Number(act.height)
      }
    } catch (e) { /* ignore */ }
    return Number(video && video.videoHeight) || 0
  }
  function docWidth(tech, video) {
    try {
      if (tech && tech.hls && tech.hls.levels && tech.hls.currentLevel >= 0 && tech.hls.levels[tech.hls.currentLevel]) {
        var w = Number(tech.hls.levels[tech.hls.currentLevel].width) || 0
        if (w) return w
      }
    } catch (e) { /* ignore */ }
    return Number(video && video.videoWidth) || 0
  }
  function docBitrate(tech, height) {
    try {
      if (tech && tech.hls && tech.hls.levels && tech.hls.levels.length) {
        var lv = null
        if (tech.hls.currentLevel >= 0) lv = tech.hls.levels[tech.hls.currentLevel]
        if (!lv && height) for (var i = 0; i < tech.hls.levels.length; i++) if (Number(tech.hls.levels[i].height) === Number(height)) { lv = tech.hls.levels[i]; break }
        if (lv && Number(lv.bitrate)) return Number(lv.bitrate)
      }
      if (tech && tech.shaka && tech.shaka.getStats) {
        var st = tech.shaka.getStats()
        if (st && Number(st.streamBandwidth)) return Number(st.streamBandwidth)
      }
      if (tech && tech.shaka && tech.shaka.getVariantTracks) {
        var act = (tech.shaka.getVariantTracks() || []).filter(function (t) { return t.active })[0]
        if (act && Number(act.bandwidth)) return Number(act.bandwidth)
      }
    } catch (e) { /* ignore */ }
    return 0
  }
  function docSpeed(tech) {
    try {
      if (tech && tech.hls && Number(tech.hls.bandwidthEstimate) > 0) return Number(tech.hls.bandwidthEstimate)
      if (tech && tech.shaka && tech.shaka.getStats) {
        var st = tech.shaka.getStats()
        if (st && Number(st.estimatedBandwidth) > 0) return Number(st.estimatedBandwidth)
      }
    } catch (e) { /* ignore */ }
    try {
      if (navigator.connection && Number(navigator.connection.downlink) > 0) return Number(navigator.connection.downlink) * 1e6
    } catch (e) { /* ignore */ }
    return 0
  }
  function docDropped(video) {
    try {
      if (video && typeof video.getVideoPlaybackQuality === 'function') {
        var q = video.getVideoPlaybackQuality()
        if (q) return { dropped: Number(q.droppedVideoFrames) || 0, total: Number(q.totalVideoFrames) || 0 }
      }
    } catch (e) { /* ignore */ }
    return { dropped: 0, total: 0 }
  }
  function docSources(ch) {
    var out = []
    if (!ch) return out
    try {
      var ap = window.__luciferAstraPlayer
      if (ap && typeof ap.channelSources === 'function') {
        var l = ap.channelSources(ch)
        if (l && l.length) return l
      }
    } catch (e) { /* ignore */ }
    try {
      var map = ch.__srcMap || {}, cur = String(ch.__srcCurrent || ''), names = {}
      try { var srcApi = window.__luciferSourceApi || window.__vistaarSourceApi; if (srcApi && srcApi.list) (srcApi.list() || []).forEach(function (s) { names[String(s.id)] = String(s.name || s.id) }) } catch (e2) { /* ignore */ }
      try { if (window.__MS_SOURCES) window.__MS_SOURCES.forEach(function (s) { names[String(s.id)] = names[String(s.id)] || String(s.name || s.id) }) } catch (e3) { /* ignore */ }
      var ids = []
      if (ch.__srcIds && ch.__srcIds.length) ch.__srcIds.forEach(function (id) { if (ids.indexOf(String(id)) < 0) ids.push(String(id)) })
      Object.keys(map).forEach(function (id) { if (ids.indexOf(String(id)) < 0) ids.push(String(id)) })
      var curName = 'Direct'
      ids.forEach(function (id) {
        var m = map[id] || {}
        var url = String(m.url || (id === cur ? ch.url : '') || '')
        if (!url && id !== cur) return
        var name = names[id] || id || 'Source'
        if (id === cur) curName = name
        out.push({ id: id, name: name, url: url, current: id === cur, headers: m.headers || {}, ua: m.ua || '', ref: m.ref || '', clearKeys: m.clearKeys || {}, licenseUrl: m.licenseUrl || '', dash: !!m.dash })
      })
      if (out.length && curName === 'Direct' && cur) {
        for (var i = 0; i < out.length; i++) if (out[i].id === cur) out[i].current = true
      }
      if (!out.length && ch.url) out.push({ id: cur || 'direct', name: cur ? (names[cur] || cur) : 'Direct', url: ch.url, current: true })
    } catch (e) { /* ignore */ }
    return out
  }
  function docMirrorInfo(ch) {
    var srcs = docSources(ch)
    var cur = ''
    for (var i = 0; i < srcs.length; i++) if (srcs[i].current) cur = srcs[i].name
    if (!cur && srcs.length) cur = srcs[0].name
    if (!cur) cur = ch && ch.url ? 'Direct' : 'Stream'
    return { name: cur, count: srcs.length || 1, id: String((ch && ch.__srcCurrent) || (srcs[0] && srcs[0].id) || '') }
  }
  function docSourceHealth(id) {
    try {
      if (window.__luciferSourceHealth && typeof window.__luciferSourceHealth.get === 'function') return window.__luciferSourceHealth.get(id) || null
    } catch (e) { /* ignore */ }
    return null
  }

  /* ------------------------------------------------------------------ *
   *  Live stats snapshot
   * ------------------------------------------------------------------ */
  function docStats() {
    var b = docBridge()
    if (!b) return null
    var video = b.video, tech = b.tech, ch = typeof b.current === 'function' ? b.current() : null
    var h = docHeight(tech, video, ch), w = docWidth(tech, video)
    var bitrate = docBitrate(tech, h)
    var speed = docSpeed(tech)
    var buffer = docBufferedAhead(video)
    var dropped = docDropped(video)
    var levels = docLevels(tech)
    var mirror = docMirrorInfo(ch)
    var expiry = null, expiryText = 'Not in link'
    try {
      var expLib = window.__luciferLinkExpiry
      if (expLib) {
        var expSrcs = docSources(ch), expCur = null
        for (var exi = 0; exi < expSrcs.length; exi++) if (expSrcs[exi].current) { expCur = expSrcs[exi]; break }
        var expUrl = (expCur && expCur.url) || (ch && ch.url) || ''
        var expHdrs = (expCur && expCur.headers) || (ch && ch.headers) || null
        if (expUrl || expHdrs) expiry = expLib.info(expUrl, expHdrs)
        if ((!expiry || expiry.status === 'none') && ch) {
          for (var exj = 0; exj < expSrcs.length; exj++) {
            var exOne = expLib.info(expSrcs[exj].url || '', expSrcs[exj].headers || null)
            if (exOne && exOne.status !== 'none') { expiry = exOne; break }
          }
        }
        if (expiry && expiry.status !== 'none') expiryText = expLib.infoText(expiry)
      }
    } catch (e) { expiry = null }
    var now = docNow()
    var playing = !!(video && !video.paused && !video.ended && video.readyState >= 2)
    var stallDur = doc.stallStart ? now - doc.stallStart : 0
    var state = 'idle'
    if (doc.stallStart && stallDur > 600) state = 'buffering'
    else if (doc.lastAction && now - (doc.lastAction.at || 0) < 20000) state = 'slow'
    else if (doc.episodes > 0 && doc.actions.length && now - (doc.actions[doc.actions.length - 1].at || 0) < 45000) state = 'slow'
    else if (playing) state = 'healthy'
    var auto = true
    try { if (tech && tech.hls) auto = !!tech.autoLevelEnabled; else if (tech && tech.shaka && tech.shaka.getConfiguration && tech.shaka.getConfiguration().abr) auto = !!tech.shaka.getConfiguration().abr.enabled } catch (e) { /* ignore */ }
    return {
      channel: ch ? String(ch.name || ch.id || '') : '',
      channelId: ch ? String(ch.id || '') : '',
      width: w, height: h, quality: h ? docQualityTag(h) : '', short: h ? docQualityShort(h) : '',
      bitrate: bitrate, bitrateText: docFmtRate(bitrate),
      speed: speed, speedText: docFmtRate(speed),
      buffer: buffer, bufferText: docFmtSec(buffer),
      dropped: dropped.dropped, totalFrames: dropped.total, droppedText: dropped.dropped > 0 ? docFmtCount(dropped.dropped) + (dropped.total ? ' / ' + docFmtCount(dropped.total) : '') : '0',
      levels: levels.length, autoLevel: auto,
      mirror: mirror.name, mirrorCount: mirror.count, mirrorId: mirror.id,
      expiry: expiry, expiryAt: expiry ? expiry.at : 0, expiryStatus: expiry ? expiry.status : 'none', expiryText: expiryText,
      source: ch && ch.url ? 'Direct / Free' : 'StreamBox',
      playing: playing, readyState: video ? video.readyState : 0,
      stalled: !!doc.stallStart, stallMs: Math.round(stallDur), stallEpisodes: doc.episodes, stallsInWindow: doc.stalls.length,
      state: state, actions: doc.actions.length,
    }
  }

  /* ------------------------------------------------------------------ *
   *  Message banner + actions log
   * ------------------------------------------------------------------ */
  function docEnsureBanner() {
    var scr = document.querySelector('.screen.player')
    if (!scr) return null
    if (doc.el.banner && doc.el.banner.parentNode === scr) return doc.el.banner
    var old = scr.querySelector('.vs-doc-banner')
    if (old) old.parentNode.removeChild(old)
    var el = docEl('div', 'vs-doc-banner')
    el.setAttribute('role', 'status')
    el.innerHTML = '<span class="vs-doc-bicon">' + docSvg('M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5z', 22) + '</span><span class="vs-doc-btxt"></span>'
    el.style.display = 'none'
    scr.appendChild(el)
    doc.el.banner = el
    return el
  }
  function docBanner(text, kind) {
    text = String(text == null ? '' : text)
    if (!text) return false
    doc.bannerText = text
    doc.bannerKind = kind || 'ok'
    doc.bannerUntil = docNow() + 5600
    var el = docEnsureBanner()
    if (!el) return false
    el.className = 'vs-doc-banner on' + (kind === 'warn' ? ' warn' : kind === 'info' ? ' info' : ' ok')
    var t = el.querySelector('.vs-doc-btxt')
    if (t) t.textContent = text
    el.style.display = 'flex'
    return true
  }
  function docHideBanner() {
    doc.bannerUntil = 0
    if (doc.el.banner) { doc.el.banner.classList.remove('on'); doc.el.banner.style.display = 'none' }
  }
  function docNoteAction(a) {
    a = a || {}
    a.at = a.at || docNow()
    doc.lastAction = a
    doc.actions.push(a)
    if (doc.actions.length > 24) doc.actions.shift()
    doc.state = 'slow'
    try { if (window.__luciferDiag && typeof window.__luciferDiag.logs === 'function') { /* no-op: diagnostics log stays read-only */ } } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ *
   *  Failover engine
   * ------------------------------------------------------------------ */
  function docSwitchMirror(ch, src, reason) {
    var b = docBridge()
    if (!b || !ch || !src) return false
    try {
      var ap = window.__luciferAstraPlayer
      if (ap && typeof ap.switchSource === 'function') {
        ap.switchSource(ch, src)
      } else {
        var arr = typeof b.channels === 'function' ? b.channels() : null
        var idx = typeof b.index === 'function' ? b.index() : -1
        if (!arr || idx < 0 || !arr[idx]) return false
        var next = Object.assign({}, arr[idx])
        next.url = src.url
        next.ua = src.ua || ''
        next.ref = src.ref || ''
        next.headers = Object.assign({}, src.headers || {})
        next.clearKeys = Object.assign({}, src.clearKeys || {})
        next.licenseUrl = src.licenseUrl || ''
        next.dash = !!src.dash
        next.__srcCurrent = src.id
        arr[idx] = next
        if (typeof b.reload === 'function') b.reload()
      }
      var cur = typeof b.current === 'function' ? b.current() : null
      var applied = !!(cur && String(cur.__srcCurrent || '') === String(src.id))
      if (applied) {
        doc.started = false; doc.stallStart = 0; doc.softAt = 0; doc.stalls = []; doc.lastTime = null; doc.lastProgressAt = 0
        doc.cooldownUntil = docNow() + CFG.cooldownMs + 2500
        return true
      }
    } catch (e) { /* ignore */ }
    return false
  }
  function docSetQuality(tech, level) {
    if (!tech || !level) return false
    try {
      if (tech.hls) { tech.setLevel(level.index); return true }
      if (tech.shaka && level.raw) {
        tech.shaka.configure({ abr: { enabled: false } })
        tech.shaka.selectVariantTrack(level.raw, false)
        return true
      }
    } catch (e) { /* ignore */ }
    return false
  }
  function docLowerLevel(tech, curH) {
    var levels = docLevels(tech)
    if (levels.length < 2) return null
    var lower = null
    for (var i = 0; i < levels.length; i++) {
      var lv = levels[i]
      if (!lv.height) continue
      if (curH && lv.height < curH - 30) { if (!lower || lv.height > lower.height) lower = lv }
    }
    if (!lower && !curH) lower = levels[levels.length - 1]
    return lower
  }

  // Automatic failover after buffering: quality first, then mirror. Returns true if an action was taken.
  function docFailover(reason) {
    var b = docBridge()
    if (!b) return false
    var now = docNow()
    if (now < doc.cooldownUntil) return false
    var tech = b.tech, video = b.video, ch = typeof b.current === 'function' ? b.current() : null
    if (!ch) return false
    var curH = docHeight(tech, video, ch)
    var lower = docLowerLevel(tech, curH)
    if (lower && docSetQuality(tech, lower)) {
      var fromH = curH
      if (!fromH) {
        var levels = docLevels(tech)
        for (var i = 0; i < levels.length; i++) if (levels[i].height > lower.height) { fromH = levels[i].height; break }
      }
      var qmsg = docQualityMessage(fromH || 1080, lower.height)
      docNoteAction({ kind: 'quality', from: fromH, to: lower.height, message: qmsg, why: reason || '' })
      doc.cooldownUntil = now + CFG.cooldownMs
      doc.autoCount++
      doc.stallStart = 0; doc.softAt = 0; doc.stalls = []
      docBanner(qmsg, 'ok')
      return true
    }
    var srcs = docSources(ch)
    if (srcs.length > 1) {
      var curId = String(ch.__srcCurrent || '')
      var idx = 0
      for (var k = 0; k < srcs.length; k++) if (String(srcs[k].id) === curId) { idx = k; break }
      var cand = []
      for (var j = 1; j < srcs.length; j++) { var s = srcs[(idx + j) % srcs.length]; if (s && String(s.id) !== curId) cand.push(s) }
      cand.sort(function (a, b2) {
        var ha = docSourceHealth(a.id) || {}, hb = docSourceHealth(b2.id) || {}
        var ba = (ha.expired || ha.error) ? 1 : 0, bb = (hb.expired || hb.error) ? 1 : 0
        return ba - bb
      })
      var target = cand[0]
      if (target && docSwitchMirror(ch, target, reason)) {
        var label = docQualityTag(curH) || 'Stream'
        var mmsg = label + ' slow tha, mirror "' + target.name + '" pe switch kar diya'
        docNoteAction({ kind: 'mirror', from: curId, to: target.id, name: target.name, message: mmsg, why: reason || '' })
        doc.autoCount++
        docBanner(mmsg, 'ok')
        return true
      }
    }
    return false
  }

  function docDeadEnd() {
    var now = docNow()
    if (now - doc.deadAt < 15000) return
    doc.deadAt = now
    docBanner('Stream slow hai — "Fix My Stream" dabao ya channel badlo', 'warn')
  }

  // One-tap Fix My Stream: healthiest mirror / quality fitting the measured speed / clean reload.
  function docFixNow() {
    var b = docBridge()
    var now = docNow()
    if (!b) {
      return { ok: false, kind: 'no_player', message: 'Player khulne par Fix My Stream kaam karega' }
    }
    if (now - doc.fixAt < 900) return { ok: false, kind: 'busy', message: 'Fix ho raha hai\u2026' }
    doc.fixAt = now
    var tech = b.tech, video = b.video, ch = typeof b.current === 'function' ? b.current() : null
    if (!ch) return { ok: false, kind: 'no_channel', message: 'Koi channel nahi chal raha' }
    var result = null
    var curH = docHeight(tech, video, ch)
    var srcs = docSources(ch)
    var curId = String(ch.__srcCurrent || '')
    var curFailed = false
    try {
      var hcur = docSourceHealth(curId)
      if (hcur && (hcur.error || hcur.expired)) curFailed = true
    } catch (e) { /* ignore */ }
  if (srcs.length > 1) {
      var others = srcs.filter(function (s) { return String(s.id) !== curId })
      var healthy = others.filter(function (s) { var h = docSourceHealth(s.id); return !(h && (h.error || h.expired)) })
      var pool = healthy.length ? healthy : others
      pool.sort(function (a, b2) {
        var ha = docSourceHealth(a.id) || {}, hb = docSourceHealth(b2.id) || {}
        var la = Number(ha.latencyMs) >= 0 ? Number(ha.latencyMs) : 9999
        var lb = Number(hb.latencyMs) >= 0 ? Number(hb.latencyMs) : 9999
        return la - lb
      })
      var target = pool[0]
      if (target && (curFailed || doc.stalls.length > 0 || (doc.lastAction && doc.lastAction.kind === 'mirror'))) {
        if (docSwitchMirror(ch, target, 'fix')) {
          var mm = 'Stream fix: mirror "' + target.name + '" pe switch kar diya'
          docNoteAction({ kind: 'fix-mirror', from: curId, to: target.id, name: target.name, message: mm, why: 'fix' })
          doc.lastFix = { at: now, kind: 'mirror', message: mm }
          docBanner(mm, 'ok')
          docRender(true)
          return { ok: true, kind: 'mirror', message: mm, mirror: target.name }
        }
      }
    }
    var levels = docLevels(tech)
    if (levels.length > 1) {
      var speed = docSpeed(tech)
      var wanted = null
      if (speed > 0) {
        for (var i = levels.length - 1; i >= 0; i--) {
          var lv = levels[i]
          if (!lv.height) continue
          if (!lv.bitrate || lv.bitrate <= speed * 0.72) { wanted = lv; break }
        }
        if (wanted && wanted.height >= curH) wanted = null
      } else if (doc.stalls.length > 0 || (doc.lastAction && (doc.lastAction.kind === 'quality' || doc.lastAction.kind === 'fix-reload'))) {
        wanted = docLowerLevel(tech, curH)
      }
      if (wanted && docSetQuality(tech, wanted)) {
        var fm = 'Stream fix: ' + (docQualityTag(curH) || 'Auto') + ' \u2192 ' + docQualityShort(wanted.height) + ' (speed ke hisaab se)'
        docNoteAction({ kind: 'fix-quality', from: curH, to: wanted.height, message: fm, why: 'fix' })
        doc.lastFix = { at: now, kind: 'quality', message: fm }
        doc.cooldownUntil = now + CFG.cooldownMs
        doc.stallStart = 0; doc.softAt = 0; doc.stalls = []
        docBanner(fm, 'ok')
        docRender(true)
        return { ok: true, kind: 'quality', message: fm, height: wanted.height }
      }
    }
    try {
      if (typeof b.reload === 'function') {
        var rm = 'Stream reload kar diya \u2014 dobara connect ho raha hai\u2026'
        docNoteAction({ kind: 'fix-reload', message: rm, why: 'fix' })
        doc.lastFix = { at: now, kind: 'reload', message: rm }
        doc.cooldownUntil = now + CFG.cooldownMs + 1500
        doc.stallStart = 0; doc.softAt = 0; doc.stalls = []; doc.started = false; doc.lastTime = null; doc.lastProgressAt = 0
        b.reload()
        docBanner(rm, 'info')
        docRender(true)
        return { ok: true, kind: 'reload', message: rm }
      }
    } catch (e) { /* ignore */ }
    return { ok: false, kind: 'none', message: 'Stream fix nahi ho paya' }
  }

  /* ------------------------------------------------------------------ *
   *  HUD UI (buttons in Astra Player top bar + live stats panel + error card)
   * ------------------------------------------------------------------ */
  function docEnsureStyle() {
    if (document.getElementById('vs-doctor-style')) return
    var st = document.createElement('style')
    st.id = 'vs-doctor-style'
    st.textContent = [
      '.vs-ap-doc-group{position:absolute;left:42px;top:24px;display:flex;align-items:center;gap:10px;pointer-events:auto;z-index:5}',
      '.vs-doc-btn{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 16px 0 12px;border-radius:22px;border:1px solid rgba(255,255,255,.16);background:rgba(18,20,28,.84);color:#fff;font:650 15px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer;white-space:nowrap;transition:background .15s ease,box-shadow .15s ease,transform .15s ease}',
      '.vs-doc-btn:hover{background:rgba(40,44,60,.96)}',
      '.vs-doc-btn.vs-ap-focus,.vs-doc-btn:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(255,255,255,.95),0 0 0 6px rgba(229,50,107,.6)!important}',
      '.vs-doc-btn svg{flex:none}',
      '.vs-doc-btn.vs-doc-fix{background:linear-gradient(135deg,#22c55e,#0d9488);border-color:transparent;color:#03150c;font-weight:800}',
      '.vs-doc-btn.vs-doc-fix:hover{filter:brightness(1.08)}',
      '.vs-doc-btn.vs-doc-on{background:linear-gradient(135deg,#e5326b,#b91c5c);border-color:transparent;color:#fff}',
      '.vs-doc-dot{width:9px;height:9px;border-radius:50%;background:#34d399;flex:none;box-shadow:0 0 0 3px rgba(52,211,153,.22)}',
      '.vs-ap-doc-group.is-slow .vs-doc-dot{background:#f5b83d;box-shadow:0 0 0 3px rgba(245,184,61,.25)}',
      '.vs-ap-doc-group.is-buffering .vs-doc-dot{background:#fb7185;box-shadow:0 0 0 3px rgba(251,113,133,.28);animation:vsDocPulse .9s ease-in-out infinite alternate}',
      '@keyframes vsDocPulse{from{transform:scale(.82);opacity:.7}to{transform:scale(1.18);opacity:1}}',
      '.vs-doc-banner{position:absolute;left:50%;top:86px;transform:translateX(-50%);z-index:70;display:none;align-items:center;gap:12px;max-width:1080px;padding:13px 22px 13px 16px;border-radius:16px;background:linear-gradient(135deg,rgba(8,12,20,.97),rgba(17,26,44,.97));border:1px solid rgba(56,232,255,.45);color:#fff;font:650 19px/1.25 system-ui,"Segoe UI",sans-serif;box-shadow:0 16px 44px rgba(0,0,0,.55);pointer-events:none}',
      '.vs-doc-banner .vs-doc-bicon{display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:11px;background:rgba(52,211,153,.18);color:#34d399;flex:none}',
      '.vs-doc-banner.warn{border-color:rgba(245,184,61,.65)}',
      '.vs-doc-banner.warn .vs-doc-bicon{background:rgba(245,184,61,.18);color:#f5b83d}',
      '.vs-doc-banner.info{border-color:rgba(125,211,252,.55)}',
      '.vs-doc-banner.info .vs-doc-bicon{background:rgba(125,211,252,.16);color:#7dd3fc}',
      '.vs-doc-hud{position:absolute;left:42px;top:84px;z-index:62;display:none;width:372px;box-sizing:border-box;padding:14px 16px 14px;border-radius:18px;background:rgba(7,10,17,.88);border:1px solid rgba(255,255,255,.16);box-shadow:0 18px 48px rgba(0,0,0,.5);color:#fff;font-family:system-ui,"Segoe UI",sans-serif;pointer-events:auto}',
      '.vs-doc-hud.on{display:block}',
      '.vs-doc-hud-head{display:flex;align-items:center;gap:9px;margin-bottom:10px}',
      '.vs-doc-hud-title{font-size:15px;font-weight:750;letter-spacing:.02em;flex:1}',
      '.vs-doc-state{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:4px 10px;border-radius:14px;background:rgba(52,211,153,.16);color:#34d399}',
      '.vs-doc-state.slow{background:rgba(245,184,61,.18);color:#f5b83d}',
      '.vs-doc-state.buffering{background:rgba(251,113,133,.2);color:#fb7185}',
      '.vs-doc-state.idle{background:rgba(148,163,184,.18);color:#94a3b8}',
      '.vs-doc-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
      '.vs-doc-cell{padding:8px 10px;border-radius:11px;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.07);min-width:0}',
      '.vs-doc-cell b{display:block;font-size:10.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#90a1b9;margin-bottom:3px}',
      '.vs-doc-cell span{display:block;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-doc-last{margin-top:9px;font-size:12.5px;line-height:1.35;color:#a8b6cb;min-height:16px}',
      '.vs-doc-hudbtns{display:flex;gap:8px;margin-top:10px}',
      '.vs-doc-hudbtns button{flex:1;height:34px;border-radius:11px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:#fff;font:700 13px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer}',
      '.vs-doc-hudbtns button.vs-doc-hudfix{background:linear-gradient(135deg,#22c55e,#0d9488);border-color:transparent;color:#03150c}',
      '.vs-doc-fixcard{background:linear-gradient(135deg,#22c55e,#0d9488)!important;color:#03150c!important;font-weight:800!important}',
    ].join('\n')
    document.head.appendChild(st)
  }

  function docEnsureGroup() {
    var top = document.querySelector('.screen.player .vs-ap .vs-ap-top')
    if (!top) return null
    if (doc.el.group && top.contains(doc.el.group)) return doc.el.group
    var old = top.querySelector('.vs-ap-doc-group')
    if (old && old.parentNode) old.parentNode.removeChild(old)
    var g = docEl('div', 'vs-ap-doc-group')
    g.setAttribute('role', 'group')
    g.setAttribute('aria-label', 'Smart Stream Doctor')
    var fix = document.createElement('button')
    fix.type = 'button'; fix.className = 'vs-doc-btn vs-doc-fix'
    fix.setAttribute('data-f', ''); fix.setAttribute('data-ap-key', 'doc-fix'); fix.setAttribute('data-doc-btn', 'fix')
    fix.setAttribute('title', 'Fix My Stream: pick the healthiest mirror / quality or reload (X)')
    fix.innerHTML = docSvg('M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5z', 19) + '<span>Fix My Stream</span>'
    fix.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); docFixNow() })
    var tog = document.createElement('button')
    tog.type = 'button'; tog.className = 'vs-doc-btn vs-doc-toggle'
    tog.setAttribute('data-f', ''); tog.setAttribute('data-ap-key', 'doc-toggle'); tog.setAttribute('data-doc-btn', 'stats')
    tog.setAttribute('title', 'Stream Doctor live stats (I)')
    tog.innerHTML = '<i class="vs-doc-dot"></i><span>Doctor</span>'
    tog.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); docToggleHud() })
    g.appendChild(fix); g.appendChild(tog)
    top.insertBefore(g, top.firstChild)
    doc.el.group = g
    return g
  }

  function docEnsureHudPanel() {
    var scr = document.querySelector('.screen.player')
    if (!scr) return null
    if (doc.el.hud && doc.el.hud.parentNode === scr) return doc.el.hud
    var old = scr.querySelector('.vs-doc-hud')
    if (old && old.parentNode) old.parentNode.removeChild(old)
    var p = docEl('div', 'vs-doc-hud')
    p.id = 'vsDocHud'
    p.setAttribute('role', 'region')
    p.setAttribute('aria-label', 'Stream Doctor live stats')
    p.innerHTML =
      '<div class="vs-doc-hud-head"><span class="vs-doc-dot"></span><span class="vs-doc-hud-title">Stream Doctor</span><span class="vs-doc-state" data-doc="state">IDLE</span></div>' +
      '<div class="vs-doc-grid">' +
        '<div class="vs-doc-cell"><b>Resolution</b><span data-doc="res">\u2014</span></div>' +
        '<div class="vs-doc-cell"><b>Bitrate</b><span data-doc="bitrate">\u2014</span></div>' +
        '<div class="vs-doc-cell"><b>Buffer</b><span data-doc="buffer">\u2014</span></div>' +
        '<div class="vs-doc-cell"><b>Speed</b><span data-doc="speed">\u2014</span></div>' +
        '<div class="vs-doc-cell"><b>Dropped frames</b><span data-doc="dropped">0</span></div>' +
        '<div class="vs-doc-cell"><b>Mirror / Source</b><span data-doc="mirror">\u2014</span></div>' +
        '<div class="vs-doc-cell"><b>Link expiry</b><span data-doc="expiry">\u2014</span></div>' +
      '</div>' +
      '<div class="vs-doc-last" data-doc="last"></div>' +
      '<div class="vs-doc-hudbtns"><button type="button" class="vs-doc-hudfix" data-doc-hudfix="1">Fix My Stream</button><button type="button" data-doc-hudreload="1">Reconnect</button></div>'
    scr.appendChild(p)
    doc.el.hud = p
    doc.hudRefs = {}
    var cells = p.querySelectorAll('[data-doc]')
    for (var i = 0; i < cells.length; i++) doc.hudRefs[cells[i].getAttribute('data-doc')] = cells[i]
    var fb = p.querySelector('[data-doc-hudfix]')
    if (fb) fb.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); docFixNow() })
    var rb = p.querySelector('[data-doc-hudreload]')
    if (rb) rb.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      var b = docBridge()
      if (b && typeof b.reload === 'function') { doc.lastFix = { at: docNow(), kind: 'reload', message: 'Stream reload kar diya' }; docBanner('Stream reload kar diya \u2014 dobara connect ho raha hai\u2026', 'info'); b.reload() }
    })
    docRender(true)
    return p
  }
  function docRender(force) {
    var now = docNow()
    if (!force && now - doc.lastHudPaint < 240) return
    doc.lastHudPaint = now
    var st = null
    try { st = docStats() } catch (e) { st = null }
    doc.stats = st
    if (st) doc.state = st.state
    if (doc.el.group) {
      doc.el.group.classList.toggle('is-slow', !!(st && (st.state === 'slow' || st.state === 'buffering')))
      doc.el.group.classList.toggle('is-buffering', !!(st && st.state === 'buffering'))
    }
    var tog = doc.el.group ? doc.el.group.querySelector('.vs-doc-toggle') : null
    if (tog) tog.classList.toggle('vs-doc-on', !!CFG.hudOpen)
    var p = doc.el.hud
    if (p && document.contains(p)) {
      var on = !!CFG.hudOpen
      p.classList.toggle('on', on)
      p.style.display = on ? 'block' : 'none'
      if (on && st) {
        var r = doc.hudRefs
        if (r.res) r.res.textContent = (st.width && st.height ? st.width + '\u00d7' + st.height + ' \u00b7 ' : '') + (st.quality || st.short || '\u2014')
        if (r.bitrate) r.bitrate.textContent = st.bitrateText
        if (r.buffer) r.buffer.textContent = st.bufferText
        if (r.speed) r.speed.textContent = st.speedText
        if (r.dropped) r.dropped.textContent = st.droppedText
        if (r.mirror) r.mirror.textContent = st.mirror + (st.mirrorCount > 1 ? ' (' + st.mirrorCount + ' mirrors)' : '')
        if (r.expiry) {
          r.expiry.textContent = st.expiryText || 'Not in link'
          r.expiry.style.color = st.expiryStatus === 'expired' ? '#ff6b6b' : (st.expiryStatus === 'soon' ? '#f5b83d' : '')
        }
        if (r.state) { r.state.textContent = st.state.toUpperCase(); r.state.className = 'vs-doc-state' + (st.state === 'healthy' ? '' : ' ' + st.state) }
        if (r.last) {
          var txt = ''
          if (st.state === 'buffering') txt = 'Buffering aa raha hai\u2026 doctor dekhta rahega'
          else if (doc.lastFix && doc.lastFix.message) txt = 'Fix: ' + doc.lastFix.message
          else if (doc.lastAction && doc.lastAction.message) txt = 'Auto: ' + doc.lastAction.message
          else txt = st.state === 'healthy' ? 'Stream healthy hai · koi buffering nahi' : '\u2014'
          r.last.textContent = txt
        }
      }
    }
  }
  function docToggleHud(v) {
    CFG.hudOpen = typeof v === 'boolean' ? v : !CFG.hudOpen
    docSaveCfg()
    docEnsureHudPanel()
    docRender(true)
    return CFG.hudOpen
  }

  function docEnsureErrBtn() {
    var card = document.querySelector('.screen.player .errcard')
    if (!card) return
    var bs = card.querySelector('.bs')
    if (!bs) return
    if (bs.querySelector('[data-doc-fixcard]')) return
    var btn = document.createElement('div')
    btn.className = 'btn vs-doc-fixcard'
    btn.setAttribute('data-f', ''); btn.setAttribute('data-doc-fixcard', '1')
    btn.textContent = 'Fix My Stream'
    btn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); docFixNow() })
    if (bs.firstChild) bs.insertBefore(btn, bs.firstChild); else bs.appendChild(btn)
  }

  /* ------------------------------------------------------------------ *
   *  Per-video listeners + tick
   * ------------------------------------------------------------------ */
  function docBindVideo(video) {
    if (!video || (doc.boundVideos && doc.boundVideos.has(video))) return
    try { if (doc.boundVideos) doc.boundVideos.add(video) } catch (e) { /* ignore */ }
    try {
      video.addEventListener('playing', function () {
        if (doc.video !== video) return
        doc.started = true
        doc.stallStart = 0
        doc.lastTime = Number(video.currentTime) || 0
        doc.lastProgressAt = docNow()
      })
      video.addEventListener('emptied', function () { if (doc.video === video) { doc.started = false; doc.stallStart = 0; doc.lastTime = null; doc.lastProgressAt = 0 } })
      video.addEventListener('waiting', function () {
        if (doc.video !== video) return
        if (!doc.stallStart && CFG.enabled) doc.stallStart = docNow()
      })
    } catch (e) { /* ignore */ }
  }

  function docResetFor(ch, tech) {
    doc.channel = ch || null
    doc.tech = tech || null
    doc.started = false
    doc.stallStart = 0
    doc.softAt = 0
    doc.stalls = []
    doc.episodes = 0
    doc.autoCount = 0
    doc.cooldownUntil = 0
    doc.deadAt = 0
    doc.lastTime = null
    doc.lastProgressAt = 0
  }

  function docOnLeave() {
    if (doc.el.banner) { try { doc.el.banner.parentNode.removeChild(doc.el.banner) } catch (e) { /* ignore */ } doc.el.banner = null }
    if (doc.el.hud) { try { doc.el.hud.parentNode.removeChild(doc.el.hud) } catch (e) { /* ignore */ } doc.el.hud = null }
    doc.el.group = null
    doc.hudRefs = {}
    doc.video = null; doc.tech = null; doc.channel = null; doc.key = ''
    doc.started = false; doc.stallStart = 0; doc.stalls = []; doc.lastTime = null; doc.lastProgressAt = 0
    doc.bannerText = ''; doc.bannerUntil = 0; doc.leftAt = docNow()
  }

  function docTick() {
    var b = docBridge()
    if (!b) { if (doc.key || doc.el.banner || doc.el.hud) docOnLeave(); return }
    var video = b.video, tech = b.tech || null, ch = typeof b.current === 'function' ? b.current() : null
    if (!ch) return
    doc.video = video; doc.tech = tech
    docBindVideo(video)
    var key = String(ch.id || '') + '|' + String(ch.__srcCurrent || '') + '|' + (tech ? (tech.__vsDocId || (tech.__vsDocId = ++docTechSeq)) : 0)
    if (key !== doc.key) {
      var sameChannel = doc.channel && ch && doc.channel.id === ch.id
      doc.key = key
      var prevAuto = sameChannel ? doc.autoCount : 0
      docResetFor(ch, tech)
      doc.autoCount = prevAuto
      if (doc.el.banner && doc.el.banner.style.display !== 'none') docHideBanner()
      doc.lastHudPaint = 0
    } else {
      doc.channel = ch; doc.tech = tech
    }
    docEnsureStyle()
    docEnsureGroup()
    docEnsureHudPanel()
    docEnsureErrBtn()

    var now = docNow()
    var st = null
    try { st = docStats() } catch (e) { st = null }
    doc.stats = st
    var bad = false
    var curTime = Number(video.currentTime) || 0
    if (!doc.started) {
      if (video.readyState >= 3 || curTime > 0.15) { doc.started = true; doc.lastTime = curTime; doc.lastProgressAt = now }
    }
    if (doc.started && !video.paused && !video.ended && !video.seeking && CFG.enabled) {
      var progressed = doc.lastTime == null || Math.abs(curTime - doc.lastTime) > 0.02
      if (progressed) { doc.lastTime = curTime; doc.lastProgressAt = now }
      var stalledNow = video.readyState < 3
      var frozenNow = video.readyState >= 3 && doc.lastProgressAt && (now - doc.lastProgressAt > 1300)
      bad = stalledNow || frozenNow
    }
    if (!bad) {
      if (doc.stallStart && doc.started && !video.paused && !video.ended) {
        // stall resolved by itself; keep short stall memory only
      }
      doc.stallStart = 0
      doc.softAt = 0
    } else {
      if (!doc.stallStart) doc.stallStart = now
      var dur = now - doc.stallStart
      if (!doc.softAt && dur >= CFG.softMs) {
        doc.softAt = now
        doc.episodes++
        doc.stalls.push({ at: now, height: st ? st.height : 0 })
      }
      // prune old stalls
      while (doc.stalls.length && now - doc.stalls[0].at > CFG.stallWindowMs) doc.stalls.shift()
      var trigger = dur >= CFG.stallMs || doc.stalls.length >= 2
      if (trigger && CFG.enabled && CFG.autoFailover && now >= doc.cooldownUntil && doc.autoCount < CFG.maxAuto) {
        var busy = false
        try { var ap = window.__luciferAstraPlayer; if (ap && typeof ap.state === 'function' && ap.state().switching) busy = true } catch (e) { /* ignore */ }
        if (!busy) {
          var did = false
          try { did = docFailover('buffer ' + Math.round(dur) + 'ms') } catch (e) { did = false }
          if (!did) docDeadEnd()
        }
      } else if (trigger && now >= doc.cooldownUntil && (doc.autoCount >= CFG.maxAuto)) {
        docDeadEnd()
      }
    }
    // banner auto-hide
    if (doc.bannerUntil && now > doc.bannerUntil) docHideBanner()
    docRender(false)
  }
  var docTechSeq = 0

  /* ------------------------------------------------------------------ *
   *  Public API
   * ------------------------------------------------------------------ */
  function docState() {
    var st = doc.stats
    try { st = docStats() || st } catch (e) { /* ignore */ }
    return {
      cfg: { enabled: CFG.enabled, autoFailover: CFG.autoFailover, hudOpen: CFG.hudOpen },
      key: doc.key, onPlayer: !!docBridge(),
      channel: doc.channel ? { id: String(doc.channel.id || ''), name: String(doc.channel.name || ''), mirror: docMirrorInfo(doc.channel).name, mirrorCount: docMirrorInfo(doc.channel).count, srcCurrent: String(doc.channel.__srcCurrent || '') } : null,
      stats: st, state: st ? st.state : 'idle',
      stalls: doc.stalls.length, stallEpisodes: doc.episodes, stallMs: doc.stallStart ? Math.round(docNow() - doc.stallStart) : 0,
      autoCount: doc.autoCount, cooldownMs: Math.max(0, doc.cooldownUntil - docNow()),
      actions: doc.actions.slice(-12), lastAction: doc.lastAction, lastFix: doc.lastFix,
      banner: { text: doc.bannerText, visible: !!(doc.el.banner && doc.el.banner.classList.contains('on')), kind: doc.bannerKind },
      hudOpen: !!CFG.hudOpen, hudVisible: !!(doc.el.hud && document.contains(doc.el.hud) && doc.el.hud.classList.contains('on')),
      group: !!(doc.el.group && document.contains(doc.el.group)),
    }
  }

  window.__luciferDoctor = {
    state: docState,
    stats: docStats,
    fix: docFixNow,
    failover: docFailover,
    openHud: function () { return docToggleHud(true) },
    closeHud: function () { return docToggleHud(false) },
    toggleHud: docToggleHud,
    setConfig: function (next) {
      next = next || {}
      if (typeof next.enabled === 'boolean') CFG.enabled = next.enabled
      if (typeof next.autoFailover === 'boolean') CFG.autoFailover = next.autoFailover
      if (typeof next.stallMs === 'number' && next.stallMs >= 400) CFG.stallMs = next.stallMs
      if (typeof next.cooldownMs === 'number' && next.cooldownMs >= 0) CFG.cooldownMs = next.cooldownMs
      if (typeof next.maxAuto === 'number' && next.maxAuto >= 0) CFG.maxAuto = next.maxAuto
      docSaveCfg()
      return { enabled: CFG.enabled, autoFailover: CFG.autoFailover, hudOpen: CFG.hudOpen, stallMs: CFG.stallMs, cooldownMs: CFG.cooldownMs, maxAuto: CFG.maxAuto }
    },
    _test: {
      qualityTag: docQualityTag,
      qualityShort: docQualityShort,
      qualityMessage: docQualityMessage,
      formatRate: docFmtRate,
      formatSec: docFmtSec,
      sources: docSources,
      levels: function () { var b = docBridge(); return b ? docLevels(b.tech) : [] },
      bufferedAhead: function () { var b = docBridge(); return b ? docBufferedAhead(b.video) : 0 },
      reset: function () { doc.actions = []; doc.lastAction = null; doc.lastFix = null; doc.episodes = 0; doc.stalls = []; doc.autoCount = 0; doc.cooldownUntil = 0; doc.deadAt = 0; docHideBanner(); docRender(true) },
    },
  }

  /* Expose one helper on the sources object too (diagnostics panels may call it). */
  try { window.__luciferDoctorBanner = docBanner } catch (e) { /* ignore */ }

  doc.tickTimer = setInterval(function () { try { docTick() } catch (e) { /* ignore */ } }, 250)
  if (document.readyState === 'loading') { try { document.addEventListener('DOMContentLoaded', function () { try { docTick() } catch (e) { /* ignore */ } }) } catch (e) { /* ignore */ } }
})();
