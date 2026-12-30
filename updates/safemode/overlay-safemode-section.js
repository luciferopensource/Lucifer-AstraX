/* ------------------------------------------------------------------ *
 *  Safe Mode + Crash Diagnostics (Windows desktop overlay)
 *  - 2 startup crashes (before healthy boot) -> Safe Mode (visual extras off)
 *  - Safe Mode banner + Settings > Diagnostics & Safe Mode panel
 *  - Export diagnostics JSON (copy / save) with tokens, URLs and storage values stripped
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferSafeDiagInstalled) return
  var api = window.luciferDesktop
  if (!api || typeof api.safeMode !== 'function') return // desktop-only
  window.__luciferSafeDiagInstalled = true
  var VERSION = '1.0'
  var START_CLASS = 'vs-safe-mode'
  var safeInfo = { active: false, failures: 0 }
  try { safeInfo = api.safeMode() || safeInfo } catch (e) { }
  var safeActive = !!(safeInfo && safeInfo.active)
  var reportCache = ''
  var panelBg = null
  var banner = null
  var S = { captured: 0, reports: 0, copies: 0, downloads: 0, healthySent: false, panelOpens: 0 }

  /* ---------- error capture (page world, sanitized before storing) ---------- */
  window.__luciferErrors = Array.isArray(window.__luciferErrors) ? window.__luciferErrors : []
  function sanitize(input) {
    var s = String(input == null ? '' : input)
    s = s.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '[jwt]')
    s = s.replace(/https?:\/\/[^\s"'<>]+/gi, '[url]')
    s = s.replace(/((?:__hdnea__|token|access_token|expires?|exp|key|password|secret|sig|signature)=)([^&\s;"'<>]+)/gi, '$1[redacted]')
    s = s.replace(/\b[0-9a-f]{24,}\b/gi, '[redacted]')
    s = s.replace(/\b[A-Za-z0-9+\/_-]{32,}={0,2}\b/g, '[redacted]')
    return s.slice(0, 420)
  }
  function captureError(kind, message, source, line) {
    try {
      var entry = { at: new Date().toISOString(), kind: String(kind || 'error'), message: sanitize(message), source: sanitize(source || '').slice(0, 120), line: Number(line) || 0 }
      window.__luciferErrors.push(entry)
      if (window.__luciferErrors.length > 40) window.__luciferErrors.splice(0, window.__luciferErrors.length - 40)
      S.captured++
    } catch (e) { /* ignore */ }
  }
  window.addEventListener('error', function (ev) {
    try {
      var msg = (ev && (ev.message || (ev.error && ev.error.message))) || ''
      if (!msg && ev && ev.target && ev.target.tagName) msg = ev.target.tagName + ' failed to load'
      captureError('error', msg, (ev && (ev.filename || (ev.target && ev.target.src))) || '', ev && ev.lineno)
    } catch (e) { }
  }, true)
  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev && ev.reason
      captureError('unhandledrejection', (r && (r.stack || r.message)) || r || 'Unhandled rejection')
    } catch (e) { }
  })

  /* ---------- styles ---------- */
  function css() {
    if (document.getElementById('vs-sd-style')) return
    var st = document.createElement('style'); st.id = 'vs-sd-style'
    st.textContent = [
      'html.vs-safe-mode *{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
      'html.vs-safe-mode .vs-home-disc,html.vs-safe-mode .vs-ch-tint,html.vs-safe-mode .vs-mood-wrap,html.vs-safe-mode .vs-mv-ghost,html.vs-safe-mode .vs-pi-float,html.vs-safe-mode .vs-mini,html.vs-safe-mode .vs-ch-navpill,html.vs-safe-mode .vs-tv-legend-btn,html.vs-safe-mode .vs-tv-legend{display:none!important}',
      'html.vs-safe-mode .screen:not(.player){background-image:none!important}',
      '#vsSafeModeBanner{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:10070;display:flex;align-items:center;gap:12px;flex-wrap:wrap;max-width:min(1100px,94vw);box-sizing:border-box;padding:11px 16px;border-radius:16px;background:rgba(20,14,6,.96);color:#ffe9c2;border:1px solid rgba(255,190,70,.55);box-shadow:0 16px 40px rgba(0,0,0,.5);font:600 13px/1.35 system-ui,"Segoe UI",Roboto,sans-serif}',
      '#vsSafeModeBanner .t{font-weight:850;color:#ffd23f;letter-spacing:.04em}',
      '#vsSafeModeBanner .vs-sd-mini{padding:7px 12px;border-radius:10px;background:rgba(255,255,255,.1);color:#fff;cursor:pointer;font-weight:750;font-size:12px;border:1px solid rgba(255,255,255,.16)}',
      '#vsSafeModeBanner .vs-sd-mini.pri{background:#ffd23f;color:#231800;border-color:transparent}',
      '#vsSafeModeBanner .vs-sd-mini:hover{background:rgba(255,255,255,.18)}',
      '#vsSdBg{position:fixed;inset:0;z-index:10080;background:rgba(4,6,12,.74);display:flex;align-items:center;justify-content:center;padding:24px;backdrop-filter:blur(4px)}',
      '#vsSdCard{width:min(760px,94vw);max-height:88vh;overflow:auto;border-radius:24px;padding:26px 28px 22px;background:linear-gradient(155deg,rgba(255,210,63,.07),rgba(168,85,247,.06)),var(--surface,#141824);color:var(--text,#fff);border:1px solid var(--hair,rgba(255,255,255,.12));box-shadow:0 30px 80px rgba(0,0,0,.55)}',
      '#vsSdCard .k{font-size:11px;font-weight:850;letter-spacing:.14em;color:#38e8ff;text-transform:uppercase}',
      '#vsSdCard h3{font-size:25px;font-weight:850;margin:6px 0 6px}',
      '#vsSdCard .lead{font-size:13.5px;color:var(--muted,#9aa3b2);line-height:1.45;margin-bottom:14px}',
      '#vsSdCard .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}',
      '#vsSdCard .cell{padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.07);font-size:12px;line-height:1.4}',
      '#vsSdCard .cell b{display:block;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#9aa3b2);margin-bottom:2px}',
      '#vsSdCard pre{margin:10px 0 14px;padding:12px 14px;border-radius:12px;background:rgba(0,0,0,.32);color:#cfe3f5;font:11.5px/1.4 Consolas,"Roboto Mono",monospace;max-height:190px;overflow:auto;white-space:pre-wrap;word-break:break-word}',
      '#vsSdCard .acts{display:flex;gap:9px;flex-wrap:wrap;justify-content:flex-end}',
      '#vsSdCard .b{padding:10px 15px;border-radius:11px;background:rgba(255,255,255,.09);color:#fff;font-weight:750;font-size:13px;cursor:pointer;border:1px solid rgba(255,255,255,.12)}',
      '#vsSdCard .b:hover{background:rgba(255,255,255,.16)}',
      '#vsSdCard .b.pri{background:#38e8ff;color:#04141a;border-color:transparent}',
      '#vsSdCard .b.warn{background:rgba(255,210,63,.16);color:#ffd23f;border-color:rgba(255,210,63,.4)}',
      '#vsSdToast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10090;padding:10px 16px;border-radius:999px;background:rgba(10,14,24,.95);color:#fff;font:700 13px system-ui,sans-serif;border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 30px rgba(0,0,0,.45)}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function toast(msg) {
    try { var old = document.getElementById('vsSdToast'); if (old) old.remove(); var t = document.createElement('div'); t.id = 'vsSdToast'; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { try { t.remove() } catch (e) { } }, 2200) } catch (e) { }
  }

  /* ---------- diagnostics report ---------- */
  function moduleFlags() {
    var out = {}
    out.motion = !!(window.__luciferMotion)
    out.linkExpiry = !!(window.__luciferLinkExpiry)
    out.expiryUi = !!(window.__luciferExpiryUI)
    out.homeDiscovery = !!(window.__luciferHomeDisc)
    out.playerInteractions = !!(window.__luciferPlayerInteractions)
    out.guideEnhancements = !!(window.__luciferGuideEnh)
    out.feedback = !!(window.__luciferFeedback)
    out.tvPolish = !!(window.__luciferTvPolish)
    out.updateExperience = !!(window.__luciferUpdateXP)
    out.chameleon = !!(window.__luciferChameleon)
    out.labs = !!(window.__luciferLabs)
    out.remote = !!(window.__luciferRemote)
    out.party = !!(window.__luciferParty)
    out.doctor = !!(window.__luciferTuner)
    return out
  }
  async function buildReport() {
    var meta = {}
    try { if (typeof api.diagnosticsMeta === 'function') meta = (await api.diagnosticsMeta()) || {} } catch (e) { }
    var upd = null
    try { if (typeof api.getUpdateState === 'function') upd = await api.getUpdateState() } catch (e) { }
    var appName = ''
    try { appName = (window.__v && window.__v.App && window.__v.App.name) || '' } catch (e) { }
    var ver = (window.__v && window.__v.version) || ''
    var platform = meta.platform || 'win32'
    var updBrief = null
    if (upd && typeof upd === 'object') updBrief = { downloading: !!upd.downloading, installerReady: !!upd.installerReady, installOnQuit: !!upd.installOnQuit, watching: !!upd.watching, current: String(upd.current || ''), readyVersion: upd.ready ? String(upd.ready.version || '') : '' }
    var report = {
      schema: 'lucifer.diagnostics.v1',
      generatedAt: new Date().toISOString(),
      app: { name: 'Lucifer AstraX', version: String(meta.version || ver || ''), platform: platform, arch: String(meta.arch || ''), electron: String(meta.electron || ''), node: String(meta.node || ''), tvMode: !api },
      boot: { screen: String(appName || ''), viewport: (window.innerWidth || 0) + 'x' + (window.innerHeight || 0), safeMode: safeActive || !!(meta.safeMode && meta.safeMode.active), failures: Number((meta.safeMode && meta.safeMode.failures) || safeInfo.failures) || 0, starts: Number((meta.safeMode && meta.safeMode.starts) || safeInfo.starts) || 0, lastCrash: (meta.safeMode && meta.safeMode.lastCrash) || safeInfo.lastCrash || null, lastHealthyAt: Number((meta.safeMode && meta.safeMode.lastHealthyAt) || safeInfo.lastHealthyAt) || 0 },
      modules: moduleFlags(),
      storageKeys: (function () { try { return Object.keys(localStorage).sort().slice(0, 80) } catch (e) { return [] } })(),
      errors: (window.__luciferErrors || []).slice(-30),
      update: updBrief,
      privacy: 'No tokens, stream URLs, cookies or storage values are included in this report.',
    }
    return report
  }
  async function reportText() {
    var r = await buildReport()
    reportCache = JSON.stringify(r, null, 2)
    S.reports++
    return reportCache
  }
  async function copyReport() {
    var text = await reportText()
    var ok = false
    try { if (typeof api.copyText === 'function') ok = await api.copyText(text) } catch (e) { }
    if (!ok) { try { await navigator.clipboard.writeText(text); ok = true } catch (e) { } }
    S.copies++
    toast(ok ? 'Diagnostics copied — no tokens/URLs included' : 'Could not copy diagnostics')
    return { ok: !!ok, length: text.length }
  }
  async function downloadReport() {
    var text = await reportText()
    try {
      var blob = new Blob([text], { type: 'application/json' })
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob)
      var d = new Date(); var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0')
      a.download = 'lucifer-diagnostics-' + stamp + '.json'
      document.body.appendChild(a); a.click(); setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove() } catch (e) { } }, 800)
      S.downloads++
      toast('Diagnostics JSON saved to Downloads')
      return { ok: true, length: text.length }
    } catch (e) { toast('Could not save diagnostics'); return { ok: false, error: String((e && e.message) || e) } }
  }

  /* ---------- Safe Mode banner ---------- */
  function showBanner() {
    if (!safeActive || banner) return
    css()
    document.documentElement.classList.add(START_CLASS)
    banner = document.createElement('div'); banner.id = 'vsSafeModeBanner'; banner.setAttribute('role', 'status')
    var t = document.createElement('span'); t.className = 't'; t.textContent = '⚠ SAFE MODE'; banner.appendChild(t)
    var msg = document.createElement('span'); msg.textContent = 'Visual extras off — 2 startup crashes detect hue. App normal chal raha hai.'; banner.appendChild(msg)
    var diag = document.createElement('span'); diag.className = 'vs-sd-mini'; diag.setAttribute('role', 'button'); diag.setAttribute('data-f', ''); diag.textContent = 'Diagnostics'; diag.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); openPanel() }); banner.appendChild(diag)
    var exit = document.createElement('span'); exit.className = 'vs-sd-mini pri'; exit.setAttribute('role', 'button'); exit.setAttribute('data-f', ''); exit.textContent = 'Exit Safe Mode & Reload'; exit.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); exitSafeMode() }); banner.appendChild(exit)
    document.body.appendChild(banner)
  }
  async function exitSafeMode() {
    try { if (typeof api.exitSafeMode === 'function') await api.exitSafeMode() } catch (e) { }
    safeActive = false
    try { document.documentElement.classList.remove(START_CLASS) } catch (e) { }
    if (banner) { try { banner.remove() } catch (e) { } banner = null }
    reportCache = ''
    try { location.reload() } catch (e) { }
    return { ok: true }
  }

  /* ---------- diagnostics panel ---------- */
  function closePanel() { if (panelBg) { try { panelBg.remove() } catch (e) { } } panelBg = null }
  async function openPanel() {
    css(); closePanel(); S.panelOpens++
    var text = await reportText()
    var report = {}; try { report = JSON.parse(text) } catch (e) { }
    panelBg = document.createElement('div'); panelBg.id = 'vsSdPanel'; panelBg.setAttribute('role', 'dialog'); panelBg.setAttribute('aria-modal', 'true')
    panelBg.style.cssText = 'position:fixed;inset:0;z-index:10080;background:rgba(4,6,12,.74);display:flex;align-items:center;justify-content:center;padding:24px'
    var card = document.createElement('div'); card.className = 'vs-sd-card'; card.style.cssText = 'width:min(760px,94vw);max-height:88vh;overflow:auto;border-radius:24px;padding:26px 28px 22px;background:linear-gradient(155deg,rgba(255,210,63,.07),rgba(168,85,247,.06)),var(--surface,#141824);color:var(--text,#fff);border:1px solid var(--hair,rgba(255,255,255,.12));box-shadow:0 30px 80px rgba(0,0,0,.55);font:500 13px/1.45 system-ui,"Segoe UI",Roboto,sans-serif'
    var k = document.createElement('div'); k.textContent = 'SAFE MODE + CRASH DIAGNOSTICS'; k.style.cssText = 'font-size:11px;font-weight:850;letter-spacing:.14em;color:#38e8ff'; card.appendChild(k)
    var h = document.createElement('h3'); h.textContent = 'Diagnostics & Safe Mode'; h.style.cssText = 'font-size:25px;font-weight:850;margin:6px 0 6px;color:var(--text,#fff)'; card.appendChild(h)
    var lead = document.createElement('div'); lead.textContent = 'Crash-safe startup report copy ya save karein. Report me tokens, stream URLs, cookies ya storage values nahi jaate.'; lead.style.cssText = 'font-size:13.5px;color:var(--muted,#9aa3b2);line-height:1.45;margin-bottom:14px'; card.appendChild(lead)
    var grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px'
    var cells = [
      ['Version', (report.app && report.app.version) || ''],
      ['Safe Mode', safeActive ? 'ACTIVE (this launch)' : 'Off'],
      ['Startup crash streak', String((report.boot && report.boot.failures) || 0) + ' / 2'],
      ['Captured errors', String((report.errors || []).length)],
    ]
    cells.forEach(function (c) {
      var d = document.createElement('div'); d.style.cssText = 'padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.07);font-size:12px;line-height:1.4;color:var(--text,#fff)'
      var b = document.createElement('b'); b.textContent = c[0]; b.style.cssText = 'display:block;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#9aa3b2);margin-bottom:2px'
      var v = document.createElement('span'); v.textContent = c[1]
      d.appendChild(b); d.appendChild(v); grid.appendChild(d)
    })
    card.appendChild(grid)
    var pre = document.createElement('pre'); pre.textContent = text.slice(0, 3200); pre.style.cssText = 'margin:10px 0 14px;padding:12px 14px;border-radius:12px;background:rgba(0,0,0,.32);color:#cfe3f5;font:11.5px/1.4 Consolas,"Roboto Mono",monospace;max-height:190px;overflow:auto;white-space:pre-wrap;word-break:break-word'; card.appendChild(pre)
    var acts = document.createElement('div'); acts.style.cssText = 'display:flex;gap:9px;flex-wrap:wrap;justify-content:flex-end'
    function btn(label, cls, fn) { var b = document.createElement('span'); b.className = 'vs-sd-b'; b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); b.setAttribute('data-f', ''); b.textContent = label; b.style.cssText = 'padding:10px 15px;border-radius:11px;background:rgba(255,255,255,.09);color:#fff;font-weight:750;font-size:13px;cursor:pointer;border:1px solid rgba(255,255,255,.12)' + (cls === 'pri' ? ';background:#38e8ff;color:#04141a;border-color:transparent' : (cls === 'warn' ? ';background:rgba(255,210,63,.16);color:#ffd23f;border-color:rgba(255,210,63,.4)' : '')); b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); fn() }); acts.appendChild(b); return b }
    btn('Copy report', 'pri', function () { copyReport() })
    btn('Save JSON', '', function () { downloadReport() })
    if (safeActive) btn('Exit Safe Mode & Reload', 'warn', function () { closePanel(); exitSafeMode() })
    btn('Close', '', closePanel)
    card.appendChild(acts)
    panelBg.appendChild(card); document.body.appendChild(panelBg)
    panelBg.addEventListener('click', function (ev) { if (ev.target === panelBg) closePanel() })
    return true
  }

  /* ---------- Settings row ---------- */
  function ensureSettingsRow() {
    try {
      var main = document.querySelector('.set-main'); if (!main) return
      var h1 = main.querySelector('h1'); if (!h1 || (h1.textContent || '').trim() !== 'Library') return
      if (main.querySelector('[data-vs-safediag-row]')) return
      var rows = main.querySelectorAll('.srow'); if (!rows.length) return
      var anchor = main.querySelector('[data-luc-ch-row]') || rows[0]
      var row = anchor.cloneNode(true)
      row.setAttribute('data-vs-safediag-row', '1'); row.setAttribute('data-f', ''); row.classList.remove('focus')
      var lb = row.querySelector('.lb'), ds = row.querySelector('.ds'), vv = row.querySelector('.v')
      if (lb) lb.textContent = 'Diagnostics & Safe Mode'
      if (ds) ds.textContent = 'Crash report copy/save (no tokens) · Safe Mode recovery'
      if (vv) { vv.textContent = safeActive ? 'Safe Mode' : 'Open'; vv.style.display = '' }
      row.addEventListener('click', function () { try { openPanel() } catch (e) { } })
      anchor.parentNode.insertBefore(row, anchor.nextSibling)
    } catch (e) { /* ignore */ }
  }

  /* ---------- boot ---------- */
  function boot() {
    css()
    if (safeActive) showBanner()
    // Delayed health signal only: startup crashes before 4.5s stay "pending"
    // and count toward Safe Mode on the next launch.
    setTimeout(function () {
      try { if (api.reportHealthy) { api.reportHealthy(); S.healthySent = true } } catch (e) { }
    }, 4500)
    setInterval(function () { try { ensureSettingsRow() } catch (e) { } }, 900)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()

  window.__luciferSafeDiag = {
    version: VERSION,
    safeMode: safeActive,
    bootInfo: safeInfo,
    state: function () { return { safeMode: safeActive, banner: !!banner, panel: !!panelBg, errors: (window.__luciferErrors || []).length, actions: S, healthySent: S.healthySent } },
    report: buildReport,
    reportText: reportText,
    copyReport: copyReport,
    downloadReport: downloadReport,
    openPanel: openPanel,
    closePanel: closePanel,
    exitSafeMode: exitSafeMode,
    _test: { sanitize: sanitize, captureError: captureError, moduleFlags: moduleFlags, ensureSettingsRow: ensureSettingsRow },
  }
})();
