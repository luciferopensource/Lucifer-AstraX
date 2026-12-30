/* ------------------------------------------------------------------ *
 *  Next-Gen Extra — Subtitle & Playback Pro
 *  Subtitle style presets, subtitle text search (SRT/VTT/current track),
 *  subtitle delay + live A/V sync nudge and per-channel speed memory.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferPlaybackPro) return
  var NS = 'playbackpro'
  var store = NG.load(NS, { preset: 'default', avOffsetMs: 0, perChannelSpeed: true, speeds: {} })
  if (!store.speeds || typeof store.speeds !== 'object') store.speeds = {}
  var stats = { presetCalls: 0, cueSearches: 0, speedSaves: 0, speedRestores: 0, avApplies: 0, trackSearches: 0 }
  var PRESETS = [
    { id: 'default', label: 'Default', desc: 'App ka standard subtitle look', sub: { size: 28, bold: false, color: '#ffffff', bgOpacity: 65, outline: true, outlineColor: '#000000', bottomOffset: 36 } },
    { id: 'cinema', label: 'Cinema', desc: 'Chhota clean text, kam background — movie night', sub: { size: 25, bold: false, color: '#f8fafc', bgOpacity: 35, outline: true, outlineColor: '#000000', bottomOffset: 28, font: 'Sans Serif' } },
    { id: 'large', label: 'Large', desc: 'Bade letters, door se padhne ke liye', sub: { size: 38, bold: true, color: '#ffffff', bgOpacity: 72, outline: true, outlineColor: '#000000', bottomOffset: 42 } },
    { id: 'highcontrast', label: 'High Contrast', desc: 'Yellow bold text + solid black box — low vision', sub: { size: 33, bold: true, color: '#ffe600', bgColor: '#000000', bgOpacity: 90, outline: true, outlineColor: '#000000', outlineOpacity: 100, bottomOffset: 40 } },
    { id: 'compact', label: 'Compact', desc: 'Chhota subtle box — news / sports tickers', sub: { size: 22, bold: false, color: '#ffffff', bgOpacity: 45, outline: true, bottomOffset: 20 } },
  ]
  function pb() { return window.__luciferPlayback || null }
  function prefs() { try { return pb().prefs() } catch (e) { return null } }
  function save() { NG.save(NS, store) }
  function subStyle() { var p = prefs(); return p && p.subStyle ? p.subStyle : {} }
  function applyPreset(id) {
    var preset = PRESETS.filter(function (p) { return p.id === id })[0]; if (!preset) return { ok: false, error: 'unknown_preset' }
    var cur = subStyle(); var merged = Object.assign({}, cur, preset.sub)
    try { pb().setPrefs({ subStyle: merged }); stats.presetCalls++; store.preset = id; save(); return { ok: true, preset: id, subStyle: subStyle() } } catch (e) { return { ok: false, error: String(e && e.message || e) } }
  }
  function setSubDelay(ms) {
    ms = Math.max(-10000, Math.min(10000, Math.round(Number(ms) || 0)))
    return applySubPatch({ delayMs: ms })
  }
  function applySubPatch(patch) {
    var cur = subStyle(); var merged = Object.assign({}, cur, patch)
    try { pb().setPrefs({ subStyle: merged }); save(); return { ok: true, subStyle: subStyle() } } catch (e) { return { ok: false, error: String(e && e.message || e) } }
  }
  function setAvOffsetMs(ms) {
    store.avOffsetMs = Math.max(-10000, Math.min(10000, Math.round(Number(ms) || 0)))
    // A/V offset shifts subtitle timing inversely (compensates audio-lead/lag) — also exposed for live nudge.
    save(); stats.avApplies++
    try { var cur = subStyle(); pb().setPrefs({ subStyle: Object.assign({}, cur, { delayMs: store.avOffsetMs }) }) } catch (e) { }
    return store.avOffsetMs
  }
  function nudgeLive(ms) {
    var delta = Math.max(-10, Math.min(10, (Number(ms) || 0) / 1000)); var v = document.querySelector('.screen.player video')
    if (!v) return { ok: false, error: 'no_video' }
    try { var live = !isFinite(v.duration) || v.duration === Infinity || (v.seekable && v.seekable.length && (v.seekable.end(v.seekable.length - 1) - v.currentTime) < 30)
      if (live) { v.currentTime = Math.max(0, v.currentTime + delta); return { ok: true, live: true, currentTime: v.currentTime } }
      return { ok: false, error: 'not_live_stream' } } catch (e) { return { ok: false, error: String(e && e.message || e) } }
  }
  function parseCues(text) {
    var out = [], raw = String(text || '').replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n/i, '').trim()
    if (!raw) return out
    var blocks = raw.split(/\n{2,}/)
    blocks.forEach(function (b, i) {
      var lines = b.split('\n').map(function (x) { return x.trim() }).filter(Boolean); if (!lines.length) return
      var timeLine = '', ti = -1
      for (var k = 0; k < lines.length; k++) if (/-->/.test(lines[k])) { timeLine = lines[k]; ti = k; break }
      if (ti < 0) { out.push({ index: out.length + 1, start: '', end: '', text: lines.join(' ') }); return }
      var m = /^(\S+)\s*-->\s*(\S+)/.exec(timeLine)
      out.push({ index: out.length + 1, start: m ? m[1] : '', end: m ? m[2] : '', text: lines.slice(ti + 1).join(' ') })
    })
    return out
  }
  function searchCues(text, query) {
    stats.cueSearches++
    var q = String(query == null ? '' : query).toLowerCase().trim(), cues = parseCues(text)
    if (!q) return cues
    var out = cues.filter(function (c) { return c.text.toLowerCase().indexOf(q) >= 0 })
    return out
  }
  function searchActiveTrack(query) {
    stats.trackSearches++
    var q = String(query == null ? '' : query).toLowerCase().trim(); if (!q) return []
    var out = []
    try {
      var v = document.querySelector('.screen.player video')
      if (v && v.textTracks) for (var i = 0; i < v.textTracks.length; i++) {
        var tr = v.textTracks[i], cues = tr.cues || []
        for (var j = 0; j < cues.length; j++) { var c = cues[j]; var txt = String(c && c.text || ''); if (txt.toLowerCase().indexOf(q) >= 0) out.push({ track: i, start: c.startTime || 0, end: c.endTime || 0, text: txt.replace(/<[^>]+>/g, '') }) }
      }
    } catch (e) { }
    return out.slice(0, 60)
  }
  function currentChannel() {
    try { var b = window.__luciferPlayerBridge; if (b && typeof b.current === 'function') { var c = b.current(); if (c && c.id) return c } } catch (e) { }
    try { var scr = document.querySelector('.screen.player'); var nm = (scr && scr.querySelector('.hud .chn') || {}).textContent; if (nm && nm.trim()) return { id: 'title:' + nm.trim(), name: nm.trim() } } catch (e) { }
    return null
  }
  function setChannelSpeed(speed, chId) {
    speed = Number(speed); if (!isFinite(speed) || speed < 0.25 || speed > 2) return { ok: false, error: 'bad_speed' }
    var ch = currentChannel(); var id = String(chId || (ch && ch.id) || ''); if (!id) return { ok: false, error: 'no_channel' }
    store.speeds[id] = speed; stats.speedSaves++; save(); return { ok: true, id: id, speed: speed }
  }
  function channelSpeed(id) { var ch = id || (currentChannel() && currentChannel().id); return ch ? (store.speeds[String(ch)] || null) : null }
  function applyCurrentSpeed(v) {
    if (!store.perChannelSpeed) return false
    var ch = currentChannel(); if (!ch || !ch.id) return false
    var sp = store.speeds[String(ch.id)]; if (!sp) return false
    v = v || document.querySelector('.screen.player video'); if (!v) return false
    try { if (Math.abs((Number(v.playbackRate) || 1) - sp) > 0.01) { v.defaultPlaybackRate = sp; v.playbackRate = sp; stats.speedRestores++; return true } } catch (e) { }
    return false
  }
  var lastPid = ''
  NG.onTick(function () {
    try {
      if (!window.__v || !__v.App || __v.App.name !== 'player') { lastPid = ''; return }
      var v = document.querySelector('.screen.player video'); if (!v) return
      var ch = currentChannel(); if (!ch || !ch.id) return
      if (String(ch.id) !== lastPid) { lastPid = String(ch.id); setTimeout(function () { try { applyCurrentSpeed(v) } catch (e) { } }, 350) }
    } catch (e) { }
  })
  function applyAll() {} // reserved

  NG.definePanel('playbackpro', {
    kicker: 'LUCIFER ASTRAX · SUBTITLE & PLAYBACK PRO', width: '1020px', title: 'Subtitle & Playback Pro',
    lead: 'Subtitle style presets, cue search, subtitle delay + live A/V sync nudge aur per-channel speed memory.',
    tabs: function () { return [['subs', '💬 Subtitle Style'], ['search', '🔎 Cue Search'], ['sync', '🎚️ Delay & Sync'], ['speed', '⏩ Per-Channel Speed']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'subs'
      if (tab === 'search') renderSearch(host); else if (tab === 'sync') renderSync(host); else if (tab === 'speed') renderSpeed(host); else renderSubs(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function renderSubs(host) {
    var st = subStyle(), cur = store.preset || 'default'
    host.appendChild(NG.statGrid([['Active preset', (PRESETS.filter(function (p) { return p.id === cur })[0] || {}).label || cur], ['Font size', String(st.size || '—')], ['Bold', st.bold ? 'Yes' : 'No'], ['Bg opacity', String(st.bgOpacity != null ? st.bgOpacity + '%' : '—')]]))
    PRESETS.forEach(function (p) {
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-preset', p.id)
      var txt = NG.el('div', 'txt'); txt.appendChild(NG.el('div', 't', p.label + (cur === p.id ? ' ✓' : ''))); txt.appendChild(NG.el('div', 'd', p.desc + ' · size ' + p.sub.size + ' · bg ' + p.sub.bgOpacity + '%')); row.appendChild(txt)
      row.appendChild(NG.button('Apply', cur === p.id ? '' : 'pri', function () { var r = applyPreset(p.id); NG.toast(r.ok ? 'Subtitle preset: ' + p.label : ('Failed: ' + r.error)); NG.refreshPanel() }))
      host.appendChild(row)
    })
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Larger +4', '', function () { applySubPatch({ size: Math.min(64, (Number(st.size) || 28) + 4) }); NG.refreshPanel() }))
    bar.appendChild(NG.button('Smaller −4', '', function () { applySubPatch({ size: Math.max(14, (Number(st.size) || 28) - 4) }); NG.refreshPanel() }))
    host.appendChild(bar)
    host.appendChild(NG.toggleRow('ngProBold', 'Bold subtitles', 'Bold weight for subtitle text (syncs with the Astra player subtitle style)', !!st.bold, function (on) { applySubPatch({ bold: !!on }); NG.refreshPanel() }))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Presets base player ke subStyle prefs par apply hote hain (Astra Player / Playback Polish).'))
  }
  function renderSearch(host) {
    host.appendChild(NG.el('div', 'vs-ng-note', 'SRT / VTT text paste karke cue search karein, ya current video ke active subtitle track me query dhoondein.'))
    var q = NG.el('input', 'vs-ng-input'); q.type = 'text'; q.placeholder = 'Search text in subtitles…'; q.id = 'ngProCueQ'; host.appendChild(q)
    var ta = NG.el('textarea', 'vs-ng-input'); ta.rows = 4; ta.placeholder = 'Paste .srt / .vtt cues here (optional)'; ta.id = 'ngProCues'; ta.style.fontFamily = 'Consolas, monospace'; ta.style.fontSize = '11px'; host.appendChild(ta)
    var stateEl = NG.el('div', 'vs-ng-note', ''); host.appendChild(stateEl)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Search Pasted Cues', 'pri', function () {
      var res = searchCues(ta.value, q.value); renderResults(res)
    }))
    bar.appendChild(NG.button('Search Active Track', '', function () { var res = searchActiveTrack(q.value).map(function (c) { return { index: 0, start: c.start, end: c.end, text: c.text } }); if (!res.length) stateEl.textContent = 'Active subtitle track me match nahi mila (ya track loaded nahi).'; renderResults(res) }))
    host.appendChild(bar)
    var results = NG.el('div', ''); results.id = 'ngProCueResults'; host.appendChild(results)
    function renderResults(res) { while (results.firstChild) results.removeChild(results.firstChild); stateEl.textContent = res.length + ' cues mile'; res.slice(0, 12).forEach(function (c) { var r = NG.el('div', 'vs-ng-row'); var t = NG.el('div', 'txt'); t.appendChild(NG.el('div', 't', 'Cue ' + c.index + (c.start ? ' · ' + c.start + ' → ' + c.end : ''))); t.appendChild(NG.el('div', 'd', c.text)); r.appendChild(t); results.appendChild(r) }) }
  }
  function renderSync(host) {
    var st = subStyle(), curDelay = Number(st.delayMs) || 0
    host.appendChild(NG.statGrid([['Subtitle delay', curDelay + ' ms'], ['A/V offset', (store.avOffsetMs || 0) + ' ms'], ['Sub delay applies', String(stats.avApplies)], ['Live nudge', '±10s']]))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Subtitle delay: negative = subtitles pehle, positive = baad me (base subStyle.delayMs). A/V sync offset subtitles ko audio ke against shift karta hai aur live stream par “Nudge” currentTime ko ± offset karta hai.'))
    var dInp = NG.el('input', 'vs-ng-input'); dInp.type = 'number'; dInp.step = '100'; dInp.value = String(curDelay); dInp.id = 'ngProSubDelay'; dInp.style.maxWidth = '180px'; host.appendChild(dInp)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Set subtitle delay', 'pri', function () { var r = setSubDelay(dInp.value); NG.toast(r.ok ? 'Subtitle delay: ' + ((r.subStyle || {}).delayMs || 0) + ' ms' : 'Failed'); NG.refreshPanel() }))
    bar.appendChild(NG.button('−250 ms', '', function () { setSubDelay(curDelay - 250); NG.refreshPanel() }))
    bar.appendChild(NG.button('+250 ms', '', function () { setSubDelay(curDelay + 250); NG.refreshPanel() }))
    host.appendChild(bar)
    var aInp = NG.el('input', 'vs-ng-input'); aInp.type = 'number'; aInp.step = '100'; aInp.value = String(store.avOffsetMs || 0); aInp.id = 'ngProAvOffset'; aInp.style.maxWidth = '180px'; host.appendChild(aInp)
    var bar2 = NG.el('div', 'vs-ng-chiprow')
    bar2.appendChild(NG.button('Set A/V offset', 'pri', function () { var ms = setAvOffsetMs(aInp.value); NG.toast('A/V offset: ' + ms + ' ms'); NG.refreshPanel() }))
    bar2.appendChild(NG.button('Nudge live −2s', '', function () { var r = nudgeLive(-2000); NG.toast(r.ok ? 'Live nudged −2s' : ('Nudge: ' + r.error)) }))
    bar2.appendChild(NG.button('Nudge live +2s', '', function () { var r = nudgeLive(2000); NG.toast(r.ok ? 'Live nudged +2s' : ('Nudge: ' + r.error)) }))
    host.appendChild(bar2)
    host.appendChild(NG.el('div', 'vs-ng-note', 'Note: browsers me per-track audio delay API nahi hai; isliye sync offset subtitles + live edge nudge se apply hota hai.'))
  }
  function renderSpeed(host) {
    var ch = currentChannel(), cur = ch ? store.speeds[String(ch.id)] : null
    var keys = Object.keys(store.speeds)
    host.appendChild(NG.statGrid([['Current channel', ch ? String(ch.name || ch.id).slice(0, 20) : '—'], ['Saved speed', cur ? cur + 'x' : '—'], ['Channels saved', String(keys.length)], ['Restores', String(stats.speedRestores)]]))
    host.appendChild(NG.toggleRow('ngProSpeedOn', 'Per-channel speed memory', 'Har channel ke liye playback speed yaad rakho aur next play par apply karo.', !!store.perChannelSpeed, function (on) { store.perChannelSpeed = !!on; save(); NG.refreshPanel() }))
    var bar = NG.el('div', 'vs-ng-chiprow')
    ;[0.75, 1, 1.25, 1.5, 2].forEach(function (sp) { bar.appendChild(NG.button(sp + 'x', cur === sp ? 'pri' : '', function () { var r = setChannelSpeed(sp); NG.toast(r.ok ? 'Speed ' + sp + 'x saved for channel' : ('Speed: ' + r.error)); NG.refreshPanel() })) })
    host.appendChild(bar)
    if (!keys.length) host.appendChild(NG.el('div', 'vs-ng-note', 'Abhi koi channel speed saved nahi. Player me channel chalate waqt upar presets se speed save karein.'))
    keys.slice(0, 12).forEach(function (id) { host.appendChild(NG.row({ title: id, desc: 'Saved speed ' + store.speeds[id] + 'x', right: store.speeds[id] + 'x', onClick: function () { delete store.speeds[id]; save(); NG.refreshPanel() } })) })
    host.appendChild(NG.el('div', 'vs-ng-note', 'Live TV par 1.25x/1.5x stream support depend karta hai; saved speed next play par apply hoti hai.'))
  }

  NG.addSettingsRow({ id: 'playbackpro', label: 'Subtitle & Playback Pro', desc: 'Subtitle presets, cue search, delay + A/V sync, per-channel speed', value: 'Open', open: function () { NG.openPanel('playbackpro') } })
  NG.register('playbackpro', { id: 'playbackpro', title: 'Subtitle & Playback Pro', tag: 'PLAYER', desc: 'Subtitle style presets, cue search, subtitle delay + live A/V nudge and per-channel speed memory.', panel: 'playbackpro', order: 75 })
  NG.refreshHubRow()
  window.__luciferPlaybackPro = {
    open: function () { return NG.openPanel('playbackpro') }, presets: function () { return PRESETS.slice() }, applyPreset: applyPreset, applySubPatch: applySubPatch, setSubDelay: setSubDelay, setAvOffsetMs: setAvOffsetMs, nudgeLive: nudgeLive, parseCues: parseCues, searchCues: searchCues, searchActiveTrack: searchActiveTrack, setChannelSpeed: setChannelSpeed, channelSpeed: channelSpeed, applyCurrentSpeed: applyCurrentSpeed,
    state: function () { return { preset: store.preset, avOffsetMs: store.avOffsetMs, speeds: Object.keys(store.speeds).length, stats: Object.assign({}, stats), subStyle: subStyle() } },
    _test: { PRESETS: PRESETS, applySubPatch: applySubPatch },
  }
})();
