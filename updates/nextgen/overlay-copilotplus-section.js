/* ------------------------------------------------------------------ *
 *  Next-Gen Extra — Smart Copilot+ Planner
 *  Free on-device Hinglish/English natural-language planner:
 *  “aaj raat 9 baje kya movie hai”, “kal subah 8 baje news” etc. —
 *  parses day/time/genre, queries Smart EPG 2.0 and returns matches.
 *  Deeper AI remains optional BYO via existing Copilot settings.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferCopilotPlus) return
  var S = { lastQuery: '', lastResult: null, busy: false }
  var stats = { queries: 0, matches: 0, reminders: 0, fallbacks: 0 }
  var DAYS = { sunday: 0, sun: 0, somvar: 1, monday: 1, mon: 1, mangalvar: 2, tuesday: 2, tue: 2, budhvar: 3, wednesday: 3, wed: 3, guruvar: 4, thursday: 4, thu: 4, shukravar: 5, friday: 5, fri: 5, shanivar: 6, saturday: 6, sat: 6 }
  var GENRES = [
    { id: 'Sports', rx: /\b(cricket|football|soccer|sports?|khel|kabaddi|tennis|match|matches|ipl|fifa)\b/i },
    { id: 'News', rx: /\b(news|khabar|khabrein|samachar|headlines)\b/i },
    { id: 'Movies', rx: /\b(movie|movies|film|films|picture|cinema|picture\b)\b/i },
    { id: 'Kids', rx: /\b(kids?|cartoon|cartoons|bacch[oe]|bacchon|children|baby)\b/i },
    { id: 'Music', rx: /\b(music|songs?|gaana|gane|gaane)\b/i },
    { id: 'Devotional', rx: /\b(bhakti|devotional|mandir|puja|aarti|god)\b/i },
    { id: 'Entertainment', rx: /\b(comedy|serial|drama|entertainment|show|shows|natak)\b/i },
  ]
  function dayStart(day) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (Number(day) || 0)); return d.getTime() }
  function parseQuery(text) {
    var raw = String(text == null ? '' : text).trim(), q = raw.toLowerCase(), now = new Date()
    var parsed = { raw: raw, day: 0, hour: null, minute: 0, hasTime: false, category: 'All', genres: [], query: q, live: /\b(abhi|right now|live|chal raha|now)\b/i.test(q), weekday: null }
    if (/\b(day after tomorrow|parso|parson)\b/i.test(q)) parsed.day = 2
    else if (/\b(kal|tomorrow)\b/i.test(q)) parsed.day = 1
    else if (/\b(aaj|today|tonight|aaj raat|is raat)\b/i.test(q)) parsed.day = 0
    if (/\b(next\s+)?(weekend)\b/i.test(q)) { var dow = now.getDay(); parsed.day = ((6 - dow) + 7) % 7 || (dow === 6 ? 0 : 6) }
    Object.keys(DAYS).forEach(function (name) { if (new RegExp('\\b' + name + '\\b', 'i').test(q) && parsed.weekday === null) { parsed.weekday = DAYS[name]; parsed.day = ((DAYS[name] - now.getDay()) + 7) % 7; if (parsed.day === 0 && parsed.live === false && /next\s+/.test(q)) parsed.day = 7 } })
    var tm = /\b(\d{1,2})(?::(\d{1,2}))?\s*(am|pm|baje|bje|bajay|o'?clock)?\b/i.exec(q.replace(/(\d{1,2})\s*(am|pm)/ig, '$1 $2'))
    // Prefer explicit "9 baje", "9 pm", "21:00" patterns
    var m1 = /\b(\d{1,2})(?::(\d{1,2}))?\s*(am|pm)\b/i.exec(q)
    var m2 = /\b(\d{1,2})(?::(\d{1,2}))?\s*(baje|bje|bajay)\b/i.exec(q)
    var m3 = /\b(\d{1,2}):(\d{2})\b/.exec(q)
    var use = m1 || m2 || m3
    if (use && !/^\d+$/.test(use[0]) === false ? true : !!use) {
      var h = Number(use[1]), mi = use[2] ? Number(use[2]) : 0, mode = String(use[3] || '').toLowerCase()
      if (isFinite(h) && h >= 0 && h <= 23 && mi >= 0 && mi <= 59) {
        if (/raat|night|tonight|shaam|evening|dopahar|afternoon|subah|morning/.test(q)) {
          if (/raat|night/.test(q) && h < 12) h = h === 12 ? 0 : h + 12
          else if ((/shaam|evening|dopahar|afternoon/.test(q)) && h < 12) h = h + 12
          else if (/subah|morning/.test(q) && h === 12) h = 0
        } else if (mode === 'pm' && h < 12) h += 12
        else if (mode === 'am' && h === 12) h = 0
        else if (mode === 'baje' && h >= 1 && h <= 7) h += 12 // "9 baje" without am/pm → evening default? keep 21 for 1..7 except morning words
        if (/subah|morning/.test(q) && mode === 'baje' && h > 12) h -= 12
        parsed.hour = h; parsed.minute = mi; parsed.hasTime = true
      }
    }
    var cats = []
    GENRES.forEach(function (g) { if (g.rx.test(q)) cats.push(g.id) })
    parsed.genres = cats
    if (cats.length) parsed.category = cats[0]
    var free = q.replace(/\b(aaj|raat|kal|subah|shaam|dopahar|today|tonight|tomorrow|morning|evening|night|kya|hai|hain|what|is|on|at|baje|bje|bajay|am|pm|movie|movies|film|picture|cinema|news|khabar|sports?|cricket|football|cartoon|kids?|bacch\w*|music|songs?|gaana|gane|bhakti|devotional|comedy|serial|drama|show|shows|lagao|dikhao|chalao|please|me|par|ke|ki|ka|for|play|show)\b/ig, ' ').replace(/[^a-z0-9]+/gi, ' ').trim()
    parsed.freeText = free
    parsed.label = (parsed.day === 0 ? 'Today' : parsed.day === 1 ? 'Tomorrow' : 'Day +' + parsed.day) + (parsed.hasTime ? ' · ' + pad(parsed.hour) + ':' + pad(parsed.minute) : '') + (cats.length ? ' · ' + cats.join('/') : '') + (parsed.live ? ' · LIVE now' : '')
    return parsed
  }
  function pad(n) { return (n < 10 ? '0' : '') + n }
  function channelFallback(parsed) {
    var out = []
    try {
      var list = window.__luciferCopilot && typeof window.__luciferCopilot.channels === 'function' ? window.__luciferCopilot.channels() : []
      var rx = parsed.genres.length ? GENRES.filter(function (g) { return parsed.genres.indexOf(g.id) >= 0 })[0].rx : null
      var matched = list.filter(function (c) { return rx ? rx.test(c.name) : (parsed.freeText ? new RegExp(parsed.freeText.split(' ')[0], 'i').test(c.name) : true) })
      if (!matched.length) matched = list.slice(0, 4)
      matched.slice(0, 6).forEach(function (c) { out.push({ title: c.name, channelName: c.name, channelId: c.id, start: 0, end: 0, live: parsed.live || parsed.day === 0, source: 'channel', result: null }) })
    } catch (e) { }
    return out
  }
  function plan(text, opts) {
    opts = opts || {}; var parsed = parseQuery(text); S.lastQuery = parsed.raw; stats.queries++
    var se = window.__luciferSmartEpg2
    if (!se || typeof se.search !== 'function') { var fb0 = finish(parsed, channelFallback(parsed), 'channels'); return Promise.resolve(fb0) }
    var cat = parsed.category === 'Movies' || parsed.category === 'All' || parsed.category === 'Entertainment' ? parsed.category : parsed.category
    if (parsed.category === 'Entertainment' && !parsed.freeText) cat = 'All'
    return Promise.resolve(se.search('', { day: parsed.day, cat: cat, limit: Number(opts.limit) || 20, maxResults: 60 })).then(function (list) {
      var now = Date.now(), target = null, matches = []
      if (parsed.hasTime) target = dayStart(parsed.day) + parsed.hour * 3600000 + parsed.minute * 60000
      ;(list || []).forEach(function (r) {
        if (!r || !r.start) return
        var text2 = String(r.title || '') + ' ' + String(r.desc || '') + ' ' + String(r.channelName || '')
        if (parsed.freeText) {
          var toks = parsed.freeText.split(' ').filter(Boolean); if (toks.length && !toks.some(function (t) { return new RegExp(t, 'i').test(text2) })) return
        }
        if (parsed.genres.length && parsed.genres.indexOf('Movies') >= 0 && !parsed.genres.some(function (g) { return g !== 'Movies' && GENRES.filter(function (x) { return x.id === g })[0].rx.test(text2) })) {
          // Prefer movie-ish programmes / movie channels for “movie” queries
          if (!/movie|film|cinema|picture|entertain|cinema/i.test(text2) && r.cat !== 'Movies' && !/movie|cinema|pix|max|hbo|gold|films?/i.test(r.channelName || '')) return
        }
        if (target != null) {
          var overlap = r.end > target - 15 * 60000 && r.start < target + 90 * 60000
          if (!overlap) {
            // for LIVE intent without explicit time, prefer live programmes
            if (!(parsed.live && r.live)) return
          }
        } else if (parsed.live && !r.live && parsed.day === 0) return
        matches.push(r)
      })
      if (target != null) matches.sort(function (a, b) { var da = a.start <= target && a.end > target ? 0 : Math.abs(a.start - target), db = b.start <= target && b.end > target ? 0 : Math.abs(b.start - target); return da - db })
      matches = matches.slice(0, 8)
      if (!matches.length) { stats.fallbacks++; return finish(parsed, channelFallback(parsed), 'channel_fallback') }
      return finish(parsed, matches, 'epg')
    }).catch(function () { stats.fallbacks++; return finish(parsed, channelFallback(parsed), 'channel_fallback') })
  }
  function finish(parsed, matches, source) {
    stats.matches += matches.length
    var head = '“' + parsed.raw + '” → ' + parsed.label
    var answer = matches.length ? (head + ' · ' + matches.length + ' picks mile (' + (source === 'epg' ? 'EPG' : 'channel') + '): ' + matches.slice(0, 3).map(function (m) { return m.title + (m.channelName ? ' (' + m.channelName + ')' : '') }).join(', ')) : (head + ' · koi match nahi mila')
    var res = { ok: true, parsed: parsed, matches: matches, source: source, answer: answer, at: Date.now() }
    S.lastResult = res; return res
  }
  function playMatch(m) { try { if (m && m.channel) { return window.__luciferSmartEpg2.playResult(m) } var ch = m && m.channelId ? String(m.channelId) : ''; if (!ch && m) ch = String(m.channelId || ''); if (m && m.result) return window.__luciferSmartEpg2.playResult(m.result); if (m && m.channelId) { try { return window.__luciferEpg.openChannel({ id: m.channelId, name: m.channelName }) } catch (e) { } } } catch (e) { } return false }
  function remindMatch(m) { try { if (!m) return false; var item = m.result || (m.channel && m.program ? m : null); if (!item) return false; var ok = window.__luciferSmartEpg2.addReminder(item); if (ok) stats.reminders++; return ok } catch (e) { return false } }
  function copilotInfo() { try { var s = window.__luciferCopilot && typeof window.__luciferCopilot.settings === 'function' ? window.__luciferCopilot.settings() : null; return s ? { ai: !!(s.ai || s.enabled || (s.provider && s.provider !== 'off')), keys: Object.keys(s) } : { available: false } } catch (e) { return { available: false } } }

  NG.definePanel('copilotplus', {
    kicker: 'LUCIFER ASTRAX · SMART COPILOT+ PLANNER', width: '1000px', title: 'Copilot+ Planner',
    lead: 'Free on-device Hinglish/English planner: “aaj raat 9 baje kya movie hai”, “kal subah 8 baje news”, “abhi cricket” — EPG se jawab, reminder + play ek tap me.',
    tabs: function () { return [['plan', '✨ Planner']] },
    body: function (host) {
      var inp = NG.el('input', 'vs-ng-input'); inp.type = 'text'; inp.id = 'ngCpPlusInput'; inp.placeholder = 'Poochhein: “aaj raat 9 baje kya movie hai”…'; inp.value = S.lastQuery || ''; host.appendChild(inp)
      var example = ['aaj raat 9 baje kya movie hai', 'kal subah 8 baje news', 'abhi cricket', 'aaj raat 10 baje sports', 'bacchon ke liye cartoon']
      host.appendChild(NG.chips(example, '', function (q) { inp.value = q; ask(q) }))
      var bar = NG.el('div', 'vs-ng-chiprow')
      bar.appendChild(NG.button('Ask Copilot+ (free planner)', 'pri', function () { ask(inp.value) }))
      bar.appendChild(NG.button('Open Copilot (voice / deeper AI)', '', function () { NG.closePanel(); try { window.__luciferCopilot.open() } catch (e) { } }))
      host.appendChild(bar)
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); ask(inp.value) } })
      var out = NG.el('div', ''); out.id = 'ngCpPlusOut'; host.appendChild(out)
      function ask(q) { q = String(q || '').trim(); if (!q) return; S.busy = true; render(); plan(q).then(function () { S.busy = false; render() }) }
      function render() {
        while (out.firstChild) out.removeChild(out.firstChild)
        var r = S.lastResult
        if (S.busy) { out.appendChild(NG.el('div', 'vs-ng-note', 'Copilot+ soch raha hai…')); return }
        if (!r) { out.appendChild(NG.el('div', 'vs-ng-note', 'Koi query nahi — upar example chip ya apna sawaal likhein.')); return }
        var p = r.parsed
        out.appendChild(NG.el('div', 'vs-ng-hero', r.answer))
        out.appendChild(NG.chips([{ id: 'a', label: (p.day === 0 ? 'Today' : p.day === 1 ? 'Tomorrow' : 'Day +' + p.day) }, { id: 'b', label: p.hasTime ? (pad(p.hour) + ':' + pad(p.minute)) : 'No time' }, { id: 'c', label: p.category }, { id: 'd', label: 'Source: ' + r.source }], '', function () { }))
        ;(r.matches || []).forEach(function (m) {
          var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-cp-match', String(m.channelId || '') + '|' + String(m.start || 0))
          var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', String(m.title || 'Programme') + ' '); if (m.live) t.appendChild(NG.el('span', 'vs-ng-badge bad', 'LIVE')); if (m.catchup) t.appendChild(NG.el('span', 'vs-ng-badge info', 'CATCH-UP')); txt.appendChild(t)
          var desc = String(m.channelName || '') + (m.start ? (' · ' + new Date(m.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' – ' + new Date(m.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : '') + (m.cat ? ' · ' + m.cat : '')
          txt.appendChild(NG.el('div', 'd', desc)); row.appendChild(txt)
          if (((m.result || (m.channel && m.program)) && m.upcoming)) row.appendChild(NG.button('Remind', 'sm', function () { var ok = remindMatch(m); NG.toast(ok ? 'Reminder set' : 'Reminder set nahi hua'); NG.refreshPanel() }))
          row.appendChild(NG.button('Play', 'sm pri', function () { var ok = playMatch(m); if (!ok) NG.toast('Play nahi ho paya'); else NG.closePanel() }))
          out.appendChild(row)
        })
        var info = copilotInfo()
        out.appendChild(NG.el('div', 'vs-ng-note', 'Core planner 100% free + offline hai. Deeper AI optional BYO (Ollama / OpenAI) existing Copilot settings me — default off' + (info.available ? (' · current settings keys: ' + info.keys.join(', ')) : '') + '.'))
      }
      if (S.lastResult) S.busy = false
      if (S.lastResult) render()
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })

  NG.addSettingsRow({ id: 'copilotplus', label: 'Copilot+ Planner', desc: 'Free Hinglish/English time + genre queries answered from EPG (movie/news/sports plan)', value: 'Open', open: function () { NG.openPanel('copilotplus') } })
  NG.register('copilotplus', { id: 'copilotplus', title: 'Copilot+ Planner', tag: 'AI', desc: 'Free local planner for “aaj raat 9 baje kya movie hai” style queries with matches, play + reminder actions.', panel: 'copilotplus', order: 90 })
  NG.refreshHubRow()
  window.__luciferCopilotPlus = {
    open: function () { return NG.openPanel('copilotplus') }, parse: parseQuery, plan: plan, playMatch: playMatch, remindMatch: remindMatch, settingsInfo: copilotInfo, examples: function () { return ['aaj raat 9 baje kya movie hai', 'kal subah 8 baje news', 'abhi cricket', 'aaj raat 10 baje sports', 'bacchon ke liye cartoon'] },
    state: function () { return { lastQuery: S.lastQuery, busy: !!S.busy, last: S.lastResult ? { source: S.lastResult.source, matches: S.lastResult.matches.length, parsed: S.lastResult.parsed } : null, stats: Object.assign({}, stats) } },
  }
})();
