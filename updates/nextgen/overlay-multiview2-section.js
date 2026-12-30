/* ------------------------------------------------------------------ *
 *  Next-Gen #8 — Multiview 2.0
 *  2×2 / 3×3 / Focus 1+3 layouts, Sports + News presets, up to 9 tiles,
 *  audio focus + per-tile controls on top of the base Multiview engine.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferMultiview2) return
  var NS = 'multiview2', MAX = 9
  var LAYOUTS = [
    { id: 'auto', label: 'Auto', desc: 'Tile count ke hisaab se best grid (1 → 2×2 → 3×2 → 3×3)' },
    { id: '2x2', label: '2×2', desc: 'Classic 4-tile sports grid' },
    { id: '3x3', label: '3×3', desc: '9-tile wall for news / multi-match days' },
    { id: 'focus', label: 'Focus 1+3', desc: 'Audio-active tile bada, baaki side me' },
    { id: 'sports', label: 'Sports preset', desc: '2×2 + sports channels pehle' },
    { id: 'news', label: 'News preset', desc: '3×3 + news channels pehle' },
  ]
  var self = { layout: 'auto' }; var store = NG.load(NS, { layout: 'auto' }); if (store && store.layout) self.layout = store.layout
  if (!LAYOUTS.some(function (l) { return l.id === self.layout })) self.layout = 'auto'
  var stats = { layoutChanges: 0, ticks: 0, tilesAdded: 0, focusCalls: 0, fullscreenCalls: 0, removed: 0 }
  function save() { NG.save(NS, self) }
  function mv() { return window.__luciferMultiview || null }
  function stateOf() { try { return mv() && mv()._test && mv()._test.state ? mv()._test.state() : null } catch (e) { return null } }
  function tiles() { try { var s = stateOf(); return s && Array.isArray(s.tiles) ? s.tiles : [] } catch (e) { return [] } }
  function autoGrid(n) { if (n <= 1) return 'auto-1'; if (n === 2) return 'auto-2'; if (n <= 4) return 'auto-4'; if (n <= 6) return 'auto-6'; return 'auto-9' }
  function gridLayoutFor(layout, n) {
    if (layout === '2x2' || layout === 'sports') return '2x2'
    if (layout === '3x3' || layout === 'news') return '3x3'
    if (layout === 'focus') return 'focus'
    return autoGrid(n)
  }
  function style() {
    if (document.getElementById('vs-ng-mv2-style')) return
    var st = document.createElement('style'); st.id = 'vs-ng-mv2-style'
    st.textContent = [
      '#vsMvGrid[data-layout="auto-1"]{grid-template-columns:1fr;grid-template-rows:1fr}',
      '#vsMvGrid[data-layout="auto-2"]{grid-template-columns:1fr 1fr;grid-template-rows:1fr}',
      '#vsMvGrid[data-layout="auto-4"],#vsMvGrid[data-layout="2x2"],#vsMvGrid[data-layout="sports"]{grid-template-columns:repeat(2,1fr);grid-template-rows:repeat(2,1fr)}',
      '#vsMvGrid[data-layout="auto-6"]{grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,1fr)}',
      '#vsMvGrid[data-layout="auto-9"],#vsMvGrid[data-layout="3x3"],#vsMvGrid[data-layout="news"]{grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr)}',
      '#vsMvGrid[data-layout="focus"]{grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr}',
      '#vsMvGrid[data-layout="focus"] .vs-mv-tile.is-audio{grid-row:1 / span 2}',
      '#vsMvGrid[data-layout="auto-9"] .vs-mv-name,#vsMvGrid[data-layout="auto-6"] .vs-mv-name,#vsMvGrid[data-layout="3x3"] .vs-mv-name,#vsMvGrid[data-layout="news"] .vs-mv-name{font-size:17px;line-height:1.15}',
      '#vsMvGrid[data-layout="auto-9"] .vs-mv-now,#vsMvGrid[data-layout="auto-6"] .vs-mv-now,#vsMvGrid[data-layout="3x3"] .vs-mv-now,#vsMvGrid[data-layout="news"] .vs-mv-now{font-size:12px}',
      '#vsMvGrid[data-layout="auto-9"] .vs-mv-audio,#vsMvGrid[data-layout="auto-6"] .vs-mv-audio,#vsMvGrid[data-layout="3x3"] .vs-mv-audio,#vsMvGrid[data-layout="news"] .vs-mv-audio{font-size:10px;padding:2px 6px}',
      '#vsMvLayoutBtn{min-width:0}',
    ].join('\n'); document.head.appendChild(st)
  }
  function decorate() {
    style()
    var g = document.getElementById('vsMvGrid'), head = document.querySelector('#vsMultiview .vs-mv-head')
    if (!g || !head) return false
    var n = tiles().length, gl = gridLayoutFor(self.layout, n)
    if (g.getAttribute('data-layout') !== gl) g.setAttribute('data-layout', gl)
    var b = document.getElementById('vsMvLayoutBtn')
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'vsMvLayoutBtn'; b.className = 'vs-mv-btn'; b.setAttribute('data-f', '')
      var sp = document.createElement('span'); sp.id = 'vsMvLayoutLabel'; b.appendChild(sp)
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cycleLayout() })
      var close = head.querySelector('#vsMvClose'); if (close && close.parentNode) close.parentNode.insertBefore(b, close); else head.appendChild(b)
    }
    var lab = b.querySelector('span'); if (lab) { var item = LAYOUTS.filter(function (l) { return l.id === self.layout })[0] || LAYOUTS[0]; var txt = 'Layout: ' + item.label; if (lab.textContent !== txt) lab.textContent = txt }
    // Sports/News presets reorder tiles by category priority in the DOM (audio/none untouched)
    if (self.layout === 'sports' || self.layout === 'news') reorderPreset(g)
    stats.ticks++
    return true
  }
  function reorderPreset(g) {
    var ts = tiles(); if (ts.length < 2) return
    var want = self.layout === 'sports' ? 'sports' : 'news'
    var re = want === 'sports' ? /sport|cricket|football|tennis|kabaddi|khel|espn|willow|eurosport|ten |star select/i : /news|samachar|khabar|aaj tak|ndtv|republic|india today|bbc|cnn|24|9x|abp|news18/i
    var ranked = ts.slice().sort(function (a, b) { var an = re.test(String(a.name || '') + ' ' + String((a.rec && a.rec.cat) || '')) ? 0 : 1, bn = re.test(String(b.name || '') + ' ' + String((b.rec && b.rec.cat) || '')) ? 0 : 1; return an - bn })
    for (var i = 0; i < ranked.length; i++) if (ranked[i].wrap && g.children[i] !== ranked[i].wrap) g.appendChild(ranked[i].wrap)
  }
  function setLayout(id) {
    if (!LAYOUTS.some(function (l) { return l.id === id })) return false
    self.layout = id; save(); stats.layoutChanges++; decorate(); return true
  }
  function cycleLayout() { var i = LAYOUTS.map(function (l) { return l.id }).indexOf(self.layout); var next = LAYOUTS[(i + 1) % LAYOUTS.length].id; setLayout(next); try { NG.toast('Multiview layout: ' + next) } catch (e) { } return next }
  function addChannel(id) { try { var r = mv().addChannel(id); if (r) stats.tilesAdded++; decorate(); return r } catch (e) { return null } }
  function focusTile(id) { try { stats.focusCalls++; mv().setActive(id); decorate(); return true } catch (e) { return false } }
  function fullscreenTile(id) { try { if (id) mv().setActive(id); stats.fullscreenCalls++; mv().toggleFullscreen(); return true } catch (e) { return false } }
  function removeTile(id) { try { mv().remove(id); stats.removed++; decorate(); return true } catch (e) { return false } }
  function openGrid() { try { var m = mv(); if (m.view && m.view() !== 'grid') m.showGrid(); decorate(); return true } catch (e) { return false } }
  function openHub() { try { mv().showHub(); return true } catch (e) { return false } }
  function presetChannels(kind) {
    try {
      var m = mv(), list = m && m._test && typeof m._test.channels === 'function' ? m._test.channels() : []
      var re = kind === 'sports' ? /sport|cricket|football|tennis|kabaddi|khel|espn|willow|eurosport|star select/i : /news|samachar|khabar|aaj tak|ndtv|republic|india today|bbc|cnn|news18|24|9x|abp/i
      return list.filter(function (r) { return r && r.id && re.test(String(r.name || '') + ' ' + String(r.cat || '')) }).slice(0, 40).map(function (r) { return { id: String(r.id), name: String(r.name) } })
    } catch (e) { return [] }
  }

  NG.definePanel('multiview2', {
    kicker: 'LUCIFER ASTRAX · MULTIVIEW 2.0', width: '1020px', title: 'Multiview 2.0',
    lead: '2×2 aur 3×3 grids (max 9 tiles), Focus 1+3 layout, Sports/News presets, audio focus aur per-tile controls.',
    tabs: function () { return [['layout', '🧩 Layouts & Presets'], ['tiles', '📺 Tiles & Audio']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'layout'
      if (tab === 'tiles') renderTiles(host); else renderLayout(host)
    },
    actions: [{ label: 'Open Multiview', cls: 'pri', fn: function () { NG.closePanel(); try { mv().open({}); decorate() } catch (e) { } } }, { label: 'Close', fn: NG.closePanel }],
  })
  function renderLayout(host) {
    var st = stateOf(), n = tiles().length, gl = gridLayoutFor(self.layout, n)
    host.appendChild(NG.statGrid([['Active layout', (LAYOUTS.filter(function (l) { return l.id === self.layout })[0] || {}).label || self.layout], ['Grid CSS', gl], ['Tiles', n + ' / ' + MAX], ['Audio focus', (st && st.activeId) ? String(st.activeId).slice(0, 12) : '—']]))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Layout preset chunein — Multiview khula ho to grid turant badal jata hai; nahi to next open par apply hoga.'))
    host.appendChild(NG.chips(LAYOUTS.map(function (l) { return { id: l.id, label: l.label } }), self.layout, function (id) { setLayout(id); NG.refreshPanel() }))
    var cur = LAYOUTS.filter(function (l) { return l.id === self.layout })[0]; if (cur) host.appendChild(NG.el('div', 'vs-ng-hero', cur.label + ' — ' + cur.desc))
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Cycle Layout', '', function () { cycleLayout(); NG.refreshPanel() }))
    bar.appendChild(NG.button('Open Grid', '', function () { openGrid(); NG.toast('Multiview grid ready') }))
    bar.appendChild(NG.button('Sports Hub', '', function () { openHub(); NG.toast('Sports Hub') }))
    host.appendChild(bar)
    var sp = presetChannels('sports'), nw = presetChannels('news')
    host.appendChild(NG.row({ title: 'Sports preset', desc: '2×2 grid, sports channels pehle · ' + sp.length + ' sports channels mile', right: sp.length + ' channels' }))
    host.appendChild(NG.row({ title: 'News preset', desc: '3×3 wall, news channels pehle · ' + nw.length + ' news channels mile', right: nw.length + ' channels' }))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Audio focus: active tile border blue + “AUDIO” pill; tile par tap / remote OK se audio switch hota hai.'))
  }
  function renderTiles(host) {
    var ts = tiles(), st = stateOf() || {}
    host.appendChild(NG.el('div', 'vs-ng-note', ts.length ? (ts.length + ' tiles open · active audio: ' + String(st.activeId || '—')) : 'Abhi koi tile open nahi. Neeche se channel add karein ya Multiview kholein.'))
    ts.forEach(function (t) {
      var isAud = String(st.activeId) === String(t.id)
      var row = NG.el('div', 'vs-ng-row'); var txt = NG.el('div', 'txt'); txt.appendChild(NG.el('div', 't', String(t.name || t.id) + (isAud ? ' 🔊' : ''))); txt.appendChild(NG.el('div', 'd', 'id: ' + String(t.id) + (isAud ? ' · audio focus' : ''))); row.appendChild(txt)
      if (!isAud) row.appendChild(NG.button('Audio', 'sm pri', function () { focusTile(t.id); NG.refreshPanel() }))
      row.appendChild(NG.button('Full', 'sm', function () { focusTile(t.id); fullscreenTile(t.id); NG.refreshPanel() }))
      row.appendChild(NG.button('Remove', 'sm danger', function () { removeTile(t.id); NG.refreshPanel() }))
      host.appendChild(row)
    })
    var chosen = (renderTiles.kind || 'sports')
    var bar = NG.el('div', 'vs-ng-chiprow'); NG.chips([{ id: 'sports', label: 'Sports' }, { id: 'news', label: 'News' }], chosen, function (k) { renderTiles.kind = k; NG.refreshPanel() }).childNodes.forEach(function (n) { bar.appendChild(n) }); host.appendChild(bar)
    var pick = presetChannels(chosen).slice(0, 14)
    if (!pick.length) { try { var all = mv()._test.channels(); pick = all.slice(0, 12).map(function (r) { return { id: String(r.id), name: String(r.name) } }) } catch (e) { } }
    pick.forEach(function (c) {
      host.appendChild(NG.row({ title: c.name, desc: c.id, right: (ts.length >= MAX ? 'Full' : '+ Add'), onClick: function () { if (tiles().length >= MAX) { NG.toast('Multiview full (9 tiles)'); return } addChannel(c.id); NG.refreshPanel() } }))
    })
  }

  NG.addSettingsRow({ id: 'multiview2', label: 'Multiview 2.0', desc: '2×2 / 3×3 / Focus layouts, Sports + News presets, 9 tiles, audio focus controls', value: 'Open', open: function () { NG.openPanel('multiview2') } })
  NG.register('multiview2', { id: 'multiview2', title: 'Multiview 2.0', tag: 'MULTIVIEW', desc: '2×2 + 3×3 grids (9 tiles), Focus 1+3, Sports/News presets, audio focus + per-tile Full/Remove controls.', panel: 'multiview2', order: 45 })
  NG.refreshHubRow()
  NG.onTick(function () { try { if (document.getElementById('vsMvGrid')) decorate() } catch (e) { } })
  window.__luciferMultiview2 = {
    open: function () { return NG.openPanel('multiview2') }, layouts: function () { return LAYOUTS.slice() }, layout: function () { return self.layout }, setLayout: setLayout, cycleLayout: cycleLayout, gridLayout: function () { return gridLayoutFor(self.layout, tiles().length) }, apply: decorate,
    addChannel: addChannel, focusTile: focusTile, fullscreenTile: fullscreenTile, removeTile: removeTile, openGrid: openGrid, openHub: openHub, presetChannels: presetChannels,
    state: function () { var st = stateOf() || {}; return { layout: self.layout, gridLayout: gridLayoutFor(self.layout, tiles().length), tiles: tiles().length, activeId: st.activeId || '', fullscreenId: st.fullscreenId || '', max: MAX, open: !!document.getElementById('vsMvGrid'), stats: Object.assign({}, stats) } },
    _test: { autoGrid: autoGrid, decorate: decorate, reorderPreset: reorderPreset },
  }
})();
