/* ------------------------------------------------------------------ *
 *  Next-Gen #7 — Source Health 2.0
 *  Per-source health score (0–100), latency + expiry badges, best-source
 *  recommendation, one-tap refresh all and auto-failover toggle.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferHealth2) return
  var NS = 'health2', HEALTH_KEY = 'lucifer.source.health.v1', STATS_KEY = 'lucifer.source.failover.stats.v1', STATS2_KEY = 'lucifer.source.failover.stats.v2'
  var prefs = Object.assign({ autoFailover: true, preferHealthy: true }, NG.load(NS, {}))
  var stats = { refreshes: 0, failovers: 1, refreshesAt: 0 }
  function save() { NG.save(NS, prefs) }
  function health() { return window.__luciferSourceHealth || null }
  function sourceList() {
    try { var api = window.__luciferSourceApi; if (api && typeof api.list === 'function') { var l = api.list(); if (Array.isArray(l)) return l.filter(function (s) { return s && s.id }) } } catch (e) { }
    try { var arr = JSON.parse(localStorage.getItem('lucifer.sources.v1') || '[]'); if (Array.isArray(arr)) return arr } catch (e) { }
    return []
  }
  function records() { try { var o = JSON.parse(localStorage.getItem(HEALTH_KEY) || '{}'); return o && typeof o === 'object' ? o : {} } catch (e) { return {} } }
  // Score a source from its persisted health record. Exposed for deterministic tests.
  function scoreRecord(rec) {
    rec = rec || {}
    if (rec.expired) return 10
    if (rec.error) return 25
    if (rec.lastSuccess) {
      var lat = Number(rec.latencyMs)
      if (isFinite(lat) && lat > 0) { if (lat > 3500) return 60; if (lat > 1500) return 80 }
      return 100
    }
    return 55
  }
  function relTime(ms) { if (!ms) return 'never'; var d = Math.max(0, Date.now() - Number(ms)); if (d < 60000) return 'just now'; if (d < 3600000) return Math.round(d / 60000) + 'm ago'; if (d < 86400000) return Math.round(d / 3600000) + 'h ago'; return Math.round(d / 86400000) + 'd ago' }
  function scores() {
    var srcs = sourceList(), all = records(), h = health(), out = []
    srcs.forEach(function (s) {
      var rec = all[String(s.id)] || {}, sc = scoreRecord(rec), exp = { text: '', cls: '' }, token = false
      try { if (h && typeof h.expiryFor === 'function') exp = h.expiryFor(s, rec) || exp } catch (e) { }
      try { if (h && h._test && typeof h._test.isTokenSource === 'function') token = !!h._test.isTokenSource(s) } catch (e) { }
      var status = rec.expired ? 'expired' : (rec.error ? 'error' : (rec.lastSuccess ? 'healthy' : 'unchecked'))
      out.push({ id: String(s.id), name: String(s.name || s.id), score: sc, status: status, latencyMs: isFinite(Number(rec.latencyMs)) ? Number(rec.latencyMs) : null, error: String(rec.error || ''), lastCheckedAt: Number(rec.lastCheckedAt) || 0, expiry: String(exp.text || ''), expiryCls: String(exp.cls || ''), tokenSource: token })
    })
    out.sort(function (a, b) { return b.score - a.score || a.name.localeCompare(b.name) })
    return out
  }
  function summary() {
    var list = scores(), healthy = 0, bad = 0, expired = 0, sum = 0
    list.forEach(function (s) { sum += s.score; if (s.status === 'healthy') healthy++; else if (s.status === 'expired') expired++; else if (s.status === 'error') bad++ })
    return { total: list.length, healthy: healthy, bad: bad, expired: expired, unchecked: Math.max(0, list.length - healthy - bad - expired), avgScore: list.length ? Math.round(sum / list.length) : 0, best: list[0] || null }
  }
  function refreshAll() { stats.refreshes++; stats.refreshesAt = Date.now(); try { var h = health(); if (h && typeof h.check === 'function') { h.check(); return true } } catch (e) { } return false }
  function bestSource() { return scores().filter(function (s) { return s.status === 'healthy' || s.status === 'unchecked' })[0] || null }
  // Wrap the base failover helper so auto-failover toggle has real effect (default on → identical behaviour).
  try {
    var orig = window.__luciferFailoverTake
    if (typeof orig === 'function' && !orig.__ngHealthWrapped) {
      var wrapped = function (view, err) { if (!prefs.autoFailover) return null; stats.failovers++; return orig(view, err) }
      wrapped.__ngHealthWrapped = true; window.__luciferFailoverTake = wrapped
    }
  } catch (e) { }
  function setAutoFailover(on) { prefs.autoFailover = !!on; save(); return prefs.autoFailover }
  function setPreferHealthy(on) { prefs.preferHealthy = !!on; save(); return prefs.preferHealthy }

  /* ---------------- Panel ---------------- */
  NG.definePanel('health2', {
    kicker: 'LUCIFER ASTRAX · SOURCE HEALTH 2.0', width: '1000px', title: 'Source Health 2.0',
    lead: 'Har source ka health score (0–100), latency + expiry badges, best-source pick, one-tap refresh aur auto-failover switch.',
    tabs: function () { return [['sources', '📡 Sources & Scores'], ['auto', '🛡️ Auto-Failover']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg .vs-ng-tab.on'); var tab = act ? act.getAttribute('data-ng-tab') : 'sources'
      if (tab === 'auto') renderAuto(host); else renderSources(host)
    },
    actions: [{ label: 'Refresh all', cls: 'pri', fn: function () { var ok = refreshAll(); NG.toast(ok ? 'Source health check start hua…' : 'Health check available nahi'); NG.refreshPanel() } }, { label: 'Close', fn: NG.closePanel }],
  })
  function badgeKind(sc) { return sc >= 75 ? 'good' : (sc >= 45 ? 'warn' : 'bad') }
  function renderSources(host) {
    var list = scores(), sum = summary()
    host.appendChild(NG.statGrid([['Sources', String(sum.total)], ['Healthy', String(sum.healthy)], ['Avg score', sum.total ? sum.avgScore + '/100' : '—'], ['Best source', sum.best ? sum.best.name.slice(0, 18) : '—']]))
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('One-tap Refresh All', 'pri', function () { refreshAll(); NG.toast('Refreshing source health…'); NG.refreshPanel() }))
    bar.appendChild(NG.button('Open Classic Health Dashboard', '', function () { try { NG.closePanel(); health().open() } catch (e) { } }))
    host.appendChild(bar)
    if (!list.length) { host.appendChild(NG.el('div', 'vs-ng-note', 'Koi source nahi mila — Settings → Sources me source add karein.')); return }
    list.forEach(function (s) {
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-src', s.id)
      var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', s.name)
      t.appendChild(NG.el('span', 'vs-ng-badge ' + badgeKind(s.score), s.score + '/100'))
      t.appendChild(NG.el('span', 'vs-ng-badge ' + (s.status === 'healthy' ? 'good' : s.status === 'error' || s.status === 'expired' ? 'bad' : 'info'), s.status.toUpperCase()))
      if (s.tokenSource) t.appendChild(NG.el('span', 'vs-ng-badge info', 'TOKEN'))
      txt.appendChild(t)
      var parts = ['Latency: ' + (s.latencyMs != null ? s.latencyMs + ' ms' : '—'), 'Checked: ' + relTime(s.lastCheckedAt)]
      if (s.expiry) parts.push('Expiry: ' + s.expiry)
      if (s.error) parts.push('Error: ' + s.error.slice(0, 60))
      txt.appendChild(NG.el('div', 'd', parts.join(' · ')))
      row.appendChild(txt); host.appendChild(row)
    })
    host.appendChild(NG.el('div', 'vs-ng-note', 'Score: healthy 100 (slow latency 1500ms+ → 80, 3500ms+ → 60) · error 25 · expired 10 · unchecked 55. Best source list ke top par.'))
  }
  function renderAuto(host) {
    host.appendChild(NG.toggleRow('ngHealthAuto', 'Auto-failover', 'Playback error / expired token par next healthy mirror par khud switch karo (Smart Failover wrapper).', prefs.autoFailover, function (on) { setAutoFailover(on); NG.refreshPanel() }))
    host.appendChild(NG.toggleRow('ngHealthPrefer', 'Prefer healthy sources', 'Recommendation me healthy source ko pehle rakho, slow/expired mirror skip karo.', prefs.preferHealthy, function (on) { setPreferHealthy(on); NG.refreshPanel() }))
    var sum = summary(), best = bestSource()
    host.appendChild(NG.statGrid([['Auto-failover', prefs.autoFailover ? 'ON' : 'OFF'], ['Failover hooks', String(stats.failovers)], ['Refresh taps', String(stats.refreshes)], ['Best source', best ? best.name : '—']]))
    host.appendChild(NG.el('div', 'vs-ng-hero', best ? ('Recommended: ' + best.name + ' · score ' + best.score + '/100' + (best.latencyMs != null ? ' · ' + best.latencyMs + ' ms' : '') + (best.expiry ? ' · ' + best.expiry : '')) : 'Koi healthy source nahi — pehle sources add / refresh karein.'))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Auto-failover ON par hi base failover engine chalta hai; OFF karte hi playback error par source switch nahi hoga (manual control).'))
  }

  NG.addSettingsRow({ id: 'health2', label: 'Source Health 2.0', desc: 'Health score, latency + expiry badges, best source, one-tap refresh, auto-failover', value: 'Open', open: function () { NG.openPanel('health2') } })
  NG.register('health2', { id: 'health2', title: 'Source Health 2.0', tag: 'HEALTH', desc: 'Source health score 0–100, latency/expiry badges, best-source pick, one-tap refresh all, auto-failover toggle.', panel: 'health2', order: 35 })
  NG.refreshHubRow()
  window.__luciferHealth2 = {
    open: function () { return NG.openPanel('health2') }, sources: scores, summary: summary, bestSource: bestSource, refreshAll: refreshAll, setAutoFailover: setAutoFailover, setPreferHealthy: setPreferHealthy, prefs: function () { return Object.assign({}, prefs) },
    state: function () { return { prefs: Object.assign({}, prefs), stats: Object.assign({}, stats), summary: summary() } },
    _test: { scoreRecord: scoreRecord, relTime: relTime, sourceList: sourceList },
  }
})();
