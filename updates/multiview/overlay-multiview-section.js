/* LUCIFER_MULTIVIEW_BEGIN
 * Live Sports Multiview (2x2 on TV/Desktop): up to four live channels at once,
 * one active audio tile highlighted, TV remote tile switch, fullscreen expand,
 * separate Sports Hub, and "Add to Multiview" in the Guide / Quick Guide.
 * -------------------------------------------------------------------------- */
;(function () {
  if (window.__luciferMultiview) return
  var MV_MAX = 4
  var MV_KEY = 'lucifer.multiview.v1'
  var SPORTS_RX = /(^| )(sport|sports|cricket|football|soccer|tennis|kabaddi|olympic|olympics|golf|hockey|badminton|wwe|wrestling|khel)( |$)|star sports|sony sports|sony ten|star select|espn|willow|eurosport|dd sports|sports18|ten sports|1sports|premier sports|fifa|nba|motogp|formula/
  var mv = { open: false, view: 'grid', root: null, head: null, grid: null, hub: null, tiles: [], activeId: '', fullscreenId: '', saved: null, toastTimer: 0 }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  function svg(path, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="currentColor" aria-hidden="true"><path d="' + path + '"/></svg>' }
  var ICON = {
    grid: 'M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z',
    back: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
    full: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
    trophy: 'M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z',
    sound: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.47 4.47 0 0 0 2.5-4zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z',
    close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z'
  }
  function mvNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[’'`]/g, '').replace(/[^\w\u0900-\u097F]+/g, ' ').replace(/\s+/g, ' ').trim() }

  function mvChannels() {
    var out = [], seen = {}
    function add(arr) {
      if (!Array.isArray(arr)) return
      for (var i = 0; i < arr.length; i++) {
        var c = arr[i]; if (!c || !c.id) continue; var id = String(c.id); if (seen[id]) continue; seen[id] = 1
        out.push({ id: id, name: String(c.name || c.title || id), norm: mvNorm(c.name || c.title || ''), ch: c, order: out.length })
      }
    }
    try { add(window.__v.Free && window.__v.Free.channels) } catch (e) { }
    try { if (window.__v.Catalog) { add(window.__v.Catalog.playableChannels && window.__v.Catalog.playableChannels()); add(window.__v.Catalog.freeChannels && window.__v.Catalog.freeChannels()); } } catch (e) { }
    try { if (typeof window.__luciferGuideChannels === 'function') add(window.__luciferGuideChannels()) } catch (e) { }
    return out
  }
  function mvFindChannel(idOrName) {
    if (idOrName && typeof idOrName === 'object' && idOrName.id) idOrName = idOrName.id
    var s = String(idOrName == null ? '' : idOrName), list = mvChannels()
    for (var i = 0; i < list.length; i++) if (list[i].id === s) return list[i]
    var n = mvNorm(s); if (!n) return null
    var compact = n.replace(/ /g, ''), best = null, score = 0
    for (var j = 0; j < list.length; j++) {
      var r = list[j], sc = 0, rc = r.norm.replace(/ /g, '')
      if (rc === compact) sc = 100; else if (rc.indexOf(compact) >= 0 && compact.length >= 3) sc = 70
      else if (r.norm.indexOf(n) >= 0) sc = 50
      else { var toks = n.split(' '), hit = 0; for (var k = 0; k < toks.length; k++) if (toks[k].length >= 2 && r.norm.indexOf(toks[k]) >= 0) hit++; if (hit && hit === toks.length) sc = 30 + hit }
      if (sc > score) { score = sc; best = r }
    }
    return best
  }
  function mvEpgReady() { try { return !!(window.__luciferFreeEpg && typeof window.__luciferFreeEpg.keyFor === 'function' && typeof window.__luciferFreeEpg.data === 'function' && window.__luciferFreeEpg.data()) } catch (e) { return false } }
  function mvProgAt(ch, ms) {
    try {
      var fe = window.__luciferFreeEpg; if (!fe || typeof fe.keyFor !== 'function' || typeof fe.programmes !== 'function') return null
      var k = fe.keyFor(ch); if (!k) return null; var list = fe.programmes(k) || [], t = typeof ms === 'number' ? ms : Date.now()
      for (var i = 0; i < list.length; i++) if (t >= list[i].start && t < list[i].end) return list[i]
    } catch (e) { }
    return null
  }
  function mvNowText(ch) { var p = mvProgAt(ch); return p && p.title ? p.title : '' }
  function mvIsSports(rec) {
    if (!rec) return false
    if (/^(test|demo|sample)(\d|\b)/i.test(rec.norm)) return false
    var nm = ' ' + rec.norm + ' '
    if (SPORTS_RX.test(nm)) return true
    var now = mvNowText(rec.ch)
    return !!(now && /cricket|football|soccer|tennis|kabaddi|sports?|match|league|premier league|ipl|world cup|test/i.test(now))
  }
  function mvBlocked(ch) {
    try { if (window.__luciferFamily && typeof window.__luciferFamily.isBlockedParts === 'function') return !!window.__luciferFamily.isBlockedParts({ name: ch.name || '', category: ch.category || '', language: ch.language || ch.lg || '', sources: [] }) } catch (e) { }
    return false
  }
  function mvLoadSaved() { try { var v = JSON.parse(localStorage.getItem(MV_KEY) || '{}'); return v && typeof v === 'object' ? v : {} } catch (e) { return {} } }
  function mvSaveSaved() {
    try {
      var ids = []; for (var i = 0; i < mv.tiles.length; i++) ids.push(mv.tiles[i].id)
      localStorage.setItem(MV_KEY, JSON.stringify({ ids: ids, activeId: mv.activeId || '' }))
    } catch (e) { }
  }

  /* ---------------------------- styles ---------------------------- */
  function mvEnsureStyle() {
    if (document.getElementById('vs-multiview-style')) return
    var st = document.createElement('style'); st.id = 'vs-multiview-style'
    st.textContent = [
      '.vs-mv-backdrop{position:fixed;inset:0;z-index:99955;display:flex;flex-direction:column;background:#02040a;color:#f4f7fb;font-family:inherit;overflow:hidden}',
      'html[data-vs-theme="light"] .vs-mv-backdrop{background:#070b14;color:#f4f7fb}',
      '.vs-mv-head{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:10px 16px;background:linear-gradient(180deg,rgba(14,20,34,.98),rgba(8,12,22,.94));border-bottom:1px solid rgba(255,255,255,.1);z-index:6}',
      '.vs-mv-title{font-size:22px;font-weight:800;display:flex;align-items:center;gap:10px;white-space:nowrap}',
      '.vs-mv-count{font-size:13px;font-weight:700;padding:3px 10px;border-radius:999px;background:rgba(88,166,255,.2);border:1px solid rgba(88,166,255,.45);color:#a9cbff}',
      '.vs-mv-headsp{flex:1}',
      '.vs-mv-btn{height:42px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f4f7fb;font-size:14px;font-weight:700;padding:0 14px;cursor:pointer;display:inline-flex;align-items:center;gap:7px;white-space:nowrap}',
      '.vs-mv-btn:hover,.vs-mv-btn:focus,.vs-mv-btn.focus{outline:none;background:#fff;color:#081020;border-color:transparent}',
      '.vs-mv-grid{flex:1;min-height:0;display:grid;gap:8px;padding:8px;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;position:relative}',
      '.vs-mv-grid[data-count="1"]{grid-template-columns:1fr;grid-template-rows:1fr}',
      '.vs-mv-grid[data-count="2"]{grid-template-rows:1fr}',
      '.vs-mv-tile{position:relative;min-height:0;min-width:0;background:#000;border:3px solid rgba(255,255,255,.12);border-radius:16px;overflow:hidden;cursor:pointer;outline:none;transition:border-color .15s ease,box-shadow .15s ease}',
      '.vs-mv-tile.is-audio{border-color:#58a6ff;box-shadow:0 0 0 2px rgba(88,166,255,.35),0 0 34px rgba(88,166,255,.25)}',
      '.vs-mv-tile.focus,.vs-mv-tile:focus{border-color:#ffffff;box-shadow:0 0 0 2px rgba(255,255,255,.4)}',
      '.vs-mv-tile.is-audio.focus,.vs-mv-tile.is-audio:focus{border-color:#8ab4ff;box-shadow:0 0 0 3px rgba(138,180,255,.55),0 0 40px rgba(88,166,255,.35)}',
      '.vs-mv-tile.is-full{position:absolute;inset:8px;z-index:4}',
      '.vs-mv-grid.has-full .vs-mv-tile:not(.is-full){display:none}',
      '.vs-mv-video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}',
      '.vs-mv-info{position:absolute;left:0;right:0;bottom:0;padding:16px 16px 13px;background:linear-gradient(180deg,transparent,rgba(0,0,0,.88));display:flex;flex-direction:column;gap:4px;pointer-events:none}',
      '.vs-mv-name{font-size:clamp(17px,1.6vw,26px);font-weight:800;display:flex;align-items:center;gap:8px;text-shadow:0 2px 8px rgba(0,0,0,.8)}',
      '.vs-mv-badge{font-size:11px;font-weight:800;letter-spacing:.04em;padding:3px 8px;border-radius:999px;background:#e11d48;color:#fff}',
      '.vs-mv-audio{margin-left:auto;font-size:12px;font-weight:800;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.16);color:#dbe7ff;border:1px solid rgba(255,255,255,.22)}',
      '.vs-mv-tile.is-audio .vs-mv-audio{background:#2563eb;border-color:transparent;color:#fff}',
      '.vs-mv-now{font-size:13px;color:#d6deea;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 5px rgba(0,0,0,.9)}',
      '.vs-mv-msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:rgba(0,0,0,.55);font-size:15px;font-weight:600;color:#dbe7ff;pointer-events:none}',
      '.vs-mv-msg.hide{display:none}',
      '.vs-mv-hub{flex:1;min-height:0;overflow:auto;padding:12px 18px 26px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-content:start}',
      '.vs-mv-hub.hide,.vs-mv-grid.hide{display:none}',
      '.vs-mv-hrow{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:15px;background:rgba(255,255,255,.065);border:1px solid rgba(255,255,255,.11);min-width:0}',
      '.vs-mv-hrow .info{flex:1;min-width:0}',
      '.vs-mv-hname{font-size:17px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-mv-hnow{font-size:12.5px;opacity:.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}',
      '.vs-mv-hbtn{min-width:112px;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.09);color:#fff;font-size:13px;font-weight:800;cursor:pointer;padding:0 12px;flex:0 0 auto}',
      '.vs-mv-hbtn:hover,.vs-mv-hbtn:focus,.vs-mv-hbtn.focus{outline:none;background:#fff;color:#081020}',
      '.vs-mv-hbtn.is-added{background:rgba(40,180,110,.2);border-color:rgba(90,220,150,.55);color:#9cf0c2}',
      '.vs-mv-toast{position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:99970;background:rgba(12,18,32,.97);color:#fff;border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:9px 18px;font-size:14px;font-weight:700;box-shadow:0 12px 34px rgba(0,0,0,.45);max-width:82vw;text-align:center}',
      '.vs-mv-navpill{cursor:pointer}',
      '.vs-qg-lg-mv i{background:#58a6ff}',
      '@media (min-width:1500px){.vs-mv-title{font-size:26px}.vs-mv-btn{height:48px;font-size:16px;padding:0 18px}.vs-mv-head{padding:12px 24px}.vs-mv-grid{gap:10px;padding:10px}.vs-mv-name{font-size:27px}.vs-mv-now{font-size:16px}.vs-mv-audio{font-size:14px}.vs-mv-hname{font-size:20px}.vs-mv-hnow{font-size:15px}.vs-mv-hbtn{min-width:132px;height:46px;font-size:15px}}'
    ].join('\n')
    document.head.appendChild(st)
  }
  function mvNote(text) {
    try {
      var old = document.getElementById('vsMvToast'); if (old && old.parentNode) old.parentNode.removeChild(old)
      var t = el('div', 'vs-mv-toast', String(text || '').slice(0, 220)); t.id = 'vsMvToast'; (document.body || document.documentElement).appendChild(t)
      clearTimeout(mv.toastTimer); mv.toastTimer = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t) }, 3200)
    } catch (e) { /* ignore */ }
  }
  function mvScope() { try { if (mv.root && window.__luciferSourceApi && typeof window.__luciferSourceApi.scope === 'function') window.__luciferSourceApi.scope(mv.root) } catch (e) { } }
  function mvFocus(sel) {
    if (!mv.root) return
    setTimeout(function () {
      try {
        var target = typeof sel === 'string' ? mv.root.querySelector(sel) : sel
        if (!target) target = mv.root.querySelector('[data-f]')
        if (!target) return
        if (window.__v && typeof window.__v.focus === 'function') { try { window.__v.focus(target) } catch (e) { } }
        if (!mv.root.querySelector('.focus')) { try { target.focus() } catch (e) { } }
      } catch (e) { }
    }, 50)
  }

  /* ---------------------------- skeleton ---------------------------- */
  function mvEnsureRoot() {
    mvEnsureStyle()
    if (!mv.root) { mvBuildShell(); (document.body || document.documentElement).appendChild(mv.root) }
    else if (!document.body.contains(mv.root)) { (document.body || document.documentElement).appendChild(mv.root) }
    return mv.root
  }
  function mvBuildShell() {
    mvEnsureStyle()
    var bg = el('div', 'vs-mv-backdrop'); bg.id = 'vsMultiview'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-label', 'Lucifer Multiview')
    var head = el('div', 'vs-mv-head')
    var back = el('button', 'vs-mv-btn'); back.type = 'button'; back.id = 'vsMvBack'; back.setAttribute('data-f', ''); back.setAttribute('aria-label', 'Back'); back.innerHTML = svg(ICON.back, 20) + '<span>Back</span>'
    back.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); mvBack() })
    head.appendChild(back)
    var title = el('div', 'vs-mv-title'); var ti = el('span'); ti.innerHTML = svg(ICON.grid, 24); title.appendChild(ti); title.appendChild(document.createTextNode('Multiview')); head.appendChild(title)
    var count = el('span', 'vs-mv-count', '0 / 4'); count.id = 'vsMvCount'; head.appendChild(count)
    head.appendChild(el('div', 'vs-mv-headsp'))
    function mkBtn(id, icon, text, onClick) { var b = el('button', 'vs-mv-btn'); b.type = 'button'; b.id = id; b.setAttribute('data-f', ''); if (icon) b.innerHTML = svg(icon, 19); var sp = el('span', '', text); b.appendChild(sp); b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); onClick() }); head.appendChild(b); return b }
    mkBtn('vsMvHubBtn', ICON.trophy, 'Sports Hub', function () { mvShowView(mv.view === 'hub' && mv.tiles.length ? 'grid' : 'hub') })
    var fullBtn = mkBtn('vsMvFullBtn', ICON.full, 'Fullscreen', function () { mvToggleFullscreen() })
    var remBtn = mkBtn('vsMvRemoveBtn', ICON.trash, 'Remove', function () { mvRemove(mv.activeId) })
    var closeBtn = el('button', 'vs-mv-btn'); closeBtn.type = 'button'; closeBtn.id = 'vsMvClose'; closeBtn.setAttribute('data-f', ''); closeBtn.setAttribute('aria-label', 'Close Multiview'); closeBtn.innerHTML = svg(ICON.close, 20)
    closeBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); mvClose() }); head.appendChild(closeBtn)
    bg.appendChild(head)
    var grid = el('div', 'vs-mv-grid'); grid.id = 'vsMvGrid'; grid.setAttribute('data-count', '0')
    var hub = el('div', 'vs-mv-hub hide'); hub.id = 'vsMvHub'
    bg.appendChild(grid); bg.appendChild(hub)
    mv.root = bg; mv.head = head; mv.grid = grid; mv.hub = hub; mv.fullBtn = fullBtn; mv.hubBtn = head.querySelector('#vsMvHubBtn'); mv.removeBtn = remBtn
    back.addEventListener('click', function () { })
    return bg
  }

  /* ---------------------------- tiles ---------------------------- */
  function mvBuildTile(rec) {
    var wrap = el('div', 'vs-mv-tile'); wrap.setAttribute('data-f', ''); wrap.setAttribute('role', 'button'); wrap.setAttribute('tabindex', '0'); wrap.setAttribute('data-ch', rec.id)
    var video = document.createElement('video'); video.className = 'vs-mv-video'; video.playsInline = true; video.setAttribute('playsinline', ''); video.autoplay = true; video.preload = 'auto'; video.muted = true; video.setAttribute('muted', '')
    wrap.appendChild(video)
    var msg = el('div', 'vs-mv-msg', 'Loading ' + rec.name + '…')
    wrap.appendChild(msg)
    var info = el('div', 'vs-mv-info')
    var name = el('div', 'vs-mv-name'); var nm = el('span', '', rec.name); var live = el('span', 'vs-mv-badge', '● LIVE'); var audio = el('span', 'vs-mv-audio', 'Tap for audio')
    name.appendChild(nm); name.appendChild(live); name.appendChild(audio); info.appendChild(name)
    var now = el('div', 'vs-mv-now', mvNowText(rec.ch) || 'Live TV'); info.appendChild(now)
    wrap.appendChild(info)
    wrap.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); mvSetActive(rec.id) })
    wrap.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); mvSetActive(rec.id) } })
    var tile = { id: rec.id, rec: rec, ch: rec.ch, video: video, wrap: wrap, msg: msg, nameEl: nm, nowEl: now, audioEl: audio, player: null, loading: true, error: '', destroyed: false, seq: ++mv.tileSeq }
    return tile
  }
  function mvRefreshTile(t) {
    if (!t || !t.wrap) return
    var active = t.id === mv.activeId
    t.wrap.classList.toggle('is-audio', active)
    t.wrap.classList.toggle('is-full', mv.fullscreenId === t.id)
    t.wrap.setAttribute('aria-pressed', active ? 'true' : 'false')
    t.wrap.setAttribute('aria-label', t.rec.name + ' — ' + (active ? 'audio on' : 'press OK for audio'))
    t.audioEl.textContent = active ? '🔊 Audio On' : 'Tap / OK for audio'
    t.audioEl.className = 'vs-mv-audio' + (active ? ' is-on' : '')
    t.nameEl.textContent = t.rec.name
    if (!t.loading && !t.error) { var nt = mvNowText(t.ch); if (nt) t.nowEl.textContent = nt }
    if (t.loading) { t.msg.classList.remove('hide'); t.msg.textContent = t.msg.__err ? t.msg.__err : ('Loading ' + t.rec.name + '…') }
    else if (t.error) { t.msg.classList.remove('hide'); t.msg.textContent = t.error }
    else t.msg.classList.add('hide')
  }
  function mvRefresh() {
    if (!mv.root) return
    var n = mv.tiles.length
    mv.grid.setAttribute('data-count', String(Math.min(n, 4)))
    var count = mv.root.querySelector('#vsMvCount'); if (count) count.textContent = n + ' / ' + MV_MAX
    mv.grid.classList.toggle('hide', mv.view !== 'grid')
    mv.hub.classList.toggle('hide', mv.view !== 'hub')
    mv.grid.classList.toggle('has-full', !!mv.fullscreenId)
    for (var i = 0; i < mv.tiles.length; i++) mvRefreshTile(mv.tiles[i])
    mv.fullBtn.querySelector('span').textContent = mv.fullscreenId ? 'Exit Fullscreen' : 'Fullscreen'
    mv.hubBtn.querySelector('span').textContent = mv.view === 'hub' ? (mv.tiles.length ? 'Multiview' : 'Sports Hub') : 'Sports Hub'
    mv.removeBtn.classList.toggle('muted', !mv.tiles.length)
    try { var cur = document.querySelector('.header .nav .vs-mv-navpill'); if (cur) cur.classList.toggle('on', mv.open) } catch (e) { }
  }
  function mvStopTile(t) {
    if (!t) return
    t.destroyed = true
    try { if (t.player && typeof t.player.stop === 'function') t.player.stop() } catch (e) { }
    try { t.video.pause(); t.video.removeAttribute('src'); t.video.load() } catch (e) { }
    try { if (t.wrap && t.wrap.parentNode) t.wrap.parentNode.removeChild(t.wrap) } catch (e) { }
  }
  async function mvLoadTile(t) {
    if (!t || t.destroyed) return
    t.loading = true; t.error = ''; mvRefreshTile(t)
    try {
      if (typeof window.__luciferMvCreate !== 'function' || typeof window.__luciferMvResolve !== 'function') throw new Error('Multiview player engine not available')
      var player = window.__luciferMvCreate(t.video); if (!player) throw new Error('Could not create player')
      t.player = player
      if ('onError' in player || true) {
        try { player.onError = function (m) { if (t.destroyed) return; t.error = 'Stream error: ' + String(m || 'unavailable').slice(0, 90); t.loading = false; mvRefreshTile(t) } } catch (e) { }
        try { player.onFirstFrame = function () { if (t.destroyed) return; t.loading = false; if (t.id === mv.activeId) { try { t.video.muted = false; t.video.volume = 1 } catch (e) { } } mvRefreshTile(t) } } catch (e) { }
      }
      var info = await window.__luciferMvResolve(t.ch)
      if (t.destroyed) return
      if (!info || !info.play || !info.play.url) throw new Error('No playable stream for this channel')
      await player.load(t.ch, info)
      if (t.destroyed) return
      t.video.playsInline = true; t.video.setAttribute('playsinline', '')
      var active = t.id === mv.activeId
      t.video.muted = !active
      if (active) { try { t.video.volume = 1 } catch (e) { } }
      try { await t.video.play() } catch (e) { /* autoplay may need a click; the tile click handler calls play() */ }
      t.loading = false; mvRefreshTile(t)
      setTimeout(function () { if (!t.destroyed && t.loading === false) { /* keep */ } }, 50)
    } catch (e) {
      if (t.destroyed) return
      t.loading = false; t.error = String((e && e.message) || e || 'Could not play').slice(0, 140); mvRefreshTile(t)
    }
  }
  function mvAddTile(rec, opts) {
    if (!rec) return null
    mvEnsureRoot()
    var existing = null; for (var i = 0; i < mv.tiles.length; i++) if (mv.tiles[i].id === rec.id) { existing = mv.tiles[i]; break }
    if (existing) { if (!opts || opts.activate !== false) mvSetActive(existing.id); return existing }
    if (mv.tiles.length >= MV_MAX) { mvNote('Multiview full (' + MV_MAX + ' channels). Remove a tile first.'); return null }
    if (mvBlocked(rec.ch)) { mvNote(rec.name + ' is locked by Parental Lock'); return null }
    var t = mvBuildTile(rec); mv.tiles.push(t); mv.grid.appendChild(t.wrap)
    if (!mv.activeId || (opts && opts.activate)) {
      mv.activeId = t.id
      for (var q = 0; q < mv.tiles.length; q++) { if (mv.tiles[q] !== t) { try { mv.tiles[q].video.muted = true } catch (e) { } } }
    }
    mvRefresh(); mvLoadTile(t); mvSaveSaved()
    return t
  }
  function mvSetActive(id) {
    if (!id) return false
    var found = null; for (var i = 0; i < mv.tiles.length; i++) if (mv.tiles[i].id === String(id)) found = mv.tiles[i]
    if (!found) found = mv.tiles[0]
    if (!found) return false
    mv.activeId = found.id
    for (var j = 0; j < mv.tiles.length; j++) {
      var t = mv.tiles[j], active = t.id === mv.activeId
      try { t.video.muted = !active; if (active) t.video.volume = 1 } catch (e) { }
      if (active) { try { var pr = t.video.play(); if (pr && pr.catch) pr.catch(function () { }) } catch (e) { } }
    }
    if (mv.view === 'grid') { mvRefresh(); mvFocus(found.wrap); mvSaveSaved() }
    return true
  }
  function mvRemove(id) {
    var idx = -1; for (var i = 0; i < mv.tiles.length; i++) if (mv.tiles[i].id === String(id || mv.activeId)) { idx = i; break }
    if (idx < 0) return false
    var t = mv.tiles[idx]; mv.tiles.splice(idx, 1)
    if (mv.fullscreenId === t.id) mv.fullscreenId = ''
    mvStopTile(t)
    if (mv.activeId === t.id) { mv.activeId = mv.tiles.length ? mv.tiles[Math.max(0, Math.min(idx, mv.tiles.length - 1))].id : '' }
    if (!mv.tiles.length) { mv.view = 'hub'; mv.fullscreenId = '' }
    mvRefresh();
    if (mv.tiles.length && mv.activeId) {
      for (var j = 0; j < mv.tiles.length; j++) { try { mv.tiles[j].video.muted = mv.tiles[j].id !== mv.activeId } catch (e) { } }
      var actTile = null; for (var k = 0; k < mv.tiles.length; k++) if (mv.tiles[k].id === mv.activeId) actTile = mv.tiles[k]
      if (actTile && mv.view === 'grid') mvFocus(actTile.wrap)
    }
    if (mv.view === 'hub') mvRenderHub(); mvSaveSaved()
    return true
  }
  function mvToggleFullscreen(id) {
    var target = id || mv.activeId; if (!target && mv.tiles.length) target = mv.tiles[0].id
    if (!target) return
    mv.fullscreenId = mv.fullscreenId === String(target) ? '' : String(target)
    mvRefresh()
    if (mv.fullscreenId) { var t = null; for (var i = 0; i < mv.tiles.length; i++) if (mv.tiles[i].id === mv.fullscreenId) t = mv.tiles[i]; if (t) mvFocus(t.wrap) }
  }
  function mvBack() {
    if (mv.fullscreenId) { mv.fullscreenId = ''; mvRefresh(); return }
    if (mv.view === 'hub' && mv.tiles.length) { mvShowView('grid'); return }
    mvClose()
  }
  function mvShowView(v) {
    mv.view = v === 'hub' ? 'hub' : 'grid'
    if (mv.view === 'grid' && !mv.tiles.length) { mv.view = 'hub' }
    if (mv.view === 'hub') mvRenderHub()
    mvRefresh()
    if (mv.view === 'grid') mvFocus(mv.activeId ? mv.tiles.filter(function (t) { return t.id === mv.activeId })[0].wrap : null)
    else mvFocus('#vsMvHub .vs-mv-hbtn')
  }
  function mvRenderHub() {
    if (!mv.hub) return
    mv.hub.innerHTML = ''
    var all = mvChannels(), sports = []
    for (var i = 0; i < all.length; i++) { var r = all[i]; if (mvBlocked(r.ch)) continue; if (/^(test|demo|sample)(\d|\b)/i.test(r.norm)) continue; if (mvIsSports(r)) sports.push(r) }
    sports.sort(function (a, b) {
      var an = mvNowText(a.ch) || '', bn = mvNowText(b.ch) || ''
      var ac = /cricket/i.test(an + ' ' + a.name) ? 0 : 1, bc = /cricket/i.test(bn + ' ' + b.name) ? 0 : 1
      if (ac !== bc) return ac - bc
      var as = /star sports|sony sports|star select|sports/i.test(a.name) ? 0 : 1, bs = /star sports|sony sports|star select|sports/i.test(b.name) ? 0 : 1
      if (as !== bs) return as - bs
      return a.order - b.order
    })
    if (!sports.length) { var empty = el('div', 'vs-mv-hrow'); empty.innerHTML = '<div class="info"><div class="vs-mv-hname">No sports channels found</div><div class="vs-mv-hnow">Check your sources or channel language filters.</div></div>'; mv.hub.appendChild(empty); return }
    var shown = sports.slice(0, 28)
    for (var j = 0; j < shown.length; j++) {
      ;(function (r) {
        var row = el('div', 'vs-mv-hrow')
        var info = el('div', 'info'); info.appendChild(el('div', 'vs-mv-hname', r.name)); var now = mvNowText(r.ch); info.appendChild(el('div', 'vs-mv-hnow', now ? now : 'Live sports channel')); row.appendChild(info)
        var inMv = false; for (var k = 0; k < mv.tiles.length; k++) if (mv.tiles[k].id === r.id) inMv = true
        var btn = el('button', 'vs-mv-hbtn' + (inMv ? ' is-added' : ''), inMv ? 'In Multiview ✓' : '＋ Add to Multiview'); btn.type = 'button'; btn.setAttribute('data-f', '')
        btn.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation()
          if (inMv) { mvShowView('grid'); mvSetActive(r.id); return }
          var t = mvAddTile(r, { activate: true }); if (!t) return
          btn.classList.add('is-added'); btn.textContent = 'In Multiview ✓'; mvNote('Added ' + r.name + ' to Multiview (' + mv.tiles.length + '/' + MV_MAX + ')')
          if (mv.tiles.length >= MV_MAX) { mvShowView('grid') }
        })
        row.appendChild(btn); mv.hub.appendChild(row)
      })(shown[j])
    }
  }

  /* ---------------------------- open / close ---------------------------- */
  function mvOpen(opts) {
    opts = opts || {}
    mvEnsureRoot()
    mv.open = true
    mvScope()
    if (document.getElementById('vsMultiview') !== mv.root) (document.body || document.documentElement).appendChild(mv.root)
    var saved = mvLoadSaved()
    if (!mv.tiles.length && !opts.hub && !opts.channel) {
      var ids = Array.isArray(saved.ids) ? saved.ids : []
      for (var i = 0; i < ids.length && mv.tiles.length < MV_MAX; i++) { var rec = mvFindChannel(ids[i]); if (rec) mvAddTile(rec, { activate: false }) }
      if (mv.tiles.length && saved.activeId) { var has = false; for (var j = 0; j < mv.tiles.length; j++) if (mv.tiles[j].id === saved.activeId) has = true; mv.activeId = has ? saved.activeId : mv.tiles[0].id }
    }
    if (opts.channel) {
      var r = mvFindChannel(opts.channel); if (r) mvAddTile(r, { activate: true })
    }
    if (opts.hub) mv.view = 'hub'
    else if (!mv.tiles.length) mv.view = 'hub'
    else if (mv.view !== 'grid') mv.view = 'grid'
    if (mv.view === 'hub') mvRenderHub()
    mvRefresh()
    if (mv.view === 'grid') { var act = null; for (var k = 0; k < mv.tiles.length; k++) if (mv.tiles[k].id === mv.activeId) act = mv.tiles[k]; mvFocus(act ? act.wrap : null) } else mvFocus('#vsMvHub .vs-mv-hbtn')
    try { mv.root.querySelector('.vs-mv-navpill') } catch (e) { }
  }
  function mvClose() {
    if (!mv.open) return
    mv.open = false
    for (var i = 0; i < mv.tiles.length; i++) mvStopTile(mv.tiles[i])
    mv.tiles = []; mv.activeId = ''; mv.fullscreenId = ''
    if (mv.root && mv.root.parentNode) mv.root.parentNode.removeChild(mv.root)
    mv.root = null; mv.head = null; mv.grid = null; mv.hub = null
    try { var api = window.__luciferSourceApi; var screen = document.querySelector('.screen') || document.getElementById('app'); if (api && typeof api.scope === 'function' && screen) api.scope(screen) } catch (e) { }
    try { var p = document.querySelector('.header .nav .vs-mv-navpill'); if (p) p.classList.remove('on') } catch (e) { }
  }
  function mvAdd(chOrName, opts) {
    var rec = null
    if (chOrName && chOrName.id) rec = mvFindChannel(chOrName.id) || { id: String(chOrName.id), name: String(chOrName.name || chOrName.id), norm: mvNorm(chOrName.name || ''), ch: chOrName }
    else rec = mvFindChannel(chOrName)
    if (!rec) { mvNote('Channel not found'); return null }
    var t = mvAddTile(rec, { activate: true })
    if (t && (!opts || opts.open !== false)) { mv.view = 'grid'; mvOpen({}) }
    return t
  }
  function mvAddFocusedGuide() {
    var st = null
    try { st = window.__luciferQuickGuide && typeof window.__luciferQuickGuide.state === 'function' ? window.__luciferQuickGuide.state() : null } catch (e) { }
    var ch = st && st.filtered && st.filtered[st.focus && st.focus.row] ? st.filtered[st.focus.row] : null
    if (!ch) { mvNote('Focus a channel in the Guide first'); return false }
    try { if (window.__luciferQuickGuide && typeof window.__luciferQuickGuide.close === 'function') window.__luciferQuickGuide.close({ navigating: true }) } catch (e) { }
    var rec = mvFindChannel(ch.id) || { id: String(ch.id), name: String(ch.name || ch.id), norm: mvNorm(ch.name || ''), ch: ch }
    var t = mvAddTile(rec, { activate: true })
    if (!t) return false
    mv.view = 'grid'; mvOpen({}); mvNote('Added ' + rec.name + ' to Multiview')
    return true
  }
  function mvAddFromGuide(ch) {
    if (!ch || !ch.id) return false
    var rec = mvFindChannel(ch.id) || { id: String(ch.id), name: String(ch.name || ch.id), norm: mvNorm(ch.name || ''), ch: ch }
    try { if (window.__luciferQuickGuide && typeof window.__luciferQuickGuide.close === 'function') window.__luciferQuickGuide.close({ navigating: true }) } catch (e) { }
    var t = mvAddTile(rec, { activate: true }); if (!t) return false
    mv.view = 'grid'; mvOpen({}); return true
  }

  /* ---------------------------- entries / injection ---------------------------- */
  function mvInjectEntries() {
    try {
      var nav = document.querySelector('.header .nav')
      if (nav && !nav.querySelector('.vs-mv-navpill')) {
        var pill = document.createElement('div'); pill.className = 'pill icon vs-mv-navpill'; pill.setAttribute('data-f', ''); pill.setAttribute('role', 'button'); pill.setAttribute('title', 'Sports Hub & Multiview'); pill.setAttribute('aria-label', 'Sports Hub and Multiview'); pill.innerHTML = svg(ICON.grid, 24)
        pill.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); if (mv.open) mvClose(); else mvOpen({}) })
        var cp = nav.querySelector('.vs-cp-navpill'), sp = nav.querySelector('[data-tab="search"]')
        if (cp && cp.parentNode === nav) nav.insertBefore(pill, cp.nextSibling); else if (sp && sp.parentNode === nav) nav.insertBefore(pill, sp.nextSibling); else nav.appendChild(pill)
      }
      var legend = document.querySelector('.vs-qg .vs-qg-legend')
      if (legend && !legend.querySelector('.vs-qg-lg-mv')) {
        var lg = document.createElement('div'); lg.className = 'vs-qg-lg vs-qg-lg-mv'; lg.setAttribute('role', 'button'); lg.setAttribute('title', 'Add the focused channel to Multiview (keyboard: M)'); lg.innerHTML = '<i></i><span>Add to Multiview</span>'
        lg.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); mvAddFocusedGuide() })
        legend.appendChild(lg)
      }
    } catch (e) { /* ignore */ }
  }
  function mvObserve() {
    mvInjectEntries()
    try { var mo = new MutationObserver(function () { mvInjectEntries(); try { if (mv.open && mv.view === 'hub' && !mv.root.querySelector('.vs-qg')) { /* keep */ } } catch (e) { } }); mo.observe(document.documentElement || document.body, { childList: true, subtree: true }) } catch (e) { }
  }
  window.addEventListener('keydown', function (ev) {
    if (!mv.open) {
      if (window.__luciferQuickGuide && typeof window.__luciferQuickGuide.isOpen === 'function' && window.__luciferQuickGuide.isOpen()) {
        var k = ev.key || '', kc = Number(ev.keyCode || ev.which || 0)
        if ((k === 'm' || k === 'M' || kc === 77) && !(ev.ctrlKey || ev.metaKey || ev.altKey)) { mvAddFocusedGuide(); try { ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation() } catch (e) { } }
      }
      return
    }
    if (window.__luciferCopilot && window.__luciferCopilot.isOpen()) return
    mvScope()
    var key = ev.key || '', kc = Number(ev.keyCode || ev.which || 0), t = ev.target
    if (t && t.closest && t.closest('input,textarea,select')) return
    if (key === 'Escape' || kc === 27 || kc === 461 || kc === 10009 || key === 'GoBack' || key === 'BrowserBack') {
      ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation(); mvBack(); return
    }
    if (key === 'f' || key === 'F' || kc === 70) { ev.preventDefault(); ev.stopPropagation(); mvToggleFullscreen(); return }
    if ((kc >= 49 && kc <= 52) || /^[1-4]$/.test(key)) {
      var n = kc >= 49 && kc <= 52 ? kc - 48 : Number(key)
      if (mv.tiles[n - 1]) { ev.preventDefault(); ev.stopPropagation(); mvShowView('grid'); mvSetActive(mv.tiles[n - 1].id) }
      return
    }
  }, true)
  window.addEventListener('keyup', function (ev) {
    if (!mv.open) return
    if (window.__luciferCopilot && window.__luciferCopilot.isOpen()) return
    var kc = Number(ev.keyCode || ev.which || 0), key = ev.key || ''
    if (key === 'Escape' || kc === 27 || kc === 461 || kc === 10009 || key === 'GoBack') { try { ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation() } catch (e) { } }
  }, true)

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mvObserve); else mvObserve()
  window.__luciferMultiview = {
    open: mvOpen, close: mvClose, add: mvAdd, addChannel: function (idOrName) { return mvAdd(idOrName, { open: true }) }, addFromGuide: mvAddFromGuide,
    remove: mvRemove, setActive: mvSetActive, toggleFullscreen: mvToggleFullscreen, showHub: function () { mvShowView('hub') }, showGrid: function () { mvShowView('grid') },
    isOpen: function () { return !!mv.open }, view: function () { return mv.view },
    sportsChannels: function () { return mvChannels().filter(function (r) { return !mvBlocked(r.ch) && mvIsSports(r) }).map(function (r) { return { id: r.id, name: r.name } }) },
    _test: { state: function () { return mv }, tiles: function () { return mv.tiles }, activeId: function () { return mv.activeId }, fullscreenId: function () { return mv.fullscreenId }, channels: mvChannels, sports: mvIsSports }
  }
})();
/* LUCIFER_MULTIVIEW_END */
