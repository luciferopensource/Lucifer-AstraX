/* ------------------------------------------------------------------ *
 *  TV 10-foot Polish (shared TV overlay)
 *  - Bigger glow focus ring · focus memory across screens · smooth D-pad scroll
 *  - Remote key legend overlay (floating toggle)
 *  - Larger Now/Next ticker + bigger channel logo tiles
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferTvPolishInstalled) return
  window.__luciferTvPolishInstalled = true
  var VERSION = '1.0', FOCUS_KEY = 'lucifer.tv.focusMemory', LEG_KEY = 'lucifer.tv.keyLegendOpen'
  var S = { restores: 0, smoothScrolls: 0, nowNext: 0, logoTiles: 0, legendToggles: 0 }
  var legendOpen = false; try { legendOpen = localStorage.getItem(LEG_KEY) === '1' } catch (e) { }
  var lastScreen = null, lastFocus = null, restoreTimer = 0
  function isTv() { try { return document.documentElement.classList.contains('vs-tv') || !window.luciferDesktop } catch (e) { return true } }
  function css() {
    if (document.getElementById('vs-tvpolish-style')) return
    var st = document.createElement('style'); st.id = 'vs-tvpolish-style'
    st.textContent = [
      'html.vs-tv .focus,html.vs-tv [data-f].focus,html.vs-tv .srow.focus,html.vs-tv .vs-srcrow.focus,html.vs-tv .vs-qg-row:focus{outline:4px solid #38e8ff!important;outline-offset:3px!important;box-shadow:0 0 0 4px rgba(56,232,255,.85),0 0 36px rgba(56,232,255,.55)!important;transform:scale(1.025);transition:transform .14s ease,box-shadow .14s ease,outline-color .14s ease;border-radius:14px}',
      'html.vs-tv .focus:focus-visible,html.vs-tv [data-f]:focus-visible{outline:4px solid #38e8ff!important;box-shadow:0 0 0 4px rgba(56,232,255,.85),0 0 36px rgba(56,232,255,.55)!important}',
      'html.vs-tv,html.vs-tv .set-main,html.vs-tv .screen,html.vs-tv .vs-health-list,html.vs-tv .scroll{scroll-behavior:smooth}',
      'html.vs-tv .vs-tv-ticker,html.vs-tv .hud .now,html.vs-tv .hud .next,html.vs-tv .screen.player .hud [class*="now"],html.vs-tv .screen.player .hud [class*="next"]{font-size:22px!important;line-height:1.25!important;font-weight:800!important;letter-spacing:.01em}',
      'html.vs-tv .vs-tv-logotile,html.vs-tv .vs-qg-logo,html.vs-tv .vs-qg-logo .logo{width:88px!important;height:88px!important;border-radius:18px!important;box-shadow:0 8px 22px rgba(0,0,0,.35),0 0 0 2px rgba(255,255,255,.12)!important}',
      '.vs-tv-legend-btn{position:fixed;left:22px;bottom:22px;z-index:10020;display:flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;background:rgba(10,14,24,.86);color:#fff;font:800 15px/1.1 system-ui,"Segoe UI",Roboto,sans-serif;cursor:pointer;border:1px solid rgba(255,255,255,.18);box-shadow:0 10px 26px rgba(0,0,0,.35)}',
      '.vs-tv-legend-btn:hover{background:#fff;color:#0a0d12}',
      '.vs-tv-legend{position:fixed;left:22px;bottom:78px;z-index:10021;display:none;grid-template-columns:repeat(3,minmax(170px,1fr));gap:8px;padding:16px;border-radius:18px;background:rgba(10,14,24,.96);color:#f2f5fa;border:1px solid rgba(255,255,255,.14);box-shadow:0 22px 60px rgba(0,0,0,.55);font:600 14px/1.25 system-ui,"Segoe UI",Roboto,sans-serif;max-width:min(820px,90vw)}',
      '.vs-tv-legend.on{display:grid}',
      '.vs-tv-legend .row{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:10px;background:rgba(255,255,255,.06)}',
      '.vs-tv-legend .k{display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:28px;padding:0 8px;border-radius:8px;font-weight:850;font-size:12px;color:#04141a;background:#e7edf7}',
      '.vs-tv-legend .k.red{background:#ff3b4f;color:#fff}.vs-tv-legend .k.green{background:#31d67b;color:#04141a}.vs-tv-legend .k.yellow{background:#ffd23f;color:#2a2100}.vs-tv-legend .k.blue{background:#4d8dff;color:#fff}',
      '.vs-tv-legend .t{font-size:14px;font-weight:700}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function keyOf(el) {
    if (!el) return ''
    try {
      var k = el.getAttribute('data-tvmem') || el.getAttribute('data-ap-key') || el.getAttribute('data-labs-act') || el.getAttribute('data-tab') || el.id || ''
      if (!k) k = (el.getAttribute('aria-label') || el.getAttribute('title') || (el.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 46)
      var cls = String(el.className || '').split(/\s+/).filter(function (c) { return c && c !== 'focus' })[0] || el.tagName
      return cls + '::' + k
    } catch (e) { return '' }
  }
  function findFocusEl(screen) {
    if (!screen) return null
    return screen.querySelector('.focus, [data-f].focus') || null
  }
  function tvActive() { try { if (isTv()) document.documentElement.classList.add('vs-tv') } catch (e) { } return isTv() }
  function rememberAndRestore() {
    var scr = document.querySelector('.screen'); if (!scr) return
    var f = findFocusEl(scr)
    if (f && scr === lastScreen) { var k = keyOf(f); if (k) { lastFocus = k; try { localStorage.setItem(FOCUS_KEY, k) } catch (e) { } } return }
    if (scr !== lastScreen) {
      var prev = lastScreen; lastScreen = scr
      if (prev) {
        var saved = lastFocus || (function () { try { return localStorage.getItem(FOCUS_KEY) || '' } catch (e) { return '' } })()
        if (saved && !findFocusEl(scr)) {
          if (restoreTimer) clearTimeout(restoreTimer)
          restoreTimer = setTimeout(function () {
            restoreTimer = 0
            try {
              var all = scr.querySelectorAll('[data-f], .srow, button, .card, .pill, .vs-lab-row, [role="button"]'), hit = null
              for (var i = 0; i < all.length; i++) if (keyOf(all[i]) === saved) { hit = all[i]; break }
              if (hit) { hit.classList.add('focus'); if (hit.focus) { try { hit.focus({ preventScroll: true }) } catch (e) { } } S.restores++; tvToast('Focus wapas: memory restored') }
            } catch (e) { }
          }, 220)
        }
      }
      if (f) { var k2 = keyOf(f); if (k2) lastFocus = k2 }
    }
  }
  function tvToast(text) { try { var old = document.querySelector('.vs-tvp-toast'); if (old) old.remove(); var t = document.createElement('div'); t.className = 'vs-tvp-toast'; t.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:10030;background:rgba(10,14,24,.92);color:#fff;padding:8px 16px;border-radius:999px;font:700 13px/1.2 system-ui,sans-serif;pointer-events:none'; t.textContent = text; document.body.appendChild(t); setTimeout(function () { try { t.remove() } catch (e) { } }, 1300) } catch (e) { } }
  /* smooth D-pad scroll: keep the focused row visible (viewport + any inner scroll container)
     Registered on window capture so it runs before the app's key handlers (which can stop propagation). */
  window.addEventListener('keydown', function (ev) {
    try {
      if (!tvActive()) return
      var k = Number(ev.keyCode || ev.which || 0)
      if (!((k >= 37 && k <= 40) || /^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(String(ev.key || '')))) return
      var ae = document.activeElement
      if (ae && /^(input|textarea|select)$/i.test(ae.tagName || '')) return
      var scr = document.querySelector('.screen'); var f = findFocusEl(scr) || (ae && scr && scr.contains(ae) ? ae : null)
      if (!f || f === document.body) return
      smoothReveal(f)
    } catch (e) { }
  }, true)
  var lastRevealEl = null, lastRevealAt = 0
  function smoothReveal(f) {
    try {
      var reduce = window.__luciferMotion && window.__luciferMotion.reduce && window.__luciferMotion.reduce()
      f.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
      S.smoothScrolls++
      lastRevealEl = f; lastRevealAt = Date.now()
    } catch (e) { try { f.scrollIntoView() } catch (e2) { } }
  }
  /* Fallback that does not depend on key events: whenever a focused row leaves the
     viewport or its scroll container, reveal it smoothly. */
  function ensureFocusVisible() {
    if (!tvActive()) return
    var scr = document.querySelector('.screen'); var f = findFocusEl(scr)
    if (!f) return
    var r = f.getBoundingClientRect(), vw = window.innerWidth || 1920, vh = window.innerHeight || 1080
    var visible = r.bottom > 4 && r.top < vh - 4 && r.right > 4 && r.left < vw - 4
    if (visible) {
      var p = f.parentElement
      while (p && p !== document.body && p !== document.documentElement) {
        var cs = getComputedStyle(p)
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowY + ' ' + cs.overflowX)) {
          var pr = p.getBoundingClientRect()
          if (r.bottom <= pr.top + 4 || r.top >= pr.bottom - 4 || r.right <= pr.left + 4 || r.left >= pr.right - 4) { visible = false; break }
          if (r.top < pr.top || r.bottom > pr.bottom) { visible = false; break }
        }
        p = p.parentElement
      }
    }
    if (visible) { if (lastRevealEl === f) lastRevealEl = null; return }
    if (lastRevealEl === f && Date.now() - lastRevealAt < 900) return
    smoothReveal(f)
  }
  function ensureLegend() {
    if (!document.querySelector('.vs-tv-legend-btn')) {
      var b = document.createElement('div'); b.className = 'vs-tv-legend-btn'; b.setAttribute('data-f', ''); b.setAttribute('role', 'button'); b.textContent = '🎮 Remote Keys'
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); toggleLegend() })
      document.body.appendChild(b)
    }
    var l = document.querySelector('.vs-tv-legend')
    if (!l) {
      l = document.createElement('div'); l.className = 'vs-tv-legend'; l.id = 'vsTvKeyLegend'
      var rows = [['▲▼◀▶', 'Move focus', ''], ['OK', 'Select / Play', ''], ['Back', 'Back / Close', ''], ['🔴', 'Red · Guide', 'red'], ['🟢', 'Green · Favourites', 'green'], ['🟡', 'Yellow · Multiview', 'yellow'], ['🔵', 'Blue · Sleep timer', 'blue'], ['CH+ / CH−', 'Next / Prev channel', ''], ['☰ Menu', 'Player More / options', ''], ['🏠 Home', 'Home screen', '']]
      rows.forEach(function (r) { var d = document.createElement('div'); d.className = 'row'; var k = document.createElement('span'); k.className = 'k ' + r[2]; k.textContent = r[0]; var t = document.createElement('span'); t.className = 't'; t.textContent = r[1]; d.appendChild(k); d.appendChild(t); l.appendChild(d) })
      document.body.appendChild(l)
    }
    l.classList.toggle('on', !!legendOpen)
  }
  function toggleLegend(v) { legendOpen = typeof v === 'boolean' ? v : !legendOpen; try { localStorage.setItem(LEG_KEY, legendOpen ? '1' : '0') } catch (e) { } S.legendToggles++; ensureLegend(); return legendOpen }
  function decorateTickerAndTiles() {
    if (!tvActive()) return
    S.nowNext = 0; S.logoTiles = 0
    try {
      var hud = document.querySelector('.screen.player .hud') || document.querySelector('.screen.player')
      if (hud) {
        var els = hud.querySelectorAll('[class*="now"],[class*="next"], .vs-ap-epg, .chn, .vt')
        Array.prototype.forEach.call(els, function (e) {
          var tx = (e.textContent || '')
          if (/now|next|up next|aage/i.test(tx) || /now|next/i.test(String(e.className || ''))) { e.classList.add('vs-tv-ticker'); S.nowNext++ }
        })
      }
      var tiles = document.querySelectorAll('.vs-qg-logo, .vs-qg-logo .logo, [class*="ch-logo"], [class*="channel-logo"], .logo-tile')
      Array.prototype.forEach.call(tiles, function (e) { if (!e.classList.contains('vs-tv-logotile')) e.classList.add('vs-tv-logotile'); S.logoTiles++ })
    } catch (e) { /* ignore */ }
  }
  function tick() {
    if (!tvActive()) return
    try { ensureLegend() } catch (e) { }
    try { rememberAndRestore() } catch (e) { }
    try { ensureFocusVisible() } catch (e) { }
    try { decorateTickerAndTiles() } catch (e) { }
  }
  function boot() { css(); ensureLegend(); tick(); setInterval(tick, 300) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  window.__luciferTvPolish = {
    version: VERSION,
    toggleLegend: toggleLegend,
    openLegend: function () { return toggleLegend(true) },
    closeLegend: function () { return toggleLegend(false) },
    state: function () {
      return { tv: isTv(), restores: S.restores, smoothScrolls: S.smoothScrolls, nowNext: S.nowNext, logoTiles: S.logoTiles, legendOpen: !!legendOpen, legendEl: !!document.querySelector('.vs-tv-legend.on'), legendBtn: !!document.querySelector('.vs-tv-legend-btn'), focusMemory: lastFocus || '', saved: (function () { try { return localStorage.getItem(FOCUS_KEY) || '' } catch (e) { return '' } })() }
    },
    _test: { tick: tick, css: css, keyOf: keyOf, S: S },
  }
})();
