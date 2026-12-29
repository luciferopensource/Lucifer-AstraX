/* ------------------------------------------------------------------ *
 *  Quick Guide overlay (TV / Desktop web UI)
 *  Bottom-sheet EPG grid over the live video: Languages / Categories /
 *  Day selectors, quick filter chips, timeline, logo channel rows and
 *  colour-key legend. Shared by Windows, Android TV, webOS and Tizen.
 *  Uses window.__v (App, Catalog, resolve, logoBox, previewPlayer,
 *  channelMeta) + the EPG helpers above.
 * ------------------------------------------------------------------ */
var QG_DAY_MS = 86400000
var QG_SLOT_MS = 1800000
var QG_WINDOW_MS = 7200000
var QG_ROWS = 5
var QG_DAY_COUNT = 7
var QG_LOGO_W = 104
var QG_TRACK_W = 1688
var QG_PANEL_W = 1792
var QG_ROW_H = 88
var QG_ROW_GAP = 6
var QG_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
var QG_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
var QG_LANGUAGE_NAMES = ['Hindi', 'English', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Punjabi', 'Gujarati', 'Kannada', 'Malayalam', 'Odia', 'Urdu', 'Bhojpuri', 'Assamese', 'Nepali', 'French']
var QG_LANGUAGE_CODES = { hi: 'Hindi', hin: 'Hindi', en: 'English', eng: 'English', ta: 'Tamil', tam: 'Tamil', te: 'Telugu', tel: 'Telugu', bn: 'Bengali', ben: 'Bengali', mr: 'Marathi', mar: 'Marathi', pa: 'Punjabi', pun: 'Punjabi', gu: 'Gujarati', guj: 'Gujarati', kn: 'Kannada', kan: 'Kannada', ml: 'Malayalam', mal: 'Malayalam', or: 'Odia', ori: 'Odia', ur: 'Urdu', urd: 'Urdu', bho: 'Bhojpuri', bhojpuri: 'Bhojpuri', as: 'Assamese', asm: 'Assamese', ne: 'Nepali', nep: 'Nepali', fr: 'French', fra: 'French', fre: 'French' }
var QG_SEL_LEFT = [64, 496, 928]
var QG_SEL_W = [420, 420, 290]
var QG_MENU_TOP = 86
var qgState = null
var qgStyleAdded = false
var qgBootStarted = false
var qgGlobalKeysBound = false
var qgSwallowUp = {}

function qgPad2(n) { return (n < 10 ? '0' : '') + n }
function qgClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
function qgClockLabel(ms) {
  var d = new Date(ms)
  var h = d.getHours()
  var m = d.getMinutes()
  var ap = h >= 12 ? 'PM' : 'AM'
  h = h % 12
  if (h === 0) h = 12
  return h + ':' + qgPad2(m) + ' ' + ap
}
function qgDayStart(off) {
  var d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime() + (off || 0) * QG_DAY_MS
}
function qgTodHourMs() {
  var d = new Date()
  return d.getHours() * 3600000
}
function qgDefaultTime(day) {
  return qgDayStart(day) + (Date.now() - qgDayStart(0))
}
function qgDayLabel(off) {
  if (off === 0) return 'Today'
  if (off === 1) return 'Tomorrow'
  var d = new Date(qgDayStart(off))
  return QG_WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + QG_MONTHS[d.getMonth()]
}
function qgDaySub(off) {
  var d = new Date(qgDayStart(off))
  return QG_WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + QG_MONTHS[d.getMonth()]
}
function qgDayShort(off) {
  if (off === 0) return 'Today'
  if (off === 1) return 'Tomorrow'
  var d = new Date(qgDayStart(off))
  return QG_WEEKDAYS[d.getDay()] + ' ' + d.getDate()
}
function qgMakeEl(tag, cls, text) {
  var el = document.createElement(tag)
  if (cls) el.className = cls
  if (text != null) el.textContent = text
  return el
}
function qgHasClass(el, cls) { try { return !!(el && el.classList && el.classList.contains(cls)) } catch (e) { return false } }
function qgAddClass(el, cls) { try { if (el && el.classList) el.classList.add(cls) } catch (e) { /* ignore */ } }
function qgRemoveClass(el, cls) { try { if (el && el.classList) el.classList.remove(cls) } catch (e) { /* ignore */ } }

function qgEnsureStyle() {
  if (qgStyleAdded || document.getElementById('vs-qg-style')) return
  qgStyleAdded = true
  var st = document.createElement('style')
  st.id = 'vs-qg-style'
  st.textContent = [
    '.vs-qg{position:absolute;left:0;top:0;width:1920px;height:1080px;overflow:hidden;z-index:30;font-family:Roboto,"Helvetica Neue",Arial,sans-serif;color:#fff;background:#05070c;text-align:left}',
    '.vs-qg.vs-qg-playermode{background:transparent}',
    '.vs-qg-bg{position:absolute;left:0;top:0;width:1920px;height:1080px;object-fit:cover;z-index:0;background:#000}',
    '.vs-qg-shade{position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:1;background:linear-gradient(180deg,rgba(4,6,11,.08) 0%,rgba(4,6,11,.20) 28%,rgba(6,9,15,.66) 42%,rgba(6,9,15,.90) 55%,rgba(5,8,14,.97) 100%)}',
    '.vs-qg-panel{position:absolute;left:0;top:388px;width:1920px;height:692px;padding:22px 64px 0;box-sizing:border-box;z-index:2}',
    '.vs-qg-selectors{display:flex;height:56px;margin-bottom:12px;align-items:center}',
    '.vs-qg-sel{height:56px;border-radius:12px;background:rgba(24,28,38,.84);border:2px solid rgba(255,255,255,.12);box-sizing:border-box;display:flex;align-items:center;padding:0 20px;margin-right:12px;font-size:20px;font-weight:700;color:#fff;cursor:pointer;flex:none}',
    '.vs-qg-sel.vs-qg-qf{border-color:#fff;background:rgba(36,43,59,.97);box-shadow:0 0 0 2px rgba(255,255,255,.16)}',
    '.vs-qg-sel .vs-qg-selt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-sel .vs-qg-sela{font-size:24px;font-weight:400;color:rgba(255,255,255,.85);margin-left:12px}',
    '.vs-qg-chipbox{position:relative;width:1792px;height:48px;overflow:hidden;margin-bottom:12px}',
    '.vs-qg-chips{position:relative;display:flex;align-items:center;height:48px;white-space:nowrap;transition:transform .15s ease}',
    '.vs-qg-chip{height:48px;padding:0 22px;border-radius:10px;background:rgba(28,33,44,.86);color:#eef2fa;font-size:19px;font-weight:600;display:flex;align-items:center;box-sizing:border-box;border:2px solid transparent;margin-right:10px;flex:none;cursor:pointer;white-space:nowrap}',
    '.vs-qg-chip.vs-qg-on{background:#3d68ee;color:#fff}',
    '.vs-qg-chip.vs-qg-qf{border-color:#fff}',
    '.vs-qg-chip.vs-qg-backchip{color:#a9b7cc;border-color:rgba(255,255,255,.18)}',
    '.vs-qg-head{display:flex;height:38px;align-items:center;margin-bottom:6px}',
    '.vs-qg-corner{width:104px;flex:none;font-size:18px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-headtrack{position:relative;width:1688px;height:38px;flex:none}',
    '.vs-qg-tick{position:absolute;top:0;height:38px;line-height:38px;font-size:16px;font-weight:600;color:#e2e8f4;white-space:nowrap;padding-left:12px;box-sizing:border-box}',
    '.vs-qg-tick:before{content:"";position:absolute;left:0;top:11px;bottom:11px;width:1px;background:rgba(255,255,255,.22)}',
    '.vs-qg-nowmark{position:absolute;top:26px;width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;border-top:11px solid #fff;margin-left:-8px;z-index:3}',
    '.vs-qg-rows{position:relative;width:1792px;height:464px;overflow:hidden;z-index:2}',
    '.vs-qg-row{display:flex;height:88px;margin-bottom:6px;width:1792px}',
    '.vs-qg-lcell{width:104px;height:88px;flex:none;display:flex;align-items:center;position:relative}',
    '.vs-qg-logo{position:relative;width:78px;height:78px;flex:none;cursor:pointer}',
    '.vs-qg-logo .logo{width:78px!important;height:78px!important;border-radius:14px!important;background:#fff!important;color:#0a1020!important;font-size:22px!important;box-shadow:0 3px 10px rgba(0,0,0,.35);overflow:hidden}',
    '.vs-qg-logo .logo img{max-width:100%!important;max-height:100%!important;object-fit:contain!important}',
    '.vs-qg-logo .vs-qg-fallback{width:78px;height:78px;border-radius:14px;background:#fff;color:#0a1020;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;box-sizing:border-box;padding:6px;text-align:center;overflow:hidden}',
    '.vs-qg-lcn{position:absolute;left:5px;top:5px;background:rgba(0,0,0,.72);color:#fff;font-family:Consolas,"Roboto Mono",monospace;font-size:12px;font-weight:700;line-height:15px;padding:1px 5px;border-radius:6px;z-index:2}',
    '.vs-qg-heart{position:absolute;right:4px;top:2px;font-size:15px;line-height:18px;color:#e8485a;text-shadow:0 1px 2px rgba(0,0,0,.35);z-index:2}',
    '.vs-qg-track{position:relative;width:1688px;height:88px;flex:none}',
    '.vs-qg-blk{position:absolute;top:0;height:88px;padding:0 3px;box-sizing:border-box;cursor:pointer}',
    '.vs-qg-bb{height:100%;box-sizing:border-box;border-radius:12px;background:rgba(30,35,46,.94);border:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;justify-content:center;padding:0 20px;overflow:hidden}',
    '.vs-qg-title{font-size:21px;line-height:27px;font-weight:600;color:#eff2f9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-time{display:none;font-size:15px;line-height:20px;color:rgba(255,255,255,.78);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-qg-blk.vs-qg-qf .vs-qg-bb{background:#3d68ee;border-color:#5d82f6;box-shadow:0 4px 18px rgba(29,63,177,.45)}',
    '.vs-qg-blk.vs-qg-qf .vs-qg-title{color:#fff}',
    '.vs-qg-blk.vs-qg-qf .vs-qg-time{display:block}',
    '.vs-qg-blk.vs-qg-narrow .vs-qg-bb{padding:0 12px}',
    '.vs-qg-blk.vs-qg-narrow .vs-qg-time{display:none!important}',
    '.vs-qg-blk.vs-qg-past .vs-qg-bb{opacity:.68}',
    '.vs-qg-blk.vs-qg-qf.vs-qg-past .vs-qg-bb{opacity:1}',
    '.vs-qg-blk.vs-qg-live:not(.vs-qg-qf) .vs-qg-bb{background:rgba(43,49,64,.96)}',
    '.vs-qg-blk.vs-qg-ph .vs-qg-bb{background:rgba(22,26,35,.55);border:1px dashed rgba(255,255,255,.10)}',
    '.vs-qg-blk.vs-qg-ph .vs-qg-title{color:#8d96a9;font-weight:500}',
    '.vs-qg-blk.vs-qg-ph .vs-qg-time{display:none!important}',
    '.vs-qg-blk.vs-qg-ph.vs-qg-qf .vs-qg-bb{background:rgba(61,104,238,.42);border:1px solid #5d82f6}',
    '.vs-qg-blk.vs-qg-ph.vs-qg-qf .vs-qg-title{color:#fff}',
    '.vs-qg-nowline{position:absolute;top:0;width:2px;height:464px;margin-left:-1px;background:rgba(255,255,255,.88);z-index:4;pointer-events:none}',
    '.vs-qg-empty{position:absolute;left:0;top:150px;width:1792px;text-align:center;font-size:24px;font-weight:600;color:#dfe5f2;z-index:3}',
    '.vs-qg-empty small{display:block;font-size:17px;font-weight:400;color:#98a2b6;margin-top:8px}',
    '.vs-qg-fade{position:absolute;left:0;bottom:0;width:1920px;height:126px;background:linear-gradient(180deg,rgba(6,9,15,0) 0%,rgba(6,9,15,.84) 58%,rgba(6,9,15,.98) 100%);z-index:3;pointer-events:none}',
    '.vs-qg-back{position:absolute;left:64px;top:40px;z-index:6;display:flex;align-items:center;height:52px;padding:0 24px 0 18px;border-radius:26px;background:rgba(16,20,29,.9);border:1px solid rgba(255,255,255,.24);color:#fff;font-size:20px;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.4);user-select:none}',
    '.vs-qg-back:hover{background:rgba(36,43,59,.98);border-color:rgba(255,255,255,.5)}',
    '.vs-qg-legend{position:absolute;left:0;bottom:10px;width:1920px;height:42px;display:flex;align-items:center;justify-content:center;z-index:5}',
    '.vs-qg-lg{display:flex;align-items:center;margin:0 26px;font-size:16px;font-weight:600;color:#e9eef8;cursor:pointer;white-space:nowrap}',
    '.vs-qg-lg i{display:block;width:36px;height:4px;border-radius:2px;margin-right:10px}',
    '.vs-qg-lg-y i{background:#f4c642}.vs-qg-lg-g i{background:#3ecf6a}.vs-qg-lg-r i{background:#e84848}.vs-qg-lg-b i{background:#3b8ef3}',
    '.vs-qg-menu{position:absolute;background:rgba(16,20,29,.98);border:1px solid rgba(255,255,255,.16);border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.55);max-height:470px;overflow-y:auto;z-index:12;padding:8px;box-sizing:border-box}',
    '.vs-qg-mi{display:flex;align-items:center;justify-content:space-between;height:48px;padding:0 16px;border-radius:10px;font-size:19px;font-weight:500;color:#e8edf8;cursor:pointer;white-space:nowrap}',
    '.vs-qg-mi small{font-size:14px;color:#98a2b6;margin-left:16px;font-weight:400}',
    '.vs-qg-mi.vs-qg-qf{background:#3d68ee;color:#fff}',
    '.vs-qg-mi.vs-qg-mi-back{color:#a9b7cc;border-bottom:1px solid rgba(255,255,255,.12);margin-bottom:6px;padding-bottom:2px}',
    '.vs-qg-mi.vs-qg-mi-on{color:#9fc0ff}',
    '.vs-qg-mi.vs-qg-qf small{color:rgba(255,255,255,.8)}',
    '.screen.vs-qg-open .hud{opacity:0!important;visibility:hidden!important;pointer-events:none!important}',
    'html.vs-qg-active .vs-recents-sec,html.vs-qg-active .vs-mini,html.vs-qg-active .vs-zap-osd,html.vs-qg-active .vs-pb-banner{display:none!important}',
  ].join('\n')
  document.head.appendChild(st)
}

/* ---------------------------- data helpers ---------------------------- */
function qgNormLang(raw) {
  var s = String(raw == null ? '' : raw).trim()
  if (!s) return ''
  var low = s.toLowerCase()
  if (QG_LANGUAGE_CODES[low]) return QG_LANGUAGE_CODES[low]
  for (var i = 0; i < QG_LANGUAGE_NAMES.length; i++) {
    if (QG_LANGUAGE_NAMES[i].toLowerCase() === low) return QG_LANGUAGE_NAMES[i]
  }
  return s.charAt(0).toUpperCase() + s.slice(1)
}
function qgIsKnownLanguage(name) {
  var low = String(name || '').trim().toLowerCase()
  if (!low) return false
  if (QG_LANGUAGE_CODES[low]) return true
  for (var i = 0; i < QG_LANGUAGE_NAMES.length; i++) if (QG_LANGUAGE_NAMES[i].toLowerCase() === low) return true
  return false
}
function qgMetaOf(ch) {
  if (!ch) return { lang: '', cat: '' }
  var cache = qgState && qgState.meta
  if (cache && cache[ch.id]) return cache[ch.id]
  var out = { lang: '', cat: '' }
  try {
    var v = window.__v
    if (v && typeof v.channelMeta === 'function') {
      var m = v.channelMeta(ch) || {}
      out.lang = qgNormLang(m.lang)
      out.cat = String(m.cat == null ? '' : m.cat).trim()
    }
  } catch (e) { /* ignore */ }
  if (!out.lang) {
    try {
      if (ch.lg) out.lang = qgNormLang(ch.lg)
      else if (ch.url && window.__v && window.__v.Free && typeof window.__v.Free.catName === 'function') {
        out.cat = out.cat || String(window.__v.Free.catName(ch.lang) || '').trim()
      } else if (!ch.url && window.__v && typeof window.__v.langName === 'function') {
        out.lang = qgNormLang(window.__v.langName(ch))
      }
    } catch (e) { /* ignore */ }
  }
  if (!out.cat) out.cat = String(ch.category || '').trim()
  if (!out.lang && qgIsKnownLanguage(out.cat)) out.lang = qgNormLang(out.cat)
  out.lang = qgNormLang(out.lang)
  if (!out.cat) out.cat = 'Other'
  if (cache) cache[ch.id] = out
  return out
}
function qgBuildFacets() {
  var st = qgState
  var lmap = {}, cmap = {}
  var list = st.channels || []
  for (var i = 0; i < list.length; i++) {
    var m = qgMetaOf(list[i])
    if (m.lang) lmap[m.lang] = (lmap[m.lang] || 0) + 1
    if (m.cat) cmap[m.cat] = (cmap[m.cat] || 0) + 1
  }
  function build(map, extra) {
    var keys = Object.keys(map)
    keys.sort(function (a, b) { return (map[b] - map[a]) || (a < b ? -1 : a > b ? 1 : 0) })
    return keys.map(function (k) { return { value: k, count: map[k], extra: extra && extra(k) } })
  }
  st.langs = build(lmap)
  st.cats = build(cmap, function (k) { return qgIsKnownLanguage(k) })
}
function qgHasForYouItems() {
  try {
    var cat = window.__v && window.__v.Catalog
    if (!cat) return false
    var f = cat.favourites ? cat.favourites() : []
    var r = cat.recents ? cat.recents() : []
    return (f && f.length > 0) || (r && r.length > 0)
  } catch (e) { return false }
}
function qgShortName(name) {
  var s = String(name == null ? '' : name).replace(/\s+(?:HD|FHD|UHD|4K|1080p?|720p?)\+?\s*$/i, '').trim()
  if (!s) s = String(name || 'Channel').trim()
  return s.length > 22 ? s.slice(0, 21) + '\u2026' : s
}
function qgChannelAt(id) {
  var list = qgState ? qgState.channels : []
  for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i]
  return null
}
function qgFilteredIndex(id) {
  var list = qgState ? qgState.filtered : []
  for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return i
  return -1
}
function qgBuildChips() {
  var st = qgState
  var chips = []
  chips.push({ type: 'clear', label: 'Clear All' })
  chips.push({ type: 'popular', label: 'Most Popular', active: !!st.popular })
  chips.push({ type: 'forYou', label: 'For You', active: !!st.forYou })
  var seenFav = {}, added = 0
  try {
    var favs = (window.__v && window.__v.Catalog && window.__v.Catalog.favourites && window.__v.Catalog.favourites()) || []
    for (var i = 0; i < favs.length && added < 3; i++) {
      var f = favs[i]
      if (!f || !f.id || seenFav[f.id]) continue
      seenFav[f.id] = 1
      if (!qgChannelAt(f.id)) continue
      chips.push({ type: 'fav', value: f.id, label: qgShortName(f.name), active: st.quickChannel === f.id })
      added++
    }
  } catch (e) { /* ignore */ }
  if (st.quickChannel && !seenFav[st.quickChannel]) {
    var qc = qgChannelAt(st.quickChannel)
    if (qc) chips.push({ type: 'fav', value: qc.id, label: qgShortName(qc.name), active: true })
    else st.quickChannel = ''
  }
  var shownLang = {}
  var maxL = st.lang ? 5 : 4
  for (var li = 0; li < st.langs.length && li < maxL; li++) {
    var lv = st.langs[li].value
    shownLang[lv] = 1
    chips.push({ type: 'lang', value: lv, label: lv, active: st.lang === lv })
  }
  if (st.lang && !shownLang[st.lang]) chips.push({ type: 'lang', value: st.lang, label: st.lang, active: true })
  var shownCat = {}
  var addedCat = 0, maxC = 8
  for (var ci = 0; ci < st.cats.length; ci++) {
    var cv = st.cats[ci].value
    if (st.cats[ci].extra) continue
    if (shownLang[cv]) continue
    if (ci < maxC + 4 && addedCat < maxC) {
      shownCat[cv] = 1
      chips.push({ type: 'cat', value: cv, label: cv, active: st.cat === cv })
      addedCat++
    }
  }
  if (st.cat && !shownCat[st.cat]) chips.push({ type: 'cat', value: st.cat, label: st.cat, active: true })
  chips.push({ type: 'back', label: '\u2039 Back' })
  st.chips = chips
  if (st.focus && st.focus.zone === 'chips') {
    if (st.focus.chipIndex >= chips.length) st.focus.chipIndex = chips.length - 1
    if (st.focus.chipIndex < 0) st.focus.chipIndex = 0
  }
}

/* ---------------------------- state / filters ---------------------------- */
function qgApplyFilters(keepId, isInit) {
  var st = qgState
  if (!st) return
  var v = window.__v
  var fav = {}, rec = {}
  try {
    var fl = (v && v.Catalog && v.Catalog.favourites && v.Catalog.favourites()) || []
    for (var fi = 0; fi < fl.length; fi++) if (fl[fi] && fl[fi].id) fav[fl[fi].id] = 1
  } catch (e) { /* ignore */ }
  try {
    var rl = (v && v.Catalog && v.Catalog.recents && v.Catalog.recents()) || []
    for (var ri = 0; ri < rl.length; ri++) if (rl[ri] && rl[ri].id && rec[rl[ri].id] === undefined) rec[rl[ri].id] = ri
  } catch (e) { /* ignore */ }
  var oldCh = st.filtered[st.focus.row]
  var keep = keepId ? String(keepId) : (oldCh && oldCh.id ? String(oldCh.id) : '')
  var list = st.channels.filter(function (ch) {
    var m = qgMetaOf(ch)
    if (st.lang && m.lang !== st.lang) return false
    if (st.cat && m.cat !== st.cat) return false
    if (st.quickChannel && ch.id !== st.quickChannel) return false
    if (st.forYou && !(fav[ch.id] || rec[ch.id] !== undefined)) return false
    return true
  })
  if (st.popular) {
    var order = {}
    for (var oi = 0; oi < st.channels.length; oi++) order[st.channels[oi].id] = oi
    list = list.slice().sort(function (a, b) {
      var sa = fav[a.id] ? 0 : (rec[a.id] !== undefined ? 1 : 2)
      var sb = fav[b.id] ? 0 : (rec[b.id] !== undefined ? 1 : 2)
      if (sa !== sb) return sa - sb
      if (sa === 1) return (rec[a.id] || 0) - (rec[b.id] || 0)
      return (order[a.id] || 0) - (order[b.id] || 0)
    })
  }
  st.filtered = list
  qgBuildChips()
  if (list.length) {
    var idx = keep ? qgFilteredIndex(keep) : -1
    if (idx >= 0) st.focus.row = idx
    else st.focus.row = 0
    if (st.focus.row < 0) st.focus.row = 0
    if (st.focus.row >= list.length) st.focus.row = list.length - 1
    var maxOff = Math.max(0, list.length - QG_ROWS)
    if (isInit) {
      st.rowOffset = Math.max(0, Math.min(st.focus.row - 1, maxOff))
    } else {
      if (st.focus.row < st.rowOffset) st.rowOffset = st.focus.row
      if (st.focus.row >= st.rowOffset + QG_ROWS) st.rowOffset = st.focus.row - QG_ROWS + 1
      st.rowOffset = qgClamp(st.rowOffset, 0, maxOff)
    }
  } else {
    st.focus.row = 0
    st.rowOffset = 0
    if (st.focus.zone === 'grid') {
      st.focus.zone = 'chips'
      st.focus.chipIndex = 0
    }
  }
  if (st.focus.zone !== 'chips' && st.focus.zone !== 'sel') st.focus.zone = 'grid'
  if (st.focus.zone === 'chips') st.focus.chipIndex = qgClamp(st.focus.chipIndex, 0, Math.max(0, st.chips.length - 1))
  if (st.focus.zone === 'sel') st.focus.sel = qgClamp(st.focus.sel, 0, 2)
}

/* ---------------------------- models / loading ---------------------------- */
function qgRowModel(abs) {
  var st = qgState
  var ch = st.filtered[abs]
  if (!ch) return null
  var eid = epgIdOf(ch)
  var key = eid + '|' + st.day
  var has = Object.prototype.hasOwnProperty.call(st.programs, key)
  var list = has ? st.programs[key] : null
  var loading = !!st.loading[key]
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var blocks = []
  if (has && Array.isArray(list)) {
    for (var i = 0; i < list.length; i++) {
      var p = list[i]
      if (!p || typeof p.start !== 'number' || typeof p.end !== 'number') continue
      if (p.end <= ws || p.start >= we) continue
      var s = Math.max(p.start, ws), e = Math.min(p.end, we)
      var left = Math.round((s - ws) / QG_WINDOW_MS * QG_TRACK_W)
      var right = Math.round((e - ws) / QG_WINDOW_MS * QG_TRACK_W)
      var width = Math.max(8, right - left)
      blocks.push({ p: p, left: left, width: width, narrow: width < 150 })
    }
  }
  var ph = null
  if (!has) ph = { p: null, loading: loading, text: 'Loading schedule\u2026' }
  else if (!blocks.length) ph = { p: null, loading: false, text: (list && list.length ? 'No programme in this time slot' : 'No schedule available') }
  return { ch: ch, eid: eid, key: key, list: list || [], blocks: blocks, ph: ph, loaded: has, loading: loading }
}
function qgKeyVisible(key) {
  var st = qgState
  if (!st) return false
  for (var i = st.rowOffset; i < st.rowOffset + QG_ROWS && i < st.filtered.length; i++) {
    if ((epgIdOf(st.filtered[i]) + '|' + st.day) === key) return true
  }
  return false
}
function qgEnsureLoads() {
  var st = qgState
  if (!st) return
  for (var i = st.rowOffset; i < st.rowOffset + QG_ROWS && i < st.filtered.length; i++) {
    var ch = st.filtered[i]
    if (!ch) continue
    var eid = epgIdOf(ch)
    var key = eid + '|' + st.day
    if (Object.prototype.hasOwnProperty.call(st.programs, key) || st.loading[key]) continue
    if (!eid) { st.programs[key] = []; continue }
    st.loading[key] = true
    ;(function (k, chRef) {
      var pr
      try { pr = epgLoad(chRef, qgState ? qgState.day : 0) } catch (e) { pr = Promise.resolve([]) }
      Promise.resolve(pr).then(function (list) {
        if (!qgState) return
        qgState.programs[k] = Array.isArray(list) ? list : []
        delete qgState.loading[k]
        if (qgState.open && qgKeyVisible(k)) {
          qgRenderRows()
          qgApplyFocus()
        }
      }).catch(function () {
        if (!qgState) return
        qgState.programs[k] = []
        delete qgState.loading[k]
        if (qgState.open && qgKeyVisible(k)) {
          qgRenderRows()
          qgApplyFocus()
        }
      })
    })(key, ch)
  }
}

/* ---------------------------- preview video ---------------------------- */
function qgStopPreviewFor(st) {
  if (!st) return
  var p = st.preview
  if (p) {
    p.seq++
    if (p.timer) { try { clearTimeout(p.timer) } catch (e) { /* ignore */ } p.timer = 0 }
    p.key = ''
    if (p.player) { try { p.player.stop() } catch (e) { /* ignore */ } p.player = null }
  }
  try {
    if (st.bgVideo) {
      st.bgVideo.pause()
      st.bgVideo.removeAttribute('src')
      if (st.bgVideo.load) st.bgVideo.load()
    }
  } catch (e) { /* ignore */ }
}
function qgMaybePreview(force) {
  var st = qgState
  if (!st || !st.open || st.fromPlayer) return
  var ch = st.filtered[st.focus.row]
  if (!ch) { if (force) qgStopPreviewFor(st); return }
  if (!force && st.preview.key === ch.id) return
  if (st.preview.timer) { try { clearTimeout(st.preview.timer) } catch (e) { /* ignore */ } }
  st.preview.timer = setTimeout(function () {
    st.preview.timer = 0
    if (!qgState || qgState !== st || !st.open || st.fromPlayer) return
    var ch2 = st.filtered[st.focus.row]
    if (!ch2 || st.preview.key === ch2.id) return
    st.preview.key = ch2.id
    var seq = ++st.preview.seq
    try {
      if (!window.__v || typeof window.__v.previewPlayer !== 'function' || typeof window.__v.resolve !== 'function') return
      Promise.resolve(window.__v.resolve(ch2)).then(function (info) {
        if (!qgState || qgState !== st || !st.open || st.preview.seq !== seq) return
        if (!st.preview.player && st.bgVideo) st.preview.player = window.__v.previewPlayer(st.bgVideo)
        if (!st.preview.player) return
        st.preview.player.load(ch2, info)
        try {
          var v = st.bgVideo
          if (v && v.play) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () { /* ignore */ }) }
        } catch (e) { /* ignore */ }
      }).catch(function () {
        if (qgState === st) st.preview.key = ''
      })
    } catch (e) { /* ignore */ }
  }, force ? 60 : 260)
}

/* ---------------------------- selectors / chips / menu ---------------------------- */
function qgOpenMenu(type, selIndex) {
  var st = qgState
  if (!st) return
  if (st.menu && st.menu.type === type) { qgCloseMenu(); return }
  var items = [{ value: '', label: '\u2039 Back', back: true }], idx = 1
  if (type === 'lang') {
    items.push({ value: '', label: 'All languages', sub: st.langs.length ? '' : 'No language tags' })
    for (var i = 0; i < st.langs.length; i++) {
      items.push({ value: st.langs[i].value, label: st.langs[i].value, sub: String(st.langs[i].count) })
      if (st.langs[i].value === st.lang) idx = items.length - 1
    }
  } else if (type === 'cat') {
    items.push({ value: '', label: 'All categories', sub: st.cats.length ? '' : 'No category tags' })
    for (var j = 0; j < st.cats.length; j++) {
      items.push({ value: st.cats[j].value, label: st.cats[j].value, sub: String(st.cats[j].count) })
      if (st.cats[j].value === st.cat) idx = items.length - 1
    }
  } else {
    for (var d = 0; d < QG_DAY_COUNT; d++) {
      items.push({ value: String(d), label: qgDayLabel(d), sub: qgDaySub(d) })
      if (d === st.day) idx = items.length - 1
    }
  }
  st.menu = { type: type, anchor: selIndex, items: items, index: idx }
  st.focus.zone = 'sel'
  st.focus.sel = selIndex
  qgRenderMenu()
  qgApplyFocus()
}
function qgCloseMenu() {
  var st = qgState
  if (!st || !st.menu) return
  st.menu = null
  st.menuEls = []
  if (st.menuHost) { while (st.menuHost.firstChild) st.menuHost.removeChild(st.menuHost.firstChild) }
}
function qgMoveMenu(delta) {
  var st = qgState
  if (!st || !st.menu) return
  var n = st.menu.items.length
  st.menu.index = qgClamp(st.menu.index + delta, 0, n - 1)
  qgPaintMenuFocus()
}
function qgSelectMenu() {
  var st = qgState
  if (!st || !st.menu) return
  var item = st.menu.items[st.menu.index]
  var type = st.menu.type
  var anchor = st.menu.anchor
  qgCloseMenu()
  if (!item) return
  if (item.back) {
    if (st.focus.zone === 'sel') st.focus.sel = anchor
    qgApplyFocus()
    return
  }
  if (type === 'lang') { st.lang = item.value; qgApplyFilters(); }
  else if (type === 'cat') { st.cat = item.value; qgApplyFilters(); }
  else { qgSetDay(parseInt(item.value, 10) || 0) }
  if (st.focus.zone === 'sel') st.focus.sel = anchor
  if (st.filtered.length === 0) { st.focus.zone = 'chips'; st.focus.chipIndex = 0 }
  qgRenderAll()
}
function qgRenderMenu() {
  var st = qgState
  if (!st || !st.menuHost) return
  while (st.menuHost.firstChild) st.menuHost.removeChild(st.menuHost.firstChild)
  st.menuEls = []
  if (!st.menu) return
  var menu = st.menu
  var box = qgMakeEl('div', 'vs-qg-menu')
  box.style.top = QG_MENU_TOP + 'px'
  box.style.left = QG_SEL_LEFT[menu.anchor] + 'px'
  box.style.width = QG_SEL_W[menu.anchor] + 'px'
  for (var i = 0; i < menu.items.length; i++) {
    var it = menu.items[i]
    var mi = qgMakeEl('div', 'vs-qg-mi' + (i === menu.index ? ' vs-qg-qf' : '') + (it.back ? ' vs-qg-mi-back' : ''))
    if (it.value && ((menu.type === 'lang' && it.value === st.lang) || (menu.type === 'cat' && it.value === st.cat) || (menu.type === 'day' && String(st.day) === it.value))) mi.classList.add('vs-qg-mi-on')
    mi.appendChild(qgMakeEl('span', '', it.label))
    if (it.sub) mi.appendChild(qgMakeEl('small', '', it.sub))
    ;(function (index) {
      mi.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState || !qgState.menu) return
        qgState.menu.index = index
        qgSelectMenu()
      })
    })(i)
    st.menuEls.push(mi)
    box.appendChild(mi)
  }
  st.menuHost.appendChild(box)
  st.menuBox = box
  qgPaintMenuFocus()
}
function qgPaintMenuFocus() {
  var st = qgState
  if (!st || !st.menu || !st.menuEls) return
  for (var i = 0; i < st.menuEls.length; i++) {
    if (i === st.menu.index) qgAddClass(st.menuEls[i], 'vs-qg-qf')
    else qgRemoveClass(st.menuEls[i], 'vs-qg-qf')
  }
  var el = st.menuEls[st.menu.index]
  if (el && st.menuBox) {
    var top = el.offsetTop, h = el.offsetHeight
    if (top < st.menuBox.scrollTop + 8) st.menuBox.scrollTop = Math.max(0, top - 8)
    else if (top + h > st.menuBox.scrollTop + st.menuBox.clientHeight - 8) st.menuBox.scrollTop = top + h - st.menuBox.clientHeight + 8
  }
}

/* ---------------------------- rendering ---------------------------- */
function qgRenderSelectors() {
  var st = qgState
  if (!st || !st.selEls) return
  var labels = [
    st.lang ? 'Languages \u00b7 ' + st.lang : 'Languages',
    st.cat ? 'Categories \u00b7 ' + st.cat : 'Categories',
    'Day \u00b7 ' + qgDayLabel(st.day)
  ]
  for (var i = 0; i < st.selEls.length; i++) {
    var labelEl = st.selEls[i].firstChild
    if (labelEl) labelEl.textContent = labels[i]
  }
}
function qgRenderChips() {
  var st = qgState
  if (!st || !st.chipsTrack) return
  var track = st.chipsTrack
  while (track.firstChild) track.removeChild(track.firstChild)
  for (var i = 0; i < st.chips.length; i++) {
    var c = st.chips[i]
    var chip = qgMakeEl('div', 'vs-qg-chip' + (c.active ? ' vs-qg-on' : '') + (c.type === 'back' ? ' vs-qg-backchip' : ''), c.label)
    ;(function (index) {
      chip.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        qgState.focus.zone = 'chips'
        qgState.focus.chipIndex = index
        qgApplyFocus()
        qgActivateChip(index)
      })
    })(i)
    track.appendChild(chip)
  }
  st.chipShift = 0
  track.style.transform = ''
}
function qgRenderHead() {
  var st = qgState
  if (!st || !st.headTrack) return
  var track = st.headTrack
  while (track.firstChild) track.removeChild(track.firstChild)
  if (st.cornerEl) st.cornerEl.textContent = qgDayShort(st.day)
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  for (var t = ws; t < we; t += QG_SLOT_MS) {
    var px = Math.round((t - ws) / QG_WINDOW_MS * QG_TRACK_W)
    if (px > QG_TRACK_W - 48) break
    var tick = qgMakeEl('div', 'vs-qg-tick', qgClockLabel(t))
    tick.style.left = px + 'px'
    track.appendChild(tick)
  }
  var now = Date.now()
  st.nowMarkEl = null
  if (now >= ws && now < we) {
    var np = Math.round((now - ws) / QG_WINDOW_MS * QG_TRACK_W)
    var mk = qgMakeEl('div', 'vs-qg-nowmark')
    mk.style.left = np + 'px'
    track.appendChild(mk)
    st.nowMarkEl = mk
  }
}
function qgLogoFor(ch) {
  var wrap = qgMakeEl('div', 'vs-qg-logo')
  var ok = false
  try {
    if (window.__v && typeof window.__v.logoBox === 'function') {
      var lb = window.__v.logoBox(ch, 78)
      if (lb) { wrap.appendChild(lb); ok = true }
    }
  } catch (e) { ok = false }
  if (!ok) {
    var fb = qgMakeEl('div', 'vs-qg-fallback')
    var nm = String(ch.name || 'TV').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0) }).join('').toUpperCase() || 'TV'
    fb.textContent = nm
    wrap.appendChild(fb)
  }
  try {
    var num = window.__v && window.__v.Catalog && window.__v.Catalog.numberOf ? window.__v.Catalog.numberOf(ch) : 0
    if (num > 0) wrap.appendChild(qgMakeEl('span', 'vs-qg-lcn', String(num)))
  } catch (e) { /* ignore */ }
  try {
    if (window.__v && window.__v.Catalog && window.__v.Catalog.isFav && window.__v.Catalog.isFav(ch.id)) {
      wrap.appendChild(qgMakeEl('span', 'vs-qg-heart', '\u2665'))
    }
  } catch (e) { /* ignore */ }
  return wrap
}
function qgEvalTime(p) {
  var now = Date.now()
  if (!p) return now
  if (now >= p.start && now < p.end) return now
  return p.start + (p.end - p.start) / 2
}
function qgRenderRows() {
  var st = qgState
  if (!st || !st.rowsWrap) return
  qgEnsureLoads()
  var wrap = st.rowsWrap
  while (wrap.firstChild) wrap.removeChild(wrap.firstChild)
  st.nowLineEl = null
  if (st.channels.length === 0) {
    var em0 = qgMakeEl('div', 'vs-qg-empty', 'Loading channels\u2026')
    em0.appendChild(qgMakeEl('small', '', 'Your guide will appear here'))
    wrap.appendChild(em0)
    return
  }
  if (st.filtered.length === 0) {
    var em = qgMakeEl('div', 'vs-qg-empty', 'No channels match these filters.')
    em.appendChild(qgMakeEl('small', '', 'Press OK on Clear All or change Languages / Categories.'))
    wrap.appendChild(em)
    return
  }
  var now = Date.now()
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var showNow = now >= ws && now < we
  for (var slot = 0; slot < QG_ROWS; slot++) {
    var abs = st.rowOffset + slot
    var ch = st.filtered[abs]
    if (!ch) break
    var model = qgRowModel(abs)
    var row = qgMakeEl('div', 'vs-qg-row')
    row.setAttribute('data-row', String(abs))
    var lcell = qgMakeEl('div', 'vs-qg-lcell')
    var logo = qgLogoFor(ch)
    logo.setAttribute('title', ch.name || '')
    ;(function (channel) {
      logo.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        qgPlayChannel(channel)
      })
    })(ch)
    lcell.appendChild(logo)
    row.appendChild(lcell)
    var track = qgMakeEl('div', 'vs-qg-track')
    if (model.ph) {
      var phOuter = qgMakeEl('div', 'vs-qg-blk vs-qg-ph')
      phOuter.style.left = '0px'
      phOuter.style.width = QG_TRACK_W + 'px'
      phOuter.setAttribute('data-row', String(abs))
      phOuter.setAttribute('data-bi', '0')
      var phInner = qgMakeEl('div', 'vs-qg-bb')
      phInner.appendChild(qgMakeEl('div', 'vs-qg-title', model.ph.text))
      phOuter.appendChild(phInner)
      ;(function (rowAbs, ph, loading) {
        phOuter.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation()
          if (!qgState) return
          qgState.focus.zone = 'grid'
          qgState.focus.row = rowAbs
          qgState.focus.time = qgState.winStart + 600000
          qgApplyFocus()
          if (!loading && window.__v && window.__v.App) {
            var c = qgState.filtered[rowAbs]
            if (c) qgPlayChannel(c)
          }
        })
      })(abs, model.ph, model.ph.loading)
      track.appendChild(phOuter)
    } else {
      for (var bi = 0; bi < model.blocks.length; bi++) {
        var b = model.blocks[bi]
        var p = b.p
        var isLive = now >= p.start && now < p.end
        var isPast = p.end <= now
        var outer = qgMakeEl('div', 'vs-qg-blk' + (isLive ? ' vs-qg-live' : '') + (isPast ? ' vs-qg-past' : '') + (b.narrow ? ' vs-qg-narrow' : ''))
        outer.style.left = b.left + 'px'
        outer.style.width = b.width + 'px'
        outer.setAttribute('data-row', String(abs))
        outer.setAttribute('data-bi', String(bi))
        var inner = qgMakeEl('div', 'vs-qg-bb')
        inner.appendChild(qgMakeEl('div', 'vs-qg-title', p.title || 'Programme'))
        inner.appendChild(qgMakeEl('div', 'vs-qg-time', qgClockLabel(p.start) + ' \u2013 ' + qgClockLabel(p.end)))
        outer.appendChild(inner)
        ;(function (rowAbs, prog) {
          outer.addEventListener('click', function (ev) {
            ev.preventDefault(); ev.stopPropagation()
            if (!qgState) return
            qgState.focus.zone = 'grid'
            qgState.focus.row = rowAbs
            qgState.focus.time = qgEvalTime(prog)
            qgApplyFocus()
            qgActivateGrid()
          })
        })(abs, p)
        track.appendChild(outer)
      }
    }
    row.appendChild(track)
    wrap.appendChild(row)
  }
  if (showNow) {
    var np = Math.round((now - ws) / QG_WINDOW_MS * QG_TRACK_W)
    var line = qgMakeEl('div', 'vs-qg-nowline')
    line.style.left = (QG_LOGO_W + np) + 'px'
    wrap.appendChild(line)
    st.nowLineEl = line
  }
  st.nowVisible = showNow
}
function qgRenderEmptyMessage() { /* rows wrap handles the message */ }
function qgResolveBlock() {
  var st = qgState
  if (!st) return null
  var abs = st.focus.row
  var model = qgRowModel(abs)
  if (!model) return null
  if (model.ph) return { abs: abs, bi: 0, block: null, model: model, ph: true }
  var t = st.focus.time
  var best = 0, bestD = Infinity
  for (var i = 0; i < model.blocks.length; i++) {
    var b = model.blocks[i]
    if (t >= b.p.start && t < b.p.end) return { abs: abs, bi: i, block: b, model: model }
    var mid = b.p.start + (b.p.end - b.p.start) / 2
    var d = Math.abs(t - mid)
    if (d < bestD) { bestD = d; best = i }
  }
  return { abs: abs, bi: best, block: model.blocks[best], model: model }
}
function qgScrollChipIntoView(el) {
  var st = qgState
  if (!st || !el || !st.chipsTrack) return
  var left = el.offsetLeft
  var right = left + el.offsetWidth
  var viewW = QG_PANEL_W - 4
  var cur = st.chipShift || 0
  if (left - cur < 0) cur = left
  else if (right - cur > viewW) cur = right - viewW
  var maxShift = Math.max(0, st.chipsTrack.scrollWidth - viewW)
  cur = qgClamp(cur, 0, maxShift)
  st.chipShift = cur
  st.chipsTrack.style.transform = 'translateX(-' + cur + 'px)'
}
function qgApplyFocus() {
  var st = qgState
  if (!st || !st.root) return
  var qf = st.root.querySelectorAll('.vs-qg-qf')
  for (var i = 0; i < qf.length; i++) qgRemoveClass(qf[i], 'vs-qg-qf')
  var f = st.focus
  if (f.zone === 'sel') {
    if (st.selEls && st.selEls[f.sel]) qgAddClass(st.selEls[f.sel], 'vs-qg-qf')
  } else if (f.zone === 'chips') {
    var chipEl = st.chipsTrack && st.chipsTrack.children[f.chipIndex]
    if (chipEl) { qgAddClass(chipEl, 'vs-qg-qf'); qgScrollChipIntoView(chipEl) }
  } else {
    var info = qgResolveBlock()
    if (info && st.rowsWrap) {
      var el = st.rowsWrap.querySelector('.vs-qg-blk[data-row="' + info.abs + '"][data-bi="' + info.bi + '"]')
      if (el) qgAddClass(el, 'vs-qg-qf')
    }
  }
  if (st.menu) qgPaintMenuFocus()
  qgMaybePreview()
}
function qgRenderAll() {
  var st = qgState
  if (!st) return
  qgRenderSelectors()
  qgRenderChips()
  qgRenderHead()
  qgRenderRows()
  qgRenderMenu()
  qgApplyFocus()
}

/* ---------------------------- navigation ---------------------------- */
function qgFocusedChannel() {
  var st = qgState
  if (!st) return null
  return st.filtered[st.focus.row] || null
}
function qgMoveHoriz(dir) {
  var st = qgState
  var info = qgResolveBlock()
  if (!info || !info.block) return
  var model = info.model
  var list = model.list || []
  var p = info.block.p
  var idx = -1
  for (var i = 0; i < list.length; i++) if (list[i] === p || (list[i].start === p.start && list[i].title === p.title)) { idx = i; break }
  if (idx < 0) return
  var target = list[idx + dir]
  if (!target) return
  st.focus.time = qgEvalTime(target)
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var shifted = false
  if (target.start < ws) {
    ws = Math.floor(target.start / QG_SLOT_MS) * QG_SLOT_MS
    shifted = true
  } else if (target.end > we) {
    ws = Math.floor((target.end - QG_WINDOW_MS) / QG_SLOT_MS) * QG_SLOT_MS
    if (ws > target.start) ws = Math.floor(target.start / QG_SLOT_MS) * QG_SLOT_MS
    shifted = true
  }
  if (shifted) {
    st.winStart = ws
    qgRenderHead()
    qgRenderRows()
  }
  qgApplyFocus()
}
function qgMove(dirX, dirY) {
  var st = qgState
  if (!st) return
  var f = st.focus
  if (f.zone === 'grid') {
    if (dirY < 0) {
      if (st.filtered.length === 0) return
      if (f.row <= 0) {
        f.zone = 'chips'
        f.chipIndex = qgClamp(st.chips.length > 3 ? 3 : 0, 0, st.chips.length - 1)
        qgApplyFocus()
        return
      }
      f.row--
      var maxOff = Math.max(0, st.filtered.length - QG_ROWS)
      if (f.row < st.rowOffset) { st.rowOffset = Math.max(0, f.row); qgRenderRows() }
      qgApplyFocus()
      return
    }
    if (dirY > 0) {
      if (f.row >= st.filtered.length - 1) return
      f.row++
      var maxOff2 = Math.max(0, st.filtered.length - QG_ROWS)
      if (f.row >= st.rowOffset + QG_ROWS) { st.rowOffset = Math.min(maxOff2, f.row - QG_ROWS + 1); qgRenderRows() }
      qgApplyFocus()
      return
    }
    if (dirX !== 0) qgMoveHoriz(dirX)
    return
  }
  if (f.zone === 'sel') {
    if (dirX !== 0) {
      f.sel = qgClamp(f.sel + dirX, 0, 2)
      st.menu = null
      qgRenderMenu()
      qgApplyFocus()
    } else if (dirY > 0) {
      if (st.chips.length) { f.zone = 'chips'; f.chipIndex = qgClamp(f.chipIndex, 0, st.chips.length - 1); qgApplyFocus() }
      else if (st.filtered.length) { f.zone = 'grid'; qgApplyFocus() }
    }
    return
  }
  if (f.zone === 'chips') {
    if (dirX !== 0) {
      if (st.chips.length) f.chipIndex = (f.chipIndex + dirX + st.chips.length) % st.chips.length
      qgApplyFocus()
    } else if (dirY < 0) {
      f.zone = 'sel'
      qgApplyFocus()
    } else if (dirY > 0) {
      if (st.filtered.length) { f.zone = 'grid'; qgApplyFocus() }
    }
  }
}
function qgActivateChip(index) {
  var st = qgState
  if (!st) return
  var chip = st.chips[index]
  if (!chip) return
  if (chip.type === 'back') { qgClose(); return }
  if (chip.type === 'clear') {
    st.lang = ''
    st.cat = ''
    st.quickChannel = ''
    st.forYou = false
    st.popular = false
    qgApplyFilters()
    st.focus.zone = 'chips'
    st.focus.chipIndex = 0
    qgRenderAll()
    return
  }
  if (chip.type === 'popular') {
    st.popular = !st.popular
    qgApplyFilters()
    qgRenderAll()
    return
  }
  if (chip.type === 'forYou') {
    qgToggleForYou()
    return
  }
  if (chip.type === 'fav') {
    st.quickChannel = st.quickChannel === chip.value ? '' : chip.value
  } else if (chip.type === 'lang') {
    st.lang = st.lang === chip.value ? '' : chip.value
  } else if (chip.type === 'cat') {
    st.cat = st.cat === chip.value ? '' : chip.value
  }
  qgApplyFilters()
  if (st.filtered.length === 0) { st.focus.zone = 'chips'; st.focus.chipIndex = 0 }
  qgRenderAll()
}
function qgActivateGrid() {
  var st = qgState
  if (!st) return
  var info = qgResolveBlock()
  if (!info) return
  var ch = st.filtered[info.abs]
  if (!ch) return
  if (info.ph) {
    var mm = qgRowModel(info.abs)
    if (mm && !mm.loading) qgPlayChannel(ch)
    return
  }
  var p = info.block.p
  var now = Date.now()
  if (now >= p.start && now < p.end) qgPlayChannel(ch)
  else epgOpenProgramDialog(ch, p)
}
function qgPlayChannel(ch) {
  var st = qgState
  if (!ch) return
  var current = null
  try {
    if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') current = window.__luciferPlayerBridge.current()
  } catch (e) { /* ignore */ }
  if (!current) current = epgCurrentPlayerChannel()
  if (current && epgSameChannel(current, ch)) {
    if (st && st.fromPlayer) { qgClose(); return }
    if (st && st.open) qgClose({ navigating: true })
    epgOpenChannel(ch, { force: true })
    return
  }
  if (st && st.open) qgClose({ navigating: true })
  var ok = epgOpenChannel(ch, { force: true })
  if (!ok) epgNotify('Could not open ' + (ch.name || 'channel'))
}
function qgToggleFavourite() {
  var st = qgState
  if (!st) return
  var ch = qgFocusedChannel()
  if (!ch) { epgNotify('No channel selected'); return }
  var added = false
  try {
    var cat = window.__v && window.__v.Catalog
    if (!cat || typeof cat.toggleFav !== 'function') return
    added = !!cat.toggleFav(ch.id)
  } catch (e) { return }
  qgApplyFilters(ch.id)
  qgRenderAll()
  epgNotify((added ? 'Added to favourites: ' : 'Removed from favourites: ') + (ch.name || 'channel'))
}
function qgToggleFavouritePlayer() {
  var ch = null
  try {
    if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') ch = window.__luciferPlayerBridge.current()
  } catch (e) { /* ignore */ }
  if (!ch) ch = epgCurrentPlayerChannel()
  if (!ch) { epgNotify('No channel playing'); return }
  try {
    var cat = window.__v && window.__v.Catalog
    if (!cat || typeof cat.toggleFav !== 'function') return
    var added = !!cat.toggleFav(ch.id)
    epgNotify((added ? 'Added to favourites: ' : 'Removed from favourites: ') + (ch.name || 'channel'))
  } catch (e) { /* ignore */ }
}
function qgToggleForYou() {
  var st = qgState
  if (!st) return
  if (st.forYou) { st.forYou = false; qgApplyFilters(); }
  else {
    if (!qgHasForYouItems()) { epgNotify('No favourites or recent channels yet'); return }
    st.forYou = true
    qgApplyFilters()
  }
  if (st.focus.zone === 'chips') st.focus.chipIndex = qgClamp(st.focus.chipIndex, 0, Math.max(0, st.chips.length - 1))
  if (st.filtered.length === 0) { st.focus.zone = 'chips'; st.focus.chipIndex = 0 }
  qgRenderAll()
}
function qgSetDay(day) {
  var st = qgState
  if (!st) return
  day = qgClamp(day, 0, QG_DAY_COUNT - 1)
  if (day === st.day) return
  st.day = day
  try { window.__luciferGuideDay = day } catch (e) { /* ignore */ }
  st.winStart = qgDayStart(day) + qgTodHourMs()
  st.focus.time = qgDefaultTime(day)
  st.nowVisible = undefined
}
function qgActivate() {
  var st = qgState
  if (!st) return
  var f = st.focus
  if (f.zone === 'sel') qgOpenMenu(['lang', 'cat', 'day'][f.sel] || 'lang', f.sel)
  else if (f.zone === 'chips') qgActivateChip(f.chipIndex)
  else qgActivateGrid()
}
function qgActionRed() {
  var st = qgState
  if (!st) return
  st.day = 0
  try { window.__luciferGuideDay = 0 } catch (e) { /* ignore */ }
  st.winStart = qgDayStart(0) + qgTodHourMs()
  st.focus.time = Date.now()
  st.focus.zone = 'grid'
  var keptId = st.filtered[st.focus.row] ? st.filtered[st.focus.row].id : ''
  qgApplyFilters(keptId)
  qgRenderAll()
  epgNotify('TV Guide: showing now')
}
function qgHandleAction(code) {
  var st = qgState
  if (!st) return
  if (code === 'back') {
    if (st.menu) { qgCloseMenu(); qgApplyFocus(); return }
    qgClose()
    return
  }
  if (st.menu) {
    if (code === 'up') qgMoveMenu(-1)
    else if (code === 'down') qgMoveMenu(1)
    else if (code === 'ok') qgSelectMenu()
    return
  }
  if (code === 'left') qgMove(-1, 0)
  else if (code === 'right') qgMove(1, 0)
  else if (code === 'up') qgMove(0, -1)
  else if (code === 'down') qgMove(0, 1)
  else if (code === 'ok') qgActivate()
  else if (code === 'red') qgActionRed()
  else if (code === 'green') qgToggleForYou()
  else if (code === 'yellow') qgToggleFavourite()
  else if (code === 'blue') { try { epgOpenSearchModal() } catch (e) { /* ignore */ } }
  else if (code === 'chup' || code === 'chdown') {
    if (st.focus.zone === 'grid' && st.filtered.length) {
      var delta = code === 'chup' ? -QG_ROWS : QG_ROWS
      st.focus.row = qgClamp(st.focus.row + delta, 0, st.filtered.length - 1)
      var maxOff = Math.max(0, st.filtered.length - QG_ROWS)
      st.rowOffset = st.focus.row
      st.rowOffset = qgClamp(st.rowOffset, 0, maxOff)
      qgRenderRows()
      qgApplyFocus()
    }
  }
}
function qgActionFromKey(k, keyName) {
  if (k === 37 || keyName === 'ArrowLeft') return 'left'
  if (k === 38 || keyName === 'ArrowUp') return 'up'
  if (k === 39 || keyName === 'ArrowRight') return 'right'
  if (k === 40 || keyName === 'ArrowDown') return 'down'
  if (k === 13 || keyName === 'Enter') return 'ok'
  if (k === 27 || k === 461 || k === 10009 || k === 8 || keyName === 'Escape' || keyName === 'GoBack' || keyName === 'BrowserBack' || keyName === 'Backspace') return 'back'
  if (k === 403) return 'red'
  if (k === 404) return 'green'
  if (k === 405) return 'yellow'
  if (k === 406) return 'blue'
  if (k === 33) return 'chup'
  if (k === 34) return 'chdown'
  return ''
}
function qgOnKeyDown(ev) {
  var __lk = Number(ev.keyCode || ev.which || 0)
  if (__lk >= 403 && __lk <= 406 && ev.__labsColourHandled !== true && window.__luciferLabs && typeof window.__luciferLabs.colourKey === 'function' && window.__luciferLabs.colourKey(__lk, ev)) return
  if (!qgState || !qgState.open) { qgPlayerColorKey(ev); return }
  if (document.querySelector('.vs-epg-modal-bg')) return
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return
  var k = ev.keyCode || ev.which || 0
  var key = ev.key || ''
  var code = qgActionFromKey(k, key)
  if (!code) return
  try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
  qgSwallowUp[k || 1] = 1
  if (code === 'ok' && ev.repeat) return
  if (code === 'up' || code === 'down' || code === 'left' || code === 'right') {
    if (qgState.menu) {
      if (code === 'up') qgMoveMenu(-1)
      else if (code === 'down') qgMoveMenu(1)
    } else {
      qgHandleAction(code)
    }
    return
  }
  qgHandleAction(code)
}
function qgOnKeyUp(ev) {
  var k = ev.keyCode || ev.which || 0
  if (qgSwallowUp[k]) {
    delete qgSwallowUp[k]
    try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
  }
}
function qgPlayerColorKey(ev) {
  if (qgState && qgState.open) return
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return
  var k = ev.keyCode || ev.which || 0
  if (k < 403 || k > 406) return
  if (window.__luciferLabs && typeof window.__luciferLabs.colourKey === 'function' && window.__luciferLabs.colourKey(k, ev)) return
  if (document.querySelector('.vs-epg-modal-bg') || document.querySelector('.dlg-bg') || document.getElementById('lucifer-tv-update')) return
  var player = document.querySelector('.screen.player')
  if (!player) return
  try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
  qgSwallowUp[k] = 1
  if (k === 403) qgOpen({})
  else if (k === 404) qgOpen({ forYou: true })
  else if (k === 405) qgToggleFavouritePlayer()
  else if (k === 406) { try { epgOpenSearchModal() } catch (e) { /* ignore */ } }
}

/* ---------------------------- open / close / boot ---------------------------- */
function qgBindGlobalKeys() {
  if (qgGlobalKeysBound) return
  qgGlobalKeysBound = true
  try {
    window.addEventListener('keydown', qgOnKeyDown, true)
    window.addEventListener('keyup', qgOnKeyUp, true)
  } catch (e) { /* ignore */ }
}
function qgBuildShell() {
  var st = qgState
  var root = qgMakeEl('div', 'vs-qg' + (st.fromPlayer ? ' vs-qg-playermode' : ' vs-qg-previewmode'))
  if (!st.fromPlayer) {
    var video = document.createElement('video')
    video.className = 'vs-qg-bg'
    video.muted = true
    video.defaultMuted = true
    video.setAttribute('muted', '')
    video.setAttribute('playsinline', '')
    video.autoplay = true
    video.preload = 'auto'
    root.appendChild(video)
    st.bgVideo = video
  }
  root.appendChild(qgMakeEl('div', 'vs-qg-shade'))
  var backBtn = qgMakeEl('div', 'vs-qg-back', '\u2039 Back')
  backBtn.setAttribute('role', 'button')
  backBtn.setAttribute('tabindex', '0')
  backBtn.setAttribute('title', 'Back')
  backBtn.addEventListener('click', function (ev) {
    ev.preventDefault(); ev.stopPropagation()
    if (!qgState) return
    if (qgState.menu) { qgCloseMenu(); qgApplyFocus(); return }
    qgClose()
  })
  root.appendChild(backBtn)
  var panel = qgMakeEl('div', 'vs-qg-panel')
  var sels = qgMakeEl('div', 'vs-qg-selectors')
  st.selEls = []
  var selNames = ['Languages', 'Categories', 'Day \u00b7 Today']
  for (var i = 0; i < 3; i++) {
    var sel = qgMakeEl('div', 'vs-qg-sel')
    sel.style.width = QG_SEL_W[i] + 'px'
    sel.appendChild(qgMakeEl('span', 'vs-qg-selt', selNames[i]))
    sel.appendChild(qgMakeEl('span', 'vs-qg-sela', '\u203A'))
    ;(function (idx) {
      sel.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        qgOpenMenu(['lang', 'cat', 'day'][idx] || 'lang', idx)
      })
    })(i)
    st.selEls.push(sel)
    sels.appendChild(sel)
  }
  panel.appendChild(sels)
  var chipBox = qgMakeEl('div', 'vs-qg-chipbox')
  var chips = qgMakeEl('div', 'vs-qg-chips')
  chipBox.appendChild(chips)
  panel.appendChild(chipBox)
  var head = qgMakeEl('div', 'vs-qg-head')
  var corner = qgMakeEl('div', 'vs-qg-corner', 'Today')
  var headTrack = qgMakeEl('div', 'vs-qg-headtrack')
  head.appendChild(corner)
  head.appendChild(headTrack)
  panel.appendChild(head)
  var rows = qgMakeEl('div', 'vs-qg-rows')
  panel.appendChild(rows)
  var menuHost = qgMakeEl('div', 'vs-qg-menuhost')
  panel.appendChild(menuHost)
  root.appendChild(panel)
  root.appendChild(qgMakeEl('div', 'vs-qg-fade'))
  var legend = qgMakeEl('div', 'vs-qg-legend')
  var lgs = [
    { cls: 'vs-qg-lg-y', label: 'Set Favourite', code: 'yellow' },
    { cls: 'vs-qg-lg-g', label: 'For You', code: 'green' },
    { cls: 'vs-qg-lg-r', label: 'TV Guide', code: 'red' },
    { cls: 'vs-qg-lg-b', label: 'Search', code: 'blue' },
  ]
  for (var li = 0; li < lgs.length; li++) {
    var lg = qgMakeEl('div', 'vs-qg-lg ' + lgs[li].cls)
    lg.appendChild(document.createElement('i'))
    lg.appendChild(document.createTextNode(lgs[li].label))
    ;(function (code) {
      lg.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        if (!qgState) return
        if (code === 'blue') { try { epgOpenSearchModal() } catch (e) { /* ignore */ } return }
        qgHandleAction(code)
      })
    })(lgs[li].code)
    legend.appendChild(lg)
  }
  // Clicking anywhere outside an open selector menu (chips, grid, legend,
  // empty panel space) dismisses the menu first. Capture phase so it also
  // works for controls that stop propagation in their own click handlers.
  root.addEventListener('click', function (ev) {
    var st2 = qgState
    if (!st2 || !st2.menu) return
    var t = ev.target
    if (t && t.closest && (t.closest('.vs-qg-menu') || t.closest('.vs-qg-sel') || t.closest('.vs-qg-back'))) return
    qgCloseMenu()
    qgApplyFocus()
  }, true)
  root.appendChild(legend)
  st.root = root
  st.panel = panel
  st.chipsTrack = chips
  st.chipBox = chipBox
  st.cornerEl = corner
  st.headTrack = headTrack
  st.rowsWrap = rows
  st.menuHost = menuHost
  st.legendEl = legend
  st.host = st.host || document.querySelector('.screen') || document.getElementById('app') || document.body
  st.host.appendChild(root)
  qgAddClass(st.host, 'vs-qg-open')
}
function qgReloadChannels(opts) {
  var st = qgState
  if (!st) return
  opts = opts || {}
  st.meta = {}
  st.channels = epgChannels().slice()
  st.sig = st.channels.map(function (c) { return c.id }).join(',')
  qgBuildFacets()
  st.focus.zone = 'grid'
  st.focus.row = 0
  st.focus.time = Date.now()
  st.day = 0
  try { window.__luciferGuideDay = 0 } catch (e) { /* ignore */ }
  st.winStart = qgDayStart(0) + st.todHour
  st.rowOffset = 0
  st.lang = ''
  st.cat = ''
  st.quickChannel = ''
  st.popular = false
  st.forYou = false
  if (opts.forYou) {
    if (qgHasForYouItems()) st.forYou = true
    else epgNotify('No favourites or recent channels yet')
  }
  var initialId = ''
  if (opts.id) initialId = String(opts.id)
  if (!initialId && st.fromPlayer) {
    try {
      var cur = window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function' ? window.__luciferPlayerBridge.current() : null
      if (cur && cur.id) initialId = String(cur.id)
    } catch (e) { /* ignore */ }
  }
  qgApplyFilters(initialId, true)
  if (st.filtered.length && initialId) {
    var idx = qgFilteredIndex(initialId)
    if (idx >= 0) {
      st.focus.row = idx
      var maxOff = Math.max(0, st.filtered.length - QG_ROWS)
      st.rowOffset = qgClamp(idx - 1, 0, maxOff)
    }
  }
  if (st.filtered.length === 0 && st.channels.length === 0) {
    st.focus.zone = 'chips'
    st.focus.chipIndex = 0
  }
}
function qgRefreshChannels() {
  var st = qgState
  if (!st) return
  var keep = st.filtered[st.focus.row] ? st.filtered[st.focus.row].id : ''
  var prevSig = st.sig
  st.meta = {}
  st.channels = epgChannels().slice()
  st.sig = st.channels.map(function (c) { return c.id }).join(',')
  if (st.sig === prevSig) return
  qgBuildFacets()
  qgApplyFilters(keep)
  qgRenderAll()
}
function qgUpdateNow() {
  var st = qgState
  if (!st) return
  var now = Date.now()
  var ws = st.winStart, we = ws + QG_WINDOW_MS
  var inWin = now >= ws && now < we
  if (!!inWin !== !!st.nowVisible) {
    st.nowVisible = inWin
    qgRenderHead()
    qgRenderRows()
    qgApplyFocus()
    return
  }
  if (inWin) {
    var np = Math.round((now - ws) / QG_WINDOW_MS * QG_TRACK_W)
    if (st.nowMarkEl) st.nowMarkEl.style.left = np + 'px'
    if (st.nowLineEl) st.nowLineEl.style.left = (QG_LOGO_W + np) + 'px'
  }
}
function qgTick() {
  var st = qgState
  if (!st || !st.open) return
  st.tickN = (st.tickN || 0) + 1
  qgUpdateNow()
  var chs = epgChannels()
  var sig = chs.map(function (c) { return c.id }).join(',')
  if (sig !== st.sig) qgRefreshChannels()
  if (st.tickN % 40 === 0) {
    qgRenderRows()
    qgApplyFocus()
  }
}
function qgOpen(opts) {
  opts = opts || {}
  if (qgState && qgState.open) return
  qgEnsureStyle()
  try { epgEnsureStyle() } catch (e) { /* ignore */ }
  qgEnsureRouter()
  qgBindGlobalKeys()
  var host = document.querySelector('.screen') || document.getElementById('app') || document.body
  var fromGuideScreen = false
  try { fromGuideScreen = !!(window.__v && window.__v.App && window.__v.App.name === 'guide') } catch (e) { /* ignore */ }
  var fromPlayer = qgHasClass(host, 'player')
  if (!fromPlayer) {
    var pl = document.querySelector('.screen.player')
    if (pl) { host = pl; fromPlayer = true; fromGuideScreen = false }
  }
  qgState = {
    open: true, host: host, fromPlayer: fromPlayer, fromGuideScreen: fromGuideScreen,
    channels: [], filtered: [], meta: {}, langs: [], cats: [], chips: [], sig: '',
    day: 0, todHour: qgTodHourMs(), winStart: 0,
    programs: {}, loading: {}, rowOffset: 0, chipShift: 0, chipIndex: 0, selIndex: 0,
    focus: { zone: 'grid', sel: 0, chipIndex: 0, row: 0, time: Date.now() },
    menu: null, menuEls: [], preview: { player: null, key: '', timer: 0, seq: 0 }, tickN: 0,
    nowVisible: false, nowLineEl: null, nowMarkEl: null, bgVideo: null, chipBox: null, chipsTrack: null,
    rowModels: {}, options: { id: opts.id || '', forYou: !!opts.forYou },
  }
  window.__luciferQuickGuideActive = true
  try { document.documentElement.classList.add('vs-qg-active') } catch (e) { /* ignore */ }
  qgBuildShell()
  qgReloadChannels(opts)
  qgRenderAll()
  try {
    qgState.tickTimer = setInterval(qgTick, 1500)
  } catch (e) { /* ignore */ }
}
function qgClose(opts) {
  var st = qgState
  if (!st) return
  opts = opts || {}
  qgState = null
  window.__luciferQuickGuideActive = false
  try { document.documentElement.classList.remove('vs-qg-active') } catch (e) { /* ignore */ }
  try { if (st.tickTimer) clearInterval(st.tickTimer) } catch (e) { /* ignore */ }
  qgStopPreviewFor(st)
  try { if (st.host) qgRemoveClass(st.host, 'vs-qg-open') } catch (e) { /* ignore */ }
  try { if (st.root && st.root.parentNode) st.root.parentNode.removeChild(st.root) } catch (e) { /* ignore */ }
  if (st.fromGuideScreen && !opts.navigating) {
    try {
      var app = window.__v && window.__v.App
      if (app) {
        if (app.__qgOrigGo) app.__qgOrigGo.call(app, 'home')
        else app.go('home')
      }
    } catch (e) { /* ignore */ }
  }
}
function qgEnsureRouter() {
  try {
    if (!window.__v || !window.__v.App) return false
    var app = window.__v.App
    if (app.__qgRouter) return true
    var orig = app.go
    app.__qgOrigGo = orig
    app.go = function (name, params) {
      if (name === 'guide') { qgOpen(params || {}); return }
      if (qgState && qgState.open) qgClose({ navigating: true })
      return orig.apply(this, arguments)
    }
    app.__qgRouter = true
    return true
  } catch (e) { return false }
}
function qgBoot() {
  if (!window.__v || !window.__v.App) return false
  qgEnsureRouter()
  qgBindGlobalKeys()
  try {
    if (window.__v.App.name === 'guide' && (!qgState || !qgState.open)) {
      var p = window.__v.App.params || {}
      qgOpen({ id: p.id || '' })
    }
  } catch (e) { /* ignore */ }
  return true
}
if (!qgBoot()) {
  qgBootStarted = true
  var qgBootTimer = setInterval(function () {
    if (qgBoot()) { try { clearInterval(qgBootTimer) } catch (e) { /* ignore */ } qgBootStarted = false }
  }, 30)
  setTimeout(function () {
    if (qgBootStarted) { try { clearInterval(qgBootTimer) } catch (e) { /* ignore */ } qgBootStarted = false }
  }, 30000)
}
try {
  if (window.__luciferEpg) {
    window.__luciferEpg.openQuickGuide = qgOpen
    window.__luciferEpg.closeQuickGuide = qgClose
  }
} catch (e) { /* ignore */ }
window.__luciferQuickGuide = {
  open: qgOpen,
  close: qgClose,
  isOpen: function () { return !!(qgState && qgState.open) },
  state: function () { return qgState },
  _test: {
    openMenu: qgOpenMenu,
    selectMenu: qgSelectMenu,
    move: qgMove,
    activate: qgActivate,
    handleAction: qgHandleAction,
    toggleFavourite: qgToggleFavourite,
    toggleForYou: qgToggleForYou,
    filtered: function () { return qgState ? qgState.filtered.slice() : [] },
    rowModel: qgRowModel,
  },
}
