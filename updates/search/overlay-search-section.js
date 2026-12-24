/* ------------------------------------------------------------------ *
 *  Powerful Search + Filters + Favourites folders / custom groups /
 *  channel hide + manual channel order (TV / Desktop web overlay).
 *  Re-registers the compiled "search" and "favs" screens.
 * ------------------------------------------------------------------ */
const SL_KEY = 'vistaar.desktop.library.v1'
function slRead() {
  const d = { folders: [], groups: [], hidden: [], order: [] }
  try {
    const raw = JSON.parse(localStorage.getItem(SL_KEY) || '{}')
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.folders)) d.folders = raw.folders.filter((f) => f && f.id && typeof f.name === 'string').map((f) => ({ id: String(f.id), name: String(f.name).slice(0, 40), ids: Array.isArray(f.ids) ? f.ids.map(String) : [] }))
      if (Array.isArray(raw.groups)) d.groups = raw.groups.filter((f) => f && f.id && typeof f.name === 'string').map((f) => ({ id: String(f.id), name: String(f.name).slice(0, 40), ids: Array.isArray(f.ids) ? f.ids.map(String) : [] }))
      if (Array.isArray(raw.hidden)) d.hidden = raw.hidden.map(String)
      if (Array.isArray(raw.order)) d.order = raw.order.map(String)
    }
  } catch { /* ignore */ }
  return d
}
let slData = slRead()
function slSave() { try { localStorage.setItem(SL_KEY, JSON.stringify(slData)) } catch { /* ignore */ } slDomSig = '' }
function slNewId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }
function slHidden(id) { return slData.hidden.indexOf(String(id)) >= 0 }
function slSetHidden(id, hide) {
  id = String(id)
  const i = slData.hidden.indexOf(id)
  if (hide && i < 0) slData.hidden.push(id)
  if (!hide && i >= 0) slData.hidden.splice(i, 1)
  slSave()
}
function slRank() {
  const m = {}
  for (let i = 0; i < slData.order.length; i++) m[slData.order[i]] = i
  return m
}
function slSortIds(ids) {
  const rank = slRank()
  return ids.slice().sort((a, b) => {
    const ra = rank[a] === undefined ? 1e9 : rank[a], rb = rank[b] === undefined ? 1e9 : rank[b]
    if (ra !== rb) return ra - rb
    return String(a).localeCompare(String(b))
  })
}
function slFindFolder(id) { return slData.folders.find((f) => f.id === id) || null }
function slFindGroup(id) { return slData.groups.find((f) => f.id === id) || null }
function slRemoveFromFolders(id) {
  let changed = false
  slData.folders.forEach((f) => { const i = f.ids.indexOf(id); if (i >= 0) { f.ids.splice(i, 1); changed = true } })
  if (changed) slSave()
}

/* ---------- generic channel metadata (shared by search + library) ---------- */
function scInferLanguage(name, lg) {
  const raw = String(lg || '').trim()
  if (raw) return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()
  const s = String(name || '').toLowerCase()
  const pairs = [
    ['hindi', 'Hindi'], ['tamil', 'Tamil'], ['telugu', 'Telugu'], ['malayalam', 'Malayalam'],
    ['kannada', 'Kannada'], ['marathi', 'Marathi'], ['bengali', 'Bengali'], ['bangla', 'Bengali'],
    ['gujarati', 'Gujarati'], ['punjabi', 'Punjabi'], ['urdu', 'Urdu'], ['odia', 'Odia'],
    ['oriya', 'Odia'], ['assamese', 'Assamese'], ['nepali', 'Nepali'], ['bhojpuri', 'Bhojpuri'],
    ['english', 'English'], ['french', 'French'],
    ['pravah', 'Marathi'], ['zee talkies', 'Marathi'], ['zee marathi', 'Marathi'], ['sony marathi', 'Marathi'], ['colors marathi', 'Marathi'], ['abp majha', 'Marathi'], ['tv9 marathi', 'Marathi'], ['saam', 'Marathi'],
    ['jalsha', 'Bengali'], ['zee bangla', 'Bengali'], ['colors bangla', 'Bengali'], ['sony aath', 'Bengali'], ['abp ananda', 'Bengali'], ['kolkata', 'Bengali'], ['24 ghanta', 'Bengali'], ['ruposhi', 'Bengali'], ['sangeet bangla', 'Bengali'],
    ['sun tv', 'Tamil'], ['sun music', 'Tamil'], ['sun news', 'Tamil'], ['vijay', 'Tamil'], ['zee tamil', 'Tamil'], ['colors tamil', 'Tamil'], ['ktv', 'Tamil'], ['jaya', 'Tamil'], ['polimer', 'Tamil'], ['thanthi', 'Tamil'], ['puthiya', 'Tamil'], ['news7', 'Tamil'], ['vasanth', 'Tamil'], ['kalaignar', 'Tamil'], ['chithiram', 'Tamil'], ['captain', 'Tamil'], ['imayam', 'Tamil'], ['peppers', 'Tamil'], ['mega tv', 'Tamil'], ['sirippoli', 'Tamil'], ['adithya', 'Tamil'],
    ['gemini', 'Telugu'], ['star maa', 'Telugu'], ['zee telugu', 'Telugu'], ['colors telugu', 'Telugu'], ['etv telugu', 'Telugu'], ['abn', 'Telugu'], ['tv9 telugu', 'Telugu'], ['sakshi', 'Telugu'], ['t news', 'Telugu'], ['v6 news', 'Telugu'], ['tv5', 'Telugu'], ['bhakti', 'Telugu'], ['svbc', 'Telugu'], ['vanitha', 'Telugu'], ['suma', 'Telugu'], ['kushi', 'Telugu'],
    ['asianet', 'Malayalam'], ['surya', 'Malayalam'], ['flowers', 'Malayalam'], ['mazhavil', 'Malayalam'], ['kairali', 'Malayalam'], ['amrita', 'Malayalam'], ['manorama', 'Malayalam'], ['kaumudy', 'Malayalam'], ['jeevan', 'Malayalam'], ['shalom', 'Malayalam'],
    ['udaya', 'Kannada'], ['zee kannada', 'Kannada'], ['colors kannada', 'Kannada'], ['star suvarna', 'Kannada'], ['kasthuri', 'Kannada'], ['suvarna', 'Kannada'], ['praja', 'Kannada'], ['digvijaya', 'Kannada'],
    ['pitaara', 'Punjabi'], ['chardikala', 'Punjabi'], ['zee punjabi', 'Punjabi'], ['ptc', 'Punjabi'], ['5aab', 'Punjabi'], ['chandigarh', 'Punjabi'],
    ['colors gujarati', 'Gujarati'], ['sandesh', 'Gujarati'], ['abp asmita', 'Gujarati'],
    ['tarang', 'Odia'], ['zee odisha', 'Odia'], ['kanak', 'Odia'], ['otv', 'Odia'], ['nandighosha', 'Odia'],
  ]
  for (let i = 0; i < pairs.length; i++) if (s.indexOf(pairs[i][0]) >= 0) return pairs[i][1]
  return 'Unknown'
}
function scCountryName(raw) {
  const k = String(raw || '').trim().toLowerCase()
  if (!k) return ''
  const map = { in: 'India', ind: 'India', india: 'India', us: 'United States', usa: 'United States', 'united states': 'United States', gb: 'United Kingdom', uk: 'United Kingdom', 'united kingdom': 'United Kingdom', pk: 'Pakistan', pakistan: 'Pakistan', bd: 'Bangladesh', bangladesh: 'Bangladesh', np: 'Nepal', nepal: 'Nepal', lk: 'Sri Lanka', 'sri lanka': 'Sri Lanka', ae: 'United Arab Emirates', 'united arab emirates': 'United Arab Emirates', sg: 'Singapore', singapore: 'Singapore', my: 'Malaysia', malaysia: 'Malaysia', ca: 'Canada', canada: 'Canada', au: 'Australia', australia: 'Australia', sa: 'Saudi Arabia', 'saudi arabia': 'Saudi Arabia' }
  if (map[k]) return map[k]
  return raw.length <= 3 ? raw.toUpperCase() : String(raw).trim()
}
function scCountryOf(ch, lang) {
  const explicit = scCountryName(ch && (ch.__country || ch.country))
  if (explicit) return explicit
  const l = String(lang || '').toLowerCase()
  if (['hindi', 'bengali', 'tamil', 'telugu', 'malayalam', 'kannada', 'marathi', 'gujarati', 'punjabi', 'urdu', 'odia', 'assamese', 'nepali', 'bhojpuri'].indexOf(l) >= 0) return 'India'
  if (l === 'english') {
    const s = String((ch && ch.name) || '').toLowerCase() + ' ' + String((ch && ch.url) || '').toLowerCase()
    if (/india|indian|ndtv|aaj|zee|star|sony|colors|news18|republic|times now|mirror now|jiotv|wion|cnbc|firstpost/.test(s)) return 'India'
  }
  return 'Other'
}
function scIsVod(ch) {
  if (!ch) return false
  if (ch.__vod || ch.vod) return true
  const u = String(ch.url || '').toLowerCase().split('?')[0]
  if (/\.(mp4|m4v|webm|mov|mkv)$/.test(u)) return true
  const cat = String(ch.category || ch.cat || '').toLowerCase()
  return /(^|\b)(vod|video on demand)(\b|$)/.test(cat)
}
function scQualityOf(ch) {
  const s = (String(ch.name || '') + ' ' + String(ch.url || '')).toLowerCase()
  if (/4k|uhd|2160|ultra hd/.test(s)) return '4K'
  if (ch.hd || /\bhd\b|fhd|1080|720|hd\+/.test(String(ch.name || '').toLowerCase())) return 'HD'
  return 'SD'
}
function scSourceList() {
  const out = [{ id: 'free', name: 'Free TV' }]
  try {
    const list = window.__vistaarSourceApi && window.__vistaarSourceApi.list ? window.__vistaarSourceApi.list() : []
    list.forEach((s) => { if (s && s.id) out.push({ id: String(s.id), name: String(s.name || s.id) }) })
  } catch { /* ignore */ }
  return out
}
function scSourcesOf(ch) {
  const out = []
  const ids = ch.__srcIds || (ch.__srcMap ? Object.keys(ch.__srcMap) : [])
  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i] === 'base' ? 'free' : ids[i])
    if (out.indexOf(id) < 0) out.push(id)
  }
  if (!out.length && ch.url) out.push('free')
  if (out.length && ch.url && out.indexOf('free') < 0 && (!ids.length || ids.indexOf('base') >= 0)) out.push('free')
  return out
}
let scMetaCacheAt = 0
let scMetaCache = null
let scMetaCacheSig = ''
function scMetaSignature() {
  const v = window.__v
  if (!v) return ''
  let sig = ''
  try { const c = v.Catalog; sig += (c.all ? c.all.length : 0) + ':' + (c.playable ? c.playable.size : 0) + ':' + (c.scanned || 0) } catch (e) { /* ignore */ }
  try {
    const f = v.Free
    const ch = f.channels || []
    const first = ch[0], last = ch[ch.length - 1]
    sig += '|' + ch.length + '|' + String(f.srcSel || '') + '|' + Object.keys(f.sources || {}).join(',') +
      '|' + (first ? String(first.id) + String(first.url || '') : '') +
      '|' + (last ? String(last.id) + String(last.url || '') : '')
  } catch (e) { /* ignore */ }
  try {
    const keys = ['favs', 'langs', 'genres', 'msSource', 'vistaar.desktop.sources.v1', 'vistaar.desktop.library.v1', 'vistaar.desktop.profiles.v1']
    for (const k of keys) { const x = localStorage.getItem(k); sig += '|' + (x ? x.length + ':' + x.slice(0, 180) + ':' + x.slice(-90) : '') }
  } catch (e) { /* ignore */ }
  return sig
}
function scBuildMetas() {
  const v = window.__v
  if (!v) return { metas: [], byId: {}, list: [] }
  const nowMs = Date.now()
  const sig = scMetaSignature()
  if (scMetaCache && sig === scMetaCacheSig && nowMs - scMetaCacheAt < 6000) return scMetaCache
  const byId = {}
  const list = []
  const catHint = {}
  function add(arr, hint) {
    if (!Array.isArray(arr)) return
    for (let i = 0; i < arr.length; i++) {
      const ch = arr[i]
      if (!ch || !ch.id) continue
      const id = String(ch.id)
      if (hint && !catHint[id]) catHint[id] = hint
      if (!byId[id]) { byId[id] = ch; list.push(ch) }
      else if (!byId[id].__srcMap && ch.__srcMap) { byId[id] = ch }
    }
  }
  try { add(v.Catalog.playableChannels()) } catch { /* ignore */ }
  try { add(v.Free.shown) } catch { /* ignore */ }
  try { add(v.Catalog.favourites()) } catch { /* ignore */ }
  try {
    const secs = v.homeSections ? v.homeSections() : []
    secs.forEach((s) => add(s.list, s.name))
  } catch { /* ignore */ }
  const srcList = scSourceList()
  const srcNames = {}
  srcList.forEach((s) => { srcNames[s.id] = s.name })
  const metas = list.map((ch) => {
    const id = String(ch.id)
    const name = String(ch.name || 'Channel')
    const lang = scInferLanguage(name, ch.lg || ch.__language || ch.language || '')
    let cat = catHint[id] || ''
    if (!cat) {
      if (typeof ch.category === 'string' && ch.category) cat = ch.category
      else if (typeof ch.cat === 'string' && ch.cat) cat = ch.cat
      else {
        try {
          const c = v.Free && v.Free.catName ? v.Free.catName(ch.lang) : ''
          if (c && c !== 'Free') cat = c
        } catch { /* ignore */ }
      }
    }
    if (!cat) cat = 'General'
    const sources = scSourcesOf(ch)
    const isFav = !!(v.Catalog && v.Catalog.isFav && v.Catalog.isFav(id))
    const country = scCountryOf(ch, lang)
    const quality = scQualityOf(ch)
    const vod = scIsVod(ch)
    let blocked = false
    try {
      if (window.__luciferFamily && typeof window.__luciferFamily.isBlockedParts === 'function') {
        blocked = window.__luciferFamily.isBlockedParts({ name: name, category: cat, language: lang, sources: sources })
      }
    } catch { /* ignore */ }
    return {
      ch, id, name, language: lang, category: cat,
      country: country,
      quality: quality,
      vod: vod,
      sources, blocked: blocked,
      sourceNames: sources.map((x) => srcNames[x] || x),
      fav: isFav,
      hidden: slHidden(id) || blocked,
      hay: (name + ' ' + cat + ' ' + lang + ' ' + country + ' ' + sources.map((x) => srcNames[x] || x).join(' ') + ' ' + (vod ? 'vod movie video' : 'live tv channel')).toLowerCase(),
    }
  })
  const result = { metas, byId, list }
  scMetaCache = result
  scMetaCacheSig = sig
  scMetaCacheAt = nowMs
  return result
}
window.__luciferInvalidateMetas = function () { scMetaCache = null; scMetaCacheSig = ''; scMetaCacheAt = 0 }
function scAllChannelObjects() {
  const d = scBuildMetas()
  return d.metas.map((m) => m.ch)
}

/* ---------- shared styles ---------- */
function scEnsureStyle() {
  if (document.getElementById('vs-search-style')) return
  const st = document.createElement('style')
  st.id = 'vs-search-style'
  st.textContent = [
    '.vs-search-screen,.vs-lib-screen{padding:0!important;overflow:hidden!important;background:var(--bg)!important;color:var(--text)}',
    'html[data-vs-theme="light"] .vs-lib-side-item.on{background:rgba(31,111,229,.12);border-color:rgba(31,111,229,.45);color:#0c4da8}',
    'html[data-vs-theme="light"] .vs-sc-fchip.on{background:rgba(31,111,229,.13);border-color:rgba(31,111,229,.5);color:#0c4da8}',
    'html[data-vs-theme="light"] .vs-sc-tab.on{background:rgba(154,95,0,.13);border-color:rgba(154,95,0,.45);color:#7a4b00}',
    'html[data-vs-theme="light"] .vs-sc-logo{background:rgba(12,18,28,.06)}',
    '.vs-sc-head,.vs-lib-head{height:126px;padding:24px 54px 0;display:flex;align-items:center;gap:18px;box-sizing:border-box}',
    '.vs-sc-back,.vs-lib-back{height:56px;padding:0 20px;border-radius:16px;background:var(--fill);color:var(--text);display:flex;align-items:center;gap:8px;font-size:20px;font-weight:600;cursor:pointer;flex:none}',
    '.vs-sc-title,.vs-lib-title{font-size:40px;font-weight:700;letter-spacing:-.02em;white-space:nowrap;flex:none}',
    '.vs-sc-qwrap{flex:1;display:flex;align-items:center;gap:12px;height:64px;border-radius:20px;background:var(--surface2);border:1px solid var(--hair);padding:0 10px 0 22px;min-width:0}',
    '.vs-sc-qwrap input{flex:1;min-width:0;height:56px;background:transparent;border:0;outline:0;color:var(--text);font-size:26px;font-weight:600;letter-spacing:-.01em}',
    '.vs-sc-qwrap input::placeholder{color:var(--muted);font-weight:500}',
    '.vs-sc-clearbtn,.vs-sc-kbbtn,.vs-sc-go{flex:none;height:44px;line-height:44px;padding:0 16px;border-radius:13px;background:var(--fill);color:var(--text);font-size:17px;font-weight:600;cursor:pointer;white-space:nowrap}',
    '.vs-sc-go{background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018}',
    '.vs-sc-filters{display:flex;align-items:center;gap:10px;padding:14px 54px 6px;flex-wrap:wrap}',
    '.vs-sc-fchip,.vs-sc-tab{height:44px;line-height:42px;padding:0 18px;border-radius:22px;background:var(--fill);border:1px solid var(--hair);color:var(--text);font-size:17px;font-weight:600;cursor:pointer;white-space:nowrap;box-sizing:border-box}',
    '.vs-sc-fchip.on{background:rgba(56,232,255,.2);border-color:rgba(56,232,255,.6);color:#bdf6ff}',
    '.vs-sc-fchip.focus,.vs-sc-tab.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-sc-tabs{display:flex;align-items:center;gap:10px;padding:10px 54px 12px}',
    '.vs-sc-tab.on{background:rgba(245,184,61,.2);border-color:rgba(245,184,61,.55);color:#ffe2a3}',
    '.vs-sc-tab.focus{background:#fff;color:#0a0d12}',
    '.vs-sc-summary{margin-left:auto;font-size:16px;color:var(--muted);white-space:nowrap}',
    '.vs-sc-osk{margin:0 54px 8px;padding:10px 12px;border-radius:16px;background:var(--surface2);border:1px solid var(--hair)}',
    '.vs-sc-osk.hide{display:none}',
    '.vs-sc-oskrow{display:flex;justify-content:center;gap:6px;margin-bottom:6px}',
    '.vs-sc-oskrow:last-child{margin-bottom:0}',
    '.vs-sc-key{min-width:52px;height:40px;line-height:40px;padding:0 8px;border-radius:10px;background:var(--fill);color:var(--text);font-size:18px;font-weight:600;text-align:center;cursor:pointer;box-sizing:border-box}',
    '.vs-sc-key.wide{min-width:110px}',
    '.vs-sc-key.focus{background:#fff;color:#0a0d12}',
    '.vs-sc-results{position:absolute;left:54px;right:54px;top:314px;bottom:30px;overflow-y:auto;padding:4px 6px 40px 2px}',
    '.vs-sc-results.with-osk{top:520px}',
    '.vs-sc-empty{padding:36px 12px;font-size:21px;color:var(--muted);line-height:1.45}',
    '.vs-sc-sechead{display:flex;align-items:baseline;gap:12px;margin:20px 0 12px;font-size:25px;font-weight:700;color:var(--text)}',
    '.vs-sc-sechead span{font-size:16px;color:var(--muted);font-weight:500}',
    '.vs-sc-grid{display:flex;flex-wrap:wrap;gap:16px}',
    '.vs-sc-card{width:420px;min-height:116px;border-radius:20px;background:var(--surface2);border:1px solid var(--hair);display:flex;align-items:center;gap:14px;padding:14px 16px;box-sizing:border-box;cursor:pointer;position:relative}',
    '.vs-sc-card.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-sc-card.focus .vs-sc-cmeta,.vs-sc-card.focus .vs-sc-csrc{color:#414957}',
    '.vs-sc-logo{width:62px;height:62px;flex:none;border-radius:16px;background:rgba(255,255,255,.08);overflow:hidden;display:flex;align-items:center;justify-content:center}',
    '.vs-sc-logo .logo{width:58px!important;height:58px!important;font-size:18px}',
    '.vs-sc-cmain{flex:1;min-width:0}',
    '.vs-sc-cname{font-size:20px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-cmeta{font-size:14px;color:var(--text2);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-csrc{font-size:12px;color:var(--muted);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-badges{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}',
    '.vs-sc-b{font-size:11px;font-weight:800;letter-spacing:.06em;padding:3px 8px;border-radius:10px;background:rgba(56,232,255,.16);color:#9ceeff}',
    '.vs-sc-b.gold{background:rgba(245,184,61,.2);color:#ffd98a}',
    '.vs-sc-b.bad{background:rgba(255,95,95,.22);color:#ffb3b3}',
    '.vs-sc-fav{position:absolute;right:10px;top:8px;font-size:18px;color:#f5b83d;cursor:pointer;padding:4px}',
    '.vs-sc-epgrow,.vs-lib-row{display:flex;align-items:center;gap:14px;padding:13px 16px;border-radius:16px;background:var(--surface2);border:1px solid var(--hair);margin-bottom:9px;cursor:pointer}',
    '.vs-sc-epgrow.focus,.vs-lib-row.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-sc-epgrow .r-main,.vs-lib-main{flex:1;min-width:0}',
    '.vs-sc-epgrow .r-title,.vs-lib-name{font-size:19px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-epgrow .r-sub,.vs-lib-meta{font-size:14px;color:var(--text2);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-sc-epgrow.focus .r-sub,.vs-lib-row.focus .vs-lib-meta{color:#4a5360}',
    '.vs-sc-epgrow .r-time{font-size:14px;color:var(--text2);white-space:nowrap;flex:none}',
    '.vs-sc-more{font-size:14px;color:var(--muted);padding:6px 4px 18px}',
    /* library screen */
    '.vs-lib-head .spacer{flex:1}',
    '.vs-lib-btn{height:48px;line-height:46px;padding:0 18px;border-radius:14px;background:var(--fill);border:1px solid var(--hair);color:var(--text);font-size:18px;font-weight:600;cursor:pointer;white-space:nowrap;box-sizing:border-box}',
    '.vs-lib-btn.primary{background:linear-gradient(135deg,#38e8ff,#6b7dff);color:#061018;border-color:transparent}',
    '.vs-lib-btn.danger{background:rgba(255,86,86,.18);border-color:rgba(255,86,86,.45);color:#ffc1c1}',
    '.vs-lib-btn.focus{background:#fff!important;color:#0a0d12!important;border-color:#fff!important}',
    '.vs-lib-layout{position:absolute;left:54px;right:54px;top:136px;bottom:28px;display:flex;gap:22px}',
    '.vs-lib-side{width:370px;flex:none;overflow-y:auto;padding-right:4px}',
    '.vs-lib-side-item{padding:13px 16px;border-radius:15px;background:var(--surface2);border:1px solid transparent;margin-bottom:8px;font-size:19px;font-weight:600;cursor:pointer;display:flex;justify-content:space-between;gap:10px;align-items:center}',
    '.vs-lib-side-item.on{background:rgba(56,232,255,.17);border-color:rgba(56,232,255,.5);color:#c4f7ff}',
    '.vs-lib-side-item.focus{background:#fff;color:#0a0d12}',
    '.vs-lib-side-item .n{font-size:14px;color:var(--muted);font-weight:500}',
    '.vs-lib-side-label{font-size:12px;letter-spacing:.12em;color:var(--muted);margin:18px 8px 8px;font-weight:700}',
    '.vs-lib-mainbox{flex:1;min-width:0;display:flex;flex-direction:column}',
    '.vs-lib-mainhead{display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;min-height:48px}',
    '.vs-lib-h{font-size:28px;font-weight:700;margin-right:8px;white-space:nowrap}',
    '.vs-lib-sub{font-size:15px;color:var(--muted);margin:0 0 12px}',
    '.vs-lib-list{flex:1;overflow-y:auto;padding:2px 6px 30px 2px}',
    '.vs-lib-row{cursor:default}',
    '.vs-lib-row .vs-sc-logo{width:48px;height:48px;border-radius:12px}',
    '.vs-lib-row .vs-sc-logo .logo{width:44px!important;height:44px!important;font-size:15px}',
    '.vs-lib-acts{display:flex;gap:8px;align-items:center;flex:none}',
    '.vs-lib-mini{height:36px;line-height:34px;padding:0 12px;border-radius:10px;background:var(--fill);border:1px solid var(--hair);font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap;color:var(--text);box-sizing:border-box}',
    '.vs-lib-mini.focus{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-lib-mini.danger{background:rgba(255,86,86,.15);border-color:rgba(255,86,86,.35);color:#ffc1c1}',
    '.vs-lib-dialog{width:1160px!important;max-width:calc(100vw - 100px);max-height:920px;box-sizing:border-box;padding:28px 34px 24px!important;display:flex;flex-direction:column;overflow:hidden}',
    '.vs-lib-dialog h3{margin:0 0 8px!important;font-size:30px!important}',
    '.vs-lib-dlgsub{font-size:16px;color:var(--muted);margin:0 0 12px;line-height:1.4}',
    '.vs-lib-dlginput{width:100%;height:56px;border-radius:15px;background:var(--surface2);border:1px solid var(--hair);color:var(--text);font-size:21px;padding:0 18px;outline:0;box-sizing:border-box}',
    '.vs-lib-dlglist{flex:1;overflow-y:auto;margin-top:12px;min-height:120px;padding-right:4px}',
    '.vs-lib-dlgrow{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:13px;background:var(--surface2);margin-bottom:7px}',
    '.vs-lib-dlgrow .name{flex:1;font-size:18px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-lib-dlgrow .sub{font-size:13px;color:var(--muted);margin-top:2px}',
    '.vs-lib-dlgactions{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}',
    '.vs-lib-osk{margin-top:10px;padding:8px;border-radius:14px;background:var(--surface2);border:1px solid var(--hair)}',
    '.vs-lib-osk.hide{display:none}',
    '.vs-lib-page{display:flex;align-items:center;gap:10px;margin-left:auto}',
  ].join('\n')
  document.head.appendChild(st)
}

/* ---------- search screen ---------- */
let scState = { q: '', lang: '', cat: '', quality: '', source: '', country: '', favOnly: false, tab: 'all', epg: [], epgDone: true, epgBusy: false, epgScanned: 0, epgTotal: 0, epgHits: 0 }
let scScreen = null
let scInput = null
let scRoot = null
let scOskOpen = false
let scDebounce = 0
let scEpgToken = 0
let scCurrent = { channels: [], vods: [], all: [], metas: [] }

function scOptionsList(values, allLabel, labeler) {
  const out = [{ value: '', label: allLabel || 'All', desc: '' }]
  values.forEach((v) => out.push({ value: String(v), label: labeler ? labeler(v) : String(v), desc: '' }))
  return out
}
function scPickFilter(title, subtitle, options, current, onPick) {
  openOptionDialog(title, subtitle || '', options, current, (v) => {
    onPick(v)
    scState.epg = []; scState.epgDone = true; scState.epgBusy = false
    scRenderFiltersAndTabs()
    scRunSearch(true)
  })
}
function scFilterChipsHtml() {
  const all = scBuildMetas().metas
  const langs = []; const cats = []; const countries = []
  all.forEach((m) => { if (langs.indexOf(m.language) < 0) langs.push(m.language); if (cats.indexOf(m.category) < 0) cats.push(m.category); if (countries.indexOf(m.country) < 0) countries.push(m.country) })
  langs.sort(); cats.sort(); countries.sort()
  scState._langs = langs; scState._cats = cats; scState._countries = countries
  const src = scSourceList()
  const srcName = scState.source ? ((src.find((s) => s.id === scState.source) || {}).name || 'Source') : 'All sources'
  const chips = [
    { key: 'favOnly', label: '★ Favourites only', on: !!scState.favOnly },
    { key: 'lang', label: 'Language: ' + (scState.lang || 'All'), on: !!scState.lang },
    { key: 'cat', label: 'Category: ' + (scState.cat || 'All'), on: !!scState.cat },
    { key: 'quality', label: 'Quality: ' + (scState.quality || 'Any'), on: !!scState.quality },
    { key: 'source', label: 'Source: ' + srcName, on: !!scState.source },
    { key: 'country', label: 'Country: ' + (scState.country || 'All'), on: !!scState.country },
    { key: 'clear', label: 'Reset filters', on: false },
  ]
  return chips.map((c) => '<div class="vs-sc-fchip' + (c.on ? ' on' : '') + '" data-f role="button" data-fchip="' + c.key + '">' + scEsc(c.label) + '</div>').join('')
}
function scEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) }
function scTabHtml() {
  const counts = { all: scCurrent.channels.length + scCurrent.vods.length + scState.epg.length, channels: scCurrent.channels.length, guide: scState.epg.length, vod: scCurrent.vods.length }
  const tabs = [['all', 'All'], ['channels', 'Channels'], ['guide', 'TV Guide'], ['vod', 'VOD']]
  let h = tabs.map((t) => '<div class="vs-sc-tab' + (scState.tab === t[0] ? ' on' : '') + '" data-f role="button" data-sctab="' + t[0] + '">' + t[1] + ' ' + counts[t[0]] + '</div>').join('')
  let sum = counts.channels + ' channels · ' + counts.guide + ' programmes · ' + counts.vod + ' VOD'
  if (scState.epgBusy) sum += ' · scanning guide ' + scState.epgScanned + '/' + scState.epgTotal
  return h + '<div class="vs-sc-summary">' + scEsc(sum) + '</div>'
}
function scOskHtml() {
  const rows = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ0123', '456789']
  let h = '<div class="vs-sc-osk' + (scOskOpen ? '' : ' hide') + '" id="vsScOsk">'
  rows.forEach((row) => {
    h += '<div class="vs-sc-oskrow">'
    for (let i = 0; i < row.length; i++) h += '<div class="vs-sc-key" data-f role="button" data-sk="' + row[i] + '">' + row[i] + '</div>'
    h += '</div>'
  })
  h += '<div class="vs-sc-oskrow"><div class="vs-sc-key wide" data-f role="button" data-sk="space">Space</div><div class="vs-sc-key wide" data-f role="button" data-sk="del">Backspace</div><div class="vs-sc-key wide" data-f role="button" data-sk="clear">Clear</div><div class="vs-sc-key wide" data-f role="button" data-sk="go">Search</div></div></div>'
  return h
}
function scOskMode() { return isTV || scOskOpen }
function scRenderFiltersAndTabs() {
  if (!scRoot) return
  const f = scRoot.querySelector('.vs-sc-filters')
  const t = scRoot.querySelector('.vs-sc-tabs')
  if (f) { f.innerHTML = scFilterChipsHtml(); scBindChips() }
  if (t) { t.innerHTML = scTabHtml(); scBindTabs() }
  const res = scRoot.querySelector('.vs-sc-results')
  if (res) res.classList.toggle('with-osk', scOskMode())
  const osk = scRoot.querySelector('#vsScOsk')
  if (osk) osk.classList.toggle('hide', !scOskMode())
  const kb = scRoot.querySelector('.vs-sc-kbbtn')
  if (kb) kb.textContent = scOskMode() ? 'Hide keyboard' : 'Keyboard'
}
function scSetQuery(q, fromInput) {
  scState.q = String(q == null ? '' : q).slice(0, 80)
  if (scInput && !fromInput && scInput.value !== scState.q) scInput.value = scState.q
  clearTimeout(scDebounce)
  scDebounce = setTimeout(() => { scRunSearch(true) }, 280)
}
function scBindChips() {
  if (!scRoot) return
  $$('.vs-sc-fchip', scRoot).forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const key = el.getAttribute('data-fchip')
      const all = scBuildMetas().metas
      const langs = []; const cats = []; const countries = []
      all.forEach((m) => { if (langs.indexOf(m.language) < 0) langs.push(m.language); if (cats.indexOf(m.category) < 0) cats.push(m.category); if (countries.indexOf(m.country) < 0) countries.push(m.country) })
      langs.sort(); cats.sort(); countries.sort()
      if (key === 'favOnly') { scState.favOnly = !scState.favOnly; scResetEpg(); scRenderFiltersAndTabs(); scRunSearch(true); return }
      if (key === 'clear') { scState.lang = ''; scState.cat = ''; scState.quality = ''; scState.source = ''; scState.country = ''; scState.favOnly = false; scResetEpg(); scRenderFiltersAndTabs(); scRunSearch(true); return }
      if (key === 'lang') scPickFilter('Language', 'Filter channels, VOD and guide results by language.', scOptionsList(langs, 'All languages'), scState.lang, (v) => { scState.lang = v })
      else if (key === 'cat') scPickFilter('Category', 'Filter by category.', scOptionsList(cats, 'All categories'), scState.cat, (v) => { scState.cat = v })
      else if (key === 'quality') scPickFilter('Quality', 'Filter HD / 4K / SD channels.', [{ value: '', label: 'Any quality' }, { value: '4K', label: '4K / UHD' }, { value: 'HD', label: 'HD & above' }, { value: 'SD', label: 'SD only' }], scState.quality, (v) => { scState.quality = v })
      else if (key === 'source') scPickFilter('Source', 'Filter by StreamBox source or Free TV.', scSourceList().map((s) => ({ value: s.id, label: s.name })), scState.source, (v) => { scState.source = v })
      else if (key === 'country') scPickFilter('Country', 'Filter by country.', scOptionsList(countries, 'All countries'), scState.country, (v) => { scState.country = v })
    })
  })
}
function scBindTabs() {
  if (!scRoot) return
  $$('[data-sctab]', scRoot).forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      scState.tab = el.getAttribute('data-sctab') || 'all'
      scRenderFiltersAndTabs()
      scRenderResults()
    })
  })
}
function scResetEpg() { scEpgToken++; scState.epg = []; scState.epgDone = true; scState.epgBusy = false; scState.epgScanned = 0; scState.epgTotal = 0 }
function scMatchesFilters(m) {
  if (m.hidden) return false
  if (scState.favOnly && !m.fav) return false
  if (scState.lang && m.language !== scState.lang) return false
  if (scState.cat && m.category !== scState.cat) return false
  if (scState.quality === '4K' && m.quality !== '4K') return false
  if (scState.quality === 'HD' && m.quality !== 'HD' && m.quality !== '4K') return false
  if (scState.quality === 'SD' && m.quality !== 'SD') return false
  if (scState.source && m.sources.indexOf(scState.source) < 0) return false
  if (scState.country && m.country !== scState.country) return false
  return true
}
function scQueryTokens() { return String(scState.q || '').toLowerCase().trim().split(/\s+/).filter(Boolean) }
function scMatchesQuery(m, tokens) {
  for (let i = 0; i < tokens.length; i++) if (m.hay.indexOf(tokens[i]) < 0) return false
  return true
}
function scEpgBase(filtered) {
  const out = []
  const seen = {}
  filtered.forEach((m) => {
    if (m.vod) return
    let eid = ''
    try { eid = window.__luciferEpgId ? String(window.__luciferEpgId(m.ch) || '') : '' } catch { /* ignore */ }
    if (!/^\d{1,4}$/.test(eid)) return
    if (seen[eid]) return
    seen[eid] = 1
    out.push({ m, eid })
  })
  return out
}
function scStartEpg(filtered, tokens) {
  const token = ++scEpgToken
  if (!tokens.length || !window.__luciferEpg || typeof window.__luciferEpg.load !== 'function') {
    scState.epg = []; scState.epgDone = true; scState.epgBusy = false; scState.epgScanned = 0; scState.epgTotal = 0
    return
  }
  const base = scEpgBase(filtered)
  scState.epg = []; scState.epgHits = 0; scState.epgScanned = 0; scState.epgTotal = base.length; scState.epgDone = base.length === 0; scState.epgBusy = base.length > 0
  if (!base.length) return
  let next = 0, done = 0, active = 0, finished = false
  const hits = []
  const CONC = 5
  function pump() {
    if (token !== scEpgToken || finished) return
    while (active < CONC && next < base.length) {
      const item = base[next++]
      active++
      Promise.resolve(window.__luciferEpg.load(item.m.ch, 0)).then((list) => {
        if (token !== scEpgToken) return
        if (Array.isArray(list)) {
          for (let i = 0; i < list.length; i++) {
            const p = list[i]
            if (!p) continue
            const hay = (String(p.title || '') + ' ' + String(p.desc || '')).toLowerCase()
            let ok = true
            for (let t = 0; t < tokens.length; t++) if (hay.indexOf(tokens[t]) < 0) { ok = false; break }
            if (ok) { hits.push({ channel: item.m.ch, meta: item.m, program: p }); if (hits.length > 200) hits.shift() }
          }
        }
      }).catch(() => {}).then(() => {
        if (token !== scEpgToken) return
        active--; done++
        scState.epgScanned = done; scState.epgHits = hits.length
        scState.epg = hits.slice().sort((a, b) => a.program.start - b.program.start)
        if (done === base.length) {
          finished = true; scState.epgBusy = false; scState.epgDone = true
          scRenderResults(true)
        } else {
          if (done % 6 === 0) scRenderResults(true)
          pump()
        }
      })
    }
  }
  pump()
  scRenderResults(true)
}
function scRunSearch(resetEpg) {
  if (!scRoot) return
  const data = scBuildMetas()
  const tokens = scQueryTokens()
  const filtered = data.metas.filter((m) => scMatchesFilters(m))
  const matched = tokens.length ? filtered.filter((m) => scMatchesQuery(m, tokens)) : filtered
  scCurrent = {
    metas: data.metas,
    all: data.list,
    channels: matched.filter((m) => !m.vod),
    vods: matched.filter((m) => m.vod),
    filtered,
  }
  if (resetEpg !== false) scStartEpg(filtered, tokens)
  scRenderFiltersAndTabs()
  scRenderResults()
}
function scMetaLine(m) { return m.category + '  ·  ' + m.language + '  ·  ' + m.country + '  ·  ' + m.quality }
function scCardHtml(m) {
  const badges = []
  if (m.vod) badges.push('<span class="vs-sc-b gold">VOD</span>')
  if (m.quality === '4K') badges.push('<span class="vs-sc-b gold">4K</span>')
  else if (m.quality === 'HD') badges.push('<span class="vs-sc-b">HD</span>')
  if (m.sources.indexOf('free') >= 0) badges.push('<span class="vs-sc-b">Free TV</span>')
  return '<div class="vs-sc-card" data-f role="button" data-scid="' + scEsc(m.id) + '">' +
    '<div class="vs-sc-logo">' + '</div>' +
    '<div class="vs-sc-cmain"><div class="vs-sc-cname">' + scEsc(m.name) + '</div>' +
    '<div class="vs-sc-cmeta">' + scEsc(scMetaLine(m)) + '</div>' +
    '<div class="vs-sc-csrc">' + scEsc(m.sourceNames.join(', ')) + '</div>' +
    '<div class="vs-sc-badges">' + badges.join('') + '</div></div>' +
    '<div class="vs-sc-fav" data-scfav="' + scEsc(m.id) + '" title="Favourite">' + (m.fav ? '★' : '☆') + '</div></div>'
}
function scEpgRowHtml(h) {
  const p = h.program || {}
  let time = ''
  try {
    const a = new Date(p.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const b = new Date(p.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    time = a + ' – ' + b
  } catch { time = '' }
  return '<div class="vs-sc-epgrow" data-f role="button" data-scepg="' + scEsc(h.meta.id) + '" data-scepgstart="' + Number(p.start || 0) + '">' +
    '<div class="r-main"><div class="r-title">' + scEsc(p.title || 'Programme') + '</div>' +
    '<div class="r-sub">' + scEsc(h.meta.name + (p.desc ? ' · ' + String(p.desc).slice(0, 110) : '')) + '</div></div>' +
    '<div class="r-time">' + scEsc(time) + '</div></div>'
}
function scRenderResults(light) {
  if (!scRoot) return
  const res = scRoot.querySelector('.vs-sc-results')
  if (!res) return
  const tab = scState.tab
  const tokens = scQueryTokens()
  let html = ''
  const qLabel = scState.q.trim() ? '“' + scState.q.trim() + '”' : 'your library'
  function section(title, count, body, hint) {
    return '<div class="vs-sc-sechead">' + scEsc(title) + ' <span>' + scEsc(hint || (count + (count === 1 ? ' result' : ' results'))) + '</span></div>' + body
  }
  if (tab === 'all' || tab === 'channels') {
    const list = scCurrent.channels
    if (list.length) {
      html += section('Channels', list.length, '<div class="vs-sc-grid">' + list.slice(0, 120).map(scCardHtml).join('') + '</div>' + (list.length > 120 ? '<div class="vs-sc-more">Showing first 120 of ' + list.length + ' channels. Add a filter or refine the search.</div>' : ''))
    } else if (tab === 'channels') {
      html += '<div class="vs-sc-empty">No channels match ' + scEsc(qLabel) + ' with these filters.</div>'
    }
  }
  if (tab === 'all' || tab === 'guide') {
    if (tokens.length) {
      const rows = scState.epg.slice(0, 80)
      let body = rows.map(scEpgRowHtml).join('')
      if (!rows.length && scState.epgBusy) body = '<div class="vs-sc-empty">Searching TV Guide… ' + scState.epgScanned + ' / ' + scState.epgTotal + ' EPG channels checked.</div>'
      else if (!rows.length) body = '<div class="vs-sc-empty">No matching programmes in today’s TV Guide for ' + scEsc(qLabel) + '.</div>'
      else {
        if (scState.epgBusy) body = '<div class="vs-sc-more">Searching guide… ' + scState.epgScanned + ' / ' + scState.epgTotal + ' checked, ' + scState.epgHits + ' found so far.</div>' + body
        if (scState.epg.length > 80) body += '<div class="vs-sc-more">Showing first 80 of ' + scState.epg.length + ' programme matches.</div>'
      }
      const hint = scState.epgBusy ? (scState.epgScanned + ' / ' + scState.epgTotal + ' checked') : (scState.epg.length + ' matches today')
      html += section('TV Guide', scState.epg.length, body, hint)
    } else if (tab === 'guide') {
      html += '<div class="vs-sc-empty">Type a programme, show, sport or news keyword above to search the TV Guide.</div>'
    }
  }
  if (tab === 'all' || tab === 'vod') {
    const list = scCurrent.vods
    if (list.length) {
      html += section('VOD & Movies', list.length, '<div class="vs-sc-grid">' + list.slice(0, 120).map(scCardHtml).join('') + '</div>' + (list.length > 120 ? '<div class="vs-sc-more">Showing first 120 of ' + list.length + ' videos.</div>' : ''))
    } else if (tab === 'vod') {
      html += '<div class="vs-sc-empty">No VOD titles match ' + scEsc(qLabel) + ' with these filters.</div>'
    }
  }
  if (!html) {
    if (!tokens.length && !scState.favOnly && !scState.lang && !scState.cat && !scState.quality && !scState.source && !scState.country) {
      html = '<div class="vs-sc-empty">Start typing to search channels, TV Guide programmes and VOD titles, or combine the filters above. Use the Favourites / folders screen to create collections, hide channels or reorder the list.</div>'
    } else if (!scCurrent.channels.length && !scCurrent.vods.length && !scState.epg.length && !scState.epgBusy) {
      html = '<div class="vs-sc-empty">No results for ' + scEsc(qLabel) + ' with the current filters. Try clearing a filter or searching a shorter keyword.</div>'
    }
  }
  res.innerHTML = html
  // logos
  try {
    const v = window.__v
    if (v && v.logoBox) {
      $$('.vs-sc-card', res).forEach((card) => {
        const id = card.getAttribute('data-scid')
        const meta = scCurrent.metas.find((m) => m.id === id)
        const box = card.querySelector('.vs-sc-logo')
        if (meta && box) { box.innerHTML = ''; box.appendChild(v.logoBox(meta.ch, 58)) }
      })
    }
  } catch { /* ignore */ }
  $$('[data-scid]', res).forEach((card) => {
    card.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const id = card.getAttribute('data-scid')
      scPlayChannel(id)
    })
  })
  $$('[data-scfav]', res).forEach((b) => {
    b.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const id = b.getAttribute('data-scfav')
      try { window.__v.Catalog.toggleFav(id) } catch { /* ignore */ }
      if (slHidden(id)) slSetHidden(id, false)
      scRunSearch(false)
    })
  })
  $$('[data-scepg]', res).forEach((row) => {
    row.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const id = row.getAttribute('data-scepg')
      const start = Number(row.getAttribute('data-scepgstart') || 0)
      const hit = scState.epg.find((h) => h.meta.id === id && Number((h.program || {}).start) === start)
      if (hit && window.__luciferEpg && typeof window.__luciferEpg.openProgram === 'function') {
        try { window.__luciferEpg.openProgram(hit.channel, hit.program); return } catch { /* ignore */ }
      }
      scPlayChannel(id)
    })
  })
}
function scPlayChannel(id) {
  const meta = scCurrent.metas.find((m) => m.id === id)
  if (!meta || meta.blocked || !window.__v || !window.__v.App) return
  const chs = scCurrent.metas.filter((m) => !m.hidden && !m.blocked).map((m) => m.ch)
  if (chs.indexOf(meta.ch) < 0) chs.unshift(meta.ch)
  window.__v.App.go('player', { id, chs, list: 'jio', from: { name: 'search', params: {} } })
}
function searchScreen(params) {
  scEnsureStyle()
  if (params && typeof params.q === 'string') {
    scState.q = params.q.slice(0, 80)
    scState.tab = 'all'
    scState.epg = []; scState.epgDone = true; scState.epgBusy = false
  }
  scRoot = document.createElement('div')
  scRoot.className = 'screen vs-search-screen'
  const voiceBridge = !!(window.AndroidTV && typeof window.AndroidTV.startVoiceSearch === 'function')
  scRoot.innerHTML =
    '<div class="vs-sc-head">' +
      '<div class="vs-sc-back" data-f role="button" id="vsScBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + 'Home</div>' +
      '<div class="vs-sc-title">Powerful Search</div>' +
      '<div class="vs-sc-qwrap"><input id="vsScInput" type="text" maxlength="80" autocomplete="off" spellcheck="false" placeholder="Search channels, programmes, VOD, sports, news…">' +
        '<div class="vs-sc-clearbtn" data-f role="button" id="vsScClear">Clear</div>' +
        (voiceBridge ? '<div class="vs-sc-kbbtn" data-f role="button" id="vsScVoice" title="Voice search">Voice</div>' : '') +
        '<div class="vs-sc-kbbtn" data-f role="button" id="vsScKb">Keyboard</div>' +
        '<div class="vs-sc-go" data-f role="button" id="vsScGo">Search</div></div>' +
    '</div>' +
    '<div class="vs-sc-filters"></div>' +
    '<div class="vs-sc-tabs"></div>' +
    scOskHtml() +
    '<div class="vs-sc-results"></div>'
  scInput = scRoot.querySelector('#vsScInput')
  scInput.value = scState.q || ''
  scInput.addEventListener('input', () => scSetQuery(scInput.value, true))
  scInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(scDebounce); scRunSearch(true) }
    if (ev.key === 'Escape') { try { scInput.blur() } catch { /* ignore */ } }
    ev.stopPropagation()
  })
  scRoot.querySelector('#vsScBack').addEventListener('click', () => { try { window.__v.App.go('home') } catch { /* ignore */ } })
  scRoot.querySelector('#vsScClear').addEventListener('click', () => { scState.q = ''; if (scInput) { scInput.value = ''; try { scInput.focus() } catch { /* ignore */ } } scSetQuery('', true) })
  scRoot.querySelector('#vsScGo').addEventListener('click', () => { clearTimeout(scDebounce); scRunSearch(true) })
  const voiceBtn = scRoot.querySelector('#vsScVoice')
  if (voiceBtn) voiceBtn.addEventListener('click', () => {
    try { window.AndroidTV.startVoiceSearch() } catch { /* ignore */ }
  })
  scRoot.querySelector('#vsScKb').addEventListener('click', () => {
    scOskOpen = !scOskOpen
    const osk = scRoot.querySelector('#vsScOsk')
    if (osk) osk.classList.toggle('hide', !scOskOpen)
    const res = scRoot.querySelector('.vs-sc-results')
    if (res) res.classList.toggle('with-osk', isTV || scOskOpen)
    scRoot.querySelector('#vsScKb').textContent = (isTV || scOskOpen) ? 'Hide keyboard' : 'Keyboard'
    if (isTV && scOskOpen) { const first = scRoot.querySelector('#vsScOsk .vs-sc-key'); if (first && window.__v.focus) window.__v.focus(first) }
  })
  $$('[data-sk]', scRoot).forEach((key) => {
    key.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      const k = key.getAttribute('data-sk')
      if (k === 'go') { clearTimeout(scDebounce); scRunSearch(true); return }
      if (k === 'clear') { scSetQuery('', false); return }
      if (k === 'del') { scSetQuery((scState.q || '').slice(0, -1), false); return }
      if (k === 'space') { scSetQuery((scState.q || '') + ' ', false); return }
      scSetQuery((scState.q || '') + k, false)
    })
  })
  scOskOpen = false
  const osk = scRoot.querySelector('#vsScOsk')
  if (osk) osk.classList.add('hide')
  scBindChips(); scBindTabs()
  const screen = {
    el: scRoot,
    mount() {
      try {
        const res = scRoot.querySelector('.vs-sc-results')
        if (res) res.classList.toggle('with-osk', isTV)
        if (isTV) { const oskEl = scRoot.querySelector('#vsScOsk'); if (oskEl) oskEl.classList.remove('hide'); scRoot.querySelector('#vsScKb').textContent = 'Hide keyboard' }
        const firstFocus = scRoot.querySelector('.vs-sc-fchip') || scRoot.querySelector('#vsScBack')
        if (firstFocus && window.__v && window.__v.focus) window.__v.focus(firstFocus)
      } catch { /* ignore */ }
      scRunSearch(true)
    },
    unmount() {
      clearTimeout(scDebounce)
      scEpgToken++
      scRoot = null; scInput = null; scScreen = null
    },
    onBack() {
      try { if (scInput) scInput.blur() } catch { /* ignore */ }
      try { window.__v.App.go('home') } catch { /* ignore */ }
      return true
    },
    onKey() { return false },
  }
  scScreen = screen
  return screen
}

/* ------------------------------------------------------------------ *
 *  Favourites folders, custom groups, hidden channels and reorder
 * ------------------------------------------------------------------ */
let slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }
let slRoot = null
let slModal = null
let slModalReturnFocus = null

function slChannelMetas() { return scBuildMetas() }
function slMetaById(id) { const d = scBuildMetas(); return d.metas.find((m) => m.id === id) || null }
function slCloseModal(restore) {
  const m = slModal
  const returnFocus = slModalReturnFocus
  slModalReturnFocus = null
  if (!m) return
  try { if (typeof m.__cleanup === 'function') m.__cleanup() } catch { /* ignore */ }
  slModal = null
  try { if (m.bg && m.bg.parentNode) m.bg.parentNode.removeChild(m.bg) } catch { /* ignore */ }
  try { if (document.removeEventListener) document.removeEventListener('keydown', slModalKey, true) } catch { /* ignore */ }
  if (restore !== false) {
    try {
      const f = (slRoot && slRoot.querySelector('.vs-lib-side-item.on')) || returnFocus
      if (f && document.body.contains(f) && window.__v && window.__v.focus) window.__v.focus(f)
    } catch { /* ignore */ }
  }
}
function slModalKey(ev) {
  if (!slModal) return
  if (isBackEvent(ev)) {
    ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation()
    slCloseModal()
    return
  }
  if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation(); slCloseModal() }
}
function slOpenModal(build, returnFocus) {
  const prevFocus = returnFocus || document.querySelector('.focus') || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null)
  slCloseModal(false)
  slModalReturnFocus = prevFocus
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg'
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-lib-dialog'
  bg.appendChild(dlg)
  const screen = slRoot || document.getElementById('app')
  screen.appendChild(bg)
  bg.addEventListener('click', (ev) => { if (ev.target === bg) slCloseModal() })
  slModal = { bg, dlg }
  document.addEventListener('keydown', slModalKey, true)
  build(dlg, bg)
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
}
function slOskHtml(prefix) {
  const rows = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ0123', '456789']
  let h = '<div class="vs-lib-osk' + (isTV ? '' : ' hide') + '" data-slosk="' + prefix + '">'
  rows.forEach((row) => {
    h += '<div class="vs-sc-oskrow">'
    for (let i = 0; i < row.length; i++) h += '<div class="vs-sc-key" data-f role="button" data-slk="' + row[i] + '">' + row[i] + '</div>'
    h += '</div>'
  })
  h += '<div class="vs-sc-oskrow"><div class="vs-sc-key wide" data-f role="button" data-slk="space">Space</div><div class="vs-sc-key wide" data-f role="button" data-slk="del">Backspace</div><div class="vs-sc-key wide" data-f role="button" data-slk="clear">Clear</div></div></div>'
  return h
}
function slPrompt(title, initial, onSave) {
  slOpenModal((dlg) => {
    let value = initial || ''
    dlg.innerHTML = '<h3>' + scEsc(title) + '</h3>' +
      '<div class="vs-lib-dlgsub">Give this collection a short name (max 36 characters).</div>' +
      '<input class="vs-lib-dlginput" id="slPromptInput" type="text" maxlength="36" autocomplete="off" spellcheck="false" placeholder="Name">' +
      slOskHtml('prompt') +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="slPromptCancel">Cancel</div><div class="vs-lib-btn primary" data-f role="button" id="slPromptSave">Save</div></div>'
    const input = dlg.querySelector('#slPromptInput')
    input.value = value
    input.addEventListener('input', () => { value = input.value })
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); save() } ev.stopPropagation() })
    function sync() { if (input.value !== value) input.value = value }
    function save() {
      const v = String(value || '').trim()
      if (!v) { try { toast('Enter a name first') } catch { /* ignore */ } return }
      slCloseModal(false)
      onSave(v)
    }
    dlg.querySelector('#slPromptCancel').addEventListener('click', () => slCloseModal())
    dlg.querySelector('#slPromptSave').addEventListener('click', save)
    $$('[data-slk]', dlg).forEach((key) => {
      key.addEventListener('click', (ev) => {
        ev.preventDefault(); ev.stopPropagation()
        const k = key.getAttribute('data-slk')
        if (k === 'space') value += ' '
        else if (k === 'del') value = value.slice(0, -1)
        else if (k === 'clear') value = ''
        else value += k
        value = value.slice(0, 36); sync()
      })
    })
    setTimeout(() => {
      if (isTV) { const first = dlg.querySelector('[data-slk]'); if (first && window.__v.focus) window.__v.focus(first) }
      else { try { input.focus(); input.select() } catch { /* ignore */ } }
    }, 30)
  })
}
function slAddChannelsModal() {
  const kind = slUi.kind, id = slUi.id
  const coll = kind === 'folder' ? slFindFolder(id) : slFindGroup(id)
  if (!coll) return
  slOpenModal((dlg) => {
    let query = ''
    const title = (kind === 'folder' ? 'Add favourites to ' : 'Add channels to ') + coll.name
    dlg.innerHTML = '<h3>' + scEsc(title) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + (kind === 'folder' ? 'Choose from your favourites. Changes save immediately.' : 'Search all channels, then add or remove them from this group.') + '</div>' +
      '<input class="vs-lib-dlginput" id="slAddInput" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Filter channels…">' +
      slOskHtml('add') +
      '<div class="vs-lib-dlglist" id="slAddList"></div>' +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn primary" data-f role="button" id="slAddDone">Done</div></div>'
    const input = dlg.querySelector('#slAddInput')
    const listEl = dlg.querySelector('#slAddList')
    input.addEventListener('input', () => { query = input.value; renderList() })
    input.addEventListener('keydown', (ev) => ev.stopPropagation())
    $$('[data-slk]', dlg).forEach((key) => {
      key.addEventListener('click', (ev) => {
        ev.preventDefault(); ev.stopPropagation()
        const k = key.getAttribute('data-slk')
        if (k === 'space') query += ' '
        else if (k === 'del') query = query.slice(0, -1)
        else if (k === 'clear') query = ''
        else query += k
        query = query.slice(0, 60); input.value = query; renderList()
      })
    })
    function renderList() {
      const d = scBuildMetas()
      const q = query.trim().toLowerCase()
      let candidates = d.metas.filter((m) => !m.hidden)
      if (kind === 'folder') candidates = candidates.filter((m) => m.fav)
      if (q) { const toks = q.split(/\s+/); candidates = candidates.filter((m) => { for (let i = 0; i < toks.length; i++) if (m.hay.indexOf(toks[i]) < 0) return false; return true }) }
      candidates.sort((a, b) => a.name.localeCompare(b.name))
      const shown = candidates.slice(0, 120)
      if (!shown.length) { listEl.innerHTML = '<div class="vs-sc-empty">No channels match this filter.</div>'; return }
      listEl.innerHTML = shown.map((m) => {
        const has = coll.ids.indexOf(m.id) >= 0
        return '<div class="vs-lib-dlgrow"><div class="vs-sc-logo">' + '</div><div style="flex:1;min-width:0"><div class="name">' + scEsc(m.name) + '</div><div class="sub">' + scEsc(scMetaLine(m)) + '</div></div><div class="vs-lib-mini' + (has ? ' danger' : '') + '" data-f role="button" data-sladd="' + scEsc(m.id) + '">' + (has ? 'Remove' : 'Add') + '</div></div>'
      }).join('') + (candidates.length > shown.length ? '<div class="vs-sc-more">Showing first 120 of ' + candidates.length + '. Type to narrow the list.</div>' : '')
      try {
        const v = window.__v
        if (v && v.logoBox) $$('.vs-lib-dlgrow', listEl).forEach((row, i) => { const box = row.querySelector('.vs-sc-logo'); if (box && shown[i]) { box.innerHTML = ''; box.appendChild(v.logoBox(shown[i].ch, 44)) } })
      } catch { /* ignore */ }
      $$('[data-sladd]', listEl).forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.preventDefault(); ev.stopPropagation()
          const cid = btn.getAttribute('data-sladd')
          const i = coll.ids.indexOf(cid)
          if (i >= 0) coll.ids.splice(i, 1); else coll.ids.push(cid)
          slSave(); renderList(); slRender()
        })
      })
      try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(listEl) } catch { /* ignore */ }
    }
    dlg.querySelector('#slAddDone').addEventListener('click', () => { slCloseModal(); slRender() })
    renderList()
    setTimeout(() => {
      if (isTV) { const first = dlg.querySelector('[data-slk]'); if (first && window.__v.focus) window.__v.focus(first) }
      else { try { input.focus() } catch { /* ignore */ } }
    }, 30)
  })
}
function slSidebarHtml(allMetas) {
  const favCount = allMetas.filter((m) => m.fav && !m.hidden).length
  let h = ''
  h += '<div class="vs-lib-side-item' + (slUi.kind === 'favs' ? ' on' : '') + '" data-f role="button" data-slside="favs"><span>★ All favourites</span><span class="n">' + favCount + '</span></div>'
  h += '<div class="vs-lib-side-label">FAVOURITES FOLDERS</div>'
  if (!slData.folders.length) h += '<div class="vs-lib-sub" style="padding:0 8px">No folders yet. Create one to group favourites.</div>'
  slData.folders.forEach((f) => {
    const n = f.ids.filter((id) => allMetas.some((m) => m.id === id && !m.hidden)).length
    h += '<div class="vs-lib-side-item' + (slUi.kind === 'folder' && slUi.id === f.id ? ' on' : '') + '" data-f role="button" data-slside="folder" data-slid="' + scEsc(f.id) + '"><span>▸ ' + scEsc(f.name) + '</span><span class="n">' + n + '</span></div>'
  })
  h += '<div class="vs-lib-side-label">CUSTOM GROUPS</div>'
  if (!slData.groups.length) h += '<div class="vs-lib-sub" style="padding:0 8px">No custom groups yet. Create groups from any channels.</div>'
  slData.groups.forEach((g) => {
    const n = g.ids.filter((id) => allMetas.some((m) => m.id === id && !m.hidden)).length
    h += '<div class="vs-lib-side-item' + (slUi.kind === 'group' && slUi.id === g.id ? ' on' : '') + '" data-f role="button" data-slside="group" data-slid="' + scEsc(g.id) + '"><span>◆ ' + scEsc(g.name) + '</span><span class="n">' + n + '</span></div>'
  })
  h += '<div class="vs-lib-side-label">ORGANISE</div>'
  h += '<div class="vs-lib-side-item' + (slUi.kind === 'hidden' ? ' on' : '') + '" data-f role="button" data-slside="hidden"><span>Hidden channels</span><span class="n">' + slData.hidden.length + '</span></div>'
  h += '<div class="vs-lib-side-item' + (slUi.kind === 'reorder' ? ' on' : '') + '" data-f role="button" data-slside="reorder"><span>Reorder channels</span><span class="n">' + slData.order.length + '</span></div>'
  return h
}
function slRowHtml(m, actions) {
  return '<div class="vs-lib-row" data-slrow="' + scEsc(m.id) + '">' +
    '<div class="vs-sc-logo"></div>' +
    '<div class="vs-lib-main"><div class="vs-lib-name">' + scEsc(m.name) + '</div><div class="vs-lib-meta">' + scEsc(scMetaLine(m) + ' · ' + m.sourceNames.join(', ')) + '</div>' +
    '<div class="vs-sc-badges">' + (m.vod ? '<span class="vs-sc-b gold">VOD</span>' : '') + (m.quality === '4K' ? '<span class="vs-sc-b gold">4K</span>' : (m.quality === 'HD' ? '<span class="vs-sc-b">HD</span>' : '')) + (m.fav ? '<span class="vs-sc-b gold">★ Favourite</span>' : '') + '</div></div>' +
    '<div class="vs-lib-acts">' + actions + '</div></div>'
}
function slRender() {
  if (!slRoot) return
  const all = scBuildMetas().metas
  const byId = {}; all.forEach((m) => { byId[m.id] = m })
  const sidebar = slRoot.querySelector('.vs-lib-side')
  if (sidebar) { sidebar.innerHTML = slSidebarHtml(all); slBindSide(); slBindHeader() }
  const main = slRoot.querySelector('.vs-lib-mainbox')
  if (!main) return
  const v = window.__v
  let title = 'Favourites', sub = 'All channels you marked as favourite.', actions = '', body = ''
  function channelRow(m, extraActions) {
    const acts = extraActions + '<div class="vs-lib-mini" data-f role="button" data-slplay="' + scEsc(m.id) + '">Play</div>'
    return slRowHtml(m, acts)
  }
  if (slUi.kind === 'favs') {
    title = 'All favourites'
    const list = slSortIds(all.filter((m) => m.fav && !m.hidden).map((m) => m.id)).map((id) => byId[id]).filter(Boolean)
    sub = list.length + ' favourite channel' + (list.length === 1 ? '' : 's') + '. Remove a favourite or assign it to a folder.'
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini danger" data-f role="button" data-slremovefav="' + scEsc(m.id) + '">Remove favourite</div><div class="vs-lib-mini" data-f role="button" data-slhide="' + scEsc(m.id) + '">Hide</div>')).join('')
  } else if (slUi.kind === 'folder') {
    const f = slFindFolder(slUi.id)
    if (!f) { slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }; return slRender() }
    title = 'Folder: ' + f.name
    const list = slSortIds(f.ids.filter((id) => byId[id] && !byId[id].hidden)).map((id) => byId[id])
    sub = list.length + ' channel' + (list.length === 1 ? '' : 's') + ' in this favourites folder.'
    actions = '<div class="vs-lib-btn primary" data-f role="button" id="slAddBtn">Add favourites</div><div class="vs-lib-btn" data-f role="button" id="slRenameBtn">Rename</div><div class="vs-lib-btn danger" data-f role="button" id="slDeleteBtn">Delete folder</div>'
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini" data-f role="button" data-slremovecoll="' + scEsc(m.id) + '">Remove from folder</div><div class="vs-lib-mini" data-f role="button" data-slhide="' + scEsc(m.id) + '">Hide</div>')).join('') || '<div class="vs-sc-empty">This folder is empty. Use “Add favourites” to choose channels.</div>'
  } else if (slUi.kind === 'group') {
    const g = slFindGroup(slUi.id)
    if (!g) { slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }; return slRender() }
    title = 'Group: ' + g.name
    const list = slSortIds(g.ids.filter((id) => byId[id] && !byId[id].hidden)).map((id) => byId[id])
    sub = list.length + ' channel' + (list.length === 1 ? '' : 's') + ' in this custom group (any channel, not only favourites).'
    actions = '<div class="vs-lib-btn primary" data-f role="button" id="slAddBtn">Add channels</div><div class="vs-lib-btn" data-f role="button" id="slRenameBtn">Rename</div><div class="vs-lib-btn danger" data-f role="button" id="slDeleteBtn">Delete group</div>'
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini" data-f role="button" data-slremovecoll="' + scEsc(m.id) + '">Remove from group</div><div class="vs-lib-mini" data-f role="button" data-slhide="' + scEsc(m.id) + '">Hide</div>')).join('') || '<div class="vs-sc-empty">This custom group is empty. Use “Add channels” to build it.</div>'
  } else if (slUi.kind === 'hidden') {
    title = 'Hidden channels'
    const list = slData.hidden.filter((id) => byId[id]).map((id) => byId[id])
    sub = 'Hidden channels are removed from Home, Search, Favourites, groups and the guide results. ' + list.length + ' hidden.'
    actions = list.length ? '<div class="vs-lib-btn" data-f role="button" id="slUnhideAll">Unhide all</div>' : ''
    body = list.map((m) => channelRow(m, '<div class="vs-lib-mini" data-f role="button" data-slunhide="' + scEsc(m.id) + '">Unhide</div>')).join('') || '<div class="vs-sc-empty">No hidden channels. Open Favourites and use the Hide button on a channel, or use the Reorder screen to hide channels.</div>'
  } else if (slUi.kind === 'reorder') {
    title = 'Reorder channels'
    const rank = slRank()
    let ids = slData.order.filter((id) => byId[id] && !byId[id].hidden)
    all.filter((m) => !m.hidden && ids.indexOf(m.id) < 0).sort((a, b) => a.name.localeCompare(b.name)).forEach((m) => ids.push(m.id))
    const total = ids.length
    const pages = Math.max(1, Math.ceil(total / 60))
    if (slUi.page >= pages) slUi.page = pages - 1
    if (slUi.page < 0) slUi.page = 0
    const start = slUi.page * 60
    const pageIds = ids.slice(start, start + 60)
    sub = 'Move channels up or down. The order is used by Home rows, Search, Favourites, folders and groups. Page ' + (slUi.page + 1) + ' of ' + pages + ' · ' + total + ' channels.'
    actions = '<div class="vs-lib-page"><div class="vs-lib-btn" data-f role="button" id="slPrevPage">Prev</div><div class="vs-lib-btn" data-f role="button" id="slNextPage">Next</div><div class="vs-lib-btn danger" data-f role="button" id="slResetOrder">Reset order</div></div>'
    body = pageIds.map((id, i) => {
      const m = byId[id], idx = start + i
      return '<div class="vs-lib-row"><div class="vs-lib-main"><div class="vs-lib-name">' + (idx + 1) + '. ' + scEsc(m.name) + '</div><div class="vs-lib-meta">' + scEsc(scMetaLine(m)) + '</div></div><div class="vs-lib-acts">' +
        '<div class="vs-lib-mini" data-f role="button" data-slmove="up" data-slid="' + scEsc(id) + '">↑ Up</div>' +
        '<div class="vs-lib-mini" data-f role="button" data-slmove="down" data-slid="' + scEsc(id) + '">↓ Down</div>' +
        '<div class="vs-lib-mini danger" data-f role="button" data-slhide="' + scEsc(id) + '">Hide</div></div></div>'
    }).join('') || '<div class="vs-sc-empty">All channels are hidden. Unhide some from the Hidden channels panel.</div>'
    // persist the full normalized order on first render if different
    if (slData.order.length !== ids.length) { slData.order = ids.slice(); slSave() }
  }
  main.innerHTML = '<div class="vs-lib-mainhead"><div class="vs-lib-h">' + scEsc(title) + '</div>' + actions + '</div><div class="vs-lib-sub">' + scEsc(sub) + '</div><div class="vs-lib-list">' + body + '</div>'
  try { if (v && v.logoBox) $$('.vs-lib-row', main).forEach((row) => { const id = row.getAttribute('data-slrow'); const box = row.querySelector('.vs-sc-logo'); if (id && byId[id] && box) { box.innerHTML = ''; box.appendChild(v.logoBox(byId[id].ch, 44)) } }) } catch { /* ignore */ }
  slBindMain()
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(slRoot) } catch { /* ignore */ }
}
function slBindHeader() {
  if (!slRoot) return
  const back = slRoot.querySelector('#slBack'); if (back) back.onclick = () => { try { window.__v.App.go('home') } catch { /* ignore */ } }
  const nf = slRoot.querySelector('#slNewFolder'); if (nf) nf.onclick = () => slPrompt('New favourites folder', '', (name) => { const id = slNewId('f'); slData.folders.push({ id, name, ids: [] }); slSave(); slUi = { kind: 'folder', id, page: 0, addQuery: '', reorderQuery: '' }; slRender() })
  const ng = slRoot.querySelector('#slNewGroup'); if (ng) ng.onclick = () => slPrompt('New custom group', '', (name) => { const id = slNewId('g'); slData.groups.push({ id, name, ids: [] }); slSave(); slUi = { kind: 'group', id, page: 0, addQuery: '', reorderQuery: '' }; slRender() })
}
function slBindSide() {
  if (!slRoot) return
  $$('[data-slside]', slRoot).forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation()
      slUi.kind = el.getAttribute('data-slside'); slUi.id = el.getAttribute('data-slid') || ''; slUi.page = 0
      slRender()
    })
  })
}
function slBindMain() {
  if (!slRoot) return
  const main = slRoot.querySelector('.vs-lib-mainbox')
  if (!main) return
  $$('[data-slplay]', main).forEach((b) => b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); const id = b.getAttribute('data-slplay'); const ids = [] ; [] ; slPlayFromList(id) }))
  $$('[data-slremovefav]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slremovefav')
    try { window.__v.Catalog.toggleFav(id) } catch { /* ignore */ }
    slRemoveFromFolders(id); slRender()
  }))
  $$('[data-slhide]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slhide'); slSetHidden(id, true); slRender()
  }))
  $$('[data-slunhide]', main).forEach((b) => b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); slSetHidden(b.getAttribute('data-slunhide'), false); slRender() }))
  $$('[data-slremovecoll]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slremovecoll')
    const coll = slUi.kind === 'folder' ? slFindFolder(slUi.id) : slFindGroup(slUi.id)
    if (coll) { const i = coll.ids.indexOf(id); if (i >= 0) coll.ids.splice(i, 1); slSave() }
    slRender()
  }))
  const addBtn = main.querySelector('#slAddBtn'); if (addBtn) addBtn.addEventListener('click', slAddChannelsModal)
  const ren = main.querySelector('#slRenameBtn'); if (ren) ren.addEventListener('click', () => {
    const coll = slUi.kind === 'folder' ? slFindFolder(slUi.id) : slFindGroup(slUi.id)
    if (!coll) return
    slPrompt(slUi.kind === 'folder' ? 'Rename folder' : 'Rename group', coll.name, (name) => { coll.name = name; slSave(); slRender() })
  })
  const del = main.querySelector('#slDeleteBtn'); if (del) del.addEventListener('click', () => {
    if (slUi.kind === 'folder') slData.folders = slData.folders.filter((f) => f.id !== slUi.id)
    else slData.groups = slData.groups.filter((g) => g.id !== slUi.id)
    slSave(); slUi = { kind: 'favs', id: '', page: 0, addQuery: '', reorderQuery: '' }; slRender()
  })
  const unhideAll = main.querySelector('#slUnhideAll'); if (unhideAll) unhideAll.addEventListener('click', () => { slData.hidden = []; slSave(); slRender() })
  const prev = main.querySelector('#slPrevPage'); if (prev) prev.addEventListener('click', () => { if (slUi.page > 0) { slUi.page--; slRender() } })
  const next = main.querySelector('#slNextPage'); if (next) next.addEventListener('click', () => { slUi.page++; slRender() })
  const reset = main.querySelector('#slResetOrder'); if (reset) reset.addEventListener('click', () => { slData.order = []; slSave(); slUi.page = 0; slRender() })
  $$('[data-slmove]', main).forEach((b) => b.addEventListener('click', (ev) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = b.getAttribute('data-slid'), dir = b.getAttribute('data-slmove')
    const all = scBuildMetas().metas
    const byId = {}; all.forEach((m) => { byId[m.id] = m })
    let ids = slData.order.filter((x) => byId[x] && !byId[x].hidden)
    all.filter((m) => !m.hidden && ids.indexOf(m.id) < 0).sort((a, b2) => a.name.localeCompare(b2.name)).forEach((m) => ids.push(m.id))
    const i = ids.indexOf(id)
    const j = dir === 'up' ? i - 1 : i + 1
    if (i >= 0 && j >= 0 && j < ids.length) {
      const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp
      slData.order = ids; slSave()
      slUi.page = Math.floor(j / 60)
      slRender()
      setTimeout(() => { try { const rows = $$('.vs-lib-row', slRoot); const target = rows[j % 60]; if (target && window.__v.focus) window.__v.focus(target.querySelector('[data-slmove="' + dir + '"]') || target) } catch { /* ignore */ } }, 20)
    }
  }))
}
function slPlayFromList(id) {
  const all = scBuildMetas().metas
  const filtered = all.filter((m) => !m.hidden)
  const chs = filtered.map((m) => m.ch)
  if (!window.__v || !window.__v.App) return
  window.__v.App.go('player', { id, chs, list: 'jio', from: { name: 'favs', params: {} } })
}
function libraryScreen() {
  scEnsureStyle()
  slCloseModal(false)
  slRoot = document.createElement('div')
  slRoot.className = 'screen vs-lib-screen'
  slRoot.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="slBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + 'Home</div>' +
      '<div class="vs-lib-title">Favourites &amp; Collections</div><div class="spacer"></div>' +
      '<div class="vs-lib-btn primary" data-f role="button" id="slNewFolder">+ Folder</div>' +
      '<div class="vs-lib-btn" data-f role="button" id="slNewGroup">+ Group</div>' +
    '</div>' +
    '<div class="vs-lib-layout"><div class="vs-lib-side"></div><div class="vs-lib-mainbox"></div></div>'
  const screen = {
    el: slRoot,
    mount() {
      slRender(); slBindHeader()
      try {
        const side = slRoot.querySelector('.vs-lib-side-item.on') || slRoot.querySelector('.vs-lib-side-item') || slRoot.querySelector('#slNewFolder')
        if (side && window.__v && window.__v.focus) window.__v.focus(side)
      } catch { /* ignore */ }
    },
    unmount() { slCloseModal(false); slRoot = null },
    onBack() {
      if (slModal) { slCloseModal(); return true }
      try { window.__v.App.go('home') } catch { /* ignore */ }
      return true
    },
    onKey() { return false },
  }
  return screen
}

/* ---------- apply hidden channels + manual order to compiled Home/Search DOM ---------- */
let slDomSig = ''
let slDomAt = 0
function slApplyDomHiddenOrder(force) {
  const now = Date.now()
  const sig = slData.hidden.join(',') + '|' + slData.order.length + '|' + (slData.order[0] || '') + '|' + (document.querySelector('.screen') ? document.querySelector('.screen').className : '')
  if (!force && sig === slDomSig && now - slDomAt < 1500) return
  slDomSig = sig; slDomAt = now
  if (!isHome()) return
  try { window.__vistaarSourceApi && window.__vistaarSourceApi.scope && window.__vistaarSourceApi.scope(document) } catch { /* ignore */ }
  const rank = slRank()
  const blocked = {}
  try {
    if (window.__luciferFamily && typeof window.__luciferFamily.isBlockedParts === 'function') {
      scBuildMetas().metas.forEach((m) => { if (m.blocked) blocked[m.id] = 1 })
    }
  } catch { /* ignore */ }
  const gone = (id) => slHidden(id) || !!blocked[id]
  $$('.hscroll .sec').forEach((sec) => {
    if (sec.hasAttribute('data-vs-resume-row')) return
    const strip = sec.querySelector('.strip')
    if (!strip) return
    const cards = Array.from(strip.children).filter((c) => c.classList && c.classList.contains('card') && c.getAttribute('data-id'))
    cards.forEach((c) => { const id = c.getAttribute('data-id'); c.style.display = gone(id) ? 'none' : '' })
    const visible = cards.filter((c) => c.style.display !== 'none').length
    const hideSection = !!(cards.length && !visible)
    sec.style.display = hideSection ? 'none' : ''
    const wrap = sec.parentNode
    if (wrap && wrap.nodeType === 1 && !wrap.classList.contains('hscroll') && !wrap.classList.contains('hcol') && wrap.querySelectorAll('.sec').length === 1) {
      wrap.style.display = hideSection ? 'none' : ''
    }
    if (!Object.keys(rank).length && slData.hidden.length === 0) return
    const sorted = cards.slice().sort((a, b) => {
      const ia = a.getAttribute('data-id'), ib = b.getAttribute('data-id')
      const ra = rank[ia] === undefined ? 1e9 : rank[ia], rb = rank[ib] === undefined ? 1e9 : rank[ib]
      if (ra !== rb) return ra - rb
      return 0
    })
    // only re-order when manual order exists; stable sort keeps original order for unranked cards
    if (Object.keys(rank).length) {
      let changed = false
      for (let i = 0; i < sorted.length; i++) if (sorted[i] !== cards[i]) { changed = true; break }
      if (changed) sorted.forEach((c) => strip.appendChild(c))
    }
  })
  $$('.grid .card[data-id], .gridin .card[data-id]').forEach((c) => { const id = c.getAttribute('data-id'); if (id) c.style.display = gone(id) ? 'none' : '' })
}

/* ---------- register replacement screens + periodic DOM apply ---------- */
try {
  whenApp(() => {
    const app = window.__v && window.__v.App
    if (!app || app.__vsSearchRegistered) return
    app.register('search', (p) => searchScreen(p))
    app.register('favs', () => libraryScreen())
    app.__vsSearchRegistered = true
  })
} catch { /* ignore */ }
setInterval(() => { try { slApplyDomHiddenOrder(false) } catch { /* ignore */ } }, 700)

window.__luciferLibrary = {
  store: () => JSON.parse(JSON.stringify(slData)),
  reload: () => { slData = slRead(); slDomSig = ''; return slData },
  replace: (data) => { try { localStorage.setItem(SL_KEY, JSON.stringify(data || {})) } catch { /* ignore */ } slData = slRead(); slDomSig = ''; return slData },
  folders: () => slData.folders,
  groups: () => slData.groups,
  hidden: () => slData.hidden,
  order: () => slData.order,
  addFolder: (name) => { const id = slNewId('f'); slData.folders.push({ id, name: String(name || 'Folder').slice(0, 40), ids: [] }); slSave(); return id },
  addGroup: (name) => { const id = slNewId('g'); slData.groups.push({ id, name: String(name || 'Group').slice(0, 40), ids: [] }); slSave(); return id },
  addToFolder: (fid, cid) => { const f = slFindFolder(fid); if (f && !f.ids.includes(cid)) { f.ids.push(cid); slSave(); return true } return false },
  addToGroup: (gid, cid) => { const g = slFindGroup(gid); if (g && !g.ids.includes(cid)) { g.ids.push(cid); slSave(); return true } return false },
  setHidden: (cid, hide) => slSetHidden(cid, !!hide),
  setOrder: (ids) => { slData.order = (Array.isArray(ids) ? ids : []).map(String); slSave() },
  openLibrary: () => { try { window.__v.App.go('favs') } catch { /* ignore */ } },
  openSearch: () => { try { window.__v.App.go('search') } catch { /* ignore */ } },
  applyDom: () => slApplyDomHiddenOrder(true),
  _test: { metas: () => scBuildMetas().metas.map((m) => ({ id: m.id, name: m.name, category: m.category, language: m.language, country: m.country, quality: m.quality, vod: m.vod, sources: m.sources, fav: m.fav, hidden: m.hidden })), state: () => scState, search: () => scRunSearch(true), render: () => scRenderResults() },
}
