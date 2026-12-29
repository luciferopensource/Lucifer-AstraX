/* ------------------------------------------------------------------ *
 *  TV / Desktop Pro controls:
 *  - Quick channel zapping (Ch+/Ch-, direct channel number, last recall)
 *  - Recents strip + floating TV mini player
 *  - Android TV voice search, Watch Next config, decoder/tunneling prefs
 *  - Windows always-on-top mini player, PiP, multi-window, shortcuts,
 *    system-tray recording
 * ------------------------------------------------------------------ */
var TVPRO_KEY = 'lucifer.desktop.tvpro.v1'
var TVPRO_RECENTS_KEY = 'lucifer.desktop.tvpro.recents.v1'
try { if (typeof FAM_COMPILED_KEYS !== 'undefined' && FAM_COMPILED_KEYS.indexOf(TVPRO_RECENTS_KEY) < 0) FAM_COMPILED_KEYS.push(TVPRO_RECENTS_KEY) } catch (e) { /* ignore */ }

var tpPrefs = {
  quickZap: true, recents: true, voice: true, watchNext: true,
  decoder: 'auto', tunneled: false, shortcuts: true, mini: true, recordTray: true, tuner: true,
}
try {
  var tpRaw = JSON.parse(localStorage.getItem(TVPRO_KEY) || '{}')
  if (tpRaw && typeof tpRaw === 'object') {
    if (typeof tpRaw.quickZap === 'boolean') tpPrefs.quickZap = tpRaw.quickZap
    if (typeof tpRaw.recents === 'boolean') tpPrefs.recents = tpRaw.recents
    if (typeof tpRaw.voice === 'boolean') tpPrefs.voice = tpRaw.voice
    if (typeof tpRaw.watchNext === 'boolean') tpPrefs.watchNext = tpRaw.watchNext
    if (tpRaw.decoder === 'auto' || tpRaw.decoder === 'hw' || tpRaw.decoder === 'sw') tpPrefs.decoder = tpRaw.decoder
    if (typeof tpRaw.tunneled === 'boolean') tpPrefs.tunneled = tpRaw.tunneled
    if (typeof tpRaw.shortcuts === 'boolean') tpPrefs.shortcuts = tpRaw.shortcuts
    if (typeof tpRaw.mini === 'boolean') tpPrefs.mini = tpRaw.mini
    if (typeof tpRaw.recordTray === 'boolean') tpPrefs.recordTray = tpRaw.recordTray
    if (typeof tpRaw.tuner === 'boolean') tpPrefs.tuner = tpRaw.tuner
  }
} catch (e) { /* ignore */ }
function tpSavePrefs() { try { localStorage.setItem(TVPRO_KEY, JSON.stringify(tpPrefs)) } catch (e) { /* ignore */ } }
function tpIsAndroidTV() { return !!(window.AndroidTV && typeof window.AndroidTV === 'object') }
function tpIsDesktop() { return !!(window.luciferDesktop && window.luciferDesktop.isDesktop) }
function tpIsTVWeb() { return typeof isTV !== 'undefined' && isTV }
var tpvT = function (s) { try { return famTr(s) } catch (e) { return s } }

/* ---------------- recents ---------------- */
function tpReadRecents() {
  try {
    var a = JSON.parse(localStorage.getItem(TVPRO_RECENTS_KEY) || '[]')
    return Array.isArray(a) ? a.map(String).slice(0, 16) : []
  } catch (e) { return [] }
}
var tpRecents = tpReadRecents()
function tpSaveRecents() { try { localStorage.setItem(TVPRO_RECENTS_KEY, JSON.stringify(tpRecents.slice(0, 16))) } catch (e) { /* ignore */ } tpWatchNextDirty = true; tpRecentsDirty = true }
function tpAddRecent(id) {
  id = String(id || '')
  if (!id) return
  var next = [id]
  for (var i = 0; i < tpRecents.length; i++) if (tpRecents[i] !== id && next.length < 14) next.push(tpRecents[i])
  tpRecents = next
  tpSaveRecents()
}
var tpMetaMapArr = null
var tpMetaMapOut = null
function tpMetaMap() {
  try {
    var d = scBuildMetas()
    var arr = d.metas
    if (arr === tpMetaMapArr && tpMetaMapOut) return tpMetaMapOut
    var out = {}
    for (var i = 0; i < arr.length; i++) out[arr[i].id] = arr[i]
    tpMetaMapArr = arr; tpMetaMapOut = out
    return out
  } catch (e) { return {} }
}
function tpCurrentMeta() {
  try {
    var app = window.__v && window.__v.App
    if (!app) return null
    var id = app.name === 'player' && app.params ? app.params.id : tpCurrentId
    return id ? (tpMetaMap()[String(id)] || null) : null
  } catch (e) { return null }
}
var tpRecentsDirty = true

/* ---------------- channel list / tuning ---------------- */
var tpCurrentId = ''
var tpLastId = ''
var tpNumBuffer = ''
var tpNumTimer = 0
var tpOsdTimer = 0
var tpOsdEl = null
var tpTrackSig = ''

/* Stable TV tuner channel table: the first time a channel is seen it takes the next
   tuner number (1, 2, 3 ...) and keeps it across reloads and late-loading sources. */
var TP_TUNER_KEY = 'lucifer.desktop.tvpro.tuner.v1'
var tpTunerTable = null
function tpTunerTableLoad() {
  if (tpTunerTable) return tpTunerTable
  tpTunerTable = { ids: [] }
  try {
    var j = JSON.parse(localStorage.getItem(TP_TUNER_KEY) || 'null')
    if (j && Array.isArray(j.ids)) {
      var seen = {}
      for (var i = 0; i < j.ids.length; i++) { var id = String(j.ids[i] || ''); if (id && !seen[id]) { seen[id] = 1; tpTunerTable.ids.push(id) } }
    }
  } catch (e) { /* ignore */ }
  return tpTunerTable
}
function tpTunerTableSave() { try { localStorage.setItem(TP_TUNER_KEY, JSON.stringify({ v: 1, ids: tpTunerTable ? tpTunerTable.ids : [] })) } catch (e) { /* ignore */ } }
function tpTunerTableSize() { return tpTunerTableLoad().ids.length }
function tpTunerAt(n) {
  n = Number(n)
  if (!n || n < 1) return null
  var tbl = tpTunerTableLoad()
  var id = tbl.ids[n - 1]
  if (!id) return null
  var m = tpFindMeta(id)
  if (!m || m.hidden || m.blocked || m.vod) return null
  return m
}
function tpLiveMetasRaw() {
  var d
  try { d = scBuildMetas() } catch (e) { return [] }
  var byId = {}
  d.metas.forEach(function (m) { byId[m.id] = m })
  var ids = d.metas.filter(function (m) { return !m.vod && !m.hidden && !m.blocked }).map(function (m) { return m.id })
  try { ids = slSortIds(ids) } catch (e) { /* ignore */ }
  var out = []
  ids.forEach(function (id) { if (byId[id]) out.push(byId[id]) })
  return out
}
function tpLiveMetas() {
  var raw = tpLiveMetasRaw()
  var tbl = tpTunerTableLoad()
  var rawById = {}, have = {}, changed = false
  raw.forEach(function (m) { rawById[m.id] = m })
  tbl.ids.forEach(function (id) { have[id] = 1 })
  if (!tbl.ids.length) {
    raw.forEach(function (m) { if (!have[m.id]) { tbl.ids.push(m.id); have[m.id] = 1; changed = true } })
  } else {
    raw.forEach(function (m) { if (!have[m.id]) { tbl.ids.push(m.id); have[m.id] = 1; changed = true } })
  }
  if (changed) tpTunerTableSave()
  var out = []
  for (var i = 0; i < tbl.ids.length; i++) { var m = rawById[tbl.ids[i]]; if (m) out.push(m) }
  return out
}
function tpFindMeta(id) {
  if (!id) return null
  try { return scBuildMetas().metas.find(function (m) { return m.id === String(id) }) || null } catch (e) { return null }
}
function tpPlayMeta(meta, opts) {
  if (!meta || meta.blocked || meta.hidden || !window.__v || !window.__v.App) return false
  var app = window.__v.App
  var list = tpLiveMetas()
  var chs = list.map(function (m) { return m.ch })
  if (chs.indexOf(meta.ch) < 0) chs.unshift(meta.ch)
  tpDestroyMini()
  try {
    app.go('player', { id: meta.id, chs: chs, list: 'jio', from: (opts && opts.from) || { name: app.name === 'player' ? 'home' : app.name, params: {} } })
  } catch (e) { return false }
  return true
}
function tpTune(meta, reason) {
  if (!meta) return false
  var prev = tpCurrentId
  try {
    var app = window.__v && window.__v.App
    if (app && app.name === 'player' && app.params && app.params.id) prev = String(app.params.id)
  } catch (e) { /* ignore */ }
  if (prev && prev !== meta.id) tpLastId = prev
  tpAddRecent(meta.id)
  tpCurrentId = meta.id
  var ok = tpPlayMeta(meta)
  if (ok) tpShowOsd(meta, reason || 'zap')
  else tpShowOsdText(tpvT('Blocked by Parental Lock'), meta.name, '')
  return ok
}
function tpZapStep(dir) {
  var list = tpLiveMetas()
  if (!list.length) { tpShowOsdText('—', tpvT('No channels available'), ''); return }
  var cur = tpCurrentId
  try {
    var app = window.__v && window.__v.App
    if (app && app.name === 'player' && app.params && app.params.id) cur = String(app.params.id)
  } catch (e) { /* ignore */ }
  var idx = -1
  for (var i = 0; i < list.length; i++) if (list[i].id === cur) { idx = i; break }
  var next = idx < 0 ? (dir < 0 ? list.length - 1 : 0) : (idx + dir + list.length) % list.length
  tpTune(list[next], dir < 0 ? 'prev' : 'next')
}
function tpRecallLast() {
  if (!tpLastId) { toast(tpvT('No previous channel')); return }
  var meta = tpFindMeta(tpLastId)
  if (!meta || meta.hidden || meta.blocked) { tpLastId = ''; toast(tpvT('No previous channel')); return }
  var from = tpCurrentId
  tpLastId = ''
  if (tpTune(meta, 'last') && from) tpLastId = from
}
function tpCommitNumber() {
  clearTimeout(tpNumTimer); tpNumTimer = 0
  var raw = tpNumBuffer; tpNumBuffer = ''
  if (!raw) return
  var n = Number(raw)
  var meta = tpTunerAt(n)
  if (!meta) {
    tpShowOsdText(raw, tpvT('No channel at this number'), tpTunerTableSize() + ' ' + tpvT('channels'))
    tpOsdTimer = setTimeout(tpHideOsd, 1800)
    return
  }
  tpTune(meta, 'number')
}
function tpDigit(d) {
  if (tpNumBuffer.length >= 4) tpNumBuffer = ''
  tpNumBuffer += String(d)
  clearTimeout(tpNumTimer)
  var preview = ''
  var meta = tpTunerAt(Number(tpNumBuffer))
  if (meta) preview = meta.name
  var prog = meta && tpPrefs.tuner ? tpTunerProgLine(meta) : ''
  var pos = meta ? tpNumBuffer + ' / ' + tpTunerTableSize() : ''
  tpShowOsdText(tpNumBuffer, preview || tpvT('Channel number'), preview ? tpvT('OK to tune') : (tpTunerTableSize() ? tpvT('No channel at this number') : ''), '', prog, pos)
  tpNumTimer = setTimeout(tpCommitNumber, 1500)
  if (tpKeypad && tpKeypad.open) tpKeypadRefresh()
}

/* ---------------- TV Tuner Mode helpers ---------------- */
function tpTunerFmtTime(ms) {
  try {
    var d = new Date(ms)
    var h = d.getHours(), m = d.getMinutes()
    var ap = h >= 12 ? 'pm' : 'am'
    h = h % 12; if (h === 0) h = 12
    return h + ':' + (m < 10 ? '0' + m : m) + ' ' + ap
  } catch (e) { return '' }
}
function tpTunerEpg(meta) {
  var out = { now: null, next: null }
  if (!meta) return out
  try {
    var epg = window.__luciferFreeEpg
    if (!epg || typeof epg.keyFor !== 'function' || typeof epg.now !== 'function') return out
    var key = epg.keyFor(meta.ch || {})
    if (!key) return out
    out.now = epg.now(key) || null
    if (typeof epg.next === 'function') out.next = epg.next(key) || null
  } catch (e) { /* ignore */ }
  return out
}
function tpTunerProgLine(meta) {
  var info = tpTunerEpg(meta)
  if (info.now && info.now.title) return 'Now: ' + info.now.title + '  \u00b7  ' + tpTunerFmtTime(info.now.start) + ' \u2013 ' + tpTunerFmtTime(info.now.end)
  if (info.next && info.next.title) return 'Next: ' + info.next.title + '  \u00b7  ' + tpTunerFmtTime(info.next.start)
  return ''
}
function tpTunerNumberOf(meta) {
  if (!meta) return 0
  var tbl = tpTunerTableLoad()
  var idx = tbl.ids.indexOf(String(meta.id))
  if (idx < 0) { tpLiveMetas(); idx = tbl.ids.indexOf(String(meta.id)) }
  return idx + 1
}

/* ---------------- zapping / tuner OSD ---------------- */
function tpEnsureOsd() {
  if (tpOsdEl && document.body && document.body.contains(tpOsdEl)) return tpOsdEl
  tpOsdEl = document.createElement('div')
  tpOsdEl.className = 'vs-zap-osd'
  tpOsdEl.style.display = 'none'
  document.body.appendChild(tpOsdEl)
  return tpOsdEl
}
function tpShowOsd(meta, reason) {
  var numN = tpTunerNumberOf(meta)
  var num = numN ? String(numN) : ''
  var hint = tpTunerTableSize() ? (tpLastId && tpLastId !== meta.id ? tpvT('Last channel') + ': ' + ((tpFindMeta(tpLastId) || {}).name || '') : '') : ''
  var sub = (meta.category || '') + (meta.quality ? '  \u00b7  ' + meta.quality : '') + (reason === 'last' ? '  \u00b7  ' + tpvT('Last channel') : '')
  var prog = tpPrefs.tuner ? tpTunerProgLine(meta) : ''
  var pos = num ? num + ' / ' + tpTunerTableSize() : ''
  tpShowOsdText(num || 'LIVE', meta.name, sub, hint, prog, pos)
  clearTimeout(tpOsdTimer)
  tpOsdTimer = setTimeout(tpHideOsd, tpPrefs.tuner ? 3600 : 2800)
}
function tpShowOsdText(big, title, sub, hint, prog, pos) {
  var el = tpEnsureOsd()
  el.innerHTML =
    '<div class="vs-zap-num">' + scEsc(big) + '</div>' +
    '<div class="vs-zap-main"><div class="vs-zap-title">' + scEsc(title || '') + '</div>' +
      (prog ? '<div class="vs-zap-prog">' + scEsc(prog) + '</div>' : '') +
      (sub ? '<div class="vs-zap-sub">' + scEsc(sub || '') + '</div>' : '') +
      (hint ? '<div class="vs-zap-hint">' + scEsc(hint) + '</div>' : '') +
    '</div><div class="vs-zap-side"><div class="vs-zap-tag">' + (tpPrefs.tuner ? 'TUNER' : 'CH') + '</div>' + (pos ? '<div class="vs-zap-pos">' + scEsc(pos) + '</div>' : '') + '</div>'
  el.style.display = 'flex'
  el.style.opacity = '1'
  clearTimeout(tpOsdTimer)
}
function tpHideOsd() {
  if (tpOsdEl) tpOsdEl.style.display = 'none'
}

/* ---------------- Channel-number keypad (TV Tuner Mode) ---------------- */
var tpKeypad = null
var TP_PAD_KEYS = [
  { id: '1', label: '1' }, { id: '2', label: '2' }, { id: '3', label: '3' }, { id: 'chup', label: 'CH+', cls: 'act' },
  { id: '4', label: '4' }, { id: '5', label: '5' }, { id: '6', label: '6' }, { id: 'chdown', label: 'CH\u2212', cls: 'act' },
  { id: '7', label: '7' }, { id: '8', label: '8' }, { id: '9', label: '9' }, { id: 'last', label: 'Last', cls: 'act' },
  { id: 'del', label: 'Del', cls: 'act' }, { id: '0', label: '0' }, { id: 'ok', label: 'OK', cls: 'ok' }, { id: 'close', label: 'Close', cls: 'act' },
]
function tpKeypadBuild() {
  if (tpKeypad && tpKeypad.el && document.body.contains(tpKeypad.el)) return tpKeypad
  var el = document.createElement('div')
  el.className = 'vs-tuner-pad'
  el.id = 'vsTunerPad'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-label', 'Channel number keypad')
  var card = document.createElement('div')
  card.className = 'vs-tuner-pad-card'
  var head = document.createElement('div')
  head.className = 'vs-tuner-pad-head'
  head.innerHTML = '<span class="vs-tuner-pad-title">Channel number</span><span class="vs-tuner-pad-tag">TUNER KEYPAD</span>'
  card.appendChild(head)
  var disp = document.createElement('div')
  disp.className = 'vs-tuner-pad-disp'
  disp.innerHTML = '<div class="vs-tuner-pad-digits" id="vsTunerPadDigits">\u2014</div><div class="vs-tuner-pad-info"><div class="vs-tuner-pad-name" id="vsTunerPadName">Type a channel number</div><div class="vs-tuner-pad-hint" id="vsTunerPadHint">Digits type karo \u00b7 OK to tune \u00b7 Back to close</div></div>'
  card.appendChild(disp)
  var grid = document.createElement('div')
  grid.className = 'vs-tuner-pad-grid'
  var btns = []
  for (var i = 0; i < TP_PAD_KEYS.length; i++) {
    ;(function (def, idx) {
      var b = document.createElement('div')
      b.className = 'vs-tuner-pad-btn' + (def.cls ? ' ' + def.cls : '')
      b.setAttribute('data-pad', def.id)
      b.setAttribute('role', 'button')
      b.textContent = def.label
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpKeypad.navUsed = true; tpKeypad.focusIdx = idx; tpKeypadAction(def.id); tpKeypadRefresh() })
      grid.appendChild(b)
      btns.push({ id: def.id, el: b })
    })(TP_PAD_KEYS[i], i)
  }
  card.appendChild(grid)
  el.appendChild(card)
  el.addEventListener('click', function (ev) { if (ev.target === el) tpKeypadClose() })
  document.body.appendChild(el)
  tpKeypad = { el: el, card: card, digitsEl: null, nameEl: null, hintEl: null, btns: btns, focusIdx: 5, navUsed: false, open: false, via: '' }
  tpKeypad.digitsEl = el.querySelector('#vsTunerPadDigits')
  tpKeypad.nameEl = el.querySelector('#vsTunerPadName')
  tpKeypad.hintEl = el.querySelector('#vsTunerPadHint')
  return tpKeypad
}
function tpKeypadChannelInfo() {
  if (tpNumBuffer) {
    var meta = tpTunerAt(Number(tpNumBuffer))
    if (meta) return { digits: tpNumBuffer, name: meta.name, hint: tpvT('OK to tune') + '  \u00b7  ' + (meta.category || 'Live TV'), prog: tpTunerProgLine(meta), ok: true }
    return { digits: tpNumBuffer, name: tpvT('No channel at this number'), hint: tpTunerTableSize() + ' ' + tpvT('channels'), prog: '', ok: false }
  }
  var curId = tpCurrentId
  try { var app = window.__v && window.__v.App; if (app && app.name === 'player' && app.params && app.params.id) curId = String(app.params.id) } catch (e) { /* ignore */ }
  var cur = curId ? tpFindMeta(curId) : null
  if (cur) return { digits: String(tpTunerNumberOf(cur) || '\u2014'), name: cur.name, hint: tpvT('Type a channel number'), prog: tpTunerProgLine(cur), ok: true }
  return { digits: '\u2014', name: tpvT('Type a channel number'), hint: tpvT('Digits type karo') + ' \u00b7 OK to tune', prog: '', ok: true }
}
function tpKeypadRefresh() {
  var pk = tpKeypad
  if (!pk) return
  var info = tpKeypadChannelInfo()
  if (pk.digitsEl) pk.digitsEl.textContent = info.digits || '\u2014'
  if (pk.nameEl) pk.nameEl.textContent = (info.name || '') + (info.prog ? '' : '')
  if (pk.hintEl) pk.hintEl.textContent = info.hint + (info.prog ? '  \u00b7  ' + info.prog : '')
  for (var i = 0; i < pk.btns.length; i++) pk.btns[i].el.classList.toggle('focus', i === pk.focusIdx)
  try { var o = tpEnsureOsd(); o.style.display = 'none' } catch (e) { /* ignore */ }
}
function tpKeypadOpen(via) {
  var pk = tpKeypadBuild()
  clearTimeout(tpNumTimer); tpNumTimer = 0; tpNumBuffer = ''
  pk.open = true; pk.via = via || 'key'; pk.navUsed = false; pk.focusIdx = 5
  pk.el.classList.add('open')
  tpHideOsd()
  try { if (window.__luciferAstraPlayer && typeof window.__luciferAstraPlayer.closePanel === 'function') { if (window.__luciferAstraPlayer.state && window.__luciferAstraPlayer.state().panel) window.__luciferAstraPlayer.closePanel(false) } } catch (e) { /* ignore */ }
  tpKeypadRefresh()
  return true
}
function tpKeypadClose() {
  if (!tpKeypad) return
  tpKeypad.open = false
  tpKeypad.el.classList.remove('open')
  clearTimeout(tpNumTimer); tpNumTimer = 0
  tpNumTimer = 0
}
function tpKeypadMove(dx, dy) {
  var pk = tpKeypad
  if (!pk || !pk.open) return
  pk.navUsed = true
  var idx = pk.focusIdx
  var col = idx % 4, row = Math.floor(idx / 4)
  col = (col + dx + 4) % 4
  row = (row + dy + 4) % 4
  pk.focusIdx = row * 4 + col
  tpKeypadRefresh()
}
function tpKeypadDigit(d) {
  var pk = tpKeypad
  if (!pk || !pk.open) return
  if (tpNumBuffer.length >= 4) tpNumBuffer = ''
  tpNumBuffer += String(d)
  pk.navUsed = false
  tpKeypadRefresh()
}
function tpKeypadDel() {
  tpNumBuffer = tpNumBuffer.slice(0, -1)
  tpKeypadRefresh()
}
function tpKeypadCommit() {
  var raw = tpNumBuffer
  if (!raw) return false
  var n = Number(raw)
  var meta = tpTunerAt(n)
  if (!meta) {
    tpKeypadRefresh()
    var pk = tpKeypad
    if (pk && pk.hintEl) pk.hintEl.textContent = tpvT('No channel at this number') + ' \u00b7 ' + tpTunerTableSize() + ' ' + tpvT('channels')
    return false
  }
  tpNumBuffer = ''
  tpKeypadClose()
  tpTune(meta, 'number')
  return true
}
function tpKeypadAction(id) {
  var pk = tpKeypad
  if (!pk || !pk.open) return
  if (/^[0-9]$/.test(id)) { tpKeypadDigit(id); return }
  if (id === 'del') { tpKeypadDel(); return }
  if (id === 'ok') { if (tpNumBuffer) tpKeypadCommit(); return }
  if (id === 'close') { tpKeypadClose(); return }
  if (id === 'chup') { tpNumBuffer = ''; tpZapStep(-1); tpKeypadRefresh(); return }
  if (id === 'chdown') { tpNumBuffer = ''; tpZapStep(1); tpKeypadRefresh(); return }
  if (id === 'last') { tpNumBuffer = ''; tpRecallLast(); tpKeypadRefresh(); return }
}

/* ---------------- TV mini player (floating native video) ---------------- */
var tpMini = null
function tpMiniState() { return tpMini ? { id: tpMini.id, name: tpMini.meta ? tpMini.meta.name : '' } : null }
function tpDestroyMini() {
  if (!tpMini) return
  try { if (tpMini.video) { tpMini.video.pause(); tpMini.video.removeAttribute('src'); try { tpMini.video.load() } catch (e) { /* ignore */ } } } catch (e) { /* ignore */ }
  try { if (tpMini.wrap && tpMini.wrap.parentNode) tpMini.wrap.parentNode.removeChild(tpMini.wrap) } catch (e) { /* ignore */ }
  tpMini = null
  tpRecentsDirty = true
}
function tpFindMiniUrl(meta) {
  return new Promise(function (resolve) {
    var ch = meta && meta.ch ? meta.ch : {}
    var url = String(ch.url || '')
    if (url && !/\.mpd(\?|$)/i.test(url) && !/\.mpd/i.test(url.split('?')[0])) { resolve(url); return }
    try {
      if (window.__v && typeof window.__v.resolve === 'function') {
        Promise.resolve(window.__v.resolve(ch)).then(function (res) {
          var p = res && res.play
          var u = String((p && p.url) || '')
          if (u && !/\.mpd(\?|$)/i.test(u) && !/\.mpd/i.test(u.split('?')[0])) resolve(u)
          else resolve('')
        }).catch(function () { resolve('') })
        return
      }
    } catch (e) { /* ignore */ }
    resolve('')
  })
}
function tpStartMiniPlayer(meta, url) {
  tpDestroyMini()
  var wrap = document.createElement('div')
  wrap.className = 'vs-mini'
  wrap.innerHTML =
    '<video playsinline autoplay preload="auto"></video>' +
    '<div class="vs-mini-bar"><div class="vs-mini-dot"></div><div class="vs-mini-title">' + scEsc(meta.name || '') + '</div>' +
      '<div class="vs-mini-btn" id="vsMiniRestore">' + scEsc(tpvT('Restore')) + '</div>' +
      '<div class="vs-mini-btn" id="vsMiniClose">✕</div></div>'
  document.body.appendChild(wrap)
  var video = wrap.querySelector('video')
  tpMini = { id: meta.id, meta: meta, wrap: wrap, video: video, url: url }
  video.addEventListener('error', function () {
    if (tpMini && tpMini.video === video) { toast(tpvT('Mini player is not available for this stream')); tpDestroyMini() }
  })
  try {
    video.src = url
    var pr = video.play()
    if (pr && typeof pr.catch === 'function') pr.catch(function () { try { video.muted = true; video.play().catch(function () { /* ignore */ }) } catch (e) { /* ignore */ } })
  } catch (e) { /* ignore */ }
  video.addEventListener('click', function () { try { if (video.paused) video.play(); else video.pause() } catch (e) { /* ignore */ } })
  wrap.querySelector('#vsMiniRestore').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpRestoreMiniPlayer() })
  wrap.querySelector('#vsMiniClose').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpDestroyMini(); tpRecentsDirty = true })
  tpRecentsDirty = true
}
function tpRestoreMiniPlayer() {
  var mini = tpMini
  if (!mini) return
  var meta = mini.meta
  tpDestroyMini()
  if (meta) tpTune(meta, 'restore')
}
function tpMinimizePlayer() {
  if (tpIsDesktop()) { tpEnterDesktopMini(); return }
  var meta = tpCurrentMeta()
  if (!meta) { toast(tpvT('Mini player is not available for this stream')); return }
  var chs = tpLiveMetas().map(function (m) { return m.ch })
  var from = null
  try { from = window.__v.App.params && window.__v.App.params.from } catch (e) { from = null }
  if (!from || !from.name) from = { name: 'home', params: {} }
  if (chs.indexOf(meta.ch) < 0) chs.unshift(meta.ch)
  tpFindMiniUrl(meta).then(function (url) {
    if (!url) { toast(tpvT('Mini player is not available for this stream')); return }
    try { window.__v.App.go(from.name, from.params || {}) } catch (e) { /* ignore */ }
    tpStartMiniPlayer(meta, url)
    tpRecentsDirty = true
  })
}

/* ---------------- HUD buttons in compiled player ---------------- */
var TP_ICON_MINI = 'M19 7h-8v6h8V7zm4-2H1v14h22V5zm-2 12H3V7h18v10zM7 9h4v2H7V9z'
var TP_ICON_PIP = 'M19 11h-8v6h8v-6zm4 8V5c0-1.1-.9-2-2-2H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.98h18v14.04z'
var TP_ICON_REC = 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm0-13c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5z'
var TP_ICON_MINI_ON = 'M21 3H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14zM8 15h8v-2H8v2z'
function tpEnsureHudButtons() {
  if (typeof isPlayer !== 'function' || !isPlayer()) return
  var ctl = document.querySelector('.screen.player .ctl, .screen.player .hud .ctl')
  if (!ctl) return
  if (!ctl.querySelector('[data-tp-hud="mini"]') && typeof pbMakeHudBtn === 'function') {
    var miniLabel = tpIsTVWeb() ? tpvT('Mini player') : tpvT('Mini player')
    var bMini = pbMakeHudBtn(TP_ICON_MINI, miniLabel, function () { tpMinimizePlayer() })
    bMini.setAttribute('data-tp-hud', 'mini'); bMini.setAttribute('title', miniLabel)
    ctl.appendChild(bMini)
  }
  if (tpIsDesktop() && !ctl.querySelector('[data-tp-hud="pip"]') && typeof pbMakeHudBtn === 'function') {
    var bPip = pbMakeHudBtn(TP_ICON_PIP, tpvT('Picture-in-Picture'), function () { tpTogglePiP() })
    bPip.setAttribute('data-tp-hud', 'pip'); ctl.appendChild(bPip)
  }
  if (tpIsDesktop() && !ctl.querySelector('[data-tp-hud="record"]') && typeof pbMakeHudBtn === 'function') {
    var lbl = tpRecording ? tpvT('Stop recording') : tpvT('Start recording')
    var bRec = pbMakeHudBtn(TP_ICON_REC, lbl, function () { tpToggleRecording() })
    bRec.setAttribute('data-tp-hud', 'record'); bRec.classList.toggle('vs-rec-on', !!tpRecording)
    ctl.appendChild(bRec)
  } else if (tpIsDesktop()) {
    var recBtn = ctl.querySelector('[data-tp-hud="record"]')
    if (recBtn) {
      var sp = recBtn.querySelector('.vs-pb-lbl')
      var want = tpRecording ? tpvT('Stop recording') : tpvT('Start recording')
      if (sp && sp.textContent !== want) sp.textContent = want
      recBtn.classList.toggle('vs-rec-on', !!tpRecording)
    }
  }
  if (tpIsTVWeb() && !ctl.querySelector('[data-tp-hud="recents"]') && typeof pbMakeHudBtn === 'function') {
    var bRec2 = pbMakeHudBtn('M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z', tpvT('Recent channels'), function () { tpShowRecentsDialog() })
    bRec2.setAttribute('data-tp-hud', 'recents')
    ctl.appendChild(bRec2)
  }
}

/* ---------------- TV Tuner Mode HUD cluster + guide live preview badge ---------------- */
function tpEnsureTunerHud() {
  var top = document.querySelector('.screen.player .vs-ap .vs-ap-top')
  if (!top) return
  var g = top.querySelector('.vs-ap-tuner-group')
  if (!tpPrefs.tuner) { if (g && g.parentNode) g.parentNode.removeChild(g); return }
  if (g) return
  g = document.createElement('div')
  g.className = 'vs-ap-tuner-group'
  g.setAttribute('role', 'group')
  g.setAttribute('aria-label', 'TV Tuner')
  var defs = [
    { id: 'chup', label: 'CH+', key: 'tuner-chup', title: 'Channel up' },
    { id: 'chdown', label: 'CH\u2212', key: 'tuner-chdown', title: 'Channel down' },
    { id: 'last', label: 'Last', key: 'tuner-last', title: 'Last channel (L / Backspace / 0)' },
    { id: 'keypad', label: 'Keypad', key: 'tuner-keypad', title: 'Channel number keypad (K)' },
  ]
  defs.forEach(function (d) {
    var b = document.createElement('button')
    b.type = 'button'
    b.className = 'vs-tun-btn' + (d.id === 'keypad' ? ' vs-tun-keypad' : '')
    b.setAttribute('data-f', '')
    b.setAttribute('data-ap-key', d.key)
    b.setAttribute('data-tun-btn', d.id)
    b.setAttribute('title', d.title)
    b.textContent = d.label
    b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpRunTunerHud(d.id) })
    g.appendChild(b)
  })
  top.appendChild(g)
}
function tpRunTunerHud(id) {
  if (id === 'keypad') { tpKeypadOpen('hud'); return }
  if (id === 'chup') { tpZapStep(-1); return }
  if (id === 'chdown') { tpZapStep(1); return }
  if (id === 'last') { tpRecallLast(); return }
}
function tpEnsureGuidePreview() {
  // 1. Quick Guide overlay (the TV/Desktop guide): live preview video behind the grid (preview mode)
  //    or the live player behind the transparent overlay (player mode).
  var qgRoot = document.querySelector('.vs-qg')
  var st = null
  try { st = window.__luciferQuickGuide && typeof window.__luciferQuickGuide.state === 'function' ? window.__luciferQuickGuide.state() : null } catch (e) { st = null }
  var qgTag = qgRoot ? qgRoot.querySelector('.vs-tun-qg-tag') : null
  var wantQg = !!(tpPrefs.tuner && qgRoot && st && st.open)
  if (wantQg) {
    if (!qgTag) {
      qgTag = document.createElement('div')
      qgTag.className = 'vs-tun-prev-tag vs-tun-qg-tag'
      qgRoot.appendChild(qgTag)
    }
    var bg = st.bgVideo || null
    var live = bg ? !!(bg.classList.contains('on') || (!bg.paused && bg.readyState >= 2 && bg.currentTime > 0)) : true
    qgTag.style.display = live ? 'flex' : 'none'
    if (live) {
      var ch = st.filtered && st.focus ? st.filtered[st.focus.row] : null
      var num = 0, name = ''
      if (ch) {
        name = String(ch.name || '')
        var meta = tpFindMeta(ch.id)
        if (meta) num = tpTunerNumberOf(meta)
      }
      var txt = 'LIVE PREVIEW' + (num ? '  \u00b7  CH ' + num : '') + (name ? '  \u00b7  ' + name : '')
      if (qgTag.textContent !== txt) qgTag.textContent = txt
    }
  } else if (qgTag && qgTag.parentNode) {
    qgTag.parentNode.removeChild(qgTag)
  }
  // 2. Legacy full Guide screen with the .gart preview tile (when present).
  var g = document.querySelector('.screen .gpanel .gart')
  if (!g) return
  var tag = g.querySelector('.vs-tun-prev-tag:not(.vs-tun-qg-tag)')
  if (!tag) {
    tag = document.createElement('div')
    tag.className = 'vs-tun-prev-tag'
    g.appendChild(tag)
  }
  var on = !!(tpPrefs.tuner && g.querySelector('video.on'))
  tag.style.display = on ? 'flex' : 'none'
  if (!on) return
  var focusEl = document.querySelector('.screen .ggrid .gblk.focus')
  var row = focusEl && focusEl.closest ? focusEl.closest('.grow') : null
  var num2 = row ? ((row.querySelector('.gcell .gn') || {}).textContent || '').trim() : ''
  var name2 = row ? ((row.querySelector('.gcell .gnm') || {}).textContent || '').trim() : ''
  var txt2 = 'LIVE PREVIEW' + (num2 ? '  \u00b7  CH ' + num2 : '') + (name2 ? '  \u00b7  ' + name2 : '')
  if (tag.textContent !== txt2) tag.textContent = txt2
}

/* ---------------- desktop: mini mode / PiP / shortcuts / recording ---------------- */
var tpDesktopMini = false
var tpRecording = false
var tpRecorder = null
var tpRecordStream = null
var tpRecordChannel = ''
var tpDesktopListeners = false
function tpApplyDesktopMiniUi(active) {
  tpDesktopMini = !!active
  try { document.documentElement.classList.toggle('vs-mini-mode', tpDesktopMini) } catch (e) { /* ignore */ }
  var badge = document.getElementById('vsDesktopMiniRestore')
  if (tpDesktopMini) {
    if (!badge) {
      badge = document.createElement('div')
      badge.id = 'vsDesktopMiniRestore'
      badge.className = 'vs-desktop-mini-restore'
      badge.setAttribute('data-f', '')
      badge.setAttribute('role', 'button')
      badge.textContent = tpvT('Restore')
      badge.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpExitDesktopMini() })
      document.body.appendChild(badge)
    } else badge.textContent = tpvT('Restore')
  } else if (badge && badge.parentNode) badge.parentNode.removeChild(badge)
}
function tpEnterDesktopMini() {
  if (!tpIsDesktop()) { tpMinimizePlayer(); return }
  if (!isPlayer()) { toast(tpvT('Open a channel to use the mini player')); return }
  Promise.resolve(window.luciferDesktop.miniPlayerEnter()).then(function (res) {
    tpApplyDesktopMiniUi(!res || res.active !== false)
  }).catch(function () { toast(tpvT('Mini player is not available')); })
}
function tpExitDesktopMini() {
  if (!tpIsDesktop()) return
  Promise.resolve(window.luciferDesktop.miniPlayerExit()).then(function () { tpApplyDesktopMiniUi(false) }).catch(function () { tpApplyDesktopMiniUi(false) })
}
function tpTogglePiP() {
  if (!tpIsDesktop()) { toast(tpvT('Picture-in-Picture') + ': ' + tpvT('Only on Windows desktop')); return }
  var video = null
  try { video = (typeof pbPlayerVideo === 'function' && pbPlayerVideo()) || document.querySelector('.screen.player video') } catch (e) { video = null }
  if (!video) { toast(tpvT('Open a channel to use Picture-in-Picture')); return }
  try {
    if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(function () {}); return }
    if (!document.pictureInPictureEnabled || typeof video.requestPictureInPicture !== 'function') { toast(tpvT('Picture-in-Picture is not available for this stream')); return }
    video.disablePictureInPicture = false
    var p = video.requestPictureInPicture()
    if (p && typeof p.catch === 'function') p.catch(function () { toast(tpvT('Picture-in-Picture is not available for this stream')) })
  } catch (e) { toast(tpvT('Picture-in-Picture is not available for this stream')) }
}
function tpNewWindow() {
  if (!tpIsDesktop()) return
  try { Promise.resolve(window.luciferDesktop.newWindow()).catch(function () {}) } catch (e) { /* ignore */ }
}
function tpRecordingSummary() { return tpRecording ? (tpvT('Recording') + ': ' + tpRecordChannel) : '' }
function tpStartRecording() {
  if (!tpIsDesktop()) { toast(tpvT('Recording is only available on Windows desktop')); return }
  if (tpRecording) return
  if (!isPlayer()) { toast(tpvT('Open a channel to start recording')); return }
  var video = null
  try { video = (typeof pbPlayerVideo === 'function' && pbPlayerVideo()) || document.querySelector('.screen.player video') } catch (e) { video = null }
  if (!video || typeof video.captureStream !== 'function' || typeof window.MediaRecorder !== 'function') { toast(tpvT('Recording is not supported for this stream')); return }
  var meta = tpCurrentMeta()
  var name = (meta && meta.name) || 'Channel'
  var mime = ''
  var candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  for (var i = 0; i < candidates.length; i++) {
    try { if (MediaRecorder.isTypeSupported(candidates[i])) { mime = candidates[i]; break } } catch (e) { /* ignore */ }
  }
  try {
    var stream = video.captureStream()
    if (!stream) { toast(tpvT('Recording is not supported for this stream')); return }
    var rec = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4500000 }) : new MediaRecorder(stream)
    tpRecordStream = stream; tpRecorder = rec; tpRecordChannel = name
    var started = false
    rec.ondataavailable = function (ev) {
      if (!ev.data || !ev.data.size) return
      try {
        ev.data.arrayBuffer().then(function (buf) {
          if (tpRecording && window.luciferDesktop && typeof window.luciferDesktop.recordChunk === 'function') window.luciferDesktop.recordChunk(new Uint8Array(buf))
        }).catch(function () {})
      } catch (e) { /* ignore */ }
    }
    rec.onerror = function () { tpStopRecording(); toast(tpvT('Recording failed')) }
    rec.onstop = function () {
      try { if (window.luciferDesktop && typeof window.luciferDesktop.recordStop === 'function') Promise.resolve(window.luciferDesktop.recordStop()).then(function (r) { if (r && r.path) toast(tpvT('Recording saved') + ': ' + String(r.path).split(/[\\/]/).pop()) }).catch(function () {}) } catch (e) { /* ignore */ }
    }
    var pr = window.luciferDesktop.recordStart({ name: name, mime: mime || 'video/webm' })
    Promise.resolve(pr).then(function (res) {
      if (!res || !res.ok) { try { rec.stop() } catch (e) { /* ignore */ } toast(tpvT('Recording failed') + (res && res.error ? ': ' + res.error : '')); return }
      tpRecording = true; started = true
      try { rec.start(1000) } catch (e) { tpRecording = false; toast(tpvT('Recording failed')); return }
      toast(tpvT('Recording started'))
      tpRefreshHudLabels()
    }).catch(function () { try { rec.stop() } catch (e) { /* ignore */ } toast(tpvT('Recording failed')) })
  } catch (e) { toast(tpvT('Recording failed')) }
}
function tpStopRecording(silent) {
  if (!tpRecording) return
  tpRecording = false
  try { if (tpRecorder && tpRecorder.state !== 'inactive') tpRecorder.stop() } catch (e) { /* ignore */ }
  try { if (tpRecordStream && tpRecordStream.getTracks) tpRecordStream.getTracks().forEach(function (t) { try { t.stop() } catch (e) { /* ignore */ } }) } catch (e) { /* ignore */ }
  tpRecorder = null; tpRecordStream = null
  tpRefreshHudLabels()
  if (!silent) toast(tpvT('Recording stopped'))
}
function tpToggleRecording() { if (tpRecording) tpStopRecording(); else tpStartRecording() }
function tpRefreshHudLabels() {
  try {
    var recBtn = document.querySelector('.screen.player [data-tp-hud="record"]')
    if (recBtn) {
      var sp = recBtn.querySelector('.vs-pb-lbl')
      if (sp) sp.textContent = tpRecording ? tpvT('Stop recording') : tpvT('Start recording')
      recBtn.classList.toggle('vs-rec-on', !!tpRecording)
    }
  } catch (e) { /* ignore */ }
}
function tpShowShortcuts() {
  slOpenModal(function (dlg) {
    var rows = [
      ['Space', 'Play or pause'], ['← / →', 'Seek 10 seconds'], ['↑ / ↓', 'Volume'], ['M', 'Mute or unmute'],
      ['F', 'Fullscreen'], ['P', 'Picture-in-Picture'], ['T', 'Always-on-top mini player'], ['R', 'Start / stop recording'],
      ['PageUp / PageDown', 'Previous / next channel'], ['0–9', 'Type a channel number, OK to tune'], ['Backspace', 'Last channel'],
      ['?', 'Shortcut help'], ['Ctrl+Shift+N', 'Open new window'], ['Ctrl+1 … Ctrl+5', 'Home, Browse, Favourites, Search, Settings'], ['Esc', 'Back / restore from mini player'],
    ]
    var html = '<h3>' + scEsc(tpvT('Keyboard shortcuts')) + '</h3><div class="vs-lib-dlgsub">' + scEsc(tpvT('Windows desktop shortcuts — they do not fire while typing in a text field.')) + '</div><div class="vs-fam-kslist">'
    rows.forEach(function (r) { html += '<div class="vs-fam-ksrow"><span class="vs-fam-kskey">' + scEsc(r[0]) + '</span><span>' + scEsc(tpvT(r[1])) + '</span></div>' })
    html += '</div><div class="vs-lib-dlgactions"><div class="vs-lib-btn primary" data-f role="button" id="tpKsClose">' + scEsc(tpvT('Close')) + '</div></div>'
    dlg.innerHTML = html
    dlg.querySelector('#tpKsClose').addEventListener('click', function () { slCloseModal() })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '#tpKsClose')
  })
}
function tpShowRecentsDialog() {
  var list = tpRecentsMetas()
  var opener = document.querySelector('#vsRecentsAll') || (tpRecentsWrap && tpRecentsWrap.querySelector('[data-tprc]')) || document.querySelector('.hscroll .focus')
  slOpenModal(function (dlg) {
    var html = '<h3>' + scEsc(tpvT('Recent channels')) + '</h3><div class="vs-lib-dlgsub">' + scEsc(tpvT('Pick a channel to tune immediately.')) + '</div><div class="vs-fam-mpicklist">'
    if (!list.length) html += '<div class="vs-sc-empty">' + scEsc(tpvT('No recent channels yet.')) + '</div>'
    list.forEach(function (m, idx) {
      html += '<div class="vs-fam-mpickrow" data-f role="button" data-tp-rc="' + scEsc(m.id) + '"><span class="vs-fam-tick">' + (idx + 1) + '</span><span class="vs-fam-mpickname">' + scEsc(m.name) + '</span><span class="vs-fam-mpickhint">' + scEsc((m.category || '') + '  ' + (m.quality || '')) + '</span></div>'
    })
    html += '</div><div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="tpRcClose">' + scEsc(tpvT('Close')) + '</div></div>'
    dlg.innerHTML = html
    $$('[data-tp-rc]', dlg).forEach(function (row) {
      row.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        var id = row.getAttribute('data-tp-rc'); slCloseModal(false)
        var meta = tpFindMeta(id); if (meta) tpTune(meta, 'recent')
      })
    })
    dlg.querySelector('#tpRcClose').addEventListener('click', function () { slCloseModal() })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '[data-tp-rc]')
  }, opener)
}

/* ---------------- recents strip on Home ---------------- */
var tpRecentsWrap = null
var tpRecentsClosed = false
function tpHideRecentsStrip() {
  tpRecentsClosed = true
  if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
  tpRecentsWrap = null
  try {
    var hscroll = document.querySelector('.screen .hscroll') || document.querySelector('.screen')
    var target = hscroll && hscroll.querySelector('[data-f]')
    if (target && window.__v && window.__v.focus) window.__v.focus(target)
  } catch (e) { /* ignore */ }
}
function tpRecentsMetas() {
  var mm = tpMetaMap()
  var out = []
  var seen = {}
  tpRecents.forEach(function (id) {
    var m = mm[id]
    if (m && !m.vod && !m.hidden && !m.blocked && !seen[id]) { seen[id] = 1; out.push(m) }
  })
  if (tpMini && tpMini.id && !seen[tpMini.id]) { var cur = mm[tpMini.id]; if (cur) { seen[tpMini.id] = 1; out.unshift(cur) } }
  return out.slice(0, 12)
}
function tpEnsureRecentsStrip() {
  if (!tpPrefs.recents || tpRecentsClosed) {
    if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
    tpRecentsWrap = null; return
  }
  var home = isHome()
  if (!home) { tpRecentsWrap = null; return }
  var hscroll = $('.hscroll')
  if (!hscroll) return
  if (document.querySelector('.dlg-bg')) return
  if (!tpRecents.length && !(tpMini && tpMini.id)) {
    if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
    tpRecentsWrap = null; return
  }
  var list = tpRecentsMetas()
  var mini = tpMini ? tpMini.id : ''
  if (!list.length) {
    if (tpRecentsWrap && tpRecentsWrap.parentNode) tpRecentsWrap.parentNode.removeChild(tpRecentsWrap)
    tpRecentsWrap = null; return
  }
  if (!tpRecentsWrap || !document.body.contains(tpRecentsWrap) || tpRecentsWrap.parentNode !== hscroll) {
    tpRecentsWrap = document.createElement('div')
    tpRecentsWrap.className = 'vs-recents-sec'
    hscroll.insertBefore(tpRecentsWrap, hscroll.firstChild)
    tpRecentsWrap.__sig = ''
  }
  var sig = list.map(function (m) { return m.id }).join(',') + '|' + mini + '|' + famI18nLang + '|' + JSON.stringify(tpRecents.slice(0, 4))
  if (tpRecentsWrap.__sig === sig) return
  tpRecentsWrap.__sig = sig
  tpRecentsWrap.innerHTML =
    '<div class="vs-recents-head"><span class="vs-recents-title">' + scEsc(tpvT('Recent channels')) + '</span>' +
      (mini ? '<span class="vs-recents-watch">▶ ' + scEsc(tpvT('Watching now')) + ': ' + scEsc((tpMini.meta || {}).name || '') + '</span>' : '<span class="vs-recents-sub">' + scEsc(tpvT('Press OK to tune · Ch+ / Ch− or digits anywhere on Home')) + '</span>') +
      '<span class="vs-recents-all" data-f role="button" id="vsRecentsAll">' + scEsc(tpvT('See all')) + '</span>' +
      '<span class="vs-recents-close" data-f role="button" id="vsRecentsClose" aria-label="' + scEsc(tpvT('Close')) + '" title="' + scEsc(tpvT('Close')) + '">×</span></div>' +
    '<div class="vs-recents-strip">' + list.map(function (m, idx) {
      var watching = mini && m.id === mini
      return '<div class="vs-recent-card' + (watching ? ' watching' : '') + '" data-f role="button" data-tprc="' + scEsc(m.id) + '">' +
        '<div class="vs-recent-num">' + (idx + 1) + '</div>' +
        '<div class="vs-recent-main"><div class="vs-recent-name">' + scEsc(m.name) + '</div>' +
          '<div class="vs-recent-meta">' + scEsc((m.category || '') + (m.quality ? '  ·  ' + m.quality : '') + (watching ? '  ·  ' + tpvT('Watching now') : '')) + '</div></div>' +
        (watching ? '<div class="vs-recent-play">▶</div>' : '') + '</div>'
    }).join('') + '</div>'
  var allBtn = tpRecentsWrap.querySelector('#vsRecentsAll')
  if (allBtn) allBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpShowRecentsDialog() })
  var closeBtn = tpRecentsWrap.querySelector('#vsRecentsClose')
  if (closeBtn) closeBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); tpHideRecentsStrip() })
  $$('[data-tprc]', tpRecentsWrap).forEach(function (card) {
    card.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      var id = card.getAttribute('data-tprc')
      if (tpMini && tpMini.id === id) { tpRestoreMiniPlayer(); return }
      var meta = tpFindMeta(id); if (meta) tpTune(meta, 'recent')
    })
  })
  try { var api = window.__luciferSourceApi; if (api && api.scope) api.scope(document) } catch (e) { /* ignore */ }
}

/* ---------------- Watch Next / Android TV ---------------- */
var tpWatchNextDirty = true
var tpWatchNextTimer = 0
function tpSyncWatchNext(force) {
  if (!tpIsAndroidTV() || !tpPrefs.watchNext) return
  if (!window.AndroidTV || typeof window.AndroidTV.syncWatchNext !== 'function') return
  var now = Date.now()
  if (!force && tpWatchNextTimer && now - tpWatchNextTimer < 2500) return
  tpWatchNextTimer = now
  try {
    var mm = tpMetaMap()
    var items = []
    var seen = {}
    tpRecents.forEach(function (id) {
      var m = mm[id]
      if (m && !m.hidden && !m.blocked && !seen[id] && items.length < 10) {
        seen[id] = 1
        items.push({ id: m.id, name: m.name, category: m.category || '', language: m.language || '', logo: String(m.ch.logo || ''), kind: 'continue' })
      }
    })
    Object.keys(mm).forEach(function (id) {
      var m = mm[id]
      if (m && m.fav && !m.hidden && !m.blocked && !seen[id] && items.length < 14) {
        seen[id] = 1
        items.push({ id: m.id, name: m.name, category: m.category || '', language: m.language || '', logo: String(m.ch.logo || ''), kind: 'watchlist' })
      }
    })
    window.AndroidTV.syncWatchNext(JSON.stringify(items))
    tpWatchNextDirty = false
  } catch (e) { /* ignore */ }
}
function tpVoiceSearch() {
  if (!tpIsAndroidTV()) { toast(tpvT('Voice search is only available on Android TV')); return }
  if (!window.AndroidTV || typeof window.AndroidTV.startVoiceSearch !== 'function') { toast(tpvT('Voice search is not available on this device')); return }
  try {
    var app = window.__v && window.__v.App
    if (app && app.name !== 'search') { app.go('search', { q: scState && scState.q || '' }); }
    toast(tpvT('Listening… speak now'))
    setTimeout(function () { try { window.AndroidTV.startVoiceSearch() } catch (e) { /* ignore */ } }, 260)
  } catch (e) { /* ignore */ }
}
window.__luciferVoiceResult = function (text) {
  if (!text) return
  try {
    var app = window.__v && window.__v.App
    if (!app) return
    if (app.name === 'search') {
      scState.q = String(text).slice(0, 80)
      var inp = document.getElementById('vsScInput')
      if (inp) inp.value = scState.q
      clearTimeout(scDebounce); scRunSearch(true)
    } else {
      app.go('search', { q: String(text).slice(0, 80), voice: true })
    }
  } catch (e) { /* ignore */ }
}
window.__luciferVoiceKey = function () { tpVoiceSearch() }
window.__luciferWatchNextOpen = function (id) {
  try {
    var meta = tpFindMeta(String(id || ''))
    if (meta) { tpTune(meta, 'watchnext'); return true }
  } catch (e) { /* ignore */ }
  return false
}

/* ---------------- remote / keyboard capture ---------------- */
function tpHudPresent() { return !!(document.querySelector('.dlg-bg')) }
function tpTypingTarget(ev) {
  var t = ev && ev.target
  if (t && t.tagName && /^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName)) return true
  if (t && t.isContentEditable) return true
  var a = document.activeElement
  if (a && a.tagName && /^(INPUT|TEXTAREA)$/i.test(a.tagName)) return true
  if (a && a.isContentEditable) return true
  return false
}
function tpScreenKind() {
  try {
    var app = window.__v && window.__v.App
    var name = app ? app.name : ''
    if (isPlayer()) return 'player'
    if (document.querySelector('.screen.vs-lib-screen, .screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-tvpro-screen, .screen.vs-appearance-screen')) return 'overlay'
    if (document.querySelector('.set-main')) return 'settings'
    if (document.querySelector('.screen.disclaimer, .screen.login, .screen.language')) return 'locked'
    if (isHome()) return 'home'
    if (isBrowse()) return 'browse'
    if (name === 'search') return 'search'
    if (name === 'guide') return 'guide'
    if (name === 'player') return 'player'
    return 'other'
  } catch (e) { return 'other' }
}
function tpCanZap() {
  if (!tpPrefs.quickZap) return false
  if (slModal || tpHudPresent()) return false
  var k = tpScreenKind()
  if (k === 'settings' || k === 'overlay' || k === 'locked') return false
  return k === 'home' || k === 'browse' || k === 'search' || k === 'guide' || k === 'player' || k === 'other'
}
function tpKeyName(ev) {
  return String(ev.key || '')
}
function tpHandleKeydown(ev) {
  if (window.__luciferQuickGuideActive) return
  if (ev.__vsTpHandled) return
  var key = tpKeyName(ev)
  var code = Number(ev.keyCode || ev.which || 0)
  // 1. Desktop mini-player mode: Esc / Enter restores the main window mode.
  if (tpDesktopMini && (key === 'Escape' || key === 'Enter' || code === 461 || code === 10009)) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpExitDesktopMini(); return
  }
  // 2. Back while TV mini player is active restores full playback.
  if (tpMini && !tpDesktopMini && !slModal && !tpHudPresent() && typeof isBackEvent === 'function' && isBackEvent(ev)) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpRestoreMiniPlayer(); return
  }
  // 2b. Back while focus is inside the Home recents strip closes the strip.
  if (!slModal && !tpHudPresent() && tpRecentsWrap && tpRecentsWrap.parentNode && typeof isBackEvent === 'function' && isBackEvent(ev)) {
    var focusedInRecents = document.querySelector('.focus') || document.activeElement
    if (focusedInRecents && tpRecentsWrap.contains(focusedInRecents)) {
      ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation(); tpHideRecentsStrip(); return
    }
  }
  // 2c. TV Tuner Mode keypad captures navigation / digits / OK while open.
  if (tpKeypad && tpKeypad.open) {
    ev.preventDefault()
    try { ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
    if (key === 'Escape' || code === 27 || code === 461 || code === 10009) { tpKeypadClose(); return }
    if (key === 'Backspace' || key === 'Delete' || code === 8 || code === 46) { tpKeypadDel(); return }
    var pkd = -1
    if (code >= 48 && code <= 57) pkd = code - 48
    else if (code >= 96 && code <= 105) pkd = code - 96
    else if (/^[0-9]$/.test(key)) pkd = Number(key)
    if (pkd >= 0 && !ev.ctrlKey && !ev.altKey && !ev.metaKey) { tpKeypadDigit(pkd); return }
    if (code === 13 || code === 23 || code === 66 || key === 'Enter') {
      if (ev.repeat) return
      if (tpKeypad.navUsed) { var pkb = tpKeypad.btns[tpKeypad.focusIdx]; if (pkb) tpKeypadAction(pkb.id); tpKeypadRefresh() }
      else if (tpNumBuffer) tpKeypadCommit()
      return
    }
    if (code === 38 || key === 'ArrowUp') { tpKeypadMove(0, -1); return }
    if (code === 40 || key === 'ArrowDown') { tpKeypadMove(0, 1); return }
    if (code === 37 || key === 'ArrowLeft') { tpKeypadMove(-1, 0); return }
    if (code === 39 || key === 'ArrowRight') { tpKeypadMove(1, 0); return }
    if (code === 33 || code === 427) { tpKeypadAction('chup'); return }
    if (code === 34 || code === 428) { tpKeypadAction('chdown'); return }
    return
  }
  // 3. Desktop keyboard shortcuts.
  var typing = tpTypingTarget(ev)
  if (tpPrefs.tuner && !typing && tpCanZap() && (key === 'k' || key === 'K' || code === 75) && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpKeypadOpen('key'); return
  }
  if (tpIsDesktop() && tpPrefs.shortcuts && !typing && !tpHudPresent()) {
    if (ev.ctrlKey && ev.shiftKey && (code === 78 || key === 'N' || key === 'n')) { ev.preventDefault(); ev.stopImmediatePropagation(); tpNewWindow(); return }
    if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && code >= 49 && code <= 53) {
      var targets = ['home', 'browse', 'favs', 'search', 'settings']
      ev.preventDefault(); ev.stopImmediatePropagation()
      try { window.__v.App.go(targets[code - 49]) } catch (e) { /* ignore */ }
      return
    }
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return
    if (key === '?' || (ev.shiftKey && code === 191)) { ev.preventDefault(); ev.stopImmediatePropagation(); tpShowShortcuts(); return }
    if (isPlayer()) {
      var video = null
      try { video = (typeof pbPlayerVideo === 'function' && pbPlayerVideo()) || document.querySelector('.screen.player video') } catch (e) { video = null }
      if (key === ' ' || code === 32) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video) { if (video.paused) video.play().catch(function () {}); else video.pause() }
        return
      }
      if (key === 'ArrowLeft' || code === 37 || key === 'ArrowRight' || code === 39) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video && isFinite(video.duration) && video.duration > 0) video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + (key === 'ArrowLeft' || code === 37 ? -10 : 10)))
        return
      }
      if (key === 'ArrowUp' || code === 38 || key === 'ArrowDown' || code === 40) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video) {
          var delta = (key === 'ArrowUp' || code === 38) ? 0.05 : -0.05
          video.muted = false
          video.volume = Math.max(0, Math.min(1, Math.round((video.volume + delta) * 100) / 100))
        }
        return
      }
      if (key === 'm' || key === 'M' || code === 77) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        if (video) video.muted = !video.muted
        return
      }
      if (key === 'f' || key === 'F' || code === 70) {
        ev.preventDefault(); ev.stopImmediatePropagation()
        try { window.luciferDesktop.toggleFullscreen() } catch (e) { /* ignore */ }
        return
      }
      if (key === 'p' || key === 'P' || code === 80) { ev.preventDefault(); ev.stopImmediatePropagation(); tpTogglePiP(); return }
      if (key === 't' || key === 'T' || code === 84) { ev.preventDefault(); ev.stopImmediatePropagation(); if (tpDesktopMini) tpExitDesktopMini(); else tpEnterDesktopMini(); return }
      if (key === 'r' || key === 'R' || code === 82) { ev.preventDefault(); ev.stopImmediatePropagation(); tpToggleRecording(); return }
    }
  } else if (tpIsDesktop() && tpPrefs.shortcuts && !typing && !tpHudPresent() && !isPlayer() && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    if (key === '?' || (ev.shiftKey && code === 191)) { ev.preventDefault(); ev.stopImmediatePropagation(); tpShowShortcuts(); return }
  }
  // 5. Quick zapping (TV remotes + desktop + keyboard).
  if (typing) return
  if (tpNumBuffer && (code === 13 || key === 'Enter')) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpCommitNumber(); return
  }
  var isChUp = code === 33 || code === 427 || key === 'PageUp'
  var isChDown = code === 34 || code === 428 || key === 'PageDown'
  if ((isChUp || isChDown) && tpCanZap()) {
    ev.preventDefault(); ev.stopImmediatePropagation()
    tpZapStep(isChUp ? -1 : 1)
    return
  }
  var digit = -1
  if (code >= 48 && code <= 57) digit = code - 48
  else if (code >= 96 && code <= 105) digit = code - 96
  else if (/^[0-9]$/.test(key)) digit = Number(key)
  if (digit >= 0 && tpCanZap() && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    if (tpPrefs.quickZap) {
      ev.preventDefault(); ev.stopImmediatePropagation()
      if (digit === 0 && !tpNumBuffer) { tpRecallLast(); return }
      tpDigit(digit); return
    }
  }
  var isRecall = code === 8 || code === 229 || key === 'Backspace' || key === 'l' || key === 'L'
  if (isRecall && tpPrefs.quickZap && !tpNumBuffer && tpCanZap() && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    ev.preventDefault(); ev.stopImmediatePropagation(); tpRecallLast(); return
  }
}
function tpRemoteKey(action) {
  if (action === 'voice') { tpVoiceSearch(); return true }
  if (action === 'last') { tpRecallLast(); return true }
  if (action === 'chUp') { tpZapStep(-1); return true }
  if (action === 'chDown') { tpZapStep(1); return true }
  if (action === 'keypad') { return tpPrefs.tuner ? tpKeypadOpen('remote') : false }
  if (action === 'keypadClose') { if (tpKeypad && tpKeypad.open) { tpKeypadClose(); return true } return false }
  if (/^digit:[0-9]$/.test(action)) {
    if (tpCanZap()) {
      var d = Number(action.split(':')[1])
      if (d === 0 && !tpNumBuffer) { tpRecallLast(); return true }
      tpDigit(d); return true
    }
    return false
  }
  if (action === 'ok' && tpNumBuffer) { tpCommitNumber(); return true }
  return false
}
window.__luciferQuickZap = { remoteKey: tpRemoteKey, tune: function (id) { var m = tpFindMeta(id); if (m) { tpTune(m, 'remote'); return true } return false }, last: function () { return tpLastId }, current: function () { return tpCurrentId }, state: function () { return { last: tpLastId, current: tpCurrentId, buffer: tpNumBuffer, mini: tpMiniState(), keypad: !!(tpKeypad && tpKeypad.open) } } }
window.__luciferTuner = {
  openKeypad: tpKeypadOpen,
  closeKeypad: tpKeypadClose,
  isOpen: function () { return !!(tpKeypad && tpKeypad.open) },
  state: function () {
    return {
      tuner: !!tpPrefs.tuner, keypadOpen: !!(tpKeypad && tpKeypad.open), buffer: tpNumBuffer,
      focus: tpKeypad ? (tpKeypad.btns[tpKeypad.focusIdx] || {}).id || '' : '', navUsed: !!(tpKeypad && tpKeypad.navUsed),
      current: tpCurrentId, last: tpLastId, liveCount: tpLiveMetas().length, tableSize: tpTunerTableSize(),
    }
  },
  numberOf: function (id) { var m = tpFindMeta(id); return m ? tpTunerNumberOf(m) : 0 },
  numberMeta: function (n) { tpLiveMetas(); var m = tpTunerAt(n); return m ? { id: m.id, name: m.name } : null },
  tableSize: tpTunerTableSize,
  nowNext: function (id) { var m = tpFindMeta(id); if (!m) return null; var e = tpTunerEpg(m); return { now: e.now ? { title: e.now.title, start: e.now.start, end: e.now.end } : null, next: e.next ? { title: e.next.title, start: e.next.start } : null } },
  keypadBody: function () { return tpKeypad && tpKeypad.el ? tpKeypad.el : null },
  _test: { formatTime: tpTunerFmtTime, progLine: tpTunerProgLine, padKeys: function () { return TP_PAD_KEYS.map(function (k) { return k.id }) } },
}

/* ---------------- TV / Desktop controls screen ---------------- */
function tpEnsureStyle() {
  try { if (typeof scEnsureStyle === 'function') scEnsureStyle() } catch (e) { /* ignore */ }
  if (document.getElementById('vs-tp-style')) return
  var st = document.createElement('style')
  st.id = 'vs-tp-style'
  st.textContent = [
    '.vs-zap-osd{position:fixed;left:34px;top:30px;z-index:2147482000;display:flex;align-items:center;gap:18px;min-width:420px;max-width:900px;padding:16px 22px 16px 16px;border-radius:24px;background:linear-gradient(135deg,rgba(8,11,18,.96),rgba(14,20,34,.96));border:1px solid rgba(255,255,255,.2);box-shadow:0 20px 56px rgba(0,0,0,.55);color:#fff;font-family:system-ui,Segoe UI,sans-serif}',
    '.vs-zap-num{min-width:104px;height:76px;line-height:76px;text-align:center;border-radius:18px;background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018;font-size:38px;font-weight:850;padding:0 14px;box-sizing:border-box;font-variant-numeric:tabular-nums;letter-spacing:.02em}',
    '.vs-zap-main{min-width:0;flex:1}',
    '.vs-zap-title{font-size:25px;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:620px}',
    '.vs-zap-prog{font-size:14px;color:#9ceeff;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:620px}',
    '.vs-zap-sub{font-size:14px;color:#cbd5e1;margin-top:3px}',
    '.vs-zap-hint{font-size:13px;color:#ffd98a;margin-top:3px}',
    '.vs-zap-side{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none}',
    '.vs-zap-tag{font-size:11px;font-weight:800;letter-spacing:.14em;color:#7dd3fc;border:1px solid rgba(125,211,252,.5);border-radius:10px;padding:4px 8px}',
    '.vs-zap-pos{font-size:12px;font-weight:700;color:#94a3b8;font-variant-numeric:tabular-nums}',
    '.vs-ap-tuner-group{position:absolute;left:366px;top:24px;display:flex;align-items:center;gap:8px;pointer-events:auto;z-index:5}',
    '.vs-tun-btn{display:inline-flex;align-items:center;justify-content:center;height:44px;padding:0 15px;border-radius:22px;border:1px solid rgba(255,255,255,.16);background:rgba(18,20,28,.84);color:#fff;font:700 14px/1 system-ui,"Segoe UI",sans-serif;cursor:pointer;white-space:nowrap;transition:background .15s ease,box-shadow .15s ease}',
    '.vs-tun-btn:hover{background:rgba(40,44,60,.96)}',
    '.vs-tun-btn.vs-tun-keypad{background:linear-gradient(135deg,#38bdf8,#6366f1);border-color:transparent;color:#03101c}',
    '.vs-tun-btn.vs-ap-focus,.vs-tun-btn:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(255,255,255,.95),0 0 0 6px rgba(56,189,248,.6)!important}',
    '.vs-tuner-pad{position:fixed;inset:0;z-index:2147483500;display:none;align-items:center;justify-content:center;background:rgba(3,6,12,.66);backdrop-filter:blur(7px);font-family:system-ui,"Segoe UI",sans-serif;font-size:clamp(10px,.92vw,19px);color:#fff}',
    '.vs-tuner-pad.open{display:flex}',
    '.vs-tuner-pad-card{width:35em;box-sizing:border-box;padding:1.3em 1.4em 1.4em;border-radius:1.2em;background:linear-gradient(150deg,rgba(10,15,26,.98),rgba(17,25,44,.98));border:1px solid rgba(255,255,255,.18);box-shadow:0 2em 5em rgba(0,0,0,.6)}',
    '.vs-tuner-pad-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:.8em}',
    '.vs-tuner-pad-title{font-size:1.25em;font-weight:750}',
    '.vs-tuner-pad-tag{font-size:.68em;font-weight:800;letter-spacing:.14em;color:#7dd3fc;border:1px solid rgba(125,211,252,.5);border-radius:.7em;padding:.3em .6em}',
    '.vs-tuner-pad-disp{display:flex;align-items:center;gap:1em;padding:.8em 1em;border-radius:1em;background:rgba(56,232,255,.08);border:1px solid rgba(56,232,255,.25);margin-bottom:.95em;min-height:4.2em;box-sizing:border-box}',
    '.vs-tuner-pad-digits{min-width:3.4em;text-align:center;font-size:2.5em;font-weight:850;line-height:1.1em;color:#38e8ff;font-variant-numeric:tabular-nums;letter-spacing:.03em}',
    '.vs-tuner-pad-info{min-width:0;flex:1}',
    '.vs-tuner-pad-name{font-size:1.2em;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-tuner-pad-hint{font-size:.8em;color:#a8b6cb;margin-top:.3em;line-height:1.3}',
    '.vs-tuner-pad-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:.65em}',
    '.vs-tuner-pad-btn{height:3.5em;border-radius:.85em;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center;font-size:1.25em;font-weight:750;cursor:pointer;user-select:none;color:#f1f5f9;transition:background .12s ease,transform .12s ease}',
    '.vs-tuner-pad-btn:hover{background:rgba(255,255,255,.15)}',
    '.vs-tuner-pad-btn.act{font-size:1em;font-weight:750;color:#bfe8ff;background:rgba(56,189,248,.12);border-color:rgba(56,189,248,.25)}',
    '.vs-tuner-pad-btn.ok{background:linear-gradient(135deg,#22c55e,#0d9488);border-color:transparent;color:#03150c;font-weight:850}',
    '.vs-tuner-pad-btn.focus{background:#fff!important;color:#0a0d12!important;border-color:#fff!important;box-shadow:0 0 0 .22em rgba(56,189,248,.65);transform:translateY(-1px)}',
    '.vs-tuner-pad-btn.focus.ok{background:linear-gradient(135deg,#22c55e,#0d9488)!important;color:#03150c!important}',
    '.vs-tun-prev-tag{position:absolute;left:.5em;right:.5em;bottom:.5em;display:none;align-items:center;justify-content:center;padding:.34em .7em;border-radius:.7em;background:rgba(4,8,16,.82);border:1px solid rgba(56,232,255,.45);color:#e8fbff;font:750 .74em/1.25 system-ui,"Segoe UI",sans-serif;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 .4em 1.2em rgba(0,0,0,.4);z-index:3;box-sizing:border-box;pointer-events:none}',
    '.vs-tun-prev-tag::before{content:"";width:.55em;height:.55em;border-radius:50%;background:#fb7185;margin-right:.5em;flex:none;box-shadow:0 0 .6em rgba(251,113,133,.9);animation:vsTunBlink 1.1s ease-in-out infinite alternate}',
    '.vs-tun-prev-tag.vs-tun-qg-tag{left:64px;right:auto;top:46px;bottom:auto;font-size:18px;padding:11px 20px;border-radius:999px;letter-spacing:.08em;z-index:4;background:rgba(4,8,16,.86)}',
    '@keyframes vsTunBlink{from{opacity:.45}to{opacity:1}}',
    '.vs-recents-sec{position:absolute;left:54px;right:54px;bottom:24px;z-index:40;padding:12px 16px 14px;border-radius:22px;background:rgba(10,12,18,.90);border:1px solid rgba(255,255,255,.14);box-shadow:0 16px 40px rgba(0,0,0,.45);box-sizing:border-box}',
    '.vs-recents-head{display:flex;align-items:center;gap:14px;margin-bottom:10px}',
    '.vs-recents-title{font-size:22px;font-weight:750;color:#f4f4f5}',
    '.vs-recents-sub{font-size:13px;color:#8f98a8;flex:1}',
    '.vs-recents-watch{font-size:14px;font-weight:650;color:#7dd3fc;flex:1}',
    '.vs-recents-all{font-size:13px;font-weight:700;color:#38e8ff;padding:6px 12px;border-radius:10px;background:rgba(56,232,255,.14);cursor:pointer}',
    '.vs-recents-all.focus{background:#fff;color:#0a0d12}',
    '.vs-recents-close{width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:rgba(255,255,255,.08);color:#e8ecf4;font-size:20px;font-weight:600;line-height:1;cursor:pointer}',
    '.vs-recents-close.focus{background:#fff;color:#0a0d12}',
    '.vs-recents-strip{display:flex;gap:12px;overflow:hidden}',
    '.vs-recent-card{flex:1 1 0;min-width:0;max-width:262px;height:70px;border-radius:16px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);display:flex;align-items:center;gap:10px;padding:8px 12px;box-sizing:border-box;cursor:pointer;color:#f4f4f5}',
    '.vs-recent-card.focus,.vs-recent-card:hover{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-recent-card.watching{border-color:rgba(56,232,255,.7);background:rgba(56,232,255,.13)}',
    '.vs-recent-num{width:30px;height:30px;line-height:30px;text-align:center;border-radius:10px;background:rgba(56,232,255,.18);color:#9ceeff;font-size:13px;font-weight:800;flex:none}',
    '.vs-recent-main{min-width:0;flex:1}',
    '.vs-recent-name{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-recent-meta{font-size:11px;opacity:.72;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-recent-play{font-size:16px;color:#38e8ff;flex:none}',
    '.vs-mini{position:fixed;right:22px;bottom:22px;width:min(34vw,430px);min-width:280px;z-index:2147483000;border-radius:16px;overflow:hidden;background:#0b0d12;box-shadow:0 18px 50px rgba(0,0,0,.62);border:1px solid rgba(255,255,255,.2);font-family:system-ui,Segoe UI,sans-serif;color:#fff}',
    '.vs-mini video{display:block;width:100%;aspect-ratio:16/9;background:#000;object-fit:contain;cursor:pointer}',
    '.vs-mini-bar{display:flex;align-items:center;gap:8px;padding:8px 10px;background:rgba(10,12,18,.95)}',
    '.vs-mini-dot{width:8px;height:8px;border-radius:50%;background:#38e8ff;flex:none}',
    '.vs-mini-title{flex:1;min-width:0;font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-mini-btn{padding:6px 10px;border-radius:8px;background:rgba(255,255,255,.14);font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}',
    '.vs-mini-btn:hover{background:#fff;color:#0a0d12}',
    'html.vs-mini-mode .screen.player > *:not(video){display:none!important}',
    'html.vs-mini-mode .screen.player video{position:absolute!important;left:0!important;top:0!important;width:100%!important;height:100%!important;object-fit:contain!important;z-index:5!important;background:#000!important}',
    'html.vs-mini-mode #app,html.vs-mini-mode body{background:#000!important}',
    '.vs-desktop-mini-restore{position:fixed;right:14px;top:14px;z-index:2147483600;padding:8px 14px;border-radius:999px;background:rgba(12,16,24,.86);border:1px solid rgba(255,255,255,.25);color:#fff;font:700 13px system-ui,Segoe UI,sans-serif;cursor:pointer;opacity:.75}',
    '.vs-desktop-mini-restore:hover{opacity:1;background:#fff;color:#0a0d12}',
    '.vs-pb-hudbtn.vs-rec-on{background:rgba(225,29,72,.4)!important;border-color:rgba(225,29,72,.8)!important;color:#ffe4ec!important}',
    '.vs-tvpro-screen{background:var(--bg)!important;color:var(--text);overflow:hidden!important;padding:0!important}',
    '.vs-fam-kslist{max-height:480px;overflow-y:auto;margin:8px 0 14px}',
    '.vs-fam-ksrow{display:flex;align-items:center;gap:16px;padding:8px 4px;border-bottom:1px solid var(--hair);font-size:18px}',
    '.vs-fam-kskey{min-width:170px;font-weight:800;color:#7dd3fc;font-family:ui-monospace,Consolas,monospace;font-size:15px}',
  ].join('\n')
  document.head.appendChild(st)
}
function tpSummary() {
  if (tpIsAndroidTV()) {
    var dec = tpPrefs.decoder === 'hw' ? tpvT('Hardware') : (tpPrefs.decoder === 'sw' ? tpvT('Software') : tpvT('Auto'))
    return dec + ' · ' + tpvT('Tunneled playback (4K)') + ' ' + tpvT(tpPrefs.tunneled ? 'On' : 'Off') + ' · ' + tpvT('Voice') + ' ' + tpvT(tpPrefs.voice ? 'On' : 'Off')
  }
  if (tpIsDesktop()) {
    return tpvT('Mini player') + ' ' + tpvT(tpPrefs.mini ? 'On' : 'Off') + ' · ' + tpvT('Keyboard shortcuts') + ' ' + tpvT(tpPrefs.shortcuts ? 'On' : 'Off') + ' · ' + tpvT('Recording') + ' ' + tpvT(tpPrefs.recordTray ? 'On' : 'Off')
  }
  return tpvT('Quick channel zapping') + ' ' + tpvT(tpPrefs.quickZap ? 'On' : 'Off') + ' · ' + tpvT('Recent channels') + ' ' + tpvT(tpPrefs.recents ? 'On' : 'Off') + ' · ' + tpvT('Mini player') + ' ' + tpvT(tpPrefs.mini ? 'On' : 'Off')
}
function tpToggleRow(key) {
  if (key === 'decoder') {
    var vals = ['auto', 'hw', 'sw']
    var cur = vals.indexOf(tpPrefs.decoder)
    tpPrefs.decoder = vals[(cur + 1) % 3]
  } else {
    tpPrefs[key] = !tpPrefs[key]
  }
  tpSavePrefs()
  if (key === 'recents') tpRecentsClosed = false
  if (key === 'recents' || key === 'mini') tpRecentsDirty = true
  if (key === 'watchNext') tpSyncWatchNext(true)
  try { if (window.__luciferFamily) window.__luciferFamily.refreshSettingsRows() } catch (e) { /* ignore */ }
  tpRenderScreen()
}

var tpScreenRoot = null
var tpFocusKey = ''
function tpRenderScreen() {
  if (!tpScreenRoot) return
  tpEnsureStyle()
  var host = tpScreenRoot.querySelector('.vs-fam-content')
  if (!host) return
  var rows = []
  function row(key, label, desc, value, toggleOn) {
    var valueHtml = value != null ? '<div class="vs-fam-rowval">' + scEsc(value) + '</div>' : ''
    var toggle = toggleOn != null ? '<div class="vs-fam-toggle' + (toggleOn ? ' on' : '') + '"></div>' : ''
    return '<div class="vs-fam-row" data-f role="button" data-tpact="' + key + '" data-tpkey="' + key + '"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(tpvT(label)) + '</div><div class="vs-fam-rowdesc">' + scEsc(tpvT(desc)) + '</div></div>' + valueHtml + toggle + '</div>'
  }
  if (tpIsAndroidTV()) {
    rows.push(row('decoder', 'Decoder mode', 'Auto / Hardware / Software video decoder for Android TV.', tpPrefs.decoder === 'hw' ? tpvT('Hardware') : tpPrefs.decoder === 'sw' ? tpvT('Software') : tpvT('Auto')))
    rows.push(row('tunneled', 'Tunneled playback (4K)', 'Use tunneled MediaCodec playback for smoother 4K on supported Android TV devices.', null, tpPrefs.tunneled))
    rows.push(row('voice', 'Voice search', 'Use Google Assistant / remote voice button to search channels, guide and VOD.', null, tpPrefs.voice))
    rows.push(row('watchNext', 'Watch Next on Android TV home', 'Publish favourites and recent channels to the Android TV home screen.', null, tpPrefs.watchNext))
    rows.push(row('syncWatchNext', 'Sync Watch Next now', 'Refresh the Android TV home screen with current favourites and recents.', 'Sync'))
    rows.push(row('openVoice', 'Try voice search', 'Open Powerful Search and listen for a spoken query.', 'Voice'))
  } else if (tpIsDesktop()) {
    rows.push(row('mini', 'Always-on-top mini player', 'Shrink the app to a compact always-on-top video window and restore it with one click.', null, tpPrefs.mini))
    rows.push(row('recents', 'Recent channels strip', 'Show the recent channels bar at the bottom of Home while browsing.', null, tpPrefs.recents))
    rows.push(row('shortcuts', 'Keyboard shortcuts', 'Space play/pause, arrows seek/volume, F fullscreen, P PiP, T mini player, M mute, digits zap, 0–9 channel number.', null, tpPrefs.shortcuts))
    rows.push(row('recordTray', 'System tray recording', 'Record the current stream to a WebM file from the system tray.', null, tpPrefs.recordTray))
    rows.push(row('newWindow', 'Open new window', 'Open another independent Lucifer AstraX window.', 'Ctrl+Shift+N'))
    rows.push(row('pip', 'Picture-in-Picture', 'Float the live video above other desktop apps.', 'PiP'))
    rows.push(row('showShortcuts', 'Shortcut help', 'Show the full Windows shortcut list.', '?'))
    rows.push(row('openVideos', 'Open recordings folder', 'Show recorded WebM files in Explorer.', 'Explorer'))
  } else {
    rows.push(row('quickZap', 'Quick channel zapping', 'Ch+ / Ch− switches channels; type a channel number for direct tuning; press Recall for the last channel.', null, tpPrefs.quickZap))
    rows.push(row('recents', 'Recent channels & mini player', 'Show a floating mini player and a Recents row while browsing channels.', null, tpPrefs.recents))
    rows.push(row('mini', 'Mini player', 'Minimize live playback into a floating video while browsing; restore with Back or the Recents card.', null, tpPrefs.mini))
    rows.push(row('showShortcuts', 'Keyboard shortcuts', 'Ch+ / Ch−, direct number and last-channel remote keys.', '?'))
  }
  // always include TV zapping quick toggle on other platforms too (desktop has keyboard zapping, Android TV WebView has keys)
  if (tpIsDesktop() || tpIsAndroidTV()) {
    rows.push(row('quickZap', 'Quick channel zapping', 'Ch+ / Ch− switches channels; type a channel number for direct tuning; press L / Backspace / Recall for the last channel.', null, tpPrefs.quickZap))
  }
  rows.push(row('tuner', 'TV Tuner Mode', 'Big channel-number OSD with Now/Next programme, channel position, live Guide preview badge, CH+/− / Last / Keypad buttons in the player HUD.', null, tpPrefs.tuner))
  rows.push(row('openKeypad', 'Channel number keypad', 'Open the on-screen channel number pad (0–9, CH+/−, Last, OK). Also K in the player or the Keypad button in the player HUD.', 'Open'))
  host.innerHTML = '<div class="vs-fam-sec" style="margin-top:0"><h2>' + scEsc(tpvT('TV & Desktop Controls')) + '</h2><div class="vs-fam-desc">' + scEsc(tpvT('Tune the features for this device. Android TV decoder and Watch Next options are stored with this installation.')) + '</div>' + rows.join('') + '</div>'
  try { var api = window.__luciferSourceApi; if (api && api.scope) api.scope(host) } catch (e) { /* ignore */ }
  try { famI18nApply(host) } catch (e) { /* ignore */ }
  var want = tpFocusKey; tpFocusKey = ''
  setTimeout(function () {
    try {
      var f = want ? host.querySelector('[data-tpkey="' + want + '"]') : null
      if (!f) f = host.querySelector('.vs-fam-row')
      if (f && window.__v && window.__v.focus) window.__v.focus(f)
    } catch (e) { /* ignore */ }
  }, 30)
}
function tpRunRowAction(key) {
  tpFocusKey = key
  if (key === 'newWindow') { tpNewWindow(); return }
  if (key === 'pip') { tpTogglePiP(); return }
  if (key === 'showShortcuts') { tpShowShortcuts(); return }
  if (key === 'openKeypad') { tpKeypadOpen('controls'); return }
  if (key === 'openVideos') {
    if (tpIsDesktop() && window.luciferDesktop.openVideosFolder) { Promise.resolve(window.luciferDesktop.openVideosFolder()).catch(function () {}) }
    return
  }
  if (key === 'syncWatchNext') { tpSyncWatchNext(true); toast(tpvT('Watch Next on Android TV home') + ': ' + tpvT('Saved')); return }
  if (key === 'openVoice') { tpVoiceSearch(); return }
  tpToggleRow(key)
}
function tpScreen() {
  tpEnsureStyle()
  slCloseModal(false)
  tpScreenRoot = document.createElement('div')
  tpScreenRoot.className = 'screen vs-tvpro-screen'
  tpScreenRoot.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="tpBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(tpvT('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(tpvT('TV & Desktop Controls')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-fam-scroll"><div class="vs-fam-content"></div></div>'
  tpScreenRoot.querySelector('#tpBack').addEventListener('click', function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } })
  tpScreenRoot.addEventListener('click', function (ev) {
    var t = ev.target
    while (t && t !== tpScreenRoot) {
      if (t.getAttribute && t.getAttribute('data-tpact')) { ev.preventDefault(); ev.stopPropagation(); tpRunRowAction(t.getAttribute('data-tpact')); return }
      t = t.parentNode
    }
  })
  tpScreenRoot.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return
    var f = tpScreenRoot.querySelector('.focus[data-tpact]')
    if (f) { ev.preventDefault(); tpRunRowAction(f.getAttribute('data-tpact')) }
  })
  return {
    el: tpScreenRoot,
    mount: function () { tpRenderScreen() },
    unmount: function () { slCloseModal(false); tpScreenRoot = null },
    onBack: function () { if (slModal) { slCloseModal(); return true } try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return true },
    onKey: function () { return false },
  }
}
function tpEnsureSettingsRows() {
  tpEnsureStyle()
  var main = $('.set-main'); if (!main) return
  if ($('.screen.vs-tvpro-screen, .screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-appearance-screen')) return
  var title = String((main.querySelector('h1') || {}).textContent || '').trim()
  if (title !== 'Library') return
  var rowsHost = main.lastElementChild; if (!rowsHost) return
  var anchor = rowsHost.querySelector('[data-vs-tvpro-row]') || rowsHost.querySelector('[data-vs-language-row]') || rowsHost.querySelector('[data-vs-family-row]') || rowsHost.querySelector('[data-vs-playback-row]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  var row = rowsHost.querySelector('[data-vs-tprow]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-tprow', '1')
    row.removeAttribute('data-vs-tvpro-row'); row.removeAttribute('data-vs-language-row'); row.removeAttribute('data-vs-family-row'); row.removeAttribute('data-vs-playback-row'); row.removeAttribute('data-vs-health-row'); row.removeAttribute('data-vs-epg-row'); row.removeAttribute('data-vs-remote-row'); row.removeAttribute('data-lucifer-sources')
    row.setAttribute('data-f', ''); row.classList.remove('focus', 'on')
    var label = row.querySelector('.lb'); var desc = row.querySelector('.ds'); var value = ensureRowValue(row, false)
    if (label) label.textContent = 'TV & Desktop Controls'
    if (desc) desc.textContent = 'Quick zapping, voice search, Watch Next, decoder, mini player, PiP, shortcuts and recording'
    value.textContent = tpSummary()
    row.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); try { window.__v.App.go('vstvpro') } catch (e) { /* ignore */ } })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    var v = ensureRowValue(row, false)
    var next = tpSummary()
    if (v.textContent !== next) v.textContent = next
  }
  try { row.setAttribute('data-vs-tvpro-row', '1') } catch (e) { /* ignore */ }
  try { famI18nApply(row) } catch (e) { /* ignore */ }
}
function tpRefreshSettingsRows() { try { tpEnsureSettingsRows() } catch (e) { /* ignore */ } }

/* ---------------- lifecycle ---------------- */
function tpInstallDesktopListeners() {
  if (tpDesktopListeners || !tpIsDesktop()) return
  tpDesktopListeners = true
  try {
    if (typeof window.luciferDesktop.onMiniPlayerChange === 'function') {
      window.luciferDesktop.onMiniPlayerChange(function (st) { tpApplyDesktopMiniUi(st && st.active); tpRefreshHudLabels() })
    }
    if (typeof window.luciferDesktop.onRecordCommand === 'function') {
      window.luciferDesktop.onRecordCommand(function (cmd) { if (cmd === 'stop') tpStopRecording(true) })
    }
    if (typeof window.luciferDesktop.onShortcut === 'function') {
      window.luciferDesktop.onShortcut(function (name) { tpRunGlobalShortcut(name) })
    }
  } catch (e) { /* ignore */ }
}
function tpRunGlobalShortcut(name) {
  if (name === 'shortcuts') { tpShowShortcuts(); return }
  if (name === 'newWindow') { tpNewWindow(); return }
  if (name === 'mini') { if (tpDesktopMini) tpExitDesktopMini(); else tpEnterDesktopMini(); return }
  if (name === 'record') { tpToggleRecording(); return }
  if (name === 'pip') { tpTogglePiP(); return }
  if (name === 'search') { try { window.__v.App.go('search') } catch (e) { /* ignore */ } return }
  if (name === 'language') { try { window.__v.App.go('vslanguage') } catch (e) { /* ignore */ } return }
}
function tpTrackPlayerState() {
  try {
    var app = window.__v && window.__v.App
    if (!app) return
    var onPlayer = app.name === 'player' && app.params && app.params.id
    if (onPlayer) {
      var id = String(app.params.id)
      if (id !== tpCurrentId) {
        if (tpCurrentId && tpCurrentId !== id) tpLastId = tpCurrentId
        tpCurrentId = id
        tpAddRecent(id)
        tpWatchNextDirty = true
      }
      tpTrackSig = id
    } else {
      if (tpTrackSig) tpTrackSig = ''
    }
    if (tpRecording && !onPlayer) tpStopRecording(true)
  } catch (e) { /* ignore */ }
}
function tpTick() {
  tpEnsureStyle()
  try { tpTrackPlayerState() } catch (e) { /* ignore */ }
  try { tpEnsureHudButtons() } catch (e) { /* ignore */ }
  try { tpEnsureTunerHud() } catch (e) { /* ignore */ }
  try { tpEnsureGuidePreview() } catch (e) { /* ignore */ }
  try { tpEnsureRecentsStrip() } catch (e) { /* ignore */ }
  if (tpWatchNextDirty) tpSyncWatchNext(false)
}
function tpInit() {
  tpEnsureStyle()
  tpInstallDesktopListeners()
  window.addEventListener('keydown', tpHandleKeydown, true)
  try {
    whenApp(function () {
      var app = window.__v && window.__v.App
      if (!app) return
      if (!app.__vsTvProRegistered) {
        app.register('vstvpro', tpScreen)
        app.__vsTvProRegistered = true
      }
      try {
        if (window.__v && window.__v.Catalog && typeof window.__v.Catalog.toggleFav === 'function' && !window.__v.Catalog.__vsTpFavWrap) {
          var origFav = window.__v.Catalog.toggleFav
          window.__v.Catalog.toggleFav = function () { var r = origFav.apply(this, arguments); tpWatchNextDirty = true; tpRecentsDirty = true; return r }
          window.__v.Catalog.__vsTpFavWrap = true
        }
      } catch (e) { /* ignore */ }
    })
  } catch (e) { /* ignore */ }
  setInterval(function () { try { tpTick() } catch (e) { /* ignore */ } }, 450)
  setTimeout(function () { try { tpTick() } catch (e) { /* ignore */ } }, 700)
  try { if (tpIsAndroidTV()) setTimeout(function () { tpSyncWatchNext(true) }, 4000) } catch (e) { /* ignore */ }
}
tpInit()

window.__luciferTvPro = {
  prefs: function () { return JSON.parse(JSON.stringify(tpPrefs)) },
  setPref: function (k, v) { if (Object.prototype.hasOwnProperty.call(tpPrefs, k)) tpPrefs[k] = v; tpSavePrefs(); tpRenderScreen(); return tpPrefs[k] },
  summary: tpSummary,
  ensureSettingsRows: tpEnsureSettingsRows,
  refreshSettingsRows: tpRefreshSettingsRows,
  open: function () { try { window.__v.App.go('vstvpro') } catch (e) { /* ignore */ } },
  tune: function (id) { var m = tpFindMeta(id); if (m) { tpTune(m, 'api'); return true } return false },
  zapStep: tpZapStep,
  recall: tpRecallLast,
  digit: tpDigit,
  recents: function () { return tpRecents.slice() },
  addRecent: tpAddRecent,
  mini: function () { return tpMiniState() },
  minimizePlayer: tpMinimizePlayer,
  restoreMini: tpRestoreMiniPlayer,
  enterDesktopMini: tpEnterDesktopMini,
  exitDesktopMini: tpExitDesktopMini,
  togglePiP: tpTogglePiP,
  newWindow: tpNewWindow,
  toggleRecording: tpToggleRecording,
  recording: function () { return { active: tpRecording, channel: tpRecordChannel } },
  showShortcuts: tpShowShortcuts,
  voice: tpVoiceSearch,
  syncWatchNext: function () { tpSyncWatchNext(true) },
  remoteKey: tpRemoteKey,
  androidConfig: function () { return { decoder: tpPrefs.decoder, tunneled: !!tpPrefs.tunneled, quickZap: !!tpPrefs.quickZap } },
  _test: { liveMetas: function () { return tpLiveMetas().map(function (m) { return { id: m.id, name: m.name } }) }, currentMeta: function () { var m = tpCurrentMeta(); return m ? { id: m.id, name: m.name } : null }, desktopMini: function () { return tpDesktopMini }, recordingState: function () { return tpRecording }, floatingMini: function (id) {
    var m = tpFindMeta(id)
    if (!m) return 'no meta'
    tpFindMiniUrl(m).then(function (u) { if (u) { try { if (window.__v && window.__v.App && window.__v.App.name === 'player') window.__v.App.go('home') } catch (e) { /* ignore */ } tpStartMiniPlayer(m, u) } else toast('No mini url') })
    return 'starting'
  }, destroyFloating: function () { tpDestroyMini(); tpRecentsDirty = true } },
}
