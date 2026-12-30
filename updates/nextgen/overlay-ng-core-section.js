/* ------------------------------------------------------------------ *
 *  AstraX Next-Gen Suite — shared core (Desktop / TV overlay)
 *  Provides: modal panel framework, settings rows, storage helpers,
 *  lightweight UI builders, tick loop and hub. Feature modules register
 *  themselves via window.__luciferNextGen.register(...).
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferNextGen) return
  var VERSION = '1.0', PREFIX = 'lucifer.ng.', STYLE_ID = 'vs-ng-style'
  var NG = window.__luciferNextGen = {
    version: VERSION, modules: {}, moduleOrder: [], panels: {}, ticks: [], rows: {}, hubDirty: false, translator: null,
  }
  var panelBg = null, curPanel = '', currentTab = {}
  var navFocus = null, navPrevFocus = null, navNextKey = '', navOkSwallow = false, navTypeOk = false

  /* ---------------- Remote / keyboard navigation (TV D-pad + Back) ---------------- */
  function navVisible(el) { try { return !!(el.offsetWidth || el.offsetHeight) && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' } catch (e) { return false } }
  function navEls() { if (!panelBg) return []; return Array.prototype.slice.call(panelBg.querySelectorAll('#vsNgCard [data-f]')).filter(navVisible) }
  function navKeyOf(el) {
    if (!el) return ''
    if (el.hasAttribute('data-ng-tab')) return 'tab:' + el.getAttribute('data-ng-tab')
    if (el.hasAttribute('data-ng-chip')) return 'chip:' + el.getAttribute('data-ng-chip')
    if (el.hasAttribute('data-ng-toggle')) return 'toggle:' + el.getAttribute('data-ng-toggle')
    if (el.hasAttribute('data-ng-item')) return 'item:' + el.getAttribute('data-ng-item')
    if (el.id) return 'id:' + el.id
    var cls = String(el.className || ''), txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 48)
    if (/vs-ng-btn/.test(cls)) return 'btn:' + txt
    if (/vs-ng-row/.test(cls)) return 'row:' + txt
    return ''
  }
  function navFind(key) { if (!key || !panelBg) return null; var els = navEls(); for (var i = 0; i < els.length; i++) { if (navKeyOf(els[i]) === key) return els[i] } return null }
  function navSet(el) {
    if (navFocus && navFocus !== el) { try { navFocus.classList.remove('focus') } catch (e) { } }
    navFocus = el || null
    if (!navFocus) return
    try { navFocus.classList.add('focus'); navFocus.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch (e) { }
  }
  function navInitial(card) {
    var els = navEls(); if (!els.length) { navSet(null); return }
    var body = card ? card.querySelector('#vsNgBody') : null
    if (body) { var b = els.filter(function (el) { return body.contains(el) }); if (b.length) { navSet(b[0]); return } }
    navSet(els[0])
  }
  function navMove(dir) {
    var els = navEls(); if (!els.length) return false
    if (!navFocus || els.indexOf(navFocus) < 0) { navSet(els[0]); return true }
    var from = navFocus.getBoundingClientRect(), fx = from.left + from.width / 2, fy = from.top + from.height / 2
    var best = null, bestScore = Infinity
    for (var i = 0; i < els.length; i++) {
      var el = els[i]; if (el === navFocus) continue
      var r = el.getBoundingClientRect(); if (!r.width && !r.height) continue
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = cx - fx, dy = cy - fy
      var primary = 0, perp = 0, ok = false
      if (dir === 'left') { primary = -dx; perp = Math.abs(dy); ok = dx < -2 }
      else if (dir === 'right') { primary = dx; perp = Math.abs(dy); ok = dx > 2 }
      else if (dir === 'up') { primary = -dy; perp = Math.abs(dx); ok = dy < -2 }
      else { primary = dy; perp = Math.abs(dx); ok = dy > 2 }
      if (!ok) continue
      var score = primary + perp * 2.4
      if (score < bestScore) { bestScore = score; best = el }
    }
    if (best) { navSet(best); return true }
    var idx = els.indexOf(navFocus), next = els[idx + ((dir === 'down' || dir === 'right') ? 1 : -1)]
    if (next) { navSet(next); return true }
    return false
  }
  function navFocusInfo() {
    if (!panelBg || !navFocus || !panelBg.contains(navFocus)) return null
    return { tag: navFocus.tagName, cls: String(navFocus.className || ''), item: navFocus.getAttribute('data-ng-item') || '', tab: navFocus.getAttribute('data-ng-tab') || '', chip: navFocus.getAttribute('data-ng-chip') || '', toggle: navFocus.getAttribute('data-ng-toggle') || '', txt: (navFocus.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) }
  }
  function navStop(ev) { try { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation() } catch (e) { } }
  function navIsBack(ev) { var c = Number(ev.keyCode || ev.which || 0), k = String(ev.key || ''); return k === 'Escape' || k === 'GoBack' || k === 'BrowserBack' || c === 27 || c === 461 || c === 10009 }
  function navIsOk(ev) { var c = Number(ev.keyCode || ev.which || 0), k = String(ev.key || ''); return c === 13 || c === 23 || c === 166 || k === 'Enter' || k === 'OK' || k === 'Accept' }
  function navIsDir(ev) {
    var c = Number(ev.keyCode || ev.which || 0), k = String(ev.key || '')
    if (c === 37 || k === 'ArrowLeft') return 'left'
    if (c === 38 || k === 'ArrowUp') return 'up'
    if (c === 39 || k === 'ArrowRight') return 'right'
    if (c === 40 || k === 'ArrowDown') return 'down'
    return ''
  }
  function navTyping(ev) {
    var t = ev && ev.target, a = document.activeElement
    if (t && /^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName || '') && panelBg && panelBg.contains(t)) return true
    if (a && a !== document.body && /^(INPUT|TEXTAREA|SELECT)$/i.test(a.tagName || '') && panelBg && panelBg.contains(a)) return true
    return false
  }
  function navKeydown(ev) {
    if (!panelBg) return
    if (navIsBack(ev)) { navStop(ev); NG.closePanel(); return }
    if (navTyping(ev)) { if (navIsOk(ev)) navTypeOk = true; return }
    var dir = navIsDir(ev)
    if (dir) { navStop(ev); navMove(dir); return }
    if (navIsOk(ev)) {
      navStop(ev); navOkSwallow = true
      if (ev.repeat) return
      var el = navFocus || navEls()[0]
      if (!el) return
      if (/^(INPUT|TEXTAREA|SELECT)$/i.test(el.tagName || '')) { try { el.focus() } catch (e) { } return }
      try { if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) } catch (e) { }
      return
    }
    // Keep modal isolated: swallow other remote keys (colour buttons, digits, shortcuts)
    var k = String(ev.key || '')
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^F\d+$/.test(k)) navStop(ev)
  }
  function navKeyup(ev) {
    if (navOkSwallow && navIsOk(ev)) { navOkSwallow = false; navStop(ev); return }
    if (navTypeOk && navIsOk(ev)) { navTypeOk = false; if (!panelBg) { navStop(ev); return } }
    if (!panelBg) return
    if (navIsBack(ev) || navIsDir(ev)) { try { ev.preventDefault(); ev.stopPropagation() } catch (e) { } }
  }
  function navInputOnly(ev) { return !!(ev && ev.target && /^(INPUT|TEXTAREA|SELECT)$/i.test(ev.target.tagName || '')) }

  function css() {
    if (document.getElementById(STYLE_ID)) return
    var st = document.createElement('style'); st.id = STYLE_ID
    st.textContent = [
      '#vsNgBg{position:fixed;inset:0;z-index:10060;background:rgba(3,5,10,.74);display:flex;align-items:center;justify-content:center;padding:20px;backdrop-filter:blur(5px)}',
      '#vsNgCard{width:min(1040px,95vw);max-height:92vh;display:flex;flex-direction:column;border-radius:24px;padding:24px 28px 20px;box-sizing:border-box;background:linear-gradient(155deg,rgba(56,232,255,.07),rgba(168,85,247,.06)),#121722;color:#f5f7fc;border:1px solid rgba(255,255,255,.13);box-shadow:0 30px 90px rgba(0,0,0,.6);font:500 13.5px/1.45 system-ui,"Segoe UI",Roboto,sans-serif}',
      '#vsNgCard .vs-ng-kicker{font-size:11px;font-weight:850;letter-spacing:.15em;color:#56d8ff;text-transform:uppercase}',
      '#vsNgCard h2.vs-ng-title{font-size:25px;font-weight:850;margin:5px 0 4px;color:#fff;line-height:1.15}',
      '#vsNgCard .vs-ng-lead{color:#9ea9bc;font-size:13px;margin:0 0 12px;line-height:1.45}',
      '#vsNgCard .vs-ng-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 12px}',
      '#vsNgCard .vs-ng-tab{padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.08);color:#d7deeb;font-weight:750;font-size:12.5px;cursor:pointer;border:1px solid transparent;user-select:none}',
      '#vsNgCard .vs-ng-tab.on{background:#38e8ff;color:#04141a}',
      '#vsNgCard .vs-ng-body{overflow:auto;min-height:0;flex:1;padding-right:4px;display:flex;flex-direction:column;gap:10px}',
      '#vsNgCard .vs-ng-row{display:flex;align-items:center;gap:12px;padding:11px 13px;border-radius:13px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);margin-bottom:6px}',
      '#vsNgCard .vs-ng-row.click{cursor:pointer}',
      '#vsNgCard .vs-ng-row .txt{flex:1;min-width:0}',
      '#vsNgCard .vs-ng-row .t{font-weight:800;font-size:13.5px;color:#fff;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '#vsNgCard .vs-ng-row .d{font-size:11.5px;color:#9ea9bc;margin-top:2px;line-height:1.4}',
      '#vsNgCard .vs-ng-row .r{font-size:12px;font-weight:750;color:#cbd5e5;flex:none;max-width:42%;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#vsNgCard .vs-ng-switch{width:42px;height:24px;border-radius:999px;background:rgba(148,163,184,.35);position:relative;flex:none;transition:background .15s}',
      '#vsNgCard .vs-ng-switch:after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}',
      '#vsNgCard .vs-ng-switch.on{background:#38e8ff}',
      '#vsNgCard .vs-ng-switch.on:after{left:21px;background:#04141a}',
      '#vsNgCard .vs-ng-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:9px}',
      '#vsNgCard .vs-ng-stat{padding:11px 13px;border-radius:13px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);min-width:0}',
      '#vsNgCard .vs-ng-stat b{display:block;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#9ea9bc;margin-bottom:3px}',
      '#vsNgCard .vs-ng-stat span{font-size:19px;font-weight:850;color:#fff;word-break:break-word}',
      '#vsNgCard .vs-ng-chiprow{display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 6px}',
      '#vsNgCard .vs-ng-chip{padding:8px 13px;border-radius:999px;background:rgba(255,255,255,.08);color:#dbe3f0;font-weight:750;font-size:12.5px;cursor:pointer;border:1px solid rgba(255,255,255,.1);user-select:none}',
      '#vsNgCard .vs-ng-chip.on{background:#38e8ff;color:#04141a;border-color:transparent}',
      '#vsNgCard .vs-ng-btn{padding:9px 15px;border-radius:11px;background:rgba(255,255,255,.09);color:#f5f7fc;font-weight:750;font-size:12.5px;cursor:pointer;border:1px solid rgba(255,255,255,.14);user-select:none;display:inline-flex;align-items:center;gap:6px}',
      '#vsNgCard .vs-ng-btn.pri{background:#38e8ff;color:#04141a;border-color:transparent}',
      '#vsNgCard .vs-ng-btn.danger{background:rgba(255,90,110,.18);color:#ffb3bd;border-color:rgba(255,90,110,.4)}',
      '#vsNgCard .vs-ng-btn.sm{padding:6px 10px;font-size:11.5px;border-radius:9px}',
      '#vsNgCard .vs-ng-btn[aria-disabled="true"]{opacity:.45;pointer-events:none}',
      '#vsNgCard .vs-ng-row.click{cursor:pointer}',
      '#vsNgCard [data-f]{outline:none}',
      '#vsNgCard [data-f].focus,#vsNgCard .vs-ng-row.click.focus{outline:3px solid #38e8ff;outline-offset:2px;box-shadow:0 0 0 4px rgba(56,232,255,.24)}',
      'html[data-vs-theme="light"] #vsNgCard [data-f].focus{outline-color:#1f6fe5;box-shadow:0 0 0 4px rgba(31,111,229,.22)}',
      '#vsNgCard .vs-ng-actions{display:flex;gap:9px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)}',
      '#vsNgCard .vs-ng-input{width:100%;box-sizing:border-box;padding:10px 13px;border-radius:11px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.28);color:#fff;font:600 13px system-ui,sans-serif;outline:none}',
      '#vsNgCard .vs-ng-input:focus{border-color:#38e8ff}',
      '#vsNgCard .vs-ng-note{font-size:11.5px;color:#9ea9bc;line-height:1.45}',
      '#vsNgCard .vs-ng-pre{margin:4px 0;padding:11px 13px;border-radius:12px;background:rgba(0,0,0,.3);color:#d7deeb;font:11.5px/1.45 Consolas,"Roboto Mono",monospace;max-height:160px;overflow:auto;white-space:pre-wrap;word-break:break-word}',
      '#vsNgCard .vs-ng-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}',
      '#vsNgCard .vs-ng-badge.good{background:rgba(60,242,138,.16);color:#7df5b1}',
      '#vsNgCard .vs-ng-badge.warn{background:rgba(255,200,60,.16);color:#ffd775}',
      '#vsNgCard .vs-ng-badge.bad{background:rgba(255,90,110,.18);color:#ffa1ad}',
      '#vsNgCard .vs-ng-badge.info{background:rgba(86,200,255,.16);color:#8ad7ff}',
      '#vsNgCard .vs-ng-bar{height:7px;border-radius:99px;background:rgba(148,163,184,.24);overflow:hidden;flex:1;min-width:40px}',
      '#vsNgCard .vs-ng-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#38e8ff,#a855f7)}',
      '#vsNgCard .vs-ng-qr{background:#fff;border-radius:16px;padding:10px;display:inline-flex;align-items:center;justify-content:center;flex:none}',
      '#vsNgCard .vs-ng-split{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}',
      '#vsNgCard .vs-ng-split>.grow{flex:1;min-width:260px}',
      '#vsNgCard .vs-ng-kv{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.07);font-size:12.5px}',
      '#vsNgCard .vs-ng-kv b{color:#9ea9bc;font-weight:650}',
      '#vsNgCard .vs-ng-hero{padding:14px 16px;border-radius:16px;background:linear-gradient(135deg,rgba(56,232,255,.12),rgba(168,85,247,.08));border:1px solid rgba(255,255,255,.1)}',
      '#vsNgToast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:10095;padding:10px 16px;border-radius:999px;background:rgba(10,14,24,.96);color:#fff;font:700 13px system-ui,sans-serif;border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 30px rgba(0,0,0,.45)}',
      /* Light theme */
      'html[data-vs-theme="light"] #vsNgCard{background:#fff;color:#0f172a;border-color:rgba(15,23,42,.14);box-shadow:0 30px 90px rgba(15,23,42,.3)}',
      'html[data-vs-theme="light"] #vsNgCard h2.vs-ng-title{color:#0f172a}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-lead,html[data-vs-theme="light"] #vsNgCard .vs-ng-row .d,html[data-vs-theme="light"] #vsNgCard .vs-ng-note{color:#4b5b70}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-row,html[data-vs-theme="light"] #vsNgCard .vs-ng-stat{background:#f2f5fb;border-color:rgba(15,23,42,.09)}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-row .t,html[data-vs-theme="light"] #vsNgCard .vs-ng-stat span{color:#0f172a}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-chip,html[data-vs-theme="light"] #vsNgCard .vs-ng-btn,html[data-vs-theme="light"] #vsNgCard .vs-ng-tab{background:#e8eef8;color:#0f172a;border-color:rgba(15,23,42,.1)}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-chip.on,html[data-vs-theme="light"] #vsNgCard .vs-ng-btn.pri,html[data-vs-theme="light"] #vsNgCard .vs-ng-tab.on,html[data-vs-theme="light"] #vsNgCard .vs-ng-btn.pri{background:#1f6fe5;color:#fff}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-kicker{color:#0c4da8}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-input{background:#fff;color:#0f172a;border-color:rgba(15,23,42,.18)}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-pre{background:#f1f5fb;color:#1e293b}',
      'html[data-vs-theme="light"] #vsNgCard .vs-ng-kv b{color:#4b5b70}',
      /* High contrast */
      'html.vs-a11y-contrast #vsNgCard{border-color:rgba(255,255,255,.6)}',
    ].join('\n')
    document.head.appendChild(st)
  }

  var esc = NG.esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }
  NG.load = function (ns, fb) {
    try { var v = JSON.parse(localStorage.getItem(PREFIX + ns) || 'null'); return v && typeof v === 'object' ? v : (fb === undefined ? {} : JSON.parse(JSON.stringify(fb))) } catch (e) { return fb === undefined ? {} : JSON.parse(JSON.stringify(fb)) }
  }
  NG.save = function (ns, v) { try { localStorage.setItem(PREFIX + ns, JSON.stringify(v)) } catch (e) { } return v }
  NG.el = function (tag, cls, text) { var d = document.createElement(tag); if (cls) d.className = cls; if (text != null) d.textContent = String(text); return d }
  NG.toast = function (msg) {
    try { var old = document.getElementById('vsNgToast'); if (old) old.remove(); var t = NG.el('div', '', msg); t.id = 'vsNgToast'; document.body.appendChild(t); setTimeout(function () { try { t.remove() } catch (e) { } }, 2400) } catch (e) { }
  }
  NG.button = function (label, cls, fn) {
    var b = NG.el('div', 'vs-ng-btn ' + (cls || ''), label); b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); b.setAttribute('data-f', '')
    b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); if (typeof fn === 'function') fn(ev) })
    return b
  }
  NG.chips = function (items, active, onPick) {
    var row = NG.el('div', 'vs-ng-chiprow')
    items.forEach(function (it) {
      var val = it && typeof it === 'object' ? it.id : it, label = it && typeof it === 'object' ? (it.label || it.id) : it
      var c = NG.el('div', 'vs-ng-chip' + (String(val) === String(active) ? ' on' : ''), label); c.setAttribute('role', 'button'); c.setAttribute('tabindex', '0'); c.setAttribute('data-f', ''); c.setAttribute('data-ng-chip', String(val))
      c.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); if (typeof onPick === 'function') onPick(val) })
      row.appendChild(c)
    })
    return row
  }
  NG.statGrid = function (cells) {
    var g = NG.el('div', 'vs-ng-grid')
    cells.forEach(function (c) {
      var d = NG.el('div', 'vs-ng-stat'); d.appendChild(NG.el('b', '', c[0])); d.appendChild(NG.el('span', '', c[1])); g.appendChild(d)
    })
    return g
  }
  NG.row = function (opts) {
    var r = NG.el('div', 'vs-ng-row' + (opts.onClick ? ' click' : ''))
    if (opts.onClick) { r.setAttribute('data-f', ''); r.setAttribute('tabindex', '0'); r.setAttribute('role', 'button') }
    if (opts.id) r.setAttribute('data-ng-item', opts.id)
    var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', opts.title || ''); txt.appendChild(t)
    if (opts.desc) txt.appendChild(NG.el('div', 'd', opts.desc))
    r.appendChild(txt)
    if (opts.right) r.appendChild(NG.el('div', 'r', opts.right))
    if (opts.badge) { var b = NG.el('span', 'vs-ng-badge ' + (opts.badgeKind || 'info'), opts.badge); t.appendChild(b) }
    if (opts.toggle != null) r.appendChild(NG.toggleEl(!!opts.toggle, opts.toggleLabel || 'Toggle', opts.onToggle))
    if (opts.onClick) r.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); opts.onClick(ev) })
    return r
  }
  NG.toggleEl = function (on, label, fn) {
    var sw = NG.el('div', 'vs-ng-switch' + (on ? ' on' : '')); sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', on ? 'true' : 'false'); sw.setAttribute('aria-label', label || 'Toggle'); sw.setAttribute('tabindex', '0'); sw.setAttribute('data-f', ''); if (label) sw.setAttribute('data-ng-toggle', label)
    sw.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); if (typeof fn === 'function') fn(!on) })
    return sw
  }
  NG.toggleRow = function (id, title, desc, on, fn) {
    return NG.row({ id: id, title: title, desc: desc, toggle: on, toggleLabel: title, onToggle: fn })
  }
  NG.t = function (key, fallback) { try { return NG.translator ? (NG.translator(key) || fallback || key) : (fallback || key) } catch (e) { return fallback || key } }
  NG.register = function (id, meta) {
    NG.modules[id] = meta || {}
    if (NG.moduleOrder.indexOf(id) < 0) NG.moduleOrder.push(id)
    NG.hubDirty = true
  }
  NG.onTick = function (fn) { if (typeof fn === 'function') NG.ticks.push(fn) }

  NG.definePanel = function (id, desc) { NG.panels[id] = desc; return true }
  NG.panelOpen = function () { return curPanel || null }
  NG.closePanel = function (silent) {
    if (panelBg && panelBg.parentNode) panelBg.parentNode.removeChild(panelBg)
    panelBg = null; curPanel = ''; navFocus = null; navNextKey = ''
    if (!silent) {
      var prev = navPrevFocus; navPrevFocus = null
      if (prev && prev.isConnected) {
        try { if (window.__v && typeof window.__v.focus === 'function') window.__v.focus(prev); else if (prev.classList) prev.classList.add('focus') } catch (e) { }
      }
      try { document.dispatchEvent(new CustomEvent('lucifer-ng-panel', { detail: { id: '' } })) } catch (e) { }
    }
  }
  NG.openPanel = function (id) {
    var desc = NG.panels[id]; if (!desc) return false
    css()
    if (!panelBg) {
      navPrevFocus = document.querySelector('[data-f].focus') || (window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null)
      if (navPrevFocus && navPrevFocus.classList) { try { navPrevFocus.classList.remove('focus') } catch (e) { } }
    } else { NG.closePanel(true) }
    curPanel = id; navFocus = null; navNextKey = ''
    var bg = NG.el('div', ''); bg.id = 'vsNgBg'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-modal', 'true'); bg.setAttribute('data-ng-panel', id)
    bg.addEventListener('click', function (ev) { if (ev.target === bg) NG.closePanel() })
    bg.addEventListener('keydown', function (ev) { if (navInputOnly(ev)) { try { ev.stopPropagation() } catch (e) { } } })
    bg.addEventListener('keyup', function (ev) { if (navInputOnly(ev)) { try { ev.stopPropagation() } catch (e) { } } })
    document.body.appendChild(bg); panelBg = bg
    try { document.dispatchEvent(new CustomEvent('lucifer-ng-panel', { detail: { id: id } })) } catch (e) { }
    NG.refreshPanel(); return true
  }
  NG.setTab = function (tab) { if (curPanel) { currentTab[curPanel] = tab; navNextKey = 'tab:' + tab; NG.refreshPanel() } }
  NG.refreshPanel = function () {
    if (!panelBg || !curPanel) return false
    var desc = NG.panels[curPanel]; if (!desc) return false
    var keepKey = navNextKey || (navFocus && panelBg.contains(navFocus) ? navKeyOf(navFocus) : '')
    var hadFocus = !!(navFocus && panelBg.contains(navFocus)) || !!navNextKey
    if (navNextKey) navNextKey = ''
    while (panelBg.firstChild) panelBg.removeChild(panelBg.firstChild)
    var card = NG.el('div', ''); card.id = 'vsNgCard'; if (desc.width) card.style.width = 'min(' + desc.width + ',95vw)'
    card.appendChild(NG.el('div', 'vs-ng-kicker', desc.kicker || 'LUCIFER ASTRAX · NEXT-GEN'))
    card.appendChild(NG.el('h2', 'vs-ng-title', typeof desc.title === 'function' ? desc.title() : (desc.title || '')))
    var leadTxt = typeof desc.lead === 'function' ? desc.lead() : (desc.lead || ''); if (leadTxt) card.appendChild(NG.el('div', 'vs-ng-lead', leadTxt))
    if (typeof desc.tabs === 'function') {
      var tabs = desc.tabs() || []
      if (tabs.length) {
        var tabRow = NG.el('div', 'vs-ng-tabs'); var active = currentTab[curPanel] || (tabs[0] && tabs[0][0])
        tabs.forEach(function (t) {
          var tb = NG.el('div', 'vs-ng-tab' + (t[0] === active ? ' on' : ''), t[1]); tb.setAttribute('role', 'tab'); tb.setAttribute('data-f', ''); tb.setAttribute('data-ng-tab', t[0])
          tb.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); NG.setTab(t[0]) }); tabRow.appendChild(tb)
        })
        card.appendChild(tabRow)
      }
    }
    var body = NG.el('div', 'vs-ng-body'); body.id = 'vsNgBody'
    if (desc.tabs && currentTab[curPanel] === undefined) { var tl = desc.tabs(); if (tl && tl.length) currentTab[curPanel] = tl[0][0] }
    card.appendChild(body)
    // Attach the card (header + tabs) before body() runs: modules read the active
    // tab from `#vsNgBg .vs-ng-tab.on`, which needs the rebuilt tabs in the DOM.
    panelBg.appendChild(card)
    try { desc.body(body) } catch (e) { body.appendChild(NG.el('div', 'vs-ng-note', 'Panel error: ' + (e && e.message || e))) }
    var actions = NG.el('div', 'vs-ng-actions')
    var acts = (typeof desc.actions === 'function' ? desc.actions() : (desc.actions || [])) || []
    if (!acts.some(function (a) { return /^close$/i.test(String(a && a.label || '').trim()) })) acts = acts.concat([{ label: 'Close', fn: NG.closePanel }])
    acts.forEach(function (a) { actions.appendChild(NG.button(a.label, a.cls || '', a.fn)) })
    card.appendChild(actions)
    // Make native form controls (inputs / textareas / selects / buttons) remote-focusable too.
    Array.prototype.forEach.call(card.querySelectorAll('button,a[href],input,select,textarea'), function (el) {
      if (el.disabled || el.getAttribute('type') === 'hidden') return
      if (!el.hasAttribute('data-f')) el.setAttribute('data-f', '')
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0')
    })
    if (hadFocus) { var kept = keepKey ? navFind(keepKey) : null; if (kept) navSet(kept); else navInitial(card) }
    else navInitial(card)
    return true
  }

  /* ---------------- Settings rows ---------------- */
  NG.addSettingsRow = function (row) { if (!row || !row.id) return; NG.rows[row.id] = row; NG.hubDirty = true }
  function cloneRow(anchor, row) {
    var r = anchor.cloneNode(true)
    'data-luc-ch-row data-vs-safediag-row data-vs-appearance-row data-vs-tvpro-row data-vs-family-row data-vs-language-row data-vs-playback-row data-vs-health-row data-vs-epg-row data-vs-remote-row data-vs-row data-lucifer-sources data-vistas-sources data-vistaar-sources data-qw-row'.split(' ').forEach(function (a) { r.removeAttribute(a) })
    r.setAttribute('data-ng-row', row.id); r.setAttribute('data-f', ''); r.classList.remove('focus')
    var lb = r.querySelector('.lb'), ds = r.querySelector('.ds'), vv = r.querySelector('.v')
    if (lb) lb.textContent = row.label; if (ds) ds.textContent = row.desc || ''; if (vv) { vv.textContent = row.value || 'Open'; vv.style.display = '' }
    r.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); if (typeof row.open === 'function') row.open(); else NG.openPanel(row.panel || row.id) })
    return r
  }
  function ensureRows() {
    try {
      var main = document.querySelector('.set-main'), h1 = main && main.querySelector('h1')
      if (!main || !h1) return
      var title = (h1.textContent || '').trim()
      if (title !== 'Library' && title !== 'Settings') return
      var anchor = main.querySelector('.srow'); if (!anchor) return
      Object.keys(NG.rows).forEach(function (id) {
        if (main.querySelector('[data-ng-row="' + id + '"]')) return
        var row = cloneRow(anchor, NG.rows[id])
        var rows = main.querySelectorAll('.srow')
        var lastNg = null; rows.forEach(function (x) { if (x.getAttribute('data-ng-row')) lastNg = x })
        if (lastNg && lastNg.parentNode === anchor.parentNode) lastNg.parentNode.insertBefore(row, lastNg.nextSibling)
        else if (anchor.parentNode) anchor.parentNode.insertBefore(row, anchor.nextSibling)
      })
      // Hub row first if not present
      if (!NG.rows.hub) {
        // ensure hub row exists after other rows registration; created lazily below
      }
    } catch (e) { }
  }
  NG._ensureRows = ensureRows
  NG.ensureHubRow = function () {
    if (NG.rows.hub) return
    NG.addSettingsRow({ id: 'hub', label: 'Next-Gen Suite', desc: 'Smart EPG, Watch Party 3.0, Search 4.0, Profiles, Backup & Sync, DVR, Security aur zyada', value: '', open: function () { NG.openPanel('hub') } })
  }
  NG.refreshHubRow = function () {
    var r = NG.rows.hub; if (!r) return
    var mods = NG.moduleOrder.map(function (id) { return NG.modules[id] }).filter(function (m) { return m && m.title && m.id !== 'core' })
    r.value = mods.length + ' tools'
  }
  NG.definePanel('hub', {
    kicker: 'LUCIFER ASTRAX · NEXT-GEN SUITE', title: 'Next-Gen Tools', width: '1060px',
    lead: function () { return 'Saare naye modules ek jagah — ' + NG.moduleOrder.length + ' modules registered. Har card apna panel kholta hai; sab kuch local/device par.' },
    tabs: function () { return [['all', 'All tools']] },
    body: function (host) {
      var mods = NG.moduleOrder.map(function (id) { return NG.modules[id] }).filter(function (m) { return m && m.title })
      mods.sort(function (a, b) { return (a.order || 50) - (b.order || 50) })
      mods.forEach(function (m) {
        var r = NG.row({ id: 'hub-' + m.id, title: m.title, desc: m.desc || '', right: m.badge || '', badge: m.tag || '', badgeKind: m.badgeKind || 'info', onClick: function () { if (m.panel) NG.openPanel(m.panel); else if (typeof m.open === 'function') m.open() } })
        host.appendChild(r)
      })
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })

  function boot() {
    css(); NG.ensureHubRow()
    setInterval(function () { try { ensureRows(); NG.refreshHubRow() } catch (e) { } try { NG.translator && document.documentElement.setAttribute('data-ng-lang', localStorage.getItem('lucifer.ng.langplus') || 'en') } catch (e) { } }, 850)
    setInterval(function () { for (var i = 0; i < NG.ticks.length; i++) { try { NG.ticks[i]() } catch (e) { } } }, 700)
    try { document.addEventListener('keydown', navKeydown, true); document.addEventListener('keyup', navKeyup, true) } catch (e) { }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  NG._test = { ensureRows: ensureRows, css: css, cloneRow: cloneRow, focusInfo: navFocusInfo, navMove: navMove }
})();
