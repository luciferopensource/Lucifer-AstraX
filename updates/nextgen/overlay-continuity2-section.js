/* ------------------------------------------------------------------ *
 *  Next-Gen #11 — TV / Phone Continuity 2.0
 *  Resume handoff (play here or send via QR deep link), phone remote
 *  status + sync QR and improved cast controls on top of the existing
 *  remote / handoff / cast engine (__luciferRemote).
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferContinuity2) return
  var NS = 'continuity2', ui = { qrItem: '', tab: 'handoff' }
  var stats = { qrRendered: 0, linksCopied: 0, continueHere: 0, casts: 0, stops: 0, remoteOpens: 0 }
  function rem() { return window.__luciferRemote || null }
  function copyText(text) { try { if (window.luciferDesktop && typeof window.luciferDesktop.copyText === 'function') { window.luciferDesktop.copyText(text); return true } } catch (e) { } try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); return true } } catch (e) { } return false }
  function fmt(sec) { sec = Math.max(0, Math.floor(Number(sec) || 0)); var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return h > 0 ? h + ':' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s : m + ':' + (s < 10 ? '0' : '') + s }
  function resumeList() {
    var out = []
    try {
      var list = window.__luciferPlayback && typeof window.__luciferPlayback.resume === 'function' ? (window.__luciferPlayback.resume() || []) : []
      list.forEach(function (e) {
        if (!e || !e.id) return
        var pos = Number(e.pos) || 0, dur = Number(e.dur) || 0
        out.push({ id: String(e.id), title: String(e.title || e.name || e.id), pos: pos, dur: dur, posText: fmt(pos), durText: fmt(dur), pct: dur > 0 ? Math.min(100, Math.round(pos / dur * 100)) : 0, url: String(e.url || ''), at: Number(e.at) || 0, raw: e })
      })
    } catch (e) { }
    out.sort(function (a, b) { return b.at - a.at })
    return out
  }
  function resumeLink(item) { item = item || {}; return 'lucifer-astrax://resume?id=' + encodeURIComponent(String(item.id || '')) + '&t=' + Math.max(0, Math.round(Number(item.pos) || 0)) }
  function qrForText(text, px) { try { var r = rem(); if (r && r._test && typeof r._test.qrSvg === 'function') { stats.qrRendered++; return r._test.qrSvg(String(text || ''), px || 190) } } catch (e) { } return '' }
  function resumeQr(item, px) { return qrForText(resumeLink(item), px || 190) }
  function syncCode() { try { return rem() && rem()._test && rem()._test.backupCode ? rem()._test.backupCode() : '' } catch (e) { return '' } }
  function continueHere(item) {
    if (!item) return { ok: false, error: 'missing' }
    var r = rem()
    try {
      if (r && r._test && typeof r._test.handoff === 'function' && item.url) {
        stats.continueHere++
        return r._test.handoff({ name: item.title, url: item.url, positionSec: item.pos, live: false })
      }
    } catch (e) { }
    if (item.raw && item.raw.id) {
      try { var all = []; var C = window.__v.Catalog; ['freeChannels', 'playableChannels'].forEach(function (fn) { try { all = all.concat(C[fn]() || []) } catch (e) { } }); var hit = all.filter(function (c) { return String(c.id) === String(item.raw.id) })[0]; if (hit) { stats.continueHere++; window.__v.App.go('player', { id: hit.id, chs: all, from: { name: 'home' } }); return { ok: true, channel: true } } } catch (e) { }
    }
    return { ok: false, error: 'no_playable_url' }
  }
  function castUrl(url, title) {
    url = String(url || '').trim(); if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Use a direct http(s) video/HLS link' }
    try { var r = rem(); if (!r || !r._test || typeof r._test.cast !== 'function') return { ok: false, error: 'cast_unavailable' }; var res = r._test.cast(url, String(title || 'Cast')); if (res && res.ok !== false) stats.casts++; return res || { ok: true } } catch (e) { return { ok: false, error: String(e && e.message || e) } }
  }
  function stopCast() { try { rem()._test.stopCast(); stats.stops++; return true } catch (e) { return false } }
  function remoteState() {
    var r = rem(); if (!r) return { available: false }
    var st = {}; try { st = r.getState() || {} } catch (e) { }
    var status = '', kind = ''; try { status = r.status() || '' } catch (e) { } try { kind = r._test && r._test.hostKind ? r._test.hostKind() : '' } catch (e) { }
    return { available: true, status: String(status), hostKind: String(kind), state: st, synthetic: (function () { try { return r._test.synthetic() } catch (e) { return null } })() }
  }

  NG.definePanel('continuity2', {
    kicker: 'LUCIFER ASTRAX · TV / PHONE CONTINUITY 2.0', width: '1000px', title: 'TV / Phone Continuity 2.0',
    lead: 'Resume handoff via QR deep-link, phone remote status + sync QR aur http(s) cast controls — existing LAN remote engine par built.',
    tabs: function () { return [['handoff', '▶️ Resume Handoff'], ['remote', '📱 Phone Remote'], ['cast', '📡 Cast Link']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'handoff'; ui.tab = tab
      if (tab === 'remote') renderRemote(host); else if (tab === 'cast') renderCast(host); else renderHandoff(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function renderHandoff(host) {
    var list = resumeList()
    host.appendChild(NG.statGrid([['Resume items', String(list.length)], ['Links copied', String(stats.linksCopied)], ['Continued here', String(stats.continueHere)], ['QR rendered', String(stats.qrRendered)]]))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Har resume item ka QR deep-link phone me khulta hai (continue on phone), “Continue here” item ko is device par handoff karta hai. VOD / movie chalane par resume entries banti hain.'))
    if (!list.length) { host.appendChild(NG.el('div', 'vs-ng-hero', 'Abhi koi resume item nahi. Koi movie / VOD channel chalayein, thoda aage badhein — yahan handoff QR aa jayega.')); return }
    list.slice(0, 12).forEach(function (it) {
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-resume', it.id)
      var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', it.title); txt.appendChild(t)
      var d = NG.el('div', 'd', it.posText + ' / ' + it.durText + ' · ' + it.pct + '% watched'); txt.appendChild(d); row.appendChild(txt)
      row.appendChild(NG.button('Continue here', 'sm pri', function () { var r = continueHere(it); NG.toast(r && r.ok !== false ? 'Continuing here…' : 'Continue failed: ' + ((r && r.error) || 'no url')) }))
      row.appendChild(NG.button('Phone QR', 'sm', function () { ui.qrItem = it.id; NG.refreshPanel() }))
      row.appendChild(NG.button('Copy link', 'sm', function () { stats.linksCopied++; if (copyText(resumeLink(it))) NG.toast('Resume link copied'); else NG.toast('Copy failed') }))
      host.appendChild(row)
      if (ui.qrItem === it.id) { var qb = NG.el('div', 'vs-ng-qr'); qb.innerHTML = resumeQr(it, 190); var wrap = NG.el('div', ''); wrap.style.cssText = 'display:flex;gap:14px;align-items:center;margin:2px 0 12px'; wrap.appendChild(qb); var info = NG.el('div', 'vs-ng-note', resumeLink(it) + ' · scan to continue on phone'); info.style.wordBreak = 'break-all'; wrap.appendChild(info); host.appendChild(wrap) }
    })
  }
  function renderRemote(host) {
    var rs = remoteState()
    host.appendChild(NG.statGrid([['Remote server', rs.available ? (rs.status || 'Ready') : 'Unavailable'], ['Host kind', rs.hostKind || '—'], ['Screen', (rs.state && rs.state.screen) || '—'], ['Playing', rs.state && rs.state.playing ? 'Yes' : 'No']]))
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Open Phone Remote / Pairing', 'pri', function () { stats.remoteOpens++; NG.closePanel(); try { rem().open() } catch (e) { } }))
    bar.appendChild(NG.button('Copy Sync Code', '', function () { var c = syncCode(); if (c && copyText(c)) { stats.linksCopied++; NG.toast('Sync code copied') } else NG.toast('Sync code unavailable') }))
    host.appendChild(bar)
    var code = syncCode(), qr = qrForText(code, 190)
    var split = NG.el('div', 'vs-ng-split'); var left = NG.el('div', 'grow')
    left.appendChild(NG.el('div', 'vs-ng-note', 'Phone Remote: Lucifer AstraX phone app same Wi-Fi par is device ko D-pad / channel / voice commands bhej sakta hai. Pairing QR classic Phone Remote window me hai; neeche sync code ka QR sources + favourites + settings phone par le jata hai.'))
    left.appendChild(NG.row({ title: 'Sync code', desc: code ? ('ASTRAX-BACKUP1 · ' + code.length + ' chars') : 'Unavailable', right: code ? 'Ready' : '—' }))
    split.appendChild(left); if (qr) { var qb = NG.el('div', 'vs-ng-qr'); qb.innerHTML = qr; split.appendChild(qb) }
    host.appendChild(split)
    host.appendChild(NG.row({ title: 'Last state', desc: rs.state && rs.state.channelName ? ('Channel: ' + rs.state.channelName + (rs.state.title ? ' · ' + rs.state.title : '')) : 'Koi active playback state nahi', right: (rs.state && rs.state.playing) ? 'Playing' : 'Idle' }))
  }
  function renderCast(host) {
    var rs = remoteState(), syn = rs.synthetic
    host.appendChild(NG.statGrid([['Casts sent', String(stats.casts)], ['Stops', String(stats.stops)], ['Active cast', syn ? (syn.kind || 'cast') : 'None'], ['Title', syn ? String(syn.title || '').slice(0, 18) : '—']]))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Direct http(s) video / HLS link ko in-app player me cast karein (phone cast / StreamBox engine ke upar). DRM / ClearKey links block rehte hain.'))
    var urlInp = NG.el('input', 'vs-ng-input'); urlInp.id = 'ngContCastUrl'; urlInp.type = 'text'; urlInp.placeholder = 'https://example.com/stream.m3u8'; host.appendChild(urlInp)
    var tInp = NG.el('input', 'vs-ng-input'); tInp.id = 'ngContCastTitle'; tInp.type = 'text'; tInp.placeholder = 'Cast title (optional)'; host.appendChild(tInp)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Cast to player', 'pri', function () { var r = castUrl(urlInp.value, tInp.value); NG.toast(r && r.ok !== false ? 'Cast started' : ('Cast failed: ' + ((r && r.error) || 'invalid'))); NG.refreshPanel() }))
    bar.appendChild(NG.button('Stop cast', 'danger', function () { stopCast(); NG.toast('Cast stopped'); NG.refreshPanel() }))
    host.appendChild(bar)
    if (syn) host.appendChild(NG.row({ title: 'Current cast', desc: String(syn.title || syn.name || '') + ' · ' + String(syn.url || '').slice(0, 60), right: String(syn.kind || 'cast') }))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Phone se bheje gaye cast / handoff commands already isi engine par aate hain; ye panel manual testing aur quick cast ke liye hai.'))
  }

  NG.addSettingsRow({ id: 'continuity2', label: 'TV / Phone Continuity 2.0', desc: 'Resume handoff QR, phone remote status + sync QR, manual cast link controls', value: 'Open', open: function () { NG.openPanel('continuity2') } })
  NG.register('continuity2', { id: 'continuity2', title: 'TV / Phone Continuity 2.0', tag: 'HANDOFF', desc: 'Resume handoff QR deep-links, phone remote status + sync QR and cast-link controls.', panel: 'continuity2', order: 60 })
  NG.refreshHubRow()
  window.__luciferContinuity2 = {
    open: function () { return NG.openPanel('continuity2') }, resumeList: resumeList, resumeLink: resumeLink, resumeQr: function (item, px) { return resumeQr(item || { id: 'demo', pos: 120 }, px || 160) }, qrForText: qrForText, syncCode: syncCode, continueHere: continueHere, castUrl: castUrl, stopCast: stopCast, remoteState: remoteState,
    state: function () { return { resume: resumeList().length, stats: Object.assign({}, stats), remote: remoteState() } },
    _test: { fmt: fmt },
  }
})();
