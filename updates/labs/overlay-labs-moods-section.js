/* LUCIFER_LABS_MOODS_BEGIN */
/* Lucifer Labs - Mood Rows (Aaj kya dekhun?) + Mini Player Everywhere. */
;(function () {
  var C = window.__labsCore, LABS = window.__luciferLabs
  if (!C || !LABS) return
  var el = C.el, esc = C.esc

  /* ================================================================== *
   *  MOOD ROWS: Comedy / Thriller / Family / Live Now on Home
   * ================================================================== */
  var MOODS = [
    { id: 'comedy', title: 'Comedy', pill: 'HASI', desc: 'Halka-phulka hasi-mazak', rx: /(^|\s)(comedy|funny|hasi|hasya|majak|majja|sitcom|laugh|laughs|comic|comics|kapil)(\s|$)|comedy central|sab tv|tarang|comedy nights|comedy circus/i, catRx: /comedy|entertainment|movies|general/i, fillRx: /comedy|entertainment|movies|kids|general/i },
    { id: 'thriller', title: 'Thriller', pill: 'SUSPENSE', desc: 'Crime, suspense aur thrill', rx: /(^|\s)(thriller|crime|suspense|mystery|detective|murder|khoon|jasoos|darr|dar|horror|action|mystery)(\s|$)|crime patrol|savdhaan|cid|adalam|star gold|sony max|zee cinema|star movies|hbo|and flix|movies now|b4u|minisode|utv action/i, catRx: /movies|action|thriller|crime|drama|entertainment/i, fillRx: /movies|action|drama|entertainment|general/i },
    { id: 'family', title: 'Family', pill: 'PARIVAR', desc: 'Ghar-parivar ke liye family-safe picks', rx: /(^|\s)(family|parivar|ghar|gharwale|kids|kid|children|cartoon|cartoons|comedy|drama|devotional|bhakti|sanskar|festival)(\s|$)|star plus|zee tv|colors|sony sab|sab tv|star bharat|rishtey|dangal|shemaroo|cartoon network|pogo|nick|disney|hungama|chhota bheem|motu|patlu/i, catRx: /family|kids|devotional|comedy|entertainment|drama|general/i, fillRx: /kids|family|devotional|comedy|entertainment|movies|general/i },
    { id: 'livenow', title: 'Live Now', pill: 'AAJ', desc: 'Abhi TV par chal rahe programmes', live: true, rx: /(^|\s)(live|news|cricket|sports|match|breaking|live now)(\s|$)/i, catRx: /news|sports|entertainment|movies|general/i },
  ]
  function moodById(id) { for (var i = 0; i < MOODS.length; i++) if (MOODS[i].id === id) return MOODS[i]; return null }
  function moodWhy(rec, m) {
    var name = String(rec.name || '').toLowerCase()
    var cat = String(rec.category || '').toLowerCase()
    var prog = rec.program && rec.program.title ? String(rec.program.title).toLowerCase() : ''
    if (m.live) {
      if (!rec.program || !rec.program.title) return null
      var s = 10 + (m.catRx && m.catRx.test(cat) ? 2 : 0) + (m.rx.test(prog) || m.rx.test(name) ? 2 : 0)
      return { score: s, why: String(rec.program.title).slice(0, 42) }
    }
    var sc = 0, why = ''
    if (m.rx.test(name)) { sc += 6; why = m.title }
    if (prog && m.rx.test(prog)) { sc += 8; why = String(rec.program.title).slice(0, 42) }
    if (m.catRx && m.catRx.test(cat)) { sc += 3; if (!why) why = rec.category || m.title }
    if (m.rx.test(cat)) { sc += 4; if (!why) why = m.title }
    return sc > 0 ? { score: sc, why: why } : null
  }
  function moodMatch(rec, moodId) {
    var m = moodById(moodId)
    if (!m) return null
    return moodWhy(rec, m)
  }

  var epgCache = {}
  function epgNow(id) {
    id = String(id)
    var now = Date.now()
    var c = epgCache[id]
    if (c && now - c.at < 15000) return c.val
    var val = null
    try {
      var t = window.__luciferTuner
      if (t && typeof t.nowNext === 'function') {
        var r = t.nowNext(id)
        if (r && r.now && r.now.title) val = { title: String(r.now.title), start: r.now.start, end: r.now.end }
      }
    } catch (e) { val = null }
    epgCache[id] = { at: now, val: val }
    return val
  }
  function inferCategory(name, hint) {
    if (hint) return hint
    name = String(name || '')
    if (/sports|star sports|sony ten|espn|willow|dd sports|ten sports|sports18/i.test(name)) return 'Sports'
    if (/movies?|cinema|hbo|star gold|sony max|and flix|b4u|ktv|goldmines|shemaroo|dangal/i.test(name)) return 'Movies'
    if (/kids|cartoon|pogo|nick|disney|hungama|chhota bheem|motu|patlu/i.test(name)) return 'Kids'
    if (/news|aaj tak|ndtv|republic|news18|abp|india today|zee news|times now/i.test(name)) return 'News'
    if (/music|9xm|9x jalwa|zoom|vh1|b4u music/i.test(name)) return 'Music'
    if (/bhakti|aastha|sanskar|shraddha|sadhna|divya|vedic|devotion/i.test(name)) return 'Devotional'
    if (/comedy|sab tv|tarang/i.test(name)) return 'Comedy'
    return 'Entertainment'
  }
  function collectMoodRecords() {
    var v = window.__v
    if (!v) return []
    var metaById = {}
    try {
      var lib = window.__luciferLibrary
      if (lib && lib._test && typeof lib._test.metas === 'function') {
        var metas = lib._test.metas() || []
        for (var mi = 0; mi < metas.length; mi++) metaById[String(metas[mi].id)] = metas[mi]
      }
    } catch (e) { /* ignore */ }
    var seen = {}, list = [], hintById = {}
    function add(arr, hint) {
      if (!Array.isArray(arr)) return
      for (var i = 0; i < arr.length; i++) {
        var ch = arr[i]
        if (!ch || ch.id == null) continue
        var id = String(ch.id)
        if (hint && !hintById[id]) hintById[id] = hint
        if (seen[id]) continue
        seen[id] = 1
        list.push(ch)
      }
    }
    try { add(v.Catalog && v.Catalog.playableChannels ? v.Catalog.playableChannels() : []) } catch (e) { /* ignore */ }
    try { add(v.Free && v.Free.shown ? v.Free.shown : []) } catch (e) { /* ignore */ }
    try { add(v.Catalog && v.Catalog.freeChannels ? v.Catalog.freeChannels() : []) } catch (e) { /* ignore */ }
    try { add(v.Catalog && v.Catalog.all ? v.Catalog.all : []) } catch (e) { /* ignore */ }
    try {
      var secs = v.homeSections ? v.homeSections() : []
      for (var si = 0; si < secs.length; si++) add(secs[si].list, secs[si].name)
    } catch (e) { /* ignore */ }
    var out = []
    for (var k = 0; k < list.length; k++) {
      var ch = list[k]
      var id2 = String(ch.id)
      var meta = metaById[id2] || null
      var name = String((meta && meta.name) || ch.name || 'Channel')
      var category = (meta && meta.category && meta.category !== 'General' ? meta.category : '') || inferCategory(name, hintById[id2] || ch.category || ch.cat || '')
      var rec = {
        id: id2, name: name, category: String(category || 'Entertainment'),
        language: String((meta && meta.language) || ch.lg || ch.language || ''),
        quality: String((meta && meta.quality) || (/\b(HD|FHD|1080|720)\b/i.test(name) ? 'HD' : 'SD')),
        vod: !!(meta && meta.vod), sources: (meta && meta.sources) || [], ch: ch,
        program: null,
      }
      if (!rec.vod) rec.program = epgNow(id2)
      out.push(rec)
    }
    return out
  }
  function buildMoodRows(records) {
    var out = []
    for (var mi = 0; mi < MOODS.length; mi++) {
      var m = MOODS[mi]
      var scored = []
      for (var ri = 0; ri < records.length; ri++) {
        var rec = records[ri]
        if (m.live && rec.vod) continue
        var w = moodWhy(rec, m)
        if (w) scored.push({ rec: rec, score: w.score, why: w.why, idx: ri })
      }
      scored.sort(function (a, b) { return b.score - a.score || a.idx - b.idx })
      var picked = [], used = {}
      for (var i = 0; i < scored.length && picked.length < 14; i++) { used[scored[i].rec.id] = 1; picked.push({ rec: scored[i].rec, why: scored[i].why, score: scored[i].score }) }
      if (picked.length < 6) {
        for (var fi = 0; fi < records.length && picked.length < 8; fi++) {
          var r2 = records[fi]
          if (used[r2.id]) continue
          if (m.live) {
            if (r2.vod) continue
            used[r2.id] = 1; picked.push({ rec: r2, why: 'Live channel', score: 1 })
          } else if (!r2.vod && m.fillRx && m.fillRx.test(String(r2.category || '') + ' ' + String(r2.name || ''))) {
            used[r2.id] = 1; picked.push({ rec: r2, why: r2.category || 'Pick', score: 1 })
          }
        }
      }
      if (picked.length < 6 && !m.live) {
        for (var ai = 0; ai < records.length && picked.length < 8; ai++) {
          var r3 = records[ai]
          if (used[r3.id] || r3.vod) continue
          used[r3.id] = 1; picked.push({ rec: r3, why: r3.category || 'Pick', score: 1 })
        }
      }
      out.push({ id: m.id, title: m.title, pill: m.pill, desc: m.desc, items: picked })
    }
    return out
  }
  var moodCache = { at: 0, sig: '', rows: null, records: [] }
  function getMoodRows(force) {
    var now = Date.now()
    if (!force && moodCache.rows && now - moodCache.at < 5000) return moodCache.rows
    moodCache.records = collectMoodRecords()
    moodCache.rows = buildMoodRows(moodCache.records)
    moodCache.at = now
    return moodCache.rows
  }
  function rowsPublic(rows) {
    return (rows || []).map(function (r) {
      return { id: r.id, title: r.title, pill: r.pill, channels: r.items.map(function (it) { return { id: it.rec.id, name: it.rec.name, category: it.rec.category, quality: it.rec.quality, why: it.why, program: it.rec.program ? it.rec.program.title : '', score: it.score } }) }
    })
  }
  function gradientFor(id) {
    var x = 0, s = String(id)
    for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0
    x = Math.abs(x)
    var a = x % 360, b = (a + 60 + (x % 90)) % 360
    return 'radial-gradient(ellipse at 28% 30%,hsla(' + a + ',70%,45%,.55),rgba(0,0,0,0) 60%),radial-gradient(ellipse at 78% 70%,hsla(' + b + ',65%,40%,.5),rgba(0,0,0,0) 62%),linear-gradient(135deg,hsl(' + a + ',35%,14%),hsl(' + b + ',40%,9%))'
  }
  var moodWrap = null, moodSig = '', moodTickAt = 0
  function removeMoodWrap() {
    if (moodWrap && moodWrap.parentNode) moodWrap.parentNode.removeChild(moodWrap)
    moodWrap = null; moodSig = ''
  }
  function revealMoodCard(card) {
    try {
      var sec = card.closest('.vs-mood-row'), wrap = card.closest('.vs-mood-wrap')
      if (!sec || !wrap) return
      var strip = sec.querySelector('.vs-mood-strip')
      if (strip) { var x = card.offsetLeft || 0; strip.style.transition = 'transform .2s'; strip.style.transform = 'translateX(' + (-Math.max(0, x - 96 - 400)) + 'px)' }
      var hcol = wrap.closest('.hcol')
      if (hcol) { var y = (wrap.offsetTop || 0) + (sec.offsetTop || 0) + 790; hcol.style.transform = 'translateY(' + (-Math.max(0, y - 150)) + 'px)' }
      var hd = document.querySelector('.screen .header')
      if (hd) { hd.style.opacity = '0'; hd.style.pointerEvents = 'none' }
    } catch (e) { /* ignore */ }
  }
  function openMoodChannel(rowId, chId) {
    var rows = moodCache.rows || getMoodRows(true)
    var row = null
    for (var i = 0; i < rows.length; i++) if (rows[i].id === rowId) row = rows[i]
    if (!row) return false
    var item = null
    for (var j = 0; j < row.items.length; j++) if (row.items[j].rec.id === String(chId)) item = row.items[j]
    if (!item) return false
    var chs = row.items.map(function (x) { return x.rec.ch }).filter(Boolean)
    try {
      var qg = window.__luciferQuickGuide
      if (qg && qg.isOpen && qg.isOpen()) qg.close({ navigating: true })
      window.__v.App.go('player', { id: item.rec.id, chs: chs, list: 'jio', from: { name: 'home', params: {} } })
      return true
    } catch (e) { try { C.toast('Channel open nahi hua') } catch (x) { /* ignore */ } ; return false }
  }
  function renderMoodsNow(force) {
    if (!C.cfg().moodRows) { removeMoodWrap(); return false }
    var screen = document.querySelector('.screen')
    if (!screen || !screen.querySelector('.hscroll') || screen.classList.contains('player')) { removeMoodWrap(); return false }
    if (document.querySelector('.dlg-bg')) return !!moodWrap
    var hcol = screen.querySelector('.hcol')
    if (!hcol) { removeMoodWrap(); return false }
    var rowsHost = null
    for (var i = 0; i < hcol.children.length; i++) {
      var chd = hcol.children[i]
      if (chd.classList && chd.classList.contains('hero')) continue
      if (chd.querySelector && chd.querySelector('.sec')) { rowsHost = chd; break }
    }
    if (!rowsHost) {
      for (var k = 0; k < hcol.children.length; k++) if (hcol.children[k] !== hcol.querySelector('.hero')) { rowsHost = hcol.children[k]; break }
    }
    if (!rowsHost) return false
    var hasAppSec = false
    for (var di = 0; di < rowsHost.children.length; di++) { var dc = rowsHost.children[di]; if (dc.classList && dc.classList.contains('sec') && !dc.classList.contains('vs-mood-row')) { hasAppSec = true; break } }
    if (!hasAppSec) { removeMoodWrap(); return false }
    var rows = getMoodRows(!!force)
    var sig = rows.map(function (r) { return r.id + ':' + r.items.map(function (it) { return it.rec.id + (it.rec.program ? '~' + it.rec.program.title : '') }).join(',') }).join('|')
    if (moodWrap && moodWrap.parentNode === rowsHost && moodSig === sig) return true
    var active = document.activeElement
    var focusedId = active && active.getAttribute ? active.getAttribute('data-labs-mood-ch') : ''
    var focusRow = active && active.getAttribute ? active.getAttribute('data-mood-row') : ''
    if (moodWrap && moodWrap.parentNode) moodWrap.parentNode.removeChild(moodWrap)
    moodWrap = document.createElement('div')
    moodWrap.className = 'vs-mood-wrap'
    moodWrap.innerHTML =
      '<div class="vs-mood-hero"><div><h1>Aaj kya dekhun?</h1><p>Mood ke hisaab se curated rows — Comedy, Thriller, Family aur abhi Live Now.</p></div></div>' +
      '<div class="vs-mood-rows">' + rows.map(function (r) {
        if (!r.items.length) return ''
        return '<div class="vs-mood-row" data-mood-row="' + esc(r.id) + '"><h2>' + esc(r.title) + ' <span class="vs-mood-pill">' + esc(r.pill) + '</span></h2><div class="vs-mood-strip">' + r.items.map(function (it) {
          var rec = it.rec
          var sub = rec.category + (rec.quality ? ' · ' + rec.quality : '')
          var now = rec.program && rec.program.title ? '<div class="vs-mood-now">Now: ' + esc(String(rec.program.title).slice(0, 44)) + '</div>' : ''
          return '<div class="card vs-mood-card" data-f role="button" tabindex="0" data-labs-mood-ch="' + esc(rec.id) + '" data-mood-row="' + esc(r.id) + '" style="background:' + gradientFor(rec.id) + '">' +
            '<div class="shade"></div><div class="tl"><span class="live">LIVE</span></div>' +
            '<div class="vs-mood-why">' + esc(String(it.why || r.title).slice(0, 34)) + '</div>' +
            '<div class="foot"><div class="t"><div class="a1">' + esc(rec.name) + '</div><div class="a2">' + esc(sub) + '</div>' + now + '</div></div></div>'
        }).join('') + '</div></div>'
      }).join('') + '</div>'
    var beforeMood = rowsHost.firstChild
    while (beforeMood && beforeMood.classList && beforeMood.classList.contains('vs-home-disc')) beforeMood = beforeMood.nextSibling
    rowsHost.insertBefore(moodWrap, beforeMood)
    moodSig = sig
    var cards = moodWrap.querySelectorAll('.vs-mood-card')
    for (var c = 0; c < cards.length; c++) {
      ;(function (card) {
        card.addEventListener('vfocus', function () { revealMoodCard(card) })
      })(cards[c])
    }
    if (!moodWrap.__labsClick) {
      moodWrap.__labsClick = true
      moodWrap.addEventListener('click', function (ev) {
        var t = ev.target
        while (t && t !== moodWrap) {
          if (t.getAttribute && t.getAttribute('data-labs-mood-ch')) {
            ev.preventDefault(); ev.stopPropagation()
            openMoodChannel(t.getAttribute('data-mood-row'), t.getAttribute('data-labs-mood-ch'))
            return
          }
          t = t.parentNode
        }
      })
    }
    if (focusedId) {
      var again = moodWrap.querySelector('[data-labs-mood-ch="' + focusedId.replace(/"/g, '') + '"]')
      if (again) setTimeout(function () { C.focusEl(again) }, 20)
    }
    return true
  }
  // Reset the scroll/header when focus moves back to the hero.
  document.addEventListener('vfocus', function (ev) {
    var t = ev.target
    if (!t || !t.closest) return
    if (t.closest('.hero')) {
      var hcol = document.querySelector('.screen .hcol')
      if (hcol) hcol.style.transform = 'translateY(0)'
      var hd = document.querySelector('.screen .header')
      if (hd) { hd.style.opacity = ''; hd.style.pointerEvents = '' }
    }
  }, true)
  C.onTick(function () {
    var now = Date.now()
    if (now - moodTickAt < 700) return
    moodTickAt = now
    try { renderMoodsNow(false) } catch (e) { /* ignore */ }
  })

  window.__luciferMoods = {
    rows: function () { return rowsPublic(getMoodRows(true)) },
    refresh: function () { epgCache = {}; return rowsPublic(getMoodRows(true)) },
    openChannel: openMoodChannel,
    state: function () {
      var rows = moodCache.rows || []
      return { enabled: !!C.cfg().moodRows, injected: !!(moodWrap && moodWrap.parentNode), title: 'Aaj kya dekhun?', rows: rows.map(function (r) { return { id: r.id, title: r.title, count: r.items.length } }) }
    },
    _test: { matchMood: moodMatch, buildRows: buildMoodRows, moodDefs: function () { return MOODS.map(function (m) { return { id: m.id, title: m.title } }) }, render: function () { return renderMoodsNow(true) }, reveal: revealMoodCard, epgClear: function () { epgCache = {} } },
  }
  LABS.moods = window.__luciferMoods

  /* ================================================================== *
   *  MINI PLAYER EVERYWHERE: keep live video in the corner on Guide / Settings / other screens
   * ================================================================== */
  var mini = null
  function findChannel(id) {
    var v = window.__v
    if (!v || !v.Catalog) return null
    var idStr = String(id)
    var pools = []
    try { pools.push(v.Catalog.playableChannels && v.Catalog.playableChannels()) } catch (e) { /* ignore */ }
    try { pools.push(v.Catalog.freeChannels && v.Catalog.freeChannels()) } catch (e) { /* ignore */ }
    try { pools.push(v.Catalog.all) } catch (e) { /* ignore */ }
    try { pools.push(v.Free && v.Free.shown) } catch (e) { /* ignore */ }
    for (var i = 0; i < pools.length; i++) {
      var arr = pools[i]; if (!Array.isArray(arr)) continue
      for (var j = 0; j < arr.length; j++) if (arr[j] && String(arr[j].id) === idStr) return arr[j]
    }
    return null
  }
  function capturePlayer(app) {
    var ch = null
    try { if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') ch = window.__luciferPlayerBridge.current() } catch (e) { ch = null }
    if (!ch) { try { if (app.params && app.params.id != null) ch = findChannel(app.params.id) } catch (e) { /* ignore */ } }
    if (!ch || ch.id == null) return null
    var vid = null
    try { if (window.__luciferPlayerBridge && window.__luciferPlayerBridge.video) vid = window.__luciferPlayerBridge.video } catch (e) { vid = null }
    if (!vid) vid = document.querySelector('.screen.player video')
    if (!vid) return null
    var dur = Number(vid.duration)
    return {
      ch: ch,
      params: app.params ? JSON.parse(JSON.stringify(app.params, function (k, val) { return k === 'chs' ? undefined : val })) : { id: ch.id },
      chs: (app.params && Array.isArray(app.params.chs)) ? app.params.chs.slice() : null,
      position: isFinite(vid.currentTime) ? vid.currentTime : 0,
      duration: isFinite(dur) ? dur : 0,
      live: !isFinite(dur) || dur === 0 || vid.duration === Infinity,
      paused: !!vid.paused,
      muted: !!vid.muted,
      volume: isFinite(vid.volume) ? vid.volume : 1,
    }
  }
  function destroyMini(silent) {
    if (!mini) return
    var m = mini
    mini = null
    try { if (m.player && typeof m.player.stop === 'function') m.player.stop() } catch (e) { /* ignore */ }
    try { if (m.video) { m.video.pause(); m.video.removeAttribute('src'); try { m.video.load() } catch (e) { /* ignore */ } } } catch (e) { /* ignore */ }
    try { if (m.wrap && m.wrap.parentNode) m.wrap.parentNode.removeChild(m.wrap) } catch (e) { /* ignore */ }
    if (!silent) { /* quiet */ }
  }
  function startMini(cap) {
    if (!cap || !cap.ch) return null
    if (!C.cfg().miniEverywhere) return null
    destroyMini(true)
    var wrap = el('div', 'vs-mini vs-labs-mini')
    wrap.setAttribute('data-labs-mini', '1')
    wrap.innerHTML =
      '<video playsinline autoplay preload="auto" muted="' + (cap.muted ? 'muted' : '') + '"></video>' +
      '<div class="vs-mini-bar"><div class="vs-mini-dot"></div><div class="vs-mini-title">' + esc(cap.ch.name || 'Live') + '</div>' +
        '<div class="vs-mini-btn" data-mini-act="restore" role="button" tabindex="0">Restore</div>' +
        '<div class="vs-mini-btn" data-mini-act="close" role="button" tabindex="0" aria-label="Close mini player">✕</div></div>'
    ;(document.body || document.documentElement).appendChild(wrap)
    var video = wrap.querySelector('video')
    var m = { id: String(cap.ch.id), name: String(cap.ch.name || ''), ch: cap.ch, cap: cap, wrap: wrap, video: video, player: null, startedAt: Date.now() }
    mini = m
    wrap.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      var t = ev.target
      while (t && t !== wrap) {
        if (t.getAttribute && t.getAttribute('data-mini-act') === 'restore') { restoreMini(); return }
        if (t.getAttribute && t.getAttribute('data-mini-act') === 'close') { destroyMini(); return }
        t = t.parentNode
      }
      if (ev.target === video) { try { if (video.paused) video.play(); else video.pause() } catch (e) { /* ignore */ } }
    })
    video.addEventListener('error', function () { if (mini === m) { wrap.classList.add('is-error'); try { C.toast('Mini player stream error') } catch (e) { /* ignore */ } } })
    var v = window.__v
    try {
      if (v && typeof v.resolve === 'function' && typeof v.previewPlayer === 'function') {
        Promise.resolve(v.resolve(cap.ch)).then(function (info) {
          if (mini !== m) return
          try {
            m.player = v.previewPlayer(video)
            if (m.player && typeof m.player.load === 'function') m.player.load(cap.ch, info)
            if (cap.position > 1 && !cap.live) {
              var seekOnce = function () { try { if (isFinite(video.duration) && video.duration > 0) video.currentTime = Math.min(cap.position, Math.max(0, video.duration - 1)) } catch (e) { /* ignore */ } }
              if (video.readyState >= 1) seekOnce(); else video.addEventListener('loadedmetadata', seekOnce, { once: true })
            }
            if (cap.volume >= 0 && cap.volume <= 1) { try { video.volume = cap.volume } catch (e) { /* ignore */ } }
            if (!cap.paused) {
              var pr = video.play()
              if (pr && pr.catch) pr.catch(function () { try { video.muted = true; video.play().catch(function () { /* ignore */ }) } catch (e) { /* ignore */ } })
            } else { video.pause() }
          } catch (e) { /* ignore */ }
        }).catch(function () { /* ignore */ })
      } else {
        video.src = String(cap.ch.url || '')
        if (!cap.paused) video.play().catch(function () { /* ignore */ })
      }
    } catch (e) { /* ignore */ }
    return m
  }
  function restoreMini() {
    if (!mini) return false
    var m = mini
    var params = m.cap && m.cap.params ? JSON.parse(JSON.stringify(m.cap.params)) : { id: m.id }
    params.id = m.id
    if (m.cap && Array.isArray(m.cap.chs)) params.chs = m.cap.chs.slice()
    destroyMini(true)
    try { window.__v.App.go('player', params); return true } catch (e) { return false }
  }
  // Mini Player Everywhere targets browsing screens (Guide / Settings and settings sub-screens), not Home.
  var MINI_TARGETS = { settings: 1, guide: 1, favs: 1, search: 1, vstvpro: 1, vschameleon: 1, vsfamily: 1, vslabs: 1, vsparental: 1 }
  function installMiniHook(app) {
    if (!app || app.__labsMiniHooked) return
    app.__labsMiniHooked = true
    var orig = app.go
    app.go = function (name, params) {
      var prevName = app.name, prevParams = app.params
      var cap = null
      if (prevName === 'player' && name !== 'player') { try { cap = capturePlayer(app) } catch (e) { cap = null } }
      var ret = orig.apply(this, arguments)
      try {
        if (name === 'player' && app.name === 'player') destroyMini(true)
        else if (cap && app.name !== 'player' && C.cfg().miniEverywhere && !C.parentalLocked() && MINI_TARGETS[app.name]) startMini(cap)
        else if (mini && app.name === 'home') destroyMini(true)
      } catch (e) { /* ignore */ }
      return ret
    }
  }
  C.whenApp(installMiniHook)
  function onMiniKey(ev) {
    if (!mini || !ev || C.hasModal() || C.parentalLocked()) return
    if (C.isTyping(ev)) return
    try { if (window.__luciferQuickGuideActive || (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen && window.__luciferQuickGuide.isOpen())) return } catch (e) { /* ignore */ }
    var app = window.__v && window.__v.App
    if (!app || app.name === 'player') return
    // Only restore on the main Settings screen, and never steal Back from another overlay/dialog.
    if (app.name !== 'settings' || !document.querySelector('.set-main') || document.querySelector('.dlg-bg') || document.querySelector('.vs-p1-safe') || document.querySelector('.vs-appearance-screen')) return
    if (C.isBackKey(ev)) {
      try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
      restoreMini()
    }
  }
  window.addEventListener('keydown', onMiniKey, true)
  C.onTick(function () {
    if (mini && (!C.cfg().miniEverywhere || C.parentalLocked())) destroyMini(true)
    if (mini) {
      var app = window.__v && window.__v.App
      if (app && app.name === 'player' && !window.__luciferQuickGuideActive) destroyMini(true)
    }
  })

  window.__luciferMini = {
    state: function () {
      return mini ? { active: true, id: mini.id, name: mini.name, paused: mini.video ? !!mini.video.paused : true, readyState: mini.video ? mini.video.readyState : 0, currentTime: mini.video ? Number(mini.video.currentTime || 0) : 0, hasPlayer: !!mini.player, video: mini.video } : { active: false }
    },
    restore: restoreMini,
    close: function () { destroyMini(true); return true },
    _test: { capture: function () { return capturePlayer(window.__v.App) }, start: startMini },
  }
  LABS.mini = window.__luciferMini
})();
/* LUCIFER_LABS_MOODS_END */
