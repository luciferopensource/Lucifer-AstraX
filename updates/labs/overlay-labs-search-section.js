/* LUCIFER_LABS_SEARCH_BEGIN */
/* Lucifer Labs - Universal Search 3.0: natural language + voice queries ("family ko comedy", "aaj ka cricket")
 * across channels, EPG now/next and VOD sources, with an inline Universal Search panel. */
;(function () {
  var C = window.__labsCore, LABS = window.__luciferLabs
  if (!C || !LABS) return
  var esc = C.esc
  var GENRES = [
    { id: 'comedy', label: 'Comedy', rx: /(^|\s)(comedy|funny|hasi|hasya|majak|majja|laugh|laughs|comic|comics|sitcom)(\s|$)|comedy central|sab tv|tarang|comedy nights|kapil/i },
    { id: 'thriller', label: 'Thriller', rx: /(^|\s)(thriller|crime|suspense|mystery|detective|murder|khoon|jasoos|darr|horror)(\s|$)|crime patrol|savdhaan|\bcid\b|adalam|star gold|sony max|zee cinema|star movies|hbo|and flix|minisode|utv action/i },
    { id: 'family', label: 'Family', rx: /(^|\s)(family|parivar|ghar|gharwale|kids|kid|children|cartoon|cartoons|comedy|drama|devotional|bhakti|sanskar|festival)(\s|$)|star plus|zee tv|colors|sony sab|sab tv|star bharat|rishtey|dangal|shemaroo|cartoon network|pogo|nick|disney|hungama|chhota bheem|motu|patlu/i },
    { id: 'kids', label: 'Kids', rx: /(^|\s)(kids|kid|children|cartoon|cartoons|toon|animation|anime|bacche|bacchon|bachchon)(\s|$)|cartoon network|pogo|nick|disney|hungama|chhota bheem|motu|patlu|doraemon|pokemon|shin chan|ben 10/i },
    { id: 'action', label: 'Action', rx: /(^|\s)(action|fight|masala|dhamaka)(\s|$)|utv action|star gold|sony max|and pictures|zee cinema|star movies|hbo/i },
    { id: 'romance', label: 'Romance', rx: /(^|\s)(romance|romantic|love|pyaar|pyar|ishq)(\s|$)|star gold romance|romedy|zee bollywood|colors cineplex|sony wah/i },
    { id: 'drama', label: 'Drama', rx: /(^|\s)(drama|emotional|kahani|story)(\s|$)|star plus|zee tv|sony entertainment|colors|star bharat|dangal|shemaroo|rishtey|and tv/i },
    { id: 'horror', label: 'Horror', rx: /(^|\s)(horror|bhooth|bhoot|darawana|haunted)(\s|$)|star gold thrills|utv action|zee cinema|star movies|hbo/i },
    { id: 'devotional', label: 'Devotional', rx: /(^|\s)(bhakti|bhajan|devotional|mandir|god|aarti|spiritual)(\s|$)|aastha|sanskar|shraddha|sadhna|divya|jinvani|vedic|peace of mind|bhaithak/i },
    { id: 'music', label: 'Music', rx: /(^|\s)(music|songs?|gaana|gana|remix)(\s|$)|9xm|9x jalwa|zoom|vh1|b4u music|mastiii|music india|dil se/i },
    { id: 'news', label: 'News', rx: /(^|\s)(news|khabar|khabrein|samachar|headlines)(\s|$)|aaj tak|ndtv|republic|times now|news18|abp|india today|zee news|india tv|tv9|news24|wion|al jazeera|bbc|cnn/i },
    { id: 'sports', label: 'Sports', rx: /(^|\s)(sports?|cricket|football|soccer|tennis|kabaddi|khel|match|league)(\s|$)|star sports|sony sports|sony ten|espn|willow|eurosport|dd sports|sports18|ten sports|1sports|premier sports|fifa|nba/i },
    { id: 'movies', label: 'Movies', rx: /(^|\s)(movies?|film|films|cinema|picture|bollywood|hollywood)(\s|$)|star gold|sony max|b4u movies|b4u kadak|zee cinema|zee bollywood|and flix|and prive|and pictures|hbo|star movies|movies now|goldmines|shemaroo|dangal|wow cinema/i },
  ]
  var GENRE_RX = {}
  GENRES.forEach(function (g) { GENRE_RX[g.id] = g.rx })
  var GENRE_LABEL = {}
  GENRES.forEach(function (g) { GENRE_LABEL[g.id] = g.label })
  var AUDIENCE_RX = [
    { id: 'family', rx: /(^|\s)(family|parivar|gharwale|ghar ke|family ke|for family)(\s|$)/ },
    { id: 'kids', rx: /(^|\s)(kids|kid|children|bacche|bacchon|bachchon|cartoon)(\s|$)/ },
  ]
  var LANG_RX = /\b(hindi|english|tamil|telugu|bengali|marathi|punjabi|gujarati|kannada|malayalam|urdu)\b/
  var LIVE_RX = /(^|\s)(aaj|today|abhi|now|live|right now|on air|running|chal raha|chal rahi|current)(\s|$)/
  var COMMAND_RX = /(^|\s)(dikhao|dikha|chalao|chala|lagao|laga|dekhun|dekhna|dekhne|ko|ke|liye|for|play|show|watch|open|put|start)(\s|$)/
  var STOP = { ko: 1, ke: 1, ki: 1, ka: 1, liye: 1, dikhao: 1, dikha: 1, chalao: 1, chala: 1, lagao: 1, laga: 1, dekhun: 1, dekhna: 1, dekhne: 1, please: 1, kuch: 1, kya: 1, de: 1, do: 1, wala: 1, wali: 1, for: 1, me: 1, mein: 1, par: 1, se: 1, on: 1, some: 1, good: 1, best: 1, show: 1, shows: 1, play: 1, watch: 1, open: 1, put: 1, start: 1, i: 1, want: 1, to: 1, the: 1, a: 1, an: 1, and: 1, aur: 1, ya: 1, with: 1, aaj: 1, today: 1, abhi: 1, now: 1, live: 1, right: 1, running: 1, current: 1, family: 1, kids: 1, kid: 1, comedy: 1, funny: 1, thriller: 1, suspense: 1, cricket: 0, football: 0 }
  var TOPIC_WORDS = { cricket: 1, football: 1, soccer: 1, tennis: 1, kabaddi: 1 }

  function parse(query) {
    var q = String(query == null ? '' : query).toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim()
    var out = { query: String(query == null ? '' : query), norm: q, genres: [], audiences: [], live: false, language: '', keywords: [], nl: false, interpreted: false, label: '', tags: [] }
    if (!q) { out.label = 'Search'; return out }
    var seen = {}
    AUDIENCE_RX.forEach(function (a) {
      if (a.rx.test(q) && !seen[a.id]) { seen[a.id] = 1; out.audiences.push(a.id); out.tags.push(a.id === 'family' ? 'Family' : 'Kids'); out.genres.push(a.id) }
    })
    GENRES.forEach(function (g) {
      if (g.id === 'family' || g.id === 'kids') return // covered by audiences for query intent
      if (g.rx.test(q) && !seen[g.id]) { seen[g.id] = 1; out.genres.push(g.id); out.tags.push(g.label) }
    })
    out.live = LIVE_RX.test(q)
    var lm = LANG_RX.exec(q)
    if (lm) out.language = lm[1]
    var toks = q.split(' ').filter(Boolean)
    toks.forEach(function (t) {
      if (STOP[t] === 1) return
      if (TOPIC_WORDS[t]) { out.keywords.push(t); if (!seen.sports) { seen.sports = 1; out.genres.push('sports') } return }
      if (seen[t]) return
      if (t.length < 3) return
      if (out.language === t) return
      if (seen[t]) return
      // genre labels already captured; skip plain genre words
      for (var i = 0; i < GENRES.length; i++) if (GENRES[i].id === t) return
      out.keywords.push(t)
    })
    out.keywords = out.keywords.filter(function (v, i, a) { return a.indexOf(v) === i })
    var naturalVerb = COMMAND_RX.test(q)
    out.nl = !!(out.genres.length || out.live || out.language || naturalVerb || out.keywords.length && out.audiences.length)
    out.interpreted = out.nl
    var labels = []
    if (out.live) labels.push('Live now')
    if (out.language) labels.push(out.language.charAt(0).toUpperCase() + out.language.slice(1))
    if (out.audiences.indexOf('family') >= 0) labels.push('Family')
    if (out.audiences.indexOf('kids') >= 0) labels.push(out.kids = 'Kids')
    var cricket = out.keywords.indexOf('cricket') >= 0, football = out.keywords.indexOf('football') >= 0 || out.keywords.indexOf('soccer') >= 0
    out.genres.forEach(function (g) {
      if (g === 'sports' && cricket) { labels.push('Cricket') }
      else if (g === 'sports' && football) { labels.push('Football') }
      else if (g === 'family' || g === 'kids') { /* already in labels */ }
      else labels.push(GENRE_LABEL[g] || g)
    })
    out.keywords.forEach(function (k) { if (!TOPIC_WORDS[k] && out.genres.length === 0 && out.audiences.length === 0) labels.push(k.charAt(0).toUpperCase() + k.slice(1)) })
    out.label = labels.join(' · ') || out.keywords.slice(0, 2).join(' ')
    if (!out.label) out.label = 'Search'
    return out
  }

  function recHay(rec) { return String(rec.name || '') + ' ' + String(rec.category || '') + ' ' + String(rec.language || '') }
  function recProg(rec) { return rec.program && rec.program.title ? String(rec.program.title) : '' }
  function scoreRecord(rec, p) {
    if (!rec) return null
    if (p.live && rec.vod) return null
    var name = String(rec.name || '').toLowerCase(), cat = String(rec.category || '').toLowerCase(), lang = String(rec.language || '').toLowerCase()
    var prog = recProg(rec).toLowerCase()
    var hay = name + ' ' + cat + ' ' + lang + ' ' + prog
    var sc = 0, genreHit = 0, firstWhy = ''
    if (p.live) {
      if (rec.program && rec.program.title) { sc += 6; firstWhy = recProg(rec).slice(0, 40) } else sc += 1
    }
    if (p.language) {
      if (lang === p.language) sc += 5; else if (hay.indexOf(p.language) >= 0) sc += 3
    }
    for (var gi = 0; gi < p.genres.length; gi++) {
      var gid = p.genres[gi], rx = GENRE_RX[gid]; if (!rx) continue
      if (rx.test(hay)) { genreHit++; sc += 5; if (prog && rx.test(prog)) sc += 3; if (!firstWhy) firstWhy = GENRE_LABEL[gid] || gid }
    }
    if (p.genres.length && !genreHit && !p.keywords.length) return null
    var kwHit = 0
    for (var ki = 0; ki < p.keywords.length; ki++) {
      var kw = p.keywords[ki], hit = 0
      if (prog && prog.indexOf(kw) >= 0) { hit += 6; if (!firstWhy) firstWhy = recProg(rec).slice(0, 40) }
      if (name.indexOf(kw) >= 0) { hit += 5; if (!firstWhy) firstWhy = String(rec.name || '').slice(0, 40) }
      if (!hit && cat.indexOf(kw) >= 0) hit += 2
      if (!hit && lang.indexOf(kw) >= 0) hit += 1
      if (hit) { kwHit++; sc += hit }
    }
    if (p.genres.length && !genreHit && !kwHit) return null
    if (!p.genres.length && p.keywords.length && !kwHit) return null
    if (sc <= 0) return null
    if (!firstWhy) firstWhy = p.live ? 'Live TV' : (rec.category || p.label || 'Match')
    return { score: sc, why: firstWhy }
  }
  function runOnRecords(records, p) {
    var out = []
    for (var i = 0; i < records.length; i++) {
      var rec = records[i]
      if (!rec || rec.hidden || rec.blocked) continue
      var r = scoreRecord(rec, p)
      if (r) out.push({ rec: rec, score: r.score, why: r.why, idx: i })
    }
    out.sort(function (a, b) { return b.score - a.score || a.idx - b.idx })
    return out.map(function (x) {
      var rec = x.rec
      return {
        id: String(rec.id), name: String(rec.name || 'Channel'), category: String(rec.category || 'General'), language: String(rec.language || ''),
        quality: String(rec.quality || ''), vod: !!rec.vod, sources: rec.sources || [], program: rec.program || null,
        score: x.score, why: x.why, ch: rec.ch || null,
      }
    })
  }

  var epgCache = {}
  function epgNow(id) {
    id = String(id); var now = Date.now(); var c = epgCache[id]
    if (c && now - c.at < 12000) return c.val
    var val = null
    try { var t = window.__luciferTuner; if (t && t.nowNext) { var r = t.nowNext(id); if (r && r.now && r.now.title) val = { title: String(r.now.title), start: r.now.start, end: r.now.end } } } catch (e) { val = null }
    epgCache[id] = { at: now, val: val }
    return val
  }
  function collectRecords() {
    var v = window.__v; if (!v) return []
    var chMap = {}
    function scan(arr) { if (!Array.isArray(arr)) return; for (var i = 0; i < arr.length; i++) { var ch = arr[i]; if (ch && ch.id != null) chMap[String(ch.id)] = ch } }
    try { scan(v.Catalog && v.Catalog.playableChannels && v.Catalog.playableChannels()) } catch (e) { /* ignore */ }
    try { scan(v.Free && v.Free.shown) } catch (e) { /* ignore */ }
    try { scan(v.Catalog && v.Catalog.freeChannels && v.Catalog.freeChannels()) } catch (e) { /* ignore */ }
    try { scan(v.Catalog && v.Catalog.all) } catch (e) { /* ignore */ }
    try { var secs = v.homeSections ? v.homeSections() : []; for (var s = 0; s < secs.length; s++) scan(secs[s].list) } catch (e) { /* ignore */ }
    var metas = []
    try { var lib = window.__luciferLibrary; if (lib && lib._test && lib._test.metas) metas = lib._test.metas() || [] } catch (e) { metas = [] }
    var out = []
    if (metas.length) {
      for (var m = 0; m < metas.length; m++) {
        var mm = metas[m]; var id = String(mm.id); var ch = chMap[id] || null
        var rec = { id: id, name: mm.name, category: mm.category, language: mm.language, quality: mm.quality, vod: !!mm.vod, sources: mm.sources || [], blocked: !!mm.blocked, hidden: !!mm.hidden, ch: ch, program: null }
        if (!rec.vod) rec.program = epgNow(id)
        out.push(rec)
      }
      return out
    }
    Object.keys(chMap).forEach(function (id) {
      var ch = chMap[id], name = String(ch.name || 'Channel')
      var cat = (ch.category || ch.cat || 'Entertainment')
      var rec2 = { id: id, name: name, category: cat, language: String(ch.lg || ch.language || ''), quality: /\bHD\b|1080|720/i.test(name) ? 'HD' : 'SD', vod: false, sources: [], ch: ch, program: epgNow(id) }
      out.push(rec2)
    })
    return out
  }
  var searchCache = { q: '', at: 0, res: null, parsed: null }
  function search(query, opts) {
    var parsed = parse(query)
    var records = opts && Array.isArray(opts.records) ? opts.records : collectRecords()
    var results = runOnRecords(records, parsed)
    return { parsed: parsed, results: results.slice(0, 24), total: results.length, recordCount: records.length }
  }

  /* ---------------- UI panel inside Powerful Search ---------------- */
  var lastUi = { q: '', results: null, parsed: null, at: 0 }
  var SUGGESTIONS = ['family ko comedy', 'aaj ka cricket', 'thriller suspense', 'kids cartoon']
  var us3Timer = 0
  function findSearchRoot() { return document.querySelector('.screen.vs-search-screen') || document.querySelector('.vs-search-screen') }
  function removeUs3Panel() { var p = document.getElementById('vsUs3Panel'); if (p && p.parentNode) p.parentNode.removeChild(p) }
  function removeUs3Hints() { var p = document.getElementById('vsUs3Hints'); if (p && p.parentNode) p.parentNode.removeChild(p) }
  function applyInput(text) {
    var inp = document.getElementById('vsScInput'); if (!inp) return false
    inp.value = String(text == null ? '' : text).slice(0, 80)
    try { inp.dispatchEvent(new Event('input', { bubbles: true })) } catch (e) { /* ignore */ }
    return true
  }
  function ensureHints(root) {
    var head = root.querySelector('.vs-sc-head'); if (!head) return null
    var box = document.getElementById('vsUs3Hints')
    if (!box) {
      box = C.el('div', 'vs-us3-hints'); box.id = 'vsUs3Hints'
      box.innerHTML = '<span>Universal Search 3.0:</span>' + SUGGESTIONS.map(function (s) {
        return '<button type="button" class="vs-us3-chip" data-f role="button" data-us3-q="' + esc(s) + '" data-us3-key="q:' + esc(s) + '">' + esc(s) + '</button>'
      }).join('') + '<button type="button" class="vs-us3-chip" data-f role="button" data-us3-key="voice" id="vsUs3Voice">🎤 Voice</button>'
      head.appendChild(box)
      box.addEventListener('click', function (ev) {
        var t = ev.target
        while (t && t !== box) {
          if (t.getAttribute) {
            if (t.id === 'vsUs3Voice') { ev.preventDefault(); ev.stopPropagation(); voiceStart(); return }
            if (t.getAttribute('data-us3-q')) { ev.preventDefault(); ev.stopPropagation(); applyInput(t.getAttribute('data-us3-q')); setTimeout(function () { updateUi(true) }, 20); return }
          }
          t = t.parentNode
        }
      })
    }
    return box
  }
  function panelHtml(data, q) {
    var parsed = data.parsed
    var res = data.results
    var cards = res.slice(0, 12).map(function (r) {
      var meta = r.category + (r.language ? ' · ' + r.language : '') + (r.quality ? ' · ' + r.quality : '')
      var now = r.program && r.program.title ? '<div class="vs-us3-now">LIVE · Now: ' + esc(String(r.program.title).slice(0, 44)) + '</div>' : ''
      return '<div class="vs-us3-card" data-f role="button" tabindex="0" data-us3-id="' + esc(r.id) + '">' +
        '<div class="vs-us3-name">' + esc(r.name) + '</div><div class="vs-us3-meta">' + esc(meta) + '</div>' + now +
        '<span class="vs-us3-why">' + esc(String(r.why || parsed.label).slice(0, 30)) + '</span></div>'
    }).join('')
    return '<div class="vs-us3-head"><span class="vs-us3-title">Universal Search 3.0</span><span class="vs-us3-interp">' + esc(parsed.label || 'Search') + '</span>' +
      '<span class="vs-us3-sub">' + data.total + ' match' + (data.total === 1 ? '' : 'es') + ' · channels, EPG & VOD sources</span></div>' +
      (res.length ? '<div class="vs-us3-grid">' + cards + '</div>' : '<div class="vs-us3-empty">Is mood ke liye koi channel ya programme nahi mila — thoda alag likhkar dekhein.</div>')
  }
  function updateUi(force) {
    var cfg = LABS.getConfig()
    var root = findSearchRoot()
    if (!cfg.search3 || !root) { removeUs3Panel(); removeUs3Hints(); return false }
    ensureHints(root)
    var inp = root.querySelector('#vsScInput')
    var q = inp ? String(inp.value || '').trim() : ''
    var parsed = parse(q)
    if (!parsed.nl) {
      removeUs3Panel()
      lastUi = { q: q, results: null, parsed: parsed, at: Date.now() }
      return false
    }
    var data
    if (!force && lastUi.q === q && lastUi.results && Date.now() - lastUi.at < 2500) data = { parsed: lastUi.parsed, results: lastUi.results, total: lastUi.total }
    else { var r = search(q); data = { parsed: r.parsed, results: r.results, total: r.total }; lastUi = { q: q, results: r.results, total: r.total, parsed: r.parsed, at: Date.now() } }
    var panel = document.getElementById('vsUs3Panel')
    if (!panel) {
      panel = C.el('div', 'vs-us3-panel'); panel.id = 'vsUs3Panel'
      var resEl = root.querySelector('.vs-sc-results')
      if (resEl && resEl.parentNode) resEl.parentNode.insertBefore(panel, resEl); else root.appendChild(panel)
      panel.addEventListener('click', function (ev) {
        var t = ev.target
        while (t && t !== panel) {
          if (t.getAttribute && t.getAttribute('data-us3-id')) { ev.preventDefault(); ev.stopPropagation(); openResult(t.getAttribute('data-us3-id')); return }
          t = t.parentNode
        }
      })
    }
    var html = panelHtml(data, q)
    if (panel.__html !== html) { panel.innerHTML = html; panel.__html = html }
    return true
  }
  function scheduleUi(force) { clearTimeout(us3Timer); us3Timer = setTimeout(function () { try { updateUi(!!force) } catch (e) { /* ignore */ } }, 30) }
  function openResult(id) {
    id = String(id)
    var results = lastUi.results || []
    var target = null, chs = []
    for (var i = 0; i < results.length; i++) { if (results[i].id === id) target = results[i]; if (results[i].ch) chs.push(results[i].ch) }
    if (!target) return false
    if (!target.ch) return false
    if (chs.indexOf(target.ch) < 0) chs.unshift(target.ch)
    try {
      if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen && window.__luciferQuickGuide.isOpen()) window.__luciferQuickGuide.close({ navigating: true })
      window.__v.App.go('player', { id: id, chs: chs, list: 'jio', from: { name: 'search', params: { q: lastUi.q || '' } } })
      return true
    } catch (e) { return false }
  }
  function voiceStart() {
    if (window.AndroidTV && typeof window.AndroidTV.startVoiceSearch === 'function') {
      try { window.AndroidTV.startVoiceSearch(); C.toast('Listening… boliye'); return { ok: true, via: 'androidtv' } } catch (e) { /* ignore */ }
    }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) { C.toast('Mic is device par available nahi hai — phone remote voice ya type karein'); return { ok: false, error: 'no_speech' } }
    try {
      var rec = new SR()
      rec.lang = 'en-IN'; rec.interimResults = false; rec.maxAlternatives = 1
      rec.onresult = function (ev) { var text = ''; try { text = ev.results[0][0].transcript || '' } catch (e) { /* ignore */ } if (text) voiceResult(text) }
      rec.onerror = function () { C.toast('Voice sunai nahi diya — dobara try karein') }
      rec.start()
      C.toast('Listening… boliye')
      return { ok: true, via: 'speech' }
    } catch (e) { return { ok: false, error: String(e && e.message || e) } }
  }
  function voiceResult(text) {
    text = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
    if (!text) return false
    try { if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen && window.__luciferQuickGuide.isOpen()) window.__luciferQuickGuide.close({ navigating: true }) } catch (e) { /* ignore */ }
    try { window.__v.App.go('search', { q: text, voice: true }) } catch (e) { return false }
    setTimeout(function () { applyInput(text); updateUi(true) }, 70)
    return true
  }
  // Wrap the shared voice bridge so Android TV / phone-mic voices also land in Universal Search 3.0.
  ;(function () {
    var prev = window.__luciferVoiceResult
    window.__luciferVoiceResult = function (text) {
      var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
      if (!t) return
      var cp = window.__luciferCopilot
      var cpOpen = !!(cp && cp.isOpen && cp.isOpen())
      if (typeof prev === 'function') { try { prev(t) } catch (e) { /* ignore */ } }
      if (!cpOpen && LABS.getConfig().search3) {
        setTimeout(function () {
          try {
            if (window.__v && window.__v.App && window.__v.App.name === 'search') { applyInput(t); updateUi(true) }
          } catch (e) { /* ignore */ }
        }, 140)
      }
    }
  })()
  document.addEventListener('input', function (ev) {
    if (ev && ev.target && ev.target.id === 'vsScInput') { try { scheduleUi(false) } catch (e) { /* ignore */ } }
  }, true)
  C.onTick(function () {
    var app = window.__v && window.__v.App
    if (app && app.name === 'search') { if (Date.now() - lastUi.at > 1500) updateUi(false) }
    else {
      var panel = document.getElementById('vsUs3Panel'); if (panel && panel.parentNode) panel.parentNode.removeChild(panel)
      var hints = document.getElementById('vsUs3Hints'); if (hints && hints.parentNode) hints.parentNode.removeChild(hints)
    }
  })
  window.__luciferSearch3 = {
    parse: parse,
    search: search,
    open: openResult,
    applyInput: applyInput,
    voiceStart: voiceStart,
    voiceResult: voiceResult,
    updateUi: updateUi,
    suggestions: SUGGESTIONS.slice(),
    state: function () { return { q: lastUi.q, parsed: lastUi.parsed, results: lastUi.results ? lastUi.results.length : 0, panel: !!document.getElementById('vsUs3Panel'), hints: !!document.getElementById('vsUs3Hints'), label: lastUi.parsed ? lastUi.parsed.label : '' } },
    _test: { scoreRecord: scoreRecord, runOnRecords: runOnRecords, cleanEpgCache: function () { epgCache = {} } },
  }
  LABS.search3 = window.__luciferSearch3
})();
/* LUCIFER_LABS_SEARCH_END */
