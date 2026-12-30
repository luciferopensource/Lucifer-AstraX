/* ------------------------------------------------------------------ *
 *  Next-Gen #6 — Universal Search 4.0
 *  One search box for live channels, Next-Gen tools/settings commands,
 *  what's-new features and EPG programmes (via Smart EPG 2.0), with
 *  filter chips, recent searches and optional voice input.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferSearch4) return
  var NS = 'search4'
  var store = NG.load(NS, { recent: [] }); if (!Array.isArray(store.recent)) store.recent = []
  var S = { q: '', filter: 'all', items: [], epg: [], epgLoading: false, tookMs: 0, searches: 0, opened: 0, epgSearches: 0, voiceCalls: 0, lastTitle: '' }
  var BASE_COMMANDS = [
    { id: 'cmd-guide', title: 'Open TV Guide', desc: '7-day guide with live preview', keywords: 'epg guide guide tv schedule channels now next', run: function () { try { NG.closePanel(); window.__luciferQuickGuide.open() } catch (e) { } } },
    { id: 'cmd-home', title: 'Go to Home', desc: 'Home screen', keywords: 'home dashboard start', run: function () { try { NG.closePanel(); window.__v.App.go('home') } catch (e) { } } },
    { id: 'cmd-settings', title: 'Open Settings', desc: 'Settings → Library', keywords: 'settings preferences options config', run: function () { try { NG.closePanel(); window.__v.App.go('settings') } catch (e) { } } },
    { id: 'cmd-favs', title: 'Open Favourites', desc: 'Saved favourite channels', keywords: 'favourites favourites favs saved', run: function () { try { NG.closePanel(); window.__v.App.go('favs') } catch (e) { } } },
    { id: 'cmd-watchstats', title: 'Open Watch Stats', desc: 'Local watch time, data usage, top channels', keywords: 'watch stats data usage screen time quick wins', run: function () { try { NG.closePanel(); if (window.__luciferQuickWins) window.__luciferQuickWins.openPanel('stats') } catch (e) { } } },
    { id: 'cmd-a11y', title: 'Accessibility & Tools', desc: 'Text 125/150%, high contrast, colour-blind palette, M3U tools', keywords: 'accessibility high contrast colour blind font size m3u tools quick wins', run: function () { try { NG.closePanel(); if (window.__luciferQuickWins) window.__luciferQuickWins.openPanel('a11y') } catch (e) { } } },
  ]
  function commands() {
    var out = BASE_COMMANDS.slice()
    NG.moduleOrder.forEach(function (id) {
      var m = NG.modules[id]; if (!m || !m.id || !m.title) return
      if (m.id === 'search4') return
      out.push({ id: 'tool-' + m.id, title: m.title, desc: m.desc || 'Next-Gen tool', keywords: ((m.title || '') + ' ' + (m.desc || '') + ' ' + (m.tag || '') + ' tool next-gen').toLowerCase(), run: function () { if (m.panel) NG.openPanel(m.panel); else if (typeof m.open === 'function') m.open() } })
    })
    return out
  }
  function channels() {
    var out = [], seen = {}, C = window.__v && window.__v.Catalog; if (!C) return out
    ;['freeChannels', 'playableChannels'].forEach(function (fn) { try { var arr = typeof C[fn] === 'function' ? C[fn]() : null; if (Array.isArray(arr)) arr.forEach(function (c) { if (c && c.id && !seen[String(c.id)]) { seen[String(c.id)] = 1; out.push(c) } }) } catch (e) { } })
    return out
  }
  function playChannel(ch) { try { var all = channels(); window.__v.App.go('player', { id: ch.id, chs: all, from: { name: 'search4' } }); return true } catch (e) { return false } }
  function clean(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim() }
  function tokensOf(q) { return clean(q).split(' ').filter(Boolean) }
  function scoreText(q, title, extra) {
    var t = clean(title), x = clean(extra || ''), qq = clean(q), toks = tokensOf(qq), score = 0
    if (!qq) return 1
    if (t === qq) score += 120; else if (t.indexOf(qq) === 0) score += 90; else if (t.indexOf(qq) >= 0) score += 60
    if (x.indexOf(qq) >= 0) score += 25
    var hits = 0
    toks.forEach(function (tok) { if (t.indexOf(tok) >= 0) { score += 18; hits++ } else if (x.indexOf(tok) >= 0) { score += 8; hits++ } })
    if (hits === toks.length && toks.length) score += 12
    return score
  }
  function search(q, opts) {
    opts = opts || {}; var t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    var filter = opts.filter || S.filter || 'all', query = String(q == null ? '' : q).trim(), out = []
    if (filter === 'all' || filter === 'commands') {
      commands().forEach(function (c) {
        if (query && scoreText(query, c.title, c.desc + ' ' + c.keywords) <= 0) return
        out.push({ kind: 'command', id: c.id, title: c.title, desc: c.desc, badge: 'Tool', score: scoreText(query, c.title, c.desc + ' ' + c.keywords) + 4, run: c.run })
      })
    }
    if (filter === 'all' || filter === 'channels') {
      var chs = channels(), ranked = []
      chs.forEach(function (ch) {
        var sc = query ? scoreText(query, ch.name || '', (ch.category || '') + ' ' + (ch.lang || '') + ' ' + (ch.id || '')) : 1
        if (sc <= 0) return
        ranked.push({ kind: 'channel', id: 'ch-' + ch.id, title: String(ch.name || 'Channel'), desc: 'Live TV' + (ch.category ? ' · ' + ch.category : ''), badge: 'Channel', score: sc, ch: ch })
      })
      ranked.sort(function (a, b) { return b.score - a.score || a.title.localeCompare(b.title) })
      out = out.concat(ranked.slice(0, opts.channelLimit || 14))
    }
    out.sort(function (a, b) { return (b.score || 0) - (a.score || 0) })
    out = out.slice(0, opts.limit || 30)
    S.q = query; S.filter = filter; S.items = out; S.tookMs = Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)); S.searches++
    if (query && opts.remember !== false) remember(query)
    if (query && opts.epg !== false && filter !== 'commands' && filter !== 'channels') { searchEpg(query) }
    return { query: query, items: out, tookMs: S.tookMs }
  }
  function searchEpg(q) {
    var se = window.__luciferSmartEpg2; if (!se || typeof se.search !== 'function' || clean(q).length < 2) { S.epg = []; return Promise.resolve([]) }
    S.epgLoading = true; S.epgSearches++
    return Promise.resolve(se.search(q, { limit: 18, maxResults: 6 })).then(function (list) {
      S.epg = (list || []).map(function (r) { return { kind: 'programme', id: 'epg-' + r.channelId + '-' + r.start, title: r.title, desc: r.channelName + ' · ' + new Date(r.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (r.live ? ' · LIVE' : ''), badge: 'EPG', score: 10, result: r } })
      S.epgLoading = false; return S.epg
    }).catch(function () { S.epgLoading = false; return [] })
  }
  function remember(q) { q = String(q || '').trim(); if (q.length < 2) return; var i = store.recent.indexOf(q); if (i >= 0) store.recent.splice(i, 1); store.recent.unshift(q); store.recent = store.recent.slice(0, 8); NG.save(NS, store) }
  function clearRecent() { store.recent = []; NG.save(NS, store); return [] }
  function openResult(item) { if (!item) return false; S.opened++; S.lastTitle = item.title || ''; try { if (typeof item.run === 'function') { item.run(); return true } if (item.kind === 'channel' && item.ch) { NG.closePanel(); return playChannel(item.ch) } if (item.kind === 'programme' && item.result) { NG.closePanel(); return window.__luciferSmartEpg2 ? window.__luciferSmartEpg2.playResult(item.result) : false } } catch (e) { return false } return false }
  function voice() {
    S.voiceCalls++
    try {
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return false
      var rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = false; rec.maxAlternatives = 1
      rec.onresult = function (ev) { try { var txt = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : ''; if (txt) { S.q = txt; search(txt); NG.refreshPanel() } } catch (e) { } }
      rec.start(); NG.toast('Voice search listening…'); return true
    } catch (e) { return false }
  }

  NG.definePanel('search4', {
    kicker: 'LUCIFER ASTRAX · UNIVERSAL SEARCH 4.0', width: '1000px', title: 'Universal Search 4.0',
    lead: 'Channels, Next-Gen tools, settings commands aur EPG programmes — ek hi search box me. Recent searches + voice support.',
    tabs: function () { return [['all', 'All'], ['channels', 'Channels'], ['commands', 'Tools & Settings'], ['recent', 'Recent']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg .vs-ng-tab.on'); var tab = act ? act.getAttribute('data-ng-tab') : 'all'
      if (tab === 'recent') { renderRecent(host); return }
      S.filter = tab
      var bar = NG.el('div', ''); bar.style.display = 'flex'; bar.style.gap = '8px'; bar.style.marginBottom = '4px'
      var inp = NG.el('input', 'vs-ng-input'); inp.id = 'ngUs4Input'; inp.type = 'text'; inp.placeholder = 'Channel, tool, setting ya programme dhoondein…'; inp.value = S.q || ''; inp.setAttribute('aria-label', 'Universal search')
      bar.appendChild(inp)
      bar.appendChild(NG.button('Search', 'pri', function () { S.q = inp.value; search(inp.value, { filter: tab }); NG.refreshPanel() }))
      bar.appendChild(NG.button('🎙️', '', function () { if (!voice()) NG.toast('Voice is available nahi hai is device par') }))
      host.appendChild(bar)
      inp.addEventListener('input', function () { S.q = inp.value })
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); S.q = inp.value; search(inp.value, { filter: tab, epg: false }); NG.refreshPanel(); setTimeout(function () { if (window.__luciferSearch4) search(S.q, { filter: tab }); }, 30) } })
      if (store.recent.length) { host.appendChild(NG.el('div', 'vs-ng-note', 'Recent:')); host.appendChild(NG.chips(store.recent.slice(0, 6), '', function (r) { S.q = r; search(r, { filter: tab }); NG.refreshPanel() })) }
      else host.appendChild(NG.chips(['Smart EPG', 'Watch Party', 'DVR', 'Backup', 'News', 'Sports'], '', function (r) { S.q = r; search(r, { filter: tab }); NG.refreshPanel() }))
      if (S.q && S.q !== (S.items[0] ? '' : '')) {
        if (S.items.length || (S.epg && S.epg.length)) host.appendChild(NG.el('div', 'vs-ng-note', S.items.length + ' results · ' + S.tookMs + ' ms · filter: ' + tab))
        else host.appendChild(NG.el('div', 'vs-ng-note', 'Kuch nahi mila — channel name, “EPG”, “backup”, “DVR” ya “Guide” try karein.'))
      }
      ;(S.items || []).forEach(function (it) { host.appendChild(itemRow(it)) })
      if (S.q && tab !== 'commands' && tab !== 'channels') {
        if (S.epgLoading) host.appendChild(NG.el('div', 'vs-ng-note', 'EPG programmes search ho rahe hain…'))
        ;(S.epg || []).forEach(function (it) { host.appendChild(itemRow(it)) })
      }
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function itemRow(it) {
    var row = NG.row({ title: it.title, desc: it.desc || '', right: '', badge: it.badge || '', badgeKind: it.kind === 'channel' ? 'info' : (it.kind === 'programme' ? 'good' : 'warn'), onClick: function () { openResult(it); if (it.kind !== 'channel' && it.kind !== 'programme') NG.refreshPanel() } })
    row.setAttribute('data-ng-us4-item', it.id)
    return row
  }
  function renderRecent(host) {
    if (!store.recent.length) { host.appendChild(NG.el('div', 'vs-ng-note', 'Koi recent search nahi.')); return }
    store.recent.forEach(function (q) { host.appendChild(NG.row({ title: q, desc: 'Tap to search again', right: 'Recent', onClick: function () { S.q = q; search(q); NG.refreshPanel() } })) })
    host.appendChild(NG.button('Clear recent', 'sm danger', function () { clearRecent(); NG.refreshPanel() }))
  }

  NG.addSettingsRow({ id: 'search4', label: 'Universal Search 4.0', desc: 'Channels + tools + settings + EPG programmes, recent searches, voice', value: 'Open', open: function () { NG.openPanel('search4') } })
  NG.register('search4', { id: 'search4', title: 'Universal Search 4.0', tag: 'SEARCH', desc: 'One box for channels, tools/settings commands, EPG programmes — filter chips, recents, voice.', panel: 'search4', order: 20 })
  NG.refreshHubRow()
  window.__luciferSearch4 = {
    open: function (q) { if (q) { S.q = String(q); search(q) } return NG.openPanel('search4') }, search: search, searchEpg: searchEpg, openResult: openResult, recent: function () { return store.recent.slice() }, clearRecent: clearRecent, voice: voice,
    state: function () { return { q: S.q, filter: S.filter, items: S.items.length, epg: (S.epg || []).length, epgLoading: !!S.epgLoading, tookMs: S.tookMs, searches: S.searches, opened: S.opened, recent: store.recent.length, lastTitle: S.lastTitle, index: { commands: commands().length, channels: channels().length } } },
    _test: { commands: commands, channels: channels, scoreText: scoreText },
  }
})();
