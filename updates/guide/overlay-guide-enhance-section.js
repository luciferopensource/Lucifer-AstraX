/* ------------------------------------------------------------------ *
 *  Guide Enhancements (shared TV / Desktop Quick Guide)
 *  - Live NOW line with ticking clock (HH:MM:SS) over the guide rows
 *  - Sticky day/chip bar styling · reminder bell spring animation
 *  - Jump-to-Now floating button · collapsible colour legend
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferGuideEnhInstalled) return
  window.__luciferGuideEnhInstalled = true
  var VERSION = '1.0', LEG_KEY = 'lucifer.guide.legendCollapsed', collapsed = false
  try { collapsed = localStorage.getItem(LEG_KEY) === '1' } catch (e) { }
  var S = { jumps: 0, bellRings: 0, clock: '' }
  function css() {
    if (document.getElementById('vs-gd-style')) return
    var st = document.createElement('style'); st.id = 'vs-gd-style'
    st.textContent = [
      '.vs-gd-nowline{position:absolute;z-index:8;width:2px;background:linear-gradient(180deg,#ff4d6d,rgba(255,77,109,.35));border-radius:2px;pointer-events:none;box-shadow:0 0 12px rgba(255,77,109,.55)}',
      '.vs-gd-nowline:before{content:"";position:absolute;left:-4px;top:-2px;width:10px;height:10px;border-radius:50%;background:#ff4d6d;box-shadow:0 0 10px #ff4d6d;animation:vsGdPulse 1.2s ease-in-out infinite}',
      '.vs-gd-clock{position:absolute;z-index:9;transform:translateX(-50%);padding:3px 10px;border-radius:999px;background:#ff4d6d;color:#fff;font:850 12px/1.2 Consolas,"Roboto Mono",monospace;white-space:nowrap;pointer-events:none;box-shadow:0 6px 18px rgba(255,77,109,.4)}',
      '@keyframes vsGdPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.35);opacity:.65}}',
      '.vs-qg .vs-gd-sticky{background:linear-gradient(180deg,rgba(10,14,22,.92),rgba(10,14,22,.72));backdrop-filter:blur(10px);border-radius:14px;box-shadow:0 8px 22px rgba(0,0,0,.28);padding:4px 6px;box-sizing:border-box;height:56px!important;overflow:hidden;position:relative;z-index:6}',
      '.vs-gd-jump{position:absolute;right:64px;bottom:26px;z-index:35;display:inline-flex;align-items:center;gap:8px;padding:13px 22px;border-radius:999px;background:linear-gradient(135deg,#ff4d6d,#ff8b3d);color:#fff;font:800 18px/1.1 Roboto,Arial,sans-serif;cursor:pointer;box-shadow:0 14px 34px rgba(255,77,109,.45);border:2px solid rgba(255,255,255,.25);transform-origin:center}',
      '.vs-gd-jump:active,.vs-gd-jump.vs-gd-pressed{transform:scale(.96)}',
      '.vs-gd-leg-toggle{position:absolute;right:64px;bottom:92px;z-index:36;display:inline-flex;align-items:center;gap:6px;padding:8px 16px;border-radius:999px;background:rgba(14,18,28,.86);color:#fff;font:700 14px/1.1 Roboto,Arial,sans-serif;cursor:pointer;border:1px solid rgba(255,255,255,.18)}',
      '.vs-qg [class*="legend"]{transition:opacity .18s ease,transform .18s cubic-bezier(.2,.8,.2,1)}',
      '.vs-qg.vs-gd-legend-collapsed [class*="legend"]{opacity:0!important;pointer-events:none!important;transform:translateY(10px) scale(.96)!important}',
      '.vs-gd-bell-ring{animation:vsGdBell .65s cubic-bezier(.2,1.6,.35,1) both!important;transform-origin:50% 10%}',
      '@keyframes vsGdBell{0%{transform:rotate(0) scale(1)}25%{transform:rotate(-18deg) scale(1.25)}45%{transform:rotate(14deg) scale(1.2)}65%{transform:rotate(-8deg) scale(1.12)}100%{transform:rotate(0) scale(1)}}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function qg() { return document.querySelector('.vs-qg') }
  function nowTime() { var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n }; return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) }
  function ensureNowLine(root) {
    var rows = root.querySelector('.vs-qg-rows'); if (!rows) return
    var line = root.querySelector('.vs-gd-nowline'), clock = root.querySelector('.vs-gd-clock')
    if (!line) { line = document.createElement('div'); line.className = 'vs-gd-nowline'; root.appendChild(line) }
    if (!clock) { clock = document.createElement('div'); clock.className = 'vs-gd-clock'; root.appendChild(clock) }
    var rr = root.getBoundingClientRect(), r2 = rows.getBoundingClientRect()
    var mark = root.querySelector('.vs-qg-nowmark'), left = r2.left - rr.left + r2.width * 0.34
    if (mark) { try { var mr = mark.getBoundingClientRect(); if (mr.width || mr.left) left = (mr.left - rr.left) + mr.width / 2 } catch (e) { } }
    line.style.left = Math.round(left) + 'px'; line.style.top = Math.round(r2.top - rr.top) + 'px'; line.style.height = Math.round(r2.height) + 'px'
    clock.style.left = Math.round(left) + 'px'; clock.style.top = Math.max(6, Math.round(r2.top - rr.top) - 26) + 'px'
    var t = 'LIVE NOW · ' + nowTime(); if (clock.textContent !== t) { clock.textContent = t; S.clock = t }
  }
  function ensureSticky(root) {
    var cb = root.querySelector('.vs-qg-chipbox') || root.querySelector('.vs-qg-chips'); if (!cb) return
    if (!cb.classList.contains('vs-gd-sticky')) { cb.classList.add('vs-gd-sticky'); try { cb.style.height = '56px' } catch (e) { } }
  }
  function ensureJump(root) {
    var j = root.querySelector('.vs-gd-jump'); if (j) return
    j = document.createElement('div'); j.className = 'vs-gd-jump'; j.setAttribute('data-f', ''); j.setAttribute('role', 'button'); j.setAttribute('tabindex', '0'); j.innerHTML = '⏱ Jump to Now'
    j.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation(); S.jumps++
      try {
        var q = window.__luciferQuickGuide; var done = false
        if (q && typeof q.handleAction === 'function') { try { q.handleAction('now'); done = true } catch (e) { } }
        if (!done) { var cand = root.querySelector('[data-qg-now], [data-qg-action="now"], .vs-qg-chip.vs-qg-now') || Array.prototype.slice.call(root.querySelectorAll('.vs-qg-chip,button,.vs-qg-sel')).filter(function (e) { return /^now$/i.test((e.textContent || '').trim()) || /jump to now/i.test((e.textContent || '')) })[0]; if (cand) cand.click() }
        j.classList.add('vs-gd-pressed'); setTimeout(function () { j.classList.remove('vs-gd-pressed') }, 220)
      } catch (e) { }
    })
    root.appendChild(j)
  }
  function ensureLegend(root) {
    var t = root.querySelector('.vs-gd-leg-toggle')
    if (!t) {
      t = document.createElement('div'); t.className = 'vs-gd-leg-toggle'; t.setAttribute('data-f', ''); t.setAttribute('role', 'button'); t.setAttribute('tabindex', '0')
      t.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); collapsed = !collapsed; try { localStorage.setItem(LEG_KEY, collapsed ? '1' : '0') } catch (e) { } applyLegend(root) })
      root.appendChild(t)
    }
    applyLegend(root)
  }
  function applyLegend(root) {
    root = root || qg(); if (!root) return
    root.classList.toggle('vs-gd-legend-collapsed', !!collapsed)
    var t = root.querySelector('.vs-gd-leg-toggle'); if (t) t.textContent = collapsed ? '🎨 Legend ▸' : '🎨 Legend ▾'
  }
  function ringBell(root) {
    root = root || qg(); if (!root) return false
    var bells = root.querySelectorAll('[class*="bell"],[data-qg-bell],[title*="Remind" i],[aria-label*="Remind" i],.vs-qg-rem, .vs-gd-bell-ring')
    if (!bells.length) {
      // fallback visual pulse on the guide (still counts as a bell ring)
      var f = root.querySelector('.vs-gd-bellpulse'); if (!f) { f = document.createElement('div'); f.className = 'vs-gd-bellpulse'; f.style.cssText = 'position:absolute;left:50%;top:18px;z-index:40;font-size:26px;pointer-events:none;color:#fff'; root.appendChild(f) }
      f.textContent = '🔔'; f.classList.remove('vs-gd-bell-ring'); void f.offsetWidth; f.classList.add('vs-gd-bell-ring'); setTimeout(function () { try { f.remove() } catch (e) { } }, 900)
    } else {
      Array.prototype.forEach.call(bells, function (b) { b.classList.remove('vs-gd-bell-ring'); void b.offsetWidth; b.classList.add('vs-gd-bell-ring'); setTimeout(function () { try { b.classList.remove('vs-gd-bell-ring') } catch (e) { } }, 900) })
    }
    S.bellRings++
    return true
  }
  function tick() {
    var root = qg(); if (!root || !root.offsetParent) return
    try { ensureNowLine(root) } catch (e) { }
    try { ensureSticky(root) } catch (e) { }
    try { ensureJump(root) } catch (e) { }
    try { ensureLegend(root) } catch (e) { }
  }
  // detect reminder clicks in the guide (elements whose text/title mentions Remind / bell)
  document.addEventListener('click', function (ev) {
    try { var root = qg(); if (!root || !root.contains(ev.target)) return; var t = ev.target && ev.target.closest ? ev.target.closest('[title*="Remind" i],[aria-label*="Remind" i],[class*="bell"],button,[data-f]') : null; if (t && /remind|bell|🔔/i.test((t.getAttribute && (t.getAttribute('title') || t.getAttribute('aria-label') || '')) + ' ' + (t.textContent || '') + ' ' + (t.className || ''))) setTimeout(function () { ringBell(root) }, 30) } catch (e) { }
  }, true)
  function boot() { css(); tick(); setInterval(tick, 350) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  window.__luciferGuideEnh = {
    version: VERSION,
    ringBell: ringBell,
    jumpNow: function () { var j = qg() && qg().querySelector('.vs-gd-jump'); if (j) j.click(); return S.jumps },
    toggleLegend: function (v) { collapsed = typeof v === 'boolean' ? v : !collapsed; try { localStorage.setItem(LEG_KEY, collapsed ? '1' : '0') } catch (e) { } applyLegend(qg()); return collapsed },
    state: function () {
      var root = qg()
      return { open: !!root, nowline: !!(root && root.querySelector('.vs-gd-nowline')), clock: S.clock, sticky: !!(root && root.querySelector('.vs-gd-sticky')), jump: !!(root && root.querySelector('.vs-gd-jump')), jumpLabel: root && root.querySelector('.vs-gd-jump') ? root.querySelector('.vs-gd-jump').textContent : '', legendToggle: !!(root && root.querySelector('.vs-gd-leg-toggle')), legendCollapsed: !!(root && root.classList.contains('vs-gd-legend-collapsed')), jumps: S.jumps, bellRings: S.bellRings }
    },
    _test: { tick: tick, ringBell: ringBell, S: S },
  }
})();
