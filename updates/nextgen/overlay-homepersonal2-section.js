/* ------------------------------------------------------------------ *
 *  Next-Gen #5 — Home Personalization 2.0
 *  Per-profile Home layout: reorder or hide any row (Discovery, Moods,
 *  On Now, category rows), pin a Pinned Channels shelf, compact density.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferHomePersonal2) return
  var NS = 'homepersonal2'
  var store = NG.load(NS, { profiles: {} })
  if (!store.profiles || typeof store.profiles !== 'object') store.profiles = {}
  var stats = { reorders: 0, hides: 0, pins: 0, applies: 0 }
  function save() { NG.save(NS, store) }
  function profileId() { try { var a = window.__luciferFamily && window.__luciferFamily.active ? window.__luciferFamily.active() : null; return a && a.id ? String(a.id) : 'default' } catch (e) { return 'default' } }
  function cfg() {
    var pid = profileId(); var c = store.profiles[pid]
    if (!c || typeof c !== 'object') c = store.profiles[pid] = { order: [], hidden: [], pins: [], density: 'comfortable' }
    if (!Array.isArray(c.order)) c.order = []; if (!Array.isArray(c.hidden)) c.hidden = []; if (!Array.isArray(c.pins)) c.pins = []
    return c
  }
  function host() { try { if (!window.__v || !window.__v.App || window.__v.App.name !== 'home') return null; var hc = document.querySelector('.screen .hcol'); if (!hc) return null; for (var i = 0; i < hc.children.length; i++) { var c = hc.children[i]; if (c.classList && !c.classList.contains('hero') && c.querySelector && (c.querySelector('.vs-home-disc') || c.querySelector('.sec') || c.querySelector('.vs-ng-pins'))) return c } } catch (e) { } return null }
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34) }
  function rowKey(el, index) {
    if (!el || !el.classList) return 'node-' + index
    if (el.classList.contains('vs-ng-pins')) return 'pins'
    if (el.classList.contains('vs-home-disc')) return 'discovery'
    if (el.classList.contains('vs-mood-wrap') || el.classList.contains('vs-moods')) return 'moods'
    var head = ''
    try { var h = el.querySelector('.sec-h,.sec-t,.sec-title,h2,h3,.st,.title'); if (h) head = h.textContent || '' } catch (e) { }
    if (!head) { try { head = (el.innerText || '').split('\n')[0] || '' } catch (e) { } }
    head = String(head).replace(/\s+/g, ' ').trim()
    var key = slug(head.split('·')[0] || head) || ('node-' + index)
    return key
  }
  function rowLabel(el, key) {
    if (key === 'discovery') return 'Home Discovery'
    if (key === 'moods') return 'Mood Rows'
    if (key === 'pins') return 'Pinned channels'
    var head = ''
    try { var h = el.querySelector('.sec-h,.sec-t,.sec-title,h2,h3,.st,.title'); if (h) head = h.textContent || '' } catch (e) { }
    if (!head) { try { head = (el.innerText || '').split('\n')[0] || '' } catch (e) { } }
    head = String(head).replace(/\s+/g, ' ').trim()
    if (!head) head = key
    return head.length > 46 ? head.slice(0, 45) + '…' : head
  }
  function listRows() {
    var h = host(); if (!h) return []
    var out = [], seen = {}
    for (var i = 0; i < h.children.length; i++) {
      var el = h.children[i]; if (!el || !el.classList) continue
      if (!el.classList.contains('sec') && !el.classList.contains('vs-home-disc') && !el.classList.contains('vs-mood-wrap') && !el.classList.contains('vs-ng-pins') && !el.classList.contains('vs-moods')) continue
      var key = rowKey(el, i); if (seen[key]) { key = key + '-' + i } seen[key] = 1
      out.push({ key: key, label: rowLabel(el, key), el: el, hidden: el.getAttribute('data-ng-hidden') === '1' || el.style.display === 'none', locked: key === 'pins' })
    }
    return out
  }
  function pinChannels() { try { var C = window.__v && window.__v.Catalog; if (!C) return []; var arr = []; ['freeChannels', 'playableChannels'].forEach(function (fn) { try { if (typeof C[fn] === 'function') arr = arr.concat(C[fn]() || []) } catch (e) { } }); var seen = {}; return arr.filter(function (c) { if (!c || !c.id || seen[String(c.id)]) return false; seen[String(c.id)] = 1; return true }) } catch (e) { return [] } }
  function channelById(id) { var arr = pinChannels(); for (var i = 0; i < arr.length; i++) if (String(arr[i].id) === String(id)) return arr[i]; return null }
  function ensurePins(h, c) {
    var shelf = h.querySelector('.vs-ng-pins')
    if (!shelf) { shelf = document.createElement('div'); shelf.className = 'vs-ng-pins sec'; shelf.setAttribute('data-ng-pins', '1'); }
    var sig = (c.pins || []).join(',') + '|' + (h.className || '')
    // rebuild content when outdated
    if (shelf.getAttribute('data-ng-sig') !== sig) {
      while (shelf.firstChild) shelf.removeChild(shelf.firstChild)
      var head = document.createElement('div'); head.className = 'vs-ng-pins-head'; head.textContent = '📌 Pinned channels'; shelf.appendChild(head)
      var row = document.createElement('div'); row.className = 'vs-ng-pins-row'
      var count = 0
      ;(c.pins || []).forEach(function (id) {
        var ch = channelById(id); if (!ch) return
        var b = document.createElement('div'); b.className = 'vs-ng-pin'; b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); b.setAttribute('data-ng-pin', String(ch.id))
        var av = document.createElement('span'); av.className = 'vs-ng-pin-av'; av.textContent = String(ch.name || 'TV').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase() }).join('') || 'TV'
        var nm = document.createElement('span'); nm.className = 'vs-ng-pin-nm'; nm.textContent = String(ch.name || 'Channel')
        b.appendChild(av); b.appendChild(nm)
        b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); playChannel(ch) })
        row.appendChild(b); count++
      })
      if (!count) { var empty = document.createElement('div'); empty.className = 'vs-ng-pins-empty'; empty.textContent = 'Abhi koi pinned channel nahi — Home Personalization panel me pin karein.'; row.appendChild(empty) }
      shelf.appendChild(row); shelf.setAttribute('data-ng-sig', sig)
    }
    return shelf
  }
  function playChannel(ch) { try { var all = pinChannels(); window.__v.App.go('player', { id: ch.id, chs: all, from: { name: 'home' } }); return true } catch (e) { return false } }
  function apply() {
    var h = host(); if (!h) return false
    var c = cfg(); var kids = [], i, el
    for (i = 0; i < h.children.length; i++) { el = h.children[i]; if (el && el.classList && (el.classList.contains('sec') || el.classList.contains('vs-home-disc') || el.classList.contains('vs-mood-wrap') || el.classList.contains('vs-moods') || el.classList.contains('vs-ng-pins'))) kids.push(el) }
    var shelf = ensurePins(h, c)
    if (shelf.parentNode !== h) { var sec0 = h.querySelector('.sec'); if (sec0) h.insertBefore(shelf, sec0); else h.appendChild(shelf) }
    h.classList.toggle('vs-ng-compact', c.density === 'compact')
    // assign keys and apply hidden/order
    var entries = [], used = {}
    kids.forEach(function (k, idx) {
      var key = rowKey(k, idx); if (used[key]) key = key + '-' + idx; used[key] = 1
      if (k.getAttribute('data-ng-rowkey') !== key) k.setAttribute('data-ng-rowkey', key)
      var hide = c.hidden.indexOf(key) >= 0 && key !== 'pins'
      var wantDisp = hide ? 'none' : ''
      if (k.style.display !== wantDisp) k.style.display = wantDisp
      var wantH = hide ? '1' : '0'
      if (k.getAttribute('data-ng-hidden') !== wantH) k.setAttribute('data-ng-hidden', wantH)
      var ord = c.order.indexOf(key); if (ord < 0) ord = 1000 + idx
      entries.push({ key: key, el: k, ord: ord, idx: idx })
    })
    entries.sort(function (a, b) { return a.ord - b.ord || a.idx - b.idx })
    var changed = false, cur = []
    for (i = 0; i < h.children.length; i++) cur.push(h.children[i])
    var desired = entries.map(function (e) { return e.el })
    // preserve any non-managed children by putting them at the end in original order
    for (i = 0; i < cur.length; i++) if (desired.indexOf(cur[i]) < 0) desired.push(cur[i])
    for (i = 0; i < desired.length; i++) if (h.children[i] !== desired[i]) { changed = true; break }
    if (changed) { desired.forEach(function (n) { h.appendChild(n) }); stats.reorders++ }
    stats.applies++
    return true
  }
  function saveAndApply() { save(); apply(); return cfg() }

  /* ---------------- Panel ---------------- */
  NG.definePanel('homepersonal2', {
    kicker: 'LUCIFER ASTRAX · HOME PERSONALIZATION 2.0', width: '980px',
    title: 'Home Personalization 2.0',
    lead: function () { return 'Active profile: ' + profileId() + ' · Home rows ko hide / reorder karein, pinned channels shelf lagayein. Sab per-profile save hota hai.' },
    tabs: function () { return [['rows', '🏠 Home rows'], ['pins', '📌 Pins & density']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg .vs-ng-tab.on'); var tab = act ? act.getAttribute('data-ng-tab') : 'rows'
      if (tab === 'pins') renderPins(host); else renderRows(host)
    },
    actions: [{ label: 'Apply', cls: 'pri', fn: function () { apply(); NG.toast('Home layout applied') } }, { label: 'Close', fn: NG.closePanel }],
  })
  function renderRows(host) {
    var rows = listRows()
    if (!rows.length) { host.appendChild(NG.el('div', 'vs-ng-note', 'Home rows load nahi hue — Home screen kholein (ya catalog load hone dein), phir dobara open karein.')); return }
    var c = cfg()
    if (c.density === 'compact') host.appendChild(NG.el('div', 'vs-ng-note', 'Compact density on hai — panel me “Pins & density” se badlein.'))
    rows.forEach(function (r) {
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-hrow', r.key)
      var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', r.label); txt.appendChild(t)
      var d = NG.el('div', 'd', 'key: ' + r.key + (c.hidden.indexOf(r.key) >= 0 && r.key !== 'pins' ? ' · hidden' : ' · visible')); txt.appendChild(d)
      row.appendChild(txt)
      if (!r.locked) {
        var up = NG.button('↑', 'sm', function () { move(r.key, -1); NG.refreshPanel() }); up.setAttribute('aria-label', 'Move ' + r.label + ' up')
        var dn = NG.button('↓', 'sm', function () { move(r.key, 1); NG.refreshPanel() }); dn.setAttribute('aria-label', 'Move ' + r.label + ' down')
        row.appendChild(up); row.appendChild(dn)
        var sw = NG.toggleEl(!(c.hidden.indexOf(r.key) >= 0), 'Show ' + r.label, function (on) { setHidden(r.key, !on); NG.refreshPanel() })
        row.appendChild(sw)
      } else row.appendChild(NG.el('span', 'vs-ng-badge info', 'auto'))
      host.appendChild(row)
    })
    host.appendChild(NG.el('div', 'vs-ng-note', 'Order list me upar wala row Home par pehle aata hai. “Apply” dabane par Home turant update hota hai; wapas Home jaane par bhi apply hota rahega.'))
  }
  function renderPins(host) {
    var c = cfg(), arr = []
    try { var f = window.__v && window.__v.Catalog && window.__v.Catalog.favourites ? window.__v.Catalog.favourites() : []; if (Array.isArray(f)) arr = f.filter(function (x) { return x && x.id }) } catch (e) { }
    if (!arr.length) arr = pinChannels().slice(0, 16)
    host.appendChild(NG.row({ title: 'Compact density', desc: 'Home category rows me cards thode chhote aur gap kam — ek screen par zyada rows.', toggle: c.density === 'compact', toggleLabel: 'Compact density', onToggle: function (on) { c.density = on ? 'compact' : 'comfortable'; saveAndApply(); NG.refreshPanel() } }))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Pinned channels shelf (' + (c.pins || []).length + ' pinned). Favourites / top channels par tap karke pin ya unpin karein:'))
    var list = NG.el('div', '')
    arr.slice(0, 22).forEach(function (ch) {
      var pinned = c.pins.indexOf(String(ch.id)) >= 0
      list.appendChild(NG.row({ id: 'pin-' + ch.id, title: String(ch.name || 'Channel'), desc: 'Channel id: ' + String(ch.id), right: pinned ? 'Pinned' : '', toggle: pinned, toggleLabel: 'Pin ' + (ch.name || 'channel'), onToggle: function (on) { togglePin(ch.id, on); NG.refreshPanel() } }))
    })
    host.appendChild(list)
    var bar = NG.el('div', 'vs-ng-chiprow'); bar.appendChild(NG.button('Clear all pins', 'sm danger', function () { c.pins = []; saveAndApply(); NG.refreshPanel() })); host.appendChild(bar)
  }
  function move(key, dir) {
    var c = cfg(), rows = listRows(), keys = rows.map(function (r) { return r.key })
    // normalize order to current DOM order first
    var order = keys.slice(); rows.forEach(function (r) { r.el.style.display = '' })
    var idx = order.indexOf(key); if (idx < 0) return false
    var swap = idx + dir; if (swap < 0 || swap >= order.length) return false
    var tmp = order[idx]; order[idx] = order[swap]; order[swap] = tmp
    c.order = order; save(); apply(); return true
  }
  function setHidden(key, hidden) {
    var c = cfg(); var i = c.hidden.indexOf(key)
    if (hidden && i < 0) { c.hidden.push(key); stats.hides++ } else if (!hidden && i >= 0) c.hidden.splice(i, 1)
    save(); apply(); return true
  }
  function togglePin(id, on) {
    var c = cfg(); id = String(id); var i = c.pins.indexOf(id)
    if (on === undefined) on = i < 0
    if (on && i < 0) { c.pins.push(id); stats.pins++ } else if (!on && i >= 0) c.pins.splice(i, 1)
    save(); apply(); return c.pins.slice()
  }
  function reset() { var c = cfg(); c.order = []; c.hidden = []; c.pins = []; c.density = 'comfortable'; save(); apply(); return true }

  (function style() {
    if (document.getElementById('vs-ng-home-style')) return
    var st = document.createElement('style'); st.id = 'vs-ng-home-style'
    st.textContent = [
      '.vs-ng-pins{display:flex;flex-direction:column;gap:10px;margin:0 0 18px;width:100%;box-sizing:border-box}',
      '.vs-ng-pins-head{font:800 13px/1.2 system-ui,"Segoe UI",Roboto,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#9aa3b2);padding:0 2px}',
      '.vs-ng-pins-row{display:flex;gap:10px;flex-wrap:wrap}',
      '.vs-ng-pin{display:flex;align-items:center;gap:9px;padding:8px 14px 8px 8px;border-radius:14px;background:var(--surface2,rgba(255,255,255,.06));border:1px solid var(--hair,rgba(255,255,255,.1));cursor:pointer;max-width:260px}',
      '.vs-ng-pin:hover,.vs-ng-pin:focus{border-color:var(--accent,#38e8ff);outline:none}',
      '.vs-ng-pin-av{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,#38e8ff,#a855f7);color:#04141a;display:flex;align-items:center;justify-content:center;font:800 12px system-ui,sans-serif;flex:none}',
      '.vs-ng-pin-nm{font:750 13px/1.25 system-ui,sans-serif;color:var(--text,#fff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-ng-pins-empty{font:500 12.5px system-ui,sans-serif;color:var(--muted,#9aa3b2)}',
      '.vs-ng-compact .sec .rowcard,.vs-ng-compact .sec .card{transform:scale(.96);transform-origin:left top}',
      'html[data-vs-theme="light"] .vs-ng-pin{background:#fff;border-color:rgba(15,23,42,.12)}',
      'html[data-vs-theme="light"] .vs-ng-pin-nm{color:#0f172a}',
    ].join('\n'); document.head.appendChild(st)
  })()

  NG.onTick(function () {
    try {
      if (!window.__v || !__v.App || __v.App.name !== 'home') return
      // Do not mutate / reorder Home behind open modals (Source Health, Guide, Next-Gen panels, Source Manager)
      if (document.querySelector('.dlg-bg, .vs-health-bg, #vsNgBg, .vs-qg, .vs-mv-backdrop')) return
      apply()
    } catch (e) { }
  })
  NG.addSettingsRow({ id: 'homepersonal2', label: 'Home Personalization 2.0', desc: 'Hide / reorder Home rows, pinned channels shelf, compact density (per profile)', value: 'Open', open: function () { NG.openPanel('homepersonal2') } })
  NG.register('homepersonal2', { id: 'homepersonal2', title: 'Home Personalization 2.0', tag: 'HOME', desc: 'Per-profile Home rows reorder / hide, pinned channels shelf aur compact density.', panel: 'homepersonal2', order: 30 })
  NG.refreshHubRow()
  window.__luciferHomePersonal2 = {
    open: function () { return NG.openPanel('homepersonal2') }, rows: listRows, apply: apply, move: move, setHidden: setHidden, togglePin: togglePin, reset: reset, profileId: profileId, config: function () { return JSON.parse(JSON.stringify(cfg())) },
    state: function () { return { profile: profileId(), rows: listRows().map(function (r) { return { key: r.key, label: r.label, hidden: r.hidden } }), pins: (cfg().pins || []).length, shelf: !!document.querySelector('.vs-ng-pins'), stats: Object.assign({}, stats) } },
    _test: { rowKey: rowKey, host: host },
  }
})();
