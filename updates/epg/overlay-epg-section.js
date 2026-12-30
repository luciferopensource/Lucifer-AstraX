/* ------------------------------------------------------------------ *
 *  EPG Mini Guide, Reminders & Catch-up (TV / Desktop overlay)
 *  Uses the EPG engine bundled in the patched TV app:
 *    window.__luciferEpgEngine (Ri)  - Jio EPG fetch + memory cache
 *    window.__luciferGuideChannels() - channels with a numeric EPG id
 *    window.__luciferEpgId(ch)       - numeric tvg-id helper
 *  Adds: Settings row + Guide tools, player NOW/NEXT strip, Remind me
 *  buttons in the programme preview, programme search (OSK on TV),
 *  reminders list, start popup with optional auto-switch, catch-up play.
 * ------------------------------------------------------------------ */
const EPG_REM_KEY = 'lucifer.reminders.v1'
const EPG_FIRED_KEY = 'lucifer.reminders.fired.v1'
const EPG_AUTO_KEY = 'lucifer.reminders.auto.v1'
const EPG_LABEL_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EPG_LABEL_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
let epgReminders = []
let epgFired = []
let epgAutoSwitch = true
let epgModalUi = null
let epgModalReturnFocus = null
let epgSearchState = null
let epgReminderPop = null
let epgPanelKey = ''
let epgPlayerCache = { chKey: '', at: 0, cur: null, nxt: null, pending: false }
let epgGuideUiDay = -1
let epgStyleAdded = false
let epgTickCount = 0

function epgNotify(msg) { try { toast(msg) } catch (e) { /* ignore */ } }

function epgReadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    return JSON.parse(raw)
  } catch (e) { return fallback }
}
function epgWriteStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch (e) { /* ignore */ }
}

function epgLoadReminders() {
  const list = epgReadStorage(EPG_REM_KEY, [])
  epgReminders = Array.isArray(list) ? list.filter((r) => r && r.id && typeof r.startMs === 'number') : []
  const fired = epgReadStorage(EPG_FIRED_KEY, [])
  epgFired = Array.isArray(fired) ? fired.filter((x) => typeof x === 'string') : []
  try { localStorage.getItem(EPG_AUTO_KEY) === '0' ? (epgAutoSwitch = false) : (epgAutoSwitch = true) } catch (e) { epgAutoSwitch = true }
}
epgLoadReminders()

function epgSaveReminders(syncNative) {
  epgWriteStorage(EPG_REM_KEY, epgReminders)
  epgWriteStorage(EPG_FIRED_KEY, epgFired.slice(-80))
  try { localStorage.setItem(EPG_AUTO_KEY, epgAutoSwitch ? '1' : '0') } catch (e) { /* ignore */ }
  if (syncNative !== false) epgNativeSave()
}

function epgSetAutoSwitch(on) {
  epgAutoSwitch = !!on
  epgSaveReminders(true)
}

function epgIosSwitch(on, label, onChange, small) {
  try {
    if (window.__luciferIosSwitch && typeof window.__luciferIosSwitch.create === 'function') {
      return window.__luciferIosSwitch.create(!!on, label || 'Toggle', onChange, { small: !!small })
    }
  } catch (e) { /* ignore */ }
  const fake = document.createElement('span'); fake.className = 'vs-ios-sw' + (on ? ' on' : '')
  fake.setAttribute('role', 'switch'); fake.setAttribute('aria-checked', on ? 'true' : 'false')
  fake.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); const nx = !fake.classList.contains('on'); fake.classList.toggle('on', nx); fake.setAttribute('aria-checked', nx ? 'true' : 'false'); if (onChange) onChange(nx) })
  return fake
}

function epgNativeSync() {
  try {
    if (!window.AndroidTV || typeof window.AndroidTV.remindersGet !== 'function') return
    const raw = window.AndroidTV.remindersGet()
    if (!raw) return
    const o = JSON.parse(raw)
    if (!o || typeof o !== 'object') return
    const nativeList = Array.isArray(o.reminders) ? o.reminders.filter((r) => r && r.id && typeof r.startMs === 'number') : null
    if (nativeList && JSON.stringify(nativeList) !== JSON.stringify(epgReminders)) {
      epgReminders = nativeList
      epgWriteStorage(EPG_REM_KEY, epgReminders)
    }
    if (typeof o.autoSwitch === 'boolean' && o.autoSwitch !== epgAutoSwitch) {
      epgAutoSwitch = o.autoSwitch
      try { localStorage.setItem(EPG_AUTO_KEY, epgAutoSwitch ? '1' : '0') } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
}

function epgEngine() {
  try { return window.__luciferEpgEngine || null } catch (e) { return null }
}
function epgChannels() {
  try {
    const a = window.__luciferGuideChannels
    const list = typeof a === 'function' ? a() : []
    return Array.isArray(list) ? list : []
  } catch (e) { return [] }
}
function epgIdOf(ch) {
  try {
    if (typeof window.__luciferEpgId === 'function') return String(window.__luciferEpgId(ch) || '')
  } catch (e) { /* ignore */ }
  if (!ch) return ''
  const t = String(ch.tvgId || '').trim()
  if (/^\d{1,4}$/.test(t)) return t
  return /^\d{1,4}$/.test(String(ch.id || '')) ? String(ch.id) : ''
}
function epgLoad(channelOrId, day) {
  const engine = epgEngine()
  const eid = typeof channelOrId === 'object' ? epgIdOf(channelOrId) : String(channelOrId || '')
  if (!engine || !eid || (!/^\d{1,4}$/.test(eid) && !/^fx:/.test(eid))) return Promise.resolve([])
  try {
    return Promise.resolve(engine.load(eid, day || 0)).then((list) => Array.isArray(list) ? list : []).catch(() => [])
  } catch (e) { return Promise.resolve([]) }
}
function epgNowNextFrom(list, now) {
  if (!Array.isArray(list) || !list.length) return { cur: null, nxt: null }
  let cur = null, nxt = null
  for (let i = 0; i < list.length; i++) {
    const p = list[i]
    if (now >= p.start && now < p.end) { cur = p; break }
  }
  for (let i = 0; i < list.length; i++) {
    const p = list[i]
    if (p.start > now && (!nxt || p.start < nxt.start)) nxt = p
  }
  return { cur: cur, nxt: nxt }
}
function epgGet(channel, day) {
  return epgLoad(channel, day).then((list) => epgNowNextFrom(list, Date.now()))
}

function epgFmtTime(ms) {
  try {
    const d = new Date(ms)
    let hh = d.getHours()
    const mm = String(d.getMinutes()).padStart(2, '0')
    const ap = hh >= 12 ? 'pm' : 'am'
    hh = hh % 12 || 12
    return hh + ':' + mm + ' ' + ap
  } catch (e) { return '' }
}
function epgFmtDay(ms) {
  const d = new Date(ms)
  return EPG_LABEL_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + EPG_LABEL_MONTHS[d.getMonth()]
}
function epgChannelById(id) {
  if (!id) return null
  const list = epgChannels()
  for (let i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i]
  return epgFindInCatalogById(id)
}
function epgFindInCatalogById(id) {
  if (!id) return null
  try {
    const cat = window.__v && window.__v.Catalog
    if (cat) {
      const pools = []
      if (typeof cat.freeChannels === 'function') pools.push(cat.freeChannels() || [])
      if (typeof cat.playableChannels === 'function') pools.push(cat.playableChannels() || [])
      for (let j = 0; j < pools.length; j++) {
        for (let i = 0; i < pools[j].length; i++) if (String(pools[j][i].id) === String(id)) return pools[j][i]
      }
    }
    const free = window.__v && window.__v.Free
    if (free && typeof free.channelView === 'function') {
      const v = free.channelView(id)
      if (v) return v
    }
  } catch (e) { /* ignore */ }
  return null
}
function epgFindChannelByName(name) {
  const n = String(name || '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!n) return null
  const tryList = (arr) => {
    if (!Array.isArray(arr)) return null
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i]
      if (c && String(c.name || '').toLowerCase().replace(/\s+/g, ' ').trim() === n) return c
    }
    return null
  }
  let c = tryList(epgChannels())
  if (c) return c
  try {
    const cat = window.__v && window.__v.Catalog
    if (cat) {
      c = tryList(cat.freeChannels && cat.freeChannels()) || tryList(cat.playableChannels && cat.playableChannels())
    }
  } catch (e) { /* ignore */ }
  return c
}
function epgAllPlayable() {
  const out = []
  const seen = {}
  try {
    const cat = window.__v && window.__v.Catalog
    const add = (arr) => {
      if (!Array.isArray(arr)) return
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i]
        if (!c || !c.id || seen[c.id]) continue
        seen[c.id] = 1
        out.push(c)
      }
    }
    if (cat) { add(cat.freeChannels && cat.freeChannels()); add(cat.playableChannels && cat.playableChannels()) }
  } catch (e) { /* ignore */ }
  return out
}

/* ------------------------------------------------------------------ *
 *  Reminders storage / engine
 * ------------------------------------------------------------------ */
function epgReminderId(channel, program) {
  return String((channel && channel.id) || (channel && epgIdOf(channel)) || '') + '|' + String(program && program.start || '') + '|' + String(program && (program.srno || program.title) || '')
}
function epgHasReminder(channel, program) {
  const id = epgReminderId(channel, program)
  for (let i = 0; i < epgReminders.length; i++) if (epgReminders[i].id === id) return true
  return false
}
function epgAddReminder(channel, program) {
  epgNativeSync()
  if (!channel || !program || !program.start || !program.end) { epgNotify('Programme time is missing'); return false }
  if (program.end < Date.now()) { epgNotify('That programme has already ended'); return false }
  if (program.start < Date.now() - 95000) { epgNotify('That programme has already started'); return false }
  const id = epgReminderId(channel, program)
  for (let i = 0; i < epgReminders.length; i++) {
    if (epgReminders[i].id === id) { epgNotify('Reminder already set'); return true }
  }
  epgReminders.push({
    id: id,
    channelId: String(channel.id || ''),
    channelName: String(channel.name || 'Channel'),
    channelTvgId: epgIdOf(channel),
    programTitle: String(program.title || 'Programme'),
    desc: String(program.desc || '').slice(0, 300),
    startMs: Number(program.start),
    endMs: Number(program.end),
    srno: program.srno || 0,
    showId: program.showId || '',
    showtime: program.showtime || '',
    createdAt: Date.now(),
  })
  epgReminders.sort((a, b) => a.startMs - b.startMs)
  epgSaveReminders()
  epgNotify('Reminder set: ' + program.title + ' at ' + epgFmtTime(program.start))
  return true
}
function epgRemoveReminderById(id) {
  epgNativeSync()
  const before = epgReminders.length
  epgReminders = epgReminders.filter((r) => r.id !== id)
  if (epgReminders.length !== before) {
    epgSaveReminders()
    epgNotify('Reminder removed')
    return true
  }
  return false
}
function epgToggleReminder(channel, program) {
  const id = epgReminderId(channel, program)
  if (epgHasReminder(channel, program)) { epgRemoveReminderById(id); return false }
  return epgAddReminder(channel, program)
}
function epgUpcomingReminders() {
  const now = Date.now()
  return epgReminders.filter((r) => r.endMs > now - 60000).sort((a, b) => a.startMs - b.startMs)
}

function epgCurrentPlayerChannel() {
  try {
    const app = window.__v && window.__v.App
    if (!app || app.name !== 'player') return null
    const cur = window.__luciferEpgCur
    if (cur && cur.id && Date.now() - (cur.at || 0) < 12000) {
      const ch = epgChannelById(cur.id)
      if (ch) return ch
    }
    const params = app.params || {}
    if (params.id) {
      const ch = epgChannelById(params.id)
      if (ch) return ch
    }
  } catch (e) { /* ignore */ }
  return null
}

function epgSameChannel(a, b) {
  if (!a || !b) return false
  if (String(a.id) === String(b.id)) return true
  const ta = epgIdOf(a), tb = epgIdOf(b)
  return !!(ta && tb && ta === tb)
}

function epgOpenChannel(channel, opts) {
  if (!channel) return false
  const v = window.__v
  if (!v || !v.App || typeof v.App.go !== 'function') return false
  const current = epgCurrentPlayerChannel()
  if (current && epgSameChannel(current, channel) && !(opts && opts.force)) {
    epgNotify('Already watching ' + (channel.name || 'this channel'))
    return true
  }
  try {
    const all = epgAllPlayable()
    let chosen = null
    for (let i = 0; i < all.length; i++) if (String(all[i].id) === String(channel.id)) { chosen = all[i]; break }
    if (!chosen) { chosen = channel; all.unshift(channel) }
    v.App.go('player', { id: chosen.id, chs: all, from: { name: 'home' } })
    return true
  } catch (e) { return false }
}

function epgOpenChannelByRef(id, name) {
  const ch = (id && epgChannelById(id)) || (name && epgFindChannelByName(name))
  if (!ch) { epgNotify('Reminder channel is not available right now'); return false }
  return epgOpenChannel(ch, { force: true })
}
function epgOpenChannelByRefPlaceholder() { return false }

/* ------------------------------------------------------------------ *
 *  Catch-up support
 * ------------------------------------------------------------------ */
function epgJioTokensPresent() {
  try { return !!(localStorage.getItem('auth') && localStorage.getItem('sso')) } catch (e) { return false }
}
function epgBuildCatchupUrl(channel, program) {
  const now = Date.now()
  if (!channel || !program) return ''
  if (program.catchupUrl) return String(program.catchupUrl)
  const tpl = String(channel.catchupSource || '').trim()
  if (tpl) {
    if (program.start > now) return ''
    const days = Number(channel.catchupDays) || 0
    if (days > 0 && now - program.start > days * 86400000) return ''
    const start = Math.floor(program.start / 1000)
    const end = Math.floor(program.end / 1000)
    const dur = Math.max(0, end - start)
    const stamp = Math.floor(now / 1000)
    let built = tpl
      .replace(/\$\{start\}/g, String(start))
      .replace(/\$\{end\}/g, String(end))
      .replace(/\$\{duration\}/g, String(dur))
      .replace(/\$\{timestamp\}/g, String(stamp))
      .replace(/\$\{lutc\}/g, String(stamp))
    const mode = String(channel.catchup || '').toLowerCase()
    if (mode === 'append' || /^[?&]/.test(built)) {
      const base = String(channel.url || '').trim()
      if (base) built = base + (base.indexOf('?') >= 0 && built.charAt(0) === '?' ? '&' + built.slice(1) : built)
    } else if (!/^https?:\/\//i.test(built)) {
      try { built = new URL(built, String(channel.url || '')).toString() } catch (e) { built = '' }
    }
    if (/^https?:\/\//i.test(built)) return built
  }
  return ''
}
function epgCatchupPossible(channel, program) {
  if (!channel || !program) return false
  if (program.catchupUrl) return true
  if (epgBuildCatchupUrl(channel, program)) return true
  if (program.catchup && epgJioTokensPresent()) return true
  return false
}
function epgResolveCatchup(channel, program) {
  const direct = epgBuildCatchupUrl(channel, program)
  if (direct) return Promise.resolve(direct)
  if (!program || !program.catchup) return Promise.resolve('')
  if (!epgJioTokensPresent()) return Promise.resolve('')
  // Jio catch-up geturl (needs valid signed-in tokens; public EPG alone cannot replay).
  try {
    const auth = localStorage.getItem('auth') || '', sso = localStorage.getItem('sso') || ''
    const sub = localStorage.getItem('subscriberId') || '', uid = localStorage.getItem('uniqueId') || ''
    const deviceId = localStorage.getItem('deviceId') || ''
    const chId = epgIdOf(channel)
    const srno = String(program.srno || '')
    const form = new URLSearchParams({
      stream_type: 'Catchup', channel_id: chId, srno: srno,
      programId: String(program.showId || srno), showtime: String(program.showtime || '000000').replace(/:/g, ''),
      begin: String(program.start), end: String(program.end),
    }).toString()
    return fetch('https://jiotvapi.media.jio.com/playback/apis/v1.1/geturl?langId=6', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded', appkey: 'NzNiMDhlYzQyNjJm', devicetype: 'phone', os: 'android',
        osVersion: '11', versionCode: '424', uniqueId: uid, ssotoken: sso, accesstoken: auth, subscriberId: sub,
        userId: sub, deviceId: deviceId, 'x-platform': 'android', usergroup: 'tvYR7NSNn7rymo3F', lbcookie: '1',
        channel_id: chId, srno: srno,
      },
      body: form,
    }).then((r) => r.ok ? r.json() : null).then((j) => {
      if (!j) return ''
      const u = j.result || (j.mpd && j.mpd.result) || ''
      return /^https?:\/\//i.test(String(u)) ? String(u) : ''
    }).catch(() => '')
  } catch (e) { return Promise.resolve('') }
}
function epgPlayCatchup(channel, program) {
  if (!channel || !program) return
  epgNotify('Checking catch-up for ' + program.title + '\u2026')
  epgResolveCatchup(channel, program).then((url) => {
    if (!url) {
      if (program.catchup && !epgJioTokensPresent()) epgNotify('Catch-up is available on this channel, but it needs Jio sign-in for this programme.')
      else epgNotify('Catch-up is not available for this programme.')
      return
    }
    try {
      const cid = '__catchup_' + Date.now()
      const obj = {
        id: cid,
        name: (channel.name || 'Catch-up') + ' \u00b7 ' + (program.title || 'Replay'),
        logo: channel.logo || '',
        lang: channel.lang || 0,
        hd: !!channel.hd,
        cat: channel.cat || 0,
        url: url,
        ua: channel.ua || '',
        ref: channel.ref || '',
        headers: channel.headers || {},
        clearKeys: channel.clearKeys || {},
        catchup: true,
      }
      const guideParams = window.__v && window.__v.App && window.__v.App.params ? window.__v.App.params : undefined
      epgCloseModal()
      window.__v.App.go('player', { id: cid, chs: [obj], from: { name: 'guide', params: guideParams } })
      epgNotify('Playing catch-up: ' + program.title)
    } catch (e) { epgNotify('Could not start catch-up playback') }
  })
}

/* ------------------------------------------------------------------ *
 *  Styles + modal helpers
 * ------------------------------------------------------------------ */
function epgEnsureStyle() {
  if (epgStyleAdded || document.getElementById('vs-epg-style')) return
  epgStyleAdded = true
  const st = document.createElement('style')
  st.id = 'vs-epg-style'
  st.textContent = [
    '.vs-epg-tools{display:flex;align-items:center;margin-right:8px}',
    '.vs-epg-tools .gb{font-size:18px!important;padding:0 16px!important;min-width:0!important;margin-left:8px;white-space:nowrap}',
    '.vs-epg-tools .gb.vs-epg-auto-chip{display:inline-flex!important;align-items:center;gap:9px;padding:0 9px 0 15px!important}',
    '.vs-epg-autorow{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:12px 16px;border-radius:16px;background:var(--surface2);border:1px solid var(--hair);margin:0 0 12px;cursor:pointer}',
    '.vs-epg-autorow .t{font-size:20px;font-weight:600;color:var(--text)}',
    '.vs-epg-autorow .s{font-size:15px;color:var(--muted);margin-top:3px}',
    '.vs-epg-autorow.focus,.vs-epg-autorow:hover{outline:3px solid var(--accent);outline-offset:-3px;background:var(--surface)}',
    '.vs-epg-actions{display:flex;flex-wrap:wrap;margin-top:10px}',
    '.vs-epg-actions .btn{width:auto!important;min-width:0!important;height:42px!important;line-height:42px!important;padding:0 16px!important;margin:0 8px 6px 0!important;font-size:16px!important;flex:none!important}',
    '.vs-epg-note{font-size:15px;color:var(--muted);margin-top:4px}',
    '.vs-epg-bar{display:flex;flex-wrap:wrap;align-items:center;margin:4px 0 2px;font-size:17px;line-height:1.3;color:var(--text2)}',
    '.vs-epg-bar b{font-weight:700;color:var(--text);margin-right:6px}',
    '.vs-epg-bar .vs-epg-piece{margin-right:22px;white-space:nowrap;max-width:900px;overflow:hidden;text-overflow:ellipsis}',
    '.vs-epg-bar .vs-epg-t{color:var(--muted);margin-left:6px}',
    '.vs-epg-modal-bg{z-index:40}',
    '.vs-epg-modal{width:1280px!important;max-width:calc(100vw - 120px);max-height:900px;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;padding:34px 42px 28px!important}',
    '.vs-epg-modal h3{font-size:32px!important;margin:0 0 6px!important}',
    '.vs-epg-modal .vs-epg-lead{font-size:18px;color:var(--muted);margin:0 0 14px!important;line-height:1.35}',
    '.vs-epg-qrow{display:flex;align-items:center;margin:4px 0 10px}',
    '.vs-epg-qbox{flex:1;min-height:52px;border-radius:14px;background:var(--surface2);border:1px solid var(--hair);padding:10px 16px;font-size:22px;color:var(--text);display:flex;align-items:center;white-space:nowrap;overflow:hidden;box-sizing:border-box}',
    '.vs-epg-qbox.focus{box-shadow:0 0 0 3px var(--accent)}',
    '.vs-epg-qbox .ph{color:var(--muted)}',
    '.vs-epg-qbox input{flex:1;background:transparent;border:0;outline:0;color:var(--text);font-size:22px;font-family:inherit}',
    '.vs-epg-qbox .caret{width:2px;height:26px;background:var(--accent);margin-left:2px;animation:vs-epg-blink 1s steps(1) infinite}',
    '@keyframes vs-epg-blink{50%{opacity:0}}',
    '.vs-epg-osk{margin:4px 0 8px}',
    '.vs-epg-osk .vs-tvkb-row{margin-top:6px}',
    '.vs-epg-osk .vs-tvkb-key{min-width:58px;height:46px;line-height:46px;font-size:19px;margin:0 4px}',
    '.vs-epg-osk .vs-tvkb-key.wide{padding:0 16px}',
    '.vs-epg-progress{font-size:18px;color:var(--accent2);min-height:24px;margin:4px 0}',
    '.vs-epg-results{flex:1;min-height:120px;max-height:420px;overflow-y:auto;margin:4px 0 12px;padding-right:4px}',
    '.vs-epg-result{padding:10px 14px;border-radius:12px;background:var(--surface2);margin-bottom:6px;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px}',
    '.vs-epg-result.focus,.vs-epg-result:hover{outline:3px solid var(--accent);outline-offset:-3px;background:var(--surface)}',
    '.vs-epg-result .r-main{min-width:0;flex:1}',
    '.vs-epg-result .r-title{font-size:20px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-epg-result .r-sub{font-size:15px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.vs-epg-result .r-time{font-size:16px;color:var(--text2);font-family:Consolas,monospace;white-space:nowrap}',
    '.vs-epg-empty{font-size:19px;color:var(--muted);padding:18px 4px}',
    '.vs-epg-list-row{padding:12px 14px;border-radius:12px;background:var(--surface2);margin-bottom:8px;cursor:pointer}',
    '.vs-epg-list-row.focus,.vs-epg-list-row:hover{outline:3px solid var(--accent);outline-offset:-3px;background:var(--surface)}',
    '.vs-epg-list-row .t{font-size:20px;font-weight:600;color:var(--text)}',
    '.vs-epg-list-row .s{font-size:15px;color:var(--muted);margin-top:3px}',
    '.vs-epg-desc{font-size:17px;line-height:1.4;color:var(--text2);max-height:130px;overflow-y:auto;margin:6px 0 14px}',
    '.vs-epg-actions-row{display:flex;flex-wrap:wrap;justify-content:flex-end;margin-top:6px}',
    '.vs-epg-actions-row .btn{margin-left:12px!important;margin-top:6px}',
    '.vs-reminder-bg .vs-reminder-card{width:760px!important;max-width:calc(100vw - 120px);padding:38px 42px 32px!important}',
    '.vs-reminder-card .vs-rem-kicker{font-size:16px;letter-spacing:.14em;color:var(--accent2);font-weight:700;margin-bottom:10px}',
    '.vs-reminder-card h3{font-size:34px!important;margin:0 0 8px!important}',
    '.vs-reminder-card .vs-rem-sub{font-size:20px;color:var(--text2);line-height:1.35}',
    '.vs-reminder-card .vs-rem-time{font-size:17px;color:var(--muted);margin-top:8px}',
    '.vs-reminder-card .bs{margin-top:24px}',
    '.screen.player .vs-reminder-card,.screen.player .vs-epg-modal{background:#141821!important;color:#f4f4f5!important;border:1px solid rgba(255,255,255,.16)!important}',
    '.screen.player .vs-reminder-card h3,.screen.player .vs-reminder-card .vs-rem-sub,.screen.player .vs-epg-modal h3,.screen.player .vs-epg-modal .vs-epg-desc{color:#f4f4f5!important}',
    '.screen.player .vs-reminder-card .vs-rem-sub{color:#e4e9f2!important}',
    '.screen.player .vs-reminder-card .vs-rem-time,.screen.player .vs-epg-modal .vs-epg-lead{color:#aab3c4!important}',
    '.screen.player .vs-reminder-card .vs-rem-kicker{color:#8ad9ff!important}',
    '.screen.player .vs-reminder-card .btn,.screen.player .vs-epg-modal .btn{color:#f4f4f5!important;background:#252a36!important}',
    '.screen.player .vs-reminder-card .btn:first-child,.screen.player .vs-epg-modal .btn:last-child{background:#7c5cff!important;color:#ffffff!important}',
  ].join('\n')
  document.head.appendChild(st)
}

function epgScope(el) {
  try { const api = window.__vistaarSourceApi; if (api && typeof api.scope === 'function') api.scope(el || document) } catch (e) { /* ignore */ }
}
function epgFocus(el) { try { if (el && window.__v && typeof window.__v.focus === 'function') window.__v.focus(el) } catch (e) { /* ignore */ } }
function epgCurrentScreen() { return document.querySelector('.screen') || document.getElementById('app') || document.body }

function epgCloseModal() {
  const ui = epgModalUi
  if (!ui) return
  epgModalUi = null
  if (epgSearchState && epgSearchState.cancel) { try { epgSearchState.cancel() } catch (e) { /* ignore */ } }
  epgSearchState = null
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch (e) { /* ignore */ }
  try { epgScope(epgCurrentScreen()) } catch (e) { /* ignore */ }
  if (ui.onClose) { try { ui.onClose() } catch (e) { /* ignore */ } }
  if (epgModalReturnFocus && document.contains(epgModalReturnFocus)) epgFocus(epgModalReturnFocus)
  epgModalReturnFocus = null
}

function epgOpenModal(className, innerEl, focusEl, onClose) {
  epgCloseModal()
  epgEnsureStyle()
  const host = epgCurrentScreen()
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-epg-modal-bg' + (className ? ' ' + className : '')
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-epg-modal'
  if (innerEl) dlg.appendChild(innerEl)
  bg.appendChild(dlg)
  host.appendChild(bg)
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch (e) { prevFocus = null }
  epgModalReturnFocus = prevFocus
  epgModalUi = { bg: bg, dlg: dlg, onClose: onClose }
  epgScope(bg)
  if (focusEl) epgFocus(focusEl)
  bg.addEventListener('click', (ev) => { if (ev.target === bg && !onClose) epgCloseModal() })
  return dlg
}

function epgButton(label, cls, onClick) {
  const b = document.createElement('div')
  b.className = 'btn' + (cls ? ' ' + cls : '')
  b.setAttribute('data-f', '')
  b.setAttribute('role', 'button')
  b.setAttribute('tabindex', '-1')
  b.textContent = label
  b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); onClick(ev) })
  return b
}

/* ------------------------------------------------------------------ *
 *  Programme dialog (from search or reminders)
 * ------------------------------------------------------------------ */
function epgOpenProgramDialog(channel, program) {
  if (!channel || !program) return
  epgEnsureStyle()
  const wrap = document.createElement('div')
  const h = document.createElement('h3'); h.textContent = program.title || 'Programme'
  const lead = document.createElement('div'); lead.className = 'vs-epg-lead'
  lead.textContent = (channel.name || 'Channel') + ' \u00b7 ' + epgFmtTime(program.start) + ' \u2013 ' + epgFmtTime(program.end) + (program.start <= Date.now() && program.end > Date.now() ? ' \u00b7 LIVE NOW' : '')
  const desc = document.createElement('div'); desc.className = 'vs-epg-desc'; desc.textContent = program.desc || 'No description available.'
  const actions = document.createElement('div'); actions.className = 'bs vs-epg-actions-row'
  wrap.appendChild(h); wrap.appendChild(lead); wrap.appendChild(desc); wrap.appendChild(actions)

  let remindBtn = epgButton('', 'ghost', () => {
    epgToggleReminder(channel, program)
    remindBtn.textContent = epgHasReminder(channel, program) ? 'Remove reminder' : 'Remind me'
    if (epgGuidePanelRefresh) { try { epgGuidePanelRefresh() } catch (e) { /* ignore */ } }
  })
  remindBtn.textContent = epgHasReminder(channel, program) ? 'Remove reminder' : 'Remind me'
  if (program.start < Date.now() - 95000 && !epgHasReminder(channel, program)) remindBtn.style.display = 'none'
  actions.appendChild(remindBtn)
  if (epgCatchupPossible(channel, program)) {
    actions.appendChild(epgButton('Catch-up', '', () => { epgCloseModal(); epgPlayCatchup(channel, program) }))
  } else if (program.catchup) {
    const note = document.createElement('div'); note.className = 'vs-epg-note'
    note.style.width = '100%'; note.style.textAlign = 'right'; note.style.marginBottom = '6px'
    note.textContent = 'Catch-up is offered by this channel (needs Jio sign-in)'
    actions.appendChild(note)
  }
  if (program.start <= Date.now() && program.end > Date.now()) {
    actions.appendChild(epgButton('Watch live', '', () => { epgCloseModal(); epgOpenChannel(channel) }))
  }
  actions.appendChild(epgButton('Close', 'ghost', () => epgCloseModal()))
  const focusFirst = remindBtn.style.display !== 'none' ? remindBtn : (actions.querySelector('.btn') || actions.lastChild)
  epgOpenModal('', wrap, focusFirst)
}

/* ------------------------------------------------------------------ *
 *  Programme search modal
 * ------------------------------------------------------------------ */
function epgSearchChannels() {
  const list = epgChannels()
  const seen = {}
  const out = []
  for (let i = 0; i < list.length; i++) {
    const ch = list[i]
    const eid = epgIdOf(ch)
    if (!ch || !eid || (!/^\d{1,4}$/.test(eid) && !/^fx:/.test(eid)) || seen[eid]) continue
    seen[eid] = 1
    out.push({ eid: eid, ch: ch })
  }
  return out
}

function epgOpenSearchModal() {
  epgEnsureStyle()
  const wrap = document.createElement('div')
  wrap.style.display = 'flex'
  wrap.style.flexDirection = 'column'
  wrap.style.flex = '1'
  wrap.style.minHeight = '0'
  const h = document.createElement('h3'); h.textContent = 'Search TV Guide'
  const lead = document.createElement('div'); lead.className = 'vs-epg-lead'
  lead.textContent = 'Search programme titles and descriptions across EPG channels for ' + (epgGuideDayLabel()) + '.'
  const qrow = document.createElement('div'); qrow.className = 'vs-epg-qrow'
  const qbox = document.createElement('div'); qbox.className = 'vs-epg-qbox'
  qbox.setAttribute('data-f', '')
  qbox.setAttribute('tabindex', '-1')
  const qtext = document.createElement('span')
  const caret = document.createElement('span'); caret.className = 'caret'
  const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = 'Type a programme name\u2026'
  let nativeInput = null
  if (!isTV) {
    nativeInput = document.createElement('input')
    nativeInput.type = 'text'
    nativeInput.maxLength = 60
    nativeInput.placeholder = 'Programme or show name'
    qbox.appendChild(nativeInput)
  } else {
    qbox.appendChild(qtext); qbox.appendChild(caret); qbox.appendChild(ph)
  }
  qrow.appendChild(qbox)
  wrap.appendChild(h); wrap.appendChild(lead); wrap.appendChild(qrow)

  let query = ''
  const osk = document.createElement('div'); osk.className = 'vs-epg-osk'
  if (isTV) {
    const rows = [
      '1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM',
    ]
    const keyEls = []
    rows.forEach((rowStr) => {
      const row = document.createElement('div'); row.className = 'vs-tvkb-row'
      for (let i = 0; i < rowStr.length; i++) {
        const ch = rowStr.charAt(i)
        const k = document.createElement('div')
        k.className = 'vs-tvkb-key'
        k.setAttribute('data-f', '')
        k.setAttribute('role', 'button')
        k.textContent = ch
        k.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgSearchAppend(ch) })
        row.appendChild(k); keyEls.push(k)
      }
      osk.appendChild(row)
    })
    const row2 = document.createElement('div'); row2.className = 'vs-tvkb-row'
    const mk = (label, wide, fn) => {
      const k = document.createElement('div'); k.className = 'vs-tvkb-key' + (wide ? ' wide' : '')
      k.setAttribute('data-f', ''); k.setAttribute('role', 'button'); k.textContent = label
      k.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn() })
      row2.appendChild(k); return k
    }
    mk('Space', true, () => epgSearchAppend(' '))
    mk('Backspace', true, () => epgSearchBackspace())
    mk('Clear', true, () => { query = ''; epgSearchRenderQuery() })
    osk.appendChild(row2)
    wrap.appendChild(osk)
  }
  const progress = document.createElement('div'); progress.className = 'vs-epg-progress'
  const results = document.createElement('div'); results.className = 'vs-epg-results'
  const empty = document.createElement('div'); empty.className = 'vs-epg-empty'
  empty.textContent = isTV ? 'Type a programme name with the on-screen keyboard and choose Search.' : 'Type a programme name and press Enter or choose Search.'
  results.appendChild(empty)
  wrap.appendChild(progress); wrap.appendChild(results)
  const actions = document.createElement('div'); actions.className = 'bs vs-epg-actions-row'
  const searchBtn = epgButton('Search', '', () => epgRunSearchFromModal())
  const clearBtn = epgButton('Clear', 'ghost', () => { query = ''; epgSearchRenderQuery(); if (nativeInput) nativeInput.value = '' })
  const closeBtn = epgButton('Close', 'ghost', () => epgCloseModal())
  actions.appendChild(clearBtn); actions.appendChild(closeBtn); actions.appendChild(searchBtn)
  wrap.appendChild(actions)

  function epgSearchRenderQuery() {
    if (nativeInput) { if (nativeInput.value !== query) nativeInput.value = query; return }
    qtext.textContent = query
    ph.style.display = query ? 'none' : ''
    caret.style.display = ''
  }
  function epgSearchAppend(ch) {
    if (query.length >= 60) return
    query += ch
    epgSearchRenderQuery()
  }
  function epgSearchBackspace() {
    query = query.slice(0, -1)
    epgSearchRenderQuery()
  }
  if (nativeInput) {
    nativeInput.addEventListener('input', () => { query = nativeInput.value.slice(0, 60) })
    nativeInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); epgRunSearchFromModal() }
      ev.stopPropagation()
    })
  }
  let progressRaf = 0
  let lastResultDraw = 0
  let foundTotal = 0
  function renderResults(list, done, scanned, total) {
    results.innerHTML = ''
    if (!list.length) {
      const e = document.createElement('div'); e.className = 'vs-epg-empty'
      e.textContent = done ? 'No matching programmes found.' : 'Searching\u2026'
      results.appendChild(e)
      return
    }
    const sorted = list.slice().sort((a, b) => a.program.start - b.program.start || String(a.channel.name).localeCompare(String(b.channel.name)))
    const shown = sorted.slice(0, 160)
    shown.forEach((hit) => {
      const row = document.createElement('div'); row.className = 'vs-epg-result'
      row.setAttribute('data-f', ''); row.setAttribute('tabindex', '-1')
      const main = document.createElement('div'); main.className = 'r-main'
      const t = document.createElement('div'); t.className = 'r-title'; t.textContent = hit.program.title || 'Programme'
      const s = document.createElement('div'); s.className = 'r-sub'; s.textContent = (hit.channel.name || 'Channel') + (hit.program.desc ? ' \u00b7 ' + String(hit.program.desc).slice(0, 110) : '')
      main.appendChild(t); main.appendChild(s)
      const tm = document.createElement('div'); tm.className = 'r-time'; tm.textContent = epgFmtTime(hit.program.start) + ' \u2013 ' + epgFmtTime(hit.program.end)
      row.appendChild(main); row.appendChild(tm)
      row.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgOpenProgramDialog(hit.channel, hit.program) })
      results.appendChild(row)
    })
    if (foundTotal > shown.length) {
      const more = document.createElement('div'); more.className = 'vs-epg-empty'
      more.textContent = 'Showing first ' + shown.length + ' of ' + foundTotal + ' matches. Refine the search for more specific results.'
      results.appendChild(more)
    }
  }
  let currentResults = []
  function updateProgress(scanned, total, hits, done) {
    const now = Date.now()
    foundTotal = hits
    if (done) {
      progress.textContent = 'Search finished \u00b7 ' + scanned + ' channels checked \u00b7 ' + hits + ' match' + (hits === 1 ? '' : 'es')
      renderResults(currentResults, true, scanned, total)
      return
    }
    progress.textContent = 'Searching ' + scanned + ' / ' + total + ' channels \u00b7 ' + hits + ' match' + (hits === 1 ? '' : 'es') + '\u2026'
    if (now - lastResultDraw > 700) {
      lastResultDraw = now
      renderResults(currentResults, false, scanned, total)
    }
  }
  function epgRunSearchFromModal() {
    if (nativeInput) query = nativeInput.value.trim()
    const q = query.trim()
    if (!q) { epgNotify('Type a programme name first'); return }
    if (epgSearchState && epgSearchState.cancel) epgSearchState.cancel()
    const day = typeof window.__luciferGuideDay === 'number' ? window.__luciferGuideDay : 0
    const channels = epgSearchChannels()
    if (!channels.length) { progress.textContent = 'No EPG channels available.'; return }
    currentResults = []
    foundTotal = 0
    const ql = q.toLowerCase()
    let idx = 0, active = 0, cancelled = false, done = false
    const hits = []
    progress.textContent = 'Searching 0 / ' + channels.length + ' channels\u2026'
    results.innerHTML = '<div class="vs-epg-empty">Searching\u2026</div>'
    const engine = epgEngine()
    function pump() {
      if (cancelled) return
      if (idx >= channels.length && active === 0) {
        if (done) return
        done = true
        currentResults = hits.slice()
        updateProgress(channels.length, channels.length, hits.length, true)
        epgSearchState = null
        return
      }
      while (active < 6 && idx < channels.length) {
        const item = channels[idx++]
        active++
        ;((it) => {
          let p
          try { p = engine && typeof engine.load === 'function' ? Promise.resolve(engine.load(it.eid, day)) : Promise.resolve([]) } catch (e) { p = Promise.resolve([]) }
          Promise.resolve(p).then((list) => {
            if (cancelled || !Array.isArray(list)) return
            for (let i = 0; i < list.length; i++) {
              const pr = list[i]
              if (!pr) continue
              const hay = (String(pr.title || '') + ' ' + String(pr.desc || '')).toLowerCase()
              if (hay.indexOf(ql) >= 0) hits.push({ channel: it.ch, program: pr })
            }
          }).catch(() => {}).then(() => {
            active--
            if (cancelled) return
            currentResults = hits.slice()
            updateProgress(idx, channels.length, hits.length, false)
            pump()
          })
        })(item)
      }
    }
    epgSearchState = { cancel: () => { cancelled = true; progress.textContent = 'Search cancelled.' } }
    pump()
  }
  const focusEl = isTV ? osk.querySelector('.vs-tvkb-key') : nativeInput
  epgOpenModal('vs-epg-search', wrap, focusEl)
  if (nativeInput) { try { nativeInput.focus() } catch (e) { /* ignore */ } }
  // physical keyboard support while the search modal is open (TV/desktop)
  const keyHandler = (ev) => {
    if (!epgModalUi || !epgModalUi.dlg.querySelector('.vs-epg-search-inner')) return
    const k = ev.keyCode
    if (ev.target === nativeInput) return
    if (k === 8) { ev.preventDefault(); ev.stopPropagation(); query = query.slice(0, -1); epgSearchRenderQuery(); return }
    if (k === 13) { return } // let focus engine activate focused button/key
    if (k >= 48 && k <= 57) { ev.preventDefault(); ev.stopImmediatePropagation(); epgSearchAppend(String.fromCharCode(k)); return }
    if (k >= 65 && k <= 90) { ev.preventDefault(); ev.stopImmediatePropagation(); epgSearchAppend(String.fromCharCode(k).toLowerCase()); return }
    if (k === 32) { ev.preventDefault(); ev.stopImmediatePropagation(); epgSearchAppend(' '); return }
  }
  const timer = setInterval(() => {
    if (!epgModalUi || !document.body.contains(wrap) || !document.body.contains(results)) {
      clearInterval(timer)
      window.removeEventListener('keydown', keyHandler, true)
    }
  }, 800)
  wrap.__vsCleanup = () => { clearInterval(timer); window.removeEventListener('keydown', keyHandler, true) }
  // attach cleanup through modal close
  const oldClose = epgModalUi.onClose
  epgModalUi.onClose = () => { try { wrap.__vsCleanup() } catch (e) {} ; if (oldClose) oldClose() }
  window.addEventListener('keydown', keyHandler, true)
  // mark inner so key handler can detect this modal
  wrap.className = 'vs-epg-search-inner'
  // also make sure focus remains inside modal
  epgSearchRenderQuery()
}

function epgGuideDayLabel() {
  const d = new Date()
  const day = typeof window.__luciferGuideDay === 'number' ? window.__luciferGuideDay : 0
  if (day === 0) return 'today'
  if (day === 1) return 'tomorrow'
  d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + day)
  return epgFmtDay(d.getTime())
}

/* ------------------------------------------------------------------ *
 *  Reminders list modal
 * ------------------------------------------------------------------ */
function epgOpenRemindersModal() {
  epgEnsureStyle()
  const wrap = document.createElement('div')
  wrap.style.display = 'flex'; wrap.style.flexDirection = 'column'; wrap.style.flex = '1'; wrap.style.minHeight = '0'
  const h = document.createElement('h3'); h.textContent = 'TV Reminders'
  const lead = document.createElement('div'); lead.className = 'vs-epg-lead'
  lead.textContent = 'Reminders show a popup when a programme starts. Auto-switch can move the TV to that channel automatically.'
  const list = document.createElement('div'); list.className = 'vs-epg-results'
  wrap.appendChild(h); wrap.appendChild(lead); wrap.appendChild(list)
  function render() {
    epgNativeSync()
    const upcoming = epgUpcomingReminders()
    list.innerHTML = ''
    if (!upcoming.length) {
      const e = document.createElement('div'); e.className = 'vs-epg-empty'
      e.textContent = 'No reminders set. Open the guide, choose a programme and press Remind me.'
      list.appendChild(e)
      return
    }
    upcoming.forEach((r) => {
      const row = document.createElement('div'); row.className = 'vs-epg-list-row'
      row.setAttribute('data-f', ''); row.setAttribute('tabindex', '-1')
      const t = document.createElement('div'); t.className = 't'; t.textContent = r.programTitle + ' \u00b7 ' + r.channelName
      const s = document.createElement('div'); s.className = 's'
      s.textContent = epgFmtDay(r.startMs) + ' \u00b7 ' + epgFmtTime(r.startMs) + ' \u2013 ' + epgFmtTime(r.endMs) + '   (Press OK to remove)'
      row.appendChild(t); row.appendChild(s)
      row.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgRemoveReminderById(r.id); render(); epgGuidePanelRefresh() })
      list.appendChild(row)
    })
  }
  render()
  const autoRow = document.createElement('div'); autoRow.className = 'vs-epg-autorow'
  autoRow.setAttribute('data-f', ''); autoRow.setAttribute('tabindex', '-1'); autoRow.setAttribute('role', 'button')
  const autoTxt = document.createElement('div')
  const autoT = document.createElement('div'); autoT.className = 't'; autoT.textContent = 'Auto-switch reminders'
  const autoS = document.createElement('div'); autoS.className = 's'; autoS.textContent = 'When a reminder fires, switch to that channel automatically'
  autoTxt.appendChild(autoT); autoTxt.appendChild(autoS)
  const autoSw = epgIosSwitch(epgAutoSwitch, 'Auto-switch reminders', (on) => { epgSetAutoSwitch(on); epgNotify('Reminder auto-switch ' + (on ? 'on' : 'off')) })
  autoRow.appendChild(autoTxt); autoRow.appendChild(autoSw)
  autoRow.addEventListener('click', (ev) => { if (ev.target === autoSw || (autoSw.contains && autoSw.contains(ev.target))) return; ev.preventDefault(); ev.stopPropagation(); autoSw.click() })
  wrap.appendChild(autoRow)
  const actions = document.createElement('div'); actions.className = 'bs vs-epg-actions-row'
  const closeBtn = epgButton('Close', '', () => epgCloseModal())
  actions.appendChild(closeBtn)
  wrap.appendChild(actions)
  const focusEl = list.querySelector('.vs-epg-list-row') || closeBtn
  epgOpenModal('', wrap, focusEl)
}

/* ------------------------------------------------------------------ *
 *  Reminder firing + auto-switch popup
 * ------------------------------------------------------------------ */
function epgCloseReminderPopup(stay) {
  const ui = epgReminderPop
  if (!ui) return
  epgReminderPop = null
  if (ui.timer) clearInterval(ui.timer)
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch (e) { /* ignore */ }
  try { epgScope(epgCurrentScreen()) } catch (e) { /* ignore */ }
  if (ui.prevFocus && document.contains(ui.prevFocus)) epgFocus(ui.prevFocus)
  if (stay) epgNotify('Reminder dismissed')
}

function epgFireReminder(rem, targetChannel) {
  if (epgReminderPop) epgCloseReminderPopup(false)
  epgEnsureStyle()
  const host = epgCurrentScreen()
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-reminder-bg'
  const card = document.createElement('div')
  card.className = 'dlg vs-reminder-card'
  const kicker = document.createElement('div'); kicker.className = 'vs-rem-kicker'; kicker.textContent = 'LUCIFER ASTRAX REMINDER \u00b7 STARTING NOW'
  const h = document.createElement('h3'); h.textContent = rem.programTitle || 'Programme'
  const sub = document.createElement('div'); sub.className = 'vs-rem-sub'
  sub.textContent = 'On ' + (rem.channelName || 'your channel') + (rem.desc ? ' \u00b7 ' + String(rem.desc).slice(0, 180) : '')
  const tm = document.createElement('div'); tm.className = 'vs-rem-time'
  tm.textContent = epgFmtTime(rem.startMs) + ' \u2013 ' + epgFmtTime(rem.endMs) + (targetChannel ? '' : ' \u00b7 channel is not in the current guide')
  const actions = document.createElement('div'); actions.className = 'bs'
  let closed = false
  const current = epgCurrentPlayerChannel()
  const same = targetChannel && current && epgSameChannel(current, targetChannel)
  const doSwitch = () => {
    if (closed) return
    closed = true; epgCloseReminderPopup(false)
    if (targetChannel) epgOpenChannel(targetChannel)
  }
  let count = 0
  const watchBtn = epgButton(same ? 'Watching now' : 'Watch now', '', doSwitch)
  const stayBtn = epgButton('Stay', 'ghost', () => { closed = true; epgCloseReminderPopup(true) })
  actions.appendChild(watchBtn); actions.appendChild(stayBtn)
  card.appendChild(kicker); card.appendChild(h); card.appendChild(sub); card.appendChild(tm); card.appendChild(actions)
  bg.appendChild(card); host.appendChild(bg)
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch (e) { prevFocus = null }
  epgReminderPop = { bg: bg, timer: 0, prevFocus: prevFocus }
  epgScope(bg)
  epgFocus(watchBtn)
  let auto = epgAutoSwitch && targetChannel && !same
  if (auto) {
    count = 8
    watchBtn.textContent = 'Watch now (' + count + ')'
    const timer = setInterval(() => {
      if (closed || !epgReminderPop) { clearInterval(timer); return }
      count--
      if (count <= 0) { clearInterval(timer); doSwitch(); return }
      watchBtn.textContent = 'Watch now (' + count + ')'
    }, 1000)
    epgReminderPop.timer = timer
  }
  bg.addEventListener('click', (ev) => { if (ev.target === bg) { closed = true; epgCloseReminderPopup(true) } })
}

function epgCheckReminders() {
  epgNativeSync()
  const now = Date.now()
  let changed = false
  // Drop reminders that are very old (already finished > 3h ago) and fired ids > 2 days old.
  for (let i = epgReminders.length - 1; i >= 0; i--) {
    if (epgReminders[i].endMs && now - epgReminders[i].endMs > 3 * 3600000) { epgReminders.splice(i, 1); changed = true }
  }
  for (let i = epgFired.length - 1; i >= 0; i--) {
    const id = epgFired[i]
    const m = /\|(\d{10,})/.exec(String(id))
    if (m && now - Number(m[1]) > 2 * 86400000) { epgFired.splice(i, 1); changed = true }
  }
  let due = null
  for (let i = 0; i < epgReminders.length; i++) {
    const r = epgReminders[i]
    if (now >= r.startMs && now < r.startMs + 95000 && epgFired.indexOf(r.id) < 0) { due = r; break }
  }
  if (due) {
    epgFired.push(due.id)
    epgReminders = epgReminders.filter((r) => r.id !== due.id)
    changed = true
    const ch = epgChannelById(due.channelId) || epgFindChannelByName(due.channelName)
    try { epgFireReminder(due, ch) } catch (e) { epgNotify('Reminder: ' + due.programTitle + ' on ' + due.channelName) }
  }
  if (changed) epgSaveReminders()
}

/* ------------------------------------------------------------------ *
 *  Guide screen tools + preview Remind / Catch-up buttons
 * ------------------------------------------------------------------ */
function epgGuideRoot() {
  const screen = document.querySelector('.screen')
  if (!screen) return null
  return screen.querySelector('.gbar') && screen.querySelector('.ggrid') ? screen : null
}

function epgGuidePanelRefresh() {
  try {
    const root = epgGuideRoot()
    if (!root) return
    const sel = window.__luciferEpgSel
    const panel = root.querySelector('.gpanel')
    const gtx = panel && panel.querySelector('.gtx')
    if (!panel || !gtx) return
    let box = gtx.querySelector('.vs-epg-actions')
    if (!sel || !sel.channel || !sel.program || !sel.program.start) {
      if (box) box.style.display = 'none'
      return
    }
    const key = epgReminderId(sel.channel, sel.program)
    if (!box) {
      box = document.createElement('div')
      box.className = 'vs-epg-actions'
      gtx.appendChild(box)
    }
    box.style.display = ''
    box.innerHTML = ''
    const program = sel.program, ch = sel.channel
    const now = Date.now()
    if (program.start > now || epgHasReminder(ch, program)) {
      const b = epgButton(epgHasReminder(ch, program) ? 'âœ“ Reminder set' : 'Remind me', 'small', () => {
        const on = epgToggleReminder(ch, program)
        b.textContent = on ? 'âœ“ Reminder set' : 'Remind me'; b.className = 'btn small' + (on ? '' : '')
        epgGuidePanelRefresh()
      })
      box.appendChild(b)
    }
    const catchPossible = epgCatchupPossible(ch, program)
    if (catchPossible) {
      box.appendChild(epgButton('Catch-up', 'small', () => epgPlayCatchup(ch, program)))
    } else if (program.catchup) {
      const note = document.createElement('div'); note.className = 'vs-epg-note'
      note.textContent = 'Catch-up needs Jio sign-in'
      box.appendChild(note)
    }
    if (program.catchup && !catchPossible) {
      const note = document.createElement('div'); note.className = 'vs-epg-note'
      note.textContent = 'Catch-up needs Jio sign-in'
      box.appendChild(note)
    }
    epgPanelKey = key + '|' + (epgHasReminder(ch, program) ? '1' : '0') + '|' + (catchPossible ? '1' : '0')
  } catch (e) { /* ignore */ }
}

function ensureEpgGuideUi() {
  const root = epgGuideRoot()
  if (!root) { epgPanelKey = ''; return }
  epgEnsureStyle()
  const gbtns = root.querySelector('.gbar .gbtns')
  if (gbtns && !gbtns.querySelector('[data-vs-epg-tools]')) {
    const tools = document.createElement('div')
    tools.className = 'vs-epg-tools'
    tools.setAttribute('data-vs-epg-tools', '1')
    const searchBtn = document.createElement('div')
    searchBtn.className = 'gb'; searchBtn.setAttribute('data-f', ''); searchBtn.setAttribute('role', 'button'); searchBtn.setAttribute('tabindex', '-1')
    searchBtn.textContent = 'Search'
    searchBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgOpenSearchModal() })
    const remBtn = document.createElement('div')
    remBtn.className = 'gb'; remBtn.setAttribute('data-f', ''); remBtn.setAttribute('role', 'button'); remBtn.setAttribute('tabindex', '-1')
    remBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); epgOpenRemindersModal() })
    const autoBtn = document.createElement('div')
    autoBtn.className = 'gb vs-epg-auto-chip'; autoBtn.setAttribute('data-f', ''); autoBtn.setAttribute('role', 'button'); autoBtn.setAttribute('tabindex', '-1')
    const autoLbl = document.createElement('span'); autoLbl.textContent = 'Auto-switch'
    const autoSw = epgIosSwitch(epgAutoSwitch, 'Auto-switch reminders', (on) => { epgSetAutoSwitch(on); epgNotify('Reminder auto-switch ' + (on ? 'on' : 'off')) }, true)
    autoBtn.appendChild(autoLbl); autoBtn.appendChild(autoSw)
    autoBtn.addEventListener('click', (ev) => {
      if (ev.target === autoSw || (autoSw.contains && autoSw.contains(ev.target))) return
      ev.preventDefault(); ev.stopPropagation(); autoSw.click()
    })
    tools.appendChild(searchBtn); tools.appendChild(remBtn); tools.appendChild(autoBtn)
    gbtns.insertBefore(tools, gbtns.firstChild)
    tools.__epgRefresh = () => {
      const n = epgUpcomingReminders().length
      remBtn.textContent = n ? 'Reminders (' + n + ')' : 'Reminders'
      if (window.__luciferIosSwitch && window.__luciferIosSwitch.set) window.__luciferIosSwitch.set(autoSw, epgAutoSwitch); else autoSw.classList.toggle('on', !!epgAutoSwitch)
    }
    tools.__epgRefresh()
  }
  const tools = gbtns ? gbtns.querySelector('[data-vs-epg-tools]') : null
  if (tools && tools.__epgRefresh && (epgTickCount % 4 === 0)) tools.__epgRefresh()
  // Preview action buttons: rebuilt when focus selection changes or once per tick while guide visible.
  const sel = window.__luciferEpgSel
  if (sel && sel.channel && sel.program) {
    const key = epgReminderId(sel.channel, sel.program) + '|' + (epgHasReminder(sel.channel, sel.program) ? '1' : '0') + '|' + (epgCatchupPossible(sel.channel, sel.program) ? '1' : '0')
    if (key !== epgPanelKey) epgGuidePanelRefresh()
  } else {
    epgGuidePanelRefresh()
  }
}

/* ------------------------------------------------------------------ *
 *  Player HUD NOW / NEXT strip
 * ------------------------------------------------------------------ */
function epgUpdatePlayerBar() {
  const screen = document.querySelector('.screen.player')
  if (!screen) { epgPlayerCache.chKey = ''; return }
  const info = screen.querySelector('.hud .info')
  if (!info) return
  epgEnsureStyle()
  let bar = info.querySelector('.vs-epg-bar')
  const ch = epgCurrentPlayerChannel()
  const __playerEid = ch ? epgIdOf(ch) : ''
  if (!ch || (!/^\d{1,4}$/.test(__playerEid) && !/^fx:/.test(__playerEid))) {
    if (bar) bar.style.display = 'none'
    return
  }
  if (!bar) {
    bar = document.createElement('div')
    bar.className = 'vs-epg-bar'
    const title = info.querySelector('.ptitle')
    if (title && title.parentNode === info) info.insertBefore(bar, title.nextSibling)
    else info.insertBefore(bar, info.firstChild)
  }
  bar.style.display = ''
  const chKey = String(ch.id) + '|' + epgIdOf(ch)
  const now = Date.now()
  if (epgPlayerCache.chKey !== chKey || now - epgPlayerCache.at > 25000) {
    if (!epgPlayerCache.pending || epgPlayerCache.chKey !== chKey) {
      epgPlayerCache.chKey = chKey
      epgPlayerCache.at = now
      epgPlayerCache.pending = true
      epgGet(ch, 0).then((res) => {
        epgPlayerCache.cur = res.cur
        epgPlayerCache.nxt = res.nxt
        epgPlayerCache.at = Date.now()
        epgPlayerCache.pending = false
        if (epgPlayerCache.chKey === chKey) epgRenderPlayerBar(bar)
      }).catch(() => { epgPlayerCache.pending = false })
    }
  } else {
    epgRenderPlayerBar(bar)
  }
}
function epgRenderPlayerBar(bar) {
  if (!bar) return
  const cur = epgPlayerCache.cur
  const nxt = epgPlayerCache.nxt
  if (!cur && !nxt) { bar.style.display = 'none'; return }
  bar.style.display = ''
  const now = Date.now()
  let nowP = cur, nextP = nxt
  if (cur && now >= cur.end) { nowP = nxt; nextP = null }
  let html = ''
  if (nowP) {
    html += '<span class="vs-epg-piece"><b>NOW</b>' + epgEscape(nowP.title || '') + '<span class="vs-epg-t">' + epgFmtTime(nowP.start) + ' \u2013 ' + epgFmtTime(nowP.end) + '</span></span>'
    if (!nextP) {
      const list = epgPlayerCache.list || null
      if (list) {
        for (let i = 0; i < list.length; i++) if (list[i].start >= nowP.end) { nextP = nextP && nextP.start < list[i].start ? nextP : list[i]; break }
      }
    }
  }
  if (nextP) html += '<span class="vs-epg-piece"><b>NEXT</b>' + epgEscape(nextP.title || '') + '<span class="vs-epg-t">' + epgFmtTime(nextP.start) + '</span></span>'
  if (bar.__html !== html) { bar.innerHTML = html; bar.__html = html }
}
function epgEscape(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

/* ------------------------------------------------------------------ *
 *  Settings row
 * ------------------------------------------------------------------ */
function ensureEpgRow() {
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vs-remote-row]') || rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-epg-row]')
  const count = epgUpcomingReminders().length
  const valueText = count ? count + ' reminder' + (count === 1 ? '' : 's') : 'Open'
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-epg-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus')
    row.removeAttribute('data-vs-remote-row')
    row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'TV Guide & Reminders'
    if (desc) desc.textContent = 'EPG timeline grid, programme search, reminders and catch-up'
    value.textContent = valueText
    row.addEventListener('click', () => { try { window.__v.App.go('guide') } catch (e) { epgNotify('Guide is not available') } })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    if (value.textContent !== valueText) value.textContent = valueText
  }
}

/* ------------------------------------------------------------------ *
 *  Global key handling for our modals + periodic work
 * ------------------------------------------------------------------ */
try {
  window.addEventListener('keydown', (ev) => {
    const k = ev.keyCode
    if (epgReminderPop && (k === 461 || k === 27 || k === 10009)) {
      ev.preventDefault(); ev.stopImmediatePropagation(); epgCloseReminderPopup(true); return
    }
    if (epgModalUi && (k === 461 || k === 27 || k === 10009)) {
      ev.preventDefault(); ev.stopImmediatePropagation(); epgCloseModal()
    }
  }, true)
} catch (e) { /* ignore */ }

setInterval(() => {
  epgTickCount++
  try { ensureEpgRow() } catch (e) { /* ignore */ }
  try { ensureEpgGuideUi() } catch (e) { /* ignore */ }
  try { epgUpdatePlayerBar() } catch (e) { /* ignore */ }
}, 500)
setInterval(() => { try { epgCheckReminders() } catch (e) { /* ignore */ } }, 5000)
setTimeout(() => { try { epgCheckReminders() } catch (e) { /* ignore */ } }, 1500)

/* ------------------------------------------------------------------ *
 *  Automatic free / JioTV EPG index (all platforms)
 *  Loads the compact schedule published at updates/epg/epg-india.json and
 *  decorates Home cards, channel list rows and the existing guide with the
 *  current programme title. Cached in localStorage for 6 hours.
 * ------------------------------------------------------------------ */
const FREE_EPG_URL = 'https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/epg/epg-india.json'
const FREE_EPG_CACHE_KEY = 'lucifer.freeEpg.v1'
const FREE_EPG_TTL = 6 * 3600 * 1000
const freeEpgState = { data: null, at: 0, loading: null, byIdx: new Map(), idxSig: '', byId: null, byName: null, styleDone: false }

function freeEpgNormName(v) {
  return String(v || '')
    .toLowerCase()
    .replace(/^in\s*-\s*/i, '')
    .replace(/\.in$/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(uhd|fhd|hd|sd|4k|1080p|720p|576p|480p|360p)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, '')
}
function freeEpgNormId(v) {
  return String(v || '').trim().toLowerCase().replace(/@[^@]*$/, '').replace(/[^a-z0-9]+/g, '')
}
function freeEpgApply(data, at) {
  if (!data || !data.keys || !Array.isArray(data.channels)) return false
  freeEpgState.data = data
  freeEpgState.at = at || Date.now()
  freeEpgState.byIdx.clear()
  freeEpgState.idxSig = ''
  freeEpgState.byId = null
  freeEpgState.byName = null
  return true
}
function freeEpgStore(data) {
  try { localStorage.setItem(FREE_EPG_CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })) } catch (e) { /* quota or private mode */ }
}
function freeEpgRestore() {
  try {
    const raw = localStorage.getItem(FREE_EPG_CACHE_KEY)
    if (!raw) return false
    const o = JSON.parse(raw)
    if (!o || !o.at || !o.data) return false
    return freeEpgApply(o.data, o.at)
  } catch (e) { return false }
}
function freeEpgFetch() {
  if (freeEpgState.loading) return freeEpgState.loading
  const bucket = Math.floor(Date.now() / FREE_EPG_TTL)
  const url = FREE_EPG_URL + '?v=' + bucket
  let p
  try {
    p = fetch(url, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((j) => {
      if (j && j.keys && Array.isArray(j.channels)) {
        freeEpgApply(j, Date.now())
        freeEpgStore(j)
      }
      return freeEpgState.data
    })
  } catch (e) { p = Promise.resolve(freeEpgState.data) }
  freeEpgState.loading = Promise.resolve(p).catch(() => freeEpgState.data).then((d) => {
    freeEpgState.loading = null
    try { freeEpgDecorateCards() } catch (e) { /* ignore */ }
    return d
  })
  return freeEpgState.loading
}
function freeEpgEnsure() {
  if (freeEpgState.data) return Promise.resolve(freeEpgState.data)
  if (freeEpgState.loading) return freeEpgState.loading
  return freeEpgFetch()
}
function freeEpgKey(ch) {
  const d = freeEpgState.data
  if (!d || !ch) return ''
  const tvg = String(ch.tvgId || ch.tvgid || ch.epgId || '').trim()
  if (tvg) {
    const k = 'id:' + freeEpgNormId(tvg)
    if (d.keys && d.keys[k] != null) return 'fx:' + k
  }
  const n = freeEpgNormName(ch.name || ch.title || '')
  if (n) {
    const nk = 'name:' + n
    if (d.keys && d.keys[nk] != null) return 'fx:' + nk
  }
  return ''
}
function freeEpgProgrammes(key) {
  const d = freeEpgState.data
  const k = String(key || '')
  if (!d || !/^fx:/.test(k)) return []
  const idx = d.keys[k.slice(3)]
  if (idx == null || !d.channels[idx]) return []
  if (freeEpgState.byIdx.has(idx)) return freeEpgState.byIdx.get(idx)
  const src = d.channels[idx].p || []
  const list = src.map((p, i) => ({
    srno: i + 1,
    title: String(p[2] || ''),
    desc: '',
    start: Number(p[0]) * 1000,
    end: Number(p[1]) * 1000,
    showtime: epgFmtTime(Number(p[0]) * 1000),
    showend: epgFmtTime(Number(p[1]) * 1000),
    catchup: false,
    showId: '',
    catchupUrl: '',
  }))
  freeEpgState.byIdx.set(idx, list)
  return list
}
function freeEpgLoad(key) { return Promise.resolve(freeEpgProgrammes(key)) }
function freeEpgNow(key) {
  const list = freeEpgProgrammes(key)
  const now = Date.now()
  for (let i = 0; i < list.length; i++) if (now >= list[i].start && now < list[i].end) return list[i]
  return null
}
function freeEpgNext(key) {
  const list = freeEpgProgrammes(key)
  const now = Date.now()
  let next = null
  for (let i = 0; i < list.length; i++) {
    const p = list[i]
    if (p.start > now && (!next || p.start < next.start)) next = p
  }
  return next
}
function freeEpgChannelIndex() {
  let free = []
  let cat = []
  try { free = (window.__v && window.__v.Free && Array.isArray(window.__v.Free.channels)) ? window.__v.Free.channels : [] } catch (e) { free = [] }
  try {
    const c = window.__v && window.__v.Catalog
    if (c) {
      if (Array.isArray(c.all)) cat = cat.concat(c.all)
      if (typeof c.playableChannels === 'function') cat = cat.concat(c.playableChannels() || [])
      if (typeof c.freeChannels === 'function') cat = cat.concat(c.freeChannels() || [])
    }
  } catch (e) { cat = [] }
  const sig = free.length + '|' + cat.length + '|' + freeEpgState.at
  if (freeEpgState.idxSig === sig && freeEpgState.byId) return freeEpgState
  const byId = {}
  const byName = {}
  const add = (c) => {
    if (!c || !c.id) return
    byId[c.id] = c
    const nk = freeEpgNormName(c.name)
    if (nk && !byName[nk]) byName[nk] = c
  }
  for (let i = 0; i < cat.length; i++) add(cat[i])
  for (let i = 0; i < free.length; i++) add(free[i])
  freeEpgState.byId = byId
  freeEpgState.byName = byName
  freeEpgState.idxSig = sig
  return freeEpgState
}
function freeEpgEnsureStyle() {
  if (freeEpgState.styleDone) return
  freeEpgState.styleDone = true
  try {
    if (document.getElementById('vs-free-epg-style')) return
    const st = document.createElement('style')
    st.id = 'vs-free-epg-style'
    st.textContent = [
      '.card .foot .t .epg-now{font-size:11px;line-height:1.25;color:rgba(255,255,255,.82);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;font-weight:600}',
      '.screen.light .card .foot .t .epg-now{color:rgba(15,18,26,.72)}',
      '.row .info .pr{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    ].join('')
    document.head.appendChild(st)
  } catch (e) { /* ignore */ }
}
function freeEpgDecorateCards() {
  if (!freeEpgState.data || !document.body) return
  freeEpgEnsureStyle()
  const idx = freeEpgChannelIndex()
  const nowMs = Date.now()
  const nowFor = (ch) => {
    const key = ch ? freeEpgKey(ch) : ''
    if (!key) return null
    const list = freeEpgProgrammes(key)
    for (let i = 0; i < list.length; i++) if (nowMs >= list[i].start && nowMs < list[i].end) return list[i]
    return null
  }
  const cards = document.querySelectorAll('.screen .card[data-id]')
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]
    const ch = idx.byId[card.getAttribute('data-id')]
    const now = nowFor(ch)
    const host = card.querySelector('.foot .t') || card.querySelector('.t')
    if (!host) continue
    let el = host.querySelector('.epg-now')
    if (!now) { if (el) el.remove(); continue }
    if (!el) { el = document.createElement('div'); el.className = 'epg-now'; host.appendChild(el) }
    const text = 'Now: ' + now.title
    if (el.textContent !== text) el.textContent = text
    const tip = now.title + ' (' + epgFmtTime(now.start) + ' - ' + epgFmtTime(now.end) + ')'
    if (el.title !== tip) el.title = tip
  }
  const rows = document.querySelectorAll('.screen .row')
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (row.classList.contains('cat')) continue
    const nmEl = row.querySelector('.info .nm')
    const prEl = row.querySelector('.info .pr')
    if (!nmEl || !prEl) continue
    const ch = idx.byName[freeEpgNormName(nmEl.textContent)]
    const now = nowFor(ch)
    if (!prEl.__epgBase) prEl.__epgBase = prEl.textContent
    const nextText = now ? (prEl.__epgBase + ' · Now: ' + now.title) : prEl.__epgBase
    if (prEl.textContent !== nextText) prEl.textContent = nextText
    if (now) prEl.title = now.title + ' (' + epgFmtTime(now.start) + ' - ' + epgFmtTime(now.end) + ')'
    else prEl.removeAttribute('title')
  }
}

try { freeEpgRestore() } catch (e) { /* ignore */ }
window.__luciferFreeEpg = {
  keyFor: freeEpgKey,
  load: freeEpgLoad,
  programmes: freeEpgProgrammes,
  now: freeEpgNow,
  next: freeEpgNext,
  ready: freeEpgEnsure,
  refresh: freeEpgFetch,
  data: function () { return freeEpgState.data },
}
if (!freeEpgState.data || Date.now() - freeEpgState.at > FREE_EPG_TTL) {
  try { setTimeout(freeEpgEnsure, 50) } catch (e) { /* ignore */ }
}
setTimeout(function () { try { freeEpgDecorateCards() } catch (e) { /* ignore */ } }, 900)
setInterval(function () { try { freeEpgDecorateCards() } catch (e) { /* ignore */ } }, 1500)
if (!freeEpgState.data) setTimeout(function () { try { freeEpgEnsure() } catch (e) { /* ignore */ } }, 1200)

window.__luciferEpg = {
  channels: epgChannels,
  load: epgLoad,
  nowNext: epgGet,
  reminders: () => epgUpcomingReminders(),
  addReminder: epgAddReminder,
  removeReminder: epgRemoveReminderById,
  toggleReminder: epgToggleReminder,
  autoSwitch: () => epgAutoSwitch,
  setAutoSwitch: (v) => { epgAutoSwitch = !!v; epgSaveReminders(); },
  catchupUrl: epgBuildCatchupUrl,
  resolveCatchup: epgResolveCatchup,
  playCatchup: epgPlayCatchup,
  openChannel: epgOpenChannel,
  openReminderChannel: epgOpenChannelByRef,
  openSearch: epgOpenSearchModal,
  openReminders: epgOpenRemindersModal,
  openProgram: epgOpenProgramDialog,
  check: epgCheckReminders,
  _test: {
    buildCatchupUrl: epgBuildCatchupUrl,
    formatTime: epgFmtTime,
    panelRefresh: epgGuidePanelRefresh,
    playerBar: epgUpdatePlayerBar,
    fired: () => epgFired.slice(),
  },
}
