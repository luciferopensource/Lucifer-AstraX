/* ------------------------------------------------------------------ *
 *  Link Expiry Trust UI (shared TV / Desktop overlay)
 *  - Expiry pill on the Source chip + StreamBox Sources rows + Source health cards
 *    (green "23h left", amber "<1h", red "Expired")
 *  - One-tap "Refresh tokens" button when tokens are expired / expiring
 *  - Stream Info panel gets a "Token expires" row + Copy expiry time
 *  - Source health cards add latency + expiry badge + last checked
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferExpiryUIInstalled) return
  window.__luciferExpiryUIInstalled = true
  var VERSION = '1.0'

  function lib() { return window.__luciferLinkExpiry || null }
  function css() {
    if (document.getElementById('vs-exp-ui-style')) return
    var st = document.createElement('style'); st.id = 'vs-exp-ui-style'
    st.textContent = [
      '.vs-exp-pill{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;letter-spacing:.02em;padding:3px 9px;border-radius:999px;margin-left:8px;white-space:nowrap;vertical-align:middle;line-height:1.35}',
      '.vs-exp-pill.good{background:rgba(49,214,123,.18);color:#31d67b}',
      '.vs-exp-pill.warn{background:rgba(255,210,63,.22);color:#e0b000}',
      'html[data-vs-theme="dark"] .vs-exp-pill.warn,.vs-dark .vs-exp-pill.warn{color:#ffd23f}',
      '.vs-exp-pill.bad{background:rgba(255,77,109,.22);color:#ff4d6d}',
      '.vs-exp-pill.none{background:rgba(128,138,154,.18);color:var(--muted,#9aa3b2)}',
      '.vs-exp-refresh{background:rgba(56,232,255,.16)!important;color:var(--accent2,#38e8ff)!important;border:1px solid rgba(56,232,255,.35)}',
      '.vs-exp-copy{cursor:pointer;color:var(--accent2,#38e8ff);font-weight:700;text-decoration:underline}',
      '.vs-exp-si-sec .vs-ap-kv{cursor:default}',
      '.vs-exp-toast{position:fixed;left:50%;bottom:88px;transform:translateX(-50%);z-index:10000;background:rgba(10,14,24,.94);color:#fff;padding:10px 18px;border-radius:999px;font:700 14px/1.2 system-ui,"Segoe UI",sans-serif;box-shadow:0 12px 34px rgba(0,0,0,.45);pointer-events:none}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function toastUi(text) {
    try {
      var old = document.querySelector('.vs-exp-toast'); if (old) old.remove()
      var t = document.createElement('div'); t.className = 'vs-exp-toast'; t.textContent = text; document.body.appendChild(t)
      setTimeout(function () { try { t.remove() } catch (e) { } }, 1700)
    } catch (e) { /* ignore */ }
  }
  function sources() { try { var a = window.__luciferSourceApi; return (a && typeof a.list === 'function' && a.list()) || [] } catch (e) { return [] } }
  function activeId() { try { return String(localStorage.getItem('msSource') || localStorage.getItem('lucifer.ms.source') || 'all').trim() || 'all' } catch (e) { return 'all' } }
  function recFor(id) { try { return (window.__luciferSourceHealth && window.__luciferSourceHealth.get(id)) || null } catch (e) { return null } }
  function isTokenUri(uri) { var s = String(uri || '').trim().replace(/^streambox:\/\/open\//i, '').replace(/\/$/, ''); return /^[0-9a-f]{32}$/i.test(s) }
  function sumFor(source) {
    var rec = source ? recFor(source.id) : null
    if (rec && rec.expiry && rec.expiry.total) return { sum: rec.expiry, rec: rec, link: null }
    if (source && !isTokenUri(source.uri)) { var L = lib(); if (L) { var inf = L.info(source.uri, null); if (inf && inf.status !== 'none') return { sum: null, rec: rec, link: inf } } }
    return { sum: null, rec: rec, link: null }
  }
  function pillOf(res) {
    var L = lib(); if (!L) return null
    var now = Date.now()
    if (res.sum) {
      var st = L.summaryStatus(res.sum)
      if (st === 'expired') return { text: 'Expired', cls: 'bad', status: 'expired' }
      if (res.sum.expired > 0) return { text: res.sum.expired + ' expired', cls: 'bad', status: 'expired' }
      var left = (res.sum.dominantAt || res.sum.maxAt) - now
      if (left <= 3600000 || res.sum.soon > 0) return { text: '<1h', cls: 'warn', status: 'soon' }
      return { text: Math.max(1, Math.round(left / 3600000)) + 'h left', cls: 'good', status: 'valid' }
    }
    if (res.link) {
      if (res.link.status === 'expired') return { text: 'Expired', cls: 'bad', status: 'expired' }
      if (res.link.status === 'soon') return { text: '<1h', cls: 'warn', status: 'soon' }
      var lf = res.link.at - now
      return { text: Math.max(1, Math.round(lf / 3600000)) + 'h left', cls: 'good', status: 'valid' }
    }
    return null
  }
  function worstPill() {
    var list = sources(); var worst = null, any = false
    list.forEach(function (s) {
      var p = pillOf(sumFor(s)); if (!p) return; any = true
      var rank = p.status === 'expired' ? 3 : (p.status === 'soon' ? 2 : 1)
      if (!worst || rank > worst.rank) worst = { rank: rank, pill: p }
    })
    if (!worst) return any ? { text: 'No expiry', cls: 'none' } : null
    return worst.pill
  }
  function activePill() {
    var id = activeId()
    if (id && id !== 'all') { var s = sources().filter(function (x) { return x.id === id })[0]; return s ? pillOf(sumFor(s)) : null }
    return worstPill()
  }
  function setPill(host, pill, cls) {
    if (!host) return
    var el = host.querySelector(':scope > .vs-exp-pill')
    if (!pill) { if (el) el.remove(); return }
    if (!el) { el = document.createElement('span'); host.appendChild(el) }
    var want = 'vs-exp-pill ' + (pill.cls || '') + (cls ? ' ' + cls : '')
    if (el.className !== want) el.className = want
    if (el.textContent !== pill.text) el.textContent = pill.text
  }
  // 1) Source chip pill (Home / Free TV / HD filter chip "Source")
  function decorateChip() {
    var p = activePill(); if (!p) return
    var chips = document.querySelectorAll('.col-cats .srccat')
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i]; var first = c.firstElementChild
      if (!first || !/^Source$/i.test((first.textContent || '').trim())) continue
      var n = c.querySelector('.n') || first
      // append pill after the value (not inside .n to keep its label clean)
      var host = c
      setPill(host, p)
    }
  }
  // 2) StreamBox Sources manager rows
  function decorateRows() {
    var mgr = document.querySelector('.vs-srcmgr'); if (!mgr) return
    var rows = mgr.querySelectorAll('.vs-srcrow')
    if (!rows.length) return
    var list = sources()
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i]; var nm = r.querySelector('.vs-src-name'); if (!nm) continue
      var name = (nm.textContent || '').replace(/\s+/g, ' ').trim()
      var src = null
      for (var j = 0; j < list.length; j++) { if ((list[j].name || '').trim() === name) { src = list[j]; break } }
      if (!src) continue
      var p = pillOf(sumFor(src)); if (p) setPill(nm, p, 'vs-exp-row-pill')
    }
  }
  // 3) Source health cards: expiry badge + last checked + Refresh tokens
  function refreshTokens() {
    try { toastUi('Refreshing playlist tokens…') } catch (e) { }
    try {
      if (window.__luciferSourceHealth && typeof window.__luciferSourceHealth.check === 'function') window.__luciferSourceHealth.check()
      else if (typeof window.refreshManagedSources === 'function') window.refreshManagedSources()
    } catch (e) { /* ignore */ }
    return true
  }
  function decorateHealth() {
    var rows = document.querySelectorAll('.vs-health-row'); if (!rows.length) return
    var list = sources()
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i]; var nmEl = row.querySelector('.vs-health-name'); if (!nmEl) continue
      var name = (nmEl.textContent || '').replace(/\s+/g, ' ').trim()
      var src = null
      for (var k = 0; k < list.length; k++) { if ((list[k].name || '').trim() === name) { src = list[k]; break } }
      if (!src) continue
      var res = sumFor(src); var pill = pillOf(res); var rec = res.rec || {}
      // badge in the top row after the health badge
      var top = row.querySelector('.top')
      if (top) { setPill(top, pill || { text: isTokenUri(src.uri) ? 'No expiry' : 'No tokens', cls: 'none' }, 'vs-exp-health-pill') }
      // last checked + expiry in stats line
      var stats = row.querySelector('.vs-health-stats')
      if (stats) {
        var txt = stats.textContent || ''
        if (!/Last checked:/i.test(txt)) { stats.textContent = txt + '  \u00b7  Last checked: ' + (rec.lastCheckedAt ? 'just now' : 'not yet') }
      }
      // Refresh tokens button when expiry is expired / <1h (or link expired)
      var acts = row.querySelector('.acts')
      if (acts) {
        var need = pill && (pill.status === 'expired' || pill.status === 'soon')
        var btn = acts.querySelector('.vs-exp-refresh')
        if (need && !btn) {
          btn = document.createElement('div'); btn.className = 'btn small vs-exp-refresh'; btn.setAttribute('data-f', ''); btn.setAttribute('role', 'button'); btn.setAttribute('tabindex', '-1')
          btn.textContent = 'Refresh tokens'
          btn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); refreshTokens() })
          acts.insertBefore(btn, acts.firstChild)
        } else if (!need && btn) btn.remove()
      }
    }
  }
  // 4) Stream Info panel: Token expires row + Copy expiry time
  function currentLinkInfo() {
    var L = lib(); if (!L) return { info: null, text: 'Not in link' }
    try {
      var ap = window.__luciferAstraPlayer
      var srcs = ap && typeof ap.channelSources === 'function' ? (ap.channelSources() || []) : []
      var cur = null
      for (var i = 0; i < srcs.length; i++) if (srcs[i] && srcs[i].current) { cur = srcs[i]; break }
      if (!cur && srcs.length) cur = srcs[0]
      if (cur) { var a = L.info(cur.url || '', cur.headers || null); if (a && a.status !== 'none') return { info: a, text: L.infoText(a) } }
    } catch (e) { /* ignore */ }
    try { var d = window.__luciferDoctor && typeof window.__luciferDoctor.stats === 'function' ? window.__luciferDoctor.stats() : null; if (d && d.expiry && d.expiry.status !== 'none') return { info: d.expiry, text: d.expiryText || L.infoText(d.expiry) } } catch (e) { /* ignore */ }
    return { info: null, text: 'Not in link' }
  }
  function copyExpiry(info) {
    var when = info && info.at ? new Date(info.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : ''
    var msg = when ? ('Token expires: ' + when) : 'No expiry in this link'
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(msg) } catch (e) { /* ignore */ }
    try { if (window.luciferDesktop && typeof window.luciferDesktop.copyText === 'function') window.luciferDesktop.copyText(msg) } catch (e) { /* ignore */ }
    toastUi(when ? 'Expiry copied' : 'No expiry to copy')
  }
  function decorateStreamInfo() {
    var bodies = document.querySelectorAll('.vs-ap-pbody'); if (!bodies.length) return
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i]
      var heads = body.querySelectorAll('.vs-ap-sec > h4'); var hasSrc = false, hasPb = false
      for (var h = 0; h < heads.length; h++) { var t = (heads[h].textContent || '').trim(); if (/^SOURCE$/i.test(t)) hasSrc = true; if (/^PLAYBACK$/i.test(t)) hasPb = true }
      if (!hasSrc || !hasPb) continue
      var cur = currentLinkInfo()
      var sec = body.querySelector('.vs-exp-si-sec')
      if (!sec) {
        sec = document.createElement('div'); sec.className = 'vs-ap-sec vs-exp-si-sec'
        var h4 = document.createElement('h4'); h4.textContent = 'TOKEN'; sec.appendChild(h4)
        var grid = document.createElement('div'); grid.className = 'vs-ap-grid'
        var kv1 = document.createElement('div'); kv1.className = 'vs-ap-kv'
        var k1 = document.createElement('div'); k1.className = 'vs-ap-k'; k1.textContent = 'Token expires'
        var v1 = document.createElement('div'); v1.className = 'vs-ap-v'; v1.setAttribute('data-exp-sr', 'val')
        kv1.appendChild(k1); kv1.appendChild(v1); grid.appendChild(kv1)
        var kv2 = document.createElement('div'); kv2.className = 'vs-ap-kv'
        var k2 = document.createElement('div'); k2.className = 'vs-ap-k'; k2.textContent = 'Copy'
        var v2 = document.createElement('div'); v2.className = 'vs-ap-v'
        var cp = document.createElement('span'); cp.className = 'vs-exp-copy'; cp.setAttribute('data-f', ''); cp.setAttribute('role', 'button'); cp.textContent = 'Copy expiry time'
        cp.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); copyExpiry(currentLinkInfo().info) })
        v2.appendChild(cp); kv2.appendChild(k2); kv2.appendChild(v2); grid.appendChild(kv2)
        sec.appendChild(grid); body.appendChild(sec)
      }
      var vEl = sec.querySelector('[data-exp-sr="val"]')
      if (vEl) {
        var want = cur.text
        if (vEl.textContent !== want) vEl.textContent = want
        var st = cur.info ? cur.info.status : 'none'
        vEl.style.color = st === 'expired' ? '#ff6b6b' : (st === 'soon' ? '#f5b83d' : '')
        vEl.classList.toggle('na', st === 'none')
      }
    }
  }
  function tick() {
    try { decorateChip() } catch (e) { }
    try { decorateRows() } catch (e) { }
    try { decorateHealth() } catch (e) { }
    try { decorateStreamInfo() } catch (e) { }
  }
  function boot() { css(); tick(); setInterval(tick, 260) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  window.__luciferExpiryUI = {
    version: VERSION,
    refreshTokens: refreshTokens,
    copyExpiry: function () { copyExpiry(currentLinkInfo().info) },
    state: function () {
      return {
        activeSource: activeId(),
        pill: activePill(),
        chipPills: document.querySelectorAll('.col-cats .srccat .vs-exp-pill').length,
        rowPills: document.querySelectorAll('.vs-srcrow .vs-exp-pill').length,
        healthPills: document.querySelectorAll('.vs-health-row .vs-exp-pill').length,
        refreshBtns: document.querySelectorAll('.vs-exp-refresh').length,
        streamInfoExpiry: (function () { var e = document.querySelector('.vs-exp-si-sec [data-exp-sr="val"]'); return e ? e.textContent : '' })(),
      }
    },
    _test: { pillOf: pillOf, sumFor: sumFor, worstPill: worstPill, tick: tick, currentLinkInfo: currentLinkInfo },
  }
})();
