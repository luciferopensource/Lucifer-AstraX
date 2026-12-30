/* ------------------------------------------------------------------ *
 *  Smooth Motion Pack (shared TV / Desktop overlay)
 *  - 180ms slide/fade screen transitions · card press 0.98 scale
 *  - Poster → Player shared-element ghost animation
 *  - Spring bottom sheets / dialogs · TV focus-glow pulse
 *  - Staggered card entry · 1.2s skeleton shimmer · scroll-snap rails
 *  - Reduce Motion accessibility toggle (Settings → Appearance + API)
 *  Only transform / opacity are animated (60fps friendly).
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferMotionInstalled) return
  window.__luciferMotionInstalled = true
  var KEY = 'lucifer.motion.reduce'
  var VERSION = '1.0'
  var reduce = false
  try { reduce = localStorage.getItem(KEY) === '1' || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) } catch (e) { /* ignore */ }
  var lastScreen = null, tickCount = 0

  function ensureStyle() {
    if (document.getElementById('vs-motion-style')) return
    var st = document.createElement('style'); st.id = 'vs-motion-style'
    st.textContent = [
      '@keyframes vsMvScreenIn{from{opacity:0;transform:translateY(10px) scale(.995)}to{opacity:1;transform:none}}',
      '@keyframes vsMvSheetIn{from{opacity:0;transform:translateY(22px) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes vsMvFadeIn{from{opacity:0}to{opacity:1}}',
      '@keyframes vsMvCardIn{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes vsMvFocusPulse{0%,100%{box-shadow:0 0 0 2px rgba(56,232,255,.32),0 0 16px rgba(56,232,255,.16)}50%{box-shadow:0 0 0 3px rgba(56,232,255,.85),0 0 28px rgba(56,232,255,.42)}}',
      '@keyframes vsMvShimmer{0%{background-position:-220px 0}100%{background-position:220px 0}}',
      'html:not(.vs-reduce-motion) .screen.vs-mv-enter{animation:vsMvScreenIn 180ms cubic-bezier(.2,.8,.2,1) both}',
      'html:not(.vs-reduce-motion) .dlg-bg{animation:vsMvFadeIn 150ms ease both}',
      'html:not(.vs-reduce-motion) .dlg-bg .dlg,html:not(.vs-reduce-motion) .sheet,html:not(.vs-reduce-motion) .vs-sheet{animation:vsMvSheetIn 260ms cubic-bezier(.2,1.22,.3,1) both}',
      'html:not(.vs-reduce-motion) .card,html:not(.vs-reduce-motion) .ch,html:not(.vs-reduce-motion) .btn,html:not(.vs-reduce-motion) .pill,html:not(.vs-reduce-motion) .srow,html:not(.vs-reduce-motion) .vs-lab-btn{transition:transform 120ms ease,opacity 120ms ease}',
      'html:not(.vs-reduce-motion) .card:active,html:not(.vs-reduce-motion) .ch:active,html:not(.vs-reduce-motion) .btn:active,html:not(.vs-reduce-motion) .pill:active,html:not(.vs-reduce-motion) .vs-lab-btn:active,html:not(.vs-reduce-motion) .vs-mv-press:active{transform:scale(.98)}',
      'html:not(.vs-reduce-motion) .vs-tv .focus,html:not(.vs-reduce-motion) .vs-tv [data-f].focus{animation:vsMvFocusPulse 1.7s ease-in-out infinite}',
      'html:not(.vs-reduce-motion) .vs-mv-stagger>*{animation:vsMvCardIn 240ms cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--mv-i,0)*32ms)}',
      'html:not(.vs-reduce-motion) .vs-mv-rail{scroll-snap-type:x proximity;scroll-behavior:smooth}',
      'html:not(.vs-reduce-motion) .vs-mv-rail>*{scroll-snap-align:start}',
      'html:not(.vs-reduce-motion) .vs-mv-skeleton,html:not(.vs-reduce-motion) .skeleton,html:not(.vs-reduce-motion) .vs-skel{background:linear-gradient(90deg,var(--surface2,#141824) 0,var(--fill,#222a3d) 50%,var(--surface2,#141824) 100%);background-size:440px 100%;animation:vsMvShimmer 1.2s linear infinite}',
      '.vs-mv-ghost{position:fixed;z-index:9999;pointer-events:none;border-radius:16px;background:rgba(28,34,58,.92);will-change:transform,opacity;box-shadow:0 18px 50px rgba(0,0,0,.55)}',
      'html.vs-reduce-motion *,html.vs-reduce-motion *::before,html.vs-reduce-motion *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function applyReduce() { try { document.documentElement.classList.toggle('vs-reduce-motion', !!reduce) } catch (e) { /* ignore */ } }
  function markScreen() {
    var s = document.querySelector('.screen'); if (!s || s === lastScreen) return
    lastScreen = s
    if (reduce) return
    try { s.classList.remove('vs-mv-enter'); void s.offsetWidth; s.classList.add('vs-mv-enter'); setTimeout(function () { try { s.classList.remove('vs-mv-enter') } catch (e) { } }, 240) } catch (e) { /* ignore */ }
  }
  function decorate() {
    try {
      var rows = document.querySelectorAll('.row,.rail,.vs-mood-strip,.grid,.cards')
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i]; if (!r.children || r.children.length < 2) continue
        if (r.closest && r.closest('.vs-tv-legend,.vs-tv-legend-btn')) continue
        var cls = String(r.className || '')
        if (/vs-mood-strip|(^|\s)(row|rail|grid|cards)(\s|$)/.test(cls) && !r.classList.contains('vs-mv-rail')) r.classList.add('vs-mv-rail')
        if (!r.classList.contains('vs-mv-stagger') && /vs-mood-strip|(^|\s)(row|rail|grid|cards)(\s|$)/.test(cls)) {
          r.classList.add('vs-mv-stagger'); var kids = r.children
          for (var j = 0; j < kids.length && j < 10; j++) { try { kids[j].style.setProperty('--mv-i', String(j)) } catch (e) { } }
        }
      }
    } catch (e) { /* ignore */ }
  }
  // Poster → Player shared-element FLIP (source rect captured on press)
  var lastPress = null
  document.addEventListener('pointerdown', function (ev) {
    try {
      var t = ev.target && ev.target.closest ? ev.target.closest('.card,.ch,.vs-cn-tile,.vs-cn-poster,.vs-mood-card,.vs-us3-card') : null
      lastPress = t ? { at: Date.now(), r: t.getBoundingClientRect() } : null
    } catch (e) { lastPress = null }
  }, true)
  function ghost() {
    if (reduce || !lastPress || Date.now() - lastPress.at > 900) return
    var scr = document.querySelector('.screen.player'); if (!scr) return
    var target = scr.querySelector('video,.vs-ap-shell,.player-shell,.player') || scr
    var to = target.getBoundingClientRect(), from = lastPress.r; lastPress = null
    if (to.width < 40 || to.height < 40 || from.width < 20 || from.height < 20) return
    try {
      var g = document.createElement('div'); g.className = 'vs-mv-ghost'
      g.style.left = from.left + 'px'; g.style.top = from.top + 'px'; g.style.width = from.width + 'px'; g.style.height = from.height + 'px'
      document.body.appendChild(g)
      var dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2)
      var sx = Math.max(.2, to.width / Math.max(1, from.width)), sy = Math.max(.2, to.height / Math.max(1, from.height))
      var anim = g.animate([{ transform: 'translate(0,0) scale(1,1)', opacity: 1, borderRadius: '16px' }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')', opacity: 0, borderRadius: '6px' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' })
      if (anim && anim.onfinish) anim.onfinish = function () { try { g.remove() } catch (e) { } }
      setTimeout(function () { try { g.remove() } catch (e) { } }, 420)
    } catch (e) { /* ignore */ }
  }
  // Reduce Motion row in Settings → Appearance (cloned from existing row style)
  function ensureAppearanceRow() {
    try {
      var appScr = document.querySelector('.screen.vs-appearance-screen')
      if (!appScr) {
        var screens = document.querySelectorAll('.screen')
        for (var i = 0; i < screens.length; i++) { var h = screens[i].querySelector('h1,.set-title'); if (h && /^Appearance$/i.test((h.textContent || '').trim())) { appScr = screens[i]; break } }
      }
      if (!appScr) return
      var main = appScr.querySelector('.set-main') || appScr
      var host = main.lastElementChild; if (!host) return
      var row = host.querySelector('[data-vs-motion-row]')
      if (!row) {
        var anchor = host.querySelector('.srow'); if (!anchor) return
        row = anchor.cloneNode(true); row.setAttribute('data-vs-motion-row', '1'); row.setAttribute('data-f', '')
        row.classList.remove('focus')
        var lb = row.querySelector('.lb'), ds = row.querySelector('.ds'), v = row.querySelector('.v')
        if (lb) lb.textContent = 'Reduce motion'
        if (ds) ds.textContent = 'Fade/slide, spring sheets, stagger aur focus pulse band karein'
        if (v) v.textContent = reduce ? 'On' : 'Off'
        row.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); setReduce(!reduce); var vv = row.querySelector('.v'); if (vv) vv.textContent = reduce ? 'On' : 'Off' })
        anchor.parentNode.insertBefore(row, anchor.nextSibling)
      } else {
        var vv = row.querySelector('.v'); var want = reduce ? 'On' : 'Off'; if (vv && vv.textContent !== want) vv.textContent = want
      }
    } catch (e) { /* ignore */ }
  }
  function setReduce(v) { reduce = !!v; try { localStorage.setItem(KEY, reduce ? '1' : '0') } catch (e) { } applyReduce(); return reduce }
  function tick() {
    tickCount++
    try { markScreen() } catch (e) { }
    try { if (tickCount % 3 === 0) decorate() } catch (e) { }
    try { ghost() } catch (e) { }
    try { if (tickCount % 6 === 0) ensureAppearanceRow() } catch (e) { }
  }
  function boot() { ensureStyle(); applyReduce(); tick(); setInterval(tick, 140) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  window.__luciferMotion = {
    version: VERSION,
    reduce: function () { return reduce },
    setReduce: setReduce,
    state: function () { return { reduce: reduce, enabled: !reduce, animatedScreen: !!(document.querySelector('.screen.vs-mv-enter')), staggerRows: document.querySelectorAll('.vs-mv-stagger').length, rails: document.querySelectorAll('.vs-mv-rail').length, ghosts: document.querySelectorAll('.vs-mv-ghost').length, row: !!document.querySelector('[data-vs-motion-row]') } },
    play: function (what) {
      try {
        if (what === 'card') { var cs = document.querySelectorAll('.card,.ch,.vs-cn-tile,.vs-cn-poster,.vs-mood-card,.vs-us3-card,.vs-disc-card,.vs-disc-pick'); for (var i = 0; i < Math.min(3, cs.length); i++) cs[i].animate([{ transform: 'scale(1)' }, { transform: 'scale(.98)' }, { transform: 'scale(1)' }], { duration: 180 }); return cs.length }
        if (what === 'sheet') { var bg = document.createElement('div'); bg.className = 'dlg-bg'; bg.id = 'vsMvSheetProbe'; var d = document.createElement('div'); d.className = 'dlg'; d.style.cssText = 'width:200px;height:80px'; bg.appendChild(d); document.body.appendChild(bg); setTimeout(function () { bg.remove() }, 420); return true }
      } catch (e) { return false }
      return false
    },
    _test: { tick: tick, decorate: decorate, ghost: ghost, ensureRow: ensureAppearanceRow },
  }
})();
