/* ------------------------------------------------------------------ *
 *  Next-Gen #12 — DVR 2.0 (allowed streams only)
 *  Non-DRM, unencrypted HLS / direct media recording via fetch, scheduled
 *  recordings manager and playback list. DRM/ClearKey/DASH/encrypted HLS
 *  are strictly blocked — policy check runs before every byte is fetched.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferDvr2) return
  var NS = 'dvr2', store = NG.load(NS, { schedules: [], recordings: [] })
  if (!Array.isArray(store.schedules)) store.schedules = []; if (!Array.isArray(store.recordings)) store.recordings = []
  var blobs = {}, busyIds = {}, stats = { records: 0, scheduled: 0, completed: 0, blocked: 0, failed: 0, lastSize: 0, lastSegments: 0 }
  function save() { NG.save(NS, store) }
  function uid(p) { return p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6) }
  var DRM_RX = /(clearkey|widevine|playready|fairplay|license|\.mpd(\?|$)|dash\+xml|encrypted|drm)/i
  function blockReason(url) {
    url = String(url || '').trim()
    if (!/^https?:\/\//i.test(url)) return 'Only direct http(s) streams allowed'
    if (/\.mpd(\?|$)/i.test(url)) return 'dash_drm_blocked'
    if (DRM_RX.test(url)) return 'drm_keywords_blocked'
    return ''
  }
  function absUrl(u, base) { try { return new URL(u, base).href } catch (e) { return u } }
  function parsePlaylist(text, baseUrl) {
    var lines = String(text || '').split(/\r?\n/), out = { master: false, variants: [], segments: [], duration: 0, encrypted: false, reason: '' }
    if (lines.length && /#EXTM3U/i.test(lines[0] + lines[1] || '')) { } else if (String(text).indexOf('#EXTM3U') < 0) return out
    var pendingDuration = 0, isMaster = false
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim(); if (!line) continue
      if (line.indexOf('#EXT-X-KEY') === 0 || line.indexOf('#EXT-X-SESSION-KEY') === 0) {
        var m = /METHOD=([^,\s]+)/i.exec(line)
        if (!m || m[1].toUpperCase() !== 'NONE') { out.encrypted = true; out.reason = (line.indexOf('SESSION-KEY') > 0 ? 'session_' : '') + 'hls_encrypted_' + (m ? m[1].toLowerCase() : 'unknown'); }
        continue
      }
      if (line.indexOf('#EXT-X-STREAM-INF') === 0) { isMaster = true; var bw = /BANDWIDTH=(\d+)/i.exec(line); pendingDuration = bw ? Number(bw[1]) : 1; continue }
      if (line.indexOf('#EXTINF:') === 0) { var d = /#EXTINF:\s*([\d.]+)/.exec(line); pendingDuration = d ? Number(d[1]) : 0; if (d) out.duration += Number(d[1]) || 0; continue }
      if (line.charAt(0) === '#') continue
      if (isMaster) { out.variants.push({ url: absUrl(line, baseUrl), bandwidth: pendingDuration || 1 }); pendingDuration = 1 }
      else out.segments.push(absUrl(line, baseUrl))
    }
    out.master = isMaster
    return out
  }
  function timeoutFetch(url, ms) {
    var ctl = null; try { ctl = new AbortController(); var t = setTimeout(function () { try { ctl.abort() } catch (e) { } }, ms || 15000); return fetch(url, { cache: 'no-store', signal: ctl.signal }).then(function (r) { clearTimeout(t); return r }, function (e) { clearTimeout(t); throw e }) } catch (e) { return fetch(url, { cache: 'no-store' }) }
  }
  function checkUrl(url) {
    var br = blockReason(url); if (br) return Promise.resolve({ allowed: false, error: br, kind: 'blocked' })
    return timeoutFetch(url, 12000).then(function (res) {
      if (!res.ok) return { allowed: false, error: 'http_' + res.status, kind: 'error' }
      var ct = String(res.headers.get('content-type') || '').toLowerCase()
      if (ct.indexOf('dash+xml') >= 0) return { allowed: false, error: 'dash_drm_blocked', kind: 'dash' }
      if (ct.indexOf('mpegurl') >= 0 || /\.m3u8(\?|$)/i.test(url)) return res.text().then(function (txt) {
        var pl = parsePlaylist(txt, res.url || url)
        if (pl.encrypted) return { allowed: false, error: pl.reason || 'hls_encrypted', kind: 'hls' }
        if (pl.master) return { allowed: true, kind: 'master', variants: pl.variants.length, encrypted: false }
        if (!pl.segments.length) return { allowed: false, error: 'empty_playlist', kind: 'hls' }
        return { allowed: true, kind: 'hls', segments: pl.segments.length, duration: Math.round(pl.duration || 0), encrypted: false }
      })
      var t = String(ct); if (/^(video|audio|application\/octet-stream)/i.test(t) || /\.(mp4|mkv|webm|ts|mp3|aac)(\?|$)/i.test(url)) return { allowed: true, kind: 'direct', mime: t || 'video/mp4', encrypted: false }
      return { allowed: true, kind: 'direct', mime: t || 'application/octet-stream', encrypted: false }
    }).catch(function (e) { return { allowed: false, error: 'network_' + String(e && e.message || e).slice(0, 60), kind: 'error' } })
  }
  function recordStream(url, opts) {
    opts = opts || {}
    var br = blockReason(url); if (br) { stats.blocked++; return Promise.resolve({ ok: false, error: br }) }
    return timeoutFetch(url, 12000).then(function (res) {
      if (!res.ok) throw new Error('http_' + res.status)
      var ct = String(res.headers.get('content-type') || '').toLowerCase(), u = res.url || url
      if (ct.indexOf('dash+xml') >= 0) { var e1 = new Error('dash_drm_blocked'); e1.blocked = true; throw e1 }
      if (ct.indexOf('mpegurl') >= 0 || /\.m3u8(\?|$)/i.test(u)) {
        return res.text().then(function (text) {
          var pl = parsePlaylist(text, u)
          if (pl.encrypted) { var e2 = new Error(pl.reason || 'hls_encrypted'); e2.blocked = true; throw e2 }
          if (pl.master) {
            if (!pl.variants.length) throw new Error('master_no_variants')
            var best = pl.variants.slice().sort(function (a, b) { return b.bandwidth - a.bandwidth })[0]
            return timeoutFetch(best.url, 12000).then(function (r2) {
              if (!r2.ok) throw new Error('variant_http_' + r2.status)
              return r2.text().then(function (t2) { var p2 = parsePlaylist(t2, r2.url || best.url); if (p2.encrypted) { var e3 = new Error(p2.reason || 'hls_encrypted'); e3.blocked = true; throw e3 } return { pl: p2, base: r2.url || best.url } })
            })
          }
          return { pl: pl, base: u }
        }).then(function (x) {
          var pl = x.pl; if (!pl.segments.length) throw new Error('no_segments')
          var chunks = [], done = 0, totalDur = Math.round(pl.duration || 0)
          var chain = Promise.resolve()
          pl.segments.forEach(function (seg, idx) {
            chain = chain.then(function () {
              if (opts.maxSegments && idx >= opts.maxSegments) return null
              return timeoutFetch(absUrl(seg, x.base), 15000).then(function (r) { if (!r.ok) throw new Error('segment_http_' + r.status); return r.arrayBuffer() }).then(function (buf) { chunks.push(buf); done++ })
            })
          })
          return chain.then(function () {
            var blob = new Blob(chunks, { type: 'video/mp2t' })
            return { ok: true, blob: blob, size: blob.size, segments: done, duration: totalDur, mime: 'video/mp2t', kind: 'hls' }
          })
        })
      }
      if (!/^(video|audio|application\/octet-stream)/i.test(ct) && !/\.(mp4|mkv|webm|ts|mp3|aac)(\?|$)/i.test(u)) throw new Error('unsupported_content_' + (ct || 'unknown'))
      return res.arrayBuffer().then(function (buf) { var blob = new Blob([buf], { type: ct || 'video/mp4' }); return { ok: true, blob: blob, size: blob.size, segments: 1, duration: 0, mime: blob.type, kind: 'direct' } })
    }).then(function (r) {
      stats.records++; stats.completed++; stats.lastSize = r.size; stats.lastSegments = r.segments
      return r
    }).catch(function (e) {
      if (e && e.blocked) stats.blocked++; else stats.failed++
      return { ok: false, error: String(e && e.message || e) }
    })
  }
  function currentChannel() {
    try { var b = window.__luciferPlayerBridge; var c = b && typeof b.current === 'function' ? b.current() : null; if (c && c.id) return { id: String(c.id), name: String(c.name || c.id), url: String(c.url || '') } } catch (e) { }
    try { var ch = window.__luciferEpg && window.__luciferEpg.currentChannel ? window.__luciferEpg.currentChannel() : null; if (ch && ch.id) return { id: String(ch.id), name: String(ch.name || ch.id), url: String(ch.url || '') } } catch (e) { }
    return null
  }
  function downloadBlob(blob, name) { try { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name || 'recording.ts'; document.body.appendChild(a); a.click(); setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove() } catch (e) { } }, 900); return true } catch (e) { return false } }
  function schedule(entry) {
    entry = entry || {}; if (!entry.url || blockReason(entry.url)) { stats.blocked++; return { ok: false, error: blockReason(entry.url) || 'missing_url' } }
    var at = Number(entry.at) || (Date.now() + 60000)
    var s = { id: uid('sch'), title: String(entry.title || 'Recording'), url: String(entry.url), at: at, durationMin: Math.max(1, Math.min(600, Number(entry.durationMin) || 30)), status: 'scheduled', createdAt: Date.now() }
    store.schedules.push(s); store.schedules.sort(function (a, b) { return a.at - b.at }); stats.scheduled++; save(); return { ok: true, schedule: s }
  }
  function cancelSchedule(id) { var before = store.schedules.length; store.schedules = store.schedules.filter(function (s) { return s.id !== id }); save(); return store.schedules.length < before }
  function runDue(now) {
    now = typeof now === 'number' ? now : Date.now()
    var due = store.schedules.filter(function (s) { return s.status === 'scheduled' && s.at <= now && now - s.at < 10 * 60000 })
    due.forEach(function (s) {
      if (busyIds[s.id]) return; busyIds[s.id] = true; s.status = 'recording'; s.startedAt = now; save()
      recordStream(s.url, {}).then(function (r) {
        busyIds[s.id] = false
        if (r.ok) {
          var rec = { id: uid('rec'), scheduleId: s.id, title: s.title, url: s.url, at: s.startedAt || now, size: r.size, segments: r.segments, duration: r.duration, mime: r.mime, kind: r.kind, status: 'done' }
          blobs[rec.id] = r.blob; store.recordings.unshift(rec); if (store.recordings.length > 20) store.recordings.length = 20
          s.status = 'done'; s.recordingId = rec.id
        } else { s.status = r.error && /encrypted|drm|dash/.test(r.error) ? 'blocked' : 'failed'; s.error = r.error || 'failed' }
        save()
      })
    })
    return due.length
  }
  function removeRecording(id) { delete blobs[id]; store.recordings = store.recordings.filter(function (r) { return r.id !== id }); save(); return true }
  function saveRecording(id) { var rec = store.recordings.filter(function (r) { return r.id === id })[0]; var blob = blobs[id]; if (!rec || !blob) return false; return downloadBlob(blob, (rec.title || 'recording').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) + '.ts') }
  function fmtBytes(n) { n = Number(n) || 0; if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB'; if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB'; if (n >= 1024) return Math.round(n / 1024) + ' KB'; return n + ' B' }
  function fmtClock(ms) { try { var d = new Date(Number(ms) || Date.now()); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes() } catch (e) { return '' } }
  NG.onTick(function () { try { runDue(Date.now()) } catch (e) { } })

  /* ---------------- Panel ---------------- */
  var uiUrl = '', uiTitle = '', uiAt = '', uiStatus = ''
  NG.definePanel('dvr2', {
    kicker: 'LUCIFER ASTRAX · DVR 2.0 (ALLOWED STREAMS ONLY)', width: '1020px', title: 'DVR 2.0 — Recorder',
    lead: 'Sirf non-DRM unencrypted HLS / direct streams record hote hain. DASH, ClearKey, Widevine, PlayReady, FairPlay aur encrypted HLS strictly blocked.',
    tabs: function () { return [['record', '⏺ Record Now'], ['scheduled', '⏰ Scheduled (' + store.schedules.length + ')'], ['library', '🎞️ Recordings (' + store.recordings.length + ')'], ['policy', '🛡️ Stream Policy']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'record'
      if (tab === 'scheduled') renderScheduled(host); else if (tab === 'library') renderLibrary(host); else if (tab === 'policy') renderPolicy(host); else renderRecord(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function renderRecord(host) {
    var ch = currentChannel()
    host.appendChild(NG.statGrid([['Completed', String(stats.completed)], ['Scheduled', String(store.schedules.length)], ['Recordings', String(store.recordings.length)], ['Blocked DRM', String(stats.blocked)]]))
    host.appendChild(NG.el('div', 'vs-ng-hero', 'Policy: http(s) only · HLS playlist me #EXT-X-KEY METHOD=NONE ke alawa koi key ho to block · DASH (.mpd) / ClearKey / DRM keywords block. Recording network fetch se hoti hai, sirf allowed unencrypted streams.'))
    var urlInp = NG.el('input', 'vs-ng-input'); urlInp.id = 'ngDvrUrl'; urlInp.type = 'text'; urlInp.placeholder = 'https://example.com/live.m3u8 (non-DRM)'; urlInp.value = uiUrl; urlInp.addEventListener('input', function () { uiUrl = urlInp.value })
    host.appendChild(urlInp)
    var titleInp = NG.el('input', 'vs-ng-input'); titleInp.id = 'ngDvrTitle'; titleInp.type = 'text'; titleInp.placeholder = 'Recording title (optional)'; titleInp.value = uiTitle; titleInp.addEventListener('input', function () { uiTitle = titleInp.value }); host.appendChild(titleInp)
    var st = NG.el('div', 'vs-ng-note', uiStatus || (ch ? ('Current channel: ' + ch.name + (ch.url ? ' — record current channel possible' : ' — URL nahi mila')) : 'Koi channel play nahi ho raha.')); host.appendChild(st)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Record This URL', 'pri', function () {
      var url = urlInp.value.trim(); uiUrl = url; if (!url) { st.textContent = 'URL daalein'; return }
      var br = blockReason(url); if (br) { st.textContent = 'Blocked: ' + br; NG.toast('Blocked: ' + br); return }
      st.textContent = 'Checking manifest / policy…'
      checkUrl(url).then(function (ck) {
        if (!ck.allowed) { st.textContent = 'Blocked: ' + ck.error; uiStatus = st.textContent; NG.toast('Blocked: ' + ck.error); NG.refreshPanel(); return }
        st.textContent = 'Recording ' + ck.kind + '…'; uiStatus = st.textContent; NG.refreshPanel()
        recordStream(url, {}).then(function (r) {
          if (!r.ok) { st.textContent = 'Recording failed: ' + r.error; uiStatus = st.textContent; NG.refreshPanel(); return }
          var rec = { id: uid('rec'), title: titleInp.value.trim() || ('Manual recording ' + new Date().toLocaleTimeString()), url: url, at: Date.now(), size: r.size, segments: r.segments, duration: r.duration, mime: r.mime, kind: r.kind, status: 'done' }
          blobs[rec.id] = r.blob; store.recordings.unshift(rec); if (store.recordings.length > 20) store.recordings.length = 20; save()
          st.textContent = 'Recorded ' + r.segments + ' segments · ' + fmtBytes(r.size) + ' (' + r.kind + ')'; uiStatus = st.textContent; NG.toast('Recording ready'); NG.refreshPanel()
        })
      })
    }))
    if (ch && ch.url) bar.appendChild(NG.button('Record Current Channel', '', function () { urlInp.value = ch.url; titleInp.value = ch.name; uiUrl = ch.url; uiTitle = ch.name; NG.toast('URL filled — Record This URL dabayein') }))
    bar.appendChild(NG.button('Check URL Policy', '', function () { var url = urlInp.value.trim(); st.textContent = 'Checking…'; checkUrl(url).then(function (ck) { st.textContent = ck.allowed ? ('Allowed: ' + ck.kind + (ck.segments ? ' · ' + ck.segments + ' segments · ' + ck.duration + 's' : (ck.variants ? ' · ' + ck.variants + ' variants' : ''))) : ('Blocked: ' + ck.error); uiStatus = st.textContent; NG.refreshPanel() }) }))
    host.appendChild(bar)
  }
  function renderScheduled(host) {
    host.appendChild(NG.el('div', 'vs-ng-note', 'Schedule a non-DRM stream — app timers due hone par recording start karta hai; list me status (scheduled / recording / done / blocked / failed) update hota hai.'))
    var urlInp = NG.el('input', 'vs-ng-input'); urlInp.type = 'text'; urlInp.placeholder = 'Stream URL (non-DRM http(s))'; urlInp.id = 'ngDvrSchUrl'; host.appendChild(urlInp)
    var tInp = NG.el('input', 'vs-ng-input'); tInp.type = 'text'; tInp.placeholder = 'Title'; tInp.id = 'ngDvrSchTitle'; host.appendChild(tInp)
    var atInp = NG.el('input', 'vs-ng-input'); atInp.type = 'time'; atInp.id = 'ngDvrSchAt'; atInp.style.maxWidth = '180px'; host.appendChild(atInp)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Schedule Recording', 'pri', function () {
      var url = urlInp.value.trim(); if (blockReason(url)) { NG.toast('Blocked: ' + blockReason(url)); return }
      var at = Date.now() + 60000; if (atInp.value && /^\d{2}:\d{2}$/.test(atInp.value)) { var p = atInp.value.split(':'), d = new Date(); d.setHours(Number(p[0]), Number(p[1]), 0, 0); if (d.getTime() < Date.now() - 60000) d.setDate(d.getDate() + 1); at = d.getTime() }
      var r = schedule({ title: tInp.value.trim() || 'Scheduled recording', url: url, at: at, durationMin: 30 }); NG.toast(r.ok ? 'Scheduled for ' + fmtClock(r.schedule.at) : ('Failed: ' + r.error)); NG.refreshPanel()
    }))
    bar.appendChild(NG.button('Test timer: start in 1 min (demo)', '', function () { var url = urlInp.value.trim(); var r = schedule({ title: tInp.value.trim() || 'Demo recording', url: url, at: Date.now() + 60000, durationMin: 1 }); NG.toast(r.ok ? 'Scheduled (+1 min)' : ('Failed: ' + r.error)); NG.refreshPanel() }))
    host.appendChild(bar)
    if (!store.schedules.length) { host.appendChild(NG.el('div', 'vs-ng-note', 'Koi scheduled recording nahi.')); return }
    store.schedules.slice().sort(function (a, b) { return a.at - b.at }).forEach(function (s) {
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-sch', s.id)
      var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', s.title + ' '); t.appendChild(NG.el('span', 'vs-ng-badge ' + (s.status === 'done' ? 'good' : s.status === 'blocked' || s.status === 'failed' ? 'bad' : 'info'), s.status.toUpperCase())); txt.appendChild(t)
      txt.appendChild(NG.el('div', 'd', fmtClock(s.at) + ' · ' + s.durationMin + ' min · ' + s.url.slice(0, 54) + (s.error ? ' · ' + s.error : ''))); row.appendChild(txt)
      if (s.status === 'scheduled') row.appendChild(NG.button('Cancel', 'sm danger', function () { cancelSchedule(s.id); NG.refreshPanel() }))
      host.appendChild(row)
    })
  }
  function renderLibrary(host) {
    if (!store.recordings.length) { host.appendChild(NG.el('div', 'vs-ng-note', 'Abhi koi recording nahi. “Record Now” se non-DRM stream record karein.')); return }
    store.recordings.forEach(function (r) {
      var hasBlob = !!blobs[r.id]
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-rec', r.id)
      var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', r.title + ' '); t.appendChild(NG.el('span', 'vs-ng-badge good', (r.kind || 'hls').toUpperCase())); txt.appendChild(t)
      txt.appendChild(NG.el('div', 'd', fmtClock(r.at) + ' · ' + fmtBytes(r.size) + ' · ' + (r.segments || 0) + ' segments' + (r.duration ? ' · ' + r.duration + 's' : '') + (hasBlob ? ' · ready' : ' · session ended'))); row.appendChild(txt)
      row.appendChild(NG.button('Save file', 'sm pri' + (hasBlob ? '' : ''), function () { if (!hasBlob) { NG.toast('Ye recording sirf is session me download ho sakti hai'); return } saveRecording(r.id); NG.toast('Recording download start') }))
      row.appendChild(NG.button('Delete', 'sm danger', function () { removeRecording(r.id); NG.refreshPanel() }))
      host.appendChild(row)
    })
    host.appendChild(NG.el('div', 'vs-ng-note', 'Recorded blobs memory me rehte hain — session ke baad metadata list me reh jata hai, file save session ke andar karein.'))
  }
  function renderPolicy(host) {
    host.appendChild(NG.el('div', 'vs-ng-hero', 'Allowed: http(s) direct files aur unencrypted HLS (METHOD=NONE ya koi EXT-X-KEY nahi). Blocked: DASH/.mpd, ClearKey, Widevine, PlayReady, FairPlay, AES-128/encrypted HLS, license/DRM URLs.'))
    var inp = NG.el('input', 'vs-ng-input'); inp.type = 'text'; inp.placeholder = 'https://…/stream.m3u8 ya .mpd'; host.appendChild(inp)
    var out = NG.el('div', 'vs-ng-note', ''); host.appendChild(out)
    var bar = NG.el('div', 'vs-ng-chiprow'); bar.appendChild(NG.button('Run Policy Check', 'pri', function () { out.textContent = 'Checking…'; checkUrl(inp.value.trim()).then(function (ck) { out.textContent = JSON.stringify(ck); NG.refreshPanel() }) })); host.appendChild(bar)
    host.appendChild(NG.el('div', 'vs-ng-note', 'Har recording se pehle policy check hota hai; encrypted playlist detect hote hi 0 bytes save hote hain.'))
  }

  NG.addSettingsRow({ id: 'dvr2', label: 'DVR 2.0 (Allowed Streams)', desc: 'Non-DRM HLS / direct recording, scheduled recordings, recordings library + DRM blocking', value: 'Open', open: function () { NG.openPanel('dvr2') } })
  NG.register('dvr2', { id: 'dvr2', title: 'DVR 2.0', tag: 'DVR', desc: 'Non-DRM HLS/direct recorder, scheduled recordings + library. DASH/ClearKey/encrypted HLS strictly blocked.', panel: 'dvr2', order: 65 })
  NG.refreshHubRow()
  window.__luciferDvr2 = {
    open: function () { return NG.openPanel('dvr2') }, blockReason: blockReason, checkUrl: checkUrl, recordStream: recordStream, schedule: schedule, cancelSchedule: cancelSchedule, runDue: runDue, recordings: function () { return store.recordings.slice() }, schedules: function () { return store.schedules.slice() }, saveRecording: saveRecording, removeRecording: removeRecording, currentChannel: currentChannel, parsePlaylist: parsePlaylist,
    state: function () { return { schedules: store.schedules.length, recordings: store.recordings.length, blobs: Object.keys(blobs).length, stats: Object.assign({}, stats) } },
    _test: { uid: uid, fmtBytes: fmtBytes, fmtClock: fmtClock, absUrl: absUrl },
  }
})();
