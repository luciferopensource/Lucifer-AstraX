/* ------------------------------------------------------------------ *
 *  Home — Poster-First + Discovery (shared TV / Desktop overlay)
 *  - Big hero banner with gradient + LIVE pulse strip ("Trending Live")
 *  - Continue Watching cards with progress bar + Resume mm:ss pill
 *  - "Aapke liye" row (Copilot picks) + swipeable category chips
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferHomeDiscInstalled) return
  window.__luciferHomeDiscInstalled = true
  var VERSION = '1.0'
  var CATS = ['All', 'News', 'Movies', 'Sports', 'Music', 'Kids', 'Entertainment', 'Devotional']
  var state = { cat: 'All', lastRender: 0 }

  function css() {
    if (document.getElementById('vs-home-disc-style')) return
    var st = document.createElement('style'); st.id = 'vs-home-disc-style'
    st.textContent = [
      '.vs-home-disc{display:flex;flex-direction:column;gap:18px;margin:0 0 26px;padding:0 96px;width:100%;box-sizing:border-box;position:relative;z-index:2}',
      '.vs-disc-hero{position:relative;border-radius:26px;padding:28px 32px 22px;overflow:hidden;background:linear-gradient(120deg,rgba(56,232,255,.16),rgba(160,80,255,.16) 45%,rgba(255,77,109,.14) 100%),var(--surface2,#141824);border:1px solid var(--hair,rgba(255,255,255,.08));box-shadow:0 18px 44px rgba(0,0,0,.28)}',
      '.vs-disc-hero:before{content:"";position:absolute;inset:-40% -10% auto auto;width:420px;height:300px;background:radial-gradient(closest-side,rgba(56,232,255,.35),transparent 70%);pointer-events:none}',
      '.vs-disc-kicker{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:850;letter-spacing:.12em;color:var(--accent2,#38e8ff);text-transform:uppercase}',
      '.vs-disc-live{display:inline-flex;align-items:center;gap:7px;padding:4px 12px;border-radius:999px;background:rgba(255,77,109,.22);color:#ff4d6d;font-size:14px;font-weight:850;letter-spacing:.08em}',
      '.vs-disc-live i{width:9px;height:9px;border-radius:50%;background:#ff4d6d;animation:vsDiscPulse 1.1s ease-in-out infinite}',
      '@keyframes vsDiscPulse{0%,100%{opacity:1;transform:scale(1);box-shadow:0 0 0 0 rgba(255,77,109,.5)}50%{opacity:.55;transform:scale(.82);box-shadow:0 0 0 6px rgba(255,77,109,0)}}',
      '.vs-disc-title{font-size:44px;font-weight:850;line-height:1.08;color:var(--text,#fff);margin:10px 0 5px}',
      '.vs-disc-sub{font-size:20px;color:var(--muted,#9aa3b2);margin-bottom:16px}',
      '.vs-disc-row{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x proximity;scroll-behavior:smooth;padding:2px 2px 8px;scrollbar-width:none}',
      '.vs-disc-row::-webkit-scrollbar{display:none}',
      '.vs-disc-row>*{scroll-snap-align:start;flex:none}',
      '.vs-disc-chan{display:flex;align-items:center;gap:11px;padding:12px 18px;border-radius:16px;background:rgba(255,255,255,.08);color:var(--text,#fff);font-size:19px;font-weight:700;cursor:pointer;white-space:nowrap;border:1px solid rgba(255,255,255,.06)}',
      '.vs-disc-chan:hover,.vs-disc-chan:active{background:rgba(255,255,255,.16);transform:scale(.98)}',
      '.vs-disc-chan img{width:38px;height:38px;border-radius:10px;object-fit:contain;background:rgba(0,0,0,.25)}',
      '.vs-disc-dot{width:9px;height:9px;border-radius:50%;background:#ff4d6d;box-shadow:0 0 8px #ff4d6d;flex:none}',
      '.vs-disc-chips{display:flex;gap:11px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-behavior:smooth;padding:2px 0 6px;scrollbar-width:none}',
      '.vs-disc-chips::-webkit-scrollbar{display:none}',
      '.vs-disc-chip{flex:none;padding:11px 22px;border-radius:999px;font-size:18px;font-weight:700;background:var(--fill,rgba(255,255,255,.08));color:var(--text2,#d5dae5);cursor:pointer;border:1px solid transparent;scroll-snap-align:start}',
      '.vs-disc-chip.on{background:var(--accent,#38e8ff);color:#04141a;border-color:transparent}',
      '.vs-disc-sec-h{display:flex;align-items:center;gap:9px;font-size:25px;font-weight:800;color:var(--text,#fff);margin:0 0 2px}',
      '.vs-disc-card{width:320px;border-radius:18px;background:var(--surface2,#141824);border:1px solid var(--hair,rgba(255,255,255,.08));padding:18px 20px;cursor:pointer}',
      '.vs-disc-card:active{transform:scale(.98)}',
      '.vs-disc-card .nm{font-size:22px;font-weight:800;color:var(--text,#fff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-disc-card .mt{font-size:16px;color:var(--muted,#9aa3b2);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-disc-bar{height:8px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden;margin:12px 0 11px}',
      '.vs-disc-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent,#38e8ff),var(--accent2,#a855f7))}',
      '.vs-disc-resume{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:999px;background:rgba(56,232,255,.16);color:var(--accent2,#38e8ff);font-size:16px;font-weight:800}',
      '.vs-disc-pick{width:230px;border-radius:18px;background:var(--surface2,#141824);border:1px solid var(--hair,rgba(255,255,255,.08));padding:15px 16px;cursor:pointer}',
      '.vs-disc-pick .nm{font-size:18px;font-weight:750;color:var(--text,#fff);margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-disc-pick .badge{display:inline-block;font-size:12px;font-weight:850;letter-spacing:.06em;padding:3px 10px;border-radius:999px;background:rgba(168,85,247,.2);color:#c48bff}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function channels() {
    try {
      var C = window.__v && window.__v.Catalog; if (!C) return []
      var arr = []; ['playableChannels', 'freeChannels'].forEach(function (fn) { try { if (typeof C[fn] === 'function') arr = arr.concat(C[fn]() || []) } catch (e) { } })
      if (!arr.length && Array.isArray(C.all)) arr = C.all.slice()
      var seen = {}, out = []
      for (var i = 0; i < arr.length; i++) { var c = arr[i]; if (!c || !c.id || seen[c.id]) continue; seen[c.id] = 1; out.push(c) }
      return out
    } catch (e) { return [] }
  }
  function catOf(ch) { return String(ch.category || ch.cat || ch.group || ch.genre || '') + ' ' + String(ch.name || '') }
  function filtered(list, cat) { if (!cat || cat === 'All') return list; var re = new RegExp(cat, 'i'); return list.filter(function (c) { return re.test(catOf(c)) }) }
  function play(ch) {
    try {
      var all = channels()
      window.__v.App.go('player', { id: ch.id, chs: all, from: { name: 'home' } })
      return true
    } catch (e) { return false }
  }
  function fmtMS(sec) { sec = Math.max(0, Math.round(Number(sec) || 0)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s }
  function readResume() {
    try {
      var raw = localStorage.getItem('vistaar.desktop.playback.resume.v1') || localStorage.getItem('lucifer.desktop.playback.resume.v1')
      if (!raw) return []
      var j = JSON.parse(raw); var items = []
      if (Array.isArray(j)) items = j
      else if (j && typeof j === 'object') items = Object.keys(j).map(function (k) { var v = j[k]; return (v && typeof v === 'object') ? Object.assign({ id: k }, v) : null }).filter(Boolean)
      return items.map(function (x) {
        var pos = Number(x.position != null ? x.position : (x.t != null ? x.t : (x.time != null ? x.time : (x.pos != null ? x.pos : 0))))
        var dur = Number(x.duration != null ? x.duration : (x.dur != null ? x.dur : (x.total != null ? x.total : 0)))
        return { id: String(x.id || ''), name: String(x.name || x.title || x.channelName || 'Continue watching'), pos: pos, dur: dur, pct: dur > 0 ? Math.max(2, Math.min(100, Math.round(pos / dur * 100))) : 12 }
      }).filter(function (x) { return x.pos > 0 || x.dur > 0 }).slice(0, 8)
    } catch (e) { return [] }
  }
  function picksFor(list) {
    var all = filtered(list, state.cat)
    var byName = {}; list.forEach(function (c) { byName[String(c.name || '').toLowerCase()] = c })
    var favIds = []; try { favIds = String(localStorage.getItem('favs') || '').split(',').map(function (s) { return s.trim() }) } catch (e) { }
    var out = [], seen = {}
    function add(c) { if (c && c.id && !seen[c.id]) { seen[c.id] = 1; out.push(c) } }
    favIds.forEach(function (id) { add(list.filter(function (c) { return String(c.id) === id })[0]) })
    ['Star Gold HD', 'DD Sports HD', 'Aaj Tak', 'ABP News', 'B4U Movies', 'Star Gold 2 HD', 'Sony Sports Ten 1 HD', 'Goldmines'].forEach(function (n) {
      var c = byName[n.toLowerCase()]; if (c && (state.cat === 'All' || new RegExp(state.cat, 'i').test(catOf(c)))) add(c)
    })
    all.forEach(add)
    return out.slice(0, 10)
  }
  function chipEl(ch, dot) {
    var d = document.createElement('div'); d.className = 'vs-disc-chan'; d.setAttribute('data-f', ''); d.setAttribute('role', 'button'); d.setAttribute('data-disc-ch', String(ch.id))
    if (dot) { var i = document.createElement('i'); i.className = 'vs-disc-dot'; d.appendChild(i) }
    if (ch.logo) { try { var im = document.createElement('img'); im.src = ch.logo; im.alt = ''; d.appendChild(im) } catch (e) { } }
    var s = document.createElement('span'); s.textContent = String(ch.name || 'Channel'); d.appendChild(s)
    d.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); play(ch) })
    return d
  }
  function build(root, list) {
    root.innerHTML = ''
    var trend = filtered(list, state.cat).slice(0, 12)
    // hero banner + live pulse strip
    var hero = document.createElement('div'); hero.className = 'vs-disc-hero'
    var kicker = document.createElement('div'); kicker.className = 'vs-disc-kicker'
    var live = document.createElement('span'); live.className = 'vs-disc-live'; live.innerHTML = '<i></i>LIVE'
    var kt = document.createElement('span'); kt.textContent = 'TRENDING LIVE · ' + trend.length + ' CHANNELS'
    kicker.appendChild(live); kicker.appendChild(kt); hero.appendChild(kicker)
    var h1 = document.createElement('div'); h1.className = 'vs-disc-title'; h1.textContent = 'Trending Live'
    hero.appendChild(h1)
    var sub = document.createElement('div'); sub.className = 'vs-disc-sub'; sub.textContent = 'Abhi live jo chal raha hai — ' + (state.cat === 'All' ? 'sab categories' : state.cat) + ' · tap karke turant play karein'
    hero.appendChild(sub)
    var row = document.createElement('div'); row.className = 'vs-disc-row'; row.setAttribute('data-disc-row', 'trending')
    trend.forEach(function (c) { row.appendChild(chipEl(c, true)) })
    hero.appendChild(row); root.appendChild(hero)
    // swipeable category chips
    var chips = document.createElement('div'); chips.className = 'vs-disc-chips'; chips.setAttribute('data-disc-chips', '1')
    CATS.forEach(function (cat) {
      var ch = document.createElement('div'); ch.className = 'vs-disc-chip' + (state.cat === cat ? ' on' : ''); ch.textContent = cat; ch.setAttribute('data-f', ''); ch.setAttribute('role', 'button'); ch.setAttribute('data-disc-cat', cat)
      ch.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); state.cat = cat; refresh(true) })
      chips.appendChild(ch)
    })
    root.appendChild(chips)
    // Continue Watching (resume store) with progress bar + Resume mm:ss
    var res = readResume()
    if (res.length) {
      var h2 = document.createElement('div'); h2.className = 'vs-disc-sec-h'; h2.textContent = '▶ Continue Watching'; root.appendChild(h2)
      var cw = document.createElement('div'); cw.className = 'vs-disc-row'; cw.setAttribute('data-disc-row', 'continue')
      res.forEach(function (r) {
        var ch = list.filter(function (c) { return String(c.id) === r.id })[0] || list.filter(function (c) { return String(c.name || '').toLowerCase() === r.name.toLowerCase() })[0]
        var card = document.createElement('div'); card.className = 'vs-disc-card'; card.setAttribute('data-f', ''); card.setAttribute('role', 'button'); card.setAttribute('data-disc-cw', r.id)
        var nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = ch ? ch.name : r.name; card.appendChild(nm)
        var mt = document.createElement('div'); mt.className = 'mt'; mt.textContent = (ch ? catOf(ch).split(' ')[0] : 'VOD') + ' · ' + r.pct + '% dekha'; card.appendChild(mt)
        var bar = document.createElement('div'); bar.className = 'vs-disc-bar'; var fill = document.createElement('i'); fill.style.width = r.pct + '%'; bar.appendChild(fill); card.appendChild(bar)
        var pill = document.createElement('span'); pill.className = 'vs-disc-resume'; pill.textContent = '▶ Resume ' + fmtMS(r.pos); card.appendChild(pill)
        card.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); if (ch) play(ch); else try { window.__v.App.go('player', { id: r.id, chs: list, from: { name: 'home' } }) } catch (e) { } })
        cw.appendChild(card)
      })
      root.appendChild(cw)
    }
    // Aapke liye — Copilot picks
    var picks = []
    try { picks = picksFor(list) || [] } catch (e) { picks = [] }
    if (!picks.length) picks = filtered(list, state.cat).slice(0, 10)
    if (picks.length) {
      var h3 = document.createElement('div'); h3.className = 'vs-disc-sec-h'; h3.textContent = '✨ Aapke liye · Copilot picks'; root.appendChild(h3)
      var pr = document.createElement('div'); pr.className = 'vs-disc-row'; pr.setAttribute('data-disc-row', 'picks')
      picks.forEach(function (c) {
        var card = document.createElement('div'); card.className = 'vs-disc-pick'; card.setAttribute('data-f', ''); card.setAttribute('role', 'button'); card.setAttribute('data-disc-pick', String(c.id))
        var b = document.createElement('span'); b.className = 'badge'; b.textContent = 'COPILOT PICK'; card.appendChild(b)
        var nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = String(c.name || 'Channel'); card.appendChild(nm)
        var mt = document.createElement('div'); mt.className = 'mt'; mt.textContent = String(c.category || c.cat || c.group || 'Live TV'); card.appendChild(mt)
        card.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); play(c) })
        pr.appendChild(card)
      })
      root.appendChild(pr)
    }
    var foot = document.createElement('div'); foot.style.cssText = 'height:1px'; root.appendChild(foot)
    state.lastRender = Date.now()
  }
  function homeRowsHost(scr) {
    var hcol = scr.querySelector('.hcol'); if (!hcol) return null
    var first = null, i, c
    for (i = 0; i < hcol.children.length; i++) {
      c = hcol.children[i]
      if (!c.classList || c.classList.contains('hero')) continue
      if (!first) first = c
      if (c.querySelector && c.querySelector('.sec')) return c
    }
    return first
  }
  function refresh(force) {
    try {
      if (!window.__v || !window.__v.App || window.__v.App.name !== 'home') { state.root = null; return false }
      var scr = document.querySelector('.screen'); if (!scr) return false
      var host = homeRowsHost(scr); if (!host) return false
      var root = scr.querySelector('.vs-home-disc')
      var list = channels(); if (!list.length) return false
      if (!root) { root = document.createElement('div'); root.className = 'vs-home-disc'; host.insertBefore(root, host.firstChild); build(root, list); root.setAttribute('data-list-n', String(list.length)); return true }
      if (root.parentElement !== host) { host.insertBefore(root, host.firstChild); if (force) { build(root, list); root.setAttribute('data-list-n', String(list.length)); return true } }
      if (force || !root.children.length || Date.now() - state.lastRender > 12000 || root.getAttribute('data-list-n') !== String(list.length)) { root.setAttribute('data-list-n', String(list.length)); build(root, list); root.setAttribute('data-list-n', String(list.length)); return true }
      return false
    } catch (e) { return false }
  }
  function tick() { try { refresh(false) } catch (e) { } }
  function boot() { css(); refresh(true); setInterval(tick, 700) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  window.__luciferHomeDisc = {
    version: VERSION,
    refresh: refresh,
    setCategory: function (c) { state.cat = CATS.indexOf(c) >= 0 ? c : 'All'; return refresh(true) },
    state: function () {
      var root = document.querySelector('.vs-home-disc')
      return {
        cat: state.cat, mounted: !!root,
        trending: root ? root.querySelectorAll('[data-disc-row="trending"] .vs-disc-chan').length : 0,
        chips: root ? root.querySelectorAll('[data-disc-chips] .vs-disc-chip').length : 0,
        continueCards: root ? root.querySelectorAll('[data-disc-row="continue"] .vs-disc-card').length : 0,
        picks: root ? root.querySelectorAll('[data-disc-row="picks"] .vs-disc-pick').length : 0,
      }
    },
    _test: { channels: channels, readResume: readResume, picksFor: picksFor, filtered: filtered, build: build, state: state },
  }
})();
