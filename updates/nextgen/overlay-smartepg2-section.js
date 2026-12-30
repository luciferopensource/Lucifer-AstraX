/* ------------------------------------------------------------------ *
 *  Next-Gen #3 — Smart EPG 2.0
 *  7-day programme search with category chips, Prime Time planner,
 *  reminder conflict detection, auto-switch toggle and catch-up hints.
 *  Uses the existing EPG engine (window.__luciferEpg) for data.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferSmartEpg2) return
  var NS = 'smartepg2', DAY_COUNT = 7, MAX_CHANNELS = 64
  var CATS = ['All', 'Sports', 'News', 'Movies', 'Kids', 'Music', 'Entertainment', 'Religious', 'Knowledge']
  var state = Object.assign({ q: '', cat: 'All', day: 0, results: [], prime: [], loading: false, lastTab: 'search', lastQuery: '', lastMs: 0 }, NG.load(NS, {}))
  if (CATS.indexOf(state.cat) < 0) state.cat = 'All'
  if (typeof state.day !== 'number' || state.day < 0 || state.day >= DAY_COUNT) state.day = 0
  var cache = {}, remindersCache = null, stats = { searches: 0, primes: 0, remindersAdded: 0, conflicts: 0 }

  function api() { return window.__luciferEpg || null }
  function channels() { try { var a = api(); return a && typeof a.channels === 'function' ? (a.channels() || []) : [] } catch (e) { return [] } }
  function epgId(ch) { try { return String(window.__luciferEpgId ? window.__luciferEpgId(ch) : (ch && (ch.tvgId || ch.id)) || '') } catch (e) { return '' } }
  function dayStart(day) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (Number(day) || 0)); return d.getTime() }
  var WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  function dayLabel(day) {
    day = Number(day) || 0
    if (day === 0) return 'Today'
    if (day === 1) return 'Tomorrow'
    var d = new Date(dayStart(day)); return WEEK[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1)
  }
  function days() { var out = []; for (var i = 0; i < DAY_COUNT; i++) out.push({ id: i, label: dayLabel(i) }); return out }
  function fmtTime(ms) { try { var d = new Date(ms), h = d.getHours(), m = d.getMinutes(), ap = h >= 12 ? 'pm' : 'am'; h = h % 12; if (!h) h = 12; return h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap } catch (e) { return '' } }
  function clean(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim() }
  function metaCat(ch) {
    var c = ''
    try { var m = window.__v && typeof window.__v.channelMeta === 'function' ? window.__v.channelMeta(ch) : null; if (m && m.cat) c = String(m.cat) } catch (e) { }
    if (!c) c = String(ch && (ch.category || ch.cat || ch.group) || '')
    if (!c) { try { var n = String(ch && ch.name || ''); if (/sport|star sports|espn|sony ten|willow|cricket|football/i.test(n)) c = 'Sports'; else if (/news|aaj tak|ndtv|republic|india today|bbc|cnn/i.test(n)) c = 'News'; else if (/movie|cinema|hbo|star movies|sony pix|max/i.test(n)) c = 'Movies'; } catch (e) { } }
    return c || 'General'
  }
  function matchesCat(ch, cat) {
    if (!cat || cat === 'All') return true
    var c = metaCat(ch).toLowerCase(), re = new RegExp(cat.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    if (re.test(c)) return true
    if (cat === 'Entertainment' && /entertain|general|music|comedy|drama/i.test(c)) return true
    if (cat === 'Knowledge' && /knowledg|docu|education|history|science/i.test(c)) return true
    if (cat === 'Religious' && /religio|devotion|bhakti|spiritual/i.test(c)) return true
    return false
  }
  function loadFor(ch, day) {
    var eid = epgId(ch), key = eid + '|' + day; if (!eid) return Promise.resolve([])
    if (cache[key]) return cache[key]
    var epg = api(); var p
    try { p = epg && typeof epg.load === 'function' ? Promise.resolve(epg.load(ch, day)) : Promise.resolve([]) } catch (e) { p = Promise.resolve([]) }
    p = p.catch(function () { return [] })
    cache[key] = p; return p
  }
  function runPool(items, worker, concurrency, limit) {
    return new Promise(function (resolve) {
      var list = items.slice(0, limit || MAX_CHANNELS), results = [], idx = 0, active = 0, done = 0
      if (!list.length) return resolve(results)
      function next() {
        while (active < (concurrency || 6) && idx < list.length) {
          (function (item) {
            active++; var finished = false
            Promise.resolve(worker(item)).then(function (r) { if (r) results.push(r) }).catch(function () { }).then(function () { active--; done++; if (done === list.length) resolve(results); else next() })
          })(list[idx++])
        }
      }
      next()
    })
  }
  function toResult(ch, prog, day) {
    var now = Date.now(), ms = dayStart(day) + 9 * 3600000
    var ref = day === 0 ? now : ms
    var live = prog.start <= ref && prog.end > ref
    return { channelId: String(ch.id || ''), channelName: String(ch.name || 'Channel'), channel: ch, eid: epgId(ch), cat: metaCat(ch), program: prog, title: String(prog.title || 'Programme'), desc: String(prog.desc || ''), start: Number(prog.start) || 0, end: Number(prog.end) || 0, day: day, live: live, upcoming: prog.start > now, catchup: catchupFor(ch, prog) ? true : false }
  }
  function catchupFor(ch, prog) { try { var epg = api(); return epg && typeof epg.catchupUrl === 'function' ? String(epg.catchupUrl(ch, prog) || '') : '' } catch (e) { return '' } }

  function search(query, opts) {
    opts = opts || {}
    var q = clean(query != null ? query : state.q), cat = opts.cat || state.cat || 'All', day = typeof opts.day === 'number' ? opts.day : state.day
    var limit = Math.max(4, Math.min(200, Number(opts.limit) || MAX_CHANNELS)), maxRes = Math.max(1, Math.min(200, Number(opts.maxResults) || 40))
    var t0 = Date.now(); state.loading = true
    var list = channels().filter(function (ch) { return ch && epgId(ch) && matchesCat(ch, cat) }).slice(0, limit)
    return runPool(list, function (ch) {
      return loadFor(ch, day).then(function (progs) {
        var found = []
        if (Array.isArray(progs)) for (var i = 0; i < progs.length; i++) {
          var p = progs[i]; if (!p || !p.title) continue
          if (q && clean(p.title + ' ' + (p.desc || '')).indexOf(q) < 0) continue
          found.push(toResult(ch, p, day)); if (found.length >= 8) break
        }
        return found
      })
    }, 6, limit).then(function (chunks) {
      var out = []; for (var i = 0; i < chunks.length; i++) out = out.concat(chunks[i])
      out.sort(function (a, b) { return a.start - b.start || a.channelName.localeCompare(b.channelName) })
      out = out.slice(0, maxRes)
      state.results = out; state.loading = false; state.lastQuery = q; state.lastQueryCat = cat; state.lastQueryDay = day; state.lastMs = Date.now() - t0; stats.searches++
      return out
    })
  }
  function primeTime(day, cat, opts) {
    opts = opts || {}
    day = typeof day === 'number' ? day : state.day
    cat = cat || state.cat || 'All'
    var ws = dayStart(day) + 19 * 3600000, we = dayStart(day) + 23 * 3600000, now = Date.now()
    var limit = Math.max(4, Math.min(160, Number(opts.limit) || 48))
    var list = channels().filter(function (ch) { return ch && epgId(ch) && matchesCat(ch, cat) }).slice(0, limit)
    state.loading = true
    return runPool(list, function (ch) {
      return loadFor(ch, day).then(function (progs) {
        var found = []
        if (Array.isArray(progs)) for (var i = 0; i < progs.length; i++) {
          var p = progs[i]; if (!p || !p.title || !p.start || !p.end) continue
          if (p.end <= ws || p.start >= we) continue
          if (day === 0 && p.end <= now) continue
          found.push(toResult(ch, p, day)); if (found.length >= 4) break
        }
        return found
      })
    }, 6, limit).then(function (chunks) {
      var out = []; for (var i = 0; i < chunks.length; i++) out = out.concat(chunks[i])
      out.sort(function (a, b) { return a.start - b.start || b.live - a.live || a.channelName.localeCompare(b.channelName) })
      out = out.slice(0, 60)
      state.prime = out; state.loading = false; stats.primes++
      return out
    })
  }
  function reminders() { try { var epg = api(); return epg && typeof epg.reminders === 'function' ? (epg.reminders() || []).slice() : [] } catch (e) { return [] } }
  function reminderConflicts(list) {
    list = list || reminders()
    var map = {}, out = []
    for (var i = 0; i < list.length; i++) {
      var a = list[i]; if (!a || typeof a.startMs !== 'number') continue
      for (var j = i + 1; j < list.length; j++) {
        var b = list[j]; if (!b || typeof b.startMs !== 'number') continue
        if (String(a.channelId) === String(b.channelId) && a.programTitle === b.programTitle) continue
        if (Math.abs(a.startMs - b.startMs) <= 15 * 60000) {
          map[a.id] = map[a.id] || []; map[b.id] = map[b.id] || []
          if (map[a.id].indexOf(b.programTitle) < 0) map[a.id].push(b.programTitle)
          if (map[b.id].indexOf(a.programTitle) < 0) map[b.id].push(a.programTitle)
        }
      }
    }
    Object.keys(map).forEach(function (id) { out.push({ id: id, clashesWith: map[id] }) })
    stats.conflicts = out.length
    return out
  }
  function addReminder(result) {
    try {
      var epg = api(); if (!epg || !result || !result.channel || !result.program) return false
      var ok = epg.addReminder(result.channel, result.program); if (ok) stats.remindersAdded++
      return !!ok
    } catch (e) { return false }
  }
  function playResult(result) { try { return window.__luciferEpg.openChannel(result.channel, { force: true }) } catch (e) { return false } }
  function autoSwitch() { try { return window.__luciferEpg.autoSwitch() } catch (e) { return true } }
  function setAutoSwitch(v) { try { window.__luciferEpg.setAutoSwitch(!!v) } catch (e) { } NG.save(NS, state) }

  /* ---------------- Panel ---------------- */
  NG.definePanel('smartepg2', {
    kicker: NG.t('ng.epg.kicker', 'LUCIFER ASTRAX · SMART EPG 2.0'), width: '1020px',
    title: function () { return 'Smart EPG 2.0' },
    lead: function () { return '7-day programme search, 7–11 pm Prime Time picks aur reminder clash detection — EPG engine + free EPG data par.' },
    tabs: function () { return [['search', '🔎 Search'], ['prime', '🌙 Prime Time'], ['reminders', '🔔 Reminders (' + reminders().length + ')']] },
    body: function (host) {
      var tab = NG.openPanel && (function () { try { return (document.querySelector('#vsNgBg [data-ng-tab].on') || {}).getAttribute('data-ng-tab') } catch (e) { return '' } })() || 'search'
      var act = document.querySelector('#vsNgBg .vs-ng-tab.on'); tab = act ? act.getAttribute('data-ng-tab') : 'search'
      if (tab === 'prime') renderPrime(host)
      else if (tab === 'reminders') renderReminders(host)
      else renderSearch(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function renderSearch(host) {
    var qInput = NG.el('input', 'vs-ng-input'); qInput.type = 'text'; qInput.placeholder = 'Programme title search karein — e.g. cricket, movie, news…'; qInput.value = state.q || ''; qInput.setAttribute('aria-label', 'Search EPG programmes')
    qInput.addEventListener('input', function () { state.q = qInput.value; NG.save(NS, state) })
    qInput.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); runSearch(true) } })
    host.appendChild(qInput)
    host.appendChild(NG.chips(CATS, state.cat, function (c) { state.cat = c; NG.save(NS, state); NG.refreshPanel() }))
    host.appendChild(NG.chips(days(), state.day, function (d) { state.day = Number(d); NG.save(NS, state); NG.refreshPanel() }))
    var bar = NG.el('div', 'vs-ng-chiprow')
    var go = NG.button('Search 7-day EPG', 'pri', function () { state.q = qInput.value; runSearch(true) }); go.id = 'ngEpgGo'; bar.appendChild(go)
    if (state.results && state.results.length) bar.appendChild(NG.button('Clear results', '', function () { state.results = []; NG.refreshPanel() }))
    host.appendChild(bar)
    function runSearch(force) {
      state.loading = true; NG.refreshPanel()
      setTimeout(function () {
        search(state.q).then(function () { state.loading = false; NG.refreshPanel() }).catch(function () { state.loading = false; NG.refreshPanel() })
      }, 30)
    }
    var norm = qInput.value.trim()
    if (state.loading) { host.appendChild(NG.el('div', 'vs-ng-note', 'EPG load ho raha hai… ' + (norm ? 'query: “' + norm + '”' : 'all programmes') + ' · ' + dayLabel(state.day) + ' · ' + state.cat)) }
    else if (state.lastQuery !== undefined && state.results && state.results.length) host.appendChild(NG.el('div', 'vs-ng-note', state.results.length + ' results · “' + (state.lastQuery || '*') + '” · ' + dayLabel(state.lastQueryDay != null ? state.lastQueryDay : state.day) + ' · ' + state.lastMs + ' ms'))
    else if (state.results && !state.results.length && stats.searches) host.appendChild(NG.el('div', 'vs-ng-note', 'Koi programme nahi mila — dusra keyword ya category try karein.'))
    ;(state.results || []).slice(0, 40).forEach(function (r) { host.appendChild(resultRow(r, true)) })
  }
  function renderPrime(host) {
    host.appendChild(NG.el('div', 'vs-ng-hero', 'Prime Time = 7:00 pm – 11:00 pm. Day aur category chunein, phir picks load karein.'))
    host.appendChild(NG.chips(CATS, state.cat, function (c) { state.cat = c; NG.save(NS, state); state.prime = []; NG.refreshPanel() }))
    host.appendChild(NG.chips(days(), state.day, function (d) { state.day = Number(d); NG.save(NS, state); state.prime = []; NG.refreshPanel() }))
    var bar = NG.el('div', 'vs-ng-chiprow'); var go = NG.button('Load Prime Time', 'pri', function () {
      state.loading = true; NG.refreshPanel()
      setTimeout(function () { primeTime(state.day, state.cat).then(function () { state.loading = false; NG.refreshPanel() }).catch(function () { state.loading = false; NG.refreshPanel() }) }, 30)
    }); go.id = 'ngEpgPrimeGo'; bar.appendChild(go); host.appendChild(bar)
    if (state.loading) host.appendChild(NG.el('div', 'vs-ng-note', 'Prime Time schedule load ho raha hai…'))
    else if (!state.prime || !state.prime.length) host.appendChild(NG.el('div', 'vs-ng-note', 'Abhi Prime Time picks load nahi hain — button dabayein.'))
    else host.appendChild(NG.el('div', 'vs-ng-note', dayLabel(state.day) + ' · ' + state.cat + ' · ' + state.prime.length + ' programmes (7–11 pm)'))
    ;(state.prime || []).slice(0, 50).forEach(function (r) { host.appendChild(resultRow(r, false)) })
  }
  function renderReminders(host) {
    var list = reminders(), conflicts = reminderConflicts(list), cmap = {}
    conflicts.forEach(function (c) { cmap[c.id] = c.clashesWith })
    host.appendChild(NG.toggleRow('ngEpgAuto', 'Auto-switch on reminder', 'Reminder time par channel khud switch ho jaye (jab app player me ho)', autoSwitch(), function () { setAutoSwitch(!autoSwitch()); NG.refreshPanel() }))
    if (conflicts.length) host.appendChild(NG.el('div', 'vs-ng-hero', '⚠️ ' + conflicts.length + ' reminder clash detect hue (15 min window, alag channels). Ek hi time par do reminders confuse karte hain — ek reschedule ya remove karein.'))
    else host.appendChild(NG.el('div', 'vs-ng-note', 'Koi reminder clash nahi. Reminders '+ (list.length ? 'list me hain.' : 'set karne ke liye Search/Prime Time me “Remind” dabayein.')))
    if (!list.length) return
    list.forEach(function (r) {
      var badges = []; if (cmap[r.id]) badges.push({ k: 'bad', t: 'Clash: ' + cmap[r.id][0] })
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-rem', r.id || '')
      var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', String(r.programTitle || 'Programme')); txt.appendChild(t)
      var d = NG.el('div', 'd', String(r.channelName || '') + ' · ' + fmtTime(r.startMs) + ' – ' + fmtTime(r.endMs) + (cmap[r.id] ? ' · clash with ' + cmap[r.id].join(', ') : '')); txt.appendChild(d)
      row.appendChild(txt)
      badges.forEach(function (b) { var bb = NG.el('span', 'vs-ng-badge ' + b.k, b.t); row.appendChild(bb) })
      var rm = NG.button('Remove', 'sm danger', function () { try { window.__luciferEpg.removeReminder(r.id) } catch (e) { } NG.refreshPanel() }); row.appendChild(rm)
      host.appendChild(row)
    })
  }
  function resultRow(r, showDay) {
    var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-epg-res', r.channelId + '|' + r.start)
    var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', r.title)
    if (r.live) t.appendChild(NG.el('span', 'vs-ng-badge bad', 'LIVE'))
    if (r.catchup) t.appendChild(NG.el('span', 'vs-ng-badge info', 'CATCH-UP'))
    txt.appendChild(t)
    var d = NG.el('div', 'd', r.channelName + ' · ' + r.cat + ' · ' + fmtTime(r.start) + ' – ' + fmtTime(r.end) + (showDay ? ' · ' + dayLabel(r.day) : ''))
    txt.appendChild(d); row.appendChild(txt)
    if (r.upcoming) row.appendChild(NG.button('Remind', 'sm', function () { var ok = addReminder(r); NG.toast(ok ? 'Reminder set: ' + r.title : 'Reminder set nahi hua'); NG.refreshPanel() }))
    row.appendChild(NG.button('Play', 'sm pri', function () { playResult(r) }))
    return row
  }

  NG.addSettingsRow({ id: 'smartepg2', label: 'Smart EPG 2.0', desc: '7-day programme search, Prime Time planner, reminder clash detection', value: 'Open', open: function () { NG.openPanel('smartepg2') } })
  NG.register('smartepg2', { id: 'smartepg2', title: 'Smart EPG 2.0', tag: 'GUIDE', desc: '7-day programme search, 7–11 pm Prime Time picks, reminder conflict detection, auto-switch + catch-up hints.', panel: 'smartepg2', order: 10 })
  NG.refreshHubRow()
  window.__luciferSmartEpg2 = {
    open: function () { return NG.openPanel('smartepg2') }, state: function () { return { q: state.q, cat: state.cat, day: state.day, results: (state.results || []).length, prime: (state.prime || []).length, loading: !!state.loading, lastMs: state.lastMs, stats: Object.assign({}, stats) } },
    search: search, primeTime: primeTime, days: days, reminders: reminders, reminderConflicts: reminderConflicts, addReminder: addReminder, playResult: playResult, autoSwitch: autoSwitch, setAutoSwitch: setAutoSwitch, clearCache: function () { cache = {} }, catchupFor: catchupFor,
    _test: { dayStart: dayStart, dayLabel: dayLabel, matchesCat: matchesCat, loadFor: loadFor, resultRow: resultRow },
  }
})();
