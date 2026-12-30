/* ------------------------------------------------------------------ *
 *  Quick Wins Pack (shared Desktop / TV overlay)
 *  - Accessibility: 125%/150% text presets, High Contrast, colour-blind-safe palette,
 *    ARIA labels, focus sounds (TV/remote feel)
 *  - Full Light Theme audit for overlay modules
 *  - Local watch stats: total time, top channels, data usage (device-only)
 *  - Bulk M3U tools: duplicate/dead cleanup, name cleanup, reorder, export/import
 *  - Per-channel memory: volume/mute + aspect restored per channel (audio track
 *    memory already provided by Astra Player); Guide quick filter/info note
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferQuickWinsInstalled) return
  window.__luciferQuickWinsInstalled = true
  var VERSION = '1.0'
  var A11Y_KEY = 'lucifer.a11y.v1', STATS_KEY = 'lucifer.watchstats.v1', MEM_KEY = 'lucifer.perChannel.v1'
  var DEFAULT_A11Y = { highContrast: false, cbSafe: false, focusSounds: true }
  var S = { soundTicks: 0, memoryRestores: 0, memorySaves: 0, statsTicks: 0, statsSaved: 0, m3uScans: 0, m3uExports: 0, imports: 0, sleepFades: 0, sleepRestores: 0, guideInfoUpdates: 0, categoryChips: 0 }
  function load(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : fallback } catch (e) { return fallback } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)) } catch (e) { } }
  var a11y = Object.assign({}, DEFAULT_A11Y, load(A11Y_KEY, {}))
  var stats = Object.assign({ totalSec: 0, totalBytes: 0, estimated: false, channels: {}, updatedAt: 0 }, load(STATS_KEY, {}))
  if (!stats.channels || typeof stats.channels !== 'object') stats.channels = {}
  var mem = load(MEM_KEY, {})
  if (!mem || typeof mem !== 'object') mem = {}

  /* ------------------------------ Accessibility + Light theme CSS ------------------------------ */
  function css() {
    if (document.getElementById('vs-qw-style')) return
    var st = document.createElement('style'); st.id = 'vs-qw-style'
    st.textContent = [
      /* High contrast */
      'html.vs-a11y-contrast{--text:#ffffff!important;--text2:#f2f2f2!important;--muted:#d4d4d4!important;--dim:#c8c8c8!important;--hair:rgba(255,255,255,.42)!important;--fill:rgba(255,255,255,.18)!important;--surface:#000000!important;--surface2:#101010!important;--bg:#000000!important;--accent:#ffd400!important;--accent2:#00e5ff!important;--accent-dk:#b39200!important;--ch-a:255,212,0!important;--ch-b:0,229,255!important}',
      'html.vs-a11y-contrast .screen:not(.player){background:#000!important;background-image:none!important}',
      'html.vs-a11y-contrast .screen:not(.player) .card,html.vs-a11y-contrast .screen:not(.player) .panel,html.vs-a11y-contrast .screen:not(.player) .srow,html.vs-a11y-contrast .screen:not(.player) .btn,html.vs-a11y-contrast .screen:not(.player) .pill,html.vs-a11y-contrast .vs-disc-hero,html.vs-a11y-contrast .vs-disc-card,html.vs-a11y-contrast .vs-disc-pick,html.vs-a11y-contrast .vs-health-row,html.vs-a11y-contrast .vs-lab-row,html.vs-a11y-contrast .vs-qw-card,html.vs-a11y-contrast .vs-fb-empty{border-color:rgba(255,255,255,.55)!important;background-color:#0a0a0a!important;background-image:none!important}',
      'html.vs-a11y-contrast .focus,html.vs-a11y-contrast [data-f].focus{outline:4px solid #ffd400!important;outline-offset:3px!important;box-shadow:0 0 0 5px rgba(255,212,0,.45)!important}',
      'html.vs-a11y-contrast .vs-disc-card .nm,html.vs-a11y-contrast .vs-disc-pick .nm,html.vs-a11y-contrast .vs-disc-title,html.vs-a11y-contrast .vs-disc-sec-h{color:#fff!important}',
      /* Colour-blind safe palette (blue/orange/yellow — Okabe-Ito inspired) */
      'html.vs-a11y-cb{--live:#ff8c1a!important;--star:#ffe600!important;--accent:#0072b2!important;--accent2:#56b4e9!important;--accent-dk:#004c78!important}',
      'html.vs-a11y-cb .vs-exp-pill.good,html.vs-a11y-cb .vs-pi-dot.good,html.vs-a11y-cb .vs-health-badge.good{color:#56b4e9!important;background:#56b4e9!important}',
      'html.vs-a11y-cb .vs-pi-dot.good{background:#56b4e9!important}',
      'html.vs-a11y-cb .vs-pi-dot.bad{background:#ff8c1a!important}',
      'html.vs-a11y-cb .vs-pi-dot.warn{background:#ffe600!important}',
      'html.vs-a11y-cb .vs-pi-dot.none{background:#94a3b8!important}',
      'html.vs-a11y-cb .vs-exp-pill.good{color:#56b4e9!important}',
      'html.vs-a11y-cb .vs-exp-pill.bad,html.vs-a11y-cb .vs-exp-pill.warn{color:#ff8c1a!important}',
      'html.vs-a11y-cb .vs-disc-live,html.vs-a11y-cb .vs-disc-dot{color:#ff8c1a!important}',
      'html.vs-a11y-cb .vs-disc-live i,html.vs-a11y-cb .vs-disc-dot{background:#ff8c1a!important;box-shadow:0 0 8px #ff8c1a!important}',
      'html.vs-a11y-cb .vs-disc-live{background:rgba(255,140,26,.18)!important}',
      /* Full light theme audit for overlay components */
      'html[data-vs-theme="light"]{--text:#0f172a!important;--text2:#273449!important;--muted:#4b5b70!important;--dim:#64748b!important;--hair:rgba(15,23,42,.15)!important;--fill:rgba(15,23,42,.07)!important;--surface:#ffffff!important;--surface2:#eef2f8!important;--bg:#f2f5fa!important;--accent:#1f6fe5!important;--accent2:#007e9a!important;--accent-dk:#0c4da8!important}',
      'html[data-vs-theme="light"] .screen:not(.player){color:#0f172a}',
      'html[data-vs-theme="light"] .screen:not(.player) .vs-disc-hero{background:linear-gradient(120deg,rgba(31,111,229,.12),rgba(0,126,154,.10)),#ffffff!important;border-color:rgba(15,23,42,.14)!important;box-shadow:0 14px 34px rgba(15,23,42,.12)!important}',
      'html[data-vs-theme="light"] .vs-disc-hero:before{background:radial-gradient(closest-side,rgba(31,111,229,.18),transparent 70%)!important}',
      'html[data-vs-theme="light"] .vs-disc-title,html[data-vs-theme="light"] .vs-disc-sec-h{color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-disc-sub,html[data-vs-theme="light"] .vs-disc-card .mt{color:#4b5b70!important}',
      'html[data-vs-theme="light"] .vs-disc-kicker{color:#0c4da8!important}',
      'html[data-vs-theme="light"] .vs-disc-chip{background:#e7edf7!important;color:#1e293b!important}',
      'html[data-vs-theme="light"] .vs-disc-chip.on{background:#1f6fe5!important;color:#ffffff!important}',
      'html[data-vs-theme="light"] .vs-disc-chan{background:#eef3fb!important;color:#0f172a!important;border-color:rgba(15,23,42,.12)!important}',
      'html[data-vs-theme="light"] .vs-disc-card,html[data-vs-theme="light"] .vs-disc-pick{background:#ffffff!important;border-color:rgba(15,23,42,.13)!important;box-shadow:0 8px 22px rgba(15,23,42,.08)!important}',
      'html[data-vs-theme="light"] .vs-disc-card .nm,html[data-vs-theme="light"] .vs-disc-pick .nm{color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-disc-resume{background:#e0f2fe!important;color:#075985!important}',
      'html[data-vs-theme="light"] .vs-disc-pick .badge{background:#ede9fe!important;color:#5b21b6!important}',
      'html[data-vs-theme="light"] .vs-disc-bar{background:rgba(15,23,42,.12)!important}',
      'html[data-vs-theme="light"] .vs-fb-snack{background:#ffffff!important;color:#0f172a!important;border-color:rgba(15,23,42,.18)!important;box-shadow:0 14px 36px rgba(15,23,42,.24)!important}',
      'html[data-vs-theme="light"] .vs-fb-snack .vs-fb-undo{background:#e0f2fe!important;color:#075985!important;border-color:rgba(7,89,133,.25)!important}',
      'html[data-vs-theme="light"] .vs-fb-banner{background:#ffffff!important;color:#0f172a!important;border-color:#1f6fe5!important;box-shadow:0 14px 34px rgba(15,23,42,.2)!important}',
      'html[data-vs-theme="light"] .vs-fb-banner .lt{background:#e7edf7!important;color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-fb-empty{background:radial-gradient(circle at 50% 0%,rgba(31,111,229,.12),transparent 65%),#ffffff!important;color:#0f172a!important;border-color:rgba(15,23,42,.14)!important}',
      'html[data-vs-theme="light"] .vs-fb-empty .t{color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-fb-empty .s{color:#4b5b70!important}',
      'html[data-vs-theme="light"] .vs-fb-empty .qb{background:#e7edf7!important;color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-fb-empty .qb.pri{background:#1f6fe5!important;color:#ffffff!important}',
      'html[data-vs-theme="light"] .vs-disc-toast,html[data-vs-theme="light"] .vs-ch-toast{background:#ffffff!important;color:#0f172a!important;border-color:rgba(15,23,42,.16)!important}',
      'html[data-vs-theme="light"] .vs-health-card,html[data-vs-theme="light"] .vs-health-row,html[data-vs-theme="light"] .vs-lab-row,html[data-vs-theme="light"] .vs-lab-card{background:#ffffff!important;border-color:rgba(15,23,42,.13)!important;color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-health-name,html[data-vs-theme="light"] .vs-lab-rowlabel{color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-exp-pill.good{color:#0b6e4f!important}',
      'html[data-vs-theme="light"] .vs-exp-pill.warn{color:#8a5a00!important}',
      'html[data-vs-theme="light"] .vs-exp-pill.bad{color:#b3122f!important}',
      'html[data-vs-theme="light"] #vsUxReady{background:#ffffff!important;color:#0f172a!important;border-color:#1f6fe5!important;box-shadow:0 18px 44px rgba(15,23,42,.25)!important}',
      'html[data-vs-theme="light"] #vsUxReady .vs-uxp-title{color:#0f172a!important}',
      'html[data-vs-theme="light"] #vsUxReady .vs-uxp-meta,html[data-vs-theme="light"] #vsUxReady .vs-uxp-notes{color:#42526b!important}',
      'html[data-vs-theme="light"] #vsUxReady .vs-uxp-btn{background:#eef3fb!important;color:#0f172a!important;border-color:rgba(15,23,42,.12)!important}',
      'html[data-vs-theme="light"] #vsUxReady .vs-uxp-btn.pri{background:#1f6fe5!important;color:#ffffff!important}',
      'html[data-vs-theme="light"] #vsSdPanel #vsSdCard,html[data-vs-theme="light"] .vs-sd-card{background:#ffffff!important;color:#0f172a!important;border-color:rgba(15,23,42,.15)!important}',
      'html[data-vs-theme="light"] .vs-sd-card h3,html[data-vs-theme="light"] .vs-sd-card .b{color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-sd-card .b{background:#eef3fb!important;border-color:rgba(15,23,42,.12)!important}',
      'html[data-vs-theme="light"] .vs-sd-card .b.pri{background:#1f6fe5!important;color:#fff!important}',
      /* Quick Wins panel */
      '#vsQwBg{position:fixed;inset:0;z-index:10075;background:rgba(4,6,12,.72);display:flex;align-items:center;justify-content:center;padding:22px;backdrop-filter:blur(4px)}',
      '#vsQwCard{width:min(860px,95vw);max-height:90vh;overflow:auto;border-radius:24px;padding:24px 28px 22px;background:linear-gradient(155deg,rgba(56,232,255,.06),rgba(168,85,247,.05)),var(--surface,#141824);color:var(--text,#fff);border:1px solid var(--hair,rgba(255,255,255,.12));box-shadow:0 28px 80px rgba(0,0,0,.55);font:500 13px/1.45 system-ui,"Segoe UI",Roboto,sans-serif}',
      '#vsQwCard .k{font-size:11px;font-weight:850;letter-spacing:.14em;color:var(--accent2,#38e8ff);text-transform:uppercase}',
      '#vsQwCard h3{font-size:24px;font-weight:850;margin:5px 0 4px;color:var(--text,#fff)}',
      '#vsQwCard .lead{color:var(--muted,#9aa3b2);font-size:13px;margin-bottom:12px}',
      '#vsQwTabs{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 14px}',
      '#vsQwTabs .tb{padding:8px 14px;border-radius:999px;background:var(--fill,rgba(255,255,255,.08));color:var(--text2,#d5dae5);font-weight:750;font-size:12.5px;cursor:pointer;border:1px solid transparent}',
      '#vsQwTabs .tb.on{background:var(--accent,#38e8ff);color:#04141a}',
      '#vsQwCard .vs-qw-row{display:flex;align-items:center;gap:12px;padding:11px 13px;border-radius:13px;background:var(--surface2,rgba(255,255,255,.05));border:1px solid var(--hair,rgba(255,255,255,.08));margin-bottom:8px;cursor:pointer}',
      '#vsQwCard .vs-qw-row .txt{flex:1;min-width:0}',
      '#vsQwCard .vs-qw-row .t{font-weight:800;font-size:13.5px;color:var(--text,#fff)}',
      '#vsQwCard .vs-qw-row .d{font-size:11.5px;color:var(--muted,#9aa3b2);margin-top:2px;line-height:1.35}',
      '#vsQwCard .sw{width:42px;height:24px;border-radius:999px;background:rgba(148,163,184,.35);position:relative;flex:none;transition:background .15s}',
      '#vsQwCard .sw:after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}',
      '#vsQwCard .sw.on{background:var(--accent,#38e8ff)}',
      '#vsQwCard .sw.on:after{left:21px;background:#04141a}',
      '#vsQwCard .cellrow{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px}',
      '#vsQwCard .pillbtn{padding:9px 14px;border-radius:11px;background:var(--fill,rgba(255,255,255,.09));color:var(--text,#fff);font-weight:750;font-size:12.5px;cursor:pointer;border:1px solid var(--hair,rgba(255,255,255,.12))}',
      '#vsQwCard .pillbtn.on{background:var(--accent,#38e8ff);color:#04141a;border-color:transparent}',
      '#vsQwCard .pillbtn.pri{background:var(--accent,#38e8ff);color:#04141a;border-color:transparent}',
      '#vsQwCard .statgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-bottom:12px}',
      '#vsQwCard .statcell{padding:12px 14px;border-radius:14px;background:var(--surface2,rgba(255,255,255,.05));border:1px solid var(--hair,rgba(255,255,255,.08))}',
      '#vsQwCard .statcell b{display:block;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#9aa3b2);margin-bottom:3px}',
      '#vsQwCard .statcell span{font-size:20px;font-weight:850;color:var(--text,#fff)}',
      '#vsQwCard .barrow{display:flex;align-items:center;gap:10px;padding:7px 2px}',
      '#vsQwCard .barrow .nm{width:42%;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:700;font-size:12.5px}',
      '#vsQwCard .barrow .track{flex:1;height:7px;border-radius:99px;background:rgba(148,163,184,.25);overflow:hidden}',
      '#vsQwCard .barrow .track i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--accent,#38e8ff),var(--accent2,#a855f7))}',
      '#vsQwCard .barrow .val{width:78px;text-align:right;font-size:11.5px;color:var(--muted,#9aa3b2);font-variant-numeric:tabular-nums}',
      '#vsQwCard .vs-qw-pre{margin:8px 0 12px;padding:11px 13px;border-radius:12px;background:rgba(0,0,0,.28);color:var(--text2,#d5dae5);font:11.5px/1.45 Consolas,"Roboto Mono",monospace;max-height:140px;overflow:auto;white-space:pre-wrap;word-break:break-word}',
      '#vsQwCard .acts{display:flex;gap:9px;flex-wrap:wrap;justify-content:flex-end;margin-top:10px}',
      'html[data-vs-theme="light"] #vsQwCard .vs-qw-pre{background:#f1f5fb!important;color:#1e293b!important}',
      'html[data-vs-theme="light"] #vsQwCard .sw{background:rgba(100,116,139,.35)}',
      'html[data-vs-theme="light"] #vsQwCard{background:#ffffff!important;color:#0f172a!important;box-shadow:0 28px 80px rgba(15,23,42,.35)!important}',
      '#vsQwToast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10090;padding:10px 16px;border-radius:999px;background:rgba(10,14,24,.95);color:#fff;font:700 13px system-ui,sans-serif;border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 30px rgba(0,0,0,.45)}',
      /* Guide quick info card (top free area of Quick Guide) */
      '.vs-qw-qi{position:absolute;left:64px;top:116px;width:1792px;min-height:138px;display:flex;align-items:stretch;z-index:6;box-sizing:border-box;border-radius:20px;background:linear-gradient(135deg,rgba(22,28,42,.94),rgba(12,16,26,.92));border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 44px rgba(0,0,0,.38);color:#fff;overflow:hidden;pointer-events:none;font-family:Roboto,"Helvetica Neue",Arial,sans-serif}',
      '.vs-qw-qi .qi-rail{width:176px;flex:none;padding:18px 18px 16px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:8px;background:linear-gradient(160deg,rgba(61,104,238,.34),rgba(16,20,30,.1))}',
      '.vs-qw-qi .qi-kick{font-size:13px;font-weight:800;letter-spacing:.16em;color:#9db8ff}',
      '.vs-qw-qi .qi-status{display:inline-flex;align-self:flex-start;padding:4px 11px;border-radius:999px;background:rgba(255,255,255,.14);font-size:14px;font-weight:800;letter-spacing:.06em;white-space:nowrap}',
      '.vs-qw-qi.is-live .qi-status{background:#e8485a;color:#fff}',
      '.vs-qw-qi.is-next .qi-status{background:#3d68ee;color:#fff}',
      '.vs-qw-qi .qi-chno{font-size:13px;font-weight:700;color:#c7d2e8;letter-spacing:.04em}',
      '.vs-qw-qi .qi-main{flex:1;min-width:0;padding:18px 26px 16px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center}',
      '.vs-qw-qi .qi-head{display:flex;align-items:center;gap:12px;white-space:nowrap;overflow:hidden}',
      '.vs-qw-qi .qi-ch{font-size:17px;font-weight:800;color:#eef3ff;overflow:hidden;text-overflow:ellipsis;max-width:560px}',
      '.vs-qw-qi .qi-meta{font-size:15px;font-weight:600;color:#9fb0cc;overflow:hidden;text-overflow:ellipsis}',
      '.vs-qw-qi .qi-title{font-size:31px;line-height:38px;font-weight:800;color:#fff;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-qw-qi .qi-sub{font-size:17px;line-height:23px;color:#c4d0e6;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-qw-qi .qi-bar{height:5px;border-radius:99px;background:rgba(255,255,255,.14);margin-top:10px;overflow:hidden}',
      '.vs-qw-qi .qi-bar i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#3d68ee,#56c8ff);transition:width .4s ease}',
      '.vs-qw-qi.is-live .qi-bar i{background:linear-gradient(90deg,#e8485a,#ff9a6b)}',
      '.vs-qw-qi .qi-side{width:428px;flex:none;padding:20px 24px 16px;box-sizing:border-box;border-left:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;justify-content:center;gap:10px}',
      '.vs-qw-qi .qi-filter{font-size:16px;font-weight:700;color:#e7edfa;line-height:22px}',
      '.vs-qw-qi .qi-next{font-size:15px;font-weight:600;color:#9fb0cc;line-height:21px}',
      '.vs-qg-chip .qi-ccount{display:inline-block;margin-left:7px;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.16);font-size:13px;font-weight:700;line-height:18px;color:inherit;opacity:.9}',
      '.vs-qg-chip.vs-qg-on .qi-ccount{background:rgba(0,0,0,.22)}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function html() { return document.documentElement }
  function applyA11y() {
    css()
    var h = html()
    h.classList.toggle('vs-a11y-contrast', !!a11y.highContrast)
    h.classList.toggle('vs-a11y-cb', !!a11y.cbSafe)
  }
  function saveA11y() { save(A11Y_KEY, a11y); applyA11y() }
  function toast(msg) { try { var old = document.getElementById('vsQwToast'); if (old) old.remove(); var t = document.createElement('div'); t.id = 'vsQwToast'; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { try { t.remove() } catch (e) { } }, 2300) } catch (e) { } }

  /* ARIA labels for icon-only controls / module cards */
  function labelAria() {
    try {
      document.querySelectorAll('.vs-ch-navpill').forEach(function (b) { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Chameleon and Ambient themes') })
      document.querySelectorAll('.vs-cp-navpill').forEach(function (b) { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Open Copilot') })
      document.querySelectorAll('.vs-mv-navpill').forEach(function (b) { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Open Multiview') })
      document.querySelectorAll('.header .nav .pill.icon').forEach(function (b) { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', (b.getAttribute('title') || 'Navigation action')) })
      document.querySelectorAll('.vs-home-disc [data-f]').forEach(function (b) { if (!b.getAttribute('role')) b.setAttribute('role', 'button') })
      document.querySelectorAll('.vs-disc-hero').forEach(function (b) { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Trending Live channels') })
      document.querySelectorAll('.vs-home-disc .vs-disc-chips').forEach(function (b) { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Home category filters') })
      document.querySelectorAll('.vs-hc-row').forEach(function (r) { if (!r.getAttribute('role')) { r.setAttribute('role', 'button'); r.setAttribute('tabindex', '0') } })
    } catch (e) { }
  }

  /* ------------------------------ Focus sounds ------------------------------ */
  var audioCtx = null, lastTickEl = null, lastTickAt = 0
  function ensureAudio() { try { if (audioCtx) return audioCtx; var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; audioCtx = new AC(); return audioCtx } catch (e) { return null } }
  function focusTick() {
    if (!a11y.focusSounds) return
    try {
      var ctx = ensureAudio(); if (!ctx) return
      if (ctx.state === 'suspended' && ctx.resume) { try { ctx.resume() } catch (e) { } }
      var o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'; o.frequency.value = 760
      var t = ctx.currentTime
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055)
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.07)
      S.soundTicks++
    } catch (e) { }
  }
  try {
    new MutationObserver(function () {
      try {
        var el = document.querySelector('.focus'); if (!el || el === lastTickEl) return
        lastTickEl = el; var now = Date.now(); if (now - lastTickAt < 70) return; lastTickAt = now; focusTick()
      } catch (e) { }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] })
    document.addEventListener('pointerdown', function () { try { var c = ensureAudio(); if (c && c.state === 'suspended' && c.resume) c.resume() } catch (e) { } }, true)
  } catch (e) { }

  /* ------------------------------ Watch stats ------------------------------ */
  var statsDirty = 0
  function fmtDur(sec) { sec = Math.max(0, Math.round(Number(sec) || 0)); var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); if (h > 0) return h + 'h ' + m + 'm'; if (m > 0) return m + 'm'; return sec + 's' }
  function fmtBytes(b) { b = Number(b) || 0; if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB'; if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB'; if (b >= 1024) return Math.round(b / 1024) + ' KB'; return Math.round(b) + ' B' }
  function addWatch(id, name, sec, bytes, estimated) {
    id = String(id || 'unknown'); sec = Math.max(0, Number(sec) || 0); bytes = Math.max(0, Number(bytes) || 0)
    stats.totalSec += sec; stats.totalBytes += bytes; if (estimated) stats.estimated = true
    var e = stats.channels[id] || (stats.channels[id] = { name: name || 'Channel', sec: 0, bytes: 0, lastAt: 0 })
    if (name) e.name = String(name); e.sec += sec; e.bytes += bytes; e.lastAt = Date.now()
    var keys = Object.keys(stats.channels); if (keys.length > 60) { keys.sort(function (a, b) { return (stats.channels[a].sec || 0) - (stats.channels[b].sec || 0) }); for (var i = 0; i < keys.length - 60; i++) delete stats.channels[keys[i]] }
    stats.updatedAt = Date.now(); statsDirty++; save(STATS_KEY, stats); S.statsSaved++
    return stats
  }
  function topChannels(n) { return Object.keys(stats.channels).map(function (id) { var e = stats.channels[id]; return { id: id, name: e.name || id, sec: Number(e.sec) || 0, bytes: Number(e.bytes) || 0, lastAt: Number(e.lastAt) || 0 } }).sort(function (a, b) { return b.sec - a.sec }).slice(0, n || 8) }
  function resetStats() { stats = { totalSec: 0, totalBytes: 0, estimated: false, channels: {}, updatedAt: Date.now() }; save(STATS_KEY, stats); S.statsSaved++; renderPanel() }
  var lastVideoBytes = 0
  function tickStats() {
    try {
      if (!window.__v || !__v.App || __v.App.name !== 'player') { lastVideoBytes = 0; return }
      var v = document.querySelector('.screen.player video'); if (!v || v.paused || v.ended || v.readyState < 1) return
      var ch = currentPlayerChannel(); if (!ch || !ch.id) return
      var rawBytes = (typeof v.webkitVideoDecodedByteCount === 'number') ? v.webkitVideoDecodedByteCount : (typeof v.videoDecodedByteCount === 'number' ? v.videoDecodedByteCount : null)
      var delta = 0, est = false
      if (rawBytes != null) { if (rawBytes >= lastVideoBytes) delta = rawBytes - lastVideoBytes; lastVideoBytes = rawBytes }
      else { delta = 65536; est = true } // estimated ~0.5 Mbps live stream when Chromium doesn't expose byte counters
      addWatch(ch.id, ch.name, 1, delta, est); S.statsTicks++
    } catch (e) { }
  }

  /* ------------------------------ Per-channel memory (volume/aspect) ------------------------------ */
  function currentPlayerChannel() {
    try { if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') { var c = window.__luciferPlayerBridge.current(); if (c && c.id) return c } } catch (e) { }
    try { if (window.__v && typeof window.__v.currentChannel === 'function') { var c2 = window.__v.currentChannel(); if (c2 && c2.id) return c2 } } catch (e) { }
    try { var scr = document.querySelector('.screen.player'); var nm = (scr && scr.querySelector('.hud .chn') || {}).textContent; if (nm && nm.trim()) return { id: 'title:' + nm.trim(), name: nm.trim() } } catch (e) { }
    return null
  }
  var pm = { curId: '', curName: '', video: null, applying: false }
  function saveMem() { save(MEM_KEY, mem) }
  function memCount() { return Object.keys(mem).length }
  function bindVideo(v) {
    if (!v || v.__qwMemBound) return; v.__qwMemBound = true
    v.addEventListener('volumechange', function () {
      if (pm.applying || !pm.curId || sleepFade.active) return
      try { var e = mem[pm.curId] || (mem[pm.curId] = {}); if (pm.curName) e.name = pm.curName; e.volume = Math.max(0, Math.min(1, Number(v.volume) || 0)); e.muted = !!v.muted; e.updatedAt = Date.now(); saveMem(); S.memorySaves++ } catch (x) { }
    })
  }
  function tickMemory() {
    try {
      if (!window.__v || !__v.App || __v.App.name !== 'player') { pm.curId = ''; return }
      if (sleepFade.active) return
      var ch = currentPlayerChannel(); if (!ch || !ch.id) return
      var id = String(ch.id), v = document.querySelector('.screen.player video'), api = window.__luciferAstraPlayer
      if (v && pm.video !== v) { bindVideo(v); pm.video = v }
      if (id !== pm.curId) {
        pm.curId = id; pm.curName = String(ch.name || ''); pm.applying = true; var saved = mem[id] || {}
        try {
          if (mem[id] && !mem[id].name && pm.curName) { mem[id].name = pm.curName; saveMem() }
          if (saved.aspect && api && typeof api.setAspect === 'function' && typeof api.getAspect === 'function' && api.getAspect() !== saved.aspect) { api.setAspect(saved.aspect); S.memoryRestores++ }
          if (v && typeof saved.volume === 'number') { v.volume = Math.max(0, Math.min(1, saved.volume)); v.muted = !!saved.muted; S.memoryRestores++ }
        } catch (e) { }
        setTimeout(function () { pm.applying = false }, 380)
        return
      }
      if (api && typeof api.getAspect === 'function' && !pm.applying) {
        var cur = api.getAspect(); if (cur) { var e2 = mem[id] || (mem[id] = {}); if (pm.curName) e2.name = pm.curName; if (!e2.aspect) { e2.aspect = cur; saveMem() } else if (cur !== e2.aspect) { e2.aspect = cur; e2.updatedAt = Date.now(); saveMem(); S.memorySaves++ } }
      }
    } catch (e) { }
  }
  function clearMemory() { mem = {}; saveMem(); pm.curId = ''; renderPanel() }

  /* ------------------------------ Sleep timer volume fade ------------------------------ */
  var PB_STORE_KEY = 'lucifer.desktop.playback.v1', SLEEP_FADE_MS = 6000
  var sleepFade = { active: false, key: 0, origVol: 1, origMuted: false, startedAt: 0, zeroAt: 0, ticks: 0 }
  function sleepFadeState() { return { active: !!sleepFade.active, key: sleepFade.key, origVol: sleepFade.origVol, origMuted: !!sleepFade.origMuted, ticks: sleepFade.ticks, startedAt: sleepFade.startedAt } }
  function readSleepAt() {
    try { var raw = JSON.parse(localStorage.getItem(PB_STORE_KEY) || '{}'); return Number(raw && raw.sleepAt) || 0 } catch (e) { return 0 }
  }
  function restoreSleepVolume(v) {
    if (!sleepFade.active) return
    var ov = sleepFade.origVol, om = sleepFade.origMuted
    sleepFade.active = false; sleepFade.key = 0; sleepFade.zeroAt = 0; S.sleepRestores++
    try {
      pm.applying = true
      if (v) { v.volume = Math.max(0, Math.min(1, ov)); v.muted = !!om }
      setTimeout(function () { pm.applying = false }, 420)
    } catch (e) { pm.applying = false }
  }
  // Fades the video volume to 0 over the last 6 seconds of the Sleep Timer, holds at 0 until
  // the player pauses, then restores the user's original volume/mute state. Never touches
  // per-channel memory while fading. Driven by tickSleepFade(nowOverride) for deterministic tests.
  function tickSleepFade(nowOverride) {
    try {
      var now = typeof nowOverride === 'number' ? nowOverride : Date.now()
      var v = document.querySelector('.screen.player video')
      var sleepAt = readSleepAt()
      if (sleepFade.active) {
        if (!v) { restoreSleepVolume(null); return sleepFadeState() }
        if (!sleepAt || sleepAt !== sleepFade.key) { restoreSleepVolume(v); return sleepFadeState() }
        var remaining = sleepAt - now
        if (remaining > SLEEP_FADE_MS) { restoreSleepVolume(v); return sleepFadeState() }
        if (remaining <= 0) {
          if (v.paused || v.ended) { restoreSleepVolume(v); return sleepFadeState() }
          if (!sleepFade.zeroAt) sleepFade.zeroAt = now
          try { v.volume = 0 } catch (e) { }
          if (now - sleepFade.zeroAt > 5000) restoreSleepVolume(v)
          return sleepFadeState()
        }
        sleepFade.zeroAt = 0
        try { v.volume = Math.max(0, Math.min(1, sleepFade.origVol * (remaining / SLEEP_FADE_MS))) } catch (e) { }
        sleepFade.ticks++; return sleepFadeState()
      }
      if (!v || !sleepAt || sleepAt <= now || v.paused || v.ended) return sleepFadeState()
      var rem = sleepAt - now
      if (rem > SLEEP_FADE_MS) return sleepFadeState()
      sleepFade.active = true; sleepFade.key = sleepAt; sleepFade.origVol = Number(v.volume) || 0; sleepFade.origMuted = !!v.muted
      sleepFade.startedAt = now; sleepFade.zeroAt = 0; sleepFade.ticks = 1; S.sleepFades++
      if (!v.muted) { try { v.volume = Math.max(0, Math.min(1, sleepFade.origVol * (rem / SLEEP_FADE_MS))) } catch (e) { } }
      return sleepFadeState()
    } catch (e) { return sleepFadeState() }
  }

  /* ------------------------------ Guide quick info + category filters ------------------------------ */
  var gi = { el: null, refs: null, sig: '', chipsDone: 0 }
  function giClock(ms) {
    try { var d = new Date(ms), h = d.getHours(), m = d.getMinutes(); var ap = h >= 12 ? 'pm' : 'am'; h = h % 12; if (!h) h = 12; return h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap } catch (e) { return '' }
  }
  function giMinutes(ms) { return Math.max(1, Math.round(Math.abs(Number(ms) || 0) / 60000)) }
  function giMetaOf(st, ch) {
    try { if (st && st.meta && st.meta[ch.id]) return st.meta[ch.id] } catch (e) { }
    var out = { lang: '', cat: '' }
    try { if (window.__v && typeof window.__v.channelMeta === 'function') { var m = window.__v.channelMeta(ch) || {}; if (m.lang) out.lang = String(m.lang); if (m.cat) out.cat = String(m.cat) } } catch (e) { }
    if (!out.cat) out.cat = String(ch.category || ch.group || 'Other')
    return out
  }
  function giChannelNum(ch) { try { if (window.__v && window.__v.Catalog && typeof window.__v.Catalog.numberOf === 'function') return Number(window.__v.Catalog.numberOf(ch)) || 0 } catch (e) { } return 0 }
  function destroyGuideInfo() {
    if (gi.el && gi.el.parentNode) { try { gi.el.parentNode.removeChild(gi.el) } catch (e) { } }
    gi.el = null; gi.refs = null; gi.sig = ''
  }
  function giEnsureCard(root) {
    if (gi.el && root.contains(gi.el)) return true
    destroyGuideInfo()
    var card = document.createElement('div'); card.className = 'vs-qw-qi'; card.id = 'vsQwQi'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite')
    card.innerHTML = '<div class="qi-rail"><span class="qi-kick">QUICK INFO</span><span class="qi-status" data-r="status">LIVE</span><span class="qi-chno" data-r="chno"></span></div>' +
      '<div class="qi-main"><div class="qi-head"><span class="qi-ch" data-r="ch"></span><span class="qi-meta" data-r="meta"></span></div>' +
      '<div class="qi-title" data-r="title"></div><div class="qi-sub" data-r="sub"></div><div class="qi-bar"><i data-r="fill"></i></div></div>' +
      '<div class="qi-side"><div class="qi-filter" data-r="filter"></div><div class="qi-next" data-r="next"></div></div>'
    root.appendChild(card)
    var refs = {}; card.querySelectorAll('[data-r]').forEach(function (n) { refs[n.getAttribute('data-r')] = n })
    gi.el = card; gi.refs = refs
    return true
  }
  function giSet(key, text) { var n = gi.refs && gi.refs[key]; if (n && n.textContent !== text) n.textContent = text }
  function tickGuideInfo() {
    try {
      var root = document.querySelector('.vs-qg')
      if (!root) { if (gi.el) destroyGuideInfo(); return }
      var api = window.__luciferQuickGuide, st = api && typeof api.state === 'function' ? api.state() : null
      if (!st || !st.open) { if (gi.el) destroyGuideInfo(); return }
      if (!giEnsureCard(root)) return
      // Category/quick-filter chip enhancement: counts + ARIA labels (chips are rebuilt on each filter change).
      try {
        var track = st.chipsTrack || root.querySelector('.vs-qg-chips'), chips = st.chips || []
        if (track && chips.length) {
          var kids = track.children
          for (var ci = 0; ci < chips.length && ci < kids.length; ci++) {
            var chip = kids[ci], c = chips[ci]
            if (!chip || !c) continue
            if (!chip.getAttribute('aria-label')) chip.setAttribute('aria-label', c.type === 'cat' ? ('Filter category: ' + c.label) : (c.type === 'lang' ? ('Filter language: ' + c.label) : (c.label || 'Guide filter')))
            if (c.type === 'cat' && !chip.__qwCount && st.cats) {
              for (var k = 0; k < st.cats.length; k++) if (st.cats[k].value === c.value) {
                var badge = document.createElement('span'); badge.className = 'qi-ccount'; badge.textContent = String(st.cats[k].count || 0)
                chip.appendChild(badge); chip.__qwCount = st.cats[k].count || 1; gi.chipsDone = (gi.chipsDone || 0) + 1; S.categoryChips++; break
              }
            }
          }
        }
      } catch (e) { }
      var f = st.focus || {}, zone = f.zone || 'grid'
      var status = 'INFO', chno = '', chName = '', meta = '', title = '', sub = '', fillPct = 0, nextTxt = '', filterTxt = 'Category: ' + (st.cat || 'All') + ' · Language: ' + (st.lang || 'All') + ' · ' + ((st.filtered || []).length) + ' channels'
      var now = Date.now()
      var ch = null
      if (zone === 'grid') { ch = (st.filtered || [])[f.row || 0] || null }
      else if (zone === 'chips' && st.chips && st.chips[f.chipIndex]) {
        var fc = st.chips[f.chipIndex]
        if (fc.type === 'fav' && fc.value) { var list = st.filtered || []; for (var fi = 0; fi < list.length; fi++) if (String(list[fi].id) === String(fc.value)) { ch = list[fi]; break } }
        else if (fc.type === 'cat' || fc.type === 'lang') { ch = (st.filtered || [])[0] || null; if (fc.type === 'cat') filterTxt = 'Category chip: ' + fc.value + ' · ' + (st.filtered || []).length + ' channels' }
        else { ch = (st.filtered || [])[0] || null; if (fc.type === 'popular') filterTxt = 'Most Popular sort · ' + (st.filtered || []).length + ' channels'; else if (fc.type === 'forYou') filterTxt = 'For You filter · ' + (st.filtered || []).length + ' channels' }
      } else if (zone === 'sel') {
        ch = (st.filtered || [])[f.row || 0] || null
        var selLabels = ['Language', 'Category', 'Day']; filterTxt = 'Browsing ' + (selLabels[f.sel || 0] || 'filter') + ' selector · ' + filterTxt
      }
      if (!ch && (st.filtered || [])[0]) ch = st.filtered[0]
      if (ch) {
        var m = giMetaOf(st, ch); var num = giChannelNum(ch)
        chno = num > 0 ? 'CH ' + num : ''
        chName = String(ch.name || 'Channel')
        meta = [m.cat || '', m.lang || ''].filter(Boolean).join(' · ')
        var model = null
        var rowAbs = (st.filtered || []).indexOf(ch); if (rowAbs < 0) rowAbs = typeof f.row === 'number' ? f.row : 0
        try { model = api._test && typeof api._test.rowModel === 'function' ? api._test.rowModel(rowAbs) : null } catch (e) { model = null }
        var progs = model && model.list ? model.list : []
        var ft = zone === 'grid' && typeof f.time === 'number' ? f.time : now
        var pick = null, pickIdx = -1
        for (var pi = 0; pi < progs.length; pi++) { var p = progs[pi]; if (p && typeof p.start === 'number' && typeof p.end === 'number' && ft >= p.start && ft < p.end) { pick = p; pickIdx = pi; break } }
        if (!pick) { for (var pj = 0; pj < progs.length; pj++) { var p2 = progs[pj]; if (p2 && p2.start >= ft) { pick = p2; pickIdx = pj; break } } }
        if (!pick && progs.length) { pick = progs[progs.length - 1]; pickIdx = progs.length - 1 }
        if (pick) {
          var stNow = now >= pick.start && now < pick.end
          if (stNow) { status = 'LIVE'; sub = giClock(pick.start) + ' – ' + giClock(pick.end) + ' · ' + giMinutes(pick.end - now) + ' min left'; fillPct = Math.max(2, Math.min(100, Math.round((now - pick.start) / Math.max(1, pick.end - pick.start) * 100))) }
          else if (now < pick.start) { status = 'UP NEXT'; sub = giClock(pick.start) + ' – ' + giClock(pick.end) + ' · starts in ' + giMinutes(pick.start - now) + ' min'; fillPct = 0 }
          else { status = 'REPLAY'; sub = giClock(pick.start) + ' – ' + giClock(pick.end) + ' · ended ' + giMinutes(now - pick.end) + ' min ago'; fillPct = 100 }
          title = String(pick.title || 'Programme')
          for (var ni = pickIdx + 1; ni < progs.length; ni++) { var nx = progs[ni]; if (nx && nx.title && nx.start >= pick.end) { nextTxt = 'Up next: ' + nx.title + ' at ' + giClock(nx.start); break } }
        } else {
          status = model && model.loading ? 'LOADING' : 'CHANNEL'; title = chName; sub = (meta || 'Channel') + ' · EPG schedule not available'
        }
      } else { status = 'NO MATCH'; title = 'No channels match these filters'; sub = 'Change Category or Language, or press Clear All' }
      var sig = [status, chno, chName, meta, title, sub, filterTxt, nextTxt, fillPct].join('|')
      if (sig !== gi.sig) {
        gi.sig = sig
        giSet('status', status); giSet('chno', chno); giSet('ch', chName); giSet('meta', meta); giSet('title', title); giSet('sub', sub); giSet('filter', filterTxt); giSet('next', nextTxt || 'Quick info follows your remote focus')
        if (gi.refs && gi.refs.fill) gi.refs.fill.style.width = fillPct + '%'
        if (gi.el) { gi.el.classList.toggle('is-live', status === 'LIVE'); gi.el.classList.toggle('is-next', status === 'UP NEXT') }
        S.guideInfoUpdates++
      }
    } catch (e) { }
  }

  /* ------------------------------ Bulk M3U tools ------------------------------ */
  var m3u = { imported: null, importedName: '', opts: { dedupe: true, dead: true, clean: false, sort: 'keep' } }
  function loadedChannels() {
    var out = [], seen = {}, C = window.__v && window.__v.Catalog
    function push(arr) { if (!Array.isArray(arr)) return; for (var i = 0; i < arr.length; i++) { var c = arr[i]; if (!c || !c.id) continue; var k = String(c.id); if (seen[k]) continue; seen[k] = 1; var url = String(c.url || ''); if (!/^https?:/i.test(url) && c.__srcMap) { var mk = Object.keys(c.__srcMap)[0]; if (mk && c.__srcMap[mk] && /^https?:/i.test(String(c.__srcMap[mk].url || ''))) url = String(c.__srcMap[mk].url) } out.push({ id: k, name: String(c.name || 'Channel'), url: url, logo: String(c.logo || ''), group: String(c.category || c.cat || c.group || 'General'), headers: Object.assign({}, c.headers || {}, (c.__srcMap && c.__srcMap[c.__srcCurrent || ''] || {}).headers || {}) }) } }
    if (C) { try { push(C.freeChannels()) } catch (e) { } try { push(C.playableChannels()) } catch (e) { } try { push(C.channels()) } catch (e) { } }
    return out
  }
  function m3uSource() { return m3u.imported ? m3u.imported.slice() : loadedChannels() }
  function parseM3U(text) {
    var out = [], lines = String(text || '').split(/\r?\n/), cur = null, n = 0
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim(); if (!line) continue
      if (line.indexOf('#EXTINF') === 0) {
        var attr = function (key) { var m = new RegExp(key + '="([^"]*)"', 'i').exec(line); return m ? m[1] : '' }
        var name = line.slice(line.lastIndexOf(',') + 1).trim() || attr('tvg-name') || ('Channel ' + (++n))
        cur = { id: attr('tvg-id') || ('m3u-' + (out.length + 1)), name: name, logo: attr('tvg-logo'), group: attr('group-title') || 'General', url: '' }
      } else if (line.charAt(0) !== '#') {
        if (cur) { cur.url = line; out.push(cur); cur = null }
      }
    }
    return out
  }
  function cleanName(raw) {
    var s = String(raw || '').replace(/\s+/g, ' ').trim()
    s = s.replace(/\s*[\[(]?\b(?:FHD|UHD|4K|HD|SD|1080p?|720p?|H\.?265|HEVC)\b[\])]?\s*$/i, '').trim()
    s = s.replace(/^[\s\-_|•]+|[\s\-_|•]+$/g, '').replace(/\s{2,}/g, ' ')
    return s || String(raw || 'Channel')
  }
  function dupKey(c) {
    var u = String(c.url || '').replace(/([?&])__hdnea__=[^&]*/ig, '$1').replace(/([?&])(token|exp|expires|expiry|sig|signature)=[^&]*/ig, '$1$2=[x]').replace(/[?&]+$/,'')
    return u || (String(c.name || '').toLowerCase().replace(/\s+/g, ' ') + '|' + String(c.group || '').toLowerCase())
  }
  function analyzeM3U(list, opts) {
    opts = Object.assign({ dedupe: true, dead: true, clean: false, sort: 'keep' }, opts || m3u.opts)
    var seen = {}, out = [], dup = 0, dead = 0, expired = 0
    for (var i = 0; i < (list || []).length; i++) {
      var c = list[i]; if (!c) continue
      var url = String(c.url || '').trim()
      if (!/^https?:\/\//i.test(url)) { dead++; continue }
      if (opts.dedupe) { var k = dupKey(c); if (seen[k]) { dup++; continue } seen[k] = 1 }
      if (opts.dead) {
        var exp = false
        try { if (window.__luciferLinkExpiry && typeof window.__luciferLinkExpiry.info === 'function') { var inf = window.__luciferLinkExpiry.info(url, c.headers || null); if (inf && inf.status === 'expired') exp = true } } catch (e) { }
        if (exp) { expired++; continue }
      }
      out.push({ id: c.id || ('m3u-' + i), name: opts.clean ? cleanName(c.name) : String(c.name || 'Channel'), url: url, logo: String(c.logo || ''), group: String(c.group || 'General') })
    }
    if (opts.sort === 'az') out.sort(function (a, b) { return a.name.localeCompare(b.name) })
    else if (opts.sort === 'group') out.sort(function (a, b) { return String(a.group).localeCompare(String(b.group)) || a.name.localeCompare(b.name) })
    S.m3uScans++
    return { total: (list || []).length, duplicates: dup, dead: dead + expired, expired: expired, kept: out.length, channels: out }
  }
  function buildM3U(list) {
    var s = '#EXTM3U\n'
    for (var i = 0; i < list.length; i++) {
      var c = list[i]
      s += '#EXTINF:-1 tvg-id="' + String(c.id || '').replace(/"/g, '') + '" tvg-logo="' + String(c.logo || '').replace(/"/g, '') + '" group-title="' + String(c.group || 'General').replace(/"/g, '') + '",' + String(c.name || 'Channel').replace(/[\r\n]/g, ' ') + '\n' + c.url + '\n'
    }
    return s
  }
  function m3uExportText(opts) { var a = analyzeM3U(m3uSource(), opts); return buildM3U(a.channels) }
  function copyText(text) {
    try { if (window.luciferDesktop && typeof window.luciferDesktop.copyText === 'function') return Promise.resolve(window.luciferDesktop.copyText(text)).then(function () { return true }).catch(function () { return false }) } catch (e) { }
    try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true }).catch(function () { return false }) } catch (e) { }
    return Promise.resolve(false)
  }
  function importM3UText(text, name) { var list = parseM3U(text); if (!list.length) return { ok: false, error: 'No channels found in M3U' }; m3u.imported = list; m3u.importedName = name || 'Imported M3U'; S.imports++; renderPanel(); return { ok: true, count: list.length } }
  function downloadText(name, text, mime) {
    try { var blob = new Blob([text], { type: mime || 'text/plain' }); var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove() } catch (e) { } }, 700); return true } catch (e) { return false }
  }

  /* ------------------------------ Panel UI ------------------------------ */
  var panelBg = null, tab = 'a11y'
  function closePanel() { if (panelBg) { try { panelBg.remove() } catch (e) { } } panelBg = null }
  function rowToggle(label, desc, on, fn) {
    var r = document.createElement('div'); r.className = 'vs-qw-row'; r.setAttribute('data-f', ''); r.setAttribute('role', 'switch'); r.setAttribute('aria-checked', on ? 'true' : 'false')
    var txt = document.createElement('div'); txt.className = 'txt'; var t = document.createElement('div'); t.className = 't'; t.textContent = label; var d = document.createElement('div'); d.className = 'd'; d.textContent = desc; txt.appendChild(t); txt.appendChild(d)
    var sw = document.createElement('div'); sw.className = 'sw' + (on ? ' on' : '')
    r.appendChild(txt); r.appendChild(sw); r.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(); })
    return r
  }
  function pillBtn(label, cls, fn) { var b = document.createElement('div'); b.className = 'pillbtn ' + (cls || ''); b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); b.setAttribute('data-f', ''); b.textContent = label; b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); fn() }); return b }
  function setFontSize(pct) {
    closePanel()
    try {
      var row = document.querySelector('.vs-appearance-rows [data-vs-row="size"]')
      if (row) {
        row.click()
        setTimeout(function () { try { var hits = [].slice.call(document.querySelectorAll('.dlg-bg .vs-opt')); var hit = hits.filter(function (o) { return ((o.querySelector('.a1') || {}).textContent || '').trim() === pct + '%' })[0]; if (hit) hit.click() } catch (e) { } }, 220)
        return true
      }
    } catch (e) { }
    try {
      var raw = JSON.parse(localStorage.getItem('lucifer.desktop.appearance.v1') || '{}'); raw.size = pct; localStorage.setItem('lucifer.desktop.appearance.v1', JSON.stringify(raw)); location.reload(); return true
    } catch (e) { toast('Could not change text size'); return false }
  }
  function renderA11y(body) {
    var lead = document.createElement('div'); lead.className = 'lead'; lead.textContent = 'Accessibility: text 125%/150%, high contrast, colour-blind-safe status colours, focus sounds. Font size 125% / 150% turant apply hota hai.'; body.appendChild(lead)
    body.appendChild(rowToggle('High contrast', 'Pure black surfaces, bright borders and thick yellow focus ring — low-vision friendly', !!a11y.highContrast, function () { a11y.highContrast = !a11y.highContrast; saveA11y(); renderPanel() }))
    body.appendChild(rowToggle('Colour-blind-safe palette', 'Status colours shifted to blue / orange / yellow (Okabe-Ito inspired) instead of red-green', !!a11y.cbSafe, function () { a11y.cbSafe = !a11y.cbSafe; saveA11y(); renderPanel() }))
    body.appendChild(rowToggle('Focus sounds (TV / remote)', 'Soft 760Hz tick jab focus ek control se doosre par move kare (WebAudio, low volume)', !!a11y.focusSounds, function () { a11y.focusSounds = !a11y.focusSounds; saveA11y(); renderPanel() }))
    var lab = document.createElement('div'); lab.className = 'vs-qw-row'; lab.style.cursor = 'default'; lab.innerHTML = '<div class="txt"><div class="t">Text size presets</div><div class="d">125% aur 150% Appearance → Font Size dialog me bhi available hain.</div></div>'; body.appendChild(lab)
    var row = document.createElement('div'); row.className = 'cellrow'; row.appendChild(pillBtn('100%', '', function () { setFontSize(100) })); row.appendChild(pillBtn('125%', 'pri', function () { setFontSize(125) })); row.appendChild(pillBtn('150%', 'pri', function () { setFontSize(150) })); body.appendChild(row)
  }
  function renderStats(body) {
    var lead = document.createElement('div'); lead.className = 'lead'; lead.textContent = 'Local watch stats — sirf is device par save hote hain. Koi network call nahi, koi account nahi.'; body.appendChild(lead)
    var grid = document.createElement('div'); grid.className = 'statgrid'
    function cell(l, v) { var d = document.createElement('div'); d.className = 'statcell'; var b = document.createElement('b'); b.textContent = l; var s = document.createElement('span'); s.textContent = v; d.appendChild(b); d.appendChild(s); return d }
    grid.appendChild(cell('Total watch time', fmtDur(stats.totalSec)))
    grid.appendChild(cell('Data usage', (stats.estimated && stats.totalBytes ? '~' : '') + fmtBytes(stats.totalBytes)))
    grid.appendChild(cell('Channels tracked', String(Object.keys(stats.channels).length)))
    body.appendChild(grid)
    var top = topChannels(8), max = top.length ? top[0].sec : 1
    if (!top.length) { var none = document.createElement('div'); none.className = 'lead'; none.textContent = 'Abhi koi playback track nahi hua — player me koi channel chalayein.'; body.appendChild(none) }
    top.forEach(function (c) {
      var r = document.createElement('div'); r.className = 'barrow'; var nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = c.name
      var tr = document.createElement('div'); tr.className = 'track'; var fill = document.createElement('i'); fill.style.width = Math.max(3, Math.round(c.sec / Math.max(1, max) * 100)) + '%'; tr.appendChild(fill)
      var val = document.createElement('div'); val.className = 'val'; val.textContent = fmtDur(c.sec) + (c.bytes ? ' · ' + fmtBytes(c.bytes) : '')
      r.appendChild(nm); r.appendChild(tr); r.appendChild(val); body.appendChild(r)
    })
    var note = document.createElement('div'); note.className = 'lead'; note.style.marginTop = '10px'; note.textContent = (stats.estimated ? 'Data usage ≈ estimated (~0.5 Mbps) jahan browser real byte counter nahi deta. ' : '') + 'Storage keys me sirf aggregate counters hain.'; body.appendChild(note)
    var acts = document.createElement('div'); acts.className = 'acts'; acts.appendChild(pillBtn('Reset stats', '', function () { resetStats(); toast('Watch stats reset') })); body.appendChild(acts)
  }
  function renderM3U(body) {
    var src = m3uSource(), a = analyzeM3U(src, m3u.opts)
    var lead = document.createElement('div'); lead.className = 'lead'; lead.textContent = (m3u.imported ? ('Imported: ' + m3u.importedName + ' (' + src.length + ' channels)') : ('Loaded channels: ' + src.length + ' channels')) + ' · duplicates / dead / expired links clean karke cleaned M3U export ya import karein.'
    body.appendChild(lead)
    body.appendChild(rowToggle('Remove duplicates', 'Same normalized stream URL (expiry tokens ignored) sirf ek baar rakho', !!m3u.opts.dedupe, function () { m3u.opts.dedupe = !m3u.opts.dedupe; renderPanel() }))
    body.appendChild(rowToggle('Remove dead / expired links', 'Non-http links aur expired token wale channels hatao (Link Expiry parser)', !!m3u.opts.dead, function () { m3u.opts.dead = !m3u.opts.dead; renderPanel() }))
    body.appendChild(rowToggle('Clean channel names', 'HD / FHD / 4K / 1080p tags aur extra spaces strip karo', !!m3u.opts.clean, function () { m3u.opts.clean = !m3u.opts.clean; renderPanel() }))
    var sortRow = document.createElement('div'); sortRow.className = 'cellrow'; sortRow.appendChild(pillBtn('Keep order', m3u.opts.sort === 'keep' ? 'on' : '', function () { m3u.opts.sort = 'keep'; renderPanel() })); sortRow.appendChild(pillBtn('Sort A–Z', m3u.opts.sort === 'az' ? 'on' : '', function () { m3u.opts.sort = 'az'; renderPanel() })); sortRow.appendChild(pillBtn('Group by category', m3u.opts.sort === 'group' ? 'on' : '', function () { m3u.opts.sort = 'group'; renderPanel() })); body.appendChild(sortRow)
    var grid = document.createElement('div'); grid.className = 'statgrid'
    function cell(l, v) { var d = document.createElement('div'); d.className = 'statcell'; var b = document.createElement('b'); b.textContent = l; var s = document.createElement('span'); s.textContent = v; d.appendChild(b); d.appendChild(s); return d }
    grid.appendChild(cell('Total', String(a.total))); grid.appendChild(cell('Duplicates', String(a.duplicates))); grid.appendChild(cell('Dead / expired', String(a.dead))); grid.appendChild(cell('Kept', String(a.kept))); grid.appendChild(cell('Imported', String(m3u.imported ? m3u.imported.length : 0))); grid.appendChild(cell('Source', m3u.imported ? 'File' : 'Catalog'))
    body.appendChild(grid)
    var txt = buildM3U(a.channels)
    var pre = document.createElement('div'); pre.className = 'vs-qw-pre'; pre.textContent = txt.slice(0, 2200) + (txt.length > 2200 ? '\n… (' + txt.length + ' chars total)' : ''); body.appendChild(pre)
    var acts = document.createElement('div'); acts.className = 'acts'
    acts.appendChild(pillBtn('Copy M3U', '', function () { copyText(txt).then(function (ok) { toast(ok ? 'Cleaned M3U copied (' + a.kept + ' channels)' : 'Could not copy M3U') }) }))
    acts.appendChild(pillBtn('Export .m3u', 'pri', function () { S.m3uExports++; if (downloadText('cleaned-playlist.m3u', txt, 'audio/x-mpegurl')) toast('Exported cleaned-playlist.m3u (' + a.kept + ' channels)'); else toast('Could not export M3U') }))
    var fileInp = document.createElement('input'); fileInp.type = 'file'; fileInp.accept = '.m3u,.m3u8,text/plain'; fileInp.style.display = 'none'; fileInp.addEventListener('change', function () { try { var f = fileInp.files && fileInp.files[0]; if (!f) return; var rd = new FileReader(); rd.onload = function () { var r = importM3UText(String(rd.result || ''), f.name); if (!r.ok) toast(r.error); else toast('Imported ' + f.name + ' (' + r.count + ' channels)') }; rd.readAsText(f) } catch (e) { toast('Import failed') } })
    body.appendChild(fileInp); acts.appendChild(pillBtn('Import M3U file', '', function () { try { fileInp.click() } catch (e) { } }))
    if (m3u.imported) acts.appendChild(pillBtn('Use catalog channels', '', function () { m3u.imported = null; m3u.importedName = ''; renderPanel() }))
    body.appendChild(acts)
    var imp = document.createElement('textarea'); imp.placeholder = 'Ya M3U text yahan paste karke Enter / Import dabayein…'; imp.style.cssText = 'width:100%;box-sizing:border-box;margin-top:8px;min-height:54px;border-radius:11px;background:var(--surface2,rgba(255,255,255,.06));color:var(--text,#fff);border:1px solid var(--hair,rgba(255,255,255,.14));padding:8px 10px;font:12px/1.4 Consolas,monospace'; body.appendChild(imp)
    var pasteRow = document.createElement('div'); pasteRow.className = 'acts'; pasteRow.appendChild(pillBtn('Import pasted M3U', '', function () { var r = importM3UText(imp.value, 'Pasted M3U'); toast(r.ok ? 'Imported ' + r.count + ' channels' : r.error) })); body.appendChild(pasteRow)
  }
  function renderMemory(body) {
    var lead = document.createElement('div'); lead.className = 'lead'; lead.textContent = 'Per-channel memory: volume/mute aur aspect ratio har channel ke liye yaad rehta hai. Audio track memory Astra Player pehle se per-channel save karta hai.'; body.appendChild(lead)
    var grid = document.createElement('div'); grid.className = 'statgrid'
    function cell(l, v) { var d = document.createElement('div'); d.className = 'statcell'; var b = document.createElement('b'); b.textContent = l; var s = document.createElement('span'); s.textContent = v; d.appendChild(b); d.appendChild(s); return d }
    var cur = pm.curId ? mem[pm.curId] : null
    grid.appendChild(cell('Channels remembered', String(memCount()))); grid.appendChild(cell('Restores this session', String(S.memoryRestores))); grid.appendChild(cell('Current aspect', cur && cur.aspect ? cur.aspect : '—')); body.appendChild(grid)
    var keys = Object.keys(mem).sort(function (a, b) { return (mem[b].updatedAt || 0) - (mem[a].updatedAt || 0) }).slice(0, 12)
    if (!keys.length) { var n = document.createElement('div'); n.className = 'lead'; n.textContent = 'Abhi koi channel memory save nahi hui — player me volume ya aspect badal kar dekhein.'; body.appendChild(n) }
    keys.forEach(function (id) { var e = mem[id] || {}; var r = document.createElement('div'); r.className = 'barrow'; var nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = e.name || id; var val = document.createElement('div'); val.className = 'val'; val.style.width = 'auto'; val.style.flex = '1'; val.style.textAlign = 'left'; val.textContent = 'Aspect: ' + (e.aspect || '—') + ' · Volume: ' + (typeof e.volume === 'number' ? Math.round(e.volume * 100) + '%' + (e.muted ? ' (muted)' : '') : '—'); r.appendChild(nm); r.appendChild(val); body.appendChild(r) })
    var acts = document.createElement('div'); acts.className = 'acts'; acts.appendChild(pillBtn('Clear channel memory', '', function () { clearMemory(); toast('Per-channel memory cleared') })); body.appendChild(acts)
  }
  function renderPanel() {
    if (!panelBg) return
    var old = panelBg.querySelector('.vs-qw-card'); if (old) old.remove()
    css()
    var card = document.createElement('div'); card.className = 'vs-qw-card'; card.id = 'vsQwCard'
    var k = document.createElement('div'); k.className = 'k'; k.textContent = 'QUICK WINS · LUCIFER ASTRAX'; card.appendChild(k)
    var h = document.createElement('h3'); h.textContent = 'Accessibility & Tools'; card.appendChild(h)
    var tabs = document.createElement('div'); tabs.id = 'vsQwTabs'
    ;[['a11y', '♿ Accessibility'], ['stats', '📊 Watch stats'], ['m3u', '🧹 M3U tools'], ['memory', '🎛️ Channel memory']].forEach(function (t) {
      var b = document.createElement('div'); b.className = 'tb' + (tab === t[0] ? ' on' : ''); b.setAttribute('role', 'tab'); b.setAttribute('data-f', ''); b.setAttribute('data-qw-tab', t[0]); b.textContent = t[1]; b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tab = t[0]; renderPanel() }); tabs.appendChild(b)
    })
    card.appendChild(tabs)
    var body = document.createElement('div'); body.id = 'vsQwBody'; card.appendChild(body)
    if (tab === 'a11y') renderA11y(body); else if (tab === 'stats') renderStats(body); else if (tab === 'm3u') renderM3U(body); else renderMemory(body)
    var acts = document.createElement('div'); acts.className = 'acts'; acts.appendChild(pillBtn('Close', '', closePanel)); card.appendChild(acts)
    panelBg.appendChild(card)
  }
  function openPanel(which) {
    css(); tab = which || tab || 'a11y'; closePanel()
    panelBg = document.createElement('div'); panelBg.id = 'vsQwBg'; panelBg.setAttribute('role', 'dialog'); panelBg.setAttribute('aria-modal', 'true')
    panelBg.addEventListener('click', function (ev) { if (ev.target === panelBg) closePanel() })
    document.body.appendChild(panelBg); renderPanel(); return true
  }
  function a11ySummary() { var b = []; if (a11y.highContrast) b.push('High contrast'); if (a11y.cbSafe) b.push('CB-safe'); if (a11y.focusSounds) b.push('Focus sounds'); return b.length ? b.join(' · ') : 'Standard' }

  /* ------------------------------ Rows in Appearance + Settings ------------------------------ */
  function cloneRow(anchor, attr, id, label, desc, value, view) {
    var row = anchor.cloneNode(true)
    ;['data-vs-row', 'data-luc-ch-row', 'data-vs-safediag-row', 'data-vs-appearance-row'].forEach(function (a) { row.removeAttribute(a) })
    row.setAttribute(attr, id); row.setAttribute('data-f', ''); row.classList.remove('focus')
    var lb = row.querySelector('.lb'), ds = row.querySelector('.ds'), vv = row.querySelector('.v')
    if (lb) lb.textContent = label; if (ds) ds.textContent = desc; if (vv) { vv.textContent = value; vv.style.display = '' }
    var fresh = row.cloneNode(true)
    row.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); openPanel(view) })
    // also mark the clone's nested clickable? row itself is clickable
    return row
  }
  function ensureRows() {
    try {
      var host = document.querySelector('.vs-appearance-screen .vs-appearance-rows')
      if (host) {
        var anchor = host.querySelector('.srow'); if (anchor) {
          var defs = [
            ['a11y', 'Accessibility', 'Text 125/150, high contrast, colour-blind-safe palette, focus sounds', a11ySummary(), 'a11y'],
            ['stats', 'Watch stats', 'Top channels, watch time and data usage — local device only', fmtDur(stats.totalSec), 'stats'],
            ['m3u', 'M3U tools', 'Dead/duplicate cleanup, rename, reorder, export and import', 'Open', 'm3u'],
            ['memory', 'Channel memory', 'Per-channel volume/aspect (audio track already remembered)', memCount() ? (memCount() + ' channels') : 'On', 'memory'],
          ]
          defs.forEach(function (d) {
            var existing = host.querySelector('[data-qw-row="' + d[0] + '"]')
            if (existing) { var vv = existing.querySelector('.v'); if (vv && vv.textContent !== d[3]) vv.textContent = d[3]; var ds = existing.querySelector('.ds'); if (ds) ds.textContent = d[2]; return }
            var row = cloneRow(anchor, 'data-qw-row', d[0], d[1], d[2], d[3], d[4])
            // keep ordering stable: insert after last qw row or append
            host.appendChild(row)
          })
        }
      }
      var main = document.querySelector('.set-main'), h1 = main && main.querySelector('h1')
      if (main && h1 && (h1.textContent || '').trim() === 'Library' && !main.querySelector('[data-qw-row="library"]')) {
        var anchor2 = main.querySelector('[data-luc-ch-row]') || main.querySelector('[data-vs-safediag-row]') || main.querySelector('.srow')
        if (anchor2) {
          var row2 = cloneRow(anchor2, 'data-qw-row', 'library', 'Accessibility & tools', 'Text size 125/150, high contrast, focus sounds, watch stats, M3U tools', 'Open', 'a11y')
          anchor2.parentNode.insertBefore(row2, anchor2.nextSibling)
        }
      }
    } catch (e) { }
  }

  /* ------------------------------ boot ------------------------------ */
  function boot() {
    applyA11y(); labelAria(); ensureRows()
    setInterval(function () { try { ensureRows() } catch (e) { } try { labelAria() } catch (e) { } }, 900)
    setInterval(function () { try { tickStats() } catch (e) { } }, 1000)
    setInterval(function () { try { tickMemory() } catch (e) { } }, 650)
    setInterval(function () { try { tickSleepFade() } catch (e) { } }, 200)
    setInterval(function () { try { tickGuideInfo() } catch (e) { } }, 350)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()

  window.__luciferQuickWins = {
    version: VERSION,
    state: function () { return { a11y: Object.assign({}, a11y), stats: { totalSec: stats.totalSec, totalBytes: stats.totalBytes, estimated: !!stats.estimated, channels: Object.keys(stats.channels).length }, memory: memCount(), panel: !!panelBg, tab: tab, sleepFade: sleepFadeState(), guideInfo: { present: !!(gi.el && gi.el.parentNode), updates: S.guideInfoUpdates, categoryChips: S.categoryChips }, actions: S } },
    openPanel: openPanel, closePanel: closePanel,
    setA11y: function (patch) { Object.assign(a11y, patch || {}); saveA11y(); ensureRows(); if (panelBg) renderPanel(); return Object.assign({}, a11y) },
    addWatch: addWatch, getStats: function () { return JSON.parse(JSON.stringify(stats)) }, resetStats: resetStats, topChannels: topChannels,
    exportM3U: m3uExportText, analyzeM3U: analyzeM3U, parseM3U: parseM3U, importM3UText: importM3UText,
    memory: function () { return JSON.parse(JSON.stringify(mem)) }, clearMemory: clearMemory,
    _test: { focusTick: focusTick, tickStats: tickStats, tickMemory: tickMemory, cleanName: cleanName, buildM3U: buildM3U, setFontSize: setFontSize, ensureRows: ensureRows, applyA11y: applyA11y, labelAria: labelAria, tickSleepFade: tickSleepFade, sleepFadeState: sleepFadeState, tickGuideInfo: tickGuideInfo },
  }
})();
