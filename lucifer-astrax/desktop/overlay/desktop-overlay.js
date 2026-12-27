'use strict'
/* Desktop-only overlay for the patched 0.4.2 webOS frontend.
   Adds the visible Windows pointer, screen-aware wheel scrolling, View All rows,
   a preview favourite button, an Appearance editor, and the desktop player HUD
   (fullscreen, seek/LIVE, shortcuts, auto-hide). It never changes TV packages. */
;(function () {
  if (window.__vistaarDesktopOverlay) return
  window.__vistaarDesktopOverlay = true

  // The same overlay powers the LG webOS and Samsung Tizen TV packages. On a
  // TV there is no Electron preload (`window.vistaarDesktop`), so TV-safe
  // input (remote D-pad, Magic Remote pointer, on-screen keyboard) is enabled.
  const isTV = !window.vistaarDesktop
  if (isTV) {
    try { document.documentElement.classList.add('vs-tv') } catch { /* ignore */ }
    // webOS terminates idle Node helper services after a few seconds. Keep the
    // helper alive with a light luna heartbeat so its localhost media proxy
    // port stays valid, and reset the app's cached proxy URL if the port ever
    // changes (for example after a TV sleep/wake).
    let hbStarted = false
    const startHelperHeartbeat = () => {
      if (hbStarted || typeof window.PalmServiceBridge !== 'function') return
      hbStarted = true
      let busy = false
      let tick = 0
      let lastProxyKey = ''
      const touch = (checkProxy) => {
        if (busy) return
        busy = true
        let done = false
        const finish = () => { if (done) return; done = true; busy = false }
        try {
          const b = new window.PalmServiceBridge()
          const timer = setTimeout(finish, 2500)
          b.onservicecallback = (raw) => {
            clearTimeout(timer); finish()
            if (!checkProxy) return
            try {
              const r = JSON.parse(raw)
              const key = r && r.port && r.token ? r.port + ':' + r.token : ''
              if (!key) return
              if (lastProxyKey && key !== lastProxyKey && window.__v && typeof window.__v.resetProxy === 'function') {
                try { window.__v.resetProxy() } catch { /* ignore */ }
              }
              lastProxyKey = key
            } catch { /* ignore */ }
          }
          b.call('luna://com.luciferopensource.iptv.webos.service/' + (checkProxy ? 'proxyInfo' : 'ping'), '{}')
        } catch { finish() }
      }
      touch(false)
      setInterval(() => { tick++; touch(tick % 3 === 0) }, 1300)
    }
    startHelperHeartbeat()
    if (!hbStarted) {
      try { document.addEventListener('DOMContentLoaded', startHelperHeartbeat) } catch { /* ignore */ }
      setTimeout(startHelperHeartbeat, 400)
      setTimeout(startHelperHeartbeat, 1200)
    }
  }

  /* ------------------------------------------------------------------ *
   *  Desktop playback helper service (PalmServiceBridge compatible)
   *  The compiled player already routes header/CORS-sensitive HLS and DASH
   *  requests through Ao()/Mc() when a helper service is present. On desktop
   *  the main process runs the same /p/<token>/<headers>/<url> proxy locally.
   * ------------------------------------------------------------------ */
  function installDesktopHelperService() {
    let info = null
    try {
      info = window.vistaarDesktop && typeof window.vistaarDesktop.proxyInfo === 'function'
        ? window.vistaarDesktop.proxyInfo()
        : null
    } catch { info = null }
    if (!info || !info.port || !info.token) return
    if (window.PalmServiceBridge && window.PalmServiceBridge.__vsDesktop) return
    function DesktopServiceBridge() {
      this.onservicecallback = null
      this.call = (uri, params) => {
        const cb = this.onservicecallback
        const done = (value) => {
          try { if (typeof cb === 'function') cb(JSON.stringify(value)) } catch { /* ignore */ }
        }
        const u = String(uri || '')
        if (/proxyInfo$/.test(u)) {
          setTimeout(() => done({ returnValue: true, port: info.port, token: info.token }), 0)
          return
        }
        if (/fetchBytes$/.test(u)) {
          let payload = {}
          try { payload = JSON.parse(params || '{}') } catch { payload = {} }
          try {
            const api = window.vistaarDesktop
            if (!api || typeof api.fetchBytes !== 'function') throw new Error('fetchBytes unavailable')
            Promise.resolve(api.fetchBytes(payload.url, payload.headers)).then(
              (r) => done(r || { returnValue: false }),
              (e) => done({ returnValue: false, errorText: String((e && e.message) || e) })
            )
          } catch (e) {
            done({ returnValue: false, errorText: String((e && e.message) || e) })
          }
          return
        }
        setTimeout(() => done({ returnValue: false }), 0)
      }
    }
    DesktopServiceBridge.__vsDesktop = true
    try { window.PalmServiceBridge = DesktopServiceBridge } catch { /* ignore */ }
  }
  installDesktopHelperService()
  window.__vsOnMainSourceChanged = function () {
    try { updateSourceLabels() } catch { /* ignore */ }
  }

  const $ = (sel, root) => (root || document).querySelector(sel)
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel))
  const isPlayer = () => !!$('.screen.player')
  const isSettings = () => !!$('.set-main')
  const isBrowse = () => !!$('.body .col-cats')
  const isHome = () => !!$('.hscroll') && !!$('.homebg')

  /* ------------------------------------------------------------------ *
   *  Preferences and appearance
   * ------------------------------------------------------------------ */
  const PREFS_KEY = 'vistaar.desktop.appearance.v1'
  const DEFAULT_PREFS = { family: 'sf-pro', style: 'normal', size: 100, theme: 'dark', glass: true, glassIntensity: 60, glassLiquid: 60, glassBlur: 50, glassMigration: 1 }
  const GLASS_MAX_BLUR = 32
  const GLASS_LOW_BLUR = 20
  const glassBackdropSupported = (() => {
    try {
      return !!(CSS && CSS.supports && (CSS.supports('backdrop-filter', 'blur(2px)') || CSS.supports('-webkit-backdrop-filter', 'blur(2px)')))
    } catch {
      return false
    }
  })()
  const glassLowPower = (() => {
    try {
      const mem = Number(navigator.deviceMemory || 0)
      const cores = Number(navigator.hardwareConcurrency || 0)
      return (mem > 0 && mem <= 4) || (cores > 0 && cores <= 2)
    } catch {
      return false
    }
  })()
  let glassPerfLevel = 'normal'
  let glassProbed = false
  let glassProbeTimer = 0
  let glassLastFps = 0
  const FAMILIES = {
    'sf-pro': {
      label: 'SF Pro',
      probe: 'SF Pro',
      stack: '"SF Pro Display","SF Pro Text","SF Pro",-apple-system,"Segoe UI Variable","Segoe UI","Nirmala UI",system-ui,sans-serif',
      fallback: 'Segoe UI',
      desc: 'Clean modern sans-serif',
    },
    'sf-mono': {
      label: 'SF Mono',
      probe: 'SF Mono',
      stack: '"SF Mono",ui-monospace,"Cascadia Mono",Consolas,"Nirmala UI",monospace',
      fallback: 'Cascadia Mono / Consolas',
      desc: 'Monospaced typeface',
    },
    'sf-compact': {
      label: 'SF Compact',
      probe: 'SF Compact',
      stack: '"SF Compact Display","SF Compact Text","SF Compact",-apple-system,"Segoe UI Variable","Segoe UI","Nirmala UI",system-ui,sans-serif',
      fallback: 'Segoe UI',
      desc: 'Compact system-style sans-serif',
    },
    mono: {
      label: 'Mono',
      probe: 'Cascadia Mono',
      stack: '"Cascadia Mono",Consolas,ui-monospace,"Courier New","Nirmala UI",monospace',
      fallback: 'Cascadia Mono / Consolas',
      desc: 'Generic monospace',
    },
  }
  const STYLES = {
    normal: { label: 'Normal', desc: 'Regular 400 weight' },
    semibold: { label: 'SemiBold', desc: 'Weight 600' },
    bold: { label: 'Bold', desc: 'Weight 700' },
    italic: { label: 'Italic', desc: 'Normal weight, italic style' },
  }
  const SIZES = [85, 90, 95, 100, 105, 110, 115]
  const THEMES = {
    dark: { label: 'Dark Mode', desc: 'The original Lucifer AstraX dark appearance' },
    light: { label: 'Light Mode', desc: 'A complete light appearance' },
  }

  function readPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
      const out = Object.assign({}, DEFAULT_PREFS)
      if (FAMILIES[raw.family]) out.family = raw.family
      if (STYLES[raw.style]) out.style = raw.style
      if (SIZES.indexOf(Number(raw.size)) >= 0) out.size = Number(raw.size)
      if (THEMES[raw.theme]) out.theme = raw.theme
      if (typeof raw.glass === 'boolean') out.glass = raw.glass
      out.glassMigration = raw.glassMigration === 1 ? 1 : 0
      const intensity = Number(raw.glassIntensity)
      if (Number.isFinite(intensity) && intensity >= 0 && intensity <= 100) out.glassIntensity = Math.round(intensity)
      const liquid = Number(raw.glassLiquid)
      if (Number.isFinite(liquid) && liquid >= 0 && liquid <= 100) out.glassLiquid = Math.round(liquid)
      const blur = Number(raw.glassBlur)
      if (Number.isFinite(blur) && blur >= 0 && blur <= 100) out.glassBlur = Math.round(blur)
      return out
    } catch {
      return Object.assign({}, DEFAULT_PREFS)
    }
  }
  function savePrefs(next) {
    prefs = Object.assign({}, prefs, next)
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch { /* private profile */ }
    applyAppearance()
  }

  const fontProbeCache = Object.create(null)
  function fontAvailable(name) {
    if (fontProbeCache[name] !== undefined) return fontProbeCache[name]
    try {
      const c = document.createElement('canvas').getContext('2d')
      const text = 'mmmmmmmmmmlli'
      c.font = '72px monospace'
      const mono = c.measureText(text).width
      c.font = '72px sans-serif'
      const sans = c.measureText(text).width
      c.font = '72px "' + name + '", monospace'
      const a = c.measureText(text).width
      c.font = '72px "' + name + '", sans-serif'
      const b = c.measureText(text).width
      fontProbeCache[name] = a !== mono || b !== sans
    } catch {
      fontProbeCache[name] = false
    }
    return fontProbeCache[name]
  }
  function familyInfo(id) {
    const f = FAMILIES[id] || FAMILIES['sf-pro']
    if (f.probe === 'Cascadia Mono') return { installed: true, note: f.desc }
    const installed = fontAvailable(f.probe)
    return { installed, note: installed ? f.desc : 'Not installed - using ' + f.fallback }
  }

  function applyAppearance() {
    const html = document.documentElement
    const family = FAMILIES[prefs.family] || FAMILIES['sf-pro']
    html.style.setProperty('--vs-font-ui', family.stack)
    html.style.setProperty('--vs-font-scale', String(prefs.size / 100))
    html.setAttribute('data-vs-theme', prefs.theme)
    html.classList.remove('vs-style-normal', 'vs-style-semibold', 'vs-style-bold', 'vs-style-italic')
    html.classList.add('vs-style-' + prefs.style)
    applyGlass()
    if (prefs.glass) scheduleGlassProbe()
    setTimeout(syncViewportBackground, 0)
    document.dispatchEvent(new CustomEvent('vistaar:appearance'))
  }

  function applyGlass() {
    const html = document.documentElement
    const enabled = !!prefs.glass
    const supported = glassBackdropSupported && glassPerfLevel !== 'fallback'
    const cap = glassPerfLevel === 'lite' ? GLASS_LOW_BLUR : (glassLowPower ? GLASS_LOW_BLUR : GLASS_MAX_BLUR)
    const radius = enabled && supported ? Math.round(cap * (prefs.glassBlur / 100)) : 0
    const i = Math.max(0, Math.min(1, (Number(prefs.glassIntensity) || 0) / 100))
    const l = Math.max(0, Math.min(1, (Number(prefs.glassLiquid) || 0) / 100))
    const light = prefs.theme === 'light'
    const normalA = (light ? 0.05 : 0.04) + 0.20 * i
    const dialogA = normalA + 0.14 * i
    const playerA = 0.55 + 0.30 * i
    const borderA = 0.05 + 0.13 * i + 0.10 * l
    const highlightA = 0.05 + 0.14 * i + 0.20 * l
    const sheenA = (light ? 0.03 : 0.0) + (light ? 0.30 : 0.28) * l
    const saturate = (1 + 0.60 * l).toFixed(2)

    html.setAttribute('data-vs-glass', enabled ? 'on' : 'off')
    html.classList.toggle('vs-glass-on', enabled)
    html.classList.toggle('vs-glass-fallback', enabled && (!glassBackdropSupported || glassPerfLevel === 'fallback'))
    html.classList.toggle('vs-glass-lite', enabled && glassPerfLevel === 'lite')
    html.classList.toggle('vs-glass-blur', enabled && supported && radius > 0)
    html.style.setProperty('--vs-glass-blur', radius + 'px')
    html.style.setProperty('--vs-glass-intensity', String(i))
    html.style.setProperty('--vs-glass-liquid', String(l))
    html.style.setProperty('--vs-glass-sat', saturate)

    if (enabled && !supported) {
      html.style.setProperty('--vs-glass-bg', light ? 'rgba(255,255,255,.96)' : 'rgba(24,29,38,.96)')
      html.style.setProperty('--vs-glass-dialog-bg', light ? 'rgba(255,255,255,.98)' : 'rgba(24,29,38,.97)')
      html.style.setProperty('--vs-glass-player-bg', light ? 'rgba(255,255,255,.96)' : 'rgba(14,17,22,.96)')
      html.style.setProperty('--vs-glass-border', light ? 'rgba(12,18,28,.20)' : 'rgba(255,255,255,.24)')
      html.style.setProperty('--vs-glass-highlight', light ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.20)')
      html.style.setProperty('--vs-glass-sheen', light ? 'rgba(255,255,255,.60)' : 'rgba(255,255,255,.12)')
    } else {
      const bg = light ? `rgba(255,255,255,${normalA})` : `rgba(48,56,72,${normalA})`
      const dialog = light ? `rgba(255,255,255,${dialogA})` : `rgba(20,24,32,${dialogA})`
      const player = light ? `rgba(255,255,255,${playerA})` : `rgba(14,17,22,${playerA})`
      const border = light ? `rgba(12,18,28,${borderA})` : `rgba(255,255,255,${borderA})`
      const highlight = light ? `rgba(255,255,255,${0.10 + 0.28 * i})` : `rgba(255,255,255,${highlightA})`
      const sheen = light ? `rgba(255,255,255,${sheenA})` : `rgba(255,255,255,${sheenA})`
      html.style.setProperty('--vs-glass-bg', bg)
      html.style.setProperty('--vs-glass-dialog-bg', dialog)
      html.style.setProperty('--vs-glass-player-bg', player)
      html.style.setProperty('--vs-glass-border', border)
      html.style.setProperty('--vs-glass-highlight', highlight)
      html.style.setProperty('--vs-glass-sheen', sheen)
    }
  }

  function measureFps(frames) {
    return new Promise((resolve) => {
      let start = 0
      let last = 0
      let count = 0
      const step = (t) => {
        if (!start) start = t
        last = t
        count++
        if (count < frames) requestAnimationFrame(step)
        else resolve((count - 1) / Math.max(0.001, (last - start) / 1000))
      }
      requestAnimationFrame(step)
    })
  }

  function scheduleGlassProbe() {
    if (!prefs.glass || !glassBackdropSupported || glassProbed) return
    clearTimeout(glassProbeTimer)
    glassProbeTimer = setTimeout(async () => {
      glassProbeTimer = 0
      if (glassProbed || !prefs.glass || document.visibilityState !== 'visible' || isPlayer()) return
      glassProbed = true
      try {
        const fps = await measureFps(36)
        glassLastFps = Number(fps.toFixed(1))
        if (glassLastFps < 20) glassPerfLevel = 'fallback'
        else if (glassLastFps < 34) glassPerfLevel = 'lite'
        applyGlass()
        if (appearanceScreenEl && !(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('vs-range'))) refreshAppearanceRows()
      } catch { /* leave normal */ }
    }, 1200)
  }

  let prefs = readPrefs()
  // One-time migration: make the liquid-glass material visible for existing
  // profiles too, and guarantee a genuinely thick backdrop by default. The user
  // can still switch it off; the marker prevents re-enabling on later launches.
  if (prefs.glassMigration !== 1) {
    prefs.glass = true
    prefs.glassIntensity = Math.max(60, Number(prefs.glassIntensity) || 60)
    prefs.glassLiquid = Math.max(60, Number(prefs.glassLiquid) || 60)
    prefs.glassBlur = Math.max(50, Number(prefs.glassBlur) || 50)
    prefs.glassMigration = 1
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch { /* private profile */ }
  }

  /* ------------------------------------------------------------------ *
   *  Desktop-only styles
   * ------------------------------------------------------------------ */
  const appearanceCss = [
    ':root{--vs-font-scale:1;--vs-font-ui:"Segoe UI","Nirmala UI",system-ui,sans-serif}',
    'html body,html body *{font-family:var(--vs-font-ui)!important}',
    '.vs-brand-mark{background:#050812!important;border:0!important;border-radius:13px;padding:0!important;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;flex:none;box-shadow:0 4px 16px rgba(76,64,255,.38)}',
    '.vs-brand-mark svg,.vs-brand-mark img{display:block;width:100%;height:100%;object-fit:cover;border-radius:12px}',
    '.brand .ic.vs-brand-mark,.lbrand .ic.vs-brand-mark{width:48px!important;height:48px!important}',
    '.smark.vs-splash-mark{width:176px;height:176px;border-radius:38px;padding:0;background:#050812!important;border:0;box-shadow:0 0 52px rgba(84,104,255,.46),0 0 24px rgba(168,64,255,.30)}',
    '.vs-splash-sub{margin-top:4px;font-size:22px;line-height:1.2;font-weight:500;letter-spacing:.24em;color:var(--muted);text-align:center}',
    'html:not(.vs-brand-ready) .splash .smark,html:not(.vs-brand-ready) .splash .sname,html:not(.vs-brand-ready) .splash .vs-splash-sub{visibility:hidden!important}',
    '.vs-brand-sub{font-size:10px!important;letter-spacing:.12em;line-height:1.1;font-weight:600;color:var(--muted)!important;margin-left:10px;align-self:flex-end;padding-bottom:7px;white-space:nowrap}',
    'html[data-vs-theme="light"] .vs-brand-sub{color:#596373!important}',
    'html.vs-style-semibold body,html.vs-style-semibold body *:not(svg):not(path):not(img){font-weight:600!important}',
    'html.vs-style-bold body,html.vs-style-bold body *:not(svg):not(path):not(img){font-weight:700!important}',
    'html.vs-style-italic body,html.vs-style-italic body *:not(svg):not(path):not(img){font-style:italic!important;font-weight:400!important}',
    'html[data-vs-theme="light"]{--bg:#f2f4f8;--surface:#ffffff;--surface2:#e7ebf2;--text:#12161d;--text2:#2d3542;--muted:#596373;--dim:#6f7886;--ink:#ffffff;--ink2:#d6dbe5;--accent:#1f6fe5;--accent-dk:#0c4da8;--live:#d71f2a;--glass:rgba(255,255,255,.86);--hair:rgba(12,18,28,.12);--sel:rgba(12,18,28,.10);--fill:rgba(12,18,28,.07);--amber:#9a5f00}',
    'html[data-vs-theme="light"] .homebg:nth-of-type(2){background:linear-gradient(90deg,rgba(255,255,255,.97),rgba(255,255,255,.84),rgba(255,255,255,.34))!important}',
    'html[data-vs-theme="light"] .homebg:nth-of-type(3){background:linear-gradient(rgba(255,255,255,.72),rgba(255,255,255,0) 25%,rgba(255,255,255,0) 60%,#f2f4f8)!important}',
    'html[data-vs-theme="light"] .brand svg path:first-child,html[data-vs-theme="light"] .lbrand svg path:first-child{fill:#101318}',
    'html[data-vs-theme="light"] .panel{background:rgba(255,255,255,.96);border-color:rgba(12,18,28,.14)}',
    'html[data-vs-theme="light"] .card2{background:rgba(255,255,255,.93)}',
    'html[data-vs-theme="light"] .dlg{border-color:rgba(12,18,28,.14)}',
    'html[data-vs-theme="light"] .finner{background:#ffffff;border-color:rgba(12,18,28,.10)}',
    'html[data-vs-theme="light"] .field{border-color:rgba(12,18,28,.16)}',
    'html[data-vs-theme="light"] .key.sm{background:#e9edf4;color:#303847}',
    'html[data-vs-theme="light"] .otpb{border-color:rgba(12,18,28,.16)}',
    'html[data-vs-theme="light"] .otpb.f{border-color:rgba(12,18,28,.42)}',
    'html[data-vs-theme="light"] .qbox{border-color:rgba(31,111,229,.6)}',
    'html[data-vs-theme="light"] .bg-shade{background:linear-gradient(90deg,rgba(255,255,255,.58),rgba(255,255,255,.82),rgba(255,255,255,.94))}',
    'html[data-vs-theme="light"] .errcard{background:rgba(246,248,252,.96)}',
    'html[data-vs-theme="light"] .dlg-bg{background:rgba(16,22,32,.34)}',
    'html[data-vs-theme="light"] .dots i{background:rgba(12,18,28,.16)}',
    'html[data-vs-theme="light"] .sload{background:rgba(12,18,28,.14)}',
    'html[data-vs-theme="light"] .gnow{background:rgba(12,18,28,.72)}',
    'html[data-vs-theme="light"] .bar{background:rgba(12,18,28,.16)}',
    'html[data-vs-theme="light"] .row .bar,html[data-vs-theme="light"] .srow .bar,html[data-vs-theme="light"] .hero .ht .bar,html[data-vs-theme="light"] .aside .tm .bar{background:rgba(12,18,28,.16)}',
    'html[data-vs-theme="light"] .gblk.air{background:#e9edf4}',
    'html[data-vs-theme="light"] .rfield{border-color:rgba(31,111,229,.6)}',
    'html[data-vs-theme="light"] .bigbtn.off{background:rgba(12,18,28,.06)}',
    'html[data-vs-theme="light"] .srow.bad .lb,html[data-vs-theme="light"] .menu .mrow.bad:not(.focus){color:#b4232c}',
    '.focus.row .pr,.focus.row .num,.focus.sitem .chev,.focus.cat .n{color:var(--ink2)}',
    'html[data-vs-theme="light"] .card .foot .a1{color:#f7f8fa}',
    'html[data-vs-theme="light"] .card .foot .a2{color:#d6dbe4}',
    'html[data-vs-theme="light"] .art .br{color:#e8edf5}',
    'html[data-vs-theme="light"] .card.focus .foot .a1,html[data-vs-theme="light"] .card.focus .foot .a2{color:#fff}',
    'html[data-vs-theme="light"] .vs-va-screen .homebg{background:linear-gradient(120deg,rgba(255,255,255,.98),rgba(242,244,248,.96))!important}',
    'html[data-vs-theme="light"] .screen.player{--text:#ffffff;--text2:#e8edf5;--muted:#c4cbd7;--dim:#aab3c0;--ink:#0b0f15;--ink2:#ccd4e0;color:#ffffff}',
    'html[data-vs-theme="light"] .screen.player .hud .btn{background:rgba(255,255,255,.16);color:#fff}',
    'html[data-vs-theme="light"] .screen.player .hud .btn.focus{background:#fff;color:#101318}',
    '::-webkit-scrollbar{width:10px;height:10px}',
    '::-webkit-scrollbar-track{background:transparent}',
    '::-webkit-scrollbar-thumb{background:rgba(128,138,154,.38);border-radius:6px}',
    '::-webkit-scrollbar-thumb:hover{background:rgba(128,138,154,.6)}',
    'html,body,#app,.screen{cursor:default!important}',
    '[data-f],.btn,.pill,.cat,.row,.card,.srow,.sitem,.key,.tab,.chip{cursor:pointer!important}',
    '.set-main{overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(128,138,154,.45) transparent}',
    '.set-nav{max-height:820px;overflow-y:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(128,138,154,.45) transparent}',
    '.set-main .srow{scroll-margin:20px}',
    /* Home View All */
    '.sec{position:relative}',
    '.vs-viewall{position:absolute;right:96px;top:0;height:44px;padding:0 18px;border-radius:22px;display:flex;align-items:center;font-size:20px;font-weight:600;color:var(--muted);background:var(--fill);white-space:nowrap;z-index:3}',
    '.vs-viewall.focus{background:var(--text);color:var(--ink);transform:scale(1.03)}',
    /* View All screen */
    '.vs-va-back{position:absolute;left:96px;top:132px;height:48px;padding:0 20px 0 14px;border-radius:24px;display:flex;align-items:center;background:var(--surface);color:var(--text2);font-size:20px;font-weight:500;z-index:3}',
    '.vs-va-back.focus{background:var(--text);color:var(--ink)}',
    '.vs-va-head{position:absolute;left:96px;right:96px;top:196px;display:flex;align-items:flex-end;justify-content:space-between;gap:24px}',
    '.vs-va-head h1{font-size:52px;font-weight:600;letter-spacing:-.02em;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-va-meta{font-size:21px;color:var(--muted);margin-top:6px}',
    '.vs-va-count{font-size:21px;color:var(--muted);white-space:nowrap;padding-bottom:8px}',
    '.vs-va-grid{position:absolute;left:96px;right:96px;top:300px;bottom:40px;overflow-x:hidden;overflow-y:auto;display:flex;flex-wrap:wrap;align-content:flex-start;gap:32px;padding:8px 8px 96px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(128,138,154,.45) transparent}',
    '.vs-va-grid .card{flex:none;width:400px;height:225px;margin:0}',
    '.vs-va-grid .card .clogo .logo{width:132px;height:132px;background:transparent;border-radius:0}',
    '.vs-va-grid .card .clogo .logo img{max-width:132px;max-height:132px;object-fit:contain}',
    /* Free TV / HD preview favourite */
    '.aside .acts .btn.vs-favbtn{padding:0 24px}',
    /* Appearance */
    '.vs-appearance-screen .set-main{overflow-y:auto!important}',
    '.vs-appearance-screen .set-nav{max-height:none}',
    '.vs-opts{display:flex;flex-direction:column;gap:10px;margin-top:8px}',
    '.vs-opt{display:flex;align-items:center;min-height:72px;height:auto;padding:12px 20px;border-radius:14px;background:var(--surface2);gap:14px}',
    '.vs-opt.focus{background:var(--text);color:var(--ink)}',
    '.vs-opt .l{flex:1;min-width:0}',
    '.vs-opt .a1{font-size:22px;font-weight:600}',
    '.vs-opt .a2{font-size:17px;color:var(--muted);margin-top:2px}',
    '.vs-opt.focus .a2{color:var(--ink2)}',
    '.vs-opt .tick{color:var(--accent);display:flex;flex:none}',
    '.vs-opt.focus .tick{color:var(--ink)}',
    '.vs-dlg-hint{font-size:17px;color:var(--muted);margin-top:16px}',
    '.vs-dlg .dlg{width:760px;max-height:900px;display:flex;flex-direction:column}',
    '.vs-dlg .vs-opts{overflow-y:auto;max-height:620px;padding-right:4px}',
    /* Desktop pointer hover and rounded settings focus */
    '.srcdlg .bs{display:flex;gap:16px;margin-top:22px}',
    '.srcdlg .bs .btn{flex:1;height:64px}',
    '.srcdlg .langopt.focus{transform:none!important;border-radius:14px!important}',
    '.set-main .srow.focus,.set-main .srow.focus:hover{transform:none!important;border-radius:20px!important;overflow:hidden!important}',
    '.card,.srow,.sitem,.pill,.tab,.cat,.chip,.langopt,.btn,.row,.vs-viewall,.vs-va-back,.vs-opt,[data-f]{transition:transform .15s cubic-bezier(.2,.8,.2,1),box-shadow .15s ease,background-color .15s ease,border-color .15s ease;backface-visibility:hidden}',
    '[data-f]:hover:not(.focus):not(.card){transform:translateY(-2px);box-shadow:0 8px 20px rgba(0,0,0,.22)}',
    '.card:hover:not(.focus){transform:translateY(-5px) scale(1.018);box-shadow:0 20px 42px rgba(0,0,0,.38);z-index:3;will-change:transform}',
    '.srow:hover:not(.focus),.sitem:hover:not(.focus),.langopt:hover:not(.focus),.vs-opt:hover:not(.focus),.row:hover:not(.focus){transform:translateY(-2px);box-shadow:0 12px 28px rgba(0,0,0,.24)}',
    '.pill:hover:not(.focus),.tab:hover:not(.focus),.cat:hover:not(.focus),.chip:hover:not(.focus),.btn:hover:not(.focus),.vs-viewall:hover,.vs-va-back:hover{transform:translateY(-2px) scale(1.02)}',
    '.sitem:hover:not(.focus):not(.on),.pill:hover:not(.focus):not(.on),.tab:hover:not(.focus):not(.on),.cat:hover:not(.focus):not(.on),.chip:hover:not(.focus):not(.on){background:var(--fill)}',
    'html[data-vs-theme="light"] .card:hover:not(.focus){box-shadow:0 20px 42px rgba(12,18,28,.18)}',
    'html.vs-glass-on .set-main .srow:hover:not(.focus){background-color:var(--vs-glass-bg)!important;border-color:var(--vs-glass-border)!important;box-shadow:inset 0 1px 0 var(--vs-glass-highlight),0 14px 34px rgba(0,0,0,.26)!important}',
    /* Liquid Glass material */
    'html.vs-glass-on{--vs-glass-bg:rgba(48,56,72,.46);--vs-glass-dialog-bg:rgba(24,29,38,.78);--vs-glass-border:rgba(255,255,255,.24);--vs-glass-highlight:rgba(255,255,255,.20);--vs-glass-sheen:rgba(255,255,255,.12);--vs-glass-player-bg:rgba(14,17,22,.86);--vs-glass-player-border:rgba(255,255,255,.20)}',
    'html.vs-glass-on[data-vs-theme="light"]{--vs-glass-bg:rgba(255,255,255,.55);--vs-glass-dialog-bg:rgba(255,255,255,.82);--vs-glass-border:rgba(12,18,28,.20);--vs-glass-highlight:rgba(255,255,255,.95);--vs-glass-sheen:rgba(255,255,255,.6);--vs-glass-player-bg:rgba(255,255,255,.88);--vs-glass-player-border:rgba(12,18,28,.18)}',
    'html.vs-glass-fallback{--vs-glass-bg:rgba(24,29,38,.96);--vs-glass-dialog-bg:rgba(24,29,38,.97);--vs-glass-player-bg:rgba(14,17,22,.96)}',
    'html.vs-glass-fallback[data-vs-theme="light"]{--vs-glass-bg:rgba(255,255,255,.96);--vs-glass-dialog-bg:rgba(255,255,255,.98);--vs-glass-player-bg:rgba(255,255,255,.96)}',
    'html.vs-glass-on .screen:not(.player){background-image:radial-gradient(900px 620px at 86% 5%,rgba(90,169,255,.18),transparent 68%),radial-gradient(760px 580px at 8% 94%,rgba(124,92,255,.15),transparent 70%),radial-gradient(820px 360px at 50% -4%,rgba(82,160,225,.22),transparent 70%)!important}',
    'html.vs-glass-on[data-vs-theme="light"] .screen:not(.player){background-image:radial-gradient(900px 620px at 86% 5%,rgba(31,111,229,.10),transparent 68%),radial-gradient(760px 580px at 8% 94%,rgba(124,92,255,.09),transparent 70%),radial-gradient(820px 360px at 50% -4%,rgba(31,111,229,.12),transparent 70%)!important}',
    'html.vs-glass-on .nav,html.vs-glass-on .col-cats .srccat:not(.focus),html.vs-glass-on .col-cats .langcat:not(.focus),html.vs-glass-on .set-main .srow:not(.focus),html.vs-glass-on .vs-glass-card,html.vs-glass-on .vs-toast{background-color:var(--vs-glass-bg)!important;border-color:var(--vs-glass-border)!important;background-image:linear-gradient(135deg,var(--vs-glass-sheen),transparent 44%)!important;background-clip:padding-box!important;box-shadow:inset 0 1px 0 var(--vs-glass-highlight),0 14px 38px rgba(0,0,0,.20)!important}',
    'html.vs-glass-on .dlg{background-color:var(--vs-glass-dialog-bg)!important;border-color:var(--vs-glass-border)!important;background-image:linear-gradient(135deg,var(--vs-glass-sheen),transparent 44%)!important;background-clip:padding-box!important;box-shadow:inset 0 1px 0 var(--vs-glass-highlight),0 20px 50px rgba(0,0,0,.26)!important}',
    'html.vs-glass-on .dlg-bg{background:rgba(3,7,12,.34)!important}',
    'html.vs-glass-on[data-vs-theme="light"] .dlg-bg{background:rgba(214,224,236,.32)!important}',
    'html.vs-glass-on.vs-glass-blur .dlg-bg,html.vs-glass-on.vs-glass-blur .dlg{-webkit-backdrop-filter:blur(var(--vs-glass-blur)) saturate(var(--vs-glass-sat,1.08));backdrop-filter:blur(var(--vs-glass-blur)) saturate(var(--vs-glass-sat,1.08))}',
    'html.vs-glass-on.vs-glass-blur .nav,html.vs-glass-on.vs-glass-blur .col-cats .srccat:not(.focus),html.vs-glass-on.vs-glass-blur .col-cats .langcat:not(.focus),html.vs-glass-on.vs-glass-blur .set-main .srow:not(.focus),html.vs-glass-on.vs-glass-blur .vs-glass-card,html.vs-glass-on.vs-glass-blur .vs-toast,html.vs-glass-on.vs-glass-blur .vs-glass-preview .vs-glass-sample{-webkit-backdrop-filter:blur(var(--vs-glass-blur)) saturate(var(--vs-glass-sat,1.08));backdrop-filter:blur(var(--vs-glass-blur)) saturate(var(--vs-glass-sat,1.08))}',
    'html.vs-glass-on .nav,html.vs-glass-on .col-cats .srccat:not(.focus),html.vs-glass-on .col-cats .langcat:not(.focus),html.vs-glass-on .set-main .srow:not(.focus),html.vs-glass-on .dlg,html.vs-glass-on .vs-glass-card,html.vs-glass-on .vs-toast{transition:background-color .18s ease,border-color .18s ease,box-shadow .18s ease}',
    'html.vs-glass-on .nav{border:1px solid var(--vs-glass-border)!important}',
    'html.vs-glass-on .col-cats .srccat,html.vs-glass-on .col-cats .langcat{border-radius:20px!important;overflow:hidden}',
    'html.vs-glass-on .set-main .srow{border-radius:20px!important;overflow:hidden}',
    'html.vs-glass-on .dlg{border-radius:28px!important;overflow:hidden}',
    'html.vs-glass-on .vs-glass-card{border-radius:24px!important;overflow:hidden}',
    /* Live material preview: real CSS backdrop blur over colourful artwork */
    '.vs-glass-preview{position:relative;height:230px;margin-top:18px;border-radius:24px;overflow:hidden;background:linear-gradient(135deg,#08162b,#1c0c2a 55%,#071015);isolation:isolate}',
    '.vs-glass-preview .art-card{position:absolute;top:24px;height:182px;border-radius:18px;box-shadow:0 12px 30px rgba(0,0,0,.28)}',
    '.vs-glass-preview .art-a{left:24px;width:250px;background:linear-gradient(135deg,#c21a4e,#6a143d)}',
    '.vs-glass-preview .art-b{left:294px;width:250px;background:linear-gradient(135deg,#0b5b52,#123e2b)}',
    '.vs-glass-preview .art-c{left:564px;right:24px;background:linear-gradient(135deg,#b44a12,#4d0c17)}',
    '.vs-glass-preview .art-logo{position:absolute;left:44px;top:46px;width:142px;height:72px;border-radius:10px;background:rgba(255,255,255,.90)}',
    '.vs-glass-preview .art-line{position:absolute;left:44px;height:9px;border-radius:5px;background:rgba(255,255,255,.45)}',
    '.vs-glass-preview .vs-glass-sample{position:absolute;left:10%;right:10%;top:16%;bottom:16%;z-index:2;border-radius:28px;display:flex;flex-direction:column;justify-content:center;padding:20px 30px;overflow:hidden;background-color:var(--vs-glass-bg);border:1px solid var(--vs-glass-border);box-shadow:inset 0 1px 0 var(--vs-glass-highlight),0 18px 46px rgba(0,0,0,.30);transition:background-color .15s ease,border-color .15s ease}',
    '.vs-glass-preview .vs-glass-sample::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;border-radius:inherit;background:linear-gradient(135deg,var(--vs-glass-sheen),transparent 46%);pointer-events:none}',
    '.vs-glass-preview .vs-sample-title{position:relative;z-index:1;font-size:24px;font-weight:700;letter-spacing:.08em;color:#fff}',
    '.vs-glass-preview .vs-sample-meta{position:relative;z-index:1;font-size:15px;color:rgba(255,255,255,.78);margin-top:6px}',
    'html[data-vs-glass="off"] .vs-glass-preview .vs-glass-sample{background:rgba(24,29,38,.96);border-color:rgba(255,255,255,.20);-webkit-backdrop-filter:none;backdrop-filter:none}',
    'html[data-vs-glass="off"][data-vs-theme="light"] .vs-glass-preview .vs-glass-sample{background:rgba(255,255,255,.96);border-color:rgba(12,18,28,.20)}',
    '.vs-glass-control{margin-top:18px}',
    '.vs-glass-help{font-size:16px;line-height:1.35;color:var(--muted);margin-top:4px}',
    'html.vs-glass-on .vs-toast{border-radius:18px!important}',
    /* Liquid Glass appearance controls */
    '.vs-glass-section{margin-top:30px;max-width:1180px}',
    '.vs-glass-section h2{font-size:30px;font-weight:600;margin:0 0 6px}',
    '.vs-glass-section .vs-glass-intro{font-size:19px;line-height:1.35;color:var(--muted);margin:0 0 14px}',
    '.vs-glass-card{border:1px solid var(--hair);border-radius:20px;padding:24px 28px 22px;background:var(--surface)}',
    '.vs-glass-toggle{display:flex;align-items:center;gap:24px;min-height:64px}',
    '.vs-glass-toggle .l{flex:1;min-width:0}',
    '.vs-glass-toggle .a1{font-size:24px;font-weight:600}',
    '.vs-glass-toggle .a2{font-size:17px;color:var(--muted);margin-top:4px}',
    '.vs-glass-state{font-size:20px;color:var(--muted);margin-right:8px;white-space:nowrap}',
    '.vs-switch{position:relative;width:66px;height:38px;border-radius:19px;background:rgba(128,138,154,.34);border:1px solid var(--vs-glass-border);flex:none;transition:background-color .18s ease,border-color .18s ease,box-shadow .18s ease;cursor:pointer;outline:none}',
    '.vs-switch:after{content:"";position:absolute;left:4px;top:4px;width:28px;height:28px;border-radius:14px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.28);transition:transform .18s cubic-bezier(.2,.8,.2,1)}',
    '.vs-switch.on{background:var(--accent);border-color:var(--accent)}',
    '.vs-switch.on:after{transform:translateX(28px)}',
    '.vs-switch.focus{outline:3px solid var(--text);outline-offset:3px}',
    '.vs-glass-blur-head{display:flex;align-items:baseline;gap:16px;margin-top:22px}',
    '.vs-glass-blur-head .a1{font-size:21px;font-weight:600;flex:1}',
    '.vs-glass-blur-value{font-size:20px;color:var(--accent);font-weight:600;min-width:70px;text-align:right}',
    '.vs-range{display:block;width:100%;height:34px;margin:12px 0 0;accent-color:var(--accent);cursor:pointer;background:transparent}',
    '.vs-range:disabled{opacity:.32;cursor:not-allowed}',
    '.vs-glass-marks{display:flex;justify-content:space-between;font-size:16px;color:var(--dim);margin-top:-2px;padding:0 4px}',
    '.vs-glass-note{font-size:16px;line-height:1.35;color:var(--muted);margin-top:14px;border-top:1px solid var(--hair);padding-top:12px}',
    '.vs-glass-section.off .vs-glass-control,.vs-glass-section.off .vs-glass-note,.vs-glass-section.off .vs-glass-preview{opacity:.5}',
    'html.vs-glass-on .vs-glass-card{border-radius:20px}',
    /* Player glass panel: translucent only, never blur the video surface */
    'html.vs-glass-on .screen.player .hud .ctl{background:var(--vs-glass-player-bg)!important;border:1px solid var(--vs-glass-player-border)!important;border-radius:22px;padding:14px 18px;width:max-content;max-width:1600px;box-shadow:inset 0 1px 0 var(--vs-glass-highlight),0 14px 34px rgba(0,0,0,.22);transition:background-color .18s ease,border-color .18s ease}',
    'html.vs-glass-on[data-vs-theme="light"] .screen.player .hud .ctl .btn{background:rgba(12,18,28,.08)!important;color:#101318!important}',
    'html.vs-glass-on[data-vs-theme="light"] .screen.player .hud .ctl .btn.focus{background:#101318!important;color:#fff!important}',
    'html.vs-glass-on .screen.player .hud .ctl .btn{border:1px solid rgba(255,255,255,.08)}',
    'html.vs-glass-on[data-vs-theme="light"] .screen.player .hud .ctl .btn{border-color:rgba(12,18,28,.10)}',
    '@media (prefers-reduced-motion: reduce){html.vs-glass-on .nav,html.vs-glass-on .col-cats .srccat,html.vs-glass-on .col-cats .langcat,html.vs-glass-on .set-main .srow,html.vs-glass-on .dlg,html.vs-glass-on .vs-glass-card,html.vs-glass-on .vs-toast,html.vs-glass-on .screen.player .hud .ctl,.vs-switch,.vs-switch:after{transition:none!important}}',
    /* Player HUD */
    '.screen.player .hud{transition:opacity .3s ease}',
    '.screen.player .hud.vs-show{display:block!important;opacity:1!important;pointer-events:none!important}',
    '.screen.player .hud:not(.vs-show){display:block!important;opacity:0!important;pointer-events:none!important}',
    '.screen.player .hud.vs-show .btn,.screen.player .hud.vs-show .vs-seek,.screen.player .hud.vs-show .vs-keys{pointer-events:auto!important}',
    '.screen.player .hud .grad{pointer-events:none!important}',
    '.screen.player .hud .ptime{display:none!important}',
    '.screen.player .hud .pmeta .live{display:none!important}',
    '.screen.player .hud .btn.vs-hudbtn{background:var(--fill)}',
    '.screen.player .hud .close:hover,.screen.player .hud .close.focus{background:#f5f6f8!important;color:#0a0d12!important;box-shadow:none!important;transform:none!important}',
    '.screen.player .vs-seekwrap{display:flex;align-items:center;width:1500px;margin-top:14px;font:20px "Roboto Mono",Consolas,monospace;color:var(--text2);gap:14px}',
    '.screen.player .vs-seek{position:relative;flex:1;height:22px;display:flex;align-items:center;cursor:pointer}',
    '.screen.player .vs-seek .vs-track{position:relative;width:100%;height:6px;border-radius:3px;background:rgba(255,255,255,.24);overflow:hidden}',
    '.screen.player .vs-seek .vs-fill{display:block;height:100%;width:0%;background:var(--accent);border-radius:3px}',
    '.screen.player .vs-seek .vs-knob{position:absolute;left:0;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:7px;background:#fff;box-shadow:0 0 0 3px rgba(0,0,0,.25);pointer-events:none;opacity:0;transition:opacity .15s}',
    '.screen.player .vs-seek:hover .vs-knob,.screen.player .vs-seek.vs-drag .vs-knob{opacity:1}',
    '.screen.player .vs-live{display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:6px;background:var(--live);color:#fff;font-size:16px;font-weight:700;letter-spacing:.04em}',
    '.screen.player .vs-live-note{font-size:17px;color:var(--muted)}',
    '.screen.player .vs-audio{display:flex;align-items:center;gap:12px;margin-left:auto;flex:none;pointer-events:none;font-size:18px;line-height:1}',
    '.screen.player .hud.vs-show .vs-audio{pointer-events:auto!important}',
    '.screen.player .vs-mutebtn{width:44px;height:44px;border-radius:22px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.14);color:#fff;cursor:pointer;flex:none;transition:background-color .15s ease,transform .15s ease,border-color .15s ease,color .15s ease}',
    '.screen.player .vs-mutebtn:hover{background:rgba(255,255,255,.24);transform:translateY(-1px)}',
    '.screen.player .vs-mutebtn .ic{display:flex;pointer-events:none}',
    '.screen.player .vs-audio.muted .vs-mutebtn{background:rgba(255,107,107,.24);border-color:rgba(255,107,107,.5);color:#ffd7d7}',
    '.screen.player .vs-volbar{position:relative;width:176px;height:28px;display:flex;align-items:center;cursor:pointer;flex:none;touch-action:none}',
    '.screen.player .vs-voltrack{position:relative;width:100%;height:6px;border-radius:3px;background:rgba(255,255,255,.24);overflow:hidden}',
    '.screen.player .vs-volfill{display:block;height:100%;width:100%;background:var(--accent);border-radius:3px}',
    '.screen.player .vs-volknob{position:absolute;left:100%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:7px;background:#fff;box-shadow:0 0 0 3px rgba(0,0,0,.25);pointer-events:none;opacity:.9;transition:transform .15s ease}',
    '.screen.player .vs-volbar:hover .vs-volknob,.screen.player .vs-volbar.vs-drag .vs-volknob{transform:scale(1.15)}',
    '.screen.player .vs-audio.muted .vs-volfill{background:rgba(255,255,255,.42)}',
    '.screen.player .vs-volpct{width:56px;text-align:right;color:var(--text2);font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.screen.player .vs-audio.muted .vs-volpct{color:#ffb3b3}',
    'html[data-vs-theme="light"] .screen.player .vs-mutebtn{background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.22);color:#fff}',
    'html.vs-glass-on .screen.player .vs-mutebtn{box-shadow:inset 0 1px 0 var(--vs-glass-highlight)}',
    '.screen.player .vs-keys{position:absolute;right:96px;top:54px;width:520px;border-radius:22px;background:rgba(16,19,25,.96);border:1px solid rgba(255,255,255,.12);padding:28px 30px;z-index:5;color:#fff}',
    '.screen.player .vs-keys h3{font-size:26px;font-weight:600;margin:0 0 16px}',
    '.screen.player .vs-keys .krow{display:flex;align-items:center;justify-content:space-between;font-size:18px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.07)}',
    '.screen.player .vs-keys .krow:last-child{border-bottom:0}',
    '.screen.player .vs-keys kbd{font:15px "Roboto Mono",Consolas,monospace;background:rgba(255,255,255,.14);border-radius:6px;padding:3px 8px;margin-left:8px;color:#fff}',
    /* Toast */
    '.vs-toast{position:absolute;left:50%;bottom:120px;transform:translateX(-50%);z-index:70;background:rgba(18,22,29,.96);color:#fff;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:14px 24px;font-size:20px;font-weight:600;box-shadow:0 14px 40px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .18s}',
    '.vs-toast.on{opacity:1}',
    /* Free TV playlist: real editable field (click/caret, Ctrl+C/V) */
    '.qbox{transition:border-color .15s ease,box-shadow .15s ease}',
    '.qbox:hover{border-color:rgba(90,169,255,.95)}',
    '.qbox:focus-within{border-color:var(--accent);box-shadow:0 0 0 4px rgba(90,169,255,.22),0 12px 28px rgba(0,0,0,.22)}',
    '.vs-playlist-input{display:block;width:100%;height:76px;margin:0;padding:0;border:0;outline:0;background:transparent;color:var(--text);resize:none;overflow:hidden;font:26px/1.3 "Roboto Mono",Consolas,monospace;letter-spacing:0;word-break:break-all;white-space:pre-wrap;caret-color:var(--accent);cursor:text;box-sizing:border-box}',
    '.vs-playlist-input::selection{background:rgba(90,169,255,.38)}',
    '.vs-playlist-input::placeholder{color:var(--dim);opacity:1}',
    '.vs-field-hint{font-size:15px;line-height:1.3;color:var(--dim);margin-top:7px;letter-spacing:.01em}',
    /* StreamBox source manager + edit forms */
    '.vs-srcmgr{width:840px!important;max-height:960px!important;padding:34px 38px 28px!important;display:flex!important;flex-direction:column;overflow:hidden}',
    '.vs-srcmgr h3{font-size:32px!important}',
    '.vs-srcmgr .lead{font-size:19px!important;margin:6px 0 14px!important;line-height:1.3}',
    '.vs-src-list{display:flex;flex-direction:column;gap:8px;overflow-y:auto;min-height:0;max-height:620px;padding:4px 6px 6px 2px;scrollbar-width:thin;scrollbar-color:rgba(128,138,154,.45) transparent}',
    '.vs-srcrow{display:flex;align-items:center;gap:8px;min-height:68px;padding:6px 8px 6px 8px;border-radius:16px;background:var(--surface2);color:var(--text);flex:none;cursor:default;transform-origin:left center}',
    '.vs-src-main{display:flex;align-items:center;gap:10px;flex:1;min-width:0;min-height:54px;padding:6px 10px;border-radius:12px;cursor:pointer;outline:none;box-sizing:border-box}',
    '.vs-src-main:hover:not(.focus){background:rgba(128,138,154,.14)}',
    '.vs-srcrow:hover:not(.row-focus){box-shadow:0 10px 24px rgba(0,0,0,.22)}',
    '.vs-srcrow.focus,.vs-srcrow.row-focus{background:var(--text);color:var(--ink);transform:none;box-shadow:0 12px 30px rgba(0,0,0,.28)}',
    '.vs-srcrow .vs-src-box{width:26px;height:26px;border-radius:8px;border:2px solid var(--dim);display:flex;align-items:center;justify-content:center;margin-right:4px;flex:none;color:#fff}',
    '.vs-srcrow.on .vs-src-box{background:var(--accent);border-color:var(--accent);color:#fff}',
    '.vs-srcrow.focus .vs-src-box,.vs-srcrow.row-focus .vs-src-box{border-color:var(--ink)}',
    '.vs-srcrow.on.focus .vs-src-box,.vs-srcrow.on.row-focus .vs-src-box{background:var(--accent);border-color:var(--accent);color:#fff}',
    '.vs-srcrow .vs-src-info{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center}',
    '.vs-srcrow .vs-src-name{font-size:21px;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-srcrow .vs-src-sub{font-size:14px;line-height:1.25;color:var(--muted);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-srcrow.focus .vs-src-sub,.vs-srcrow.row-focus .vs-src-sub{color:var(--ink2)}',
    '.vs-src-act{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 12px;border-radius:12px;background:rgba(128,138,154,.18);color:var(--text);font-size:16px;font-weight:600;flex:none;cursor:pointer;white-space:nowrap}',
    '.vs-src-act .ic{display:inline-flex;align-items:center;justify-content:center}',
    '.vs-src-act:hover:not(.focus){background:rgba(128,138,154,.30)}',
    '.vs-src-act.focus{background:var(--accent);color:#fff}',
    '.vs-src-act.danger{color:#ff8f8f}',
    'html[data-vs-theme="light"] .vs-srcrow:not(.focus) .vs-src-act.danger{color:#b4232c}',
    '.vs-srcrow.focus .vs-src-act,.vs-srcrow.row-focus .vs-src-act{background:rgba(128,138,154,.28);color:var(--ink)}',
    '.vs-srcrow.focus .vs-src-act.danger,.vs-srcrow.row-focus .vs-src-act.danger{color:#b4232c}',
    'html[data-vs-theme="light"] .vs-srcrow.focus .vs-src-act.danger,html[data-vs-theme="light"] .vs-srcrow.row-focus .vs-src-act.danger{color:#ffb3b3}',
    '.vs-srcrow.focus .vs-src-act.focus,.vs-srcrow.row-focus .vs-src-act.focus{background:var(--accent);color:#fff}',
    '.vs-src-act.confirm{background:#c62828!important;color:#fff!important}',
    '.vs-src-empty{padding:20px;border:1px dashed var(--hair);border-radius:14px;color:var(--muted);font-size:18px;text-align:center}',
    '.vs-src-foot{display:flex;align-items:center;gap:12px;margin-top:18px;flex:none}',
    '.vs-src-foot .vs-src-spacer{flex:1}',
    '.vs-src-foot .btn{flex:none;height:58px;padding:0 26px;font-size:21px;border-radius:14px}',
    '.vs-src-foot .btn.vs-addbtn{background:var(--fill)}',
    '.vs-srcedit{width:760px!important;padding:36px 42px 32px!important}',
    '.vs-srcedit h3{font-size:32px;font-weight:600;margin:0}',
    '.vs-srcedit .lead{font-size:19px;line-height:1.35;color:var(--muted);margin:8px 0 18px}',
    '.vs-field{display:block;margin-bottom:16px}',
    '.vs-field .vs-flabel{display:block;font-size:16px;font-weight:600;color:var(--text2);letter-spacing:.03em;margin-bottom:7px;text-transform:uppercase}',
    '.vs-text-input{display:block;width:100%;height:62px;padding:0 20px;border-radius:14px;border:2px solid var(--hair);background:var(--surface2);color:var(--text);font-family:inherit;font-size:22px;font-weight:500;outline:0;box-sizing:border-box;transition:border-color .15s ease,box-shadow .15s ease,background-color .15s ease;cursor:text}',
    '.vs-text-input:hover{border-color:rgba(128,138,154,.6)}',
    '.vs-text-input:focus{border-color:var(--accent);box-shadow:0 0 0 4px rgba(90,169,255,.22);background:var(--surface)}',
    '.vs-text-input.mono{font-family:"Roboto Mono",Consolas,monospace;font-size:20px;letter-spacing:0}',
    '.vs-text-input::placeholder{color:var(--dim);opacity:1}',
    '.vs-srcedit .vs-msg{min-height:28px;font-size:17px;line-height:1.3;color:var(--amber);margin:2px 0 8px}',
    '.vs-srcedit .vs-msg.err{color:#ff7a7a}',
    'html[data-vs-theme="light"] .vs-srcedit .vs-msg.err{color:#b4232c}',
    '.vs-srcedit .vs-actions{display:flex;justify-content:flex-end;gap:14px;margin-top:6px}',
    '.vs-srcedit .vs-actions .btn{height:58px;padding:0 28px;font-size:21px;border-radius:14px}',
    /* TV remote / Magic Remote (only on webOS & Tizen builds) */
    'html.vs-tv .vs-fullbtn{display:none!important}',
    '.vs-range{outline:none}',
    'html.vs-tv .vs-range.focus{outline:3px solid var(--accent);outline-offset:5px;border-radius:8px;box-shadow:0 0 0 6px rgba(90,169,255,.16)}',
    'html.vs-tv .screen.player .vs-mutebtn,html.vs-tv .screen.player .vs-volbar{outline:none}',
    'html.vs-tv .screen.player .vs-mutebtn.focus,html.vs-tv .screen.player .vs-volbar.focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(124,92,255,.9)}',
    'html.vs-tv .vs-audio.focus .vs-volpct{color:#fff}',
    'html.vs-tv .vs-glass-card .vs-switch{outline:none}',
    'html.vs-tv .vs-glass-toggle.focus{outline:3px solid var(--accent);outline-offset:6px;border-radius:16px;box-shadow:0 0 0 8px rgba(90,169,255,.14)}',
    'html.vs-tv .vs-switch.focus{outline:3px solid var(--text);outline-offset:4px}',
    'html.vs-tv .vs-srcrow:focus,html.vs-tv .vs-opts:focus{outline:none}',
    'html.vs-tv .vs-va-back.focus,html.vs-tv .vs-viewall.focus{outline:none}',
    /* TV on-screen keyboard for StreamBox source editing */
    '.vs-srcedit.tv{width:980px!important;max-height:1020px!important;overflow-y:auto!important;padding:26px 40px 24px!important}',
    '.vs-srcedit.tv .lead{margin:6px 0 12px}',
    '.vs-srcedit.tv .vs-field{margin-bottom:10px}',
    '.vs-srcedit.tv .vs-msg{min-height:24px;margin:2px 0 4px}',
    '.vs-tvfield{display:flex;align-items:center;min-height:58px;padding:10px 18px;border-radius:14px;border:2px solid var(--hair);background:var(--surface2);color:var(--text);font-size:21px;font-weight:500;line-height:1.25;word-break:break-all;cursor:pointer;box-sizing:border-box}',
    '.vs-tvfield.mono{font-family:"Roboto Mono",Consolas,monospace;font-size:18px}',
    '.vs-tvfield:hover{border-color:rgba(128,138,154,.6)}',
    '.vs-tvfield.focus{outline:3px solid var(--text);outline-offset:3px}',
    '.vs-tvfield.active{border-color:var(--accent);box-shadow:0 0 0 4px rgba(90,169,255,.22);background:var(--surface)}',
    '.vs-tvfield .ph{color:var(--dim);font-weight:400}',
    '.vs-tvkb{margin:4px 0 6px;padding:12px;border-radius:18px;background:var(--surface2);border:1px solid var(--hair)}',
    '.vs-tvkb-row{display:flex;gap:8px;justify-content:center;margin-bottom:8px}',
    '.vs-tvkb-row:last-child{margin-bottom:0}',
    '.vs-tvkb-key{min-width:48px;height:50px;padding:0 12px;border-radius:12px;background:var(--surface);color:var(--text);display:flex;align-items:center;justify-content:center;font-size:19px;font-weight:650;flex:none;cursor:pointer}',
    '.vs-tvkb-key.wide{min-width:132px}',
    '.vs-tvkb-key:hover:not(.focus){background:var(--fill);transform:translateY(-2px)}',
    '.vs-tvkb-key.focus{background:var(--text);color:var(--ink);transform:none;box-shadow:0 8px 20px rgba(0,0,0,.3)}',
  ].join('\n')

  const style = document.createElement('style')
  style.textContent = appearanceCss
  document.head.appendChild(style)
  applyAppearance()

  /* ------------------------------------------------------------------ *
   *  Source proxy + letterbox fit
   * ------------------------------------------------------------------ */
  const realFetch = window.fetch.bind(window)
  const headerMap = (init) => {
    const out = {}
    if (!init || !init.headers) return out
    if (typeof Headers !== 'undefined' && init.headers instanceof Headers) init.headers.forEach((v, k) => { out[k] = v })
    else if (Array.isArray(init.headers)) init.headers.forEach(([k, v]) => { out[k] = v })
    else Object.keys(init.headers).forEach((k) => { out[k] = init.headers[k] })
    return out
  }
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || ''
    const headers = headerMap(init)
    const srcRequest = /^anitv$/i.test(headers['User-Agent'] || headers['user-agent'] || '') || !!(headers['X-AniTV-App-Key'] || headers['x-anitv-app-key'])
    if (srcRequest && window.vistaarDesktop && window.vistaarDesktop.proxyFetch) {
      const r = await window.vistaarDesktop.proxyFetch(url, headers)
      if (!r || !r.ok) throw new Error((r && r.error) || 'source request failed')
      return new Response(r.text, { status: r.status || 200, headers: { 'Content-Type': r.contentType || 'text/plain; charset=utf-8' } })
    }
    return realFetch(input, init)
  }

  function fit() {
    const app = document.getElementById('app')
    if (!app) return
    const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
    const x = Math.max(0, Math.round((window.innerWidth - 1920 * k) / 2))
    const y = Math.max(0, Math.round((window.innerHeight - 1080 * k) / 2))
    app.style.transformOrigin = '0 0'
    app.style.transform = k === 1 ? '' : `translate(${x}px,${y}px) scale(${k})`
    syncViewportBackground()
  }
  function syncViewportBackground() {
    try {
      if (!document.getElementById('vs-viewport-bg-style')) {
        const st = document.createElement('style')
        st.id = 'vs-viewport-bg-style'
        st.textContent = 'html,body{background:var(--vs-viewport-bg,var(--bg))!important}'
        ;(document.head || document.documentElement).appendChild(st)
      }
      const app = document.getElementById('app')
      let bg = ''
      if (app) {
        const player = app.querySelector('.screen.player')
        if (player && getComputedStyle(player).display !== 'none') bg = '#000000'
        else {
          const screens = app.querySelectorAll('.screen')
          for (let i = screens.length - 1; i >= 0; i--) {
            const cs = getComputedStyle(screens[i])
            if (cs.display === 'none' || cs.visibility === 'hidden') continue
            const c = cs.backgroundColor
            if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') { bg = c; break }
          }
        }
      }
      if (!bg) {
        const bodyBg = getComputedStyle(document.body).backgroundColor
        bg = bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' ? bodyBg : (prefs && prefs.theme === 'light' ? '#f2f4f8' : '#07080a')
      }
      document.documentElement.style.setProperty('--vs-viewport-bg', bg)
    } catch (e) { /* ignore */ }
  }
  window.addEventListener('resize', fit)
  window.addEventListener('DOMContentLoaded', fit)
  fit(); setTimeout(fit, 0); setTimeout(fit, 500)
  setTimeout(syncViewportBackground, 0)
  setInterval(syncViewportBackground, 700)

  /* ------------------------------------------------------------------ *
   *  Pointer focus: hover must not act like a joystick
   * ------------------------------------------------------------------ */
  let allowHover = false
  const focusForPointer = (el) => {
    if (!el) return
    allowHover = true
    try { el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true })) } finally { allowHover = false }
  }
  document.addEventListener('mouseover', (event) => {
    if (!allowHover) event.stopImmediatePropagation()
  }, true)
  document.addEventListener('mousedown', (event) => {
    const el = event.target && event.target.closest ? event.target.closest('[data-f]') : null
    if (el) focusForPointer(el)
  }, true)
  document.addEventListener('dblclick', (event) => {
    if (!isPlayer()) return
    if (event.target && event.target.closest && event.target.closest('[data-f],.vs-seek,.vs-keys,.vs-audio')) return
    toggleFullscreen()
  }, true)

  /* ------------------------------------------------------------------ *
   *  Text fields: native editing (typing, caret, selection, Ctrl+C/V)
   * ------------------------------------------------------------------ */
  function isEditableTarget(node) {
    return !!(node && node.closest && node.closest('input,textarea,select,[contenteditable="true"]'))
  }
  function ensurePlaylistField() {
    const input = $('.vs-playlist-input')
    if (!input || input.__vsBound) return
    input.__vsBound = true
    const screen = input.closest('.screen')
    input.__vsEnter = () => {
      const go = screen && screen.querySelector('.bigbtn.go')
      if (go) go.click()
    }
    input.__vsEscape = () => {
      input.blur()
      const firstKey = screen && screen.querySelector('.kb .key')
      if (firstKey) focusForPointer(firstKey)
    }
    const box = input.closest('.qbox')
    if (box) {
      box.addEventListener('mousedown', (event) => {
        if (event.target === box) { event.preventDefault(); input.focus() }
      })
    }
    // TV remote users edit through the built-in on-screen keyboard (or a
    // connected keyboard); never steal D-pad focus into the textarea.
    if (isTV) return
    // On desktop the playlist field opens ready for typing and Ctrl+C / Ctrl+V.
    // Only take focus when the TV focus is still on its default first key.
    setTimeout(() => {
      if (input.__vsAutoDone || !document.body.contains(input)) return
      const active = document.activeElement
      if (active && active !== document.body && active !== input) { input.__vsAutoDone = true; return }
      if (isEditableTarget(active)) { input.__vsAutoDone = true; return }
      let ki = null
      try { ki = window.__v && window.__v.focused ? window.__v.focused() : null } catch { /* ignore */ }
      const firstKey = screen && screen.querySelector('.kb .key')
      if (ki && ki !== firstKey) return
      if (document.querySelector('.dlg-bg')) return
      input.__vsAutoDone = true
      try { if (window.__v && window.__v.focus) window.__v.focus(null) } catch { /* ignore */ }
      // Select the current link so typing or Ctrl+V replaces it immediately;
      // clicking inside the field then places the caret for edits.
      try { input.focus({ preventScroll: true }); input.select() } catch { try { input.focus(); input.select() } catch { /* ignore */ } }
    }, 80)
  }
  let swallowEnterKeyupUntil = 0
  const isBackEvent = (event) => event.key === 'Escape' || event.keyCode === 27 || event.keyCode === 461 || event.keyCode === 10009 || event.key === 'GoBack' || event.key === 'BrowserBack'
  window.addEventListener('keydown', (event) => {
    // The TV update popup owns the remote while it is open.
    if (document.getElementById('lucifer-tv-update')) return
    if (isTV) {
      // TV on-screen keyboard dialog also accepts a connected USB/Bluetooth keyboard.
      if (srcEditUi && srcEditUi.tv) {
        const tk = srcEditUi.tv
        if (!event.ctrlKey && !event.metaKey && !event.altKey) {
          const key = event.key || ''
          const code = event.keyCode || 0
          if (key === 'Backspace' || code === 8 || key === 'Delete' || code === 46) {
            event.preventDefault(); event.stopImmediatePropagation(); tk.backspace(); return
          }
          if (key && key.length === 1) {
            event.preventDefault(); event.stopImmediatePropagation(); tk.appendChar(key); return
          }
        }
      }
      // D-pad Left/Right adjust the focused appearance slider; Up/Down keep
      // normal spatial navigation so every control stays reachable.
      const slider = document.querySelector('.vs-appearance-screen .vs-range.focus')
      if (slider && !slider.disabled && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const k = event.key || ''
        const code = event.keyCode || 0
        const step = event.shiftKey ? 10 : 5
        let next = null
        if (k === 'ArrowLeft' || code === 37) next = Number(slider.value) - step
        else if (k === 'ArrowRight' || code === 39) next = Number(slider.value) + step
        else if (k === 'Home') next = 0
        else if (k === 'End') next = Number(slider.max)
        if (next !== null) {
          event.preventDefault(); event.stopImmediatePropagation()
          slider.value = String(Math.max(Number(slider.min), Math.min(Number(slider.max), next)))
          slider.dispatchEvent(new Event('input', { bubbles: true }))
          return
        }
      }
    }
    const t = event.target
    if (isEditableTarget(t)) {
      if (isBackEvent(event)) {
        event.preventDefault(); event.stopImmediatePropagation()
        if (typeof t.__vsEscape === 'function') t.__vsEscape()
        else if (t.blur) t.blur()
        return
      }
      if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.isComposing) {
        if (typeof t.__vsEnter === 'function') {
          event.preventDefault(); event.stopImmediatePropagation()
          // Saving from an input moves focus to a button; the matching keyup
          // must not reach the TV app, or it would "click" that button again.
          swallowEnterKeyupUntil = Date.now() + 700
          t.__vsEnter()
        }
        return
      }
      // Keep the browser's native editing (letters, digits, Backspace, Delete,
      // arrows, Home/End, Ctrl+A/C/V/X/Z) out of the TV remote-control handler.
      event.stopPropagation()
      return
    }
    // Playlist screen fallback: after clicking an on-screen key the text caret
    // is no longer focused. Ctrl+A/C/V/X then still act on the playlist field
    // (through Electron's editing commands) instead of typing "a/c/v/x".
    const plInput = $('.vs-playlist-input')
    if (plInput && !srcEditUi && !srcUi && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      const hot = String(event.key || '').toLowerCase()
      if (hot === 'a' || hot === 'c' || hot === 'v' || hot === 'x') {
        event.preventDefault(); event.stopImmediatePropagation()
        try { if (window.__v && window.__v.focus) window.__v.focus(null) } catch { /* ignore */ }
        try { plInput.focus({ preventScroll: true }) } catch { try { plInput.focus() } catch { /* ignore */ } }
        if (hot === 'a') {
          plInput.select()
        } else {
          if (hot !== 'v' && plInput.selectionStart === plInput.selectionEnd) plInput.select()
          const api = window.vistaarDesktop
          try {
            if (hot === 'v' && api && api.paste) api.paste()
            else if (hot === 'c' && api && api.copy) api.copy()
            else if (hot === 'x' && api && api.cut) api.cut()
          } catch { /* native fallback handles focused editing */ }
        }
        return
      }
    }
    if (event.key === 'Escape' || event.keyCode === 27 || event.keyCode === 461 || event.keyCode === 10009) {
      if (srcEditUi) { event.preventDefault(); event.stopImmediatePropagation(); closeSourceEdit(true); return }
      if (srcUi) { event.preventDefault(); event.stopImmediatePropagation(); closeSourceManager(); return }
    }
  }, true)
  window.addEventListener('keyup', (event) => {
    const enter = event.key === 'Enter' || event.keyCode === 13
    if (enter && Date.now() < swallowEnterKeyupUntil) {
      swallowEnterKeyupUntil = 0
      event.stopImmediatePropagation()
      return
    }
    if (isEditableTarget(event.target)) event.stopPropagation()
  }, true)
  window.addEventListener('keypress', (event) => {
    if (isEditableTarget(event.target)) { event.stopPropagation(); return }
    if ((event.key === 'Enter' || event.keyCode === 13) && Date.now() < swallowEnterKeyupUntil) event.stopImmediatePropagation()
  }, true)

  /* ------------------------------------------------------------------ *
   *  Keyboard mapping + helpers
   * ------------------------------------------------------------------ */
  const KEY = { left: 37, up: 38, right: 39, down: 40, ok: 13, back: 27 }
  function pressKey(keyCode) {
    const down = new KeyboardEvent('keydown', { bubbles: true, cancelable: true })
    Object.defineProperty(down, 'keyCode', { value: keyCode })
    Object.defineProperty(down, 'which', { value: keyCode })
    document.dispatchEvent(down)
    const up = new KeyboardEvent('keyup', { bubbles: true, cancelable: true })
    Object.defineProperty(up, 'keyCode', { value: keyCode })
    Object.defineProperty(up, 'which', { value: keyCode })
    document.dispatchEvent(up)
  }
  function stop(event) {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00'
    sec = Math.floor(sec)
    const h = Math.floor(sec / 3600)
    const m = Math.floor((sec % 3600) / 60)
    const s = sec % 60
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') : m + ':' + String(s).padStart(2, '0')
  }
  function toast(message) {
    const host = $('.screen') || document.getElementById('app')
    if (!host) return
    let node = host.querySelector('.vs-toast')
    if (!node) {
      node = document.createElement('div')
      node.className = 'vs-toast'
      host.appendChild(node)
    }
    node.textContent = message
    node.classList.add('on')
    clearTimeout(node.__vsTimer)
    node.__vsTimer = setTimeout(() => node.classList.remove('on'), 2400)
  }

  function svgIcon(path, size) {
    return '<span class="ic" style="width:' + size + 'px;height:' + size + 'px"><svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="currentColor"><path d="' + path + '"></path></svg></span>'
  }
  const ICON = {
    play: 'M8 5v14l11-7z',    star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
    starO: 'M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z',
    full: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
    exitFull: 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z',
    mute: 'M16.5 12A4.5 4.5 0 0 0 14 7.97v8.05A4.47 4.47 0 0 0 16.5 12zM19 12a7 7 0 0 1-3 5.74v2.1A9 9 0 0 0 21 12a9 9 0 0 0-5-8.03v2.1A7 7 0 0 1 19 12zM3 9v6h4l5 5V4L7 9H3z',
    volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05A4.47 4.47 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z',
    volumeOff: 'M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z',
    volumeLow: 'M5 9v6h4l5 5V4L9 9H5zm11.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02z',
    help: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26A1.96 1.96 0 0 0 14 9a2 2 0 0 0-4 0H8a4 4 0 1 1 8 0c0 .88-.36 1.68-.93 2.25z',
    back: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
    right: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
    palette: 'M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.46-.17-.88-.47-1.2-.3-.3-.53-.73-.53-1.2 0-1.1.9-2 2-2h2.5A4 4 0 0 0 22 11.5C22 6.25 17.5 2 12 2zm-5.5 10A1.5 1.5 0 1 1 8 10.5 1.5 1.5 0 0 1 6.5 12zm3-4A1.5 1.5 0 1 1 11 6.5 1.5 1.5 0 0 1 9.5 8zm5 0A1.5 1.5 0 1 1 16 6.5 1.5 1.5 0 0 1 14.5 8zm3 4A1.5 1.5 0 1 1 19 10.5 1.5 1.5 0 0 1 17.5 12z',
  }

  /* ------------------------------------------------------------------ *
   *  LUCIFER branding (desktop-only)
   * ------------------------------------------------------------------ */
  const ASTRAX_MARK_DATA = 'data:image/png;base64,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'
  const LUCIFER_MARK = '<img src="' + ASTRAX_MARK_DATA + '" alt="Lucifer AstraX" draggable="false">'
  const BRAND_NAME = 'LUCIFER ASTRAX'
  const BRAND_SUB = 'OPEN SOURCE IPTV'

  function installBrandMark(el) {
    if (!el) return
    el.classList.add('vs-brand-mark')
    if (el.dataset.vsBrand !== 'lucifer') {
      el.innerHTML = LUCIFER_MARK
      el.dataset.vsBrand = 'lucifer'
    }
  }

  function rebrandNode(node) {
    if (!node) return
    installBrandMark(node.querySelector('.ic'))
    if (!node.querySelector('.vs-brand-sub')) {
      const sub = document.createElement('span')
      sub.className = 'vs-brand-sub'
      sub.textContent = BRAND_SUB
      node.appendChild(sub)
    }
  }

  let lastBrandCheck = 0
  function rebrand() {
    if (!document.body) return
    const now = Date.now()
    if (now - lastBrandCheck < 400) return
    lastBrandCheck = now
    if (document.title !== 'LUCIFER ASTRAX') document.title = 'LUCIFER ASTRAX'
    $$('.brand,.lbrand').forEach(rebrandNode)
    const smark = $('.smark')
    if (smark) {
      installBrandMark(smark)
      smark.classList.add('vs-splash-mark')
    }
    const sname = $('.sname')
    if (sname && sname.textContent.trim() !== BRAND_NAME) sname.textContent = BRAND_NAME
  }

  /* Brand the first splash before it can paint: swap the mark and title to
     the Lucifer AstraX emblem/name as soon as the splash exists. */
  function brandSplashNow() {
    if (splashBranded || !document.body) return
    const smark = document.querySelector('.smark')
    const sname = document.querySelector('.sname')
    if (!smark || !sname) return
    splashBranded = true
    try { if (splashObserver) splashObserver.disconnect() } catch { /* ignore */ }
    installBrandMark(smark)
    smark.classList.add('vs-splash-mark')
    if (sname.textContent !== BRAND_NAME) sname.textContent = BRAND_NAME
    let sub = sname.parentElement && sname.parentElement.querySelector('.vs-splash-sub')
    if (!sub) {
      sub = document.createElement('div')
      sub.className = 'vs-splash-sub'
      sub.textContent = BRAND_SUB
      sname.insertAdjacentElement('afterend', sub)
    } else if (sub.textContent !== BRAND_SUB) {
      sub.textContent = BRAND_SUB
    }
    document.documentElement.classList.add('vs-brand-ready')
  }
  let splashBranded = false
  let splashObserver = null
  try {
    splashObserver = new MutationObserver(brandSplashNow)
    splashObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    })
  } catch { /* observer unsupported */ }
  document.addEventListener('DOMContentLoaded', brandSplashNow)
  brandSplashNow()

  /* ------------------------------------------------------------------ *
   *  Screen-aware wheel routing
   * ------------------------------------------------------------------ */
  function scrollableAncestor(node) {
    for (let n = node; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n)
      if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 2) return n
    }
    return null
  }
  function isTyping(node) {
    return !!(node && node.closest && node.closest('input,textarea,select,[contenteditable="true"]'))
  }
  let vAcc = 0, hAcc = 0, lastWheel = 0
  document.addEventListener('wheel', (event) => {
    if (event.ctrlKey || isTyping(event.target)) return
    const target = event.target
    if (!target || !target.closest) return
    if (isPlayer()) { showPlayerHud(); return }
    const native = scrollableAncestor(target)
    if (native) return

    const dx = event.deltaX * (event.deltaMode === 1 ? 16 : 1)
    const dy = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
    const strip = target.closest('.strip')
    const horizontal = strip && (event.shiftKey || Math.abs(dx) > Math.abs(dy))
    const now = Date.now()
    if (now - lastWheel > 220) { vAcc = 0; hAcc = 0 }
    lastWheel = now

    if (horizontal) {
      hAcc += dx || dy
      event.preventDefault()
      if (Math.abs(hAcc) < 34) return
      const dir = hAcc > 0 ? KEY.right : KEY.left
      hAcc = 0
      if (!strip.querySelector('.card.focus')) {
        const card = target.closest('.card') || strip.querySelector('.card')
        if (card) focusForPointer(card)
      }
      pressKey(dir)
      return
    }

    if (target.closest('.strip') && Math.abs(dy) >= Math.abs(dx)) {
      // Vertical wheel over a horizontal row keeps scrolling Home sections.
      if (!isHome()) return
    }

    const inList = target.closest('.list,.cats,.fbox,.grid,.ggrid,.hscroll,.homebg,.hero,.sec')
    const inDialog = target.closest('.dlg-bg')
    if (!inList && !inDialog) return
    vAcc += dy
    event.preventDefault()
    if (Math.abs(vAcc) < 34) return
    const dir = vAcc > 0 ? KEY.down : KEY.up
    vAcc = 0
    const scope = target.closest('.cats,.list,.fbox,.grid,.ggrid,.vs-opts')
    const focused = document.querySelector('.focus')
    if (scope && (!focused || !scope.contains(focused))) {
      const first = target.closest('[data-f]') || scope.querySelector('[data-f]')
      if (first) focusForPointer(first)
    } else if (!focused || (!inList && inDialog)) {
      const first = target.closest('[data-f]') || (inDialog ? inDialog.querySelector('[data-f]') : null)
      if (first) focusForPointer(first)
    }
    pressKey(dir)
  }, { passive: false, capture: true })

  /* ------------------------------------------------------------------ *
   *  Settings source row (existing desktop feature) + Appearance entry
   * ------------------------------------------------------------------ */
  const settingsScroll = Object.create(null)
  document.addEventListener('scroll', (event) => {
    const t = event.target
    if (!t || !t.classList || !t.classList.contains('set-main')) return
    const key = (t.querySelector('h1') || {}).textContent || ''
    if (key) settingsScroll[key] = t.scrollTop
  }, true)

  // Cloned settings rows may come from an anchor without a value cell (for
  // example "Refresh channels"); create one so summary/version values show.
  function ensureRowValue(row, mono) {
    let value = row.querySelector('.v')
    if (!value) {
      value = document.createElement('div')
      value.className = 'v s' + (mono ? ' mono' : '')
      const chev = row.querySelector('.chev')
      if (chev && chev.parentNode === row) row.insertBefore(value, chev)
      else row.appendChild(value)
    }
    return value
  }

  function ensureSourceRow() {
    const main = $('.set-main')
    if (!main) return
    if ($('.screen.vs-appearance-screen')) return
    // Only the Library tab owns this row. Without this guard the row leaked
    // into Startup (pushing its rows down), Account and About.
    if (((main.querySelector('h1') || {}).textContent || '').trim() !== 'Library') return
    const api = window.__vistaarSourceApi
    if (!api) return
    let row = main.querySelector('[data-vistaar-sources]')
    if (!row) {
      const rows = Array.from(main.querySelectorAll('.srow'))
      const anchor = rows.find((r) => /Free TV.*StreamBox/i.test(r.textContent || '')) || rows[0]
      if (!anchor) return
      row = anchor.cloneNode(true)
      row.setAttribute('data-vistaar-sources', '1')
      row.setAttribute('data-f', '')
      row.classList.remove('focus')
      const label = row.querySelector('.lb')
      const desc = row.querySelector('.ds')
      const value = ensureRowValue(row, false)
      if (label) label.textContent = 'StreamBox sources'
      if (desc) desc.textContent = 'Add, edit or choose active StreamBox & playlist sources'
      value.textContent = api.label()
      row.addEventListener('click', () => api.open(() => { value.textContent = api.label() }))
      anchor.parentNode.insertBefore(row, anchor.nextSibling)
    } else {
      const value = ensureRowValue(row, false)
      if (value.textContent !== api.label()) value.textContent = api.label()
    }
  }

  function ensureAboutDevice() {
    const main = $('.set-main')
    if (!main) return
    if (((main.querySelector('h1') || {}).textContent || '').trim() !== 'About') return
    // The shared frontend only knows webOS/Tizen and otherwise reports
    // "Browser", which is wrong in the Windows EXE and Android TV WebView.
    let platformName = ''
    if (window.vistaarDesktop && window.vistaarDesktop.isDesktop) platformName = 'Windows Desktop'
    else if (typeof tpIsAndroidTV === 'function' && tpIsAndroidTV()) platformName = 'Android TV'
    if (!platformName) return
    const rows = Array.from(main.querySelectorAll('.srow'))
    const row = rows.find((r) => ((r.querySelector('.lb') || {}).textContent || '').trim() === 'Device')
    if (!row) return
    const value = ensureRowValue(row, false)
    const chromium = parseInt((/Chrome\/(\d+)/.exec(navigator.userAgent) || [])[1] || '0', 10)
    const wanted = platformName + (chromium ? ' \u00b7 Chromium ' + chromium : '')
    if (value.textContent !== wanted) value.textContent = wanted
  }

  function appearanceSummary() {
    const f = FAMILIES[prefs.family] || FAMILIES['sf-pro']
    return f.label + ' \u00b7 ' + prefs.size + '% \u00b7 ' + (prefs.theme === 'light' ? 'Light' : 'Dark') +
      ' \u00b7 Glass ' + (prefs.glass ? 'On ' + prefs.glassIntensity + '/' + prefs.glassLiquid + '/' + prefs.glassBlur : 'Off')
  }

  function ensureSettingsExtras() {
    if ($('.screen.vs-appearance-screen')) return
    const nav = $('.set-nav')
    if (nav && !nav.querySelector('[data-vs-appearance-nav]')) {
      const library = Array.from(nav.querySelectorAll('.sitem')).find((x) => /^Library\b/.test(x.textContent.trim()))
      if (library) {
        const item = library.cloneNode(true)
        item.setAttribute('data-vs-appearance-nav', '1')
        item.setAttribute('data-f', '')
        item.classList.remove('on')
        const labelNode = item.lastChild
        if (labelNode && labelNode.nodeType === 3) labelNode.textContent = 'Appearance'
        else {
          Array.from(item.childNodes).forEach((n) => { if (n.nodeType === 3 && n.textContent.trim() === 'Library') n.textContent = 'Appearance' })
        }
        item.addEventListener('click', () => { if (window.__v && window.__v.App) window.__v.App.go('vsappearance') })
        library.parentNode.insertBefore(item, library.nextSibling)
      }
    }
    const main = $('.set-main')
    if (!main) return
    const title = (main.querySelector('h1') || {}).textContent || ''
    if (title && typeof settingsScroll[title] === 'number' && Math.abs(main.scrollTop - settingsScroll[title]) > 2) {
      main.scrollTop = settingsScroll[title]
    }
    if (title !== 'Library') return
    const rowsHost = main.lastElementChild
    if (!rowsHost) return
    const anchor = rowsHost.querySelector('.srow')
    if (!anchor) return
    let appearanceRow = rowsHost.querySelector('[data-vs-appearance-row]')
    if (appearanceRow) {
      const v = ensureRowValue(appearanceRow, false)
      const summary = appearanceSummary()
      if (v.textContent !== summary) v.textContent = summary
      if (v.style.display) v.style.display = ''
    } else {
      appearanceRow = anchor.cloneNode(true)
      appearanceRow.setAttribute('data-vs-appearance-row', '1')
      appearanceRow.setAttribute('data-f', '')
      appearanceRow.classList.remove('focus')
      const label = appearanceRow.querySelector('.lb')
      const desc = appearanceRow.querySelector('.ds')
      const value = ensureRowValue(appearanceRow, false)
      if (label) label.textContent = 'Appearance'
      if (desc) desc.textContent = 'Font family, style, size, theme and Liquid Glass'
      value.textContent = appearanceSummary()
      appearanceRow.addEventListener('click', () => { if (window.__v && window.__v.App) window.__v.App.go('vsappearance') })
      rowsHost.insertBefore(appearanceRow, anchor)
    }
    let updateRow = rowsHost.querySelector('[data-vs-update-row]')
    if (!updateRow) {
      updateRow = anchor.cloneNode(true)
      updateRow.setAttribute('data-vs-update-row', '1')
      updateRow.setAttribute('data-f', '')
      updateRow.classList.remove('focus')
      const label = updateRow.querySelector('.lb')
      const desc = updateRow.querySelector('.ds')
      const value = ensureRowValue(updateRow, true)
      if (label) label.textContent = 'Check for updates'
      if (desc) desc.textContent = isTV ? 'Check for a newer Lucifer AstraX TV release' : 'Check for a newer Lucifer AstraX Desktop release'
      value.textContent = desktopVersion ? 'v' + desktopVersion : ''
      updateRow.addEventListener('click', () => {
        if (isTV) {
          const up = window.LuciferTVUpdater
          if (!up || typeof up.check !== 'function') { toast('Updater is not available'); return }
          toast('Checking for updates…')
          Promise.resolve(up.check(false)).then((res) => {
            if (!res || res.status === 'error') { toast("Couldn't check for updates"); return }
            if (res.status === 'current') toast("You're up to date" + (res.version ? ' · v' + res.version : ''))
            // status === 'available' opens the TV updater popup itself.
          }).catch(() => toast("Couldn't check for updates"))
          return
        }
        const api = window.vistaarDesktop
        if (!api || typeof api.checkForUpdates !== 'function') return
        toast('Checking for updates…')
        Promise.resolve(api.checkForUpdates()).then((res) => {
          if (!res || res.status === 'error') { toast("Couldn't check for updates"); return }
          if (res.status === 'current') toast("You're up to date" + (res.version ? ' · v' + res.version : ''))
          // status === 'available' arrives via the update-available event and opens the popup.
        }).catch(() => toast("Couldn't check for updates"))
      })
      appearanceRow.parentNode.insertBefore(updateRow, appearanceRow.nextSibling)
    }
    if (isTV) {
      const tvVer = desktopVersion || (window.LuciferTVUpdater && window.LuciferTVUpdater.version) || (window.__v && window.__v.version) || ''
      if (tvVer) {
        desktopVersion = String(tvVer)
        const value = updateRow.querySelector('.v')
        if (value && value.textContent !== 'v' + desktopVersion) value.textContent = 'v' + desktopVersion
      }
      return
    }
    if (!desktopVersion && window.vistaarDesktop && typeof window.vistaarDesktop.version === 'function') {
      Promise.resolve(window.vistaarDesktop.version()).then((v) => {
        desktopVersion = String(v || '')
        const value = updateRow.querySelector('.v')
        if (value) {
          const next = desktopVersion ? 'v' + desktopVersion : ''
          if (value.textContent !== next) value.textContent = next
        }
      }).catch(() => {})
    } else if (desktopVersion) {
      const value = updateRow.querySelector('.v')
      const next = 'v' + desktopVersion
      if (value && value.textContent !== next) value.textContent = next
    }
  }

  let headerTemplate = null
  function cacheHeader() {
    const h = $('.screen:not(.vs-va-screen) .header')
    if (h) headerTemplate = h.cloneNode(true)
  }

  const augment = () => {
    try { rebrand() } catch { /* branding */ }
    try { cacheHeader() } catch { /* no header */ }
    try { ensureSourceRow() } catch { /* not Settings */ }
    try { ensureSettingsExtras() } catch { /* not Settings */ }
    try { ensureAboutDevice() } catch { /* not Settings/About */ }
    try { ensureRemoteRow() } catch { /* not Settings */ }
    try { ensureEpgRow() } catch { /* not Settings */ }
    try { if (typeof ensurePlaybackRow === 'function') ensurePlaybackRow() } catch { /* not Settings */ }
    try { if (typeof ensureHealthRow === 'function') ensureHealthRow() } catch { /* not Settings */ }
    try { if (window.__luciferFamily && typeof window.__luciferFamily.ensureSettingsRows === 'function') window.__luciferFamily.ensureSettingsRows() } catch { /* not Settings */ }
    try { if (window.__luciferTvPro && typeof window.__luciferTvPro.ensureSettingsRows === 'function') window.__luciferTvPro.ensureSettingsRows() } catch { /* not Settings */ }
    try { ensureViewAll() } catch { /* not Home */ }
    try { ensurePreviewFav() } catch { /* not Free TV */ }
    try { ensurePlaylistField() } catch { /* not Free TV playlist */ }
    try { initPlayer() } catch { /* not Player */ }
    try {
      if (srcEditUi && !document.contains(srcEditUi.bg)) srcEditUi = null
      if (srcUi && !document.contains(srcUi.bg)) srcUi = null
    } catch { /* dialog cleanup */ }
  }
  let queued = false
  let augmenting = false
  function focusFirstSettingsRow() {
    try {
      const main = document.querySelector('.set-main')
      if (!main || ((main.querySelector('h1') || {}).textContent || '').trim() !== 'Library') return
      const rows = main.querySelectorAll('.srow')
      if (!rows.length || !window.__v || typeof window.__v.focus !== 'function') return
      const focused = document.querySelector('.set-main .focus')
      if (!focused) { window.__v.focus(rows[0]); return }
      const label = ((focused.querySelector('.lb') || {}).textContent || '').trim()
      if (label === 'Refresh channels' && focused !== rows[0]) window.__v.focus(rows[0])
    } catch (e) { /* ignore */ }
  }
  const runAugment = () => {
    // Mark the pass so the document MutationObserver does not immediately queue
    // another pass for the DOM writes made by augment() itself. The Settings
    // rows used to rewrite identical values on every pass, creating a 60 Hz
    // mutation/layout loop while the Settings screen was open.
    augmenting = true
    try { augment() } finally {
      setTimeout(() => { augmenting = false }, 0)
    }
  }
  const queue = () => {
    if (queued || augmenting) return
    queued = true
    // setTimeout, not requestAnimationFrame: Electron may pause rAF when the
    // window is occluded, which would leave Home/Settings augmentations stuck.
    setTimeout(() => {
      queued = false
      if (!augmenting) runAugment()
    }, 16)
  }
  // Settings re-render: base rows are rebuilt before the overlay rows exist, so
  // scrollTop would clamp while the list is briefly short. Re-append overlay rows
  // synchronously and restore the exact pre-refresh scroll position.
  window.addEventListener('vs-settings-rebuilt', (ev) => {
    try {
      const st = Number(ev && ev.detail && ev.detail.scrollTop) || 0
      const focusLabel = ev && ev.detail ? String(ev.detail.focusLabel || '') : ''
      const before = document.querySelector('.set-main')
      runAugment()
      const after = document.querySelector('.set-main')
      if (before && after && before === after) {
        const title = (after.querySelector('h1') || {}).textContent || ''
        if (st > 0) after.scrollTop = st
        if (title) settingsScroll[title] = after.scrollTop
        if (focusLabel) {
          const rows = after.querySelectorAll('.srow')
          for (let i = 0; i < rows.length; i++) {
            const lb = rows[i].querySelector('.lb')
            if (lb && lb.textContent === focusLabel) {
              try { if (window.__v && typeof window.__v.focus === 'function') window.__v.focus(rows[i]) } catch { /* ignore */ }
              break
            }
          }
        }
      }
    } catch { /* settings-only */ }
  })

  /* ------------------------------------------------------------------ *
   *  Home: View All links
   * ------------------------------------------------------------------ */
  let lastHomeCard = null
  document.addEventListener('vfocus', (event) => {
    const t = event.target
    if (t && t.classList && t.classList.contains('card') && t.closest('.hscroll')) lastHomeCard = t
    // Overlay-owned scroll areas follow TV D-pad focus (the compiled app does
    // this for its own lists, the injected screens need it too).
    if (t && t.closest && t.closest('.vs-appearance-rows,.vs-src-list,.vs-va-grid,.vs-opts,.vs-tvkb,.vs-srcedit,.vs-srcmgr')) {
      try { t.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch { /* ignore */ }
    }
  }, true)

  function sectionFromTitle(title) {
    const v = window.__v
    if (!v || !v.homeSections) return null
    const wanted = String(title || '').replace(/\s+/g, ' ').trim()
    const name = wanted.split(' \u00b7 ')[0]
    const sections = v.homeSections() || []
    return sections.find((s) => s.name === name) ||
      sections.find((s) => (s.name + ' \u00b7 ' + s.list.length + ' channels').replace(/\s+/g, ' ') === wanted) ||
      null
  }

  function ensureViewAll() {
    if (!isHome() || !window.__v || !window.__v.homeSections) return
    $$('.hscroll .sec').forEach((sec) => {
      if (sec.querySelector('.vs-viewall')) return
      const h2 = sec.querySelector('h2')
      if (!h2) return
      const title = h2.textContent.trim()
      if (!/ channels$/.test(title)) return
      if (/^(Recently watched|Your favourites)\b/.test(title)) return
      if (!sectionFromTitle(title)) return
      const link = document.createElement('div')
      link.className = 'vs-viewall'
      link.setAttribute('data-f', '')
      link.setAttribute('role', 'button')
      link.setAttribute('tabindex', '0')
      link.textContent = 'View All \u2192'
      link.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        const section = sectionFromTitle(title)
        if (!section) return
        let focus = ''
        const focused = sec.querySelector('.card.focus')
        if (focused) focus = focused.getAttribute('data-id') || ''
        else if (lastHomeCard && sec.contains(lastHomeCard)) focus = lastHomeCard.getAttribute('data-id') || ''
        else {
          const first = sec.querySelector('.card')
          if (first) focus = first.getAttribute('data-id') || ''
        }
        if (window.__v && window.__v.App) window.__v.App.go('vsviewall', { cat: section.name, title, focus })
      })
      link.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); link.click() }
      })
      sec.appendChild(link)
    })
  }

  /* ------------------------------------------------------------------ *
   *  Free TV / HD preview: Add to Favourites
   * ------------------------------------------------------------------ */
  let previewSeen = ''
  function ensurePreviewFav() {
    const aside = $('.body .col-aside')
    if (!aside) { previewSeen = ''; return }
    const v = window.__v
    if (!v || !v.Free) return
    const ch = v.Free.preview
    let btn = aside.querySelector('.vs-favbtn')
    if (!ch || !ch.url) {
      if (btn && !btn.classList.contains('hide')) btn.classList.add('hide')
      previewSeen = ''
      return
    }
    if (!btn) {
      const acts = aside.querySelector('.acts')
      if (!acts) return
      btn = document.createElement('div')
      btn.className = 'btn small vs-favbtn'
      btn.setAttribute('data-f', '')
      btn.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        const current = window.__v && window.__v.Free && window.__v.Free.preview
        if (!current) return
        const fav = window.__v.Catalog.toggleFav(current.id)
        toast(fav ? 'Added to favourites' : 'Removed from favourites')
        paintFavButton(btn, current, fav)
        paintPreviewRowStar(current, fav)
      })
      acts.appendChild(btn)
    }
    if (btn.classList.contains('hide')) btn.classList.remove('hide')
    paintFavButton(btn, ch, v.Catalog ? v.Catalog.isFav(ch.id) : false)
    previewSeen = ch.id
  }
  function paintFavButton(btn, ch, fav) {
    const key = ch.id + ':' + (fav ? '1' : '0')
    if (btn.__vsFav === key) return
    btn.__vsFav = key
    btn.innerHTML = svgIcon(fav ? ICON.star : ICON.starO, 22) + (fav ? 'Remove from Favourites' : 'Add to Favourites')
  }
  function paintPreviewRowStar(ch, fav) {
    const v = window.__v
    if (!v || !v.Free || !v.Free.shown || !v.Catalog) return
    const number = v.Catalog.numberOf(ch)
    if (!number) return
    const row = Array.from(document.querySelectorAll('.list .row')).find((r) => {
      const n = r.querySelector('.num')
      return n && Number(n.textContent) === number
    })
    if (row) {
      const star = row.querySelector('.st')
      if (star) star.style.display = fav ? '' : 'none'
    }
  }

  /* ------------------------------------------------------------------ *
   *  Player HUD
   * ------------------------------------------------------------------ */
  let playerHud = null
  let playerScreen = null
  let playerVideo = null
  let hudTimer = 0
  let hudHold = false
  let seekDragging = false
  let keysOpen = false
  let fullscreenState = false
  let fullscreenRendered = null
  let playerUiTimer = 0
  let playerFsOff = null
  let lastSeekKey = 0
  let lastVolumeKey = 0
  let volumeDragging = false
  const AUDIO_KEY = 'vistaar.desktop.audio.v1'
  const audioPrefs = (() => {
    try {
      const j = JSON.parse(localStorage.getItem(AUDIO_KEY) || '{}')
      const clamp = (v, d) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1 ? n : d }
      const vol = clamp(j.volume, 1)
      const last = Number(j.last) > 0 && Number(j.last) <= 1 ? Number(j.last) : (vol > 0 ? vol : 1)
      return { volume: vol, muted: !!j.muted, last }
    } catch { return { volume: 1, muted: false, last: 1 } }
  })()
  function saveAudioPrefs() {
    try { localStorage.setItem(AUDIO_KEY, JSON.stringify(audioPrefs)) } catch { /* private profile */ }
  }
  function toggleMute() {
    if (!playerVideo) return
    if (playerVideo.muted || playerVideo.volume <= 0) {
      if (playerVideo.volume <= 0) playerVideo.volume = audioPrefs.last > 0 ? audioPrefs.last : 1
      playerVideo.muted = false
      audioPrefs.volume = playerVideo.volume
      audioPrefs.muted = false
      if (playerVideo.volume > 0) audioPrefs.last = playerVideo.volume
      saveAudioPrefs(); updateAudioControls(); showPlayerHud()
      toast('Unmuted  \u00b7  ' + Math.round(playerVideo.volume * 100) + '%')
    } else {
      audioPrefs.last = playerVideo.volume
      audioPrefs.volume = playerVideo.volume
      audioPrefs.muted = true
      playerVideo.muted = true
      saveAudioPrefs(); updateAudioControls(); showPlayerHud()
      toast('Muted')
    }
  }
  function adjustVolume(deltaPct) {
    if (!playerVideo) return
    const cur = Math.round((Number(playerVideo.volume) || 0) * 100)
    const next = Math.max(0, Math.min(100, cur + deltaPct))
    playerVideo.muted = false
    playerVideo.volume = next / 100
    audioPrefs.volume = next / 100
    audioPrefs.muted = false
    if (next > 0) audioPrefs.last = next / 100
    saveAudioPrefs(); updateAudioControls(); showPlayerHud()
    toast(next <= 0 ? 'Volume 0%  \u00b7  muted' : 'Volume ' + next + '%')
  }
  function setVolumeFromPointer(event) {
    if (!playerHud || !playerVideo) return
    const bar = playerHud.querySelector('.vs-volbar')
    if (!bar) return
    const r = bar.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (event.clientX - r.left) / Math.max(1, r.width)))
    playerVideo.muted = false
    playerVideo.volume = ratio
    audioPrefs.volume = ratio
    audioPrefs.muted = false
    if (ratio > 0) audioPrefs.last = ratio
    saveAudioPrefs(); updateAudioControls()
  }
  function updateAudioControls() {
    if (!playerHud) return
    const audio = playerHud.querySelector('.vs-audio')
    if (!audio) return
    const v = playerVideo
    const vol = v ? Math.max(0, Math.min(1, Number(v.volume) || 0)) : 0
    const hasSound = !!(v && !v.muted && vol > 0)
    const pct = Math.round(vol * 100)
    audio.classList.toggle('muted', !hasSound)
    const fill = audio.querySelector('.vs-volfill')
    const knob = audio.querySelector('.vs-volknob')
    const label = audio.querySelector('.vs-volpct')
    const bar = audio.querySelector('.vs-volbar')
    const btn = audio.querySelector('.vs-mutebtn')
    if (fill) fill.style.width = pct + '%'
    if (knob) knob.style.left = pct + '%'
    if (label) label.textContent = (v && v.muted) ? 'Mute' : pct + '%'
    if (bar) {
      bar.setAttribute('aria-valuenow', String(pct))
      bar.setAttribute('aria-valuetext', hasSound ? pct + '%' : 'Muted')
    }
    if (btn) {
      const icon = !hasSound ? ICON.volumeOff : (pct <= 50 ? ICON.volumeLow : ICON.volume)
      btn.innerHTML = svgIcon(icon, 22)
      btn.setAttribute('aria-label', hasSound ? 'Mute' : 'Unmute')
      btn.title = (hasSound ? 'Mute' : 'Unmute') + ' (M)'
    }
  }

  function toggleFullscreen() {
    if (window.vistaarDesktop && window.vistaarDesktop.toggleFullscreen) {
      window.vistaarDesktop.toggleFullscreen().then((v) => {
        fullscreenState = !!v
        updateFullscreenButtons()
        showPlayerHud()
      }).catch(() => {})
      return
    }
    if (isTV) return // TV apps already run in a full-screen window; webOS handles the screen itself.
    try {
      if (document.fullscreenElement) document.exitFullscreen()
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen()
    } catch { /* ignore */ }
  }
  function updateFullscreenButtons() {
    if (!playerHud) return
    if (fullscreenRendered === fullscreenState) return
    fullscreenRendered = fullscreenState
    $$('.vs-fullbtn', playerHud).forEach((btn) => {
      btn.innerHTML = svgIcon(fullscreenState ? ICON.exitFull : ICON.full, 24) + (fullscreenState ? 'Exit fullscreen' : 'Fullscreen')
    })
  }
  function showPlayerHud() {
    if (!playerHud) return
    playerHud.classList.add('vs-show')
    // On TV the compiled frontend's own `.hide` flag is kept in sync by our
    // hide timer + Back handler so its onBack() exits cleanly on the next Back.
    if (!isTV) playerHud.classList.remove('hide')
    playerHud.style.opacity = '1'
    scheduleHudHide()
  }
  function scheduleHudHide() {
    clearTimeout(hudTimer)
    if (hudHold || seekDragging || volumeDragging || keysOpen) return
    hudTimer = setTimeout(() => {
      if (hudHold || seekDragging || volumeDragging || keysOpen) return
      if (playerHud) {
        playerHud.classList.remove('vs-show')
        if (isTV) playerHud.classList.add('hide')
      }
    }, isTV ? 5000 : 3000)
  }
  function closeKeysPanel() {
    if (!playerHud) return
    const panel = playerHud.querySelector('.vs-keys')
    if (panel) panel.classList.add('hide')
    keysOpen = false
    scheduleHudHide()
  }
  function openKeysPanel() {
    if (!playerHud) return
    const panel = playerHud.querySelector('.vs-keys')
    if (!panel) return
    panel.classList.toggle('hide')
    keysOpen = !panel.classList.contains('hide')
    showPlayerHud()
  }
  function makeHudButton(iconPath, label, className) {
    const b = document.createElement('div')
    b.className = 'btn vs-hudbtn' + (className ? ' ' + className : '')
    b.setAttribute('data-f', '')
    b.innerHTML = svgIcon(iconPath, 24) + label
    return b
  }
  function initPlayer() {
    const screen = $('.screen.player')
    if (!screen) {
      if (playerScreen) {
        clearInterval(playerUiTimer); playerUiTimer = 0
        clearTimeout(hudTimer)
        if (playerFsOff) { try { playerFsOff() } catch {} playerFsOff = null }
        playerHud = null; playerScreen = null; playerVideo = null
        keysOpen = false; seekDragging = false; volumeDragging = false
      }
      return
    }
    const hud = screen.querySelector('.hud')
    if (!hud) return
    playerScreen = screen
    playerHud = hud
    playerVideo = screen.querySelector('video')
    if (hud.__vsInit) return
    hud.__vsInit = true
    fullscreenRendered = null
    hud.classList.add('vs-show')
    if (playerVideo) {
      try {
        playerVideo.volume = audioPrefs.volume
        playerVideo.muted = !!audioPrefs.muted
      } catch { /* media not ready */ }
    }

    const ctl = hud.querySelector('.ctl')
    if (ctl && !ctl.querySelector('.vs-helpbtn')) {
      if (!isTV) {
        const fs = makeHudButton(ICON.full, 'Fullscreen', 'vs-fullbtn')
        fs.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); toggleFullscreen() })
        ctl.appendChild(fs)
      }
      const help = makeHudButton(ICON.help, isTV ? 'Controls' : 'Shortcuts', 'vs-helpbtn')
      help.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); openKeysPanel() })
      ctl.appendChild(help)
    }

    const info = hud.querySelector('.info')
    if (info && !hud.querySelector('.vs-seekwrap')) {
      const wrap = document.createElement('div')
      wrap.className = 'vs-seekwrap'
      wrap.innerHTML = `
        <span class="vs-cur">0:00</span>
        <div class="vs-seek"><div class="vs-track"><i class="vs-fill"></i></div><div class="vs-knob"></div></div>
        <span class="vs-dur">0:00</span>
        <span class="vs-live hide">LIVE</span>
        <span class="vs-live-note hide">Live stream</span>
        <div class="vs-audio" title="Volume (M mute, Up/Down adjust)">
          <div class="vs-mutebtn" role="button" aria-label="Mute"></div>
          <div class="vs-volbar" role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
            <div class="vs-voltrack"><i class="vs-volfill"></i></div>
            <div class="vs-volknob"></div>
          </div>
          <span class="vs-volpct">100%</span>
        </div>`
      info.insertBefore(wrap, ctl || info.querySelector('.tip'))
      const seek = wrap.querySelector('.vs-seek')
      const seekTo = (event) => {
        if (!playerVideo) return
        if (!Number.isFinite(playerVideo.duration) || playerVideo.duration <= 0) {
          toast('Live stream - seeking is not available')
          return
        }
        const r = seek.getBoundingClientRect()
        const ratio = Math.max(0, Math.min(1, (event.clientX - r.left) / Math.max(1, r.width)))
        let start = 0, end = playerVideo.duration
        try {
          if (playerVideo.seekable && playerVideo.seekable.length) {
            start = playerVideo.seekable.start(0)
            end = playerVideo.seekable.end(playerVideo.seekable.length - 1)
          }
        } catch { /* live */ }
        playerVideo.currentTime = start + ratio * Math.max(0, end - start)
        showPlayerHud()
      }
      seek.addEventListener('pointerdown', (event) => {
        event.preventDefault(); event.stopPropagation()
        seekDragging = true
        seek.classList.add('vs-drag')
        try { seek.setPointerCapture && seek.setPointerCapture(event.pointerId) } catch {}
        seekTo(event)
      })
      seek.addEventListener('pointermove', (event) => { if (seekDragging) seekTo(event) })
      const endDrag = () => {
        seekDragging = false
        seek.classList.remove('vs-drag')
        scheduleHudHide()
      }
      seek.addEventListener('pointerup', endDrag)
      seek.addEventListener('pointercancel', endDrag)

      const volbar = wrap.querySelector('.vs-volbar')
      const muteBtn = wrap.querySelector('.vs-mutebtn')
      if (volbar) {
        volbar.addEventListener('pointerdown', (event) => {
          event.preventDefault(); event.stopPropagation()
          volumeDragging = true
          volbar.classList.add('vs-drag')
          try { volbar.setPointerCapture && volbar.setPointerCapture(event.pointerId) } catch { /* ignore */ }
          setVolumeFromPointer(event)
          showPlayerHud()
        })
        volbar.addEventListener('pointermove', (event) => { if (volumeDragging) setVolumeFromPointer(event) })
        const endVolDrag = (event) => {
          if (!volumeDragging) return
          volumeDragging = false
          volbar.classList.remove('vs-drag')
          try { volbar.releasePointerCapture && volbar.releasePointerCapture(event.pointerId) } catch { /* ignore */ }
          if (playerVideo) {
            const pct = Math.round(playerVideo.volume * 100)
            toast((playerVideo.muted || pct <= 0) ? 'Muted' : 'Volume ' + pct + '%')
          }
          scheduleHudHide()
        }
        volbar.addEventListener('pointerup', endVolDrag)
        volbar.addEventListener('pointercancel', endVolDrag)
      }
      if (muteBtn) {
        muteBtn.addEventListener('pointerdown', (event) => { event.stopPropagation() })
        muteBtn.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); toggleMute() })
      }
      if (isTV) {
        // Remote friendly audio controls: D-pad reaches the mute button and the
        // volume bar through normal spatial navigation. Left/Right adjust the
        // volume bar (handled in the player keydown listener below); OK toggles mute.
        if (muteBtn) {
          muteBtn.setAttribute('data-f', '')
          muteBtn.setAttribute('role', 'button')
          muteBtn.setAttribute('tabindex', '-1')
        }
        if (volbar) {
          volbar.setAttribute('data-f', '')
          volbar.setAttribute('role', 'slider')
          volbar.setAttribute('tabindex', '-1')
          volbar.setAttribute('title', 'OK: mute · Left/Right: adjust volume')
          volbar.addEventListener('click', (event) => {
            // Programmatic click from the remote OK key has detail 0; pointer drags do not toggle mute.
            if (event && event.detail === 0) { event.preventDefault(); event.stopPropagation(); toggleMute() }
          })
        }
      }
      wrap.addEventListener('mousedown', (event) => {
        if (event.target && event.target.closest && event.target.closest('.vs-audio')) event.stopPropagation()
      })
    }

    if (!hud.querySelector('.vs-keys')) {
      const panel = document.createElement('div')
      panel.className = 'vs-keys hide'
      panel.innerHTML = isTV ? [
        '<h3>TV controls</h3>',
        '<div class="krow"><span>Play / pause or activate a control</span><span><kbd>OK</kbd></span></div>',
        '<div class="krow"><span>Show controls and move between buttons</span><span><kbd>D-pad</kbd></span></div>',
        '<div class="krow"><span>Previous / next channel</span><span><kbd>Up</kbd><kbd>Down</kbd><kbd>CH</kbd></span></div>',
        '<div class="krow"><span>Close controls, then leave the player</span><span><kbd>Back</kbd></span></div>',
        '<div class="krow"><span>Mute or adjust the in-app volume</span><span><kbd>Mute</kbd><kbd>Left</kbd><kbd>Right</kbd></span></div>',
        '<div class="krow"><span>Drag the seek and volume bars, hover cards</span><span><kbd>Magic Remote</kbd></span></div>',
        '<div class="krow"><span>TV volume and power</span><span><kbd>TV remote</kbd></span></div>',
      ].join('') : [
        '<h3>Keyboard shortcuts</h3>',
        '<div class="krow"><span>Play / pause</span><span><kbd>Space</kbd></span></div>',
        '<div class="krow"><span>Seek back 10s</span><span><kbd>\u2190</kbd></span></div>',
        '<div class="krow"><span>Seek forward 10s</span><span><kbd>\u2192</kbd></span></div>',
        '<div class="krow"><span>Volume up / down</span><span><kbd>\u2191</kbd><kbd>\u2193</kbd></span></div>',
        '<div class="krow"><span>Fullscreen</span><span><kbd>F</kbd><kbd>F11</kbd></span></div>',
        '<div class="krow"><span>Exit fullscreen</span><span><kbd>Esc</kbd></span></div>',
        '<div class="krow"><span>Mute / unmute</span><span><kbd>M</kbd></span></div>',
        '<div class="krow"><span>Start / end</span><span><kbd>Home</kbd><kbd>End</kbd></span></div>',
        '<div class="krow"><span>Show controls</span><span><kbd>Move mouse</kbd><kbd>Any key</kbd></span></div>',
      ].join('')
      panel.addEventListener('click', (event) => event.stopPropagation())
      hud.appendChild(panel)
    }

    screen.addEventListener('mousemove', (event) => {
      hudHold = !!(event.target.closest && event.target.closest('.hud .btn,.vs-seek,.vs-keys,.vs-audio'))
      showPlayerHud()
    }, { passive: true })
    screen.addEventListener('mousedown', () => showPlayerHud(), true)
    screen.addEventListener('wheel', () => showPlayerHud(), { passive: true })
    screen.addEventListener('mouseleave', () => { hudHold = false; scheduleHudHide() })
    hud.addEventListener('mouseleave', () => { hudHold = false; scheduleHudHide() })

    if (playerVideo) {
      const refresh = () => updatePlayerSeek()
      playerVideo.addEventListener('timeupdate', refresh)
      playerVideo.addEventListener('durationchange', refresh)
      playerVideo.addEventListener('loadedmetadata', refresh)
      playerVideo.addEventListener('play', refresh)
      playerVideo.addEventListener('pause', refresh)
      playerVideo.addEventListener('volumechange', refresh)
    }
    updateAudioControls()
    if (window.vistaarDesktop && window.vistaarDesktop.onFullscreenChange) {
      if (playerFsOff) { try { playerFsOff() } catch {} }
      playerFsOff = window.vistaarDesktop.onFullscreenChange((v) => {
        fullscreenState = !!v
        updateFullscreenButtons()
        showPlayerHud()
      })
    }
    if (window.vistaarDesktop && window.vistaarDesktop.isFullscreen) {
      window.vistaarDesktop.isFullscreen().then((v) => { fullscreenState = !!v; updateFullscreenButtons() }).catch(() => {})
    }
    showPlayerHud()
    if (!playerUiTimer) playerUiTimer = setInterval(updatePlayerSeek, 300)
  }
  function updatePlayerSeek() {
    if (!playerHud || !playerVideo || !document.body.contains(playerVideo)) return
    const wrap = playerHud.querySelector('.vs-seekwrap')
    if (!wrap) return
    const duration = playerVideo.duration
    const finite = Number.isFinite(duration) && duration > 0
    const cur = wrap.querySelector('.vs-cur')
    const dur = wrap.querySelector('.vs-dur')
    const fill = wrap.querySelector('.vs-fill')
    const seek = wrap.querySelector('.vs-seek')
    const live = wrap.querySelector('.vs-live')
    const note = wrap.querySelector('.vs-live-note')
    if (finite) {
      seek.classList.remove('hide'); cur.classList.remove('hide'); dur.classList.remove('hide')
      live.classList.add('hide'); note.classList.add('hide')
      const ratio = Math.max(0, Math.min(1, playerVideo.currentTime / duration))
      fill.style.width = (ratio * 100) + '%'
      cur.textContent = fmtTime(playerVideo.currentTime)
      dur.textContent = fmtTime(duration)
    } else {
      seek.classList.add('hide'); cur.classList.add('hide'); dur.classList.add('hide')
      live.classList.remove('hide'); note.classList.remove('hide')
      fill.style.width = '0%'
    }
    updateFullscreenButtons()
    updateAudioControls()
  }

  document.addEventListener('keydown', (event) => {
    if (event.__vsBack) return
    if (document.getElementById('lucifer-tv-update')) return
    if (!isPlayer()) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const t = event.target
    if (isTyping(t)) return
    const modal = $('.screen.player .panel:not(.hide)')
    if (modal) return
    const k = event.key
    const lower = k && k.length === 1 ? k.toLowerCase() : k
    if (isTV) {
      if (keysOpen && isBackEvent(event)) { closeKeysPanel(); stop(event); return }
      if (isBackEvent(event)) {
        if (playerHud && playerHud.classList.contains('vs-show')) {
          // First Back hides the glass HUD; the next Back leaves the player.
          playerHud.classList.remove('vs-show')
          playerHud.classList.add('hide')
          clearTimeout(hudTimer)
          try { if (window.__v && window.__v.focus) window.__v.focus(null) } catch { /* ignore */ }
          stop(event)
          return
        }
        return
      }
      const volbar = document.querySelector('.screen.player .vs-volbar.focus')
      if (volbar && !keysOpen) {
        const code = event.keyCode || 0
        // Up/Down leave the volume bar instead of switching channels so the
        // remote cannot get stuck on the slider (Left/Right adjust volume).
        if (k === 'ArrowUp' || code === 38 || k === 'ArrowDown' || code === 40) {
          const exitBtn = playerHud && (playerHud.querySelector('.vs-helpbtn') || playerHud.querySelector('.btn[data-f]'))
          if (exitBtn && window.__v && window.__v.focus) {
            stop(event); window.__v.focus(exitBtn); showPlayerHud(); return
          }
        }
        if (k === 'ArrowLeft' || code === 37) { adjustVolume(-5); stop(event); return }
        if (k === 'ArrowRight' || code === 39) { adjustVolume(5); stop(event); return }
      }
      // Keep the compiled TV player's D-pad / OK handling intact: the remote
      // still opens channel lists, switches channels and traverses HUD buttons
      // while this HUD simply wakes on any key press.
      showPlayerHud()
      return
    }
    if (k === 'Escape') {
      if (keysOpen) { closeKeysPanel(); stop(event); return }
      // The main process exits fullscreen for a physical Escape. As a fallback,
      // ask the actual window state, then forward one clean Back key to the app.
      event.preventDefault()
      event.stopImmediatePropagation()
      const finish = (fs) => {
        if (fs) {
          if (window.vistaarDesktop && window.vistaarDesktop.toggleFullscreen) window.vistaarDesktop.toggleFullscreen()
          return
        }
        // Force the app's internal HUD state to hidden before Back, otherwise
        // the player's Back handler would only hide the controls and the user
        // would need a third Escape to leave playback.
        if (playerHud) {
          playerHud.classList.remove('vs-show')
          playerHud.classList.add('hide')
        }
        if (window.__v && window.__v.focus) window.__v.focus(null)
        const back = new KeyboardEvent('keydown', { bubbles: true, cancelable: true })
        Object.defineProperty(back, 'keyCode', { value: 27 })
        Object.defineProperty(back, 'which', { value: 27 })
        Object.defineProperty(back, '__vsBack', { value: true })
        document.dispatchEvent(back)
      }
      if (window.vistaarDesktop && window.vistaarDesktop.isFullscreen) window.vistaarDesktop.isFullscreen().then(finish).catch(() => finish(false))
      else finish(false)
      return
    }
    if (k === ' ' || event.code === 'Space') {
      if (playerVideo) {
        if (playerVideo.paused) playerVideo.play().catch(() => {})
        else playerVideo.pause()
        toast(playerVideo.paused ? 'Paused' : 'Playing')
      }
      showPlayerHud(); stop(event); return
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      if (event.repeat && Date.now() - lastVolumeKey < 80) { showPlayerHud(); stop(event); return }
      lastVolumeKey = Date.now()
      adjustVolume(k === 'ArrowUp' ? 5 : -5)
      stop(event); return
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (event.repeat && Date.now() - lastSeekKey < 140) { showPlayerHud(); stop(event); return }
      lastSeekKey = Date.now()
      const dir = k === 'ArrowLeft' ? -10 : 10
      if (playerVideo && Number.isFinite(playerVideo.duration) && playerVideo.duration > 0) {
        playerVideo.currentTime = Math.max(0, Math.min(playerVideo.duration, playerVideo.currentTime + dir))
        toast(dir < 0 ? 'Seek -10s' : 'Seek +10s')
      } else {
        toast('Live stream - seeking is not available')
      }
      showPlayerHud(); stop(event); return
    }
    if (k === 'Home' || k === 'End') {
      if (playerVideo && Number.isFinite(playerVideo.duration) && playerVideo.duration > 0) {
        playerVideo.currentTime = k === 'Home' ? 0 : playerVideo.duration
        toast(k === 'Home' ? 'Beginning' : 'End')
      } else toast('Live stream - seeking is not available')
      showPlayerHud(); stop(event); return
    }
    if (lower === 'f') { toggleFullscreen(); showPlayerHud(); stop(event); return }
    if (lower === 'm') {
      toggleMute()
      stop(event); return
    }
    if (k === '?') { openKeysPanel(); stop(event); return }
    showPlayerHud()
  }, true)

  /* ------------------------------------------------------------------ *
   *  View All screen
   * ------------------------------------------------------------------ */
  let viewAllState = null
  function buildHeader() {
    const src = $('.screen:not(.vs-va-screen) .header')
    let header
    if (src) header = src.cloneNode(true)
    else if (headerTemplate) header = headerTemplate.cloneNode(true)
    else {
      header = document.createElement('div')
      header.className = 'header'
      header.innerHTML = [
        '<div class="brand">LUCIFER ASTRAX</div>',
        '<div class="nav">',
        '<div class="pill icon" data-tab="search">' + svgIcon('M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z', 24) + '</div>',
        '<div class="pill" data-tab="home">Home</div>',
        '<div class="pill" data-tab="freetv">Free TV</div>',
        '<div class="pill" data-tab="hd">HD</div>',
        '<div class="pill" data-tab="favs">Favourites</div>',
        '</div>',
        '<div class="hright"><span class="clock"></span></div>',
      ].join('')
    }
    header.querySelectorAll('.pill').forEach((p) => p.classList.remove('on'))
    header.querySelectorAll('[data-tab]').forEach((p) => {
      p.onclick = null
      p.addEventListener('click', () => {
        const tab = p.getAttribute('data-tab')
        if (tab && window.__v && window.__v.App) window.__v.App.go(tab)
      })
    })
    const clock = header.querySelector('.clock')
    if (clock) {
      const d = new Date()
      const h = d.getHours() % 12 || 12
      clock.textContent = h + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (d.getHours() >= 12 ? 'pm' : 'am')
    }
    const circles = header.querySelectorAll('.hright .circle')
    if (circles.length) {
      circles[circles.length - 1].onclick = null
      circles[circles.length - 1].addEventListener('click', () => {
        if (window.__v && window.__v.App) window.__v.App.go('settings')
      })
    }
    return header
  }
  function makeCard(ch, list, params) {
    const v = window.__v
    const card = document.createElement('div')
    card.className = 'card'
    card.setAttribute('data-f', '')
    card.setAttribute('data-id', ch.id)
    if (v && v.cardBg) card.style.background = v.cardBg(ch.id)
    const star = document.createElement('span')
    star.className = 'star'
    star.innerHTML = svgIcon(ICON.star, 26)
    star.style.display = v && v.Catalog && v.Catalog.isFav(ch.id) ? '' : 'none'
    card.innerHTML = '<div class="shade"></div><div class="tl"><span class="live">LIVE</span></div><div class="clogo"></div>'
    card.appendChild(star)
    const foot = document.createElement('div')
    foot.className = 'foot'
    const t = document.createElement('div')
    t.className = 't'
    const a1 = document.createElement('div')
    a1.className = 'a1'
    a1.textContent = v && v.Catalog ? v.Catalog.label(ch) : ch.name
    const a2 = document.createElement('div')
    a2.className = 'a2'
    a2.textContent = v && v.langName ? v.langName(ch) : ''
    t.appendChild(a1); t.appendChild(a2)
    foot.appendChild(t)
    card.appendChild(foot)
    const clogo = card.querySelector('.clogo')
    if (v && v.logoBox) clogo.appendChild(v.logoBox(ch, 132))
    if (v && v.logoBox) foot.insertBefore(v.logoBox(ch, 48), t)
    card.addEventListener('click', (event) => {
      event.preventDefault(); event.stopPropagation()
      if (!v || !v.App) return
      const grid = card.closest('.vs-va-grid')
      const next = Object.assign({}, params, { focus: ch.id, scrollTop: grid ? grid.scrollTop : 0 })
      v.App.go('player', {
        id: ch.id,
        list: 'jio',
        chs: list,
        from: { name: 'vsviewall', params: next },
      })
    })
    card.addEventListener('vfocus', () => {
      try { card.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch {}
    })
    return card
  }
  function viewAllScreen(params) {
    params = params || {}
    const v = window.__v
    const section = sectionFromTitle(params.title || params.cat || '')
    const list = section ? section.list : []
    const root = document.createElement('div')
    root.className = 'screen vs-va-screen'
    const bg = document.createElement('div')
    bg.className = 'homebg'
    bg.style.background = 'linear-gradient(120deg,rgba(18,30,46,.96),rgba(8,10,14,.98) 60%),radial-gradient(at 20% 20%,rgba(90,169,255,.18),rgba(0,0,0,0) 60%)'
    root.appendChild(bg)
    root.appendChild(buildHeader())
    const back = document.createElement('div')
    back.className = 'vs-va-back'
    back.setAttribute('data-f', '')
    back.innerHTML = svgIcon(ICON.back, 20) + 'Back to Home'
    const goHome = () => {
      if (!v || !v.App) return
      const focused = grid.querySelector('.card.focus')
      const focus = (focused && focused.getAttribute('data-id')) || params.focus || ''
      if (params.title) v.App.go('home', { focus, sec: params.title })
      else v.App.go('home')
    }
    back.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); goHome() })
    root.appendChild(back)
    const head = document.createElement('div')
    head.className = 'vs-va-head'
    const names = document.createElement('div')
    const h1 = document.createElement('h1')
    h1.textContent = section ? section.name : (params.cat || 'View All')
    const meta = document.createElement('div')
    meta.className = 'vs-va-meta'
    const srcLabel = (v && v.Free && v.Free.srcSel && v.Free.srcSel !== 'all') ? 'StreamBox source filter active' : 'All Sources \u00b7 current language filter'
    meta.textContent = 'Complete channel collection \u00b7 ' + srcLabel
    names.appendChild(h1); names.appendChild(meta)
    const count = document.createElement('div')
    count.className = 'vs-va-count'
    count.textContent = list.length + (list.length === 1 ? ' channel' : ' channels')
    head.appendChild(names); head.appendChild(count)
    root.appendChild(head)
    const grid = document.createElement('div')
    grid.className = 'vs-va-grid'
    root.appendChild(grid)
    let first = null
    list.forEach((ch) => {
      const card = makeCard(ch, list, params)
      if (!first) first = card
      grid.appendChild(card)
    })
    if (!list.length) {
      const empty = document.createElement('div')
      empty.className = 'empty'
      empty.style.position = 'relative'
      empty.textContent = 'No channels are available in this category with the current filters.'
      grid.appendChild(empty)
    }
    return {
      el: root,
      mount() {
        setTimeout(() => {
          if (params.focus) {
            const focused = grid.querySelector('.card[data-id="' + String(params.focus).replace(/"/g, '\\"') + '"]')
            if (focused && v && v.focus) v.focus(focused)
          } else if (first && v && v.focus) v.focus(first)
          if (typeof params.scrollTop === 'number') grid.scrollTop = params.scrollTop
        }, 0)
      },
      unmount() {
        viewAllState = { params, scrollTop: grid.scrollTop }
      },
      onBack() { goHome(); return true },
      onKey(k) {
        if (k && k.type === 'back') { goHome(); return true }
        return false
      },
    }
  }

  /* ------------------------------------------------------------------ *
   *  Appearance screen + option dialogs
   * ------------------------------------------------------------------ */
  let appearanceScreenEl = null
  let dialog = null
  document.addEventListener('keydown', (event) => {
    if (!dialog) return
    const opts = $$('.vs-opt', dialog.bg)
    const current = dialog.bg.querySelector('.vs-opt.focus')
    if (isBackEvent(event)) { closeDialog(); stop(event); return }
    if (event.key === 'ArrowDown' || event.key === 'Tab') {
      event.preventDefault(); event.stopImmediatePropagation()
      const i = current ? opts.indexOf(current) : -1
      const next = opts[(i + 1 + opts.length) % opts.length]
      if (next && window.__v && window.__v.focus) window.__v.focus(next)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault(); event.stopImmediatePropagation()
      const i = current ? opts.indexOf(current) : 0
      const prev = opts[(i - 1 + opts.length) % opts.length]
      if (prev && window.__v && window.__v.focus) window.__v.focus(prev)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); event.stopImmediatePropagation()
      if (event.repeat) return
      // Clicking an option closes the panel and restores the previous focus.
      // Swallow the matching key-up so the compiled TV keyup handler does not
      // click that restored row and reopen the dialog a second time.
      if (event.key === 'Enter') swallowEnterKeyupUntil = Date.now() + 700
      if (current) current.click()
      else if (opts[0]) opts[0].click()
    }
  }, true)
  let dialogReturnEl = null
  function closeDialog() {
    const wasOpen = !!dialog
    if (dialog && dialog.bg && dialog.bg.parentNode) dialog.bg.parentNode.removeChild(dialog.bg)
    dialog = null
    if (wasOpen) {
      try {
        const api = window.__vistaarSourceApi
        const screen = $('.screen')
        if (api && api.scope && screen) api.scope(screen)
        const back = dialogReturnEl && document.contains(dialogReturnEl) ? dialogReturnEl : null
        dialogReturnEl = null
        if (back && window.__v && window.__v.focus) window.__v.focus(back)
      } catch { /* ignore */ }
    }
  }
  function openOptionDialog(title, subtitle, options, current, onPick) {
    closeDialog()
    const screen = $('.screen')
    if (!screen) return
    dialogReturnEl = document.querySelector('.screen .focus') || null
    const bg = document.createElement('div')
    bg.className = 'dlg-bg vs-dlg'
    const dlg = document.createElement('div')
    dlg.className = 'dlg'
    const h = document.createElement('h3'); h.textContent = title
    const p = document.createElement('p'); p.textContent = subtitle || ''
    const list = document.createElement('div'); list.className = 'vs-opts'
    options.forEach((opt) => {
      const row = document.createElement('div')
      row.className = 'vs-opt'
      row.setAttribute('data-f', '')
      row.setAttribute('role', 'button')
      const l = document.createElement('div'); l.className = 'l'
      const a1 = document.createElement('div'); a1.className = 'a1'; a1.textContent = opt.label
      const a2 = document.createElement('div'); a2.className = 'a2'; a2.textContent = opt.desc || ''
      l.appendChild(a1); l.appendChild(a2); row.appendChild(l)
      if (String(opt.value) === String(current)) {
        const tick = document.createElement('span'); tick.className = 'tick'; tick.innerHTML = svgIcon('M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z', 24)
        row.appendChild(tick)
      }
      row.addEventListener('click', (event) => {
        event.preventDefault(); event.stopPropagation()
        onPick(opt.value)
        closeDialog()
      })
      list.appendChild(row)
    })
    const hint = document.createElement('div'); hint.className = 'vs-dlg-hint'; hint.textContent = isTV ? 'Press OK on an option to apply it immediately. Back closes this panel.' : 'Click an option to apply it immediately. Esc closes this panel.'
    dlg.appendChild(h); dlg.appendChild(p); dlg.appendChild(list); dlg.appendChild(hint)
    bg.appendChild(dlg)
    screen.appendChild(bg)
    bg.addEventListener('click', (event) => { if (event.target === bg) closeDialog() })
    dialog = { bg }
    try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
    const v = window.__v
    const first = list.querySelector('.vs-opt')
    if (first && v && v.focus) setTimeout(() => v.focus(first), 0)
  }

  function glassNoteText() {
    const cap = (glassPerfLevel === 'lite' || glassLowPower) ? GLASS_LOW_BLUR : GLASS_MAX_BLUR
    const actual = prefs.glass ? Math.round(cap * (prefs.glassBlur / 100)) : 0
    let text = 'Glass ' + prefs.glassIntensity + '% sets the glass body tint, opacity and edge definition. '
      + 'Liquid ' + prefs.glassLiquid + '% sets the liquid sheen, specular highlights and colour richness. '
      + 'Blur ' + prefs.glassBlur + '% (' + actual + 'px) sets only the backdrop softness.'
    if (!glassBackdropSupported) text += ' Backdrop blur is not available on this renderer; the translucent fallback material is used.'
    if (glassPerfLevel === 'fallback') text += ' The performance guard switched to the fallback material.'
    else if (glassPerfLevel === 'lite') text += ' The performance guard reduced the maximum blur.'
    if (glassLastFps) text += ' Measured ' + glassLastFps + ' fps during the glass probe.'
    text += ' Video is never blurred; the player uses a translucent control panel.'
    return text
  }

  function renderGlassSection(host) {
    const section = document.createElement('div')
    section.className = 'vs-glass-section' + (prefs.glass ? '' : ' off')
    section.setAttribute('data-vs-glass-section', '1')

    const title = document.createElement('h2')
    title.textContent = 'Liquid Glass'
    section.appendChild(title)
    const intro = document.createElement('div')
    intro.className = 'vs-glass-intro'
    intro.textContent = 'A layered liquid-glass material for navigation, selectors, dialogs and player controls. Three independent percentage controls: Glass sets the body tint and opacity, Liquid sets sheen and highlights, Blur sets only the backdrop softness. Text, icons, channel logos and video stay sharp.'
    section.appendChild(intro)

    const card = document.createElement('div')
    card.className = 'vs-glass-card'

    const toggleRow = document.createElement('div')
    toggleRow.className = 'vs-glass-toggle'
    const toggleText = document.createElement('div')
    toggleText.className = 'l'
    const toggleTitle = document.createElement('div'); toggleTitle.className = 'a1'; toggleTitle.textContent = 'Liquid Glass'
    const toggleDesc = document.createElement('div'); toggleDesc.className = 'a2'; toggleDesc.textContent = 'Clear-to-tinted material with three independent % controls: Glass, Liquid and Blur'
    toggleText.appendChild(toggleTitle); toggleText.appendChild(toggleDesc)
    toggleRow.appendChild(toggleText)
    const state = document.createElement('span')
    state.className = 'vs-glass-state'
    state.textContent = prefs.glass ? 'ON' : 'OFF'
    toggleRow.appendChild(state)
    const sw = document.createElement('div')
    sw.className = 'vs-switch' + (prefs.glass ? ' on' : '')
    sw.setAttribute('aria-hidden', 'true')
    toggleRow.setAttribute('data-f', '')
    toggleRow.setAttribute('role', 'switch')
    toggleRow.setAttribute('aria-checked', prefs.glass ? 'true' : 'false')
    toggleRow.setAttribute('aria-label', 'Liquid Glass')
    toggleRow.addEventListener('vfocus', () => { try { toggleRow.scrollIntoView({ block: 'nearest' }) } catch { /* ignore */ } })
    toggleRow.addEventListener('click', (event) => {
      event.preventDefault(); event.stopPropagation()
      prefs.glass = !prefs.glass
      if (prefs.glass) { glassPerfLevel = 'normal'; glassProbed = false; glassLastFps = 0 }
      savePrefs({ glass: prefs.glass })
      if (prefs.glass) scheduleGlassProbe()
      refreshAppearanceRows()
      toast('Liquid Glass ' + (prefs.glass ? 'enabled' : 'disabled'))
    })
    toggleRow.appendChild(sw)
    card.appendChild(toggleRow)

    let note = null
    let sampleMeta = null
    const updateNote = () => { if (note) note.textContent = glassNoteText() }
    const updatePreviewMeta = () => {
      if (sampleMeta) sampleMeta.textContent = 'Glass ' + prefs.glassIntensity + '%  \u00b7  Liquid ' + prefs.glassLiquid + '%  \u00b7  Blur ' + prefs.glassBlur + '%'
    }

    const addControl = (key, label, help, value, max) => {
      const control = document.createElement('div')
      control.className = 'vs-glass-control'
      const head = document.createElement('div')
      head.className = 'vs-glass-blur-head'
      const headLabel = document.createElement('div'); headLabel.className = 'a1'; headLabel.textContent = label
      const headValue = document.createElement('span'); headValue.className = 'vs-glass-blur-value'; headValue.textContent = value + '%'
      head.appendChild(headLabel); head.appendChild(headValue)
      control.appendChild(head)
      const helper = document.createElement('div'); helper.className = 'vs-glass-help'; helper.textContent = help
      control.appendChild(helper)
      const range = document.createElement('input')
      range.className = 'vs-range'
      range.type = 'range'
      range.min = '0'; range.max = String(max); range.step = '1'
      range.value = String(value)
      range.disabled = !prefs.glass
      range.setAttribute('aria-label', label)
      range.setAttribute('aria-valuetext', value + '%')
      if (!range.disabled) range.setAttribute('data-f', '')
      range.addEventListener('vfocus', () => {
        try { range.scrollIntoView({ block: 'nearest' }) } catch { /* ignore */ }
        try { range.setAttribute('aria-valuetext', range.value + '%') } catch { /* ignore */ }
      })
      range.addEventListener('input', () => {
        const next = Number(range.value)
        headValue.textContent = next + '%'
        range.setAttribute('aria-valuetext', next + '%')
        savePrefs({ [key]: next })
        updatePreviewMeta()
        updateNote()
      })
      range.addEventListener('keydown', (event) => {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
          event.stopPropagation()
        }
      }, true)
      control.appendChild(range)
      const marks = document.createElement('div')
      marks.className = 'vs-glass-marks'
      ;['0%', '20%', '40%', '60%', '80%', '100%'].forEach((text) => {
        const mark = document.createElement('span'); mark.textContent = text; marks.appendChild(mark)
      })
      control.appendChild(marks)
      card.appendChild(control)
      return control
    }

    addControl('glassIntensity', 'Glass',
      'Controls the glass body: tint, surface opacity and edge definition.', prefs.glassIntensity, 100)
    addControl('glassLiquid', 'Liquid',
      'Controls the liquid finish: sheen, specular highlights and colour richness.', prefs.glassLiquid, 100)
    addControl('glassBlur', 'Blur',
      'Controls how softly the content behind the glass is blurred (max 32px).', prefs.glassBlur, 100)

    const previewLabel = document.createElement('div')
    previewLabel.className = 'vs-glass-help'
    previewLabel.style.marginTop = '18px'
    previewLabel.style.letterSpacing = '.10em'
    previewLabel.textContent = 'MATERIAL PREVIEW'
    card.appendChild(previewLabel)

    const preview = document.createElement('div')
    preview.className = 'vs-glass-preview'
    const artA = document.createElement('div'); artA.className = 'art-card art-a'; preview.appendChild(artA)
    const artB = document.createElement('div'); artB.className = 'art-card art-b'; preview.appendChild(artB)
    const artC = document.createElement('div'); artC.className = 'art-card art-c'; preview.appendChild(artC)
    const artLogo = document.createElement('div'); artLogo.className = 'art-logo'; preview.appendChild(artLogo)
    const line1 = document.createElement('div'); line1.className = 'art-line'; line1.style.top = '134px'; line1.style.width = '170px'; preview.appendChild(line1)
    const line2 = document.createElement('div'); line2.className = 'art-line'; line2.style.top = '154px'; line2.style.width = '112px'; preview.appendChild(line2)
    const sample = document.createElement('div')
    sample.className = 'vs-glass-sample'
    const sampleTitle = document.createElement('div'); sampleTitle.className = 'vs-sample-title'; sampleTitle.textContent = 'LUCIFER'
    sampleMeta = document.createElement('div'); sampleMeta.className = 'vs-sample-meta'
    sample.appendChild(sampleTitle); sample.appendChild(sampleMeta)
    preview.appendChild(sample)
    card.appendChild(preview)

    note = document.createElement('div')
    note.className = 'vs-glass-note'
    note.textContent = glassNoteText()
    card.appendChild(note)
    section.appendChild(card)
    host.appendChild(section)
    updatePreviewMeta()
    return section
  }

  function appearanceRows(host) {
    if (!host) return
    const oldGlass = host.querySelector('[data-vs-glass-section]')
    if (oldGlass) oldGlass.remove()
    const f = FAMILIES[prefs.family] || FAMILIES['sf-pro']
    const fi = familyInfo(prefs.family)
    const rowData = [
      { key: 'family', label: 'Font Family', desc: 'Interface typeface', value: f.label + (fi.installed ? '' : ' (fallback)') },
      { key: 'style', label: 'Font Style', desc: 'Normal, SemiBold, Bold or Italic', value: (STYLES[prefs.style] || STYLES.normal).label },
      { key: 'size', label: 'Font Size', desc: 'Typography scale, fixed 1920x1080 canvas', value: prefs.size + '%' },
      { key: 'theme', label: 'Theme', desc: 'Dark Mode keeps the original LUCIFER look', value: prefs.theme === 'light' ? 'Light Mode' : 'Dark Mode' },
      { key: 'keys', label: isTV ? 'Player controls' : 'Keyboard Shortcuts', desc: isTV ? 'Remote and Magic Remote reference' : 'Player and navigation reference', value: 'View' },
      { key: 'reset', label: 'Reset Appearance', desc: 'Restore SF Pro, Normal, 100%, Dark Mode and Glass On (60/60/50)', value: '' },
    ]
    rowData.forEach((d) => {
      let row = host.querySelector('[data-vs-row="' + d.key + '"]')
      if (!row) {
        row = document.createElement('div')
        row.className = 'srow'
        row.setAttribute('data-f', '')
        row.setAttribute('data-vs-row', d.key)
        row.innerHTML = '<div class="l"><div class="lb p"></div><div class="ds s"></div></div><div class="v s"></div><span class="chev m">' + svgIcon(ICON.right, 18) + '</span>'
        row.addEventListener('click', () => openAppearanceDialog(d.key))
        row.addEventListener('vfocus', () => { try { row.scrollIntoView({ block: 'nearest' }) } catch { /* ignore */ } })
        host.appendChild(row)
      }
      row.querySelector('.lb').textContent = d.label
      row.querySelector('.ds').textContent = d.desc
      const value = row.querySelector('.v')
      value.textContent = d.value
      value.style.display = d.value ? '' : 'none'
    })
    const glassSection = renderGlassSection(host)
    const themeRow = host.querySelector('[data-vs-row="theme"]')
    if (themeRow) themeRow.after(glassSection)
  }
  function openAppearanceDialog(key) {
    if (key === 'family') {
      openOptionDialog('Font Family', 'SF fonts are used when installed; Windows-safe fallbacks are used otherwise. No fonts are bundled.', Object.keys(FAMILIES).map((id) => {
        const f = FAMILIES[id]; const info = familyInfo(id)
        return { value: id, label: f.label, desc: f.desc + ' - ' + (info.installed ? 'installed' : 'fallback: ' + f.fallback) }
      }), prefs.family, (v) => { savePrefs({ family: v }); refreshAppearanceRows() })
    } else if (key === 'style') {
      openOptionDialog('Font Style', 'Applies to text across LUCIFER. Icons and channel artwork are untouched.', Object.keys(STYLES).map((id) => ({ value: id, label: STYLES[id].label, desc: STYLES[id].desc })), prefs.style, (v) => { savePrefs({ style: v }); refreshAppearanceRows() })
    } else if (key === 'size') {
      openOptionDialog('Font Size', 'Scales typography only. The 1920x1080 canvas and video imagery stay fixed.', SIZES.map((n) => ({ value: n, label: n + '%', desc: n === 100 ? 'Default size' : (n < 100 ? 'Smaller typography' : 'Larger typography') })), prefs.size, (v) => { savePrefs({ size: Number(v) }); refreshAppearanceRows() })
    } else if (key === 'theme') {
      openOptionDialog('Theme', 'Theme tokens update backgrounds, text, cards, dialogs, focus states and player controls. Channel logos keep their original colours.', Object.keys(THEMES).map((id) => ({ value: id, label: THEMES[id].label, desc: THEMES[id].desc })), prefs.theme, (v) => { savePrefs({ theme: v }); refreshAppearanceRows() })
    } else if (key === 'keys') {
      const opts = isTV ? [
        { value: 'ok', label: 'OK', desc: 'Play / pause, or activate the focused control' },
        { value: 'dpad', label: 'D-pad', desc: 'Show the player HUD and move between HUD buttons' },
        { value: 'ch', label: 'Up / Down · CH keys', desc: 'Open the channel list or switch channels' },
        { value: 'back', label: 'Back', desc: 'Close a panel, hide the HUD, then leave the player' },
        { value: 'audio', label: 'Mute button · volume bar', desc: 'OK mutes; on the volume bar Left / Right adjust in-app volume' },
        { value: 'pointer', label: 'Magic Remote pointer', desc: 'Hover cards and drag the seek and volume bars' },
      ] : [
        { value: 'space', label: 'Space', desc: 'Play / pause' },
        { value: 'left', label: 'Left / Right', desc: 'Seek 10 seconds when the stream supports seeking' },
        { value: 'f', label: 'F / F11', desc: 'Toggle fullscreen' },
        { value: 'esc', label: 'Escape', desc: 'Exit fullscreen first, then leave the player' },
        { value: 'm', label: 'M', desc: 'Mute / unmute' },
        { value: 'home', label: 'Home / End', desc: 'Seek to beginning / end when supported' },
      ]
      openOptionDialog(isTV ? 'Player Controls' : 'Keyboard Shortcuts', isTV ? 'The remote keeps its normal TV player behaviour. The glass HUD adds an audio mute button, an in-app volume bar and Magic Remote pointer seeking.' : 'Player shortcuts are active only while the player is open and never intercept text inputs.', opts, '', () => {})
    } else if (key === 'reset') {
      prefs = Object.assign({}, DEFAULT_PREFS)
      glassPerfLevel = 'normal'
      glassProbed = false
      glassLastFps = 0
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch {}
      applyAppearance(); refreshAppearanceRows(); toast('Appearance reset')
    }
  }
  function refreshAppearanceRows() {
    if (!appearanceScreenEl) return
    const host = appearanceScreenEl.querySelector('.vs-appearance-rows')
    if (!host) return
    const focused = host.querySelector('.focus')
    let restore = ''
    if (focused) {
      const rowKey = focused.getAttribute('data-vs-row')
      if (rowKey) restore = '[data-vs-row="' + rowKey + '"]'
      else if (focused.classList.contains('vs-switch') || focused.classList.contains('vs-glass-toggle')) restore = '.vs-glass-toggle'
      else if (focused.classList.contains('vs-range')) {
        const idx = Array.from(host.querySelectorAll('.vs-range')).indexOf(focused)
        if (idx >= 0) restore = 'range:' + idx
      }
    }
    appearanceRows(host)
    const summary = $('.set-main [data-vs-appearance-row] .v')
    if (summary) summary.textContent = appearanceSummary()
    if (restore && !dialog && window.__v && window.__v.focus) {
      try {
        let el = restore.indexOf('range:') === 0
          ? host.querySelectorAll('.vs-range')[Number(restore.slice(6))]
          : host.querySelector(restore)
        if (el && el.disabled) el = host.querySelector('.vs-switch')
        if (el) window.__v.focus(el)
      } catch { /* ignore */ }
    }
  }

  function settingsNavItem(label, iconPath, onClick, active) {
    const item = document.createElement('div')
    item.className = 'sitem' + (active ? ' on' : '')
    item.setAttribute('data-f', '')
    item.innerHTML = (iconPath ? svgIcon(iconPath, 26) : '') + '<span>' + label + '</span><span class="chev">' + svgIcon(ICON.right, 18) + '</span>'
    item.addEventListener('click', onClick)
    return item
  }
  function appearanceScreen() {
    const root = document.createElement('div')
    root.className = 'screen vs-appearance-screen'
    appearanceScreenEl = root
    const side = document.createElement('div'); side.className = 'set-side'; root.appendChild(side)
    const back = document.createElement('div'); back.className = 'backp'; back.setAttribute('data-f', '')
    back.innerHTML = svgIcon(ICON.back, 20) + 'Home'
    back.addEventListener('click', () => { if (window.__v) window.__v.App.go('home') })
    root.appendChild(back)
    const nav = document.createElement('div'); nav.className = 'set-nav'
    const h1 = document.createElement('h1'); h1.textContent = 'Settings'; nav.appendChild(h1)
    nav.appendChild(settingsNavItem('Library', 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z', () => window.__v.App.go('settings'), false))
    nav.appendChild(settingsNavItem('Appearance', ICON.palette, () => {}, true))
    nav.appendChild(settingsNavItem('Startup', ICON.play, () => window.__v.App.go('settings', { cat: 1 }), false))
    nav.appendChild(settingsNavItem('Account', 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z', () => window.__v.App.go('settings', { cat: 2 }), false))
    nav.appendChild(settingsNavItem('About', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z', () => window.__v.App.go('settings', { cat: 3 }), false))
    root.appendChild(nav)
    const main = document.createElement('div'); main.className = 'set-main'
    const title = document.createElement('h1'); title.textContent = 'Appearance'
    const intro = document.createElement('div'); intro.className = 'intro'; intro.textContent = isTV
      ? 'Personalise LUCIFER on this TV. Changes apply immediately and persist after restart. Liquid Glass is on by default with independent Glass, Liquid and Blur % controls. Use the remote D-pad: Left / Right adjust a focused slider, Up / Down move between controls.'
      : 'Personalise LUCIFER Desktop. Changes apply immediately and persist after restart. Liquid Glass is on by default with independent Glass, Liquid and Blur % controls. The 1920x1080 canvas stays fixed and channel artwork is never filtered or recoloured.'
    const rows = document.createElement('div'); rows.className = 'vs-appearance-rows'
    main.appendChild(title); main.appendChild(intro); main.appendChild(rows)
    root.appendChild(main)
    return {
      el: root,
      mount() {
        appearanceRows(rows)
        setTimeout(() => {
          const first = root.querySelector('.srow')
          if (first && window.__v && window.__v.focus) window.__v.focus(first)
        }, 0)
      },
      unmount() { closeDialog(); appearanceScreenEl = null },
      onBack() { if (dialog) { closeDialog(); return true } if (window.__v) window.__v.App.go('settings'); return true },
      onKey(k) { if (k && k.type === 'back' && dialog) { closeDialog(); return true } return false },
    }
  }

  /* ------------------------------------------------------------------ *
   *  StreamBox source manager (select, rename, replace ID, remove, add)
   * ------------------------------------------------------------------ */
  const SOURCES_KEY = 'vistaar.desktop.sources.v1'
  const SRC_EDIT_ICON = 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z'
  const SRC_TRASH_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z'
  const SRC_PLUS_ICON = 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z'
  const SRC_CHECK_ICON = 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'
  let srcUi = null
  let srcEditUi = null
  let srcReloadToken = 0

  function normalizeSourceUri(value) {
    const s = String(value == null ? '' : value).trim()
    if (!s) return ''
    let m = /^([0-9a-fA-F]{32})$/.exec(s)
    if (m) return 'streambox://open/' + m[1].toLowerCase()
    m = /^streambox:\/\/open\/([0-9a-fA-F]{32})\/?$/i.exec(s)
    if (m) return 'streambox://open/' + m[1].toLowerCase()
    if (/^https?:\/\/[^\s]+$/i.test(s) && s.length <= 2048) return s
    return ''
  }
  function isPlaylistUri(uri) { return /^https?:\/\//i.test(String(uri || '')) }
  function sourceShortUri(uri) {
    const s = String(uri || '')
    if (!isPlaylistUri(s)) return s.slice(-32)
    try {
      const u = new URL(s)
      const p = u.pathname && u.pathname !== '/' ? u.pathname : ''
      return (u.hostname + p + (u.search ? '?' + u.search.slice(1) : '')).slice(0, 46)
    } catch { return s.slice(0, 46) }
  }
  function cleanSourceName(value, fallback) {
    const s = String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 48)
    return s || fallback || 'Source'
  }
  function readSourceList() {
    const api = window.__vistaarSourceApi
    let live = []
    if (api && typeof api.list === 'function') { try { live = api.list() || [] } catch { live = [] } }
    return live.map((s) => ({
      id: String(s.id),
      name: cleanSourceName(s.name, 'Source'),
      uri: normalizeSourceUri(s.uri) || String(s.uri || ''),
    }))
  }
  function saveSourcePrefs(list) {
    try { localStorage.setItem(SOURCES_KEY, JSON.stringify(list)) } catch { /* private profile */ }
  }
  function pushSourceList(list) {
    const api = window.__vistaarSourceApi
    if (api && typeof api.setList === 'function') {
      try { api.setList(list.map((s) => ({ id: s.id, name: s.name, uri: s.uri }))) } catch { /* ignore */ }
    }
    saveSourcePrefs(list)
  }
  function sourceAvailable(id, Bt) {
    return !!(Bt && ((Bt.sources && Bt.sources[id]) || (id === 'main-streambox' && Bt.box)))
  }
  function syncMainSourceUri() {
    const v = window.__v
    if (!v || !v.store) return
    const list = readSourceList()
    const main = list.find((s) => s.id === 'main-streambox')
    const cur = normalizeSourceUri(v.store.playlistUrl)
    if (main && /^streambox:\/\//i.test(cur) && main.uri !== cur) {
      main.uri = cur
      pushSourceList(list)
    }
  }
  function nextSourceName(list) {
    const names = new Set((list || []).map((s) => String(s.name || '').toLowerCase()))
    let n = (list || []).length + 1
    let name = 'Source ' + n
    while (names.has(name.toLowerCase())) { n++; name = 'Source ' + n }
    return name
  }
  function sourceStatusText(s, Bt) {
    const short = sourceShortUri(s.uri)
    const kind = isPlaylistUri(s.uri) ? 'Playlist link' : 'StreamBox source'
    const state = sourceAvailable(s.id, Bt) ? kind : (Bt && Bt.loading ? 'Loading feed\u2026' : 'Unavailable right now')
    let htxt = ''
    try { htxt = typeof healthStatusText === 'function' ? healthStatusText(s.id) : '' } catch { htxt = '' }
    return state + '  \u00b7  ' + short + (htxt ? '  \u00b7  ' + htxt : '')
  }
  function updateSourceLabels() {
    const api = window.__vistaarSourceApi
    if (!api) return
    let label = ''
    try { label = api.label() } catch { return }
    $$('.col-cats .srccat').forEach((chip) => {
      const first = chip.firstElementChild
      if (first && first.textContent.trim() === 'Source') {
        const n = chip.querySelector('.n')
        if (n) n.textContent = label
      }
    })
    const rowValue = $('[data-vistaar-sources] .v')
    if (rowValue) rowValue.textContent = label
  }
  async function refreshManagedSources() {
    const v = window.__v
    const Bt = v && v.Free
    if (!Bt || !readSourceList().length) { updateSourceLabels(); return }
    const token = ++srcReloadToken
    for (let i = 0; i < 30 && Bt.loading; i++) await new Promise((r) => setTimeout(r, 250))
    if (token !== srcReloadToken) return
    // Bt.load(true, ...) tries a fresh resolve/feed first and falls back to the
    // feed already cached in localStorage when the provider token is briefly
    // unavailable. Bt.refreshStreamBox() is fresh-only and would drop those
    // sources, so source edits use the cached-fallback loader instead. The
    // patched API reload also notifies the app catalogue (Hs) so the merged
    // lists redraw after the feeds arrive.
    try {
      const api = window.__vistaarSourceApi
      if (api && typeof api.reload === 'function') api.reload()
      else Bt.load(true, () => {})
    } catch { /* reported through the source rows */ }
    setTimeout(() => { if (token === srcReloadToken && srcUi && srcUi.refresh) srcUi.refresh() }, 90)
    await new Promise((resolve) => {
      let waited = 0
      const tick = () => {
        if (token !== srcReloadToken) { resolve(); return }
        if (!Bt.loading || waited >= 45000) { resolve(); return }
        waited += 200
        setTimeout(tick, 200)
      }
      setTimeout(tick, 250)
    })
    if (token !== srcReloadToken) return
    updateSourceLabels()
    if (srcUi && srcUi.refresh) srcUi.refresh()
    toast(Bt.error ? 'Sources updated: ' + Bt.error : 'Sources updated')
  }
  function applyManagedSourceList(nextList, focusKey) {
    const v = window.__v
    const Bt = v && v.Free
    const he = v && v.store
    const prev = readSourceList()
    const prevById = new Map(prev.map((s) => [s.id, s]))
    const nextById = new Map(nextList.map((s) => [s.id, s]))
    let structural = prev.length !== nextList.length
    prev.forEach((s) => { const n = nextById.get(s.id); if (!n || n.uri !== s.uri) structural = true })
    nextList.forEach((s) => { if (!prevById.has(s.id)) structural = true })
    pushSourceList(nextList)
    if (!v || !Bt || !he) return
    const main = nextList.find((s) => s.id === 'main-streambox')
    const streamOn = /^streambox:\/\/open\//i.test(String(he.playlistUrl || ''))
    if (nextList.length) {
      he.playlistUrl = main ? main.uri : nextList[0].uri
    } else if (streamOn) {
      he.playlistUrl = typeof Bt.normalUrl === 'function' ? Bt.normalUrl() : (he.freeBaseUrl || '')
    }
    if (structural) {
      Bt.sources = {}
      Bt.box = null
    }
    try { Bt.publish() } catch { /* best effort before the fresh feeds arrive */ }
    updateSourceLabels()
    if (srcUi && srcUi.refresh) srcUi.refresh(focusKey)
    if (structural && nextList.length) {
      toast('Refreshing sources\u2026')
      refreshManagedSources()
    } else if (structural && !nextList.length) {
      toast('All sources removed')
    }
  }
  function dialogButton(label, cls, key, onClick) {
    const b = document.createElement('div')
    b.className = 'btn' + (cls ? ' ' + cls : '')
    b.setAttribute('data-f', '')
    b.setAttribute('role', 'button')
    if (key) b.setAttribute('data-vs-key', key)
    b.textContent = label
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(e) })
    return b
  }
  function closeSourceEdit(restoreFocus) {
    const ed = srcEditUi
    if (!ed) return
    srcEditUi = null
    if (ed.bg && ed.bg.parentNode) ed.bg.parentNode.removeChild(ed.bg)
    if (srcUi) {
      try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(srcUi.bg) } catch { /* ignore */ }
      if (restoreFocus !== false) {
        const target = (ed.beforeFocus && srcUi.dlg.contains(ed.beforeFocus)) ? ed.beforeFocus : srcUi.dlg.querySelector('[data-f]')
        try { if (target && window.__v && window.__v.focus) window.__v.focus(target) } catch { /* ignore */ }
      }
    }
  }
  function closeSourceManager(restoreFocus) {
    if (srcEditUi) closeSourceEdit(false)
    const ui = srcUi
    if (!ui) return
    srcUi = null
    clearTimeout(ui.state.pendingTimer)
    if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg)
    try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope($('.screen') || document) } catch { /* ignore */ }
    if (restoreFocus !== false && ui.state.prevFocus && document.contains(ui.state.prevFocus)) {
      try { window.__v.focus(ui.state.prevFocus) } catch { /* ignore */ }
    }
    updateSourceLabels()
  }
  function applySourceSelection() {
    const ui = srcUi
    if (!ui) return
    const st = ui.state
    const ids = st.list.map((s) => s.id).filter((id) => st.selected.indexOf(id) >= 0)
    const chosen = (!st.allMode && ids.length && ids.length !== st.list.length) ? ids.join(',') : 'all'
    const after = st.after
    closeSourceManager()
    const api = window.__vistaarSourceApi
    if (api && api.apply) { try { api.apply(chosen) } catch { /* ignore */ } }
    if (after) { try { after() } catch { /* ignore */ } }
    updateSourceLabels()
  }
  function openSourceEditor(source, mode) {
    if (!srcUi) return
    if (srcEditUi) closeSourceEdit(false)
    const ui = srcUi
    const isEdit = mode === 'edit' && !!source
    const beforeFocus = ui.dlg.querySelector('.focus')
    const bg = document.createElement('div')
    bg.className = 'dlg-bg vs-dlg vs-srcedit-bg'
    const dlg = document.createElement('div')
    dlg.className = 'dlg srcdlg vs-srcedit' + (isTV ? ' tv' : '')

    const title = document.createElement('h3')
    title.textContent = isEdit ? 'Edit StreamBox source' : 'Add StreamBox source'
    const lead = document.createElement('div')
    lead.className = 'lead'
    lead.textContent = isTV
      ? (isEdit
        ? 'Choose Title or Link, type with the on-screen keyboard, then select Save changes. Changing the link reloads its channels.'
        : 'Choose Title or Link, type with the on-screen keyboard, then select Add Source. Title is optional.')
      : (isEdit
        ? 'Rename this source or replace its link. Changing the link reloads its channels after saving. Ctrl+V paste works in both fields.'
        : 'Give the new source a title and paste an M3U/M3U8/PHP playlist URL, a StreamBox link or its 32-character token.')

    const f1 = document.createElement(isTV ? 'div' : 'label'); f1.className = 'vs-field'
    const l1 = document.createElement('span'); l1.className = 'vs-flabel'; l1.textContent = 'Title'
    const in1 = document.createElement('input')
    in1.className = 'vs-text-input'; in1.type = 'text'; in1.maxLength = 48
    in1.spellcheck = false; in1.autocomplete = 'off'; in1.placeholder = 'e.g. PlugX JIO TV'
    in1.value = isEdit ? source.name : ''
    f1.appendChild(l1); f1.appendChild(in1)

    const f2 = document.createElement(isTV ? 'div' : 'label'); f2.className = 'vs-field'
    const l2 = document.createElement('span'); l2.className = 'vs-flabel'; l2.textContent = 'Playlist URL / StreamBox link'
    const in2 = document.createElement('input')
    in2.className = 'vs-text-input mono'; in2.type = 'text'; in2.maxLength = 2048
    in2.spellcheck = false; in2.autocomplete = 'off'; in2.autocapitalize = 'off'
    in2.placeholder = 'https://\u2026.m3u | .m3u8 | .php or streambox://open/\u2026'
    in2.value = isEdit ? source.uri : ''
    f2.appendChild(l2); f2.appendChild(in2)

    const msg = document.createElement('div'); msg.className = 'vs-msg'
    const actions = document.createElement('div'); actions.className = 'vs-actions'
    const cancel = dialogButton('Cancel', 'ghost', 'edit-cancel', () => closeSourceEdit(true))
    const save = dialogButton(isEdit ? 'Save changes' : 'Add Source', '', 'edit-save', () => submit())
    actions.appendChild(cancel); actions.appendChild(save)

    // TV remote path: native text inputs cannot be driven by a standard D-pad,
    // so the TV package renders focusable field boxes plus a compact on-screen
    // keyboard inside the same dialog. A connected USB/Bluetooth keyboard also
    // types into whichever field is active.
    let tv = null
    const tvActiveInput = () => (tv && tv.active === 'name' ? in1 : in2)
    const tvAppend = (ch) => {
      if (!tv) return
      const target = tvActiveInput()
      const max = target === in1 ? 48 : 2048
      if (target.value.length >= max) return
      target.value += ch
      target.dispatchEvent(new Event('input', { bubbles: true }))
      tvPaint()
    }
    const tvBackspace = () => {
      if (!tv) return
      const target = tvActiveInput()
      target.value = String(target.value || '').slice(0, -1)
      target.dispatchEvent(new Event('input', { bubbles: true }))
      tvPaint()
    }
    const tvClear = () => {
      if (!tv) return
      tvActiveInput().value = ''
      tvActiveInput().dispatchEvent(new Event('input', { bubbles: true }))
      tvPaint()
    }
    const tvPaintActive = () => {
      if (!tv) return
      tv.box1.classList.toggle('active', tv.active === 'name')
      tv.box2.classList.toggle('active', tv.active === 'uri')
    }
    function tvPaint() {
      if (!tv) return
      const pairs = [
        [tv.box1, in1, 'Optional title — e.g. PlugX JIO TV'],
        [tv.box2, in2, 'https://… .m3u | .m3u8 | .php or streambox://open/…'],
      ]
      pairs.forEach(([box, input, placeholder]) => {
        const val = String(input.value || '')
        if (val) { if (box.textContent !== val) box.textContent = val; return }
        box.innerHTML = ''
        const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = placeholder
        box.appendChild(ph)
      })
      tvPaintActive()
    }
    function tvFocusField(which, moveFocus) {
      if (!tv) return
      tv.active = which === 'name' ? 'name' : 'uri'
      tvPaint()
      if (moveFocus) {
        const box = tv.active === 'name' ? tv.box1 : tv.box2
        try { if (window.__v && window.__v.focus) window.__v.focus(box) } catch { /* ignore */ }
      }
    }
    if (isTV) {
      in1.style.display = 'none'; in2.style.display = 'none'
      in1.tabIndex = -1; in2.tabIndex = -1
      const makeBox = (which, mono) => {
        const box = document.createElement('div')
        box.className = 'vs-tvfield' + (mono ? ' mono' : '')
        box.setAttribute('data-f', ''); box.setAttribute('role', 'textbox')
        box.setAttribute('data-vs-key', 'field:' + which)
        box.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation()
          if (tv) { tv.active = which === 'name' ? 'name' : 'uri'; tvPaint() }
        })
        box.addEventListener('vfocus', () => {
          if (tv) { tv.active = which === 'name' ? 'name' : 'uri'; tvPaintActive() }
        })
        return box
      }
      const box1 = makeBox('name', false)
      const box2 = makeBox('uri', true)
      f1.appendChild(box1); f2.appendChild(box2)
      const kb = document.createElement('div'); kb.className = 'vs-tvkb'
      const makeKey = (label, action, cls, name) => {
        const key = document.createElement('div')
        key.className = 'vs-tvkb-key' + (cls ? ' ' + cls : '')
        key.setAttribute('data-f', ''); key.setAttribute('role', 'button')
        key.setAttribute('data-vs-key', 'key:' + name)
        key.textContent = label
        key.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); action() })
        return key
      }
      const addRow = (keys) => {
        const row = document.createElement('div'); row.className = 'vs-tvkb-row'
        keys.forEach((k) => row.appendChild(k)); kb.appendChild(row)
      }
      ;[
        '1234567890'.split(''),
        'QWERTYUIOP'.split(''),
        'ASDFGHJKL'.split(''),
        ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '-', '_', '.', '/', ':'],
        ['?', '&', '=', '%', '+', '#', '@', '~', ',', ';'],
      ].forEach((chars, ri) => addRow(chars.map((ch) => makeKey(ch, () => tvAppend(ch), '', 'ch' + ri + ':' + ch))))
      addRow([
        makeKey('Space', () => tvAppend(' '), 'wide', 'space'),
        makeKey('Backspace', () => tvBackspace(), 'wide', 'back'),
        makeKey('Clear', () => tvClear(), 'wide', 'clear'),
      ])
      tv = {
        active: isEdit ? 'name' : 'uri',
        box1, box2, kb,
        appendChar: tvAppend,
        backspace: tvBackspace,
      }
      tvPaint()
      dlg.appendChild(title); dlg.appendChild(lead); dlg.appendChild(f1); dlg.appendChild(f2)
      dlg.appendChild(kb); dlg.appendChild(msg); dlg.appendChild(actions)
    } else {
      dlg.appendChild(title); dlg.appendChild(lead); dlg.appendChild(f1); dlg.appendChild(f2); dlg.appendChild(msg); dlg.appendChild(actions)
    }
    bg.appendChild(dlg)

    function submit() {
      const name = cleanSourceName(in1.value, isEdit ? source.name : nextSourceName(ui.state.list))
      const uri = normalizeSourceUri(in2.value)
      if (!uri) {
        msg.textContent = 'Enter an http(s):// playlist URL, a streambox://open/\u2026 link or its 32-character token.'
        msg.classList.add('err')
        if (tv) tvFocusField('uri', true)
        else { in2.focus(); in2.select() }
        return
      }
      const dup = ui.state.list.find((s) => s.uri === uri && (!isEdit || s.id !== source.id))
      if (dup) {
        msg.textContent = 'That link is already used by "' + dup.name + '".'
        msg.classList.add('err')
        if (tv) tvFocusField('uri', true)
        else { in2.focus(); in2.select() }
        return
      }
      msg.textContent = ''; msg.classList.remove('err')
      let nextList
      let focusKey
      if (isEdit) {
        nextList = ui.state.list.map((s) => s.id === source.id ? { id: s.id, name, uri } : s)
        focusKey = 'edit:' + source.id
      } else {
        let id = 'src-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)
        while (ui.state.list.some((s) => s.id === id)) id += 'x'
        nextList = ui.state.list.concat([{ id, name, uri }])
        focusKey = 'row:' + id
      }
      ui.state.list = nextList
      closeSourceEdit(false)
      applyManagedSourceList(nextList, focusKey)
      toast(isEdit ? 'Source saved' : 'Source added')
    }

    in1.__vsEnter = submit
    in2.__vsEnter = submit
    in1.__vsEscape = () => closeSourceEdit(true)
    in2.__vsEscape = () => closeSourceEdit(true)
    const clearMsg = () => { if (msg.textContent) { msg.textContent = ''; msg.classList.remove('err') } }
    in1.addEventListener('input', clearMsg)
    in2.addEventListener('input', clearMsg)

    const host = ui.bg.parentNode || $('.screen') || document.getElementById('app')
    if (host) host.appendChild(bg)
    bg.addEventListener('click', (e) => { if (e.target === bg) closeSourceEdit(true) })
    srcEditUi = { bg, dlg, beforeFocus, source: isEdit ? source : null, mode: isEdit ? 'edit' : 'add', tv }
    try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
    setTimeout(() => {
      if (tv) {
        try { if (window.__v && window.__v.focus) window.__v.focus(tv.active === 'name' ? tv.box1 : tv.box2) } catch { /* ignore */ }
        return
      }
      try { in1.focus(); if (isEdit) in1.select() } catch { /* ignore */ }
    }, 30)
  }
  function openSourceManager(after) {
    const v = window.__v
    if (!v || !v.Free) return
    if (srcEditUi) closeSourceEdit(false)
    if (srcUi) closeSourceManager(false)
    syncMainSourceUri()
    const screen = $('.screen')
    if (!screen) return
    const Bt = v.Free
    const prevFocus = (typeof v.focused === 'function' && v.focused()) || null
    const list = readSourceList()
    const validIds = new Set(list.map((s) => s.id))
    const selected = String(Bt.srcSel || 'all').split(',').map((x) => x.trim()).filter((id) => id && id !== 'all' && validIds.has(id))
    const state = {
      list,
      selected,
      allMode: selected.length === 0,
      after: typeof after === 'function' ? after : null,
      prevFocus,
      pendingRemove: '',
      pendingTimer: 0,
    }

    const bg = document.createElement('div')
    bg.className = 'dlg-bg vs-dlg vs-srcmgr-bg'
    const dlg = document.createElement('div')
    dlg.className = 'dlg srcdlg vs-srcmgr'
    const h = document.createElement('h3'); h.textContent = 'StreamBox sources'
    const lead = document.createElement('div'); lead.className = 'lead'
    lead.textContent = 'Tick the sources to merge, then Apply. Edit renames a source or replaces its link; Remove deletes it; Add Source accepts an M3U/M3U8/PHP playlist URL, a StreamBox link or 32-character token.'
    const listEl = document.createElement('div'); listEl.className = 'vs-src-list'
    const emptyEl = document.createElement('div'); emptyEl.className = 'vs-src-empty'
    emptyEl.style.marginTop = '8px'
    emptyEl.textContent = 'No sources are configured. Add a playlist URL or StreamBox link to restore channels.'
    const foot = document.createElement('div'); foot.className = 'vs-src-foot'
    const addBtn = document.createElement('div'); addBtn.className = 'btn vs-addbtn'
    addBtn.setAttribute('data-f', ''); addBtn.setAttribute('role', 'button'); addBtn.setAttribute('data-vs-key', 'add')
    addBtn.innerHTML = svgIcon(SRC_PLUS_ICON, 22) + '<span>Add Source</span>'
    addBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openSourceEditor(null, 'add') })
    const spacer = document.createElement('div'); spacer.className = 'vs-src-spacer'
    const cancelBtn = dialogButton('Cancel', 'ghost', 'cancel', () => closeSourceManager())
    const applyBtn = dialogButton('Apply', '', 'apply', () => applySourceSelection())
    foot.appendChild(addBtn); foot.appendChild(spacer); foot.appendChild(cancelBtn); foot.appendChild(applyBtn)
    dlg.appendChild(h); dlg.appendChild(lead); dlg.appendChild(listEl); dlg.appendChild(emptyEl); dlg.appendChild(foot)
    bg.appendChild(dlg)
    screen.appendChild(bg)
    bg.addEventListener('click', (e) => { if (e.target === bg) closeSourceManager() })

    let rowRefs = []
    const findByKey = (key) => {
      if (!key) return null
      const nodes = dlg.querySelectorAll('[data-vs-key]')
      for (let i = 0; i < nodes.length; i++) if (nodes[i].getAttribute('data-vs-key') === key) return nodes[i]
      return null
    }
    const disarmRemove = () => {
      clearTimeout(state.pendingTimer)
      const id = state.pendingRemove
      state.pendingRemove = ''
      if (!id) return
      const btn = findByKey('remove:' + id)
      if (btn) {
        btn.classList.remove('confirm')
        const sp = btn.querySelector('span:last-child')
        if (sp) sp.textContent = 'Remove'
      }
    }
    const paint = () => {
      const ids = state.list.map((s) => s.id)
      state.selected = state.selected.filter((id) => ids.indexOf(id) >= 0)
      state.allMode = !state.selected.length
      const allOn = state.allMode || state.selected.length === ids.length
      rowRefs.forEach((r) => {
        const on = r.id === '*' ? allOn : (state.allMode || state.selected.indexOf(r.id) >= 0)
        r.el.classList.toggle('on', on)
        r.el.setAttribute('aria-checked', on ? 'true' : 'false')
        r.box.innerHTML = on ? svgIcon(SRC_CHECK_ICON, 18) : ''
      })
    }
    const armRemove = (btn, s) => {
      if (state.pendingRemove === s.id) {
        disarmRemove()
        const idx = state.list.findIndex((x) => x.id === s.id)
        const next = state.list.filter((x) => x.id !== s.id)
        state.list = next
        state.selected = state.selected.filter((id) => id !== s.id)
        let focusKey = 'row:*'
        if (next.length) {
          const neighbor = next[Math.min(Math.max(idx, 0), next.length - 1)]
          focusKey = 'row:' + neighbor.id
        } else {
          focusKey = 'add'
        }
        applyManagedSourceList(next, focusKey)
        toast('Removed ' + s.name)
        return
      }
      disarmRemove()
      state.pendingRemove = s.id
      btn.classList.add('confirm')
      const sp = btn.querySelector('span:last-child')
      if (sp) sp.textContent = 'Confirm?'
      state.pendingTimer = setTimeout(() => { if (state.pendingRemove === s.id) disarmRemove() }, 3500)
    }
    const sourceRow = (s) => {
      const row = document.createElement('div')
      row.className = 'vs-srcrow'
      // The selectable part is its own focus target. Keeping Edit / Remove as
      // siblings (not nested inside the checkbox target) lets TV spatial
      // navigation move Right from the row onto Edit and Remove.
      const main = document.createElement('div'); main.className = 'vs-src-main'
      main.setAttribute('data-f', '')
      main.setAttribute('role', 'checkbox')
      main.setAttribute('data-vs-key', 'row:' + s.id)
      const box = document.createElement('span'); box.className = 'vs-src-box'
      const info = document.createElement('div'); info.className = 'vs-src-info'
      const name = document.createElement('div'); name.className = 'vs-src-name'; name.textContent = s.name
      const sub = document.createElement('div'); sub.className = 'vs-src-sub'; sub.textContent = sourceStatusText(s, Bt)
      info.appendChild(name); info.appendChild(sub)
      main.appendChild(box); main.appendChild(info)
      main.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation()
        disarmRemove()
        if (state.allMode || !state.selected.length) state.selected = [s.id]
        else {
          const at = state.selected.indexOf(s.id)
          if (at >= 0) state.selected.splice(at, 1)
          else state.selected.push(s.id)
        }
        paint()
      })
      const edit = document.createElement('div')
      edit.className = 'vs-src-act'
      edit.setAttribute('data-f', ''); edit.setAttribute('role', 'button')
      edit.setAttribute('title', 'Edit title or replace playlist link')
      edit.setAttribute('data-vs-key', 'edit:' + s.id)
      edit.innerHTML = svgIcon(SRC_EDIT_ICON, 18) + '<span>' + ((typeof healthSourceBad === 'function' && healthSourceBad(s.id)) ? 'Replace ID' : 'Edit') + '</span>'
      edit.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); disarmRemove(); openSourceEditor(s, 'edit') })
      const remove = document.createElement('div')
      remove.className = 'vs-src-act danger'
      remove.setAttribute('data-f', ''); remove.setAttribute('role', 'button')
      remove.setAttribute('title', 'Remove this source')
      remove.setAttribute('data-vs-key', 'remove:' + s.id)
      remove.innerHTML = svgIcon(SRC_TRASH_ICON, 18) + '<span>Remove</span>'
      remove.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); armRemove(remove, s) })
      ;[main, edit, remove].forEach((el) => {
        el.addEventListener('vfocus', () => row.classList.add('row-focus'))
        el.addEventListener('vblur', () => row.classList.remove('row-focus'))
      })
      row.appendChild(main); row.appendChild(edit); row.appendChild(remove)
      return { id: s.id, el: row, main, box, edit, remove }
    }
    const renderRows = (focusKey) => {
      const active = dlg.querySelector('.focus')
      const activeInList = active && listEl.contains(active) ? active.getAttribute('data-vs-key') : ''
      const wanted = focusKey !== undefined ? focusKey : activeInList
      rowRefs = []
      listEl.innerHTML = ''
      const allRow = document.createElement('div')
      allRow.className = 'vs-srcrow'
      const allMain = document.createElement('div'); allMain.className = 'vs-src-main'
      allMain.setAttribute('data-f', ''); allMain.setAttribute('role', 'checkbox')
      allMain.setAttribute('data-vs-key', 'row:*')
      const allBox = document.createElement('span'); allBox.className = 'vs-src-box'
      const allInfo = document.createElement('div'); allInfo.className = 'vs-src-info'
      const allName = document.createElement('div'); allName.className = 'vs-src-name'; allName.textContent = 'All Sources (Merged)'
      const allSub = document.createElement('div'); allSub.className = 'vs-src-sub'
      allSub.textContent = state.list.length ? 'Every configured source (' + state.list.length + ')' : 'No sources configured'
      allInfo.appendChild(allName); allInfo.appendChild(allSub)
      allMain.appendChild(allBox); allMain.appendChild(allInfo)
      allMain.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); disarmRemove(); state.selected = []; paint() })
      allMain.addEventListener('vfocus', () => allRow.classList.add('row-focus'))
      allMain.addEventListener('vblur', () => allRow.classList.remove('row-focus'))
      allRow.appendChild(allMain)
      rowRefs.push({ id: '*', el: allRow, box: allBox })
      listEl.appendChild(allRow)
      state.list.forEach((s) => {
        const r = sourceRow(s)
        rowRefs.push(r)
        listEl.appendChild(r.el)
      })
      emptyEl.style.display = state.list.length ? 'none' : ''
      paint()
      if (wanted) {
        const target = findByKey(wanted) || (focusKey !== undefined ? (findByKey('row:*') || findByKey('add')) : null)
        if (target) { try { if (v.focus) v.focus(target) } catch { /* ignore */ } }
      }
    }

    const ui = {
      bg, dlg, state,
      refresh(focusKey) { renderRows(focusKey) },
    }
    srcUi = ui
    renderRows('row:*')
    try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
    try { const first = findByKey('row:*'); if (first && v.focus) v.focus(first) } catch { /* ignore */ }
  }
  function initSourceManager() {
    const api = window.__vistaarSourceApi
    if (!api || api.__vsManaged) return
    api.__vsManaged = true
    api.open = function (after) { openSourceManager(after) }
  }

  /* ------------------------------------------------------------------ *
   *  Auto-update popup (Later / Update) + Settings "Check for updates"
   * ------------------------------------------------------------------ */
  let desktopVersion = ''
  let updateMask = null
  let updateInfo = null
  let updateDownloading = false
  let updateKeyHandler = null
  let updateButtons = []
  let updateActive = 0
  let updateEls = null

  function updateCss() {
    if (document.getElementById('vs-update-style')) return
    const st = document.createElement('style')
    st.id = 'vs-update-style'
    st.textContent = [
      '#vs-update-mask{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.62);font-family:inherit;color:#f4f4f5;backdrop-filter:blur(4px)}',
      '#vs-update-mask .vs-update-card{width:min(780px,76vw);max-height:84vh;overflow:auto;background:linear-gradient(135deg,#141821,#0a0c11);border:1px solid rgba(255,255,255,.18);border-radius:26px;padding:36px 40px 32px;box-shadow:0 30px 90px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.12)}',
      '#vs-update-mask .vs-update-kicker{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#8ad9ff;margin-bottom:12px}',
      '#vs-update-mask h2{margin:0 0 12px;font-size:32px;line-height:1.12;font-weight:700;color:#f4f4f5}',
      '#vs-update-mask .vs-update-meta{font-size:15px;color:#a1a1aa;margin-bottom:18px}',
      '#vs-update-mask .vs-update-notes{font-size:16px;line-height:1.5;color:#d4d4d8;white-space:pre-wrap;word-break:break-word;margin-bottom:18px}',
      '#vs-update-mask .vs-update-status{font-size:14px;line-height:1.4;color:#fbbf24;min-height:20px;margin-bottom:16px}',
      '#vs-update-mask .vs-update-track{height:10px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden;margin-bottom:20px;display:none}',
      '#vs-update-mask .vs-update-bar{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#7c5cff,#38e8ff);transition:width .18s}',
      '#vs-update-mask .vs-update-actions{display:flex;gap:14px}',
      '#vs-update-mask .vs-update-btn{flex:1;min-height:54px;border-radius:16px;border:2px solid transparent;font-size:18px;font-weight:650;cursor:pointer;background:#232733;color:#f4f4f5;outline:none;transition:transform .12s,box-shadow .12s,border-color .12s}',
      '#vs-update-mask .vs-update-btn.primary{background:#7c5cff;color:#fff}',
      '#vs-update-mask .vs-update-btn.focus{border-color:#7ee7ff;box-shadow:0 0 0 4px rgba(126,231,255,.24)}',
      '#vs-update-mask .vs-update-btn:disabled{opacity:.55;cursor:default}'
    ].join('\n')
    document.head.appendChild(st)
  }

  function updateFocusButton(i) {
    if (!updateButtons.length) return
    updateActive = (i + updateButtons.length) % updateButtons.length
    updateButtons.forEach((b, k) => b.classList.toggle('focus', k === updateActive))
    try { updateButtons[updateActive].focus() } catch { /* ignore */ }
  }

  function closeUpdateModal() {
    if (updateKeyHandler) {
      try { window.removeEventListener('keydown', updateKeyHandler, true) } catch { /* ignore */ }
      updateKeyHandler = null
    }
    if (updateMask && updateMask.parentNode) updateMask.parentNode.removeChild(updateMask)
    updateMask = null
    updateEls = null
    updateButtons = []
    updateDownloading = false
  }

  function applyUpdateProgress(progress) {
    if (!updateMask || !updateEls || !progress) return
    const pct = Math.max(0, Math.min(100, Number(progress.percent) || 0))
    if (progress.phase === 'downloading') {
      updateEls.status.textContent = 'Downloading update… ' + pct + '%'
      updateEls.track.style.display = 'block'
      updateEls.bar.style.width = pct + '%'
      if (updateButtons[0]) updateButtons[0].textContent = 'Downloading ' + pct + '%'
    } else if (progress.phase === 'verifying') {
      updateEls.status.textContent = 'Verifying update…'
      updateEls.track.style.display = 'block'
      updateEls.bar.style.width = '100%'
    } else if (progress.phase === 'installing') {
      updateEls.status.textContent = 'Installing update — the app will restart…'
      updateEls.track.style.display = 'block'
      updateEls.bar.style.width = '100%'
      if (updateButtons[0]) updateButtons[0].textContent = 'Installing…'
      if (updateEls.actions) updateEls.actions.style.display = 'none'
    }
  }

  function showUpdateError(message) {
    if (!updateMask) return
    updateDownloading = false
    const msg = String(message || 'Update failed').slice(0, 180)
    if (updateEls) {
      updateEls.status.textContent = 'Update failed: ' + msg
      if (updateEls.track) updateEls.track.style.display = 'none'
    }
    if (updateButtons[0]) { updateButtons[0].disabled = false; updateButtons[0].textContent = 'Retry Update' }
    if (updateButtons[1]) updateButtons[1].disabled = false
  }

  function showUpdateModal(info) {
    if (!info) return
    updateCss()
    closeUpdateModal()
    updateInfo = info
    updateMask = document.createElement('div')
    updateMask.id = 'vs-update-mask'
    updateMask.setAttribute('role', 'dialog')
    updateMask.setAttribute('aria-modal', 'true')
    const card = document.createElement('div'); card.className = 'vs-update-card'
    const kicker = document.createElement('div'); kicker.className = 'vs-update-kicker'; kicker.textContent = 'LUCIFER ASTRAX'
    const title = document.createElement('h2'); title.textContent = 'Update available'
    const meta = document.createElement('div'); meta.className = 'vs-update-meta'
    const size = Number(info.size) > 0 ? (Number(info.size) >= 1048576 ? (Number(info.size) / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(Number(info.size) / 1024)) + ' KB') + '  ·  ' : ''
    meta.textContent = 'Version ' + (info.version || '') + '  ·  ' + size + 'you have ' + (info.current || desktopVersion || '')
    const notes = document.createElement('div'); notes.className = 'vs-update-notes'
    notes.textContent = String(info.notes || 'A newer version of Lucifer AstraX is ready.').replace(/\s+\n/g, '\n').trim().slice(0, 900)
    const status = document.createElement('div'); status.className = 'vs-update-status'
    const track = document.createElement('div'); track.className = 'vs-update-track'
    const bar = document.createElement('div'); bar.className = 'vs-update-bar'
    track.appendChild(bar)
    const actions = document.createElement('div'); actions.className = 'vs-update-actions'
    const updateBtn = document.createElement('button'); updateBtn.type = 'button'; updateBtn.className = 'vs-update-btn primary'; updateBtn.textContent = 'Update'
    const laterBtn = document.createElement('button'); laterBtn.type = 'button'; laterBtn.className = 'vs-update-btn'; laterBtn.textContent = 'Later'
    laterBtn.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      if (updateDownloading) return
      try { if (window.vistaarDesktop && window.vistaarDesktop.dismissUpdate) window.vistaarDesktop.dismissUpdate() } catch { /* ignore */ }
      closeUpdateModal()
    })
    updateBtn.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      if (updateDownloading) return
      const api = window.vistaarDesktop
      if (!api || typeof api.downloadUpdate !== 'function') { showUpdateError('Updater unavailable'); return }
      updateDownloading = true
      updateBtn.disabled = true
      laterBtn.disabled = true
      updateBtn.textContent = 'Starting…'
      status.textContent = 'Downloading update… 0%'
      track.style.display = 'block'
      bar.style.width = '0%'
      Promise.resolve(api.downloadUpdate()).then((res) => {
        if (res && !res.ok) showUpdateError(res.error || 'Could not start download')
      }).catch((e) => showUpdateError((e && e.message) || 'Could not start download'))
    })
    actions.appendChild(updateBtn); actions.appendChild(laterBtn)
    card.appendChild(kicker); card.appendChild(title); card.appendChild(meta); card.appendChild(notes)
    card.appendChild(status); card.appendChild(track); card.appendChild(actions)
    updateMask.appendChild(card)
    document.body.appendChild(updateMask)
    updateButtons = [updateBtn, laterBtn]
    updateActive = 0
    updateEls = { status, track, bar, actions }
    updateFocusButton(0)
    updateKeyHandler = (ev) => {
      if (!updateMask) return
      const k = ev.key || ''
      if (k === 'ArrowLeft' || k === 'ArrowUp') { ev.preventDefault(); ev.stopPropagation(); updateFocusButton(1); return }
      if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'Tab') { ev.preventDefault(); ev.stopPropagation(); updateFocusButton(0); return }
      if (k === 'Enter' || k === ' ') {
        ev.preventDefault(); ev.stopPropagation()
        if (updateButtons[updateActive] && !updateButtons[updateActive].disabled) updateButtons[updateActive].click()
        return
      }
      if (k === 'Escape') {
        ev.preventDefault(); ev.stopPropagation()
        if (!updateDownloading) laterBtn.click()
      }
    }
    window.addEventListener('keydown', updateKeyHandler, true)
  }

  if (window.vistaarDesktop && typeof window.vistaarDesktop.onUpdateAvailable === 'function') {
    window.vistaarDesktop.onUpdateAvailable((info) => { try { showUpdateModal(info) } catch { /* ignore */ } })
    if (typeof window.vistaarDesktop.onUpdateProgress === 'function') {
      window.vistaarDesktop.onUpdateProgress((progress) => { try { applyUpdateProgress(progress) } catch { /* ignore */ } })
    }
    if (typeof window.vistaarDesktop.onUpdateError === 'function') {
      window.vistaarDesktop.onUpdateError((err) => { try { showUpdateError(err && err.message) } catch { /* ignore */ } })
    }
  }

  /* LUCIFER_REMOTE_BEGIN */
  /* QR generator: qrcode-generator 1.4.4 (c) Kazuhiko Arase, MIT license. */
  var qrcode=function(){var P=function(x,w){var g=236,l=17,n=x,s=O[w],t=null,r=0,h=null,i=[],v={},_=function(a,f){r=n*4+17,t=function(e){for(var u=new Array(e),o=0;o<e;o+=1){u[o]=new Array(e);for(var d=0;d<e;d+=1)u[o][d]=null}return u}(r),B(0,0),B(r-7,0),B(0,r-7),E(),T(),m(a,f),n>=7&&N(a),h==null&&(h=nr(n,s,i)),U(h,f)},B=function(a,f){for(var e=-1;e<=7;e+=1)if(!(a+e<=-1||r<=a+e))for(var u=-1;u<=7;u+=1)f+u<=-1||r<=f+u||(0<=e&&e<=6&&(u==0||u==6)||0<=u&&u<=6&&(e==0||e==6)||2<=e&&e<=4&&2<=u&&u<=4?t[a+e][f+u]=!0:t[a+e][f+u]=!1)},y=function(){for(var a=0,f=0,e=0;e<8;e+=1){_(!0,e);var u=k.getLostPoint(v);(e==0||a>u)&&(a=u,f=e)}return f},T=function(){for(var a=8;a<r-8;a+=1)t[a][6]==null&&(t[a][6]=a%2==0);for(var f=8;f<r-8;f+=1)t[6][f]==null&&(t[6][f]=f%2==0)},E=function(){for(var a=k.getPatternPosition(n),f=0;f<a.length;f+=1)for(var e=0;e<a.length;e+=1){var u=a[f],o=a[e];if(t[u][o]==null)for(var d=-2;d<=2;d+=1)for(var c=-2;c<=2;c+=1)d==-2||d==2||c==-2||c==2||d==0&&c==0?t[u+d][o+c]=!0:t[u+d][o+c]=!1}},N=function(a){for(var f=k.getBCHTypeNumber(n),e=0;e<18;e+=1){var u=!a&&(f>>e&1)==1;t[Math.floor(e/3)][e%3+r-8-3]=u}for(var e=0;e<18;e+=1){var u=!a&&(f>>e&1)==1;t[e%3+r-8-3][Math.floor(e/3)]=u}},m=function(a,f){for(var e=s<<3|f,u=k.getBCHTypeInfo(e),o=0;o<15;o+=1){var d=!a&&(u>>o&1)==1;o<6?t[o][8]=d:o<8?t[o+1][8]=d:t[r-15+o][8]=d}for(var o=0;o<15;o+=1){var d=!a&&(u>>o&1)==1;o<8?t[8][r-o-1]=d:o<9?t[8][15-o-1+1]=d:t[8][15-o-1]=d}t[r-8][8]=!a},U=function(a,f){for(var e=-1,u=r-1,o=7,d=0,c=k.getMaskFunction(f),p=r-1;p>0;p-=2)for(p==6&&(p-=1);;){for(var b=0;b<2;b+=1)if(t[u][p-b]==null){var C=!1;d<a.length&&(C=(a[d]>>>o&1)==1);var A=c(u,p-b);A&&(C=!C),t[u][p-b]=C,o-=1,o==-1&&(d+=1,o=7)}if(u+=e,u<0||r<=u){u-=e,e=-e;break}}},H=function(a,f){for(var e=0,u=0,o=0,d=new Array(f.length),c=new Array(f.length),p=0;p<f.length;p+=1){var b=f[p].dataCount,C=f[p].totalCount-b;u=Math.max(u,b),o=Math.max(o,C),d[p]=new Array(b);for(var A=0;A<d[p].length;A+=1)d[p][A]=255&a.getBuffer()[A+e];e+=b;var R=k.getErrorCorrectPolynomial(C),I=K(d[p],R.getLength()-1),S=I.mod(R);c[p]=new Array(R.getLength()-1);for(var A=0;A<c[p].length;A+=1){var X=A+S.getLength()-c[p].length;c[p][A]=X>=0?S.getAt(X):0}}for(var Z=0,A=0;A<f.length;A+=1)Z+=f[A].totalCount;for(var J=new Array(Z),Q=0,A=0;A<u;A+=1)for(var p=0;p<f.length;p+=1)A<d[p].length&&(J[Q]=d[p][A],Q+=1);for(var A=0;A<o;A+=1)for(var p=0;p<f.length;p+=1)A<c[p].length&&(J[Q]=c[p][A],Q+=1);return J},nr=function(a,f,e){for(var u=Y.getRSBlocks(a,f),o=G(),d=0;d<e.length;d+=1){var c=e[d];o.put(c.getMode(),4),o.put(c.getLength(),k.getLengthInBits(c.getMode(),a)),c.write(o)}for(var p=0,d=0;d<u.length;d+=1)p+=u[d].dataCount;if(o.getLengthInBits()>p*8)throw"code length overflow. ("+o.getLengthInBits()+">"+p*8+")";for(o.getLengthInBits()+4<=p*8&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=p*8||(o.put(g,8),o.getLengthInBits()>=p*8));)o.put(l,8);return H(o,u)};v.addData=function(a,f){f=f||"Byte";var e=null;switch(f){case"Numeric":e=$(a);break;case"Alphanumeric":e=W(a);break;case"Byte":e=V(a);break;case"Kanji":e=q(a);break;default:throw"mode:"+f}i.push(e),h=null},v.isDark=function(a,f){if(a<0||r<=a||f<0||r<=f)throw a+","+f;return t[a][f]},v.getModuleCount=function(){return r},v.make=function(){if(n<1){for(var a=1;a<40;a++){for(var f=Y.getRSBlocks(a,s),e=G(),u=0;u<i.length;u++){var o=i[u];e.put(o.getMode(),4),e.put(o.getLength(),k.getLengthInBits(o.getMode(),a)),o.write(e)}for(var d=0,u=0;u<f.length;u++)d+=f[u].dataCount;if(e.getLengthInBits()<=d*8)break}n=a}_(!1,y())},v.createTableTag=function(a,f){a=a||2,f=typeof f>"u"?a*4:f;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+f+"px;",e+='">',e+="<tbody>";for(var u=0;u<v.getModuleCount();u+=1){e+="<tr>";for(var o=0;o<v.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+a+"px;",e+=" height: "+a+"px;",e+=" background-color: ",e+=v.isDark(u,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>",e},v.createSvgTag=function(a,f,e,u){var o={};typeof arguments[0]=="object"&&(o=arguments[0],a=o.cellSize,f=o.margin,e=o.alt,u=o.title),a=a||2,f=typeof f>"u"?a*4:f,e=typeof e=="string"?{text:e}:e||{},e.text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,u=typeof u=="string"?{text:u}:u||{},u.text=u.text||null,u.id=u.text?u.id||"qrcode-title":null;var d=v.getModuleCount()*a+f*2,c,p,b,C,A="",R;for(R="l"+a+",0 0,"+a+" -"+a+",0 0,-"+a+"z ",A+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',A+=o.scalable?"":' width="'+d+'px" height="'+d+'px"',A+=' viewBox="0 0 '+d+" "+d+'" ',A+=' preserveAspectRatio="xMinYMin meet"',A+=u.text||e.text?' role="img" aria-labelledby="'+F([u.id,e.id].join(" ").trim())+'"':"",A+=">",A+=u.text?'<title id="'+F(u.id)+'">'+F(u.text)+"</title>":"",A+=e.text?'<description id="'+F(e.id)+'">'+F(e.text)+"</description>":"",A+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',A+='<path d="',b=0;b<v.getModuleCount();b+=1)for(C=b*a+f,c=0;c<v.getModuleCount();c+=1)v.isDark(b,c)&&(p=c*a+f,A+="M"+p+","+C+R);return A+='" stroke="transparent" fill="black"/>',A+="</svg>",A},v.createDataURL=function(a,f){a=a||2,f=typeof f>"u"?a*4:f;var e=v.getModuleCount()*a+f*2,u=f,o=e-f;return er(e,e,function(d,c){if(u<=d&&d<o&&u<=c&&c<o){var p=Math.floor((d-u)/a),b=Math.floor((c-u)/a);return v.isDark(b,p)?0:1}else return 1})},v.createImgTag=function(a,f,e){a=a||2,f=typeof f>"u"?a*4:f;var u=v.getModuleCount()*a+f*2,o="";return o+="<img",o+=' src="',o+=v.createDataURL(a,f),o+='"',o+=' width="',o+=u,o+='"',o+=' height="',o+=u,o+='"',e&&(o+=' alt="',o+=F(e),o+='"'),o+="/>",o};var F=function(a){for(var f="",e=0;e<a.length;e+=1){var u=a.charAt(e);switch(u){case"<":f+="&lt;";break;case">":f+="&gt;";break;case"&":f+="&amp;";break;case'"':f+="&quot;";break;default:f+=u;break}}return f},ar=function(a){var f=1;a=typeof a>"u"?f*2:a;var e=v.getModuleCount()*f+a*2,u=a,o=e-a,d,c,p,b,C,A={"\u2588\u2588":"\u2588","\u2588 ":"\u2580"," \u2588":"\u2584","  ":" "},R={"\u2588\u2588":"\u2580","\u2588 ":"\u2580"," \u2588":" ","  ":" "},I="";for(d=0;d<e;d+=2){for(p=Math.floor((d-u)/f),b=Math.floor((d+1-u)/f),c=0;c<e;c+=1)C="\u2588",u<=c&&c<o&&u<=d&&d<o&&v.isDark(p,Math.floor((c-u)/f))&&(C=" "),u<=c&&c<o&&u<=d+1&&d+1<o&&v.isDark(b,Math.floor((c-u)/f))?C+=" ":C+="\u2588",I+=a<1&&d+1>=o?R[C]:A[C];I+=`
`}return e%2&&a>0?I.substring(0,I.length-e-1)+Array(e+1).join("\u2580"):I.substring(0,I.length-1)};return v.createASCII=function(a,f){if(a=a||1,a<2)return ar(f);a-=1,f=typeof f>"u"?a*2:f;var e=v.getModuleCount()*a+f*2,u=f,o=e-f,d,c,p,b,C=Array(a+1).join("\u2588\u2588"),A=Array(a+1).join("  "),R="",I="";for(d=0;d<e;d+=1){for(p=Math.floor((d-u)/a),I="",c=0;c<e;c+=1)b=1,u<=c&&c<o&&u<=d&&d<o&&v.isDark(p,Math.floor((c-u)/a))&&(b=0),I+=b?C:A;for(p=0;p<a;p+=1)R+=I+`
`}return R.substring(0,R.length-1)},v.renderTo2dContext=function(a,f){f=f||2;for(var e=v.getModuleCount(),u=0;u<e;u++)for(var o=0;o<e;o++)a.fillStyle=v.isDark(u,o)?"black":"white",a.fillRect(u*f,o*f,f,f)},v};P.stringToBytesFuncs={default:function(x){for(var w=[],g=0;g<x.length;g+=1){var l=x.charCodeAt(g);w.push(l&255)}return w}},P.stringToBytes=P.stringToBytesFuncs.default,P.createStringToBytes=function(x,w){var g=function(){for(var n=rr(x),s=function(){var T=n.read();if(T==-1)throw"eof";return T},t=0,r={};;){var h=n.read();if(h==-1)break;var i=s(),v=s(),_=s(),B=String.fromCharCode(h<<8|i),y=v<<8|_;r[B]=y,t+=1}if(t!=w)throw t+" != "+w;return r}(),l=63;return function(n){for(var s=[],t=0;t<n.length;t+=1){var r=n.charCodeAt(t);if(r<128)s.push(r);else{var h=g[n.charAt(t)];typeof h=="number"?(h&255)==h?s.push(h):(s.push(h>>>8),s.push(h&255)):s.push(l)}}return s}};var D={MODE_NUMBER:1,MODE_ALPHA_NUM:2,MODE_8BIT_BYTE:4,MODE_KANJI:8},O={L:1,M:0,Q:3,H:2},L={PATTERN000:0,PATTERN001:1,PATTERN010:2,PATTERN011:3,PATTERN100:4,PATTERN101:5,PATTERN110:6,PATTERN111:7},k=function(){var x=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],w=1335,g=7973,l=21522,n={},s=function(t){for(var r=0;t!=0;)r+=1,t>>>=1;return r};return n.getBCHTypeInfo=function(t){for(var r=t<<10;s(r)-s(w)>=0;)r^=w<<s(r)-s(w);return(t<<10|r)^l},n.getBCHTypeNumber=function(t){for(var r=t<<12;s(r)-s(g)>=0;)r^=g<<s(r)-s(g);return t<<12|r},n.getPatternPosition=function(t){return x[t-1]},n.getMaskFunction=function(t){switch(t){case L.PATTERN000:return function(r,h){return(r+h)%2==0};case L.PATTERN001:return function(r,h){return r%2==0};case L.PATTERN010:return function(r,h){return h%3==0};case L.PATTERN011:return function(r,h){return(r+h)%3==0};case L.PATTERN100:return function(r,h){return(Math.floor(r/2)+Math.floor(h/3))%2==0};case L.PATTERN101:return function(r,h){return r*h%2+r*h%3==0};case L.PATTERN110:return function(r,h){return(r*h%2+r*h%3)%2==0};case L.PATTERN111:return function(r,h){return(r*h%3+(r+h)%2)%2==0};default:throw"bad maskPattern:"+t}},n.getErrorCorrectPolynomial=function(t){for(var r=K([1],0),h=0;h<t;h+=1)r=r.multiply(K([1,M.gexp(h)],0));return r},n.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case D.MODE_NUMBER:return 10;case D.MODE_ALPHA_NUM:return 9;case D.MODE_8BIT_BYTE:return 8;case D.MODE_KANJI:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case D.MODE_NUMBER:return 12;case D.MODE_ALPHA_NUM:return 11;case D.MODE_8BIT_BYTE:return 16;case D.MODE_KANJI:return 10;default:throw"mode:"+t}else if(r<41)switch(t){case D.MODE_NUMBER:return 14;case D.MODE_ALPHA_NUM:return 13;case D.MODE_8BIT_BYTE:return 16;case D.MODE_KANJI:return 12;default:throw"mode:"+t}else throw"type:"+r},n.getLostPoint=function(t){for(var r=t.getModuleCount(),h=0,i=0;i<r;i+=1)for(var v=0;v<r;v+=1){for(var _=0,B=t.isDark(i,v),y=-1;y<=1;y+=1)if(!(i+y<0||r<=i+y))for(var T=-1;T<=1;T+=1)v+T<0||r<=v+T||y==0&&T==0||B==t.isDark(i+y,v+T)&&(_+=1);_>5&&(h+=3+_-5)}for(var i=0;i<r-1;i+=1)for(var v=0;v<r-1;v+=1){var E=0;t.isDark(i,v)&&(E+=1),t.isDark(i+1,v)&&(E+=1),t.isDark(i,v+1)&&(E+=1),t.isDark(i+1,v+1)&&(E+=1),(E==0||E==4)&&(h+=3)}for(var i=0;i<r;i+=1)for(var v=0;v<r-6;v+=1)t.isDark(i,v)&&!t.isDark(i,v+1)&&t.isDark(i,v+2)&&t.isDark(i,v+3)&&t.isDark(i,v+4)&&!t.isDark(i,v+5)&&t.isDark(i,v+6)&&(h+=40);for(var v=0;v<r;v+=1)for(var i=0;i<r-6;i+=1)t.isDark(i,v)&&!t.isDark(i+1,v)&&t.isDark(i+2,v)&&t.isDark(i+3,v)&&t.isDark(i+4,v)&&!t.isDark(i+5,v)&&t.isDark(i+6,v)&&(h+=40);for(var N=0,v=0;v<r;v+=1)for(var i=0;i<r;i+=1)t.isDark(i,v)&&(N+=1);var m=Math.abs(100*N/r/r-50)/5;return h+=m*10,h},n}(),M=function(){for(var x=new Array(256),w=new Array(256),g=0;g<8;g+=1)x[g]=1<<g;for(var g=8;g<256;g+=1)x[g]=x[g-4]^x[g-5]^x[g-6]^x[g-8];for(var g=0;g<255;g+=1)w[x[g]]=g;var l={};return l.glog=function(n){if(n<1)throw"glog("+n+")";return w[n]},l.gexp=function(n){for(;n<0;)n+=255;for(;n>=256;)n-=255;return x[n]},l}();function K(x,w){if(typeof x.length>"u")throw x.length+"/"+w;var g=function(){for(var n=0;n<x.length&&x[n]==0;)n+=1;for(var s=new Array(x.length-n+w),t=0;t<x.length-n;t+=1)s[t]=x[t+n];return s}(),l={};return l.getAt=function(n){return g[n]},l.getLength=function(){return g.length},l.multiply=function(n){for(var s=new Array(l.getLength()+n.getLength()-1),t=0;t<l.getLength();t+=1)for(var r=0;r<n.getLength();r+=1)s[t+r]^=M.gexp(M.glog(l.getAt(t))+M.glog(n.getAt(r)));return K(s,0)},l.mod=function(n){if(l.getLength()-n.getLength()<0)return l;for(var s=M.glog(l.getAt(0))-M.glog(n.getAt(0)),t=new Array(l.getLength()),r=0;r<l.getLength();r+=1)t[r]=l.getAt(r);for(var r=0;r<n.getLength();r+=1)t[r]^=M.gexp(M.glog(n.getAt(r))+s);return K(t,0).mod(n)},l}var Y=function(){var x=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],w=function(n,s){var t={};return t.totalCount=n,t.dataCount=s,t},g={},l=function(n,s){switch(s){case O.L:return x[(n-1)*4+0];case O.M:return x[(n-1)*4+1];case O.Q:return x[(n-1)*4+2];case O.H:return x[(n-1)*4+3];default:return}};return g.getRSBlocks=function(n,s){var t=l(n,s);if(typeof t>"u")throw"bad rs block @ typeNumber:"+n+"/errorCorrectionLevel:"+s;for(var r=t.length/3,h=[],i=0;i<r;i+=1)for(var v=t[i*3+0],_=t[i*3+1],B=t[i*3+2],y=0;y<v;y+=1)h.push(w(_,B));return h},g}(),G=function(){var x=[],w=0,g={};return g.getBuffer=function(){return x},g.getAt=function(l){var n=Math.floor(l/8);return(x[n]>>>7-l%8&1)==1},g.put=function(l,n){for(var s=0;s<n;s+=1)g.putBit((l>>>n-s-1&1)==1)},g.getLengthInBits=function(){return w},g.putBit=function(l){var n=Math.floor(w/8);x.length<=n&&x.push(0),l&&(x[n]|=128>>>w%8),w+=1},g},$=function(x){var w=D.MODE_NUMBER,g=x,l={};l.getMode=function(){return w},l.getLength=function(t){return g.length},l.write=function(t){for(var r=g,h=0;h+2<r.length;)t.put(n(r.substring(h,h+3)),10),h+=3;h<r.length&&(r.length-h==1?t.put(n(r.substring(h,h+1)),4):r.length-h==2&&t.put(n(r.substring(h,h+2)),7))};var n=function(t){for(var r=0,h=0;h<t.length;h+=1)r=r*10+s(t.charAt(h));return r},s=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-48;throw"illegal char :"+t};return l},W=function(x){var w=D.MODE_ALPHA_NUM,g=x,l={};l.getMode=function(){return w},l.getLength=function(s){return g.length},l.write=function(s){for(var t=g,r=0;r+1<t.length;)s.put(n(t.charAt(r))*45+n(t.charAt(r+1)),11),r+=2;r<t.length&&s.put(n(t.charAt(r)),6)};var n=function(s){if("0"<=s&&s<="9")return s.charCodeAt(0)-48;if("A"<=s&&s<="Z")return s.charCodeAt(0)-65+10;switch(s){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+s}};return l},V=function(x){var w=D.MODE_8BIT_BYTE,g=x,l=P.stringToBytes(x),n={};return n.getMode=function(){return w},n.getLength=function(s){return l.length},n.write=function(s){for(var t=0;t<l.length;t+=1)s.put(l[t],8)},n},q=function(x){var w=D.MODE_KANJI,g=x,l=P.stringToBytesFuncs.SJIS;if(!l)throw"sjis not supported.";(function(t,r){var h=l(t);if(h.length!=2||(h[0]<<8|h[1])!=r)throw"sjis not supported."})("\u53CB",38726);var n=l(x),s={};return s.getMode=function(){return w},s.getLength=function(t){return~~(n.length/2)},s.write=function(t){for(var r=n,h=0;h+1<r.length;){var i=(255&r[h])<<8|255&r[h+1];if(33088<=i&&i<=40956)i-=33088;else if(57408<=i&&i<=60351)i-=49472;else throw"illegal char at "+(h+1)+"/"+i;i=(i>>>8&255)*192+(i&255),t.put(i,13),h+=2}if(h<r.length)throw"illegal char at "+(h+1)},s},j=function(){var x=[],w={};return w.writeByte=function(g){x.push(g&255)},w.writeShort=function(g){w.writeByte(g),w.writeByte(g>>>8)},w.writeBytes=function(g,l,n){l=l||0,n=n||g.length;for(var s=0;s<n;s+=1)w.writeByte(g[s+l])},w.writeString=function(g){for(var l=0;l<g.length;l+=1)w.writeByte(g.charCodeAt(l))},w.toByteArray=function(){return x},w.toString=function(){var g="";g+="[";for(var l=0;l<x.length;l+=1)l>0&&(g+=","),g+=x[l];return g+="]",g},w},z=function(){var x=0,w=0,g=0,l="",n={},s=function(r){l+=String.fromCharCode(t(r&63))},t=function(r){if(!(r<0)){if(r<26)return 65+r;if(r<52)return 97+(r-26);if(r<62)return 48+(r-52);if(r==62)return 43;if(r==63)return 47}throw"n:"+r};return n.writeByte=function(r){for(x=x<<8|r&255,w+=8,g+=1;w>=6;)s(x>>>w-6),w-=6},n.flush=function(){if(w>0&&(s(x<<6-w),x=0,w=0),g%3!=0)for(var r=3-g%3,h=0;h<r;h+=1)l+="="},n.toString=function(){return l},n},rr=function(x){var w=x,g=0,l=0,n=0,s={};s.read=function(){for(;n<8;){if(g>=w.length){if(n==0)return-1;throw"unexpected end of file./"+n}var r=w.charAt(g);if(g+=1,r=="=")return n=0,-1;if(r.match(/^\s$/))continue;l=l<<6|t(r.charCodeAt(0)),n+=6}var h=l>>>n-8&255;return n-=8,h};var t=function(r){if(65<=r&&r<=90)return r-65;if(97<=r&&r<=122)return r-97+26;if(48<=r&&r<=57)return r-48+52;if(r==43)return 62;if(r==47)return 63;throw"c:"+r};return s},tr=function(x,w){var g=x,l=w,n=new Array(x*w),s={};s.setPixel=function(i,v,_){n[v*g+i]=_},s.write=function(i){i.writeString("GIF87a"),i.writeShort(g),i.writeShort(l),i.writeByte(128),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(255),i.writeByte(255),i.writeByte(255),i.writeString(","),i.writeShort(0),i.writeShort(0),i.writeShort(g),i.writeShort(l),i.writeByte(0);var v=2,_=r(v);i.writeByte(v);for(var B=0;_.length-B>255;)i.writeByte(255),i.writeBytes(_,B,255),B+=255;i.writeByte(_.length-B),i.writeBytes(_,B,_.length-B),i.writeByte(0),i.writeString(";")};var t=function(i){var v=i,_=0,B=0,y={};return y.write=function(T,E){if(T>>>E)throw"length over";for(;_+E>=8;)v.writeByte(255&(T<<_|B)),E-=8-_,T>>>=8-_,B=0,_=0;B=T<<_|B,_=_+E},y.flush=function(){_>0&&v.writeByte(B)},y},r=function(i){for(var v=1<<i,_=(1<<i)+1,B=i+1,y=h(),T=0;T<v;T+=1)y.add(String.fromCharCode(T));y.add(String.fromCharCode(v)),y.add(String.fromCharCode(_));var E=j(),N=t(E);N.write(v,B);var m=0,U=String.fromCharCode(n[m]);for(m+=1;m<n.length;){var H=String.fromCharCode(n[m]);m+=1,y.contains(U+H)?U=U+H:(N.write(y.indexOf(U),B),y.size()<4095&&(y.size()==1<<B&&(B+=1),y.add(U+H)),U=H)}return N.write(y.indexOf(U),B),N.write(_,B),N.flush(),E.toByteArray()},h=function(){var i={},v=0,_={};return _.add=function(B){if(_.contains(B))throw"dup key:"+B;i[B]=v,v+=1},_.size=function(){return v},_.indexOf=function(B){return i[B]},_.contains=function(B){return typeof i[B]<"u"},_};return s},er=function(x,w,g){for(var l=tr(x,w),n=0;n<w;n+=1)for(var s=0;s<x;s+=1)l.setPixel(s,n,g(s,n));var t=j();l.write(t);for(var r=z(),h=t.toByteArray(),i=0;i<h.length;i+=1)r.writeByte(h[i]);return r.flush(),"data:image/gif;base64,"+r};return P}();(function(){qrcode.stringToBytesFuncs["UTF-8"]=function(P){function D(O){for(var L=[],k=0;k<O.length;k++){var M=O.charCodeAt(k);M<128?L.push(M):M<2048?L.push(192|M>>6,128|M&63):M<55296||M>=57344?L.push(224|M>>12,128|M>>6&63,128|M&63):(k++,M=65536+((M&1023)<<10|O.charCodeAt(k)&1023),L.push(240|M>>18,128|M>>12&63,128|M>>6&63,128|M&63))}return L}return D(P)}})();
/* ------------------------------------------------------------------ *
 *  Phone Remote & Sync (Android TV / LG webOS / Windows desktop)
 *  QR pairing, phone remote keys/search/volume, StreamBox source push,
 *  and portable sync (sources + favourites + appearance/settings).
 *  The Tizen widget cannot listen on the LAN (platform limitation), so it
 *  explains that clearly instead of offering a dead QR.
 * ------------------------------------------------------------------ */
const REMOTE_SCHEMA = 'lucifer.sync.v1'
const REMOTE_ENABLED_KEY = 'lucifer.remote.enabled.v1'
const REMOTE_CLIENTS_KEY = 'lucifer.remote.clients.v1'
let remoteInfoCache = null
let remoteBusyStart = null
let remoteDialog = null
let remoteLastPushedSync = ''
let remoteLoopTimer = 0
let remotePollCount = 0
let remoteLoopBusy = false
let remoteRetryTimer = 0
let remoteBackupQrMode = false

function remoteHostKind() {
  if (window.AndroidTV && typeof window.AndroidTV.lunaCall === 'function') return 'androidtv'
  if (window.vistaarDesktop && typeof window.vistaarDesktop.remoteStart === 'function') return 'desktop'
  if (isTV && typeof window.PalmServiceBridge === 'function') return 'webos'
  return 'unsupported'
}

function remoteUnsupportedText() {
  return 'Phone remote needs a local pairing server, which Samsung Tizen web widgets cannot host. It works on Android TV, LG webOS and Windows. On the phone, use Export / Import backup to move data manually.'
}

function remoteUnsupportedInfo() {
  return { ok: false, running: false, returnValue: false, error: remoteUnsupportedText(), unsupported: true }
}

function remoteDeviceInfo() {
  let platform = 'tv'
  if (window.AndroidTV) platform = 'androidtv'
  else if (window.vistaarDesktop) platform = 'windows'
  else if (isTV && typeof window.PalmServiceBridge === 'function') platform = 'webos'
  else if (typeof navigator !== 'undefined' && /Tizen/i.test(navigator.userAgent || '')) platform = 'tizen'
  let name = platform === 'windows' ? 'Lucifer AstraX on Windows'
    : platform === 'webos' ? 'Lucifer AstraX on LG webOS'
    : platform === 'androidtv' ? 'Lucifer AstraX on Android TV'
    : platform === 'tizen' ? 'Lucifer AstraX on Tizen'
    : 'Lucifer AstraX TV'
  let version = (window.__v && window.__v.version) || (window.LuciferTVUpdater && window.LuciferTVUpdater.version) || ''
  return { name: name, platform: platform, version: version }
}

function remoteLoadStoredClients() {
  try {
    const a = JSON.parse(localStorage.getItem(REMOTE_CLIENTS_KEY) || '[]')
    return Array.isArray(a) ? a : []
  } catch { return [] }
}
function remoteSaveStoredClients(list) {
  try {
    localStorage.setItem(REMOTE_CLIENTS_KEY, JSON.stringify((list || []).map((c) => ({ token: c.token, name: c.name, addedAt: c.addedAt }))))
  } catch { /* ignore */ }
}

function remoteLunaAndroid(method, payload) {
  try {
    const raw = window.AndroidTV.lunaCall('luna://com.luciferopensource.iptv/' + method, JSON.stringify(payload || {}))
    const j = JSON.parse(raw || '{}')
    return Promise.resolve(j)
  } catch (e) {
    return Promise.resolve({ ok: false, returnValue: false, running: false, error: String((e && e.message) || e) })
  }
}

function remoteLunaWebOS(method, payload) {
  return new Promise((resolve) => {
    let done = false
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v) }
    const timer = setTimeout(() => finish({ ok: false, returnValue: false, running: false, error: 'The TV helper service did not answer.' }), 4500)
    try {
      const b = new window.PalmServiceBridge()
      b.onservicecallback = (raw) => {
        let j = {}
        try { j = JSON.parse(raw || '{}') } catch (e) { j = { ok: false, returnValue: false, error: 'Bad helper reply' } }
        finish(j)
      }
      b.call('luna://com.luciferopensource.iptv.webos.service/' + method, JSON.stringify(payload || {}))
    } catch (e) {
      clearTimeout(timer)
      finish({ ok: false, returnValue: false, running: false, error: String((e && e.message) || e) })
    }
  })
}

function remoteHostCall(method, payload) {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return Promise.resolve(remoteUnsupportedInfo())
  if (kind === 'androidtv') return remoteLunaAndroid(method, payload)
  if (kind === 'webos') return remoteLunaWebOS(method, payload)
  if (kind === 'desktop') {
    const api = window.vistaarDesktop
    try {
      if (method === 'remoteStart' && typeof api.remoteStart === 'function') return Promise.resolve(api.remoteStart())
      if (method === 'remoteStop' && typeof api.remoteStop === 'function') return Promise.resolve(api.remoteStop())
      if (method === 'remoteInfo' && typeof api.remoteInfo === 'function') return Promise.resolve(api.remoteInfo())
      if (method === 'remoteForgetAll' && typeof api.remoteForgetAll === 'function') return Promise.resolve(api.remoteForgetAll())
    } catch (e) {
      return Promise.resolve({ ok: false, running: false, error: String((e && e.message) || e) })
    }
    return Promise.resolve({ ok: false, running: false, error: 'Unsupported remote call' })
  }
  return Promise.resolve(remoteUnsupportedInfo())
}

function remoteStartServer() {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return Promise.resolve(remoteUnsupportedInfo())
  if (remoteBusyStart) return remoteBusyStart
  const payload = kind === 'webos' ? { clients: remoteLoadStoredClients() } : {}
  remoteBusyStart = remoteHostCall('remoteStart', payload).then((info) => {
    if (!info) info = { ok: false, running: false, error: 'No reply from the remote service.' }
    if (info.running && info.returnValue !== false && info.ok !== false) {
      remoteInfoCache = info
      if (kind === 'webos' && Array.isArray(info.clients)) remoteSaveStoredClients(info.clients)
    } else {
      remoteInfoCache = Object.assign({}, info, { ok: false, running: false })
    }
    return remoteInfoCache
  }).catch((e) => {
    remoteInfoCache = { ok: false, running: false, error: String((e && e.message) || e) }
    return remoteInfoCache
  }).then((info) => { remoteBusyStart = null; return info })
  return remoteBusyStart
}

function remoteEnsureStarted(markEnabled) {
  const kind = remoteHostKind()
  if (kind === 'unsupported') {
    remoteInfoCache = remoteUnsupportedInfo()
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
    return Promise.resolve(remoteInfoCache)
  }
  if (markEnabled) {
    try { localStorage.setItem(REMOTE_ENABLED_KEY, '1') } catch { /* ignore */ }
  }
  return remoteStartServer().then((info) => {
    if (info && info.running) {
      remoteLastPushedSync = ''
      remoteScheduleLoop(0)
    } else if (kind === 'webos' && remoteEnabledFlag()) {
      if (remoteRetryTimer) clearTimeout(remoteRetryTimer)
      remoteRetryTimer = setTimeout(() => { remoteRetryTimer = 0; if (remoteEnabledFlag()) remoteStartServer().then(() => { remoteScheduleLoop(0); remoteRenderRemoteRow(); if (remoteDialog) remoteRenderDialogInfo() }) }, 4000)
    }
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
    return info
  })
}

function remoteEnabledFlag() {
  try { return localStorage.getItem(REMOTE_ENABLED_KEY) === '1' } catch { return false }
}

function remoteScheduleLoop(delay) {
  if (remoteLoopTimer) clearTimeout(remoteLoopTimer)
  remoteLoopTimer = 0
  const kind = remoteHostKind()
  if (kind === 'unsupported') return
  remoteLoopTimer = setTimeout(remoteLoopTick, typeof delay === 'number' ? delay : (kind === 'webos' ? 380 : 2500))
}

function remoteLoopTick() {
  remoteLoopTimer = 0
  const kind = remoteHostKind()
  if (kind === 'unsupported') return
  if (!remoteEnabledFlag() && !remoteDialog) return
  if (remoteLoopBusy) { remoteScheduleLoop(kind === 'webos' ? 380 : 2500); return }
  remoteLoopBusy = true
  const p = kind === 'webos' ? remotePollOnce() : remoteInfoOnce()
  Promise.resolve(p).catch(() => {}).then(() => {
    remoteLoopBusy = false
    remoteScheduleLoop(kind === 'webos' ? 380 : 2500)
  })
}

function remotePollOnce() {
  if (remoteHostKind() !== 'webos') return Promise.resolve()
  remotePollCount++
  return remoteHostCall('remotePoll', { state: remoteGetState() }).then((info) => {
    if (!info || info.ok === false || info.returnValue === false || info.running === false) {
      remoteInfoCache = Object.assign({ running: false }, info || {})
      if (remoteEnabledFlag() && !remoteBusyStart) return remoteStartServer()
      return
    }
    if (Array.isArray(info.clients)) remoteSaveStoredClients(info.clients)
    remoteInfoCache = info
    let changed = false
    if (Array.isArray(info.commands) && info.commands.length) {
      for (let i = 0; i < info.commands.length; i++) {
        try { remoteReceive(info.commands[i]) } catch (e) { /* ignore bad command */ }
      }
      changed = true
    }
    if (changed || remotePollCount % 2 === 0 || remoteLastPushedSync === '') {
      let fresh = ''
      try { fresh = remoteExportSync() } catch (e) { fresh = '' }
      if (fresh && fresh !== remoteLastPushedSync) {
        return remoteHostCall('remoteSync', { json: fresh }).then((ok) => {
          if (ok && ok.returnValue !== false) remoteLastPushedSync = fresh
          remoteRenderRemoteRow()
          if (remoteDialog) remoteRenderDialogInfo()
        })
      }
    }
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
  })
}

function remoteInfoOnce() {
  const kind = remoteHostKind()
  if (kind === 'webos' || kind === 'unsupported') return Promise.resolve()
  return remoteHostCall('remoteInfo', {}).then((info) => {
    if (info && info.returnValue !== false) {
      remoteInfoCache = info
      if (!info.running && remoteEnabledFlag() && !remoteBusyStart) {
        return remoteStartServer().then(() => { remoteRenderRemoteRow(); if (remoteDialog) remoteRenderDialogInfo() })
      }
    }
    remoteRenderRemoteRow()
    if (remoteDialog) remoteRenderDialogInfo()
  })
}

/* ------------------------------------------------------------------ *
 *  Sync snapshot (portable JSON schema lucifer.sync.v1)
 * ------------------------------------------------------------------ */
function remoteNormName(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase()
}

function remoteExportSync() {
  const v = window.__v
  const cat = v && v.Catalog
  let sources = []
  try { sources = readSourceList() } catch { sources = [] }
  let active = 'all'
  try { active = String(localStorage.getItem('msSource') || 'all').trim() || 'all' } catch { active = 'all' }
  const favsRaw = (() => { try { return localStorage.getItem('favs') || '' } catch { return '' } })()
  const favIds = favsRaw.split(',').map((x) => x.trim()).filter(Boolean)
  let favOrder = []
  try { favOrder = (localStorage.getItem('favOrder') || '').split(',').map((x) => x.trim()).filter(Boolean) } catch { favOrder = [] }
  const ordered = favOrder.filter((id, i) => favIds.indexOf(id) >= 0 && favOrder.indexOf(id) === i)
    .concat(favIds.filter((id) => favOrder.indexOf(id) < 0))
  const nameById = Object.create(null)
  try {
    if (cat) {
      const add = (arr) => { if (!Array.isArray(arr)) return; for (let i = 0; i < arr.length; i++) { const c = arr[i]; if (c && c.id && c.name && !nameById[c.id]) nameById[c.id] = String(c.name) } }
      if (typeof cat.freeChannels === 'function') add(cat.freeChannels())
      if (typeof cat.playableChannels === 'function') add(cat.playableChannels())
      if (typeof cat.favourites === 'function') add(cat.favourites())
      if (Array.isArray(cat.all)) add(cat.all)
    }
  } catch { /* best effort */ }
  const favourites = []
  for (let i = 0; i < ordered.length; i++) {
    const id = ordered[i]
    if (nameById[id]) favourites.push({ name: nameById[id], id: id })
  }
  const appearance = {
    family: prefs.family, style: prefs.style, size: prefs.size, theme: prefs.theme,
    glass: !!prefs.glass, glassIntensity: prefs.glassIntensity, glassLiquid: prefs.glassLiquid, glassBlur: prefs.glassBlur,
  }
  const tvSettings = {}
  try {
    for (const k of ['langs', 'langsDone', 'genres', 'freeOnly', 'startTab']) {
      const val = localStorage.getItem(k)
      if (val !== null) tvSettings[k] = String(val).slice(0, 400)
    }
  } catch { /* ignore */ }
  const dev = remoteDeviceInfo()
  return JSON.stringify({
    schema: REMOTE_SCHEMA,
    exportedAt: new Date().toISOString(),
    device: { name: dev.name, platform: dev.platform, version: dev.version },
    sources: sources,
    activeSources: active,
    favourites: favourites,
    appearance: appearance,
    tvSettings: tvSettings,
  })
}

function remoteApplyAppearance(a) {
  if (!a || typeof a !== 'object') return false
  const next = {}
  if (FAMILIES[a.family]) next.family = a.family
  if (STYLES[a.style]) next.style = a.style
  const size = Number(a.size)
  if (SIZES.indexOf(size) >= 0) next.size = size
  if (THEMES[a.theme]) next.theme = a.theme
  if (typeof a.glass === 'boolean') next.glass = a.glass
  const clamp = (v, fallback) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback }
  if (a.glassIntensity !== undefined) next.glassIntensity = clamp(a.glassIntensity, prefs.glassIntensity)
  if (a.glassLiquid !== undefined) next.glassLiquid = clamp(a.glassLiquid, prefs.glassLiquid)
  if (a.glassBlur !== undefined) next.glassBlur = clamp(a.glassBlur, prefs.glassBlur)
  savePrefs(next)
  try { refreshAppearanceRows() } catch { /* ignore */ }
  return true
}

function remoteApplySources(sync) {
  if (!Array.isArray(sync.sources) || !sync.sources.length) return false
  const seenId = Object.create(null)
  const seenUri = Object.create(null)
  const list = []
  for (let i = 0; i < sync.sources.length; i++) {
    const raw = sync.sources[i]
    if (!raw || typeof raw !== 'object') continue
    const uri = normalizeSourceUri(raw.uri)
    if (!uri || seenUri[uri]) continue
    let id = String(raw.id == null ? '' : raw.id).trim()
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/i.test(id) || seenId[id]) id = 'src-remote-' + (list.length + 1) + '-' + Date.now().toString(36)
    seenId[id] = 1
    seenUri[uri] = 1
    list.push({ id: id, name: cleanSourceName(raw.name, 'StreamBox'), uri: uri })
  }
  if (!list.length) return false
  applyManagedSourceList(list, null)
  const valid = Object.create(null)
  for (let i = 0; i < list.length; i++) valid[list[i].id] = 1
  let ids = []
  const rawActive = String(sync.activeSources || 'all').trim()
  if (rawActive && rawActive !== 'all') {
    ids = rawActive.split(',').map((x) => x.trim()).filter((id, idx, arr) => id && valid[id] && arr.indexOf(id) === idx)
  }
  const chosen = ids.length && ids.length !== list.length ? ids.join(',') : 'all'
  try {
    const api = window.__vistaarSourceApi
    if (api && typeof api.apply === 'function') api.apply(chosen)
  } catch { /* ignore */ }
  return true
}

function remoteApplyFavourites(favourites) {
  if (!Array.isArray(favourites)) return false
  const v = window.__v
  const cat = v && v.Catalog
  if (!cat) return false
  let current = []
  try { current = (localStorage.getItem('favs') || '').split(',').map((x) => x.trim()).filter(Boolean) } catch { current = [] }
  if (!favourites.length) {
    try { if (typeof cat.clearFavs === 'function') cat.clearFavs() } catch { /* ignore */ }
    try { localStorage.removeItem('favs'); localStorage.removeItem('favOrder'); localStorage.removeItem('favNames') } catch { /* ignore */ }
    return true
  }
  const pool = []
  try {
    if (typeof cat.freeChannels === 'function') { const a = cat.freeChannels() || []; for (let i = 0; i < a.length; i++) pool.push(a[i]) }
    if (typeof cat.playableChannels === 'function') { const a = cat.playableChannels() || []; for (let i = 0; i < a.length; i++) pool.push(a[i]) }
    if (Array.isArray(cat.all)) { for (let i = 0; i < cat.all.length; i++) pool.push(cat.all[i]) }
  } catch { /* ignore */ }
  const byName = Object.create(null)
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i]
    if (!c || !c.id || !c.name) continue
    const key = remoteNormName(c.name)
    if (key && !byName[key]) byName[key] = c.id
  }
  const matched = []
  const seen = Object.create(null)
  for (let i = 0; i < favourites.length; i++) {
    const f = favourites[i]
    const nm = typeof f === 'string' ? f : (f && (f.name || f.label)) || ''
    const key = remoteNormName(nm)
    const id = key ? byName[key] : ''
    if (id && !seen[id]) { seen[id] = 1; matched.push(id) }
  }
  if (!matched.length) return false
  try {
    for (let i = 0; i < current.length; i++) {
      const id = current[i]
      if (matched.indexOf(id) < 0 && typeof cat.isFav === 'function' && typeof cat.toggleFav === 'function' && cat.isFav(id)) cat.toggleFav(id)
    }
    for (let i = 0; i < matched.length; i++) {
      const id = matched[i]
      if (typeof cat.isFav === 'function' && typeof cat.toggleFav === 'function' && !cat.isFav(id)) cat.toggleFav(id)
    }
  } catch { /* ignore */ }
  try {
    localStorage.setItem('favs', matched.join(','))
    localStorage.setItem('favOrder', matched.join(','))
    let names = {}
    try { names = JSON.parse(localStorage.getItem('favNames') || '{}') || {} } catch { names = {} }
    const nextNames = {}
    for (let i = 0; i < matched.length; i++) if (names[matched[i]]) nextNames[matched[i]] = names[matched[i]]
    if (Object.keys(nextNames).length) localStorage.setItem('favNames', JSON.stringify(nextNames))
    else localStorage.removeItem('favNames')
  } catch { /* ignore */ }
  return true
}

function remoteApplyTvSettings(ts) {
  if (!ts || typeof ts !== 'object') return false
  let any = false
  try {
    for (const k of ['langs', 'langsDone', 'genres', 'freeOnly', 'startTab']) {
      if (typeof ts[k] === 'string' && ts[k].length <= 400) { localStorage.setItem(k, ts[k]); any = true }
    }
  } catch { /* ignore */ }
  return any
}

function remoteImportSync(input) {
  let data = input
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { return { ok: false, error: 'That is not valid sync JSON.' } }
  }
  if (!data || typeof data !== 'object' || data.schema !== REMOTE_SCHEMA) return { ok: false, error: 'Unsupported sync backup (expected lucifer.sync.v1).' }
  const applied = { sources: false, favourites: false, appearance: false, settings: false, favouritesSkipped: false }
  try { if (Array.isArray(data.sources) && data.sources.length) applied.sources = remoteApplySources(data) } catch { /* ignore */ }
  try {
    if (Array.isArray(data.favourites)) {
      applied.favourites = remoteApplyFavourites(data.favourites)
      if (!applied.favourites && data.favourites.length) applied.favouritesSkipped = true
    }
  } catch { /* ignore */ }
  try { if (data.appearance && typeof data.appearance === 'object') applied.appearance = remoteApplyAppearance(data.appearance) } catch { /* ignore */ }
  try { if (data.tvSettings && typeof data.tvSettings === 'object') applied.settings = remoteApplyTvSettings(data.tvSettings) } catch { /* ignore */ }
  try { if (remoteDialog) remoteRenderDialogInfo() } catch { /* ignore */ }
  let msg = 'Synced from phone'
  if (applied.sources) msg += ' - sources'
  if (applied.favourites) msg += ' - favourites'
  if (applied.appearance) msg += ' - appearance'
  if (applied.settings) msg += ' - settings'
  if (applied.favouritesSkipped) msg += ' (some favourites not found on this TV)'
  toast(msg)
  return { ok: true, applied: applied }
}

function remoteGetState() {
  let screen = ''
  let playing = false
  try {
    if (window.__v && window.__v.App && window.__v.App.name) screen = String(window.__v.App.name)
    const vid = document.querySelector('.screen.player video')
    playing = !!(vid && !vid.paused)
  } catch { /* ignore */ }
  return { screen: screen, title: '', channel: '', playing: playing }
}

/* ------------------------------------------------------------------ *
 *  Remote command execution (from phone via native server)
 * ------------------------------------------------------------------ */
function remoteKeyEvent(type, code) {
  const target = document.body || document.documentElement
  if (!target) return
  let ev
  try {
    ev = new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Unidentified' })
  } catch (e) {
    ev = document.createEvent('Event')
    ev.initEvent(type, true, true)
  }
  try {
    Object.defineProperty(ev, 'keyCode', { get: () => code })
    Object.defineProperty(ev, 'which', { get: () => code })
  } catch (e) { /* old engine fallback */ }
  try { target.dispatchEvent(ev) } catch (e) { /* ignore */ }
}

function remoteTapKey(code, holdUpMs) {
  remoteKeyEvent('keydown', code)
  setTimeout(() => { try { remoteKeyEvent('keyup', code) } catch (e) {} }, typeof holdUpMs === 'number' ? holdUpMs : 35)
}

function remoteVolumeBy(delta) {
  if (playerVideo) {
    try { adjustVolume(delta); return true } catch (e) { /* ignore */ }
  }
  toast('Volume controls work while a channel is playing')
  return false
}
function remoteToggleMute() {
  if (playerVideo) {
    try { toggleMute(); return true } catch (e) { /* ignore */ }
  }
  toast('Mute works while a channel is playing')
  return false
}

const REMOTE_KEY_CODES = { left: 37, up: 38, right: 39, down: 40, ok: 13, back: 461, chup: 427, chdown: 428, play: 415, pause: 19 }

function remoteHandleKey(key) {
  const k = String(key || '').trim().toLowerCase()
  if (k === 'volup') return remoteVolumeBy(5)
  if (k === 'voldown') return remoteVolumeBy(-5)
  if (k === 'mute') return remoteToggleMute()
  if (k === 'home') {
    try { if (srcEditUi) closeSourceEdit(false) } catch { /* ignore */ }
    try { if (srcUi) closeSourceManager(false) } catch { /* ignore */ }
    try { if (window.__v && window.__v.App && typeof window.__v.App.go === 'function') window.__v.App.go('home') } catch { /* ignore */ }
    return true
  }
  if (k === 'menu') {
    try { if (window.__v && window.__v.App && typeof window.__v.App.go === 'function') window.__v.App.go('settings') } catch { /* ignore */ }
    return true
  }
  if (k === 'back' && remoteDialog) { closeRemoteDialog(true); return true }
  const code = REMOTE_KEY_CODES[k]
  if (!code) return false
  remoteTapKey(code, k === 'ok' ? 40 : 35)
  return true
}

function remoteTypeSearchQuery(q) {
  const text = String(q || '').slice(0, 60)
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    let code = 0
    if (/[a-zA-Z]/.test(ch)) code = ch.toUpperCase().charCodeAt(0)
    else if (/[0-9]/.test(ch)) code = 48 + (ch.charCodeAt(0) - 48)
    else if (ch === ' ') code = 32
    if (!code) continue
    ;((c) => {
      setTimeout(() => {
        remoteKeyEvent('keydown', c)
        setTimeout(() => { try { remoteKeyEvent('keyup', c) } catch (e) {} }, 15)
      }, i * 22)
    })(code)
  }
}

function remoteSearch(text) {
  const v = window.__v
  if (!v || !v.App || typeof v.App.go !== 'function') return false
  try {
    if (srcEditUi) closeSourceEdit(false)
    if (srcUi) closeSourceManager(false)
    v.App.go('search')
  } catch (e) { return false }
  const q = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 60)
  if (q) {
    setTimeout(() => { remoteTypeSearchQuery(q); toast('Search from phone: ' + q) }, 260)
  } else {
    toast('Search opened from phone')
  }
  return true
}

function remoteSendStreamBox(uriRaw, nameRaw, modeRaw) {
  const uri = normalizeSourceUri(uriRaw)
  if (!uri) { toast('Phone sent an invalid StreamBox link'); return { ok: false, error: 'invalid_link' } }
  const isAdd = modeRaw === 'add'
  const list = readSourceList()
  const mainId = 'main-streambox'
  const dup = list.find((s) => s.uri === uri && s.id !== (isAdd ? '' : mainId))
  if (dup) {
    toast('StreamBox link already used by "' + dup.name + '"')
    return { ok: false, error: 'duplicate', name: dup.name }
  }
  const nm = cleanSourceName(nameRaw, '')
  let next = []
  let changedId = mainId
  if (!isAdd) {
    const idx = list.findIndex((s) => s.id === mainId)
    if (idx >= 0) {
      next = list.map((s) => s.id === mainId ? { id: mainId, name: nm || s.name, uri: uri } : s)
    } else {
      next = [{ id: mainId, name: nm || 'Main StreamBox', uri: uri }].concat(list)
    }
  } else {
    changedId = 'src-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)
    while (list.some((s) => s.id === changedId)) changedId += 'x'
    next = list.concat([{ id: changedId, name: nm || 'StreamBox', uri: uri }])
  }
  applyManagedSourceList(next, 'row:' + changedId)
  if (isAdd) {
    try {
      const activeRaw = String(localStorage.getItem('msSource') || 'all').trim()
      if (activeRaw && activeRaw !== 'all') {
        const ids = activeRaw.split(',').map((x) => x.trim()).filter(Boolean)
        if (ids.length && ids.indexOf(changedId) < 0) {
          ids.push(changedId)
          const api = window.__vistaarSourceApi
          if (api && typeof api.apply === 'function') api.apply(ids.join(','))
        }
      }
    } catch { /* ignore */ }
  }
  toast(isAdd ? 'New StreamBox source received from phone' : 'StreamBox link updated from phone')
  return { ok: true, id: changedId }
}

function remoteHandleText(text) {
  const q = String(text == null ? '' : text).trim()
  if (!q) return false
  try {
    if (window.__v && window.__v.App && window.__v.App.name === 'search') {
      remoteTypeSearchQuery(q)
      return true
    }
  } catch { /* ignore */ }
  return remoteSearch(q)
}

function remoteReceive(cmd) {
  if (!cmd || typeof cmd !== 'object') return { ok: false, error: 'bad_command' }
  const type = String(cmd.type || '').toLowerCase()
  if (type === 'key') return { ok: remoteHandleKey(cmd.key) }
  if (type === 'search') return { ok: remoteSearch(cmd.text || '') }
  if (type === 'text') return { ok: remoteHandleText(cmd.text || '') }
  if (type === 'streambox') return remoteSendStreamBox(cmd.uri, cmd.name, cmd.mode)
  if (type === 'sync') return remoteImportSync(cmd.sync)
  return { ok: false, error: 'unknown_command' }
}

/* ------------------------------------------------------------------ *
 *  Remote dialog + Settings row
 * ------------------------------------------------------------------ */
function remoteStatusLabel() {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return 'Tizen: not available'
  const info = remoteInfoCache
  if (info && info.running) {
    const n = Array.isArray(info.clients) ? info.clients.length : 0
    return 'On - ' + (n ? (n === 1 ? '1 phone' : n + ' phones') : 'no phones')
  }
  if (info && info.error && remoteBusyStart) return 'Starting...'
  if (info && info.error) return 'Error'
  return remoteEnabledFlag() ? 'Starting...' : 'Off'
}

function remoteRenderRemoteRow() {
  try { ensureRemoteRow() } catch { /* ignore */ }
}

function ensureRemoteRow() {
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-remote-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-remote-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus')
    row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'Phone Remote & Sync'
    if (desc) desc.textContent = 'Scan the TV QR on the Lucifer AstraX phone app: remote, StreamBox links and sync'
    value.textContent = remoteStatusLabel()
    row.addEventListener('click', () => { openRemoteDialog() })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    const now = remoteStatusLabel()
    if (value.textContent !== now) value.textContent = now
  }
}

function remoteEnsureStyle() {
  if (document.getElementById('vs-remote-style')) return
  const st = document.createElement('style')
  st.id = 'vs-remote-style'
  st.textContent = [
    '.vs-remote-dlg{width:1240px!important;max-width:calc(100vw - 120px);box-sizing:border-box;padding:34px 44px 30px!important}',
    '.vs-remote-dlg h3{font-size:34px!important;margin:0 0 8px!important}',
    '.vs-remote-dlg .vs-remote-lead{font-size:19px!important;line-height:1.35;color:var(--muted);margin:0 0 20px!important;max-width:1100px}',
    '.vs-remote-grid{display:flex;align-items:center;gap:34px;margin:8px 0 20px}',
    '.vs-remote-qr{flex:0 0 360px;width:360px;height:360px;border-radius:20px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;color:#111;text-align:center;font-size:18px;line-height:1.35;padding:10px;box-sizing:border-box}',
    '.vs-remote-qr svg{display:block;width:100%!important;height:100%!important}',
    '.vs-remote-qr-empty{padding:22px;color:#222;font-weight:600}',
    '.vs-remote-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}',
    '.vs-remote-status{font-size:24px;font-weight:650;color:var(--text)}',
    '.vs-remote-status.bad{color:#ff8b80}',
    '.vs-remote-code{font-size:21px;color:var(--text2)}',
    '.vs-remote-code b{font-family:Consolas,monospace;font-size:36px;letter-spacing:.14em;color:var(--text);margin-left:12px}',
    '.vs-remote-addr{font-size:20px;color:var(--text2);font-family:Consolas,monospace;word-break:break-all}',
    '.vs-remote-clients{font-size:19px;color:var(--muted);line-height:1.35}',
    '.vs-remote-note{font-size:16px;color:var(--muted);line-height:1.35;margin-top:4px}',
    '.vs-remote-actions{display:flex;justify-content:flex-end;gap:14px;flex-wrap:wrap}',
    '.vs-remote-actions .btn{flex:0 0 auto!important;margin-left:0!important;min-width:150px;padding-left:24px!important;padding-right:24px!important;font-size:20px!important;min-height:58px}',
    'html.vs-tv .vs-remote-actions .btn{font-size:22px!important}',
  ].join('\n')
  document.head.appendChild(st)
}

function remoteQrSvg(text, px, ecl) {
  try {
    const qr = qrcode(0, ecl || 'M')
    qr.addData(String(text))
    qr.make()
    const n = qr.getModuleCount()
    const border = 4
    const size = n + border * 2
    let d = ''
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) d += 'M' + (c + border) + ',' + (r + border) + 'h1v1h-1z'
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" width="' + px + '" height="' + px + '" shape-rendering="crispEdges" aria-label="Pairing QR code"><rect width="' + size + '" height="' + size + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>'
  } catch (e) {
    return ''
  }
}

function remoteBackupCode() {
  try {
    const json = remoteExportSync()
    if (!json) return ''
    let b = btoa(unescape(encodeURIComponent(String(json))))
    b = b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    return 'ASTRAX-BACKUP1:' + b
  } catch { return '' }
}

function remoteClientNames(info) {
  if (!info || !Array.isArray(info.clients)) return []
  return info.clients.map((c) => String((c && c.name) || 'Phone')).filter(Boolean)
}

function remoteRenderDialogInfo() {
  const ui = remoteDialog
  if (!ui) return
  const kind = remoteHostKind()
  const info = remoteInfoCache
  ui.exportBtn && (ui.exportBtn.style.display = kind === 'desktop' ? '' : 'none')
  ui.importBtn && (ui.importBtn.style.display = kind === 'desktop' ? '' : 'none')
  if (ui.backupQrBtn) ui.backupQrBtn.textContent = remoteBackupQrMode ? 'Pairing QR' : 'Backup QR'
  if (remoteBackupQrMode) {
    const code = remoteBackupCode()
    ui.status.classList.remove('bad')
    if (!code || code.length > 2300) {
      ui.status.textContent = 'Backup is too large for a QR code'
      ui.status.classList.add('bad')
      ui.code.textContent = ''
      ui.addr.textContent = ''
      ui.clients.textContent = 'Use Export backup on desktop, or push phone data from the Lucifer AstraX phone app (Sync & backup).'
      ui.qr.innerHTML = '<div class="vs-remote-qr-empty">Backup too large for QR. Use a backup file instead.</div>'
      ui.qrUrl = ''
      return
    }
    const key = 'backup:' + code
    if (ui.qrUrl !== key) {
      const svg = remoteQrSvg(code, 340, 'L')
      if (svg) { ui.qr.innerHTML = svg; ui.qrUrl = key }
    }
    ui.status.textContent = 'Backup QR ready - scan with the Lucifer AstraX phone app'
    ui.code.innerHTML = 'Backup snapshot<b>' + code.length + ' chars</b>'
    ui.addr.textContent = 'Sources, favourites, appearance and settings'
    ui.clients.textContent = 'On the phone: Phone remote & sync \u2192 Import backup QR.'
    return
  }
  if (kind === 'unsupported' || (info && info.unsupported)) {
    ui.status.textContent = 'Phone Remote not supported on this TV'
    ui.status.classList.add('bad')
    ui.code.textContent = ''
    ui.addr.textContent = ''
    ui.clients.textContent = 'Android TV, LG webOS and Windows can pair with the phone app. On Samsung Tizen, use Export / Import backup in the phone app to move data manually.'
    ui.qr.innerHTML = '<div class="vs-remote-qr-empty">Tizen web widgets cannot host a local pairing server.</div>'
    ui.qrUrl = ''
    return
  }
  if (!info) {
    ui.status.textContent = 'Starting TV remote server...'
    ui.status.classList.remove('bad')
    ui.code.textContent = ''
    ui.addr.textContent = ''
    ui.clients.textContent = ''
    if (!ui.qr.querySelector('svg')) ui.qr.innerHTML = '<div class="vs-remote-qr-empty">Preparing pairing QR...</div>'
    return
  }
  ui.status.classList.remove('bad')
  if (!info.running) {
    ui.status.textContent = info.error ? ('Remote unavailable: ' + info.error) : 'Remote server is starting...'
    if (info.error) ui.status.classList.add('bad')
    ui.code.textContent = ''
    ui.addr.textContent = ''
    ui.clients.textContent = ''
    ui.qr.innerHTML = '<div class="vs-remote-qr-empty">' + (info.error ? 'QR unavailable. Make sure the TV is connected to your home Wi-Fi.' : 'Preparing pairing QR...') + '</div>'
    ui.qrUrl = ''
    return
  }
  ui.status.textContent = 'Remote is on - scan with Lucifer AstraX phone app'
  const code = String(info.code || '')
  ui.code.innerHTML = 'Pairing code<b>' + (code.length === 6 ? code.slice(0, 3) + ' ' + code.slice(3) : code) + '</b>'
  ui.addr.textContent = 'TV address  ' + String(info.ip || '') + ':' + String(info.port || '')
  const names = remoteClientNames(info)
  if (!names.length) ui.clients.textContent = 'No phones paired yet.'
  else {
    const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? ' +' + (names.length - 4) + ' more' : '')
    ui.clients.textContent = 'Paired phones (' + names.length + '): ' + shown
  }
  const url = String(info.url || '')
  if (url && url !== ui.qrUrl) {
    const svg = remoteQrSvg(url, 340)
    if (svg) { ui.qr.innerHTML = svg; ui.qrUrl = url }
  }
}

function openRemoteDialog() {
  if (remoteDialog) { remoteRenderDialogInfo(); return }
  remoteBackupQrMode = false
  const screen = $('.screen') || document.getElementById('app') || document.body
  remoteEnsureStyle()
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-remote-bg'
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-remote-dlg'
  const h = document.createElement('h3'); h.textContent = 'Phone Remote & Sync'
  const lead = document.createElement('p'); lead.className = 'vs-remote-lead'
  lead.textContent = 'Scan this QR with the Lucifer AstraX phone app on the same Wi-Fi. Use the phone as a remote (D-pad, volume, channels, search), send StreamBox IDs/links without TV typing, and sync sources, favourites and settings between devices.'
  const grid = document.createElement('div'); grid.className = 'vs-remote-grid'
  const qr = document.createElement('div'); qr.className = 'vs-remote-qr'
  const info = document.createElement('div'); info.className = 'vs-remote-info'
  const status = document.createElement('div'); status.className = 'vs-remote-status'
  const code = document.createElement('div'); code.className = 'vs-remote-code'
  const addr = document.createElement('div'); addr.className = 'vs-remote-addr'
  const clients = document.createElement('div'); clients.className = 'vs-remote-clients'
  const note = document.createElement('div'); note.className = 'vs-remote-note'
  note.textContent = 'Only works on your home network. Scanning the QR pairs this phone once; the phone keeps a private access token. Use "Forget all phones" to revoke every paired device.'
  info.appendChild(status); info.appendChild(code); info.appendChild(addr); info.appendChild(clients); info.appendChild(note)
  grid.appendChild(qr); grid.appendChild(info)
  const actions = document.createElement('div'); actions.className = 'bs vs-remote-actions'
  const mkBtn = (label, cls, fn) => {
    const b = document.createElement('div')
    b.className = 'btn' + (cls ? ' ' + cls : '')
    b.setAttribute('data-f', '')
    b.setAttribute('role', 'button')
    b.textContent = label
    b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(ev) })
    actions.appendChild(b)
    return b
  }
  const backupQrBtn = mkBtn('Backup QR', 'ghost', () => {
    remoteBackupQrMode = !remoteBackupQrMode
    if (remoteDialog) remoteDialog.qrUrl = ''
    remoteRenderDialogInfo()
  })
  let exportBtn = null, importBtn = null
  if (remoteHostKind() === 'desktop') {
    exportBtn = mkBtn('Export backup', 'ghost', () => remoteDesktopExport())
    importBtn = mkBtn('Import backup', 'ghost', () => remoteDesktopImport())
  }
  const forgetBtn = mkBtn('Forget all phones', 'ghost', () => remoteForgetAll())
  const doneBtn = mkBtn('Done', '', () => closeRemoteDialog(true))
  dlg.appendChild(h); dlg.appendChild(lead); dlg.appendChild(grid); dlg.appendChild(actions)
  bg.appendChild(dlg); screen.appendChild(bg)
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch { prevFocus = null }
  remoteDialog = { bg: bg, dlg: dlg, qr: qr, status: status, code: code, addr: addr, clients: clients, backupQrBtn: backupQrBtn, exportBtn: exportBtn, importBtn: importBtn, forgetBtn: forgetBtn, doneBtn: doneBtn, prevFocus: prevFocus, qrUrl: '' }
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
  try { if (window.__v && typeof window.__v.focus === 'function') window.__v.focus(doneBtn) } catch { /* ignore */ }
  bg.addEventListener('click', (ev) => { if (ev.target === bg) closeRemoteDialog(true) })
  remoteEnsureStarted(true).then(() => { remoteRenderDialogInfo(); remoteRenderRemoteRow() })
  remoteRenderDialogInfo()
}

function closeRemoteDialog(restoreFocus) {
  const ui = remoteDialog
  if (!ui) return
  remoteDialog = null
  remoteBackupQrMode = false
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch { /* ignore */ }
  try {
    const api = window.__vistaarSourceApi
    const screen = $('.screen') || document.getElementById('app')
    if (api && api.scope) api.scope(screen || document)
    if (restoreFocus !== false && ui.prevFocus && document.contains(ui.prevFocus) && window.__v && typeof window.__v.focus === 'function') window.__v.focus(ui.prevFocus)
  } catch { /* ignore */ }
}

function remoteForgetAll() {
  const kind = remoteHostKind()
  if (kind === 'unsupported') return
  remoteHostCall('remoteForgetAll', {}).then((info) => {
    if (info && info.returnValue !== false) remoteInfoCache = info
    if (kind === 'webos') remoteSaveStoredClients([])
    remoteRenderDialogInfo()
    remoteRenderRemoteRow()
    toast('Paired phones forgotten')
  }).catch(() => toast('Could not forget phones'))
}

function remoteDesktopExport() {
  const api = window.vistaarDesktop
  if (!api || typeof api.remoteSaveFile !== 'function') { toast('Backup export is not available'); return }
  let json = ''
  try { json = remoteExportSync() } catch (e) { json = '' }
  if (!json) { toast('Nothing to export'); return }
  const d = new Date()
  const name = 'lucifer-astraX-sync-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json'
  Promise.resolve(api.remoteSaveFile({ json: json, name: name })).then((res) => {
    if (res && res.ok) toast('Backup saved')
    else if (!res || !res.canceled) toast((res && res.error) || 'Export failed')
  }).catch((e) => toast('Export failed'))
}

function remoteDesktopImport() {
  const api = window.vistaarDesktop
  if (!api || typeof api.remoteOpenFile !== 'function') { toast('Backup import is not available'); return }
  Promise.resolve(api.remoteOpenFile()).then((res) => {
    if (!res || !res.ok) {
      if (!res || !res.canceled) toast((res && res.error) || 'Import failed')
      return
    }
    const r = remoteImportSync(res.json)
    if (!r.ok) toast(r.error || 'Invalid backup file')
  }).catch(() => toast('Import failed'))
}

window.__luciferRemote = {
  receive: remoteReceive,
  exportSync: remoteExportSync,
  importSync: remoteImportSync,
  getState: remoteGetState,
  status: remoteStatusLabel,
  open: openRemoteDialog,
  close: closeRemoteDialog,
  forgetAll: remoteForgetAll,
  _test: {
    key: remoteHandleKey, search: remoteSearch, streamBox: remoteSendStreamBox, sync: remoteImportSync,
    poll: remotePollOnce, exportSync: remoteExportSync, qrSvg: remoteQrSvg, hostKind: remoteHostKind,
    backupCode: remoteBackupCode, setBackupMode: (v) => { remoteBackupQrMode = !!v; if (remoteDialog) remoteDialog.qrUrl = ''; remoteRenderDialogInfo() },
  },
}

setTimeout(() => {
  try {
    if (remoteEnabledFlag() && remoteHostKind() !== 'unsupported' && !remoteDialog) {
      remoteEnsureStarted(false).then(() => { if (remoteDialog) remoteRenderDialogInfo() })
    }
  } catch { /* ignore */ }
}, 2600)

  /* LUCIFER_REMOTE_END */
  /* LUCIFER_EPG_BEGIN */
/* ------------------------------------------------------------------ *
 *  EPG Mini Guide, Reminders & Catch-up (TV / Desktop overlay)
 *  Uses the EPG engine bundled in the patched TV app:
 *    window.__luciferEpgEngine (Ri)  - Jio EPG fetch + memory cache
 *    window.__luciferGuideChannels() - channels with a numeric EPG id
 *    window.__luciferEpgId(ch)       - numeric tvg-id helper
 *  Adds: Settings row + Guide tools, player NOW/NEXT strip, Remind me
 *  buttons in the programme preview, programme search (OSK on TV),
 *  reminders list, start popup with optional auto-switch, catch-up play.
 * ------------------------------------------------------------------ */
const EPG_REM_KEY = 'lucifer.reminders.v1'
const EPG_FIRED_KEY = 'lucifer.reminders.fired.v1'
const EPG_AUTO_KEY = 'lucifer.reminders.auto.v1'
const EPG_LABEL_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EPG_LABEL_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
let epgReminders = []
let epgFired = []
let epgAutoSwitch = true
let epgModalUi = null
let epgModalReturnFocus = null
let epgSearchState = null
let epgReminderPop = null
let epgPanelKey = ''
let epgPlayerCache = { chKey: '', at: 0, cur: null, nxt: null, pending: false }
let epgGuideUiDay = -1
let epgStyleAdded = false
let epgTickCount = 0

function epgNotify(msg) { try { toast(msg) } catch (e) { /* ignore */ } }

function epgReadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    return JSON.parse(raw)
  } catch (e) { return fallback }
}
function epgWriteStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch (e) { /* ignore */ }
}

function epgLoadReminders() {
  const list = epgReadStorage(EPG_REM_KEY, [])
  epgReminders = Array.isArray(list) ? list.filter((r) => r && r.id && typeof r.startMs === 'number') : []
  const fired = epgReadStorage(EPG_FIRED_KEY, [])
  epgFired = Array.isArray(fired) ? fired.filter((x) => typeof x === 'string') : []
  try { localStorage.getItem(EPG_AUTO_KEY) === '0' ? (epgAutoSwitch = false) : (epgAutoSwitch = true) } catch (e) { epgAutoSwitch = true }
}
epgLoadReminders()

function epgSaveReminders(syncNative) {
  epgWriteStorage(EPG_REM_KEY, epgReminders)
  epgWriteStorage(EPG_FIRED_KEY, epgFired.slice(-80))
  try { localStorage.setItem(EPG_AUTO_KEY, epgAutoSwitch ? '1' : '0') } catch (e) { /* ignore */ }
  if (syncNative !== false) epgNativeSave()
}

function epgNativeSave() {
  try {
    if (window.AndroidTV && typeof window.AndroidTV.remindersSave === 'function') {
      window.AndroidTV.remindersSave(JSON.stringify({ autoSwitch: epgAutoSwitch, reminders: epgReminders }))
    }
  } catch (e) { /* ignore */ }
}

function epgNativeSync() {
  try {
    if (!window.AndroidTV || typeof window.AndroidTV.remindersGet !== 'function') return
    const raw = window.AndroidTV.remindersGet()
    if (!raw) return
    const o = JSON.parse(raw)
    if (!o || typeof o !== 'object') return
    const nativeList = Array.isArray(o.reminders) ? o.reminders.filter((r) => r && r.id && typeof r.startMs === 'number') : null
    if (nativeList && JSON.stringify(nativeList) !== JSON.stringify(epgReminders)) {
      epgReminders = nativeList
      epgWriteStorage(EPG_REM_KEY, epgReminders)
    }
    if (typeof o.autoSwitch === 'boolean' && o.autoSwitch !== epgAutoSwitch) {
      epgAutoSwitch = o.autoSwitch
      try { localStorage.setItem(EPG_AUTO_KEY, epgAutoSwitch ? '1' : '0') } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
}

function epgEngine() {
  try { return window.__luciferEpgEngine || null } catch (e) { return null }
}
function epgChannels() {
  try {
    const a = window.__luciferGuideChannels
    const list = typeof a === 'function' ? a() : []
    return Array.isArray(list) ? list : []
  } catch (e) { return [] }
}
function epgIdOf(ch) {
  try {
    if (typeof window.__luciferEpgId === 'function') return String(window.__luciferEpgId(ch) || '')
  } catch (e) { /* ignore */ }
  if (!ch) return ''
  const t = String(ch.tvgId || '').trim()
  if (/^\d{1,4}$/.test(t)) return t
  return /^\d{1,4}$/.test(String(ch.id || '')) ? String(ch.id) : ''
}
function epgLoad(channelOrId, day) {
  const engine = epgEngine()
  const eid = typeof channelOrId === 'object' ? epgIdOf(channelOrId) : String(channelOrId || '')
  if (!engine || !eid || (!/^\d{1,4}$/.test(eid) && !/^fx:/.test(eid))) return Promise.resolve([])
  try {
    return Promise.resolve(engine.load(eid, day || 0)).then((list) => Array.isArray(list) ? list : []).catch(() => [])
  } catch (e) { return Promise.resolve([]) }
}
function epgNowNextFrom(list, now) {
  if (!Array.isArray(list) || !list.length) return { cur: null, nxt: null }
  let cur = null, nxt = null
  for (let i = 0; i < list.length; i++) {
    const p = list[i]
    if (now >= p.start && now < p.end) { cur = p; break }
  }
  for (let i = 0; i < list.length; i++) {
    const p = list[i]
    if (p.start > now && (!nxt || p.start < nxt.start)) nxt = p
  }
  return { cur: cur, nxt: nxt }
}
function epgGet(channel, day) {
  return epgLoad(channel, day).then((list) => epgNowNextFrom(list, Date.now()))
}

function epgFmtTime(ms) {
  try {
    const d = new Date(ms)
    let hh = d.getHours()
    const mm = String(d.getMinutes()).padStart(2, '0')
    const ap = hh >= 12 ? 'pm' : 'am'
    hh = hh % 12 || 12
    return hh + ':' + mm + ' ' + ap
  } catch (e) { return '' }
}
function epgFmtDay(ms) {
  const d = new Date(ms)
  return EPG_LABEL_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + EPG_LABEL_MONTHS[d.getMonth()]
}
function epgChannelById(id) {
  if (!id) return null
  const list = epgChannels()
  for (let i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i]
  return epgFindInCatalogById(id)
}
function epgFindInCatalogById(id) {
  if (!id) return null
  try {
    const cat = window.__v && window.__v.Catalog
    if (cat) {
      const pools = []
      if (typeof cat.freeChannels === 'function') pools.push(cat.freeChannels() || [])
      if (typeof cat.playableChannels === 'function') pools.push(cat.playableChannels() || [])
      for (let j = 0; j < pools.length; j++) {
        for (let i = 0; i < pools[j].length; i++) if (String(pools[j][i].id) === String(id)) return pools[j][i]
      }
    }
    const free = window.__v && window.__v.Free
    if (free && typeof free.channelView === 'function') {
      const v = free.channelView(id)
      if (v) return v
    }
  } catch (e) { /* ignore */ }
  return null
}
function epgFindChannelByName(name) {
  const n = String(name || '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!n) return null
  const tryList = (arr) => {
    if (!Array.isArray(arr)) return null
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i]
      if (c && String(c.name || '').toLowerCase().replace(/\s+/g, ' ').trim() === n) return c
    }
    return null
  }
  let c = tryList(epgChannels())
  if (c) return c
  try {
    const cat = window.__v && window.__v.Catalog
    if (cat) {
      c = tryList(cat.freeChannels && cat.freeChannels()) || tryList(cat.playableChannels && cat.playableChannels())
    }
  } catch (e) { /* ignore */ }
  return c
}
function epgAllPlayable() {
  const out = []
  const seen = {}
  try {
    const cat = window.__v && window.__v.Catalog
    const add = (arr) => {
      if (!Array.isArray(arr)) return
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i]
        if (!c || !c.id || seen[c.id]) continue
        seen[c.id] = 1
        out.push(c)
      }
    }
    if (cat) { add(cat.freeChannels && cat.freeChannels()); add(cat.playableChannels && cat.playableChannels()) }
  } catch (e) { /* ignore */ }
  return out
}

/* ------------------------------------------------------------------ *
 *  Reminders storage / engine
 * ------------------------------------------------------------------ */
function epgReminderId(channel, program) {
  return String((channel && channel.id) || (channel && epgIdOf(channel)) || '') + '|' + String(program && program.start || '') + '|' + String(program && (program.srno || program.title) || '')
}
function epgHasReminder(channel, program) {
  const id = epgReminderId(channel, program)
  for (let i = 0; i < epgReminders.length; i++) if (epgReminders[i].id === id) return true
  return false
}
function epgAddReminder(channel, program) {
  epgNativeSync()
  if (!channel || !program || !program.start || !program.end) { epgNotify('Programme time is missing'); return false }
  if (program.end < Date.now()) { epgNotify('That programme has already ended'); return false }
  if (program.start < Date.now() - 95000) { epgNotify('That programme has already started'); return false }
  const id = epgReminderId(channel, program)
  for (let i = 0; i < epgReminders.length; i++) {
    if (epgReminders[i].id === id) { epgNotify('Reminder already set'); return true }
  }
  epgReminders.push({
    id: id,
    channelId: String(channel.id || ''),
    channelName: String(channel.name || 'Channel'),
    channelTvgId: epgIdOf(channel),
    programTitle: String(program.title || 'Programme'),
    desc: String(program.desc || '').slice(0, 300),
    startMs: Number(program.start),
    endMs: Number(program.end),
    srno: program.srno || 0,
    showId: program.showId || '',
    showtime: program.showtime || '',
    createdAt: Date.now(),
  })
  epgReminders.sort((a, b) => a.startMs - b.startMs)
  epgSaveReminders()
  epgNotify('Reminder set: ' + program.title + ' at ' + epgFmtTime(program.start))
  return true
}
function epgRemoveReminderById(id) {
  epgNativeSync()
  const before = epgReminders.length
  epgReminders = epgReminders.filter((r) => r.id !== id)
  if (epgReminders.length !== before) {
    epgSaveReminders()
    epgNotify('Reminder removed')
    return true
  }
  return false
}
function epgToggleReminder(channel, program) {
  const id = epgReminderId(channel, program)
  if (epgHasReminder(channel, program)) { epgRemoveReminderById(id); return false }
  return epgAddReminder(channel, program)
}
function epgUpcomingReminders() {
  const now = Date.now()
  return epgReminders.filter((r) => r.endMs > now - 60000).sort((a, b) => a.startMs - b.startMs)
}

function epgCurrentPlayerChannel() {
  try {
    const app = window.__v && window.__v.App
    if (!app || app.name !== 'player') return null
    const cur = window.__luciferEpgCur
    if (cur && cur.id && Date.now() - (cur.at || 0) < 12000) {
      const ch = epgChannelById(cur.id)
      if (ch) return ch
    }
    const params = app.params || {}
    if (params.id) {
      const ch = epgChannelById(params.id)
      if (ch) return ch
    }
  } catch (e) { /* ignore */ }
  return null
}

function epgSameChannel(a, b) {
  if (!a || !b) return false
  if (String(a.id) === String(b.id)) return true
  const ta = epgIdOf(a), tb = epgIdOf(b)
  return !!(ta && tb && ta === tb)
}

function epgOpenChannel(channel, opts) {
  if (!channel) return false
  const v = window.__v
  if (!v || !v.App || typeof v.App.go !== 'function') return false
  const current = epgCurrentPlayerChannel()
  if (current && epgSameChannel(current, channel) && !(opts && opts.force)) {
    epgNotify('Already watching ' + (channel.name || 'this channel'))
    return true
  }
  try {
    const all = epgAllPlayable()
    let chosen = null
    for (let i = 0; i < all.length; i++) if (String(all[i].id) === String(channel.id)) { chosen = all[i]; break }
    if (!chosen) { chosen = channel; all.unshift(channel) }
    v.App.go('player', { id: chosen.id, chs: all, from: { name: 'home' } })
    return true
  } catch (e) { return false }
}

function epgOpenChannelByRef(id, name) {
  const ch = (id && epgChannelById(id)) || (name && epgFindChannelByName(name))
  if (!ch) { epgNotify('Reminder channel is not available right now'); return false }
  return epgOpenChannel(ch, { force: true })
}
function epgOpenChannelByRefPlaceholder() { return false }

/* ------------------------------------------------------------------ *
 *  Catch-up support
 * ------------------------------------------------------------------ */
function epgJioTokensPresent() {
  try { return !!(localStorage.getItem('auth') && localStorage.getItem('sso')) } catch (e) { return false }
}
function epgBuildCatchupUrl(channel, program) {
  const now = Date.now()
  if (!channel || !program) return ''
  if (program.catchupUrl) return String(program.catchupUrl)
  const tpl = String(channel.catchupSource || '').trim()
  if (tpl) {
    if (program.start > now) return ''
    const days = Number(channel.catchupDays) || 0
    if (days > 0 && now - program.start > days * 86400000) return ''
    const start = Math.floor(program.start / 1000)
    const end = Math.floor(program.end / 1000)
    const dur = Math.max(0, end - start)
    const stamp = Math.floor(now / 1000)
    let built = tpl
      .replace(/\$\{start\}/g, String(start))
      .replace(/\$\{end\}/g, String(end))
      .replace(/\$\{duration\}/g, String(dur))
      .replace(/\$\{timestamp\}/g, String(stamp))
      .replace(/\$\{lutc\}/g, String(stamp))
    const mode = String(channel.catchup || '').toLowerCase()
    if (mode === 'append' || /^[?&]/.test(built)) {
      const base = String(channel.url || '').trim()
      if (base) built = base + (base.indexOf('?') >= 0 && built.charAt(0) === '?' ? '&' + built.slice(1) : built)
    } else if (!/^https?:\/\//i.test(built)) {
      try { built = new URL(built, String(channel.url || '')).toString() } catch (e) { built = '' }
    }
    if (/^https?:\/\//i.test(built)) return built
  }
  return ''
}
function epgCatchupPossible(channel, program) {
  if (!channel || !program) return false
  if (program.catchupUrl) return true
  if (epgBuildCatchupUrl(channel, program)) return true
  if (program.catchup && epgJioTokensPresent()) return true
  return false
}
function epgResolveCatchup(channel, program) {
  const direct = epgBuildCatchupUrl(channel, program)
  if (direct) return Promise.resolve(direct)
  if (!program || !program.catchup) return Promise.resolve('')
  if (!epgJioTokensPresent()) return Promise.resolve('')
  // Jio catch-up geturl (needs valid signed-in tokens; public EPG alone cannot replay).
  try {
    const auth = localStorage.getItem('auth') || '', sso = localStorage.getItem('sso') || ''
    const sub = localStorage.getItem('subscriberId') || '', uid = localStorage.getItem('uniqueId') || ''
    const deviceId = localStorage.getItem('deviceId') || ''
    const chId = epgIdOf(channel)
    const srno = String(program.srno || '')
    const form = new URLSearchParams({
      stream_type: 'Catchup', channel_id: chId, srno: srno,
      programId: String(program.showId || srno), showtime: String(program.showtime || '000000').replace(/:/g, ''),
      begin: String(program.start), end: String(program.end),
    }).toString()
    return fetch('https://jiotvapi.media.jio.com/playback/apis/v1.1/geturl?langId=6', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded', appkey: 'NzNiMDhlYzQyNjJm', devicetype: 'phone', os: 'android',
        osVersion: '11', versionCode: '424', uniqueId: uid, ssotoken: sso, accesstoken: auth, subscriberId: sub,
        userId: sub, deviceId: deviceId, 'x-platform': 'android', usergroup: 'tvYR7NSNn7rymo3F', lbcookie: '1',
        channel_id: chId, srno: srno,
      },
      body: form,
    }).then((r) => r.ok ? r.json() : null).then((j) => {
      if (!j) return ''
      const u = j.result || (j.mpd && j.mpd.result) || ''
      return /^https?:\/\//i.test(String(u)) ? String(u) : ''
    }).catch(() => '')
  } catch (e) { return Promise.resolve('') }
}
function epgPlayCatchup(channel, program) {
  if (!channel || !program) return
  epgNotify('Checking catch-up for ' + program.title + '\u2026')
  epgResolveCatchup(channel, program).then((url) => {
    if (!url) {
      if (program.catchup && !epgJioTokensPresent()) epgNotify('Catch-up is available on this channel, but it needs Jio sign-in for this programme.')
      else epgNotify('Catch-up is not available for this programme.')
      return
    }
    try {
      const cid = '__catchup_' + Date.now()
      const obj = {
        id: cid,
        name: (channel.name || 'Catch-up') + ' \u00b7 ' + (program.title || 'Replay'),
        logo: channel.logo || '',
        lang: channel.lang || 0,
        hd: !!channel.hd,
        cat: channel.cat || 0,
        url: url,
        ua: channel.ua || '',
        ref: channel.ref || '',
        headers: channel.headers || {},
        clearKeys: channel.clearKeys || {},
        catchup: true,
      }
      const guideParams = window.__v && window.__v.App && window.__v.App.params ? window.__v.App.params : undefined
      epgCloseModal()
      window.__v.App.go('player', { id: cid, chs: [obj], from: { name: 'guide', params: guideParams } })
      epgNotify('Playing catch-up: ' + program.title)
    } catch (e) { epgNotify('Could not start catch-up playback') }
  })
}

/* ------------------------------------------------------------------ *
 *  Styles + modal helpers
 * ------------------------------------------------------------------ */
function epgEnsureStyle() {
  if (epgStyleAdded || document.getElementById('vs-epg-style')) return
  epgStyleAdded = true
  const st = document.createElement('style')
  st.id = 'vs-epg-style'
  st.textContent = [
    '.vs-epg-tools{display:flex;align-items:center;margin-right:8px}',
    '.vs-epg-tools .gb{font-size:18px!important;padding:0 16px!important;min-width:0!important;margin-left:8px;white-space:nowrap}',
    '.vs-epg-actions{display:flex;flex-wrap:wrap;margin-top:10px}',
    '.vs-epg-actions .btn{width:auto!important;min-width:0!important;height:42px!important;line-height:42px!important;padding:0 16px!important;margin:0 8px 6px 0!important;font-size:16px!important;flex:none!important}',
    '.vs-epg-note{font-size:15px;color:var(--muted);margin-top:4px}',
    '.vs-epg-bar{display:flex;flex-wrap:wrap;align-items:center;margin:4px 0 2px;font-size:17px;line-height:1.3;color:var(--text2)}',
    '.vs-epg-bar b{font-weight:700;color:var(--text);margin-right:6px}',
    '.vs-epg-bar .vs-epg-piece{margin-right:22px;white-space:nowrap;max-width:900px;overflow:hidden;text-overflow:ellipsis}',
    '.vs-epg-bar .vs-epg-t{color:var(--muted);margin-left:6px}',
    '.vs-epg-modal-bg{z-index:40}',
    '.vs-epg-modal{width:1280px!important;max-width:calc(100vw - 120px);max-height:900px;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;padding:34px 42px 28px!important}',
    '.vs-epg-modal h3{font-size:32px!important;margin:0 0 6px!important}',
    '.vs-epg-modal .vs-epg-lead{font-size:18px;color:var(--muted);margin:0 0 14px!important;line-height:1.35}',
    '.vs-epg-qrow{display:flex;align-items:center;margin:4px 0 10px}',
    '.vs-epg-qbox{flex:1;min-height:52px;border-radius:14px;background:var(--surface2);border:1px solid var(--hair);padding:10px 16px;font-size:22px;color:var(--text);display:flex;align-items:center;white-space:nowrap;overflow:hidden;box-sizing:border-box}',
    '.vs-epg-qbox.focus{box-shadow:0 0 0 3px var(--accent)}',
    '.vs-epg-qbox .ph{color:var(--muted)}',
    '.vs-epg-qbox input{flex:1;background:transparent;border:0;outline:0;color:var(--text);font-size:22px;font-family:inherit}',
    '.vs-epg-qbox .caret{width:2px;height:26px;background:var(--accent);margin-left:2px;animation:vs-epg-blink 1s steps(1) infinite}',
    '@keyframes vs-epg-blink{50%{opacity:0}}',
    '.vs-epg-osk{margin:4px 0 8px}',
    '.vs-epg-osk .vs-tvkb-row{margin-top:6px}',
    '.vs-epg-osk .vs-tvkb-key{min-width:58px;height:46px;line-height:46px;font-size:19px;margin:0 4px}',
    '.vs-epg-osk .vs-tvkb-key.wide{padding:0 16px}',
    '.vs-epg-progress{font-size:18px;color:var(--accent2);min-height:24px;margin:4px 0}',
    '.vs-epg-results{flex:1;min-height:120px;max-height:420px;overflow-y:auto;margin:4px 0 12px;padding-right:4px}',
    '.vs-epg-result{padding:10px 14px;border-radius:12px;background:var(--surface2);margin-bottom:6px;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px}',
    '.vs-epg-result.focus,.vs-epg-result:hover{outline:3px solid var(--accent);outline-offset:-3px;background:var(--surface)}',
    '.vs-epg-result .r-main{min-width:0;flex:1}',
    '.vs-epg-result .r-title{font-size:20px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-epg-result .r-sub{font-size:15px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-epg-result .r-time{font-size:16px;color:var(--text2);font-family:Consolas,monospace;white-space:nowrap}',
    '.vs-epg-empty{font-size:19px;color:var(--muted);padding:18px 4px}',
    '.vs-epg-list-row{padding:12px 14px;border-radius:12px;background:var(--surface2);margin-bottom:8px;cursor:pointer}',
    '.vs-epg-list-row.focus,.vs-epg-list-row:hover{outline:3px solid var(--accent);outline-offset:-3px;background:var(--surface)}',
    '.vs-epg-list-row .t{font-size:20px;font-weight:600;color:var(--text)}',
    '.vs-epg-list-row .s{font-size:15px;color:var(--muted);margin-top:3px}',
    '.vs-epg-desc{font-size:17px;line-height:1.4;color:var(--text2);max-height:130px;overflow-y:auto;margin:6px 0 14px}',
    '.vs-epg-actions-row{display:flex;flex-wrap:wrap;justify-content:flex-end;margin-top:6px}',
    '.vs-epg-actions-row .btn{margin-left:12px!important;margin-top:6px}',
    '.vs-reminder-bg .vs-reminder-card{width:760px!important;max-width:calc(100vw - 120px);padding:38px 42px 32px!important}',
    '.vs-reminder-card .vs-rem-kicker{font-size:16px;letter-spacing:.14em;color:var(--accent2);font-weight:700;margin-bottom:10px}',
    '.vs-reminder-card h3{font-size:34px!important;margin:0 0 8px!important}',
    '.vs-reminder-card .vs-rem-sub{font-size:20px;color:var(--text2);line-height:1.35}',
    '.vs-reminder-card .vs-rem-time{font-size:17px;color:var(--muted);margin-top:8px}',
    '.vs-reminder-card .bs{margin-top:24px}',
    '.screen.player .vs-reminder-card,.screen.player .vs-epg-modal{background:#141821!important;color:#f4f4f5!important;border:1px solid rgba(255,255,255,.16)!important}',
    '.screen.player .vs-reminder-card h3,.screen.player .vs-reminder-card .vs-rem-sub,.screen.player .vs-epg-modal h3,.screen.player .vs-epg-modal .vs-epg-desc{color:#f4f4f5!important}',
    '.screen.player .vs-reminder-card .vs-rem-sub{color:#e4e9f2!important}',
    '.screen.player .vs-reminder-card .vs-rem-time,.screen.player .vs-epg-modal .vs-epg-lead{color:#aab3c4!important}',
    '.screen.player .vs-reminder-card .vs-rem-kicker{color:#8ad9ff!important}',
    '.screen.player .vs-reminder-card .btn,.screen.player .vs-epg-modal .btn{color:#f4f4f5!important;background:#252a36!important}',
    '.screen.player .vs-reminder-card .btn:first-child,.screen.player .vs-epg-modal .btn:last-child{background:#7c5cff!important;color:#ffffff!important}',
  ].join('\n')
  document.head.appendChild(st)
}

function epgScope(el) {
  try { const api = window.__vistaarSourceApi; if (api && typeof api.scope === 'function') api.scope(el || document) } catch (e) { /* ignore */ }
}
function epgFocus(el) { try { if (el && window.__v && typeof window.__v.focus === 'function') window.__v.focus(el) } catch (e) { /* ignore */ } }
function epgCurrentScreen() { return document.querySelector('.screen') || document.getElementById('app') || document.body }

function epgCloseModal() {
  const ui = epgModalUi
  if (!ui) return
  epgModalUi = null
  if (epgSearchState && epgSearchState.cancel) { try { epgSearchState.cancel() } catch (e) { /* ignore */ } }
  epgSearchState = null
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch (e) { /* ignore */ }
  try { epgScope(epgCurrentScreen()) } catch (e) { /* ignore */ }
  if (ui.onClose) { try { ui.onClose() } catch (e) { /* ignore */ } }
  if (epgModalReturnFocus && document.contains(epgModalReturnFocus)) epgFocus(epgModalReturnFocus)
  epgModalReturnFocus = null
}

function epgOpenModal(className, innerEl, focusEl, onClose) {
  epgCloseModal()
  epgEnsureStyle()
  const host = epgCurrentScreen()
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-epg-modal-bg' + (className ? ' ' + className : '')
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-epg-modal'
  if (innerEl) dlg.appendChild(innerEl)
  bg.appendChild(dlg)
  host.appendChild(bg)
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch (e) { prevFocus = null }
  epgModalReturnFocus = prevFocus
  epgModalUi = { bg: bg, dlg: dlg, onClose: onClose }
  epgScope(bg)
  if (focusEl) epgFocus(focusEl)
  bg.addEventListener('click', (ev) => { if (ev.target === bg && !onClose) epgCloseModal() })
  return dlg
}

function epgButton(label, cls, onClick) {
  const b = document.createElement('div')
  b.className = 'btn' + (cls ? ' ' + cls : '')
  b.setAttribute('data-f', '')
  b.setAttribute('role', 'button')
  b.setAttribute('tabindex', '-1')
  b.textContent = label
  b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); onClick(ev) })
  return b
}

/* ------------------------------------------------------------------ *
 *  Programme dialog (from search or reminders)
 * ------------------------------------------------------------------ */
function epgOpenProgramDialog(channel, program) {
  if (!channel || !program) return
  epgEnsureStyle()
  const wrap = document.createElement('div')
  const h = document.createElement('h3'); h.textContent = program.title || 'Programme'
  const lead = document.createElement('div'); lead.className = 'vs-epg-lead'
  lead.textContent = (channel.name || 'Channel') + ' \u00b7 ' + epgFmtTime(program.start) + ' \u2013 ' + epgFmtTime(program.end) + (program.start <= Date.now() && program.end > Date.now() ? ' \u00b7 LIVE NOW' : '')
  const desc = document.createElement('div'); desc.className = 'vs-epg-desc'; desc.textContent = program.desc || 'No description available.'
  const actions = document.createElement('div'); actions.className = 'bs vs-epg-actions-row'
  wrap.appendChild(h); wrap.appendChild(lead); wrap.appendChild(desc); wrap.appendChild(actions)

  let remindBtn = epgButton('', 'ghost', () => {
    epgToggleReminder(channel, program)
    remindBtn.textContent = epgHasReminder(channel, program) ? 'Remove reminder' : 'Remind me'
    if (epgGuidePanelRefresh) { try { epgGuidePanelRefresh() } catch (e) { /* ignore */ } }
  })
  remindBtn.textContent = epgHasReminder(channel, program) ? 'Remove reminder' : 'Remind me'
  if (program.start < Date.now() - 95000 && !epgHasReminder(channel, program)) remindBtn.style.display = 'none'
  actions.appendChild(remindBtn)
  if (epgCatchupPossible(channel, program)) {
    actions.appendChild(epgButton('Catch-up', '', () => { epgCloseModal(); epgPlayCatchup(channel, program) }))
  } else if (program.catchup) {
    const note = document.createElement('div'); note.className = 'vs-epg-note'
    note.style.width = '100%'; note.style.textAlign = 'right'; note.style.marginBottom = '6px'
    note.textContent = 'Catch-up is offered by this channel (needs Jio sign-in)'
    actions.appendChild(note)
  }
  if (program.start <= Date.now() && program.end > Date.now()) {
    actions.appendChild(epgButton('Watch live', '', () => { epgCloseModal(); epgOpenChannel(channel) }))
  }
  actions.appendChild(epgButton('Close', 'ghost', () => epgCloseModal()))
  const focusFirst = remindBtn.style.display !== 'none' ? remindBtn : (actions.querySelector('.btn') || actions.lastChild)
  epgOpenModal('', wrap, focusFirst)
}

/* ------------------------------------------------------------------ *
 *  Programme search modal
 * ------------------------------------------------------------------ */
function epgSearchChannels() {
  const list = epgChannels()
  const seen = {}
  const out = []
  for (let i = 0; i < list.length; i++) {
    const ch = list[i]
    const eid = epgIdOf(ch)
    if (!ch || !eid || (!/^\d{1,4}$/.test(eid) && !/^fx:/.test(eid)) || seen[eid]) continue
    seen[eid] = 1
    out.push({ eid: eid, ch: ch })
  }
  return out
}

function epgOpenSearchModal() {
  epgEnsureStyle()
  const wrap = document.createElement('div')
  wrap.style.display = 'flex'
  wrap.style.flexDirection = 'column'
  wrap.style.flex = '1'
  wrap.style.minHeight = '0'
  const h = document.createElement('h3'); h.textContent = 'Search TV Guide'
  const lead = document.createElement('div'); lead.className = 'vs-epg-lead'
  lead.textContent = 'Search programme titles and descriptions across EPG channels for ' + (epgGuideDayLabel()) + '.'
  const qrow = document.createElement('div'); qrow.className = 'vs-epg-qrow'
  const qbox = document.createElement('div'); qbox.className = 'vs-epg-qbox'
  qbox.setAttribute('data-f', '')
  qbox.setAttribute('tabindex', '-1')
  const qtext = document.createElement('span')
  const caret = document.createElement('span'); caret.className = 'caret'
  const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = 'Type a programme name\u2026'
  let nativeInput = null
  if (!isTV) {
    nativeInput = document.createElement('input')
    nativeInput.type = 'text'
    nativeInput.maxLength = 60
    nativeInput.placeholder = 'Programme or show name'
    qbox.appendChild(nativeInput)
  } else {
    qbox.appendChild(qtext); qbox.appendChild(caret); qbox.appendChild(ph)
  }
  qrow.appendChild(qbox)
  wrap.appendChild(h); wrap.appendChild(lead); wrap.appendChild(qrow)

  let query = ''
  const osk = document.createElement('div'); osk.className = 'vs-epg-osk'
  if (isTV) {
    const rows = [
      '1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM',
    ]
    const keyEls = []
    rows.forEach((rowStr) => {
      const row = document.createElement('div'); row.className = 'vs-tvkb-row'
      for (let i = 0; i < rowStr.length; i++) {
        const ch = rowStr.charAt(i)
        const k = document.createElement('div')
        k.className = 'vs-tvkb-key'
        k.setAttribute('data-f', '')
        k.setAttribute('role', 'button')
        k.textContent = ch
        k.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgSearchAppend(ch) })
        row.appendChild(k); keyEls.push(k)
      }
      osk.appendChild(row)
    })
    const row2 = document.createElement('div'); row2.className = 'vs-tvkb-row'
    const mk = (label, wide, fn) => {
      const k = document.createElement('div'); k.className = 'vs-tvkb-key' + (wide ? ' wide' : '')
      k.setAttribute('data-f', ''); k.setAttribute('role', 'button'); k.textContent = label
      k.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn() })
      row2.appendChild(k); return k
    }
    mk('Space', true, () => epgSearchAppend(' '))
    mk('Backspace', true, () => epgSearchBackspace())
    mk('Clear', true, () => { query = ''; epgSearchRenderQuery() })
    osk.appendChild(row2)
    wrap.appendChild(osk)
  }
  const progress = document.createElement('div'); progress.className = 'vs-epg-progress'
  const results = document.createElement('div'); results.className = 'vs-epg-results'
  const empty = document.createElement('div'); empty.className = 'vs-epg-empty'
  empty.textContent = isTV ? 'Type a programme name with the on-screen keyboard and choose Search.' : 'Type a programme name and press Enter or choose Search.'
  results.appendChild(empty)
  wrap.appendChild(progress); wrap.appendChild(results)
  const actions = document.createElement('div'); actions.className = 'bs vs-epg-actions-row'
  const searchBtn = epgButton('Search', '', () => epgRunSearchFromModal())
  const clearBtn = epgButton('Clear', 'ghost', () => { query = ''; epgSearchRenderQuery(); if (nativeInput) nativeInput.value = '' })
  const closeBtn = epgButton('Close', 'ghost', () => epgCloseModal())
  actions.appendChild(clearBtn); actions.appendChild(closeBtn); actions.appendChild(searchBtn)
  wrap.appendChild(actions)

  function epgSearchRenderQuery() {
    if (nativeInput) { if (nativeInput.value !== query) nativeInput.value = query; return }
    qtext.textContent = query
    ph.style.display = query ? 'none' : ''
    caret.style.display = ''
  }
  function epgSearchAppend(ch) {
    if (query.length >= 60) return
    query += ch
    epgSearchRenderQuery()
  }
  function epgSearchBackspace() {
    query = query.slice(0, -1)
    epgSearchRenderQuery()
  }
  if (nativeInput) {
    nativeInput.addEventListener('input', () => { query = nativeInput.value.slice(0, 60) })
    nativeInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); epgRunSearchFromModal() }
      ev.stopPropagation()
    })
  }
  let progressRaf = 0
  let lastResultDraw = 0
  let foundTotal = 0
  function renderResults(list, done, scanned, total) {
    results.innerHTML = ''
    if (!list.length) {
      const e = document.createElement('div'); e.className = 'vs-epg-empty'
      e.textContent = done ? 'No matching programmes found.' : 'Searching\u2026'
      results.appendChild(e)
      return
    }
    const sorted = list.slice().sort((a, b) => a.program.start - b.program.start || String(a.channel.name).localeCompare(String(b.channel.name)))
    const shown = sorted.slice(0, 160)
    shown.forEach((hit) => {
      const row = document.createElement('div'); row.className = 'vs-epg-result'
      row.setAttribute('data-f', ''); row.setAttribute('tabindex', '-1')
      const main = document.createElement('div'); main.className = 'r-main'
      const t = document.createElement('div'); t.className = 'r-title'; t.textContent = hit.program.title || 'Programme'
      const s = document.createElement('div'); s.className = 'r-sub'; s.textContent = (hit.channel.name || 'Channel') + (hit.program.desc ? ' \u00b7 ' + String(hit.program.desc).slice(0, 110) : '')
      main.appendChild(t); main.appendChild(s)
      const tm = document.createElement('div'); tm.className = 'r-time'; tm.textContent = epgFmtTime(hit.program.start) + ' \u2013 ' + epgFmtTime(hit.program.end)
      row.appendChild(main); row.appendChild(tm)
      row.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgOpenProgramDialog(hit.channel, hit.program) })
      results.appendChild(row)
    })
    if (foundTotal > shown.length) {
      const more = document.createElement('div'); more.className = 'vs-epg-empty'
      more.textContent = 'Showing first ' + shown.length + ' of ' + foundTotal + ' matches. Refine the search for more specific results.'
      results.appendChild(more)
    }
  }
  let currentResults = []
  function updateProgress(scanned, total, hits, done) {
    const now = Date.now()
    foundTotal = hits
    if (done) {
      progress.textContent = 'Search finished \u00b7 ' + scanned + ' channels checked \u00b7 ' + hits + ' match' + (hits === 1 ? '' : 'es')
      renderResults(currentResults, true, scanned, total)
      return
    }
    progress.textContent = 'Searching ' + scanned + ' / ' + total + ' channels \u00b7 ' + hits + ' match' + (hits === 1 ? '' : 'es') + '\u2026'
    if (now - lastResultDraw > 700) {
      lastResultDraw = now
      renderResults(currentResults, false, scanned, total)
    }
  }
  function epgRunSearchFromModal() {
    if (nativeInput) query = nativeInput.value.trim()
    const q = query.trim()
    if (!q) { epgNotify('Type a programme name first'); return }
    if (epgSearchState && epgSearchState.cancel) epgSearchState.cancel()
    const day = typeof window.__luciferGuideDay === 'number' ? window.__luciferGuideDay : 0
    const channels = epgSearchChannels()
    if (!channels.length) { progress.textContent = 'No EPG channels available.'; return }
    currentResults = []
    foundTotal = 0
    const ql = q.toLowerCase()
    let idx = 0, active = 0, cancelled = false, done = false
    const hits = []
    progress.textContent = 'Searching 0 / ' + channels.length + ' channels\u2026'
    results.innerHTML = '<div class="vs-epg-empty">Searching\u2026</div>'
    const engine = epgEngine()
    function pump() {
      if (cancelled) return
      if (idx >= channels.length && active === 0) {
        if (done) return
        done = true
        currentResults = hits.slice()
        updateProgress(channels.length, channels.length, hits.length, true)
        epgSearchState = null
        return
      }
      while (active < 6 && idx < channels.length) {
        const item = channels[idx++]
        active++
        ;((it) => {
          let p
          try { p = engine && typeof engine.load === 'function' ? Promise.resolve(engine.load(it.eid, day)) : Promise.resolve([]) } catch (e) { p = Promise.resolve([]) }
          Promise.resolve(p).then((list) => {
            if (cancelled || !Array.isArray(list)) return
            for (let i = 0; i < list.length; i++) {
              const pr = list[i]
              if (!pr) continue
              const hay = (String(pr.title || '') + ' ' + String(pr.desc || '')).toLowerCase()
              if (hay.indexOf(ql) >= 0) hits.push({ channel: it.ch, program: pr })
            }
          }).catch(() => {}).then(() => {
            active--
            if (cancelled) return
            currentResults = hits.slice()
            updateProgress(idx, channels.length, hits.length, false)
            pump()
          })
        })(item)
      }
    }
    epgSearchState = { cancel: () => { cancelled = true; progress.textContent = 'Search cancelled.' } }
    pump()
  }
  const focusEl = isTV ? osk.querySelector('.vs-tvkb-key') : nativeInput
  epgOpenModal('vs-epg-search', wrap, focusEl)
  if (nativeInput) { try { nativeInput.focus() } catch (e) { /* ignore */ } }
  // physical keyboard support while the search modal is open (TV/desktop)
  const keyHandler = (ev) => {
    if (!epgModalUi || !epgModalUi.dlg.querySelector('.vs-epg-search-inner')) return
    const k = ev.keyCode
    if (ev.target === nativeInput) return
    if (k === 8) { ev.preventDefault(); ev.stopPropagation(); query = query.slice(0, -1); epgSearchRenderQuery(); return }
    if (k === 13) { return } // let focus engine activate focused button/key
    if (k >= 48 && k <= 57) { ev.preventDefault(); ev.stopImmediatePropagation(); epgSearchAppend(String.fromCharCode(k)); return }
    if (k >= 65 && k <= 90) { ev.preventDefault(); ev.stopImmediatePropagation(); epgSearchAppend(String.fromCharCode(k).toLowerCase()); return }
    if (k === 32) { ev.preventDefault(); ev.stopImmediatePropagation(); epgSearchAppend(' '); return }
  }
  const timer = setInterval(() => {
    if (!epgModalUi || !document.body.contains(wrap) || !document.body.contains(results)) {
      clearInterval(timer)
      window.removeEventListener('keydown', keyHandler, true)
    }
  }, 800)
  wrap.__vsCleanup = () => { clearInterval(timer); window.removeEventListener('keydown', keyHandler, true) }
  // attach cleanup through modal close
  const oldClose = epgModalUi.onClose
  epgModalUi.onClose = () => { try { wrap.__vsCleanup() } catch (e) {} ; if (oldClose) oldClose() }
  window.addEventListener('keydown', keyHandler, true)
  // mark inner so key handler can detect this modal
  wrap.className = 'vs-epg-search-inner'
  // also make sure focus remains inside modal
  epgSearchRenderQuery()
}

function epgGuideDayLabel() {
  const d = new Date()
  const day = typeof window.__luciferGuideDay === 'number' ? window.__luciferGuideDay : 0
  if (day === 0) return 'today'
  if (day === 1) return 'tomorrow'
  d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + day)
  return epgFmtDay(d.getTime())
}

/* ------------------------------------------------------------------ *
 *  Reminders list modal
 * ------------------------------------------------------------------ */
function epgOpenRemindersModal() {
  epgEnsureStyle()
  const wrap = document.createElement('div')
  wrap.style.display = 'flex'; wrap.style.flexDirection = 'column'; wrap.style.flex = '1'; wrap.style.minHeight = '0'
  const h = document.createElement('h3'); h.textContent = 'TV Reminders'
  const lead = document.createElement('div'); lead.className = 'vs-epg-lead'
  lead.textContent = 'Reminders show a popup when a programme starts. Auto-switch can move the TV to that channel automatically.'
  const list = document.createElement('div'); list.className = 'vs-epg-results'
  wrap.appendChild(h); wrap.appendChild(lead); wrap.appendChild(list)
  function render() {
    epgNativeSync()
    const upcoming = epgUpcomingReminders()
    list.innerHTML = ''
    if (!upcoming.length) {
      const e = document.createElement('div'); e.className = 'vs-epg-empty'
      e.textContent = 'No reminders set. Open the guide, choose a programme and press Remind me.'
      list.appendChild(e)
      return
    }
    upcoming.forEach((r) => {
      const row = document.createElement('div'); row.className = 'vs-epg-list-row'
      row.setAttribute('data-f', ''); row.setAttribute('tabindex', '-1')
      const t = document.createElement('div'); t.className = 't'; t.textContent = r.programTitle + ' \u00b7 ' + r.channelName
      const s = document.createElement('div'); s.className = 's'
      s.textContent = epgFmtDay(r.startMs) + ' \u00b7 ' + epgFmtTime(r.startMs) + ' \u2013 ' + epgFmtTime(r.endMs) + '   (Press OK to remove)'
      row.appendChild(t); row.appendChild(s)
      row.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgRemoveReminderById(r.id); render(); epgGuidePanelRefresh() })
      list.appendChild(row)
    })
  }
  render()
  const actions = document.createElement('div'); actions.className = 'bs vs-epg-actions-row'
  const autoBtn = epgButton('', 'ghost', () => {
    epgAutoSwitch = !epgAutoSwitch
    try { localStorage.setItem(EPG_AUTO_KEY, epgAutoSwitch ? '1' : '0') } catch (e) { /* ignore */ }
    epgNativeSave()
    autoBtn.textContent = 'Auto-switch: ' + (epgAutoSwitch ? 'On' : 'Off')
    epgNotify('Reminder auto-switch ' + (epgAutoSwitch ? 'on' : 'off'))
  })
  autoBtn.textContent = 'Auto-switch: ' + (epgAutoSwitch ? 'On' : 'Off')
  const closeBtn = epgButton('Close', '', () => epgCloseModal())
  actions.appendChild(autoBtn); actions.appendChild(closeBtn)
  wrap.appendChild(actions)
  const focusEl = list.querySelector('.vs-epg-list-row') || closeBtn
  epgOpenModal('', wrap, focusEl)
}

/* ------------------------------------------------------------------ *
 *  Reminder firing + auto-switch popup
 * ------------------------------------------------------------------ */
function epgCloseReminderPopup(stay) {
  const ui = epgReminderPop
  if (!ui) return
  epgReminderPop = null
  if (ui.timer) clearInterval(ui.timer)
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch (e) { /* ignore */ }
  try { epgScope(epgCurrentScreen()) } catch (e) { /* ignore */ }
  if (ui.prevFocus && document.contains(ui.prevFocus)) epgFocus(ui.prevFocus)
  if (stay) epgNotify('Reminder dismissed')
}

function epgFireReminder(rem, targetChannel) {
  if (epgReminderPop) epgCloseReminderPopup(false)
  epgEnsureStyle()
  const host = epgCurrentScreen()
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-reminder-bg'
  const card = document.createElement('div')
  card.className = 'dlg vs-reminder-card'
  const kicker = document.createElement('div'); kicker.className = 'vs-rem-kicker'; kicker.textContent = 'LUCIFER ASTRAX REMINDER \u00b7 STARTING NOW'
  const h = document.createElement('h3'); h.textContent = rem.programTitle || 'Programme'
  const sub = document.createElement('div'); sub.className = 'vs-rem-sub'
  sub.textContent = 'On ' + (rem.channelName || 'your channel') + (rem.desc ? ' \u00b7 ' + String(rem.desc).slice(0, 180) : '')
  const tm = document.createElement('div'); tm.className = 'vs-rem-time'
  tm.textContent = epgFmtTime(rem.startMs) + ' \u2013 ' + epgFmtTime(rem.endMs) + (targetChannel ? '' : ' \u00b7 channel is not in the current guide')
  const actions = document.createElement('div'); actions.className = 'bs'
  let closed = false
  const current = epgCurrentPlayerChannel()
  const same = targetChannel && current && epgSameChannel(current, targetChannel)
  const doSwitch = () => {
    if (closed) return
    closed = true; epgCloseReminderPopup(false)
    if (targetChannel) epgOpenChannel(targetChannel)
  }
  let count = 0
  const watchBtn = epgButton(same ? 'Watching now' : 'Watch now', '', doSwitch)
  const stayBtn = epgButton('Stay', 'ghost', () => { closed = true; epgCloseReminderPopup(true) })
  actions.appendChild(watchBtn); actions.appendChild(stayBtn)
  card.appendChild(kicker); card.appendChild(h); card.appendChild(sub); card.appendChild(tm); card.appendChild(actions)
  bg.appendChild(card); host.appendChild(bg)
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch (e) { prevFocus = null }
  epgReminderPop = { bg: bg, timer: 0, prevFocus: prevFocus }
  epgScope(bg)
  epgFocus(watchBtn)
  let auto = epgAutoSwitch && targetChannel && !same
  if (auto) {
    count = 8
    watchBtn.textContent = 'Watch now (' + count + ')'
    const timer = setInterval(() => {
      if (closed || !epgReminderPop) { clearInterval(timer); return }
      count--
      if (count <= 0) { clearInterval(timer); doSwitch(); return }
      watchBtn.textContent = 'Watch now (' + count + ')'
    }, 1000)
    epgReminderPop.timer = timer
  }
  bg.addEventListener('click', (ev) => { if (ev.target === bg) { closed = true; epgCloseReminderPopup(true) } })
}

function epgCheckReminders() {
  epgNativeSync()
  const now = Date.now()
  let changed = false
  // Drop reminders that are very old (already finished > 3h ago) and fired ids > 2 days old.
  for (let i = epgReminders.length - 1; i >= 0; i--) {
    if (epgReminders[i].endMs && now - epgReminders[i].endMs > 3 * 3600000) { epgReminders.splice(i, 1); changed = true }
  }
  for (let i = epgFired.length - 1; i >= 0; i--) {
    const id = epgFired[i]
    const m = /\|(\d{10,})/.exec(String(id))
    if (m && now - Number(m[1]) > 2 * 86400000) { epgFired.splice(i, 1); changed = true }
  }
  let due = null
  for (let i = 0; i < epgReminders.length; i++) {
    const r = epgReminders[i]
    if (now >= r.startMs && now < r.startMs + 95000 && epgFired.indexOf(r.id) < 0) { due = r; break }
  }
  if (due) {
    epgFired.push(due.id)
    epgReminders = epgReminders.filter((r) => r.id !== due.id)
    changed = true
    const ch = epgChannelById(due.channelId) || epgFindChannelByName(due.channelName)
    try { epgFireReminder(due, ch) } catch (e) { epgNotify('Reminder: ' + due.programTitle + ' on ' + due.channelName) }
  }
  if (changed) epgSaveReminders()
}

/* ------------------------------------------------------------------ *
 *  Guide screen tools + preview Remind / Catch-up buttons
 * ------------------------------------------------------------------ */
function epgGuideRoot() {
  const screen = document.querySelector('.screen')
  if (!screen) return null
  return screen.querySelector('.gbar') && screen.querySelector('.ggrid') ? screen : null
}

function epgGuidePanelRefresh() {
  try {
    const root = epgGuideRoot()
    if (!root) return
    const sel = window.__luciferEpgSel
    const panel = root.querySelector('.gpanel')
    const gtx = panel && panel.querySelector('.gtx')
    if (!panel || !gtx) return
    let box = gtx.querySelector('.vs-epg-actions')
    if (!sel || !sel.channel || !sel.program || !sel.program.start) {
      if (box) box.style.display = 'none'
      return
    }
    const key = epgReminderId(sel.channel, sel.program)
    if (!box) {
      box = document.createElement('div')
      box.className = 'vs-epg-actions'
      gtx.appendChild(box)
    }
    box.style.display = ''
    box.innerHTML = ''
    const program = sel.program, ch = sel.channel
    const now = Date.now()
    if (program.start > now || epgHasReminder(ch, program)) {
      const b = epgButton(epgHasReminder(ch, program) ? 'âœ“ Reminder set' : 'Remind me', 'small', () => {
        const on = epgToggleReminder(ch, program)
        b.textContent = on ? 'âœ“ Reminder set' : 'Remind me'; b.className = 'btn small' + (on ? '' : '')
        epgGuidePanelRefresh()
      })
      box.appendChild(b)
    }
    const catchPossible = epgCatchupPossible(ch, program)
    if (catchPossible) {
      box.appendChild(epgButton('Catch-up', 'small', () => epgPlayCatchup(ch, program)))
    } else if (program.catchup) {
      const note = document.createElement('div'); note.className = 'vs-epg-note'
      note.textContent = 'Catch-up needs Jio sign-in'
      box.appendChild(note)
    }
    if (program.catchup && !catchPossible) {
      const note = document.createElement('div'); note.className = 'vs-epg-note'
      note.textContent = 'Catch-up needs Jio sign-in'
      box.appendChild(note)
    }
    epgPanelKey = key + '|' + (epgHasReminder(ch, program) ? '1' : '0') + '|' + (catchPossible ? '1' : '0')
  } catch (e) { /* ignore */ }
}

function ensureEpgGuideUi() {
  const root = epgGuideRoot()
  if (!root) { epgPanelKey = ''; return }
  epgEnsureStyle()
  const gbtns = root.querySelector('.gbar .gbtns')
  if (gbtns && !gbtns.querySelector('[data-vs-epg-tools]')) {
    const tools = document.createElement('div')
    tools.className = 'vs-epg-tools'
    tools.setAttribute('data-vs-epg-tools', '1')
    const searchBtn = document.createElement('div')
    searchBtn.className = 'gb'; searchBtn.setAttribute('data-f', ''); searchBtn.setAttribute('role', 'button'); searchBtn.setAttribute('tabindex', '-1')
    searchBtn.textContent = 'Search'
    searchBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgOpenSearchModal() })
    const remBtn = document.createElement('div')
    remBtn.className = 'gb'; remBtn.setAttribute('data-f', ''); remBtn.setAttribute('role', 'button'); remBtn.setAttribute('tabindex', '-1')
    remBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgOpenRemindersModal() })
    const autoBtn = document.createElement('div')
    autoBtn.className = 'gb'; autoBtn.setAttribute('data-f', ''); autoBtn.setAttribute('role', 'button'); autoBtn.setAttribute('tabindex', '-1')
    autoBtn.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      epgAutoSwitch = !epgAutoSwitch
      try { localStorage.setItem(EPG_AUTO_KEY, epgAutoSwitch ? '1' : '0') } catch (e) { /* ignore */ }
      epgNativeSave(); epgNotify('Reminder auto-switch ' + (epgAutoSwitch ? 'on' : 'off'))
    })
    tools.appendChild(searchBtn); tools.appendChild(remBtn); tools.appendChild(autoBtn)
    gbtns.insertBefore(tools, gbtns.firstChild)
    tools.__epgRefresh = () => {
      const n = epgUpcomingReminders().length
      remBtn.textContent = n ? 'Reminders (' + n + ')' : 'Reminders'
      autoBtn.textContent = 'Auto: ' + (epgAutoSwitch ? 'On' : 'Off')
    }
    tools.__epgRefresh()
  }
  const tools = gbtns ? gbtns.querySelector('[data-vs-epg-tools]') : null
  if (tools && tools.__epgRefresh && (epgTickCount % 4 === 0)) tools.__epgRefresh()
  // Preview action buttons: rebuilt when focus selection changes or once per tick while guide visible.
  const sel = window.__luciferEpgSel
  if (sel && sel.channel && sel.program) {
    const key = epgReminderId(sel.channel, sel.program) + '|' + (epgHasReminder(sel.channel, sel.program) ? '1' : '0') + '|' + (epgCatchupPossible(sel.channel, sel.program) ? '1' : '0')
    if (key !== epgPanelKey) epgGuidePanelRefresh()
  } else {
    epgGuidePanelRefresh()
  }
}

/* ------------------------------------------------------------------ *
 *  Player HUD NOW / NEXT strip
 * ------------------------------------------------------------------ */
function epgUpdatePlayerBar() {
  const screen = document.querySelector('.screen.player')
  if (!screen) { epgPlayerCache.chKey = ''; return }
  const info = screen.querySelector('.hud .info')
  if (!info) return
  epgEnsureStyle()
  let bar = info.querySelector('.vs-epg-bar')
  const ch = epgCurrentPlayerChannel()
  const __playerEid = ch ? epgIdOf(ch) : ''
  if (!ch || (!/^\d{1,4}$/.test(__playerEid) && !/^fx:/.test(__playerEid))) {
    if (bar) bar.style.display = 'none'
    return
  }
  if (!bar) {
    bar = document.createElement('div')
    bar.className = 'vs-epg-bar'
    const title = info.querySelector('.ptitle')
    if (title && title.parentNode === info) info.insertBefore(bar, title.nextSibling)
    else info.insertBefore(bar, info.firstChild)
  }
  bar.style.display = ''
  const chKey = String(ch.id) + '|' + epgIdOf(ch)
  const now = Date.now()
  if (epgPlayerCache.chKey !== chKey || now - epgPlayerCache.at > 25000) {
    if (!epgPlayerCache.pending || epgPlayerCache.chKey !== chKey) {
      epgPlayerCache.chKey = chKey
      epgPlayerCache.at = now
      epgPlayerCache.pending = true
      epgGet(ch, 0).then((res) => {
        epgPlayerCache.cur = res.cur
        epgPlayerCache.nxt = res.nxt
        epgPlayerCache.at = Date.now()
        epgPlayerCache.pending = false
        if (epgPlayerCache.chKey === chKey) epgRenderPlayerBar(bar)
      }).catch(() => { epgPlayerCache.pending = false })
    }
  } else {
    epgRenderPlayerBar(bar)
  }
}
function epgRenderPlayerBar(bar) {
  if (!bar) return
  const cur = epgPlayerCache.cur
  const nxt = epgPlayerCache.nxt
  if (!cur && !nxt) { bar.style.display = 'none'; return }
  bar.style.display = ''
  const now = Date.now()
  let nowP = cur, nextP = nxt
  if (cur && now >= cur.end) { nowP = nxt; nextP = null }
  let html = ''
  if (nowP) {
    html += '<span class="vs-epg-piece"><b>NOW</b>' + epgEscape(nowP.title || '') + '<span class="vs-epg-t">' + epgFmtTime(nowP.start) + ' \u2013 ' + epgFmtTime(nowP.end) + '</span></span>'
    if (!nextP) {
      const list = epgPlayerCache.list || null
      if (list) {
        for (let i = 0; i < list.length; i++) if (list[i].start >= nowP.end) { nextP = nextP && nextP.start < list[i].start ? nextP : list[i]; break }
      }
    }
  }
  if (nextP) html += '<span class="vs-epg-piece"><b>NEXT</b>' + epgEscape(nextP.title || '') + '<span class="vs-epg-t">' + epgFmtTime(nextP.start) + '</span></span>'
  if (bar.__html !== html) { bar.innerHTML = html; bar.__html = html }
}
function epgEscape(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

/* ------------------------------------------------------------------ *
 *  Settings row
 * ------------------------------------------------------------------ */
function ensureEpgRow() {
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vs-remote-row]') || rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-epg-row]')
  const count = epgUpcomingReminders().length
  const valueText = count ? count + ' reminder' + (count === 1 ? '' : 's') : 'Open'
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-epg-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus')
    row.removeAttribute('data-vs-remote-row')
    row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'TV Guide & Reminders'
    if (desc) desc.textContent = 'EPG timeline grid, programme search, reminders and catch-up'
    value.textContent = valueText
    row.addEventListener('click', () => { try { window.__v.App.go('guide') } catch (e) { epgNotify('Guide is not available') } })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    if (value.textContent !== valueText) value.textContent = valueText
  }
}

/* ------------------------------------------------------------------ *
 *  Global key handling for our modals + periodic work
 * ------------------------------------------------------------------ */
try {
  window.addEventListener('keydown', (ev) => {
    const k = ev.keyCode
    if (epgReminderPop && (k === 461 || k === 27 || k === 10009)) {
      ev.preventDefault(); ev.stopImmediatePropagation(); epgCloseReminderPopup(true); return
    }
    if (epgModalUi && (k === 461 || k === 27 || k === 10009)) {
      ev.preventDefault(); ev.stopImmediatePropagation(); epgCloseModal()
    }
  }, true)
} catch (e) { /* ignore */ }

setInterval(() => {
  epgTickCount++
  try { ensureEpgRow() } catch (e) { /* ignore */ }
  try { ensureEpgGuideUi() } catch (e) { /* ignore */ }
  try { epgUpdatePlayerBar() } catch (e) { /* ignore */ }
}, 500)
setInterval(() => { try { epgCheckReminders() } catch (e) { /* ignore */ } }, 5000)
setTimeout(() => { try { epgCheckReminders() } catch (e) { /* ignore */ } }, 1500)

/* ------------------------------------------------------------------ *
 *  Automatic free / JioTV EPG index (all platforms)
 *  Loads the compact schedule published at updates/epg/epg-india.json and
 *  decorates Home cards, channel list rows and the existing guide with the
 *  current programme title. Cached in localStorage for 6 hours.
 * ------------------------------------------------------------------ */
const FREE_EPG_URL = 'https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/epg/epg-india.json'
const FREE_EPG_CACHE_KEY = 'lucifer.freeEpg.v1'
const FREE_EPG_TTL = 6 * 3600 * 1000
const freeEpgState = { data: null, at: 0, loading: null, byIdx: new Map(), idxSig: '', byId: null, byName: null, styleDone: false }

function freeEpgNormName(v) {
  return String(v || '')
    .toLowerCase()
    .replace(/^in\s*-\s*/i, '')
    .replace(/\.in$/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(uhd|fhd|hd|sd|4k|1080p|720p|576p|480p|360p)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, '')
}
function freeEpgNormId(v) {
  return String(v || '').trim().toLowerCase().replace(/@[^@]*$/, '').replace(/[^a-z0-9]+/g, '')
}
function freeEpgApply(data, at) {
  if (!data || !data.keys || !Array.isArray(data.channels)) return false
  freeEpgState.data = data
  freeEpgState.at = at || Date.now()
  freeEpgState.byIdx.clear()
  freeEpgState.idxSig = ''
  freeEpgState.byId = null
  freeEpgState.byName = null
  return true
}
function freeEpgStore(data) {
  try { localStorage.setItem(FREE_EPG_CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })) } catch (e) { /* quota or private mode */ }
}
function freeEpgRestore() {
  try {
    const raw = localStorage.getItem(FREE_EPG_CACHE_KEY)
    if (!raw) return false
    const o = JSON.parse(raw)
    if (!o || !o.at || !o.data) return false
    return freeEpgApply(o.data, o.at)
  } catch (e) { return false }
}
function freeEpgFetch() {
  if (freeEpgState.loading) return freeEpgState.loading
  const bucket = Math.floor(Date.now() / FREE_EPG_TTL)
  const url = FREE_EPG_URL + '?v=' + bucket
  let p
  try {
    p = fetch(url, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((j) => {
      if (j && j.keys && Array.isArray(j.channels)) {
        freeEpgApply(j, Date.now())
        freeEpgStore(j)
      }
      return freeEpgState.data
    })
  } catch (e) { p = Promise.resolve(freeEpgState.data) }
  freeEpgState.loading = Promise.resolve(p).catch(() => freeEpgState.data).then((d) => {
    freeEpgState.loading = null
    try { freeEpgDecorateCards() } catch (e) { /* ignore */ }
    return d
  })
  return freeEpgState.loading
}
function freeEpgEnsure() {
  if (freeEpgState.data) return Promise.resolve(freeEpgState.data)
  if (freeEpgState.loading) return freeEpgState.loading
  return freeEpgFetch()
}
function freeEpgKey(ch) {
  const d = freeEpgState.data
  if (!d || !ch) return ''
  const tvg = String(ch.tvgId || ch.tvgid || ch.epgId || '').trim()
  if (tvg) {
    const k = 'id:' + freeEpgNormId(tvg)
    if (d.keys && d.keys[k] != null) return 'fx:' + k
  }
  const n = freeEpgNormName(ch.name || ch.title || '')
  if (n) {
    const nk = 'name:' + n
    if (d.keys && d.keys[nk] != null) return 'fx:' + nk
  }
  return ''
}
function freeEpgProgrammes(key) {
  const d = freeEpgState.data
  const k = String(key || '')
  if (!d || !/^fx:/.test(k)) return []
  const idx = d.keys[k.slice(3)]
  if (idx == null || !d.channels[idx]) return []
  if (freeEpgState.byIdx.has(idx)) return freeEpgState.byIdx.get(idx)
  const src = d.channels[idx].p || []
  const list = src.map((p, i) => ({
    srno: i + 1,
    title: String(p[2] || ''),
    desc: '',
    start: Number(p[0]) * 1000,
    end: Number(p[1]) * 1000,
    showtime: epgFmtTime(Number(p[0]) * 1000),
    showend: epgFmtTime(Number(p[1]) * 1000),
    catchup: false,
    showId: '',
    catchupUrl: '',
  }))
  freeEpgState.byIdx.set(idx, list)
  return list
}
function freeEpgLoad(key) { return Promise.resolve(freeEpgProgrammes(key)) }
function freeEpgNow(key) {
  const list = freeEpgProgrammes(key)
  const now = Date.now()
  for (let i = 0; i < list.length; i++) if (now >= list[i].start && now < list[i].end) return list[i]
  return null
}
function freeEpgNext(key) {
  const list = freeEpgProgrammes(key)
  const now = Date.now()
  let next = null
  for (let i = 0; i < list.length; i++) {
    const p = list[i]
    if (p.start > now && (!next || p.start < next.start)) next = p
  }
  return next
}
function freeEpgChannelIndex() {
  let free = []
  let cat = []
  try { free = (window.__v && window.__v.Free && Array.isArray(window.__v.Free.channels)) ? window.__v.Free.channels : [] } catch (e) { free = [] }
  try {
    const c = window.__v && window.__v.Catalog
    if (c) {
      if (Array.isArray(c.all)) cat = cat.concat(c.all)
      if (typeof c.playableChannels === 'function') cat = cat.concat(c.playableChannels() || [])
      if (typeof c.freeChannels === 'function') cat = cat.concat(c.freeChannels() || [])
    }
  } catch (e) { cat = [] }
  const sig = free.length + '|' + cat.length + '|' + freeEpgState.at
  if (freeEpgState.idxSig === sig && freeEpgState.byId) return freeEpgState
  const byId = {}
  const byName = {}
  const add = (c) => {
    if (!c || !c.id) return
    byId[c.id] = c
    const nk = freeEpgNormName(c.name)
    if (nk && !byName[nk]) byName[nk] = c
  }
  for (let i = 0; i < cat.length; i++) add(cat[i])
  for (let i = 0; i < free.length; i++) add(free[i])
  freeEpgState.byId = byId
  freeEpgState.byName = byName
  freeEpgState.idxSig = sig
  return freeEpgState
}
function freeEpgEnsureStyle() {
  if (freeEpgState.styleDone) return
  freeEpgState.styleDone = true
  try {
    if (document.getElementById('vs-free-epg-style')) return
    const st = document.createElement('style')
    st.id = 'vs-free-epg-style'
    st.textContent = [
      '.card .foot .t .epg-now{font-size:11px;line-height:1.25;color:rgba(255,255,255,.82);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;font-weight:600}',
      '.screen.light .card .foot .t .epg-now{color:rgba(15,18,26,.72)}',
      '.row .info .pr{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    ].join('')
    document.head.appendChild(st)
  } catch (e) { /* ignore */ }
}
function freeEpgDecorateCards() {
  if (!freeEpgState.data || !document.body) return
  freeEpgEnsureStyle()
  const idx = freeEpgChannelIndex()
  const nowMs = Date.now()
  const nowFor = (ch) => {
    const key = ch ? freeEpgKey(ch) : ''
    if (!key) return null
    const list = freeEpgProgrammes(key)
    for (let i = 0; i < list.length; i++) if (nowMs >= list[i].start && nowMs < list[i].end) return list[i]
    return null
  }
  const cards = document.querySelectorAll('.screen .card[data-id]')
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]
    const ch = idx.byId[card.getAttribute('data-id')]
    const now = nowFor(ch)
    const host = card.querySelector('.foot .t') || card.querySelector('.t')
    if (!host) continue
    let el = host.querySelector('.epg-now')
    if (!now) { if (el) el.remove(); continue }
    if (!el) { el = document.createElement('div'); el.className = 'epg-now'; host.appendChild(el) }
    const text = 'Now: ' + now.title
    if (el.textContent !== text) el.textContent = text
    const tip = now.title + ' (' + epgFmtTime(now.start) + ' - ' + epgFmtTime(now.end) + ')'
    if (el.title !== tip) el.title = tip
  }
  const rows = document.querySelectorAll('.screen .row')
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (row.classList.contains('cat')) continue
    const nmEl = row.querySelector('.info .nm')
    const prEl = row.querySelector('.info .pr')
    if (!nmEl || !prEl) continue
    const ch = idx.byName[freeEpgNormName(nmEl.textContent)]
    const now = nowFor(ch)
    if (!prEl.__epgBase) prEl.__epgBase = prEl.textContent
    const nextText = now ? (prEl.__epgBase + ' · Now: ' + now.title) : prEl.__epgBase
    if (prEl.textContent !== nextText) prEl.textContent = nextText
    if (now) prEl.title = now.title + ' (' + epgFmtTime(now.start) + ' - ' + epgFmtTime(now.end) + ')'
    else prEl.removeAttribute('title')
  }
}

try { freeEpgRestore() } catch (e) { /* ignore */ }
window.__luciferFreeEpg = {
  keyFor: freeEpgKey,
  load: freeEpgLoad,
  programmes: freeEpgProgrammes,
  now: freeEpgNow,
  next: freeEpgNext,
  ready: freeEpgEnsure,
  refresh: freeEpgFetch,
  data: function () { return freeEpgState.data },
}
if (!freeEpgState.data || Date.now() - freeEpgState.at > FREE_EPG_TTL) {
  try { setTimeout(freeEpgEnsure, 50) } catch (e) { /* ignore */ }
}
setTimeout(function () { try { freeEpgDecorateCards() } catch (e) { /* ignore */ } }, 900)
setInterval(function () { try { freeEpgDecorateCards() } catch (e) { /* ignore */ } }, 1500)
if (!freeEpgState.data) setTimeout(function () { try { freeEpgEnsure() } catch (e) { /* ignore */ } }, 1200)

window.__luciferEpg = {
  channels: epgChannels,
  load: epgLoad,
  nowNext: epgGet,
  reminders: () => epgUpcomingReminders(),
  addReminder: epgAddReminder,
  removeReminder: epgRemoveReminderById,
  toggleReminder: epgToggleReminder,
  autoSwitch: () => epgAutoSwitch,
  setAutoSwitch: (v) => { epgAutoSwitch = !!v; epgSaveReminders(); },
  catchupUrl: epgBuildCatchupUrl,
  resolveCatchup: epgResolveCatchup,
  playCatchup: epgPlayCatchup,
  openChannel: epgOpenChannel,
  openReminderChannel: epgOpenChannelByRef,
  openSearch: epgOpenSearchModal,
  openReminders: epgOpenRemindersModal,
  openProgram: epgOpenProgramDialog,
  check: epgCheckReminders,
  _test: {
    buildCatchupUrl: epgBuildCatchupUrl,
    formatTime: epgFmtTime,
    panelRefresh: epgGuidePanelRefresh,
    playerBar: epgUpdatePlayerBar,
    fired: () => epgFired.slice(),
  },
}

/* ------------------------------------------------------------------ *
 *  Quick Guide overlay (TV / Desktop web UI)
 *  Bottom-sheet EPG grid over the live video: Languages / Categories /
 *  Day selectors, quick filter chips, timeline, logo channel rows and
 *  colour-key legend. Shared by Windows, Android TV, webOS and Tizen.
 *  Uses window.__v (App, Catalog, resolve, logoBox, previewPlayer,
 *  channelMeta) + the EPG helpers above.
 * ------------------------------------------------------------------ */
var QG_DAY_MS = 86400000
var QG_SLOT_MS = 1800000
var QG_WINDOW_MS = 7200000
var QG_ROWS = 5
var QG_DAY_COUNT = 7
var QG_LOGO_W = 104
var QG_TRACK_W = 1688
var QG_PANEL_W = 1792
var QG_ROW_H = 88
var QG_ROW_GAP = 6
var QG_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
var QG_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
var QG_LANGUAGE_NAMES = ['Hindi', 'English', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Punjabi', 'Gujarati', 'Kannada', 'Malayalam', 'Odia', 'Urdu', 'Bhojpuri', 'Assamese', 'Nepali', 'French']
var QG_LANGUAGE_CODES = { hi: 'Hindi', hin: 'Hindi', en: 'English', eng: 'English', ta: 'Tamil', tam: 'Tamil', te: 'Telugu', tel: 'Telugu', bn: 'Bengali', ben: 'Bengali', mr: 'Marathi', mar: 'Marathi', pa: 'Punjabi', pun: 'Punjabi', gu: 'Gujarati', guj: 'Gujarati', kn: 'Kannada', kan: 'Kannada', ml: 'Malayalam', mal: 'Malayalam', or: 'Odia', ori: 'Odia', ur: 'Urdu', urd: 'Urdu', bho: 'Bhojpuri', bhojpuri: 'Bhojpuri', as: 'Assamese', asm: 'Assamese', ne: 'Nepali', nep: 'Nepali', fr: 'French', fra: 'French', fre: 'French' }
var QG_SEL_LEFT = [64, 496, 928]
var QG_SEL_W = [420, 420, 290]
var QG_MENU_TOP = 86
var qgState = null
var qgStyleAdded = false
var qgBootStarted = false
var qgGlobalKeysBound = false
var qgSwallowUp = {}

function qgPad2(n) { return (n < 10 ? '0' : '') + n }
function qgClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
function qgClockLabel(ms) {
  var d = new Date(ms)
  var h = d.getHours()
  var m = d.getMinutes()
  var ap = h >= 12 ? 'PM' : 'AM'
  h = h % 12
  if (h === 0) h = 12
  return h + ':' + qgPad2(m) + ' ' + ap
}
function qgDayStart(off) {
  var d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime() + (off || 0) * QG_DAY_MS
}
function qgTodHourMs() {
  var d = new Date()
  return d.getHours() * 3600000
}
function qgDefaultTime(day) {
  return qgDayStart(day) + (Date.now() - qgDayStart(0))
}
function qgDayLabel(off) {
  if (off === 0) return 'Today'
  if (off === 1) return 'Tomorrow'
  var d = new Date(qgDayStart(off))
  return QG_WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + QG_MONTHS[d.getMonth()]
}
function qgDaySub(off) {
  var d = new Date(qgDayStart(off))
  return QG_WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + QG_MONTHS[d.getMonth()]
}
function qgDayShort(off) {
  if (off === 0) return 'Today'
  if (off === 1) return 'Tomorrow'
  var d = new Date(qgDayStart(off))
  return QG_WEEKDAYS[d.getDay()] + ' ' + d.getDate()
}
function qgMakeEl(tag, cls, text) {
  var el = document.createElement(tag)
  if (cls) el.className = cls
  if (text != null) el.textContent = text
  return el
}
function qgHasClass(el, cls) { try { return !!(el && el.classList && el.classList.contains(cls)) } catch (e) { return false } }
function qgAddClass(el, cls) { try { if (el && el.classList) el.classList.add(cls) } catch (e) { /* ignore */ } }
function qgRemoveClass(el, cls) { try { if (el && el.classList) el.classList.remove(cls) } catch (e) { /* ignore */ } }

function qgEnsureStyle() {
  if (qgStyleAdded || document.getElementById('vs-qg-style')) return
  qgStyleAdded = true
  var st = document.createElement('style')
  st.id = 'vs-qg-style'
  st.textContent = [
    '.vs-qg{position:absolute;left:0;top:0;width:1920px;height:1080px;overflow:hidden;z-index:30;font-family:Roboto,"Helvetica Neue",Arial,sans-serif;color:#fff;background:#05070c;text-align:left}',
    '.vs-qg.vs-qg-playermode{background:transparent}',
    '.vs-qg-bg{position:absolute;left:0;top:0;width:1920px;height:1080px;object-fit:cover;z-index:0;background:#000}',
    '.vs-qg-shade{position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:1;background:linear-gradient(180deg,rgba(4,6,11,.08) 0%,rgba(4,6,11,.20) 28%,rgba(6,9,15,.66) 42%,rgba(6,9,15,.90) 55%,rgba(5,8,14,.97) 100%)}',
    '.vs-qg-panel{position:absolute;left:0;top:388px;width:1920px;height:692px;padding:22px 64px 0;box-sizing:border-box;z-index:2}',
    '.vs-qg-selectors{display:flex;height:56px;margin-bottom:12px;align-items:center}',
    '.vs-qg-sel{height:56px;border-radius:12px;background:rgba(24,28,38,.84);border:2px solid rgba(255,255,255,.12);box-sizing:border-box;display:flex;align-items:center;padding:0 20px;margin-right:12px;font-size:20px;font-weight:700;color:#fff;cursor:pointer;flex:none}',
    '.vs-qg-sel.vs-qg-qf{border-color:#fff;background:rgba(36,43,59,.97);box-shadow:0 0 0 2px rgba(255,255,255,.16)}',
    '.vs-qg-sel .vs-qg-selt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-sel .vs-qg-sela{font-size:24px;font-weight:400;color:rgba(255,255,255,.85);margin-left:12px}',
    '.vs-qg-chipbox{position:relative;width:1792px;height:48px;overflow:hidden;margin-bottom:12px}',
    '.vs-qg-chips{position:relative;display:flex;align-items:center;height:48px;white-space:nowrap;transition:transform .15s ease}',
    '.vs-qg-chip{height:48px;padding:0 22px;border-radius:10px;background:rgba(28,33,44,.86);color:#eef2fa;font-size:19px;font-weight:600;display:flex;align-items:center;box-sizing:border-box;border:2px solid transparent;margin-right:10px;flex:none;cursor:pointer;white-space:nowrap}',
    '.vs-qg-chip.vs-qg-on{background:#3d68ee;color:#fff}',
    '.vs-qg-chip.vs-qg-qf{border-color:#fff}',
    '.vs-qg-chip.vs-qg-backchip{color:#a9b7cc;border-color:rgba(255,255,255,.18)}',
    '.vs-qg-head{display:flex;height:38px;align-items:center;margin-bottom:6px}',
    '.vs-qg-corner{width:104px;flex:none;font-size:18px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-headtrack{position:relative;width:1688px;height:38px;flex:none}',
    '.vs-qg-tick{position:absolute;top:0;height:38px;line-height:38px;font-size:16px;font-weight:600;color:#e2e8f4;white-space:nowrap;padding-left:12px;box-sizing:border-box}',
    '.vs-qg-tick:before{content:"";position:absolute;left:0;top:11px;bottom:11px;width:1px;background:rgba(255,255,255,.22)}',
    '.vs-qg-nowmark{position:absolute;top:26px;width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;border-top:11px solid #fff;margin-left:-8px;z-index:3}',
    '.vs-qg-rows{position:relative;width:1792px;height:464px;overflow:hidden;z-index:2}',
    '.vs-qg-row{display:flex;height:88px;margin-bottom:6px;width:1792px}',
    '.vs-qg-lcell{width:104px;height:88px;flex:none;display:flex;align-items:center;position:relative}',
    '.vs-qg-logo{position:relative;width:78px;height:78px;flex:none;cursor:pointer}',
    '.vs-qg-logo .logo{width:78px!important;height:78px!important;border-radius:14px!important;background:#fff!important;color:#0a1020!important;font-size:22px!important;box-shadow:0 3px 10px rgba(0,0,0,.35);overflow:hidden}',
    '.vs-qg-logo .logo img{max-width:100%!important;max-height:100%!important;object-fit:contain!important}',
    '.vs-qg-logo .vs-qg-fallback{width:78px;height:78px;border-radius:14px;background:#fff;color:#0a1020;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;box-sizing:border-box;padding:6px;text-align:center;overflow:hidden}',
    '.vs-qg-lcn{position:absolute;left:5px;top:5px;background:rgba(0,0,0,.72);color:#fff;font-family:Consolas,"Roboto Mono",monospace;font-size:12px;font-weight:700;line-height:15px;padding:1px 5px;border-radius:6px;z-index:2}',
    '.vs-qg-heart{position:absolute;right:4px;top:2px;font-size:15px;line-height:18px;color:#e8485a;text-shadow:0 1px 2px rgba(0,0,0,.35);z-index:2}',
    '.vs-qg-track{position:relative;width:1688px;height:88px;flex:none}',
    '.vs-qg-blk{position:absolute;top:0;height:88px;padding:0 3px;box-sizing:border-box;cursor:pointer}',
    '.vs-qg-bb{height:100%;box-sizing:border-box;border-radius:12px;background:rgba(30,35,46,.94);border:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;justify-content:center;padding:0 20px;overflow:hidden}',
    '.vs-qg-title{font-size:21px;line-height:27px;font-weight:600;color:#eff2f9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-time{display:none;font-size:15px;line-height:20px;color:rgba(255,255,255,.78);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-blk.vs-qg-qf .vs-qg-bb{background:#3d68ee;border-color:#5d82f6;box-shadow:0 4px 18px rgba(29,63,177,.45)}',
    '.vs-qg-blk.vs-qg-qf .vs-qg-title{color:#fff}',
    '.vs-qg-blk.vs-qg-qf .vs-qg-time{display:block}',
    '.vs-qg-blk.vs-qg-narrow .vs-qg-bb{padding:0 12px}',
    '.vs-qg-blk.vs-qg-narrow .vs-qg-time{display:none!important}',
    '.vs-qg-blk.vs-qg-past .vs-qg-bb{opacity:.68}',
    '.vs-qg-blk.vs-qg-qf.vs-qg-past .vs-qg-bb{opacity:1}',
    '.vs-qg-blk.vs-qg-live:not(.vs-qg-qf) .vs-qg-bb{background:rgba(43,49,64,.96)}',
    '.vs-qg-blk.vs-qg-ph .vs-qg-bb{background:rgba(22,26,35,.55);border:1px dashed rgba(255,255,255,.10)}',
    '.vs-qg-blk.vs-qg-ph .vs-qg-title{color:#8d96a9;font-weight:500}',
    '.vs-qg-blk.vs-qg-ph .vs-qg-time{display:none!important}',
    '.vs-qg-blk.vs-qg-ph.vs-qg-qf .vs-qg-bb{background:rgba(61,104,238,.42);border:1px solid #5d82f6}',
    '.vs-qg-blk.vs-qg-ph.vs-qg-qf .vs-qg-title{color:#fff}',
    '.vs-qg-nowline{position:absolute;top:0;width:2px;height:464px;margin-left:-1px;background:rgba(255,255,255,.88);z-index:4;pointer-events:none}',
    '.vs-qg-empty{position:absolute;left:0;top:150px;width:1792px;text-align:center;font-size:24px;font-weight:600;color:#dfe5f2;z-index:3}',
    '.vs-qg-empty small{display:block;font-size:17px;font-weight:400;color:#98a2b6;margin-top:8px}',
    '.vs-qg-fade{position:absolute;left:0;bottom:0;width:1920px;height:126px;background:linear-gradient(180deg,rgba(6,9,15,0) 0%,rgba(6,9,15,.84) 58%,rgba(6,9,15,.98) 100%);z-index:3;pointer-events:none}',
    '.vs-qg-back{position:absolute;left:64px;top:40px;z-index:6;display:flex;align-items:center;height:52px;padding:0 24px 0 18px;border-radius:26px;background:rgba(16,20,29,.9);border:1px solid rgba(255,255,255,.24);color:#fff;font-size:20px;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.4);user-select:none}',
    '.vs-qg-back:hover{background:rgba(36,43,59,.98);border-color:rgba(255,255,255,.5)}',
    '.vs-qg-legend{position:absolute;left:0;bottom:10px;width:1920px;height:42px;display:flex;align-items:center;justify-content:center;z-index:5}',
    '.vs-qg-lg{display:flex;align-items:center;margin:0 26px;font-size:16px;font-weight:600;color:#e9eef8;cursor:pointer;white-space:nowrap}',
    '.vs-qg-lg i{display:block;width:36px;height:4px;border-radius:2px;margin-right:10px}',
    '.vs-qg-lg-y i{background:#f4c642}.vs-qg-lg-g i{background:#3ecf6a}.vs-qg-lg-r i{background:#e84848}.vs-qg-lg-b i{background:#3b8ef3}',
    '.vs-qg-menu{position:absolute;background:rgba(16,20,29,.98);border:1px solid rgba(255,255,255,.16);border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.55);max-height:470px;overflow-y:auto;z-index:12;padding:8px;box-sizing:border-box}',
    '.vs-qg-mi{display:flex;align-items:center;justify-content:space-between;height:48px;padding:0 16px;border-radius:10px;font-size:19px;font-weight:500;color:#e8edf8;cursor:pointer;white-space:nowrap}',
    '.vs-qg-mi small{font-size:14px;color:#98a2b6;margin-left:16px;font-weight:400}',
    '.vs-qg-mi.vs-qg-qf{background:#3d68ee;color:#fff}',
    '.vs-qg-mi.vs-qg-mi-back{color:#a9b7cc;border-bottom:1px solid rgba(255,255,255,.12);margin-bottom:6px;padding-bottom:2px}',
    '.vs-qg-mi.vs-qg-mi-on{color:#9fc0ff}',
    '.vs-qg-mi.vs-qg-qf small{color:rgba(255,255,255,.8)}',
    '.screen.vs-qg-open .hud{opacity:0!important;visibility:hidden!important;pointer-events:none!important}',
    'html.vs-qg-active .vs-recents-sec,html.vs-qg-active .vs-mini,html.vs-qg-active .vs-zap-osd,html.vs-qg-active .vs-pb-banner{display:none!important}',
  ].join('\n')
  document.head.appendChild(st)
}

/* ---------------------------- data helpers ---------------------------- */
function qgNormLang(raw) {
  var s = String(raw == null ? '' : raw).trim()
  if (!s) return ''
  var low = s.toLowerCase()
  if (QG_LANGUAGE_CODES[low]) return QG_LANGUAGE_CODES[low]
  for (var i = 0; i < QG_LANGUAGE_NAMES.length; i++) {
    if (QG_LANGUAGE_NAMES[i].toLowerCase() === low) return QG_LANGUAGE_NAMES[i]
  }
  return s.charAt(0).toUpperCase() + s.slice(1)
}
function qgIsKnownLanguage(name) {
  var low = String(name || '').trim().toLowerCase()
  if (!low) return false
  if (QG_LANGUAGE_CODES[low]) return true
  for (var i = 0; i < QG_LANGUAGE_NAMES.length; i++) if (QG_LANGUAGE_NAMES[i].toLowerCase() === low) return true
  return false
}
function qgMetaOf(ch) {
  if (!ch) return { lang: '', cat: '' }
  var cache = qgState && qgState.meta
  if (cache && cache[ch.id]) return cache[ch.id]
  var out = { lang: '', cat: '' }
  try {
    var v = window.__v
    if (v && typeof v.channelMeta === 'function') {
      var m = v.channelMeta(ch) || {}
      out.lang = qgNormLang(m.lang)
      out.cat = String(m.cat == null ? '' : m.cat).trim()
    }
  } catch (e) { /* ignore */ }
  if (!out.lang) {
    try {
      if (ch.lg) out.lang = qgNormLang(ch.lg)
      else if (ch.url && window.__v && window.__v.Free && typeof window.__v.Free.catName === 'function') {
        out.cat = out.cat || String(window.__v.Free.catName(ch.lang) || '').trim()
      } else if (!ch.url && window.__v && typeof window.__v.langName === 'function') {
        out.lang = qgNormLang(window.__v.langName(ch))
      }
    } catch (e) { /* ignore */ }
  }
  if (!out.cat) out.cat = String(ch.category || '').trim()
  if (!out.lang && qgIsKnownLanguage(out.cat)) out.lang = qgNormLang(out.cat)
  out.lang = qgNormLang(out.lang)
  if (!out.cat) out.cat = 'Other'
  if (cache) cache[ch.id] = out
  return out
}
function qgBuildFacets() {
  var st = qgState
  var lmap = {}, cmap = {}
  var list = st.channels || []
  for (var i = 0; i < list.length; i++) {
    var m = qgMetaOf(list[i])
    if (m.lang) lmap[m.lang] = (lmap[m.lang] || 0) + 1
    if (m.cat) cmap[m.cat] = (cmap[m.cat] || 0) + 1
  }
  function build(map, extra) {
    var keys = Object.keys(map)
    keys.sort(function (a, b) { return (map[b] - map[a]) || (a < b ? -1 : a > b ? 1 : 0) })
    return keys.map(function (k) { return { value: k, count: map[k], extra: extra && extra(k) } })
  }
  st.langs = build(lmap)
  st.cats = build(cmap, function (k) { return qgIsKnownLanguage(k) })
}
function qgHasForYouItems() {
  try {
    var cat = window.__v && window.__v.Catalog
    if (!cat) return false
    var f = cat.favourites ? cat.favourites() : []
    var r = cat.recents ? cat.recents() : []
    return (f && f.length > 0) || (r && r.length > 0)
  } catch (e) { return false }
}
function qgShortName(name) {
  var s = String(name == null ? '' : name).replace(/\s+(?:HD|FHD|UHD|4K|1080p?|720p?)\+?\s*$/i, '').trim()
  if (!s) s = String(name || 'Channel').trim()
  return s.length > 22 ? s.slice(0, 21) + '\u2026' : s
}
function qgChannelAt(id) {
  var list = qgState ? qgState.channels : []
  for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i]
  return null
}
function qgFilteredIndex(id) {
  var list = qgState ? qgState.filtered : []
  for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return i
  return -1
}
function qgBuildChips() {
  var st = qgState
  var chips = []
  chips.push({ type: 'clear', label: 'Clear All' })
  chips.push({ type: 'popular', label: 'Most Popular', active: !!st.popular })
  chips.push({ type: 'forYou', label: 'For You', active: !!st.forYou })
  var seenFav = {}, added = 0
  try {
    var favs = (window.__v && window.__v.Catalog && window.__v.Catalog.favourites && window.__v.Catalog.favourites()) || []
    for (var i = 0; i < favs.length && added < 3; i++) {
      var f = favs[i]
      if (!f || !f.id || seenFav[f.id]) continue
      seenFav[f.id] = 1
      if (!qgChannelAt(f.id)) continue
      chips.push({ type: 'fav', value: f.id, label: qgShortName(f.name), active: st.quickChannel === f.id })
      added++
    }
  } catch (e) { /* ignore */ }
  if (st.quickChannel && !seenFav[st.quickChannel]) {
    var qc = qgChannelAt(st.quickChannel)
    if (qc) chips.push({ type: 'fav', value: qc.id, label: qgShortName(qc.name), active: true })
    else st.quickChannel = ''
  }
  var shownLang = {}
  var maxL = st.lang ? 5 : 4
  for (var li = 0; li < st.langs.length && li < maxL; li++) {
    var lv = st.langs[li].value
    shownLang[lv] = 1
    chips.push({ type: 'lang', value: lv, label: lv, active: st.lang === lv })
  }
  if (st.lang && !shownLang[st.lang]) chips.push({ type: 'lang', value: st.lang, label: st.lang, active: true })
  var shownCat = {}
  var addedCat = 0, maxC = 8
  for (var ci = 0; ci < st.cats.length; ci++) {
    var cv = st.cats[ci].value
    if (st.cats[ci].extra) continue
    if (shownLang[cv]) continue
    if (ci < maxC + 4 && addedCat < maxC) {
      shownCat[cv] = 1
      chips.push({ type: 'cat', value: cv, label: cv, active: st.cat === cv })
      addedCat++
    }
  }
  if (st.cat && !shownCat[st.cat]) chips.push({ type: 'cat', value: st.cat, label: st.cat, active: true })
  chips.push({ type: 'back', label: '\u2039 Back' })
  st.chips = chips
  if (st.focus && st.focus.zone === 'chips') {
    if (st.focus.chipIndex >= chips.length) st.focus.chipIndex = chips.length - 1
    if (st.focus.chipIndex < 0) st.focus.chipIndex = 0
  }
}

/* ---------------------------- state / filters ---------------------------- */
function qgApplyFilters(keepId, isInit) {
  var st = qgState
  if (!st) return
  var v = window.__v
  var fav = {}, rec = {}
  try {
    var fl = (v && v.Catalog && v.Catalog.favourites && v.Catalog.favourites()) || []
    for (var fi = 0; fi < fl.length; fi++) if (fl[fi] && fl[fi].id) fav[fl[fi].id] = 1
  } catch (e) { /* ignore */ }
  try {
    var rl = (v && v.Catalog && v.Catalog.recents && v.Catalog.recents()) || []
    for (var ri = 0; ri < rl.length; ri++) if (rl[ri] && rl[ri].id && rec[rl[ri].id] === undefined) rec[rl[ri].id] = ri
  } catch (e) { /* ignore */ }
  var oldCh = st.filtered[st.focus.row]
  var keep = keepId ? String(keepId) : (oldCh && oldCh.id ? String(oldCh.id) : '')
  var list = st.channels.filter(function (ch) {
    var m = qgMetaOf(ch)
    if (st.lang && m.lang !== st.lang) return false
    if (st.cat && m.cat !== st.cat) return false
    if (st.quickChannel && ch.id !== st.quickChannel) return false
    if (st.forYou && !(fav[ch.id] || rec[ch.id] !== undefined)) return false
    return true
  })
  if (st.popular) {
    var order = {}
    for (var oi = 0; oi < st.channels.length; oi++) order[st.channels[oi].id] = oi
    list = list.slice().sort(function (a, b) {
      var sa = fav[a.id] ? 0 : (rec[a.id] !== undefined ? 1 : 2)
      var sb = fav[b.id] ? 0 : (rec[b.id] !== undefined ? 1 : 2)
      if (sa !== sb) return sa - sb
      if (sa === 1) return (rec[a.id] || 0) - (rec[b.id] || 0)
      return (order[a.id] || 0) - (order[b.id] || 0)
    })
  }
  st.filtered = list
  qgBuildChips()
  if (list.length) {
    var idx = keep ? qgFilteredIndex(keep) : -1
    if (idx >= 0) st.focus.row = idx
    else st.focus.row = 0
    if (st.focus.row < 0) st.focus.row = 0
    if (st.focus.row >= list.length) st.focus.row = list.length - 1
    var maxOff = Math.max(0, list.length - QG_ROWS)
    if (isInit) {
      st.rowOffset = Math.max(0, Math.min(st.focus.row - 1, maxOff))
    } else {
      if (st.focus.row < st.rowOffset) st.rowOffset = st.focus.row
      if (st.focus.row >= st.rowOffset + QG_ROWS) st.rowOffset = st.focus.row - QG_ROWS + 1
      st.rowOffset = qgClamp(st.rowOffset, 0, maxOff)
    }
  } else {
    st.focus.row = 0
    st.rowOffset = 0
    if (st.focus.zone === 'grid') {
      st.focus.zone = 'chips'
      st.focus.chipIndex = 0
    }
  }
  if (st.focus.zone !== 'chips' && st.focus.zone !== 'sel') st.focus.zone = 'grid'
  if (st.focus.zone === 'chips') st.focus.chipIndex = qgClamp(st.focus.chipIndex, 0, Math.max(0, st.chips.length - 1))
  if (st.focus.zone === 'sel') st.focus.sel = qgClamp(st.focus.sel, 0, 2)
}

/* ---------------------------- models / loading ---------------------------- */
function qgRowModel(abs) {
  var st = qgState
  var ch = st.filtered[abs]
  if (!ch) return null
  var eid = epgIdOf(ch)
  var key = eid + '|' + st.day
  var has = Object.prototype.hasOwnProperty.call(st.programs, key)
  var list = has ? st.programs[key] : null
  var loading = !!st.loading[key]
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var blocks = []
  if (has && Array.isArray(list)) {
    for (var i = 0; i < list.length; i++) {
      var p = list[i]
      if (!p || typeof p.start !== 'number' || typeof p.end !== 'number') continue
      if (p.end <= ws || p.start >= we) continue
      var s = Math.max(p.start, ws), e = Math.min(p.end, we)
      var left = Math.round((s - ws) / QG_WINDOW_MS * QG_TRACK_W)
      var right = Math.round((e - ws) / QG_WINDOW_MS * QG_TRACK_W)
      var width = Math.max(8, right - left)
      blocks.push({ p: p, left: left, width: width, narrow: width < 150 })
    }
  }
  var ph = null
  if (!has) ph = { p: null, loading: loading, text: 'Loading schedule\u2026' }
  else if (!blocks.length) ph = { p: null, loading: false, text: (list && list.length ? 'No programme in this time slot' : 'No schedule available') }
  return { ch: ch, eid: eid, key: key, list: list || [], blocks: blocks, ph: ph, loaded: has, loading: loading }
}
function qgKeyVisible(key) {
  var st = qgState
  if (!st) return false
  for (var i = st.rowOffset; i < st.rowOffset + QG_ROWS && i < st.filtered.length; i++) {
    if ((epgIdOf(st.filtered[i]) + '|' + st.day) === key) return true
  }
  return false
}
function qgEnsureLoads() {
  var st = qgState
  if (!st) return
  for (var i = st.rowOffset; i < st.rowOffset + QG_ROWS && i < st.filtered.length; i++) {
    var ch = st.filtered[i]
    if (!ch) continue
    var eid = epgIdOf(ch)
    var key = eid + '|' + st.day
    if (Object.prototype.hasOwnProperty.call(st.programs, key) || st.loading[key]) continue
    if (!eid) { st.programs[key] = []; continue }
    st.loading[key] = true
    ;(function (k, chRef) {
      var pr
      try { pr = epgLoad(chRef, qgState ? qgState.day : 0) } catch (e) { pr = Promise.resolve([]) }
      Promise.resolve(pr).then(function (list) {
        if (!qgState) return
        qgState.programs[k] = Array.isArray(list) ? list : []
        delete qgState.loading[k]
        if (qgState.open && qgKeyVisible(k)) {
          qgRenderRows()
          qgApplyFocus()
        }
      }).catch(function () {
        if (!qgState) return
        qgState.programs[k] = []
        delete qgState.loading[k]
        if (qgState.open && qgKeyVisible(k)) {
          qgRenderRows()
          qgApplyFocus()
        }
      })
    })(key, ch)
  }
}

/* ---------------------------- preview video ---------------------------- */
function qgStopPreviewFor(st) {
  if (!st) return
  var p = st.preview
  if (p) {
    p.seq++
    if (p.timer) { try { clearTimeout(p.timer) } catch (e) { /* ignore */ } p.timer = 0 }
    p.key = ''
    if (p.player) { try { p.player.stop() } catch (e) { /* ignore */ } p.player = null }
  }
  try {
    if (st.bgVideo) {
      st.bgVideo.pause()
      st.bgVideo.removeAttribute('src')
      if (st.bgVideo.load) st.bgVideo.load()
    }
  } catch (e) { /* ignore */ }
}
function qgMaybePreview(force) {
  var st = qgState
  if (!st || !st.open || st.fromPlayer) return
  var ch = st.filtered[st.focus.row]
  if (!ch) { if (force) qgStopPreviewFor(st); return }
  if (!force && st.preview.key === ch.id) return
  if (st.preview.timer) { try { clearTimeout(st.preview.timer) } catch (e) { /* ignore */ } }
  st.preview.timer = setTimeout(function () {
    st.preview.timer = 0
    if (!qgState || qgState !== st || !st.open || st.fromPlayer) return
    var ch2 = st.filtered[st.focus.row]
    if (!ch2 || st.preview.key === ch2.id) return
    st.preview.key = ch2.id
    var seq = ++st.preview.seq
    try {
      if (!window.__v || typeof window.__v.previewPlayer !== 'function' || typeof window.__v.resolve !== 'function') return
      Promise.resolve(window.__v.resolve(ch2)).then(function (info) {
        if (!qgState || qgState !== st || !st.open || st.preview.seq !== seq) return
        if (!st.preview.player && st.bgVideo) st.preview.player = window.__v.previewPlayer(st.bgVideo)
        if (!st.preview.player) return
        st.preview.player.load(ch2, info)
        try {
          var v = st.bgVideo
          if (v && v.play) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () { /* ignore */ }) }
        } catch (e) { /* ignore */ }
      }).catch(function () {
        if (qgState === st) st.preview.key = ''
      })
    } catch (e) { /* ignore */ }
  }, force ? 60 : 260)
}

/* ---------------------------- selectors / chips / menu ---------------------------- */
function qgOpenMenu(type, selIndex) {
  var st = qgState
  if (!st) return
  if (st.menu && st.menu.type === type) { qgCloseMenu(); return }
  var items = [{ value: '', label: '\u2039 Back', back: true }], idx = 1
  if (type === 'lang') {
    items.push({ value: '', label: 'All languages', sub: st.langs.length ? '' : 'No language tags' })
    for (var i = 0; i < st.langs.length; i++) {
      items.push({ value: st.langs[i].value, label: st.langs[i].value, sub: String(st.langs[i].count) })
      if (st.langs[i].value === st.lang) idx = items.length - 1
    }
  } else if (type === 'cat') {
    items.push({ value: '', label: 'All categories', sub: st.cats.length ? '' : 'No category tags' })
    for (var j = 0; j < st.cats.length; j++) {
      items.push({ value: st.cats[j].value, label: st.cats[j].value, sub: String(st.cats[j].count) })
      if (st.cats[j].value === st.cat) idx = items.length - 1
    }
  } else {
    for (var d = 0; d < QG_DAY_COUNT; d++) {
      items.push({ value: String(d), label: qgDayLabel(d), sub: qgDaySub(d) })
      if (d === st.day) idx = items.length - 1
    }
  }
  st.menu = { type: type, anchor: selIndex, items: items, index: idx }
  st.focus.zone = 'sel'
  st.focus.sel = selIndex
  qgRenderMenu()
  qgApplyFocus()
}
function qgCloseMenu() {
  var st = qgState
  if (!st || !st.menu) return
  st.menu = null
  st.menuEls = []
  if (st.menuHost) { while (st.menuHost.firstChild) st.menuHost.removeChild(st.menuHost.firstChild) }
}
function qgMoveMenu(delta) {
  var st = qgState
  if (!st || !st.menu) return
  var n = st.menu.items.length
  st.menu.index = qgClamp(st.menu.index + delta, 0, n - 1)
  qgPaintMenuFocus()
}
function qgSelectMenu() {
  var st = qgState
  if (!st || !st.menu) return
  var item = st.menu.items[st.menu.index]
  var type = st.menu.type
  var anchor = st.menu.anchor
  qgCloseMenu()
  if (!item) return
  if (item.back) {
    if (st.focus.zone === 'sel') st.focus.sel = anchor
    qgApplyFocus()
    return
  }
  if (type === 'lang') { st.lang = item.value; qgApplyFilters(); }
  else if (type === 'cat') { st.cat = item.value; qgApplyFilters(); }
  else { qgSetDay(parseInt(item.value, 10) || 0) }
  if (st.focus.zone === 'sel') st.focus.sel = anchor
  if (st.filtered.length === 0) { st.focus.zone = 'chips'; st.focus.chipIndex = 0 }
  qgRenderAll()
}
function qgRenderMenu() {
  var st = qgState
  if (!st || !st.menuHost) return
  while (st.menuHost.firstChild) st.menuHost.removeChild(st.menuHost.firstChild)
  st.menuEls = []
  if (!st.menu) return
  var menu = st.menu
  var box = qgMakeEl('div', 'vs-qg-menu')
  box.style.top = QG_MENU_TOP + 'px'
  box.style.left = QG_SEL_LEFT[menu.anchor] + 'px'
  box.style.width = QG_SEL_W[menu.anchor] + 'px'
  for (var i = 0; i < menu.items.length; i++) {
    var it = menu.items[i]
    var mi = qgMakeEl('div', 'vs-qg-mi' + (i === menu.index ? ' vs-qg-qf' : '') + (it.back ? ' vs-qg-mi-back' : ''))
    if (it.value && ((menu.type === 'lang' && it.value === st.lang) || (menu.type === 'cat' && it.value === st.cat) || (menu.type === 'day' && String(st.day) === it.value))) mi.classList.add('vs-qg-mi-on')
    mi.appendChild(qgMakeEl('span', '', it.label))
    if (it.sub) mi.appendChild(qgMakeEl('small', '', it.sub))
    ;(function (index) {
      mi.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState || !qgState.menu) return
        qgState.menu.index = index
        qgSelectMenu()
      })
    })(i)
    st.menuEls.push(mi)
    box.appendChild(mi)
  }
  st.menuHost.appendChild(box)
  st.menuBox = box
  qgPaintMenuFocus()
}
function qgPaintMenuFocus() {
  var st = qgState
  if (!st || !st.menu || !st.menuEls) return
  for (var i = 0; i < st.menuEls.length; i++) {
    if (i === st.menu.index) qgAddClass(st.menuEls[i], 'vs-qg-qf')
    else qgRemoveClass(st.menuEls[i], 'vs-qg-qf')
  }
  var el = st.menuEls[st.menu.index]
  if (el && st.menuBox) {
    var top = el.offsetTop, h = el.offsetHeight
    if (top < st.menuBox.scrollTop + 8) st.menuBox.scrollTop = Math.max(0, top - 8)
    else if (top + h > st.menuBox.scrollTop + st.menuBox.clientHeight - 8) st.menuBox.scrollTop = top + h - st.menuBox.clientHeight + 8
  }
}

/* ---------------------------- rendering ---------------------------- */
function qgRenderSelectors() {
  var st = qgState
  if (!st || !st.selEls) return
  var labels = [
    st.lang ? 'Languages \u00b7 ' + st.lang : 'Languages',
    st.cat ? 'Categories \u00b7 ' + st.cat : 'Categories',
    'Day \u00b7 ' + qgDayLabel(st.day)
  ]
  for (var i = 0; i < st.selEls.length; i++) {
    var labelEl = st.selEls[i].firstChild
    if (labelEl) labelEl.textContent = labels[i]
  }
}
function qgRenderChips() {
  var st = qgState
  if (!st || !st.chipsTrack) return
  var track = st.chipsTrack
  while (track.firstChild) track.removeChild(track.firstChild)
  for (var i = 0; i < st.chips.length; i++) {
    var c = st.chips[i]
    var chip = qgMakeEl('div', 'vs-qg-chip' + (c.active ? ' vs-qg-on' : '') + (c.type === 'back' ? ' vs-qg-backchip' : ''), c.label)
    ;(function (index) {
      chip.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        qgState.focus.zone = 'chips'
        qgState.focus.chipIndex = index
        qgApplyFocus()
        qgActivateChip(index)
      })
    })(i)
    track.appendChild(chip)
  }
  st.chipShift = 0
  track.style.transform = ''
}
function qgRenderHead() {
  var st = qgState
  if (!st || !st.headTrack) return
  var track = st.headTrack
  while (track.firstChild) track.removeChild(track.firstChild)
  if (st.cornerEl) st.cornerEl.textContent = qgDayShort(st.day)
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  for (var t = ws; t < we; t += QG_SLOT_MS) {
    var px = Math.round((t - ws) / QG_WINDOW_MS * QG_TRACK_W)
    if (px > QG_TRACK_W - 48) break
    var tick = qgMakeEl('div', 'vs-qg-tick', qgClockLabel(t))
    tick.style.left = px + 'px'
    track.appendChild(tick)
  }
  var now = Date.now()
  st.nowMarkEl = null
  if (now >= ws && now < we) {
    var np = Math.round((now - ws) / QG_WINDOW_MS * QG_TRACK_W)
    var mk = qgMakeEl('div', 'vs-qg-nowmark')
    mk.style.left = np + 'px'
    track.appendChild(mk)
    st.nowMarkEl = mk
  }
}
function qgLogoFor(ch) {
  var wrap = qgMakeEl('div', 'vs-qg-logo')
  var ok = false
  try {
    if (window.__v && typeof window.__v.logoBox === 'function') {
      var lb = window.__v.logoBox(ch, 78)
      if (lb) { wrap.appendChild(lb); ok = true }
    }
  } catch (e) { ok = false }
  if (!ok) {
    var fb = qgMakeEl('div', 'vs-qg-fallback')
    var nm = String(ch.name || 'TV').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0) }).join('').toUpperCase() || 'TV'
    fb.textContent = nm
    wrap.appendChild(fb)
  }
  try {
    var num = window.__v && window.__v.Catalog && window.__v.Catalog.numberOf ? window.__v.Catalog.numberOf(ch) : 0
    if (num > 0) wrap.appendChild(qgMakeEl('span', 'vs-qg-lcn', String(num)))
  } catch (e) { /* ignore */ }
  try {
    if (window.__v && window.__v.Catalog && window.__v.Catalog.isFav && window.__v.Catalog.isFav(ch.id)) {
      wrap.appendChild(qgMakeEl('span', 'vs-qg-heart', '\u2665'))
    }
  } catch (e) { /* ignore */ }
  return wrap
}
function qgEvalTime(p) {
  var now = Date.now()
  if (!p) return now
  if (now >= p.start && now < p.end) return now
  return p.start + (p.end - p.start) / 2
}
function qgRenderRows() {
  var st = qgState
  if (!st || !st.rowsWrap) return
  qgEnsureLoads()
  var wrap = st.rowsWrap
  while (wrap.firstChild) wrap.removeChild(wrap.firstChild)
  st.nowLineEl = null
  if (st.channels.length === 0) {
    var em0 = qgMakeEl('div', 'vs-qg-empty', 'Loading channels\u2026')
    em0.appendChild(qgMakeEl('small', '', 'Your guide will appear here'))
    wrap.appendChild(em0)
    return
  }
  if (st.filtered.length === 0) {
    var em = qgMakeEl('div', 'vs-qg-empty', 'No channels match these filters.')
    em.appendChild(qgMakeEl('small', '', 'Press OK on Clear All or change Languages / Categories.'))
    wrap.appendChild(em)
    return
  }
  var now = Date.now()
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var showNow = now >= ws && now < we
  for (var slot = 0; slot < QG_ROWS; slot++) {
    var abs = st.rowOffset + slot
    var ch = st.filtered[abs]
    if (!ch) break
    var model = qgRowModel(abs)
    var row = qgMakeEl('div', 'vs-qg-row')
    row.setAttribute('data-row', String(abs))
    var lcell = qgMakeEl('div', 'vs-qg-lcell')
    var logo = qgLogoFor(ch)
    logo.setAttribute('title', ch.name || '')
    ;(function (channel) {
      logo.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        qgPlayChannel(channel)
      })
    })(ch)
    lcell.appendChild(logo)
    row.appendChild(lcell)
    var track = qgMakeEl('div', 'vs-qg-track')
    if (model.ph) {
      var phOuter = qgMakeEl('div', 'vs-qg-blk vs-qg-ph')
      phOuter.style.left = '0px'
      phOuter.style.width = QG_TRACK_W + 'px'
      phOuter.setAttribute('data-row', String(abs))
      phOuter.setAttribute('data-bi', '0')
      var phInner = qgMakeEl('div', 'vs-qg-bb')
      phInner.appendChild(qgMakeEl('div', 'vs-qg-title', model.ph.text))
      phOuter.appendChild(phInner)
      ;(function (rowAbs, ph, loading) {
        phOuter.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation()
          if (!qgState) return
          qgState.focus.zone = 'grid'
          qgState.focus.row = rowAbs
          qgState.focus.time = qgState.winStart + 600000
          qgApplyFocus()
          if (!loading && window.__v && window.__v.App) {
            var c = qgState.filtered[rowAbs]
            if (c) qgPlayChannel(c)
          }
        })
      })(abs, model.ph, model.ph.loading)
      track.appendChild(phOuter)
    } else {
      for (var bi = 0; bi < model.blocks.length; bi++) {
        var b = model.blocks[bi]
        var p = b.p
        var isLive = now >= p.start && now < p.end
        var isPast = p.end <= now
        var outer = qgMakeEl('div', 'vs-qg-blk' + (isLive ? ' vs-qg-live' : '') + (isPast ? ' vs-qg-past' : '') + (b.narrow ? ' vs-qg-narrow' : ''))
        outer.style.left = b.left + 'px'
        outer.style.width = b.width + 'px'
        outer.setAttribute('data-row', String(abs))
        outer.setAttribute('data-bi', String(bi))
        var inner = qgMakeEl('div', 'vs-qg-bb')
        inner.appendChild(qgMakeEl('div', 'vs-qg-title', p.title || 'Programme'))
        inner.appendChild(qgMakeEl('div', 'vs-qg-time', qgClockLabel(p.start) + ' \u2013 ' + qgClockLabel(p.end)))
        outer.appendChild(inner)
        ;(function (rowAbs, prog) {
          outer.addEventListener('click', function (ev) {
            ev.preventDefault(); ev.stopPropagation()
            if (!qgState) return
            qgState.focus.zone = 'grid'
            qgState.focus.row = rowAbs
            qgState.focus.time = qgEvalTime(prog)
            qgApplyFocus()
            qgActivateGrid()
          })
        })(abs, p)
        track.appendChild(outer)
      }
    }
    row.appendChild(track)
    wrap.appendChild(row)
  }
  if (showNow) {
    var np = Math.round((now - ws) / QG_WINDOW_MS * QG_TRACK_W)
    var line = qgMakeEl('div', 'vs-qg-nowline')
    line.style.left = (QG_LOGO_W + np) + 'px'
    wrap.appendChild(line)
    st.nowLineEl = line
  }
  st.nowVisible = showNow
}
function qgRenderEmptyMessage() { /* rows wrap handles the message */ }
function qgResolveBlock() {
  var st = qgState
  if (!st) return null
  var abs = st.focus.row
  var model = qgRowModel(abs)
  if (!model) return null
  if (model.ph) return { abs: abs, bi: 0, block: null, model: model, ph: true }
  var t = st.focus.time
  var best = 0, bestD = Infinity
  for (var i = 0; i < model.blocks.length; i++) {
    var b = model.blocks[i]
    if (t >= b.p.start && t < b.p.end) return { abs: abs, bi: i, block: b, model: model }
    var mid = b.p.start + (b.p.end - b.p.start) / 2
    var d = Math.abs(t - mid)
    if (d < bestD) { bestD = d; best = i }
  }
  return { abs: abs, bi: best, block: model.blocks[best], model: model }
}
function qgScrollChipIntoView(el) {
  var st = qgState
  if (!st || !el || !st.chipsTrack) return
  var left = el.offsetLeft
  var right = left + el.offsetWidth
  var viewW = QG_PANEL_W - 4
  var cur = st.chipShift || 0
  if (left - cur < 0) cur = left
  else if (right - cur > viewW) cur = right - viewW
  var maxShift = Math.max(0, st.chipsTrack.scrollWidth - viewW)
  cur = qgClamp(cur, 0, maxShift)
  st.chipShift = cur
  st.chipsTrack.style.transform = 'translateX(-' + cur + 'px)'
}
function qgApplyFocus() {
  var st = qgState
  if (!st || !st.root) return
  var qf = st.root.querySelectorAll('.vs-qg-qf')
  for (var i = 0; i < qf.length; i++) qgRemoveClass(qf[i], 'vs-qg-qf')
  var f = st.focus
  if (f.zone === 'sel') {
    if (st.selEls && st.selEls[f.sel]) qgAddClass(st.selEls[f.sel], 'vs-qg-qf')
  } else if (f.zone === 'chips') {
    var chipEl = st.chipsTrack && st.chipsTrack.children[f.chipIndex]
    if (chipEl) { qgAddClass(chipEl, 'vs-qg-qf'); qgScrollChipIntoView(chipEl) }
  } else {
    var info = qgResolveBlock()
    if (info && st.rowsWrap) {
      var el = st.rowsWrap.querySelector('.vs-qg-blk[data-row="' + info.abs + '"][data-bi="' + info.bi + '"]')
      if (el) qgAddClass(el, 'vs-qg-qf')
    }
  }
  if (st.menu) qgPaintMenuFocus()
  qgMaybePreview()
}
function qgRenderAll() {
  var st = qgState
  if (!st) return
  qgRenderSelectors()
  qgRenderChips()
  qgRenderHead()
  qgRenderRows()
  qgRenderMenu()
  qgApplyFocus()
}

/* ---------------------------- navigation ---------------------------- */
function qgFocusedChannel() {
  var st = qgState
  if (!st) return null
  return st.filtered[st.focus.row] || null
}
function qgMoveHoriz(dir) {
  var st = qgState
  var info = qgResolveBlock()
  if (!info || !info.block) return
  var model = info.model
  var list = model.list || []
  var p = info.block.p
  var idx = -1
  for (var i = 0; i < list.length; i++) if (list[i] === p || (list[i].start === p.start && list[i].title === p.title)) { idx = i; break }
  if (idx < 0) return
  var target = list[idx + dir]
  if (!target) return
  st.focus.time = qgEvalTime(target)
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var shifted = false
  if (target.start < ws) {
    ws = Math.floor(target.start / QG_SLOT_MS) * QG_SLOT_MS
    shifted = true
  } else if (target.end > we) {
    ws = Math.floor((target.end - QG_WINDOW_MS) / QG_SLOT_MS) * QG_SLOT_MS
    if (ws > target.start) ws = Math.floor(target.start / QG_SLOT_MS) * QG_SLOT_MS
    shifted = true
  }
  if (shifted) {
    st.winStart = ws
    qgRenderHead()
    qgRenderRows()
  }
  qgApplyFocus()
}
function qgMove(dirX, dirY) {
  var st = qgState
  if (!st) return
  var f = st.focus
  if (f.zone === 'grid') {
    if (dirY < 0) {
      if (st.filtered.length === 0) return
      if (f.row <= 0) {
        f.zone = 'chips'
        f.chipIndex = qgClamp(st.chips.length > 3 ? 3 : 0, 0, st.chips.length - 1)
        qgApplyFocus()
        return
      }
      f.row--
      var maxOff = Math.max(0, st.filtered.length - QG_ROWS)
      if (f.row < st.rowOffset) { st.rowOffset = Math.max(0, f.row); qgRenderRows() }
      qgApplyFocus()
      return
    }
    if (dirY > 0) {
      if (f.row >= st.filtered.length - 1) return
      f.row++
      var maxOff2 = Math.max(0, st.filtered.length - QG_ROWS)
      if (f.row >= st.rowOffset + QG_ROWS) { st.rowOffset = Math.min(maxOff2, f.row - QG_ROWS + 1); qgRenderRows() }
      qgApplyFocus()
      return
    }
    if (dirX !== 0) qgMoveHoriz(dirX)
    return
  }
  if (f.zone === 'sel') {
    if (dirX !== 0) {
      f.sel = qgClamp(f.sel + dirX, 0, 2)
      st.menu = null
      qgRenderMenu()
      qgApplyFocus()
    } else if (dirY > 0) {
      if (st.chips.length) { f.zone = 'chips'; f.chipIndex = qgClamp(f.chipIndex, 0, st.chips.length - 1); qgApplyFocus() }
      else if (st.filtered.length) { f.zone = 'grid'; qgApplyFocus() }
    }
    return
  }
  if (f.zone === 'chips') {
    if (dirX !== 0) {
      if (st.chips.length) f.chipIndex = (f.chipIndex + dirX + st.chips.length) % st.chips.length
      qgApplyFocus()
    } else if (dirY < 0) {
      f.zone = 'sel'
      qgApplyFocus()
    } else if (dirY > 0) {
      if (st.filtered.length) { f.zone = 'grid'; qgApplyFocus() }
    }
  }
}
function qgActivateChip(index) {
  var st = qgState
  if (!st) return
  var chip = st.chips[index]
  if (!chip) return
  if (chip.type === 'back') { qgClose(); return }
  if (chip.type === 'clear') {
    st.lang = ''
    st.cat = ''
    st.quickChannel = ''
    st.forYou = false
    st.popular = false
    qgApplyFilters()
    st.focus.zone = 'chips'
    st.focus.chipIndex = 0
    qgRenderAll()
    return
  }
  if (chip.type === 'popular') {
    st.popular = !st.popular
    qgApplyFilters()
    qgRenderAll()
    return
  }
  if (chip.type === 'forYou') {
    qgToggleForYou()
    return
  }
  if (chip.type === 'fav') {
    st.quickChannel = st.quickChannel === chip.value ? '' : chip.value
  } else if (chip.type === 'lang') {
    st.lang = st.lang === chip.value ? '' : chip.value
  } else if (chip.type === 'cat') {
    st.cat = st.cat === chip.value ? '' : chip.value
  }
  qgApplyFilters()
  if (st.filtered.length === 0) { st.focus.zone = 'chips'; st.focus.chipIndex = 0 }
  qgRenderAll()
}
function qgActivateGrid() {
  var st = qgState
  if (!st) return
  var info = qgResolveBlock()
  if (!info) return
  var ch = st.filtered[info.abs]
  if (!ch) return
  if (info.ph) {
    var mm = qgRowModel(info.abs)
    if (mm && !mm.loading) qgPlayChannel(ch)
    return
  }
  var p = info.block.p
  var now = Date.now()
  if (now >= p.start && now < p.end) qgPlayChannel(ch)
  else epgOpenProgramDialog(ch, p)
}
function qgPlayChannel(ch) {
  var st = qgState
  if (!ch) return
  var current = null
  try {
    if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') current = window.__luciferPlayerBridge.current()
  } catch (e) { /* ignore */ }
  if (!current) current = epgCurrentPlayerChannel()
  if (current && epgSameChannel(current, ch)) {
    if (st && st.fromPlayer) { qgClose(); return }
    if (st && st.open) qgClose({ navigating: true })
    epgOpenChannel(ch, { force: true })
    return
  }
  if (st && st.open) qgClose({ navigating: true })
  var ok = epgOpenChannel(ch, { force: true })
  if (!ok) epgNotify('Could not open ' + (ch.name || 'channel'))
}
function qgToggleFavourite() {
  var st = qgState
  if (!st) return
  var ch = qgFocusedChannel()
  if (!ch) { epgNotify('No channel selected'); return }
  var added = false
  try {
    var cat = window.__v && window.__v.Catalog
    if (!cat || typeof cat.toggleFav !== 'function') return
    added = !!cat.toggleFav(ch.id)
  } catch (e) { return }
  qgApplyFilters(ch.id)
  qgRenderAll()
  epgNotify((added ? 'Added to favourites: ' : 'Removed from favourites: ') + (ch.name || 'channel'))
}
function qgToggleFavouritePlayer() {
  var ch = null
  try {
    if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') ch = window.__luciferPlayerBridge.current()
  } catch (e) { /* ignore */ }
  if (!ch) ch = epgCurrentPlayerChannel()
  if (!ch) { epgNotify('No channel playing'); return }
  try {
    var cat = window.__v && window.__v.Catalog
    if (!cat || typeof cat.toggleFav !== 'function') return
    var added = !!cat.toggleFav(ch.id)
    epgNotify((added ? 'Added to favourites: ' : 'Removed from favourites: ') + (ch.name || 'channel'))
  } catch (e) { /* ignore */ }
}
function qgToggleForYou() {
  var st = qgState
  if (!st) return
  if (st.forYou) { st.forYou = false; qgApplyFilters(); }
  else {
    if (!qgHasForYouItems()) { epgNotify('No favourites or recent channels yet'); return }
    st.forYou = true
    qgApplyFilters()
  }
  if (st.focus.zone === 'chips') st.focus.chipIndex = qgClamp(st.focus.chipIndex, 0, Math.max(0, st.chips.length - 1))
  if (st.filtered.length === 0) { st.focus.zone = 'chips'; st.focus.chipIndex = 0 }
  qgRenderAll()
}
function qgSetDay(day) {
  var st = qgState
  if (!st) return
  day = qgClamp(day, 0, QG_DAY_COUNT - 1)
  if (day === st.day) return
  st.day = day
  try { window.__luciferGuideDay = day } catch (e) { /* ignore */ }
  st.winStart = qgDayStart(day) + qgTodHourMs()
  st.focus.time = qgDefaultTime(day)
  st.nowVisible = undefined
}
function qgActivate() {
  var st = qgState
  if (!st) return
  var f = st.focus
  if (f.zone === 'sel') qgOpenMenu(['lang', 'cat', 'day'][f.sel] || 'lang', f.sel)
  else if (f.zone === 'chips') qgActivateChip(f.chipIndex)
  else qgActivateGrid()
}
function qgActionRed() {
  var st = qgState
  if (!st) return
  st.day = 0
  try { window.__luciferGuideDay = 0 } catch (e) { /* ignore */ }
  st.winStart = qgDayStart(0) + qgTodHourMs()
  st.focus.time = Date.now()
  st.focus.zone = 'grid'
  var keptId = st.filtered[st.focus.row] ? st.filtered[st.focus.row].id : ''
  qgApplyFilters(keptId)
  qgRenderAll()
  epgNotify('TV Guide: showing now')
}
function qgHandleAction(code) {
  var st = qgState
  if (!st) return
  if (code === 'back') {
    if (st.menu) { qgCloseMenu(); qgApplyFocus(); return }
    qgClose()
    return
  }
  if (st.menu) {
    if (code === 'up') qgMoveMenu(-1)
    else if (code === 'down') qgMoveMenu(1)
    else if (code === 'ok') qgSelectMenu()
    return
  }
  if (code === 'left') qgMove(-1, 0)
  else if (code === 'right') qgMove(1, 0)
  else if (code === 'up') qgMove(0, -1)
  else if (code === 'down') qgMove(0, 1)
  else if (code === 'ok') qgActivate()
  else if (code === 'red') qgActionRed()
  else if (code === 'green') qgToggleForYou()
  else if (code === 'yellow') qgToggleFavourite()
  else if (code === 'blue') { try { epgOpenSearchModal() } catch (e) { /* ignore */ } }
  else if (code === 'chup' || code === 'chdown') {
    if (st.focus.zone === 'grid' && st.filtered.length) {
      var delta = code === 'chup' ? -QG_ROWS : QG_ROWS
      st.focus.row = qgClamp(st.focus.row + delta, 0, st.filtered.length - 1)
      var maxOff = Math.max(0, st.filtered.length - QG_ROWS)
      st.rowOffset = st.focus.row
      st.rowOffset = qgClamp(st.rowOffset, 0, maxOff)
      qgRenderRows()
      qgApplyFocus()
    }
  }
}
function qgActionFromKey(k, keyName) {
  if (k === 37 || keyName === 'ArrowLeft') return 'left'
  if (k === 38 || keyName === 'ArrowUp') return 'up'
  if (k === 39 || keyName === 'ArrowRight') return 'right'
  if (k === 40 || keyName === 'ArrowDown') return 'down'
  if (k === 13 || keyName === 'Enter') return 'ok'
  if (k === 27 || k === 461 || k === 10009 || k === 8 || keyName === 'Escape' || keyName === 'GoBack' || keyName === 'BrowserBack' || keyName === 'Backspace') return 'back'
  if (k === 403) return 'red'
  if (k === 404) return 'green'
  if (k === 405) return 'yellow'
  if (k === 406) return 'blue'
  if (k === 33) return 'chup'
  if (k === 34) return 'chdown'
  return ''
}
function qgOnKeyDown(ev) {
  if (!qgState || !qgState.open) { qgPlayerColorKey(ev); return }
  if (document.querySelector('.vs-epg-modal-bg')) return
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return
  var k = ev.keyCode || ev.which || 0
  var key = ev.key || ''
  var code = qgActionFromKey(k, key)
  if (!code) return
  try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
  qgSwallowUp[k || 1] = 1
  if (code === 'ok' && ev.repeat) return
  if (code === 'up' || code === 'down' || code === 'left' || code === 'right') {
    if (qgState.menu) {
      if (code === 'up') qgMoveMenu(-1)
      else if (code === 'down') qgMoveMenu(1)
    } else {
      qgHandleAction(code)
    }
    return
  }
  qgHandleAction(code)
}
function qgOnKeyUp(ev) {
  var k = ev.keyCode || ev.which || 0
  if (qgSwallowUp[k]) {
    delete qgSwallowUp[k]
    try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
  }
}
function qgPlayerColorKey(ev) {
  if (qgState && qgState.open) return
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return
  var k = ev.keyCode || ev.which || 0
  if (k < 403 || k > 406) return
  if (document.querySelector('.vs-epg-modal-bg') || document.querySelector('.dlg-bg') || document.getElementById('lucifer-tv-update')) return
  var player = document.querySelector('.screen.player')
  if (!player) return
  try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
  qgSwallowUp[k] = 1
  if (k === 403) qgOpen({})
  else if (k === 404) qgOpen({ forYou: true })
  else if (k === 405) qgToggleFavouritePlayer()
  else if (k === 406) { try { epgOpenSearchModal() } catch (e) { /* ignore */ } }
}

/* ---------------------------- open / close / boot ---------------------------- */
function qgBindGlobalKeys() {
  if (qgGlobalKeysBound) return
  qgGlobalKeysBound = true
  try {
    window.addEventListener('keydown', qgOnKeyDown, true)
    window.addEventListener('keyup', qgOnKeyUp, true)
  } catch (e) { /* ignore */ }
}
function qgBuildShell() {
  var st = qgState
  var root = qgMakeEl('div', 'vs-qg' + (st.fromPlayer ? ' vs-qg-playermode' : ' vs-qg-previewmode'))
  if (!st.fromPlayer) {
    var video = document.createElement('video')
    video.className = 'vs-qg-bg'
    video.muted = true
    video.defaultMuted = true
    video.setAttribute('muted', '')
    video.setAttribute('playsinline', '')
    video.autoplay = true
    video.preload = 'auto'
    root.appendChild(video)
    st.bgVideo = video
  }
  root.appendChild(qgMakeEl('div', 'vs-qg-shade'))
  var backBtn = qgMakeEl('div', 'vs-qg-back', '\u2039 Back')
  backBtn.setAttribute('role', 'button')
  backBtn.setAttribute('tabindex', '0')
  backBtn.setAttribute('title', 'Back')
  backBtn.addEventListener('click', function (ev) {
    ev.preventDefault(); ev.stopPropagation()
    if (!qgState) return
    if (qgState.menu) { qgCloseMenu(); qgApplyFocus(); return }
    qgClose()
  })
  root.appendChild(backBtn)
  var panel = qgMakeEl('div', 'vs-qg-panel')
  var sels = qgMakeEl('div', 'vs-qg-selectors')
  st.selEls = []
  var selNames = ['Languages', 'Categories', 'Day \u00b7 Today']
  for (var i = 0; i < 3; i++) {
    var sel = qgMakeEl('div', 'vs-qg-sel')
    sel.style.width = QG_SEL_W[i] + 'px'
    sel.appendChild(qgMakeEl('span', 'vs-qg-selt', selNames[i]))
    sel.appendChild(qgMakeEl('span', 'vs-qg-sela', '\u203A'))
    ;(function (idx) {
      sel.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        qgOpenMenu(['lang', 'cat', 'day'][idx] || 'lang', idx)
      })
    })(i)
    st.selEls.push(sel)
    sels.appendChild(sel)
  }
  panel.appendChild(sels)
  var chipBox = qgMakeEl('div', 'vs-qg-chipbox')
  var chips = qgMakeEl('div', 'vs-qg-chips')
  chipBox.appendChild(chips)
  panel.appendChild(chipBox)
  var head = qgMakeEl('div', 'vs-qg-head')
  var corner = qgMakeEl('div', 'vs-qg-corner', 'Today')
  var headTrack = qgMakeEl('div', 'vs-qg-headtrack')
  head.appendChild(corner)
  head.appendChild(headTrack)
  panel.appendChild(head)
  var rows = qgMakeEl('div', 'vs-qg-rows')
  panel.appendChild(rows)
  var menuHost = qgMakeEl('div', 'vs-qg-menuhost')
  panel.appendChild(menuHost)
  root.appendChild(panel)
  root.appendChild(qgMakeEl('div', 'vs-qg-fade'))
  var legend = qgMakeEl('div', 'vs-qg-legend')
  var lgs = [
    { cls: 'vs-qg-lg-y', label: 'Set Favourite', code: 'yellow' },
    { cls: 'vs-qg-lg-g', label: 'For You', code: 'green' },
    { cls: 'vs-qg-lg-r', label: 'TV Guide', code: 'red' },
    { cls: 'vs-qg-lg-b', label: 'Search', code: 'blue' },
  ]
  for (var li = 0; li < lgs.length; li++) {
    var lg = qgMakeEl('div', 'vs-qg-lg ' + lgs[li].cls)
    lg.appendChild(document.createElement('i'))
    lg.appendChild(document.createTextNode(lgs[li].label))
    ;(function (code) {
      lg.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        if (code === 'blue') { try { epgOpenSearchModal() } catch (e) { /* ignore */ } return }
        qgHandleAction(code)
      })
    })(lgs[li].code)
    legend.appendChild(lg)
  }
  // Clicking anywhere outside an open selector menu (chips, grid, legend,
  // empty panel space) dismisses the menu first. Capture phase so it also
  // works for controls that stop propagation in their own click handlers.
  root.addEventListener('click', function (ev) {
    var st2 = qgState
    if (!st2 || !st2.menu) return
    var t = ev.target
    if (t && t.closest && (t.closest('.vs-qg-menu') || t.closest('.vs-qg-sel') || t.closest('.vs-qg-back'))) return
    qgCloseMenu()
    qgApplyFocus()
  }, true)
  root.appendChild(legend)
  st.root = root
  st.panel = panel
  st.chipsTrack = chips
  st.chipBox = chipBox
  st.cornerEl = corner
  st.headTrack = headTrack
  st.rowsWrap = rows
  st.menuHost = menuHost
  st.legendEl = legend
  st.host = st.host || document.querySelector('.screen') || document.getElementById('app') || document.body
  st.host.appendChild(root)
  qgAddClass(st.host, 'vs-qg-open')
}
function qgReloadChannels(opts) {
  var st = qgState
  if (!st) return
  opts = opts || {}
  st.meta = {}
  st.channels = epgChannels().slice()
  st.sig = st.channels.map(function (c) { return c.id }).join(',')
  qgBuildFacets()
  st.focus.zone = 'grid'
  st.focus.row = 0
  st.focus.time = Date.now()
  st.day = 0
  try { window.__luciferGuideDay = 0 } catch (e) { /* ignore */ }
  st.winStart = qgDayStart(0) + st.todHour
  st.rowOffset = 0
  st.lang = ''
  st.cat = ''
  st.quickChannel = ''
  st.popular = false
  st.forYou = false
  if (opts.forYou) {
    if (qgHasForYouItems()) st.forYou = true
    else epgNotify('No favourites or recent channels yet')
  }
  var initialId = ''
  if (opts.id) initialId = String(opts.id)
  if (!initialId && st.fromPlayer) {
    try {
      var cur = window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function' ? window.__luciferPlayerBridge.current() : null
      if (cur && cur.id) initialId = String(cur.id)
    } catch (e) { /* ignore */ }
  }
  qgApplyFilters(initialId, true)
  if (st.filtered.length && initialId) {
    var idx = qgFilteredIndex(initialId)
    if (idx >= 0) {
      st.focus.row = idx
      var maxOff = Math.max(0, st.filtered.length - QG_ROWS)
      st.rowOffset = qgClamp(idx - 1, 0, maxOff)
    }
  }
  if (st.filtered.length === 0 && st.channels.length === 0) {
    st.focus.zone = 'chips'
    st.focus.chipIndex = 0
  }
}
function qgRefreshChannels() {
  var st = qgState
  if (!st) return
  var keep = st.filtered[st.focus.row] ? st.filtered[st.focus.row].id : ''
  var prevSig = st.sig
  st.meta = {}
  st.channels = epgChannels().slice()
  st.sig = st.channels.map(function (c) { return c.id }).join(',')
  if (st.sig === prevSig) return
  qgBuildFacets()
  qgApplyFilters(keep)
  qgRenderAll()
}
function qgUpdateNow() {
  var st = qgState
  if (!st) return
  var now = Date.now()
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var inWin = now >= ws && now < we
  if (!!inWin !== !!st.nowVisible) {
    st.nowVisible = inWin
    qgRenderHead()
    qgRenderRows()
    qgApplyFocus()
    return
  }
  if (inWin) {
    var np = Math.round((now - ws) / QG_WINDOW_MS * QG_TRACK_W)
    if (st.nowMarkEl) st.nowMarkEl.style.left = np + 'px'
    if (st.nowLineEl) st.nowLineEl.style.left = (QG_LOGO_W + np) + 'px'
  }
}
function qgTick() {
  var st = qgState
  if (!st || !st.open) return
  st.tickN = (st.tickN || 0) + 1
  qgUpdateNow()
  var chs = epgChannels()
  var sig = chs.map(function (c) { return c.id }).join(',')
  if (sig !== st.sig) qgRefreshChannels()
  if (st.tickN % 40 === 0) {
    qgRenderRows()
    qgApplyFocus()
  }
}
function qgOpen(opts) {
  opts = opts || {}
  if (qgState && qgState.open) return
  qgEnsureStyle()
  try { epgEnsureStyle() } catch (e) { /* ignore */ }
  qgEnsureRouter()
  qgBindGlobalKeys()
  var host = document.querySelector('.screen') || document.getElementById('app') || document.body
  var fromGuideScreen = false
  try { fromGuideScreen = !!(window.__v && window.__v.App && window.__v.App.name === 'guide') } catch (e) { /* ignore */ }
  var fromPlayer = qgHasClass(host, 'player')
  if (!fromPlayer) {
    var pl = document.querySelector('.screen.player')
    if (pl) { host = pl; fromPlayer = true; fromGuideScreen = false }
  }
  qgState = {
    open: true, host: host, fromPlayer: fromPlayer, fromGuideScreen: fromGuideScreen,
    channels: [], filtered: [], meta: {}, langs: [], cats: [], chips: [], sig: '',
    day: 0, todHour: qgTodHourMs(), winStart: 0,
    programs: {}, loading: {}, rowOffset: 0, chipShift: 0, chipIndex: 0, selIndex: 0,
    focus: { zone: 'grid', sel: 0, chipIndex: 0, row: 0, time: Date.now() },
    menu: null, menuEls: [], preview: { player: null, key: '', timer: 0, seq: 0 }, tickN: 0,
    nowVisible: false, nowLineEl: null, nowMarkEl: null, bgVideo: null, chipBox: null, chipsTrack: null,
    rowModels: {}, options: { id: opts.id || '', forYou: !!opts.forYou },
  }
  window.__luciferQuickGuideActive = true
  try { document.documentElement.classList.add('vs-qg-active') } catch (e) { /* ignore */ }
  qgBuildShell()
  qgReloadChannels(opts)
  qgRenderAll()
  try {
    qgState.tickTimer = setInterval(qgTick, 1500)
  } catch (e) { /* ignore */ }
}
function qgClose(opts) {
  var st = qgState
  if (!st) return
  opts = opts || {}
  qgState = null
  window.__luciferQuickGuideActive = false
  try { document.documentElement.classList.remove('vs-qg-active') } catch (e) { /* ignore */ }
  try { if (st.tickTimer) clearInterval(st.tickTimer) } catch (e) { /* ignore */ }
  qgStopPreviewFor(st)
  try { if (st.host) qgRemoveClass(st.host, 'vs-qg-open') } catch (e) { /* ignore */ }
  try { if (st.root && st.root.parentNode) st.root.parentNode.removeChild(st.root) } catch (e) { /* ignore */ }
  if (st.fromGuideScreen && !opts.navigating) {
    try {
      var app = window.__v && window.__v.App
      if (app) {
        if (app.__qgOrigGo) app.__qgOrigGo.call(app, 'home')
        else app.go('home')
      }
    } catch (e) { /* ignore */ }
  }
}
function qgEnsureRouter() {
  try {
    if (!window.__v || !window.__v.App) return false
    var app = window.__v.App
    if (app.__qgRouter) return true
    var orig = app.go
    app.__qgOrigGo = orig
    app.go = function (name, params) {
      if (name === 'guide') { qgOpen(params || {}); return }
      if (qgState && qgState.open) qgClose({ navigating: true })
      return orig.apply(this, arguments)
    }
    app.__qgRouter = true
    return true
  } catch (e) { return false }
}
function qgBoot() {
  if (!window.__v || !window.__v.App) return false
  qgEnsureRouter()
  qgBindGlobalKeys()
  try {
    if (window.__v.App.name === 'guide' && (!qgState || !qgState.open)) {
      var p = window.__v.App.params || {}
      qgOpen({ id: p.id || '' })
    }
  } catch (e) { /* ignore */ }
  return true
}
if (!qgBoot()) {
  qgBootStarted = true
  var qgBootTimer = setInterval(function () {
    if (qgBoot()) { try { clearInterval(qgBootTimer) } catch (e) { /* ignore */ } qgBootStarted = false }
  }, 30)
  setTimeout(function () {
    if (qgBootStarted) { try { clearInterval(qgBootTimer) } catch (e) { /* ignore */ } qgBootStarted = false }
  }, 30000)
}
try {
  if (window.__luciferEpg) {
    window.__luciferEpg.openQuickGuide = qgOpen
    window.__luciferEpg.closeQuickGuide = qgClose
  }
} catch (e) { /* ignore */ }
window.__luciferQuickGuide = {
  open: qgOpen,
  close: qgClose,
  isOpen: function () { return !!(qgState && qgState.open) },
  state: function () { return qgState },
  _test: {
    openMenu: qgOpenMenu,
    selectMenu: qgSelectMenu,
    move: qgMove,
    activate: qgActivate,
    handleAction: qgHandleAction,
    toggleFavourite: qgToggleFavourite,
    toggleForYou: qgToggleForYou,
    filtered: function () { return qgState ? qgState.filtered.slice() : [] },
    rowModel: qgRowModel,
  },
}

  /* LUCIFER_EPG_END */
  /* LUCIFER_HEALTH_BEGIN */
/* ------------------------------------------------------------------ *
 *  Smart Source Failover + Source Health Dashboard (TV / Desktop overlay)
 *  - Observes the app's own source resolver/feed fetches (window.fetch) to
 *    record latency, last success, errors and expired StreamBox IDs.
 *  - Health-aware channel failover: the patched TV player asks this section
 *    for the next source mirror when playback fails.
 *  - Settings -> Source health dashboard with latency, channel count, last
 *    success, expired-ID detection, Replace ID shortcut and Check sources.
 *  - Native Android TV player reports mirror results through
 *    window.__luciferSourceHealthReport.
 * ------------------------------------------------------------------ */
const HEALTH_KEY = 'lucifer.source.health.v1'
const healthFeedUrls = Object.create(null)
let healthUi = null
let healthRenderTimer = 0
let healthChecking = false
const failoverSessions = Object.create(null)

function healthLoadAll() {
  try {
    const o = JSON.parse(localStorage.getItem(HEALTH_KEY) || '{}')
    return o && typeof o === 'object' ? o : {}
  } catch { return {} }
}
function healthSaveAll(all) {
  try { localStorage.setItem(HEALTH_KEY, JSON.stringify(all)) } catch { /* ignore */ }
}
function healthGet(id) {
  if (!id) return null
  const all = healthLoadAll()
  return all[id] && typeof all[id] === 'object' ? all[id] : null
}
function healthPatch(id, patch) {
  if (!id) return null
  const all = healthLoadAll()
  const cur = all[id] && typeof all[id] === 'object' ? all[id] : {}
  const next = Object.assign({}, cur, patch)
  all[id] = next
  healthSaveAll(all)
  healthRenderSoon()
  return next
}
function healthLooksExpired(text) {
  const s = String(text == null ? '' : text).toLowerCase()
  return /expired|invalid|revoked|unauthor|forbidden|401|403|token|resolver key|rejected/.test(s)
}
function healthUpdate(id, patch) { return healthPatch(id, patch) }
function healthFailSource(id, err, latencyMs, forceExpired) {
  if (!id) return
  const msg = String(err == null ? '' : err).trim().slice(0, 140) || 'Unavailable'
  const patch = { error: msg, lastFailure: Date.now(), lastCheckedAt: Date.now() }
  if (typeof latencyMs === 'number' && latencyMs >= 0) patch.latencyMs = latencyMs
  if (forceExpired || healthLooksExpired(msg)) patch.expired = true
  healthPatch(id, patch)
}
function healthOkSource(id, latencyMs) {
  if (!id) return
  const now = Date.now()
  const patch = { error: '', expired: false, lastSuccess: now, lastCheckedAt: now, resolverOk: true }
  if (typeof latencyMs === 'number' && latencyMs >= 0) patch.latencyMs = latencyMs
  healthPatch(id, patch)
}

function healthSourceList() {
  try { return readSourceList() } catch { return [] }
}
function healthTokenOf(source) {
  const uri = String((source && source.uri) || '')
  const m = /([0-9a-fA-F]{32})\/?$/.exec(uri)
  return m ? m[1].toLowerCase() : ''
}
function healthSourceByToken(token) {
  if (!token) return ''
  const t = String(token).toLowerCase()
  const list = healthSourceList()
  for (let i = 0; i < list.length; i++) if (healthTokenOf(list[i]) === t) return list[i].id
  return ''
}
function healthSourceName(id) {
  const list = healthSourceList()
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name
  return id || 'Source'
}

function healthCountsFromCatalog() {
  const out = Object.create(null)
  const cat = window.__v && window.__v.Catalog
  if (!cat) return out
  const seen = new Set()
  const add = (arr) => {
    if (!Array.isArray(arr)) return
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i]
      if (!c || !c.id || seen.has(c.id)) continue
      seen.add(c.id)
      let ids = []
      if (Array.isArray(c.__srcIds) && c.__srcIds.length) ids = c.__srcIds
      else if (c.__srcMap && typeof c.__srcMap === 'object') ids = Object.keys(c.__srcMap)
      for (let j = 0; j < ids.length; j++) out[ids[j]] = (out[ids[j]] || 0) + 1
      if (!ids.length && c.sourceId) out[c.sourceId] = (out[c.sourceId] || 0) + 1
    }
  }
  try { if (typeof cat.freeChannels === 'function') add(cat.freeChannels()) } catch { /* ignore */ }
  try { if (typeof cat.playableChannels === 'function') add(cat.playableChannels()) } catch { /* ignore */ }
  try { if (Array.isArray(cat.all)) add(cat.all) } catch { /* ignore */ }
  return out
}
function healthCountFor(id) {
  const counts = healthCountsFromCatalog()
  if (typeof counts[id] === 'number' && counts[id] > 0) return counts[id]
  const rec = healthGet(id)
  return rec && typeof rec.count === 'number' ? rec.count : 0
}

function healthReconcileFromApp() {
  const list = healthSourceList()
  if (!list.length) return
  const counts = healthCountsFromCatalog()
  const v = window.__v
  const Bt = v && v.Free
  const now = Date.now()
  for (let i = 0; i < list.length; i++) {
    const s = list[i]
    const rec = healthGet(s.id) || {}
    const count = counts[s.id] || 0
    const avail = !!(Bt && ((Bt.sources && Bt.sources[s.id]) || (s.id === 'main-streambox' && Bt.box)))
    const patch = {}
    if (rec.count !== count) patch.count = count
    if (avail && rec.resolverOk && !rec.error && (!rec.lastSuccess || (rec.lastCheckedAt || 0) > (rec.lastSuccess || 0))) {
      patch.lastSuccess = rec.lastCheckedAt || now
    }
    if (avail && count > 0 && !rec.error && !rec.lastSuccess && !rec.resolverOk) {
      // Source came from cache without an observed fetch: still count it as seen.
      patch.lastSuccess = rec.lastCheckedAt || now
    }
    if (Object.keys(patch).length) healthPatch(s.id, patch)
  }
}

// Observe the app's own resolver and feed fetches (works on desktop proxy and TV fetch).
function healthInstallFetchObserver() {
  if (window.__luciferHealthFetch || typeof window.fetch !== 'function') return
  window.__luciferHealthFetch = true
  const baseFetch = window.fetch
  const decodeUrl = (u) => {
    let s = String(u || '')
    for (let i = 0; i < 2; i++) {
      try { const d = decodeURIComponent(s); if (d === s) break; s = d } catch { break }
    }
    return s
  }
  const tokenFromUrl = (url) => {
    if (!/resolve-link\.php/i.test(url)) return ''
    const m = /resolve-link\.php\?token=([0-9a-fA-F]{32})/i.exec(decodeUrl(url))
    return m ? m[1].toLowerCase() : ''
  }
  const feedTokenFor = (url) => {
    const raw = String(url || '')
    if (healthFeedUrls[raw]) return healthFeedUrls[raw]
    let dec = ''
    try { dec = decodeURIComponent(raw) } catch { dec = raw }
    if (healthFeedUrls[dec]) return healthFeedUrls[dec]
    const keys = Object.keys(healthFeedUrls)
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      if (dec.indexOf(k) >= 0 || raw.indexOf(k) >= 0) return healthFeedUrls[k]
      try {
        const u = new URL(k)
        if (dec.indexOf(u.hostname) >= 0 && dec.indexOf(u.pathname) >= 0) return healthFeedUrls[k]
      } catch { /* ignore */ }
    }
    return ''
  }
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || ''
    const tok = tokenFromUrl(url)
    const feedTok = tok ? '' : feedTokenFor(url)
    if (!tok && !feedTok) return baseFetch.apply(this, arguments)
    const t0 = Date.now()
    let p
    try { p = baseFetch.apply(this, arguments) } catch (e) {
      const sid = healthSourceByToken(tok || feedTok)
      if (sid) healthFailSource(sid, e && e.message || 'fetch failed', 0, false)
      throw e
    }
    return Promise.resolve(p).then((res) => {
      const ms = Math.max(0, Date.now() - t0)
      if (tok) {
        const sid = healthSourceByToken(tok) || ('tok:' + tok)
        if (res && (res.status === 401 || res.status === 403)) {
          healthFailSource(sid, 'StreamBox ID expired (HTTP ' + res.status + ')', ms, true)
          return res
        }
        if (!res || !res.ok) {
          healthFailSource(sid, 'Resolver HTTP ' + (res ? res.status : 'error'), ms, false)
          return res
        }
        // Read the small resolver reply before returning to the app so the feed
        // URL -> source mapping is ready when the app immediately fetches the feed.
        return res.clone().text().then((txt) => {
          let j = null
          try { j = JSON.parse(txt) } catch { /* ignore */ }
          if (!j || j.ok === false || !j.url) {
            const why = j && (j.message || j.error || j.reason) || 'Resolver rejected'
            healthFailSource(sid, why, ms, healthLooksExpired(why) || !j || j.ok === false)
          } else {
            healthPatch(sid, { latencyMs: ms, resolverOk: true, lastCheckedAt: Date.now(), error: '', expired: false })
            healthFeedUrls[String(j.url)] = tok
          }
          return res
        }).catch(() => res)
      }
      const sid = healthSourceByToken(feedTok) || ('tok:' + feedTok)
      if (res && (res.status === 401 || res.status === 403)) healthFailSource(sid, 'Feed rejected (HTTP ' + res.status + ')', ms, true)
      else if (res && res.ok) healthOkSource(sid, ms)
      else if (res) healthFailSource(sid, 'Feed HTTP ' + res.status, ms, false)
      return res
    }, (err) => {
      const ms = Math.max(0, Date.now() - t0)
      const sid = healthSourceByToken(tok || feedTok)
      if (sid) healthFailSource(sid, 'Network error: ' + (err && err.message || err), ms, false)
      throw err
    })
  }
}
healthInstallFetchObserver()

// Native Android TV player / external overlays report mirror results here.
window.__luciferSourceHealthReport = function (sourceId, ok, error) {
  const sid = String(sourceId || '')
  if (!sid) return
  if (ok) healthOkSource(sid, -1)
  else healthFailSource(sid, error || 'Playback failed', -1, healthLooksExpired(error))
}

// Smart failover for the web player (build-tv-web calls these from player onError/onFirstFrame).
window.__luciferFailoverTake = function (view, err) {
  if (!view || !view.id || !view.__srcMap) return null
  const cur = String(view.__srcCurrent || '')
  if (cur) healthFailSource(cur, String(err == null ? '' : err).slice(0, 140) || 'Playback failed', -1, healthLooksExpired(err))
  let sess = failoverSessions[view.id]
  if (!sess || Date.now() - (sess.at || 0) > 45000) sess = failoverSessions[view.id] = { tried: Object.create(null), at: 0 }
  sess.at = Date.now()
  if (cur) sess.tried[cur] = 1
  const map = view.__srcMap
  let pool = []
  const addId = (id) => {
    if (!id || !map[id] || !map[id].url || sess.tried[id] || pool.indexOf(id) >= 0) return
    pool.push(id)
  }
  if (Array.isArray(view.__srcIds)) view.__srcIds.forEach(addId)
  Object.keys(map).forEach(addId)
  if (!pool.length) return null
  pool.sort((a, b) => {
    const ha = healthGet(a) || {}, hb = healthGet(b) || {}
    const ba = ha.expired ? 2 : (ha.error ? 1 : 0)
    const bb = hb.expired ? 2 : (hb.error ? 1 : 0)
    if (ba !== bb) return ba - bb
    const la = Number(ha.latencyMs) >= 0 ? Number(ha.latencyMs) : 9999
    const lb = Number(hb.latencyMs) >= 0 ? Number(hb.latencyMs) : 9999
    return la - lb
  })
  const next = pool[0]
  sess.tried[next] = 1
  const m = map[next]
  const o = Object.assign({}, view)
  o.url = m.url
  o.ua = m.ua || ''
  o.ref = m.ref || ''
  o.headers = m.headers || {}
  o.clearKeys = m.clearKeys || {}
  o.licenseUrl = m.licenseUrl || ''
  o.__srcCurrent = next
  o.__srcName = healthSourceName(next)
  try { toast('Source failed - trying ' + o.__srcName) } catch { /* ignore */ }
  return o
}
window.__luciferFailoverOk = function (view) {
  if (!view || !view.__srcCurrent) return
  healthOkSource(view.__srcCurrent, -1)
  try { delete failoverSessions[view.id] } catch { /* ignore */ }
}

// Helper used by the StreamBox source manager rows to show a Replace ID shortcut badge/text.
function healthSourceBad(id) {
  const rec = healthGet(id)
  return !!(rec && (rec.expired || rec.error))
}
function healthStatusText(id) {
  const rec = healthGet(id)
  if (!rec) return ''
  const parts = []
  if (rec.expired) parts.push('ID expired')
  else if (rec.error) parts.push('offline')
  else if (Number(rec.latencyMs) > 1500) parts.push('slow')
  else if (rec.lastSuccess) parts.push('healthy')
  if (Number(rec.latencyMs) >= 0) parts.push(Math.round(Number(rec.latencyMs)) + ' ms')
  const count = healthCountFor(id)
  if (count) parts.push(count + ' ch')
  return parts.join(' \u00b7 ')
}

function healthFmtWhen(ms) {
  if (!ms) return 'never'
  const d = Math.max(0, Date.now() - ms)
  if (d < 60000) return 'just now'
  if (d < 3600000) return Math.floor(d / 60000) + 'm ago'
  if (d < 86400000) return Math.floor(d / 3600000) + 'h ago'
  return new Date(ms).toLocaleDateString()
}
function healthBadge(rec) {
  if (!rec) return { text: 'UNKNOWN', cls: 'warn' }
  if (rec.expired) return { text: 'EXPIRED ID', cls: 'bad' }
  if (rec.error) return { text: 'OFFLINE', cls: 'bad' }
  if (!rec.lastSuccess) return { text: 'NOT CHECKED', cls: 'warn' }
  if (Number(rec.latencyMs) > 1500) return { text: 'SLOW', cls: 'warn' }
  return { text: 'HEALTHY', cls: '' }
}
function healthSummaryLabel() {
  const list = healthSourceList()
  if (!list.length) return 'No sources'
  let healthy = 0, expired = 0, bad = 0, slow = 0
  list.forEach((s) => {
    const rec = healthGet(s.id) || {}
    if (rec.expired) expired++
    else if (rec.error) bad++
    else if (rec.lastSuccess) { healthy++; if (Number(rec.latencyMs) > 1500) slow++ }
  })
  const checked = healthy + bad + expired
  if (!checked) return 'Check now'
  if (expired) return expired + ' expired \u00b7 ' + healthy + '/' + list.length + ' healthy'
  if (bad) return bad + ' offline \u00b7 ' + healthy + '/' + list.length + ' healthy'
  if (slow) return healthy + '/' + list.length + ' healthy \u00b7 ' + slow + ' slow'
  return healthy + '/' + list.length + ' healthy'
}

function healthEnsureStyle() {
  if (document.getElementById('vs-health-style')) return
  const st = document.createElement('style')
  st.id = 'vs-health-style'
  st.textContent = [
    '.vs-health-bg{z-index:45}',
    '.vs-health-dlg{width:1240px!important;max-width:calc(100vw - 120px);max-height:900px;overflow:hidden;display:flex;flex-direction:column;padding:34px 42px 28px!important;box-sizing:border-box}',
    '.vs-health-dlg h3{margin:0 0 6px!important;font-size:32px!important}',
    '.vs-health-lead{font-size:17px;line-height:1.35;color:var(--muted);margin:0 0 14px!important}',
    '.vs-health-list{overflow-y:auto;flex:1;min-height:120px;padding-right:4px}',
    '.vs-health-row{background:var(--surface2);border:1px solid var(--hair);border-radius:16px;padding:14px 18px;margin-bottom:10px}',
    '.vs-health-row .top{display:flex;align-items:center;justify-content:space-between;gap:14px}',
    '.vs-health-name{font-size:20px;font-weight:700;color:var(--text)}',
    '.vs-health-badge{font-size:11px;font-weight:700;letter-spacing:.09em;padding:5px 11px;border-radius:20px;background:rgba(56,232,255,.14);color:var(--accent2);white-space:nowrap}',
    '.vs-health-badge.bad{background:rgba(225,29,72,.22);color:var(--live)}',
    '.vs-health-badge.warn{background:rgba(245,184,61,.2);color:var(--star)}',
    '.vs-health-stats{font-size:14px;color:var(--text2);margin-top:6px;line-height:1.4}',
    '.vs-health-err{font-size:13px;color:var(--live);margin-top:5px;line-height:1.35}',
    '.vs-health-row .acts{display:flex;gap:10px;margin-top:10px;align-items:center}',
    '.vs-health-row .btn{height:40px;line-height:40px;min-width:0;padding:0 16px;font-size:14px;border-radius:12px}',
    '.vs-health-row .hint{font-size:12px;color:var(--muted);flex:1}',
    '.vs-health-actions{display:flex;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}',
    '.vs-health-actions .btn{margin-left:12px!important;margin-top:6px}',
    '.vs-health-empty{padding:22px 6px;color:var(--muted);font-size:17px}',
  ].join('\n')
  document.head.appendChild(st)
}

function healthRenderSoon() {
  if (!healthUi || healthRenderTimer) return
  healthRenderTimer = setTimeout(() => {
    healthRenderTimer = 0
    if (healthUi) healthRender()
  }, 120)
}

function healthCloseDashboard(restoreFocus) {
  const ui = healthUi
  if (!ui) return
  healthUi = null
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch { /* ignore */ }
  try {
    const api = window.__vistaarSourceApi
    const screen = $('.screen') || document.getElementById('app')
    if (api && api.scope) api.scope(screen || document)
    if (restoreFocus !== false && ui.prevFocus && document.contains(ui.prevFocus) && window.__v && typeof window.__v.focus === 'function') {
      window.__v.focus(ui.prevFocus)
    }
  } catch { /* ignore */ }
}
function healthReplaceSource(id) {
  healthCloseDashboard(false)
  const src = healthSourceList().find((s) => s.id === id)
  if (!src) { toast('Source not found'); return }
  try {
    openSourceManager()
    if (srcEditUi) closeSourceEdit(false)
    openSourceEditor(healthSourceList().find((s) => s.id === id) || src, 'edit')
  } catch (e) { toast('Could not open the source editor') }
}
function healthRender() {
  const ui = healthUi
  if (!ui) return
  const list = healthSourceList()
  const body = ui.list
  body.innerHTML = ''
  if (!list.length) {
    const e = document.createElement('div'); e.className = 'vs-health-empty'
    e.textContent = 'No StreamBox sources are configured. Add a StreamBox link or 32-character token in StreamBox sources.'
    body.appendChild(e)
    return
  }
  list.forEach((s) => {
    const rec = healthGet(s.id) || {}
    const badge = healthBadge(rec)
    const row = document.createElement('div'); row.className = 'vs-health-row'
    const top = document.createElement('div'); top.className = 'top'
    const name = document.createElement('div'); name.className = 'vs-health-name'; name.textContent = s.name
    const bd = document.createElement('div'); bd.className = 'vs-health-badge' + (badge.cls ? ' ' + badge.cls : ''); bd.textContent = badge.text
    top.appendChild(name); top.appendChild(bd); row.appendChild(top)
    const count = healthCountFor(s.id)
    const latency = Number(rec.latencyMs) >= 0 ? Math.round(Number(rec.latencyMs)) + ' ms' : 'not checked'
    const stats = document.createElement('div'); stats.className = 'vs-health-stats'
    stats.textContent = 'Latency: ' + latency + '  \u00b7  Channels: ' + count
      + '  \u00b7  Last success: ' + healthFmtWhen(rec.lastSuccess)
      + (rec.lastFailure ? '  \u00b7  Last failure: ' + healthFmtWhen(rec.lastFailure) : '')
    row.appendChild(stats)
    if (rec.error || rec.expired) {
      const err = document.createElement('div'); err.className = 'vs-health-err'
      err.textContent = (rec.expired ? 'Expired / rejected StreamBox ID: ' : 'Last error: ') + (rec.error || 'Replace this StreamBox ID')
      row.appendChild(err)
    }
    const acts = document.createElement('div'); acts.className = 'acts'
    const hint = document.createElement('div'); hint.className = 'hint'
    hint.textContent = rec.expired || rec.error ? 'Shortcut: replace the StreamBox ID without changing the source name.' : 'Edit renames or replaces the StreamBox ID.'
    acts.appendChild(hint)
    const replace = document.createElement('div'); replace.className = 'btn small'
    replace.setAttribute('data-f', ''); replace.setAttribute('role', 'button'); replace.setAttribute('tabindex', '-1')
    replace.textContent = rec.expired || rec.error ? 'Replace StreamBox ID' : 'Replace ID'
    replace.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); healthReplaceSource(s.id) })
    acts.appendChild(replace)
    row.appendChild(acts)
    body.appendChild(row)
  })
  if (ui.summary) ui.summary.textContent = 'Current status: ' + healthSummaryLabel() + (healthChecking ? ' \u00b7 checking sources\u2026' : '')
}
function healthCheckAll() {
  if (healthChecking) return
  healthChecking = true
  healthRenderSoon()
  const done = () => {
    healthChecking = false
    try { healthReconcileFromApp() } catch { /* ignore */ }
    if (healthUi) healthRender()
    try { toast('Source health updated') } catch { /* ignore */ }
  }
  try {
    if (typeof refreshManagedSources === 'function') Promise.resolve(refreshManagedSources()).then(() => setTimeout(done, 650)).catch(done)
    else setTimeout(done, 600)
  } catch { setTimeout(done, 600) }
}
function openHealthDashboard() {
  if (healthUi) { healthRender(); return }
  healthEnsureStyle()
  const screen = $('.screen') || document.getElementById('app') || document.body
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-health-bg'
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-health-dlg'
  const h = document.createElement('h3'); h.textContent = 'Source health'
  const lead = document.createElement('div'); lead.className = 'vs-health-lead'
  lead.textContent = 'Latency, channel count, last success and expired StreamBox ID detection. Smart Source Failover tries the next source automatically when playback fails.'
  const summary = document.createElement('div'); summary.className = 'vs-health-lead'
  const list = document.createElement('div'); list.className = 'vs-health-list'
  const actions = document.createElement('div'); actions.className = 'vs-health-actions'
  const mk = (label, cls, fn) => {
    const b = document.createElement('div'); b.className = 'btn' + (cls ? ' ' + cls : '')
    b.setAttribute('data-f', ''); b.setAttribute('role', 'button'); b.setAttribute('tabindex', '-1')
    b.textContent = label
    b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(ev) })
    actions.appendChild(b); return b
  }
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch { prevFocus = null }
  const closeBtn = mk('Close', '', () => healthCloseDashboard(true))
  mk('Check sources', 'ghost', () => healthCheckAll())
  dlg.appendChild(h); dlg.appendChild(lead); dlg.appendChild(summary); dlg.appendChild(list); dlg.appendChild(actions)
  bg.appendChild(dlg); screen.appendChild(bg)
  healthUi = { bg, dlg, list, summary, prevFocus }
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
  try { window.__v.focus(closeBtn) } catch { /* ignore */ }
  bg.addEventListener('click', (ev) => { if (ev.target === bg) healthCloseDashboard(true) })
  healthReconcileFromApp()
  healthRender()
  if (!healthSourceList().some((s) => healthGet(s.id))) healthCheckAll()
}

function ensureHealthRow() {
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  if ($('.screen.vs-health-bg')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vs-epg-row]') || rowsHost.querySelector('[data-vs-remote-row]') || rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-health-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-health-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus')
    row.removeAttribute('data-vs-epg-row')
    row.removeAttribute('data-vs-remote-row')
    row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'Source health'
    if (desc) desc.textContent = 'Latency, channel counts, last success and expired ID detection'
    value.textContent = healthSummaryLabel()
    row.addEventListener('click', () => openHealthDashboard())
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    const txt = healthSummaryLabel()
    if (value.textContent !== txt) value.textContent = txt
  }
}

document.addEventListener('keydown', (ev) => {
  const k = ev.keyCode
  if (!healthUi || srcUi || srcEditUi) return
  if (k === 461 || k === 27 || k === 10009 || k === 8) {
    try { ev.preventDefault(); ev.stopImmediatePropagation() } catch { /* ignore */ }
    healthCloseDashboard(true)
  }
}, true)

setInterval(() => {
  try { healthReconcileFromApp() } catch { /* ignore */ }
  try { ensureHealthRow() } catch { /* ignore */ }
}, 1800)
setTimeout(() => { try { healthReconcileFromApp() } catch { /* ignore */ } }, 5000)

window.__luciferSourceHealth = {
  get: healthGet,
  all: healthLoadAll,
  summary: healthSummaryLabel,
  open: openHealthDashboard,
  close: healthCloseDashboard,
  check: healthCheckAll,
  report: window.__luciferSourceHealthReport,
  failoverTake: window.__luciferFailoverTake,
  _test: { looksExpired: healthLooksExpired, badge: healthBadge, counts: healthCountsFromCatalog },
}

  /* LUCIFER_HEALTH_END */
  /* LUCIFER_PLAYBACK_BEGIN */
/* ------------------------------------------------------------------ *
 *  Playback Polish (Windows desktop / LG webOS / Samsung Tizen / Android TV web)
 *  - Quality selector: Auto / 1080p / 720p / 480p
 *  - Audio track & language selector
 *  - Subtitles (Off / Auto / tracks) for HLS, DASH and native video
 *  - Aspect ratio: Fit / Fill / Zoom / 16:9 / 4:3
 *  - Auto-reconnect on network drop + configurable buffer size
 *  - Sleep timer
 *  - VOD resume / Continue watching row on Home
 * ------------------------------------------------------------------ */
const PB_PREFS_KEY = 'vistaar.desktop.playback.v1'
const PB_RESUME_KEY = 'vistaar.desktop.playback.resume.v1'
const PB_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
const PB_SUB_STYLE_DEFAULT = {
  font: 'Default', size: 28, bold: false,
  color: '#ffffff', textOpacity: 100,
  bgColor: '#000000', bgOpacity: 65,
  outline: true, outlineColor: '#000000', outlineOpacity: 100,
  shadow: false, bottomOffset: 36, delayMs: 0,
}
function pbNormSubStyle(raw) {
  const out = Object.assign({}, PB_SUB_STYLE_DEFAULT)
  if (!raw || typeof raw !== 'object') return out
  if (typeof raw.font === 'string' && /^(Default|Sans Serif|Serif|Monospace|Rounded)$/.test(raw.font)) out.font = raw.font
  const size = Math.round(Number(raw.size)); if (Number.isFinite(size)) out.size = Math.max(14, Math.min(96, size))
  if (typeof raw.bold === 'boolean') out.bold = raw.bold
  if (/^#[0-9a-fA-F]{6}$/.test(String(raw.color || ''))) out.color = String(raw.color).toLowerCase()
  if (/^#[0-9a-fA-F]{6}$/.test(String(raw.bgColor || ''))) out.bgColor = String(raw.bgColor).toLowerCase()
  if (/^#[0-9a-fA-F]{6}$/.test(String(raw.outlineColor || ''))) out.outlineColor = String(raw.outlineColor).toLowerCase()
  const pct = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : d }
  out.textOpacity = pct(raw.textOpacity, out.textOpacity)
  out.bgOpacity = pct(raw.bgOpacity, out.bgOpacity)
  out.outlineOpacity = pct(raw.outlineOpacity, out.outlineOpacity)
  out.bottomOffset = pct(raw.bottomOffset, out.bottomOffset)
  if (typeof raw.outline === 'boolean') out.outline = raw.outline
  if (typeof raw.shadow === 'boolean') out.shadow = raw.shadow
  const delay = Math.round(Number(raw.delayMs) / 10) * 10
  if (Number.isFinite(delay)) out.delayMs = Math.max(-10000, Math.min(10000, delay))
  return out
}
const PB_DEFAULT_PREFS = { quality: 'auto', aspect: 'fit', bufferSec: 30, autoReconnect: true, audio: {}, subs: {}, sleepAt: 0, speed: 1, subStyle: PB_SUB_STYLE_DEFAULT }
const PB_ASPECTS = { fit: 'Fit', stretch: 'Stretch', zoom: 'Zoom', wide: 'Wide' }
const PB_ASPECT_ALIASES = { fill: 'zoom', '16:9': 'wide', '4:3': 'fit', contain: 'fit', cover: 'zoom' }
const PB_QUALITIES = { auto: 'Auto', '1080': '1080p', '720': '720p', '480': '480p' }

function pbReadPrefs() {
  const out = Object.assign({}, PB_DEFAULT_PREFS, { audio: {}, subs: {} })
  try {
    const raw = JSON.parse(localStorage.getItem(PB_PREFS_KEY) || '{}')
    if (raw && typeof raw === 'object') {
      if (PB_QUALITIES[String(raw.quality)]) out.quality = String(raw.quality)
      const rawAspect = String(raw.aspect || '')
      if (PB_ASPECTS[rawAspect]) out.aspect = rawAspect
      else if (PB_ASPECT_ALIASES[rawAspect]) out.aspect = PB_ASPECT_ALIASES[rawAspect]
      const b = Number(raw.bufferSec)
      if (b === 15 || b === 30 || b === 45 || b === 60) out.bufferSec = b
      if (typeof raw.autoReconnect === 'boolean') out.autoReconnect = raw.autoReconnect
      const spd = Number(raw.speed)
      if (PB_SPEEDS.indexOf(spd) >= 0) out.speed = spd
      out.subStyle = pbNormSubStyle(raw.subStyle)
      if (raw.audio && typeof raw.audio === 'object') {
        Object.keys(raw.audio).forEach((k) => { if (typeof raw.audio[k] === 'string' && raw.audio[k]) out.audio[k] = raw.audio[k] })
      }
      if (raw.subs && typeof raw.subs === 'object') {
        Object.keys(raw.subs).forEach((k) => { if (typeof raw.subs[k] === 'string' && raw.subs[k]) out.subs[k] = raw.subs[k] })
      }
      const s = Number(raw.sleepAt)
      if (Number.isFinite(s) && s > 0 && s < Date.now() + 7 * 24 * 3600 * 1000) out.sleepAt = s
    }
  } catch { /* private profile */ }
  return out
}
let pbPrefs = pbReadPrefs()

function pbSavePrefs() {
  try { localStorage.setItem(PB_PREFS_KEY, JSON.stringify(pbPrefs)) } catch { /* ignore */ }
}

// HLS.js and Shaka read these while loading live config (compiled player patches use them).
window.__luciferHlsBufferSec = function () { return Math.max(8, Number(pbPrefs.bufferSec) || 30) }
window.__luciferDashBufferSec = function () { return Math.max(8, Number(pbPrefs.bufferSec) || 30) }

function pbReadResume() {
  try {
    const raw = JSON.parse(localStorage.getItem(PB_RESUME_KEY) || '{}')
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
  } catch { /* ignore */ }
  return {}
}
let pbResume = pbReadResume()

function pbResumeSave() {
  try {
    const keys = Object.keys(pbResume)
    if (keys.length > 30) {
      keys.sort((a, b) => (Number(pbResume[b] && pbResume[b].at) || 0) - (Number(pbResume[a] && pbResume[a].at) || 0))
      keys.slice(30).forEach((k) => { delete pbResume[k] })
    }
    localStorage.setItem(PB_RESUME_KEY, JSON.stringify(pbResume))
  } catch { /* ignore */ }
}
function pbResumeGet(id) {
  const e = id ? pbResume[id] : null
  if (!e) return null
  const pos = Number(e.pos) || 0, dur = Number(e.dur) || 0
  if (pos < 5 || dur < 180 || pos >= dur) return null
  return e
}
function pbResumePut(entry) {
  if (!entry || !entry.id) return
  const pos = Number(entry.pos) || 0, dur = Number(entry.dur) || 0
  if (pos < 10 || dur < 180) return
  if (pos >= dur - 25 || pos >= dur * 0.985) { pbResumeRemove(entry.id); return }
  pbResume[entry.id] = { id: String(entry.id), name: String(entry.name || 'Video'), logo: String(entry.logo || ''), pos: Math.round(pos), dur: Math.round(dur), at: Date.now() }
  pbResumeSave()
}
function pbResumeRemove(id) {
  if (id && pbResume[id]) { delete pbResume[id]; pbResumeSave() }
}
function pbResumeList() {
  return Object.keys(pbResume).map((k) => pbResume[k])
    .filter((e) => e && (Number(e.pos) || 0) >= 5 && (Number(e.dur) || 0) >= 180 && (Number(e.pos) || 0) < (Number(e.dur) || 0))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
}

function pbFmt(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return h > 0 ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    : m + ':' + String(s).padStart(2, '0')
}

function pbLangName(code) {
  if (!code) return ''
  const base = String(code).trim().toLowerCase().split(/[-_]/)[0]
  const map = { hi: 'Hindi', hin: 'Hindi', en: 'English', eng: 'English', ta: 'Tamil', tam: 'Tamil', te: 'Telugu', tel: 'Telugu', ml: 'Malayalam', mal: 'Malayalam', kn: 'Kannada', kan: 'Kannada', mr: 'Marathi', mar: 'Marathi', bn: 'Bengali', ben: 'Bengali', gu: 'Gujarati', guj: 'Gujarati', pa: 'Punjabi', pan: 'Punjabi', pun: 'Punjabi', ur: 'Urdu', urd: 'Urdu', or: 'Odia', ori: 'Odia', as: 'Assamese', asm: 'Assamese', ne: 'Nepali', nep: 'Nepali', fr: 'French', fra: 'French', fre: 'French', bho: 'Bhojpuri', it: 'Italian', ita: 'Italian', es: 'Spanish', spa: 'Spanish', de: 'German', deu: 'German', ger: 'German', ru: 'Russian', rus: 'Russian', ja: 'Japanese', jpn: 'Japanese', ko: 'Korean', kor: 'Korean', zh: 'Chinese', zho: 'Chinese', chi: 'Chinese', ar: 'Arabic', ara: 'Arabic', pt: 'Portuguese', por: 'Portuguese', nl: 'Dutch', nld: 'Dutch', dut: 'Dutch', tr: 'Turkish', tur: 'Turkish', id: 'Indonesian', ind: 'Indonesian', ms: 'Malay', msa: 'Malay', may: 'Malay', fa: 'Persian', fas: 'Persian', per: 'Persian', pl: 'Polish', pol: 'Polish', sv: 'Swedish', swe: 'Swedish', da: 'Danish', dan: 'Danish', no: 'Norwegian', nor: 'Norwegian', fi: 'Finnish', fin: 'Finnish', cs: 'Czech', ces: 'Czech', cze: 'Czech', el: 'Greek', ell: 'Greek', gre: 'Greek', hu: 'Hungarian', hun: 'Hungarian', ro: 'Romanian', ron: 'Romanian', rum: 'Romanian', uk: 'Ukrainian', ukr: 'Ukrainian', he: 'Hebrew', heb: 'Hebrew', th: 'Thai', tha: 'Thai', vi: 'Vietnamese', vie: 'Vietnamese', und: '' }
  return map[base] || (base.length <= 3 ? base.toUpperCase() : String(code))
}
function pbLangCode(name) {
  const l = String(name || '').trim().toLowerCase()
  const map = { hindi: 'hi', english: 'en', tamil: 'ta', telugu: 'te', malayalam: 'ml', kannada: 'kn', marathi: 'mr', bengali: 'bn', gujarati: 'gu', punjabi: 'pa', urdu: 'ur', odia: 'or', oriya: 'or', assamese: 'as', nepali: 'ne', french: 'fr', bhojpuri: 'bho', italian: 'it', spanish: 'es', german: 'de', russian: 'ru', japanese: 'ja', korean: 'ko', chinese: 'zh', arabic: 'ar', portuguese: 'pt', dutch: 'nl', turkish: 'tr', indonesian: 'id', malay: 'ms', persian: 'fa', polish: 'pl', swedish: 'sv', danish: 'da', norwegian: 'no', finnish: 'fi', czech: 'cs', greek: 'el', hungarian: 'hu', romanian: 'ro', ukrainian: 'uk', hebrew: 'he', thai: 'th', vietnamese: 'vi' }
  return map[l] || (l.length === 2 || l.length === 3 ? l : '')
}

function pbEnsureStyle() {
  if (document.getElementById('vs-playback-style')) return
  const st = document.createElement('style')
  st.id = 'vs-playback-style'
  st.textContent = [
    '.screen.player .hud .ctl .vs-pb-hudbtn{padding:0 14px;font-size:15px;white-space:nowrap}',
    '.screen.player .hud .ctl .vs-pb-hudbtn .vs-pb-lbl{display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom;margin-left:7px}',
    '.screen.player .hud .ctl .vs-pb-hudbtn svg{vertical-align:middle}',
    '.vs-pb-banner{position:absolute;left:50%;top:66px;transform:translateX(-50%);z-index:55;background:rgba(12,16,22,.92);border:1px solid rgba(255,255,255,.16);color:#fff;border-radius:18px;padding:12px 24px;font-size:18px;font-weight:600;letter-spacing:.01em;pointer-events:none;white-space:nowrap;box-shadow:0 10px 30px rgba(0,0,0,.35)}',
    '.vs-pb-banner.hide{display:none}',
    '.screen.player video::cue{background:rgba(0,0,0,.72);color:#fff;font-size:1em;font-family:inherit}',
    '.vs-pb-resume-row .strip{min-height:210px}',
    '.vs-pb-resume-row .card{min-width:320px;width:320px}',
    '.vs-pb-resume-row .card .foot{padding:14px 16px}',
    '.vs-pb-resume-row .card .a3{font-size:14px;color:var(--text2);margin-top:6px}',
    '.vs-pb-resume-row .vs-pb-resume-badge{background:rgba(56,232,255,.92);color:#071018;font-weight:800;letter-spacing:.06em}',
    '.vs-pb-resume-row .vs-pb-progress{position:absolute;left:0;right:0;bottom:0;height:5px;background:rgba(255,255,255,.16)}',
    '.vs-pb-resume-row .vs-pb-progress i{display:block;height:100%;background:linear-gradient(90deg,#38e8ff,#f5b83d)}',
    '.screen.player .hud .ctl .vs-pb-hudbtn.vs-pb-hidden{display:none!important}',
  ].join('\n')
  document.head.appendChild(st)
}

function pbBridge() { return window.__luciferPlayerBridge || null }
function pbPlayerVideo() { const b = pbBridge(); return (b && b.video) || null }
function pbPlayerTech() { const b = pbBridge(); return (b && b.tech) || null }
function pbPlayerChannel() { const b = pbBridge(); return b && typeof b.current === 'function' ? b.current() : null }

const pbTechIds = typeof WeakMap === 'function' ? new WeakMap() : null
let pbTechSeq = 0
function pbTechId(tech) {
  if (!tech) return ''
  if (pbTechIds) {
    let id = pbTechIds.get(tech)
    if (!id) { id = ++pbTechSeq; pbTechIds.set(tech, id) }
    return id
  }
  if (!tech.__vsPbId) tech.__vsPbId = ++pbTechSeq
  return tech.__vsPbId
}
function pbTechKey(ch, tech) { return (ch && ch.id ? ch.id : '?') + '|' + pbTechId(tech) }

let pbApply = { key: '', at: 0, qualityDone: false, audioDone: false, subDone: false }
let pbAddons = { key: '', at: 0, aspectDone: false, buffersDone: false }

function pbAudioKey(lang, label) { return String(lang || '').trim().toLowerCase() + '|' + String(label || '').trim() }
function pbAudioLabel(lang, label, fallback) {
  const nice = pbLangName(lang)
  const lab = String(label || '').trim()
  const base = lab || nice || fallback || 'Audio'
  if (nice && base.toLowerCase().indexOf(nice.toLowerCase()) < 0) return base + ' - ' + nice
  return base
}

function pbAudioList(tech) {
  if (!tech) return []
  try {
    if (tech.hls) {
      return (tech.audios() || []).map((a) => ({ index: a.index, key: (String(a.key || pbAudioKey('', a.name))) + '#' + a.index, name: a.name || 'Audio', lang: a.key || '', selected: !!a.selected, raw: a }))
    }
    if (tech.shaka) {
      const arr = tech.shaka.getAudioTracks() || []
      return arr.map((t, i) => ({
        index: i,
        key: pbAudioKey(t.language, t.label || t.name || '') + '#' + i,
        name: pbAudioLabel(t.language, t.label || t.name, 'Audio ' + (i + 1)),
        lang: t.language || '',
        selected: !!t.active,
        raw: t,
      }))
    }
    const v = tech.video || pbPlayerVideo()
    if (v && v.audioTracks && v.audioTracks.length) {
      return Array.from(v.audioTracks).map((t, i) => ({ index: i, key: pbAudioKey(t.language, t.label || '') + '#' + i, name: pbAudioLabel(t.language, t.label, 'Audio ' + (i + 1)), lang: t.language || '', selected: !!t.enabled, raw: t }))
    }
  } catch { /* ignore */ }
  return []
}
function pbSelectAudio(tech, pick) {
  if (!tech || !pick) return
  try {
    if (tech.hls) { tech.setAudio(pick.index); return }
    if (tech.shaka) { tech.shaka.selectAudioTrack(pick.raw); return }
    const v = tech.video || pbPlayerVideo()
    if (v && v.audioTracks) Array.from(v.audioTracks).forEach((t, i) => { t.enabled = i === pick.index })
  } catch { /* ignore */ }
}

function pbTextList(tech) {
  if (!tech) return []
  try {
    if (tech.hls) {
      const arr = tech.hls.subtitleTracks || []
      return arr.map((t, i) => ({
        index: i,
        key: pbAudioKey(t.lang, t.name) + '#' + i,
        name: pbAudioLabel(t.lang, t.name, 'Subtitles ' + (i + 1)),
        lang: t.lang || '',
        selected: tech.hls.subtitleTrack === i,
        raw: t,
      }))
    }
    if (tech.shaka) {
      const arr = tech.shaka.getTextTracks() || []
      return arr.filter((t) => t && t.kind !== 'metadata' && t.kind !== 'chapters' && t.kind !== 'descriptions' && t.kind !== 'thumbnail').map((t, i) => ({
        index: i,
        key: pbAudioKey(t.language, t.label || '') + '#' + i,
        name: pbAudioLabel(t.language, t.label, 'Subtitles ' + (i + 1)),
        lang: t.language || '',
        selected: !!t.active,
        raw: t,
      }))
    }
    const v = tech.video || pbPlayerVideo()
    if (v && v.textTracks) {
      const out = []
      for (let i = 0; i < v.textTracks.length; i++) {
        const t = v.textTracks[i]
        if (!t || (t.kind !== 'subtitles' && t.kind !== 'captions')) continue
        out.push({ index: out.length, nativeIndex: i, key: pbAudioKey(t.language, t.label || '') + '#' + out.length, name: pbAudioLabel(t.language, t.label, 'Subtitles ' + (out.length + 1)), lang: t.language || '', selected: t.mode === 'showing', raw: t })
      }
      return out
    }
  } catch { /* ignore */ }
  return []
}
function pbSubOff(tech) {
  if (!tech) return
  try {
    if (tech.hls) { if (tech.hls) { tech.hls.subtitleDisplay = true; tech.hls.subtitleTrack = -1 } return }
    if (tech.shaka) { tech.shaka.setTextTrackVisibility(false); return }
    const v = tech.video || pbPlayerVideo()
    if (v && v.textTracks) for (let i = 0; i < v.textTracks.length; i++) { const t = v.textTracks[i]; if (t && (t.kind === 'subtitles' || t.kind === 'captions')) t.mode = 'disabled' }
  } catch { /* ignore */ }
}
function pbSubSelect(tech, pick) {
  if (!tech || !pick) return
  try {
    if (tech.hls) {
      if (tech.hls) { tech.hls.subtitleDisplay = true; tech.hls.subtitleTrack = pick.index }
      return
    }
    if (tech.shaka) {
      tech.shaka.selectTextTrack(pick.raw)
      tech.shaka.setTextTrackVisibility(true)
      return
    }
    const v = tech.video || pbPlayerVideo()
    if (v && v.textTracks) {
      for (let i = 0; i < v.textTracks.length; i++) {
        const t = v.textTracks[i]
        if (!t || (t.kind !== 'subtitles' && t.kind !== 'captions')) continue
        t.mode = (t === pick.raw) ? 'showing' : 'disabled'
      }
    }
  } catch { /* ignore */ }
}

function pbPickHlsLevel(levels, target) {
  if (!levels || !levels.length) return -1
  let best = -1, bestH = -1, fallback = -1, fallbackDiff = 1e9
  levels.forEach((l) => {
    const h = Number(l.height) || 0
    const i = Number(l.index)
    if (h > 0 && h <= target && h > bestH) { bestH = h; best = i }
    const diff = h > 0 ? Math.abs(h - target) : 1e6
    if (diff < fallbackDiff) { fallbackDiff = diff; fallback = i }
  })
  return best >= 0 ? best : fallback
}
function pbPickShakaVariant(tracks, target) {
  if (!tracks || !tracks.length) return null
  let best = null, fallback = null, fallbackDiff = 1e9
  tracks.forEach((t) => {
    const h = Number(t.height) || 0
    if (h > 0 && h <= target && (!best || h > (Number(best.height) || 0) || (h === (Number(best.height) || 0) && (Number(t.bandwidth) || 0) > (Number(best.bandwidth) || 0)))) best = t
    const diff = h > 0 ? Math.abs(h - target) : 1e6
    if (diff < fallbackDiff) { fallbackDiff = diff; fallback = t }
  })
  return best || fallback
}

function pbApplyTechPrefs(force) {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  if (!tech || !ch) return
  const key = pbTechKey(ch, tech)
  if (pbApply.key !== key) {
    pbApply = { key, at: Date.now(), qualityDone: false, audioDone: false, subDone: false }
  } else if (force) {
    pbApply.qualityDone = false; pbApply.audioDone = false; pbApply.subDone = false
  }
  const elapsed = Date.now() - pbApply.at

  // 1. Quality
  if (!pbApply.qualityDone) {
    const q = pbPrefs.quality
    if (tech.hls) {
      const levels = typeof tech.levels === 'function' ? tech.levels() : []
      if (!levels.length) { if (elapsed > 15000) pbApply.qualityDone = true }
      else {
        if (q === 'auto') tech.setLevel(-1)
        else { const idx = pbPickHlsLevel(levels, Number(q)); if (idx >= 0) tech.setLevel(idx) }
        pbApply.qualityDone = true
      }
    } else if (tech.shaka) {
      const tracks = tech.shaka.getVariantTracks ? tech.shaka.getVariantTracks() : []
      if (!tracks.length) { if (elapsed > 15000) pbApply.qualityDone = true }
      else {
        try {
          if (q === 'auto') tech.shaka.configure({ abr: { enabled: true } })
          else {
            const tr = pbPickShakaVariant(tracks, Number(q))
            if (tr) { tech.shaka.configure({ abr: { enabled: false } }); tech.shaka.selectVariantTrack(tr, false) }
          }
        } catch { /* ignore */ }
        pbApply.qualityDone = true
      }
    } else {
      pbApply.qualityDone = true
    }
  }

  // 2. Audio preference (only when the user saved one for this channel)
  if (!pbApply.audioDone) {
    const savedKey = pbPrefs.audio[ch.id] || ''
    if (!savedKey) pbApply.audioDone = true
    else {
      const auds = pbAudioList(tech)
      if (!auds.length) { if (elapsed > 15000) pbApply.audioDone = true }
      else {
        const pick = auds.find((a) => a.key === savedKey) || auds.find((a) => a.key.split('#')[0] === savedKey.split('#')[0])
        if (pick) pbSelectAudio(tech, pick)
        pbApply.audioDone = true
      }
    }
  }

  // 3. Subtitles (channel preference, else global "Captions on by default" accessibility option)
  if (!pbApply.subDone) {
    let sk = pbPrefs.subs[ch.id]
    if (!sk) {
      let capDefault = false
      try { capDefault = !!(window.__luciferTvPro && typeof window.__luciferTvPro.captionsDefault === 'function' && window.__luciferTvPro.captionsDefault()) } catch { /* ignore */ }
      sk = capDefault ? 'auto' : 'off'
    }
    if (sk === 'off') { pbSubOff(tech); pbApply.subDone = true }
    else {
      const subs = pbTextList(tech)
      if (!subs.length) { if (elapsed > 15000) pbApply.subDone = true }
      else {
        let pick = null
        if (sk === 'auto') pick = subs[0]
        else pick = subs.find((s) => s.key === sk) || subs.find((s) => s.key.split('#')[0] === sk.split('#')[0]) || null
        if (pick) pbSubSelect(tech, pick)
        pbApply.subDone = true
      }
    }
  }
}

function pbApplyBuffersToCurrent() {
  const tech = pbPlayerTech()
  if (!tech) return
  const sec = Math.max(8, Number(pbPrefs.bufferSec) || 30)
  try {
    if (tech.hls && tech.hls.config) {
      tech.hls.config.maxBufferLength = sec
      tech.hls.config.maxMaxBufferLength = sec * 2
      tech.hls.config.backBufferLength = Math.min(30, sec)
    }
    if (tech.shaka) {
      tech.shaka.configure({ streaming: { bufferingGoal: sec, rebufferingGoal: 2, bufferBehind: sec } })
    }
  } catch { /* ignore */ }
}

function pbApplyAspect(announce) {
  const video = pbPlayerVideo()
  const screen = $('.screen.player')
  if (!video || !screen) return
  const mode = PB_ASPECTS[pbPrefs.aspect] ? pbPrefs.aspect : 'fit'
  const sw = Math.max(1, screen.clientWidth || 1920), sh = Math.max(1, screen.clientHeight || 1080)
  video.style.maxWidth = 'none'; video.style.maxHeight = 'none'
  if (mode === 'fit') {
    video.style.left = '0'; video.style.top = '0'; video.style.width = '100%'; video.style.height = '100%'
    video.style.objectFit = 'contain'; video.style.transform = 'none'; video.style.transformOrigin = 'center center'
  } else if (mode === 'stretch') {
    video.style.left = '0'; video.style.top = '0'; video.style.width = '100%'; video.style.height = '100%'
    video.style.objectFit = 'fill'; video.style.transform = 'none'; video.style.transformOrigin = 'center center'
  } else if (mode === 'zoom') {
    video.style.left = '0'; video.style.top = '0'; video.style.width = '100%'; video.style.height = '100%'
    video.style.objectFit = 'cover'; video.style.transform = 'scale(1.12)'; video.style.transformOrigin = 'center center'
  } else if (mode === 'wide') {
    // 21:9 cinema frame: wider than the screen, cropped top/bottom, distinct from Fit / Zoom / Stretch.
    const ratio = 21 / 9
    let vw = sw, vh = Math.round(sw / ratio)
    if (vh > sh) { vh = sh; vw = Math.round(sh * ratio) }
    video.style.width = vw + 'px'; video.style.height = vh + 'px'
    video.style.left = Math.round((sw - vw) / 2) + 'px'; video.style.top = Math.round((sh - vh) / 2) + 'px'
    video.style.objectFit = 'cover'; video.style.transform = 'none'; video.style.transformOrigin = 'center center'
  }
  if (announce) toast('Aspect: ' + (PB_ASPECTS[mode] || 'Fit'))
}

/* ------------------------------------------------------------------ *
 *  Auto-reconnect + buffer runtime
 * ------------------------------------------------------------------ */
let pbReconnect = { attempts: 0, pending: false, waiting: false, needsReload: false, timer: 0 }
let pbStallSince = 0
let pbBannerEl = null

function pbShowBanner(text) {
  const screen = $('.screen.player')
  if (!screen) return
  if (!pbBannerEl || !document.contains(pbBannerEl)) {
    pbBannerEl = document.createElement('div')
    pbBannerEl.className = 'vs-pb-banner'
    screen.appendChild(pbBannerEl)
  }
  pbBannerEl.textContent = text || 'Reconnecting\u2026'
  pbBannerEl.classList.remove('hide')
}
function pbHideBanner() {
  if (pbBannerEl) {
    try { pbBannerEl.parentNode && pbBannerEl.parentNode.removeChild(pbBannerEl) } catch { /* ignore */ }
  }
  pbBannerEl = null
}
function pbResetReconnect() {
  if (pbReconnect.timer) { clearTimeout(pbReconnect.timer); pbReconnect.timer = 0 }
  pbReconnect = { attempts: 0, pending: false, waiting: false, needsReload: false, timer: 0 }
  pbStallSince = 0
  pbHideBanner()
}
function pbIsNetworkErrorText(text) {
  const m = String(text || '')
  if (/401|403|404|410|450/.test(m)) return false
  return /network|timeout|timed out|offline|failed to fetch|loaderror|level_load|manifestload|fragload|media error 2|#1001|#1002|econn|err_|unreachable/i.test(m)
}
function pbReloadNow() {
  const b = pbBridge()
  if (b && typeof b.reload === 'function') { try { b.reload(); return true } catch { /* ignore */ } }
  return false
}
function pbStartReconnect(label) {
  if (!pbPrefs.autoReconnect) return false
  if (pbReconnect.pending) return true
  if (pbReconnect.attempts >= 3) { pbResetReconnect(); return false }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    pbReconnect.waiting = true; pbReconnect.needsReload = true
    pbShowBanner('Network lost \u2014 waiting to reconnect\u2026')
    return true
  }
  pbReconnect.attempts++
  const attempt = pbReconnect.attempts
  pbReconnect.pending = true
  pbShowBanner(label || ('Reconnecting\u2026 attempt ' + attempt + ' of 3'))
  pbReconnect.timer = setTimeout(() => {
    pbReconnect.timer = 0
    pbReconnect.pending = false
    if (!pbPrefs.autoReconnect || !isPlayer()) { pbHideBanner(); return }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      pbReconnect.waiting = true; pbReconnect.needsReload = true
      pbShowBanner('Network lost \u2014 waiting to reconnect\u2026')
      return
    }
    if (!pbReloadNow()) { pbHideBanner(); pbReconnect.attempts = 0 }
  }, Math.min(6000, 1200 * attempt))
  return true
}
function pbOnFirstFrame() {
  if (pbReconnect.timer) { clearTimeout(pbReconnect.timer); pbReconnect.timer = 0 }
  pbReconnect = { attempts: 0, pending: false, waiting: false, needsReload: false, timer: 0 }
  pbStallSince = 0
  pbHideBanner()
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  if (tech && ch) {
    const key = pbTechKey(ch, tech)
    if (pbAddons.key !== key) { pbAddons = { key, at: Date.now(), aspectDone: false, buffersDone: false } }
    if (!pbAddons.aspectDone) { pbApplyAspect(false); pbAddons.aspectDone = true }
    if (!pbAddons.buffersDone) { pbApplyBuffersToCurrent(); pbAddons.buffersDone = true }
    pbApplyTechPrefs(false)
  }
}

// Hook called by the patched compiled player before Smart Source Failover.
window.__luciferPlaybackError = function (channel, errText) {
  if (!pbPrefs.autoReconnect) return false
  if (!pbIsNetworkErrorText(errText)) return false
  return pbStartReconnect('Reconnecting\u2026')
}

// Hook called by the compiled player whenever tracks/levels/audio change.
window.__luciferPlaybackTracks = function () {
  pbApplyTechPrefs(false)
  pbSyncHudLabels()
}

try {
  window.addEventListener('offline', () => {
    if (isPlayer() && pbPrefs.autoReconnect) {
      pbReconnect.waiting = true
      if (pbReconnect.pending || pbReconnect.needsReload || (pbPlayerVideo() && pbPlayerVideo().readyState < 3 && !pbPlayerVideo().paused)) pbShowBanner('Network lost \u2014 waiting to reconnect\u2026')
    }
  })
  window.addEventListener('online', () => {
    if (!isPlayer()) return
    if (pbReconnect.waiting) {
      pbReconnect.waiting = false
      if (pbReconnect.needsReload || !pbPlayerVideo() || pbPlayerVideo().readyState < 3) {
        pbReconnect.needsReload = false
        pbReconnect.attempts = 0
        pbShowBanner('Network restored \u2014 reconnecting\u2026')
        setTimeout(() => { if (isPlayer() && pbPrefs.autoReconnect) pbReloadNow() }, 350)
      } else {
        pbHideBanner()
      }
    }
  })
} catch { /* ignore */ }

/* ------------------------------------------------------------------ *
 *  Player HUD buttons + dialogs
 * ------------------------------------------------------------------ */
const PB_ICON_QUALITY = 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.488.488 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z'
const PB_ICON_AUDIO = 'M12 3a9 9 0 0 0-9 9v7c0 1.1.9 2 2 2h4v-8H5v-1a7 7 0 1 1 14 0v1h-4v8h4c1.1 0 2-.9 2-2v-7a9 9 0 0 0-9-9z'
const PB_ICON_SUBS = 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zM4 12h4v2H4v-2zm10 6H4v-2h10v2zm6 0h-4v-2h4v2zm0-4H10v-2h10v2z'
const PB_ICON_ASPECT = 'M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z'
const PB_ICON_SLEEP = 'M12.34 2.02C6.59 1.82 2 6.42 2 12c0 5.52 4.48 10 10 10 3.71 0 6.93-2.02 8.66-5.02-7.51-.25-12.09-8.43-8.32-14.96z'
const PB_ICON_BUFFER = 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z'

function pbMakeHudBtn(path, label, onClick) {
  const b = document.createElement('div')
  b.className = 'btn vs-hudbtn vs-pb-hudbtn'
  b.setAttribute('data-f', '')
  b.setAttribute('role', 'button')
  b.innerHTML = svgIcon(path, 22) + '<span class="vs-pb-lbl"></span>'
  b.querySelector('.vs-pb-lbl').textContent = label
  b.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation()
    try { onClick() } catch { /* ignore */ }
    showPlayerHud()
  })
  return b
}

function pbSummary() {
  const q = PB_QUALITIES[pbPrefs.quality] || 'Auto'
  const s = pbPrefs.sleepAt && pbPrefs.sleepAt > Date.now() ? ' \u00b7 Sleep ' + Math.ceil((pbPrefs.sleepAt - Date.now()) / 60000) + 'm' : ''
  return q + ' \u00b7 Buffer ' + pbPrefs.bufferSec + 's \u00b7 Reconnect ' + (pbPrefs.autoReconnect ? 'On' : 'Off') + s
}

function ensurePlaybackRow() {
  pbEnsureStyle()
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vs-health-row]') || rowsHost.querySelector('[data-vs-epg-row]') || rowsHost.querySelector('[data-vs-remote-row]') || rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-playback-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-playback-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus', 'on')
    row.removeAttribute('data-vs-health-row'); row.removeAttribute('data-vs-epg-row')
    row.removeAttribute('data-vs-remote-row'); row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'Playback & buffer'
    if (desc) desc.textContent = 'Quality, audio, subtitles, aspect, auto-reconnect, buffer and sleep timer'
    value.textContent = pbSummary()
    row.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); pbOpenBufferDialog() })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    const next = pbSummary()
    if (value.textContent !== next) value.textContent = next
  }
}

function pbEnsureHud() {
  const ctl = document.querySelector('.screen.player .hud .ctl')
  if (!ctl) return
  if (!ctl.__vsPbInit) {
    const buttons = Array.from(ctl.children).filter((el) => el.classList && el.classList.contains('btn'))
    if (buttons.length >= 5) {
      // Compiled order: Favourite, Quality, Audio, Fit, Guide (then overlay Fullscreen/Help).
      const compiledQuality = buttons[1], compiledAudio = buttons[2], compiledAspect = buttons[3], guide = buttons[4]
      try { compiledQuality.parentNode.removeChild(compiledQuality) } catch { /* ignore */ }
      try { compiledAudio.parentNode.removeChild(compiledAudio) } catch { /* ignore */ }
      try { compiledAspect.parentNode.removeChild(compiledAspect) } catch { /* ignore */ }
      const ref = (guide && guide.parentNode === ctl) ? guide : null
      const add = (b) => {
        if (ref) ctl.insertBefore(b, ref); else ctl.appendChild(b)
        return b
      }
      const qualityBtn = add(pbMakeHudBtn(PB_ICON_QUALITY, 'Quality: Auto', pbOpenQualityDialog))
      const audioBtn = add(pbMakeHudBtn(PB_ICON_AUDIO, 'Audio', pbOpenAudioDialog))
      const subBtn = add(pbMakeHudBtn(PB_ICON_SUBS, 'Subtitles', pbOpenSubtitleDialog))
      const aspectBtn = add(pbMakeHudBtn(PB_ICON_ASPECT, 'Aspect: Fit', pbOpenAspectDialog))
      const bufferBtn = add(pbMakeHudBtn(PB_ICON_BUFFER, 'Buffer 30s', pbOpenBufferDialog))
      const sleepBtn = add(pbMakeHudBtn(PB_ICON_SLEEP, 'Sleep', pbOpenSleepDialog))
      ctl.__vsPbInit = true
      ctl.__vsPb = { qualityBtn, audioBtn, subBtn, aspectBtn, bufferBtn, sleepBtn }
    }
  }
  pbSyncHudLabels()
}

function pbLabelBtn(btn, text) {
  if (!btn) return
  const span = btn.querySelector('.vs-pb-lbl')
  if (span && span.textContent !== text) span.textContent = text
}
function pbShowBtn(btn, show) {
  if (!btn) return
  if (show) btn.classList.remove('vs-pb-hidden')
  else btn.classList.add('vs-pb-hidden')
}
function pbSyncHudLabels() {
  const ctl = document.querySelector('.screen.player .hud .ctl')
  const refs = ctl && ctl.__vsPb
  if (!refs) return
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  const q = pbPrefs.quality
  let qLabel = 'Quality: ' + (PB_QUALITIES[q] || 'Auto')
  const auds = pbAudioList(tech)
  const subs = pbTextList(tech)
  const savedAudio = ch ? pbPrefs.audio[ch.id] : ''
  let savedSub = ch ? (pbPrefs.subs[ch.id] || '') : ''
  if (!savedSub) {
    let capDefault = false
    try { capDefault = !!(window.__luciferTvPro && typeof window.__luciferTvPro.captionsDefault === 'function' && window.__luciferTvPro.captionsDefault()) } catch { /* ignore */ }
    savedSub = capDefault ? 'auto' : 'off'
  }
  let aLabel = 'Audio'
  if (savedAudio) {
    const found = auds.find((a) => a.key === savedAudio) || auds.find((a) => a.key.split('#')[0] === savedAudio.split('#')[0])
    if (found) aLabel = 'Audio: ' + String(found.name).split(' - ')[0].slice(0, 12)
  } else {
    const sel = auds.find((a) => a.selected)
    if (sel && auds.length > 1) aLabel = 'Audio: ' + String(sel.name).split(' - ')[0].slice(0, 12)
  }
  let sLabel = 'Subtitles'
  if (savedSub === 'auto') sLabel = 'Subtitles: Auto'
  else if (savedSub !== 'off') {
    const found = subs.find((s) => s.key === savedSub) || subs.find((s) => s.key.split('#')[0] === savedSub.split('#')[0])
    sLabel = 'Subtitles: ' + (found ? String(found.name).split(' - ')[0].slice(0, 10) : 'On')
  }
  pbLabelBtn(refs.qualityBtn, qLabel)
  pbLabelBtn(refs.audioBtn, aLabel)
  pbLabelBtn(refs.subBtn, sLabel)
  pbLabelBtn(refs.aspectBtn, 'Aspect: ' + (PB_ASPECTS[pbPrefs.aspect] || 'Fit'))
  pbLabelBtn(refs.bufferBtn, 'Buffer ' + pbPrefs.bufferSec + 's')
  let sleepTxt = 'Sleep'
  if (pbPrefs.sleepAt && pbPrefs.sleepAt > Date.now()) {
    const mins = Math.max(1, Math.ceil((pbPrefs.sleepAt - Date.now()) / 60000))
    sleepTxt = mins >= 60 ? 'Sleep ' + Math.floor(mins / 60) + 'h' + (mins % 60 ? ' ' + (mins % 60) + 'm' : '') : 'Sleep ' + mins + 'm'
  }
  pbLabelBtn(refs.sleepBtn, sleepTxt)
  // Free TV channels have no adaptive levels and often no alternate audio.
  const isFree = !!(ch && ch.url)
  const levelCount = tech && tech.hls && typeof tech.levels === 'function' ? tech.levels().length : (tech && tech.shaka && tech.shaka.getVariantTracks ? tech.shaka.getVariantTracks().length : 0)
  pbShowBtn(refs.qualityBtn, !isFree || levelCount > 1)
  pbShowBtn(refs.audioBtn, !isFree || auds.length > 1)
  pbShowBtn(refs.subBtn, true)
}

function pbOpenQualityDialog() {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  let avail = []
  try {
    if (tech && tech.hls && typeof tech.levels === 'function') avail = tech.levels().map((l) => Number(l.height) || 0).filter(Boolean)
    else if (tech && tech.shaka && tech.shaka.getVariantTracks) avail = tech.shaka.getVariantTracks().map((t) => Number(t.height) || 0).filter(Boolean)
  } catch { /* ignore */ }
  const desc = (h) => {
    if (!avail.length) return 'Single-quality stream'
    if (avail.indexOf(h) >= 0) return 'Available on this channel'
    return 'Uses nearest available (' + Math.max.apply(null, avail) + 'p max)'
  }
  const opts = [
    { value: 'auto', label: 'Auto', desc: 'Adapts to your connection' + (avail.length ? ' \u00b7 up to ' + Math.max.apply(null, avail) + 'p' : '') },
    { value: '1080', label: '1080p', desc: 'Full HD \u00b7 ' + desc(1080) },
    { value: '720', label: '720p', desc: 'HD \u00b7 ' + desc(720) },
    { value: '480', label: '480p', desc: 'SD / data saver \u00b7 ' + desc(480) },
  ]
  openOptionDialog('Video quality', ch && ch.url ? 'Free TV stream' : 'Choose a fixed quality or Auto adaptive bitrate.', opts, pbPrefs.quality, (v) => {
    pbPrefs.quality = PB_QUALITIES[v] ? v : 'auto'
    pbSavePrefs(); pbApply.qualityDone = false; pbApplyTechPrefs(false)
    toast('Quality: ' + (PB_QUALITIES[pbPrefs.quality] || 'Auto'))
    pbSyncHudLabels()
  })
}

function pbOpenAudioDialog() {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  const auds = pbAudioList(tech)
  if (!auds.length) { toast('No alternative audio tracks on this channel'); return }
  const saved = ch ? (pbPrefs.audio[ch.id] || '') : ''
  const selected = auds.find((a) => a.selected)
  const current = saved || '__auto'
  const opts = [{ value: '__auto', label: 'Auto / default', desc: 'Use the channel default' + (selected && !saved ? ' (' + selected.name + ')' : '') }]
  auds.forEach((a) => opts.push({ value: a.key, label: a.name, desc: a.selected ? 'Currently playing' : 'Switch audio track' }))
  openOptionDialog('Audio track & language', 'Saved for this channel.', opts, current, (v) => {
    if (!ch) return
    if (v === '__auto') delete pbPrefs.audio[ch.id]
    else {
      pbPrefs.audio[ch.id] = v
      const pick = auds.find((a) => a.key === v)
      if (pick) pbSelectAudio(tech, pick)
    }
    pbSavePrefs(); pbApply.audioDone = true
    toast(v === '__auto' ? 'Audio: Auto / default' : 'Audio: ' + ((auds.find((a) => a.key === v) || {}).name || 'selected'))
    pbSyncHudLabels()
  })
}

function pbOpenSubtitleDialog() {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  const subs = pbTextList(tech)
  const cur = ch ? (pbPrefs.subs[ch.id] || 'off') : 'off'
  const opts = [
    { value: 'off', label: 'Off', desc: 'Hide subtitles and captions' },
    { value: 'auto', label: 'Auto', desc: subs.length ? 'Use the first available subtitle track' : 'Shows subtitles when the stream provides them' },
  ]
  subs.forEach((s) => opts.push({ value: s.key, label: s.name, desc: s.selected ? 'Currently showing' : 'Subtitle / caption track' }))
  openOptionDialog('Subtitles', subs.length ? subs.length + ' subtitle track' + (subs.length === 1 ? '' : 's') + ' found on this channel.' : 'No embedded subtitles found right now. Off / Auto will still apply when tracks appear.', opts, cur, (v) => {
    if (!ch) return
    if (v === 'off') { pbPrefs.subs[ch.id] = 'off'; pbSubOff(tech); toast('Subtitles: Off') }
    else if (v === 'auto') { pbPrefs.subs[ch.id] = 'auto'; pbApply.subDone = false; pbApplyTechPrefs(false); toast('Subtitles: Auto') }
    else {
      pbPrefs.subs[ch.id] = v
      const pick = subs.find((s) => s.key === v)
      if (pick) pbSubSelect(tech, pick)
      toast('Subtitles: ' + ((pick && pick.name) || 'On'))
    }
    pbSavePrefs(); pbSyncHudLabels()
  })
}

function pbOpenAspectDialog() {
  const opts = [
    { value: 'fit', label: 'Fit', desc: 'Show the whole picture with letterboxing' },
    { value: 'stretch', label: 'Stretch', desc: 'Fill the screen and allow aspect-ratio distortion' },
    { value: 'zoom', label: 'Zoom', desc: 'Fill the screen and crop the edges' },
    { value: 'wide', label: 'Wide', desc: '21:9 cinema frame: wider display with top/bottom crop' },
  ]
  openOptionDialog('Aspect ratio', 'Changes apply immediately to the video.', opts, pbPrefs.aspect, (v) => {
    if (!PB_ASPECTS[v]) return
    pbPrefs.aspect = v
    pbSavePrefs(); pbApplyAspect(true); pbSyncHudLabels()
  })
}

function pbOpenBufferDialog() {
  const opts = [
    { value: 'reconnect', label: 'Auto-reconnect: ' + (pbPrefs.autoReconnect ? 'ON' : 'OFF'), desc: 'Retry up to 3 times on network drop before Smart Source Failover' },
    { value: 'buf15', label: 'Buffer 15s', desc: 'Data saver / low memory' },
    { value: 'buf30', label: 'Buffer 30s', desc: 'Balanced (default)' },
    { value: 'buf45', label: 'Buffer 45s', desc: 'Smoother playback on stable Wi-Fi' },
    { value: 'buf60', label: 'Buffer 60s', desc: 'Maximum buffer / slower start' },
  ]
  openOptionDialog('Playback & buffer', 'Buffer applies now and to the next channel.', opts, 'buf' + pbPrefs.bufferSec, (v) => {
    if (v === 'reconnect') {
      pbPrefs.autoReconnect = !pbPrefs.autoReconnect
      pbSavePrefs()
      toast('Auto-reconnect ' + (pbPrefs.autoReconnect ? 'on' : 'off'))
      if (!pbPrefs.autoReconnect) pbResetReconnect()
    } else {
      const sec = Number(String(v).replace('buf', ''))
      if (sec === 15 || sec === 30 || sec === 45 || sec === 60) {
        pbPrefs.bufferSec = sec
        pbSavePrefs(); pbApplyBuffersToCurrent()
        toast('Player buffer: ' + sec + 's')
      }
    }
    pbSyncHudLabels()
  })
}

function pbOpenSleepDialog() {
  const opts = [
    { value: 'off', label: 'Off', desc: 'Cancel the sleep timer' },
    { value: '15', label: '15 minutes', desc: 'Pause playback after 15 minutes' },
    { value: '30', label: '30 minutes', desc: 'Pause playback after 30 minutes' },
    { value: '45', label: '45 minutes', desc: 'Pause playback after 45 minutes' },
    { value: '60', label: '60 minutes', desc: 'Pause playback after 1 hour' },
    { value: '90', label: '90 minutes', desc: 'Pause playback after 1.5 hours' },
  ]
  let cur = 'off'
  if (pbPrefs.sleepAt && pbPrefs.sleepAt > Date.now()) {
    const left = (pbPrefs.sleepAt - Date.now()) / 60000
    const choices = [15, 30, 45, 60, 90]
    let best = choices[0]
    choices.forEach((c) => { if (Math.abs(c - left) < Math.abs(best - left)) best = c })
    cur = String(best)
  }
  openOptionDialog('Sleep timer', 'Pauses playback when the timer ends.', opts, cur, (v) => {
    if (v === 'off') { pbPrefs.sleepAt = 0; pbSavePrefs(); toast('Sleep timer off') }
    else {
      const m = Number(v) || 30
      pbPrefs.sleepAt = Date.now() + m * 60000
      pbSavePrefs(); toast('Sleep timer: ' + m + ' minutes')
    }
    pbSyncHudLabels()
  })
}

function pbTickSleep() {
  if (!pbPrefs.sleepAt) return
  if (pbPrefs.sleepAt > Date.now()) return
  pbPrefs.sleepAt = 0; pbSavePrefs()
  const v = pbPlayerVideo()
  if (v) { try { v.pause() } catch { /* ignore */ } }
  toast('Sleep timer ended \u2014 paused')
  pbSyncHudLabels()
}

/* ------------------------------------------------------------------ *
 *  Resume / Continue watching
 * ------------------------------------------------------------------ */
let pbActive = { key: '', channel: null, tech: null, video: null, attachedVideo: null, lastSave: 0, promptedKey: '', leftKey: '', onPlaying: null, onPause: null, onEnded: null, onMeta: null }
let pbHomeSig = ''

function pbDetachVideo(video) {
  if (!video || !pbActive.attachedVideo || pbActive.attachedVideo !== video) return
  try { video.removeEventListener('playing', pbActive.onPlaying) } catch { /* ignore */ }
  try { video.removeEventListener('pause', pbActive.onPause) } catch { /* ignore */ }
  try { video.removeEventListener('ended', pbActive.onEnded) } catch { /* ignore */ }
  try { video.removeEventListener('loadedmetadata', pbActive.onMeta) } catch { /* ignore */ }
  try { video.removeEventListener('durationchange', pbActive.onMeta) } catch { /* ignore */ }
  pbActive.attachedVideo = null
}

function pbSaveResumeNow(force) {
  const v = pbActive.video, ch = pbActive.channel
  if (!v || !ch || !ch.id) return
  const dur = Number(v.duration), pos = Number(v.currentTime)
  if (!Number.isFinite(dur) || dur < 180) return
  if (pbActive.tech && pbActive.tech.shaka && typeof pbActive.tech.shaka.isLive === 'function') {
    try { if (pbActive.tech.shaka.isLive()) return } catch { /* ignore */ }
  }
  if (!Number.isFinite(pos) || pos < 10) return
  const now = Date.now()
  if (!force && now - pbActive.lastSave < 5000) return
  pbActive.lastSave = now
  if (v.ended || pos >= dur - 25 || pos >= dur * 0.985) { pbResumeRemove(ch.id); return }
  pbResumePut({ id: ch.id, name: ch.name || 'Video', logo: ch.logo || '', pos, dur })
}

function pbFlushResume() {
  if (pbActive.video && pbActive.channel) pbSaveResumeNow(true)
  pbDetachVideo(pbActive.video)
}

function pbMaybePromptResume(ch, tech, video) {
  if (!ch || !video) return
  const key = pbTechKey(ch, tech)
  if (pbActive.promptedKey === key) return
  const dur = Number(video.duration)
  if (!Number.isFinite(dur) || dur < 180) return
  if (tech && tech.shaka && typeof tech.shaka.isLive === 'function') {
    try { if (tech.shaka.isLive()) return } catch { /* ignore */ }
  }
  pbActive.promptedKey = key
  const rec = pbResumeGet(ch.id)
  if (!rec) return
  if (rec.pos < 15 || rec.pos > dur - 15) { pbResumeRemove(ch.id); return }
  const pct = Math.max(0, Math.min(100, Math.round(rec.pos / dur * 100)))
  const opts = [
    { value: 'resume', label: 'Resume from ' + pbFmt(rec.pos), desc: pct + '% watched \u00b7 ' + pbFmt(dur) + ' total' },
    { value: 'restart', label: 'Start over', desc: 'Play from the beginning and clear this resume point' },
  ]
  openOptionDialog('Continue watching', 'Resume "' + (ch.name || 'this video') + '"?', opts, '', (v) => {
    if (v === 'resume') {
      try { video.currentTime = Math.min(rec.pos, dur - 2) } catch { /* ignore */ }
      try { const p = video.play(); if (p && p.catch) p.catch(() => {}) } catch { /* ignore */ }
      toast('Resuming ' + (ch.name || 'video') + ' from ' + pbFmt(rec.pos))
    } else {
      pbResumeRemove(ch.id)
      try { video.currentTime = 0 } catch { /* ignore */ }
      try { const p = video.play(); if (p && p.catch) p.catch(() => {}) } catch { /* ignore */ }
      toast('Starting from the beginning')
    }
  })
}

function pbEnsureHomeResumeRow() {
  if (!isHome()) return
  pbEnsureStyle()
  const hcol = $('.hscroll .hcol')
  if (!hcol) return
  const list = pbResumeList()
  const sig = list.map((e) => e.id + ':' + Math.floor((Number(e.pos) || 0) / 5) + ':' + Math.floor((Number(e.dur) || 0) / 5)).join('|')
  if (sig === pbHomeSig && (list.length ? !!hcol.querySelector('[data-vs-resume-row]') : !hcol.querySelector('[data-vs-resume-row]'))) return
  pbHomeSig = sig
  $$('[data-vs-resume-row]', hcol).forEach((n) => { try { n.parentNode.removeChild(n) } catch { /* ignore */ } })
  if (!list.length) return
  const firstSec = hcol.querySelector('.sec')
  if (!firstSec || !firstSec.parentNode) return
  const sec = firstSec.cloneNode(true)
  sec.setAttribute('data-vs-resume-row', '1')
  sec.classList.add('vs-pb-resume-row')
  const h2 = sec.querySelector('h2')
  if (h2) h2.textContent = 'Continue watching \u00b7 ' + list.length + ' video' + (list.length === 1 ? '' : 's')
  const strip = sec.querySelector('.strip')
  if (!strip) return
  strip.innerHTML = ''
  const cardTpl = firstSec.querySelector('.card')
  const v = window.__v
  list.slice(0, 14).forEach((entry) => {
    let card
    if (cardTpl) {
      card = cardTpl.cloneNode(true)
      card.classList.remove('focus')
      card.innerHTML = ''
    } else {
      card = document.createElement('div'); card.className = 'card'
    }
    card.setAttribute('data-f', '')
    card.setAttribute('data-id', entry.id)
    card.removeAttribute('data-vs-viewall')
    if (v && v.cardBg) { try { card.style.background = v.cardBg(entry.id) } catch { /* ignore */ } }
    const pct = Math.max(1, Math.min(100, Math.round((Number(entry.pos) || 0) / Math.max(1, Number(entry.dur) || 1) * 100)))
    const shade = document.createElement('div'); shade.className = 'shade'
    const tl = document.createElement('div'); tl.className = 'tl'
    const badge = document.createElement('span'); badge.className = 'live vs-pb-resume-badge'; badge.textContent = 'RESUME ' + pct + '%'
    tl.appendChild(badge)
    const foot = document.createElement('div'); foot.className = 'foot'
    const t = document.createElement('div'); t.className = 't'
    const a1 = document.createElement('div'); a1.className = 'a1'; a1.textContent = entry.name || 'Video'
    const a2 = document.createElement('div'); a2.className = 'a2'; a2.textContent = pbFmt(entry.pos) + ' / ' + pbFmt(entry.dur)
    t.appendChild(a1); t.appendChild(a2); foot.appendChild(t)
    const prog = document.createElement('div'); prog.className = 'vs-pb-progress'
    const fill = document.createElement('i'); fill.style.width = pct + '%'; prog.appendChild(fill)
    card.appendChild(shade); card.appendChild(tl); card.appendChild(foot); card.appendChild(prog)
    card.addEventListener('click', (event) => {
      event.preventDefault(); event.stopPropagation()
      if (window.__v && window.__v.App) window.__v.App.go('player', { id: entry.id, from: { name: 'home' } })
    })
    card.addEventListener('vfocus', () => { try { card.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch { /* ignore */ } })
    strip.appendChild(card)
  })
  firstSec.parentNode.insertBefore(sec, firstSec)
  try { if (window.__vistaarSourceApi && window.__vistaarSourceApi.scope) window.__vistaarSourceApi.scope(document) } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ *
 *  Player polling / lifecycle
 * ------------------------------------------------------------------ */
function pbSyncPlayer() {
  const b = pbBridge()
  if (!b || !b.video || !document.contains(b.video)) return
  const video = b.video, tech = b.tech, ch = typeof b.current === 'function' ? b.current() : null
  if (!tech || !ch) return
  pbEnsureStyle()
  pbEnsureHud()
  const key = pbTechKey(ch, tech)
  if (pbActive.key !== key) {
    if (pbActive.key) {
      pbFlushResume()
      // Save the old channel's position before switching state.
    }
    pbActive = { key, channel: ch, tech, video, attachedVideo: null, lastSave: 0, promptedKey: '', leftKey: pbActive.leftKey, onPlaying: null, onPause: null, onEnded: null, onMeta: null }
    pbResetReconnect()
    pbAddons = { key, at: Date.now(), aspectDone: false, buffersDone: false }
    pbApply = { key, at: Date.now(), qualityDone: false, audioDone: false, subDone: false }
    pbBannerEl = null
  } else {
    pbActive.channel = ch; pbActive.tech = tech; pbActive.video = video
  }
  if (pbActive.attachedVideo !== video) {
    pbDetachVideo(pbActive.attachedVideo)
    pbActive.attachedVideo = video
    pbActive.onPlaying = () => { pbOnFirstFrame() }
    pbActive.onPause = () => { pbSaveResumeNow(true) }
    pbActive.onEnded = () => { if (pbActive.channel) pbResumeRemove(pbActive.channel.id) }
    pbActive.onMeta = () => {
      if (!pbActive.channel) return
      if (!pbAddons.aspectDone) { pbApplyAspect(false); pbAddons.aspectDone = true }
      pbMaybePromptResume(pbActive.channel, pbActive.tech, video)
    }
    video.addEventListener('playing', pbActive.onPlaying)
    video.addEventListener('pause', pbActive.onPause)
    video.addEventListener('ended', pbActive.onEnded)
    video.addEventListener('loadedmetadata', pbActive.onMeta)
    video.addEventListener('durationchange', pbActive.onMeta)
  }
  // Apply addons once video exists / loads.
  if (!pbAddons.aspectDone) { pbApplyAspect(false); pbAddons.aspectDone = true }
  if (!pbAddons.buffersDone) { pbApplyBuffersToCurrent(); pbAddons.buffersDone = true }
  pbApplyTechPrefs(false)
  // VOD prompt when metadata already exists.
  if (video.readyState >= 1 && Number.isFinite(video.duration) && video.duration >= 180) {
    pbMaybePromptResume(ch, tech, video)
  }
  // Save resume progress (throttled).
  if (!video.paused && !video.ended) pbSaveResumeNow(false)

  // Stall detection for auto-reconnect.
  const buffering = !video.paused && !video.ended && video.readyState < 3
  if (buffering) {
    if (!pbStallSince) pbStallSince = Date.now()
    else if (Date.now() - pbStallSince > 11000 && pbPrefs.autoReconnect && !pbReconnect.pending && !pbReconnect.waiting && !isPbDialogOpen()) {
      pbStallSince = 0
      if (pbReconnect.attempts >= 3) {
        pbReconnect.attempts = 0
        pbShowBanner('Stream stalled \u2014 reconnecting\u2026')
        pbReloadNow()
      } else {
        pbStartReconnect('')
      }
    }
  } else {
    pbStallSince = 0
  }
  pbSyncHudLabels()
}

function isPbDialogOpen() {
  const bg = document.querySelector('.dlg-bg.vs-dlg')
  if (!bg) return false
  // Any open option dialog counts (Continue watching / settings).
  return !!bg.querySelector('.vs-opts')
}

function pbLeavingPlayer() {
  if (pbActive.key) {
    pbFlushResume()
    pbActive = { key: '', channel: null, tech: null, video: null, attachedVideo: null, lastSave: 0, promptedKey: '', leftKey: '', onPlaying: null, onPause: null, onEnded: null, onMeta: null }
  }
  pbResetReconnect()
  pbApply = { key: '', at: 0, qualityDone: false, audioDone: false, subDone: false }
  pbAddons = { key: '', at: 0, aspectDone: false, buffersDone: false }
  pbHomeSig = ''
}

let pbLastPlayerPath = false
function pbTick() {
  let inPlayer = false
  try {
    inPlayer = isPlayer()
    if (inPlayer) {
      pbEnsureStyle()
      pbEnsureHud()
      pbSyncPlayer()
      pbLastPlayerPath = true
    } else {
      if (pbLastPlayerPath) pbLeavingPlayer()
      pbLastPlayerPath = false
    }
    pbTickSleep()
    ensurePlaybackRow()
    pbEnsureHomeResumeRow()
  } catch (err) {
    try { console.warn('[playback] tick', err) } catch { /* ignore */ }
  }
}

setInterval(pbTick, 500)
setTimeout(pbTick, 120)
setTimeout(pbTick, 700)

/* ------------------------------------------------------------------ *
 *  Android TV native bridge import/export (localStorage remains source of truth)
 * ------------------------------------------------------------------ */
window.__luciferPlaybackExport = function () {
  return JSON.stringify({ prefs: pbPrefs, resume: pbResume })
}
window.__luciferPlaybackImport = function (raw) {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!data || typeof data !== 'object') return false
    const p = data.prefs || data
    if (p && typeof p === 'object') {
      if (PB_QUALITIES[String(p.quality)]) pbPrefs.quality = String(p.quality)
      const ra = String(p.aspect || '')
      if (PB_ASPECTS[ra]) pbPrefs.aspect = ra
      else if (PB_ASPECT_ALIASES[ra]) pbPrefs.aspect = PB_ASPECT_ALIASES[ra]
      if (PB_SPEEDS.indexOf(Number(p.speed)) >= 0) pbPrefs.speed = Number(p.speed)
      if (p.subStyle && typeof p.subStyle === 'object') pbPrefs.subStyle = pbNormSubStyle(p.subStyle)
      const b = Number(p.bufferSec)
      if (b === 15 || b === 30 || b === 45 || b === 60) pbPrefs.bufferSec = b
      if (typeof p.autoReconnect === 'boolean') pbPrefs.autoReconnect = p.autoReconnect
      if (typeof p.sleepAt === 'number') pbPrefs.sleepAt = p.sleepAt > 0 ? p.sleepAt : 0
      if (p.audio && typeof p.audio === 'object') Object.keys(p.audio).forEach((k) => { if (typeof p.audio[k] === 'string') pbPrefs.audio[k] = p.audio[k] })
      if (p.subs && typeof p.subs === 'object') Object.keys(p.subs).forEach((k) => { if (typeof p.subs[k] === 'string') pbPrefs.subs[k] = p.subs[k] })
    }
    if (data.resume && typeof data.resume === 'object') {
      if (Array.isArray(data.resume)) data.resume.forEach((e) => { if (e && e.id) pbResumePut(e) })
      else Object.keys(data.resume).forEach((k) => { const e = data.resume[k]; if (e && (e.id || k)) pbResumePut(Object.assign({ id: k }, e)) })
    }
    if (data.resumeOne) pbResumePut(data.resumeOne)
    pbSavePrefs(); pbResumeSave()
    pbApply = { key: '', at: 0, qualityDone: false, audioDone: false, subDone: false }
    pbAddons.aspectDone = false; pbAddons.buffersDone = false
    pbHomeSig = ''
    if (isPlayer()) { pbApplyAspect(false); pbApplyBuffersToCurrent(); pbApplyTechPrefs(false); pbSyncHudLabels() }
    pbTick()
    return true
  } catch { return false }
}

window.__luciferPlayback = {
  prefs: () => JSON.parse(JSON.stringify(pbPrefs)),
  setPrefs: (next) => { window.__luciferPlaybackImport({ prefs: next || {} }); return pbPrefs },
  resume: () => pbResumeList(),
  clearResume: (id) => { if (id) pbResumeRemove(id); else { pbResume = {}; pbResumeSave() }; pbHomeSig = ''; pbTick(); return pbResumeList() },
  openSettings: () => pbOpenBufferDialog(),
  openQuality: () => pbOpenQualityDialog(),
  openAudio: () => pbOpenAudioDialog(),
  openSubtitles: () => pbOpenSubtitleDialog(),
  openAspect: () => pbOpenAspectDialog(),
  openSleep: () => pbOpenSleepDialog(),
  apply: () => { pbApplyAspect(false); pbApplyBuffersToCurrent(); pbApply.qualityDone = false; pbApply.audioDone = false; pbApply.subDone = false; pbApplyTechPrefs(false); pbSyncHudLabels(); return true },
  export: () => window.__luciferPlaybackExport(),
  import: (data) => window.__luciferPlaybackImport(data),
  _test: {
    bridge: pbBridge,
    video: pbPlayerVideo,
    tech: pbPlayerTech,
    audioList: () => pbAudioList(pbPlayerTech()),
    textList: () => pbTextList(pbPlayerTech()),
    pickHls: pbPickHlsLevel,
    pickShaka: pbPickShakaVariant,
    reconnect: pbStartReconnect,
    bannerVisible: () => !!(pbBannerEl && document.contains(pbBannerEl) && !pbBannerEl.classList.contains('hide')),
    leave: pbLeavingPlayer,
    flushResume: pbFlushResume,
  },
}

/* Wrap failover first-frame callback (health section is injected before this). */
try {
  const prevOk = window.__luciferFailoverOk
  window.__luciferFailoverOk = function (channel) {
    try { pbOnFirstFrame() } catch { /* ignore */ }
    if (typeof prevOk === 'function') { try { prevOk(channel) } catch { /* ignore */ } }
  }
} catch { /* ignore */ }

  /* LUCIFER_PLAYBACK_END */
  /* LUCIFER_SEARCH_BEGIN */
/* ------------------------------------------------------------------ *
 *  Powerful Search + Filters + Favourites folders / custom groups /
 *  channel hide + manual channel order (TV / Desktop web overlay).
 *  Re-registers the compiled "search" and "favs" screens.
 * ------------------------------------------------------------------ */
const SL_KEY = 'vistaar.desktop.library.v1'
function slRead() {
  const d = { folders: [], groups: [], hidden: [], order: [] }
  try {
    const raw = JSON.parse(localStorage.getItem(SL_KEY) || '{}')
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.folders)) d.folders = raw.folders.filter((f) => f && f.id && typeof f.name === 'string').map((f) => ({ id: String(f.id), name: String(f.name).slice(0, 40), ids: Array.isArray(f.ids) ? f.ids.map(String) : [] }))
      if (Array.isArray(raw.groups)) d.groups = raw.groups.filter((f) => f && f.id && typeof f.name === 'string').map((f) => ({ id: String(f.id), name: String(f.name).slice(0, 40), ids: Array.isArray(f.ids) ? f.ids.map(String) : [] }))
      if (Array.isArray(raw.hidden)) d.hidden = raw.hidden.map(String)
      if (Array.isArray(raw.order)) d.order = raw.order.map(String)
    }
  } catch { /* ignore */ }
  return d
}
let slData = slRead()
function slSave() { try { localStorage.setItem(SL_KEY, JSON.stringify(slData)) } catch { /* ignore */ } slDomSig = '' }
function slNewId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }
function slHidden(id) { return slData.hidden.indexOf(String(id)) >= 0 }
function slSetHidden(id, hide) {
  id = String(id)
  const i = slData.hidden.indexOf(id)
  if (hide && i < 0) slData.hidden.push(id)
  if (!hide && i >= 0) slData.hidden.splice(i, 1)
  slSave()
}
function slRank() {
  const m = {}
  for (let i = 0; i < slData.order.length; i++) m[slData.order[i]] = i
  return m
}
function slSortIds(ids) {
  const rank = slRank()
  return ids.slice().sort((a, b) => {
    const ra = rank[a] === undefined ? 1e9 : rank[a], rb = rank[b] === undefined ? 1e9 : rank[b]
    if (ra !== rb) return ra - rb
    return String(a).localeCompare(String(b))
  })
}
function slFindFolder(id) { return slData.folders.find((f) => f.id === id) || null }
function slFindGroup(id) { return slData.groups.find((f) => f.id === id) || null }
function slRemoveFromFolders(id) {
  let changed = false
  slData.folders.forEach((f) => { const i = f.ids.indexOf(id); if (i >= 0) { f.ids.splice(i, 1); changed = true } })
  if (changed) slSave()
}

/* ---------- generic channel metadata (shared by search + library) ---------- */
function scInferLanguage(name, lg) {
  const raw = String(lg || '').trim()
  if (raw) return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()
  const s = String(name || '').toLowerCase()
  const pairs = [
    ['hindi', 'Hindi'], ['tamil', 'Tamil'], ['telugu', 'Telugu'], ['malayalam', 'Malayalam'],
    ['kannada', 'Kannada'], ['marathi', 'Marathi'], ['bengali', 'Bengali'], ['bangla', 'Bengali'],
    ['gujarati', 'Gujarati'], ['punjabi', 'Punjabi'], ['urdu', 'Urdu'], ['odia', 'Odia'],
    ['oriya', 'Odia'], ['assamese', 'Assamese'], ['nepali', 'Nepali'], ['bhojpuri', 'Bhojpuri'],
    ['english', 'English'], ['french', 'French'],
    ['pravah', 'Marathi'], ['zee talkies', 'Marathi'], ['zee marathi', 'Marathi'], ['sony marathi', 'Marathi'], ['colors marathi', 'Marathi'], ['abp majha', 'Marathi'], ['tv9 marathi', 'Marathi'], ['saam', 'Marathi'],
    ['jalsha', 'Bengali'], ['zee bangla', 'Bengali'], ['colors bangla', 'Bengali'], ['sony aath', 'Bengali'], ['abp ananda', 'Bengali'], ['kolkata', 'Bengali'], ['24 ghanta', 'Bengali'], ['ruposhi', 'Bengali'], ['sangeet bangla', 'Bengali'],
    ['sun tv', 'Tamil'], ['sun music', 'Tamil'], ['sun news', 'Tamil'], ['vijay', 'Tamil'], ['zee tamil', 'Tamil'], ['colors tamil', 'Tamil'], ['ktv', 'Tamil'], ['jaya', 'Tamil'], ['polimer', 'Tamil'], ['thanthi', 'Tamil'], ['puthiya', 'Tamil'], ['news7', 'Tamil'], ['vasanth', 'Tamil'], ['kalaignar', 'Tamil'], ['chithiram', 'Tamil'], ['captain', 'Tamil'], ['imayam', 'Tamil'], ['peppers', 'Tamil'], ['mega tv', 'Tamil'], ['sirippoli', 'Tamil'], ['adithya', 'Tamil'],
    ['gemini', 'Telugu'], ['star maa', 'Telugu'], ['zee telugu', 'Telugu'], ['colors telugu', 'Telugu'], ['etv telugu', 'Telugu'], ['abn', 'Telugu'], ['tv9 telugu', 'Telugu'], ['sakshi', 'Telugu'], ['t news', 'Telugu'], ['v6 news', 'Telugu'], ['tv5', 'Telugu'], ['bhakti', 'Telugu'], ['svbc', 'Telugu'], ['vanitha', 'Telugu'], ['suma', 'Telugu'], ['kushi', 'Telugu'],
    ['asianet', 'Malayalam'], ['surya', 'Malayalam'], ['flowers', 'Malayalam'], ['mazhavil', 'Malayalam'], ['kairali', 'Malayalam'], ['amrita', 'Malayalam'], ['manorama', 'Malayalam'], ['kaumudy', 'Malayalam'], ['jeevan', 'Malayalam'], ['shalom', 'Malayalam'],
    ['udaya', 'Kannada'], ['zee kannada', 'Kannada'], ['colors kannada', 'Kannada'], ['star suvarna', 'Kannada'], ['kasthuri', 'Kannada'], ['suvarna', 'Kannada'], ['praja', 'Kannada'], ['digvijaya', 'Kannada'],
    ['pitaara', 'Punjabi'], ['chardikala', 'Punjabi'], ['zee punjabi', 'Punjabi'], ['ptc', 'Punjabi'], ['5aab', 'Punjabi'], ['chandigarh', 'Punjabi'],
    ['colors gujarati', 'Gujarati'], ['sandesh', 'Gujarati'], ['abp asmita', 'Gujarati'],
    ['tarang', 'Odia'], ['zee odisha', 'Odia'], ['kanak', 'Odia'], ['otv', 'Odia'], ['nandighosha', 'Odia'],
  ]
  for (let i = 0; i < pairs.length; i++) if (s.indexOf(pairs[i][0]) >= 0) return pairs[i][1]
  return 'Unknown'
}
function scCountryName(raw) {
  const k = String(raw || '').trim().toLowerCase()
  if (!k) return ''
  const map = { in: 'India', ind: 'India', india: 'India', us: 'United States', usa: 'United States', 'united states': 'United States', gb: 'United Kingdom', uk: 'United Kingdom', 'united kingdom': 'United Kingdom', pk: 'Pakistan', pakistan: 'Pakistan', bd: 'Bangladesh', bangladesh: 'Bangladesh', np: 'Nepal', nepal: 'Nepal', lk: 'Sri Lanka', 'sri lanka': 'Sri Lanka', ae: 'United Arab Emirates', 'united arab emirates': 'United Arab Emirates', sg: 'Singapore', singapore: 'Singapore', my: 'Malaysia', malaysia: 'Malaysia', ca: 'Canada', canada: 'Canada', au: 'Australia', australia: 'Australia', sa: 'Saudi Arabia', 'saudi arabia': 'Saudi Arabia' }
  if (map[k]) return map[k]
  return raw.length <= 3 ? raw.toUpperCase() : String(raw).trim()
}
function scCountryOf(ch, lang) {
  const explicit = scCountryName(ch && (ch.__country || ch.country))
  if (explicit) return explicit
  const l = String(lang || '').toLowerCase()
  if (['hindi', 'bengali', 'tamil', 'telugu', 'malayalam', 'kannada', 'marathi', 'gujarati', 'punjabi', 'urdu', 'odia', 'assamese', 'nepali', 'bhojpuri'].indexOf(l) >= 0) return 'India'
  if (l === 'english') {
    const s = String((ch && ch.name) || '').toLowerCase() + ' ' + String((ch && ch.url) || '').toLowerCase()
    if (/india|indian|ndtv|aaj|zee|star|sony|colors|news18|republic|times now|mirror now|jiotv|wion|cnbc|firstpost/.test(s)) return 'India'
  }
  return 'Other'
}
function scIsVod(ch) {
  if (!ch) return false
  if (ch.__vod || ch.vod) return true
  const u = String(ch.url || '').toLowerCase().split('?')[0]
  if (/\.(mp4|m4v|webm|mov|mkv)$/.test(u)) return true
  const cat = String(ch.category || ch.cat || '').toLowerCase()
  return /(^|\b)(vod|video on demand)(\b|$)/.test(cat)
}
function scQualityOf(ch) {
  const s = (String(ch.name || '') + ' ' + String(ch.url || '')).toLowerCase()
  if (/4k|uhd|2160|ultra hd/.test(s)) return '4K'
  if (ch.hd || /\bhd\b|fhd|1080|720|hd\+/.test(String(ch.name || '').toLowerCase())) return 'HD'
  return 'SD'
}
function scSourceList() {
  const out = [{ id: 'free', name: 'Free TV' }]
  try {
    const list = window.__vistaarSourceApi && window.__vistaarSourceApi.list ? window.__vistaarSourceApi.list() : []
    list.forEach((s) => { if (s && s.id) out.push({ id: String(s.id), name: String(s.name || s.id) }) })
  } catch { /* ignore */ }
  return out
}
function scSourcesOf(ch) {
  const out = []
  const ids = ch.__srcIds || (ch.__srcMap ? Object.keys(ch.__srcMap) : [])
  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i] === 'base' ? 'free' : ids[i])
    if (out.indexOf(id) < 0) out.push(id)
  }
  if (!out.length && ch.url) out.push('free')
  if (out.length && ch.url && out.indexOf('free') < 0 && (!ids.length || ids.indexOf('base') >= 0)) out.push('free')
  return out
}
let scMetaCacheAt = 0
let scMetaCache = null
let scMetaCacheSig = ''
function scMetaSignature() {
  const v = window.__v
  if (!v) return ''
  let sig = ''
  try { const c = v.Catalog; sig += (c.all ? c.all.length : 0) + ':' + (c.playable ? c.playable.size : 0) + ':' + (c.scanned || 0) } catch (e) { /* ignore */ }
  try {
    const f = v.Free
    const ch = f.channels || []
    const first = ch[0], last = ch[ch.length - 1]
    sig += '|' + ch.length + '|' + String(f.srcSel || '') + '|' + Object.keys(f.sources || {}).join(',') +
      '|' + (first ? String(first.id) + String(first.url || '') : '') +
      '|' + (last ? String(last.id) + String(last.url || '') : '')
  } catch (e) { /* ignore */ }
  try {
    const keys = ['favs', 'langs', 'genres', 'msSource', 'vistaar.desktop.sources.v1', 'vistaar.desktop.library.v1', 'vistaar.desktop.profiles.v1']
    for (const k of keys) { const x = localStorage.getItem(k); sig += '|' + (x ? x.length + ':' + x.slice(0, 180) + ':' + x.slice(-90) : '') }
  } catch (e) { /* ignore */ }
  return sig
}
function scBuildMetas() {
  const v = window.__v
  if (!v) return { metas: [], byId: {}, list: [] }
  const nowMs = Date.now()
  const sig = scMetaSignature()
  if (scMetaCache && sig === scMetaCacheSig && nowMs - scMetaCacheAt < 6000) return scMetaCache
  const byId = {}
  const list = []
  const catHint = {}
  function add(arr, hint) {
    if (!Array.isArray(arr)) return
    for (let i = 0; i < arr.length; i++) {
      const ch = arr[i]
      if (!ch || !ch.id) continue
      const id = String(ch.id)
      if (hint && !catHint[id]) catHint[id] = hint
      if (!byId[id]) { byId[id] = ch; list.push(ch) }
      else if (!byId[id].__srcMap && ch.__srcMap) { byId[id] = ch }
    }
  }
  try { add(v.Catalog.playableChannels()) } catch { /* ignore */ }
  try { add(v.Free.shown) } catch { /* ignore */ }
  try { add(v.Catalog.favourites()) } catch { /* ignore */ }
  try {
    const secs = v.homeSections ? v.homeSections() : []
    secs.forEach((s) => add(s.list, s.name))
  } catch { /* ignore */ }
  const srcList = scSourceList()
  const srcNames = {}
  srcList.forEach((s) => { srcNames[s.id] = s.name })
  const metas = list.map((ch) => {
    const id = String(ch.id)
    const name = String(ch.name || 'Channel')
    const lang = scInferLanguage(name, ch.lg || ch.__language || ch.language || '')
    let cat = catHint[id] || ''
    if (!cat) {
      if (typeof ch.category === 'string' && ch.category) cat = ch.category
      else if (typeof ch.cat === 'string' && ch.cat) cat = ch.cat
      else {
        try {
          const c = v.Free && v.Free.catName ? v.Free.catName(ch.lang) : ''
          if (c && c !== 'Free') cat = c
        } catch { /* ignore */ }
      }
    }
    if (!cat) cat = 'General'
    const sources = scSourcesOf(ch)
    const isFav = !!(v.Catalog && v.Catalog.isFav && v.Catalog.isFav(id))
    const country = scCountryOf(ch, lang)
    const quality = scQualityOf(ch)
    const vod = scIsVod(ch)
    let blocked = false
    try {
      if (window.__luciferFamily && typeof window.__luciferFamily.isBlockedParts === 'function') {
        blocked = window.__luciferFamily.isBlockedParts({ name: name, category: cat, language: lang, sources: sources })
      }
    } catch { /* ignore */ }
    return {
      ch, id, name, language: lang, category: cat,
      country: country,
      quality: quality,
      vod: vod,
      sources, blocked: blocked,
      sourceNames: sources.map((x) => srcNames[x] || x),
      fav: isFav,
      hidden: slHidden(id) || blocked,
      hay: (name + ' ' + cat + ' ' + lang + ' ' + country + ' ' + sources.map((x) => srcNames[x] || x).join(' ') + ' ' + (vod ? 'vod movie video' : 'live tv channel')).toLowerCase(),
    }
  })
  const result = { metas, byId, list }
  scMetaCache = result
  scMetaCacheSig = sig
  scMetaCacheAt = nowMs
  return result
}
window.__luciferInvalidateMetas = function () { scMetaCache = null; scMetaCacheSig = ''; scMetaCacheAt = 0 }
function scAllChannelObjects() {
  const d = scBuildMetas()
  return d.metas.map((m) => m.ch)
}

/* ---------- shared styles ---------- */
function scEnsureStyle() {
  if (document.getElementById('vs-search-style')) return
  const st = document.createElement('style')
  st.id = 'vs-search-style'
  st.textContent = [
    '.vs-search-screen,.vs-lib-screen{padding:0!important;overflow:hidden!important;background:var(--bg)!important;color:var(--text)}',
    'html[data-vs-theme="light"] .vs-lib-side-item.on{background:rgba(31,111,229,.12);border-color:rgba(31,111,229,.45);color:#0c4da8}',
    'html[data-vs-theme="light"] .vs-sc-fchip.on{background:rgba(31,111,229,.13);border-color:rgba(31,111,229,.5);color:#0c4da8}',
    'html[data-vs-theme="light"] .vs-sc-tab.on{background:rgba(154,95,0,.13);border-color:rgba(154,95,0,.45);color:#7a4b00}',
    'html[data-vs-theme="light"] .vs-sc-logo{background:rgba(12,18,28,.06)}',
    '.vs-sc-head,.vs-lib-head{height:126px;padding:24px 54px 0;display:flex;align-items:center;gap:18px;box-sizing:border-box}',
    '.vs-sc-back,.vs-lib-back{height:56px;padding:0 20px;border-radius:16px;background:var(--fill);color:var(--text);display:flex;align-items:center;gap:8px;font-size:20px;font-weight:600;cursor:pointer;flex:none}',
    '.vs-sc-title,.vs-lib-title{font-size:40px;font-weight:700;letter-spacing:-.02em;white-space:nowrap;flex:none}',
    '.vs-sc-qwrap{flex:1;display:flex;align-items:center;gap:12px;height:64px;border-radius:20px;background:var(--surface2);border:1px solid var(--hair);padding:0 10px 0 22px;min-width:0}',
    '.vs-sc-qwrap input{flex:1;min-width:0;height:56px;background:transparent;border:0;outline:0;color:var(--text);font-size:26px;font-weight:600;letter-spacing:-.01em}',
    '.vs-sc-qwrap input::placeholder{color:var(--muted);font-weight:500}',
    '.vs-sc-clearbtn,.vs-sc-kbbtn,.vs-sc-go{flex:none;height:44px;line-height:44px;padding:0 16px;border-radius:13px;background:var(--fill);color:var(--text);font-size:17px;font-weight:600;cursor:pointer;white-space:nowrap}',
    '.vs-sc-go{background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018}',
    '.vs-sc-filters{display:flex;align-items:center;gap:10px;padding:14px 54px 6px;flex-wrap:wrap}',
    '.vs-sc-fchip,.vs-sc-tab{height:44px;line-height:42px;padding:0 18px;border-radius:22px;background:var(--fill);border:1px solid var(--hair);color:var(--text);font-size:17px;font-weight:600;cursor:pointer;white-space:nowrap;box-sizing:border-box}',
    '.vs-sc-fchip.on{background:rgba(56,232,255,.2);border-color:rgba(56,232,255,.6);color:#bdf6ff}',
    '.vs-sc-fchip.focus,.vs-sc-tab.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-sc-tabs{display:flex;align-items:center;gap:10px;padding:10px 54px 12px}',
    '.vs-sc-tab.on{background:rgba(245,184,61,.2);border-color:rgba(245,184,61,.55);color:#ffe2a3}',
    '.vs-sc-tab.focus{background:#fff;color:#0a0d12}',
    '.vs-sc-summary{margin-left:auto;font-size:16px;color:var(--muted);white-space:nowrap}',
    '.vs-sc-osk{margin:0 54px 8px;padding:10px 12px;border-radius:16px;background:var(--surface2);border:1px solid var(--hair)}',
    '.vs-sc-osk.hide{display:none}',
    '.vs-sc-oskrow{display:flex;justify-content:center;gap:6px;margin-bottom:6px}',
    '.vs-sc-oskrow:last-child{margin-bottom:0}',
    '.vs-sc-key{min-width:52px;height:40px;line-height:40px;padding:0 8px;border-radius:10px;background:var(--fill);color:var(--text);font-size:18px;font-weight:600;text-align:center;cursor:pointer;box-sizing:border-box}',
    '.vs-sc-key.wide{min-width:110px}',
    '.vs-sc-key.focus{background:#fff;color:#0a0d12}',
    '.vs-sc-results{position:absolute;left:54px;right:54px;top:314px;bottom:30px;overflow-y:auto;padding:4px 6px 40px 2px}',
    '.vs-sc-results.with-osk{top:520px}',
    '.vs-sc-empty{padding:36px 12px;font-size:21px;color:var(--muted);line-height:1.45}',
    '.vs-sc-sechead{display:flex;align-items:baseline;gap:12px;margin:20px 0 12px;font-size:25px;font-weight:700;color:var(--text)}',
    '.vs-sc-sechead span{font-size:16px;color:var(--muted);font-weight:500}',
    '.vs-sc-grid{display:flex;flex-wrap:wrap;gap:16px}',
    '.vs-sc-card{width:420px;min-height:116px;border-radius:20px;background:var(--surface2);border:1px solid var(--hair);display:flex;align-items:center;gap:14px;padding:14px 16px;box-sizing:border-box;cursor:pointer;position:relative}',
    '.vs-sc-card.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-sc-card.focus .vs-sc-cmeta,.vs-sc-card.focus .vs-sc-csrc{color:#414957}',
    '.vs-sc-logo{width:62px;height:62px;flex:none;border-radius:16px;background:rgba(255,255,255,.08);overflow:hidden;display:flex;align-items:center;justify-content:center}',
    '.vs-sc-logo .logo{width:58px!important;height:58px!important;font-size:18px}',
    '.vs-sc-cmain{flex:1;min-width:0}',
    '.vs-sc-cname{font-size:20px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-cmeta{font-size:14px;color:var(--text2);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-csrc{font-size:12px;color:var(--muted);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-badges{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}',
    '.vs-sc-b{font-size:11px;font-weight:800;letter-spacing:.06em;padding:3px 8px;border-radius:10px;background:rgba(56,232,255,.16);color:#9ceeff}',
    '.vs-sc-b.gold{background:rgba(245,184,61,.2);color:#ffd98a}',
    '.vs-sc-b.bad{background:rgba(255,95,95,.22);color:#ffb3b3}',
    '.vs-sc-fav{position:absolute;right:10px;top:8px;font-size:18px;color:#f5b83d;cursor:pointer;padding:4px}',
    '.vs-sc-epgrow,.vs-lib-row{display:flex;align-items:center;gap:14px;padding:13px 16px;border-radius:16px;background:var(--surface2);border:1px solid var(--hair);margin-bottom:9px;cursor:pointer}',
    '.vs-sc-epgrow.focus,.vs-lib-row.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-sc-epgrow .r-main,.vs-lib-main{flex:1;min-width:0}',
    '.vs-sc-epgrow .r-title,.vs-lib-name{font-size:19px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-epgrow .r-sub,.vs-lib-meta{font-size:14px;color:var(--text2);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-epgrow.focus .r-sub,.vs-lib-row.focus .vs-lib-meta{color:#4a5360}',
    '.vs-sc-epgrow .r-time{font-size:14px;color:var(--text2);white-space:nowrap;flex:none}',
    '.vs-sc-more{font-size:14px;color:var(--muted);padding:6px 4px 18px}',
    /* library screen */
    '.vs-lib-head .spacer{flex:1}',
    '.vs-lib-btn{height:48px;line-height:46px;padding:0 18px;border-radius:14px;background:var(--fill);border:1px solid var(--hair);color:var(--text);font-size:18px;font-weight:600;cursor:pointer;white-space:nowrap;box-sizing:border-box}',
    '.vs-lib-btn.primary{background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018;border-color:transparent}',
    '.vs-lib-btn.danger{background:rgba(255,86,86,.18);border-color:rgba(255,86,86,.45);color:#ffc1c1}',
    '.vs-lib-btn.focus{background:#fff!important;color:#0a0d12!important;border-color:#fff!important}',
    '.vs-lib-layout{position:absolute;left:54px;right:54px;top:136px;bottom:28px;display:flex;gap:22px}',
    '.vs-lib-side{width:370px;flex:none;overflow-y:auto;padding-right:4px}',
    '.vs-lib-side-item{padding:13px 16px;border-radius:15px;background:var(--surface2);border:1px solid transparent;margin-bottom:8px;font-size:19px;font-weight:600;cursor:pointer;display:flex;justify-content:space-between;gap:10px;align-items:center}',
    '.vs-lib-side-item.on{background:rgba(56,232,255,.17);border-color:rgba(56,232,255,.5);color:#c4f7ff}',
    '.vs-lib-side-item.focus{background:#fff;color:#0a0d12}',
    '.vs-lib-side-item .n{font-size:14px;color:var(--muted);font-weight:500}',
    '.vs-lib-side-label{font-size:12px;letter-spacing:.12em;color:var(--muted);margin:18px 8px 8px;font-weight:700}',
    '.vs-lib-mainbox{flex:1;min-width:0;display:flex;flex-direction:column}',
    '.vs-lib-mainhead{display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;min-height:48px}',
    '.vs-lib-h{font-size:28px;font-weight:700;margin-right:8px;white-space:nowrap}',
    '.vs-lib-sub{font-size:15px;color:var(--muted);margin:0 0 12px}',
    '.vs-lib-list{flex:1;overflow-y:auto;padding:2px 6px 30px 2px}',
    '.vs-lib-row{cursor:default}',
    '.vs-lib-row .vs-sc-logo{width:48px;height:48px;border-radius:12px}',
    '.vs-lib-row .vs-sc-logo .logo{width:44px!important;height:44px!important;font-size:15px}',
    '.vs-lib-acts{display:flex;gap:8px;align-items:center;flex:none}',
    '.vs-lib-mini{height:36px;line-height:34px;padding:0 12px;border-radius:10px;background:var(--fill);border:1px solid var(--hair);font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap;color:var(--text);box-sizing:border-box}',
    '.vs-lib-mini.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-lib-mini.danger{background:rgba(255,86,86,.15);border-color:rgba(255,86,86,.35);color:#ffc1c1}',
    '.vs-lib-dialog{width:1160px!important;max-width:calc(100vw - 100px);max-height:920px;box-sizing:border-box;padding:28px 34px 24px!important;display:flex;flex-direction:column;overflow:hidden}',
    '.vs-lib-dialog h3{margin:0 0 8px!important;font-size:30px!important}',
    '.vs-lib-dlgsub{font-size:16px;color:var(--muted);margin:0 0 12px;line-height:1.4}',
    '.vs-lib-dlginput{width:100%;height:56px;border-radius:15px;background:var(--surface2);border:1px solid var(--hair);color:var(--text);font-size:21px;padding:0 18px;outline:0;box-sizing:border-box}',
    '.vs-lib-dlglist{flex:1;overflow-y:auto;margin-top:12px;min-height:120px;padding-right:4px}',
    '.vs-lib-dlgrow{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:13px;background:var(--surface2);margin-bottom:7px}',
    '.vs-lib-dlgrow .name{flex:1;font-size:18px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-lib-dlgrow .sub{font-size:13px;color:var(--muted);margin-top:2px}',
    '.vs-lib-dlgactions{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}',
    '.vs-lib-osk{margin-top:10px;padding:8px;border-radius:14px;background:var(--surface2);border:1px solid var(--hair)}',
    '.vs-lib-osk.hide{display:none}',
    '.vs-lib-page{display:flex;align-items:center;gap:10px;margin-left:auto}',
  ].join('\n')
  document.head.appendChild(st)
}

/* ---------- search screen ---------- */
let scState = { q: '', lang: '', cat: '', quality: '', source: '', country: '', favOnly: false, tab: 'all', epg: [], epgDone: true, epgBusy: false, epgScanned: 0, epgTotal: 0, epgHits: 0 }
let scScreen = null
let scInput = null
let scRoot = null
let scOskOpen = false
let scDebounce = 0
let scEpgToken = 0
let scCurrent = { channels: [], vods: [], all: [], metas: [] }

function scOptionsList(values, allLabel, labeler) {
  const out = [{ value: '', label: allLabel || 'All', desc: '' }]
  values.forEach((v) => out.push({ value: String(v), label: labeler ? labeler(v) : String(v), desc: '' }))
  return out
}
function scPickFilter(title, subtitle, options, current, onPick) {
  openOptionDialog(title, subtitle || '', options, current, (v) => {
    onPick(v)
    scState.epg = []; scState.epgDone = true; scState.epgBusy = false
    scRenderFiltersAndTabs()
    scRunSearch(true)
  })
}
function scFilterChipsHtml() {
  const all = scBuildMetas().metas
  const langs = []; const cats = []; const countries = []
  all.forEach((m) => { if (langs.indexOf(m.language) < 0) langs.push(m.language); if (cats.indexOf(m.category) < 0) cats.push(m.category); if (countries.indexOf(m.country) < 0) countries.push(m.country) })
  langs.sort(); cats.sort(); countries.sort()
  scState._langs = langs; scState._cats = cats; scState._countries = countries
  const src = scSourceList()
  const srcName = scState.source ? ((src.find((s) => s.id === scState.source) || {}).name || 'Source') : 'All sources'
  const chips = [
    { key: 'favOnly', label: '★ Favourites only', on: !!scState.favOnly },
    { key: 'lang', label: 'Language: ' + (scState.lang || 'All'), on: !!scState.lang },
    { key: 'cat', label: 'Category: ' + (scState.cat || 'All'), on: !!scState.cat },
    { key: 'quality', label: 'Quality: ' + (scState.quality || 'Any'), on: !!scState.quality },
    { key: 'source', label: 'Source: ' + srcName, on: !!scState.source },
    { key: 'country', label: 'Country: ' + (scState.country || 'All'), on: !!scState.country },
    { key: 'clear', label: 'Reset filters', on: false },
  ]
  return chips.map((c) => '<div class="vs-sc-fchip' + (c.on ? ' on' : '') + '" data-f role="button" data-fchip="' + c.key + '">' + scEsc(c.label) + '</div>').join('')
}
function scEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) }
function scTabHtml() {
  const counts = { all: scCurrent.channels.length + scCurrent.vods.length + scState.epg.length, channels: scCurrent.channels.length, guide: scState.epg.length, vod: scCurrent.vods.length }
  const tabs = [['all', 'All'], ['channels', 'Channels'], ['guide', 'TV Guide'], ['vod', 'VOD']]
  let h = tabs.map((t) => '<div class="vs-sc-tab' + (scState.tab === t[0] ? ' on' : '') + '" data-f role="button" data-sctab="' + t[0] + '">' + t[1] + ' ' + counts[t[0]] + '</div>').join('')
  let sum = counts.channels + ' channels · ' + counts.guide + ' programmes · ' + counts.vod + ' VOD'
  if (scState.epgBusy) sum += ' · scanning guide ' + scState.epgScanned + '/' + scState.epgTotal
  return h + '<div class="vs-sc-summary">' + scEsc(sum) + '</div>'
}
function scOskHtml() {
  const rows = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ0123', '456789']
  let h = '<div class="vs-sc-osk' + (scOskOpen ? '' : ' hide') + '" id="vsScOsk">'
  rows.forEach((row) => {
    h += '<div class="vs-sc-oskrow">'
    for (let i = 0; i < row.length; i++) h += '<div class="vs-sc-key" data-f role="button" data-sk="' + row[i] + '">' + row[i] + '</div>'
    h += '</div>'
  })
  h += '<div class="vs-sc-oskrow"><div class="vs-sc-key wide" data-f role="button" data-sk="space">Space</div><div class="vs-sc-key wide" data-f role="button" data-sk="del">Backspace</div><div class="vs-sc-key wide" data-f role="button" data-sk="clear">Clear</div><div class="vs-sc-key wide" data-f role="button" data-sk="go">Search</div></div></div>'
  return h
}
function scOskMode() { return isTV || scOskOpen }
function scRenderFiltersAndTabs() {
  if (!scRoot) return
  const f = scRoot.querySelector('.vs-sc-filters')
  const t = scRoot.querySelector('.vs-sc-tabs')
  if (f) { f.innerHTML = scFilterChipsHtml(); scBindChips() }
  if (t) { t.innerHTML = scTabHtml(); scBindTabs() }
  const res = scRoot.querySelector('.vs-sc-results')
  if (res) res.classList.toggle('with-osk', scOskMode())
  const osk = scRoot.querySelector('#vsScOsk')
  if (osk) osk.classList.toggle('hide', !scOskMode())
  const kb = scRoot.querySelector('.vs-sc-kbbtn')
  if (kb) kb.textContent = scOskMode() ? 'Hide keyboard' : 'Keyboard'
}
function scSetQuery(q, fromInput) {
  scState.q = String(q == null ? '' : q).slice(0, 80)
  if (scInput && !fromInput && scInput.value !== scState.q) scInput.value = scState.q
  clearTimeout(scDebounce)
  scDebounce = setTimeout(() => { scRunSearch(true) }, 280)
}
function scBindChips() {
  if (!scRoot) return
  $$('.vs-sc-fchip', scRoot).forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const key = el.getAttribute('data-fchip')
      const all = scBuildMetas().metas
      const langs = []; const cats = []; const countries = []
      all.forEach((m) => { if (langs.indexOf(m.language) < 0) langs.push(m.language); if (cats.indexOf(m.category) < 0) cats.push(m.category); if (countries.indexOf(m.country) < 0) countries.push(m.country) })
      langs.sort(); cats.sort(); countries.sort()
      if (key === 'favOnly') { scState.favOnly = !scState.favOnly; scResetEpg(); scRenderFiltersAndTabs(); scRunSearch(true); return }
      if (key === 'clear') { scState.lang = ''; scState.cat = ''; scState.quality = ''; scState.source = ''; scState.country = ''; scState.favOnly = false; scResetEpg(); scRenderFiltersAndTabs(); scRunSearch(true); return }
      if (key === 'lang') scPickFilter('Language', 'Filter channels, VOD and guide results by language.', scOptionsList(langs, 'All languages'), scState.lang, (v) => { scState.lang = v })
      else if (key === 'cat') scPickFilter('Category', 'Filter by category.', scOptionsList(cats, 'All categories'), scState.cat, (v) => { scState.cat = v })
      else if (key === 'quality') scPickFilter('Quality', 'Filter HD / 4K / SD channels.', [{ value: '', label: 'Any quality' }, { value: '4K', label: '4K / UHD' }, { value: 'HD', label: 'HD & above' }, { value: 'SD', label: 'SD only' }], scState.quality, (v) => { scState.quality = v })
      else if (key === 'source') scPickFilter('Source', 'Filter by StreamBox source or Free TV.', scSourceList().map((s) => ({ value: s.id, label: s.name })), scState.source, (v) => { scState.source = v })
      else if (key === 'country') scPickFilter('Country', 'Filter by country.', scOptionsList(countries, 'All countries'), scState.country, (v) => { scState.country = v })
    })
  })
}
function scBindTabs() {
  if (!scRoot) return
  $$('[data-sctab]', scRoot).forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      scState.tab = el.getAttribute('data-sctab') || 'all'
      scRenderFiltersAndTabs()
      scRenderResults()
    })
  })
}
function scResetEpg() { scEpgToken++; scState.epg = []; scState.epgDone = true; scState.epgBusy = false; scState.epgScanned = 0; scState.epgTotal = 0 }
function scMatchesFilters(m) {
  if (m.hidden) return false
  if (scState.favOnly && !m.fav) return false
  if (scState.lang && m.language !== scState.lang) return false
  if (scState.cat && m.category !== scState.cat) return false
  if (scState.quality === '4K' && m.quality !== '4K') return false
  if (scState.quality === 'HD' && m.quality !== 'HD' && m.quality !== '4K') return false
  if (scState.quality === 'SD' && m.quality !== 'SD') return false
  if (scState.source && m.sources.indexOf(scState.source) < 0) return false
  if (scState.country && m.country !== scState.country) return false
  return true
}
function scQueryTokens() { return String(scState.q || '').toLowerCase().trim().split(/\s+/).filter(Boolean) }
function scMatchesQuery(m, tokens) {
  for (let i = 0; i < tokens.length; i++) if (m.hay.indexOf(tokens[i]) < 0) return false
  return true
}
function scEpgBase(filtered) {
  const out = []
  const seen = {}
  filtered.forEach((m) => {
    if (m.vod) return
    let eid = ''
    try { eid = window.__luciferEpgId ? String(window.__luciferEpgId(m.ch) || '') : '' } catch { /* ignore */ }
    if (!/^\d{1,4}$/.test(eid)) return
    if (seen[eid]) return
    seen[eid] = 1
    out.push({ m, eid })
  })
  return out
}
function scStartEpg(filtered, tokens) {
  const token = ++scEpgToken
  if (!tokens.length || !window.__luciferEpg || typeof window.__luciferEpg.load !== 'function') {
    scState.epg = []; scState.epgDone = true; scState.epgBusy = false; scState.epgScanned = 0; scState.epgTotal = 0
    return
  }
  const base = scEpgBase(filtered)
  scState.epg = []; scState.epgHits = 0; scState.epgScanned = 0; scState.epgTotal = base.length; scState.epgDone = base.length === 0; scState.epgBusy = base.length > 0
  if (!base.length) return
  let next = 0, done = 0, active = 0, finished = false
  const hits = []
  const CONC = 5
  function pump() {
    if (token !== scEpgToken || finished) return
    while (active < CONC && next < base.length) {
      const item = base[next++]
      active++
      Promise.resolve(window.__luciferEpg.load(item.m.ch, 0)).then((list) => {
        if (token !== scEpgToken) return
        if (Array.isArray(list)) {
          for (let i = 0; i < list.length; i++) {
            const p = list[i]
            if (!p) continue
            const hay = (String(p.title || '') + ' ' + String(p.desc || '')).toLowerCase()
            let ok = true
            for (let t = 0; t < tokens.length; t++) if (hay.indexOf(tokens[t]) < 0) { ok = false; break }
            if (ok) { hits.push({ channel: item.m.ch, meta: item.m, program: p }); if (hits.length > 200) hits.shift() }
          }
        }
      }).catch(() => {}).then(() => {
        if (token !== scEpgToken) return
        active--; done++
        scState.epgScanned = done; scState.epgHits = hits.length
        scState.epg = hits.slice().sort((a, b) => a.program.start - b.program.start)
        if (done === base.length) {
          finished = true; scState.epgBusy = false; scState.epgDone = true
          scRenderResults(true)
        } else {
          if (done % 6 === 0) scRenderResults(true)
          pump()
        }
      })
    }
  }
  pump()
  scRenderResults(true)
}
function scRunSearch(resetEpg) {
  if (!scRoot) return
  const data = scBuildMetas()
  const tokens = scQueryTokens()
  const filtered = data.metas.filter((m) => scMatchesFilters(m))
  const matched = tokens.length ? filtered.filter((m) => scMatchesQuery(m, tokens)) : filtered
  scCurrent = {
    metas: data.metas,
    all: data.list,
    channels: matched.filter((m) => !m.vod),
    vods: matched.filter((m) => m.vod),
    filtered,
  }
  if (resetEpg !== false) scStartEpg(filtered, tokens)
  scRenderFiltersAndTabs()
  scRenderResults()
}
function scMetaLine(m) { return m.category + '  ·  ' + m.language + '  ·  ' + m.country + '  ·  ' + m.quality }
function scCardHtml(m) {
  const badges = []
  if (m.vod) badges.push('<span class="vs-sc-b gold">VOD</span>')
  if (m.quality === '4K') badges.push('<span class="vs-sc-b gold">4K</span>')
  else if (m.quality === 'HD') badges.push('<span class="vs-sc-b">HD</span>')
  if (m.sources.indexOf('free') >= 0) badges.push('<span class="vs-sc-b">Free TV</span>')
  return '<div class="vs-sc-card" data-f role="button" data-scid="' + scEsc(m.id) + '">' +
    '<div class="vs-sc-logo">' + '</div>' +
    '<div class="vs-sc-cmain"><div class="vs-sc-cname">' + scEsc(m.name) + '</div>' +
    '<div class="vs-sc-cmeta">' + scEsc(scMetaLine(m)) + '</div>' +
    '<div class="vs-sc-csrc">' + scEsc(m.sourceNames.join(', ')) + '</div>' +
    '<div class="vs-sc-badges">' + badges.join('') + '</div></div>' +
    '<div class="vs-sc-fav" data-scfav="' + scEsc(m.id) + '" title="Favourite">' + (m.fav ? '★' : '☆') + '</div></div>'
}
function scEpgRowHtml(h) {
  const p = h.program || {}
  let time = ''
  try {
    const a = new Date(p.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const b = new Date(p.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    time = a + ' – ' + b
  } catch { time = '' }
  return '<div class="vs-sc-epgrow" data-f role="button" data-scepg="' + scEsc(h.meta.id) + '" data-scepgstart="' + Number(p.start || 0) + '">' +
    '<div class="r-main"><div class="r-title">' + scEsc(p.title || 'Programme') + '</div>' +
    '<div class="r-sub">' + scEsc(h.meta.name + (p.desc ? ' · ' + String(p.desc).slice(0, 110) : '')) + '</div></div>' +
    '<div class="r-time">' + scEsc(time) + '</div></div>'
}
function scRenderResults(light) {
  if (!scRoot) return
  const res = scRoot.querySelector('.vs-sc-results')
  if (!res) return
  const tab = scState.tab
  const tokens = scQueryTokens()
  let html = ''
  const qLabel = scState.q.trim() ? '“' + scState.q.trim() + '”' : 'your library'
  function section(title, count, body, hint) {
    return '<div class="vs-sc-sechead">' + scEsc(title) + ' <span>' + scEsc(hint || (count + (count === 1 ? ' result' : ' results'))) + '</span></div>' + body
  }
  if (tab === 'all' || tab === 'channels') {
    const list = scCurrent.channels
    if (list.length) {
      html += section('Channels', list.length, '<div class="vs-sc-grid">' + list.slice(0, 120).map(scCardHtml).join('') + '</div>' + (list.length > 120 ? '<div class="vs-sc-more">Showing first 120 of ' + list.length + ' channels. Add a filter or refine the search.</div>' : ''))
    } else if (tab === 'channels') {
      html += '<div class="vs-sc-empty">No channels match ' + scEsc(qLabel) + ' with these filters.</div>'
    }
  }
  if (tab === 'all' || tab === 'guide') {
    if (tokens.length) {
      const rows = scState.epg.slice(0, 80)
      let body = rows.map(scEpgRowHtml).join('')
      if (!rows.length && scState.epgBusy) body = '<div class="vs-sc-empty">Searching TV Guide… ' + scState.epgScanned + ' / ' + scState.epgTotal + ' EPG channels checked.</div>'
      else if (!rows.length) body = '<div class="vs-sc-empty">No matching programmes in today’s TV Guide for ' + scEsc(qLabel) + '.</div>'
      else {
        if (scState.epgBusy) body = '<div class="vs-sc-more">Searching guide… ' + scState.epgScanned + ' / ' + scState.epgTotal + ' checked, ' + scState.epgHits + ' found so far.</div>' + body
        if (scState.epg.length > 80) body += '<div class="vs-sc-more">Showing first 80 of ' + scState.epg.length + ' programme matches.</div>'
      }
      const hint = scState.epgBusy ? (scState.epgScanned + ' / ' + scState.epgTotal + ' checked') : (scState.epg.length + ' matches today')
      html += section('TV Guide', scState.epg.length, body, hint)
    } else if (tab === 'guide') {
      html += '<div class="vs-sc-empty">Type a programme, show, sport or news keyword above to search the TV Guide.</div>'
    }
  }
  if (tab === 'all' || tab === 'vod') {
    const list = scCurrent.vods
    if (list.length) {
      html += section('VOD & Movies', list.length, '<div class="vs-sc-grid">' + list.slice(0, 120).map(scCardHtml).join('') + '</div>' + (list.length > 120 ? '<div class="vs-sc-more">Showing first 120 of ' + list.length + ' videos.</div>' : ''))
    } else if (tab === 'vod') {
      html += '<div class="vs-sc-empty">No VOD titles match ' + scEsc(qLabel) + ' with these filters.</div>'
    }
  }
  if (!html) {
    if (!tokens.length && !scState.favOnly && !scState.lang && !scState.cat && !scState.quality && !scState.source && !scState.country) {
      html = '<div class="vs-sc-empty">Start typing to search channels, TV Guide programmes and VOD titles, or combine the filters above. Use the Favourites / folders screen to create collections, hide channels or reorder the list.</div>'
    } else if (!scCurrent.channels.length && !scCurrent.vods.length && !scState.epg.length && !scState.epgBusy) {
      html = '<div class="vs-sc-empty">No results for ' + scEsc(qLabel) + ' with the current filters. Try clearing a filter or searching a shorter keyword.</div>'
    }
  }
  res.innerHTML = html
  // logos
  try {
    const v = window.__v
    if (v && v.logoBox) {
      $$('.vs-sc-card', res).forEach((card) => {
        const id = card.getAttribute('data-scid')
        const meta = scCurrent.metas.find((m) => m.id === id)
        const box = card.querySelector('.vs-sc-logo')
        if (meta && box) { box.innerHTML = ''; box.appendChild(v.logoBox(meta.ch, 58)) }
      })
    }
  } catch { /* ignore */ }
  $$('[data-scid]', res).forEach((card) => {
    card.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const id = card.getAttribute('data-scid')
      scPlayChannel(id)
    })
  })
  $$('[data-scfav]', res).forEach((b) => {
    b.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const id = b.getAttribute('data-scfav')
      try { window.__v.Catalog.toggleFav(id) } catch { /* ignore */ }
      if (slHidden(id)) slSetHidden(id, false)
      scRunSearch(false)
    })
  })
  $$('[data-scepg]', res).forEach((row) => {
    row.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const id = row.getAttribute('data-scepg')
      const start = Number(row.getAttribute('data-scepgstart') || 0)
      const hit = scState.epg.find((h) => h.meta.id === id && Number((h.program || {}).start) === start)
      if (hit && window.__luciferEpg && typeof window.__luciferEpg.openProgram === 'function') {
        try { window.__luciferEpg.openProgram(hit.channel, hit.program); return } catch { /* ignore */ }
      }
      scPlayChannel(id)
    })
  })
}
function scPlayChannel(id) {
  const meta = scCurrent.metas.find((m) => m.id === id)
  if (!meta || meta.blocked || !window.__v || !window.__v.App) return
  const chs = scCurrent.metas.filter((m) => !m.hidden && !m.blocked).map((m) => m.ch)
  if (chs.indexOf(meta.ch) < 0) chs.unshift(meta.ch)
  window.__v.App.go('player', { id, chs, list: 'jio', from: { name: 'search', params: {} } })
}
function searchScreen(params) {
  scEnsureStyle()
  if (params && typeof params.q === 'string') {
    scState.q = params.q.slice(0, 80)
    scState.tab = 'all'
    scState.epg = []; scState.epgDone = true; scState.epgBusy = false
  }
  scRoot = document.createElement('div')
  scRoot.className = 'screen vs-search-screen'
  const voiceBridge = !!(window.AndroidTV && typeof window.AndroidTV.startVoiceSearch === 'function')
  scRoot.innerHTML =
    '<div class="vs-sc-head">' +
      '<div class="vs-sc-back" data-f role="button" id="vsScBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + 'Home</div>' +
      '<div class="vs-sc-title">Powerful Search</div>' +
      '<div class="vs-sc-qwrap"><input id="vsScInput" type="text" maxlength="80" autocomplete="off" spellcheck="false" placeholder="Search channels, programmes, VOD, sports, news…">' +
        '<div class="vs-sc-clearbtn" data-f role="button" id="vsScClear">Clear</div>' +
        (voiceBridge ? '<div class="vs-sc-kbbtn" data-f role="button" id="vsScVoice" title="Voice search">Voice</div>' : '') +
        '<div class="vs-sc-kbbtn" data-f role="button" id="vsScKb">Keyboard</div>' +
        '<div class="vs-sc-go" data-f role="button" id="vsScGo">Search</div></div>' +
    '</div>' +
    '<div class="vs-sc-filters"></div>' +
    '<div class="vs-sc-tabs"></div>' +
    scOskHtml() +
    '<div class="vs-sc-results"></div>'
  scInput = scRoot.querySelector('#vsScInput')
  scInput.value = scState.q || ''
  scInput.addEventListener('input', () => scSetQuery(scInput.value, true))
  scInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(scDebounce); scRunSearch(true) }
    if (ev.key === 'Escape') { try { scInput.blur() } catch { /* ignore */ } }
    ev.stopPropagation()
  })
  scRoot.querySelector('#vsScBack').addEventListener('click', () => { try { window.__v.App.go('home') } catch { /* ignore */ } })
  scRoot.querySelector('#vsScClear').addEventListener('click', () => { scState.q = ''; if (scInput) { scInput.value = ''; try { scInput.focus() } catch { /* ignore */ } } scSetQuery('', true) })
  scRoot.querySelector('#vsScGo').addEventListener('click', () => { clearTimeout(scDebounce); scRunSearch(true) })
  const voiceBtn = scRoot.querySelector('#vsScVoice')
  if (voiceBtn) voiceBtn.addEventListener('click', () => {
    try { window.AndroidTV.startVoiceSearch() } catch { /* ignore */ }
  })
  scRoot.querySelector('#vsScKb').addEventListener('click', () => {
    scOskOpen = !scOskOpen
    const osk = scRoot.querySelector('#vsScOsk')
    if (osk) osk.classList.toggle('hide', !scOskOpen)
    const res = scRoot.querySelector('.vs-sc-results')
    if (res) res.classList.toggle('with-osk', isTV || scOskOpen)
    scRoot.querySelector('#vsScKb').textContent = (isTV || scOskOpen) ? 'Hide keyboard' : 'Keyboard'
    if (isTV && scOskOpen) { const first = scRoot.querySelector('#vsScOsk .vs-sc-key'); if (first && window.__v.focus) window.__v.focus(first) }
  })
  $$('[data-sk]', scRoot).forEach((key) => {
    key.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const k = key.getAttribute('data-sk')
      if (k === 'go') { clearTimeout(scDebounce); scRunSearch(true); return }
      if (k === 'clear') { scSetQuery('', false); return }
      if (k === 'del') { scSetQuery((scState.q || '').slice(0, -1), false); return }
      if (k === 'space') { scSetQuery((scState.q || '') + ' ', false); return }
      scSetQuery((scState.q || '') + k, false)
    })
  })
  scOskOpen = false
  const osk = scRoot.querySelector('#vsScOsk')
  if (osk) osk.classList.add('hide')
  scBindChips(); scBindTabs()
  const screen = {
    el: scRoot,
    mount() {
      try {
        const res = scRoot.querySelector('.vs-sc-results')
        if (res) res.classList.toggle('with-osk', isTV)
        if (isTV) { const oskEl = scRoot.querySelector('#vsScOsk'); if (oskEl) oskEl.classList.remove('hide'); scRoot.querySelector('#vsScKb').textContent = 'Hide keyboard' }
        const firstFocus = scRoot.querySelector('.vs-sc-fchip') || scRoot.querySelector('#vsScBack')
        if (firstFocus && window.__v && window.__v.focus) window.__v.focus(firstFocus)
      } catch { /* ignore */ }
      scRunSearch(true)
    },
    unmount() {
      clearTimeout(scDebounce)
      scEpgToken++
      scRoot = null; scInput = null; scScreen = null
    },
    onBack() {
      try { if (scInput) scInput.blur() } catch { /* ignore */ }
      try { window.__v.App.go('home') } catch { /* ignore */ }
      return true
    },
    onKey() { return false },
  }
  scScreen = screen
  return screen
}

/* ------------------------------------------------------------------ *
 *  Favourites folders, custom groups, hidden channels and reorder
 * ------------------------------------------------------------------ */
let slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }
let slRoot = null
let slModal = null
let slModalReturnFocus = null

function slChannelMetas() { return scBuildMetas() }
function slMetaById(id) { const d = scBuildMetas(); return d.metas.find((m) => m.id === id) || null }
function slCloseModal(restore) {
  const m = slModal
  const returnFocus = slModalReturnFocus
  slModalReturnFocus = null
  if (!m) return
  try { if (typeof m.__cleanup === 'function') m.__cleanup() } catch { /* ignore */ }
  slModal = null
  try { if (m.bg && m.bg.parentNode) m.bg.parentNode.removeChild(m.bg) } catch { /* ignore */ }
  try { if (document.removeEventListener) document.removeEventListener('keydown', slModalKey, true) } catch { /* ignore */ }
  if (restore !== false) {
    try {
      const f = (slRoot && slRoot.querySelector('.vs-lib-side-item.on')) || returnFocus
      if (f && document.body.contains(f) && window.__v && window.__v.focus) window.__v.focus(f)
    } catch { /* ignore */ }
  }
}
function slModalKey(ev) {
  if (!slModal) return
  if (isBackEvent(ev)) {
    ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation()
    slCloseModal()
    return
  }
  if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation(); slCloseModal() }
}
function slOpenModal(build, returnFocus) {
  const prevFocus = returnFocus || document.querySelector('.focus') || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null)
  slCloseModal(false)
  slModalReturnFocus = prevFocus
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg'
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-lib-dialog'
  bg.appendChild(dlg)
  const screen = slRoot || document.getElementById('app')
  screen.appendChild(bg)
  bg.addEventListener('click', (ev) => { if (ev.target === bg) slCloseModal() })
  slModal = { bg, dlg }
  document.addEventListener('keydown', slModalKey, true)
  build(dlg, bg)
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
}
function slOskHtml(prefix) {
  const rows = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ0123', '456789']
  let h = '<div class="vs-lib-osk' + (isTV ? '' : ' hide') + '" data-slosk="' + prefix + '">'
  rows.forEach((row) => {
    h += '<div class="vs-sc-oskrow">'
    for (let i = 0; i < row.length; i++) h += '<div class="vs-sc-key" data-f role="button" data-slk="' + row[i] + '">' + row[i] + '</div>'
    h += '</div>'
  })
  h += '<div class="vs-sc-oskrow"><div class="vs-sc-key wide" data-f role="button" data-slk="space">Space</div><div class="vs-sc-key wide" data-f role="button" data-slk="del">Backspace</div><div class="vs-sc-key wide" data-f role="button" data-slk="clear">Clear</div></div></div>'
  return h
}
function slPrompt(title, initial, onSave) {
  slOpenModal((dlg) => {
    let value = initial || ''
    dlg.innerHTML = '<h3>' + scEsc(title) + '</h3>' +
      '<div class="vs-lib-dlgsub">Give this collection a short name (max 36 characters).</div>' +
      '<input class="vs-lib-dlginput" id="slPromptInput" type="text" maxlength="36" autocomplete="off" spellcheck="false" placeholder="Name">' +
      slOskHtml('prompt') +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="slPromptCancel">Cancel</div><div class="vs-lib-btn primary" data-f role="button" id="slPromptSave">Save</div></div>'
    const input = dlg.querySelector('#slPromptInput')
    input.value = value
    input.addEventListener('input', () => { value = input.value })
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); save() } ev.stopPropagation() })
    function sync() { if (input.value !== value) input.value = value }
    function save() {
      const v = String(value || '').trim()
      if (!v) { try { toast('Enter a name first') } catch { /* ignore */ } return }
      slCloseModal(false)
      onSave(v)
    }
    dlg.querySelector('#slPromptCancel').addEventListener('click', () => slCloseModal())
    dlg.querySelector('#slPromptSave').addEventListener('click', save)
    $$('[data-slk]', dlg).forEach((key) => {
      key.addEventListener('click', (ev) => {
        ev.preventDefault(); ev.stopPropagation()
        const k = key.getAttribute('data-slk')
        if (k === 'space') value += ' '
        else if (k === 'del') value = value.slice(0, -1)
        else if (k === 'clear') value = ''
        else value += k
        value = value.slice(0, 36); sync()
      })
    })
    setTimeout(() => {
      if (isTV) { const first = dlg.querySelector('[data-slk]'); if (first && window.__v.focus) window.__v.focus(first) }
      else { try { input.focus(); input.select() } catch { /* ignore */ } }
    }, 30)
  })
}
function slAddChannelsModal() {
  const kind = slUi.kind, id = slUi.id
  const coll = kind === 'folder' ? slFindFolder(id) : slFindGroup(id)
  if (!coll) return
  slOpenModal((dlg) => {
    let query = ''
    const title = (kind === 'folder' ? 'Add favourites to ' : 'Add channels to ') + coll.name
    dlg.innerHTML = '<h3>' + scEsc(title) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + (kind === 'folder' ? 'Choose from your favourites. Changes save immediately.' : 'Search all channels, then add or remove them from this group.') + '</div>' +
      '<input class="vs-lib-dlginput" id="slAddInput" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Filter channels…">' +
      slOskHtml('add') +
      '<div class="vs-lib-dlglist" id="slAddList"></div>' +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn primary" data-f role="button" id="slAddDone">Done</div></div>'
    const input = dlg.querySelector('#slAddInput')
    const listEl = dlg.querySelector('#slAddList')
    input.addEventListener('input', () => { query = input.value; renderList() })
    input.addEventListener('keydown', (ev) => ev.stopPropagation())
    $$('[data-slk]', dlg).forEach((key) => {
      key.addEventListener('click', (ev) => {
        ev.preventDefault(); ev.stopPropagation()
        const k = key.getAttribute('data-slk')
        if (k === 'space') query += ' '
        else if (k === 'del') query = query.slice(0, -1)
        else if (k === 'clear') query = ''
        else query += k
        query = query.slice(0, 60); input.value = query; renderList()
      })
    })
    function renderList() {
      const d = scBuildMetas()
      const q = query.trim().toLowerCase()
      let candidates = d.metas.filter((m) => !m.hidden)
      if (kind === 'folder') candidates = candidates.filter((m) => m.fav)
      if (q) { const toks = q.split(/\s+/); candidates = candidates.filter((m) => { for (let i = 0; i < toks.length; i++) if (m.hay.indexOf(toks[i]) < 0) return false; return true }) }
      candidates.sort((a, b) => a.name.localeCompare(b.name))
      const shown = candidates.slice(0, 120)
      if (!shown.length) { listEl.innerHTML = '<div class="vs-sc-empty">No channels match this filter.</div>'; return }
      listEl.innerHTML = shown.map((m) => {
        const has = coll.ids.indexOf(m.id) >= 0
        return '<div class="vs-lib-dlgrow"><div class="vs-sc-logo">' + '</div><div style="flex:1;min-width:0"><div class="name">' + scEsc(m.name) + '</div><div class="sub">' + scEsc(scMetaLine(m)) + '</div></div><div class="vs-lib-mini' + (has ? ' danger' : '') + '" data-f role="button" data-sladd="' + scEsc(m.id) + '">' + (has ? 'Remove' : 'Add') + '</div></div>'
      }).join('') + (candidates.length > shown.length ? '<div class="vs-sc-more">Showing first 120 of ' + candidates.length + '. Type to narrow the list.</div>' : '')
      try {
        const v = window.__v
        if (v && v.logoBox) $$('.vs-lib-dlgrow', listEl).forEach((row, i) => { const box = row.querySelector('.vs-sc-logo'); if (box && shown[i]) { box.innerHTML = ''; box.appendChild(v.logoBox(shown[i].ch, 44)) } })
      } catch { /* ignore */ }
      $$('[data-sladd]', listEl).forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.preventDefault(); ev.stopPropagation()
          const cid = btn.getAttribute('data-sladd')
          const i = coll.ids.indexOf(cid)
          if (i >= 0) coll.ids.splice(i, 1); else coll.ids.push(cid)
          slSave(); renderList(); slRender()
        })
      })
      try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(listEl) } catch { /* ignore */ }
    }
    dlg.querySelector('#slAddDone').addEventListener('click', () => { slCloseModal(); slRender() })
    renderList()
    setTimeout(() => {
      if (isTV) { const first = dlg.querySelector('[data-slk]'); if (first && window.__v.focus) window.__v.focus(first) }
      else { try { input.focus() } catch { /* ignore */ } }
    }, 30)
  })
}
function slSidebarHtml(allMetas) {
  const favCount = allMetas.filter((m) => m.fav && !m.hidden).length
  let h = ''
  h += '<div class="vs-lib-side-item' + (slUi.kind === 'favs' ? ' on' : '') + '" data-f role="button" data-slside="favs"><span>★ All favourites</span><span class="n">' + favCount + '</span></div>'
  h += '<div class="vs-lib-side-label">FAVOURITES FOLDERS</div>'
  if (!slData.folders.length) h += '<div class="vs-lib-sub" style="padding:0 8px">No folders yet. Create one to group favourites.</div>'
  slData.folders.forEach((f) => {
    const n = f.ids.filter((id) => allMetas.some((m) => m.id === id && !m.hidden)).length
    h += '<div class="vs-lib-side-item' + (slUi.kind === 'folder' && slUi.id === f.id ? ' on' : '') + '" data-f role="button" data-slside="folder" data-slid="' + scEsc(f.id) + '"><span>▸ ' + scEsc(f.name) + '</span><span class="n">' + n + '</span></div>'
  })
  h += '<div class="vs-lib-side-label">CUSTOM GROUPS</div>'
  if (!slData.groups.length) h += '<div class="vs-lib-sub" style="padding:0 8px">No custom groups yet. Create groups from any channels.</div>'
  slData.groups.forEach((g) => {
    const n = g.ids.filter((id) => allMetas.some((m) => m.id === id && !m.hidden)).length
    h += '<div class="vs-lib-side-item' + (slUi.kind === 'group' && slUi.id === g.id ? ' on' : '') + '" data-f role="button" data-slside="group" data-slid="' + scEsc(g.id) + '"><span>◆ ' + scEsc(g.name) + '</span><span class="n">' + n + '</span></div>'
  })
  h += '<div class="vs-lib-side-label">ORGANISE</div>'
  h += '<div class="vs-lib-side-item' + (slUi.kind === 'hidden' ? ' on' : '') + '" data-f role="button" data-slside="hidden"><span>Hidden channels</span><span class="n">' + slData.hidden.length + '</span></div>'
  h += '<div class="vs-lib-side-item' + (slUi.kind === 'reorder' ? ' on' : '') + '" data-f role="button" data-slside="reorder"><span>Reorder channels</span><span class="n">' + slData.order.length + '</span></div>'
  return h
}
function slRowHtml(m, actions) {
  return '<div class="vs-lib-row" data-slrow="' + scEsc(m.id) + '">' +
    '<div class="vs-sc-logo"></div>' +
    '<div class="vs-lib-main"><div class="vs-lib-name">' + scEsc(m.name) + '</div><div class="vs-lib-meta">' + scEsc(scMetaLine(m) + ' · ' + m.sourceNames.join(', ')) + '</div>' +
    '<div class="vs-sc-badges">' + (m.vod ? '<span class="vs-sc-b gold">VOD</span>' : '') + (m.quality === '4K' ? '<span class="vs-sc-b gold">4K</span>' : (m.quality === 'HD' ? '<span class="vs-sc-b">HD</span>' : '')) + (m.fav ? '<span class="vs-sc-b gold">★ Favourite</span>' : '') + '</div></div>' +
    '<div class="vs-lib-acts">' + actions + '</div></div>'
}
function slRender() {
  if (!slRoot) return
  const all = scBuildMetas().metas
  const byId = {}; all.forEach((m) => { byId[m.id] = m })
  const sidebar = slRoot.querySelector('.vs-lib-side')
  if (sidebar) { sidebar.innerHTML = slSidebarHtml(all); slBindSide(); slBindHeader() }
  const main = slRoot.querySelector('.vs-lib-mainbox')
  if (!main) return
  const v = window.__v
  let title = 'Favourites', sub = 'All channels you marked as favourite.', actions = '', body = ''
  function channelRow(m, extraActions) {
    const acts = extraActions + '<div class="vs-lib-mini" data-f role="button" data-slplay="' + scEsc(m.id) + '">Play</div>'
    return slRowHtml(m, acts)
  }
  if (slUi.kind === 'favs') {
    title = 'All favourites'
    const list = slSortIds(all.filter((m) => m.fav && !m.hidden).map((m) => m.id)).map((id) => byId[id]).filter(Boolean)
    sub = list.length + ' favourite channel' + (list.length === 1 ? '' : 's') + '. Remove a favourite or assign it to a folder.'
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini danger" data-f role="button" data-slremovefav="' + scEsc(m.id) + '">Remove favourite</div><div class="vs-lib-mini" data-f role="button" data-slhide="' + scEsc(m.id) + '">Hide</div>')).join('')
  } else if (slUi.kind === 'folder') {
    const f = slFindFolder(slUi.id)
    if (!f) { slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }; return slRender() }
    title = 'Folder: ' + f.name
    const list = slSortIds(f.ids.filter((id) => byId[id] && !byId[id].hidden)).map((id) => byId[id])
    sub = list.length + ' channel' + (list.length === 1 ? '' : 's') + ' in this favourites folder.'
    actions = '<div class="vs-lib-btn primary" data-f role="button" id="slAddBtn">Add favourites</div><div class="vs-lib-btn" data-f role="button" id="slRenameBtn">Rename</div><div class="vs-lib-btn danger" data-f role="button" id="slDeleteBtn">Delete folder</div>'
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini" data-f role="button" data-slremovecoll="' + scEsc(m.id) + '">Remove from folder</div><div class="vs-lib-mini" data-f role="button" data-slhide="' + scEsc(m.id) + '">Hide</div>')).join('') || '<div class="vs-sc-empty">This folder is empty. Use “Add favourites” to choose channels.</div>'
  } else if (slUi.kind === 'group') {
    const g = slFindGroup(slUi.id)
    if (!g) { slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }; return slRender() }
    title = 'Group: ' + g.name
    const list = slSortIds(g.ids.filter((id) => byId[id] && !byId[id].hidden)).map((id) => byId[id])
    sub = list.length + ' channel' + (list.length === 1 ? '' : 's') + ' in this custom group (any channel, not only favourites).'
    actions = '<div class="vs-lib-btn primary" data-f role="button" id="slAddBtn">Add channels</div><div class="vs-lib-btn" data-f role="button" id="slRenameBtn">Rename</div><div class="vs-lib-btn danger" data-f role="button" id="slDeleteBtn">Delete group</div>'
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini" data-f role="button" data-slremovecoll="' + scEsc(m.id) + '">Remove from group</div><div class="vs-lib-mini" data-f role="button" data-slhide="' + scEsc(m.id) + '">Hide</div>')).join('') || '<div class="vs-sc-empty">This custom group is empty. Use “Add channels” to build it.</div>'
  } else if (slUi.kind === 'hidden') {
    title = 'Hidden channels'
    const list = slData.hidden.filter((id) => byId[id]).map((id) => byId[id])
    sub = 'Hidden channels are removed from Home, Search, Favourites, groups and the guide results. ' + list.length + ' hidden.'
    actions = list.length ? '<div class="vs-lib-btn" data-f role="button" id="slUnhideAll">Unhide all</div>' : ''
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini" data-f role="button" data-slunhide="' + scEsc(m.id) + '">Unhide</div>')).join('') || '<div class="vs-sc-empty">No hidden channels. Open Favourites and use the Hide button on a channel, or use the Reorder screen to hide channels.</div>'
  } else if (slUi.kind === 'reorder') {
    title = 'Reorder channels'
    const rank = slRank()
    let ids = slData.order.filter((id) => byId[id] && !byId[id].hidden)
    all.filter((m) => !m.hidden && ids.indexOf(m.id) < 0).sort((a, b) => a.name.localeCompare(b.name)).forEach((m) => ids.push(m.id))
    const total = ids.length
    const pages = Math.max(1, Math.ceil(total / 60))
    if (slUi.page >= pages) slUi.page = pages - 1
    if (slUi.page < 0) slUi.page = 0
    const start = slUi.page * 60
    const pageIds = ids.slice(start, start + 60)
    sub = 'Move channels up or down. The order is used by Home rows, Search, Favourites, folders and groups. Page ' + (slUi.page + 1) + ' of ' + pages + ' · ' + total + ' channels.'
    actions = '<div class="vs-lib-page"><div class="vs-lib-btn" data-f role="button" id="slPrevPage">Prev</div><div class="vs-lib-btn" data-f role="button" id="slNextPage">Next</div><div class="vs-lib-btn danger" data-f role="button" id="slResetOrder">Reset order</div></div>'
    body = pageIds.map((id, i) => {
      const m = byId[id], idx = start + i
      return '<div class="vs-lib-row"><div class="vs-lib-main"><div class="vs-lib-name">' + (idx + 1) + '. ' + scEsc(m.name) + '</div><div class="vs-lib-meta">' + scEsc(scMetaLine(m)) + '</div></div><div class="vs-lib-acts">' +
        '<div class="vs-lib-mini" data-f role="button" data-slmove="up" data-slid="' + scEsc(id) + '">↑ Up</div>' +
        '<div class="vs-lib-mini" data-f role="button" data-slmove="down" data-slid="' + scEsc(id) + '">↓ Down</div>' +
        '<div class="vs-lib-mini danger" data-f role="button" data-slhide="' + scEsc(id) + '">Hide</div></div></div>'
    }).join('') || '<div class="vs-sc-empty">All channels are hidden. Unhide some from the Hidden channels panel.</div>'
    // persist the full normalized order on first render if different
    if (slData.order.length !== ids.length) { slData.order = ids.slice(); slSave() }
  }
  main.innerHTML = '<div class="vs-lib-mainhead"><div class="vs-lib-h">' + scEsc(title) + '</div>' + actions + '</div><div class="vs-lib-sub">' + scEsc(sub) + '</div><div class="vs-lib-list">' + body + '</div>'
  try { if (v && v.logoBox) $$('.vs-lib-row', main).forEach((row) => { const id = row.getAttribute('data-slrow'); const box = row.querySelector('.vs-sc-logo'); if (id && byId[id] && box) { box.innerHTML = ''; box.appendChild(v.logoBox(byId[id].ch, 44)) } }) } catch { /* ignore */ }
  slBindMain()
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(slRoot) } catch { /* ignore */ }
}
function slBindHeader() {
  if (!slRoot) return
  const back = slRoot.querySelector('#slBack'); if (back) back.onclick = () => { try { window.__v.App.go('home') } catch { /* ignore */ } }
  const nf = slRoot.querySelector('#slNewFolder'); if (nf) nf.onclick = () => slPrompt('New favourites folder', '', (name) => { const id = slNewId('f'); slData.folders.push({ id, name, ids: [] }); slSave(); slUi = { kind: 'folder', id, page: 0, addQuery: '', reorderQuery: '' }; slRender() })
  const ng = slRoot.querySelector('#slNewGroup'); if (ng) ng.onclick = () => slPrompt('New custom group', '', (name) => { const id = slNewId('g'); slData.groups.push({ id, name, ids: [] }); slSave(); slUi = { kind: 'group', id, page: 0, addQuery: '', reorderQuery: '' }; slRender() })
}
function slBindSide() {
  if (!slRoot) return
  $$('[data-slside]', slRoot).forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      slUi.kind = el.getAttribute('data-slside'); slUi.id = el.getAttribute('data-slid') || ''; slUi.page = 0
      slRender()
    })
  })
}
function slBindMain() {
  if (!slRoot) return
  const main = slRoot.querySelector('.vs-lib-mainbox')
  if (!main) return
  $$('[data-slplay]', main).forEach((b) => b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); const id = b.getAttribute('data-slplay'); const ids = [] ; [] ; slPlayFromList(id) }))
  $$('[data-slremovefav]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slremovefav')
    try { window.__v.Catalog.toggleFav(id) } catch { /* ignore */ }
    slRemoveFromFolders(id); slRender()
  }))
  $$('[data-slhide]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slhide'); slSetHidden(id, true); slRender()
  }))
  $$('[data-slunhide]', main).forEach((b) => b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); slSetHidden(b.getAttribute('data-slunhide'), false); slRender() }))
  $$('[data-slremovecoll]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slremovecoll')
    const coll = slUi.kind === 'folder' ? slFindFolder(slUi.id) : slFindGroup(slUi.id)
    if (coll) { const i = coll.ids.indexOf(id); if (i >= 0) coll.ids.splice(i, 1); slSave() }
    slRender()
  }))
  const addBtn = main.querySelector('#slAddBtn'); if (addBtn) addBtn.addEventListener('click', slAddChannelsModal)
  const ren = main.querySelector('#slRenameBtn'); if (ren) ren.addEventListener('click', () => {
    const coll = slUi.kind === 'folder' ? slFindFolder(slUi.id) : slFindGroup(slUi.id)
    if (!coll) return
    slPrompt(slUi.kind === 'folder' ? 'Rename folder' : 'Rename group', coll.name, (name) => { coll.name = name; slSave(); slRender() })
  })
  const del = main.querySelector('#slDeleteBtn'); if (del) del.addEventListener('click', () => {
    if (slUi.kind === 'folder') slData.folders = slData.folders.filter((f) => f.id !== slUi.id)
    else slData.groups = slData.groups.filter((g) => g.id !== slUi.id)
    slSave(); slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }; slRender()
  })
  const unhideAll = main.querySelector('#slUnhideAll'); if (unhideAll) unhideAll.addEventListener('click', () => { slData.hidden = []; slSave(); slRender() })
  const prev = main.querySelector('#slPrevPage'); if (prev) prev.addEventListener('click', () => { if (slUi.page > 0) { slUi.page--; slRender() } })
  const next = main.querySelector('#slNextPage'); if (next) next.addEventListener('click', () => { slUi.page++; slRender() })
  const reset = main.querySelector('#slResetOrder'); if (reset) reset.addEventListener('click', () => { slData.order = []; slSave(); slUi.page = 0; slRender() })
  $$('[data-slmove]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slid'), dir = b.getAttribute('data-slmove')
    const all = scBuildMetas().metas
    const byId = {}; all.forEach((m) => { byId[m.id] = m })
    let ids = slData.order.filter((x) => byId[x] && !byId[x].hidden)
    all.filter((m) => !m.hidden && ids.indexOf(m.id) < 0).sort((a, b2) => a.name.localeCompare(b2.name)).forEach((m) => ids.push(m.id))
    const i = ids.indexOf(id)
    const j = dir === 'up' ? i - 1 : i + 1
    if (i >= 0 && j >= 0 && j < ids.length) {
      const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp
      slData.order = ids; slSave()
      slUi.page = Math.floor(j / 60)
      slRender()
      setTimeout(() => { try { const rows = $$('.vs-lib-row', slRoot); const target = rows[j % 60]; if (target && window.__v.focus) window.__v.focus(target.querySelector('[data-slmove="' + dir + '"]') || target) } catch { /* ignore */ } }, 20)
    }
  }))
}
function slPlayFromList(id) {
  const all = scBuildMetas().metas
  const filtered = all.filter((m) => !m.hidden)
  const chs = filtered.map((m) => m.ch)
  if (!window.__v || !window.__v.App) return
  window.__v.App.go('player', { id, chs, list: 'jio', from: { name: 'favs', params: {} } })
}
function libraryScreen() {
  scEnsureStyle()
  slCloseModal(false)
  slRoot = document.createElement('div')
  slRoot.className = 'screen vs-lib-screen'
  slRoot.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="slBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + 'Home</div>' +
      '<div class="vs-lib-title">Favourites &amp; Collections</div><div class="spacer"></div>' +
      '<div class="vs-lib-btn primary" data-f role="button" id="slNewFolder">+ Folder</div>' +
      '<div class="vs-lib-btn" data-f role="button" id="slNewGroup">+ Group</div>' +
    '</div>' +
    '<div class="vs-lib-layout"><div class="vs-lib-side"></div><div class="vs-lib-mainbox"></div></div>'
  const screen = {
    el: slRoot,
    mount() {
      slRender(); slBindHeader()
      try {
        const side = slRoot.querySelector('.vs-lib-side-item.on') || slRoot.querySelector('.vs-lib-side-item') || slRoot.querySelector('#slNewFolder')
        if (side && window.__v && window.__v.focus) window.__v.focus(side)
      } catch { /* ignore */ }
    },
    unmount() { slCloseModal(false); slRoot = null },
    onBack() {
      if (slModal) { slCloseModal(); return true }
      try { window.__v.App.go('home') } catch { /* ignore */ }
      return true
    },
    onKey() { return false },
  }
  return screen
}

/* ---------- apply hidden channels + manual order to compiled Home/Search DOM ---------- */
let slDomSig = ''
let slDomAt = 0
function slApplyDomHiddenOrder(force) {
  const now = Date.now()
  const sig = slData.hidden.join(',') + '|' + slData.order.length + '|' + (slData.order[0] || '') + '|' + (document.querySelector('.screen') ? document.querySelector('.screen').className : '')
  if (!force && sig === slDomSig && now - slDomAt < 1500) return
  slDomSig = sig; slDomAt = now
  if (!isHome()) return
  try { window.__vistaarSourceApi && window.__vistaarSourceApi.scope && window.__vistaarSourceApi.scope(document) } catch { /* ignore */ }
  const rank = slRank()
  const blocked = {}
  try {
    if (window.__luciferFamily && typeof window.__luciferFamily.isBlockedParts === 'function') {
      scBuildMetas().metas.forEach((m) => { if (m.blocked) blocked[m.id] = 1 })
    }
  } catch { /* ignore */ }
  const gone = (id) => slHidden(id) || !!blocked[id]
  $$('.hscroll .sec').forEach((sec) => {
    if (sec.hasAttribute('data-vs-resume-row')) return
    const strip = sec.querySelector('.strip')
    if (!strip) return
    const cards = Array.from(strip.children).filter((c) => c.classList && c.classList.contains('card') && c.getAttribute('data-id'))
    cards.forEach((c) => { const id = c.getAttribute('data-id'); c.style.display = gone(id) ? 'none' : '' })
    const visible = cards.filter((c) => c.style.display !== 'none').length
    const hideSection = !!(cards.length && !visible)
    sec.style.display = hideSection ? 'none' : ''
    const wrap = sec.parentNode
    if (wrap && wrap.nodeType === 1 && !wrap.classList.contains('hscroll') && !wrap.classList.contains('hcol') && wrap.querySelectorAll('.sec').length === 1) {
      wrap.style.display = hideSection ? 'none' : ''
    }
    if (!Object.keys(rank).length && slData.hidden.length === 0) return
    const sorted = cards.slice().sort((a, b) => {
      const ia = a.getAttribute('data-id'), ib = b.getAttribute('data-id')
      const ra = rank[ia] === undefined ? 1e9 : rank[ia], rb = rank[ib] === undefined ? 1e9 : rank[ib]
      if (ra !== rb) return ra - rb
      return 0
    })
    // only re-order when manual order exists; stable sort keeps original order for unranked cards
    if (Object.keys(rank).length) {
      let changed = false
      for (let i = 0; i < sorted.length; i++) if (sorted[i] !== cards[i]) { changed = true; break }
      if (changed) sorted.forEach((c) => strip.appendChild(c))
    }
  })
  $$('.grid .card[data-id], .gridin .card[data-id]').forEach((c) => { const id = c.getAttribute('data-id'); if (id) c.style.display = gone(id) ? 'none' : '' })
}

/* ---------- register replacement screens + periodic DOM apply ---------- */
try {
  whenApp(() => {
    const app = window.__v && window.__v.App
    if (!app || app.__vsSearchRegistered) return
    app.register('search', (p) => searchScreen(p))
    app.register('favs', () => libraryScreen())
    app.__vsSearchRegistered = true
  })
} catch { /* ignore */ }
setInterval(() => { try { slApplyDomHiddenOrder(false) } catch { /* ignore */ } }, 700)

window.__luciferLibrary = {
  store: () => JSON.parse(JSON.stringify(slData)),
  reload: () => { slData = slRead(); slDomSig = ''; return slData },
  replace: (data) => { try { localStorage.setItem(SL_KEY, JSON.stringify(data || {})) } catch { /* ignore */ } slData = slRead(); slDomSig = ''; return slData },
  folders: () => slData.folders,
  groups: () => slData.groups,
  hidden: () => slData.hidden,
  order: () => slData.order,
  addFolder: (name) => { const id = slNewId('f'); slData.folders.push({ id, name: String(name || 'Folder').slice(0, 40), ids: [] }); slSave(); return id },
  addGroup: (name) => { const id = slNewId('g'); slData.groups.push({ id, name: String(name || 'Group').slice(0, 40), ids: [] }); slSave(); return id },
  addToFolder: (fid, cid) => { const f = slFindFolder(fid); if (f && !f.ids.includes(cid)) { f.ids.push(cid); slSave(); return true } return false },
  addToGroup: (gid, cid) => { const g = slFindGroup(gid); if (g && !g.ids.includes(cid)) { g.ids.push(cid); slSave(); return true } return false },
  setHidden: (cid, hide) => slSetHidden(cid, !!hide),
  setOrder: (ids) => { slData.order = (Array.isArray(ids) ? ids : []).map(String); slSave() },
  openLibrary: () => { try { window.__v.App.go('favs') } catch { /* ignore */ } },
  openSearch: () => { try { window.__v.App.go('search') } catch { /* ignore */ } },
  applyDom: () => slApplyDomHiddenOrder(true),
  _test: { metas: () => scBuildMetas().metas.map((m) => ({ id: m.id, name: m.name, category: m.category, language: m.language, country: m.country, quality: m.quality, vod: m.vod, sources: m.sources, fav: m.fav, hidden: m.hidden })), state: () => scState, search: () => scRunSearch(true), render: () => scRenderResults() },
}

  /* LUCIFER_SEARCH_END */

  /* LUCIFER_FAMILY_BEGIN */
/* Generated by updates/i18n/build-i18n.cjs — do not edit by hand. */
var LUCIFER_I18N_ENTRIES = {"Home":{"hi":"होम","mr":"होम","ta":"முகப்பு","te":"హోమ్","bn":"হোম"},"Browse":{"hi":"ब्राउज़ करें","mr":"ब्राउज़ करा","ta":"உலாவு","te":"బ్రౌజ్","bn":"ব্রাউজ করুন"},"Favourites":{"hi":"पसंदीदा","mr":"आवडते","ta":"பிடித்தவை","te":"ఇష్టమైనవి","bn":"পছন্দের"},"Settings":{"hi":"सेटिंग्स","mr":"सेटिंग्ज","ta":"அமைப்புகள்","te":"సెట్టింగ్‌లు","bn":"সেটিংস"},"Search":{"hi":"खोजें","mr":"शोधा","ta":"தேடு","te":"వెతకండి","bn":"খুঁজুন"},"Back":{"hi":"वापस","mr":"मागे","ta":"பின்செல்","te":"వెనుకకు","bn":"ফিরে যান"},"Clear":{"hi":"साफ़ करें","mr":"साफ़ करा","ta":"அழி","te":"తొలగించు","bn":"মুছুন"},"Keyboard":{"hi":"कीबोर्ड","mr":"कीबोर्ड","ta":"விசைப்பலகை","te":"కీబోర్డ్","bn":"কীবোর্ড"},"Hide keyboard":{"hi":"कीबोर्ड छिपाएँ","mr":"कीबोर्ड लपवा","ta":"விசைப்பலகையை மறை","te":"కీబోర్డ్ దాచు","bn":"কীবোর্ড লুকান"},"Voice":{"hi":"बोलकर खोजें","mr":"बोलून शोधा","ta":"குரல்","te":"వాయిస్","bn":"ভয়েস"},"Cancel":{"hi":"रद्द करें","mr":"रद्द करा","ta":"ரத்து","te":"రద్దు","bn":"বাতিল"},"Save":{"hi":"सहेजें","mr":"जतन करा","ta":"சேமி","te":"సేవ్ చేయి","bn":"সংরক্ষণ"},"Apply":{"hi":"लागू करें","mr":"लागू करा","ta":"பயன்படுத்து","te":"వర్తించు","bn":"প্রয়োগ করুন"},"Close":{"hi":"बंद करें","mr":"बंद करा","ta":"மூடு","te":"మూసివేయి","bn":"বন্ধ করুন"},"Done":{"hi":"पूरा","mr":"पूर्ण","ta":"முடிந்தது","te":"పూర్తయింది","bn":"সম্পন্ন"},"Delete":{"hi":"हटाएँ","mr":"हटवा","ta":"நீக்கு","te":"తొలగించు","bn":"মুছুন"},"Rename":{"hi":"नाम बदलें","mr":"नाव बदला","ta":"மறுபெயரிடு","te":"పేరు మార్చు","bn":"নাম বদলান"},"Reset":{"hi":"रीसेट","mr":"रीसेट","ta":"மீட்டமை","te":"రీసెట్","bn":"রিসেট"},"Retry":{"hi":"फिर कोशिश करें","mr":"पुन्हा प्रयत्न","ta":"மீண்டும் முயற்சி","te":"మళ్లీ ప్రయత్నించు","bn":"আবার চেষ্টা করুন"},"Edit":{"hi":"संपादित करें","mr":"संपादित करा","ta":"திருத்து","te":"సవరించు","bn":"সম্পাদনা"},"Play":{"hi":"चलाएँ","mr":"प्ले करा","ta":"இயக்கு","te":"ప్లే చేయి","bn":"চালান"},"Watch now":{"hi":"अभी देखें","mr":"आता पहा","ta":"இப்போது பார்","te":"ఇప్పుడు చూడండి","bn":"এখনই দেখুন"},"Favourite":{"hi":"पसंदीदा","mr":"आवडते","ta":"பிடித்தது","te":"ఇష్టం","bn":"প্রিয়"},"Add to favourites":{"hi":"पसंदीदा में जोड़ें","mr":"आवडत्यांत जोडा","ta":"பிடித்தவையில் சேர்","te":"ఇష్టమైనవాటికి జోడించు","bn":"পছন্দে যোগ করুন"},"Remove from favourites":{"hi":"पसंदीदा से हटाएँ","mr":"आवडत्यांतून काढा","ta":"பிடித்தவையிலிருந்து நீக்கு","te":"ఇష్టమైనవాటి నుండి తీసివేయి","bn":"পছন্দ থেকে সরান"},"Yes":{"hi":"हाँ","mr":"हो","ta":"ஆம்","te":"అవును","bn":"হ্যাঁ"},"No":{"hi":"नहीं","mr":"नाही","ta":"இல்லை","te":"కాదు","bn":"না"},"OK":{"hi":"ठीक है","mr":"ठीक","ta":"சரி","te":"సరే","bn":"ঠিক আছে"},"On":{"hi":"चालू","mr":"चालू","ta":"இயக்கம்","te":"ఆన్","bn":"চালু"},"Off":{"hi":"बंद","mr":"बंद","ta":"அணைப்பு","te":"ఆఫ్","bn":"বন্ধ"},"All":{"hi":"सभी","mr":"सर्व","ta":"அனைத்தும்","te":"అన్నీ","bn":"সব"},"Any":{"hi":"कोई भी","mr":"कोणतेही","ta":"எதுவும்","te":"ఏదైనా","bn":"যেকোনো"},"Channel":{"hi":"चैनल","mr":"वाहिनी","ta":"சேனல்","te":"ఛానెల్","bn":"চ্যানেল"},"Channels":{"hi":"चैनल","mr":"वाहिन्या","ta":"சேனல்கள்","te":"ఛానెల్స్","bn":"চ্যানেল"},"Programmes":{"hi":"कार्यक्रम","mr":"कार्यक्रम","ta":"நிகழ்ச்சிகள்","te":"కార్యక్రమాలు","bn":"অনুষ্ঠান"},"Videos":{"hi":"वीडियो","mr":"व्हिडिओ","ta":"வீடியோக்கள்","te":"వీడియోలు","bn":"ভিডিও"},"Results":{"hi":"नतीजे","mr":"निकाल","ta":"முடிவுகள்","te":"ఫలితాలు","bn":"ফলাফল"},"Sources":{"hi":"स्रोत","mr":"स्रोत","ta":"மூலங்கள்","te":"మూలాలు","bn":"সূত্র"},"Languages":{"hi":"भाषाएँ","mr":"भाषा","ta":"மொழிகள்","te":"భాషలు","bn":"ভাষা"},"Folders":{"hi":"फ़ोल्डर","mr":"फोल्डर","ta":"கோப்புறைகள்","te":"ఫోల్డర్‌లు","bn":"ফোল্ডার"},"Groups":{"hi":"समूह","mr":"गट","ta":"குழுக்கள்","te":"గ్రూపులు","bn":"গ্রুপ"},"Reminders":{"hi":"रिमाइंडर","mr":"स्मरण","ta":"நினைவூட்டல்கள்","te":"రిమైండర్‌లు","bn":"রিমাইন্ডার"},"Powerful Search":{"hi":"शक्तिशाली खोज","mr":"सशक्त शोध","ta":"சக்திவாய்ந்த தேடல்","te":"శక్తివంతమైన శోధన","bn":"শক্তিশালী অনুসন্ধান"},"Search channels, programmes, VOD, sports, news…":{"hi":"चैनल, कार्यक्रम, VOD, खेल, समाचार खोजें…","mr":"वाहिन्या, कार्यक्रम, VOD, खेळ, बातम्या शोधा…","ta":"சேனல்கள், நிகழ்ச்சிகள், VOD, விளையாட்டு, செய்திகளைத் தேடு…","te":"ఛానెల్స్, కార్యక్రమాలు, VOD, క్రీడలు, వార్తలు వెతకండి…","bn":"চ্যানেল, অনুষ্ঠান, VOD, খেলাধুলা, খবর খুঁজুন…"},"Favourites only":{"hi":"केवल पसंदीदा","mr":"फक्त आवडते","ta":"பிடித்தவை மட்டும்","te":"ఇష్టమైనవి మాత్రమే","bn":"শুধু পছন্দের"},"Language":{"hi":"भाषा","mr":"भाषा","ta":"மொழி","te":"భాష","bn":"ভাষা"},"Category":{"hi":"श्रेणी","mr":"श्रेणी","ta":"வகை","te":"వర్గం","bn":"বিভাগ"},"Quality":{"hi":"गुणवत्ता","mr":"गुणवत्ता","ta":"தரம்","te":"నాణ్యత","bn":"গুণমান"},"Source":{"hi":"स्रोत","mr":"स्रोत","ta":"மூலம்","te":"మూలం","bn":"সূত্র"},"Country":{"hi":"देश","mr":"देश","ta":"நாடு","te":"దేశం","bn":"দেশ"},"Reset filters":{"hi":"फ़िल्टर रीसेट करें","mr":"फिल्टर रीसेट करा","ta":"வடிகட்டிகளை மீட்டமை","te":"ఫిల్టర్‌లు రీసెట్ చేయి","bn":"ফিল্টার রিসেট করুন"},"TV Guide":{"hi":"टीवी गाइड","mr":"टीव्ही गाइड","ta":"டிவி வழிகாட்டி","te":"టీవీ గైడ్","bn":"টিভি গাইড"},"Guide":{"hi":"गाइड","mr":"गाइड","ta":"வழிகாட்டி","te":"గైడ్","bn":"গাইড"},"Movies":{"hi":"फ़िल्में","mr":"चित्रपट","ta":"திரைப்படங்கள்","te":"సినిమాలు","bn":"সিনেমা"},"VOD & Movies":{"hi":"VOD और फ़िल्में","mr":"VOD आणि चित्रपट","ta":"VOD மற்றும் திரைப்படங்கள்","te":"VOD & సినిమాలు","bn":"VOD ও সিনেমা"},"Live TV":{"hi":"लाइव टीवी","mr":"लाइव्ह टीव्ही","ta":"நேரலை டிவி","te":"లైవ్ టీవీ","bn":"লাইভ টিভি"},"All Languages":{"hi":"सभी भाषाएँ","mr":"सर्व भाषा","ta":"அனைத்து மொழிகள்","te":"అన్ని భాషలు","bn":"সব ভাষা"},"All Sources":{"hi":"सभी स्रोत","mr":"सर्व स्रोत","ta":"அனைத்து மூலங்கள்","te":"అన్ని మూలాలు","bn":"সব সূত্র"},"All categories":{"hi":"सभी श्रेणियाँ","mr":"सर्व श्रेणी","ta":"அனைத்து வகைகள்","te":"అన్ని వర్గాలు","bn":"সব বিভাগ"},"All sources":{"hi":"सभी स्रोत","mr":"सर्व स्रोत","ta":"அனைத்து மூலங்கள்","te":"అన్ని మూలాలు","bn":"সব সূত্র"},"All languages":{"hi":"सभी भाषाएँ","mr":"सर्व भाषा","ta":"அனைத்து மொழிகள்","te":"అన్ని భాషలు","bn":"সব ভাষা"},"All countries":{"hi":"सभी देश","mr":"सर्व देश","ta":"அனைத்து நாடுகள்","te":"అన్ని దేశాలు","bn":"সব দেশ"},"Searching guide…":{"hi":"गाइड खोजी जा रही है…","mr":"गाइड शोधत आहे…","ta":"வழிகாட்டி தேடப்படுகிறது…","te":"గైడ్ వెతుకుతోంది…","bn":"গাইড খোঁজা হচ্ছে…"},"Start typing to search channels, TV Guide programmes and VOD titles, or combine the filters above.":{"hi":"चैनल, टीवी गाइड कार्यक्रम और VOD खोजने के लिए टाइप करें, या ऊपर के फ़िल्टर मिलाएँ।","mr":"वाहिन्या, टीव्ही गाइड कार्यक्रम आणि VOD शोधण्यासाठी टाइप करा, किंवा वरील फिल्टर एकत्र करा.","ta":"சேனல்கள், டிவி கைடு நிகழ்ச்சிகள் மற்றும் VOD தலைப்புகளைத் தேட தட்டச்சு செய்யவும் அல்லது மேலே உள்ள வடிகட்டிகளை இணைக்கவும்.","te":"ఛానెల్స్, టీవీ గైడ్ కార్యక్రమాలు మరియు VOD శీర్షికలను వెతకడానికి టైప్ చేయండి లేదా పైన ఫిల్టర్‌లను కలపండి.","bn":"চ্যানেল, টিভি গাইড অনুষ্ঠান ও VOD শিরোনাম খুঁজতে টাইপ করুন বা উপরের ফিল্টার মেলান।"},"Favourites & Collections":{"hi":"पसंदीदा और संग्रह","mr":"आवडते आणि संग्रह","ta":"பிடித்தவை மற்றும் தொகுப்புகள்","te":"ఇష్టమైనవి & సేకరణలు","bn":"পছন্দের ও সংগ্রহ"},"Folders, custom groups, hide and reorder channels":{"hi":"फ़ोल्डर, कस्टम समूह, चैनल छिपाएँ और क्रम बदलें","mr":"फोल्डर, सानुकूल गट, वाहिन्या लपवा आणि क्रम बदला","ta":"கோப்புறைகள், தனிப்பயன் குழுக்கள், சேனல்களை மறைத்து வரிசைப்படுத்து","te":"ఫోల్డర్‌లు, కస్టమ్ గ్రూపులు, ఛానెల్‌లను దాచి క్రమం మార్చండి","bn":"ফোল্ডার, কাস্টম গ্রুপ, চ্যানেল লুকান ও ক্রম বদলান"},"+ Folder":{"hi":"+ फ़ोल्डर","mr":"+ फोल्डर","ta":"+ கோப்புறை","te":"+ ఫోల్డర్","bn":"+ ফোল্ডার"},"+ Group":{"hi":"+ समूह","mr":"+ गट","ta":"+ குழு","te":"+ గ్రూప్","bn":"+ গ্রুপ"},"All favourites":{"hi":"सभी पसंदीदा","mr":"सर्व आवडते","ta":"அனைத்து பிடித்தவை","te":"అన్ని ఇష్టమైనవి","bn":"সব পছন্দের"},"Hidden channels":{"hi":"छिपे चैनल","mr":"लपलेल्या वाहिन्या","ta":"மறைக்கப்பட்ட சேனல்கள்","te":"దాచిన ఛానెల్‌లు","bn":"লুকানো চ্যানেল"},"Reorder channels":{"hi":"चैनल क्रम बदलें","mr":"वाहिन्यांचा क्रम बदला","ta":"சேனல்களை வரிசைப்படுத்து","te":"ఛానెల్ క్రమం మార్చండి","bn":"চ্যানেলের ক্রম বদলান"},"Add favourites":{"hi":"पसंदीदा जोड़ें","mr":"आवडते जोडा","ta":"பிடித்தவையைச் சேர்","te":"ఇష్టమైనవి జోడించు","bn":"পছন্দ যোগ করুন"},"Add channels":{"hi":"चैनल जोड़ें","mr":"वाहिन्या जोडा","ta":"சேனல்களைச் சேர்","te":"ఛానెల్‌లు జోడించు","bn":"চ্যানেল যোগ করুন"},"New favourites folder":{"hi":"नया पसंदीदा फ़ोल्डर","mr":"नवीन आवडते फोल्डर","ta":"புதிய பிடித்தவை கோப்புறை","te":"కొత్త ఇష్టమైన ఫోల్డర్","bn":"নতুন পছন্দের ফোল্ডার"},"New custom group":{"hi":"नया कस्टम समूह","mr":"नवीन सानुकूल गट","ta":"புதிய தனிப்பயன் குழு","te":"కొత్త కస్టమ్ గ్రూప్","bn":"নতুন কাস্টম গ্রুপ"},"Rename folder":{"hi":"फ़ोल्डर का नाम बदलें","mr":"फोल्डरचे नाव बदला","ta":"கோப்புறை பெயரை மாற்று","te":"ఫోల్డర్ పేరు మార్చు","bn":"ফোল্ডারের নাম বদলান"},"Rename group":{"hi":"समूह का नाम बदलें","mr":"गटाचे नाव बदला","ta":"குழு பெயரை மாற்று","te":"గ్రూప్ పేరు మార్చు","bn":"গ্রুপের নাম বদলান"},"Delete folder":{"hi":"फ़ोल्डर हटाएँ","mr":"फोल्डर हटवा","ta":"கோப்புறையை நீக்கு","te":"ఫోల్డర్ తొలగించు","bn":"ফোল্ডার মুছুন"},"Delete group":{"hi":"समूह हटाएँ","mr":"गट हटवा","ta":"குழுவை நீக்கு","te":"గ్రూప్ తొలగించు","bn":"গ্রুপ মুছুন"},"Hide":{"hi":"छिपाएँ","mr":"लपवा","ta":"மறை","te":"దాచు","bn":"লুকান"},"Unhide":{"hi":"दिखाएँ","mr":"दाखवा","ta":"காட்டு","te":"చూపించు","bn":"দেখান"},"Remove from folder":{"hi":"फ़ोल्डर से हटाएँ","mr":"फोल्डरमधून काढा","ta":"கோப்புறையிலிருந்து நீக்கு","te":"ఫోల్డర్ నుండి తీసివేయి","bn":"ফোল্ডার থেকে সরান"},"Remove from group":{"hi":"समूह से हटाएँ","mr":"गटातून काढा","ta":"குழுவிலிருந்து நீக்கு","te":"గ్రూప్ నుండి తీసివేయి","bn":"গ্রুপ থেকে সরান"},"Remove favourite":{"hi":"पसंदीदा हटाएँ","mr":"आवडते काढा","ta":"பிடித்ததை நீக்கு","te":"ఇష్టాన్ని తీసివేయి","bn":"পছন্দ সরান"},"Unhide all":{"hi":"सभी दिखाएँ","mr":"सर्व दाखवा","ta":"அனைத்தையும் காட்டு","te":"అన్నీ చూపించు","bn":"সব দেখান"},"Reset order":{"hi":"क्रम रीसेट करें","mr":"क्रम रीसेट करा","ta":"வரிசையை மீட்டமை","te":"క్రమం రీసెట్ చేయి","bn":"ক্রম রিসেট করুন"},"Up":{"hi":"ऊपर","mr":"वर","ta":"மேல்","te":"పైకి","bn":"উপরে"},"Down":{"hi":"नीचे","mr":"खाली","ta":"கீழ்","te":"కిందకి","bn":"নিচে"},"Prev":{"hi":"पिछला","mr":"मागील","ta":"முந்தைய","te":"మునుపటి","bn":"আগের"},"Next":{"hi":"अगला","mr":"पुढील","ta":"அடுத்த","te":"తదుపరి","bn":"পরের"},"No hidden channels.":{"hi":"कोई छिपा चैनल नहीं।","mr":"कोणतीही लपलेली वाहिनी नाही.","ta":"மறைக்கப்பட்ட சேனல்கள் இல்லை.","te":"దాచిన ఛానెల్‌లు లేవు.","bn":"কোনো লুকানো চ্যানেল নেই।"},"Profiles & Parental Lock":{"hi":"प्रोफ़ाइल और पेरेंटल लॉक","mr":"प्रोफाइल आणि पालक लॉक","ta":"சுயவிவரங்கள் மற்றும் பெற்றோர் பூட்டு","te":"ప్రొఫైల్స్ & పేరెంటల్ లాక్","bn":"প্রোফাইল ও অভিভাবক লক"},"Who is watching?":{"hi":"कौन देख रहा है?","mr":"कोण पाहत आहे?","ta":"யார் பார்க்கிறார்கள்?","te":"ఎవరు చూస్తున్నారు?","bn":"কে দেখছেন?"},"Profiles":{"hi":"प्रोफ़ाइल","mr":"प्रोफाइल","ta":"சுயவிவரங்கள்","te":"ప్రొఫైల్స్","bn":"প্রোফাইল"},"Add profile":{"hi":"प्रोफ़ाइल जोड़ें","mr":"प्रोफाइल जोडा","ta":"சுயவிவரம் சேர்","te":"ప్రొఫైల్ జోడించు","bn":"প্রোফাইল যোগ করুন"},"New profile":{"hi":"नई प्रोफ़ाइल","mr":"नवीन प्रोफाइल","ta":"புதிய சுயவிவரம்","te":"కొత్త ప్రొఫైల్","bn":"নতুন প্রোফাইল"},"Profile name":{"hi":"प्रोफ़ाइल नाम","mr":"प्रोफाइल नाव","ta":"சுயவிவரப் பெயர்","te":"ప్రొఫైల్ పేరు","bn":"প্রোফাইলের নাম"},"Personal":{"hi":"व्यक्तिगत","mr":"वैयक्तिक","ta":"தனிப்பட்ட","te":"వ్యక్తిగత","bn":"ব্যক্তিগত"},"Family":{"hi":"परिवार","mr":"कुटुंब","ta":"குடும்பம்","te":"కుటుంబం","bn":"পরিবার"},"Kids":{"hi":"बच्चे","mr":"मुले","ta":"குழந்தைகள்","te":"పిల్లలు","bn":"শিশু"},"Kids Mode":{"hi":"किड्स मोड","mr":"किड्स मोड","ta":"குழந்தைகள் பயன்முறை","te":"కిడ్స్ మోడ్","bn":"কিডস মোড"},"Kids Mode active":{"hi":"किड्स मोड चालू है","mr":"किड्स मोड सुरू आहे","ta":"குழந்தைகள் பயன்முறை இயக்கத்தில்","te":"కిడ్స్ మోడ్ యాక్టివ్","bn":"কিডস মোড চালু"},"Parental lock":{"hi":"पेरेंटल लॉक","mr":"पालक लॉक","ta":"பெற்றோர் பூட்டு","te":"పేరెంటల్ లాక్","bn":"অভিভাবক লক"},"Parent PIN":{"hi":"पेरेंट पिन","mr":"पालक पिन","ta":"பெற்றோர் பின்","te":"పేరెంట్ పిన్","bn":"অভিভাবক পিন"},"Set PIN":{"hi":"पिन सेट करें","mr":"पिन सेट करा","ta":"பின் அமை","te":"పిన్ సెట్ చేయి","bn":"পিন সেট করুন"},"Change PIN":{"hi":"पिन बदलें","mr":"पिन बदला","ta":"பின் மாற்று","te":"పిన్ మార్చు","bn":"পিন বদলান"},"Enter parent PIN":{"hi":"पेरेंट पिन दर्ज करें","mr":"पालक पिन टाका","ta":"பெற்றோர் பின்னை உள்ளிடு","te":"పేరెంట్ పిన్ నమోదు చేయండి","bn":"অভিভাবক পিন দিন"},"Incorrect PIN":{"hi":"गलत पिन","mr":"चुकीचा पिन","ta":"தவறான பின்","te":"తప్పు పిన్","bn":"ভুল পিন"},"Set a 4-digit parent PIN":{"hi":"4 अंकों का पेरेंट पिन सेट करें","mr":"4 अंकी पालक पिन सेट करा","ta":"4 இலக்க பெற்றோர் பின்னை அமைக்கவும்","te":"4 అంకెల పేరెంట్ పిన్ సెట్ చేయండి","bn":"৪ সংখ্যার অভিভাবক পিন সেট করুন"},"PIN set":{"hi":"पिन सेट है","mr":"पिन सेट आहे","ta":"பின் அமைக்கப்பட்டது","te":"పిన్ సెట్ అయింది","bn":"পিন সেট আছে"},"Block adult content":{"hi":"वयस्क सामग्री ब्लॉक करें","mr":"प्रौढ सामग्री ब्लॉक करा","ta":"வயதுவந்தோர் உள்ளடக்கத்தைத் தடு","te":"వయోజన కంటెంట్ బ్లాక్ చేయి","bn":"প্রাপ্তবয়স্ক কনটেন্ট ব্লক করুন"},"Locked categories":{"hi":"लॉक की गई श्रेणियाँ","mr":"लॉक केलेल्या श्रेणी","ta":"பூட்டப்பட்ட வகைகள்","te":"లాక్ చేసిన వర్గాలు","bn":"লক করা বিভাগ"},"Locked sources":{"hi":"लॉक किए गए स्रोत","mr":"लॉक केलेले स्रोत","ta":"பூட்டப்பட்ட மூலங்கள்","te":"లాక్ చేసిన మూలాలు","bn":"লক করা সূত্র"},"Require PIN to leave Kids Mode":{"hi":"किड्स मोड छोड़ने के लिए पिन ज़रूरी","mr":"किड्स मोड सोडण्यासाठी पिन आवश्यक","ta":"குழந்தைகள் பயன்முறையை விட்டு வெளியேற பின் தேவை","te":"కిడ్స్ మోడ్ నుండి నిష్క్రమించడానికి పిన్ అవసరం","bn":"কিডস মোড ছাড়তে পিন প্রয়োজন"},"Switch profile":{"hi":"प्रोफ़ाइल बदलें","mr":"प्रोफाइल बदला","ta":"சுயவிவரத்தை மாற்று","te":"ప్రొఫైల్ మార్చండి","bn":"প্রোফাইল বদলান"},"Profiles & Kids mode":{"hi":"प्रोफ़ाइल और किड्स मोड","mr":"प्रोफाइल आणि किड्स मोड","ta":"சுயவிவரங்கள் மற்றும் குழந்தைகள் பயன்முறை","te":"ప్రొఫైల్స్ & కిడ్స్ మోడ్","bn":"প্রোফাইল ও কিডস মোড"},"Parental lock & Kids Mode":{"hi":"पेरेंटल लॉक और किड्स मोड","mr":"पालक लॉक आणि किड्स मोड","ta":"பெற்றோர் பூட்டு மற்றும் குழந்தைகள் பயன்முறை","te":"పేరెంటల్ లాక్ & కిడ్స్ మోడ్","bn":"অভিভাবক লক ও কিডস মোড"},"Create folders and groups, hide channels or change channel order":{"hi":"फ़ोल्डर और समूह बनाएँ, चैनल छिपाएँ या क्रम बदलें","mr":"फोल्डर आणि गट तयार करा, वाहिन्या लपवा किंवा क्रम बदला","ta":"கோப்புறைகள் மற்றும் குழுக்களை உருவாக்கு, சேனல்களை மறை அல்லது வரிசை மாற்று","te":"ఫోల్డర్‌లు & గ్రూపులు సృష్టించండి, ఛానెల్‌లను దాచండి లేదా క్రమం మార్చండి","bn":"ফোল্ডার ও গ্রুপ তৈরি করুন, চ্যানেল লুকান বা ক্রম বদলান"},"Hide channels from Home/Browse/Search or move channels up and down":{"hi":"होम/ब्राउज़/खोज से चैनल छिपाएँ या ऊपर-नीचे करें","mr":"होम/ब्राउज़/शोधमधून वाहिन्या लपवा किंवा वर-खाली करा","ta":"முகப்பு/உலாவு/தேடலில் சேனல்களை மறை அல்லது மேல்-கீழ் நகர்த்து","te":"హోమ్/బ్రౌజ్/శోధన నుండి ఛానెల్‌లను దాచండి లేదా పైకి కిందకి కదిలించండి","bn":"হোম/ব্রাউজ/অনুসন্ধান থেকে চ্যানেল লুকান বা উপরে-নিচে সরান"},"UI Language":{"hi":"UI भाषा","mr":"UI भाषा","ta":"UI மொழி","te":"UI భాష","bn":"UI ভাষা"},"UI language":{"hi":"UI भाषा","mr":"UI भाषा","ta":"UI மொழி","te":"UI భాష","bn":"UI ভাষা"},"Interface language for Lucifer AstraX":{"hi":"Lucifer AstraX की इंटरफ़ेस भाषा","mr":"Lucifer AstraX ची इंटरफेस भाषा","ta":"Lucifer AstraX இன் இடைமுக மொழி","te":"Lucifer AstraX ఇంటర్‌ఫేస్ భాష","bn":"Lucifer AstraX এর ইন্টারফেস ভাষা"},"Choose the language for menus, dialogs and new feature screens.":{"hi":"मेन्यू, डायलॉग और नई सुविधाओं की भाषा चुनें।","mr":"मेनू, डायलॉग आणि नवीन वैशिष्ट्यांची भाषा निवडा.","ta":"மெனுக்கள், உரையாடல்கள் மற்றும் புதிய அம்சங்களுக்கான மொழியைத் தேர்ந்தெடுக்கவும்.","te":"మెనూలు, డైలాగ్‌లు మరియు కొత్త ఫీచర్ స్క్రీన్‌ల కోసం భాషను ఎంచుకోండి.","bn":"মেনু, ডায়ালগ ও নতুন ফিচার পর্দার ভাষা বেছে নিন।"},"TV & Desktop Controls":{"hi":"टीवी और डेस्कटॉप नियंत्रण","mr":"टीव्ही आणि डेस्कटॉप नियंत्रण","ta":"டிவி மற்றும் டெஸ்க்டாப் கட்டுப்பாடுகள்","te":"టీవీ & డెస్క్‌టాప్ నియంత్రణలు","bn":"টিভি ও ডেস্কটপ নিয়ন্ত্রণ"},"TV & Remote Controls":{"hi":"टीवी और रिमोट नियंत्रण","mr":"टीव्ही आणि रिमोट नियंत्रण","ta":"டிவி மற்றும் ரிமோட் கட்டுப்பாடுகள்","te":"టీవీ & రిమోట్ నియంత్రణలు","bn":"টিভি ও রিমোট নিয়ন্ত্রণ"},"Quick channel zapping":{"hi":"तेज़ चैनल ज़ैपिंग","mr":"जलद चॅनेल झॅपिंग","ta":"விரைவு சேனல் மாற்றம்","te":"వేగవంతమైన ఛానెల్ జాపింగ్","bn":"দ্রুত চ্যানেল জ্যাপিং"},"Ch+ / Ch− switches channels; type a channel number for direct tuning; press Recall for the last channel.":{"hi":"Ch+ / Ch− से चैनल बदलें; सीधे नंबर टाइप करें; पिछले चैनल के लिए Recall दबाएँ।","mr":"Ch+ / Ch− ने वाहिनी बदला; थेट क्रमांक टाइप करा; मागील वाहिनीसाठी Recall दाबा.","ta":"Ch+ / Ch− சேனலை மாற்றும்; நேரடி எண்ணை உள்ளிடவும்; கடைசி சேனலுக்கு Recall அழுத்தவும்.","te":"Ch+ / Ch− ఛానెల్ మారుస్తుంది; నేరుగా నంబర్ టైప్ చేయండి; చివరి ఛానెల్ కోసం Recall నొక్కండి.","bn":"Ch+ / Ch− চ্যানেল বদলায়; সরাসরি নম্বর টাইপ করুন; শেষ চ্যানেলের জন্য Recall চাপুন।"},"Recent channels & mini player":{"hi":"हाल के चैनल और मिनी प्लेयर","mr":"अलीकडील वाहिन्या आणि मिनी प्लेयर","ta":"சமீபத்திய சேனல்கள் மற்றும் மினி பிளேயர்","te":"ఇటీవలి ఛానెల్‌లు & మినీ ప్లేయర్","bn":"সাম্প্রতিক চ্যানেল ও মিনি প্লেয়ার"},"Show a floating mini player and a Recents row while browsing channels.":{"hi":"चैनल ब्राउज़ करते समय फ़्लोटिंग मिनी प्लेयर और हाल के चैनल दिखाएँ।","mr":"वाहिन्या ब्राउझ करताना फ्लोटिंग मिनी प्लेयर आणि अलीकडील वाहिन्या दाखवा.","ta":"சேனல்களை உலாவும்போது மிதக்கும் மினி பிளேயர் மற்றும் சமீபத்திய சேனல்களைக் காட்டு.","te":"ఛానెల్‌లను బ్రౌజ్ చేస్తున్నప్పుడు ఫ్లోటింగ్ మినీ ప్లేయర్ మరియు ఇటీవలి ఛానెల్‌లను చూపించు.","bn":"চ্যানেল ব্রাউজ করার সময় ফ্লোটিং মিনি প্লেয়ার ও সাম্প্রতিক চ্যানেল দেখান।"},"Voice search":{"hi":"बोलकर खोजें","mr":"बोलून शोधा","ta":"குரல் தேடல்","te":"వాయిస్ శోధన","bn":"ভয়েস অনুসন্ধান"},"Use Google Assistant / remote voice button to search channels, guide and VOD.":{"hi":"Google Assistant / रिमोट वॉइस बटन से चैनल, गाइड और VOD खोजें।","mr":"Google Assistant / रिमोट व्हॉइस बटनाने वाहिन्या, गाइड आणि VOD शोधा.","ta":"Google Assistant / ரிமோட் குரல் பொத்தானைக் கொண்டு சேனல், கைடு, VOD தேடுங்கள்.","te":"Google Assistant / రిమోట్ వాయిస్ బటన్‌తో ఛానెల్‌లు, గైడ్, VOD వెతకండి.","bn":"Google Assistant / রিমোট ভয়েস বোতাম দিয়ে চ্যানেল, গাইড ও VOD খুঁজুন।"},"Watch Next on Android TV home":{"hi":"Android TV होम पर Watch Next","mr":"Android TV होमवर Watch Next","ta":"Android TV முகப்பில் Watch Next","te":"Android TV హోమ్‌లో Watch Next","bn":"Android TV হোমে Watch Next"},"Publish favourites and recent channels to the Android TV home screen.":{"hi":"पसंदीदा और हाल के चैनल Android TV होम स्क्रीन पर दिखाएँ।","mr":"आवडत्या आणि अलीकडील वाहिन्या Android TV होम स्क्रीनवर दाखवा.","ta":"பிடித்தவை மற்றும் சமீபத்திய சேனல்களை Android TV முகப்புத் திரையில் வெளியிடு.","te":"ఇష్టమైనవి మరియు ఇటీవలి ఛానెల్‌లను Android TV హోమ్ స్క్రీన్‌కు పంపండి.","bn":"পছন্দের ও সাম্প্রতিক চ্যানেল Android TV হোম স্ক্রিনে প্রকাশ করুন।"},"Decoder mode":{"hi":"डिकोडर मोड","mr":"डिकोडर मोड","ta":"டிகோடர் பயன்முறை","te":"డీకోడర్ మోడ్","bn":"ডিকোডার মোড"},"Auto / Hardware / Software video decoder for Android TV.":{"hi":"Android TV के लिए Auto / Hardware / Software वीडियो डिकोडर।","mr":"Android TV साठी Auto / Hardware / Software व्हिडिओ डिकोडर.","ta":"Android TV க்கான Auto / Hardware / Software வீடியோ டிகோடர்.","te":"Android TV కోసం Auto / Hardware / Software వీడియో డీకోడర్.","bn":"Android TV এর জন্য Auto / Hardware / Software ভিডিও ডিকোডার।"},"Tunneled playback (4K)":{"hi":"टनल्ड प्लेबैक (4K)","mr":"टनेल्ड प्लेबॅक (4K)","ta":"டன்னல்டு பிளேபேக் (4K)","te":"టన్నెల్డ్ ప్లేబ్యాక్ (4K)","bn":"টানেলড প্লেব্যাক (4K)"},"Use tunneled MediaCodec playback for smoother 4K on supported Android TV devices.":{"hi":"समर्थित Android TV पर स्मूद 4K के लिए टनल्ड MediaCodec प्लेबैक।","mr":"समर्थित Android TV वर स्मूद 4K साठी टनेल्ड MediaCodec प्लेबॅक.","ta":"ஆதரிக்கப்படும் Android TV இல் மென்மையான 4K க்கு டன்னல்டு MediaCodec பிளேபேக்.","te":"మద్దతు ఉన్న Android TV లలో స్మూత్ 4K కోసం టన్నెల్డ్ MediaCodec ప్లేబ్యాక్.","bn":"সমর্থিত Android TV-তে মসৃণ 4K-এর জন্য টানেলড MediaCodec প্লেব্যাক।"},"Auto":{"hi":"ऑटो","mr":"ऑटो","ta":"தானியங்கி","te":"ఆటో","bn":"অটো"},"Hardware":{"hi":"हार्डवेयर","mr":"हार्डवेअर","ta":"வன்பொருள்","te":"హార్డ్‌వేర్","bn":"হার্ডওয়্যার"},"Software":{"hi":"सॉफ्टवेयर","mr":"सॉफ्टवेअर","ta":"மென்பொருள்","te":"సాఫ్ట్‌వేర్","bn":"সফটওয়্যার"},"Mini player":{"hi":"मिनी प्लेयर","mr":"मिनी प्लेयर","ta":"மினி பிளேயர்","te":"మినీ ప్లేయర్","bn":"মিনি প্লেয়ার"},"Always-on-top mini player":{"hi":"ऑलवेज़-ऑन-टॉप मिनी प्लेयर","mr":"नेहमी-वर मिनी प्लेयर","ta":"எப்போதும் மேலே இருக்கும் மினி பிளேயர்","te":"ఎల్లప్పుడూ పైన ఉండే మినీ ప్లేయర్","bn":"সর্বদা উপরে থাকা মিনি প্লেয়ার"},"Shrink the app to a compact always-on-top video window and restore it with one click.":{"hi":"ऐप को छोटी हमेशा ऊपर रहने वाली वीडियो विंडो में बदलें और एक क्लिक में वापस लाएँ।","mr":"अॅपला लहान नेहमी वर राहणाऱ्या व्हिडिओ विंडोमध्ये बदला आणि एका क्लिकमध्ये परत आणा.","ta":"செயலியை எப்போதும் மேலே இருக்கும் சிறிய வீடியோ சாளரமாகக் குறைத்து ஒரே கிளிக்கில் மீட்டமைக்கவும்.","te":"యాప్‌ను ఎల్లప్పుడూ పైన ఉండే చిన్న వీడియో విండోగా చిన్నది చేసి ఒక క్లిక్‌తో పునరుద్ధరించండి.","bn":"অ্যাপকে সর্বদা উপরে থাকা ছোট ভিডিও উইন্ডোতে ছোট করুন ও এক ক্লিকে ফিরিয়ে আনুন।"},"Picture-in-Picture":{"hi":"पिक्चर-इन-पिक्चर","mr":"पिक्चर-इन-पिक्चर","ta":"பிக்சர்-இன்-பிக்சர்","te":"పిక్చర్-ఇన్-పిక్చర్","bn":"পিকচার-ইন-পিকচার"},"Open PiP mode":{"hi":"PiP मोड खोलें","mr":"PiP मोड उघडा","ta":"PiP பயன்முறையைத் திற","te":"PiP మోడ్ తెరవండి","bn":"PiP মোড খুলুন"},"Float the live video above other desktop apps.":{"hi":"लाइव वीडियो को अन्य डेस्कटॉप ऐप्स के ऊपर दिखाएँ।","mr":"लाइव्ह व्हिडिओ इतर डेस्कटॉप अॅप्सवर दाखवा.","ta":"நேரலை வீடியோவை மற்ற டெஸ்க்டாப் செயலிகளுக்கு மேலே மிதக்கச் செய்.","te":"లైవ్ వీడియోను ఇతర డెస్క్‌టాప్ యాప్‌ల పైన తేలియాడేలా చేయండి.","bn":"লাইভ ভিডিও অন্য ডেস্কটপ অ্যাপের উপরে ভাসান।"},"Open new window":{"hi":"नई विंडो खोलें","mr":"नवीन विंडो उघडा","ta":"புதிய சாளரத்தைத் திற","te":"కొత్త విండో తెరవండి","bn":"নতুন উইন্ডো খুলুন"},"Open another independent Lucifer AstraX window.":{"hi":"एक और स्वतंत्र Lucifer AstraX विंडो खोलें।","mr":"आणखी एक स्वतंत्र Lucifer AstraX विंडो उघडा.","ta":"மற்றொரு தனித்த Lucifer AstraX சாளரத்தைத் திற.","te":"మరో స్వతంత్ర Lucifer AstraX విండో తెరవండి.","bn":"আরেকটি স্বতন্ত্র Lucifer AstraX উইন্ডো খুলুন।"},"Keyboard shortcuts":{"hi":"कीबोर्ड शॉर्टकट","mr":"कीबोर्ड शॉर्टकट","ta":"விசைப்பலகை குறுக்குவழிகள்","te":"కీబోర్డ్ షార్ట్‌కట్‌లు","bn":"কীবোর্ড শর্টকাট"},"Space play/pause, arrows seek/volume, F fullscreen, P PiP, T mini player, M mute, digits zap, 0–9 channel number.":{"hi":"Space प्ले/पॉज़, तीर सीक/वॉल्यूम, F फुलस्क्रीन, P PiP, T मिनी प्लेयर, M म्यूट, अंकों से चैनल नंबर।","mr":"Space प्ले/पॉज, बाण सीक/व्हॉल्यूम, F फुलस्क्रीन, P PiP, T मिनी प्लेयर, M म्यूट, अंकांनी चॅनेल क्रमांक.","ta":"Space இயக்கு/இடைநிறுத்து, அம்புகள் தேடல்/ஒலி, F முழுத்திரை, P PiP, T மினி பிளேயர், M ஒலியை முடக்கு, எண்களால் சேனல் எண்.","te":"Space ప్లే/పాజ్, బాణాలు సీక్/వాల్యూమ్, F ఫుల్‌స్క్రీన్, P PiP, T మినీ ప్లేయర్, M మ్యూట్, అంకెలతో ఛానెల్ నంబర్.","bn":"Space প্লে/পজ, তীর সিক/ভলিউম, F ফুলস্ক্রিন, P PiP, T মিনি প্লেয়ার, M মিউট, অঙ্ক দিয়ে চ্যানেল নম্বর।"},"Start recording":{"hi":"रिकॉर्डिंग शुरू करें","mr":"रेकॉर्डिंग सुरू करा","ta":"பதிவு செய்யத் தொடங்கு","te":"రికార్డింగ్ ప్రారంభించు","bn":"রেকর্ডিং শুরু করুন"},"Stop recording":{"hi":"रिकॉर्डिंग रोकें","mr":"रेकॉर्डिंग थांबवा","ta":"பதிவை நிறுத்து","te":"రికార్డింగ్ ఆపు","bn":"রেকর্ডিং বন্ধ করুন"},"Recording":{"hi":"रिकॉर्डिंग","mr":"रेकॉर्डिंग","ta":"பதிவு செய்கிறது","te":"రికార్డింగ్","bn":"রেকর্ডিং"},"Record the current stream to a WebM file from the system tray.":{"hi":"सिस्टम ट्रे से मौजूदा स्ट्रीम को WebM फ़ाइल में रिकॉर्ड करें।","mr":"सिस्टम ट्रेमधून सध्याची स्ट्रीम WebM फाइलमध्ये रेकॉर्ड करा.","ta":"தற்போதைய ஸ்ட்ரீமை சிஸ்டம் டிரேயிலிருந்து WebM கோப்பாக பதிவு செய்.","te":"ప్రస్తుత స్ట్రీమ్‌ను సిస్టమ్ ట్రే నుండి WebM ఫైల్‌గా రికార్డ్ చేయండి.","bn":"সিস্টেম ট্রে থেকে বর্তমান স্ট্রিম WebM ফাইলে রেকর্ড করুন।"},"Open recordings folder":{"hi":"रिकॉर्डिंग फ़ोल्डर खोलें","mr":"रेकॉर्डिंग फोल्डर उघडा","ta":"பதிவுகள் கோப்புறையைத் திற","te":"రికార్డింగ్‌ల ఫోల్డర్ తెరవండి","bn":"রেকর্ডিং ফোল্ডার খুলুন"},"Last channel":{"hi":"पिछला चैनल","mr":"मागील वाहिनी","ta":"கடைசி சேனல்","te":"చివరి ఛానెల్","bn":"শেষ চ্যানেল"},"Recent channels":{"hi":"हाल के चैनल","mr":"अलीकडील वाहिन्या","ta":"சமீபத்திய சேனல்கள்","te":"ఇటీవలి ఛానెల్‌లు","bn":"সাম্প্রতিক চ্যানেল"},"Minimize player":{"hi":"प्लेयर छोटा करें","mr":"प्लेयर लहान करा","ta":"பிளேயரைச் சிறிதாக்கு","te":"ప్లేయర్‌ను చిన్నది చేయి","bn":"প্লেয়ার ছোট করুন"},"Close mini player":{"hi":"मिनी प्लेयर बंद करें","mr":"मिनी प्लेयर बंद करा","ta":"மினி பிளேயரை மூடு","te":"మినీ ప్లేయర్ మూసివేయి","bn":"মিনি প্লেয়ার বন্ধ করুন"},"Play or pause":{"hi":"चलाएँ या रोकें","mr":"प्ले किंवा थांबवा","ta":"இயக்கு அல்லது இடைநிறுத்து","te":"ప్లే లేదా పాజ్","bn":"চালান বা থামান"},"Previous channel":{"hi":"पिछला चैनल","mr":"मागील वाहिनी","ta":"முந்தைய சேனல்","te":"మునుపటి ఛానెల్","bn":"আগের চ্যানেল"},"Next channel":{"hi":"अगला चैनल","mr":"पुढील वाहिनी","ta":"அடுத்த சேனல்","te":"తదుపరి ఛానెల్","bn":"পরের চ্যানেল"},"Mute or unmute":{"hi":"आवाज़ बंद/चालू करें","mr":"आवाज बंद/चालू करा","ta":"ஒலியை முடக்கு/இயக்கு","te":"మ్యూట్ లేదా అన్‌మ్యూట్","bn":"শব্দ বন্ধ/চালু করুন"},"Video quality":{"hi":"वीडियो गुणवत्ता","mr":"व्हिडिओ गुणवत्ता","ta":"வீடியோ தரம்","te":"వీడియో నాణ్యత","bn":"ভিডিও গুণমান"},"Audio track":{"hi":"ऑडियो ट्रैक","mr":"ऑडिओ ट्रॅक","ta":"ஒலி டிராக்","te":"ఆడియో ట్రాక్","bn":"অডিও ট্র্যাক"},"Subtitles":{"hi":"सबटाइटल","mr":"उपशीर्षके","ta":"வசன வரிகள்","te":"సబ్‌టైటిల్స్","bn":"সাবটাইটেল"},"Aspect ratio":{"hi":"आस्पेक्ट अनुपात","mr":"आस्पेक्ट गुणोत्तर","ta":"விகிதம்","te":"ఆస్పెక్ట్ నిష్పత్తి","bn":"আসপেক্ট অনুপাত"},"Sleep timer":{"hi":"स्लीप टाइमर","mr":"स्लीप टायमर","ta":"தூக்க டைமர்","te":"స్లీప్ టైమర్","bn":"স্লিপ টাইমার"},"Fullscreen":{"hi":"फुलस्क्रीन","mr":"फुलस्क्रीन","ta":"முழுத்திரை","te":"ఫుల్‌స్క్రీన్","bn":"ফুলস্ক্রিন"},"Retry stream":{"hi":"स्ट्रीम फिर आज़माएँ","mr":"स्ट्रीम पुन्हा प्रयत्न","ta":"ஸ்ட்ரீமை மீண்டும் முயற்சி","te":"స్ట్రీమ్ మళ్లీ ప్రయత్నించు","bn":"স্ট্রিম আবার চেষ্টা করুন"},"Player volume":{"hi":"प्लेयर वॉल्यूम","mr":"प्लेयर व्हॉल्यूम","ta":"பிளேயர் ஒலி அளவு","te":"ప్లేయర్ వాల్యూమ్","bn":"প্লেয়ার ভলিউম"},"Muted":{"hi":"म्यूट","mr":"म्यूट","ta":"ஒலி முடக்கப்பட்டது","te":"మ్యూట్","bn":"মিউট"},"Unmuted":{"hi":"आवाज़ चालू","mr":"आवाज चालू","ta":"ஒலி இயக்கத்தில்","te":"అన్‌మ్యూట్","bn":"শব্দ চালু"},"Paused":{"hi":"रुका हुआ","mr":"थांबले","ta":"இடைநிறுத்தப்பட்டது","te":"పాజ్ అయింది","bn":"বিরত"},"Playing":{"hi":"चल रहा है","mr":"सुरू आहे","ta":"இயங்குகிறது","te":"ప్లే అవుతోంది","bn":"চলছে"},"Live stream - seeking is not available":{"hi":"लाइव स्ट्रीम - सीक उपलब्ध नहीं है","mr":"लाइव्ह स्ट्रीम - सीक उपलब्ध नाही","ta":"நேரலை ஸ்ட்ரீம் - தேடல் கிடைக்கவில்லை","te":"లైవ్ స్ట్రీమ్ - సీక్ అందుబాటులో లేదు","bn":"লাইভ স্ট্রিম - সিক উপলব্ধ নয়"},"StreamBox sources":{"hi":"StreamBox स्रोत","mr":"StreamBox स्रोत","ta":"StreamBox மூலங்கள்","te":"StreamBox మూలాలు","bn":"StreamBox সূত্র"},"Choose active sources · add, edit links or remove":{"hi":"सक्रिय स्रोत चुनें · लिंक जोड़ें, बदलें या हटाएँ","mr":"सक्रिय स्रोत निवडा · लिंक जोडा, बदला किंवा काढा","ta":"செயலில் உள்ள மூலங்களைத் தேர்வு செய் · இணைப்புகளைச் சேர், திருத்து அல்லது நீக்கு","te":"యాక్టివ్ మూలాలను ఎంచుకోండి · లింక్‌లు జోడించండి, సవరించండి లేదా తీసివేయండి","bn":"সক্রিয় সূত্র বাছুন · লিংক যোগ, সম্পাদনা বা মুছুন"},"Free TV playlist link":{"hi":"फ्री टीवी प्लेलिस्ट लिंक","mr":"फ्री टीव्ही प्लेलिस्ट लिंक","ta":"இலவச டிவி பிளேலிஸ்ட் இணைப்பு","te":"ఫ్రీ టీవీ ప్లేలిస్ట్ లింక్","bn":"ফ্রি টিভি প্লেলিস্ট লিংক"},"Paste a StreamBox link and save it as the Main source":{"hi":"StreamBox लिंक पेस्ट करें और मुख्य स्रोत के रूप में सहेजें","mr":"StreamBox लिंक पेस्ट करा आणि मुख्य स्रोत म्हणून जतन करा","ta":"StreamBox இணைப்பை ஒட்டி முதன்மை மூலமாகச் சேமி","te":"StreamBox లింక్‌ను పేస్ట్ చేసి ప్రధాన మూలంగా సేవ్ చేయండి","bn":"StreamBox লিংক পেস্ট করে প্রধান সূত্র হিসেবে সংরক্ষণ করুন"},"Phone remote & sync":{"hi":"फोन रिमोट और सिंक","mr":"फोन रिमोट आणि सिंक","ta":"ஃபோன் ரிமோட் மற்றும் ஒத்திசைவு","te":"ఫోన్ రిమోట్ & సింక్","bn":"ফোন রিমোট ও সিঙ্ক"},"Playback & buffer":{"hi":"प्लेबैक और बफ़र","mr":"प्लेबॅक आणि बफर","ta":"பிளேபேக் மற்றும் இடையகம்","te":"ప్లేబ్యాక్ & బఫర్","bn":"প্লেব্যাক ও বাফার"},"Quality, subtitles, aspect, auto-reconnect, buffer size and PiP":{"hi":"गुणवत्ता, सबटाइटल, आस्पेक्ट, ऑटो-रीकनेक्ट, बफ़र आकार और PiP","mr":"गुणवत्ता, उपशीर्षके, आस्पेक्ट, ऑटो-रीकनेक्ट, बफर आकार आणि PiP","ta":"தரம், வசன வரிகள், விகிதம், தானியங்கி மறுஇணைப்பு, இடையக அளவு மற்றும் PiP","te":"నాణ్యత, సబ్‌టైటిల్స్, ఆస్పెక్ట్, ఆటో-రీకనెక్ట్, బఫర్ పరిమాణం & PiP","bn":"গুণমান, সাবটাইটেল, আসপেক্ট, অটো-রিকানেক্ট, বাফার আকার ও PiP"},"TV Guide & Reminders":{"hi":"टीवी गाइड और रिमाइंडर","mr":"टीव्ही गाइड आणि स्मरण","ta":"டிவி கைடு மற்றும் நினைவூட்டல்கள்","te":"టీవీ గైడ్ & రిమైండర్‌లు","bn":"টিভি গাইড ও রিমাইন্ডার"},"EPG timeline grid, programme search, reminders and catch-up":{"hi":"EPG टाइमलाइन ग्रिड, कार्यक्रम खोज, रिमाइंडर और कैच-अप","mr":"EPG टाइमलाइन ग्रिड, कार्यक्रम शोध, स्मरण आणि कॅच-अप","ta":"EPG காலவரிசை கட்டம், நிகழ்ச்சித் தேடல், நினைவூட்டல்கள் மற்றும் கேட்ச்-அப்","te":"EPG టైమ్‌లైన్ గ్రిడ్, కార్యక్రమ శోధన, రిమైండర్‌లు & క్యాచ్-అప్","bn":"EPG টাইমলাইন গ্রিড, অনুষ্ঠান অনুসন্ধান, রিমাইন্ডার ও ক্যাচ-আপ"},"Source health":{"hi":"स्रोत स्वास्थ्य","mr":"स्रोत स्थिती","ta":"மூல ஆரோக்கியம்","te":"మూలాల ఆరోగ్యం","bn":"সূত্রের স্বাস্থ্য"},"Latency, channel counts, last success and expired ID detection":{"hi":"लेटेंसी, चैनल संख्या, अंतिम सफलता और समाप्त ID पहचान","mr":"लेटन्सी, वाहिनी संख्या, शेवटचे यश आणि कालबाह्य ID ओळख","ta":"தாமதம், சேனல் எண்ணிக்கை, கடைசி வெற்றி மற்றும் காலாவதியான ID கண்டறிதல்","te":"లేటెన్సీ, ఛానెల్ సంఖ్యలు, చివరి విజయం & గడువు ముగిసిన ID గుర్తింపు","bn":"লেটেন্সি, চ্যানেল সংখ্যা, শেষ সাফল্য ও মেয়াদোত্তীর্ণ ID শনাক্তকরণ"},"Channel languages":{"hi":"चैनल भाषाएँ","mr":"वाहिनी भाषा","ta":"சேனல் மொழிகள்","te":"ఛానెల్ భాషలు","bn":"চ্যানেল ভাষা"},"Multi-select channel languages":{"hi":"कई चैनल भाषाएँ चुनें","mr":"अनेक वाहिनी भाषा निवडा","ta":"பல சேனல் மொழிகளைத் தேர்வு செய்","te":"బహుళ ఛానెల్ భాషలను ఎంచుకోండి","bn":"একাধিক চ্যানেল ভাষা বাছুন"},"Appearance":{"hi":"दिखावट","mr":"दिसणे","ta":"தோற்றம்","te":"రూపం","bn":"চেহারা"},"Fonts, theme and liquid glass":{"hi":"फ़ॉन्ट, थीम और लिक्विड ग्लास","mr":"फॉन्ट, थीम आणि लिक्विड ग्लास","ta":"எழுத்துரு, தீம் மற்றும் லிக்விட் கிளாஸ்","te":"ఫాంట్లు, థీమ్ & లిక్విడ్ గ్లాస్","bn":"ফন্ট, থিম ও লিকুইড গ্লাস"},"Refresh StreamBox":{"hi":"StreamBox रीफ़्रेश करें","mr":"StreamBox रिफ्रेश करा","ta":"StreamBox புதுப்பி","te":"StreamBox రిఫ్రెష్ చేయి","bn":"StreamBox রিফ্রেশ করুন"},"Fetch fresh links without losing working sources":{"hi":"काम करने वाले स्रोत खोए बिना नए लिंक लाएँ","mr":"कार्यरत स्रोत न गमावता नवीन लिंक आणा","ta":"செயல்படும் மூலங்களை இழக்காமல் புதிய இணைப்புகளைப் பெறு","te":"పనిచేసే మూలాలను కోల్పోకుండా కొత్త లింక్‌లను తీసుకురండి","bn":"কাজ করা সূত্র না হারিয়ে নতুন লিংক আনুন"},"Startup screen":{"hi":"शुरुआती स्क्रीन","mr":"सुरुवाती स्क्रीन","ta":"தொடக்கத் திரை","te":"ప్రారంభ స్క్రీన్","bn":"শুরুর পর্দা"},"Choose where the app opens":{"hi":"ऐप कहाँ खुले, चुनें","mr":"अॅप कुठे उघडेल ते निवडा","ta":"செயலி எங்கு திறக்க வேண்டும் எனத் தேர்வு செய்","te":"యాప్ ఎక్కడ తెరవాలో ఎంచుకోండి","bn":"অ্যাপ কোথায় খুলবে বাছুন"},"Clear favourites":{"hi":"पसंदीदा साफ़ करें","mr":"आवडते साफ करा","ta":"பிடித்தவைகளை அழி","te":"ఇష్టమైనవి తొలగించు","bn":"পছন্দের মুছুন"},"Remove every saved channel":{"hi":"सहेजे गए सभी चैनल हटाएँ","mr":"जतन केलेल्या सर्व वाहिन्या काढा","ta":"சேமித்த அனைத்து சேனல்களையும் நீக்கு","te":"సేవ్ చేసిన అన్ని ఛానెల్‌లను తీసివేయి","bn":"সংরক্ষিত সব চ্যানেল সরান"},"Clear recently watched":{"hi":"हाल में देखे गए साफ़ करें","mr":"अलीकडे पाहिलेले साफ करा","ta":"சமீபத்தில் பார்த்ததை அழி","te":"ఇటీవల చూసినవి తొలగించు","bn":"সাম্প্রতিক দেখা মুছুন"},"Return source, language and category to defaults":{"hi":"स्रोत, भाषा और श्रेणी डिफ़ॉल्ट पर लौटाएँ","mr":"स्रोत, भाषा आणि श्रेणी डीफॉल्टवर परत आणा","ta":"மூலம், மொழி, வகையை இயல்புநிலைக்கு மீட்டமை","te":"మూలం, భాష, వర్గాన్ని డిఫాల్ట్‌కు తిరిగి తీసుకురండి","bn":"সূত্র, ভাষা ও বিভাগ ডিফল্টে ফেরান"},"Check for updates":{"hi":"अपडेट जाँचें","mr":"अपडेट तपासा","ta":"புதுப்பிப்புகளைச் சரிபார்","te":"అప్‌డేట్‌ల కోసం తనిఖీ చేయి","bn":"আপডেট পরীক্ষা করুন"},"About Lucifer AstraX":{"hi":"Lucifer AstraX के बारे में","mr":"Lucifer AstraX बद्दल","ta":"Lucifer AstraX பற்றி","te":"Lucifer AstraX గురించి","bn":"Lucifer AstraX সম্পর্কে"},"StreamBox, browsing and appearance":{"hi":"StreamBox, ब्राउज़िंग और दिखावट","mr":"StreamBox, ब्राउझिंग आणि दिसणे","ta":"StreamBox, உலாவல் மற்றும் தோற்றம்","te":"StreamBox, బ్రౌజింగ్ & రూపం","bn":"StreamBox, ব্রাউজিং ও চেহারা"},"General":{"hi":"सामान्य","mr":"सामान्य","ta":"பொது","te":"సాధారణం","bn":"সাধারণ"},"Library":{"hi":"लाइब्रेरी","mr":"लायब्ररी","ta":"நூலகம்","te":"లైబ్రరీ","bn":"লাইব্রেরি"},"About":{"hi":"जानकारी","mr":"माहिती","ta":"பற்றி","te":"గురించి","bn":"সম্পর্কে"},"Sources refreshed":{"hi":"स्रोत रीफ़्रेश हुए","mr":"स्रोत रिफ्रेश झाले","ta":"மூலங்கள் புதுப்பிக்கப்பட்டன","te":"మూలాలు రిఫ్రెష్ అయ్యాయి","bn":"সূত্র রিফ্রেশ হয়েছে"},"Filters reset":{"hi":"फ़िल्टर रीसेट हुए","mr":"फिल्टर रिसेट झाले","ta":"வடிகட்டிகள் மீட்டமைக்கப்பட்டன","te":"ఫిల్టర్‌లు రీసెట్ అయ్యాయి","bn":"ফিল্টার রিসেট হয়েছে"},"Added to favourites":{"hi":"पसंदीदा में जोड़ा गया","mr":"आवडत्यांत जोडले","ta":"பிடித்தவையில் சேர்க்கப்பட்டது","te":"ఇష్టమైనవాటికి జోడించబడింది","bn":"পছন্দে যোগ হয়েছে"},"Removed from favourites":{"hi":"पसंदीदा से हटाया गया","mr":"आवडत्यांतून काढले","ta":"பிடித்தவையிலிருந்து நீக்கப்பட்டது","te":"ఇష్టమైనవాటి నుండి తీసివేయబడింది","bn":"পছন্দ থেকে সরানো হয়েছে"},"Profile switched":{"hi":"प्रोफ़ाइल बदल गई","mr":"प्रोफाइल बदलले","ta":"சுயவிவரம் மாற்றப்பட்டது","te":"ప్రొఫైల్ మార్చబడింది","bn":"প্রোফাইল বদলানো হয়েছে"},"Enter a name first":{"hi":"पहले नाम दर्ज करें","mr":"आधी नाव टाका","ta":"முதலில் பெயரை உள்ளிடவும்","te":"ముందు పేరు నమోదు చేయండి","bn":"আগে নাম দিন"},"No results match your search and filters.":{"hi":"आपकी खोज और फ़िल्टर से कोई नतीजा नहीं मिला।","mr":"तुमचा शोध आणि फिल्टरशी जुळणारा निकाल नाही.","ta":"உங்கள் தேடல் மற்றும் வடிகட்டிகளுடன் பொருந்தும் முடிவுகள் இல்லை.","te":"మీ శోధన మరియు ఫిల్టర్‌లకు సరిపోయే ఫలితాలు లేవు.","bn":"আপনার অনুসন্ধান ও ফিল্টারের সঙ্গে মিলছে এমন ফলাফল নেই।"},"Try a shorter keyword or reset a filter.":{"hi":"छोटा कीवर्ड आज़माएँ या फ़िल्टर रीसेट करें।","mr":"लहान कीवर्ड वापरा किंवा फिल्टर रीसेट करा.","ta":"சிறிய சொல்லை முயற்சிக்கவும் அல்லது வடிகட்டியை மீட்டமைக்கவும்.","te":"చిన్న కీవర్డ్ ప్రయత్నించండి లేదా ఫిల్టర్ రీసెట్ చేయండి.","bn":"ছোট কীওয়ার্ড চেষ্টা করুন বা ফিল্টার রিসেট করুন।"},"Nothing here yet":{"hi":"यहाँ अभी कुछ नहीं है","mr":"इथे अजून काही नाही","ta":"இங்கே இன்னும் எதுவும் இல்லை","te":"ఇక్కడ ఇంకా ఏమీ లేదు","bn":"এখানে এখনো কিছু নেই"},"Continue watching":{"hi":"देखना जारी रखें","mr":"पाहणे सुरू ठेवा","ta":"பார்ப்பதைத் தொடர்","te":"చూడటం కొనసాగించండి","bn":"দেখা চালিয়ে যান"},"Recently watched":{"hi":"हाल में देखा","mr":"अलीकडे पाहिलेले","ta":"சமீபத்தில் பார்த்தது","te":"ఇటీవల చూసినవి","bn":"সাম্প্রতিক দেখা"},"Your favourites":{"hi":"आपके पसंदीदा","mr":"तुमचे आवडते","ta":"உங்கள் பிடித்தவை","te":"మీ ఇష్టమైనవి","bn":"আপনার পছন্দের"},"Loading StreamBox sources…":{"hi":"StreamBox स्रोत लोड हो रहे हैं…","mr":"StreamBox स्रोत लोड होत आहेत…","ta":"StreamBox மூலங்கள் ஏற்றப்படுகின்றன…","te":"StreamBox మూలాలు లోడ్ అవుతున్నాయి…","bn":"StreamBox সূত্র লোড হচ্ছে…"},"No catalogue loaded. Pull down to retry.":{"hi":"कोई कैटलॉग लोड नहीं हुआ। दोबारा कोशिश के लिए नीचे खींचें।","mr":"कॅटलॉग लोड झाला नाही. पुन्हा प्रयत्नासाठी खाली ओढा.","ta":"பட்டியல் ஏற்றப்படவில்லை. மீண்டும் முயற்சிக்க கீழே இழுக்கவும்.","te":"కేటలాగ్ లోడ్ కాలేదు. మళ్లీ ప్రయత్నించడానికి కిందకి లాగండి.","bn":"ক্যাটালগ লোড হয়নি। আবার চেষ্টা করতে নিচে টানুন।"},"Refreshing StreamBox sources…":{"hi":"StreamBox स्रोत रीफ़्रेश हो रहे हैं…","mr":"StreamBox स्रोत रिफ्रेश होत आहेत…","ta":"StreamBox மூலங்கள் புதுப்பிக்கப்படுகின்றன…","te":"StreamBox మూలాలు రిఫ్రెష్ అవుతున్నాయి…","bn":"StreamBox সূত্র রিফ্রেশ হচ্ছে…"},"Active":{"hi":"सक्रिय","mr":"सक्रिय","ta":"செயலில்","te":"యాక్టివ్","bn":"সক্রিয়"},"Current":{"hi":"वर्तमान","mr":"सध्याचे","ta":"தற்போதைய","te":"ప్రస్తుత","bn":"বর্তমান"},"Create profile":{"hi":"प्रोफ़ाइल बनाएँ","mr":"प्रोफाइल तयार करा","ta":"சுயவிவரத்தை உருவாக்கு","te":"ప్రొఫైల్ సృష్టించు","bn":"প্রোফাইল তৈরি করুন"},"Profile kind":{"hi":"प्रोफ़ाइल प्रकार","mr":"प्रोफाइल प्रकार","ta":"சுயவிவர வகை","te":"ప్రొఫైల్ రకం","bn":"প্রোফাইলের ধরন"},"Copy current favourites & folders":{"hi":"वर्तमान पसंदीदा और फ़ोल्डर कॉपी करें","mr":"सध्याचे आवडते आणि फोल्डर कॉपी करा","ta":"தற்போதைய பிடித்தவை மற்றும் கோப்புறைகளை நகலெடு","te":"ప్రస్తుత ఇష్టమైనవి & ఫోల్డర్‌లను కాపీ చేయి","bn":"বর্তমান পছন্দ ও ফোল্ডার কপি করুন"},"Delete profile":{"hi":"प्रोफ़ाइल हटाएँ","mr":"प्रोफाइल हटवा","ta":"சுயவிவரத்தை நீக்கு","te":"ప్రొఫైల్ తొలగించు","bn":"প্রোফাইল মুছুন"},"Delete this profile?":{"hi":"यह प्रोफ़ाइल हटाएँ?","mr":"ही प्रोफाइल हटवायची?","ta":"இந்த சுயவிவரத்தை நீக்கவா?","te":"ఈ ప్రొఫైల్‌ను తొలగించాలా?","bn":"এই প্রোফাইল মুছবেন?"},"Set / change PIN":{"hi":"पिन सेट/बदलें","mr":"पिन सेट/बदला","ta":"பின் அமை/மாற்று","te":"పిన్ సెట్/మార్చు","bn":"পিন সেট/বদলান"},"4-digit PIN":{"hi":"4 अंकों का पिन","mr":"4 अंकी पिन","ta":"4 இலக்க பின்","te":"4 అంకెల పిన్","bn":"৪ সংখ্যার পিন"},"Confirm PIN":{"hi":"पिन दोबारा लिखें","mr":"पिन पुन्हा टाका","ta":"பின்னை உறுதி செய்","te":"పిన్ నిర్ధారించు","bn":"পিন নিশ্চিত করুন"},"PINs do not match":{"hi":"पिन मेल नहीं खाते","mr":"पिन जुळत नाहीत","ta":"பின்கள் பொருந்தவில்லை","te":"పిన్‌లు సరిపోలలేదు","bn":"পিন মিলছে না"},"PIN must be 4 digits":{"hi":"पिन 4 अंकों का होना चाहिए","mr":"पिन 4 अंकी असावा","ta":"பின் 4 இலக்கங்களாக இருக்க வேண்டும்","te":"పిన్ 4 అంకెలు ఉండాలి","bn":"পিন ৪ সংখ্যার হতে হবে"},"PIN required to open this profile":{"hi":"इस प्रोफ़ाइल को खोलने के लिए पिन ज़रूरी है","mr":"ही प्रोफाइल उघडण्यासाठी पिन आवश्यक","ta":"இந்த சுயவிவரத்தைத் திறக்க பின் தேவை","te":"ఈ ప్రొఫైల్ తెరవడానికి పిన్ అవసరం","bn":"এই প্রোফাইল খুলতে পিন প্রয়োজন"},"PIN required to leave Kids Mode":{"hi":"किड्स मोड छोड़ने के लिए पिन ज़रूरी है","mr":"किड्स मोड सोडण्यासाठी पिन आवश्यक","ta":"குழந்தைகள் பயன்முறையை விட்டு வெளியேற பின் தேவை","te":"కిడ్స్ మోడ్ నుండి నిష్క్రమించడానికి పిన్ అవసరం","bn":"কিডস মোড ছাড়তে পিন প্রয়োজন"},"Blocked by Parental Lock":{"hi":"पेरेंटल लॉक से ब्लॉक","mr":"पालक लॉकने ब्लॉक","ta":"பெற்றோர் பூட்டால் தடுக்கப்பட்டது","te":"పేరెంటల్ లాక్ ద్వారా బ్లాక్","bn":"অভিভাবক লক দ্বারা ব্লক"},"Parent PIN required":{"hi":"पेरेंट पिन ज़रूरी","mr":"पालक पिन आवश्यक","ta":"பெற்றோர் பின் தேவை","te":"పేరెంట్ పిన్ అవసరం","bn":"অভিভাবক পিন প্রয়োজন"},"Enable Parental Lock":{"hi":"पेरेंटल लॉक चालू करें","mr":"पालक लॉक सुरू करा","ta":"பெற்றோர் பூட்டை இயக்கு","te":"పేరెంటల్ లాక్ ప్రారంభించు","bn":"অভিভাবক লক চালু করুন"},"Lock adult categories":{"hi":"वयस्क श्रेणियाँ लॉक करें","mr":"प्रौढ श्रेणी लॉक करा","ta":"வயதுவந்தோர் வகைகளைப் பூட்டு","te":"వయోజన వర్గాలను లాక్ చేయి","bn":"প্রাপ্তবয়স্ক বিভাগ লক করুন"},"Adults":{"hi":"वयस्क","mr":"प्रौढ","ta":"வயதுவந்தோர்","te":"వయోజనులు","bn":"প্রাপ্তবয়স্ক"},"For children: adult categories, locked categories and locked sources are hidden; leaving Kids Mode asks for the parent PIN.":{"hi":"बच्चों के लिए: वयस्क श्रेणियाँ, लॉक श्रेणियाँ और लॉक स्रोत छिपे रहते हैं; किड्स मोड छोड़ने पर पेरेंट पिन पूछा जाता है।","mr":"मुलांसाठी: प्रौढ श्रेणी, लॉक श्रेणी आणि लॉक स्रोत लपलेले असतात; किड्स मोड सोडताना पालक पिन विचारला जातो.","ta":"குழந்தைகளுக்கு: வயதுவந்தோர் வகைகள், பூட்டிய வகைகள், பூட்டிய மூலங்கள் மறைக்கப்படும்; குழந்தைகள் பயன்முறையை விட்டு வெளியேறும்போது பெற்றோர் பின் கேட்கப்படும்.","te":"పిల్లల కోసం: వయోజన వర్గాలు, లాక్ చేసిన వర్గాలు, లాక్ చేసిన మూలాలు దాచబడతాయి; కిడ్స్ మోడ్ నుండి నిష్క్రమించేటప్పుడు పేరెంట్ పిన్ అడుగుతుంది.","bn":"শিশুদের জন্য: প্রাপ্তবয়স্ক বিভাগ, লক বিভাগ ও লক সূত্র লুকানো থাকে; কিডস মোড ছাড়লে অভিভাবক পিন চাওয়া হয়।"},"New profile name":{"hi":"नई प्रोफ़ाइल का नाम","mr":"नवीन प्रोफाइलचे नाव","ta":"புதிய சுயவிவரப் பெயர்","te":"కొత్త ప్రొఫైల్ పేరు","bn":"নতুন প্রোফাইলের নাম"},"Channel number":{"hi":"चैनल नंबर","mr":"वाहिनी क्रमांक","ta":"சேனல் எண்","te":"ఛానెల్ నంబర్","bn":"চ্যানেল নম্বর"},"No channel at this number":{"hi":"इस नंबर पर कोई चैनल नहीं","mr":"या क्रमांकावर वाहिनी नाही","ta":"இந்த எண்ணில் சேனல் இல்லை","te":"ఈ నంబర్‌లో ఛానెల్ లేదు","bn":"এই নম্বরে কোনো চ্যানেল নেই"},"Voice search is not available on this device":{"hi":"इस डिवाइस पर वॉइस सर्च उपलब्ध नहीं है","mr":"या डिव्हाइसवर व्हॉइस सर्च उपलब्ध नाही","ta":"இந்தச் சாதனத்தில் குரல் தேடல் கிடைக்கவில்லை","te":"ఈ పరికరంలో వాయిస్ శోధన అందుబాటులో లేదు","bn":"এই ডিভাইসে ভয়েস অনুসন্ধান উপলব্ধ নয়"},"Listening… speak now":{"hi":"सुन रहे हैं… अब बोलें","mr":"ऐकत आहे… आता बोला","ta":"கேட்கிறது… இப்போது பேசுங்கள்","te":"వినుతోంది… ఇప్పుడు మాట్లాడండి","bn":"শুনছি… এখন বলুন"},"Recording started":{"hi":"रिकॉर्डिंग शुरू","mr":"रेकॉर्डिंग सुरू","ta":"பதிவு தொடங்கியது","te":"రికార్డింగ్ ప్రారంభమైంది","bn":"রেকর্ডিং শুরু"},"Recording stopped":{"hi":"रिकॉर्डिंग बंद","mr":"रेकॉर्डिंग थांबली","ta":"பதிவு நிறுத்தப்பட்டது","te":"రికార్డింగ్ ఆగింది","bn":"রেকর্ডিং বন্ধ"},"Recording failed":{"hi":"रिकॉर्डिंग विफल","mr":"रेकॉर्डिंग अयशस्वी","ta":"பதிவு தோல்வி","te":"రికార్డింగ్ విఫలమైంది","bn":"রেকর্ডিং ব্যর্থ"},"Capture":{"hi":"कैप्चर","mr":"कॅप्चर","ta":"பதிவு","te":"క్యాప్చర్","bn":"ক্যাপচার"},"Recent":{"hi":"हाल का","mr":"अलीकडील","ta":"சமீபத்திய","te":"ఇటీవలి","bn":"সাম্প্রতিক"},"Recents":{"hi":"हाल के","mr":"अलीकडील","ta":"சமீபத்தியவை","te":"ఇటీవలివి","bn":"সাম্প্রতিক"},"Restore":{"hi":"वापस लाएँ","mr":"परत आणा","ta":"மீட்டமை","te":"పునరుద్ధరించు","bn":"ফিরিয়ে আনুন"},"Exit mini player":{"hi":"मिनी प्लेयर बंद करें","mr":"मिनी प्लेयर बंद करा","ta":"மினி பிளேயரை வெளியேறு","te":"మినీ ప్లేయర్ నుండి నిష్క్రమించు","bn":"মিনি প্লেয়ার বন্ধ করুন"},"Shortcut help":{"hi":"शॉर्टकट मदद","mr":"शॉर्टकट मदत","ta":"குறுக்குவழி உதவி","te":"షార్ట్‌కట్ సహాయం","bn":"শর্টকাট সাহায্য"},"Open videos folder":{"hi":"वीडियो फ़ोल्डर खोलें","mr":"व्हिडिओ फोल्डर उघडा","ta":"வீடியோ கோப்புறையைத் திற","te":"వీడియోల ఫోల్డర్ తెరవండి","bn":"ভিডিও ফোল্ডার খুলুন"},"Saved":{"hi":"सहेजा गया","mr":"जतन केले","ta":"சேமிக்கப்பட்டது","te":"సేవ్ చేయబడింది","bn":"সংরক্ষিত"},"channels":{"hi":"चैनल","mr":"वाहिन्या","ta":"சேனல்கள்","te":"ఛానెల్స్","bn":"চ্যানেল"},"programmes":{"hi":"कार्यक्रम","mr":"कार्यक्रम","ta":"நிகழ்ச்சிகள்","te":"కార్యక్రమాలు","bn":"অনুষ্ঠান"},"videos":{"hi":"वीडियो","mr":"व्हिडिओ","ta":"வீடியோக்கள்","te":"వీడియోలు","bn":"ভিডিও"},"results":{"hi":"नतीजे","mr":"निकाल","ta":"முடிவுகள்","te":"ఫలితాలు","bn":"ফলাফল"},"sources":{"hi":"स्रोत","mr":"स्रोत","ta":"மூலங்கள்","te":"మూలాలు","bn":"সূত্র"},"languages":{"hi":"भाषाएँ","mr":"भाषा","ta":"மொழிகள்","te":"భాషలు","bn":"ভাষা"},"folders":{"hi":"फ़ोल्डर","mr":"फोल्डर","ta":"கோப்புறைகள்","te":"ఫోల్డర్‌లు","bn":"ফোল্ডার"},"groups":{"hi":"समूह","mr":"गट","ta":"குழுக்கள்","te":"గ్రూపులు","bn":"গ্রুপ"},"reminders":{"hi":"रिमाइंडर","mr":"स्मरण","ta":"நினைவூட்டல்கள்","te":"రిమైండర్‌లు","bn":"রিমাইন্ডার"},"hidden":{"hi":"छिपे","mr":"लपलेले","ta":"மறைக்கப்பட்டவை","te":"దాచినవి","bn":"লুকানো"},"ranked":{"hi":"क्रमबद्ध","mr":"क्रमांकित","ta":"வரிசைப்படுத்தப்பட்டவை","te":"క్రమబద్ధీకరించినవి","bn":"ক্রমবদ্ধ"},"favourite":{"hi":"पसंदीदा","mr":"आवडते","ta":"பிடித்த","te":"ఇష్టమైన","bn":"প্রিয়"},"Name":{"hi":"नाम","mr":"नाव","ta":"பெயர்","te":"పేరు","bn":"নাম"},"Personal, Family or Kids":{"hi":"व्यक्तिगत, परिवार या बच्चे","mr":"वैयक्तिक, कुटुंब किंवा मुले","ta":"தனிப்பட்ட, குடும்பம் அல்லது குழந்தைகள்","te":"వ్యక్తిగత, కుటుంబం లేదా పిల్లలు","bn":"ব্যক্তিগত, পরিবার বা শিশু"},"None":{"hi":"कोई नहीं","mr":"काही नाही","ta":"எதுவுமில்லை","te":"ఏదీ లేదు","bn":"কিছু নেই"},"adult, locked categories and locked sources are hidden.":{"hi":"वयस्क, लॉक श्रेणियाँ और लॉक स्रोत छिपे हैं।","mr":"प्रौढ, लॉक श्रेणी आणि लॉक स्रोत लपलेले आहेत.","ta":"வயதுவந்தோர், பூட்டிய வகைகள் மற்றும் பூட்டிய மூலங்கள் மறைக்கப்பட்டுள்ளன.","te":"వయోజన, లాక్ చేసిన వర్గాలు మరియు లాక్ చేసిన మూలాలు దాచబడ్డాయి.","bn":"প্রাপ্তবয়স্ক, লক বিভাগ ও লক সূত্র লুকানো আছে।"},"Use Kids Mode now":{"hi":"अभी किड्स मोड चालू करें","mr":"आता किड्स मोड सुरू करा","ta":"இப்போது குழந்தைகள் பயன்முறையைப் பயன்படுத்து","te":"ఇప్పుడే కిడ్స్ మోడ్ వాడండి","bn":"এখনই কিডস মোড ব্যবহার করুন"},"Set a 4-digit parent PIN first":{"hi":"पहले 4 अंकों का पेरेंट पिन सेट करें","mr":"आधी 4 अंकी पालक पिन सेट करा","ta":"முதலில் 4 இலக்க பெற்றோர் பின்னை அமைக்கவும்","te":"ముందు 4 అంకెల పేరెంట్ పిన్ సెట్ చేయండి","bn":"আগে ৪ সংখ্যার অভিভাবক পিন সেট করুন"},"Extra TV / Movies / Hot categories are treated as adult":{"hi":"Extra TV / Movies / Hot श्रेणियाँ वयस्क मानी जाती हैं","mr":"Extra TV / Movies / Hot श्रेणी प्रौढ मानल्या जातात","ta":"Extra TV / Movies / Hot வகைகள் வயதுவந்தோராகக் கருதப்படும்","te":"Extra TV / Movies / Hot వర్గాలు వయోజనంగా పరిగణించబడతాయి","bn":"Extra TV / Movies / Hot বিভাগ প্রাপ্তবয়স্ক হিসেবে ধরা হয়"},"Hide chosen channel / VOD categories in Kids Mode":{"hi":"किड्स मोड में चुनी हुई चैनल / VOD श्रेणियाँ छिपाएँ","mr":"किड्स मोडमध्ये निवडलेल्या वाहिनी / VOD श्रेणी लपवा","ta":"குழந்தைகள் பயன்முறையில் தேர்ந்த சேனல் / VOD வகைகளை மறை","te":"కిడ్స్ మోడ్‌లో ఎంచుకున్న ఛానెల్ / VOD వర్గాలను దాచు","bn":"কিডস মোডে বাছাই করা চ্যানেল / VOD বিভাগ লুকান"},"Hide channels from chosen StreamBox / Free TV sources in Kids Mode":{"hi":"किड्स मोड में चुने हुए StreamBox / Free TV स्रोतों के चैनल छिपाएँ","mr":"किड्स मोडमध्ये निवडलेल्या StreamBox / Free TV स्रोतांच्या वाहिन्या लपवा","ta":"குழந்தைகள் பயன்முறையில் தேர்ந்த StreamBox / Free TV மூலங்களின் சேனல்களை மறை","te":"కిడ్స్ మోడ్‌లో ఎంచుకున్న StreamBox / Free TV మూలాల ఛానెల్‌లను దాచు","bn":"কিডস মোডে বাছাই করা StreamBox / Free TV সূত্রের চ্যানেল লুকান"},"Profile created":{"hi":"प्रोफ़ाइल बन गई","mr":"प्रोफाइल तयार झाली","ta":"சுயவிவரம் உருவாக்கப்பட்டது","te":"ప్రొఫైల్ సృష్టించబడింది","bn":"প্রোফাইল তৈরি হয়েছে"},"Profile deleted":{"hi":"प्रोफ़ाइल हट गई","mr":"प्रोफाइल हटवली","ta":"சுயவிவரம் நீக்கப்பட்டது","te":"ప్రొఫైల్ తొలగించబడింది","bn":"প্রোফাইল মুছে ফেলা হয়েছে"},"Menus and controls are translated immediately. Channel names, programme titles and feeds stay in their original language.":{"hi":"मेन्यू और नियंत्रण तुरंत अनुवादित होते हैं। चैनल नाम, कार्यक्रम शीर्षक और फ़ीड अपनी मूल भाषा में रहते हैं।","mr":"मेनू आणि नियंत्रणे लगेच अनुवादित होतात. वाहिन्यांची नावे, कार्यक्रम शीर्षके आणि फीड मूळ भाषेत राहतात.","ta":"மெனுக்கள் மற்றும் கட்டுப்பாடுகள் உடனே மொழிபெயர்க்கப்படும். சேனல் பெயர்கள், நிகழ்ச்சி தலைப்புகள் மற்றும் ஊட்டங்கள் மூல மொழியிலேயே இருக்கும்.","te":"మెనూలు మరియు నియంత్రణలు వెంటనే అనువదించబడతాయి. ఛానెల్ పేర్లు, కార్యక్రమ శీర్షికలు మరియు ఫీడ్‌లు అసలు భాషలోనే ఉంటాయి.","bn":"মেনু ও নিয়ন্ত্রণ সঙ্গে সঙ্গে অনূদিত হয়। চ্যানেলের নাম, অনুষ্ঠানের শিরোনাম ও ফিড মূল ভাষাতেই থাকে।"},"No channels available":{"hi":"कोई चैनल उपलब्ध नहीं","mr":"कोणतीही वाहिनी उपलब्ध नाही","ta":"சேனல்கள் எதுவும் இல்லை","te":"ఛానెల్‌లు అందుబాటులో లేవు","bn":"কোনো চ্যানেল নেই"},"No previous channel":{"hi":"पिछला कोई चैनल नहीं","mr":"मागील वाहिनी नाही","ta":"முந்தைய சேனல் இல்லை","te":"మునుపటి ఛానెల్ లేదు","bn":"আগের কোনো চ্যানেল নেই"},"OK to tune":{"hi":"चलाने के लिए OK दबाएँ","mr":"चालू करण्यासाठी OK दाबा","ta":"இயக்க OK அழுத்தவும்","te":"ప్లే చేయడానికి OK నొక్కండి","bn":"চালাতে OK চাপুন"},"Mini player is not available for this stream":{"hi":"इस स्ट्रीम के लिए मिनी प्लेयर उपलब्ध नहीं है","mr":"या स्ट्रीमसाठी मिनी प्लेयर उपलब्ध नाही","ta":"இந்த ஸ்ட்ரீமுக்கு மினி பிளேயர் கிடைக்கவில்லை","te":"ఈ స్ట్రీమ్‌కు మినీ ప్లేయర్ అందుబాటులో లేదు","bn":"এই স্ট্রিমে মিনি প্লেয়ার উপলব্ধ নয়"},"Open a channel to use the mini player":{"hi":"मिनी प्लेयर के लिए चैनल खोलें","mr":"मिनी प्लेयरसाठी वाहिनी उघडा","ta":"மினி பிளேயருக்கு ஒரு சேனலைத் திற","te":"మినీ ప్లేయర్ కోసం ఛానెల్ తెరవండి","bn":"মিনি প্লেয়ারের জন্য একটি চ্যানেল খুলুন"},"Mini player is not available":{"hi":"मिनी प्लेयर उपलब्ध नहीं है","mr":"मिनी प्लेयर उपलब्ध नाही","ta":"மினி பிளேயர் கிடைக்கவில்லை","te":"మినీ ప్లేయర్ అందుబాటులో లేదు","bn":"মিনি প্লেয়ার উপলব্ধ নয়"},"Only on Windows desktop":{"hi":"केवल Windows डेस्कटॉप पर","mr":"फक्त Windows डेस्कटॉपवर","ta":"Windows டெஸ்க்டாப்பில் மட்டும்","te":"Windows డెస్క్‌టాప్‌లో మాత్రమే","bn":"শুধু Windows ডেস্কটপে"},"Open a channel to use Picture-in-Picture":{"hi":"पिक्चर-इन-पिक्चर के लिए चैनल खोलें","mr":"पिक्चर-इन-पिक्चरसाठी वाहिनी उघडा","ta":"பிக்சர்-இன்-பிக்சருக்கு சேனலைத் திற","te":"పిక్చర్-ఇన్-పిక్చర్ కోసం ఛానెల్ తెరవండి","bn":"পিকচার-ইন-পিকচারের জন্য চ্যানেল খুলুন"},"Picture-in-Picture is not available for this stream":{"hi":"इस स्ट्रीम के लिए पिक्चर-इन-पिक्चर उपलब्ध नहीं है","mr":"या स्ट्रीमसाठी पिक्चर-इन-पिक्चर उपलब्ध नाही","ta":"இந்த ஸ்ட்ரீமுக்கு பிக்சர்-இன்-பிக்சர் கிடைக்கவில்லை","te":"ఈ స్ట్రీమ్‌కు పిక్చర్-ఇన్-పిక్చర్ అందుబాటులో లేదు","bn":"এই স্ট্রিমে পিকচার-ইন-পিকচার উপলব্ধ নয়"},"Picture-in-Picture is not available":{"hi":"पिक्चर-इन-पिक्चर उपलब्ध नहीं है","mr":"पिक्चर-इन-पिक्चर उपलब्ध नाही","ta":"பிக்சர்-இன்-பிக்சர் கிடைக்கவில்லை","te":"పిక్చర్-ఇన్-పిక్చర్ అందుబాటులో లేదు","bn":"পিকচার-ইন-পিকচার উপলব্ধ নয়"},"Recording is only available on Windows desktop":{"hi":"रिकॉर्डिंग केवल Windows डेस्कटॉप पर उपलब्ध है","mr":"रेकॉर्डिंग फक्त Windows डेस्कटॉपवर उपलब्ध आहे","ta":"பதிவு Windows டெஸ்க்டாப்பில் மட்டுமே","te":"రికార్డింగ్ Windows డెస్క్‌టాప్‌లో మాత్రమే","bn":"রেকর্ডিং শুধু Windows ডেস্কটপে"},"Open a channel to start recording":{"hi":"रिकॉर्डिंग शुरू करने के लिए चैनल खोलें","mr":"रेकॉर्डिंग सुरू करण्यासाठी वाहिनी उघडा","ta":"பதிவு தொடங்க சேனலைத் திற","te":"రికార్డింగ్ ప్రారంభించడానికి ఛానెల్ తెరవండి","bn":"রেকর্ডিং শুরু করতে চ্যানেল খুলুন"},"Recording is not supported for this stream":{"hi":"इस स्ट्रीम के लिए रिकॉर्डिंग समर्थित नहीं है","mr":"या स्ट्रीमसाठी रेकॉर्डिंग समर्थित नाही","ta":"இந்த ஸ்ட்ரீமுக்கு பதிவு ஆதரிக்கப்படவில்லை","te":"ఈ స్ట్రీమ్‌కు రికార్డింగ్ మద్దతు లేదు","bn":"এই স্ট্রিমে রেকর্ডিং সমর্থিত নয়"},"Recording saved":{"hi":"रिकॉर्डिंग सहेजी गई","mr":"रेकॉर्डिंग जतन झाली","ta":"பதிவு சேமிக்கப்பட்டது","te":"రికార్డింగ్ సేవ్ అయింది","bn":"রেকর্ডিং সংরক্ষিত হয়েছে"},"Windows desktop shortcuts — they do not fire while typing in a text field.":{"hi":"Windows डेस्कटॉप शॉर्टकट — टेक्स्ट फ़ील्ड में टाइप करते समय ये काम नहीं करते।","mr":"Windows डेस्कटॉप शॉर्टकट — मजकूर फील्डमध्ये टाइप करताना ते चालत नाहीत.","ta":"Windows டெஸ்க்டாப் குறுக்குவழிகள் — உரை புலத்தில் தட்டச்சு செய்யும்போது செயல்படாது.","te":"Windows డెస్క్‌టాప్ షార్ట్‌కట్‌లు — టెక్స్ట్ ఫీల్డ్‌లో టైప్ చేస్తున్నప్పుడు పనిచేయవు.","bn":"Windows ডেস্কটপ শর্টকাট — টেক্সট ফিল্ডে টাইপ করার সময় কাজ করে না।"},"Pick a channel to tune immediately.":{"hi":"तुरंत चलाने के लिए चैनल चुनें।","mr":"लगेच चालू करण्यासाठी वाहिनी निवडा.","ta":"உடனே இயக்க சேனலைத் தேர்ந்தெடுக்கவும்.","te":"వెంటనే ప్లే చేయడానికి ఛానెల్ ఎంచుకోండి.","bn":"সঙ্গে সঙ্গে চালাতে চ্যানেল বাছুন।"},"No recent channels yet.":{"hi":"अभी कोई हाल का चैनल नहीं।","mr":"अजून अलीकडील वाहिनी नाही.","ta":"இன்னும் சமீபத்திய சேனல்கள் இல்லை.","te":"ఇంకా ఇటీవలి ఛానెల్‌లు లేవు.","bn":"এখনো সাম্প্রতিক চ্যানেল নেই।"},"Watching now":{"hi":"अभी चल रहा है","mr":"आता सुरू आहे","ta":"இப்போது இயங்குகிறது","te":"ఇప్పుడు ప్లే అవుతోంది","bn":"এখন চলছে"},"Press OK to tune · Ch+ / Ch− or digits anywhere on Home":{"hi":"चलाने के लिए OK दबाएँ · होम पर कहीं भी Ch+ / Ch− या अंक दबाएँ","mr":"चालू करण्यासाठी OK दाबा · होमवर कुठेही Ch+ / Ch− किंवा अंक दाबा","ta":"இயக்க OK அழுத்தவும் · முகப்பில் எங்கும் Ch+ / Ch− அல்லது எண்கள் அழுத்தவும்","te":"ప్లే చేయడానికి OK నొక్కండి · హోమ్‌లో ఎక్కడైనా Ch+ / Ch− లేదా అంకెలు నొక్కండి","bn":"চালাতে OK চাপুন · হোমে যেকোনো জায়গায় Ch+ / Ch− বা অঙ্ক চাপুন"},"See all":{"hi":"सभी देखें","mr":"सर्व पहा","ta":"அனைத்தையும் பார்","te":"అన్నీ చూడండి","bn":"সব দেখুন"},"Voice search is only available on Android TV":{"hi":"वॉइस सर्च केवल Android TV पर उपलब्ध है","mr":"व्हॉइस सर्च फक्त Android TV वर उपलब्ध आहे","ta":"குரல் தேடல் Android TV இல் மட்டுமே","te":"వాయిస్ శోధన Android TV లో మాత్రమే","bn":"ভয়েস অনুসন্ধান শুধু Android TV-তে"},"Tune the features for this device. Android TV decoder and Watch Next options are stored with this installation.":{"hi":"इस डिवाइस की सुविधाएँ सेट करें। Android TV डिकोडर और Watch Next विकल्प इस इंस्टॉलेशन के साथ सहेजे जाते हैं।","mr":"या डिव्हाइसची वैशिष्ट्ये सेट करा. Android TV डिकोडर आणि Watch Next पर्याय या इन्स्टॉलेशनसोबत जतन होतात.","ta":"இந்தச் சாதனத்தின் அம்சங்களை அமைக்கவும். Android TV டிகோடர் மற்றும் Watch Next விருப்பங்கள் இந்த நிறுவலுடன் சேமிக்கப்படும்.","te":"ఈ పరికరం ఫీచర్‌లను సర్దుబాటు చేయండి. Android TV డీకోడర్ మరియు Watch Next ఎంపికలు ఈ ఇన్‌స్టాలేషన్‌తో సేవ్ అవుతాయి.","bn":"এই ডিভাইসের ফিচার সেট করুন। Android TV ডিকোডার ও Watch Next অপশন এই ইনস্টলেশনের সঙ্গে সংরক্ষিত থাকে।"},"Sync Watch Next now":{"hi":"अभी Watch Next सिंक करें","mr":"आता Watch Next सिंक करा","ta":"இப்போது Watch Next ஒத்திசை","te":"ఇప్పుడే Watch Next సింక్ చేయి","bn":"এখনই Watch Next সিঙ্ক করুন"},"Refresh the Android TV home screen with current favourites and recents.":{"hi":"मौजूदा पसंदीदा और हाल के चैनलों से Android TV होम स्क्रीन रीफ़्रेश करें।","mr":"सध्याचे आवडते आणि अलीकडील वाहिन्यांसह Android TV होम स्क्रीन रिफ्रेश करा.","ta":"தற்போதைய பிடித்தவை மற்றும் சமீபத்தியவற்றுடன் Android TV முகப்புத் திரையைப் புதுப்பி.","te":"ప్రస్తుత ఇష్టమైనవి మరియు ఇటీవలివాటితో Android TV హోమ్ స్క్రీన్‌ను రిఫ్రెష్ చేయండి.","bn":"বর্তমান পছন্দ ও সাম্প্রতিক দিয়ে Android TV হোম স্ক্রিন রিফ্রেশ করুন।"},"Try voice search":{"hi":"वॉइस सर्च आज़माएँ","mr":"व्हॉइस सर्च वापरून पहा","ta":"குரல் தேடலை முயற்சி","te":"వాయిస్ శోధన ప్రయత్నించండి","bn":"ভয়েস অনুসন্ধান চেষ্টা করুন"},"Open Powerful Search and listen for a spoken query.":{"hi":"Powerful Search खोलें और बोली गई खोज सुनें।","mr":"Powerful Search उघडा आणि बोललेला शोध ऐका.","ta":"Powerful Search திறந்து பேசிய தேடலைக் கேட்கவும்.","te":"Powerful Search తెరిచి మాట్లాడిన శోధనను వినండి.","bn":"Powerful Search খুলে বলা অনুসন্ধান শুনুন।"},"System tray recording":{"hi":"सिस्टम ट्रे रिकॉर्डिंग","mr":"सिस्टम ट्रे रेकॉर्डिंग","ta":"சிஸ்டம் டிரே பதிவு","te":"సిస్టమ్ ట్రే రికార్డింగ్","bn":"সিস্টেম ট্রে রেকর্ডিং"},"Show the full Windows shortcut list.":{"hi":"पूरी Windows शॉर्टकट सूची दिखाएँ।","mr":"संपूर्ण Windows शॉर्टकट यादी दाखवा.","ta":"முழு Windows குறுக்குவழி பட்டியலைக் காட்டு.","te":"పూర్తి Windows షార్ట్‌కట్ జాబితాను చూపించు.","bn":"সম্পূর্ণ Windows শর্টকাট তালিকা দেখান।"},"Show recorded WebM files in Explorer.":{"hi":"रिकॉर्ड की गई WebM फ़ाइलें Explorer में दिखाएँ।","mr":"रेकॉर्ड केलेल्या WebM फाइल्स Explorer मध्ये दाखवा.","ta":"பதிவு செய்த WebM கோப்புகளை Explorer இல் காட்டு.","te":"రికార్డ్ చేసిన WebM ఫైల్‌లను Explorer లో చూపించు.","bn":"রেকর্ড করা WebM ফাইল Explorer-এ দেখান।"},"Minimize live playback into a floating video while browsing; restore with Back or the Recents card.":{"hi":"ब्राउज़ करते समय लाइव प्लेबैक को फ़्लोटिंग वीडियो में बदलें; Back या Recents कार्ड से वापस लाएँ।","mr":"ब्राउझ करताना लाइव्ह प्लेबॅक फ्लोटिंग व्हिडिओमध्ये बदला; Back किंवा Recents कार्डने परत आणा.","ta":"உலாவும்போது நேரலை பிளேபேக்கை மிதக்கும் வீடியோவாகச் சிறிதாக்கி, Back அல்லது Recents அட்டையால் மீட்டமை.","te":"బ్రౌజ్ చేస్తున్నప్పుడు లైవ్ ప్లేబ్యాక్‌ను ఫ్లోటింగ్ వీడియోగా చిన్నది చేయండి; Back లేదా Recents కార్డ్‌తో పునరుద్ధరించండి.","bn":"ব্রাউজ করার সময় লাইভ প্লেব্যাক ভাসমান ভিডিওতে ছোট করুন; Back বা Recents কার্ড দিয়ে ফিরিয়ে আনুন।"},"Ch+ / Ch−, direct number and last-channel remote keys.":{"hi":"Ch+ / Ch−, सीधा नंबर और पिछले चैनल की रिमोट कुंजियाँ।","mr":"Ch+ / Ch−, थेट क्रमांक आणि मागील वाहिनीच्या रिमोट कळा.","ta":"Ch+ / Ch−, நேரடி எண் மற்றும் கடைசி சேனல் ரிமோட் விசைகள்.","te":"Ch+ / Ch−, నేరుగా నంబర్ మరియు చివరి ఛానెల్ రిమోట్ కీలు.","bn":"Ch+ / Ch−, সরাসরি নম্বর ও শেষ চ্যানেলের রিমোট কী।"},"Ch+ / Ch− switches channels; type a channel number for direct tuning; press L / Backspace / Recall for the last channel.":{"hi":"Ch+ / Ch− चैनल बदलें; सीधे नंबर टाइप करें; पिछले चैनल के लिए L / Backspace / Recall दबाएँ।","mr":"Ch+ / Ch− वाहिनी बदला; थेट क्रमांक टाइप करा; मागील वाहिनीसाठी L / Backspace / Recall दाबा.","ta":"Ch+ / Ch− சேனலை மாற்றும்; நேரடி எண்ணை உள்ளிடவும்; கடைசி சேனலுக்கு L / Backspace / Recall அழுத்தவும்.","te":"Ch+ / Ch− ఛానెల్ మారుస్తుంది; నేరుగా నంబర్ టైప్ చేయండి; చివరి ఛానెల్ కోసం L / Backspace / Recall నొక్కండి.","bn":"Ch+ / Ch− চ্যানেল বদলায়; সরাসরি নম্বর টাইপ করুন; শেষ চ্যানেলের জন্য L / Backspace / Recall চাপুন।"},"Seek 10 seconds":{"hi":"10 सेकंड आगे/पीछे","mr":"10 सेकंद पुढे/मागे","ta":"10 வினாடி தேடு","te":"10 సెకన్లు సీక్","bn":"১০ সেকেন্ড সিক"},"Volume":{"hi":"वॉल्यूम","mr":"व्हॉल्यूम","ta":"ஒலி அளவு","te":"వాల్యూమ్","bn":"ভলিউম"},"Start / stop recording":{"hi":"रिकॉर्डिंग शुरू / बंद करें","mr":"रेकॉर्डिंग सुरू / थांबवा","ta":"பதிவு தொடங்கு / நிறுத்து","te":"రికార్డింగ్ ప్రారంభించు / ఆపు","bn":"রেকর্ডিং শুরু / বন্ধ"},"Previous / next channel":{"hi":"पिछला / अगला चैनल","mr":"मागील / पुढील वाहिनी","ta":"முந்தைய / அடுத்த சேனல்","te":"మునుపటి / తదుపరి ఛానెల్","bn":"আগের / পরের চ্যানেল"},"Type a channel number, OK to tune":{"hi":"चैनल नंबर टाइप करें, चलाने के लिए OK","mr":"वाहिनी क्रमांक टाइप करा, चालू करण्यासाठी OK","ta":"சேனல் எண்ணை உள்ளிடவும், இயக்க OK","te":"ఛానెల్ నంబర్ టైప్ చేయండి, ప్లే చేయడానికి OK","bn":"চ্যানেল নম্বর টাইপ করুন, চালাতে OK"},"Back / restore from mini player":{"hi":"वापस / मिनी प्लेयर से बहाल करें","mr":"मागे / मिनी प्लेयरमधून पुनर्स्थापित करा","ta":"பின்செல் / மினி பிளேயரிலிருந்து மீட்டமை","te":"వెనుకకు / మినీ ప్లేయర్ నుండి పునరుద్ధరించు","bn":"ফিরে যান / মিনি প্লেয়ার থেকে ফেরান"},"Home, Browse, Favourites, Search, Settings":{"hi":"होम, ब्राउज़, पसंदीदा, खोज, सेटिंग्स","mr":"होम, ब्राउझ, आवडते, शोध, सेटिंग्ज","ta":"முகப்பு, உலாவு, பிடித்தவை, தேடு, அமைப்புகள்","te":"హోమ్, బ్రౌజ్, ఇష్టమైనవి, శోధన, సెట్టింగ్‌లు","bn":"হোম, ব্রাউজ, পছন্দের, অনুসন্ধান, সেটিংস"},"Profiles & Kids Mode":{"hi":"प्रोफ़ाइल और किड्स मोड","mr":"प्रोफाइल आणि किड्स मोड","ta":"சுயவிவரங்கள் மற்றும் குழந்தைகள் பயன்முறை","te":"ప్రొఫైల్స్ & కిడ్స్ మోడ్","bn":"প্রোফাইল ও কিডস মোড"},"Separate favourites, folders and history per profile":{"hi":"हर प्रोफ़ाइल के लिए अलग पसंदीदा, फ़ोल्डर और इतिहास","mr":"प्रत्येक प्रोफाइलसाठी स्वतंत्र आवडते, फोल्डर आणि इतिहास","ta":"ஒவ்வொரு சுயவிவரத்திற்கும் தனி பிடித்தவை, கோப்புறைகள் மற்றும் வரலாறு","te":"ప్రతి ప్రొఫైల్‌కు వేర్వేరు ఇష్టమైనవి, ఫోల్డర్‌లు మరియు చరిత్ర","bn":"প্রতিটি প্রোফাইলের আলাদা পছন্দ, ফোল্ডার ও ইতিহাস"},"+ Profile":{"hi":"+ प्रोफ़ाइल","mr":"+ प्रोफाइल","ta":"+ சுயவிவரம்","te":"+ ప్రొఫైల్","bn":"+ প্রোফাইল"},"Create & use Kids Mode":{"hi":"किड्स मोड बनाएँ और चालू करें","mr":"किड्स मोड तयार करून सुरू करा","ta":"குழந்தைகள் பயன்முறையை உருவாக்கிப் பயன்படுத்து","te":"కిడ్స్ మోడ్ సృష్టించి వాడండి","bn":"কিডস মোড তৈরি করে চালু করুন"},"Parental lock & PIN":{"hi":"पेरेंटल लॉक और पिन","mr":"पालक लॉक आणि पिन","ta":"பெற்றோர் பூட்டு மற்றும் பின்","te":"పేరెంటల్ లాక్ & పిన్","bn":"অভিভাবক লক ও পিন"},"Locked in Kids Mode":{"hi":"किड्स मोड में लॉक","mr":"किड्स मोडमध्ये लॉक","ta":"குழந்தைகள் பயன்முறையில் பூட்டப்பட்டது","te":"కిడ్స్ మోడ్‌లో లాక్","bn":"কিডস মোডে লক"},"Adult content":{"hi":"वयस्क सामग्री","mr":"प्रौढ सामग्री","ta":"வயதுவந்தோர் உள்ளடக்கம்","te":"వయోజన కంటెంట్","bn":"প্রাপ্তবয়স্ক কনটেন্ট"},"Kids (restricted profile)":{"hi":"बच्चे (प्रतिबंधित प्रोफ़ाइल)","mr":"मुले (प्रतिबंधित प्रोफाइल)","ta":"குழந்தைகள் (கட்டுப்படுத்தப்பட்ட சுயவிவரம்)","te":"పిల్లలు (నియంత్రిత ప్రొఫైల్)","bn":"শিশু (সীমাবদ্ধ প্রোফাইল)"},"Personal, Family or Kids — separate favourites, folders and history. Non-Kids profiles copy the current favourites.":{"hi":"व्यक्तिगत, परिवार या बच्चे — अलग पसंदीदा, फ़ोल्डर और इतिहास। गैर-किड्स प्रोफ़ाइल मौजूदा पसंदीदा कॉपी करती हैं।","mr":"वैयक्तिक, कुटुंब किंवा मुले — स्वतंत्र आवडते, फोल्डर आणि इतिहास. नॉन-किड्स प्रोफाइल सध्याचे आवडते कॉपी करतात.","ta":"தனிப்பட்ட, குடும்பம் அல்லது குழந்தைகள் — தனி பிடித்தவை, கோப்புறைகள், வரலாறு. குழந்தைகள் அல்லாத சுயவிவரங்கள் தற்போதைய பிடித்தவைகளை நகலெடுக்கும்.","te":"వ్యక్తిగత, కుటుంబం లేదా పిల్లలు — వేర్వేరు ఇష్టమైనవి, ఫోల్డర్‌లు, చరిత్ర. నాన్-కిడ్స్ ప్రొఫైల్‌లు ప్రస్తుత ఇష్టమైనవాటిని కాపీ చేస్తాయి.","bn":"ব্যক্তিগত, পরিবার বা শিশু — আলাদা পছন্দ, ফোল্ডার ও ইতিহাস। নন-কিডস প্রোফাইল বর্তমান পছন্দ কপি করে।"},"PROFILES":{"hi":"प्रोफ़ाइल","mr":"प्रोफाइल","ta":"சுயவிவரங்கள்","te":"ప్రొఫైల్స్","bn":"প্রোফাইল"},"PARENTAL LOCK":{"hi":"पेरेंटल लॉक","mr":"पालक लॉक","ta":"பெற்றோர் பூட்டு","te":"పేరెంటల్ లాక్","bn":"অভিভাবক লক"},"SECURITY":{"hi":"सुरक्षा","mr":"सुरक्षा","ta":"பாதுகாப்பு","te":"భద్రత","bn":"নিরাপত্তা"},"KIDS MODE RESTRICTIONS":{"hi":"किड्स मोड प्रतिबंध","mr":"किड्स मोड निर्बंध","ta":"குழந்தைகள் பயன்முறை கட்டுப்பாடுகள்","te":"కిడ్స్ మోడ్ పరిమితులు","bn":"কিডস মোড সীমাবদ্ধতা"},"HOW IT WORKS":{"hi":"यह कैसे काम करता है","mr":"हे कसे काम करते","ta":"இது எவ்வாறு செயல்படுகிறது","te":"ఇది ఎలా పనిచేస్తుంది","bn":"এটি কীভাবে কাজ করে"},"LIBRARY":{"hi":"लाइब्रेरी","mr":"लायब्ररी","ta":"நூலகம்","te":"లైబ్రరీ","bn":"লাইব্রেরি"},"GENERAL":{"hi":"सामान्य","mr":"सामान्य","ta":"பொது","te":"సాధారణం","bn":"সাধারণ"},"ABOUT":{"hi":"जानकारी","mr":"माहिती","ta":"பற்றி","te":"గురించి","bn":"সম্পর্কে"},"Parental lock enabled":{"hi":"पेरेंटल लॉक चालू है","mr":"पालक लॉक सुरू आहे","ta":"பெற்றோர் பூட்டு இயக்கத்தில் உள்ளது","te":"పేరెంటల్ లాక్ ప్రారంభమైంది","bn":"অভিভাবক লক চালু আছে"},"Parental lock is off":{"hi":"पेरेंटल लॉक बंद है","mr":"पालक लॉक बंद आहे","ta":"பெற்றோர் பூட்டு அணைப்பில் உள்ளது","te":"పేరెంటల్ లాక్ ఆఫ్‌లో ఉంది","bn":"অভিভাবক লক বন্ধ আছে"},"Leaving Kids Mode and opening restricted channels/settings asks for this PIN.":{"hi":"किड्स मोड छोड़ने और प्रतिबंधित चैनल/सेटिंग्स खोलने पर यह पिन पूछा जाता है।","mr":"किड्स मोड सोडताना आणि प्रतिबंधित वाहिन्या/सेटिंग्ज उघडताना हा पिन विचारला जातो.","ta":"குழந்தைகள் பயன்முறையை விட்டு வெளியேறி கட்டுப்படுத்தப்பட்ட சேனல்/அமைப்புகளைத் திறக்கும்போது இந்தப் பின் கேட்கப்படும்.","te":"కిడ్స్ మోడ్ నుండి నిష్క్రమించి నియంత్రిత ఛానెల్‌లు/సెట్టింగ్‌లు తెరిచినప్పుడు ఈ పిన్ అడుగుతుంది.","bn":"কিডস মোড ছেড়ে সীমাবদ্ধ চ্যানেল/সেটিংস খুললে এই পিন চাওয়া হয়।"},"Create a PIN first, then choose which adult content, categories and sources are hidden in Kids Mode.":{"hi":"पहले पिन बनाएँ, फिर चुनें कि किड्स मोड में कौन-सी वयस्क सामग्री, श्रेणियाँ और स्रोत छिपे रहें।","mr":"आधी पिन तयार करा, मग किड्स मोडमध्ये कोणती प्रौढ सामग्री, श्रेणी आणि स्रोत लपवायचे ते निवडा.","ta":"முதலில் பின் உருவாக்கி, குழந்தைகள் பயன்முறையில் எந்த வயதுவந்தோர் உள்ளடக்கம், வகைகள், மூலங்கள் மறைய வேண்டும் எனத் தேர்வு செய்யவும்.","te":"ముందు పిన్ సృష్టించి, కిడ్స్ మోడ్‌లో ఏ వయోజన కంటెంట్, వర్గాలు, మూలాలు దాచాలో ఎంచుకోండి.","bn":"আগে পিন তৈরি করুন, তারপর বাছুন কিডস মোডে কোন প্রাপ্তবয়স্ক কনটেন্ট, বিভাগ ও সূত্র লুকানো থাকবে।"},"Require PIN to leave Kids Mode and open blocked items":{"hi":"किड्स मोड छोड़ने और ब्लॉक आइटम खोलने के लिए पिन ज़रूरी","mr":"किड्स मोड सोडण्यासाठी आणि ब्लॉक आयटम उघडण्यासाठी पिन आवश्यक","ta":"குழந்தைகள் பயன்முறையை விட்டு வெளியேறி தடுக்கப்பட்டவற்றைத் திறக்க பின் தேவை","te":"కిడ్స్ మోడ్ నుండి నిష్క్రమించి బ్లాక్ చేసినవి తెరవడానికి పిన్ అవసరం","bn":"কিডস মোড ছেড়ে ব্লক আইটেম খুলতে পিন প্রয়োজন"},"Remove parent PIN":{"hi":"पेरेंट पिन हटाएँ","mr":"पालक पिन काढा","ta":"பெற்றோர் பின்னை நீக்கு","te":"పేరెంట్ పిన్ తొలగించు","bn":"অভিভাবক পিন সরান"},"Delete the PIN and turn parental lock off":{"hi":"पिन हटाएँ और पेरेंटल लॉक बंद करें","mr":"पिन काढा आणि पालक लॉक बंद करा","ta":"பின்னை நீக்கி பெற்றோர் பூட்டை அணை","te":"పిన్ తొలగించి పేరెంటల్ లాక్ ఆఫ్ చేయి","bn":"পিন মুছে অভিভাবক লক বন্ধ করুন"},"Extra TV / Movies / Hot and 18+ adult categories are hidden":{"hi":"Extra TV / Movies / Hot और 18+ वयस्क श्रेणियाँ छिपी रहती हैं","mr":"Extra TV / Movies / Hot आणि 18+ प्रौढ श्रेणी लपलेल्या असतात","ta":"Extra TV / Movies / Hot மற்றும் 18+ வயதுவந்தோர் வகைகள் மறைக்கப்படும்","te":"Extra TV / Movies / Hot మరియు 18+ వయోజన వర్గాలు దాచబడతాయి","bn":"Extra TV / Movies / Hot ও 18+ প্রাপ্তবয়স্ক বিভাগ লুকানো থাকে"},"Kids Mode hides adult categories plus the categories and sources locked here. The PIN is asked when leaving Kids Mode, opening a blocked channel or managing profiles. Favourites folders, custom groups, hide/reorder and UI language stay available inside the profile.":{"hi":"किड्स मोड वयस्क श्रेणियाँ और यहाँ लॉक की गई श्रेणियाँ व स्रोत छिपाता है। किड्स मोड छोड़ने, ब्लॉक चैनल खोलने या प्रोफ़ाइल प्रबंधित करने पर पिन पूछा जाता है। पसंदीदा फ़ोल्डर, समूह, छिपाना/क्रम और UI भाषा प्रोफ़ाइल में उपलब्ध रहते हैं।","mr":"किड्स मोड प्रौढ श्रेणी तसेच येथे लॉक केलेल्या श्रेणी आणि स्रोत लपवतो. किड्स मोड सोडताना, ब्लॉक वाहिनी उघडताना किंवा प्रोफाइल व्यवस्थापित करताना पिन विचारला जातो. आवडते फोल्डर, गट, लपवा/क्रम आणि UI भाषा प्रोफाइलमध्ये उपलब्ध राहते.","ta":"குழந்தைகள் பயன்முறை வயதுவந்தோர் வகைகளையும் இங்கு பூட்டிய வகைகள், மூலங்களையும் மறைக்கும். வெளியேறும்போது, தடுக்கப்பட்ட சேனலைத் திறக்கும்போது அல்லது சுயவிவரங்களை நிர்வகிக்கும்போது பின் கேட்கப்படும். பிடித்தவை கோப்புறைகள், குழுக்கள், மறை/வரிசை மற்றும் UI மொழி சுயவிவரத்தில் கிடைக்கும்.","te":"కిడ్స్ మోడ్ వయోజన వర్గాలతో పాటు ఇక్కడ లాక్ చేసిన వర్గాలు, మూలాలను దాచుతుంది. నిష్క్రమించేటప్పుడు, బ్లాక్ ఛానెల్ తెరిచేటప్పుడు లేదా ప్రొఫైల్‌లను నిర్వహించేటప్పుడు పిన్ అడుగుతుంది. ఇష్టమైన ఫోల్డర్‌లు, గ్రూపులు, దాచు/క్రమం మరియు UI భాష ప్రొఫైల్‌లో అందుబాటులో ఉంటాయి.","bn":"কিডস মোড প্রাপ্তবয়স্ক বিভাগ এবং এখানে লক করা বিভাগ ও সূত্র লুকায়। কিডস মোড ছাড়া, ব্লক চ্যানেল খোলা বা প্রোফাইল পরিচালনার সময় পিন চাওয়া হয়। পছন্দের ফোল্ডার, গ্রুপ, লুকানো/ক্রম ও UI ভাষা প্রোফাইলে পাওয়া যায়।"},"Create profiles or switch the active profile":{"hi":"प्रोफ़ाइल बनाएँ या सक्रिय प्रोफ़ाइल बदलें","mr":"प्रोफाइल तयार करा किंवा सक्रिय प्रोफाइल बदला","ta":"சுயவிவரங்களை உருவாக்கு அல்லது செயலில் உள்ளதை மாற்று","te":"ప్రొఫైల్‌లు సృష్టించండి లేదా యాక్టివ్ ప్రొఫైల్ మార్చండి","bn":"প্রোফাইল তৈরি করুন বা সক্রিয় প্রোফাইল বদলান"},"PIN, adult categories and blocked sources":{"hi":"पिन, वयस्क श्रेणियाँ और ब्लॉक स्रोत","mr":"पिन, प्रौढ श्रेणी आणि ब्लॉक स्रोत","ta":"பின், வயதுவந்தோர் வகைகள் மற்றும் தடுக்கப்பட்ட மூலங்கள்","te":"పిన్, వయోజన వర్గాలు మరియు బ్లాక్ చేసిన మూలాలు","bn":"পিন, প্রাপ্তবয়স্ক বিভাগ ও ব্লক সূত্র"},"Who is watching? Kids Mode, PIN lock, locked categories and sources":{"hi":"कौन देख रहा है? किड्स मोड, पिन लॉक, लॉक श्रेणियाँ और स्रोत","mr":"कोण पाहत आहे? किड्स मोड, पिन लॉक, लॉक श्रेणी आणि स्रोत","ta":"யார் பார்க்கிறார்கள்? குழந்தைகள் பயன்முறை, பின் பூட்டு, பூட்டிய வகைகள் மற்றும் மூலங்கள்","te":"ఎవరు చూస్తున్నారు? కిడ్స్ మోడ్, పిన్ లాక్, లాక్ చేసిన వర్గాలు మరియు మూలాలు","bn":"কে দেখছেন? কিডস মোড, পিন লক, লক বিভাগ ও সূত্র"},"Quick zapping, voice search, Watch Next, decoder, mini player, PiP, shortcuts and recording":{"hi":"तेज़ ज़ैपिंग, वॉइस सर्च, Watch Next, डिकोडर, मिनी प्लेयर, PiP, शॉर्टकट और रिकॉर्डिंग","mr":"जलद झॅपिंग, व्हॉइस सर्च, Watch Next, डिकोडर, मिनी प्लेयर, PiP, शॉर्टकट आणि रेकॉर्डिंग","ta":"விரைவு ஜாபிங், குரல் தேடல், Watch Next, டிகோடர், மினி பிளேயர், PiP, குறுக்குவழிகள் மற்றும் பதிவு","te":"వేగవంతమైన జాపింగ్, వాయిస్ శోధన, Watch Next, డీకోడర్, మినీ ప్లేయర్, PiP, షార్ట్‌కట్‌లు మరియు రికార్డింగ్","bn":"দ্রুত জ্যাপিং, ভয়েস অনুসন্ধান, Watch Next, ডিকোডার, মিনি প্লেয়ার, PiP, শর্টকাট ও রেকর্ডিং"},"categories":{"hi":"श्रेणियाँ","mr":"श्रेणी","ta":"வகைகள்","te":"వర్గాలు","bn":"বিভাগ"},"Watch Live":{"hi":"लाइव देखें","mr":"लाइव्ह पहा","ta":"நேரலையைப் பார்","te":"లైవ్ చూడండి","bn":"লাইভ দেখুন"},"Live now":{"hi":"अभी लाइव","mr":"आता लाइव्ह","ta":"இப்போது நேரலை","te":"ఇప్పుడు లైవ్","bn":"এখন লাইভ"},"LIVE":{"hi":"लाइव","mr":"लाइव्ह","ta":"நேரலை","te":"లైవ్","bn":"লাইভ"},"Free TV":{"hi":"फ्री टीवी","mr":"फ्री टीव्ही","ta":"இலவச டிவி","te":"ఫ్రీ టీవీ","bn":"ফ্রি টিভি"},"View All":{"hi":"सभी देखें","mr":"सर्व पहा","ta":"அனைத்தையும் பார்","te":"అన్నీ చూడండి","bn":"সব দেখুন"},"Home categories":{"hi":"होम श्रेणियाँ","mr":"होम श्रेणी","ta":"முகப்பு வகைகள்","te":"హోమ్ వర్గాలు","bn":"হোম বিভাগ"},"Watch channel":{"hi":"चैनल देखें","mr":"वाहिनी पहा","ta":"சேனலைப் பார்","te":"ఛానెల్ చూడండి","bn":"চ্যানেল দেখুন"},"Play catch-up":{"hi":"कैच-अप चलाएँ","mr":"कॅच-अप प्ले करा","ta":"கேட்ச்-அப் இயக்கு","te":"క్యాచ్-అప్ ప్లే చేయి","bn":"ক্যাচ-আপ চালান"},"Programme":{"hi":"कार्यक्रम","mr":"कार्यक्रम","ta":"நிகழ்ச்சி","te":"కార్యక్రమం","bn":"অনুষ্ঠান"},"Recordings & Downloads":{"hi":"रिकॉर्डिंग और डाउनलोड","mr":"रेकॉर्डिंग आणि डाउनलोड","ta":"பதிவுகள் மற்றும் பதிவிறக்கங்கள்","te":"రికార్డింగ్‌లు & డౌన్‌లోడ్‌లు","bn":"রেকর্ডিং ও ডাউনলোড"},"DVR recordings":{"hi":"DVR रिकॉर्डिंग","mr":"DVR रेकॉर्डिंग","ta":"DVR பதிவுகள்","te":"DVR రికార్డింగ్‌లు","bn":"DVR রেকর্ডিং"},"VOD downloads":{"hi":"VOD डाउनलोड","mr":"VOD डाउनलोड","ta":"VOD பதிவிறக்கங்கள்","te":"VOD డౌన్‌లోడ్‌లు","bn":"VOD ডাউনলোড"},"Nothing saved yet.":{"hi":"अभी कुछ सहेजा नहीं गया।","mr":"अजून काही जतन केलेले नाही.","ta":"இன்னும் எதுவும் சேமிக்கப்படவில்லை.","te":"ఇంకా ఏమీ సేవ్ కాలేదు.","bn":"এখনো কিছু সংরক্ষিত হয়নি।"},"Delete file?":{"hi":"फ़ाइल हटाएँ?","mr":"फाइल हटवायची?","ta":"கோப்பை நீக்கவா?","te":"ఫైల్ తొలగించాలా?","bn":"ফাইল মুছবেন?"},"No video player app found for this file":{"hi":"इस फ़ाइल के लिए वीडियो प्लेयर ऐप नहीं मिला","mr":"या फाइलसाठी व्हिडिओ प्लेअर अॅप सापडले नाही","ta":"இந்தக் கோப்பிற்கு வீடியோ பிளேயர் செயலி இல்லை","te":"ఈ ఫైల్ కోసం వీడియో ప్లేయర్ యాప్ లేదు","bn":"এই ফাইলের জন্য ভিডিও প্লেয়ার অ্যাপ নেই"},"Playback diagnostics":{"hi":"प्लेबैक डायग्नोस्टिक्स","mr":"प्लेबॅक डायग्नोस्टिक्स","ta":"பிளேபேக் கண்டறிதல்","te":"ప్లేబ్యాక్ డయాగ్నస్టిక్స్","bn":"প্লেব্যাক ডায়াগনস্টিক্স"},"Why isn't this channel playing? HTTP, DNS/TLS, DRM keys and logs":{"hi":"यह चैनल क्यों नहीं चल रहा? HTTP, DNS/TLS, DRM कुंजियाँ और लॉग","mr":"ही वाहिनी का चालत नाही? HTTP, DNS/TLS, DRM की आणि लॉग","ta":"இந்த சேனல் ஏன் இயங்கவில்லை? HTTP, DNS/TLS, DRM விசைகள் மற்றும் பதிவுகள்","te":"ఈ ఛానెల్ ఎందుకు ప్లే అవ్వట్లేదు? HTTP, DNS/TLS, DRM కీలు మరియు లాగ్‌లు","bn":"এই চ্যানেল কেন চলছে না? HTTP, DNS/TLS, DRM কী ও লগ"},"Why isn't this channel playing? HTTP status, DNS/TLS, DRM keys and copyable logs":{"hi":"यह चैनल क्यों नहीं चल रहा? HTTP स्थिति, DNS/TLS, DRM कुंजियाँ और कॉपी करने योग्य लॉग","mr":"ही वाहिनी का चालत नाही? HTTP स्थिती, DNS/TLS, DRM की आणि कॉपी करण्याजोगे लॉग","ta":"இந்த சேனல் ஏன் இயங்கவில்லை? HTTP நிலை, DNS/TLS, DRM விசைகள் மற்றும் நகலெடுக்கக்கூடிய பதிவுகள்","te":"ఈ ఛానెల్ ఎందుకు ప్లే అవ్వట్లేదు? HTTP స్థితి, DNS/TLS, DRM కీలు మరియు కాపీ చేయగల లాగ్‌లు","bn":"এই চ্যানেল কেন চলছে না? HTTP স্ট্যাটাস, DNS/TLS, DRM কী ও কপিযোগ্য লগ"},"Run again":{"hi":"फिर चलाएँ","mr":"पुन्हा चालवा","ta":"மீண்டும் இயக்கு","te":"మళ్లీ రన్ చేయి","bn":"আবার চালান"},"Copy logs":{"hi":"लॉग कॉपी करें","mr":"लॉग कॉपी करा","ta":"பதிவுகளை நகலெடு","te":"లాగ్‌లను కాపీ చేయి","bn":"লগ কপি করুন"},"Logs copied":{"hi":"लॉग कॉपी हो गए","mr":"लॉग कॉपी झाले","ta":"பதிவுகள் நகலெடுக்கப்பட்டன","te":"లాగ్‌లు కాపీ అయ్యాయి","bn":"লগ কপি হয়েছে"},"Copy failed":{"hi":"कॉपी विफल","mr":"कॉपी अयशस्वी","ta":"நகலெடுப்பு தோல்வி","te":"కాపీ విఫలమైంది","bn":"কপি ব্যর্থ"},"No diagnostics data.":{"hi":"कोई डायग्नोस्टिक्स डेटा नहीं।","mr":"डायग्नोस्टिक्स डेटा नाही.","ta":"கண்டறிதல் தரவு இல்லை.","te":"డయాగ్నస్టిక్స్ డేటా లేదు.","bn":"কোনো ডায়াগনস্টিক্স ডেটা নেই।"},"Running diagnostics…":{"hi":"डायग्नोस्टिक्स चल रहे हैं…","mr":"डायग्नोस्टिक्स सुरू आहेत…","ta":"கண்டறிதல் இயங்குகிறது…","te":"డయాగ్నస్టిక్స్ నడుస్తోంది…","bn":"ডায়াগনস্টিক্স চলছে…"},"Checking HTTP, DNS/TLS, DRM keys and playlist…":{"hi":"HTTP, DNS/TLS, DRM कुंजियाँ और प्लेलिस्ट जाँची जा रही हैं…","mr":"HTTP, DNS/TLS, DRM की आणि प्लेलिस्ट तपासली जात आहे…","ta":"HTTP, DNS/TLS, DRM விசைகள் மற்றும் பிளேலிஸ்ட் சரிபார்க்கப்படுகிறது…","te":"HTTP, DNS/TLS, DRM కీలు మరియు ప్లేలిస్ట్ తనిఖీ అవుతున్నాయి…","bn":"HTTP, DNS/TLS, DRM কী ও প্লেলিস্ট পরীক্ষা হচ্ছে…"},"Open a channel and try Diagnose from the player or Playback diagnostics from Settings.":{"hi":"चैनल खोलें और प्लेयर में Diagnose या सेटिंग्स में Playback diagnostics आज़माएँ।","mr":"वाहिनी उघडा आणि प्लेअरमधील Diagnose किंवा सेटिंग्जमधील Playback diagnostics वापरा.","ta":"ஒரு சேனலைத் திறந்து பிளேயரில் Diagnose அல்லது அமைப்புகளில் Playback diagnostics முயற்சிக்கவும்.","te":"ఛానెల్ తెరిచి ప్లేయర్‌లో Diagnose లేదా సెట్టింగ్‌లలో Playback diagnostics ప్రయత్నించండి.","bn":"একটি চ্যানেল খুলে প্লেয়ারে Diagnose বা সেটিংসে Playback diagnostics চেষ্টা করুন।"},"No channel selected":{"hi":"कोई चैनल चयनित नहीं","mr":"कोणतीही वाहिनी निवडलेली नाही","ta":"சேனல் தேர்ந்தெடுக்கப்படவில்லை","te":"ఛానెల్ ఎంచుకోలేదు","bn":"কোনো চ্যানেল নির্বাচিত নয়"},"Diagnose":{"hi":"जाँचें","mr":"तपासा","ta":"கண்டறி","te":"నిర్ధారించు","bn":"নির্ণয় করুন"},"Diagnostics":{"hi":"डायग्नोस्टिक्स","mr":"डायग्नोस्टिक्स","ta":"கண்டறிதல்","te":"డయాగ్నస్టిక్స్","bn":"ডায়াগনস্টিক্স"},"Data & network":{"hi":"डेटा और नेटवर्क","mr":"डेटा आणि नेटवर्क","ta":"தரவு மற்றும் நெட்வொர்க்","te":"డేటా & నెట్‌వర్క్","bn":"ডেটা ও নেটওয়ার্ক"},"Data saver":{"hi":"डेटा सेवर","mr":"डेटा सेव्हर","ta":"தரவு சேமிப்பு","te":"డేటా సేవర్","bn":"ডেটা সেভার"},"Wi-Fi only":{"hi":"केवल Wi-Fi","mr":"फक्त Wi-Fi","ta":"Wi-Fi மட்டும்","te":"Wi-Fi మాత్రమే","bn":"শুধু Wi-Fi"},"Mobile data quality cap":{"hi":"मोबाइल डेटा गुणवत्ता सीमा","mr":"मोबाइल डेटा गुणवत्ता मर्यादा","ta":"மொபைல் தரவு தர வரம்பு","te":"మొబైల్ డేటా నాణ్యత పరిమితి","bn":"মোবাইল ডেটা গুণমান সীমা"},"Wi-Fi only is on":{"hi":"केवल Wi-Fi चालू है","mr":"फक्त Wi-Fi सुरू आहे","ta":"Wi-Fi மட்டும் இயக்கத்தில் உள்ளது","te":"Wi-Fi మాత్రమే ఆన్‌లో ఉంది","bn":"শুধু Wi-Fi চালু আছে"},"Playback is blocked on mobile data. Connect to Wi-Fi, open Wi-Fi settings, or turn off Wi-Fi only.":{"hi":"मोबाइल डेटा पर प्लेबैक ब्लॉक है। Wi-Fi से कनेक्ट करें, Wi-Fi सेटिंग्स खोलें या केवल Wi-Fi बंद करें।","mr":"मोबाइल डेटावर प्लेबॅक ब्लॉक आहे. Wi-Fi ला कनेक्ट करा, Wi-Fi सेटिंग्ज उघडा किंवा फक्त Wi-Fi बंद करा.","ta":"மொபைல் தரவில் பிளேபேக் தடுக்கப்பட்டுள்ளது. Wi-Fi இணைக்கவும், Wi-Fi அமைப்புகளைத் திறக்கவும் அல்லது Wi-Fi மட்டும் அணைக்கவும்.","te":"మొబైల్ డేటాలో ప్లేబ్యాక్ బ్లాక్ చేయబడింది. Wi-Fi కనెక్ట్ చేయండి, Wi-Fi సెట్టింగ్‌లు తెరవండి లేదా Wi-Fi మాత్రమే ఆఫ్ చేయండి.","bn":"মোবাইল ডেটায় প্লেব্যাক ব্লক করা আছে। Wi-Fi সংযোগ করুন, Wi-Fi সেটিংস খুলুন বা শুধু Wi-Fi বন্ধ করুন।"},"Turn off Wi-Fi only":{"hi":"केवल Wi-Fi बंद करें","mr":"फक्त Wi-Fi बंद करा","ta":"Wi-Fi மட்டும் அணை","te":"Wi-Fi మాత్రమే ఆఫ్ చేయి","bn":"শুধু Wi-Fi বন্ধ করুন"},"Wi-Fi settings":{"hi":"Wi-Fi सेटिंग्स","mr":"Wi-Fi सेटिंग्ज","ta":"Wi-Fi அமைப்புகள்","te":"Wi-Fi సెట్టింగ్‌లు","bn":"Wi-Fi সেটিংস"},"Accessibility & captions":{"hi":"सुगम्यता और कैप्शन","mr":"सुलभता आणि कॅप्शन","ta":"அணுகல்தன்மை மற்றும் வசனங்கள்","te":"యాక్సెసిబిలిటీ & క్యాప్షన్‌లు","bn":"অ্যাক্সেসিবিলিটি ও ক্যাপশন"},"Larger text":{"hi":"बड़ा टेक्स्ट","mr":"मोठा मजकूर","ta":"பெரிய உரை","te":"పెద్ద టెక్స్ట్","bn":"বড় টেক্সট"},"High contrast":{"hi":"उच्च कंट्रास्ट","mr":"उच्च कॉन्ट्रास्ट","ta":"அதிக மாறுபாடு","te":"హై కాంట్రాస్ట్","bn":"উচ্চ কনট্রাস্ট"},"Captions on by default":{"hi":"डिफ़ॉल्ट रूप से कैप्शन चालू","mr":"डीफॉल्टनुसार कॅप्शन सुरू","ta":"இயல்பாகவே வசனங்கள் இயக்கம்","te":"డిఫాల్ట్‌గా క్యాప్షన్‌లు ఆన్","bn":"ডিফল্টে ক্যাপশন চালু"},"Update channel":{"hi":"अपडेट चैनल","mr":"अपडेट चॅनेल","ta":"புதுப்பிப்பு சேனல்","te":"అప్‌డేట్ ఛానెల్","bn":"আপডেট চ্যানেল"},"Stable":{"hi":"स्थिर","mr":"स्थिर","ta":"நிலையான","te":"స్థిరమైన","bn":"স্থিতিশীল"},"Beta":{"hi":"बीटा","mr":"बीटा","ta":"பீட்டா","te":"బీటా","bn":"বিটা"},"Stable releases":{"hi":"स्थिर रिलीज़","mr":"स्थिर रिलीज","ta":"நிலையான வெளியீடுகள்","te":"స్థిరమైన విడుదలలు","bn":"স্থিতিশীল রিলিজ"},"Beta pre-release builds":{"hi":"बीटा प्री-रिलीज़ बिल्ड","mr":"बीटा पूर्व-प्रकाशन बिल्ड","ta":"பீட்டா முன்-வெளியீட்டு பதிப்புகள்","te":"బీటా ప్రీ-రిలీజ్ బిల్డ్‌లు","bn":"বিটা প্রি-রিলিজ বিল্ড"},"Quick zapping, voice search, Watch Next, decoder, mini player, PiP, accessibility, updates and recording":{"hi":"तेज़ ज़ैपिंग, वॉइस सर्च, Watch Next, डिकोडर, मिनी प्लेयर, PiP, सुगम्यता, अपडेट और रिकॉर्डिंग","mr":"जलद झॅपिंग, व्हॉइस सर्च, Watch Next, डिकोडर, मिनी प्लेयर, PiP, सुलभता, अपडेट आणि रेकॉर्डिंग","ta":"விரைவு ஜாபிங், குரல் தேடல், Watch Next, டிகோடர், மினி பிளேயர், PiP, அணுகல்தன்மை, புதுப்பிப்புகள் மற்றும் பதிவு","te":"వేగవంతమైన జాపింగ్, వాయిస్ శోధన, Watch Next, డీకోడర్, మినీ ప్లేయర్, PiP, యాక్సెసిబిలిటీ, అప్‌డేట్‌లు మరియు రికార్డింగ్","bn":"দ্রুত জ্যাপিং, ভয়েস অনুসন্ধান, Watch Next, ডিকোডার, মিনি প্লেয়ার, PiP, অ্যাক্সেসিবিলিটি, আপডেট ও রেকর্ডিং"},"Download":{"hi":"डाउनलोड","mr":"डाउनलोड","ta":"பதிவிறக்கு","te":"డౌన్‌లోడ్","bn":"ডাউনলোড"},"Download VOD":{"hi":"VOD डाउनलोड करें","mr":"VOD डाउनलोड करा","ta":"VOD பதிவிறக்கு","te":"VOD డౌన్‌లోడ్ చేయి","bn":"VOD ডাউনলোড করুন"},"Downloading":{"hi":"डाउनलोड हो रहा है","mr":"डाउनलोड होत आहे","ta":"பதிவிறக்குகிறது","te":"డౌన్‌లోడ్ అవుతోంది","bn":"ডাউনলোড হচ্ছে"},"Downloaded":{"hi":"डाउनलोड हो गया","mr":"डाउनलोड झाले","ta":"பதிவிறக்கப்பட்டது","te":"డౌన్‌లోడ్ అయింది","bn":"ডাউনলোড হয়েছে"},"Download failed":{"hi":"डाउनलोड विफल","mr":"डाउनलोड अयशस्वी","ta":"பதிவிறக்கம் தோல்வி","te":"డౌన్‌లోడ్ విఫలమైంది","bn":"ডাউনলোড ব্যর্থ"},"Download cancelled":{"hi":"डाउनलोड रद्द","mr":"डाउनलोड रद्द","ta":"பதிவிறக்கம் ரத்து","te":"డౌన్‌లోడ్ రద్దు","bn":"ডাউনলোড বাতিল"},"Download started":{"hi":"डाउनलोड शुरू","mr":"डाउनलोड सुरू","ta":"பதிவிறக்கம் தொடங்கியது","te":"డౌన్‌లోడ్ ప్రారంభమైంది","bn":"ডাউনলোড শুরু"},"Download is only available for VOD titles":{"hi":"डाउनलोड केवल VOD शीर्षकों के लिए उपलब्ध है","mr":"डाउनलोड फक्त VOD शीर्षकांसाठी उपलब्ध आहे","ta":"பதிவிறக்கம் VOD தலைப்புகளுக்கு மட்டுமே","te":"డౌన్‌లోడ్ VOD శీర్షికలకు మాత్రమే","bn":"ডাউনলোড শুধু VOD শিরোনামের জন্য"},"DVR recording timer":{"hi":"DVR रिकॉर्डिंग टाइमर","mr":"DVR रेकॉर्डिंग टायमर","ta":"DVR பதிவு டைமர்","te":"DVR రికార్డింగ్ టైమర్","bn":"DVR রেকর্ডিং টাইমার"},"DVR recording timer finished":{"hi":"DVR रिकॉर्डिंग टाइमर पूरा","mr":"DVR रेकॉर्डिंग टायमर पूर्ण","ta":"DVR பதிவு டைமர் முடிந்தது","te":"DVR రికార్డింగ్ టైమర్ పూర్తయింది","bn":"DVR রেকর্ডিং টাইমার শেষ"},"Open downloads folder":{"hi":"डाउनलोड फ़ोल्डर खोलें","mr":"डाउनलोड फोल्डर उघडा","ta":"பதிவிறக்கக் கோப்புறையைத் திற","te":"డౌన్‌లోడ్ ఫోల్డర్ తెరవండి","bn":"ডাউনলোড ফোল্ডার খুলুন"},"Downloads":{"hi":"डाउनलोड","mr":"डाउनलोड","ta":"பதிவிறக்கங்கள்","te":"డౌన్‌లోడ్‌లు","bn":"ডাউনলোড"},"DRM / keys":{"hi":"DRM / कुंजियाँ","mr":"DRM / की","ta":"DRM / விசைகள்","te":"DRM / కీలు","bn":"DRM / কী"},"HLS playlist":{"hi":"HLS प्लेलिस्ट","mr":"HLS प्लेलिस्ट","ta":"HLS பிளேலிஸ்ட்","te":"HLS ప్లేలిస్ట్","bn":"HLS প্লেলিস্ট"},"Stream":{"hi":"स्ट्रीम","mr":"स्ट्रीम","ta":"ஸ்ட்ரீம்","te":"స్ట్రీమ్","bn":"স্ট্রিম"}};

/* ------------------------------------------------------------------ *
 *  Multi-language UI (English / हिन्दी / मराठी / தமிழ் / తెలుగు / বাংলা),
 *  Profiles with separate favourites/history, Kids Mode and Parental Lock.
 *  Injected after the Powerful Search / Library section.
 * ------------------------------------------------------------------ */

/* ============================ i18n ============================ */
var FAM_LANG_KEY = 'vistaar.desktop.uiLang.v1'
var FAM_LANGS = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { id: 'mr', label: 'Marathi', native: 'मराठी' },
  { id: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { id: 'te', label: 'Telugu', native: 'తెలుగు' },
  { id: 'bn', label: 'Bengali', native: 'বাংলা' },
]
var famI18nLang = 'en'
try {
  var famSavedLang = localStorage.getItem(FAM_LANG_KEY) || 'en'
  if (FAM_LANGS.some(function (l) { return l.id === famSavedLang })) famI18nLang = famSavedLang
} catch (e) { /* ignore */ }
var FAM_I18N_TABLE = (typeof LUCIFER_I18N_ENTRIES !== 'undefined' && LUCIFER_I18N_ENTRIES) ? LUCIFER_I18N_ENTRIES : {}

function famTrDynamic(s) {
  if (famI18nLang === 'en') return s
  var unitMap = { channel: 'channels', channels: 'channels', programme: 'programmes', programmes: 'programmes', video: 'videos', videos: 'videos', result: 'results', results: 'results', source: 'sources', sources: 'sources', language: 'languages', languages: 'languages', folder: 'folders', folders: 'folders', group: 'groups', groups: 'groups', reminder: 'reminders', reminders: 'reminders', favourite: 'favourite', favourites: 'favourite', hidden: 'hidden', ranked: 'ranked' }
  function word(k) {
    var key = unitMap[String(k || '').toLowerCase()] || String(k || '').toLowerCase()
    var row = FAM_I18N_TABLE[key]
    return (row && row[famI18nLang]) ? row[famI18nLang] : k
  }
  var out = String(s)
  out = out.replace(/(\d[\d,]*)\s+(favourite\s+)?(channels?|programmes?|videos?|results?|sources?|languages?|folders?|groups?|reminders?)\b/gi, function (m, num, fav, unit) {
    return num + ' ' + (fav ? word('favourite') + ' ' : '') + word(unit)
  })
  out = out.replace(/(\d[\d,]*)\s+(hidden|ranked)\b/gi, function (m, num, unit) { return num + ' ' + word(unit) })
  return out
}
function famTr(raw) {
  if (famI18nLang === 'en' || raw == null) return raw
  var s = String(raw)
  if (!/\S/.test(s)) return s
  var lead = (s.match(/^\s*/) || [''])[0]
  var trail = (s.match(/\s*$/) || [''])[0]
  var core = s.trim()
  var row = FAM_I18N_TABLE[core]
  var out = (row && row[famI18nLang]) ? row[famI18nLang] : famTrDynamic(core)
  if (out === core) {
    if (core.indexOf('·') >= 0) {
      var parts = core.split('·')
      var changed = false
      for (var i = 0; i < parts.length; i++) {
        var seg = famTr(parts[i])
        if (seg !== parts[i]) { parts[i] = seg; changed = true }
      }
      if (changed) out = parts.join('·')
    } else if (core.indexOf(': ') >= 0) {
      var pos = core.indexOf(': ')
      var left = famTr(core.slice(0, pos))
      var right = famTr(core.slice(pos + 2))
      out = left + ': ' + right
    }
  }
  return lead + out + trail
}
var famI18nAttrs = ['placeholder', 'title', 'aria-label']
function famTrTextNode(node) {
  var raw = node.nodeValue
  if (raw == null || !/\S/.test(raw)) return
  var p = node.parentNode
  if (!p) return
  var tag = p.nodeName ? String(p.nodeName).toUpperCase() : ''
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT') return
  var out = node.__vsI18nOut
  if (out !== undefined && raw !== out) {
    node.__vsI18nSrc = raw
    out = undefined
  }
  if (node.__vsI18nSrc === undefined) node.__vsI18nSrc = raw
  if (out === undefined) out = famTr(node.__vsI18nSrc)
  node.__vsI18nOut = out
  if (out !== raw) node.nodeValue = out
}
function famTrAttrs(el) {
  for (var i = 0; i < famI18nAttrs.length; i++) {
    var name = famI18nAttrs[i]
    var cur = el.getAttribute(name)
    if (cur == null) continue
    var cache = el.__vsI18nAttrs || (el.__vsI18nAttrs = {})
    var rec = cache[name]
    if (!rec || (rec.out !== undefined && rec.out !== cur)) rec = { src: cur }
    var out = famTr(rec.src)
    rec.out = out
    cache[name] = rec
    if (out !== cur) el.setAttribute(name, out)
  }
}
function famI18nWalk(node) {
  if (!node) return
  if (node.nodeType === 3) { famTrTextNode(node); return }
  if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return
  if (node.nodeType === 1) {
    var tag = String(node.tagName || '').toUpperCase()
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT') return
    famTrAttrs(node)
  }
  for (var c = node.firstChild; c; c = c.nextSibling) famI18nWalk(c)
}
function famI18nApply(root) {
  var node = root || document.body
  if (!node) return
  var start = node.nodeType === 1 ? node : node
  if (node.nodeType === 3) { famTrTextNode(node); return }
  if (node.nodeType === 1) {
    var tag = String(node.tagName || '').toUpperCase()
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return
    famTrAttrs(node)
  }
  for (var c = node.firstChild; c; c = c.nextSibling) famI18nWalk(c)
}
var famI18nPending = []
var famI18nTimer = 0
function famI18nFlush() {
  famI18nTimer = 0
  var jobs = famI18nPending
  famI18nPending = []
  for (var i = 0; i < jobs.length; i++) {
    try { famI18nApply(jobs[i]) } catch (e) { /* ignore */ }
  }
}
function famI18nQueue(node) {
  if (!node) return
  famI18nPending.push(node)
  if (famI18nPending.length > 60) famI18nPending.shift()
  if (!famI18nTimer) famI18nTimer = setTimeout(famI18nFlush, 35)
}
function famI18nSetLang(lang) {
  if (!FAM_LANGS.some(function (l) { return l.id === lang })) lang = 'en'
  famI18nLang = lang
  try { localStorage.setItem(FAM_LANG_KEY, lang) } catch (e) { /* ignore */ }
  try { document.documentElement.setAttribute('lang', lang === 'en' ? 'en' : lang) } catch (e) { /* ignore */ }
  famI18nApply(document.body || document.documentElement)
  try { document.dispatchEvent(new CustomEvent('lucifer-lang-change', { detail: { lang: lang } })) } catch (e) { /* ignore */ }
  try { if (window.__luciferFamily) window.__luciferFamily.refreshSettingsRows() } catch (e) { /* ignore */ }
  try { if (window.__luciferTvPro && window.__luciferTvPro.refreshSettingsRows) window.__luciferTvPro.refreshSettingsRows() } catch (e) { /* ignore */ }
  return lang
}
function famLangName(id) {
  for (var i = 0; i < FAM_LANGS.length; i++) if (FAM_LANGS[i].id === id) return FAM_LANGS[i].native
  return 'English'
}
function famInstallI18nObserver() {
  try {
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i]
        if (m.type === 'characterData') {
          famI18nQueue(m.target.parentNode)
        } else if (m.type === 'childList') {
          for (var j = 0; j < m.addedNodes.length; j++) famI18nQueue(m.addedNodes[j])
        }
      }
    })
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true })
  } catch (e) { /* ignore */ }
  try { if (document.body) famI18nApply(document.body) } catch (e) { /* ignore */ }
  setTimeout(function () { try { famI18nApply(document.body) } catch (e) { /* ignore */ } }, 350)
}

/* ============================ profiles + parental lock ============================ */
var FAM_KEY = 'vistaar.desktop.profiles.v1'
var FAM_COMPILED_KEYS = ['favs', 'favOrder', 'favNames', 'recent', 'queries', 'liveByGenre']
var FAM_ADULT_RE = /(^|[^a-z])(adult|xxx|18\+|18plus|porn|erotic|playboy|brazzers|hentai|nude|sex|sensual|bold|hot)([^a-z]|$)/i
var famStore = null
var famCurrentScreen = null
var famScreenRoot = null
var famAllowOnce = {}
var famUnlocked = false
var famFocusKey = ''

function famNewId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }
function famHash(salt, pin) {
  var h = 2166136261 >>> 0
  var s = String(salt || 'lucifer') + '|' + String(pin == null ? '' : pin)
  for (var r = 0; r < 3; r++) {
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 }
    s = String(h) + s
  }
  var h2 = Math.imul(h ^ 0x9e3779b9, 2654435761) >>> 0
  return ('00000000' + h.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8)
}
function famCaptureCompiled() {
  var out = {}
  for (var i = 0; i < FAM_COMPILED_KEYS.length; i++) {
    var k = FAM_COMPILED_KEYS[i]
    try { var v = localStorage.getItem(k); if (v != null) out[k] = String(v) } catch (e) { /* ignore */ }
  }
  return out
}
function famApplyCompiled(data) {
  for (var i = 0; i < FAM_COMPILED_KEYS.length; i++) {
    var k = FAM_COMPILED_KEYS[i]
    try {
      if (data && data[k] != null) localStorage.setItem(k, String(data[k]))
      else localStorage.removeItem(k)
    } catch (e) { /* ignore */ }
  }
}
function famCaptureLibrary() {
  try { if (window.__luciferLibrary && typeof window.__luciferLibrary.store === 'function') return window.__luciferLibrary.store() } catch (e) { /* ignore */ }
  return { folders: [], groups: [], hidden: [], order: [] }
}
function famEmptyLibrary() { return { folders: [], groups: [], hidden: [], order: [] } }
function famUserDataCompiled() {
  // Only capture user favourites/history, not feed cache helpers.
  return famCaptureCompiled()
}
function famMakeProfile(id, name, kind, copyState) {
  var p = { id: id, name: String(name || 'Profile').slice(0, 32), kind: kind === 'kids' ? 'kids' : (kind === 'family' ? 'family' : 'personal'), avatar: '', compiled: {}, library: famEmptyLibrary() }
  p.avatar = p.kind === 'kids' ? '🧒' : (p.kind === 'family' ? '👨‍👩‍👧' : '🙂')
  if (copyState) {
    p.compiled = famCaptureCompiled()
    p.library = famCaptureLibrary()
  }
  return p
}
function famSanitize(raw) {
  var d = {
    activeId: 'p_default', pinHash: '', pinSalt: '', parentalEnabled: false, lockAdult: true,
    lockedCategories: [], lockedSources: [], profiles: [],
  }
  if (!raw || typeof raw !== 'object') return null
  if (Array.isArray(raw.profiles)) {
    raw.profiles.forEach(function (p) {
      if (!p || !p.id) return
      var kind = p.kind === 'kids' ? 'kids' : (p.kind === 'family' ? 'family' : 'personal')
      var lib = p.library && typeof p.library === 'object' ? p.library : famEmptyLibrary()
      var prof = {
        id: String(p.id), name: String(p.name || 'Profile').slice(0, 32), kind: kind,
        avatar: String(p.avatar || (kind === 'kids' ? '🧒' : kind === 'family' ? '👨‍👩‍👧' : '🙂')),
        compiled: (p.compiled && typeof p.compiled === 'object') ? p.compiled : {},
        library: {
          folders: Array.isArray(lib.folders) ? lib.folders : [],
          groups: Array.isArray(lib.groups) ? lib.groups : [],
          hidden: Array.isArray(lib.hidden) ? lib.hidden.map(String) : [],
          order: Array.isArray(lib.order) ? lib.order.map(String) : [],
        },
      }
      d.profiles.push(prof)
    })
  }
  if (!d.profiles.length) return null
  d.activeId = d.profiles.some(function (p) { return p.id === raw.activeId }) ? raw.activeId : d.profiles[0].id
  d.pinHash = typeof raw.pinHash === 'string' ? raw.pinHash.slice(0, 64) : ''
  d.pinSalt = typeof raw.pinSalt === 'string' ? raw.pinSalt.slice(0, 64) : ''
  d.parentalEnabled = !!raw.parentalEnabled
  d.lockAdult = raw.lockAdult !== false
  d.lockedCategories = Array.isArray(raw.lockedCategories) ? raw.lockedCategories.map(function (c) { return String(c) }) : []
  d.lockedSources = Array.isArray(raw.lockedSources) ? raw.lockedSources.map(function (c) { return String(c) }) : []
  return d
}
function famInitStore() {
  var raw = null
  try { raw = JSON.parse(localStorage.getItem(FAM_KEY) || 'null') } catch (e) { raw = null }
  famStore = famSanitize(raw)
  if (!famStore) {
    // Migrate the current library and compiled favourites into the first profile.
    famStore = {
      activeId: 'p_default', pinHash: '', pinSalt: '', parentalEnabled: false, lockAdult: true,
      lockedCategories: [], lockedSources: [], profiles: [famMakeProfile('p_default', 'Personal', 'personal', true)],
    }
    famSaveStore()
  }
}
function famSaveStore() {
  try { localStorage.setItem(FAM_KEY, JSON.stringify(famStore)) } catch (e) { /* ignore */ }
}
function famActiveProfile() {
  if (!famStore) return null
  for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].id === famStore.activeId) return famStore.profiles[i]
  return famStore.profiles[0] || null
}
function famActiveKind() { var p = famActiveProfile(); return p ? p.kind : 'personal' }
function famIsKids() { return famActiveKind() === 'kids' }
function famHasPin() { return !!(famStore && famStore.pinHash) }
function famVerifyPin(pin) { return !!(famStore && famStore.pinHash && famHash(famStore.pinSalt, pin) === famStore.pinHash) }
function famSetPin(pin) {
  var salt = famNewId('s')
  famStore.pinSalt = salt
  famStore.pinHash = famHash(salt, pin)
  famStore.parentalEnabled = true
  famSaveStore()
}
function famIsBlockedParts(parts) {
  if (!famStore || famActiveKind() !== 'kids' || !parts) return false
  var cat = String(parts.category || '').trim().toLowerCase()
  var name = String(parts.name || '')
  if (famStore.lockAdult !== false && FAM_ADULT_RE.test(String(parts.category || '') + ' ' + name)) return true
  for (var i = 0; i < famStore.lockedCategories.length; i++) if (String(famStore.lockedCategories[i]).toLowerCase() === cat) return true
  var src = parts.sources || []
  for (var j = 0; j < famStore.lockedSources.length; j++) if (src.indexOf(String(famStore.lockedSources[j])) >= 0) return true
  return false
}
function famBlockedMetaIds() {
  var out = {}
  try {
    if (!famIsKids()) return out
    var metas = scBuildMetas().metas
    for (var i = 0; i < metas.length; i++) if (metas[i].blocked) out[metas[i].id] = 1
  } catch (e) { /* ignore */ }
  return out
}
function famApplyDom() {
  try {
    document.documentElement.classList.toggle('vs-kids-mode', famIsKids())
    if (famIsKids()) {
      var rows = $$('.set-main .srow')
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i]
        if (r.hasAttribute('data-vs-family-row') || r.hasAttribute('data-vs-language-row') || r.hasAttribute('data-vs-tvpro-row')) continue
        var txt = String(r.textContent || '')
        if (/(StreamBox sources|Free TV playlist|Free TV playlist link|Refresh StreamBox|Clear favourites|Clear recently|Source health|Phone remote|Playback & buffer)/i.test(txt)) r.style.display = 'none'
      }
    } else {
      var hiddenRows = $$('.set-main .srow')
      for (var h = 0; h < hiddenRows.length; h++) {
        if (hiddenRows[h].getAttribute('data-vs-fam-hidden') === '1') { hiddenRows[h].style.display = ''; hiddenRows[h].removeAttribute('data-vs-fam-hidden') }
      }
    }
    if (famIsKids()) {
      var rows2 = $$('.set-main .srow')
      for (var k = 0; k < rows2.length; k++) {
        if (rows2[k].getAttribute('data-vs-family-row') || rows2[k].getAttribute('data-vs-language-row') || rows2[k].getAttribute('data-vs-tvpro-row')) continue
        if (rows2[k].style.display === 'none') rows2[k].setAttribute('data-vs-fam-hidden', '1')
      }
    }
    if (typeof slApplyDomHiddenOrder === 'function') slApplyDomHiddenOrder(true)
  } catch (e) { /* ignore */ }
}

/* ---------- modal helpers (reuse the library modal shell) ---------- */
function famCloseRestore() { try { if (window.__v && window.__v.focus) { var f = document.querySelector('.screen .focus') || document.querySelector('.screen [data-f]'); if (f) window.__v.focus(f) } } catch (e) { /* ignore */ } }
function famModalFocus(dlg, selector) {
  setTimeout(function () {
    try {
      var el = (selector && dlg.querySelector(selector)) || dlg.querySelector('[data-f]')
      if (el && window.__v && window.__v.focus) window.__v.focus(el)
    } catch (e) { /* ignore */ }
  }, 40)
}
function famPromptText(title, subtitle, initial, maxLen, onSave) {
  slOpenModal(function (dlg) {
    var value = String(initial || '')
    maxLen = maxLen || 32
    dlg.innerHTML =
      '<h3>' + scEsc(famTr(title)) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div>' +
      '<input class="vs-lib-dlginput" id="famTextInput" type="text" maxlength="' + maxLen + '" autocomplete="off" spellcheck="false" placeholder="' + scEsc(famTr('Name')) + '">' +
      slOskHtml('famtext') +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famTextCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famTextSave">' + scEsc(famTr('Save')) + '</div></div>'
    var input = dlg.querySelector('#famTextInput')
    input.value = value
    function sync() { if (input.value !== value) input.value = value; try { famI18nApply(dlg) } catch (e) { /* ignore */ } }
    function save() {
      var v = String(value || '').trim()
      if (!v) { toast(famTr('Enter a name first')); return }
      slCloseModal(false); onSave(v.slice(0, maxLen))
    }
    input.addEventListener('input', function () { value = input.value })
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); save() } ev.stopPropagation() })
    dlg.querySelector('#famTextCancel').addEventListener('click', function () { slCloseModal() })
    dlg.querySelector('#famTextSave').addEventListener('click', save)
    $$('[data-slk]', dlg).forEach(function (key) {
      key.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        var k = key.getAttribute('data-slk')
        if (k === 'space') value += ' '
        else if (k === 'del') value = value.slice(0, -1)
        else if (k === 'clear') value = ''
        else value += k
        value = String(value).slice(0, maxLen); sync()
      })
    })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    if (isTV) famModalFocus(dlg, '.vs-lib-osk [data-f]')
    else setTimeout(function () { try { input.focus(); input.select() } catch (e) { /* ignore */ } }, 40)
  })
}
function famPromptPin(title, subtitle, onOk) {
  slOpenModal(function (dlg) {
    var value = ''
    dlg.innerHTML =
      '<h3>' + scEsc(famTr(title || 'Enter parent PIN')) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div>' +
      '<div class="vs-fam-pinbox" id="famPinBox">····</div>' +
      '<div class="vs-fam-pad">' +
        ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(function (d) { return '<div class="vs-fam-padkey" data-f role="button" data-fampad="' + d + '">' + d + '</div>' }).join('') +
        '<div class="vs-fam-padkey wide" data-f role="button" data-fampad="clear">' + scEsc(famTr('Clear')) + '</div>' +
        '<div class="vs-fam-padkey" data-f role="button" data-fampad="0">0</div>' +
        '<div class="vs-fam-padkey wide" data-f role="button" data-fampad="del">⌫</div>' +
      '</div>' +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famPinCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famPinOk">' + scEsc(famTr('OK')) + '</div></div>'
    var box = dlg.querySelector('#famPinBox')
    function sync() { box.textContent = (value + '····').slice(0, 4).replace(/[0-9]/g, '●') }
    function submit() {
      if (value.length !== 4) { toast(famTr('PIN must be 4 digits')); return }
      var pin = value
      slCloseModal(false)
      onOk(pin)
    }
    function press(k) {
      if (k === 'clear') value = ''
      else if (k === 'del') value = value.slice(0, -1)
      else if (/^[0-9]$/.test(k) && value.length < 4) value += k
      sync()
    }
    $$('[data-fampad]', dlg).forEach(function (b) { b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); press(b.getAttribute('data-fampad')) }) })
    dlg.querySelector('#famPinCancel').addEventListener('click', function () { slCloseModal() })
    dlg.querySelector('#famPinOk').addEventListener('click', submit)
    var keyHandler = function (ev) {
      if (!slModal) { document.removeEventListener('keydown', keyHandler, true); return }
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); slCloseModal(); return }
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopImmediatePropagation(); submit(); return }
      if (ev.key === 'Backspace') { ev.preventDefault(); ev.stopImmediatePropagation(); press('del'); return }
      if (ev.key === 'Delete') { ev.preventDefault(); ev.stopImmediatePropagation(); press('clear'); return }
      if (/^[0-9]$/.test(ev.key)) { ev.preventDefault(); ev.stopImmediatePropagation(); press(ev.key) }
    }
    document.addEventListener('keydown', keyHandler, true)
    if (slModal) slModal.__cleanup = function () { document.removeEventListener('keydown', keyHandler, true) }
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '[data-fampad="1"]')
  })
}
function famConfirm(title, subtitle, okLabel, onOk) {
  slOpenModal(function (dlg) {
    dlg.innerHTML =
      '<h3>' + scEsc(famTr(title)) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div>' +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famConfirmCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famConfirmOk">' + scEsc(famTr(okLabel || 'OK')) + '</div></div>'
    dlg.querySelector('#famConfirmCancel').addEventListener('click', function () { slCloseModal() })
    dlg.querySelector('#famConfirmOk').addEventListener('click', function () { slCloseModal(false); onOk() })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '#famConfirmOk')
  })
}
function famRequirePin(title, subtitle, onOk) {
  if (!famHasPin()) { onOk(); return }
  famPromptPin(title, subtitle, function (pin) {
    if (!famVerifyPin(pin)) { toast(famTr('Incorrect PIN')); setTimeout(function () { famRequirePin(title, subtitle, onOk) }, 260); return }
    onOk()
  })
}
function famPromptNewPin(onDone) {
  famPromptPin('Set PIN', 'Set a 4-digit parent PIN', function (pin1) {
    famPromptPin('Confirm PIN', '', function (pin2) {
      if (pin1 !== pin2) { toast(famTr('PINs do not match')); setTimeout(function () { famPromptNewPin(onDone) }, 260); return }
      famSetPin(pin1); toast(famTr('PIN set'))
      if (onDone) onDone()
    })
  })
}
function famSetupPinFlow(onDone) {
  if (famHasPin()) famRequirePin('Enter parent PIN', '', function () { famPromptNewPin(onDone) })
  else famPromptNewPin(onDone)
}

/* ---------- profile switching ---------- */
function famSwitchProfile(id) {
  var target = null
  for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].id === id) target = famStore.profiles[i]
  if (!target || target.id === famStore.activeId) return
  var fromKids = famActiveKind() === 'kids' && target.kind !== 'kids'
  if (fromKids && famHasPin()) {
    famRequirePin('PIN required to leave Kids Mode', '', function () { famDoSwitch(id) })
    return
  }
  famDoSwitch(id)
}
function famDoSwitch(id) {
  var cur = famActiveProfile()
  var target = null
  for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].id === id) target = famStore.profiles[i]
  if (!target) return
  if (cur) { cur.compiled = famCaptureCompiled(); cur.library = famCaptureLibrary() }
  famStore.activeId = target.id
  famSaveStore()
  famApplyCompiled(target.compiled || {})
  try { if (window.__luciferLibrary && typeof window.__luciferLibrary.replace === 'function') window.__luciferLibrary.replace(target.library || famEmptyLibrary()) } catch (e) { /* ignore */ }
  toast(famTr('Profile switched') + ': ' + target.name)
  setTimeout(function () { try { location.reload() } catch (e) { /* ignore */ } }, 140)
}
function famCreateProfile(name, kind, copyCurrent) {
  var cur = famActiveProfile()
  if (cur) { cur.compiled = famCaptureCompiled(); cur.library = famCaptureLibrary() }
  var p = famMakeProfile(famNewId('p'), name, kind, false)
  if (copyCurrent && kind !== 'kids') { p.compiled = famCaptureCompiled(); p.library = famCaptureLibrary() }
  else { p.compiled = {}; p.library = famEmptyLibrary() }
  famStore.profiles.push(p); famSaveStore()
  return p
}
function famDeleteProfile(id) {
  if (id === famStore.activeId) return false
  if (famStore.profiles.length <= 1) return false
  famStore.profiles = famStore.profiles.filter(function (p) { return p.id !== id })
  famSaveStore(); return true
}
function famKindLabel(kind) {
  if (kind === 'kids') return famTr('Kids')
  if (kind === 'family') return famTr('Family')
  return famTr('Personal')
}
function famSummary() {
  var p = famActiveProfile(); if (!p) return ''
  var kind = famKindLabel(p.kind)
  var parts = p.name === kind ? [p.name] : [p.name, kind]
  if (p.kind === 'kids') parts.push(famTr('Kids Mode active'))
  else if (famStore.parentalEnabled) parts.push(famTr('Parental lock') + ' ' + famTr('On'))
  return parts.join(' · ')
}

/* ---------- multi-select category / source picker ---------- */
function famMultiPick(title, subtitle, options, selected, onDone) {
  slOpenModal(function (dlg) {
    var chosen = {}
    ;(selected || []).forEach(function (v) { chosen[v] = true })
    function render(focusVal) {
      var html = '<h3>' + scEsc(famTr(title)) + '</h3><div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div><div class="vs-fam-mpicklist">'
      for (var i = 0; i < options.length; i++) {
        var o = options[i]
        html += '<div class="vs-fam-mpickrow' + (chosen[o.value] ? ' on' : '') + '" data-f role="button" data-fammp="' + scEsc(o.value) + '">' +
          '<span class="vs-fam-tick">' + (chosen[o.value] ? '✓' : '○') + '</span><span class="vs-fam-mpickname">' + scEsc(o.label) + '</span>' +
          (o.hint ? '<span class="vs-fam-mpickhint">' + scEsc(o.hint) + '</span>' : '') + '</div>'
      }
      html += '</div><div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famMpCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famMpDone">' + scEsc(famTr('Done')) + '</div></div>'
      dlg.innerHTML = html
      $$('[data-fammp]', dlg).forEach(function (row) {
        row.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation()
          var v = row.getAttribute('data-fammp')
          if (chosen[v]) delete chosen[v]; else chosen[v] = true
          render(v)
        })
      })
      dlg.querySelector('#famMpCancel').addEventListener('click', function () { slCloseModal() })
      dlg.querySelector('#famMpDone').addEventListener('click', function () {
        var out = options.filter(function (o) { return chosen[o.value] }).map(function (o) { return o.value })
        slCloseModal(false); onDone(out)
      })
      try { famI18nApply(dlg) } catch (e) { /* ignore */ }
      famModalFocus(dlg, focusVal != null ? '[data-fammp="' + String(focusVal).replace(/"/g, '\\"') + '"]' : '.vs-fam-mpickrow')
    }
    render(null)
  })
}

/* ---------- family screen ---------- */
function famEnsureStyle() {
  try { if (typeof scEnsureStyle === 'function') scEnsureStyle() } catch (e) { /* ignore */ }
  if (document.getElementById('vs-fam-style')) return
  var st = document.createElement('style')
  st.id = 'vs-fam-style'
  st.textContent = [
    '.vs-fam-profiles{display:flex;gap:16px;flex-wrap:wrap;margin:4px 0 16px}',
    '.vs-family-screen,.vs-language-screen{background:var(--bg)!important;color:var(--text);overflow:hidden!important;padding:0!important}',
    'html[data-vs-theme="light"] .vs-fam-card.on{background:rgba(31,111,229,.10);border-color:rgba(31,111,229,.55)}',
    'html[data-vs-theme="light"] .vs-fam-badge{background:rgba(31,111,229,.14);color:#0c4da8}',
    'html[data-vs-theme="light"] .vs-fam-banner{background:rgba(154,95,0,.10);border-color:rgba(154,95,0,.4);color:#7a4b00}',
    '.vs-fam-scroll,.vs-lang-scroll{position:absolute;left:54px;right:54px;top:128px;bottom:0;overflow-y:auto;padding:4px 6px 50px 2px}',
    '.vs-fam-card{width:248px;min-height:164px;border-radius:24px;background:var(--surface2);border:1px solid var(--hair);padding:18px;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:6px;position:relative}',
    '.vs-fam-card.focus,.vs-fam-card:hover{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-fam-card.on{border:2px solid #38e8ff;background:rgba(56,232,255,.13)}',
    '.vs-fam-card.on.focus{background:#fff;color:#0a0d12}',
    '.vs-fam-avatar{font-size:40px;line-height:1}',
    '.vs-fam-name{font-size:24px;font-weight:700}',
    '.vs-fam-sub{font-size:14px;color:var(--muted)}',
    '.vs-fam-card.focus .vs-fam-sub{color:#414957}',
    '.vs-fam-badge{position:absolute;right:14px;top:14px;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:5px 10px;border-radius:12px;background:rgba(56,232,255,.2);color:#9ceeff}',
    '.vs-fam-sec{margin-top:22px;background:var(--surface2);border:1px solid var(--hair);border-radius:22px;padding:18px 20px}',
    '.vs-fam-sec h2{margin:0 0 4px;font-size:24px;font-weight:700}',
    '.vs-fam-sec .vs-fam-desc{font-size:15px;color:var(--text2);line-height:1.45;margin-bottom:10px}',
    '.vs-fam-row{display:flex;align-items:center;gap:14px;min-height:62px;padding:8px 12px;border-radius:16px;border:1px solid transparent;cursor:pointer;box-sizing:border-box}',
    '.vs-fam-row.focus,.vs-fam-row:hover{background:#fff;color:#0a0d12}',
    '.vs-fam-row.focus .vs-fam-rowdesc,.vs-fam-row:hover .vs-fam-rowdesc{color:#414957}',
    '.vs-fam-rowmain{flex:1;min-width:0}',
    '.vs-fam-rowlabel{font-size:19px;font-weight:650}',
    '.vs-fam-rowdesc{font-size:14px;color:var(--muted);margin-top:2px}',
    '.vs-fam-rowval{font-size:14px;color:var(--text2);white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis}',
    '.vs-fam-toggle{width:58px;height:32px;border-radius:16px;background:rgba(255,255,255,.16);position:relative;flex:none;box-sizing:border-box}',
    '.vs-fam-toggle.on{background:#38e8ff}',
    '.vs-fam-toggle:after{content:"";position:absolute;top:4px;left:4px;width:24px;height:24px;border-radius:50%;background:#fff;transition:left .15s}',
    '.vs-fam-toggle.on:after{left:30px}',
    '.vs-fam-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}',
    '.vs-fam-kidsbtn{background:linear-gradient(135deg,#f5b83d,#ff8a5c)!important;color:#15100a!important}',
    '.vs-fam-pinbox{height:64px;line-height:64px;text-align:center;font-size:34px;letter-spacing:.35em;border-radius:16px;background:var(--fill);border:1px solid var(--hair);margin:8px 0 14px;color:#38e8ff}',
    '.vs-fam-pad{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:4px 0 16px}',
    '.vs-fam-padkey{width:76px;height:50px;line-height:50px;text-align:center;border-radius:14px;background:var(--fill);border:1px solid var(--hair);font-size:22px;font-weight:700;cursor:pointer}',
    '.vs-fam-padkey.wide{width:110px;font-size:16px}',
    '.vs-fam-padkey.focus,.vs-fam-padkey:hover{background:#fff;color:#0a0d12}',
    '.vs-fam-mpicklist{max-height:480px;overflow-y:auto;margin:6px 0 12px;padding-right:4px}',
    '.vs-fam-mpickrow{display:flex;align-items:center;gap:12px;min-height:48px;padding:6px 12px;border-radius:12px;cursor:pointer;font-size:19px}',
    '.vs-fam-mpickrow.focus,.vs-fam-mpickrow:hover{background:#fff;color:#0a0d12}',
    '.vs-fam-mpickrow.on .vs-fam-tick{color:#38e8ff}',
    '.vs-fam-mpickrow.focus .vs-fam-tick{color:#0a7f99}',
    '.vs-fam-tick{width:26px;font-size:22px;font-weight:700;flex:none;text-align:center}',
    '.vs-fam-mpickname{flex:1;min-width:0}',
    '.vs-fam-mpickhint{font-size:13px;color:var(--muted)}',
    '.vs-fam-banner{border-radius:18px;padding:14px 18px;margin-bottom:18px;font-size:16px;font-weight:600;background:rgba(245,184,61,.16);border:1px solid rgba(245,184,61,.5);color:#ffe2a3}',
    '.vs-lang-card{display:flex;align-items:center;gap:18px;width:100%;min-height:78px;padding:12px 22px;margin-bottom:12px;border-radius:20px;background:var(--surface2);border:1px solid var(--hair);cursor:pointer;box-sizing:border-box}',
    '.vs-lang-card.focus,.vs-lang-card:hover{background:#fff;color:#0a0d12}',
    '.vs-lang-card.on{border:2px solid #38e8ff;background:rgba(56,232,255,.12)}',
    '.vs-lang-native{font-size:28px;font-weight:700;flex:1}',
    '.vs-lang-en{font-size:16px;color:var(--muted)}',
    '.vs-lang-card.focus .vs-lang-en{color:#414957}',
    '.vs-lang-tick{font-size:24px;font-weight:800;color:#38e8ff}',
    'html.vs-kids-mode .vs-fam-card:not(.on):not([data-famact="add"]){opacity:.85}',
  ].join('\n')
  document.head.appendChild(st)
}
function famRenderScreen() {
  if (!famScreenRoot) return
  var p = famActiveProfile(); if (!p) return
  var content = famScreenRoot.querySelector('.vs-fam-content')
  if (!content) return
  var kids = famIsKids()
  var profilesHtml = ''
  famStore.profiles.forEach(function (pr) {
    var active = pr.id === famStore.activeId
    var counts = []
    if (pr.library) {
      var favCount = (pr.library.folders || []).length
      if (favCount) counts.push(favCount + ' ' + famTr(favCount === 1 ? 'folder' : 'folders'))
    }
    profilesHtml += '<div class="vs-fam-card' + (active ? ' on' : '') + '" data-f role="button" data-famact="switch" data-famkey="p_' + scEsc(pr.id) + '" data-famid="' + scEsc(pr.id) + '">' +
      (active ? '<div class="vs-fam-badge">' + scEsc(famTr('Active')) + '</div>' : '') +
      '<div class="vs-fam-avatar">' + scEsc(pr.avatar || '🙂') + '</div>' +
      '<div class="vs-fam-name">' + scEsc(pr.name) + '</div>' +
      '<div class="vs-fam-sub">' + scEsc(famKindLabel(pr.kind)) + (active && pr.kind === 'kids' ? ' · ' + scEsc(famTr('Kids Mode active')) : '') + '</div></div>'
  })
  profilesHtml += '<div class="vs-fam-card" data-f role="button" data-famact="add" data-famkey="add">' +
    '<div class="vs-fam-avatar">＋</div><div class="vs-fam-name">' + scEsc(famTr('Add profile')) + '</div>' +
    '<div class="vs-fam-sub">' + scEsc(famTr('Personal, Family or Kids')) + '</div></div>'
  var catCount = 0, srcCount = 0
  catCount = famStore.lockedCategories.length
  srcCount = famStore.lockedSources.length
  var srcNames = {}
  try { scSourceList().forEach(function (s) { srcNames[s.id] = s.name }) } catch (e) { /* ignore */ }
  var lockCatsLabel = catCount ? famStore.lockedCategories.slice(0, 4).join(', ') + (catCount > 4 ? ' +' + (catCount - 4) : '') : famTr('None')
  var lockSrcLabel = srcCount ? famStore.lockedSources.map(function (id) { return srcNames[id] || id }).slice(0, 4).join(', ') + (srcCount > 4 ? ' +' + (srcCount - 4) : '') : famTr('None')
  var html =
    (kids ? '<div class="vs-fam-banner">' + scEsc(famTr('Kids Mode active')) + ' — ' + scEsc(famTr('adult, locked categories and locked sources are hidden.')) + '</div>' : '') +
    '<div class="vs-fam-profiles">' + profilesHtml + '</div>' +
    '<div class="vs-fam-actions">' +
      '<div class="vs-lib-btn" data-f role="button" data-famact="rename" data-famkey="rename">' + scEsc(famTr('Rename')) + '</div>' +
      (famStore.profiles.length > 1 ? '<div class="vs-lib-btn danger" data-f role="button" data-famact="delete" data-famkey="delete">' + scEsc(famTr('Delete profile')) + '</div>' : '') +
      '<div class="vs-lib-btn primary vs-fam-kidsbtn" data-f role="button" data-famact="kids" data-famkey="kids">' + scEsc(kids ? famTr('Switch profile') : famTr('Use Kids Mode now')) + '</div>' +
    '</div>' +
    '<div class="vs-fam-sec"><h2>' + scEsc(famTr('Parental lock')) + '</h2>' +
      '<div class="vs-fam-desc">' + scEsc(famTr('For children: adult categories, locked categories and locked sources are hidden; leaving Kids Mode asks for the parent PIN.')) + '</div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="toggle-parental" data-famkey="parental"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Enable Parental Lock')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famHasPin() ? famTr('PIN set') : famTr('Set a 4-digit parent PIN first')) + '</div></div><div class="vs-fam-toggle' + (famStore.parentalEnabled ? ' on' : '') + '" data-famkey="parental-t"></div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="pin" data-famkey="pin"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famHasPin() ? famTr('Change PIN') : famTr('Set PIN')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('4-digit PIN')) + '</div></div><div class="vs-fam-rowval">' + scEsc(famHasPin() ? famTr('PIN set') : '') + '</div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="toggle-adult" data-famkey="adult"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Block adult content')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('Extra TV / Movies / Hot categories are treated as adult')) + '</div></div><div class="vs-fam-toggle' + (famStore.lockAdult !== false ? ' on' : '') + '"></div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="cats" data-famkey="cats"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Locked categories')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('Hide chosen channel / VOD categories in Kids Mode')) + '</div></div><div class="vs-fam-rowval">' + scEsc(lockCatsLabel) + '</div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="sources" data-famkey="sources"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Locked sources')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('Hide channels from chosen StreamBox / Free TV sources in Kids Mode')) + '</div></div><div class="vs-fam-rowval">' + scEsc(lockSrcLabel) + '</div></div>' +
    '</div>'
  content.innerHTML = html
  try { famI18nApply(content) } catch (e) { /* ignore */ }
  try { var api = window.__vistaarSourceApi; if (api && api.scope) api.scope(content) } catch (e) { /* ignore */ }
  var want = famFocusKey
  famFocusKey = ''
  setTimeout(function () {
    try {
      var f = null
      if (want) f = content.querySelector('[data-famkey="' + want.replace(/"/g, '\\"') + '"]')
      if (!f) f = content.querySelector('.vs-fam-card.on') || content.querySelector('[data-f]')
      if (f && window.__v && window.__v.focus) window.__v.focus(f)
    } catch (e) { /* ignore */ }
  }, 30)
}
function famActivate(el, target) {
  var ev = { preventDefault: function () {}, stopPropagation: function () {} }
  try { el.dispatchEvent(new CustomEvent('fam-activate', { bubbles: false, detail: target })) } catch (e) { /* ignore */ }
  var act = target.getAttribute('data-famact')
  var id = target.getAttribute('data-famid') || ''
  famFocusKey = target.getAttribute('data-famkey') || ''
  if (act === 'switch') { famSwitchProfile(id); return }
  if (act === 'add') {
    famPromptText('New profile name', 'Personal, Family or Kids profile — separate favourites, folders and history.', '', 24, function (name) {
      slOpenModal(function (dlg) {
        var opts = [['personal', 'Personal', 'One viewer · own favourites and history'], ['family', 'Family', 'Shared living-room profile · own favourites and history'], ['kids', 'Kids', 'Restricted profile · adult/locked categories & sources hidden']]
        dlg.innerHTML = '<h3>' + scEsc(famTr('Profile kind')) + '</h3><div class="vs-lib-dlgsub">' + scEsc(name) + '</div>' +
          opts.map(function (o) { return '<div class="vs-fam-mpickrow" data-f role="button" data-famkind="' + o[0] + '"><span class="vs-fam-tick">›</span><span class="vs-fam-mpickname">' + scEsc(famTr(o[1])) + '</span><span class="vs-fam-mpickhint">' + scEsc(famTr(o[2])) + '</span></div>' }).join('') +
          '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famKindCancel">' + scEsc(famTr('Cancel')) + '</div></div>'
        $$('[data-famkind]', dlg).forEach(function (row) {
          row.addEventListener('click', function (ev2) {
            ev2.preventDefault(); ev2.stopPropagation()
            var kind = row.getAttribute('data-famkind')
            slCloseModal(false)
            famCreateProfile(name, kind, kind !== 'kids')
            toast(famTr('Profile created') + ': ' + name)
            famRenderScreen()
          })
        })
        dlg.querySelector('#famKindCancel').addEventListener('click', function () { slCloseModal() })
        try { famI18nApply(dlg) } catch (e2) { /* ignore */ }
        famModalFocus(dlg, '[data-famkind]')
      })
    })
    return
  }
  if (act === 'rename') {
    var cur = famActiveProfile(); if (!cur) return
    famPromptText('Profile name', '', cur.name, 24, function (name) { cur.name = name; famSaveStore(); famRenderScreen(); toast(famTr('Saved')) })
    return
  }
  if (act === 'delete') {
    var ap = famActiveProfile(); if (!ap) return
    famConfirm('Delete this profile?', ap.name, 'Delete profile', function () {
      if (famDeleteProfile(ap.id)) { toast(famTr('Profile deleted')); famRenderScreen() }
    })
    return
  }
  if (act === 'kids') {
    if (famIsKids()) {
      // focus the next non-kids profile
      var nonKids = famStore.profiles.filter(function (x) { return x.kind !== 'kids' })
      if (nonKids.length) { famRequirePin('Select profile', '', function () { famRenderScreen() }); }
      famFocusKey = 'p_' + (nonKids[0] ? nonKids[0].id : '')
      famRenderScreen()
      return
    }
    var kidsP = null
    for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].kind === 'kids') kidsP = famStore.profiles[i]
    if (!kidsP) kidsP = famCreateProfile('Kids', 'kids', false)
    famDoSwitch(kidsP.id)
    return
  }
  if (act === 'toggle-parental') {
    if (!famHasPin()) { famSetupPinFlow(function () { famStore.parentalEnabled = true; famSaveStore(); famRenderScreen(); famApplyDom() }); return }
    famStore.parentalEnabled = !famStore.parentalEnabled; famSaveStore(); famRenderScreen()
    return
  }
  if (act === 'pin') { famSetupPinFlow(function () { famRenderScreen() }); return }
  if (act === 'toggle-adult') { famStore.lockAdult = famStore.lockAdult === false; famSaveStore(); famRenderScreen(); famApplyDom(); return }
  if (act === 'cats') {
    var counts = {}
    try { scBuildMetas().metas.forEach(function (m) { counts[m.category] = (counts[m.category] || 0) + 1 }) } catch (e) { /* ignore */ }
    var cats = Object.keys(counts).sort(function (a, b) { return a.localeCompare(b) })
    var opts = cats.map(function (c) { return { value: c, label: c, hint: counts[c] + ' ' + famTr('channels') } })
    famMultiPick('Locked categories', 'Channels and VOD in these categories are hidden in Kids Mode.', opts, famStore.lockedCategories, function (picked) {
      famStore.lockedCategories = picked; famSaveStore(); famRenderScreen(); famApplyDom()
    })
    return
  }
  if (act === 'sources') {
    var slist = []
    try { slist = scSourceList() } catch (e) { slist = [] }
    var opts2 = slist.map(function (s) { return { value: s.id, label: s.name, hint: s.id } })
    famMultiPick('Locked sources', 'Channels and VOD from these sources are hidden in Kids Mode.', opts2, famStore.lockedSources, function (picked) {
      famStore.lockedSources = picked; famSaveStore(); famRenderScreen(); famApplyDom()
    })
    return
  }
}
function famBindScreen(root) {
  root.addEventListener('click', function (ev) {
    var t = ev.target
    while (t && t !== root) {
      if (t.getAttribute && t.getAttribute('data-famact')) { ev.preventDefault(); ev.stopPropagation(); famActivate(t, t); return }
      t = t.parentNode
    }
  })
  root.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' || ev.key === ' ') {
      var f = document.querySelector('.screen.vs-family-screen .focus')
      if (f && f.getAttribute('data-famact')) { ev.preventDefault(); famActivate(f, f) }
    }
  })
}
function famOpenSettings() {
  var go = function () { try { window.__v.App.go('vsfamily') } catch (e) { /* ignore */ } }
  if (famHasPin()) famRequirePin('Parent PIN required', '', function () { famUnlocked = true; go() })
  else { famUnlocked = true; go() }
}
function familyScreen() {
  famEnsureStyle()
  slCloseModal(false)
  famScreenRoot = document.createElement('div')
  famScreenRoot.className = 'screen vs-family-screen'
  famScreenRoot.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="famBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(famTr('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(famTr('Profiles & Parental Lock')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-fam-scroll"><div class="vs-fam-content"></div></div>'
  famBindScreen(famScreenRoot)
  famScreenRoot.querySelector('#famBack').addEventListener('click', function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } })
  return {
    el: famScreenRoot,
    mount: function () {
      famRenderScreen()
      try { famI18nApply(famScreenRoot) } catch (e) { /* ignore */ }
    },
    unmount: function () { slCloseModal(false); famScreenRoot = null },
    onBack: function () {
      if (slModal) { slCloseModal(); return true }
      try { window.__v.App.go('settings') } catch (e) { /* ignore */ }
      return true
    },
    onKey: function () { return false },
  }
}

/* ---------- language screen ---------- */
function languageScreen() {
  famEnsureStyle()
  slCloseModal(false)
  var root = document.createElement('div')
  root.className = 'screen vs-language-screen'
  root.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="langBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(famTr('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(famTr('UI Language')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-lang-scroll">' +
      '<div class="vs-fam-desc" style="font-size:17px;color:var(--text2);margin:2px 0 18px">' + scEsc(famTr('Choose the language for menus, dialogs and new feature screens.')) + '</div>' +
      FAM_LANGS.map(function (l) {
        var on = l.id === famI18nLang
        return '<div class="vs-lang-card' + (on ? ' on' : '') + '" data-f role="button" data-lang="' + l.id + '">' +
          '<div class="vs-lang-native">' + scEsc(l.native) + '</div><div class="vs-lang-en">' + scEsc(l.label) + '</div>' +
          '<div class="vs-lang-tick">' + (on ? '✓' : '') + '</div></div>'
      }).join('') +
      '<div style="margin-top:18px;font-size:15px;color:var(--muted);line-height:1.5">' + scEsc(famTr('Menus and controls are translated immediately. Channel names, programme titles and feeds stay in their original language.')) + '</div>' +
    '</div>'
  $$('[data-lang]', root).forEach(function (card) {
    card.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      var id = card.getAttribute('data-lang')
      famI18nSetLang(id)
      try { if (window.__v && window.__v.App) window.__v.App.go('vslanguage') } catch (e) { /* ignore */ }
    })
  })
  // TV-style Enter on the focused language card.
  root.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return
    var f = root.querySelector('.focus[data-lang]')
    if (f) f.click()
  })
  root.querySelector('#langBack').addEventListener('click', function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } })
  return {
    el: root,
    mount: function () {
      setTimeout(function () { try { var f = root.querySelector('.vs-lang-card.on') || root.querySelector('.vs-lang-card'); if (f && window.__v && window.__v.focus) window.__v.focus(f) } catch (e) { /* ignore */ } }, 40)
    },
    unmount: function () {},
    onBack: function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return true },
    onKey: function () { return false },
  }
}

/* ---------- Settings rows ---------- */
function famEnsureSettingsRows() {
  famEnsureStyle()
  var main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-appearance-screen')) return
  var title = String((main.querySelector('h1') || {}).textContent || '').trim()
  if (title !== 'Library') return
  var rowsHost = main.lastElementChild
  if (!rowsHost) return
  var anchor = rowsHost.querySelector('[data-vs-playback-row]') || rowsHost.querySelector('[data-vs-health-row]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  var row = rowsHost.querySelector('[data-vs-family-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-family-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus', 'on')
    ;['data-vs-playback-row', 'data-vs-health-row', 'data-vs-epg-row', 'data-vs-remote-row', 'data-vistaar-sources', 'data-vs-tvpro-row'].forEach(function (a) { row.removeAttribute(a) })
    var label = row.querySelector('.lb'); var desc = row.querySelector('.ds'); var value = ensureRowValue(row, false)
    if (label) label.textContent = 'Profiles & Parental Lock'
    if (desc) desc.textContent = 'Who is watching? Kids Mode, PIN lock, locked categories and sources'
    value.textContent = famSummary()
    row.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); famOpenSettings() })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    var v = ensureRowValue(row, false)
    var next = famSummary()
    if (v.textContent !== next) v.textContent = next
  }
  var lrow = rowsHost.querySelector('[data-vs-language-row]')
  if (!lrow) {
    lrow = anchor.cloneNode(true)
    lrow.setAttribute('data-vs-language-row', '1')
    lrow.setAttribute('data-f', '')
    lrow.classList.remove('focus', 'on')
    ;['data-vs-playback-row', 'data-vs-health-row', 'data-vs-epg-row', 'data-vs-remote-row', 'data-vistaar-sources', 'data-vs-family-row', 'data-vs-tvpro-row'].forEach(function (a) { lrow.removeAttribute(a) })
    var ll = lrow.querySelector('.lb'); var ld = lrow.querySelector('.ds'); var lv = ensureRowValue(lrow, false)
    if (ll) ll.textContent = 'UI Language'
    if (ld) ld.textContent = 'Choose the language for menus, dialogs and new feature screens.'
    lv.textContent = famLangName(famI18nLang)
    lrow.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); try { window.__v.App.go('vslanguage') } catch (e) { /* ignore */ } })
    row.parentNode.insertBefore(lrow, row.nextSibling)
  } else {
    var lv2 = ensureRowValue(lrow, false)
    var ln = famLangName(famI18nLang)
    if (lv2.textContent !== ln) lv2.textContent = ln
  }
  try { famI18nApply(row) } catch (e) { /* ignore */ }
  try { famI18nApply(lrow) } catch (e) { /* ignore */ }
}
function famRefreshSettingsRows() {
  try { famEnsureSettingsRows() } catch (e) { /* ignore */ }
}

/* ---------- playback guard + DOM apply ---------- */
function famInstallGuard() {
  var app = window.__v && window.__v.App
  if (!app || app.__vsFamilyGuard) return
  var orig = app.go
  app.go = function (name, params) {
    if (name === 'player' && params && params.id) {
      var id = String(params.id)
      var blocked = false
      try {
        if (famIsKids()) {
          var metas = scBuildMetas().metas
          for (var i = 0; i < metas.length; i++) if (metas[i].id === id && metas[i].blocked) { blocked = true; break }
        }
      } catch (e) { /* ignore */ }
      if (blocked && !famAllowOnce[id]) {
        famRequirePin('Blocked by Parental Lock', 'PIN required to watch this channel', function () {
          famAllowOnce[id] = Date.now()
          try { orig.call(app, name, params) } catch (e) { /* ignore */ }
        })
        return
      }
    }
    return orig.apply(this, arguments)
  }
  app.__vsFamilyGuard = true
}
var famSourceApiWrapped = false
function famTick() {
  try { famApplyDom() } catch (e) { /* ignore */ }
  try {
    var api = window.__vistaarSourceApi
    if (api && typeof api.open === 'function' && !api.__vsFamilyWrapped) {
      var origOpen = api.open
      api.open = function (after) {
        if (famIsKids()) {
          famRequirePin('Parent PIN required', '', function () { origOpen.call(api, after) })
          return
        }
        return origOpen.call(api, after)
      }
      api.__vsFamilyWrapped = true
    }
  } catch (e) { /* ignore */ }
}

/* ---------- init + registration ---------- */
famInitStore()
famInstallI18nObserver()
try { document.documentElement.setAttribute('lang', famI18nLang === 'en' ? 'en' : famI18nLang) } catch (e) { /* ignore */ }
try {
  whenApp(function () {
    var app = window.__v && window.__v.App
    if (!app) return
    if (!app.__vsFamilyRegistered) {
      app.register('vsfamily', familyScreen)
      app.register('vslanguage', languageScreen)
      app.__vsFamilyRegistered = true
    }
    famInstallGuard()
  })
} catch (e) { /* ignore */ }
setInterval(function () { try { famTick() } catch (e) { /* ignore */ } }, 1300)
setTimeout(famTick, 500)

window.__luciferI18n = {
  lang: function () { return famI18nLang },
  langs: FAM_LANGS.slice(),
  t: famTr,
  setLang: famI18nSetLang,
  apply: famI18nApply,
  onChange: function (cb) {
    if (typeof cb !== 'function') return function () {}
    var handler = function (ev) { try { cb((ev && ev.detail && ev.detail.lang) || famI18nLang) } catch (e) { /* ignore */ } }
    document.addEventListener('lucifer-lang-change', handler)
    return function () { document.removeEventListener('lucifer-lang-change', handler) }
  },
}

window.__luciferFamily = {
  store: function () { return JSON.parse(JSON.stringify(famStore)) },
  active: function () { var p = famActiveProfile(); return p ? { id: p.id, name: p.name, kind: p.kind, avatar: p.avatar } : null },
  isKids: famIsKids,
  hasPin: famHasPin,
  verifyPin: famVerifyPin,
  setPin: function (pin) { famSetPin(String(pin)); return true },
  clearPin: function () { famStore.pinHash = ''; famStore.pinSalt = ''; famStore.parentalEnabled = false; famSaveStore(); return true },
  isBlockedParts: famIsBlockedParts,
  blockedMetaIds: famBlockedMetaIds,
  switchProfile: famSwitchProfile,
  createProfile: function (name, kind, copy) { var p = famCreateProfile(name, kind, !!copy); famRenderScreen(); return p.id },
  deleteProfile: function (id) { var ok = famDeleteProfile(id); famRenderScreen(); return ok },
  setParental: function (next) { famStore.parentalEnabled = !!next; famSaveStore(); famRenderScreen() },
  setLockAdult: function (next) { famStore.lockAdult = !!next; famSaveStore(); famRenderScreen(); famApplyDom() },
  setLockedCategories: function (arr) { famStore.lockedCategories = (arr || []).map(String); famSaveStore(); famRenderScreen(); famApplyDom() },
  setLockedSources: function (arr) { famStore.lockedSources = (arr || []).map(String); famSaveStore(); famRenderScreen(); famApplyDom() },
  openFamily: famOpenSettings,
  applyDom: famApplyDom,
  ensureSettingsRows: famEnsureSettingsRows,
  refreshSettingsRows: famRefreshSettingsRows,
  _test: {
    summary: famSummary,
    openPin: function (title, cb) { famPromptPin(title || 'Enter parent PIN', '', cb) },
    pinSetDirect: function (pin) { famSetPin(pin); return famStore.pinHash },
  },
}

  /* LUCIFER_FAMILY_END */

  /* LUCIFER_TVPRO_BEGIN */
/* ------------------------------------------------------------------ *
 *  TV / Desktop Pro controls:
 *  - Quick channel zapping (Ch+/Ch-, direct channel number, last recall)
 *  - Recents strip + floating TV mini player
 *  - Android TV voice search, Watch Next config, decoder/tunneling prefs
 *  - Windows always-on-top mini player, PiP, multi-window, shortcuts,
 *    system-tray recording
 * ------------------------------------------------------------------ */
var TVPRO_KEY = 'vistaar.desktop.tvpro.v1'
var TVPRO_RECENTS_KEY = 'vistaar.desktop.tvpro.recents.v1'
try { if (typeof FAM_COMPILED_KEYS !== 'undefined' && FAM_COMPILED_KEYS.indexOf(TVPRO_RECENTS_KEY) < 0) FAM_COMPILED_KEYS.push(TVPRO_RECENTS_KEY) } catch (e) { /* ignore */ }

var tpPrefs = {
  quickZap: true, recents: true, voice: true, watchNext: true,
  decoder: 'auto', tunneled: false, shortcuts: true, mini: true, recordTray: true,
}
try {
  var tpRaw = JSON.parse(localStorage.getItem(TVPRO_KEY) || '{}')
  if (tpRaw && typeof tpRaw === 'object') {
    if (typeof tpRaw.quickZap === 'boolean') tpPrefs.quickZap = tpRaw.quickZap
    if (typeof tpRaw.recents === 'boolean') tpPrefs.recents = tpRaw.recents
    if (typeof tpRaw.voice === 'boolean') tpPrefs.voice = tpRaw.voice
    if (typeof tpRaw.watchNext === 'boolean') tpPrefs.watchNext = tpRaw.watchNext
    if (tpRaw.decoder === 'auto' || tpRaw.decoder === 'hw' || tpRaw.decoder === 'sw') tpPrefs.decoder = tpRaw.decoder
    if (typeof tpRaw.tunneled === 'boolean') tpPrefs.tunneled = tpRaw.tunneled
    if (typeof tpRaw.shortcuts === 'boolean') tpPrefs.shortcuts = tpRaw.shortcuts
    if (typeof tpRaw.mini === 'boolean') tpPrefs.mini = tpRaw.mini
    if (typeof tpRaw.recordTray === 'boolean') tpPrefs.recordTray = tpRaw.recordTray
  }
} catch (e) { /* ignore */ }
function tpSavePrefs() { try { localStorage.setItem(TVPRO_KEY, JSON.stringify(tpPrefs)) } catch (e) { /* ignore */ } }
function tpIsAndroidTV() { return !!(window.AndroidTV && typeof window.AndroidTV === 'object') }
function tpIsDesktop() { return !!(window.vistaarDesktop && window.vistaarDesktop.isDesktop) }
function tpIsTVWeb() { return typeof isTV !== 'undefined' && isTV }
var tpvT = function (s) { try { return famTr(s) } catch (e) { return s } }

/* ---------------- recents ---------------- */
function tpReadRecents() {
  try {
    var a = JSON.parse(localStorage.getItem(TVPRO_RECENTS_KEY) || '[]')
    return Array.isArray(a) ? a.map(String).slice(0, 16) : []
  } catch (e) { return [] }
}
var tpRecents = tpReadRecents()
function tpSaveRecents() { try { localStorage.setItem(TVPRO_RECENTS_KEY, JSON.stringify(tpRecents.slice(0, 16))) } catch (e) { /* ignore */ } tpWatchNextDirty = true; tpRecentsDirty = true }
function tpAddRecent(id) {
  id = String(id || '')
  if (!id) return
  var next = [id]
  for (var i = 0; i < tpRecents.length; i++) if (tpRecents[i] !== id && next.length < 14) next.push(tpRecents[i])
  tpRecents = next
  tpSaveRecents()
}
var tpMetaMapArr = null
var tpMetaMapOut = null
function tpMetaMap() {
  try {
    var d = scBuildMetas()
    var arr = d.metas
    if (arr === tpMetaMapArr && tpMetaMapOut) return tpMetaMapOut
    var out = {}
    for (var i = 0; i < arr.length; i++) out[arr[i].id] = arr[i]
    tpMetaMapArr = arr; tpMetaMapOut = out
    return out
  } catch (e) { return {} }
}
function tpCurrentMeta() {
  try {
    var app = window.__v && window.__v.App
    if (!app) return null
    var id = app.name === 'player' && app.params ? app.params.id : tpCurrentId
    return id ? (tpMetaMap()[String(id)] || null) : null
  } catch (e) { return null }
}
var tpRecentsDirty = true

/* ---------------- channel list / tuning ---------------- */
var tpCurrentId = ''
var tpLastId = ''
var tpNumBuffer = ''
var tpNumTimer = 0
var tpOsdTimer = 0
var tpOsdEl = null
var tpTrackSig = ''

function tpLiveMetas() {
  var d
  try { d = scBuildMetas() } catch (e) { return [] }
  var byId = {}
  d.metas.forEach(function (m) { byId[m.id] = m })
  var ids = d.metas.filter(function (m) { return !m.vod && !m.hidden && !m.blocked }).map(function (m) { return m.id })
  try { ids = slSortIds(ids) } catch (e) { /* ignore */ }
  var out = []
  ids.forEach(function (id) { if (byId[id]) out.push(byId[id]) })
  return out
}
function tpFindMeta(id) {
  if (!id) return null
  try { return scBuildMetas().metas.find(function (m) { return m.id === String(id) }) || null } catch (e) { return null }
}
function tpPlayMeta(meta, opts) {
  if (!meta || meta.blocked || meta.hidden || !window.__v || !window.__v.App) return false
  var app = window.__v.App
  var list = tpLiveMetas()
  var chs = list.map(function (m) { return m.ch })
  if (chs.indexOf(meta.ch) < 0) chs.unshift(meta.ch)
  tpDestroyMini()
  try {
    app.go('player', { id: meta.id, chs: chs, list: 'jio', from: (opts && opts.from) || { name: app.name === 'player' ? 'home' : app.name, params: {} } })
  } catch (e) { return false }
  return true
}
function tpTune(meta, reason) {
  if (!meta) return false
  var prev = tpCurrentId
  try {
    var app = window.__v && window.__v.App
    if (app && app.name === 'player' && app.params && app.params.id) prev = String(app.params.id)
  } catch (e) { /* ignore */ }
  if (prev && prev !== meta.id) tpLastId = prev
  tpAddRecent(meta.id)
  tpCurrentId = meta.id
  var ok = tpPlayMeta(meta)
  if (ok) tpShowOsd(meta, reason || 'zap')
  else tpShowOsdText(tpvT('Blocked by Parental Lock'), meta.name, '')
  return ok
}
function tpZapStep(dir) {
  var list = tpLiveMetas()
  if (!list.length) { tpShowOsdText('—', tpvT('No channels available'), ''); return }
  var cur = tpCurrentId
  try {
    var app = window.__v && window.__v.App
    if (app && app.name === 'player' && app.params && app.params.id) cur = String(app.params.id)
  } catch (e) { /* ignore */ }
  var idx = -1
  for (var i = 0; i < list.length; i++) if (list[i].id === cur) { idx = i; break }
  var next = idx < 0 ? (dir < 0 ? list.length - 1 : 0) : (idx + dir + list.length) % list.length
  tpTune(list[next], dir < 0 ? 'prev' : 'next')
}
function tpRecallLast() {
  if (!tpLastId) { toast(tpvT('No previous channel')); return }
  var meta = tpFindMeta(tpLastId)
  if (!meta || meta.hidden || meta.blocked) { tpLastId = ''; toast(tpvT('No previous channel')); return }
  var from = tpCurrentId
  tpLastId = ''
  if (tpTune(meta, 'last') && from) tpLastId = from
}
function tpCommitNumber() {
  clearTimeout(tpNumTimer); tpNumTimer = 0
  var raw = tpNumBuffer; tpNumBuffer = ''
  if (!raw) return
  var n = Number(raw)
  var list = tpLiveMetas()
  if (!n || n < 1 || n > list.length) {
    tpShowOsdText(raw, tpvT('No channel at this number'), list.length + ' ' + tpvT('channels'))
    tpOsdTimer = setTimeout(tpHideOsd, 1800)
    return
  }
  tpTune(list[n - 1], 'number')
}
function tpDigit(d) {
  if (tpNumBuffer.length >= 4) tpNumBuffer = ''
  tpNumBuffer += String(d)
  clearTimeout(tpNumTimer)
  var preview = ''
  var n = Number(tpNumBuffer)
  var list = tpLiveMetas()
  if (n >= 1 && n <= list.length) preview = list[n - 1].name
  tpShowOsdText(tpNumBuffer, preview || tpvT('Channel number'), preview ? tpvT('OK to tune') : (list.length ? tpvT('No channel at this number') : ''))
  tpNumTimer = setTimeout(tpCommitNumber, 1500)
}

/* ---------------- zapping OSD ---------------- */
function tpEnsureOsd() {
  if (tpOsdEl && document.body && document.body.contains(tpOsdEl)) return tpOsdEl
  tpOsdEl = document.createElement('div')
  tpOsdEl.className = 'vs-zap-osd'
  tpOsdEl.style.display = 'none'
  document.body.appendChild(tpOsdEl)
  return tpOsdEl
}
function tpShowOsd(meta, reason) {
  var list = tpLiveMetas()
  var num = ''
  for (var i = 0; i < list.length; i++) if (list[i].id === meta.id) { num = String(i + 1); break }
  var hint = list.length ? (tpLastId && tpLastId !== meta.id ? tpvT('Last channel') + ': ' + ((tpFindMeta(tpLastId) || {}).name || '') : '') : ''
  tpShowOsdText(num || 'LIVE', meta.name, (meta.category || '') + (meta.quality ? '  ·  ' + meta.quality : '') + (reason === 'last' ? '  ·  ' + tpvT('Last channel') : ''), hint)
  clearTimeout(tpOsdTimer)
  tpOsdTimer = setTimeout(tpHideOsd, 2800)
}
function tpShowOsdText(big, title, sub, hint) {
  var el = tpEnsureOsd()
  el.innerHTML =
    '<div class="vs-zap-num">' + scEsc(big) + '</div>' +
    '<div class="vs-zap-main"><div class="vs-zap-title">' + scEsc(title || '') + '</div>' +
      '<div class="vs-zap-sub">' + scEsc(sub || '') + '</div>' +
      (hint ? '<div class="vs-zap-hint">' + scEsc(hint) + '</div>' : '') +
    '</div><div class="vs-zap-tag">CH</div>'
  el.style.display = 'flex'
  el.style.opacity = '1'
  clearTimeout(tpOsdTimer)
}
function tpHideOsd() {
  if (tpOsdEl) tpOsdEl.style.display = 'none'
}

/* ---------------- TV mini player (floating native video) ---------------- */
var tpMini = null
function tpMiniState() { return tpMini ? { id: tpMini.id, name: tpMini.meta ? tpMini.meta.name : '' } : null }
function tpDestroyMini() {
  if (!tpMini) return
  try { if (tpMini.video) { tpMini.video.pause(); tpMini.video.removeAttribute('src'); try { tpMini.video.load() } catch (e) { /* ignore */ } } } catch (e) { /* ignore */ }
  try { if (tpMini.wrap && tpMini.wrap.parentNode) tpMini.wrap.parentNode.removeChild(tpMini.wrap) } catch (e) { /* ignore */ }
  tpMini = null
  tpRecentsDirty = true
}
function tpFindMiniUrl(meta) {
  return new Promise(function (resolve) {
    var ch = meta && meta.ch ? meta.ch : {}
    var url = String(ch.url || '')
    if (url && !/\.mpd(\?|$)/i.test(url) && !/\.mpd/i.test(url.split('?')[0])) { resolve(url); return }
    try {
      if (window.__v && typeof window.__v.resolve === 'function') {
        Promise.resolve(window.__v.resolve(ch)).then(function (res) {
          var p = res && res.play
          var u = String((p && p.url) || '')
          if (u && !/\.mpd(\?|$)/i.test(u) && !/\.mpd/i.test(u.split('?')[0])) resolve(u)
          else resolve('')
        }).catch(function () { resolve('') })
        return
      }
    } catch (e) { /* ignore */ }
    resolve('')
  })
}
function tpStartMiniPlayer(meta, url) {
  tpDestroyMini()
  var wrap = document.createElement('div')
  wrap.className = 'vs-mini'
  wrap.innerHTML =
    '<video playsinline autoplay preload="auto"></video>' +
    '<div class="vs-mini-bar"><div class="vs-mini-dot"></div><div class="vs-mini-title">' + scEsc(meta.name || '') + '</div>' +
      '<div class="vs-mini-btn" id="vsMiniRestore">' + scEsc(tpvT('Restore')) + '</div>' +
      '<div class="vs-mini-btn" id="vsMiniClose">✕</div></div>'
  document.body.appendChild(wrap)
  var video = wrap.querySelector('video')
  tpMini = { id: meta.id, meta: meta, wrap: wrap, video: video, url: url }
  video.addEventListener('error', function () {
    if (tpMini && tpMini.video === video) { toast(tpvT('Mini player is not available for this stream')); tpDestroyMini() }
  })
  try {
    video.src = url
    var pr = video.play()
    if (pr && typeof pr.catch === 'function') pr.catch(function () { try { video.muted = true; video.play().catch(function () { /* ignore */ }) } catch (e) { /* ignore */ } })
  } catch (e) { /* ignore */ }
  video.addEventListener('click', function () { try { if (video.paused) video.play(); else video.pause() } catch (e) { /* ignore */ } })
  wrap.querySelector('#vsMiniRestore').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpRestoreMiniPlayer() })
  wrap.querySelector('#vsMiniClose').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpDestroyMini(); tpRecentsDirty = true })
  tpRecentsDirty = true
}
function tpRestoreMiniPlayer() {
  var mini = tpMini
  if (!mini) return
  var meta = mini.meta
  tpDestroyMini()
  if (meta) tpTune(meta, 'restore')
}
function tpMinimizePlayer() {
  if (tpIsDesktop()) { tpEnterDesktopMini(); return }
  var meta = tpCurrentMeta()
  if (!meta) { toast(tpvT('Mini player is not available for this stream')); return }
  var chs = tpLiveMetas().map(function (m) { return m.ch })
  var from = null
  try { from = window.__v.App.params && window.__v.App.params.from } catch (e) { from = null }
  if (!from || !from.name) from = { name: 'home', params: {} }
  if (chs.indexOf(meta.ch) < 0) chs.unshift(meta.ch)
  tpFindMiniUrl(meta).then(function (url) {
    if (!url) { toast(tpvT('Mini player is not available for this stream')); return }
    try { window.__v.App.go(from.name, from.params || {}) } catch (e) { /* ignore */ }
    tpStartMiniPlayer(meta, url)
    tpRecentsDirty = true
  })
}

/* ---------------- HUD buttons in compiled player ---------------- */
var TP_ICON_MINI = 'M19 7h-8v6h8V7zm4-2H1v14h22V5zm-2 12H3V7h18v10zM7 9h4v2H7V9z'
var TP_ICON_PIP = 'M19 11h-8v6h8v-6zm4 8V5c0-1.1-.9-2-2-2H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.98h18v14.04z'
var TP_ICON_REC = 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm0-13c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5z'
var TP_ICON_MINI_ON = 'M21 3H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14zM8 15h8v-2H8v2z'
function tpEnsureHudButtons() {
  if (typeof isPlayer !== 'function' || !isPlayer()) return
  var ctl = document.querySelector('.screen.player .ctl, .screen.player .hud .ctl')
  if (!ctl) return
  if (!ctl.querySelector('[data-tp-hud="mini"]') && typeof pbMakeHudBtn === 'function') {
    var miniLabel = tpIsTVWeb() ? tpvT('Mini player') : tpvT('Mini player')
    var bMini = pbMakeHudBtn(TP_ICON_MINI, miniLabel, function () { tpMinimizePlayer() })
    bMini.setAttribute('data-tp-hud', 'mini'); bMini.setAttribute('title', miniLabel)
    ctl.appendChild(bMini)
  }
  if (tpIsDesktop() && !ctl.querySelector('[data-tp-hud="pip"]') && typeof pbMakeHudBtn === 'function') {
    var bPip = pbMakeHudBtn(TP_ICON_PIP, tpvT('Picture-in-Picture'), function () { tpTogglePiP() })
    bPip.setAttribute('data-tp-hud', 'pip'); ctl.appendChild(bPip)
  }
  if (tpIsDesktop() && !ctl.querySelector('[data-tp-hud="record"]') && typeof pbMakeHudBtn === 'function') {
    var lbl = tpRecording ? tpvT('Stop recording') : tpvT('Start recording')
    var bRec = pbMakeHudBtn(TP_ICON_REC, lbl, function () { tpToggleRecording() })
    bRec.setAttribute('data-tp-hud', 'record'); bRec.classList.toggle('vs-rec-on', !!tpRecording)
    ctl.appendChild(bRec)
  } else if (tpIsDesktop()) {
    var recBtn = ctl.querySelector('[data-tp-hud="record"]')
    if (recBtn) {
      var sp = recBtn.querySelector('.vs-pb-lbl')
      var want = tpRecording ? tpvT('Stop recording') : tpvT('Start recording')
      if (sp && sp.textContent !== want) sp.textContent = want
      recBtn.classList.toggle('vs-rec-on', !!tpRecording)
    }
  }
  if (tpIsTVWeb() && !ctl.querySelector('[data-tp-hud="recents"]') && typeof pbMakeHudBtn === 'function') {
    var bRec2 = pbMakeHudBtn('M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z', tpvT('Recent channels'), function () { tpShowRecentsDialog() })
    bRec2.setAttribute('data-tp-hud', 'recents')
    ctl.appendChild(bRec2)
  }
}

/* ---------------- desktop: mini mode / PiP / shortcuts / recording ---------------- */
var tpDesktopMini = false
var tpRecording = false
var tpRecorder = null
var tpRecordStream = null
var tpRecordChannel = ''
var tpDesktopListeners = false
function tpApplyDesktopMiniUi(active) {
  tpDesktopMini = !!active
  try { document.documentElement.classList.toggle('vs-mini-mode', tpDesktopMini) } catch (e) { /* ignore */ }
  var badge = document.getElementById('vsDesktopMiniRestore')
  if (tpDesktopMini) {
    if (!badge) {
      badge = document.createElement('div')
      badge.id = 'vsDesktopMiniRestore'
      badge.className = 'vs-desktop-mini-restore'
      badge.setAttribute('data-f', '')
      badge.setAttribute('role', 'button')
      badge.textContent = tpvT('Restore')
      badge.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpExitDesktopMini() })
      document.body.appendChild(badge)
    } else badge.textContent = tpvT('Restore')
  } else if (badge && badge.parentNode) badge.parentNode.removeChild(badge)
}
function tpEnterDesktopMini() {
  if (!tpIsDesktop()) { tpMinimizePlayer(); return }
  if (!isPlayer()) { toast(tpvT('Open a channel to use the mini player')); return }
  Promise.resolve(window.vistaarDesktop.miniPlayerEnter()).then(function (res) {
    tpApplyDesktopMiniUi(!res || res.active !== false)
  }).catch(function () { toast(tpvT('Mini player is not available')); })
}
function tpExitDesktopMini() {
  if (!tpIsDesktop()) return
  Promise.resolve(window.vistaarDesktop.miniPlayerExit()).then(function () { tpApplyDesktopMiniUi(false) }).catch(function () { tpApplyDesktopMiniUi(false) })
}
function tpTogglePiP() {
  if (!tpIsDesktop()) { toast(tpvT('Picture-in-Picture') + ': ' + tpvT('Only on Windows desktop')); return }
  var video = null
  try { video = (typeof pbPlayerVideo === 'function' && pbPlayerVideo()) || document.querySelector('.screen.player video') } catch (e) { video = null }
  if (!video) { toast(tpvT('Open a channel to use Picture-in-Picture')); return }
  try {
    if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(function () {}); return }
    if (!document.pictureInPictureEnabled || typeof video.requestPictureInPicture !== 'function') { toast(tpvT('Picture-in-Picture is not available for this stream')); return }
    video.disablePictureInPicture = false
    var p = video.requestPictureInPicture()
    if (p && typeof p.catch === 'function') p.catch(function () { toast(tpvT('Picture-in-Picture is not available for this stream')) })
  } catch (e) { toast(tpvT('Picture-in-Picture is not available for this stream')) }
}
function tpNewWindow() {
  if (!tpIsDesktop()) return
  try { Promise.resolve(window.vistaarDesktop.newWindow()).catch(function () {}) } catch (e) { /* ignore */ }
}
function tpRecordingSummary() { return tpRecording ? (tpvT('Recording') + ': ' + tpRecordChannel) : '' }
function tpStartRecording() {
  if (!tpIsDesktop()) { toast(tpvT('Recording is only available on Windows desktop')); return }
  if (tpRecording) return
  if (!isPlayer()) { toast(tpvT('Open a channel to start recording')); return }
  var video = null
  try { video = (typeof pbPlayerVideo === 'function' && pbPlayerVideo()) || document.querySelector('.screen.player video') } catch (e) { video = null }
  if (!video || typeof video.captureStream !== 'function' || typeof window.MediaRecorder !== 'function') { toast(tpvT('Recording is not supported for this stream')); return }
  var meta = tpCurrentMeta()
  var name = (meta && meta.name) || 'Channel'
  var mime = ''
  var candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  for (var i = 0; i < candidates.length; i++) {
    try { if (MediaRecorder.isTypeSupported(candidates[i])) { mime = candidates[i]; break } } catch (e) { /* ignore */ }
  }
  try {
    var stream = video.captureStream()
    if (!stream) { toast(tpvT('Recording is not supported for this stream')); return }
    var rec = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4500000 }) : new MediaRecorder(stream)
    tpRecordStream = stream; tpRecorder = rec; tpRecordChannel = name
    var started = false
    rec.ondataavailable = function (ev) {
      if (!ev.data || !ev.data.size) return
      try {
        ev.data.arrayBuffer().then(function (buf) {
          if (tpRecording && window.vistaarDesktop && typeof window.vistaarDesktop.recordChunk === 'function') window.vistaarDesktop.recordChunk(new Uint8Array(buf))
        }).catch(function () {})
      } catch (e) { /* ignore */ }
    }
    rec.onerror = function () { tpStopRecording(); toast(tpvT('Recording failed')) }
    rec.onstop = function () {
      try { if (window.vistaarDesktop && typeof window.vistaarDesktop.recordStop === 'function') Promise.resolve(window.vistaarDesktop.recordStop()).then(function (r) { if (r && r.path) toast(tpvT('Recording saved') + ': ' + String(r.path).split(/[\\/]/).pop()) }).catch(function () {}) } catch (e) { /* ignore */ }
    }
    var pr = window.vistaarDesktop.recordStart({ name: name, mime: mime || 'video/webm' })
    Promise.resolve(pr).then(function (res) {
      if (!res || !res.ok) { try { rec.stop() } catch (e) { /* ignore */ } toast(tpvT('Recording failed') + (res && res.error ? ': ' + res.error : '')); return }
      tpRecording = true; started = true
      try { rec.start(1000) } catch (e) { tpRecording = false; toast(tpvT('Recording failed')); return }
      toast(tpvT('Recording started'))
      tpRefreshHudLabels()
    }).catch(function () { try { rec.stop() } catch (e) { /* ignore */ } toast(tpvT('Recording failed')) })
  } catch (e) { toast(tpvT('Recording failed')) }
}
function tpStopRecording(silent) {
  if (!tpRecording) return
  tpRecording = false
  try { if (tpRecorder && tpRecorder.state !== 'inactive') tpRecorder.stop() } catch (e) { /* ignore */ }
  try { if (tpRecordStream && tpRecordStream.getTracks) tpRecordStream.getTracks().forEach(function (t) { try { t.stop() } catch (e) { /* ignore */ } }) } catch (e) { /* ignore */ }
  tpRecorder = null; tpRecordStream = null
  tpRefreshHudLabels()
  if (!silent) toast(tpvT('Recording stopped'))
}
function tpToggleRecording() { if (tpRecording) tpStopRecording(); else tpStartRecording() }
function tpRefreshHudLabels() {
  try {
    var recBtn = document.querySelector('.screen.player [data-tp-hud="record"]')
    if (recBtn) {
      var sp = recBtn.querySelector('.vs-pb-lbl')
      if (sp) sp.textContent = tpRecording ? tpvT('Stop recording') : tpvT('Start recording')
      recBtn.classList.toggle('vs-rec-on', !!tpRecording)
    }
  } catch (e) { /* ignore */ }
}
function tpShowShortcuts() {
  slOpenModal(function (dlg) {
    var rows = [
      ['Space', 'Play or pause'], ['← / →', 'Seek 10 seconds'], ['↑ / ↓', 'Volume'], ['M', 'Mute or unmute'],
      ['F', 'Fullscreen'], ['P', 'Picture-in-Picture'], ['T', 'Always-on-top mini player'], ['R', 'Start / stop recording'],
      ['PageUp / PageDown', 'Previous / next channel'], ['0–9', 'Type a channel number, OK to tune'], ['Backspace', 'Last channel'],
      ['?', 'Shortcut help'], ['Ctrl+Shift+N', 'Open new window'], ['Ctrl+1 … Ctrl+5', 'Home, Browse, Favourites, Search, Settings'], ['Esc', 'Back / restore from mini player'],
    ]
    var html = '<h3>' + scEsc(tpvT('Keyboard shortcuts')) + '</h3><div class="vs-lib-dlgsub">' + scEsc(tpvT('Windows desktop shortcuts — they do not fire while typing in a text field.')) + '</div><div class="vs-fam-kslist">'
    rows.forEach(function (r) { html += '<div class="vs-fam-ksrow"><span class="vs-fam-kskey">' + scEsc(r[0]) + '</span><span>' + scEsc(tpvT(r[1])) + '</span></div>' })
    html += '</div><div class="vs-lib-dlgactions"><div class="vs-lib-btn primary" data-f role="button" id="tpKsClose">' + scEsc(tpvT('Close')) + '</div></div>'
    dlg.innerHTML = html
    dlg.querySelector('#tpKsClose').addEventListener('click', function () { slCloseModal() })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '#tpKsClose')
  })
}
function tpShowRecentsDialog() {
  var list = tpRecentsMetas()
  var opener = document.querySelector('#vsRecentsAll') || (tpRecentsWrap && tpRecentsWrap.querySelector('[data-tprc]')) || document.querySelector('.hscroll .focus')
  slOpenModal(function (dlg) {
    var html = '<h3>' + scEsc(tpvT('Recent channels')) + '</h3><div class="vs-lib-dlgsub">' + scEsc(tpvT('Pick a channel to tune immediately.')) + '</div><div class="vs-fam-mpicklist">'
    if (!list.length) html += '<div class="vs-sc-empty">' + scEsc(tpvT('No recent channels yet.')) + '</div>'
    list.forEach(function (m, idx) {
      html += '<div class="vs-fam-mpickrow" data-f role="button" data-tp-rc="' + scEsc(m.id) + '"><span class="vs-fam-tick">' + (idx + 1) + '</span><span class="vs-fam-mpickname">' + scEsc(m.name) + '</span><span class="vs-fam-mpickhint">' + scEsc((m.category || '') + '  ' + (m.quality || '')) + '</span></div>'
    })
    html += '</div><div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="tpRcClose">' + scEsc(tpvT('Close')) + '</div></div>'
    dlg.innerHTML = html
    $$('[data-tp-rc]', dlg).forEach(function (row) {
      row.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        var id = row.getAttribute('data-tp-rc'); slCloseModal(false)
        var meta = tpFindMeta(id); if (meta) tpTune(meta, 'recent')
      })
    })
    dlg.querySelector('#tpRcClose').addEventListener('click', function () { slCloseModal() })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '[data-tp-rc]')
  }, opener)
}

/* ---------------- recents strip on Home ---------------- */
var tpRecentsWrap = null
var tpRecentsClosed = false
function tpHideRecentsStrip() {
  tpRecentsClosed = true
  if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
  tpRecentsWrap = null
  try {
    var hscroll = document.querySelector('.screen .hscroll') || document.querySelector('.screen')
    var target = hscroll && hscroll.querySelector('[data-f]')
    if (target && window.__v && window.__v.focus) window.__v.focus(target)
  } catch (e) { /* ignore */ }
}
function tpRecentsMetas() {
  var mm = tpMetaMap()
  var out = []
  var seen = {}
  tpRecents.forEach(function (id) {
    var m = mm[id]
    if (m && !m.vod && !m.hidden && !m.blocked && !seen[id]) { seen[id] = 1; out.push(m) }
  })
  if (tpMini && tpMini.id && !seen[tpMini.id]) { var cur = mm[tpMini.id]; if (cur) { seen[tpMini.id] = 1; out.unshift(cur) } }
  return out.slice(0, 12)
}
function tpEnsureRecentsStrip() {
  if (!tpPrefs.recents || tpRecentsClosed) {
    if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
    tpRecentsWrap = null; return
  }
  var home = isHome()
  if (!home) { tpRecentsWrap = null; return }
  var hscroll = $('.hscroll')
  if (!hscroll) return
  if (document.querySelector('.dlg-bg')) return
  if (!tpRecents.length && !(tpMini && tpMini.id)) {
    if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
    tpRecentsWrap = null; return
  }
  var list = tpRecentsMetas()
  var mini = tpMini ? tpMini.id : ''
  if (!list.length) {
    if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
    tpRecentsWrap = null; return
  }
  if (!tpRecentsWrap || !document.body.contains(tpRecentsWrap) || tpRecentsWrap.parentNode !== hscroll) {
    tpRecentsWrap = document.createElement('div')
    tpRecentsWrap.className = 'vs-recents-sec'
    hscroll.insertBefore(tpRecentsWrap, hscroll.firstChild)
    tpRecentsWrap.__sig = ''
  }
  var sig = list.map(function (m) { return m.id }).join(',') + '|' + mini + '|' + famI18nLang + '|' + JSON.stringify(tpRecents.slice(0, 4))
  if (tpRecentsWrap.__sig === sig) return
  tpRecentsWrap.__sig = sig
  tpRecentsWrap.innerHTML =
    '<div class="vs-recents-head"><span class="vs-recents-title">' + scEsc(tpvT('Recent channels')) + '</span>' +
      (mini ? '<span class="vs-recents-watch">▶ ' + scEsc(tpvT('Watching now')) + ': ' + scEsc((tpMini.meta || {}).name || '') + '</span>' : '<span class="vs-recents-sub">' + scEsc(tpvT('Press OK to tune · Ch+ / Ch− or digits anywhere on Home')) + '</span>') +
      '<span class="vs-recents-all" data-f role="button" id="vsRecentsAll">' + scEsc(tpvT('See all')) + '</span>' +
      '<span class="vs-recents-close" data-f role="button" id="vsRecentsClose" aria-label="' + scEsc(tpvT('Close')) + '" title="' + scEsc(tpvT('Close')) + '">×</span></div>' +
    '<div class="vs-recents-strip">' + list.map(function (m, idx) {
      var watching = mini && m.id === mini
      return '<div class="vs-recent-card' + (watching ? ' watching' : '') + '" data-f role="button" data-tprc="' + scEsc(m.id) + '">' +
        '<div class="vs-recent-num">' + (idx + 1) + '</div>' +
        '<div class="vs-recent-main"><div class="vs-recent-name">' + scEsc(m.name) + '</div>' +
          '<div class="vs-recent-meta">' + scEsc((m.category || '') + (m.quality ? '  ·  ' + m.quality : '') + (watching ? '  ·  ' + tpvT('Watching now') : '')) + '</div></div>' +
        (watching ? '<div class="vs-recent-play">▶</div>' : '') + '</div>'
    }).join('') + '</div>'
  var allBtn = tpRecentsWrap.querySelector('#vsRecentsAll')
  if (allBtn) allBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpShowRecentsDialog() })
  var closeBtn = tpRecentsWrap.querySelector('#vsRecentsClose')
  if (closeBtn) closeBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpHideRecentsStrip() })
  $$('[data-tprc]', tpRecentsWrap).forEach(function (card) {
    card.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      var id = card.getAttribute('data-tprc')
      if (tpMini && tpMini.id === id) { tpRestoreMiniPlayer(); return }
      var meta = tpFindMeta(id); if (meta) tpTune(meta, 'recent')
    })
  })
  try { var api = window.__vistaarSourceApi; if (api && api.scope) api.scope(document) } catch (e) { /* ignore */ }
}

/* ---------------- Watch Next / Android TV ---------------- */
var tpWatchNextDirty = true
var tpWatchNextTimer = 0
function tpSyncWatchNext(force) {
  if (!tpIsAndroidTV() || !tpPrefs.watchNext) return
  if (!window.AndroidTV || typeof window.AndroidTV.syncWatchNext !== 'function') return
  var now = Date.now()
  if (!force && tpWatchNextTimer && now - tpWatchNextTimer < 2500) return
  tpWatchNextTimer = now
  try {
    var mm = tpMetaMap()
    var items = []
    var seen = {}
    tpRecents.forEach(function (id) {
      var m = mm[id]
      if (m && !m.hidden && !m.blocked && !seen[id] && items.length < 10) {
        seen[id] = 1
        items.push({ id: m.id, name: m.name, category: m.category || '', language: m.language || '', logo: String(m.ch.logo || ''), kind: 'continue' })
      }
    })
    Object.keys(mm).forEach(function (id) {
      var m = mm[id]
      if (m && m.fav && !m.hidden && !m.blocked && !seen[id] && items.length < 14) {
        seen[id] = 1
        items.push({ id: m.id, name: m.name, category: m.category || '', language: m.language || '', logo: String(m.ch.logo || ''), kind: 'watchlist' })
      }
    })
    window.AndroidTV.syncWatchNext(JSON.stringify(items))
    tpWatchNextDirty = false
  } catch (e) { /* ignore */ }
}
function tpVoiceSearch() {
  if (!tpIsAndroidTV()) { toast(tpvT('Voice search is only available on Android TV')); return }
  if (!window.AndroidTV || typeof window.AndroidTV.startVoiceSearch !== 'function') { toast(tpvT('Voice search is not available on this device')); return }
  try {
    var app = window.__v && window.__v.App
    if (app && app.name !== 'search') { app.go('search', { q: scState && scState.q || '' }); }
    toast(tpvT('Listening… speak now'))
    setTimeout(function () { try { window.AndroidTV.startVoiceSearch() } catch (e) { /* ignore */ } }, 260)
  } catch (e) { /* ignore */ }
}
window.__luciferVoiceResult = function (text) {
  if (!text) return
  try {
    var app = window.__v && window.__v.App
    if (!app) return
    if (app.name === 'search') {
      scState.q = String(text).slice(0, 80)
      var inp = document.getElementById('vsScInput')
      if (inp) inp.value = scState.q
      clearTimeout(scDebounce); scRunSearch(true)
    } else {
      app.go('search', { q: String(text).slice(0, 80), voice: true })
    }
  } catch (e) { /* ignore */ }
}
window.__luciferVoiceKey = function () { tpVoiceSearch() }
window.__luciferWatchNextOpen = function (id) {
  try {
    var meta = tpFindMeta(String(id || ''))
    if (meta) { tpTune(meta, 'watchnext'); return true }
  } catch (e) { /* ignore */ }
  return false
}

/* ---------------- remote / keyboard capture ---------------- */
function tpHudPresent() { return !!(document.querySelector('.dlg-bg')) }
function tpTypingTarget(ev) {
  var t = ev && ev.target
  if (t && t.tagName && /^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName)) return true
  if (t && t.isContentEditable) return true
  var a = document.activeElement
  if (a && a.tagName && /^(INPUT|TEXTAREA)$/i.test(a.tagName)) return true
  if (a && a.isContentEditable) return true
  return false
}
function tpScreenKind() {
  try {
    var app = window.__v && window.__v.App
    var name = app ? app.name : ''
    if (isPlayer()) return 'player'
    if (document.querySelector('.screen.vs-lib-screen, .screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-tvpro-screen, .screen.vs-appearance-screen')) return 'overlay'
    if (document.querySelector('.set-main')) return 'settings'
    if (document.querySelector('.screen.disclaimer, .screen.login, .screen.language')) return 'locked'
    if (isHome()) return 'home'
    if (isBrowse()) return 'browse'
    if (name === 'search') return 'search'
    if (name === 'guide') return 'guide'
    if (name === 'player') return 'player'
    return 'other'
  } catch (e) { return 'other' }
}
function tpCanZap() {
  if (!tpPrefs.quickZap) return false
  if (slModal || tpHudPresent()) return false
  var k = tpScreenKind()
  if (k === 'settings' || k === 'overlay' || k === 'locked') return false
  return k === 'home' || k === 'browse' || k === 'search' || k === 'guide' || k === 'player' || k === 'other'
}
function tpKeyName(ev) {
  return String(ev.key || '')
}
function tpHandleKeydown(ev) {
  if (window.__luciferQuickGuideActive) return
  if (ev.__vsTpHandled) return
  var key = tpKeyName(ev)
  var code = Number(ev.keyCode || ev.which || 0)
  // 1. Desktop mini-player mode: Esc / Enter restores the main window mode.
  if (tpDesktopMini && (key === 'Escape' || key === 'Enter' || code === 461 || code === 10009)) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpExitDesktopMini(); return
  }
  // 2. Back while TV mini player is active restores full playback.
  if (tpMini && !tpDesktopMini && !slModal && !tpHudPresent() && typeof isBackEvent === 'function' && isBackEvent(ev)) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpRestoreMiniPlayer(); return
  }
  // 2b. Back while focus is inside the Home recents strip closes the strip.
  if (!slModal && !tpHudPresent() && tpRecentsWrap && tpRecentsWrap.parentNode && typeof isBackEvent === 'function' && isBackEvent(ev)) {
    var focusedInRecents = document.querySelector('.focus') || document.activeElement
    if (focusedInRecents && tpRecentsWrap.contains(focusedInRecents)) {
      ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation(); tpHideRecentsStrip(); return
    }
  }
  // 3. Desktop keyboard shortcuts.
  var typing = tpTypingTarget(ev)
  if (tpIsDesktop() && tpPrefs.shortcuts && !typing && !tpHudPresent()) {
    if (ev.ctrlKey && ev.shiftKey && (code === 78 || key === 'N' || key === 'n')) { ev.preventDefault(); ev.stopImmediatePropagation(); tpNewWindow(); return }
    if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && code >= 49 && code <= 53) {
      var targets = ['home', 'browse', 'favs', 'search', 'settings']
      ev.preventDefault(); ev.stopImmediatePropagation()
      try { window.__v.App.go(targets[code - 49]) } catch (e) { /* ignore */ }
      return
    }
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return
    if (key === '?' || (ev.shiftKey && code === 191)) { ev.preventDefault(); ev.stopImmediatePropagation(); tpShowShortcuts(); return }
    if (isPlayer()) {
      var video = null
      try { video = (typeof pbPlayerVideo === 'function' && pbPlayerVideo()) || document.querySelector('.screen.player video') } catch (e) { video = null }
      if (key === ' ' || code === 32) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video) { if (video.paused) video.play().catch(function () {}); else video.pause() }
        return
      }
      if (key === 'ArrowLeft' || code === 37 || key === 'ArrowRight' || code === 39) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video && isFinite(video.duration) && video.duration > 0) video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + (key === 'ArrowLeft' || code === 37 ? -10 : 10)))
        return
      }
      if (key === 'ArrowUp' || code === 38 || key === 'ArrowDown' || code === 40) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video) {
          var delta = (key === 'ArrowUp' || code === 38) ? 0.05 : -0.05
          video.muted = false
          video.volume = Math.max(0, Math.min(1, Math.round((video.volume + delta) * 100) / 100))
        }
        return
      }
      if (key === 'm' || key === 'M' || code === 77) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video) video.muted = !video.muted
        return
      }
      if (key === 'f' || key === 'F' || code === 70) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        try { window.vistaarDesktop.toggleFullscreen() } catch (e) { /* ignore */ }
        return
      }
      if (key === 'p' || key === 'P' || code === 80) { ev.preventDefault(); ev.stopImmediatePropagation(); tpTogglePiP(); return }
      if (key === 't' || key === 'T' || code === 84) { ev.preventDefault(); ev.stopImmediatePropagation(); if (tpDesktopMini) tpExitDesktopMini(); else tpEnterDesktopMini(); return }
      if (key === 'r' || key === 'R' || code === 82) { ev.preventDefault(); ev.stopImmediatePropagation(); tpToggleRecording(); return }
    }
  } else if (tpIsDesktop() && tpPrefs.shortcuts && !typing && !tpHudPresent() && !isPlayer() && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    if (key === '?' || (ev.shiftKey && code === 191)) { ev.preventDefault(); ev.stopImmediatePropagation(); tpShowShortcuts(); return }
  }
  // 5. Quick zapping (TV remotes + desktop + keyboard).
  if (typing) return
  if (tpNumBuffer && (code === 13 || key === 'Enter')) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpCommitNumber(); return
  }
  var isChUp = code === 33 || code === 427 || key === 'PageUp'
  var isChDown = code === 34 || code === 428 || key === 'PageDown'
  if ((isChUp || isChDown) && tpCanZap()) {
    ev.preventDefault(); ev.stopImmediatePropagation()
    tpZapStep(isChUp ? -1 : 1)
    return
  }
  var digit = -1
  if (code >= 48 && code <= 57) digit = code - 48
  else if (code >= 96 && code <= 105) digit = code - 96
  else if (/^[0-9]$/.test(key)) digit = Number(key)
  if (digit >= 0 && tpCanZap() && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    if (tpPrefs.quickZap) {
      ev.preventDefault(); ev.stopImmediatePropagation()
      if (digit === 0 && !tpNumBuffer) { tpRecallLast(); return }
      tpDigit(digit); return
    }
  }
  var isRecall = code === 8 || code === 229 || key === 'Backspace' || key === 'l' || key === 'L'
  if (isRecall && tpPrefs.quickZap && !tpNumBuffer && tpCanZap() && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpRecallLast(); return
  }
}
function tpRemoteKey(action) {
  if (action === 'voice') { tpVoiceSearch(); return true }
  if (action === 'last') { tpRecallLast(); return true }
  if (action === 'chUp') { tpZapStep(-1); return true }
  if (action === 'chDown') { tpZapStep(1); return true }
  if (/^digit:[0-9]$/.test(action)) {
    if (tpCanZap()) {
      var d = Number(action.split(':')[1])
      if (d === 0 && !tpNumBuffer) { tpRecallLast(); return true }
      tpDigit(d); return true
    }
    return false
  }
  if (action === 'ok' && tpNumBuffer) { tpCommitNumber(); return true }
  return false
}
window.__luciferQuickZap = { remoteKey: tpRemoteKey, tune: function (id) { var m = tpFindMeta(id); if (m) { tpTune(m, 'remote'); return true } return false }, last: function () { return tpLastId }, current: function () { return tpCurrentId }, state: function () { return { last: tpLastId, current: tpCurrentId, buffer: tpNumBuffer, mini: tpMiniState() } } }

/* ---------------- TV / Desktop controls screen ---------------- */
function tpEnsureStyle() {
  try { if (typeof scEnsureStyle === 'function') scEnsureStyle() } catch (e) { /* ignore */ }
  if (document.getElementById('vs-tp-style')) return
  var st = document.createElement('style')
  st.id = 'vs-tp-style'
  st.textContent = [
    '.vs-zap-osd{position:fixed;left:34px;top:30px;z-index:2147482000;display:flex;align-items:center;gap:18px;min-width:360px;max-width:820px;padding:14px 22px 14px 16px;border-radius:22px;background:rgba(8,11,18,.93);border:1px solid rgba(255,255,255,.18);box-shadow:0 18px 50px rgba(0,0,0,.5);color:#fff;font-family:system-ui,Segoe UI,sans-serif}',
    '.vs-zap-num{min-width:92px;height:66px;line-height:66px;text-align:center;border-radius:16px;background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018;font-size:30px;font-weight:800;padding:0 12px;box-sizing:border-box}',
    '.vs-zap-title{font-size:23px;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:560px}',
    '.vs-zap-sub{font-size:14px;color:#cbd5e1;margin-top:3px}',
    '.vs-zap-hint{font-size:13px;color:#ffd98a;margin-top:3px}',
    '.vs-zap-tag{font-size:12px;font-weight:800;letter-spacing:.14em;color:#7dd3fc;border:1px solid rgba(125,211,252,.5);border-radius:10px;padding:4px 8px}',
    '.vs-recents-sec{position:absolute;left:54px;right:54px;bottom:24px;z-index:40;padding:12px 16px 14px;border-radius:22px;background:rgba(10,12,18,.90);border:1px solid rgba(255,255,255,.14);box-shadow:0 16px 40px rgba(0,0,0,.45);box-sizing:border-box}',
    '.vs-recents-head{display:flex;align-items:center;gap:14px;margin-bottom:10px}',
    '.vs-recents-title{font-size:22px;font-weight:750;color:#f4f4f5}',
    '.vs-recents-sub{font-size:13px;color:#8f98a8;flex:1}',
    '.vs-recents-watch{font-size:14px;font-weight:650;color:#7dd3fc;flex:1}',
    '.vs-recents-all{font-size:13px;font-weight:700;color:#38e8ff;padding:6px 12px;border-radius:10px;background:rgba(56,232,255,.14);cursor:pointer}',
    '.vs-recents-all.focus{background:#fff;color:#0a0d12}',
    '.vs-recents-close{width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:rgba(255,255,255,.08);color:#e8ecf4;font-size:20px;font-weight:600;line-height:1;cursor:pointer}',
    '.vs-recents-close.focus{background:#fff;color:#0a0d12}',
    '.vs-recents-strip{display:flex;gap:12px;overflow:hidden}',
    '.vs-recent-card{flex:1 1 0;min-width:0;max-width:262px;height:70px;border-radius:16px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);display:flex;align-items:center;gap:10px;padding:8px 12px;box-sizing:border-box;cursor:pointer;color:#f4f4f5}',
    '.vs-recent-card.focus,.vs-recent-card:hover{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-recent-card.watching{border-color:rgba(56,232,255,.7);background:rgba(56,232,255,.13)}',
    '.vs-recent-num{width:30px;height:30px;line-height:30px;text-align:center;border-radius:10px;background:rgba(56,232,255,.18);color:#9ceeff;font-size:13px;font-weight:800;flex:none}',
    '.vs-recent-main{min-width:0;flex:1}',
    '.vs-recent-name{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-recent-meta{font-size:11px;opacity:.72;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-recent-play{font-size:16px;color:#38e8ff;flex:none}',
    '.vs-mini{position:fixed;right:22px;bottom:22px;width:min(34vw,430px);min-width:280px;z-index:2147483000;border-radius:16px;overflow:hidden;background:#0b0d12;box-shadow:0 18px 50px rgba(0,0,0,.62);border:1px solid rgba(255,255,255,.2);font-family:system-ui,Segoe UI,sans-serif;color:#fff}',
    '.vs-mini video{display:block;width:100%;aspect-ratio:16/9;background:#000;object-fit:contain;cursor:pointer}',
    '.vs-mini-bar{display:flex;align-items:center;gap:8px;padding:8px 10px;background:rgba(10,12,18,.95)}',
    '.vs-mini-dot{width:8px;height:8px;border-radius:50%;background:#38e8ff;flex:none}',
    '.vs-mini-title{flex:1;min-width:0;font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-mini-btn{padding:6px 10px;border-radius:8px;background:rgba(255,255,255,.14);font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}',
    '.vs-mini-btn:hover{background:#fff;color:#0a0d12}',
    'html.vs-mini-mode .screen.player > *:not(video){display:none!important}',
    'html.vs-mini-mode .screen.player video{position:absolute!important;left:0!important;top:0!important;width:100%!important;height:100%!important;object-fit:contain!important;z-index:5!important;background:#000!important}',
    'html.vs-mini-mode #app,html.vs-mini-mode body{background:#000!important}',
    '.vs-desktop-mini-restore{position:fixed;right:14px;top:14px;z-index:2147483600;padding:8px 14px;border-radius:999px;background:rgba(12,16,24,.86);border:1px solid rgba(255,255,255,.25);color:#fff;font:700 13px system-ui,Segoe UI,sans-serif;cursor:pointer;opacity:.75}',
    '.vs-desktop-mini-restore:hover{opacity:1;background:#fff;color:#0a0d12}',
    '.vs-pb-hudbtn.vs-rec-on{background:rgba(225,29,72,.4)!important;border-color:rgba(225,29,72,.8)!important;color:#ffe4ec!important}',
    '.vs-tvpro-screen{background:var(--bg)!important;color:var(--text);overflow:hidden!important;padding:0!important}',
    '.vs-fam-kslist{max-height:480px;overflow-y:auto;margin:8px 0 14px}',
    '.vs-fam-ksrow{display:flex;align-items:center;gap:16px;padding:8px 4px;border-bottom:1px solid var(--hair);font-size:18px}',
    '.vs-fam-kskey{min-width:170px;font-weight:800;color:#7dd3fc;font-family:ui-monospace,Consolas,monospace;font-size:15px}',
  ].join('\n')
  document.head.appendChild(st)
}
function tpSummary() {
  if (tpIsAndroidTV()) {
    var dec = tpPrefs.decoder === 'hw' ? tpvT('Hardware') : (tpPrefs.decoder === 'sw' ? tpvT('Software') : tpvT('Auto'))
    return dec + ' · ' + tpvT('Tunneled playback (4K)') + ' ' + tpvT(tpPrefs.tunneled ? 'On' : 'Off') + ' · ' + tpvT('Voice') + ' ' + tpvT(tpPrefs.voice ? 'On' : 'Off')
  }
  if (tpIsDesktop()) {
    return tpvT('Mini player') + ' ' + tpvT(tpPrefs.mini ? 'On' : 'Off') + ' · ' + tpvT('Keyboard shortcuts') + ' ' + tpvT(tpPrefs.shortcuts ? 'On' : 'Off') + ' · ' + tpvT('Recording') + ' ' + tpvT(tpPrefs.recordTray ? 'On' : 'Off')
  }
  return tpvT('Quick channel zapping') + ' ' + tpvT(tpPrefs.quickZap ? 'On' : 'Off') + ' · ' + tpvT('Recent channels') + ' ' + tpvT(tpPrefs.recents ? 'On' : 'Off') + ' · ' + tpvT('Mini player') + ' ' + tpvT(tpPrefs.mini ? 'On' : 'Off')
}
function tpToggleRow(key) {
  if (key === 'decoder') {
    var vals = ['auto', 'hw', 'sw']
    var cur = vals.indexOf(tpPrefs.decoder)
    tpPrefs.decoder = vals[(cur + 1) % 3]
  } else {
    tpPrefs[key] = !tpPrefs[key]
  }
  tpSavePrefs()
  if (key === 'recents') tpRecentsClosed = false
  if (key === 'recents' || key === 'mini') tpRecentsDirty = true
  if (key === 'watchNext') tpSyncWatchNext(true)
  try { if (window.__luciferFamily) window.__luciferFamily.refreshSettingsRows() } catch (e) { /* ignore */ }
  tpRenderScreen()
}

var tpScreenRoot = null
var tpFocusKey = ''
function tpRenderScreen() {
  if (!tpScreenRoot) return
  tpEnsureStyle()
  var host = tpScreenRoot.querySelector('.vs-fam-content')
  if (!host) return
  var rows = []
  function row(key, label, desc, value, toggleOn) {
    var valueHtml = value != null ? '<div class="vs-fam-rowval">' + scEsc(value) + '</div>' : ''
    var toggle = toggleOn != null ? '<div class="vs-fam-toggle' + (toggleOn ? ' on' : '') + '"></div>' : ''
    return '<div class="vs-fam-row" data-f role="button" data-tpact="' + key + '" data-tpkey="' + key + '"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(tpvT(label)) + '</div><div class="vs-fam-rowdesc">' + scEsc(tpvT(desc)) + '</div></div>' + valueHtml + toggle + '</div>'
  }
  if (tpIsAndroidTV()) {
    rows.push(row('decoder', 'Decoder mode', 'Auto / Hardware / Software video decoder for Android TV.', tpPrefs.decoder === 'hw' ? tpvT('Hardware') : tpPrefs.decoder === 'sw' ? tpvT('Software') : tpvT('Auto')))
    rows.push(row('tunneled', 'Tunneled playback (4K)', 'Use tunneled MediaCodec playback for smoother 4K on supported Android TV devices.', null, tpPrefs.tunneled))
    rows.push(row('voice', 'Voice search', 'Use Google Assistant / remote voice button to search channels, guide and VOD.', null, tpPrefs.voice))
    rows.push(row('watchNext', 'Watch Next on Android TV home', 'Publish favourites and recent channels to the Android TV home screen.', null, tpPrefs.watchNext))
    rows.push(row('syncWatchNext', 'Sync Watch Next now', 'Refresh the Android TV home screen with current favourites and recents.', 'Sync'))
    rows.push(row('openVoice', 'Try voice search', 'Open Powerful Search and listen for a spoken query.', 'Voice'))
  } else if (tpIsDesktop()) {
    rows.push(row('mini', 'Always-on-top mini player', 'Shrink the app to a compact always-on-top video window and restore it with one click.', null, tpPrefs.mini))
    rows.push(row('recents', 'Recent channels strip', 'Show the recent channels bar at the bottom of Home while browsing.', null, tpPrefs.recents))
    rows.push(row('shortcuts', 'Keyboard shortcuts', 'Space play/pause, arrows seek/volume, F fullscreen, P PiP, T mini player, M mute, digits zap, 0–9 channel number.', null, tpPrefs.shortcuts))
    rows.push(row('recordTray', 'System tray recording', 'Record the current stream to a WebM file from the system tray.', null, tpPrefs.recordTray))
    rows.push(row('newWindow', 'Open new window', 'Open another independent Lucifer AstraX window.', 'Ctrl+Shift+N'))
    rows.push(row('pip', 'Picture-in-Picture', 'Float the live video above other desktop apps.', 'PiP'))
    rows.push(row('showShortcuts', 'Shortcut help', 'Show the full Windows shortcut list.', '?'))
    rows.push(row('openVideos', 'Open recordings folder', 'Show recorded WebM files in Explorer.', 'Explorer'))
  } else {
    rows.push(row('quickZap', 'Quick channel zapping', 'Ch+ / Ch− switches channels; type a channel number for direct tuning; press Recall for the last channel.', null, tpPrefs.quickZap))
    rows.push(row('recents', 'Recent channels & mini player', 'Show a floating mini player and a Recents row while browsing channels.', null, tpPrefs.recents))
    rows.push(row('mini', 'Mini player', 'Minimize live playback into a floating video while browsing; restore with Back or the Recents card.', null, tpPrefs.mini))
    rows.push(row('showShortcuts', 'Keyboard shortcuts', 'Ch+ / Ch−, direct number and last-channel remote keys.', '?'))
  }
  // always include TV zapping quick toggle on other platforms too (desktop has keyboard zapping, Android TV WebView has keys)
  if (tpIsDesktop() || tpIsAndroidTV()) {
    rows.push(row('quickZap', 'Quick channel zapping', 'Ch+ / Ch− switches channels; type a channel number for direct tuning; press L / Backspace / Recall for the last channel.', null, tpPrefs.quickZap))
  }
  host.innerHTML = '<div class="vs-fam-sec" style="margin-top:0"><h2>' + scEsc(tpvT('TV & Desktop Controls')) + '</h2><div class="vs-fam-desc">' + scEsc(tpvT('Tune the features for this device. Android TV decoder and Watch Next options are stored with this installation.')) + '</div>' + rows.join('') + '</div>'
  try { var api = window.__vistaarSourceApi; if (api && api.scope) api.scope(host) } catch (e) { /* ignore */ }
  try { famI18nApply(host) } catch (e) { /* ignore */ }
  var want = tpFocusKey; tpFocusKey = ''
  setTimeout(function () {
    try {
      var f = want ? host.querySelector('[data-tpkey="' + want + '"]') : null
      if (!f) f = host.querySelector('.vs-fam-row')
      if (f && window.__v && window.__v.focus) window.__v.focus(f)
    } catch (e) { /* ignore */ }
  }, 30)
}
function tpRunRowAction(key) {
  tpFocusKey = key
  if (key === 'newWindow') { tpNewWindow(); return }
  if (key === 'pip') { tpTogglePiP(); return }
  if (key === 'showShortcuts') { tpShowShortcuts(); return }
  if (key === 'openVideos') {
    if (tpIsDesktop() && window.vistaarDesktop.openVideosFolder) { Promise.resolve(window.vistaarDesktop.openVideosFolder()).catch(function () {}) }
    return
  }
  if (key === 'syncWatchNext') { tpSyncWatchNext(true); toast(tpvT('Watch Next on Android TV home') + ': ' + tpvT('Saved')); return }
  if (key === 'openVoice') { tpVoiceSearch(); return }
  tpToggleRow(key)
}
function tpScreen() {
  tpEnsureStyle()
  slCloseModal(false)
  tpScreenRoot = document.createElement('div')
  tpScreenRoot.className = 'screen vs-tvpro-screen'
  tpScreenRoot.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="tpBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(tpvT('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(tpvT('TV & Desktop Controls')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-fam-scroll"><div class="vs-fam-content"></div></div>'
  tpScreenRoot.querySelector('#tpBack').addEventListener('click', function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } })
  tpScreenRoot.addEventListener('click', function (ev) {
    var t = ev.target
    while (t && t !== tpScreenRoot) {
      if (t.getAttribute && t.getAttribute('data-tpact')) { ev.preventDefault(); ev.stopPropagation(); tpRunRowAction(t.getAttribute('data-tpact')); return }
      t = t.parentNode
    }
  })
  tpScreenRoot.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return
    var f = tpScreenRoot.querySelector('.focus[data-tpact]')
    if (f) { ev.preventDefault(); tpRunRowAction(f.getAttribute('data-tpact')) }
  })
  return {
    el: tpScreenRoot,
    mount: function () { tpRenderScreen() },
    unmount: function () { slCloseModal(false); tpScreenRoot = null },
    onBack: function () { if (slModal) { slCloseModal(); return true } try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return true },
    onKey: function () { return false },
  }
}
function tpEnsureSettingsRows() {
  tpEnsureStyle()
  var main = $('.set-main'); if (!main) return
  if ($('.screen.vs-tvpro-screen, .screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-appearance-screen')) return
  var title = String((main.querySelector('h1') || {}).textContent || '').trim()
  if (title !== 'Library') return
  var rowsHost = main.lastElementChild; if (!rowsHost) return
  var anchor = rowsHost.querySelector('[data-vs-tvpro-row]') || rowsHost.querySelector('[data-vs-language-row]') || rowsHost.querySelector('[data-vs-family-row]') || rowsHost.querySelector('[data-vs-playback-row]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  var row = rowsHost.querySelector('[data-vs-tprow]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-tprow', '1')
    row.removeAttribute('data-vs-tvpro-row'); row.removeAttribute('data-vs-language-row'); row.removeAttribute('data-vs-family-row'); row.removeAttribute('data-vs-playback-row'); row.removeAttribute('data-vs-health-row'); row.removeAttribute('data-vs-epg-row'); row.removeAttribute('data-vs-remote-row'); row.removeAttribute('data-vistaar-sources')
    row.setAttribute('data-f', ''); row.classList.remove('focus', 'on')
    var label = row.querySelector('.lb'); var desc = row.querySelector('.ds'); var value = ensureRowValue(row, false)
    if (label) label.textContent = 'TV & Desktop Controls'
    if (desc) desc.textContent = 'Quick zapping, voice search, Watch Next, decoder, mini player, PiP, shortcuts and recording'
    value.textContent = tpSummary()
    row.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); try { window.__v.App.go('vstvpro') } catch (e) { /* ignore */ } })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    var v = ensureRowValue(row, false)
    var next = tpSummary()
    if (v.textContent !== next) v.textContent = next
  }
  try { row.setAttribute('data-vs-tvpro-row', '1') } catch (e) { /* ignore */ }
  try { famI18nApply(row) } catch (e) { /* ignore */ }
}
function tpRefreshSettingsRows() { try { tpEnsureSettingsRows() } catch (e) { /* ignore */ } }

/* ---------------- lifecycle ---------------- */
function tpInstallDesktopListeners() {
  if (tpDesktopListeners || !tpIsDesktop()) return
  tpDesktopListeners = true
  try {
    if (typeof window.vistaarDesktop.onMiniPlayerChange === 'function') {
      window.vistaarDesktop.onMiniPlayerChange(function (st) { tpApplyDesktopMiniUi(st && st.active); tpRefreshHudLabels() })
    }
    if (typeof window.vistaarDesktop.onRecordCommand === 'function') {
      window.vistaarDesktop.onRecordCommand(function (cmd) { if (cmd === 'stop') tpStopRecording(true) })
    }
    if (typeof window.vistaarDesktop.onShortcut === 'function') {
      window.vistaarDesktop.onShortcut(function (name) { tpRunGlobalShortcut(name) })
    }
  } catch (e) { /* ignore */ }
}
function tpRunGlobalShortcut(name) {
  if (name === 'shortcuts') { tpShowShortcuts(); return }
  if (name === 'newWindow') { tpNewWindow(); return }
  if (name === 'mini') { if (tpDesktopMini) tpExitDesktopMini(); else tpEnterDesktopMini(); return }
  if (name === 'record') { tpToggleRecording(); return }
  if (name === 'pip') { tpTogglePiP(); return }
  if (name === 'search') { try { window.__v.App.go('search') } catch (e) { /* ignore */ } return }
  if (name === 'language') { try { window.__v.App.go('vslanguage') } catch (e) { /* ignore */ } return }
}
function tpTrackPlayerState() {
  try {
    var app = window.__v && window.__v.App
    if (!app) return
    var onPlayer = app.name === 'player' && app.params && app.params.id
    if (onPlayer) {
      var id = String(app.params.id)
      if (id !== tpCurrentId) {
        if (tpCurrentId && tpCurrentId !== id) tpLastId = tpCurrentId
        tpCurrentId = id
        tpAddRecent(id)
        tpWatchNextDirty = true
      }
      tpTrackSig = id
    } else {
      if (tpTrackSig) tpTrackSig = ''
    }
    if (tpRecording && !onPlayer) tpStopRecording(true)
  } catch (e) { /* ignore */ }
}
function tpTick() {
  tpEnsureStyle()
  try { tpTrackPlayerState() } catch (e) { /* ignore */ }
  try { tpEnsureHudButtons() } catch (e) { /* ignore */ }
  try { tpEnsureRecentsStrip() } catch (e) { /* ignore */ }
  if (tpWatchNextDirty) tpSyncWatchNext(false)
}
function tpInit() {
  tpEnsureStyle()
  tpInstallDesktopListeners()
  window.addEventListener('keydown', tpHandleKeydown, true)
  try {
    whenApp(function () {
      var app = window.__v && window.__v.App
      if (!app) return
      if (!app.__vsTvProRegistered) {
        app.register('vstvpro', tpScreen)
        app.__vsTvProRegistered = true
      }
      try {
        if (window.__v && window.__v.Catalog && typeof window.__v.Catalog.toggleFav === 'function' && !window.__v.Catalog.__vsTpFavWrap) {
          var origFav = window.__v.Catalog.toggleFav
          window.__v.Catalog.toggleFav = function () { var r = origFav.apply(this, arguments); tpWatchNextDirty = true; tpRecentsDirty = true; return r }
          window.__v.Catalog.__vsTpFavWrap = true
        }
      } catch (e) { /* ignore */ }
    })
  } catch (e) { /* ignore */ }
  setInterval(function () { try { tpTick() } catch (e) { /* ignore */ } }, 450)
  setTimeout(function () { try { tpTick() } catch (e) { /* ignore */ } }, 700)
  try { if (tpIsAndroidTV()) setTimeout(function () { tpSyncWatchNext(true) }, 4000) } catch (e) { /* ignore */ }
}
tpInit()

window.__luciferTvPro = {
  prefs: function () { return JSON.parse(JSON.stringify(tpPrefs)) },
  setPref: function (k, v) { if (Object.prototype.hasOwnProperty.call(tpPrefs, k)) tpPrefs[k] = v; tpSavePrefs(); tpRenderScreen(); return tpPrefs[k] },
  summary: tpSummary,
  ensureSettingsRows: tpEnsureSettingsRows,
  refreshSettingsRows: tpRefreshSettingsRows,
  open: function () { try { window.__v.App.go('vstvpro') } catch (e) { /* ignore */ } },
  tune: function (id) { var m = tpFindMeta(id); if (m) { tpTune(m, 'api'); return true } return false },
  zapStep: tpZapStep,
  recall: tpRecallLast,
  digit: tpDigit,
  recents: function () { return tpRecents.slice() },
  addRecent: tpAddRecent,
  mini: function () { return tpMiniState() },
  minimizePlayer: tpMinimizePlayer,
  restoreMini: tpRestoreMiniPlayer,
  enterDesktopMini: tpEnterDesktopMini,
  exitDesktopMini: tpExitDesktopMini,
  togglePiP: tpTogglePiP,
  newWindow: tpNewWindow,
  toggleRecording: tpToggleRecording,
  recording: function () { return { active: tpRecording, channel: tpRecordChannel } },
  showShortcuts: tpShowShortcuts,
  voice: tpVoiceSearch,
  syncWatchNext: function () { tpSyncWatchNext(true) },
  remoteKey: tpRemoteKey,
  androidConfig: function () { return { decoder: tpPrefs.decoder, tunneled: !!tpPrefs.tunneled, quickZap: !!tpPrefs.quickZap } },
  _test: { liveMetas: function () { return tpLiveMetas().map(function (m) { return { id: m.id, name: m.name } }) }, currentMeta: function () { var m = tpCurrentMeta(); return m ? { id: m.id, name: m.name } : null }, desktopMini: function () { return tpDesktopMini }, recordingState: function () { return tpRecording }, floatingMini: function (id) {
    var m = tpFindMeta(id)
    if (!m) return 'no meta'
    tpFindMiniUrl(m).then(function (u) { if (u) { try { if (window.__v && window.__v.App && window.__v.App.name === 'player') window.__v.App.go('home') } catch (e) { /* ignore */ } tpStartMiniPlayer(m, u) } else toast('No mini url') })
    return 'starting'
  }, destroyFloating: function () { tpDestroyMini(); tpRecentsDirty = true } },
}

/* ------------------------------------------------------------------ *
 *  Advanced TV / Desktop add-ons (2.1.0):
 *  - Diagnostics (HTTP / DNS+TLS / DRM keys / copy logs)
 *  - Desktop VOD download + DVR record timer
 *  - Beta/Stable update channel + Accessibility (high contrast, larger
 *    text, captions on by default) + extra HUD / settings rows.
 *  Loaded right after overlay-tvpro-section.js inside the same closure.
 * ------------------------------------------------------------------ */

if (typeof tpPrefs.highContrast !== 'boolean') tpPrefs.highContrast = false
if (typeof tpPrefs.largeText !== 'boolean') tpPrefs.largeText = false
if (typeof tpPrefs.captionsDefault !== 'boolean') tpPrefs.captionsDefault = false
if (tpPrefs.recordTimer !== 15 && tpPrefs.recordTimer !== 30 && tpPrefs.recordTimer !== 60) tpPrefs.recordTimer = 0
if (tpPrefs.updateChannel !== 'beta') tpPrefs.updateChannel = 'stable'

var TP2_UPD_KEY = 'lucifer.tv.update.channel'
var TP2_LAST_UPDATE_KEY = 'lucifer.tv.update.lastCheck.v1'

function tp2EnsureStyle() {
  if (document.getElementById('vs-tp2-style')) return
  try { tpEnsureStyle() } catch (e) { /* ignore */ }
  var st = document.createElement('style')
  st.id = 'vs-tp2-style'
  st.textContent = [
    'html.vs-high-contrast{--bg:#000!important;--bg2:#000!important;--surface:#0a0a0a!important;--surface2:#151515!important;--card:#0a0a0a!important;--text:#fff!important;--text2:#f2f2f2!important;--muted:#cfcfcf!important;--accent:#ffe600!important;--accent2:#00e5ff!important;--hair:#80ffffff!important;--fill:#262626!important;--dim:#bdbdbd!important}',
    'html.vs-high-contrast .screen,html.vs-high-contrast .screen *{text-shadow:none!important}',
    'html.vs-high-contrast .card,html.vs-high-contrast .srow,html.vs-high-contrast .sitem,html.vs-high-contrast .vs-fam-card,html.vs-high-contrast .vs-sc-card,html.vs-high-contrast .vs-lib-row{border-color:rgba(255,255,255,.55)!important}',
    'html.vs-high-contrast .focus{outline:3px solid #ffe600!important;outline-offset:2px}',
    'html.vs-large-text{--vs-font-scale:1.2!important}',
    '.screen.player .hud .ctl{flex-wrap:wrap!important;justify-content:center!important;max-width:1840px!important;row-gap:8px!important}',
    '.vs-diag-screen{background:var(--bg)!important;color:var(--text);overflow:hidden!important;padding:0!important}',
    '.vs-diag-scroll{position:absolute;left:54px;right:54px;top:128px;bottom:0;overflow-y:auto;padding:4px 6px 50px 2px}',
    '.vs-diag-top{display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}',
    '.vs-diag-ch{font-size:24px;font-weight:750;flex:1;min-width:300px}',
    '.vs-diag-sub{font-size:15px;color:var(--text2);margin-top:2px}',
    '.vs-diag-btn{padding:10px 18px;border-radius:14px;background:var(--fill);border:1px solid var(--hair);font-size:17px;font-weight:700;cursor:pointer;color:var(--text)}',
    '.vs-diag-btn.primary{background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018;border-color:transparent}',
    '.vs-diag-btn.focus,.vs-diag-btn:hover{background:#fff;color:#0a0d12}',
    '.vs-diag-card{display:flex;gap:14px;align-items:flex-start;padding:14px 18px;border-radius:18px;background:var(--surface2);border:1px solid var(--hair);margin-bottom:10px}',
    '.vs-diag-badge{min-width:62px;text-align:center;font-size:13px;font-weight:800;letter-spacing:.05em;padding:5px 8px;border-radius:10px;background:rgba(255,255,255,.08)}',
    '.vs-diag-badge.ok{color:#5df2a4;background:rgba(53,208,127,.18)}',
    '.vs-diag-badge.fail{color:#ff8096;background:rgba(255,92,122,.2)}',
    '.vs-diag-badge.warn{color:#ffcf7a;background:rgba(255,184,77,.2)}',
    '.vs-diag-badge.info{color:#8ce9ff;background:rgba(56,232,255,.16)}',
    'html[data-vs-theme="light"] .vs-diag-badge{background:rgba(12,18,28,.06)}',
    'html[data-vs-theme="light"] .vs-diag-badge.ok{color:#047857;background:rgba(4,120,87,.12)}',
    'html[data-vs-theme="light"] .vs-diag-badge.fail{color:#b4232c;background:rgba(180,35,44,.12)}',
    'html[data-vs-theme="light"] .vs-diag-badge.warn{color:#92400e;background:rgba(180,83,9,.14)}',
    'html[data-vs-theme="light"] .vs-diag-badge.info{color:#0b5c8a;background:rgba(31,111,229,.12)}',
    '.vs-diag-label{font-size:19px;font-weight:700}',
    '.vs-diag-detail{font-size:15px;color:var(--text2);line-height:1.45;margin-top:2px;white-space:pre-wrap;word-break:break-word}',
    '.vs-diag-logs{margin-top:16px;padding:14px 16px;border-radius:16px;background:var(--surface2);border:1px solid var(--hair);font:13px/1.45 ui-monospace,Consolas,monospace;color:var(--text2);white-space:pre-wrap;word-break:break-word;max-height:360px;overflow:auto}',
    '.vs-diag-empty{padding:30px 8px;font-size:19px;color:var(--muted)}',
  ].join('\n')
  document.head.appendChild(st)
}

/* ---------------- Accessibility + update channel ---------------- */
function tp2ApplyAccess() {
  try {
    document.documentElement.classList.toggle('vs-high-contrast', !!tpPrefs.highContrast)
    document.documentElement.classList.toggle('vs-large-text', !!tpPrefs.largeText)
  } catch (e) { /* ignore */ }
  try { if (window.__luciferI18n && window.__luciferI18n.apply) window.__luciferI18n.apply(document.body) } catch (e) { /* ignore */ }
}
function tp2SetUpdateChannel(ch) {
  tpPrefs.updateChannel = ch === 'beta' ? 'beta' : 'stable'
  tpSavePrefs()
  try {
    localStorage.setItem(TP2_UPD_KEY, tpPrefs.updateChannel)
    localStorage.removeItem(TP2_LAST_UPDATE_KEY)
  } catch (e) { /* ignore */ }
  try { if (tpIsDesktop() && window.vistaarDesktop && window.vistaarDesktop.setUpdateChannel) Promise.resolve(window.vistaarDesktop.setUpdateChannel(tpPrefs.updateChannel)).catch(function () {}) } catch (e) { /* ignore */ }
  return tpPrefs.updateChannel
}
function tp2UpdateChannelLabel() { return tpPrefs.updateChannel === 'beta' ? famTr('Beta') : famTr('Stable') }

/* ---------------- Diagnostics log + engine ---------------- */
var TP2_LOGS = []
function tp2Now() {
  try { return new Date().toLocaleTimeString('en-GB', { hour12: false }) + '.' + String(new Date().getMilliseconds()).padStart(3, '0') } catch (e) { return new Date().toISOString().slice(11, 23) }
}
function tp2Log(tag, msg) {
  var line = '[' + tp2Now() + '] [' + tag + '] ' + String(msg == null ? '' : msg).slice(0, 500)
  TP2_LOGS.push(line)
  if (TP2_LOGS.length > 220) TP2_LOGS.shift()
}
function tp2LogsText() { return TP2_LOGS.join('\n') }
function tp2InstallHooks() {
  try {
    var pe = window.__luciferPlaybackError
    if (typeof pe === 'function' && !pe.__vsTp2Diag) {
      var wrapErr = function (ch, err) {
        try { tp2Log('player-error', (ch && ch.name ? ch.name : 'channel') + ': ' + String(err == null ? '' : err).slice(0, 220)) } catch (e) { /* ignore */ }
        try { return pe.apply(this, arguments) } catch (e) { /* ignore */ }
      }
      wrapErr.__vsTp2Diag = true
      window.__luciferPlaybackError = wrapErr
    }
  } catch (e) { /* ignore */ }
  try {
    var ft = window.__luciferFailoverTake
    if (typeof ft === 'function' && !ft.__vsTp2Diag) {
      var wrapFt = function (ch, err) {
        try { tp2Log('failover', (ch && ch.name ? ch.name : 'channel') + ' failed: ' + String(err == null ? '' : err).slice(0, 180)) } catch (e) { /* ignore */ }
        return ft.apply(this, arguments)
      }
      wrapFt.__vsTp2Diag = true
      window.__luciferFailoverTake = wrapFt
    }
  } catch (e) { /* ignore */ }
  // Wrap compile-time hooks that may be installed after overlay load.
  try {
    if (window.__luciferPlaybackTracks && !window.__luciferPlaybackTracks.__vsTp2Diag) {
      var oldTracks = window.__luciferPlaybackTracks
      var wTracks = function () {
        try { var b = window.__luciferPlayerBridge; var t = b && b.tech; var n = t && typeof t.levels === 'function' ? t.levels().length : 0; if (n > 1) tp2Log('tracks', 'HLS levels=' + n + ' · audio=' + (b.audioTracks ? b.audioTracks.length : 0) + ' · text=' + (b.textTracks ? b.textTracks.length : 0)) } catch (e) { /* ignore */ }
        try { return oldTracks.apply(this, arguments) } catch (e) { /* ignore */ }
      }
      wTracks.__vsTp2Diag = true
      window.__luciferPlaybackTracks = wTracks
    }
  } catch (e) { /* ignore */ }
}

function tp2VodMeta(meta) {
  if (!meta) return false
  if (meta.vod) return true
  try { if (scIsVod(meta.ch)) return true } catch (e) { /* ignore */ }
  try { if (meta.ch && /\.(mp4|m4v|webm|mov|mkv)(\?|$)/i.test(String(meta.ch.url || ''))) return true } catch (e) { /* ignore */ }
  return false
}
function tp2PlaybackSeekable() {
  try {
    var b = window.__luciferPlayerBridge
    var v = b && b.video
    if (!v) return false
    var t = b.tech
    if (t) {
      try { if (typeof t.isLive === 'function' && t.isLive()) return false } catch (e) { /* ignore */ }
      try { if (t.shaka && typeof t.shaka.isLive === 'function' && t.shaka.isLive()) return false } catch (e) { /* ignore */ }
      try {
        var h = t.hls
        if (h) {
          var sc = h.streamController
          if (sc && sc.levelDetails && sc.levelDetails.live) return false
          var lv = h.levels || []
          for (var i = 0; i < lv.length; i++) if (lv[i] && lv[i].details && lv[i].details.live) return false
        }
      } catch (e) { /* ignore */ }
    }
    var d = Number(v.duration)
    if (!isFinite(d) || d <= 0) return false
    try {
      if (v.seekable && v.seekable.length) {
        var s = Number(v.seekable.start(0)), e = Number(v.seekable.end(v.seekable.length - 1))
        if (isFinite(s) && isFinite(e) && e > s && (e - s) < Math.min(d * 0.9, d - 5)) return false
      }
    } catch (e) { /* ignore */ }
    return d >= 10
  } catch (e) { return false }
}
function tp2Downloadable(meta) {
  if (meta && tp2VodMeta(meta)) return true
  return tp2PlaybackSeekable()
}
function tp2SourcePayload(meta) {
  var ch = meta && meta.ch ? meta.ch : {}
  var srcId = String(ch.__srcCurrent || '')
  var map = ch.__srcMap || {}
  var ref = (srcId && map[srcId]) ? map[srcId] : null
  if (!ref) {
    var ids = ch.__srcIds || Object.keys(map)
    if (ids && ids.length) { srcId = String(ids[0]); ref = map[srcId] || null }
  }
  if (!ref) ref = { url: ch.url || '', headers: ch.headers || {}, ua: ch.ua || '', ref: ch.ref || '', clearKeys: ch.clearKeys || {}, licenseUrl: ch.licenseUrl || '' }
  var url = String(ref.url || ch.url || '')
  var headers = {}
  var h = ref.headers || {}
  for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k) && h[k] != null && String(h[k]) !== '') headers[k] = String(h[k])
  if (ref.ua) headers['User-Agent'] = String(ref.ua)
  if (ref.ref) headers['Referer'] = String(ref.ref)
  var keys = []
  var ck = ref.clearKeys || ch.clearKeys || {}
  for (var kk in ck) if (Object.prototype.hasOwnProperty.call(ck, kk)) keys.push(String(kk))
  var sourceName = ''
  try { scSourceList().forEach(function (s) { if (s.id === srcId || s.id === 'free') { if (s.id === srcId || !sourceName) sourceName = s.name } }) } catch (e) { /* ignore */ }
  if (meta && meta.sourceNames && meta.sourceNames.length && !sourceName) sourceName = meta.sourceNames.join(', ')
  return {
    id: String(meta && meta.id || ''), channelName: String(meta && meta.name || 'Channel'), category: String(meta && meta.category || ''),
    language: String(meta && meta.language || ''), vod: tp2VodMeta(meta), source: sourceName || srcId || 'Free TV',
    url: url, headers: headers, clearKeys: keys, licenseUrl: String(ref.licenseUrl || ''),
    dash: !!ref.dash || /\.mpd(\?|$)/i.test(url),
  }
}
function tp2Restriction(p) {
  if (!p || !/^https?:\/\//i.test(String(p.url || ''))) return 'This source is not a direct HTTP stream (StreamBox resolved link required).'
  if ((p.clearKeys && p.clearKeys.length) || p.licenseUrl) return 'DRM / ClearKey protected stream: download is not allowed on this platform.'
  if (p.dash || /\.mpd(\?|$)/i.test(p.url)) return 'DASH stream: download/recording is not supported on this device.'
  return ''
}

function tp2JsDiagnose(payload) {
  var checks = []
  function push(status, label, detail) { checks.push({ status: status, label: label, detail: String(detail == null ? '' : detail) }) }
  push('INFO', 'Channel', (payload.channelName || 'Channel') + (payload.category ? ' · ' + payload.category : '') + (payload.vod ? ' · VOD' : '') + (payload.source ? ' · ' + payload.source : ''))
  if (!/^https?:\/\//i.test(String(payload.url || ''))) {
    push('FAIL', 'Stream', 'No direct HTTP stream URL resolved for this channel/source. Check Sources / StreamBox health or Free TV playlist.')
    return Promise.resolve(checks)
  }
  var u
  try { u = new URL(payload.url) } catch (e) { push('FAIL', 'Stream', 'Invalid URL'); return Promise.resolve(checks) }
  push('INFO', 'Stream', 'Type: ' + (payload.dash ? 'DASH' : (payload.url.split('?')[0].toLowerCase().slice(-5) === '.m3u8' ? 'HLS' : 'Progressive/Other')) + ' · headers=' + Object.keys(payload.headers || {}).length + ' · ' + u.protocol + '//' + u.host + u.pathname)
  push('INFO', 'DNS', 'WebView cannot inspect DNS directly on ' + (isTV ? 'this TV' : 'this platform') + '; use Windows desktop diagnostics for full DNS/TLS detail.')
  push('INFO', 'TLS / HTTP', 'Testing the URL with browser fetch…')
  var keys = (payload.clearKeys || []).length
  var drmDone = false
  if (keys > 0) { push('OK', 'DRM / keys', 'ClearKey keys embedded: ' + keys + ' key(s). Playback can decrypt; recording/download blocked.'); drmDone = true }
  else if (payload.licenseUrl) { push('WARN', 'DRM / keys', 'ClearKey license URL configured — playback needs a successful token/ClearKey exchange.'); drmDone = true }
  else if (payload.dash) { push('FAIL', 'DRM / keys', 'DASH stream without ClearKey keys/license URL — cannot decrypt.'); drmDone = true }
  var t0 = Date.now()
  return fetch(payload.url, { method: 'GET', headers: payload.headers || {}, cache: 'no-store' }).then(function (res) {
    var ct = res.headers && res.headers.get ? (res.headers.get('content-type') || '') : ''
    var isHls = payload.url.split('?')[0].toLowerCase().slice(-5) === '.m3u8' || /mpegurl|m3u8/i.test(ct)
    var ms = Date.now() - t0
    push(res.ok ? 'OK' : 'FAIL', 'HTTP', 'Status ' + res.status + ' ' + (res.statusText || '') + ' · Content-Type: ' + (ct || 'unknown') + ' · ' + ms + ' ms')
    if (!res.ok) return ''
    if (isHls) return res.text(); else { try { res.body && res.body.cancel && res.body.cancel() } catch (e) { /* ignore */ } return '' }
  }).then(function (body) {
    if (!body) return checks
    var segs = 0, vars = 0, keysFound = 0, maps = 0, endList = false, keyMethod = ''
    body.split(/\r?\n/).forEach(function (raw) {
      var l = raw.trim()
      if (l.indexOf('#EXT-X-STREAM-INF') === 0) vars++
      else if (l.indexOf('#EXT-X-KEY') === 0) { keysFound++; var mi = l.indexOf('METHOD='); if (mi >= 0) { var e = l.indexOf(',', mi); keyMethod = (e > 0 ? l.substring(mi + 7, e) : l.substring(mi + 7)).trim() } }
      else if (l.indexOf('#EXT-X-MAP') === 0) maps++
      else if (l.indexOf('#EXT-X-ENDLIST') === 0) endList = true
      else if (l && l.charAt(0) !== '#') segs++
    })
    push('OK', 'HLS playlist', (vars > 0 ? 'Master playlist with ' + vars + ' variant(s)' : 'Media playlist with ' + segs + ' segment(s)') + (endList ? ' · VOD/ENDLIST' : ' · live/sliding window') + (maps > 0 ? ' · fMP4 map' : ''))
    if (!drmDone) {
      if (keysFound > 0 && keyMethod && keyMethod.toUpperCase() !== 'NONE') push('WARN', 'DRM / keys', 'Playlist uses #EXT-X-KEY METHOD=' + keyMethod + ' — encrypted HLS; recording/download blocked, playback may need the key server.')
      else push('OK', 'DRM / keys', 'Clear HLS playlist (no EXT-X-KEY / license) — free stream; DVR/download should work.')
    }
    return checks
  }).catch(function (err) {
    push('FAIL', 'HTTP', 'Browser fetch failed (' + String(err && err.message || err) + '). This is often CORS or a network/TLS error; DNS/TLS/HTTP status can be inspected on Windows desktop.')
    return checks
  })
}
function tp2RunDiagnostics(meta) {
  var payload = tp2SourcePayload(meta)
  tp2Log('diagnostics', 'Checking ' + payload.channelName + ' · ' + payload.source + ' · ' + (payload.url ? (function () { try { return new URL(payload.url).host } catch (e) { return 'invalid URL' } })() : 'no URL'))
  if (tpIsDesktop() && window.vistaarDesktop && typeof window.vistaarDesktop.diagnose === 'function') {
    return Promise.resolve(window.vistaarDesktop.diagnose(payload)).then(function (res) {
      if (res && Array.isArray(res.checks) && res.checks.length) return res.checks
      return tp2JsDiagnose(payload)
    }).catch(function () { return tp2JsDiagnose(payload) })
  }
  return tp2JsDiagnose(payload)
}

function tp2CopyText(text) {
  return new Promise(function (resolve) {
    try {
      if (window.AndroidTV && typeof window.AndroidTV.copyToClipboard === 'function') {
        window.AndroidTV.copyToClipboard(String(text || ''))
        resolve(true); return
      }
    } catch (e) { /* ignore */ }
    try {
      if (window.vistaarDesktop && typeof window.vistaarDesktop.copyText === 'function') {
        Promise.resolve(window.vistaarDesktop.copyText(String(text || ''))).then(function (ok) { resolve(!!ok) }).catch(function () { resolve(tp2CopyFallback(text)) })
        return
      }
    } catch (e) { /* ignore */ }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        Promise.resolve(navigator.clipboard.writeText(String(text || ''))).then(function () { resolve(true) }).catch(function () { resolve(tp2CopyFallback(text)) })
        return
      }
    } catch (e) { /* ignore */ }
    resolve(tp2CopyFallback(text))
  })
}
function tp2CopyFallback(text) {
  try {
    var ta = document.createElement('textarea')
    ta.value = String(text || '')
    ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0'
    document.body.appendChild(ta)
    ta.focus(); ta.select()
    var ok = false
    try { ok = document.execCommand('copy') } catch (e) { ok = false }
    document.body.removeChild(ta)
    return ok
  } catch (e) { return false }
}

var tp2DiagReturn = null
var tp2DiagTargetId = ''
var tpLastDiagId = ''
function tp2OpenDiagnostics(id) {
  try {
    var app = window.__v && window.__v.App
    if (app && app.name !== 'vsdiagnostics') tp2DiagReturn = { name: app.name || 'home', params: app.params ? JSON.parse(JSON.stringify(app.params)) : undefined, id: (app.params && app.params.id) || '' }
  } catch (e) { tp2DiagReturn = null }
  var chosen = id || (tp2DiagReturn && tp2DiagReturn.id) || tpCurrentId || ''
  tp2DiagTargetId = String(chosen)
  if (chosen) tpLastDiagId = String(chosen)
  try { window.__v.App.go('vsdiagnostics', { id: tp2DiagTargetId || tpCurrentId || '' }) } catch (e) { /* ignore */ }
}
function tp2ResolveDiagMeta(params) {
  var id = params && params.id ? String(params.id) : (tp2DiagTargetId || tpCurrentId || tpLastDiagId || '')
  var m = id ? tpFindMeta(id) : null
  if (!m) {
    var list = tpLiveMetas()
    if (list.length) m = list[0]
  }
  return m
}
function diagnosticsScreen(params) {
  tp2EnsureStyle()
  scEnsureStyle()
  slCloseModal(false)
  var meta = tp2ResolveDiagMeta(params)
  var root = document.createElement('div')
  root.className = 'screen vs-diag-screen'
  root.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="vsDiagBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(famTr('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(famTr('Playback diagnostics')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-diag-scroll">' +
      '<div class="vs-diag-top"><div><div class="vs-diag-ch" id="vsDiagCh"></div><div class="vs-diag-sub">' + scEsc(famTr("Why isn't this channel playing? HTTP status, DNS/TLS, DRM keys and logs")) + '</div></div>' +
        '<div class="vs-diag-btn primary" data-f role="button" id="vsDiagRun">' + scEsc(famTr('Run again')) + '</div>' +
        '<div class="vs-diag-btn" data-f role="button" id="vsDiagCopy">' + scEsc(famTr('Copy logs')) + '</div></div>' +
      '<div id="vsDiagList"></div>' +
      '<div class="vs-diag-logs" id="vsDiagLogs"></div>' +
    '</div>'
  var list = root.querySelector('#vsDiagList')
  var logsEl = root.querySelector('#vsDiagLogs')
  var chEl = root.querySelector('#vsDiagCh')
  var reportText = ''
  var running = false
  function statusClass(st) { st = String(st || '').toUpperCase(); if (st === 'OK') return 'ok'; if (st === 'FAIL') return 'fail'; if (st === 'WARN') return 'warn'; return 'info' }
  function renderChecks(checks) {
    var html = ''
    ;(checks || []).forEach(function (c) {
      html += '<div class="vs-diag-card"><div class="vs-diag-badge ' + statusClass(c.status) + '">' + scEsc(c.status || 'INFO') + '</div>' +
        '<div><div class="vs-diag-label">' + scEsc(famTr(c.label || '')) + '</div><div class="vs-diag-detail">' + scEsc(c.detail || '') + '</div></div></div>'
    })
    list.innerHTML = html || '<div class="vs-diag-empty">' + scEsc(famTr('No diagnostics data.')) + '</div>'
    try { famI18nApply(list) } catch (e) { /* ignore */ }
  }
  function buildReport(checks) {
    var lines = ['Lucifer AstraX diagnostics', 'Channel: ' + (meta ? meta.name : '—'), 'Time: ' + new Date().toISOString(), '']
    ;(checks || []).forEach(function (c) { lines.push('[' + c.status + '] ' + famTr(c.label || '') + ': ' + (c.detail || '')) })
    lines.push('', '--- Playback logs ---', tp2LogsText())
    reportText = lines.join('\n')
    logsEl.textContent = reportText
  }
  function run() {
    if (running) return
    running = true
    if (!meta) {
      chEl.textContent = famTr('No channel selected')
      list.innerHTML = '<div class="vs-diag-empty">' + scEsc(famTr('Open a channel and try Diagnose from the player or Playback diagnostics from Settings.')) + '</div>'
      logsEl.textContent = tp2LogsText()
      running = false
      return
    }
    chEl.textContent = meta.name + '  ·  ' + (meta.category || '') + (meta.quality ? ' · ' + meta.quality : '')
    list.innerHTML = '<div class="vs-diag-card"><div class="vs-diag-badge info">…</div><div><div class="vs-diag-label">' + scEsc(famTr('Running diagnostics…')) + '</div><div class="vs-diag-detail">' + scEsc(famTr('Checking HTTP, DNS/TLS, DRM keys and playlist…')) + '</div></div></div>'
    logsEl.textContent = tp2LogsText()
    tp2RunDiagnostics(meta).then(function (checks) {
      running = false
      if (!document.body.contains(root)) return
      renderChecks(checks)
      buildReport(checks)
    }).catch(function (err) {
      running = false
      if (!document.body.contains(root)) return
      var checks = [{ status: 'FAIL', label: 'Diagnostics', detail: String(err && err.message || err) }]
      renderChecks(checks); buildReport(checks)
    })
  }
  function goBack() {
    var ret = tp2DiagReturn
    if (ret && ret.name === 'player' && meta) {
      // Resume the channel cleanly.
      var from = ret.params && ret.params.from ? ret.params.from : { name: 'home', params: {} }
      tpPlayMeta(meta, { from: from })
      return
    }
    if (ret && ret.name && ret.name !== 'vsdiagnostics') {
      try { window.__v.App.go(ret.name, ret.params || undefined); return } catch (e) { /* ignore */ }
    }
    try { window.__v.App.go('settings') } catch (e) { /* ignore */ }
  }
  root.querySelector('#vsDiagBack').addEventListener('click', goBack)
  root.querySelector('#vsDiagRun').addEventListener('click', run)
  root.querySelector('#vsDiagCopy').addEventListener('click', function () {
    tp2CopyText(reportText || tp2LogsText()).then(function (ok) { toast(ok ? famTr('Logs copied') : famTr('Copy failed')) })
  })
  var screen = {
    el: root,
    mount: function () {
      tp2EnsureStyle()
      run()
      setTimeout(function () { try { var b = root.querySelector('#vsDiagRun'); if (b && window.__v && window.__v.focus) window.__v.focus(b) } catch (e) { /* ignore */ } }, 50)
    },
    unmount: function () {},
    onBack: function () { goBack(); return true },
    onKey: function () { return false },
  }
  return screen
}

/* ---------------- Desktop VOD download ---------------- */
var tpDownload = { active: false, id: '', name: '', percent: 0 }
var tp2DownloadFolder = { path: '', defaultPath: '', custom: false, loaded: false }
function tp2DownloadFolderDesc() {
  var p = tp2DownloadFolder.path || tp2DownloadFolder.defaultPath || ''
  return p ? ('Downloaded movies are saved in: ' + p + ' — click to choose another folder.') : 'Choose where downloaded movies are saved.'
}
function tp2ApplyDownloadFolderInfo(r) {
  if (!r || !r.path) return
  tp2DownloadFolder.path = String(r.path)
  tp2DownloadFolder.defaultPath = String(r.defaultPath || '')
  tp2DownloadFolder.custom = !!r.custom
  tp2DownloadFolder.loaded = true
}
function tp2LoadDownloadFolder() {
  if (!tpIsDesktop() || !window.vistaarDesktop || !window.vistaarDesktop.getDownloadFolder) return
  try {
    Promise.resolve(window.vistaarDesktop.getDownloadFolder()).then(function (r) {
      if (!r || !r.path) return
      var wasLoaded = tp2DownloadFolder.loaded
      tp2ApplyDownloadFolderInfo(r)
      if (!wasLoaded && document.querySelector('.screen.vs-tvpro-screen [data-tpkey="downloadFolder"]')) {
        tpFocusKey = 'downloadFolder'
        try { tpRenderScreen() } catch (e) { /* ignore */ }
      }
    }).catch(function () { /* ignore */ })
  } catch (e) { /* ignore */ }
}
function tp2OnDownloadEvent(ev) {
  if (!ev || !ev.id || ev.id !== tpDownload.id) return
  if (ev.status === 'progress') {
    tpDownload.percent = Number(ev.percent) || 0
    return
  }
  var wasActive = tpDownload.active
  tpDownload.active = false
  tpDownload.id = ''
  tpDownload.percent = 0
  if (ev.status === 'done') toast(famTr('Downloaded') + ': ' + (ev.filename || ev.path || ''))
  else if (ev.status === 'cancelled') toast(famTr('Download cancelled'))
  else if (ev.status === 'error') toast(famTr('Download failed') + ': ' + (ev.message || ''))
  if (wasActive) tp2SyncExtraHud(true)
}
function tpDownloadVod() {
  if (!tpIsDesktop()) { toast(famTr('VOD download is available on Windows desktop (use phone Downloads for VOD)')); return }
  if (tpDownload.active) {
    try { window.vistaarDesktop.downloadCancel(tpDownload.id) } catch (e) { /* ignore */ }
    toast(famTr('Cancelling download…'))
    return
  }
  var meta = tpCurrentMeta()
  if (!meta || !tp2Downloadable(meta)) { toast(famTr('Download is only available for VOD titles')); return }
  var p = tp2SourcePayload(meta)
  var why = tp2Restriction(p)
  if (why) { tp2Log('download', 'Refused: ' + why); toast(famTr(why)); return }
  tp2Log('download', 'Start VOD download: ' + meta.name + ' host=' + (function () { try { return new URL(p.url).host } catch (e) { return '?' } })())
  try {
    Promise.resolve(window.vistaarDesktop.downloadStart({ url: p.url, name: meta.name, headers: p.headers, clearKeys: p.clearKeys, licenseUrl: p.licenseUrl, dash: p.dash })).then(function (res) {
      if (!res || !res.ok) { toast(famTr('Download failed') + ': ' + ((res && res.error) || '')); return }
      tpDownload.active = true; tpDownload.id = res.id; tpDownload.name = meta.name; tpDownload.percent = 0
      toast(famTr('Download started') + ': ' + meta.name)
      tp2SyncExtraHud(true)
    }).catch(function (e) { toast(famTr('Download failed') + ': ' + String(e && e.message || e)) })
  } catch (e) { toast(famTr('Download failed')); }
}

/* ---------------- HUD additions (Diagnose + Download) ---------------- */
var TP2_ICON_INFO = 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z'
var TP2_ICON_DL = 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z'
function tp2EnsureExtraHudButtons() {
  if (typeof isPlayer !== 'function' || !isPlayer()) return
  var ctl = document.querySelector('.screen.player .ctl, .screen.player .hud .ctl')
  if (!ctl || typeof pbMakeHudBtn !== 'function') return
  if (!ctl.querySelector('[data-tp-hud="diag"]')) {
    var bd = pbMakeHudBtn(TP2_ICON_INFO, famTr('Diagnose'), function () {
      var m = tpCurrentMeta()
      tp2OpenDiagnostics(m ? m.id : null)
    })
    bd.setAttribute('data-tp-hud', 'diag'); bd.setAttribute('title', famTr('Diagnose'))
    ctl.appendChild(bd)
  }
  if (tpIsDesktop() && !ctl.querySelector('[data-tp-hud="download"]')) {
    var bdl = pbMakeHudBtn(TP2_ICON_DL, famTr('Download'), function () { tpDownloadVod() })
    bdl.setAttribute('data-tp-hud', 'download'); bdl.setAttribute('title', famTr('Download VOD'))
    ctl.appendChild(bdl)
  }
}
function tp2SyncExtraHud(force) {
  try {
    var ctl = document.querySelector('.screen.player .ctl, .screen.player .hud .ctl')
    if (!ctl) return
    var dl = ctl.querySelector('[data-tp-hud="download"]')
    if (dl) {
      var meta = tpCurrentMeta()
      var show = tpIsDesktop() && ((meta && tp2Downloadable(meta)) || tpDownload.active)
      dl.style.display = show ? '' : 'none'
      var lbl = dl.querySelector('.vs-pb-lbl')
      var txt = tpDownload.active ? (famTr('Downloading') + (tpDownload.percent ? ' ' + tpDownload.percent + '%' : '…')) : famTr('Download')
      if (lbl && lbl.textContent !== txt) lbl.textContent = txt
      dl.classList.toggle('vs-rec-on', !!tpDownload.active)
    }
  } catch (e) { /* ignore */ }
}

/* ---------------- Extra controls rows + actions ---------------- */
var tp2BaseRenderScreen = tpRenderScreen
var tp2BaseRunRowAction = tpRunRowAction
function tp2RowHtml(key, label, desc, value, toggleOn) {
  var valueHtml = value != null ? '<div class="vs-fam-rowval">' + scEsc(value) + '</div>' : ''
  var toggle = toggleOn != null ? '<div class="vs-fam-toggle' + (toggleOn ? ' on' : '') + '"></div>' : ''
  return '<div class="vs-fam-row" data-f role="button" data-tpact="' + key + '" data-tpkey="' + key + '"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr(label)) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr(desc)) + '</div></div>' + valueHtml + toggle + '</div>'
}
function tp2AppendExtraRows() {
  var host = document.querySelector('.screen.vs-tvpro-screen .vs-fam-sec')
  if (!host || host.querySelector('[data-tp2-extra]')) return
  var h = '<div data-tp2-extra="1">'
  h += tp2RowHtml('updateChannel', 'Update channel', 'Stable releases or beta pre-release builds (beta uses updates/beta.json)', famTr(tpPrefs.updateChannel === 'beta' ? 'Beta' : 'Stable'))
  h += tp2RowHtml('highContrast', 'High contrast', 'Stronger colors, pure black/white text and brighter accents', null, !!tpPrefs.highContrast)
  h += tp2RowHtml('largeText', 'Larger text', 'Scale text and menus by about 120% for easier reading', null, !!tpPrefs.largeText)
  h += tp2RowHtml('captionsDefault', 'Captions on by default', 'Automatically show available subtitles in the player', null, !!tpPrefs.captionsDefault)
  if (tpIsDesktop()) {
    var tl = tpPrefs.recordTimer === 15 ? '15 min' : (tpPrefs.recordTimer === 30 ? '30 min' : (tpPrefs.recordTimer === 60 ? '60 min' : famTr('Off')))
    h += tp2RowHtml('recordTimer', 'DVR recording timer', 'Automatically stop recording after the chosen duration', famTr(tl))
    h += tp2RowHtml('downloadFolder', 'Download folder', tp2DownloadFolderDesc(), famTr(tp2DownloadFolder.custom ? 'Custom' : 'Default'))
    if (tp2DownloadFolder.custom) h += tp2RowHtml('resetDownloadFolder', 'Reset download folder', 'Return to the default Downloads\\Lucifer AstraX folder', famTr('Reset'))
    h += tp2RowHtml('openDownloads', 'Open downloads folder', 'Show downloaded VOD files in Explorer', famTr('Downloads'))
  }
  h += tp2RowHtml('diagnose', 'Diagnostics', "Why isn't this channel playing? HTTP status, DNS/TLS, DRM keys and copyable logs", famTr('Run'))
  h += '</div>'
  host.insertAdjacentHTML('beforeend', h)
  try { famI18nApply(host) } catch (e) { /* ignore */ }
}
tpRenderScreen = function () {
  tp2BaseRenderScreen()
  tp2EnsureStyle()
  tp2AppendExtraRows()
}
tpRunRowAction = function (key) {
  if (key === 'updateChannel') {
    tp2SetUpdateChannel(tpPrefs.updateChannel === 'beta' ? 'stable' : 'beta')
    tpFocusKey = key
    tpRenderScreen()
    toast(famTr('Update channel') + ': ' + tp2UpdateChannelLabel())
    return
  }
  if (key === 'highContrast' || key === 'largeText' || key === 'captionsDefault') {
    tpPrefs[key] = !tpPrefs[key]
    tpSavePrefs()
    tp2ApplyAccess()
    tpFocusKey = key
    tpRenderScreen()
    return
  }
  if (key === 'recordTimer') {
    var opts = [0, 15, 30, 60]
    var idx = opts.indexOf(tpPrefs.recordTimer)
    tpPrefs.recordTimer = opts[(idx + 1) % opts.length]
    tpRecordDeadline = 0
    tpSavePrefs()
    tpFocusKey = key
    tpRenderScreen()
    return
  }
  if (key === 'downloadFolder') {
    if (!tpIsDesktop() || !window.vistaarDesktop || !window.vistaarDesktop.chooseDownloadFolder) return
    try {
      Promise.resolve(window.vistaarDesktop.chooseDownloadFolder()).then(function (res) {
        if (!res || res.canceled) return
        if (!res.ok) { toast(famTr('Could not set download folder') + (res.error ? ': ' + res.error : '')); return }
        tp2ApplyDownloadFolderInfo(res)
        tpFocusKey = 'downloadFolder'
        tpRenderScreen()
        toast(famTr('Download folder changed') + ': ' + res.path)
      }).catch(function (e) { toast(famTr('Could not set download folder') + ': ' + String(e && e.message || e)) })
    } catch (e) { /* ignore */ }
    return
  }
  if (key === 'resetDownloadFolder') {
    if (!tpIsDesktop() || !window.vistaarDesktop || !window.vistaarDesktop.resetDownloadFolder) return
    try {
      Promise.resolve(window.vistaarDesktop.resetDownloadFolder()).then(function (res) {
        if (!res || !res.ok) { toast(famTr('Could not reset download folder')); return }
        tp2ApplyDownloadFolderInfo(res)
        tpFocusKey = 'downloadFolder'
        tpRenderScreen()
        toast(famTr('Download folder reset') + ': ' + res.path)
      }).catch(function () { toast(famTr('Could not reset download folder')) })
    } catch (e) { /* ignore */ }
    return
  }
  if (key === 'openDownloads') {
    if (tpIsDesktop() && window.vistaarDesktop && window.vistaarDesktop.openDownloadsFolder) Promise.resolve(window.vistaarDesktop.openDownloadsFolder()).catch(function () {})
    return
  }
  if (key === 'diagnose') { tp2OpenDiagnostics(null); return }
  return tp2BaseRunRowAction(key)
}

/* ---------------- Settings row for Diagnostics ---------------- */
var tp2BaseEnsureSettingsRows = tpEnsureSettingsRows
function tp2EnsureDiagSettingsRow() {
  var main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen, .screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-tvpro-screen, .screen.vs-diag-screen')) return
  var rowsHost = main.lastElementChild
  if (!rowsHost) return
  var tpRow = rowsHost.querySelector('[data-vs-tprow]') || rowsHost.querySelector('[data-vs-tvpro-row]')
  if (!tpRow) return
  // Refresh the TV & Desktop Controls description to mention the new options.
  var ds = tpRow.querySelector('.ds')
  if (ds) {
    var desc = 'Quick zapping, voice search, Watch Next, decoder, mini player, PiP, accessibility, updates and recording'
    if (ds.textContent !== desc) ds.textContent = desc
  }
  var row = rowsHost.querySelector('[data-vs-diag-row]')
  if (!row) {
    row = tpRow.cloneNode(true)
    row.setAttribute('data-vs-diag-row', '1')
    row.removeAttribute('data-vs-tprow'); row.removeAttribute('data-vs-tvpro-row')
    row.setAttribute('data-f', ''); row.classList.remove('focus', 'on')
    var lb = row.querySelector('.lb'); var dd = row.querySelector('.ds'); var val = ensureRowValue(row, false)
    if (lb) lb.textContent = 'Diagnostics'
    if (dd) dd.textContent = "Why isn't a channel playing? HTTP status, DNS/TLS, DRM keys and copyable logs"
    var m = tpCurrentMeta() || tpLastDiagId ? tpFindMeta(tpCurrentMeta() && tpCurrentMeta().id || tpLastDiagId) : null
    if (!m) m = tpLiveMetas()[0] || null
    val.textContent = m ? m.name : 'Run'
    row.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); tp2OpenDiagnostics(null) })
    tpRow.parentNode.insertBefore(row, tpRow.nextSibling)
  }
  try { famI18nApply(row) } catch (e) { /* ignore */ }
}
window.__luciferTvPro.ensureSettingsRows = function () { tp2BaseEnsureSettingsRows(); tp2EnsureDiagSettingsRow() }
window.__luciferTvPro.refreshSettingsRows = function () { try { tp2BaseEnsureSettingsRows(); tp2EnsureDiagSettingsRow() } catch (e) { /* ignore */ } }

/* ---------------- DVR timer + init ---------------- */
var tpRecordDeadline = 0
function tp2Tick() {
  try { tp2InstallHooks() } catch (e) { /* ignore */ }
  try { tp2SyncExtraHud(false) } catch (e) { /* ignore */ }
  try { var appNow = window.__v && window.__v.App; if (appNow && appNow.name === 'player' && appNow.params && appNow.params.id) tpLastDiagId = String(appNow.params.id) } catch (e) { /* ignore */ }
  try {
    if (tpRecording) {
      if (tpPrefs.recordTimer > 0) {
        if (!tpRecordDeadline) tpRecordDeadline = Date.now() + tpPrefs.recordTimer * 60000
        if (Date.now() >= tpRecordDeadline) {
          tpRecordDeadline = 0
          tpStopRecording(true)
          toast(famTr('DVR recording timer finished') + ' · ' + tpPrefs.recordTimer + ' min')
        }
      } else tpRecordDeadline = 0
    } else tpRecordDeadline = 0
  } catch (e) { /* ignore */ }
}
var tp2BaseEnsureHudButtons = tpEnsureHudButtons
tpEnsureHudButtons = function () {
  tp2BaseEnsureHudButtons()
  tp2EnsureExtraHudButtons()
}
function tp2Init() {
  tp2EnsureStyle()
  tp2ApplyAccess()
  tp2LoadDownloadFolder()
  try { localStorage.setItem(TP2_UPD_KEY, tpPrefs.updateChannel) } catch (e) { /* ignore */ }
  if (tpIsDesktop() && window.vistaarDesktop) {
    try { if (window.vistaarDesktop.setUpdateChannel) Promise.resolve(window.vistaarDesktop.setUpdateChannel(tpPrefs.updateChannel)).catch(function () {}) } catch (e) { /* ignore */ }
    try { if (window.vistaarDesktop.onDownloadEvent) window.vistaarDesktop.onDownloadEvent(tp2OnDownloadEvent) } catch (e) { /* ignore */ }
  }
  try {
    whenApp(function () {
      var app = window.__v && window.__v.App
      if (!app) return
      if (!app.__vsDiagRegistered) {
        app.register('vsdiagnostics', diagnosticsScreen)
        app.__vsDiagRegistered = true
      }
    })
  } catch (e) { /* ignore */ }
  tp2InstallHooks()
  setInterval(tp2Tick, 500)
  setTimeout(tp2Tick, 400)
}
window.__luciferTvPro.captionsDefault = function () { return !!tpPrefs.captionsDefault }
window.__luciferTvPro.openDiagnostics = tp2OpenDiagnostics
window.__luciferTvPro.updateChannel = function () { return tpPrefs.updateChannel }
window.__luciferTvPro.setUpdateChannel = tp2SetUpdateChannel
window.__luciferTvPro.downloadVod = tpDownloadVod
window.__luciferTvPro.downloadState = function () { return { active: tpDownload.active, id: tpDownload.id, name: tpDownload.name, percent: tpDownload.percent } }
window.__luciferDiag = { open: tp2OpenDiagnostics, logs: tp2LogsText, _logs: TP2_LOGS }
tp2Init()

  /* LUCIFER_TVPRO_END */

  /* ------------------------------------------------------------------ *
   *  Register desktop screens once the patched TV app is ready
   * ------------------------------------------------------------------ */
  function whenApp(cb) {
    let tries = 0
    const tick = () => {
      if (window.__v && window.__v.App && window.__v.App.register) { cb(); return }
      if (++tries > 300) return
      setTimeout(tick, 100)
    }
    tick()
  }
  whenApp(() => {
    try { initSourceManager() } catch { /* source manager stays on the built-in dialog */ }
    if (!window.__v.App.__vsRegistered) {
      window.__v.App.register('vsviewall', viewAllScreen)
      window.__v.App.register('vsappearance', appearanceScreen)
      window.__v.App.__vsRegistered = true
    }
    if (!window.__v.App.__vsGoWrapped) {
      const appObj = window.__v.App
      const originalGo = appObj.go
      appObj.go = function () {
        const result = originalGo.apply(this, arguments)
        // Full-screen routes own their internal scrollers; reset any leftover
        // document scroll (for example after scrolling Settings to a low row)
        // so overlays like the Quick Guide never open clipped at the top.
        try { window.scrollTo(0, 0) } catch { /* ignore */ }
        try { runAugment() } catch { /* annotation only */ }
        if (arguments[0] === 'settings') {
          // Overlay rows are inserted before the base "Refresh channels" row;
          // move initial focus to the first Settings row (Appearance) too.
          setTimeout(focusFirstSettingsRow, 60)
          setTimeout(focusFirstSettingsRow, 180)
        }
        return result
      }
      appObj.__vsGoWrapped = true
    }
    // A cheap, bounded observer for preview selection and player lifecycle.
    setInterval(() => {
      try { if (isBrowse()) ensurePreviewFav() } catch {}
      try { if (isPlayer()) initPlayer() } catch {}
      try { updatePlayerSeek() } catch {}
    }, 500)
    queue()
  })

  // Observe screen content changes (Home rows, Settings redraws, player mount).
  new MutationObserver(() => { if (!augmenting) queue() }).observe(document.documentElement, { childList: true, subtree: true })
  setTimeout(queue, 0); setTimeout(queue, 800)

  // Refresh playlist / StreamBox sources automatically on every app launch,
  // reinstall or foreground open so nobody has to open Settings -> Refresh
  // StreamBox by hand. The cached catalogue stays visible while this runs and
  // is used as fallback when every provider is offline.
  const launchSourceRefresh = window.__vsAutoRefresh = { started: false, done: false, error: '' }
  function startLaunchSourceRefresh() {
    if (launchSourceRefresh.started) return
    const v = window.__v
    const Bt = v && v.Free
    if (!Bt || typeof Bt.load !== 'function') { setTimeout(startLaunchSourceRefresh, 400); return }
    launchSourceRefresh.started = true
    let waited = 0
    const run = () => {
      if (Bt.loading) {
        if (waited < 40000) { waited += 250; setTimeout(run, 250); return }
        // Initial load is unusually slow; retry later instead of piling on.
        waited = 0; setTimeout(run, 5000); return
      }
      const beforeChannels = Array.isArray(Bt.channels) ? Bt.channels.length : 0
      const finish = () => {
        launchSourceRefresh.done = true
        try {
          const afterChannels = Array.isArray(Bt.channels) ? Bt.channels.length : 0
          const delta = afterChannels - beforeChannels
          // A zero baseline means this forced refresh was also the first
          // catalogue load (fresh install / cold profile) - not an update.
          launchSourceRefresh.delta = beforeChannels > 0 ? delta : 0
          if (beforeChannels > 0 && delta !== 0) toast('Sources refreshed \u00b7 ' + (delta > 0 ? '+' : '') + delta + ' channels')
        } catch (e) { /* ignore */ }
        try { if (v.Catalog && typeof v.Catalog.start === 'function') v.Catalog.start(false) } catch (e) { /* ignore */ }
        try { updateSourceLabels() } catch (e) { /* ignore */ }
        try { if (srcUi && srcUi.refresh) srcUi.refresh() } catch (e) { /* ignore */ }
        try { window.dispatchEvent(new CustomEvent('vs-sources-refreshed')) } catch (e) { /* ignore */ }
      }
      try {
        const api = window.__vistaarSourceApi
        if (api && typeof api.reload === 'function') api.reload(finish)
        else Bt.load(true, finish)
      } catch (e) { launchSourceRefresh.error = String((e && e.message) || e); launchSourceRefresh.done = true }
    }
    setTimeout(run, 350)
  }
  setTimeout(startLaunchSourceRefresh, 900)

  window.__vsDebug = {
    queue, ensureViewAll, ensureSettingsExtras, ensurePreviewFav, initPlayer, sectionFromTitle, isTV,
    prefs: () => prefs,
    setPrefs: (next) => savePrefs(next || {}),
    sources: () => ({ key: SOURCES_KEY, stored: (() => { try { return localStorage.getItem(SOURCES_KEY) } catch { return null } })(), live: readSourceList() }),
    openSources: (after) => openSourceManager(after),
    glass: () => ({
      enabled: !!prefs.glass,
      blur: prefs.glassBlur,
      intensity: prefs.glassIntensity,
      liquid: prefs.glassLiquid,
      supported: glassBackdropSupported,
      lowPower: glassLowPower,
      level: glassPerfLevel,
      measuredFps: glassLastFps,
      effectivePx: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vs-glass-blur')) || 0,
    }),
    setGlassPerf: (level) => {
      glassPerfLevel = ['normal', 'lite', 'fallback'].includes(level) ? level : 'normal'
      applyGlass()
      refreshAppearanceRows()
    },
    resetPrefs: () => {
      prefs = Object.assign({}, DEFAULT_PREFS)
      glassPerfLevel = 'normal'
      glassProbed = false
      glassLastFps = 0
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch {}
      applyAppearance()
      refreshAppearanceRows()
    },
  }

  /* LUCIFER_ASTRA_PLAYER_BEGIN */
/* ------------------------------------------------------------------ *
 *  Lucifer AstraX — Unified Premium Media Player (shared TV/Desktop UI)
 *  Reference-faithful shell for Windows desktop + Android TV web shell +
 *  LG webOS + Samsung Tizen. Works with the compiled TV player engine
 *  (HLS.js / Shaka / native video) and the existing playback plumbing.
 * ------------------------------------------------------------------ */
;(function () {
  if (window.__astraPlayerUIInstalled) return
  window.__astraPlayerUIInstalled = true

  var AP_SUB_STYLE_DEFAULT = {
    font: 'Default', size: 28, bold: false,
    color: '#ffffff', textOpacity: 100,
    bgColor: '#000000', bgOpacity: 65,
    outline: true, outlineColor: '#000000', outlineOpacity: 100,
    shadow: false, bottomOffset: 36, delayMs: 0,
  }
  var AP_FONTS = {
    'Default': 'inherit',
    'Sans Serif': '"Segoe UI","Nimbus Sans",Arial,sans-serif',
    'Serif': 'Georgia,"Times New Roman",serif',
    'Monospace': '"Roboto Mono",Consolas,monospace',
    'Rounded': '"SF Pro Rounded","Arial Rounded MT Bold",Verdana,sans-serif',
  }
  var AP_COLORS = ['#ffffff', '#ffd21f', '#26d9ff', '#ff5a6e', '#3cf28a', '#b06bff', '#ff8a2a', '#38f2b3', '#3d8bff', '#000000']
  var AP_ASPECT_OPTIONS = [
    { id: 'stretch', label: 'Stretch', desc: 'Fill the screen, allow aspect-ratio distortion' },
    { id: 'fit', label: 'Fit', desc: 'Show the whole picture with letterboxing' },
    { id: 'zoom', label: 'Zoom', desc: 'Preserve aspect ratio, crop excess edges' },
    { id: 'wide', label: 'Wide', desc: '21:9 cinema frame with wider crop' },
  ]
  var AP_SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
  var AP_ICON = {
    group: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
    external: 'M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
    pip: 'M19 11h-8v6h8v-6zm4 8V5c0-1.1-.9-2-2-2H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.98h18v14.04z',
    full: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
    close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    play: 'M8 5v14l11-7z',
    pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
    aspect: 'M19 4H5c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H5V6h14v12zM15 9h-2v2h2V9zm-4 4H9v-2h2v2z',
    speed: 'M20.38 8.57l-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44zm-9.79 6.84a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z',
    cc: 'M19 4H5c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1c0 .55-.45 1-1 1H7c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1c0 .55-.45 1-1 1h-3c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1z',
    audio: 'M18.2 1H9.8C8.81 1 8 1.81 8 2.8v14.4c0 .99.81 1.8 1.8 1.8h8.4c.99 0 1.8-.81 1.8-1.8V2.8c0-.99-.81-1.8-1.8-1.8zM18 17H10V3h8v14zM14 4c-1.1 0-2 .89-2 2s.9 2 2 2 2-.89 2-2-.9-2-2-2zm0 8c-1.1 0-2 .89-2 2s.9 2 2 2 2-.89 2-2-.9-2-2-2zM6 5H4v16c0 1.1.89 2 2 2h10v-2H6V5z',
    cloud: 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z',
    info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
    check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
    chevron: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
    arrowLeft: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  }

  var ap = {
    player: null, hud: null, shell: null, panelHost: null, subEl: null, panel: null,
    built: false, tickBind: false, panelReturnFocus: null, hideTimer: 0,
    subLang: null, subAppliedTrackKey: '', subLastText: '', subShown: false,
    subReloadTick: 0, volumeDragging: false, draggingSeek: false, lastClickAt: 0,
    lastVolumeToast: 0, tvFocus: [], tvFocusIdx: -1, tvFocusKey: '', handledKeyup: {},
    switcher: null, party: null, externalBusy: false, sheetBusy: false,
  }

  function apCls(el, name, on) { if (!el) return; if (on) el.classList.add(name); else el.classList.remove(name) }
  function apEl(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e }
  function apSvg(path, size) { return svgIcon(path, size) }
  function apPad2(n) { n = String(Math.floor(Number(n) || 0)); return n.length < 2 ? '0' + n : n }
  function apFmt(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0))
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
    return (h > 0 ? h + ':' + apPad2(m) : String(m)) + ':' + apPad2(s)
  }
  function apFmtTime(ms) {
    try { var d = new Date(Number(ms)); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) } catch (e) { return '' }
  }
  function apClamp(v, a, b) { return Math.max(a, Math.min(b, v)) }
  function apLang(code) { try { return typeof pbLangName === 'function' ? pbLangName(code || '') : String(code || '') } catch (e) { return String(code || '') } }
  function apHexToRgba(hex, alpha) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
    if (!m) return 'rgba(255,255,255,' + alpha + ')'
    var n = parseInt(m[1], 16)
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')'
  }
  function apHostOf(url) {
    try { return new URL(String(url || '')).host || '' } catch (e) { return '' }
  }

  /* ------------------------------------------------------------------ *
   *  CSS
   * ------------------------------------------------------------------ */
  function apEnsureCss() {
    if (document.getElementById('vs-astra-player-style')) return
    var st = document.createElement('style')
    st.id = 'vs-astra-player-style'
    st.textContent = [
      /* Hide the old compiled/overlay player HUD contents; the unified shell replaces them. */
      '.screen.player .hud > .grad,.screen.player .hud > .close,.screen.player .hud > .vs-keys,.screen.player .hud > .vs-ap{display:none}',
      '.screen.player .hud .info,.screen.player .hud .ctl,.screen.player .hud .vs-seekwrap,.screen.player .hud > .btn{display:none!important}',
      '.screen.player .hud > .vs-ap{display:block}',
      '.screen.player .hud{pointer-events:none!important}',
      '.screen.player .hud.vs-show .vs-ap,.screen.player .hud.vs-ap-panel-open .vs-ap{display:block!important}',
      '.screen.player .hud:not(.vs-show):not(.vs-ap-panel-open) .vs-ap{display:none!important}',
      'html.vs-tv .screen.player .hud.hide:not(.vs-show) .vs-ap{display:none!important}',
      'html.vs-tv .screen.player .hud.vs-ap-panel-open .vs-ap{display:block!important}',
      /* Shell */
      '.vs-ap{position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;font-family:"SF Pro Display","Segoe UI",Roboto,system-ui,sans-serif;color:#fff;z-index:5}',
      '.vs-ap *{box-sizing:border-box}',
      '.vs-ap button{font:inherit;color:inherit;background:none;border:0;outline:none;padding:0;cursor:pointer}',
      '.vs-ap-top{position:absolute;left:0;right:0;top:0;height:170px;background:linear-gradient(180deg,rgba(0,0,0,.56),rgba(0,0,0,.18) 55%,rgba(0,0,0,0));pointer-events:none}',
      '.vs-ap-actions{position:absolute;right:42px;top:26px;display:flex;align-items:center;gap:14px;pointer-events:auto}',
      '.vs-ap-circle{width:46px;height:46px;border-radius:50%;display:flex!important;align-items:center;justify-content:center;background:rgba(26,27,32,.78)!important;border:1px solid rgba(255,255,255,.10)!important;color:#fff!important;flex:none;transition:background .15s ease,transform .15s ease,box-shadow .15s ease}',
      '.vs-ap-circle:hover{background:rgba(48,49,56,.92)!important;transform:translateY(-1px)}',
      '.vs-ap-circle.is-active,.vs-ap-circle.vs-ap-focus{background:#e5326b!important;border-color:#e5326b!important;box-shadow:0 0 0 3px rgba(255,255,255,.92),0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-circle .ic,.vs-ap-btn .ic,.vs-ap-play .ic{display:flex;align-items:center;justify-content:center}',
      '.vs-ap-circle.is-disabled{opacity:.42}',
      '.vs-ap-bottom{position:absolute;left:0;right:0;bottom:0;padding:140px 46px 24px;background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.56) 46%,rgba(0,0,0,.9));pointer-events:none}',
      '.vs-ap-bottom>*{pointer-events:auto}',
      '.vs-ap-info{max-width:1500px;min-height:76px;margin-bottom:10px;text-shadow:0 2px 10px rgba(0,0,0,.65)}',
      '.vs-ap-title{font-size:31px;line-height:1.14;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:1450px}',
      '.vs-ap-meta{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-top:9px;font-size:18px;line-height:1.1;color:#f1f3f8}',
      '.vs-ap-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:5px;background:rgba(255,255,255,.12);font-weight:600;font-size:15px;color:#fff}',
      '.vs-ap-badge.hd{background:#1f9d55;color:#fff}.vs-ap-badge.live{background:#f02742;color:#fff;letter-spacing:.04em}',
      '.vs-ap-badge.q{background:#19c37d;color:#fff}.vs-ap-badge.src{background:rgba(255,255,255,.16)}',
      '.vs-ap-meta .dot{opacity:.5}',
      '.vs-ap-nownext{margin-top:7px;font-size:17px;line-height:1.25;color:#e8ebf2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600}',
      '.vs-ap-nownext b{color:#ff8a3d;font-weight:800;margin-right:6px;letter-spacing:.03em}.vs-ap-nownext .t{color:#c9cfdb;font-weight:500;margin-left:6px}',
      '.vs-ap-nownext .nx{margin-left:18px}',
      '.vs-ap-timeline{display:flex;align-items:center;gap:14px;height:24px;margin-bottom:8px}',
      '.vs-ap-seek{position:relative;flex:1;height:22px;display:flex;align-items:center;cursor:pointer;touch-action:none}',
      '.vs-ap-track{position:relative;width:100%;height:5px;border-radius:3px;background:rgba(255,255,255,.34);overflow:hidden}',
      '.vs-ap-fill{display:block;height:100%;width:0%;border-radius:3px;background:linear-gradient(90deg,#ff2d78 0%,#ff5b52 48%,#ffb43b 100%)}',
      '.vs-ap-knob{position:absolute;left:0;top:50%;width:15px;height:15px;margin:-7.5px 0 0 -7.5px;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.5);pointer-events:none;opacity:0;transition:opacity .12s,transform .12s}',
      '.vs-ap-seek:hover .vs-ap-knob,.vs-ap-seek.vs-dragging .vs-ap-knob,.vs-ap-seek.vs-ap-focus .vs-ap-knob{opacity:1}.vs-ap-seek.vs-dragging .vs-ap-knob{transform:scale(1.15)}',
      '.vs-ap-livebar{display:flex;align-items:center;gap:12px;font-size:16px;color:#e7eaf1;font-weight:600}',
      '.vs-ap-livepill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:5px;background:#ff2d55;color:#fff;font-size:15px;font-weight:800;letter-spacing:.05em}',
      '.vs-ap-livepill:before{content:"";width:7px;height:7px;border-radius:50%;background:#fff;display:inline-block}',
      '.vs-ap-controls{display:flex;align-items:center;justify-content:space-between;gap:24px;height:58px}',
      '.vs-ap-left{display:flex;align-items:center;gap:10px;flex:1;min-width:0}',
      '.vs-ap-right{display:flex;align-items:center;gap:12px;flex:none}',
      '.vs-ap-play{width:44px;height:44px;border-radius:50%;background:#ff2d6f!important;display:flex!important;align-items:center;justify-content:center;color:#fff!important;box-shadow:0 4px 16px rgba(255,45,111,.38);margin-right:4px;flex:none}',
      '.vs-ap-play:hover{background:#ff4581!important;transform:scale(1.04)}',
      '.vs-ap-btn{width:44px;height:44px;border-radius:50%;display:flex!important;align-items:center;justify-content:center;color:#fff!important;flex:none;transition:background .15s ease,transform .15s ease}',
      '.vs-ap-btn:hover{background:rgba(255,255,255,.16)!important}',
      '.vs-ap-btn.is-active{background:#7a2341!important;box-shadow:0 0 0 1px rgba(255,255,255,.2)}',
      '.vs-ap-btn.vs-ap-focus,.vs-ap-play.vs-ap-focus,.vs-ap-mute.vs-ap-focus,.vs-ap-volbar.vs-ap-focus{box-shadow:0 0 0 3px rgba(255,255,255,.95),0 0 0 6px rgba(229,50,107,.65)!important}',
      '.vs-ap-mute{width:40px;height:40px;display:flex!important;align-items:center;justify-content:center;color:#fff!important;position:relative}',
      '.vs-ap-volbar{position:relative;width:150px;height:28px;display:flex;align-items:center;cursor:pointer;touch-action:none}',
      '.vs-ap-voltrack{position:relative;width:100%;height:5px;border-radius:3px;background:rgba(255,255,255,.34);overflow:hidden}',
      '.vs-ap-volfill{display:block;height:100%;width:100%;border-radius:3px;background:linear-gradient(90deg,#ff2d78 0%,#ff5b52 48%,#ffb43b 100%)}',
      '.vs-ap-volknob{position:absolute;left:100%;top:50%;width:17px;height:17px;margin:-8.5px 0 0 -8.5px;border-radius:50%;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.5);pointer-events:none}',
      '.vs-ap-volbar.muted .vs-ap-volfill{background:rgba(255,255,255,.4)}',
      '.vs-ap-volpct{position:absolute;left:50%;top:-34px;transform:translateX(-50%);background:rgba(12,14,20,.92);border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:3px 9px;font-size:15px;font-weight:700;white-space:nowrap;opacity:0;transition:opacity .15s;pointer-events:none}',
      '.vs-ap-volbar:hover .vs-ap-volpct,.vs-ap-volbar.vs-ap-focus .vs-ap-volpct,.vs-ap-volbar.show-pct .vs-ap-volpct{opacity:1}',
      '.vs-ap-time{font:600 20px "Roboto Mono",Consolas,monospace;color:#fff;white-space:nowrap;letter-spacing:0;min-width:176px;text-align:right;text-shadow:0 2px 8px rgba(0,0,0,.7)}',
      '.vs-ap-time.live{color:#fff;min-width:90px}',
      /* Subtitles custom overlay */
      '.vs-ap-sub{position:absolute;left:50%;bottom:110px;transform:translateX(-50%);max-width:1500px;text-align:center;pointer-events:none;z-index:4;white-space:pre-wrap;line-height:1.3;display:none}',
      '.vs-ap-sub.on{display:block}',
      '.vs-ap-sub span{display:inline-block;padding:2px 12px 3px;border-radius:5px;max-width:100%}',
      /* Panels */
      '.vs-ap-panel-host{position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:30;display:none;font-family:"SF Pro Display","Segoe UI",Roboto,system-ui,sans-serif;color:#fff}',
      '.vs-ap-panel-host.open{display:block}',
      '.vs-ap-scrim{position:absolute;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.28)}',
      '.vs-ap-panel{position:absolute;background:rgba(15,17,22,.92);border:1px solid rgba(255,255,255,.12);border-radius:22px;box-shadow:0 24px 80px rgba(0,0,0,.55);backdrop-filter:blur(22px) saturate(140%);-webkit-backdrop-filter:blur(22px) saturate(140%);overflow:hidden;display:flex;flex-direction:column;z-index:2}',
      'html:not(.vs-glass-on) .vs-ap-panel{background:#111319;backdrop-filter:none;-webkit-backdrop-filter:none}',
      '.vs-ap-panel.default{left:50%;top:120px;transform:translateX(-50%);width:1280px;max-height:820px}',
      '.vs-ap-panel.small{left:110px;bottom:160px;width:500px;max-height:650px}',
      '.vs-ap-panel.aspect{left:110px;bottom:160px;width:560px}',
      '.vs-ap-panel.speed{left:110px;top:120px;width:560px;max-height:860px}',
      '.vs-ap-panel.audio{left:110px;bottom:150px;width:920px;max-height:720px}',
      '.vs-ap-panel.subs{left:92px;right:92px;top:70px;bottom:84px;border-radius:26px}',
      '.vs-ap-panel.sources{left:auto;right:0;top:0;bottom:0;width:730px;border-radius:24px 0 0 24px}',
      '.vs-ap-panel.info{left:auto;right:0;top:0;bottom:0;width:760px;border-radius:24px 0 0 24px}',
      '.vs-ap-panel.party{left:50%;top:120px;transform:translateX(-50%);width:560px}',
      '.vs-ap-ph{display:flex;align-items:center;gap:14px;padding:28px 34px 18px;flex:none}',
      '.vs-ap-ph h2{margin:0;font-size:34px;line-height:1.1;font-weight:600;letter-spacing:-.01em;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-ap-ph .sub{font-size:16px;color:#b9c0ce;font-weight:500;padding-top:9px}',
      '.vs-ap-x{width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.08)!important;display:flex!important;align-items:center;justify-content:center;flex:none;color:#fff!important}',
      '.vs-ap-x:hover{background:rgba(255,255,255,.2)!important}',
      '.vs-ap-x.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.6)!important}',
      '.vs-ap-pbody{padding:4px 34px 28px;overflow:auto;flex:1;min-height:0;scrollbar-width:thin}',
      '.vs-ap-pbody::-webkit-scrollbar{width:10px}.vs-ap-pbody::-webkit-scrollbar-thumb{background:rgba(255,255,255,.24);border-radius:5px}',
      '.vs-ap-note{font-size:16px;color:#aeb6c4;line-height:1.4;margin:0 0 14px}',
      '.vs-ap-sep{height:1px;background:rgba(255,255,255,.10);margin:16px 0}',
      '.vs-ap-opt{display:flex;align-items:center;gap:16px;width:100%;min-height:64px;padding:11px 18px;border-radius:12px;text-align:left;color:#f1f3f8!important;background:rgba(255,255,255,.045)!important;margin-bottom:8px;border:1px solid transparent!important;transition:background .12s ease}',
      '.vs-ap-opt:hover{background:rgba(255,255,255,.10)!important}',
      '.vs-ap-opt.is-selected{background:#e5326b!important;color:#fff!important}',
      '.vs-ap-opt.is-disabled{opacity:.4}',
      '.vs-ap-opt.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-opt .l{flex:1;min-width:0}',
      '.vs-ap-opt .a1{font-size:21px;font-weight:600;line-height:1.22}',
      '.vs-ap-opt .a2{font-size:15px;color:#b7bfcd;margin-top:3px;line-height:1.28}.vs-ap-opt.is-selected .a2{color:#ffe1ea}',
      '.vs-ap-opt .tick{width:26px;height:26px;flex:none;display:flex;align-items:center;justify-content:center}',
      '.vs-ap-speedrow{font-size:22px;font-weight:600}',
      '.vs-ap-empty{padding:24px 6px;text-align:center;color:#aeb6c4;font-size:18px;line-height:1.45}',
      /* Subtitles 3-column layout */
      '.vs-ap-subwrap{display:flex;flex:1;min-height:0;overflow:hidden}',
      '.vs-ap-scol{padding:6px 20px 20px;overflow:auto;min-height:0}',
      '.vs-ap-scol h3{margin:0 0 12px;font-size:17px;font-weight:500;color:#c3cad6;letter-spacing:.01em}',
      '.vs-ap-scol.langs{width:330px;flex:none;border-right:1px solid rgba(255,255,255,.08)}',
      '.vs-ap-scol.tracks{flex:1;min-width:300px;border-right:1px solid rgba(255,255,255,.08);padding-left:26px}',
      '.vs-ap-scol.style{width:470px;flex:none;padding-left:26px}',
      '.vs-ap-lrow{display:flex;align-items:center;gap:12px;width:100%;min-height:46px;padding:7px 14px;border-radius:10px;background:transparent!important;color:#f1f3f8!important;font-size:19px;font-weight:600;text-align:left;margin-bottom:2px;border:0!important}',
      '.vs-ap-lrow:hover{background:rgba(255,255,255,.09)!important}',
      '.vs-ap-lrow.is-selected{background:#e5326b!important;color:#fff!important}',
      '.vs-ap-lrow.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-lrow .lb{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-ap-count{flex:none;min-width:25px;height:25px;padding:0 7px;border-radius:13px;background:#e5326b;color:#fff;font-size:14px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}',
      '.vs-ap-lrow.is-selected .vs-ap-count{background:rgba(0,0,0,.22)}',
      '.vs-ap-trow{width:100%;text-align:left;padding:12px 16px;border-radius:12px;background:rgba(255,255,255,.045)!important;color:#f1f3f8!important;margin-bottom:10px;border:0!important}',
      '.vs-ap-trow:hover{background:rgba(255,255,255,.10)!important}',
      '.vs-ap-trow.is-selected{background:#e5326b!important}',
      '.vs-ap-trow.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-tbadge{display:inline-block;font-size:13px;font-weight:600;padding:2px 9px;border-radius:20px;background:rgba(255,255,255,.16);margin-bottom:5px}',
      '.vs-ap-trow .tt{font-size:20px;font-weight:700;line-height:1.2;display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.vs-ap-trow .st{font-size:14px;color:#bcc3d0;margin-top:3px;font-family:"Roboto Mono",Consolas,monospace}.vs-ap-trow.is-selected .st{color:#ffe1ea}',
      '.vs-ap-srow{margin-bottom:15px}',
      '.vs-ap-srow .lb{display:block;font-size:17px;font-weight:600;margin-bottom:7px;color:#f1f3f8}',
      '.vs-ap-ctl{display:flex;align-items:center;gap:8px}',
      '.vs-ap-step{min-width:42px;height:42px;padding:0 10px;border-radius:9px;background:rgba(255,255,255,.06)!important;color:#fff!important;font-size:20px;display:flex!important;align-items:center;justify-content:center;border:0!important;flex:none}',
      '.vs-ap-step:hover{background:rgba(255,255,255,.16)!important}',
      '.vs-ap-step.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-val{min-width:96px;height:42px;border-radius:9px;background:rgba(255,255,255,.055);display:flex;align-items:center;justify-content:center;font-size:19px;font-weight:600;padding:0 10px;flex:none}',
      '.vs-ap-swatches{display:flex;flex-wrap:wrap;gap:9px;align-items:center}',
      '.vs-ap-swatch{width:36px;height:36px;border-radius:50%;border:2px solid transparent!important;flex:none;position:relative;display:flex!important;align-items:center;justify-content:center}',
      '.vs-ap-swatch.sel{border-color:#fff!important;box-shadow:0 0 0 2px rgba(0,0,0,.4)}',
      '.vs-ap-swatch.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.65)!important}',
      '.vs-ap-swatch.dark{border-color:rgba(255,255,255,.35)!important}.vs-ap-swatch.dark.sel{border-color:#fff!important}',
      '.vs-ap-pillrow{display:flex;gap:8px;flex-wrap:wrap}',
      '.vs-ap-pill{padding:9px 18px;border-radius:9px;background:rgba(255,255,255,.06)!important;color:#f1f3f8!important;font-size:17px;font-weight:600;border:0!important}',
      '.vs-ap-pill.on{background:#e5326b!important;color:#fff!important}',
      '.vs-ap-pill.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-reset{width:100%;margin-top:12px;padding:13px 16px;border-radius:10px;background:rgba(255,255,255,.075)!important;color:#fff!important;font-size:17px;font-weight:600;text-align:center;border:0!important}',
      '.vs-ap-reset:hover{background:rgba(255,255,255,.14)!important}',
      '.vs-ap-autosync{margin-top:14px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)}',
      '.vs-ap-autosync .lb{font-size:17px;font-weight:600;margin-bottom:3px}',
      '.vs-ap-autosync .st{font-size:14px;color:#aeb6c4;line-height:1.35;margin-bottom:10px}',
      /* Audio rows */
      '.vs-ap-ausub{font-size:15px;color:#b7bfcd;margin-top:3px}.vs-ap-opt.is-selected .vs-ap-ausub{color:#ffe1ea}',
      /* Sources */
      '.vs-ap-panel.sources .vs-ap-pbody,.vs-ap-panel.info .vs-ap-pbody{padding-top:0}',
      '.vs-ap-srcrow{display:flex;align-items:center;gap:14px;width:100%;padding:15px 16px;border-radius:14px;background:rgba(255,255,255,.045)!important;margin-bottom:9px;text-align:left;color:#f1f3f8!important;border:1px solid transparent!important}',
      '.vs-ap-srcrow:hover{background:rgba(255,255,255,.09)!important}',
      '.vs-ap-srcrow.is-selected{border-color:#e5326b!important;background:rgba(229,50,107,.15)!important}',
      '.vs-ap-srcrow.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-srcico{width:44px;height:44px;border-radius:10px;background:rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center;flex:none}',
      '.vs-ap-srcinfo{flex:1;min-width:0}.vs-ap-srcname{font-size:20px;font-weight:700;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-ap-srcsub{font-size:14px;color:#b7bfcd;margin-top:4px;line-height:1.25}.vs-ap-srcrow.is-selected .vs-ap-srcsub{color:#ffd7e2}',
      '.vs-ap-chip{display:inline-block;font-size:12px;padding:2px 8px;border-radius:20px;background:rgba(255,255,255,.12);margin-right:6px;font-weight:600}',
      '.vs-ap-cur{display:inline-block;font-size:12px;padding:2px 8px;border-radius:20px;background:#e5326b;color:#fff;font-weight:700;margin-left:8px;vertical-align:middle}',
      /* Stream info */
      '.vs-ap-sec{margin-bottom:22px}',
      '.vs-ap-sec h4{margin:0 0 10px;font-size:16px;font-weight:700;letter-spacing:.08em;color:#aeb6c4}',
      '.vs-ap-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px}',
      '.vs-ap-kv{background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.06);border-radius:12px;padding:11px 14px;min-width:0}',
      '.vs-ap-k{font-size:13px;color:#aab2c1;font-weight:600;text-transform:uppercase;letter-spacing:.03em}',
      '.vs-ap-v{font-size:18px;color:#fff;font-weight:600;margin-top:4px;word-break:break-word;line-height:1.25}',
      '.vs-ap-v.na{color:#98a1b1;font-weight:500}',
      '.vs-ap-infosub{font-size:16px;color:#c6ccd7;margin:0 0 18px;line-height:1.4}',
      /* Party */
      '.vs-ap-party-title{font-size:27px;font-weight:700;margin:4px 0 6px}',
      '.vs-ap-avatars{display:flex;align-items:center;margin:12px 0 22px}',
      '.vs-ap-avatar{width:54px;height:54px;border-radius:50%;background:#1e2a20;border:2px solid #3f8f5b;display:flex;align-items:center;justify-content:center;overflow:hidden;margin-right:-6px;position:relative;flex:none}',
      '.vs-ap-avatar.add{background:transparent;border:2px dashed rgba(255,255,255,.28);color:#fff;font-size:23px}',
      '.vs-ap-party-desc{font-size:20px;color:#d5dae4;line-height:1.38;margin:0 0 22px}',
      '.vs-ap-primary{display:block;width:100%;padding:15px 18px;border-radius:12px;background:#e5326b!important;color:#fff!important;font-size:21px;font-weight:700;text-align:center;margin-bottom:14px;border:0!important}',
      '.vs-ap-primary:hover{background:#f0447b!important}',
      '.vs-ap-primary.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
      '.vs-ap-primary[disabled]{opacity:.45}',
      '.vs-ap-party-foot{font-size:15px;color:#98a1b1;line-height:1.4}',
      '.vs-ap-room{background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:16px 18px;margin-top:14px}',
      '.vs-ap-room .code{font:700 36px "Roboto Mono",Consolas,monospace;letter-spacing:.12em;color:#fff;margin:6px 0}',
      '.vs-ap-room .addr{font-size:17px;color:#cfd5e0;word-break:break-all}',
      '.vs-ap-party-menu{display:flex;gap:10px;margin:16px 0 4px}',
      '.vs-ap-party-menu .vs-ap-pill{flex:1;text-align:center;padding:11px 8px}',
      '.vs-ap-input{width:100%;padding:13px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#fff;font-size:19px;outline:none;margin-top:8px}',
      '.vs-ap-input:focus{border-color:#e5326b}',
      '.vs-ap-party-status{font-size:16px;color:#cfd5e0;margin-top:12px;line-height:1.4}',
      /* Toast-like status inside player shell */
      '.vs-ap-status{position:absolute;left:50%;top:96px;transform:translateX(-50%);background:rgba(12,14,20,.94);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:10px 18px;font-size:19px;color:#fff;z-index:35;display:none;pointer-events:none;max-width:1000px;text-align:center}',
      '.vs-ap-status.on{display:block}',
      /* Mini/other compatibility in player screen */
      '.screen.player .vs-epg-bar{display:none!important}',
    ].join('\n')
    ;(document.head || document.documentElement).appendChild(st)
  }

  /* ------------------------------------------------------------------ *
   *  Build the shell
   * ------------------------------------------------------------------ */
  function apBuildShell(hud) {
    apEnsureCss()
    if (ap.shell && document.body.contains(ap.shell) && ap.hud === hud) return
    var stale = hud.querySelector(':scope > .vs-ap')
    if (stale) stale.parentNode.removeChild(stale)
    var root = apEl('div', 'vs-ap')
    root.setAttribute('data-astra-player', '1')

    // Top action row (5 circular actions; separate from the 7 media controls).
    var top = apEl('div', 'vs-ap-top')
    var actions = apEl('div', 'vs-ap-actions')
    actions.appendChild(apCircle('party', AP_ICON.group, 'Watch Together'))
    actions.appendChild(apCircle('external', AP_ICON.external, 'Open in external player'))
    actions.appendChild(apCircle('pip', AP_ICON.pip, 'Picture-in-Picture'))
    actions.appendChild(apCircle('fullscreen', AP_ICON.full, 'Fullscreen'))
    actions.appendChild(apCircle('close', AP_ICON.close, 'Close player'))
    top.appendChild(actions)
    root.appendChild(top)

    // Bottom panel.
    var bottom = apEl('div', 'vs-ap-bottom')
    var info = apEl('div', 'vs-ap-info')
    var title = apEl('div', 'vs-ap-title', '')
    var meta = apEl('div', 'vs-ap-meta')
    var nowNext = apEl('div', 'vs-ap-nownext', '')
    info.appendChild(title); info.appendChild(meta); info.appendChild(nowNext)
    bottom.appendChild(info)

    var timeline = apEl('div', 'vs-ap-timeline')
    var seek = apEl('div', 'vs-ap-seek')
    seek.setAttribute('data-ap-key', 'seek')
    seek.setAttribute('role', 'slider')
    seek.setAttribute('aria-label', 'Playback position')
    seek.innerHTML = '<div class="vs-ap-track"><i class="vs-ap-fill"></i></div><div class="vs-ap-knob"></div>'
    var livebar = apEl('div', 'vs-ap-livebar')
    livebar.innerHTML = '<span class="vs-ap-livepill">LIVE</span><span class="vs-ap-livetxt"></span>'
    timeline.appendChild(seek); timeline.appendChild(livebar)
    bottom.appendChild(timeline)

    var controls = apEl('div', 'vs-ap-controls')
    var left = apEl('div', 'vs-ap-left')
    var play = apEl('button', 'vs-ap-play')
    play.type = 'button'; play.setAttribute('data-ap-key', 'play'); play.setAttribute('data-f', '')
    play.setAttribute('aria-label', 'Play or pause'); play.setAttribute('title', 'Play / Pause (Space)')
    play.innerHTML = apSvg(AP_ICON.play, 24)
    play.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apTogglePlay() })
    left.appendChild(play)
    left.appendChild(apMediaBtn('aspect', AP_ICON.aspect, 'Aspect ratio'))
    left.appendChild(apMediaBtn('speed', AP_ICON.speed, 'Playback speed'))
    left.appendChild(apMediaBtn('subs', AP_ICON.cc, 'Subtitles'))
    left.appendChild(apMediaBtn('audio', AP_ICON.audio, 'Audio tracks'))
    left.appendChild(apMediaBtn('sources', AP_ICON.cloud, 'Sources'))
    left.appendChild(apMediaBtn('info', AP_ICON.info, 'Stream info'))
    controls.appendChild(left)

    var right = apEl('div', 'vs-ap-right')
    var mute = apEl('button', 'vs-ap-mute')
    mute.type = 'button'; mute.setAttribute('data-ap-key', 'mute'); mute.setAttribute('data-f', '')
    mute.setAttribute('aria-label', 'Mute or unmute'); mute.setAttribute('title', 'Mute / Unmute (M)')
    mute.innerHTML = apSvg(ICON.volume, 24)
    mute.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); toggleMute(); apSyncVolume(); apShowHud() })
    right.appendChild(mute)
    var volbar = apEl('div', 'vs-ap-volbar')
    volbar.setAttribute('data-ap-key', 'volume'); volbar.setAttribute('data-f', '')
    volbar.setAttribute('role', 'slider'); volbar.setAttribute('aria-label', 'Volume')
    volbar.setAttribute('aria-valuemin', '0'); volbar.setAttribute('aria-valuemax', '100'); volbar.setAttribute('aria-valuenow', '100')
    volbar.innerHTML = '<div class="vs-ap-voltrack"><i class="vs-ap-volfill"></i></div><div class="vs-ap-volknob"></div><span class="vs-ap-volpct">100%</span>'
    var time = apEl('div', 'vs-ap-time', '0:00 / 0:00')
    right.appendChild(volbar); right.appendChild(time)
    controls.appendChild(right)
    bottom.appendChild(controls)
    root.appendChild(bottom)

    // Bind seek + volume pointer events.
    apBindSeek(seek)
    apBindVolume(volbar)

    var subEl = apEl('div', 'vs-ap-sub')
    subEl.innerHTML = '<span></span>'

    var status = apEl('div', 'vs-ap-status')

    var panelHost = apEl('div', 'vs-ap-panel-host')
    panelHost.id = 'vsAstraPlayerPanel'

    // Insert into player screen so panels/subtitles survive HUD auto-hide.
    var screen = hud.parentElement
    if (!screen) return
    hud.appendChild(root)
    screen.appendChild(subEl)
    screen.appendChild(status)
    screen.appendChild(panelHost)

    ap.screen = screen
    ap.hud = hud
    ap.shell = root
    ap.subEl = subEl
    ap.statusEl = status
    ap.panelHost = panelHost
    ap.ui = {
      title: title, meta: meta, nowNext: nowNext, seek: seek, fill: seek.querySelector('.vs-ap-fill'),
      knob: seek.querySelector('.vs-ap-knob'), track: seek.querySelector('.vs-ap-track'),
      livebar: livebar, liveTxt: livebar.querySelector('.vs-ap-livetxt'), play: play, mute: mute,
      volbar: volbar, volfill: volbar.querySelector('.vs-ap-volfill'), volknob: volbar.querySelector('.vs-ap-volknob'),
      volpct: volbar.querySelector('.vs-ap-volpct'), time: time,
    }
    ap.actions = {}
    Array.prototype.forEach.call(actions.children, function (b) { ap.actions[b.getAttribute('data-ap-key')] = b })
    ap.mediaBtns = {}
    Array.prototype.forEach.call(left.querySelectorAll('.vs-ap-btn'), function (b) { ap.mediaBtns[b.getAttribute('data-ap-key')] = b })
    ap.built = true
    panelHost.addEventListener('mousedown', function (ev) {
      if (ev.target === panelHost || (ev.target && ev.target.classList && ev.target.classList.contains('vs-ap-scrim'))) {
        ev.preventDefault(); ev.stopPropagation(); apClosePanel()
      }
    })
    panelHost.addEventListener('click', function (ev) { ev.stopPropagation() })
    // Stop player-level click handlers from firing for clicks on our shell/panels.
    root.addEventListener('mousedown', function (ev) { ev.stopPropagation() })
    root.addEventListener('click', function (ev) { ev.stopPropagation() })
    subEl.addEventListener('click', function (ev) { ev.stopPropagation() })
  }

  function apCircle(key, path, label) {
    var b = apEl('button', 'vs-ap-circle')
    b.type = 'button'
    b.setAttribute('data-ap-key', key)
    b.setAttribute('data-ap-top', key)
    b.setAttribute('data-f', '')
    b.setAttribute('aria-label', label); b.setAttribute('title', label)
    b.innerHTML = apSvg(path, 22)
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      if (key === 'party') apOpenPanel('party')
      else if (key === 'external') apOpenExternal()
      else if (key === 'pip') apTogglePip()
      else if (key === 'fullscreen') { toggleFullscreen(); apShowHud() }
      else if (key === 'close') { if (ap.panel) apClosePanel(); else apExitPlayer() }
    })
    return b
  }

  function apMediaBtn(key, path, label) {
    var b = apEl('button', 'vs-ap-btn')
    b.type = 'button'
    b.setAttribute('data-ap-key', key)
    b.setAttribute('data-f', '')
    b.setAttribute('aria-label', label); b.setAttribute('title', label)
    b.innerHTML = apSvg(path, 23)
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      if (ap.panel === key) { apClosePanel(); return }
      apOpenPanel(key)
    })
    return b
  }

  function apShowHud() {
    var hud = ap.hud
    if (!hud) return
    hud.classList.add('vs-show')
    if (isTV) hud.classList.remove('hide')
    if (typeof showPlayerHud === 'function') showPlayerHud()
  }
  /** Remote keys on the TV must keep the idle-hide timer alive: the old TV HUD layer owns that timer. */
  function apKeepHudAlive() {
    try { if (typeof showPlayerHud === 'function') showPlayerHud() } catch (e) { /* ignore */ }
  }
  function apHideHud() {
    var hud = ap.hud
    if (!hud || ap.panel) return
    hud.classList.remove('vs-show')
    if (isTV) hud.classList.add('hide')
  }
  function apFlashStatus(text, ms) {
    if (!ap.statusEl) return
    ap.statusEl.textContent = text
    ap.statusEl.classList.add('on')
    clearTimeout(apFlashStatus._t)
    apFlashStatus._t = setTimeout(function () { ap.statusEl.classList.remove('on') }, ms || 2200)
  }

  /* ------------------------------------------------------------------ *
   *  Media helpers
   * ------------------------------------------------------------------ */
  function apVideo() { try { return (typeof pbPlayerVideo === 'function' && pbPlayerVideo()) || (window.__luciferPlayerBridge && window.__luciferPlayerBridge.video) || (ap.screen && ap.screen.querySelector('video')) || null } catch (e) { return null } }
  function apBridge() { return window.__luciferPlayerBridge || null }
  function apTech() { try { var b = apBridge(); return (b && b.tech) || (typeof pbPlayerTech === 'function' ? pbPlayerTech() : null) } catch (e) { return null } }
  function apChannel() {
    try {
      var b = apBridge()
      if (b && typeof b.current === 'function') return b.current()
    } catch (e) { /* ignore */ }
    try { if (typeof epgCurrentPlayerChannel === 'function') return epgCurrentPlayerChannel() } catch (e) { /* ignore */ }
    return null
  }
  function apIsLive() {
    var v = apVideo()
    if (!v) return false
    var tech = apTech()
    try {
      if (tech && tech.hls) {
        var details = null
        try {
          var lv = tech.hls.levels && tech.hls.levels[tech.hls.currentLevel >= 0 ? tech.hls.currentLevel : 0]
          details = lv && lv.details
        } catch (e) { /* ignore */ }
        if (details && details.live === true) return true
        if (tech.hls.levels) {
          for (var i = 0; i < tech.hls.levels.length; i++) {
            if (tech.hls.levels[i] && tech.hls.levels[i].details && tech.hls.levels[i].details.live === true) return true
          }
        }
      }
      if (tech && tech.shaka) {
        if (typeof tech.shaka.isLive === 'function' && tech.shaka.isLive()) return true
        if (typeof tech.shaka.isLiveStream === 'function' && tech.shaka.isLiveStream()) return true
      }
    } catch (e) { /* ignore */ }
    if (!Number.isFinite(v.duration) || v.duration <= 0 || v.duration === Infinity) return true
    return false
  }
  function apIsFiniteVod(v) {
    if (!v) return false
    return Number.isFinite(v.duration) && v.duration > 0
  }
  function apBuiltUrlType() {
    var ch = apChannel(), tech = apTech()
    if (!ch) return ''
    if (ch.dash) return 'DASH'
    if (ch.url) {
      var u = String(ch.url).split('?')[0].toLowerCase()
      if (/\.m3u8$/.test(u) || /mpegurl/i.test(String(ch.format || ''))) return 'HLS'
      if (/\.mpd$/.test(u)) return 'DASH'
      if (/\.(mp4|m4v|webm|mov|mkv)$/.test(u)) return 'VOD file'
      return 'Direct URL'
    }
    var t = apTech()
    if (t && t.hls) return 'HLS'
    if (t && t.shaka) return 'DASH'
    return 'Stream'
  }

  function apTogglePlay() {
    var v = apVideo()
    if (!v) return
    if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}) } else v.pause()
    apShowHud()
  }
  function apPlayIcon(playing) { if (ap.ui && ap.ui.play) ap.ui.play.innerHTML = apSvg(playing ? AP_ICON.pause : AP_ICON.play, 24) }

  function apSetSpeed(speed, announce) {
    var v = apVideo()
    var s = Number(speed)
    if (AP_SPEED_OPTIONS.indexOf(s) < 0) s = 1
    pbPrefs.speed = s
    pbSavePrefs()
    if (v) {
      try { v.defaultPlaybackRate = s; v.playbackRate = s } catch (e) { /* ignore */ }
      if (Math.abs((Number(v.playbackRate) || 1) - s) > 0.01) {
        if (announce) toast('Playback speed is not supported by this stream')
        return false
      }
    }
    if (announce) toast('Playback speed ' + apSpeedLabel(s))
    return true
  }
  function apSpeedLabel(s) { s = Number(s); return (s === Math.round(s) ? s.toFixed(Math.abs(s) < 1 ? 2 : 1) : String(s)) + 'x' }
  function apSpeedLabelClean(s) { s = Number(s); return (s === 1 ? '1x' : (Math.floor(s) === s ? s + 'x' : String(s) + 'x')) }

  function apSetAspect(id) {
    if (!PB_ASPECTS[id]) id = 'fit'
    pbPrefs.aspect = id
    pbSavePrefs()
    try { pbApplyAspect(true) } catch (e) { /* ignore */ }
    apSyncMediaActive()
  }

  /* ------------------------------------------------------------------ *
   *  Volume
   * ------------------------------------------------------------------ */
  function apSyncVolume() {
    if (!ap.ui) return
    var v = apVideo()
    var vol = v ? apClamp(Number(v.volume) || 0, 0, 1) : 0
    var muted = !!(v && (v.muted || vol <= 0))
    var pct = Math.round(vol * 100)
    ap.ui.volfill.style.width = (muted ? 0 : pct) + '%'
    ap.ui.volknob.style.left = (muted ? 0 : pct) + '%'
    ap.ui.volpct.textContent = muted ? 'Muted' : pct + '%'
    ap.ui.volbar.classList.toggle('muted', muted)
    ap.ui.volbar.setAttribute('aria-valuenow', String(pct))
    ap.ui.volbar.setAttribute('aria-valuetext', muted ? 'Muted' : pct + '%')
    ap.ui.mute.innerHTML = apSvg(muted ? ICON.volumeOff : (pct <= 50 ? ICON.volumeLow : ICON.volume), 24)
    ap.ui.mute.setAttribute('aria-label', muted ? 'Unmute' : 'Mute')
    ap.ui.mute.title = (muted ? 'Unmute' : 'Mute') + ' (M)'
  }
  function apVolumeFromEvent(ev, bar) {
    var v = apVideo()
    if (!v || !bar) return
    var r = bar.getBoundingClientRect()
    var ratio = apClamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1)
    v.muted = false; v.volume = ratio
    audioPrefs.volume = ratio; audioPrefs.muted = false
    if (ratio > 0) audioPrefs.last = ratio
    saveAudioPrefs(); updateAudioControls(); apSyncVolume()
  }
  function apBindVolume(bar) {
    function showPct() { bar.classList.add('show-pct'); clearTimeout(bar.__apPctT); bar.__apPctT = setTimeout(function () { bar.classList.remove('show-pct') }, 1500) }
    bar.addEventListener('pointerdown', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      ap.volumeDragging = true; bar.classList.add('vs-dragging'); showPct()
      try { bar.setPointerCapture && bar.setPointerCapture(ev.pointerId) } catch (e) { /* ignore */ }
      apVolumeFromEvent(ev, bar); apShowHud()
    })
    bar.addEventListener('pointermove', function (ev) { if (ap.volumeDragging) { apVolumeFromEvent(ev, bar); showPct() } })
    function end(ev) {
      if (!ap.volumeDragging) return
      ap.volumeDragging = false; bar.classList.remove('vs-dragging')
      try { bar.releasePointerCapture && bar.releasePointerCapture(ev.pointerId) } catch (e) { /* ignore */ }
      apShowHud()
    }
    bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end)
    bar.addEventListener('wheel', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      adjustVolume(ev.deltaY < 0 ? 5 : -5); apSyncVolume(); apShowHud(); showPct()
    }, { passive: false })
  }

  /* ------------------------------------------------------------------ *
   *  Seek
   * ------------------------------------------------------------------ */
  function apSeekRatioFromEvent(ev, seek) {
    var v = apVideo()
    if (!v) return 0
    var r = seek.getBoundingClientRect()
    return apClamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1)
  }
  function apSeekToRatio(ratio) {
    var v = apVideo()
    if (!v) return
    if (!apIsFiniteVod(v)) return
    var start = 0, end = v.duration
    try { if (v.seekable && v.seekable.length) { start = v.seekable.start(0); end = v.seekable.end(v.seekable.length - 1) } } catch (e) { /* ignore */ }
    v.currentTime = start + ratio * Math.max(0, end - start)
  }
  function apBindSeek(seek) {
    seek.addEventListener('pointerdown', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      var v = apVideo()
      if (!apIsFiniteVod(v)) { apFlashStatus('LIVE stream - seeking is not available'); return }
      ap.draggingSeek = true; seek.classList.add('vs-dragging')
      try { seek.setPointerCapture && seek.setPointerCapture(ev.pointerId) } catch (e) { /* ignore */ }
      apSeekToRatio(apSeekRatioFromEvent(ev, seek)); apUpdateSeek()
    })
    seek.addEventListener('pointermove', function (ev) { if (ap.draggingSeek) { apSeekToRatio(apSeekRatioFromEvent(ev, seek)); apUpdateSeek() } })
    function end(ev) {
      if (!ap.draggingSeek) return
      ap.draggingSeek = false; seek.classList.remove('vs-dragging')
      try { seek.releasePointerCapture && seek.releasePointerCapture(ev.pointerId) } catch (e) { /* ignore */ }
      apShowHud()
    }
    seek.addEventListener('pointerup', end); seek.addEventListener('pointercancel', end)
  }
  function apUpdateSeek() {
    if (!ap.ui) return
    var v = apVideo()
    if (!v) return
    var live = apIsLive() || !apIsFiniteVod(v)
    if (live) {
      ap.ui.seek.style.display = 'none'
      ap.ui.livebar.style.display = ''
      var ch = apChannel()
      var cur = null
      try { if (typeof epgPlayerCache !== 'undefined' && epgPlayerCache) cur = epgPlayerCache.cur } catch (e) { /* ignore */ }
      var nowTxt = ''
      if (cur && cur.start && cur.end) {
        nowTxt = cur.title ? (cur.title + '  ·  ' + apFmtTime(cur.start) + ' – ' + apFmtTime(cur.end)) : (apFmtTime(cur.start) + ' – ' + apFmtTime(cur.end))
      }
      if (ap.ui.liveTxt) ap.ui.liveTxt.textContent = nowTxt
      ap.ui.time.className = 'vs-ap-time live'
      ap.ui.time.textContent = 'LIVE'
      return
    }
    ap.ui.seek.style.display = ''
    ap.ui.livebar.style.display = 'none'
    ap.ui.time.className = 'vs-ap-time'
    var dur = v.duration
    var ratio = apClamp((v.currentTime || 0) / dur, 0, 1)
    ap.ui.fill.style.width = (ratio * 100) + '%'
    ap.ui.knob.style.left = (ratio * 100) + '%'
    ap.ui.seek.setAttribute('aria-valuenow', String(Math.round(ratio * 100)))
    var curTxt = apFmt(v.currentTime), durTxt = apFmt(dur)
    ap.ui.seek.setAttribute('aria-valuetext', curTxt + ' of ' + durTxt)
    ap.ui.time.textContent = apFmt(u32(v.currentTime)) + ' / ' + apFmt(dur)
  }
  function u32(v) { return Math.max(0, Number(v) || 0) }

  /* ------------------------------------------------------------------ *
   *  Info area
   * ------------------------------------------------------------------ */
  function apSyncInfo() {
    if (!ap.ui) return
    var ch = apChannel(), v = apVideo()
    if (!ch) { ap.ui.title.textContent = 'Now playing'; return }
    var titleTxt = ''
    try {
      var now = null
      var info = ap.screen && ap.screen.querySelector('.hud .info .ptitle')
      if (info && info.textContent) titleTxt = info.textContent
      if (!titleTxt && v && ch.name) titleTxt = ch.name
      if (!titleTxt) titleTxt = ch.name || 'Now playing'
    } catch (e) { titleTxt = ch.name || 'Now playing' }
    if (ap.ui.title.textContent !== titleTxt) ap.ui.title.textContent = titleTxt

    var bits = []
    var meta = ch.meta || {}
    // Source type / origin badges.
    var srcName = apCurrentSourceName(ch)
    if (srcName) bits.push({ t: srcName, cls: 'src' })
    var cat = ''
    try { if (ch.url) cat = (window.__v && window.__v.Free && window.__v.Free.catName) ? window.__v.Free.catName(ch.lang) : '' } catch (e) { /* ignore */ }
    if (!cat) { try { if (ch.category) cat = String(ch.category) } catch (e) { /* ignore */ } }
    if (cat) bits.push({ t: cat, cls: '' })
    var lang = ''
    try { if (ch.url) lang = String(ch.lg || '') } catch (e) { /* ignore */ }
    if (!lang) { try { lang = apLang(typeof ch.lang === 'string' ? ch.lang : '') } catch (e) { /* ignore */ } }
    if (lang && lang !== cat) bits.push({ t: lang, cls: '' })
    var hd = ch.hd || (v && v.videoHeight >= 720)
    if (hd) bits.push({ t: 'HD', cls: 'hd' })
    var res = v && v.videoWidth ? (v.videoWidth + '×' + v.videoHeight) : ''
    if (res && /^(19|38)\d{2}/.test(String(v.videoHeight))) bits.push({ t: '4K', cls: 'q' })
    if (apIsLive()) bits.push({ t: 'LIVE', cls: 'live' })

    var sig = bits.map(function (b) { return b.t + ':' + b.cls }).join('|')
    if (ap.ui.meta.getAttribute('data-sig') !== sig) {
      ap.ui.meta.setAttribute('data-sig', sig)
      ap.ui.meta.innerHTML = ''
      bits.forEach(function (b, i) {
        if (i > 0) { var d = apEl('span', 'dot', '·'); ap.ui.meta.appendChild(d) }
        ap.ui.meta.appendChild(apEl('span', 'vs-ap-badge ' + b.cls, b.t))
      })
      if (!bits.length) ap.ui.meta.innerHTML = '<span class="vs-ap-badge">Stream</span>'
    }

    // NOW / NEXT from the real EPG player bar (filled by the overlay EPG section).
    var nn = ''
    try {
      var bar = ap.screen.querySelector('.hud .info .vs-epg-bar')
      if (bar && bar.style.display !== 'none' && bar.children.length) {
        var pieces = bar.querySelectorAll('.vs-epg-piece')
        var tmp = ''
        Array.prototype.forEach.call(pieces, function (p, idx) {
          var b = p.querySelector('b'), t = p.querySelector('.vs-epg-t')
          if (!b) return
          tmp += '<span' + (idx ? ' class="nx"' : '') + '><b>' + apEscape(b.textContent) + '</b>' + apEscape(String(p.textContent).replace(b.textContent, '').replace((t && t.textContent) || '', '')) + (t ? '<span class="t">' + apEscape(t.textContent) + '</span>' : '') + '</span>'
        })
        nn = tmp
      }
    } catch (e) { /* ignore */ }
    if (!nn && apIsLive()) {
      try {
        var cur = (typeof epgPlayerCache !== 'undefined' && epgPlayerCache) ? epgPlayerCache.cur : null
        var nxt = (typeof epgPlayerCache !== 'undefined' && epgPlayerCache) ? epgPlayerCache.nxt : null
        if (cur) nn += '<span><b>NOW</b>' + apEscape(cur.title || '') + '<span class="t">' + apEscape(apFmtTime(cur.start) + ' – ' + apFmtTime(cur.end)) + '</span></span>'
        if (nxt) nn += '<span class="nx"><b>NEXT</b>' + apEscape(nxt.title || '') + '<span class="t">' + apEscape(apFmtTime(nxt.start)) + '</span></span>'
      } catch (e) { /* ignore */ }
    }
    if (ap.ui.nowNext.getAttribute('data-sig') !== nn) {
      ap.ui.nowNext.setAttribute('data-sig', nn)
      ap.ui.nowNext.innerHTML = nn
      ap.ui.nowNext.style.display = nn ? '' : 'none'
    }
  }
  function apEscape(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] }) }

  function apCurrentSourceName(ch) {
    if (!ch) return ''
    try {
      var sid = ch.__srcCurrent || ''
      if (sid) {
        var list = (window.__vistaarSourceApi && typeof window.__vistaarSourceApi.list === 'function') ? window.__vistaarSourceApi.list() : []
        for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(sid)) return String(list[i].name || sid)
        try { if (window.__MS_SOURCES) for (var j = 0; j < window.__MS_SOURCES.length; j++) if (String(window.__MS_SOURCES[j].id) === String(sid)) return String(window.__MS_SOURCES[j].name || sid) } catch (e) { /* ignore */ }
      }
      if (ch.url) return 'Free TV'
      if (!ch.url && ch.__vod) return 'VOD'
      if (!ch.url) return 'Jio TV'
    } catch (e) { /* ignore */ }
    return ''
  }

  /* ------------------------------------------------------------------ *
   *  External player / PiP
   * ------------------------------------------------------------------ */
  function apOpenExternal() {
    var ch = apChannel(), tech = apTech(), v = apVideo()
    if (!ch) { apFlashStatus('Open a channel first'); return }
    // Map to an absolute playable URL. HLS.js blob URLs are not portable to external players.
    var url = ch.url || ''
    if (!url && ch.play && ch.play.url) url = ch.play.url
    if (!url && v && v.currentSrc && !/^blob:/i.test(v.currentSrc)) url = v.currentSrc
    if (!url) {
      apFlashStatus('External player needs a direct stream URL (this stream uses a browser media buffer)')
      return
    }
    if (!/^https?:\/\//i.test(url)) { apFlashStatus('This stream cannot be opened in an external player'); return }
    var headers = {}
    try { if (ch.headers && typeof ch.headers === 'object') Object.keys(ch.headers).forEach(function (k) { headers[k] = String(ch.headers[k]) }) } catch (e) { /* ignore */ }
    if (ch.ua) headers['User-Agent'] = String(ch.ua)
    if (ch.ref) headers['Referer'] = String(ch.ref)
    var hasAuth = Object.keys(headers).length > 0 || (ch.clearKeys && Object.keys(ch.clearKeys).length > 0) || !!String(url).match(/[?&](token|__hdnea__|hdnea|auth)=/i)
    var title = ch.name || 'Lucifer AstraX'

    if (!isTV && window.vistaarDesktop && typeof window.vistaarDesktop.openExternalPlayer === 'function') {
      apFlashStatus('Opening external player…')
      Promise.resolve(window.vistaarDesktop.openExternalPlayer({ url: url, title: title, headers: headers })).then(function (res) {
        if (res && res.ok) {
          apFlashStatus(res.player ? ('Opened in ' + res.player + (hasAuth ? ' (headers may not transfer)' : '')) : 'Opened external player', 2600)
        } else {
          apFlashStatus((res && res.error) || 'No supported external player found (install VLC or mpv)', 3200)
        }
      }).catch(function () { apFlashStatus('Could not open an external player', 2800) })
      return
    }
    if (window.AndroidTV && typeof window.AndroidTV.openExternalPlayer === 'function') {
      try {
        var r = window.AndroidTV.openExternalPlayer(JSON.stringify({ url: url, title: title, mime: apMimeForUrl(url), headers: headers }))
        var ok = false
        try { ok = !!(r && String(r).indexOf('"ok":true') >= 0) } catch (e) { ok = false }
        apFlashStatus(ok ? ('Opening external player' + (hasAuth ? ' (headers may not transfer)' : '') + '…') : 'No external player is available on this device', 2800)
      } catch (e) { apFlashStatus('Could not open an external player', 2600) }
      return
    }
    apFlashStatus('External player is not supported on this device', 2600)
  }
  function apMimeForUrl(url) {
    var s = String(url || '').split('?')[0].toLowerCase()
    if (/\.m3u8$/.test(s)) return 'application/x-mpegURL'
    if (/\.mpd$/.test(s)) return 'application/dash+xml'
    if (/\.mp4$/.test(s)) return 'video/mp4'
    if (/\.webm$/.test(s)) return 'video/webm'
    if (/\.mkv$/.test(s)) return 'video/x-matroska'
    return 'video/*'
  }
  function apTogglePip() {
    function miniFallback() {
      try {
        if (window.vistaarDesktop && typeof window.vistaarDesktop.miniPlayerEnter === 'function') {
          Promise.resolve(window.vistaarDesktop.miniPlayerEnter()).then(function (res) {
            if (!res || res.active !== false) { apFlashStatus('Floating mini player on (always-on-top)'); try { if (typeof tpApplyDesktopMiniUi === 'function') tpApplyDesktopMiniUi(true) } catch (e) { /* ignore */ } }
            else apFlashStatus('Picture-in-Picture is not available on this device', 2600)
          }).catch(function () { apFlashStatus('Picture-in-Picture is not available on this device', 2600) })
          return true
        }
      } catch (e) { /* ignore */ }
      return false
    }
    if (!isTV) {
      try {
        var v0 = apVideo()
        if (!v0) { apFlashStatus('Open a channel to use Picture-in-Picture'); return }
        if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(function () {}); return }
        if (document.pictureInPictureEnabled && typeof v0.requestPictureInPicture === 'function') {
          v0.disablePictureInPicture = false
          var p0 = v0.requestPictureInPicture()
          if (p0 && typeof p0.then === 'function') {
            p0.then(function () { apFlashStatus('Picture-in-Picture on') }).catch(function () {
              if (!miniFallback()) apFlashStatus('Picture-in-Picture is not available for this stream', 2600)
            })
          }
          return
        }
        if (!miniFallback()) apFlashStatus('Picture-in-Picture is not available on this device', 2600)
      } catch (e) {
        if (!miniFallback()) apFlashStatus('Picture-in-Picture is not available on this device', 2600)
      }
      return
    }
    if (window.AndroidTV && typeof window.AndroidTV.enterPictureInPicture === 'function') {
      try { window.AndroidTV.enterPictureInPicture(); return } catch (e) { /* ignore */ }
    }
    apFlashStatus('Picture-in-Picture is not supported on this TV device', 2600)
  }

  function apExitPlayer() {
    apClosePanel(false)
    var hud = ap.hud
    if (hud) { hud.classList.remove('vs-show'); hud.classList.add('hide') }
    try { if (window.__v && window.__v.focus) window.__v.focus(null) } catch (e) { /* ignore */ }
    try {
      if (isTV) {
        // Compiled TV player's Back handler exits when the HUD is hidden.
        var ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true })
        Object.defineProperty(ev, 'keyCode', { value: 27 }); Object.defineProperty(ev, 'which', { value: 27 }); Object.defineProperty(ev, '__vsBack', { value: true })
        document.dispatchEvent(ev)
        return
      }
      var back = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' })
      Object.defineProperty(back, 'keyCode', { value: 27 }); Object.defineProperty(back, 'which', { value: 27 }); Object.defineProperty(back, '__vsBack', { value: true })
      document.dispatchEvent(back)
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ *
   *  Panel infrastructure
   * ------------------------------------------------------------------ */
  function apOpenPanel(name, opts) {
    if (!ap.panelHost) return
    ap.panelReturnFocus = (ap.panel && ap.tvFocus[ap.tvFocusIdx] && ap.tvFocus[ap.tvFocusIdx].getAttribute && ap.tvFocus[ap.tvFocusIdx].getAttribute('data-ap-key')) || ('media:' + (ap.panel || ''))
    if (name === 'subs') {
      var tech = apTech()
      var tracks = apSubTracks(tech)
      var ch = apChannel()
      var currentKey = ''
      try { currentKey = (ch && pbPrefs.subs[ch.id]) || '' } catch (e) { /* ignore */ }
      var sel = null
      for (var i = 0; i < tracks.length; i++) if (tracks[i].key === currentKey || tracks[i].selected) { sel = tracks[i]; break }
      if (currentKey === 'off') sel = null
      var lang = 'None'
      if (sel && currentKey !== 'off') lang = sel.langLabel || 'Unknown'
      else {
        for (var j = 0; j < tracks.length; j++) if (tracks[j].selected) { lang = tracks[j].langLabel || 'Unknown'; break }
      }
      ap.subLang = lang
    }
    if (name === 'party') ap.party = ap.party || { mode: 'home', status: '' }
    ap.panel = name
    apShowHud()
    ap.hud.classList.add('vs-ap-panel-open')
    ap.panelHost.classList.add('open')
    apRenderPanel()
    apSyncMediaActive()
    if (isTV) setTimeout(apTvFocusFirst, 30)
  }
  function apClosePanel(restoreFocus) {
    if (!ap.panel) return
    var was = ap.panel
    ap.panel = null
    if (ap.panelHost) { ap.panelHost.classList.remove('open'); ap.panelHost.innerHTML = '' }
    if (ap.hud) ap.hud.classList.remove('vs-ap-panel-open')
    apSyncMediaActive()
    if (isTV) apClearTvFocusClass()
    if (restoreFocus !== false) {
      // Restore focus to the media button that opened the panel (TV + pointer focus).
      var key = was === 'party' ? 'party' : was
      var target = (key === 'party') ? ap.actions && ap.actions.party : ap.mediaBtns && ap.mediaBtns[key]
      if (isTV && target) { apTvFocusEl(target) } else if (target) { try { target.focus({ preventScroll: true }) } catch (e) { /* ignore */ } }
    }
    apShowHud()
  }
  function apSyncMediaActive() {
    if (!ap) return
    if (ap.mediaBtns) Object.keys(ap.mediaBtns).forEach(function (k) { ap.mediaBtns[k].classList.toggle('is-active', ap.panel === k) })
    if (ap.actions) {
      ap.actions.party.classList.toggle('is-active', ap.panel === 'party')
      // Surface platform capability state for external/PiP actions.
      var extOk = (!isTV && window.vistaarDesktop && typeof window.vistaarDesktop.openExternalPlayer === 'function') || !!(window.AndroidTV && typeof window.AndroidTV.openExternalPlayer === 'function')
      var pipOk = (!isTV) || !!(window.AndroidTV && typeof window.AndroidTV.enterPictureInPicture === 'function')
      ap.actions.external.classList.toggle('is-disabled', !extOk)
      ap.actions.external.title = extOk ? 'Open in external player' : 'External player is not supported on this device'
      ap.actions.pip.classList.toggle('is-disabled', !pipOk)
      ap.actions.pip.title = pipOk ? 'Picture-in-Picture' : 'Picture-in-Picture is not supported on this device'
    }
  }
  function apPanelShell(cls, title, subtitle) {
    var host = ap.panelHost
    host.innerHTML = ''
    var scrim = apEl('div', 'vs-ap-scrim')
    scrim.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apClosePanel() })
    host.appendChild(scrim)
    var panel = apEl('div', 'vs-ap-panel ' + cls)
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', title)
    var head = apEl('div', 'vs-ap-ph')
    var h = apEl('h2', '', title)
    head.appendChild(h)
    if (subtitle) head.appendChild(apEl('span', 'sub', subtitle))
    var x = apEl('button', 'vs-ap-x')
    x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.title = 'Close (Esc / Back)'
    x.innerHTML = apSvg(AP_ICON.close, 22)
    x.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apClosePanel() })
    head.appendChild(x)
    panel.appendChild(head)
    host.appendChild(panel)
    return panel
  }
  function apOptButton(opt, selected, disabled, onPick) {
    var b = apEl('button', 'vs-ap-opt' + (selected ? ' is-selected' : '') + (disabled ? ' is-disabled' : ''))
    b.type = 'button'
    b.setAttribute('data-f', '')
    if (opt.focusKey) b.setAttribute('data-ap-key', opt.focusKey)
    b.setAttribute('data-ap-act', 'pick')
    if (opt.focusValue !== undefined) b.setAttribute('data-ap-value', String(opt.focusValue))
    var l = apEl('div', 'l')
    l.appendChild(apEl('div', 'a1', opt.label))
    if (opt.desc) l.appendChild(apEl('div', 'a2', opt.desc))
    b.appendChild(l)
    if (selected) { var t = apEl('span', 'tick'); t.innerHTML = apSvg(AP_ICON.check, 24); b.appendChild(t) }
    if (selected) b.setAttribute('aria-pressed', 'true')
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      if (disabled) return
      if (onPick) onPick(opt)
    })
    return b
  }

  function apRenderPanel() {
    var name = ap.panel
    if (!name) return
    if (name === 'aspect') apRenderAspectPanel()
    else if (name === 'speed') apRenderSpeedPanel()
    else if (name === 'subs') apRenderSubsPanel()
    else if (name === 'audio') apRenderAudioPanel()
    else if (name === 'sources') apRenderSourcesPanel()
    else if (name === 'info') apRenderInfoPanel()
    else if (name === 'party') apRenderPartyPanel()
    if (isTV) setTimeout(apTvRefreshFocusables, 0)
  }

  /* ---------------- Aspect ratio panel ---------------- */
  function apRenderAspectPanel() {
    var panel = apPanelShell('aspect', 'Aspect Ratio')
    var body = apEl('div', 'vs-ap-pbody')
    body.appendChild(apEl('p', 'vs-ap-note', 'Changes apply immediately to the video.'))
    AP_ASPECT_OPTIONS.forEach(function (o) {
      body.appendChild(apOptButton({ label: o.label, desc: o.desc, focusKey: 'aspect:' + o.id, focusValue: o.id }, pbPrefs.aspect === o.id, false, function () {
        apSetAspect(o.id)
        apClosePanel()
      }))
    })
    panel.appendChild(body)
  }

  /* ---------------- Playback speed panel ---------------- */
  function apRenderSpeedPanel() {
    var panel = apPanelShell('speed', 'Playback speed')
    var body = apEl('div', 'vs-ap-pbody')
    var live = apIsLive()
    if (live) body.appendChild(apEl('p', 'vs-ap-note', 'Playback speed is unavailable on live streams. Choose a movie or episode (VOD) to slow down or speed up playback.'))
    else body.appendChild(apEl('p', 'vs-ap-note', 'Applies to the current video. 1.0x is normal speed; choosing a speed updates the engine immediately.'))
    var v = apVideo()
    var actual = 1
    try { actual = Number(v && v.playbackRate) || 1 } catch (e) { actual = 1 }
    AP_SPEED_OPTIONS.forEach(function (s) {
      var selected = !live && Math.abs(actual - s) < 0.01
      var row = apOptButton({ label: apSpeedLabelClean(s), focusKey: 'speed:' + s, focusValue: String(s) }, selected, live, function () {
        apSetSpeed(s, true)
        apSyncMediaActive()
        apRenderSpeedPanel()
        if (isTV) setTimeout(apTvRefreshFocusables, 0)
      })
      body.appendChild(row)
    })
    panel.appendChild(body)
  }

  /* ---------------- Subtitle helpers ---------------- */
  function apSubStyle() {
    if (!pbPrefs.subStyle) pbPrefs.subStyle = pbNormSubStyle(null)
    return pbPrefs.subStyle
  }
  function apSubTracks(tech) {
    var raw = []
    try { raw = typeof pbTextList === 'function' ? pbTextList(tech) : [] } catch (e) { raw = [] }
    return raw.map(function (t) {
      var langRaw = String(t.lang || (t.raw && (t.raw.language || t.raw.lang)) || '').trim()
      var nice = apLang(langRaw) || langRaw
      var title = String(t.name || (t.raw && (t.raw.name || t.raw.label)) || ('Subtitle ' + (t.index + 1)))
      // pbTextList produces "Label - Language"; keep the primary label for the track title.
      var cleanTitle = title
      if (nice && title.toLowerCase().indexOf(' - ' + nice.toLowerCase()) > 0) cleanTitle = title.slice(0, title.toLowerCase().indexOf(' - ' + nice.toLowerCase()))
      var isHls = !!(tech && tech.hls)
      var fmt = isHls ? 'WebVTT' : (t.raw && t.raw.kind === 'captions' ? 'Captions' : (t.raw && t.raw.kind === 'subtitles' ? 'WebVTT' : (t.raw && t.raw.kind ? String(t.raw.kind) : 'Embedded')))
      return {
        index: t.index, key: t.key, name: cleanTitle || nice || 'Unknown', lang: langRaw,
        langLabel: nice || 'Unknown', raw: t.raw, selected: !!t.selected,
        format: fmt, source: t.raw && t.raw.source ? String(t.raw.source) : (isHls ? 'HLS stream' : 'Embedded'),
      }
    })
  }
  function apActiveSubTrackKey(tech) {
    try {
      var ch = apChannel()
      if (ch && pbPrefs.subs[ch.id] && pbPrefs.subs[ch.id] !== 'off' && pbPrefs.subs[ch.id] !== 'auto') return pbPrefs.subs[ch.id]
    } catch (e) { /* ignore */ }
    var tracks = apSubTracks(tech)
    for (var i = 0; i < tracks.length; i++) if (tracks[i].selected) return tracks[i].key
    return ''
  }
  function apSubCueTrack(tech, pick) {
    var v = apVideo()
    if (!v) return null
    try {
      var tr = v.textTracks
      if (!tr) return null
      if (pick && pick.raw && typeof pick.raw === 'object' && 'mode' in pick.raw && typeof pick.raw.startTime !== 'undefined' || (pick && pick.raw && pick.raw.kind)) {
        // Native TextTrack from pbTextList.
        return pick.raw
      }
    } catch (e) { /* ignore */ }
    try {
      var all = []
      for (var i = 0; i < v.textTracks.length; i++) {
        var t = v.textTracks[i]
        if (t && (t.kind === 'subtitles' || t.kind === 'captions')) all.push(t)
      }
      if (tech && tech.hls && pick && typeof pick.index === 'number') {
        // HLS.js creates one native text track per subtitle track in manifest order.
        if (all[pick.index]) return all[pick.index]
      }
      if (pick) {
        for (var j = 0; j < all.length; j++) {
          if ((all[j].language || '') === (pick.lang || '') && (!all[j].label || !pick.name || all[j].label.toLowerCase().indexOf(String(pick.name).toLowerCase()) >= 0)) return all[j]
        }
        for (var k = 0; k < all.length; k++) if ((all[k].language || '') === (pick.lang || '')) return all[k]
      }
    } catch (e) { /* ignore */ }
    return null
  }
  function apApplySubtitleMode() {
    var v = apVideo(), tech = apTech(), ch = apChannel()
    if (!v || !ch) return
    var saved = pbPrefs.subs[ch.id] || ''
    var tracks = apSubTracks(tech)
    var pick = null
    if (saved && saved !== 'off' && saved !== 'auto') pick = tracks.filter(function (t) { return t.key === saved })[0] || null
    else if (saved === 'auto') pick = tracks[0] || null
    var nativeTracks = []
    try { for (var i = 0; i < v.textTracks.length; i++) { var t = v.textTracks[i]; if (t && (t.kind === 'subtitles' || t.kind === 'captions')) nativeTracks.push(t) } } catch (e) { /* ignore */ }
    var chosen = pick ? apSubCueTrack(tech, pick) : null
    try {
      if (tech && tech.hls) {
        // Let HLS.js deliver cues but render captions ourselves for full style + delay control.
        tech.hls.subtitleDisplay = false
      }
    } catch (e) { /* ignore */ }
    nativeTracks.forEach(function (t) {
      try { t.mode = (chosen && t === chosen) ? 'hidden' : 'disabled' } catch (e) { /* ignore */ }
    })
    // If hls.js didn't yield a usable native track, try again via index after it adds tracks.
    if (pick && !chosen && tech && tech.hls) {
      try {
        var cands = []
        for (var q = 0; q < v.textTracks.length; q++) { var tt = v.textTracks[q]; if (tt && (tt.kind === 'subtitles' || tt.kind === 'captions')) cands.push(tt) }
        if (cands[pick.index]) { cands[pick.index].mode = 'hidden'; chosen = cands[pick.index] }
      } catch (e) { /* ignore */ }
    }
    ap.cueTrack = chosen || null
    ap.subAppliedTrackKey = pick ? pick.key : ''
  }
  function apSubSelect(track) {
    var v = apVideo(), tech = apTech(), ch = apChannel()
    if (!ch) return
    if (!track) {
      pbPrefs.subs[ch.id] = 'off'; pbSavePrefs()
      try { if (typeof pbSubOff === 'function') pbSubOff(tech) } catch (e) { /* ignore */ }
      ap.cueTrack = null; ap.subAppliedTrackKey = ''
      ap.subLastText = ''
      apRenderSubOverlay(true)
      return
    }
    pbPrefs.subs[ch.id] = track.key
    pbSavePrefs()
    try { if (typeof pbSubSelect === 'function') pbSubSelect(tech, { index: track.index, key: track.key, lang: track.lang, name: track.name, raw: track.raw }) } catch (e) { /* ignore */ }
    // Re-evaluate one tick later so HLS.js has created/switched the native track.
    ap.cueTrack = null
    setTimeout(function () { try { apApplySubtitleMode() } catch (e) { /* ignore */ } }, 60)
    setTimeout(function () { try { apApplySubtitleMode() } catch (e) { /* ignore */ } }, 450)
  }
  function apRenderSubOverlay(force) {
    var st = ap.subEl
    if (!st) return
    var v = apVideo(), ch = apChannel()
    var span = st.firstElementChild
    var text = ''
    if (v && ch && !apIsSubOff(ch)) {
      var track = ap.cueTrack
      if (!track) { try { apApplySubtitleMode(); track = ap.cueTrack } catch (e) { /* ignore */ } }
      if (track && track.cues && track.cues.length) {
        var style = apSubStyle()
        var t = Number(v.currentTime) || 0
        var delay = (Number(style.delayMs) || 0) / 1000
        var lines = []
        for (var i = 0; i < track.cues.length; i++) {
          var c = track.cues[i]
          if (!c) continue
          if (t >= c.startTime + delay - 0.001 && t <= c.endTime + delay + 0.001) {
            var s = String(c.text == null ? '' : c.text)
            s = s.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '')
            s = s.split(/\r?\n/).filter(function (line) { return !/^\s*(align|line|position|size|vertical|region):/i.test(line) }).join('\n').trim()
            if (s) lines.push(s)
          }
        }
        text = lines.join('\n')
        if (text) {
          var fs = apClamp(Number(style.size) || 28, 14, 96)
          var col = apHexToRgba(style.color || '#ffffff', apClamp(Number(style.textOpacity), 0, 100) / 100)
          var bg = apHexToRgba(style.bgColor || '#000000', apClamp(Number(style.bgOpacity), 0, 100) / 100)
          var oc = apHexToRgba(style.outlineColor || '#000000', apClamp(Number(style.outlineOpacity), 0, 100) / 100)
          span.style.fontFamily = AP_FONTS[style.font] || AP_FONTS.Default
          span.style.fontSize = fs + 'px'
          span.style.fontWeight = style.bold ? '800' : '500'
          span.style.color = col
          span.style.background = style.bgOpacity > 0 ? bg : 'transparent'
          var shadows = []
          if (style.outline) shadows.push('-1.6px -1.6px 0 ' + oc, '1.6px -1.6px 0 ' + oc, '-1.6px 1.6px 0 ' + oc, '1.6px 1.6px 0 ' + oc)
          if (style.shadow) shadows.push('0 4px 8px rgba(0,0,0,.85)')
          span.style.textShadow = shadows.length ? shadows.join(', ') : 'none'
          span.style.webkitTextStroke = style.outline ? ('1px ' + oc) : '0'
          span.style.textDecoration = 'none'
          span.style.padding = '2px 12px 3px'
          var offset = apClamp(Number(style.bottomOffset) || 0, 0, 200)
          st.style.bottom = (56 + offset) + 'px'
        }
      }
    }
    if (!text) {
      if (ap.subShown || force) { st.classList.remove('on'); ap.subShown = false; ap.subLastText = '' }
      return
    }
    if (force || ap.subLastText !== text) { span.textContent = text; ap.subLastText = text }
    if (!ap.subShown) { st.classList.add('on'); ap.subShown = true }
  }
  function apIsSubOff(ch) {
    try { if (!ch) return true; var sk = pbPrefs.subs[ch.id]; if (sk === 'off') return true; if (!sk) { var cap = window.__luciferTvPro && typeof window.__luciferTvPro.captionsDefault === 'function' && window.__luciferTvPro.captionsDefault(); return !cap } } catch (e) { /* ignore */ }
    return false
  }

  /* ---------------- Subtitles panel ---------------- */
  function apRenderSubsPanel(keepScroll) {
    var tech = apTech(), ch = apChannel()
    var tracks = apSubTracks(tech)
    var saved = ch ? (pbPrefs.subs[ch.id] || '') : ''
    var selectedTrack = null
    if (saved && saved !== 'off' && saved !== 'auto') selectedTrack = tracks.filter(function (t) { return t.key === saved })[0] || null
    else if (saved === 'auto') selectedTrack = tracks[0] || null
    else if (!saved) { for (var i = 0; i < tracks.length; i++) if (tracks[i].selected) { selectedTrack = tracks[i]; break } }
    if (saved === 'off') selectedTrack = null
    var curLang = ap.subLang
    if (curLang === null || curLang === undefined) curLang = selectedTrack ? selectedTrack.langLabel : 'None'
    if (curLang !== 'None') {
      var has = tracks.some(function (t) { return t.langLabel === curLang })
      if (!has) curLang = selectedTrack ? selectedTrack.langLabel : 'None'
    }
    var langMap = {}
    tracks.forEach(function (t) { langMap[t.langLabel] = (langMap[t.langLabel] || 0) + 1 })
    var langNames = Object.keys(langMap).sort(function (a, b) { return a.localeCompare(b) })
    if (langNames.indexOf('Unknown') >= 0) { langNames.splice(langNames.indexOf('Unknown'), 1); langNames.unshift('Unknown') }

    var host = ap.panelHost
    host.innerHTML = ''
    var scrim = apEl('div', 'vs-ap-scrim'); scrim.addEventListener('click', function () { apClosePanel() })
    host.appendChild(scrim)
    var panel = apEl('div', 'vs-ap-panel subs')
    var head = apEl('div', 'vs-ap-ph')
    head.appendChild(apEl('h2', '', 'Subtitles'))
    var x = apEl('button', 'vs-ap-x'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.title = 'Close (Esc / Back)'; x.innerHTML = apSvg(AP_ICON.close, 22)
    x.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apClosePanel() })
    head.appendChild(x)
    panel.appendChild(head)
    var wrap = apEl('div', 'vs-ap-subwrap')

    // Column 1 — languages
    var colL = apEl('div', 'vs-ap-scol langs')
    colL.appendChild(apEl('h3', '', 'Languages'))
    var noneRow = apEl('button', 'vs-ap-lrow' + (curLang === 'None' ? ' is-selected' : ''))
    noneRow.type = 'button'; noneRow.setAttribute('data-ap-key', 'sub-lang:None'); noneRow.setAttribute('data-f', '')
    noneRow.innerHTML = '<span class="lb">None</span>'
    noneRow.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apSubSelect(null); ap.subLang = 'None'; apRenderSubsPanel() })
    colL.appendChild(noneRow)
    langNames.forEach(function (ln) {
      var row = apEl('button', 'vs-ap-lrow' + (curLang === ln ? ' is-selected' : ''))
      row.type = 'button'; row.setAttribute('data-ap-key', 'sub-lang:' + ln); row.setAttribute('data-f', '')
      row.innerHTML = '<span class="lb"></span><span class="vs-ap-count">' + langMap[ln] + '</span>'
      row.querySelector('.lb').textContent = ln
      row.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        ap.subLang = ln
        apRenderSubsPanel()
      })
      colL.appendChild(row)
    })
    wrap.appendChild(colL)

    // Column 2 — tracks
    var colT = apEl('div', 'vs-ap-scol tracks')
    colT.appendChild(apEl('h3', '', 'Subtitles'))
    var visible = (curLang === 'None') ? [] : tracks.filter(function (t) { return t.langLabel === curLang })
    if (saved === 'auto' && selectedTrack) colT.appendChild(apEl('p', 'vs-ap-note', 'Auto is on — showing a detected embedded track. Selecting a track saves it for this channel.'))
    if (!visible.length) {
      var empt = apEl('div', 'vs-ap-empty')
      empt.textContent = curLang === 'None' ? 'Subtitles are off. Pick a language on the left, then choose a subtitle track.' : (tracks.length ? 'No tracks in this language.' : 'No embedded subtitle tracks were detected on this channel.')
      colT.appendChild(empt)
    } else {
      visible.forEach(function (t) {
        var b = apEl('button', 'vs-ap-trow' + (selectedTrack && selectedTrack.key === t.key ? ' is-selected' : ''))
        b.type = 'button'; b.setAttribute('data-ap-key', 'sub-track:' + t.key); b.setAttribute('data-f', '')
        var badge = apEl('span', 'vs-ap-tbadge', t.format + ' · ' + t.source)
        var tt = apEl('div', 'tt')
        var nm = apEl('span', '', t.name); tt.appendChild(nm)
        if (selectedTrack && selectedTrack.key === t.key) { var ck = apEl('span'); ck.innerHTML = apSvg(AP_ICON.check, 24); tt.appendChild(ck) }
        var st = apEl('div', 'st', t.key.split('#')[0] || ('track ' + (t.index + 1)))
        b.appendChild(badge); b.appendChild(tt); b.appendChild(st)
        b.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation()
          apSubSelect(t)
          ap.subLang = t.langLabel
          apRenderSubsPanel()
        })
        colT.appendChild(b)
      })
    }
    wrap.appendChild(colT)

    // Column 3 — style
    var colS = apEl('div', 'vs-ap-scol style')
    colS.appendChild(apEl('h3', '', 'Style'))
    var style = apSubStyle()
    function saveStyle() { pbPrefs.subStyle = style; pbSavePrefs(); apRenderSubOverlay(true) }
    function section(label) { var w = apEl('div', 'vs-ap-srow'); w.appendChild(apEl('span', 'lb', label)); colS.appendChild(w); return w }
    function stepper(parent, label, valueText, onMinus, onPlus, keyBase) {
      var row = section(label)
      var ctl = apEl('div', 'vs-ap-ctl')
      var minus = apEl('button', 'vs-ap-step', '−'); minus.type = 'button'; minus.setAttribute('data-f', ''); minus.setAttribute('data-ap-key', keyBase + '-'); minus.setAttribute('aria-label', 'Decrease ' + label)
      minus.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); onMinus() })
      var val = apEl('div', 'vs-ap-val', valueText)
      var plus = apEl('button', 'vs-ap-step', '+'); plus.type = 'button'; plus.setAttribute('data-f', ''); plus.setAttribute('data-ap-key', keyBase + '+'); plus.setAttribute('aria-label', 'Increase ' + label)
      plus.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); onPlus() })
      ctl.appendChild(minus); ctl.appendChild(val); ctl.appendChild(plus)
      row.appendChild(ctl)
      return { val: val, minus: minus, plus: plus }
    }
    function swatches(parent, selected, onPick, keyBase) {
      var row = apEl('div', 'vs-ap-swatches')
      AP_COLORS.forEach(function (col, idx) {
        var sw = apEl('button', 'vs-ap-swatch' + (String(col).toLowerCase() === String(selected).toLowerCase() ? ' sel' : '') + (col === '#000000' ? ' dark' : ''))
        sw.type = 'button'; sw.style.background = col; sw.setAttribute('data-f', '')
        sw.setAttribute('data-ap-key', keyBase + ':' + idx)
        sw.setAttribute('aria-label', 'Colour ' + col)
        sw.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); onPick(col) })
        row.appendChild(sw)
      })
      // Custom colour picker swatch (visual palette still follows the reference).
      var custom = apEl('input', 'vs-ap-swatch')
      custom.type = 'color'; custom.value = /^#[0-9a-f]{6}$/i.test(selected) ? selected : '#ffffff'
      custom.title = 'Custom colour'; custom.setAttribute('data-f', '')
      custom.setAttribute('data-ap-key', keyBase + ':custom')
      custom.style.background = custom.value; custom.style.padding = '0'; custom.style.cursor = 'pointer'; custom.style.overflow = 'hidden'
      custom.addEventListener('change', function () { onPick(String(custom.value).toLowerCase()) })
      custom.addEventListener('click', function (ev) { ev.stopPropagation() })
      row.appendChild(custom)
      parent.appendChild(row)
      return row
    }

    // Delay
    stepper(colS, 'Subtitle Delay', apDelayText(style.delayMs),
      function () { style.delayMs = apClamp((Number(style.delayMs) || 0) - 50, -10000, 10000); saveStyle(); apRenderSubsPanel() },
      function () { style.delayMs = apClamp((Number(style.delayMs) || 0) + 50, -10000, 10000); saveStyle(); apRenderSubsPanel() }, 'sub-delay')
    var delayRow = colS.lastChild
    var resetDelay = apEl('button', 'vs-ap-pill', 'Reset'); resetDelay.type = 'button'; resetDelay.setAttribute('data-f', ''); resetDelay.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); style.delayMs = 0; saveStyle(); apRenderSubsPanel() })
    delayRow.querySelector('.vs-ap-ctl').appendChild(resetDelay)

    // Format info line
    var fmtLine = apEl('p', 'vs-ap-note')
    fmtLine.style.marginTop = '-4px'
    var activeFmt = selectedTrack ? (selectedTrack.format + ' · ' + selectedTrack.source) : (curLang === 'None' ? 'Subtitles off' : 'No active track')
    fmtLine.textContent = 'Format: ' + activeFmt
    colS.appendChild(fmtLine)

    // Font
    var fontRow = section('Font')
    var fontWrap = apEl('div', 'vs-ap-pillrow')
    Object.keys(AP_FONTS).forEach(function (fname) {
      var f = apEl('button', 'vs-ap-pill' + (style.font === fname ? ' on' : ''), fname)
      f.type = 'button'; f.setAttribute('data-f', ''); f.setAttribute('data-ap-key', 'sub-font:' + fname)
      f.style.fontFamily = AP_FONTS[fname]
      f.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); style.font = fname; saveStyle(); apRenderSubsPanel() })
      fontWrap.appendChild(f)
    })
    fontRow.appendChild(fontWrap)

    // Font size
    stepper(colS, 'Font Size', Math.round(style.size) + 'px',
      function () { style.size = apClamp((Number(style.size) || 28) - 2, 14, 96); saveStyle(); apRenderSubsPanel() },
      function () { style.size = apClamp((Number(style.size) || 28) + 2, 14, 96); saveStyle(); apRenderSubsPanel() }, 'sub-size')
    // Bold
    var boldRow = section('Bold')
    var boldWrap = apEl('div', 'vs-ap-pillrow')
    ;[{ v: true, l: 'On' }, { v: false, l: 'Off' }].forEach(function (o) {
      var b = apEl('button', 'vs-ap-pill' + (!!style.bold === o.v ? ' on' : ''), o.l); b.type = 'button'; b.setAttribute('data-f', ''); b.setAttribute('data-ap-key', 'sub-bold:' + o.l)
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); style.bold = o.v; saveStyle(); apRenderSubsPanel() })
      boldWrap.appendChild(b)
    })
    boldRow.appendChild(boldWrap)
    // Color
    var colRow = section('Color')
    swatches(colRow, style.color, function (c) { style.color = c; saveStyle(); apRenderSubsPanel() }, 'sub-color')
    // Opacity
    stepper(colS, 'Text Opacity', Math.round(style.textOpacity) + '%',
      function () { style.textOpacity = apClamp((Number(style.textOpacity) || 100) - 5, 0, 100); saveStyle(); apRenderSubsPanel() },
      function () { style.textOpacity = apClamp((Number(style.textOpacity) || 100) + 5, 0, 100); saveStyle(); apRenderSubsPanel() }, 'sub-topacity')
    // Background color
    var bgRow = section('Background Color')
    swatches(bgRow, style.bgColor, function (c) { style.bgColor = c; saveStyle(); apRenderSubsPanel() }, 'sub-bgcolor')
    // Background opacity
    stepper(colS, 'Background opacity', Math.round(style.bgOpacity) + '%',
      function () { style.bgOpacity = apClamp((Number(style.bgOpacity) || 0) - 5, 0, 100); saveStyle(); apRenderSubsPanel() },
      function () { style.bgOpacity = apClamp((Number(style.bgOpacity) || 0) + 5, 0, 100); saveStyle(); apRenderSubsPanel() }, 'sub-bgopacity')
    // Outline
    var outRow = section('Outline')
    var outWrap = apEl('div', 'vs-ap-pillrow')
    ;[{ v: true, l: 'On' }, { v: false, l: 'Off' }].forEach(function (o) {
      var b = apEl('button', 'vs-ap-pill' + (!!style.outline === o.v ? ' on' : ''), o.l); b.type = 'button'; b.setAttribute('data-f', ''); b.setAttribute('data-ap-key', 'sub-outline:' + o.l)
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); style.outline = o.v; saveStyle(); apRenderSubsPanel() })
      outWrap.appendChild(b)
    })
    outRow.appendChild(outWrap)
    var ocRow = section('Outline Color')
    swatches(ocRow, style.outlineColor, function (c) { style.outlineColor = c; saveStyle(); apRenderSubsPanel() }, 'sub-oc')
    stepper(colS, 'Outline opacity', Math.round(style.outlineOpacity) + '%',
      function () { style.outlineOpacity = apClamp((Number(style.outlineOpacity) || 100) - 5, 0, 100); saveStyle(); apRenderSubsPanel() },
      function () { style.outlineOpacity = apClamp((Number(style.outlineOpacity) || 100) + 5, 0, 100); saveStyle(); apRenderSubsPanel() }, 'sub-oopacity')
    // Drop shadow
    var shRow = section('Drop shadow')
    var shWrap = apEl('div', 'vs-ap-pillrow')
    ;[{ v: true, l: 'On' }, { v: false, l: 'Off' }].forEach(function (o) {
      var b = apEl('button', 'vs-ap-pill' + (!!style.shadow === o.v ? ' on' : ''), o.l); b.type = 'button'; b.setAttribute('data-f', ''); b.setAttribute('data-ap-key', 'sub-shadow:' + o.l)
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); style.shadow = o.v; saveStyle(); apRenderSubsPanel() })
      shWrap.appendChild(b)
    })
    shRow.appendChild(shWrap)
    // Bottom offset
    stepper(colS, 'Bottom Offset', Math.round(style.bottomOffset) + 'px',
      function () { style.bottomOffset = apClamp((Number(style.bottomOffset) || 0) - 4, 0, 200); saveStyle(); apRenderSubsPanel() },
      function () { style.bottomOffset = apClamp((Number(style.bottomOffset) || 0) + 4, 0, 200); saveStyle(); apRenderSubsPanel() }, 'sub-offset')
    // Auto sync
    var auto = apEl('div', 'vs-ap-autosync')
    auto.appendChild(apEl('div', 'lb', 'Auto Sync Status'))
    auto.appendChild(apEl('div', 'st', 'Manual timing · delay ' + apDelayText(style.delayMs) + '. Reload re-reads the selected subtitle cues; Capture sets the current delay as the sync baseline.'))
    var actRow = apEl('div', 'vs-ap-ctl')
    var reload = apEl('button', 'vs-ap-pill', 'Reload'); reload.type = 'button'; reload.setAttribute('data-f', ''); reload.setAttribute('data-ap-key', 'sub-reload')
    reload.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apSubReload(); apRenderSubsPanel() })
    var capture = apEl('button', 'vs-ap-pill', 'Capture'); capture.type = 'button'; capture.setAttribute('data-f', ''); capture.setAttribute('data-ap-key', 'sub-capture')
    capture.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); style.delayMs = 0; saveStyle(); apFlashStatus('Subtitle delay reset to 0 ms (captured)'); apRenderSubsPanel() })
    actRow.appendChild(reload); actRow.appendChild(capture)
    auto.appendChild(actRow)
    var resetApp = apEl('button', 'vs-ap-reset', 'Reset appearance'); resetApp.type = 'button'; resetApp.setAttribute('data-f', ''); resetApp.setAttribute('data-ap-key', 'sub-reset')
    resetApp.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); pbPrefs.subStyle = apNormStyle(null); pbSavePrefs(); apRenderSubOverlay(true); apRenderSubsPanel(); apFlashStatus('Subtitle appearance reset') })
    auto.appendChild(resetApp)
    colS.appendChild(auto)
    wrap.appendChild(colS)
    panel.appendChild(wrap)
    host.appendChild(panel)
    host.__subScroll = host.__subScroll || {}
  }
  function apNormStyle(raw) { return typeof pbNormSubStyle === 'function' ? pbNormSubStyle(raw) : Object.assign({}, AP_SUB_STYLE_DEFAULT) }
  function apDelayText(ms) {
    ms = Number(ms) || 0
    var s = (ms / 1000).toFixed(3)
    return (ms >= 0 ? '+' : '') + s + 's'
  }
  function apSubReload() {
    var tech = apTech(), ch = apChannel()
    try {
      if (tech && tech.hls && tech.hls.subtitleTracks) {
        var cur = tech.hls.subtitleTrack
        ap.subAppliedTrackKey = ''
        // Re-select forces HLS.js to re-emit cues; custom overlay re-reads them.
        if (cur >= 0) { tech.hls.subtitleTrack = -1; setTimeout(function () { try { tech.hls.subtitleTrack = cur } catch (e) { /* ignore */ } }, 40) }
      }
    } catch (e) { /* ignore */ }
    ap.cueTrack = null
    setTimeout(function () { try { apApplySubtitleMode() } catch (e) { /* ignore */ } }, 80)
    setTimeout(function () { try { apApplySubtitleMode() } catch (e) { /* ignore */ } }, 500)
    apFlashStatus('Subtitles reloaded')
  }

  /* ---------------- Audio tracks panel ---------------- */
  function apAudioTracks() {
    var tech = apTech()
    try { return typeof pbAudioList === 'function' ? pbAudioList(tech) : [] } catch (e) { return [] }
  }
  function apAudioParts(a) {
    var nice = apLang(a.lang) || ''
    var raw = String(a.name || '').trim()
    if (!nice) nice = apLang(raw.split(/[\s(·]/)[0] || '') || ''
    var base = raw
    if (nice && base.toLowerCase().endsWith(' - ' + nice.toLowerCase())) base = base.slice(0, -(nice.length + 3)).trim()
    if (!base || base.toLowerCase() === nice.toLowerCase() || /^[A-Z]{2,3}$/.test(base) || (a.lang && base.toLowerCase() === String(a.lang).toLowerCase())) base = ''
    var title = base && nice ? (base + ' · ' + nice) : (nice || base || raw || 'Audio')
    return { title: title, nice: nice, base: base }
  }
  function apRenderAudioPanel() {
    var panel = apPanelShell('audio', 'Audio Tracks')
    var body = apEl('div', 'vs-ap-pbody')
    var tech = apTech(), ch = apChannel()
    var tracks = apAudioTracks()
    if (!tracks.length) {
      body.appendChild(apEl('div', 'vs-ap-empty', 'No alternative audio tracks were reported on this channel. The default stream audio is playing.'))
    } else {
      var saved = ch ? (pbPrefs.audio[ch.id] || '') : ''
      var sel = tracks.filter(function (a) { return a.selected })[0] || null
      var auto = apOptButton({
        label: 'Auto / default', desc: sel ? ('Channel default · currently ' + apAudioParts(sel).title) : 'Use the channel default audio', focusKey: 'audio:auto', focusValue: '__auto',
      }, !saved, false, function () {
        if (!ch) return
        delete pbPrefs.audio[ch.id]; pbSavePrefs(); pbApply.audioDone = true
        if (sel) { try { pbSelectAudio(tech, sel) } catch (e) { /* ignore */ } }
        apFlashStatus('Audio: Auto / default')
        apSyncMediaActive(); apRenderAudioPanel()
      })
      body.appendChild(auto)
      var grp = apEl('div', 'vs-ap-sep'); body.appendChild(grp)
      tracks.forEach(function (a) {
        var selected = saved ? (a.key === saved) : !!a.selected
        var aparts = apAudioParts(a)
        var title = aparts.title
        var subBits = []
        if (aparts.base && title.toLowerCase().indexOf(aparts.base.toLowerCase()) < 0) subBits.push(aparts.base)
        var detail = ''
        try {
          if (tech && tech.hls && tech.hls.levels && tech.hls.levels.length) {
            var lv = tech.hls.levels[tech.hls.currentLevel >= 0 ? tech.hls.currentLevel : 0]
            if (lv && lv.audioCodec) detail = String(lv.audioCodec)
          }
          if (tech && tech.shaka && typeof tech.shaka.getActiveVariantTrack === 'function') {
            var vt = tech.shaka.getActiveVariantTrack(true)
            if (vt) { detail = [vt.audioCodec, vt.audioChannelsCount ? (vt.audioChannelsCount + ' ch') : ''].filter(Boolean).join(' · ') }
          }
        } catch (e) { /* ignore */ }
        if (detail) subBits.push(detail)
        subBits.push(a.selected ? 'Currently playing' : 'Select audio track')
        var b = apOptButton({ label: title, desc: subBits.join(' · '), focusKey: 'audio:' + a.key, focusValue: a.key }, selected, false, function () {
          if (!ch) return
          pbPrefs.audio[ch.id] = a.key; pbSavePrefs(); pbApply.audioDone = true
          try { pbSelectAudio(tech, a) } catch (e) { /* ignore */ }
          apFlashStatus('Audio: ' + title)
          apSyncMediaActive(); apRenderAudioPanel()
        })
        body.appendChild(b)
      })
    }
    panel.appendChild(body)
  }

  /* ---------------- Sources panel ---------------- */
  function apSourceCatalog() {
    var list = []
    try { if (window.__vistaarSourceApi && typeof window.__vistaarSourceApi.list === 'function') list = window.__vistaarSourceApi.list() || [] } catch (e) { list = [] }
    if (!list.length) { try { if (window.__MS_SOURCES) list = window.__MS_SOURCES.map(function (s) { return { id: s.id, name: s.name, uri: s.uri } }) } catch (e) { /* ignore */ } }
    return list || []
  }
  function apChannelSources(ch) {
    var out = []
    if (!ch) return out
    var cat = apSourceCatalog()
    var names = {}, uris = {}
    cat.forEach(function (s) { names[String(s.id)] = String(s.name || s.id); uris[String(s.id)] = String(s.uri || '') })
    var map = ch.__srcMap || {}
    var cur = String(ch.__srcCurrent || '')
    var ids = []
    if (ch.__srcIds && ch.__srcIds.length) ch.__srcIds.forEach(function (id) { if (ids.indexOf(String(id)) < 0) ids.push(String(id)) })
    Object.keys(map).forEach(function (id) { if (ids.indexOf(String(id)) < 0) ids.push(String(id)) })
    if (!ids.length) {
      if (ch.url) {
        out.push({ id: cur || 'direct', name: cur ? (names[cur] || cur) : 'Direct stream', type: ch.__vod ? 'VOD URL' : 'Direct URL', current: true, url: ch.url })
      }
      return out
    }
    ids.forEach(function (id) {
      var m = map[id] || {}
      var url = String(m.url || (id === cur ? ch.url : '') || '')
      if (!url && id !== cur) return
      var type = 'StreamBox source'
      var uri = uris[id] || ''
      if (/^https?:/i.test(uri)) {
        if (/\.m3u8?($|\?)/i.test(uri)) type = 'M3U8 playlist'
        else if (/\.php/i.test(uri)) type = 'PHP playlist'
        else if (/\bstb\b/i.test(uri)) type = 'STB playlist'
        else type = 'HTTP playlist'
      } else if (id === 'main-streambox' || !id) type = 'StreamBox source'
      else if (id === 'direct') type = 'Direct URL'
      var urlOnly = String(url).split('?')[0].toLowerCase()
      if (/\.mpd$/.test(urlOnly) || m.dash) type += ' · DASH'
      else if (/\.m3u8?$/.test(urlOnly)) type += ' · HLS'
      else if (/\.(mp4|webm|mkv|mov)$/.test(urlOnly)) type += ' · file'
      out.push({ id: id, name: names[id] || id || 'Source', type: type, current: id === cur || (cur === '' && out.length === 0), url: url, headers: m.headers || {}, ua: m.ua || '', ref: m.ref || '', clearKeys: m.clearKeys || {}, licenseUrl: m.licenseUrl || '', dash: !!m.dash || /\.mpd(\?|$)/i.test(url) })
    })
    return out
  }
  function apRenderSourcesPanel() {
    var ch = apChannel()
    var panel = apPanelShell('sources', 'Sources', ch ? String(ch.name || '') : '')
    var body = apEl('div', 'vs-ap-pbody')
    var list = apChannelSources(ch)
    body.appendChild(apEl('p', 'vs-ap-note', list.length > 1 ? 'Choose a source for this channel. Playback reloads with that source\'s URL and headers; current position is restored when the new source supports seeking.' : 'This channel has one playable source. Add matching channels in more StreamBox sources to switch between mirrors here.'))
    list.forEach(function (s) {
      var b = apEl('button', 'vs-ap-srcrow' + (s.current ? ' is-selected' : ''))
      b.type = 'button'; b.setAttribute('data-f', ''); b.setAttribute('data-ap-key', 'source:' + s.id)
      var ico = apEl('div', 'vs-ap-srcico'); ico.innerHTML = apSvg(AP_ICON.cloud, 24)
      var info = apEl('div', 'vs-ap-srcinfo')
      var nm = apEl('div', 'vs-ap-srcname')
      nm.textContent = s.name
      if (s.current) { var cur = apEl('span', 'vs-ap-cur', 'Current'); nm.appendChild(cur) }
      var sub = apEl('div', 'vs-ap-srcsub')
      var bits = '<span class="vs-ap-chip">' + apEscape(s.type) + '</span>'
      var host = apHostOf(s.url)
      if (host) bits += apEscape(host)
      if (s.current) {
        var v = apVideo()
        if (v && v.videoWidth) bits += ' · ' + v.videoWidth + '×' + v.videoHeight
      }
      sub.innerHTML = bits
      info.appendChild(nm); info.appendChild(sub)
      b.appendChild(ico); b.appendChild(info)
      if (s.current) { var ck = apEl('span', 'tick'); ck.innerHTML = apSvg(AP_ICON.check, 24); b.appendChild(ck) }
      b.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (s.current) return
        apSwitchSource(ch, s)
      })
      body.appendChild(b)
    })
    if (list.length <= 1) {
      var note = apEl('div', 'vs-ap-room')
      note.innerHTML = '<div class="vs-ap-k">Configured source catalogue</div><div class="vs-ap-srcsub" style="margin-top:8px">' + apEscape(apSourceCatalog().map(function (s) { return s.name }).join(' · ') || 'No extra sources configured') + '</div>'
      body.appendChild(note)
    }
    panel.appendChild(body)
  }
  function apSwitchSource(ch, src) {
    var v = apVideo(), bridge = apBridge()
    if (!bridge || typeof bridge.channels !== 'function' || typeof bridge.index !== 'function') { apFlashStatus('Source switching is not available right now', 2400); return }
    var pos = 0, wasVod = apIsFiniteVod(v)
    if (v) pos = Number(v.currentTime) || 0
    if (ap.switcher) return
    ap.switcher = { id: src.id, at: Date.now() }
    var arr = bridge.channels()
    var idx = bridge.index()
    if (!arr || !arr[idx]) { ap.switcher = null; apFlashStatus('Source switching is not available for this channel', 2400); return }
    var curCh = arr[idx]
    // Rebuild a channel view from the selected source mirror (same shape as __msView).
    var next = Object.assign({}, curCh)
    next.url = src.url
    next.ua = src.ua || ''
    next.ref = src.ref || ''
    next.headers = Object.assign({}, src.headers || {})
    next.clearKeys = Object.assign({}, src.clearKeys || {})
    next.licenseUrl = src.licenseUrl || ''
    next.dash = !!src.dash
    next.__srcCurrent = src.id
    arr[idx] = next
    apFlashStatus('Switching source: ' + src.name + '…', 1900)
    try { if (typeof bridge.reload === 'function') bridge.reload(); else throw new Error('no reload') } catch (e) {
      arr[idx] = curCh; ap.switcher = null; apFlashStatus('Could not switch source', 2400); return
    }
    if (ap.panel === 'sources') { apRenderSourcesPanel(); if (isTV) setTimeout(apTvRefreshFocusables, 0) }
    // Restore VOD position after the alternative source becomes seekable (max 15s wait).
    var start = Date.now()
    clearInterval(ap.switcher.timer)
    ap.switcher.timer = setInterval(function () {
      var nv = apVideo()
      if (ap.switcher && ap.switcher.id !== src.id) { clearInterval(ap.switcher.timer); return }
      var done = false
      if (nv && nv.readyState >= 1 && Number.isFinite(nv.duration) && nv.duration > 0) {
        if (wasVod && pos > 3 && pos < nv.duration - 1) {
          try { nv.currentTime = pos } catch (e) { /* ignore */ }
          apFlashStatus('Source: ' + src.name + ' · restored ' + apFmt(pos), 2400)
        } else {
          apFlashStatus('Source: ' + src.name, 2200)
        }
        done = true
      }
      if (done || Date.now() - start > 15000) {
        clearInterval(ap.switcher.timer); ap.switcher = null
        if (ap.panel === 'sources') { apRenderSourcesPanel(); if (isTV) setTimeout(apTvRefreshFocusables, 0) }
      }
    }, 350)
  }

  /* ---------------- Stream info panel ---------------- */
  function apStreamInfo() {
    var ch = apChannel() || {}, tech = apTech(), v = apVideo()
    var info = { source: [], video: [], audio: [], subtitle: [], playback: [] }
    function kv(label, value, na) { return { k: label, v: value, na: !!na } }
    var provider = apCurrentSourceName(ch)
    var host = apHostOf(ch.url || (ch.play && ch.play.url) || '')
    info.source.push(kv('Channel', ch.name || 'Unavailable', !ch.name))
    info.source.push(kv('Provider', provider || 'Unavailable', !provider))
    info.source.push(kv('Type', apBuiltUrlType() || 'Unavailable', !apBuiltUrlType()))
    info.source.push(kv('Origin', host || 'Local / provider', !host))
    info.source.push(kv('Category', (function () { try { if (ch.url && window.__v && window.__v.Free && window.__v.Free.catName) return window.__v.Free.catName(ch.lang) || '' } catch (e) { /* ignore */ } return '' })() || ch.category || '', !(ch.category || ch.url)))
    info.source.push(kv('Saved quality pref', (PB_QUALITIES && PB_QUALITIES[pbPrefs.quality]) || 'Auto', false))

    var hls = tech && tech.hls ? tech.hls : null
    var shaka = tech && tech.shaka ? tech.shaka : null
    var lvl = null
    if (hls && hls.levels && hls.levels.length) lvl = hls.levels[hls.currentLevel >= 0 ? hls.currentLevel : 0]
    var variant = null
    try { if (shaka && typeof shaka.getActiveVariantTrack === 'function') variant = shaka.getActiveVariantTrack(true) } catch (e) { variant = null }
    var vw = (v && v.videoWidth) || (lvl && lvl.width) || (variant && variant.width) || 0
    var vh = (v && v.videoHeight) || (lvl && lvl.height) || (variant && variant.height) || 0
    var codec = ''
    if (lvl && lvl.videoCodec) codec = String(lvl.videoCodec)
    else if (variant && variant.videoCodec) codec = String(variant.videoCodec)
    var fps = ''
    try {
      if (lvl) fps = String((lvl.attrs && (lvl.attrs['FRAME-RATE'] || lvl.attrs['frame-rate'])) || lvl.frameRate || '')
      if (!fps && variant) fps = String(variant.frameRate || '')
    } catch (e) { fps = '' }
    if (fps && Number(fps) > 0) fps = Number(fps).toFixed(Number(fps) % 1 ? 2 : 0) + ' fps'
    var bitrate = 0
    if (lvl && lvl.bitrate) bitrate = Number(lvl.bitrate)
    else if (variant && variant.bandwidth) bitrate = Number(variant.bandwidth)
    var bwText = bitrate > 0 ? (bitrate >= 1e6 ? (bitrate / 1e6).toFixed(2) + ' Mbps' : Math.round(bitrate / 1000) + ' kbps') : ''
    info.video.push(kv('Codec', codec || 'Not reported', !codec))
    info.video.push(kv('Resolution', vw && vh ? (vw + ' × ' + vh) : 'Not reported', !(vw && vh)))
    info.video.push(kv('Frame Rate', fps || 'Not reported', !fps))
    info.video.push(kv('Bitrate', bwText || 'Not reported', !bwText))
    info.video.push(kv('HDR', 'Not reported', true))
    info.video.push(kv('Decoder', hls ? 'HLS.js (MSE)' : (shaka ? 'Shaka Player (MSE)' : 'Browser native media'), false))

    var audioTracks = apAudioTracks()
    var selAudio = audioTracks.filter(function (a) { return a.selected })[0] || null
    var aCodec = ''
    if (lvl && lvl.audioCodec) aCodec = String(lvl.audioCodec)
    else if (variant && variant.audioCodec) aCodec = String(variant.audioCodec)
    var channels = ''
    var sampleRate = ''
    try {
      if (variant) {
        if (variant.audioChannelsCount) channels = variant.audioChannelsCount + ' ch'
        if (variant.audioSampleRate) sampleRate = Math.round(Number(variant.audioSampleRate) / 100) / 10 + ' kHz'
      }
    } catch (e) { /* ignore */ }
    var aLang = selAudio ? (apLang(selAudio.lang) || selAudio.lang || selAudio.name) : ''
    info.audio.push(kv('Codec', aCodec || 'Not reported', !aCodec))
    info.audio.push(kv('Channels', channels || 'Not reported', !channels))
    info.audio.push(kv('Sample Rate', sampleRate || 'Not reported', !sampleRate))
    info.audio.push(kv('Language', aLang || 'Default / not reported', !aLang))
    info.audio.push(kv('Tracks', audioTracks.length ? (audioTracks.length + ' discovered') : 'Default stream audio', !audioTracks.length))
    var aBitrate = ''
    if (lvl && lvl.audioBitrate) aBitrate = Math.round(Number(lvl.audioBitrate) / 1000) + ' kbps'
    else if (variant && variant.audioBandwidth) aBitrate = Math.round(Number(variant.audioBandwidth) / 1000) + ' kbps'
    info.audio.push(kv('Bitrate', aBitrate || 'Not reported', !aBitrate))

    var subTracks = apSubTracks(tech)
    var savedSub = ch.id ? (pbPrefs.subs[ch.id] || '') : ''
    var selSub = savedSub && savedSub !== 'off' && savedSub !== 'auto' ? subTracks.filter(function (t) { return t.key === savedSub })[0] : (savedSub === 'auto' ? subTracks[0] : null)
    if (!selSub && savedSub !== 'off') selSub = subTracks.filter(function (t) { return t.selected })[0] || null
    info.subtitle.push(kv('Name', selSub ? selSub.name : (savedSub === 'off' ? 'Off' : 'None active'), !selSub))
    info.subtitle.push(kv('Language', selSub ? (selSub.langLabel || selSub.lang || 'Unknown') : '—', !selSub))
    info.subtitle.push(kv('Source', selSub ? selSub.source : '—', !selSub))
    info.subtitle.push(kv('Format', selSub ? selSub.format : '—', !selSub))
    info.subtitle.push(kv('Delay', apDelayText(apSubStyle().delayMs), false))
    info.subtitle.push(kv('Detected tracks', subTracks.length ? String(subTracks.length) : 'None', !subTracks.length))

    var state = 'Unavailable'
    if (v) {
      if (v.ended) state = 'Ended'
      else if (v.paused) state = 'Paused'
      else if (v.readyState < 3) state = 'Buffering / loading'
      else state = 'Playing'
    }
    var bufferAhead = ''
    try {
      if (v && v.buffered && v.buffered.length && Number.isFinite(v.duration)) {
        var t = v.currentTime
        for (var i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) - 0.5 <= t && t <= v.buffered.end(i) + 0.5) { bufferAhead = Math.max(0, v.buffered.end(i) - t).toFixed(1) + ' s'; break }
      } else if (v && v.buffered && v.buffered.length && apIsLive()) {
        var t2 = v.currentTime
        for (var j = 0; j < v.buffered.length; j++) if (v.buffered.start(j) - 0.5 <= t2 && t2 <= v.buffered.end(j) + 0.5) { bufferAhead = Math.max(0, v.buffered.end(j) - t2).toFixed(1) + ' s'; break }
      }
    } catch (e) { bufferAhead = '' }
    info.playback.push(kv('Engine', hls ? 'HLS.js' : (shaka ? 'Shaka Player' : 'Native video'), false))
    info.playback.push(kv('State', state, false))
    info.playback.push(kv('Mode', apIsLive() ? 'LIVE' : 'VOD', false))
    info.playback.push(kv('Position', apIsFiniteVod(v) ? apFmt(v.currentTime) : (apIsLive() ? 'LIVE' : '—'), false))
    info.playback.push(kv('Duration', apIsFiniteVod(v) ? apFmt(v.duration) : 'LIVE / unavailable', !apIsFiniteVod(v)))
    info.playback.push(kv('Buffer ahead', bufferAhead || 'Not reported', !bufferAhead))
    info.playback.push(kv('Speed', apSpeedLabelClean((v && v.playbackRate) || 1), false))
    info.playback.push(kv('Aspect', (PB_ASPECTS && PB_ASPECTS[pbPrefs.aspect]) || 'Fit', false))
    return info
  }
  function apRenderInfoPanel() {
    var ch = apChannel()
    var panel = apPanelShell('info', 'Stream Info', ch ? String(ch.name || '') : '')
    var body = apEl('div', 'vs-ap-pbody')
    var data = apStreamInfo()
    var v = apVideo()
    var lead = apEl('p', 'vs-ap-infosub')
    lead.textContent = (ch && ch.name ? ch.name : 'Current stream') + (apIsLive() ? ' · LIVE' : ' · VOD') + (v && v.videoWidth ? (' · ' + v.videoWidth + ' × ' + v.videoHeight) : '')
    body.appendChild(lead)
    var secs = [
      ['SOURCE', data.source], ['VIDEO', data.video], ['AUDIO', data.audio], ['SUBTITLE', data.subtitle], ['PLAYBACK', data.playback],
    ]
    secs.forEach(function (sec) {
      var s = apEl('div', 'vs-ap-sec')
      var h = apEl('h4', '', sec[0]); s.appendChild(h)
      var g = apEl('div', 'vs-ap-grid')
      sec[1].forEach(function (item) {
        var c = apEl('div', 'vs-ap-kv')
        c.appendChild(apEl('div', 'vs-ap-k', item.k))
        var val = apEl('div', 'vs-ap-v' + (item.na ? ' na' : ''), item.v || 'Not reported')
        c.appendChild(val)
        g.appendChild(c)
      })
      s.appendChild(g)
      body.appendChild(s)
    })
    panel.appendChild(body)
  }

  /* ---------------- Watch Party panel ---------------- */
  function apPartyState() { if (!ap.party) ap.party = { mode: 'home', status: '', room: null, joined: null, input: '' }; return ap.party }
  function apRenderPartyPanel() {
    var st = apPartyState()
    var panel = apPanelShell('party', 'Watch party')
    panel.style.paddingBottom = '0'
    var body = apEl('div', 'vs-ap-pbody')
    if (st.mode === 'home') {
      var av = apEl('div', 'vs-ap-avatars')
      var a1 = apEl('div', 'vs-ap-avatar'); a1.innerHTML = '<span style="font-size:24px">🙂</span>'
      var a2 = apEl('div', 'vs-ap-avatar add', '+')
      var a3 = apEl('div', 'vs-ap-avatar add', '+')
      av.appendChild(a1); av.appendChild(a2); av.appendChild(a3)
      body.appendChild(av)
      body.appendChild(apEl('div', 'vs-ap-party-title', 'Watch together'))
      body.appendChild(apEl('p', 'vs-ap-party-desc', 'Invite your friends. Everyone plays from their own sources and stays in sync.'))
      var start = apEl('button', 'vs-ap-primary', 'Start watch party'); start.type = 'button'; start.setAttribute('data-f', ''); start.setAttribute('data-ap-key', 'party-start')
      start.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apPartyStart() })
      body.appendChild(start)
      var joinBtn = apEl('button', 'vs-ap-pill', 'Join with a room code'); joinBtn.type = 'button'; joinBtn.setAttribute('data-f', ''); joinBtn.setAttribute('data-ap-key', 'party-join-open')
      joinBtn.style.width = '100%'; joinBtn.style.padding = '13px'; joinBtn.style.textAlign = 'center'
      joinBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); st.mode = 'join'; apRenderPartyPanel(); if (isTV) setTimeout(apTvRefreshFocusables, 0) })
      body.appendChild(joinBtn)
      body.appendChild(apEl('div', 'vs-ap-party-foot', 'Watch parties are experimental and may not work as expected. Rooms stay on your local Wi-Fi network through the Lucifer AstraX helper service.'))
      if (st.status) { var s = apEl('div', 'vs-ap-party-status', st.status); body.appendChild(s) }
    } else if (st.mode === 'join') {
      body.appendChild(apEl('div', 'vs-ap-party-title', 'Join watch party'))
      body.appendChild(apEl('p', 'vs-ap-party-desc', 'Enter the room code and host address shown on the host device.'))
      var addr = apEl('input', 'vs-ap-input'); addr.id = 'apPartyAddr'; addr.placeholder = 'Host address e.g. 192.168.0.5:47831'; addr.value = st.joinAddr || ''
      var code = apEl('input', 'vs-ap-input'); code.id = 'apPartyCode'; code.placeholder = '6-digit room code'; code.value = st.joinCode || ''; code.maxLength = 6
      var name = apEl('input', 'vs-ap-input'); name.id = 'apPartyName'; name.placeholder = 'Your name'; name.value = st.joinName || ''
      body.appendChild(addr); body.appendChild(code); body.appendChild(name)
      var row = apEl('div', 'vs-ap-ctl'); row.style.marginTop = '14px'
      var back = apEl('button', 'vs-ap-pill', 'Back'); back.type = 'button'; back.setAttribute('data-f', ''); back.addEventListener('click', function (ev) { ev.preventDefault(); st.mode = 'home'; apRenderPartyPanel() })
      var go = apEl('button', 'vs-ap-primary', 'Join'); go.type = 'button'; go.setAttribute('data-f', ''); go.style.marginBottom = '0'; go.style.flex = '1'
      go.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        st.joinAddr = addr.value.trim(); st.joinCode = code.value.trim(); st.joinName = name.value.trim()
        apPartyJoin(st.joinAddr, st.joinCode, st.joinName)
      })
      row.appendChild(back); row.appendChild(go); body.appendChild(row)
      if (st.status) body.appendChild(apEl('div', 'vs-ap-party-status', st.status))
    } else if (st.mode === 'host') {
      body.appendChild(apEl('div', 'vs-ap-party-title', 'Watch party started'))
      body.appendChild(apEl('p', 'vs-ap-party-desc', 'Share this room code and host address with friends on the same Wi-Fi. Each person plays the same channel from their own source.'))
      var room = apEl('div', 'vs-ap-room')
      room.innerHTML = '<div class="vs-ap-k">ROOM CODE</div><div class="code"></div><div class="vs-ap-k">HOST ADDRESS</div><div class="addr"></div><div class="vs-ap-party-status" id="apPartyHostStatus"></div>'
      room.querySelector('.code').textContent = (st.room && st.room.code) || '------'
      room.querySelector('.addr').textContent = (st.room && st.room.addr) || 'Unavailable'
      body.appendChild(room)
      var stop = apEl('button', 'vs-ap-primary', 'End watch party'); stop.type = 'button'; stop.setAttribute('data-f', ''); stop.style.marginTop = '16px'
      stop.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apPartyStop() })
      body.appendChild(stop)
      if (st.status) body.appendChild(apEl('div', 'vs-ap-party-status', st.status))
    } else if (st.mode === 'guest') {
      body.appendChild(apEl('div', 'vs-ap-party-title', 'In watch party'))
      body.appendChild(apEl('p', 'vs-ap-party-desc', 'You joined the room. Playback follows the host clock and pause state for this channel.'))
      var room2 = apEl('div', 'vs-ap-room')
      room2.innerHTML = '<div class="vs-ap-k">ROOM</div><div class="code"></div><div class="addr"></div><div class="vs-ap-party-status" id="apPartyGuestStatus"></div>'
      room2.querySelector('.code').textContent = (st.joined && st.joined.code) || '------'
      room2.querySelector('.addr').textContent = (st.joined && st.joined.addr) || ''
      body.appendChild(room2)
      var leave = apEl('button', 'vs-ap-primary', 'Leave watch party'); leave.type = 'button'; leave.setAttribute('data-f', ''); leave.style.marginTop = '16px'
      leave.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); apPartyLeave() })
      body.appendChild(leave)
      if (st.status) body.appendChild(apEl('div', 'vs-ap-party-status', st.status))
    }
    panel.appendChild(body)
  }
  function apPartyHostApi() {
    try {
      if (window.vistaarDesktop && typeof window.vistaarDesktop.partyHost === 'function') return window.vistaarDesktop
    } catch (e) { /* ignore */ }
    return null
  }
  function apPartyStart() {
    var st = apPartyState()
    st.status = 'Starting party host…'
    apRenderPartyPanel()
    var v = apVideo(), ch = apChannel()
    if (!ch) { st.status = 'Open a channel before starting a watch party.'; apRenderPartyPanel(); return }
    var api = apPartyHostApi()
    var req = {
      name: ch.name || '', id: ch.id || '', tvgId: ch.tvgId || '', url: ch.url || '',
      live: apIsLive(), position: v ? (Number(v.currentTime) || 0) : 0,
      paused: v ? !!v.paused : false, duration: v && Number.isFinite(v.duration) ? v.duration : 0,
    }
    if (api) {
      Promise.resolve(api.partyHost(req)).then(function (res) {
        if (!res || !res.ok) { st.status = (res && res.error) || 'Could not start the party host on this device.'; ap.party.mode = 'home'; apRenderPartyPanel(); return }
        st.mode = 'host'; st.room = res; st.status = 'Waiting for friends to join…'
        apPartyBeginHostSync(res)
        apRenderPartyPanel(); if (isTV) setTimeout(apTvRefreshFocusables, 0)
      }).catch(function () { st.mode = 'home'; st.status = 'Could not start the party host.'; apRenderPartyPanel() })
      return
    }
    // TV web runtimes use the existing helper service bridge.
    var info = null
    try { if (typeof remoteEnsureStarted === 'function') info = remoteEnsureStarted(true) } catch (e) { info = null }
    Promise.resolve(info).then(function (inf) {
      if (!inf || !inf.ok || !inf.running) { ap.party.mode = 'home'; ap.party.status = (inf && inf.error) || 'The helper service is not running on this TV.'; apRenderPartyPanel(); return }
      var payload = JSON.stringify({ action: 'create', hostName: (window.__v && window.__v.App && window.__v.App.name) || '', room: { name: req.name, id: req.id, live: req.live, position: req.position, paused: req.paused, duration: req.duration } })
      return remoteHostCall('partyHostCreate', { payload: payload, req: req }).then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || 'The helper service does not support party hosting yet.')
        st.mode = 'host'; st.room = res; st.status = 'Waiting for friends to join…'
        apPartyBeginHostSync(res)
        apRenderPartyPanel()
      })
    }).catch(function (e) { ap.party.mode = 'home'; ap.party.status = String((e && e.message) || e || 'Could not start the party host.'); apRenderPartyPanel() })
  }
  function apPartyBeginHostSync(room) {
    var st = apPartyState()
    var api = apPartyHostApi()
    clearInterval(ap.partyTimer)
    var lastPos = 0
    function apHostPush() {
      var v = apVideo(), ch = apChannel()
      if (!v || !ch) return
      lastPos = Number(v.currentTime) || 0
      var payload = { room: room.room, code: room.code, state: { name: ch.name || '', id: ch.id || '', tvgId: ch.tvgId || '', live: apIsLive(), position: lastPos, paused: !!v.paused, duration: Number.isFinite(v.duration) ? v.duration : 0, time: Date.now() } }
      if (api && typeof api.partyHostSync === 'function') { try { api.partyHostSync(payload) } catch (e) { /* ignore */ } }
      else if (!api && typeof remoteHostCall === 'function') { try { Promise.resolve(remoteHostCall('partyHostSync', { payload: payload })).catch(function () {}) } catch (e) { /* ignore */ } }
      // Show live participant count when available.
      var el = document.getElementById('apPartyHostStatus')
      if (el) {
        var members = (room && room.members) || []
        try {
          if (api && typeof api.partyHostStatus === 'function') {
            Promise.resolve(api.partyHostStatus(room.room)).then(function (s) {
              var e2 = document.getElementById('apPartyHostStatus')
              if (e2 && s) e2.textContent = (s.participants ? s.participants + ' participant' + (s.participants === 1 ? '' : 's') + ' in room' : 'Waiting for friends to join…')
            }).catch(function () {})
          } else if (!api && typeof remoteHostCall === 'function') {
            Promise.resolve(remoteHostCall('partyHostStatus', { room: room.room })).then(function (s) {
              var e2 = document.getElementById('apPartyHostStatus')
              if (e2 && s && s.participants) e2.textContent = s.participants + ' participant' + (s.participants === 1 ? '' : 's') + ' in room'
            }).catch(function () {})
          }
        } catch (e) { /* ignore */ }
      }
    }
    apHostPush()
    ap.partyTimer = setInterval(apHostPush, 500)
    // Apply host controls (seek/pause) coming from party state on guest side only; host is authoritative.
  }
  function apPartyStop() {
    clearInterval(ap.partyTimer); ap.partyTimer = 0
    var st = apPartyState(); var room = st.room
    var api = apPartyHostApi()
    if (room) {
      if (api && typeof api.partyHostStop === 'function') { try { Promise.resolve(api.partyHostStop({ room: room.room, code: room.code })).catch(function () {}) } catch (e) { /* ignore */ } }
      else { try { if (typeof remoteHostCall === 'function') remoteHostCall('partyHostStop', { room: room.room, code: room.code }).catch(function () {}) } catch (e) { /* ignore */ } }
    }
    st.mode = 'home'; st.room = null; st.status = ''
    apRenderPartyPanel()
  }
  function apPartyJoin(addr, code, name) {
    var st = apPartyState()
    if (!addr || !/^[\w.\-:\[\]]+$/.test(addr)) { st.status = 'Enter a valid host address like 192.168.0.5:47831.'; apRenderPartyPanel(); return }
    if (!/^\d{6}$/.test(code)) { st.status = 'Enter the 6-digit room code shown on the host.'; apRenderPartyPanel(); return }
    if (!name) name = 'Guest'
    st.status = 'Joining room…'; apRenderPartyPanel()
    var base = /^https?:\/\//i.test(addr) ? addr.replace(/\/+$/, '') : ('http://' + addr)
    var body = JSON.stringify({ code: code, name: name, guest: (window.__apGuestId || (window.__apGuestId = 'g' + Math.random().toString(36).slice(2, 10))) })
    fetch(base + '/api/party/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body })
      .then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j }) })
      .then(function (j) {
        st.mode = 'guest'; st.joined = { base: base, code: code, token: j.token || '', name: name, room: j.room || '' }
        st.status = 'Connected to host · syncing playback'
        apPartyBeginGuestSync()
        apRenderPartyPanel(); if (isTV) setTimeout(apTvRefreshFocusables, 0)
      })
      .catch(function (e) { st.status = 'Could not join: ' + ((e && e.message) || 'host unavailable'); apRenderPartyPanel() })
  }
  function apPartyBeginGuestSync() {
    var st = apPartyState()
    if (!st.joined) return
    clearInterval(ap.partyTimer)
    var jn = st.joined, lastSig = '', lastApply = 0
    function poll() {
      fetch(jn.base + '/api/party/state?token=' + encodeURIComponent(jn.token || ''))
        .then(function (r) { return r.json() })
        .then(function (j) {
          if (!j || !j.ok || !j.state) return
          var s = j.state
          var v = apVideo(), ch = apChannel()
          if (!v || !ch) return
          // Follow the host channel: map by tvgId/id/name to the local catalogue; never fetch host credentials.
          if (s.id && String(ch.id) !== String(s.id) && s.name) {
            // Only switch locally if a channel with the same name/id exists in our catalogue.
            var match = null
            try {
              var pool = []
              if (window.__v && window.__v.Catalog) {
                if (typeof window.__v.Catalog.playableChannels === 'function') pool = pool.concat(window.__v.Catalog.playableChannels())
                if (typeof window.__v.Catalog.freeChannels === 'function') pool = pool.concat(window.__v.Catalog.freeChannels())
              }
              if (window.__v && window.__v.Free && window.__v.Free.channels) pool = pool.concat(window.__v.Free.channels)
              for (var i = 0; i < pool.length; i++) {
                var c = pool[i]
                if (!c) continue
                if ((s.tvgId && c.tvgId && String(c.tvgId) === String(s.tvgId)) || (s.name && c.name && String(c.name).toLowerCase() === String(s.name).toLowerCase())) { match = c; break }
              }
            } catch (e) { match = null }
            if (match) {
              try { window.__v.App.go('player', { id: match.id, chs: [match], from: { name: 'home', params: {} }, fromParty: true }) } catch (e) { /* ignore */ }
            } else {
              var gs = document.getElementById('apPartyGuestStatus')
              if (gs) gs.textContent = 'Host is watching "' + s.name + '" - not found in your sources.'
              return
            }
          }
          if (s.live) {
            // Live alignment: keep playing; only follow pause/play state (live streams cannot be seeked by guests).
            if (s.paused && !v.paused) v.pause(); else if (!s.paused && v.paused && s.name) v.play().catch(function () {})
          } else {
            var targetPos = Number(s.position) || 0
            var drift = Math.abs((Number(v.currentTime) || 0) - targetPos)
            if (Date.now() - lastApply > 700 && drift > 1.2) { try { v.currentTime = targetPos } catch (e) { /* ignore */ } lastApply = Date.now() }
            if (s.paused && !v.paused) v.pause(); else if (!s.paused && v.paused) v.play().catch(function () {})
          }
          var gs2 = document.getElementById('apPartyGuestStatus')
          if (gs2) gs2.textContent = 'Synced with host' + (s.live ? ' (live)' : '') + ' · ' + (s.name || '')
        }).catch(function () { /* ignore */ })
    }
    poll()
    ap.partyTimer = setInterval(poll, 1200)
  }
  function apPartyLeave() {
    clearInterval(ap.partyTimer); ap.partyTimer = 0
    var st = apPartyState(); var jn = st.joined
    if (jn) { try { fetch(jn.base + '/api/party/leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: jn.token || '' }) }).catch(function () {}) } catch (e) { /* ignore */ } }
    st.mode = 'home'; st.joined = null; st.status = ''
    apRenderPartyPanel()
  }

  /* ------------------------------------------------------------------ *
   *  TV / remote focus management
   * ------------------------------------------------------------------ */
  function apTvFocusableSelector() {
    if (ap.panel) return '.vs-ap-panel-host.open [data-f]'
    return '.vs-ap [data-f]'
  }
  function apTvRefreshFocusables(keepKey) {
    if (!isTV) return
    var root = ap.panel ? ap.panelHost : ap.shell
    if (!root) { ap.tvFocus = []; ap.tvFocusIdx = -1; return }
    var list = Array.prototype.slice.call(root.querySelectorAll('[data-f]')).filter(function (el) {
      if (!el || el.disabled) return false
      var r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) return false
      var cs = getComputedStyle(el)
      return cs.display !== 'none' && cs.visibility !== 'hidden'
    })
    // Exclude elements in a hidden panel container or hidden top controls.
    ap.tvFocus = list
    var key = keepKey || ap.tvFocusKey
    var idx = -1
    if (key) for (var i = 0; i < list.length; i++) if (list[i].getAttribute('data-ap-key') === key) { idx = i; break }
    // No remembered control yet: start from the primary Play control (or the first panel option).
    if (idx < 0) for (var p = 0; p < list.length; p++) if (list[p].getAttribute('data-ap-key') === 'play') { idx = p; break }
    if (idx < 0) idx = 0
    ap.tvFocusIdx = list.length ? idx : -1
  }
  function apTvFocusEl(el) {
    if (!isTV || !el) return
    var list = (ap.panel ? ap.panelHost : ap.shell).querySelectorAll('[data-f]')
    var arr = Array.prototype.slice.call(list)
    var i = arr.indexOf(el)
    if (i < 0) { apTvRefreshFocusables(); arr = ap.tvFocus; i = arr.indexOf(el) }
    if (i < 0) return
    ap.tvFocus = arr; ap.tvFocusIdx = i; ap.tvFocusKey = el.getAttribute('data-ap-key') || ''
    apClearTvFocusClass() // only one control carries the focus ring
    el.classList.add('vs-ap-focus')
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch (e) { /* ignore */ }
  }
  function apClearTvFocusClass() {
    if (!ap.screen) return
    Array.prototype.forEach.call(ap.screen.querySelectorAll('.vs-ap-focus'), function (e) { e.classList.remove('vs-ap-focus') })
  }
  function apTvFocusFirst() {
    apTvRefreshFocusables()
    if (!ap.tvFocus.length) return
    apClearTvFocusClass()
    var target = ap.panel ? ap.tvFocus[0] : (ap.tvFocus.filter(function (e) { return e.getAttribute('data-ap-key') === 'play' })[0] || ap.tvFocus[0])
    apTvFocusEl(target)
  }
  function apTvMove(dir) {
    if (!isTV) return false
    var shown = ap.hud && (ap.hud.classList.contains('vs-show') || !!ap.panel)
    if (!ap.panel && !shown) return false
    if (!ap.tvFocus.length) apTvRefreshFocusables()
    var list = ap.tvFocus
    if (!list.length) return false
    // Filter to elements still visible (DOM may have been rebuilt).
    var vis = list.filter(function (el) { return document.contains(el) && el.getBoundingClientRect().width > 0 })
    if (!vis.length) { apTvRefreshFocusables(); vis = ap.tvFocus; if (!vis.length) return false }
    if (ap.tvFocusIdx >= vis.length) ap.tvFocusIdx = 0
    var cur = vis[ap.tvFocusIdx] || vis[0]
    if (ap.panel) {
      // 2D-ish grid navigation for the three-column subtitle panel, linear otherwise.
      var all = vis
      var cr = cur.getBoundingClientRect()
      var cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2
      var best = null, bestScore = Infinity
      all.forEach(function (el) {
        if (el === cur) return
        var r = el.getBoundingClientRect()
        var ex = r.left + r.width / 2, ey = r.top + r.height / 2
        var dx = ex - cx, dy = ey - cy
        var ok = false, score = Infinity
        if (dir === 'right' && dx > 8 && Math.abs(dy) < 120) { ok = true; score = dx + Math.abs(dy) * 2 }
        else if (dir === 'left' && dx < -8 && Math.abs(dy) < 120) { ok = true; score = -dx + Math.abs(dy) * 2 }
        else if (dir === 'down' && dy > 5) { ok = true; score = dy + Math.abs(dx) * 0.7 }
        else if (dir === 'up' && dy < -5) { ok = true; score = -dy + Math.abs(dx) * 0.7 }
        if (ok && score < bestScore) { bestScore = score; best = el }
      })
      if (!best) {
        // fall back to list order
        var ci = vis.indexOf(cur)
        var ni = (ci + (dir === 'up' || dir === 'left' ? -1 : 1) + vis.length) % vis.length
        best = vis[ni]
      }
      apTvFocusEl(best)
      if (best.classList.contains('vs-ap-seek')) ap.tvSeekMode = true
      else ap.tvSeekMode = false
      return true
    }
    var ci2 = vis.indexOf(cur)
    if (ci2 < 0) ci2 = 0
    var next
    if (dir === 'down') {
      // Move from top actions row to bottom media row (or wrap).
      var leftBtns = vis.filter(function (e) { return e.closest && e.closest('.vs-ap-left') })
      next = leftBtns[0] || vis[0]
      if (cur.closest && cur.closest('.vs-ap-left')) next = leftBtns[0]
    } else if (dir === 'up') {
      var topBtns = vis.filter(function (e) { return e.closest && e.closest('.vs-ap-actions') })
      next = topBtns[topBtns.length - 1] || cur
    } else {
      next = vis[(ci2 + (dir === 'left' ? -1 : 1) + vis.length) % vis.length]
    }
    apTvFocusEl(next)
    return true
  }
  function apTvActivate() {
    if (!isTV) return false
    var el = ap.tvFocus[ap.tvFocusIdx]
    if (!el || !document.contains(el)) return false
    if (el.getAttribute('data-ap-key') === 'seek') { return true }
    el.click()
    return true
  }

  /* ------------------------------------------------------------------ *
   *  Keyboard / remote
   * ------------------------------------------------------------------ */
  function apIsBackKey(ev) {
    var k = ev.keyCode || ev.which || 0
    return ev.key === 'Escape' || k === 27 || k === 461 || k === 10009 || k === 8
  }
  function apIsOkKey(ev) {
    var k = ev.keyCode || ev.which || 0
    return ev.key === 'Enter' || k === 13 || k === 23 || k === 66
  }
  function apSwallow(ev) { try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ } }
  function apInstallKeys() {
    if (ap.keysBound) return
    ap.keysBound = true
    window.addEventListener('keydown', function (ev) {
      var player = document.querySelector('.screen.player')
      if (!player || ev.ctrlKey || ev.metaKey || ev.altKey) return
      if (isTyping(ev.target)) return
      var k = ev.key || '', code = ev.keyCode || ev.which || 0
      var dt = document.getElementById('lucifer-tv-update')
      if (dt) return
      // Panel-open handling works on mouse/keyboard/TV.
      if (ap.panel) {
        if (apIsBackKey(ev)) { apSwallow(ev); ap.handledKeyup[code] = Date.now(); apClosePanel(); return }
        if (isTV) {
          var handled = false
          if (apIsOkKey(ev)) { handled = true; apSwallow(ev); ap.handledKeyup[code] = Date.now(); if (!ev.repeat) apTvActivate() }
          else if (k === 'ArrowUp' || code === 38) { handled = true; apSwallow(ev); apTvMove('up') }
          else if (k === 'ArrowDown' || code === 40) { handled = true; apSwallow(ev); apTvMove('down') }
          else if (k === 'ArrowLeft' || code === 37) { handled = true; apSwallow(ev); apTvMove('left') }
          else if (k === 'ArrowRight' || code === 39) { handled = true; apSwallow(ev); apTvMove('right') }
          if (handled) { apKeepHudAlive(); return }
        }
        return
      }
      // TV remote navigation through the new shell.
      if (isTV) {
        var shown = ap.hud && ap.hud.classList.contains('vs-show')
        var chKey = code
        if (apIsBackKey(ev)) {
          if (shown) { apSwallow(ev); ap.handledKeyup[chKey] = Date.now(); apClosePanel(false); apHideHud(); apClearTvFocusClass(); return }
          // Hidden HUD: let the compiled player exit cleanly.
          return
        }
        if (apIsOkKey(ev) || k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight' || code === 38 || code === 40 || code === 37 || code === 39) {
          if (!shown) {
            apSwallow(ev); ap.handledKeyup[chKey] = Date.now()
            apShowHud(); apTvFocusFirst(); return
          }
          // The HUD can already be visible when the player opens (compiled/old HUD layer) without a
          // shell focus: the first remote key puts the focus ring on Play instead of activating nothing.
          if (!ap.hud.querySelector('.vs-ap-focus')) {
            apSwallow(ev); ap.handledKeyup[chKey] = Date.now()
            apTvFocusFirst(); apKeepHudAlive(); return
          }
          // While our HUD is visible, navigate our controls with the D-pad. Every key restarts the idle-hide timer.
          if (k === 'ArrowLeft' || code === 37) { apSwallow(ev); apTvMove('left'); apKeepHudAlive(); return }
          if (k === 'ArrowRight' || code === 39) { apSwallow(ev); apTvMove('right'); apKeepHudAlive(); return }
          if (k === 'ArrowUp' || code === 38) { apSwallow(ev); apTvMove('up'); apKeepHudAlive(); return }
          if (k === 'ArrowDown' || code === 40) { apSwallow(ev); apTvMove('down'); apKeepHudAlive(); return }
          if (apIsOkKey(ev)) { apSwallow(ev); ap.handledKeyup[chKey] = Date.now(); if (!ev.repeat) apTvActivate(); apKeepHudAlive(); return }
        }
        // Let channel up/down, digits, colour keys and media keys reach the compiled app/overlay.
        if (k === 'MediaPlayPause' || code === 85) { apSwallow(ev); apTogglePlay(); apKeepHudAlive(); return }
        if (k === 'MediaStop' || code === 86) { return }
        return
      }
      // Desktop / mouse + keyboard.
      if (apIsBackKey(ev)) {
        // No panel: let the existing overlay Back handler close the player.
        return
      }
      if (k === ' ' || ev.code === 'Space') { apSwallow(ev); apTogglePlay(); apShowHud(); return }
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        var v = apVideo()
        if (v && apIsFiniteVod(v)) {
          apSwallow(ev)
          v.currentTime = apClamp((v.currentTime || 0) + (k === 'ArrowLeft' ? -10 : 10), 0, v.duration)
          apFlashStatus((k === 'ArrowLeft' ? '−10s' : '+10s') + '  ·  ' + apFmt(v.currentTime))
          apShowHud()
        }
        return
      }
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        apSwallow(ev); adjustVolume(k === 'ArrowUp' ? 5 : -5); apSyncVolume(); apShowHud(); return
      }
      if (k === 'm' || k === 'M') { apSwallow(ev); toggleMute(); apSyncVolume(); apShowHud(); return }
      if (k === 'f' || k === 'F') { apSwallow(ev); toggleFullscreen(); apShowHud(); return }
      if (k === 'c' || k === 'C') { apSwallow(ev); apOpenPanel('subs'); return }
    }, true)
    window.addEventListener('keyup', function (ev) {
      var code = ev.keyCode || ev.which || 0
      if (ap.handledKeyup[code] && Date.now() - ap.handledKeyup[code] < 900) { apSwallow(ev) }
      if (ap.handledKeyup[code] && Date.now() - ap.handledKeyup[code] >= 900) delete ap.handledKeyup[code]
    }, true)
    // Remember whether the HUD was visible at pointer-down so click-to-toggle is not
    // fooled by the overlay's mousedown/tap HUD wake-up handler.
    document.addEventListener('mousedown', function (ev) {
      var player = document.querySelector('.screen.player')
      if (!player) return
      var t = ev.target
      if (t && t.closest && t.closest('.vs-ap,.vs-ap-panel-host,.vs-keys,.dlg-bg,.vs-qg,.btn,.panel')) return
      var hud = player.querySelector('.hud')
      ap.downShown = !!(hud && hud.classList.contains('vs-show'))
    }, true)
    // Single click / tap on the video toggles the HUD (desktop + TV magic pointer).
    document.addEventListener('click', function (ev) {
      var player = document.querySelector('.screen.player')
      if (!player) return
      var t = ev.target
      if (!t) return
      if (t.closest && t.closest('.vs-ap,.vs-ap-panel-host,.vs-ap-sub,.vs-keys,.dlg-bg,.vs-qg,.vs-epg-modal-bg,.vs-reminder-card,.btn,.panel')) return
      if (t.tagName === 'VIDEO' || t === player || (t.classList && t.classList.contains('hud')) || (t.classList && t.classList.contains('grad'))) {
        if (ap.panel) { apClosePanel(); return }
        var hud = ap.hud
        if (!hud) return
        if (ap.downShown) apHideHud(); else apShowHud()
      }
    }, false)
    // Touch swipe / double tap handled by the native players; web uses click + keyboard.
    // Mouse wheel over the player adjusts volume; wheels inside menus scroll the menu.
    document.addEventListener('wheel', function (ev) {
      var player = document.querySelector('.screen.player')
      if (!player) return
      var t = ev.target
      if (t && t.closest && t.closest('.vs-ap-panel-host.open,.vs-keys,.dlg-bg,.vs-qg')) return
      if (t && t.closest && (t.closest('.vs-ap-seek') || t.closest('.vs-ap-volbar'))) return
      if (ap.panel) return
      ev.preventDefault(); ev.stopPropagation()
      adjustVolume(ev.deltaY < 0 ? 5 : -5)
      apSyncVolume(); apShowHud()
    }, { passive: false, capture: true })
  }

  /* ------------------------------------------------------------------ *
   *  Tick / lifecycle
   * ------------------------------------------------------------------ */
  function apInitScreen(player) {
    var hud = player.querySelector('.hud')
    if (!hud) return false
    ap.player = player
    apBuildShell(hud)
    if (!ap.tickBound) {
      ap.tickBound = true
      apInstallKeys()
    }
    // Bind video events (volume/time) once per video element.
    var v = player.querySelector('video')
    if (v && v !== ap.boundVideo) {
      ap.boundVideo = v
      try {
        v.addEventListener('volumechange', function () { apSyncVolume() })
        v.addEventListener('play', function () { apPlayIcon(true); apShowHud() })
        v.addEventListener('pause', function () { apPlayIcon(false) })
        v.addEventListener('ratechange', function () { /* reflect */ })
        v.addEventListener('loadedmetadata', function () { apSyncInfo(); apUpdateSeek() })
      } catch (e) { /* ignore */ }
    }
    return true
  }
  function apOnLeave() {
    if (!ap.player) return
    clearInterval(ap.partyTimer); ap.partyTimer = 0
    try {
      if (ap.party && ap.party.mode === 'host' && ap.party.room) {
        var api = apPartyHostApi()
        if (api && typeof api.partyHostStop === 'function') { try { api.partyHostStop({ room: ap.party.room.room, code: ap.party.room.code }) } catch (e) { /* ignore */ } }
      } else if (ap.party && ap.party.mode === 'guest' && ap.party.joined) {
        var jn = ap.party.joined
        try { fetch(jn.base + '/api/party/leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: jn.token || '' }) }).catch(function () {}) } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
    ap.party = null
    if (ap.switcher && ap.switcher.timer) clearInterval(ap.switcher.timer)
    ap.panel = null; ap.player = null; ap.hud = null; ap.shell = null; ap.ui = null; ap.built = false
    ap.panelHost = null; ap.subEl = null; ap.statusEl = null; ap.cueTrack = null
    ap.subLastText = ''; ap.subShown = false; ap.tvFocus = []; ap.tvFocusIdx = -1
    ap.boundVideo = null; ap.switcher = null
  }
  function apTick() {
    var player = document.querySelector('.screen.player')
    if (!player) { apOnLeave(); return }
    if (!apInitScreen(player)) return
    if (!ap.ui) return
    // Keep the compiled HUD hide flag aligned with our shell on TV: the compiled player's own 7 s timer
    // can add .hide while our shell is showing; .vs-show is the shell's own visibility flag.
    if (isTV && ap.hud) {
      if (ap.panel) { ap.hud.classList.remove('hide'); ap.hud.classList.add('vs-show') }
      else if (ap.hud.classList.contains('vs-show')) ap.hud.classList.remove('hide')
    }
    var v = apVideo()
    if (v) {
      apPlayIcon(!v.paused && !v.ended)
      // Re-apply saved speed on VOD when a new engine loaded.
      if (!apIsLive()) {
        var s = Number(pbPrefs.speed) || 1
        if (s !== 1 && Math.abs((Number(v.playbackRate) || 1) - s) > 0.02) { try { v.playbackRate = s } catch (e) { /* ignore */ } }
      }
      // Subtitle render path: enforce hidden cues and paint our overlay.
      if (apIsSubOff(apChannel())) {
        if (ap.subShown) apRenderSubOverlay(true)
      } else {
        if (!ap.cueTrack || !ap.cueTrack.cues || !ap.cueTrack.cues.length) {
          // Re-evaluate periodically, especially right after channel load.
          if (!ap.__subModeAt || Date.now() - ap.__subModeAt > 1500) { ap.__subModeAt = Date.now(); try { apApplySubtitleMode() } catch (e) { /* ignore */ } }
        }
        if (ap.cueTrack) { try { if (ap.cueTrack.mode !== 'hidden') ap.cueTrack.mode = 'hidden' } catch (e) { /* ignore */ } }
        apRenderSubOverlay(false)
      }
    }
    apSyncVolume()
    apSyncInfo()
    apUpdateSeek()
    if (ap.panel === 'info' && ap.panelHost && ap.panelHost.classList.contains('open')) {
      // Live-update playback state in the open info panel without rebuilding focus.
      apUpdateInfoLiveValues()
    }
  }
  function apUpdateInfoLiveValues() {
    // Lightweight: update existing kv values for playback if panel is open.
    var v = apVideo()
    if (!v) return
    var vals = ap.panelHost.querySelectorAll('.vs-ap-kv')
    if (!vals || !vals.length) return
    // We rebuild panel only on explicit refresh (re-open); update nothing destructive here.
  }

  apEnsureCss()
  setInterval(function () { try { apTick() } catch (e) { /* ignore */ } }, 180)
})()

  /* LUCIFER_ASTRA_PLAYER_END */
})()
