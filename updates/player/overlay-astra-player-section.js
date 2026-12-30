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
    back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
    download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
    record: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm0-13c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5z',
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
      'html.vs-tv .screen.player .hud.hide .vs-ap{display:none!important}',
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
      '.vs-ap-srow.vs-ap-swrow{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:10px;padding:8px 10px 8px 14px;border-radius:12px;background:rgba(255,255,255,.045)}',
      '.vs-ap-swrow .lb{margin:0!important;font-size:18px}',
      '.vs-ap-swrow .vs-ios-sw.vs-ap-focus{box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(229,50,107,.55)!important}',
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
    actions.appendChild(apCircle('back', AP_ICON.back, 'Back'))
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
    left.appendChild(apHudAction('download', AP_ICON.download, 'Download', function () { var tp = window.__luciferTvPro; if (tp && typeof tp.downloadVod === 'function') tp.downloadVod(); }))
    left.appendChild(apHudAction('record', AP_ICON.record, 'Record', function () { var tp = window.__luciferTvPro; if (tp && typeof tp.toggleRecording === 'function') tp.toggleRecording(); }))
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
      else if (key === 'back') { if (ap.panel) apClosePanel(); else apExitPlayer() }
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

  function apHudAction(key, path, label, fn) {
    var b = apEl('button', 'vs-ap-btn')
    b.type = 'button'
    b.setAttribute('data-ap-key', key)
    b.setAttribute('data-f', '')
    b.setAttribute('aria-label', label); b.setAttribute('title', label)
    b.innerHTML = apSvg(path, 23)
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      try { if (typeof fn === 'function') fn(ev) } catch (e) { /* ignore */ }
      if (typeof apShowHud === 'function') apShowHud()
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
    if (restoreFocus !== false) {
      // Restore focus to the media button that opened the panel (TV + pointer focus).
      var key = was === 'party' ? 'party' : was
      var target = (key === 'party') ? ap.actions && ap.actions.party : ap.mediaBtns && ap.mediaBtns[key]
      if (isTV && target) { apTvFocusEl(target) } else if (target) { try { target.focus({ preventScroll: true }) } catch (e) { /* ignore */ } }
    }
    if (isTV) apClearTvFocusClass()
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
    function switchSection(label, keyBase, on, onChange) {
      var row = section(label)
      row.classList.add('vs-ap-swrow')
      var sw = null
      try {
        if (window.__luciferIosSwitch && typeof window.__luciferIosSwitch.create === 'function') {
          sw = window.__luciferIosSwitch.create(!!on, label, onChange)
          sw.setAttribute('data-f', '')
          sw.setAttribute('data-ap-key', keyBase)
          row.appendChild(sw)
        }
      } catch (e) { sw = null }
      if (!sw) {
        var wrap = apEl('div', 'vs-ap-pillrow')
        ;[{ v: true, l: 'On' }, { v: false, l: 'Off' }].forEach(function (o) {
          var b = apEl('button', 'vs-ap-pill' + (!!on === o.v ? ' on' : ''), o.l); b.type = 'button'; b.setAttribute('data-f', ''); b.setAttribute('data-ap-key', keyBase + ':' + o.l)
          b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); onChange(o.v) })
          wrap.appendChild(b)
        })
        row.appendChild(wrap)
      }
      return row
    }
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
    switchSection('Bold', 'sub-bold', !!style.bold, function (on) { style.bold = !!on; saveStyle() })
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
    switchSection('Outline', 'sub-outline', !!style.outline, function (on) { style.outline = !!on; saveStyle() })
    var ocRow = section('Outline Color')
    swatches(ocRow, style.outlineColor, function (c) { style.outlineColor = c; saveStyle(); apRenderSubsPanel() }, 'sub-oc')
    stepper(colS, 'Outline opacity', Math.round(style.outlineOpacity) + '%',
      function () { style.outlineOpacity = apClamp((Number(style.outlineOpacity) || 100) - 5, 0, 100); saveStyle(); apRenderSubsPanel() },
      function () { style.outlineOpacity = apClamp((Number(style.outlineOpacity) || 100) + 5, 0, 100); saveStyle(); apRenderSubsPanel() }, 'sub-oopacity')
    // Drop shadow
    switchSection('Drop shadow', 'sub-shadow', !!style.shadow, function (on) { style.shadow = !!on; saveStyle() })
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
    try { var srcApi = window.__vistaarSourceApi || window.__luciferSourceApi; if (srcApi && typeof srcApi.list === 'function') list = srcApi.list() || [] } catch (e) { list = [] }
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
    var shown = ap.hud && ap.hud.classList.contains('vs-show') && !(ap.hud.classList.contains('hide') && !ap.panel)
    if (!ap.panel && !shown) return false
    if (!ap.tvFocus.length || ap.hud && ap.hud.classList.contains('hide') && !ap.panel) apTvRefreshFocusables()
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
          if (handled) return
        }
        return
      }
      // TV remote navigation through the new shell.
      if (isTV) {
        var shown = ap.hud && ap.hud.classList.contains('vs-show') && !ap.hud.classList.contains('hide')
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
          // While our HUD is visible, navigate our controls with the D-pad.
          if (k === 'ArrowLeft' || code === 37) { apSwallow(ev); apTvMove('left'); return }
          if (k === 'ArrowRight' || code === 39) { apSwallow(ev); apTvMove('right'); return }
          if (k === 'ArrowUp' || code === 38) { apSwallow(ev); apTvMove('up'); return }
          if (k === 'ArrowDown' || code === 40) { apSwallow(ev); apTvMove('down'); return }
          if (apIsOkKey(ev)) { apSwallow(ev); ap.handledKeyup[chKey] = Date.now(); if (!ev.repeat) apTvActivate(); return }
        }
        // Let channel up/down, digits, colour keys and media keys reach the compiled app/overlay.
        if (k === 'MediaPlayPause' || code === 85) { apSwallow(ev); apTogglePlay(); return }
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
      ap.downShown = !!(hud && hud.classList.contains('vs-show') && !hud.classList.contains('hide'))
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
    // Keep compiled HUD hide flag aligned with our shell on TV.
    if (isTV && ap.hud) {
      if (ap.panel) { ap.hud.classList.remove('hide'); ap.hud.classList.add('vs-show') }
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

  /* Shared API for overlay modules (Stream Doctor / Tuner). */
  window.__luciferAstraPlayer = {
    channelSources: apChannelSources,
    switchSource: apSwitchSource,
    flash: apFlashStatus,
    openPanel: apOpenPanel,
    closePanel: apClosePanel,
    showHud: apShowHud,
    hideHud: apHideHud,
    setAspect: apSetAspect,
    getAspect: function () { return pbPrefs.aspect || 'fit' },
    state: function () {
      return {
        panel: ap.panel,
        shell: !!(ap.shell && document.contains(ap.shell)),
        hudShown: !!(ap.hud && ap.hud.classList.contains('vs-show') && !ap.hud.classList.contains('hide')),
        switching: !!ap.switcher,
        aspect: pbPrefs.aspect || 'fit',
      }
    },
  }

  apEnsureCss()
  setInterval(function () { try { apTick() } catch (e) { /* ignore */ } }, 180)
})()
