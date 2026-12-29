/* LUCIFER_LABS_CORE_BEGIN */
/* Lucifer Labs core (TV / Desktop overlay):
 * - experimental feature toggles (Multiview, Copilot, Ambient Mode, mini player, Watch Party, Mood Rows, Search 3.0, Sleep 2.0)
 * - new UI skins (Aurora Glass / Neon Pulse / Cinema Gold / Graphite Mono)
 * - custom LG Magic Remote colour buttons (Red / Green / Yellow / Blue -> user action)
 * - Settings rows + the Lucifer Labs screen, shared helpers and modal/ticker framework used by the labs modules.
 * Self-contained IIFE appended after the Doctor section; talks to other modules through window globals. */
;(function () {
  if (window.__labsCore) return
  var VERSION = '2.8.0-labs'
  var KEY = 'lucifer.labs.v1'
  var SKINS = [
    { id: 'aurora', name: 'Aurora Glass', desc: 'Default AstraX glass look', swatch: '#38e8ff' },
    { id: 'neon', name: 'Neon Pulse', desc: 'Electric magenta + cyan glow', swatch: '#ff4fd8' },
    { id: 'cinema', name: 'Cinema Gold', desc: 'Warm theatre gold on deep black', swatch: '#f5b83d' },
    { id: 'mono', name: 'Graphite Mono', desc: 'Minimal graphite + crisp white', swatch: '#e5e7eb' },
  ]
  var ACTIONS = [
    { id: 'guide', label: 'Guide' },
    { id: 'favourites', label: 'Favourites' },
    { id: 'multiview', label: 'Multiview' },
    { id: 'sleep', label: 'Sleep timer' },
    { id: 'party', label: 'Watch Party' },
    { id: 'copilot', label: 'Copilot' },
    { id: 'search', label: 'Search' },
    { id: 'none', label: 'None' },
  ]
  var COLOURS = [
    { id: 'red', label: 'Red', dot: '#ff4d4d', key: 403, fkey: 112 },
    { id: 'green', label: 'Green', dot: '#31d67b', key: 404, fkey: 113 },
    { id: 'yellow', label: 'Yellow', dot: '#ffd23f', key: 405, fkey: 114 },
    { id: 'blue', label: 'Blue', dot: '#4d8dff', key: 406, fkey: 115 },
  ]
  var DEFAULTS = {
    multiview: true, copilot: true, ambient: true, miniEverywhere: true, moodRows: true,
    search3: true, party: true, parental: true, sleep2: true, customColours: true,
    skin: 'aurora',
    colours: { red: 'guide', green: 'favourites', yellow: 'multiview', blue: 'sleep' },
  }
  function validAction(v) { for (var i = 0; i < ACTIONS.length; i++) if (ACTIONS[i].id === v) return v; return '' }
  function validSkin(v) { for (var i = 0; i < SKINS.length; i++) if (SKINS[i].id === v) return v; return '' }
  var cfg = JSON.parse(JSON.stringify(DEFAULTS))
  try {
    var raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    if (raw && typeof raw === 'object') {
      Object.keys(DEFAULTS).forEach(function (k) {
        if (k === 'skin' || k === 'colours') return
        if (typeof raw[k] === 'boolean') cfg[k] = raw[k]
      })
      if (validSkin(raw.skin)) cfg.skin = raw.skin
      if (raw.colours && typeof raw.colours === 'object') {
        COLOURS.forEach(function (c) { var v = validAction(raw.colours[c.id]); if (v) cfg.colours[c.id] = v })
      }
    }
  } catch (e) { /* ignore */ }
  function saveCfg() { try { localStorage.setItem(KEY, JSON.stringify(cfg)) } catch (e) { /* ignore */ } }

  function $(sel, root) { try { return (root || document).querySelector(sel) } catch (e) { return null } }
  function $$(sel, root) { try { return Array.prototype.slice.call((root || document).querySelectorAll(sel)) } catch (e) { return [] } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] }) }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e }
  function svg(path, size) { var s = size || 20; return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="currentColor" aria-hidden="true" focusable="false"><path d="' + path + '"/></svg>' }
  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)) }
  function pad2(n) { n = Number(n) || 0; return (n < 10 ? '0' : '') + n }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0))
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
    if (h > 0) return h + 'h ' + m + 'm'
    if (m > 0) return m + 'm' + (s && m < 10 ? ' ' + s + 's' : '')
    return s + 's'
  }
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }
  function toast(msg) {
    var host = document.querySelector('.screen') || document.body || document.documentElement
    if (!host) return
    var old = document.getElementById('vsLabsToast')
    if (old && old.parentNode) old.parentNode.removeChild(old)
    var t = el('div', 'vs-labs-toast', String(msg == null ? '' : msg).slice(0, 220))
    t.id = 'vsLabsToast'
    host.appendChild(t)
    clearTimeout(toast._t)
    toast._t = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t) }, 2400)
  }
  function focusEl(e) { try { if (e && window.__v && typeof window.__v.focus === 'function') window.__v.focus(e) } catch (x) { /* ignore */ } }
  function isTyping(ev) {
    var t = ev && ev.target
    if (t && t.tagName && /^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName)) return true
    if (t && t.isContentEditable) return true
    var a = document.activeElement
    if (a && a.tagName && /^(INPUT|TEXTAREA)$/i.test(a.tagName)) return true
    if (a && a.isContentEditable) return true
    return false
  }
  function isBackKey(ev) {
    var k = String(ev && ev.key || ''), c = Number(ev && (ev.keyCode || ev.which) || 0)
    return c === 27 || c === 461 || c === 10009 || k === 'Escape' || k === 'GoBack' || k === 'BrowserBack'
  }
  function whenApp(cb) {
    var tries = 0
    var tick = function () {
      if (window.__v && window.__v.App && window.__v.App.register) { try { cb(window.__v.App) } catch (e) { /* ignore */ } return }
      if (++tries > 400) return
      setTimeout(tick, 80)
    }
    tick()
  }
  function ensureStyle() {
    if (document.getElementById('vs-labs-style')) return
    var st = document.createElement('style')
    st.id = 'vs-labs-style'
    st.textContent = [
      /* base tokens/skins */
      'html[data-labs-skin="neon"]{--bg:#04050c!important;--surface:#0c1024!important;--surface2:#070b18!important;--glass:rgba(9,14,34,.72)!important;--hair:rgba(120,240,255,.24)!important;--fill:rgba(120,240,255,.16)!important;--sel:rgba(255,79,216,.26)!important;--accent:#ff4fd8!important;--accent-dk:#9d174d!important;--text:#f6f2ff!important;--text2:#dcd3ff!important;--muted:#a8a0cc!important}',
      'html[data-labs-skin="neon"] .screen{background-image:radial-gradient(1200px 620px at 86% -12%,rgba(255,79,216,.18),transparent 62%),radial-gradient(900px 520px at -4% 112%,rgba(56,232,255,.14),transparent 62%)}',
      'html[data-labs-skin="neon"] .nav,html[data-labs-skin="neon"] .pill.on{box-shadow:0 0 26px rgba(255,79,216,.25)}',
      'html[data-labs-skin="cinema"]{--bg:#0b0805!important;--surface:#1d160d!important;--surface2:#120d07!important;--glass:rgba(29,22,13,.74)!important;--hair:rgba(245,184,61,.22)!important;--fill:rgba(245,184,61,.15)!important;--sel:rgba(245,184,61,.24)!important;--accent:#f5b83d!important;--accent-dk:#8a5a08!important;--text:#fff7e6!important;--text2:#f0dfc2!important;--muted:#c2ac88!important}',
      'html[data-labs-skin="cinema"] .screen{background-image:radial-gradient(1100px 560px at 50% -18%,rgba(245,184,61,.18),transparent 64%),linear-gradient(180deg,rgba(245,184,61,.05),transparent 40%)}',
      'html[data-labs-skin="cinema"] .card,html[data-labs-skin="cinema"] .btn,html[data-labs-skin="cinema"] .srow,html[data-labs-skin="cinema"] .sec{border-color:rgba(245,184,61,.18)}',
      'html[data-labs-skin="mono"]{--bg:#08090a!important;--surface:#151719!important;--surface2:#0d0f10!important;--glass:rgba(20,22,24,.74)!important;--hair:rgba(255,255,255,.14)!important;--fill:rgba(255,255,255,.12)!important;--sel:rgba(255,255,255,.2)!important;--accent:#f4f4f5!important;--accent-dk:#71717a!important;--text:#fafafa!important;--text2:#d4d4d8!important;--muted:#a1a1aa!important}',
      'html[data-labs-skin="mono"] .screen{background-image:linear-gradient(135deg,#0b0c0d,#111214 55%,#08090a)}',
      'html[data-labs-skin="mono"] *{text-shadow:none!important}',
      /* generic lab screen */
      '.vs-lab-screen{background:var(--bg)!important;color:var(--text);overflow:hidden!important;padding:0!important}',
      '.vs-lab-head{position:absolute;left:54px;right:54px;top:32px;height:64px;display:flex;align-items:center;gap:16px;z-index:6}',
      '.vs-lab-back{display:inline-flex;align-items:center;gap:8px;height:46px;padding:0 16px;border-radius:23px;background:var(--fill);border:1px solid var(--hair);font-size:17px;font-weight:650;cursor:pointer;color:var(--text)}',
      '.vs-lab-back.focus,.vs-lab-back:hover{background:#fff;color:#0a0d12}',
      '.vs-lab-title{font-size:30px;font-weight:820;letter-spacing:-.01em}',
      '.vs-lab-tag{font-size:12px;font-weight:800;letter-spacing:.14em;padding:5px 10px;border-radius:10px;background:rgba(56,232,255,.16);color:#8cecff;border:1px solid rgba(56,232,255,.35)}',
      '.vs-lab-ver{margin-left:auto;font-size:13px;color:var(--muted);font-family:Consolas,monospace}',
      '.vs-lab-scroll{position:absolute;left:54px;right:54px;top:112px;bottom:0;overflow-y:auto;padding:6px 8px 70px 2px;scrollbar-width:thin}',
      '.vs-lab-sec{margin:0 0 18px;background:var(--surface2);border:1px solid var(--hair);border-radius:20px;padding:16px 20px}',
      '.vs-lab-sec h2{margin:0 0 4px;font-size:22px;font-weight:760;display:flex;align-items:center;gap:10px}',
      '.vs-lab-sec h2 small{font-size:12px;font-weight:800;letter-spacing:.1em;color:#8cecff;border:1px solid rgba(56,232,255,.35);border-radius:8px;padding:3px 7px}',
      '.vs-lab-desc{font-size:14.5px;color:var(--muted);line-height:1.45;margin-bottom:8px}',
      '.vs-lab-row{display:flex;align-items:center;gap:14px;min-height:62px;padding:8px 12px;border-radius:14px;border:1px solid transparent;cursor:pointer;box-sizing:border-box}',
      '.vs-lab-row.focus,.vs-lab-row:hover{background:#fff;color:#0a0d12}',
      '.vs-lab-row.focus .vs-lab-rowdesc,.vs-lab-row:hover .vs-lab-rowdesc{color:#414957}',
      '.vs-lab-row.focus .vs-lab-rowval,.vs-lab-row:hover .vs-lab-rowval{color:#1f2937}',
      '.vs-lab-rowmain{flex:1;min-width:0}',
      '.vs-lab-rowlabel{font-size:18px;font-weight:660;display:flex;align-items:center;gap:8px}',
      '.vs-lab-rowdesc{font-size:13.5px;color:var(--muted);margin-top:2px;line-height:1.35}',
      '.vs-lab-rowval{font-size:14px;color:var(--text2);white-space:nowrap;max-width:480px;overflow:hidden;text-overflow:ellipsis}',
      '.vs-lab-toggle{width:56px;height:30px;border-radius:15px;background:rgba(255,255,255,.16);position:relative;flex:none;box-sizing:border-box;border:1px solid var(--hair)}',
      '.vs-lab-toggle.on{background:#38e8ff;border-color:transparent}',
      '.vs-lab-toggle:after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .15s}',
      '.vs-lab-toggle.on:after{left:29px}',
      '.vs-lab-skins{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:8px}',
      '.vs-lab-skin{position:relative;border-radius:18px;border:1px solid var(--hair);background:var(--surface);padding:14px 16px;cursor:pointer;display:flex;flex-direction:column;gap:6px;min-height:118px;box-sizing:border-box}',
      '.vs-lab-skin.focus,.vs-lab-skin:hover{background:#fff;color:#0a0d12}',
      '.vs-lab-skin.on{border:2px solid #38e8ff;background:rgba(56,232,255,.09)}',
      '.vs-lab-skin.on.focus,.vs-lab-skin.on:hover{background:#fff;color:#0a0d12}',
      '.vs-lab-skin-sw{width:42px;height:42px;border-radius:14px;box-shadow:0 6px 18px rgba(0,0,0,.35)}',
      '.vs-lab-skin-name{font-size:18px;font-weight:760}',
      '.vs-lab-skin-desc{font-size:12.5px;color:var(--muted);line-height:1.3}',
      '.vs-lab-skin.focus .vs-lab-skin-desc,.vs-lab-skin:hover .vs-lab-skin-desc{color:#414957}',
      '.vs-lab-skin-badge{position:absolute;right:12px;top:12px;font-size:10.5px;font-weight:850;letter-spacing:.1em;padding:4px 8px;border-radius:9px;background:#38e8ff;color:#04141a}',
      '.vs-lab-cdot{width:18px;height:18px;border-radius:50%;display:inline-block;flex:none;box-shadow:0 0 0 2px rgba(255,255,255,.25)}',
      '.vs-lab-btnrow{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px}',
      '.vs-lab-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 18px;border-radius:14px;background:var(--fill);border:1px solid var(--hair);color:var(--text);font:650 15px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer;white-space:nowrap}',
      '.vs-lab-btn.primary{background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018;border-color:transparent;font-weight:800}',
      '.vs-lab-btn.good{background:linear-gradient(135deg,#22c55e,#0d9488);color:#03150c;border-color:transparent;font-weight:800}',
      '.vs-lab-btn.danger{background:rgba(255,92,122,.18);color:#ffb3c1;border-color:rgba(255,92,122,.4)}',
      '.vs-lab-btn.focus,.vs-lab-btn:hover{background:#fff;color:#0a0d12}',
      /* generic modal */
      '.vs-lab-mbg{position:fixed!important;inset:0!important;z-index:2147483200!important;display:flex!important;align-items:center;justify-content:center!important;background:rgba(3,6,12,.72)!important;backdrop-filter:blur(8px);padding:24px;box-sizing:border-box;font-family:system-ui,"Segoe UI",Roboto,sans-serif;color:#fff}',
      '.vs-lab-mbg .vs-lab-dlg{position:relative;width:min(760px,92vw);max-height:88vh;overflow-y:auto;background:linear-gradient(155deg,rgba(13,18,31,.99),rgba(9,12,22,.99));border:1px solid rgba(255,255,255,.18);border-radius:24px;box-shadow:0 30px 90px rgba(0,0,0,.62);padding:26px 30px 24px;box-sizing:border-box}',
      '.vs-lab-mbg .vs-lab-dlg.wide{width:min(960px,94vw)}',
      '.vs-lab-dlg h3{margin:0 0 6px;font-size:27px;font-weight:820}',
      '.vs-lab-dlg .vs-lab-lead{margin:0 0 16px;font-size:15px;line-height:1.45;color:#b9c4d6}',
      '.vs-lab-dlg-x{position:absolute;right:18px;top:18px;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#fff;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center}',
      '.vs-lab-dlg-x.focus,.vs-lab-dlg-x:hover{background:#fff;color:#0a0d12}',
      '.vs-lab-toast{position:absolute;left:50%;bottom:70px;transform:translateX(-50%);z-index:2147483600;max-width:82%;background:rgba(10,14,24,.96);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:12px 20px;font:650 17px/1.3 system-ui,"Segoe UI",sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.5);pointer-events:none;text-align:center}',
      /* colour key legend tweaks */
      '.vs-col-hint{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px}',
      '.vs-col-chip{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 11px;border-radius:17px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);font:650 13px/1 system-ui,"Segoe UI",sans-serif;color:#e8edf7}',
      '.vs-col-chip i{width:11px;height:11px;border-radius:50%;display:inline-block}',
      /* mood rows on home */
      '.vs-mood-sec{margin-bottom:22px}',
      '.vs-mood-hero{margin:0 96px 14px;padding:18px 22px;border-radius:22px;background:linear-gradient(135deg,rgba(56,232,255,.14),rgba(107,125,255,.12) 50%,rgba(255,79,216,.12));border:1px solid rgba(255,255,255,.14);display:flex;align-items:center;gap:18px;box-sizing:border-box}',
      '.vs-mood-hero h1{margin:0;font-size:29px;font-weight:840;letter-spacing:-.01em}',
      '.vs-mood-hero p{margin:4px 0 0;font-size:15px;color:var(--text2)}',
      '.vs-mood-row{margin-bottom:28px}',
      '.vs-mood-row h2{font-size:calc(30px * var(--vs-font-scale,1));font-weight:600;margin:0 0 12px 96px}',
      '.vs-mood-strip{display:flex;padding:8px 96px 12px;overflow:visible}',
      '.vs-mood-strip .card{margin-right:32px}',
      '.vs-mood-row h2{display:flex;align-items:center;gap:10px}',
      '.vs-mood-row h2 .vs-mood-pill{font-size:11px;font-weight:850;letter-spacing:.12em;text-transform:uppercase;padding:4px 9px;border-radius:9px;background:rgba(56,232,255,.16);color:#8cecff;border:1px solid rgba(56,232,255,.32)}',
      '.vs-mood-card .vs-mood-why{position:absolute;left:12px;top:12px;font-size:11px;font-weight:800;letter-spacing:.06em;padding:4px 8px;border-radius:8px;background:rgba(6,12,22,.78);color:#9cecff;max-width:calc(100% - 24px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.vs-mood-card .vs-mood-now{font-size:12px;color:#cdd6e6;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px}',
      /* parental */
      '.vs-parent-bars{display:flex;align-items:flex-end;gap:12px;height:170px;padding:14px 6px 0;box-sizing:border-box}',
      '.vs-parent-barcol{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;height:100%;justify-content:flex-end}',
      '.vs-parent-barmin{font-size:12px;font-weight:700;color:#cdd6e6;white-space:nowrap}',
      '.vs-parent-bar{width:100%;max-width:56px;border-radius:10px 10px 4px 4px;background:linear-gradient(180deg,#38e8ff,#6b7dff);min-height:4px}',
      '.vs-parent-barcol.today .vs-parent-bar{background:linear-gradient(180deg,#22c55e,#0d9488)}',
      '.vs-parent-barlbl{font-size:12px;color:#9aa6ba}',
      '.vs-parent-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px}',
      '.vs-parent-stat{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:10px 14px}',
      '.vs-parent-stat b{display:block;font-size:22px;font-weight:800;color:#fff}',
      '.vs-parent-stat span{font-size:12.5px;color:#9aa6ba}',
      '.vs-parent-lock{position:fixed!important;inset:0!important;z-index:2147483640!important;display:flex!important;align-items:center;justify-content:center!important;background:radial-gradient(900px 600px at 50% 20%,rgba(16,24,48,.98),rgba(2,4,10,.99))!important;backdrop-filter:blur(14px);color:#fff;padding:24px;box-sizing:border-box;font-family:system-ui,"Segoe UI",Roboto,sans-serif}',
      '.vs-parent-lock-card{width:min(520px,92vw);text-align:center;padding:30px 28px 26px;border-radius:26px;background:rgba(12,16,28,.88);border:1px solid rgba(255,255,255,.18);box-shadow:0 30px 90px rgba(0,0,0,.6);box-sizing:border-box}',
      '.vs-parent-lock-emoji{font-size:46px;line-height:1}',
      '.vs-parent-lock-card h2{margin:10px 0 6px;font-size:28px;font-weight:840}',
      '.vs-parent-lock-card p{margin:0 0 14px;font-size:15px;line-height:1.45;color:#b9c4d6}',
      '.vs-parent-pin-disp{height:62px;line-height:62px;border-radius:16px;background:rgba(56,232,255,.08);border:1px solid rgba(56,232,255,.35);font-size:32px;letter-spacing:.35em;color:#38e8ff;font-weight:800;margin:8px 0 6px}',
      '.vs-parent-pin-msg{min-height:20px;font-size:13px;color:#ffb3c1;margin-bottom:8px}',
      '.vs-parent-keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:6px}',
      '.vs-parent-keys .vs-lab-btn{height:48px;font-size:19px;font-weight:750}',
      /* sleep timer 2.0 */
      '.vs-sleep-opts{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:10px 0 14px}',
      '.vs-sleep-opt{border-radius:16px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);padding:12px 14px;cursor:pointer;color:#fff}',
      '.vs-sleep-opt.focus,.vs-sleep-opt:hover{background:#fff;color:#0a0d12}',
      '.vs-sleep-opt.on{border-color:#38e8ff;background:rgba(56,232,255,.12)}',
      '.vs-sleep-opt b{display:block;font-size:16px;font-weight:780;margin-bottom:4px}',
      '.vs-sleep-opt span{font-size:12.5px;color:#a8b6cb;line-height:1.35;display:block}',
      '.vs-sleep-opt.focus span,.vs-sleep-opt:hover span{color:#414957}',
      '.vs-sleep-chips{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 12px}',
      '.vs-sleep-chipbtn{height:42px;padding:0 16px;border-radius:21px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#fff;font:650 14px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer}',
      '.vs-sleep-chipbtn.focus,.vs-sleep-chipbtn:hover{background:#fff;color:#0a0d12}',
      '.vs-sleep-badge{position:fixed;right:26px;top:22px;z-index:2147482100;display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:18px;background:rgba(9,12,22,.88);border:1px solid rgba(255,255,255,.18);color:#ffe6a8;font:700 13px/1 system-ui,"Segoe UI",sans-serif;pointer-events:none;box-shadow:0 8px 28px rgba(0,0,0,.4)}',
      '.vs-sleep-fade{position:fixed;inset:0;z-index:2147483650;background:#000;opacity:0;pointer-events:none;transition:none}',
      '.vs-sleep-off{position:fixed;inset:0;z-index:2147483650;background:#000;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;font-family:system-ui,"Segoe UI",Roboto,sans-serif;text-align:center}',
      '.vs-sleep-off b{font-size:40px;font-weight:800}',
      '.vs-sleep-off span{font-size:16px;color:#9aa6ba}',
      /* search 3.0 */
      '.vs-us3-hints{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0 0}',
      '.vs-us3-hints>span{font-size:12.5px;color:#9aa6ba;font-weight:650}',
      '.vs-us3-chip{height:34px;padding:0 13px;border-radius:17px;border:1px solid rgba(56,232,255,.32);background:rgba(56,232,255,.1);color:#bfeaff;font:650 13px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer}',
      '.vs-us3-chip.focus,.vs-us3-chip:hover{background:#fff;color:#0b1220}',
      '.vs-us3-voice{display:inline-flex;align-items:center;gap:6px}',
      '.vs-us3-panel{margin:10px 0 14px;border-radius:18px;border:1px solid rgba(56,232,255,.32);background:linear-gradient(140deg,rgba(56,232,255,.1),rgba(107,125,255,.08));padding:12px 14px}',
      '.vs-us3-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}',
      '.vs-us3-title{font-size:15px;font-weight:820;color:#fff}',
      '.vs-us3-interp{font-size:12.5px;font-weight:750;color:#061018;background:linear-gradient(135deg,#38e8ff,#6b7dff);padding:4px 10px;border-radius:10px}',
      '.vs-us3-sub{font-size:12.5px;color:#a8b6cb;margin-left:auto}',
      '.vs-us3-grid{display:flex;gap:10px;overflow-x:auto;padding:4px 2px 6px}',
      '.vs-us3-card{flex:0 0 250px;border-radius:15px;border:1px solid rgba(255,255,255,.16);background:rgba(8,12,22,.7);padding:10px 12px;cursor:pointer;color:#fff;box-sizing:border-box}',
      '.vs-us3-card.focus,.vs-us3-card:hover{background:#fff;color:#0a0d12}',
      '.vs-us3-card.focus .vs-us3-meta,.vs-us3-card.focus .vs-us3-now,.vs-us3-card:hover .vs-us3-meta,.vs-us3-card:hover .vs-us3-now{color:#414957}',
      '.vs-us3-name{font-size:15px;font-weight:780;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-us3-meta{font-size:12px;color:#9aa6ba;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-us3-now{font-size:12px;color:#9cecff;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-us3-why{display:inline-block;margin-top:6px;font-size:11px;font-weight:800;letter-spacing:.05em;padding:3px 7px;border-radius:7px;background:rgba(56,232,255,.16);color:#8cecff}',
      '.vs-us3-empty{font-size:13px;color:#ffd98a;padding:6px 2px}',
      /* watch party */
      '.vs-party-grid{display:flex;gap:22px;align-items:flex-start}',
      '.vs-party-qr{flex:0 0 244px;width:244px;height:244px;border-radius:18px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:8px;box-sizing:border-box;color:#111}',
      '.vs-party-qr svg{width:100%!important;height:100%!important;display:block}',
      '.vs-party-info{flex:1;min-width:0}',
      '.vs-party-code{font:850 36px/1.1 Consolas,monospace;letter-spacing:.16em;color:#38e8ff;margin:4px 0 8px}',
      '.vs-party-addr{font:600 15px/1.35 Consolas,monospace;color:#dbe6f7;word-break:break-all;margin-bottom:8px}',
      '.vs-party-meta{font-size:14px;color:#b9c4d6;line-height:1.45}',
      '.vs-party-live{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:750;color:#9cecff;margin-bottom:6px}',
      '.vs-party-live i{width:9px;height:9px;border-radius:50%;background:#22c55e;box-shadow:0 0 10px #22c55e}',
      '.vs-party-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}',
      '.vs-party-join{display:grid;grid-template-columns:1.4fr .7fr;gap:10px;margin-top:12px}',
      '.vs-party-join input,.vs-lab-input{height:46px;border-radius:13px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:#fff;padding:0 14px;font:600 15px/1 system-ui,"Segoe UI",sans-serif;outline:none;box-sizing:border-box;width:100%}',
      '.vs-party-join input:focus,.vs-lab-input:focus{border-color:#38e8ff;box-shadow:0 0 0 3px rgba(56,232,255,.2)}',
      '.vs-party-rxrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
      '.vs-party-rx{width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);font-size:22px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}',
      '.vs-party-rx.focus,.vs-party-rx:hover{background:#fff;transform:scale(1.06)}',
      '.vs-party-float{position:fixed;z-index:2147483400;font-size:44px;pointer-events:none;animation:vsPartyFloat 2.2s ease-out forwards;filter:drop-shadow(0 8px 16px rgba(0,0,0,.45))}',
      '@keyframes vsPartyFloat{0%{opacity:0;transform:translateY(20px) scale(.6)}15%{opacity:1;transform:translateY(0) scale(1.15)}100%{opacity:0;transform:translateY(-170px) scale(1.05)}}',
      '.vs-party-hud{position:absolute;right:42px;top:24px;display:flex;align-items:center;gap:8px;pointer-events:auto;z-index:5}',
      '.vs-party-btn{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 16px;border-radius:22px;border:1px solid rgba(255,255,255,.16);background:rgba(18,20,28,.84);color:#fff;font:700 14px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer;white-space:nowrap}',
      '.vs-party-btn:hover{background:rgba(40,44,60,.96)}',
      '.vs-party-btn.on{background:linear-gradient(135deg,#f472b6,#8b5cf6);border-color:transparent;color:#fff}',
      '.vs-party-btn.vs-ap-focus,.vs-party-btn:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(255,255,255,.95),0 0 0 6px rgba(244,114,182,.55)!important}',
      '.vs-party-bar{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147482200;display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:26px;background:rgba(9,12,22,.9);border:1px solid rgba(255,255,255,.18);box-shadow:0 10px 30px rgba(0,0,0,.45);font-family:system-ui,"Segoe UI",sans-serif}',
      '.vs-party-bar .vs-party-rx{width:38px;height:38px;font-size:18px;border-color:transparent;background:transparent}',
      '.vs-party-bar .vs-party-rx.focus,.vs-party-bar .vs-party-rx:hover{background:#fff}',
      '.vs-party-bar-lbl{font-size:12px;font-weight:750;color:#9cecff;padding:0 6px;white-space:nowrap}',
      '.vs-party-bar-ctrl{height:34px;padding:0 10px;border-radius:17px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#fff;font:700 12px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer;white-space:nowrap}',
      '.vs-party-bar-ctrl.focus,.vs-party-bar-ctrl:hover{background:#fff;color:#0a0d12}',
      /* mini player everywhere */
      '.vs-labs-mini{position:fixed!important;right:26px!important;bottom:26px!important;left:auto!important;top:auto!important;width:380px!important;height:222px!important;z-index:2147482300!important;border-radius:18px!important;overflow:hidden;background:#04060c!important;border:1px solid rgba(255,255,255,.22)!important;box-shadow:0 22px 60px rgba(0,0,0,.62)!important;display:flex!important;flex-direction:column}',
      '.vs-labs-mini video{width:100%;height:100%;object-fit:cover;background:#000;flex:1;min-height:0}',
      '.vs-labs-mini .vs-mini-bar{display:flex;align-items:center;gap:8px;padding:7px 10px;background:rgba(8,11,20,.92);color:#fff;font:650 12.5px/1 system-ui,"Segoe UI",sans-serif;flex:none}',
      '.vs-labs-mini .vs-mini-dot{width:8px;height:8px;border-radius:50%;background:#ff4d6d;box-shadow:0 0 8px #ff4d6d;flex:none}',
      '.vs-labs-mini .vs-mini-title{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-labs-mini .vs-mini-btn{padding:5px 9px;border-radius:9px;background:rgba(255,255,255,.12);cursor:pointer;white-space:nowrap}',
      '.vs-labs-mini .vs-mini-btn:hover{background:#fff;color:#0a0d12}',
    ].join('\n')
    ;(document.head || document.documentElement).appendChild(st)
  }
  ensureStyle()

  /* ------------------------------------------------------------------ */
  /*  Modal helpers                                                      */
  /* ------------------------------------------------------------------ */
  var modals = {}
  var modalOrder = []
  function openModal(id, cls, html, onClose) {
    closeModal(id, true)
    ensureStyle()
    var prevFocus = null
    try { prevFocus = (document.activeElement && document.activeElement !== document.body) ? document.activeElement : (document.querySelector('.focus') || null) } catch (e) { prevFocus = null }
    var bg = document.createElement('div')
    bg.className = 'vs-lab-mbg dlg-bg ' + (cls || '')
    bg.setAttribute('data-labs-modal', id)
    bg.innerHTML = '<div class="vs-lab-dlg"><div class="vs-lab-dlg-x" data-f role="button" data-lab-mclose="' + esc(id) + '" aria-label="Close">✕</div>' + html + '</div>'
    var host = document.querySelector('.screen') || document.getElementById('app') || document.body
    host.appendChild(bg)
    bg.addEventListener('mousedown', function (ev) { if (ev.target === bg) closeModal(id) })
    modals[id] = { bg: bg, onClose: onClose || null, prevFocus: prevFocus }
    modalOrder.push(id)
    var x = bg.querySelector('[data-lab-mclose]')
    if (x) x.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); closeModal(id) })
    var first = bg.querySelector('.vs-lab-row,.vs-lab-btn,.vs-sleep-opt,.vs-party-btn,.vs-lab-skin,[data-f]')
    setTimeout(function () { focusEl(first) }, 30)
    return bg
  }
  function closeModal(id, keepFocus) {
    var m = modals[id]
    if (!m) return false
    delete modals[id]
    modalOrder = modalOrder.filter(function (x) { return x !== id })
    try { if (m.bg && m.bg.parentNode) m.bg.parentNode.removeChild(m.bg) } catch (e) { /* ignore */ }
    try { if (typeof m.onClose === 'function') m.onClose() } catch (e) { /* ignore */ }
    if (!keepFocus) {
      var pf = m.prevFocus
      setTimeout(function () {
        try {
          if (modalOrder.length) return
          if (pf && document.contains(pf) && window.__v && typeof window.__v.focus === 'function') window.__v.focus(pf)
          else if (window.__v && typeof window.__v.focus === 'function') {
            var cand = document.querySelector('.set-main .srow.focus, .screen .srow, .screen [data-f]')
            if (cand) window.__v.focus(cand)
          }
        } catch (x) { /* ignore */ }
      }, 60)
    }
    return true
  }
  function closeTopModal() {
    if (!modalOrder.length) return false
    return closeModal(modalOrder[modalOrder.length - 1])
  }
  function hasModal() { return modalOrder.length > 0 }

  /* ------------------------------------------------------------------ */
  /*  Gate other modules via Lucifer Labs toggles                        */
  /* ------------------------------------------------------------------ */
  function blockedToast(name) { toast(name + ' Lucifer Labs me off hai — Settings → Lucifer Labs se on karein') }
  function wrapGate(obj, fn, allow, name) {
    if (!obj || typeof obj[fn] !== 'function') return
    var hold = obj.__labsGated || (obj.__labsGated = {})
    if (hold[fn]) return
    var orig = obj[fn]
    hold[fn] = orig
    obj[fn] = function () {
      if (!allow()) { blockedToast(name); return false }
      return orig.apply(this, arguments)
    }
  }
  function applyColoursUi() {
    if (!cfg.customColours) return
    var map = { r: 'red', g: 'green', y: 'yellow', b: 'blue' }
    Object.keys(map).forEach(function (c) {
      var item = document.querySelector('.vs-qg-legend .vs-qg-lg-' + c)
      if (!item) return
      var want = actionLabel(cfg.colours[map[c]])
      var done = false
      for (var n = item.firstChild; n; n = n.nextSibling) { if (n.nodeType === 3 && String(n.nodeValue || '').trim()) { if (n.nodeValue !== want) n.nodeValue = want; done = true } }
      if (!done) { var sp = item.querySelector('span'); if (sp && sp.textContent !== want) sp.textContent = want }
    })
  }
  function installGates() {
    var mv = window.__luciferMultiview
    if (mv) ['open', 'add', 'addChannel', 'addFromGuide', 'showHub', 'showGrid'].forEach(function (n) { wrapGate(mv, n, function () { return !!cfg.multiview }, 'Multiview') })
    var cp = window.__luciferCopilot
    if (cp) ['open', 'askFromRemote'].forEach(function (n) { wrapGate(cp, n, function () { return !!cfg.copilot }, 'Copilot') })
    var ch = window.__luciferChameleon
    if (ch) ['openAmbient', 'startAmbient'].forEach(function (n) { wrapGate(ch, n, function () { return !!cfg.ambient }, 'Ambient Mode') })
  }
  function applySkin() {
    try {
      if (cfg.skin && cfg.skin !== 'aurora') document.documentElement.setAttribute('data-labs-skin', cfg.skin)
      else document.documentElement.removeAttribute('data-labs-skin')
    } catch (e) { /* ignore */ }
  }
  function applyGates() {
    installGates()
    var hideMv = !cfg.multiview, hideCp = !cfg.copilot
    $$('.vs-mv-navpill').forEach(function (e) { e.style.display = hideMv ? 'none' : '' })
    $$('.vs-cp-navpill, #vsCpSearchBtn').forEach(function (e) { e.style.display = hideCp ? 'none' : '' })
    if (hideMv) { try { var mv = window.__luciferMultiview; if (mv && mv.isOpen && mv.isOpen()) mv.close() } catch (e) { /* ignore */ } }
    if (hideCp) { try { var cp = window.__luciferCopilot; if (cp && cp.isOpen && cp.isOpen()) cp.close() } catch (e) { /* ignore */ } }
    if (!cfg.ambient) { try { var ch = window.__luciferChameleon; if (ch && ch.isAmbientOpen && ch.isAmbientOpen()) ch.closeAmbient() } catch (e) { /* ignore */ } }
  }
  function setConfig(partial, opts) {
    if (partial && typeof partial === 'object') {
      Object.keys(partial).forEach(function (k) {
        if (k === 'colours') {
          if (partial.colours && typeof partial.colours === 'object') COLOURS.forEach(function (c) { var v = validAction(partial.colours[c.id]); if (v) cfg.colours[c.id] = v })
          return
        }
        if (k === 'skin') { if (validSkin(partial.skin)) cfg.skin = partial.skin; return }
        if (k in DEFAULTS && typeof partial[k] === 'boolean') cfg[k] = partial[k]
      })
    }
    saveCfg()
    applySkin()
    applyGates()
    refreshSettingsRows()
    if (screenRoot && !(opts && opts.silent)) renderLabs()
    return JSON.parse(JSON.stringify(cfg))
  }
  function setFeature(k, v) {
    if (!(k in DEFAULTS) || k === 'skin' || k === 'colours') return false
    return setConfig((function () { var o = {}; o[k] = !!v; return o })())
  }

  /* ------------------------------------------------------------------ */
  /*  Colour buttons                                                     */
  /* ------------------------------------------------------------------ */
  function colourById(id) { for (var i = 0; i < COLOURS.length; i++) if (COLOURS[i].id === id) return COLOURS[i]; return null }
  function actionLabel(id) { for (var i = 0; i < ACTIONS.length; i++) if (ACTIONS[i].id === id) return ACTIONS[i].label; return 'None' }
  function currentChannel() {
    try {
      if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') return window.__luciferPlayerBridge.current()
    } catch (e) { /* ignore */ }
    return null
  }
  function isPlayerNow() { return !!(document.querySelector('.screen.player')) }
  function runColourAction(act, meta) {
    var who = meta && meta.colour ? (colourById(meta.colour) || {}).label + ' → ' : ''
    act = validAction(act) || 'none'
    if (act === 'none') { toast((who || 'Colour key → ') + 'koi action set nahi hai'); return { ok: true, action: 'none' } }
    try {
      if (act === 'guide') {
        if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen()) { toast('Guide pehle se khula hai'); return { ok: true, action: act } }
        if (window.__luciferQuickGuide && typeof window.__luciferQuickGuide.open === 'function') window.__luciferQuickGuide.open({})
        else window.__v.App.go('guide')
        setTimeout(applyColoursUi, 60); setTimeout(applyColoursUi, 300)
        toast(who + 'Guide')
        return { ok: true, action: act }
      }
      if (act === 'favourites') {
        var ch = currentChannel()
        if (ch && isPlayerNow() && window.__v && window.__v.Catalog && typeof window.__v.Catalog.toggleFav === 'function') {
          var added = !!window.__v.Catalog.toggleFav(ch.id)
          toast(who + (added ? 'Favourites me add: ' : 'Favourites se remove: ') + (ch.name || 'Channel'))
          return { ok: true, action: act, added: added }
        }
        if (window.__v && window.__v.App) window.__v.App.go('favs')
        toast(who + 'Favourites')
        return { ok: true, action: act }
      }
      if (act === 'multiview') {
        if (!cfg.multiview) { blockedToast('Multiview'); return { ok: false, action: act, blocked: true } }
        var cur = currentChannel()
        if (cur && isPlayerNow() && window.__luciferMultiview && typeof window.__luciferMultiview.addChannel === 'function') window.__luciferMultiview.addChannel(cur.id)
        else if (window.__luciferMultiview) window.__luciferMultiview.open({})
        toast(who + 'Multiview')
        return { ok: true, action: act }
      }
      if (act === 'sleep') {
        if (window.__luciferSleep2 && typeof window.__luciferSleep2.open === 'function') window.__luciferSleep2.open()
        else toast('Sleep Timer 2.0 load ho raha hai')
        return { ok: true, action: act }
      }
      if (act === 'party') {
        if (window.__luciferParty && typeof window.__luciferParty.open === 'function') window.__luciferParty.open()
        else toast('Watch Party load ho raha hai')
        return { ok: true, action: act }
      }
      if (act === 'copilot') {
        if (!cfg.copilot) { blockedToast('Copilot'); return { ok: false, action: act, blocked: true } }
        if (window.__luciferCopilot) window.__luciferCopilot.open()
        return { ok: true, action: act }
      }
      if (act === 'search') {
        if (window.__v && window.__v.App) { if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen()) window.__luciferQuickGuide.close(); window.__v.App.go('search') }
        return { ok: true, action: act }
      }
    } catch (e) { toast('Colour button action fail: ' + String(e && e.message || e).slice(0, 80)); return { ok: false, action: act, error: String(e && e.message || e) } }
    return { ok: false, action: act }
  }
  function colourKey(k, ev) {
    if (k < 403 || k > 406) return false
    if (!cfg.customColours) return false
    if (ev && (ev.ctrlKey || ev.metaKey || ev.altKey)) return false
    if (ev && isTyping(ev)) return false
    if (ev && ev.__labsColourHandled) return true
    if (parentalLocked()) return true
    if (hasModal()) return false
    if (ev) {
      try { ev.__labsColourHandled = true } catch (e) { /* ignore */ }
      try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
    }
    var c = colourById(k === 403 ? 'red' : k === 404 ? 'green' : k === 405 ? 'yellow' : 'blue')
    var act = cfg.colours[c.id] || 'none'
    runColourAction(act, { colour: c.id, key: k })
    return true
  }
  function cycleColour(col) {
    var c = colourById(col); if (!c) return ''
    var idx = 0
    for (var i = 0; i < ACTIONS.length; i++) if (ACTIONS[i].id === cfg.colours[col]) idx = i
    var next = ACTIONS[(idx + 1) % ACTIONS.length].id
    cfg.colours[col] = next
    saveCfg()
    refreshSettingsRows()
    if (screenRoot) renderLabs()
    return next
  }
  function colourSummary() { return COLOURS.map(function (c) { return c.label + ' ' + actionLabel(cfg.colours[c.id]) }).join(' · ') }

  /* ------------------------------------------------------------------ */
  /*  Lucifer Labs screen                                                */
  /* ------------------------------------------------------------------ */
  var screenRoot = null
  var activeSkinSection = false
  function rowHtml(opts) {
    var value = opts.value != null ? '<div class="vs-lab-rowval">' + esc(opts.value) + '</div>' : ''
    var toggle = opts.toggle != null ? '<div class="vs-lab-toggle' + (opts.toggle ? ' on' : '') + '"></div>' : ''
    var dot = opts.dot ? '<i class="vs-lab-cdot" style="background:' + esc(opts.dot) + '"></i>' : ''
    return '<div class="vs-lab-row" data-f role="button" data-labs-act="' + esc(opts.act) + '" data-labs-key="' + esc(opts.key) + '">' +
      '<div class="vs-lab-rowmain"><div class="vs-lab-rowlabel">' + dot + esc(opts.label) + '</div>' +
      (opts.desc ? '<div class="vs-lab-rowdesc">' + esc(opts.desc) + '</div>' : '') + '</div>' + value + toggle + '</div>'
  }
  function renderLabs(keepKey) {
    if (!screenRoot) return
    ensureStyle()
    var host = screenRoot.querySelector('.vs-lab-content')
    if (!host) return
    var cur = keepKey || ''
    if (!cur) { var foc = screenRoot.querySelector('.vs-lab-row.focus,.vs-lab-skin.focus'); if (foc) cur = foc.getAttribute('data-labs-key') || '' }
    var onCount = 0
    ;['multiview', 'copilot', 'ambient', 'miniEverywhere', 'moodRows', 'search3', 'party', 'parental', 'sleep2', 'customColours'].forEach(function (k) { if (cfg[k]) onCount++ })
    var html = ''
    html += '<div class="vs-lab-sec"><h2>Experimental Features <small>LABS</small></h2><div class="vs-lab-desc">Naye features ko yahan se on/off karein. Sab kuch is device par save rehta hai; default sab on hain.</div>'
    html += rowHtml({ act: 'toggle:multiview', key: 'f:multiview', label: 'Multiview', desc: 'Live Sports Multiview (2x2) — Home/player entry aur Sports Hub', toggle: cfg.multiview })
    html += rowHtml({ act: 'toggle:copilot', key: 'f:copilot', label: 'Copilot', desc: 'Free on-device AI Copilot — Hinglish voice + natural language channel control', toggle: cfg.copilot })
    html += rowHtml({ act: 'toggle:ambient', key: 'f:ambient', label: 'Ambient Mode', desc: 'Idle screensaver — flip clock, weather aur live channel mosaic', toggle: cfg.ambient })
    html += rowHtml({ act: 'toggle:miniEverywhere', key: 'f:miniEverywhere', label: 'Mini Player Everywhere', desc: 'Guide/Settings browse karte waqt live video corner mini player me chalta rahe', toggle: cfg.miniEverywhere })
    html += rowHtml({ act: 'toggle:moodRows', key: 'f:moodRows', label: 'Mood Rows on Home', desc: '“Aaj kya dekhun?” — Comedy / Thriller / Family / Live Now curated rows', toggle: cfg.moodRows })
    html += rowHtml({ act: 'toggle:search3', key: 'f:search3', label: 'Universal Search 3.0', desc: 'Natural language + voice search across channels, VOD aur EPG', toggle: cfg.search3 })
    html += rowHtml({ act: 'toggle:party', key: 'f:party', label: 'Watch Party 2.0', desc: 'QR invite, synced play/pause, reactions aur guest phone remote', toggle: cfg.party })
    html += rowHtml({ act: 'toggle:parental', key: 'f:parental', label: 'Parental Superpowers', desc: 'Bedtime auto-lock, daily screen-time limit, weekly report, one-tap Kids Mode', toggle: cfg.parental })
    html += rowHtml({ act: 'toggle:sleep2', key: 'f:sleep2', label: 'Sleep Timer 2.0', desc: 'Fixed time / movie khatam / channel band + gentle fade', toggle: cfg.sleep2 })
    html += rowHtml({ act: 'toggle:customColours', key: 'f:customColours', label: 'Custom Colour Buttons', desc: 'Magic Remote Red/Green/Yellow/Blue keys ko user-defined action dein', toggle: cfg.customColours })
    html += '</div>'
    html += '<div class="vs-lab-sec" id="vsLabsSkins"><h2>New UI Skins <small>LOOK</small></h2><div class="vs-lab-desc">AstraX ka look badlein — turant apply hota hai, saath hi Chameleon logo colours bhi kaam karte rehte hain.</div><div class="vs-lab-skins">'
    SKINS.forEach(function (s) {
      var on = cfg.skin === s.id
      html += '<div class="vs-lab-skin' + (on ? ' on' : '') + '" data-f role="button" data-labs-act="skin:' + s.id + '" data-labs-key="skin:' + s.id + '">' +
        (on ? '<div class="vs-lab-skin-badge">ACTIVE</div>' : '') +
        '<div class="vs-lab-skin-sw" style="background:linear-gradient(135deg,' + s.swatch + ',rgba(255,255,255,.14))"></div>' +
        '<div class="vs-lab-skin-name">' + esc(s.name) + '</div><div class="vs-lab-skin-desc">' + esc(s.desc) + '</div></div>'
    })
    html += '</div></div>'
    html += '<div class="vs-lab-sec" id="vsLabsColours"><h2>Custom Colour Buttons <small>MAGIC REMOTE</small></h2><div class="vs-lab-desc">LG Magic Remote ke Red / Green / Yellow / Blue keys (desktop keyboard: F1–F4) ke liye action choose karein. Row par OK dabakar action badlein.</div>'
    COLOURS.forEach(function (c) {
      html += rowHtml({ act: 'colour:' + c.id, key: 'c:' + c.id, label: c.label + ' button' + (c.id === 'red' ? ' (F1 on PC)' : c.id === 'green' ? ' (F2 on PC)' : c.id === 'yellow' ? ' (F3 on PC)' : ' (F4 on PC)'), desc: 'Abhi: ' + actionLabel(cfg.colours[c.id]) + ' — OK se next action', value: actionLabel(cfg.colours[c.id]), dot: c.dot })
    })
    html += '<div class="vs-col-hint">' + COLOURS.map(function (c) { return '<span class="vs-col-chip"><i style="background:' + c.dot + '"></i>' + c.label + ' → ' + esc(actionLabel(cfg.colours[c.id])) + '</span>' }).join('') + '</div>'
    html += '<div class="vs-lab-btnrow"><div class="vs-lab-btn" data-f role="button" data-labs-act="colours:test" data-labs-key="colours:test">' + svg('M8 5v14l11-7z', 18) + ' Test colour actions</div></div></div>'
    html += '<div class="vs-lab-sec"><h2>About Labs</h2><div class="vs-lab-desc">' + onCount + '/10 experimental features on · active skin: ' + esc((SKINS.filter(function (s) { return s.id === cfg.skin })[0] || {}).name || cfg.skin) + '. Experimental tabs may change in future updates.</div>' +
      '<div class="vs-lab-btnrow"><div class="vs-lab-btn danger" data-f role="button" data-labs-act="reset" data-labs-key="reset">Reset Lucifer Labs defaults</div></div></div>'
    host.innerHTML = html
    if (cur) {
      var target = host.querySelector('[data-labs-key="' + cur.replace(/"/g, '') + '"]')
      if (target) setTimeout(function () { focusEl(target) }, 20)
    }
  }
  function labsAct(act, key) {
    if (act.indexOf('toggle:') === 0) { var k = act.slice(7); setFeature(k, !cfg[k]); renderLabs(key); toast(k + ': ' + (cfg[k] ? 'On' : 'Off')); return }
    if (act.indexOf('skin:') === 0) { setConfig({ skin: act.slice(5) }, { silent: true }); renderLabs(key); toast('Skin: ' + ((SKINS.filter(function (s) { return s.id === cfg.skin })[0] || {}).name || cfg.skin)); return }
    if (act.indexOf('colour:') === 0) { var c = act.slice(7); var n = cycleColour(c); renderLabs(key); toast(colourById(c).label + ' button → ' + actionLabel(n)); return }
    if (act === 'colours:test') {
      toast('Colour buttons: ' + colourSummary())
      return
    }
    if (act === 'reset') { resetLabs(); renderLabs('reset'); toast('Lucifer Labs defaults reset') }
  }
  function resetLabs() {
    cfg = JSON.parse(JSON.stringify(DEFAULTS))
    saveCfg(); applySkin(); applyGates(); refreshSettingsRows()
  }
  function labsScreen() {
    ensureStyle()
    screenRoot = document.createElement('div')
    screenRoot.className = 'screen vs-lab-screen vs-labs-screen'
    screenRoot.innerHTML =
      '<div class="vs-lab-head"><div class="vs-lab-back" data-f role="button" data-labs-nav="back">' + svg('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' Settings</div>' +
        '<div class="vs-lab-title">Lucifer Labs</div><div class="vs-lab-tag">EXPERIMENTAL</div><div class="vs-lab-ver">v' + VERSION + '</div></div>' +
      '<div class="vs-lab-scroll"><div class="vs-lab-content"></div></div>'
    screenRoot.addEventListener('click', function (ev) {
      var t = ev.target
      while (t && t !== screenRoot) {
        if (t.getAttribute) {
          if (t.getAttribute('data-labs-nav') === 'back') { ev.preventDefault(); ev.stopPropagation(); try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return }
          if (t.getAttribute('data-labs-act')) { ev.preventDefault(); ev.stopPropagation(); labsAct(t.getAttribute('data-labs-act'), t.getAttribute('data-labs-key') || ''); return }
        }
        t = t.parentNode
      }
    })
    return {
      el: screenRoot,
      mount: function () { renderLabs(); setTimeout(function () { var f = screenRoot && screenRoot.querySelector('.vs-lab-back'); if (f) focusEl(f) }, 30) },
      unmount: function () { screenRoot = null },
      onBack: function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return true },
      onKey: function () { return false },
    }
  }
  function openLabs(section) {
    try { window.__v.App.go('vslabs') } catch (e) { /* ignore */ }
    if (section === 'colours') setTimeout(function () { var s = screenRoot && screenRoot.querySelector('#vsLabsColours'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'start' }); var r = screenRoot && screenRoot.querySelector('[data-labs-key="c:red"]'); if (r) focusEl(r) }, 260)
    if (section === 'skins') setTimeout(function () { var s = screenRoot && screenRoot.querySelector('#vsLabsSkins'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'start' }); var c = screenRoot && screenRoot.querySelector('.vs-lab-skin'); if (c) focusEl(c) }, 260)
  }

  /* ------------------------------------------------------------------ */
  /*  Settings rows (Library)                                            */
  /* ------------------------------------------------------------------ */
  function ensureValue(row) {
    var v = row.querySelector('.v')
    if (!v) { v = el('div', 'v s'); var chev = row.querySelector('.chev'); if (chev && chev.parentNode) chev.parentNode.insertBefore(v, chev); else row.appendChild(v) }
    return v
  }
  function makeRow(kind, label, desc, summaryFn, clickFn) {
    var main = $('.set-main'); if (!main) return null
    if ($('.screen.vs-lab-screen,.screen.vs-labs-screen')) return null
    var title = String((main.querySelector('h1') || {}).textContent || '').trim()
    if (title !== 'Library') return null
    var host = main.lastElementChild; if (!host) return null
    var anchor = host.querySelector('.srow') || host.querySelector('[data-f]')
    if (!anchor) return null
    var attr = 'data-labs-row-' + kind
    var row = host.querySelector('[' + attr + ']')
    if (!row) {
      row = anchor.cloneNode(true)
      row.setAttribute(attr, '1')
      row.setAttribute('data-f', '')
      ;['data-vs-appearance-row', 'data-vs-tvpro-row', 'data-vs-family-row', 'data-vs-language-row', 'data-vs-playback-row', 'data-vs-health-row', 'data-vs-epg-row', 'data-vs-remote-row', 'data-lucifer-sources', 'data-vistas-sources', 'data-vistaar-sources'].forEach(function (a) { row.removeAttribute(a) })
      row.classList.remove('focus', 'on')
      var l = row.querySelector('.lb'), d = row.querySelector('.ds'), v = row.querySelector('.v')
      if (l) l.textContent = label
      if (d) d.textContent = desc
      if (v) v.textContent = ''
      row.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); clickFn() })
      host.appendChild(row)
    }
    var val = ensureValue(row)
    var nxt = ''
    try { nxt = String(summaryFn() || '') } catch (e) { nxt = '' }
    if (val.textContent !== nxt) val.textContent = nxt
    return row
  }
  function labsSummary() {
    var on = 0
    ;['multiview', 'copilot', 'ambient', 'miniEverywhere', 'moodRows', 'search3', 'party', 'parental', 'sleep2', 'customColours'].forEach(function (k) { if (cfg[k]) on++ })
    var sk = (SKINS.filter(function (s) { return s.id === cfg.skin })[0] || {}).name || cfg.skin
    return on + '/10 on · ' + sk
  }
  function refreshSettingsRows() {
    ensureStyle()
    makeRow('main', 'Lucifer Labs', 'Experimental toggles: Multiview, Copilot, Ambient Mode, mini player, Mood Rows & new UI skins', labsSummary, function () { openLabs() })
    makeRow('colours', 'Custom Colour Buttons', 'LG Magic Remote Red / Green / Yellow / Blue keys (PC: F1–F4) ke liye action choose karein', colourSummary, function () { openLabs('colours') })
    makeRow('parental', 'Parental Superpowers', 'Bedtime auto-lock, daily screen-time limit, weekly viewing report & one-tap Kids Mode', function () {
      if (window.__luciferParental && window.__luciferParental.summary) return window.__luciferParental.summary()
      return 'Open'
    }, function () { if (window.__luciferParental) window.__luciferParental.open(); else toast('Parental module load ho raha hai') })
    makeRow('sleep', 'Sleep Timer 2.0', 'Fixed time, “movie khatam hone par” ya “channel band hone par TV off” + gentle fade', function () {
      if (window.__luciferSleep2 && window.__luciferSleep2.summary) return window.__luciferSleep2.summary()
      return 'Off'
    }, function () { if (window.__luciferSleep2) window.__luciferSleep2.open(); else toast('Sleep Timer load ho raha hai') })
    makeRow('party', 'Watch Party 2.0', 'QR invite, TV + Phone + PC synced play/pause, reactions aur guest phone remote', function () {
      if (window.__luciferParty && window.__luciferParty.summary) return window.__luciferParty.summary()
      return 'Open'
    }, function () { if (window.__luciferParty) window.__luciferParty.open(); else toast('Watch Party load ho raha hai') })
  }
  function parentalLocked() { try { return !!(window.__luciferParental && window.__luciferParental.isLocked && window.__luciferParental.isLocked()) } catch (e) { return false } }

  /* ------------------------------------------------------------------ */
  /*  Global keys (modal escape + colour keys outside player)            */
  /* ------------------------------------------------------------------ */
  function onGlobalKey(ev) {
    if (!ev || ev.__labsCoreKey) return
    // 1. Escape/Back closes the topmost lab modal.
    if (hasModal() && isBackKey(ev)) {
      ev.__labsCoreKey = true
      try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
      closeTopModal()
      return
    }
    // 2. Magic Remote colour keys / F1-F4 when QuickGuide is not handling them.
    var k = Number(ev.keyCode || ev.which || 0)
    if (k >= 112 && k <= 115) k = 403 + (k - 112)
    if (k < 403 || k > 406) return
    if (!cfg.customColours) return
    if (ev.__labsColourHandled) return
    if (window.__luciferQuickGuideActive && k <= 406) return // patched QuickGuide calls labs.colourKey itself
    if (document.querySelector('.screen.player')) return // qgPlayerColorKey hook handles player
    colourKey(k, ev)
  }

  /* ------------------------------------------------------------------ */
  /*  Boot                                                               */
  /* ------------------------------------------------------------------ */
  var tickFns = []
  function onTick(fn) { if (typeof fn === 'function') tickFns.push(fn) }
  whenApp(function (app) {
    if (!app.__labsRegistered) {
      app.__labsRegistered = true
      app.register('vslabs', labsScreen)
    }
    installGates(); applySkin(); applyGates(); refreshSettingsRows()
  })
  window.addEventListener('keydown', onGlobalKey, true)
  // Colour-key legend inside QuickGuide follows the configured actions (capture so it wins over the default legend click).
  document.addEventListener('click', function (ev) {
    if (!cfg.customColours) return
    var t = ev.target && ev.target.closest ? ev.target.closest('.vs-qg-legend .vs-qg-lg') : null
    if (!t) return
    var cls = String(t.className || '')
    var col = /vs-qg-lg-r\b/.test(cls) ? 'red' : (/vs-qg-lg-g\b/.test(cls) ? 'green' : (/vs-qg-lg-y\b/.test(cls) ? 'yellow' : (/vs-qg-lg-b\b/.test(cls) ? 'blue' : '')))
    if (!col) return
    try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
    runColourAction(cfg.colours[col], { colour: col, legend: true })
  }, true)
  setInterval(function () {
    try { applySkin(); applyGates(); applyColoursUi() } catch (e) { /* ignore */ }
    try { refreshSettingsRows() } catch (e) { /* ignore */ }
    for (var i = 0; i < tickFns.length; i++) { try { tickFns[i]() } catch (e) { /* ignore */ } }
  }, 420)

  var LABS = {
    version: VERSION,
    core: null,
    container: null,
    open: openLabs,
    openLabs: openLabs,
    getConfig: function () { return JSON.parse(JSON.stringify(cfg)) },
    setConfig: setConfig,
    setFeature: setFeature,
    reset: resetLabs,
    skins: function () { return JSON.parse(JSON.stringify(SKINS)) },
    setSkin: function (id) { if (!validSkin(id)) return false; setConfig({ skin: id }, { silent: true }); return true },
    colours: {
      list: function () { return JSON.parse(JSON.stringify(COLOURS)) },
      actions: function () { return JSON.parse(JSON.stringify(ACTIONS)) },
      get: function () { return JSON.parse(JSON.stringify(cfg.colours)) },
      set: function (col, act) { if (!colourById(col) || !validAction(act)) return false; cfg.colours[col] = act; saveCfg(); refreshSettingsRows(); return true },
      cycle: cycleColour,
      run: runColourAction,
      key: colourKey,
    },
    colourKey: colourKey,
    onTick: onTick,
    registerSection: function (name) { (LABS.sections || (LABS.sections = {}))[name] = true },
  }
  window.__labsCore = {
    VERSION: VERSION, cfg: function () { return cfg }, setConfig: setConfig, setFeature: setFeature,
    saveCfg: saveCfg, $: $, $$: $$, esc: esc, el: el, svg: svg, clamp: clamp, pad2: pad2, fmtDur: fmtDur,
    dayKey: dayKey, toast: toast, focusEl: focusEl, isTyping: isTyping, isBackKey: isBackKey,
    whenApp: whenApp, ensureStyle: ensureStyle, openModal: openModal, closeModal: closeModal,
    closeTopModal: closeTopModal, hasModal: hasModal, modals: modals, onTick: onTick,
    parentalLocked: parentalLocked, currentChannel: currentChannel, isPlayerNow: isPlayerNow,
    refreshSettingsRows: refreshSettingsRows, wrapGate: wrapGate, blockedToast: blockedToast,
    modalIds: function () { return modalOrder.slice() },
  }
  window.__luciferLabs = LABS
  // Re-run ensureStyle in case head was replaced.
  setTimeout(function () { try { ensureStyle(); refreshSettingsRows() } catch (e) { /* ignore */ } }, 900)
})();
/* LUCIFER_LABS_CORE_END */
