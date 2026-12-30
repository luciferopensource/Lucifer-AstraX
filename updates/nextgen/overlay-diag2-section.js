/* ------------------------------------------------------------------ *
 *  Next-Gen Extra — In-App Diagnostics 2.0
 *  Network probe, source reachability checker, storage/source overview,
 *  sanitized diagnostics report (copy/download) and update/rollback info.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferDiag2) return
  var NS = 'diag2', RELEASES_URL = 'https://github.com/luciferopensource/Lucifer-AstraX/releases'
  var state = { lastProbe: null, lastSources: null, lastAt: 0 }
  var stats = { probes: 0, sourceChecks: 0, reports: 0, downloads: 0, copies: 0 }
  function save() { NG.save(NS, { lastAt: state.lastAt }) }
  function sanitize(s) {
    s = String(s == null ? '' : s)
    s = s.replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/gi, '$1?…')
    s = s.replace(/\b(?:eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{4,})\b/g, '[jwt]')
    s = s.replace(/\b[A-Fa-f0-9]{32,}\b/g, '[hex]')
    s = s.replace(/\b(password|passwd|token|secret|cookie|authorization)\s*[=:]\s*[^\s&,;]+/gi, '$1=[redacted]')
    return s
  }
  function storageBytes() { var n = 0, keys = 0; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); var v = localStorage.getItem(k) || ''; n += k.length + v.length; keys++ } } catch (e) { } return { bytes: n, kb: Math.round(n / 1024), keys: keys } }
  function sources() { try { var a = window.__luciferSourceApi; if (a && typeof a.list === 'function') { var l = a.list(); if (Array.isArray(l)) return l } } catch (e) { } return [] }
  function sourceCount() { var n = sources().length; if (n) return n; try { return window.__v.Catalog.playableChannels().length + window.__v.Catalog.freeChannels().length } catch (e) { return 0 } }
  function appVersion() { try { if (window.__v && window.__v.version) return String(window.__v.version) } catch (e) { } try { if (window.__luciferDesktopOverlay) { } } catch (e) { } try { var b = window.__luciferSafeDiag && window.__luciferSafeDiag.bootInfo ? window.__luciferSafeDiag.bootInfo() : null; if (b && b.version) return String(b.version) } catch (e) { } try { if (window.__APP_VERSION__) return String(window.__APP_VERSION__) } catch (e) { } return '2.8.2' }
  function probeUrl(url, timeoutMs) {
    url = String(url || '').trim(); if (!/^https?:\/\//i.test(url)) return Promise.resolve({ ok: false, url: url, error: 'invalid_url', ms: 0 })
    timeoutMs = Math.max(400, Math.min(15000, Number(timeoutMs) || 4000)); stats.probes++
    var t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now()), ctl = null, timer = null
    try { ctl = new AbortController(); timer = setTimeout(function () { try { ctl.abort() } catch (e) { } }, timeoutMs) } catch (e) { ctl = null }
    var opt = { method: 'GET', mode: 'no-cors', cache: 'no-store' }; if (ctl) opt.signal = ctl.signal
    return fetch(url, opt).then(function (r) { clearTimeout(timer); var ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0); var res = { ok: true, url: sanitize(url), ms: ms, status: r && r.type === 'opaque' ? 'opaque' : (r && r.status || 0) }; state.lastProbe = res; state.lastAt = Date.now(); return res }).catch(function (e) { clearTimeout(timer); var ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0); var res = { ok: false, url: sanitize(url), ms: ms, error: String(e && e.message || e).slice(0, 80) }; state.lastProbe = res; state.lastAt = Date.now(); return res })
  }
  function checkUrls(list, timeoutMs) { var arr = (list || []).slice(0, 10).map(String); return Promise.all(arr.map(function (u) { return probeUrl(u, timeoutMs) })).then(function (rs) { state.lastSources = rs; return rs }) }
  function checkSources(opts) { opts = opts || {}; var srcs = sources().slice(0, Number(opts.limit) || 6); stats.sourceChecks++; if (!srcs.length) { state.lastSources = []; return Promise.resolve([]) } return checkUrls(srcs.map(function (s) { return String(s.uri || '') }), opts.timeoutMs).then(function (rs) { rs.forEach(function (r, i) { r.id = String(srcs[i].id || ''); r.name = String(srcs[i].name || '') }); state.lastSources = rs; return rs }) }
  function errorCount() { try { return (window.__luciferErrors || []).length } catch (e) { return 0 } }
  function buildReport() {
    stats.reports++
    var stor = storageBytes(), env = { app: 'Lucifer AstraX', version: appVersion(), reportGeneratedAt: new Date().toISOString(), platform: navigator.platform || '', userAgent: String(navigator.userAgent || '').replace(/\s+/g, ' '), language: navigator.language || '', online: navigator.onLine !== false, screen: (window.screen ? (screen.width + 'x' + screen.height) : ''), storage: stor, sources: sourceCount(), sourcesList: sources().slice(0, 10).map(function (s) { return { id: String(s.id || ''), name: String(s.name || ''), uri: sanitize(String(s.uri || '')) } }), channels: (function () { try { return window.__v.Catalog.playableChannels().length + window.__v.Catalog.freeChannels().length } catch (e) { return 0 } })(), errors: errorCount(), lastProbe: state.lastProbe, lastSources: state.lastSources, safeMode: (function () { try { return !!window.__luciferSafeDiag.state().safeMode } catch (e) { return false } })(), nextGenModules: window.__luciferNextGen ? window.__luciferNextGen.moduleOrder.slice() : [] }
    return env
  }
  function reportText() { var r = buildReport(); return sanitize(JSON.stringify(r, null, 2)) }
  function copyText(text) { try { if (window.luciferDesktop && typeof window.luciferDesktop.copyText === 'function') { window.luciferDesktop.copyText(text); return true } } catch (e) { } try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); return true } } catch (e) { } return false }
  function copyReport() { var ok = copyText(reportText()); if (ok) stats.copies++; return ok }
  function downloadReport() { try { var blob = new Blob([reportText()], { type: 'text/plain' }); var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'lucifer-diagnostics-v2.txt'; document.body.appendChild(a); a.click(); setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove() } catch (e) { } }, 700); stats.downloads++; return true } catch (e) { return false } }
  function rollbackUrl() { return RELEASES_URL + '?q=release' }
  function rollbackInfo() { return { available: true, url: RELEASES_URL, previousLabel: 'Previous release / rollback installer', note: 'Electron auto-update rollback requires downloading the previous installer from GitHub Releases (installer overwrite).', current: appVersion() } }
  function openRollbackPage() {
    var url = RELEASES_URL
    try { if (window.luciferDesktop && typeof window.luciferDesktop.openExternal === 'function') { window.luciferDesktop.openExternal(url); return true } } catch (e) { }
    try { window.open(url, '_blank'); return true } catch (e) { return false }
  }
  function updateInfo() {
    var base = { version: appVersion(), channel: 'stable', rollback: rollbackInfo() }
    try {
      if (window.luciferDesktop && typeof window.luciferDesktop.getUpdateState === 'function') {
        return Promise.resolve(window.luciferDesktop.getUpdateState()).then(function (st) { return Object.assign(base, { state: st || null }) }).catch(function () { return base })
      }
    } catch (e) { }
    return Promise.resolve(base)
  }

  /* ---------------- Panel ---------------- */
  NG.definePanel('diag2', {
    kicker: 'LUCIFER ASTRAX · IN-APP DIAGNOSTICS 2.0', width: '1020px', title: 'Diagnostics 2.0',
    lead: 'Network test, source reachability, sanitized diagnostics report (copy/download) aur update / rollback info — sab ek panel me.',
    tabs: function () { return [['overview', '🩺 Overview'], ['network', '🌐 Network & Sources'], ['report', '📄 Report & Update']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'overview'
      if (tab === 'network') renderNetwork(host); else if (tab === 'report') renderReport(host); else renderOverview(host)
    },
    actions: [{ label: 'Run all checks', cls: 'pri', fn: function () { runAll(location.protocol.indexOf('http') === 0 ? location.origin : 'https://www.google.com/generate_204'); NG.toast('Running diagnostics…') } }, { label: 'Close', fn: NG.closePanel }],
  })
  function runAll(probeUrlStr) { probeUrl(probeUrlStr || 'https://www.google.com/generate_204', 3500).then(function () { try { NG.refreshPanel() } catch (e) { } }); return true }
  function renderOverview(host) {
    var r = buildReport()
    host.appendChild(NG.statGrid([['Version', r.version], ['Online', r.online ? 'Yes' : 'No'], ['Sources', String(r.sources)], ['Channels', String(r.channels)]]))
    host.appendChild(NG.statGrid([['Storage', r.storage.kb + ' KB · ' + r.storage.keys + ' keys'], ['Errors captured', String(r.errors)], ['Safe Mode', r.safeMode ? 'ON' : 'Off'], ['Next-Gen modules', String(r.nextGenModules.length)]]))
    host.appendChild(NG.el('div', 'vs-ng-hero', 'Quick checks: Overview → Network probe → Report. Report me URLs ke query tokens, JWTs, cookies/passwords aur long hex strings sanitize hote hain.'))
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Run network probe', 'pri', function () { state.probeMsg = 'Probing…'; NG.refreshPanel(); probeUrl('https://www.google.com/generate_204', 3500).then(function (p) { state.probeMsg = p.ok ? ('Reachable · ' + p.ms + ' ms') : ('Unreachable · ' + p.error); NG.refreshPanel() }) }))
    bar.appendChild(NG.button('Copy diagnostics report', '', function () { NG.toast(copyReport() ? 'Report copied' : 'Copy failed') }))
    bar.appendChild(NG.button('Download report', '', function () { NG.toast(downloadReport() ? 'Report downloaded' : 'Download failed') }))
    host.appendChild(bar)
    if (state.probeMsg) host.appendChild(NG.el('div', 'vs-ng-note', state.probeMsg))
    if (state.lastProbe) host.appendChild(NG.row({ title: 'Last probe', desc: state.lastProbe.url + ' · ' + state.lastProbe.ms + ' ms', right: state.lastProbe.ok ? 'OK' : 'FAIL', badge: state.lastProbe.ok ? 'REACHABLE' : 'FAILED', badgeKind: state.lastProbe.ok ? 'good' : 'bad' }))
  }
  function renderNetwork(host) {
    host.appendChild(NG.el('div', 'vs-ng-note', 'Probe URL (http/https) — 4s timeout, no-cors reachability check. Source check har configured source URI ko probe karta hai.'))
    var inp = NG.el('input', 'vs-ng-input'); inp.type = 'text'; inp.id = 'ngDiagProbeUrl'; inp.placeholder = 'https://www.google.com/generate_204'; inp.value = state.uiProbe || 'https://www.google.com/generate_204'; inp.addEventListener('input', function () { state.uiProbe = inp.value }); host.appendChild(inp)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Probe URL', 'pri', function () { state.probeMsg = 'Probing…'; NG.refreshPanel(); probeUrl(inp.value, 4000).then(function (p) { state.probeMsg = (p.ok ? 'Reachable' : 'Failed') + ' · ' + p.ms + ' ms' + (p.error ? ' · ' + p.error : ''); NG.refreshPanel() }) }))
    bar.appendChild(NG.button('Check Sources (' + Math.min(6, sources().length) + ')', '', function () { state.srcMsg = 'Checking sources…'; NG.refreshPanel(); checkSources({ limit: 6, timeoutMs: 3500 }).then(function (rs) { state.srcMsg = rs.length ? (rs.filter(function (x) { return x.ok }).length + '/' + rs.length + ' sources reachable') : 'Koi source configured nahi'; NG.refreshPanel() }) }))
    host.appendChild(bar)
    if (state.probeMsg) host.appendChild(NG.el('div', 'vs-ng-note', state.probeMsg))
    if (state.lastProbe) host.appendChild(NG.row({ title: 'Probe result', desc: state.lastProbe.url + ' · ' + state.lastProbe.ms + ' ms' + (state.lastProbe.error ? ' · ' + state.lastProbe.error : ''), right: state.lastProbe.ok ? 'OK' : 'FAIL', badge: state.lastProbe.ok ? 'REACHABLE' : 'FAILED', badgeKind: state.lastProbe.ok ? 'good' : 'bad' }))
    if (state.srcMsg) host.appendChild(NG.el('div', 'vs-ng-note', state.srcMsg))
    ;(state.lastSources || []).forEach(function (s) { host.appendChild(NG.row({ title: s.name || s.id || 'Source', desc: (s.url || '') + ' · ' + (s.ms || 0) + ' ms' + (s.error ? ' · ' + s.error : ''), right: s.ok ? 'OK' : 'FAIL', badge: s.ok ? 'ONLINE' : 'FAILED', badgeKind: s.ok ? 'good' : 'bad' })) })
  }
  function renderReport(host) {
    var txt = reportText()
    host.appendChild(NG.el('div', 'vs-ng-note', 'Sanitized report (URLs queries redacted, tokens/JWT/hex removed). Save JSON for support / rollback reference.'))
    host.appendChild(NG.el('div', 'vs-ng-pre', txt.slice(0, 1400) + (txt.length > 1400 ? '…' : '')))
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Copy report', 'pri', function () { NG.toast(copyReport() ? 'Report copied' : 'Copy failed') }))
    bar.appendChild(NG.button('Download report', '', function () { NG.toast(downloadReport() ? 'lucifer-diagnostics-v2.txt downloaded' : 'Download failed') }))
    host.appendChild(bar)
    var rb = rollbackInfo()
    host.appendChild(NG.el('div', 'vs-ng-note', 'Update & Rollback'))
    host.appendChild(NG.row({ title: 'Current version', desc: rb.current, right: 'Installed' }))
    host.appendChild(NG.row({ title: rb.previousLabel, desc: rb.note, right: 'GitHub Releases', onClick: function () { openRollbackPage(); NG.toast('Opening GitHub Releases…') } }))
    var chip = NG.el('div', 'vs-ng-chiprow'); chip.appendChild(NG.button('Open rollback / previous releases', '', function () { openRollbackPage(); NG.toast('Opening releases page…') })); host.appendChild(chip)
    updateInfo().then(function (info) {
      try { if (state.lastUpdate) return; state.lastUpdate = info; if (NG.panelOpen() === 'diag2') NG.refreshPanel() } catch (e) { }
    })
    if (state.lastUpdate && state.lastUpdate.state) host.appendChild(NG.row({ title: 'Updater state', desc: sanitize(JSON.stringify(state.lastUpdate.state)).slice(0, 160), right: 'Live' }))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Rollback: Electron installer previous release download se hota hai (GitHub Releases). App data delete nahi hota.'))
  }

  NG.addSettingsRow({ id: 'diag2', label: 'Diagnostics 2.0', desc: 'Network probe, source checker, sanitized report copy/download, update rollback info', value: 'Open', open: function () { NG.openPanel('diag2') } })
  NG.register('diag2', { id: 'diag2', title: 'Diagnostics 2.0', tag: 'DIAG', desc: 'Network + source reachability probes, sanitized report export, update/rollback info.', panel: 'diag2', order: 80 })
  NG.refreshHubRow()
  window.__luciferDiag2 = {
    open: function () { return NG.openPanel('diag2') }, probeUrl: probeUrl, checkUrls: checkUrls, checkSources: checkSources, buildReport: buildReport, reportText: reportText, sanitize: sanitize, copyReport: copyReport, downloadReport: downloadReport, rollbackUrl: rollbackUrl, rollbackInfo: rollbackInfo, openRollbackPage: openRollbackPage, updateInfo: updateInfo, runAll: runAll,
    state: function () { return { stats: Object.assign({}, stats), lastProbe: state.lastProbe, lastSources: state.lastSources ? state.lastSources.length : 0, storage: storageBytes() } },
  }
})();
