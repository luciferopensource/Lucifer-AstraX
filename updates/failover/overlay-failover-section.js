/* ------------------------------------------------------------------ *
 *  Smart Source Failover + Source Health Dashboard (TV / Desktop overlay)
 *  - Observes the app's own source resolver/feed fetches (window.fetch) to
 *    record latency, last success, errors and expired StreamBox IDs.
 *  - Health-aware channel failover: the patched TV player asks this section
 *    for the next source mirror when playback fails.
 *  - Settings -> Source health dashboard with latency, channel count, last
 *    success, expired-ID detection, Replace ID shortcut and Check sources.
 *  - Native Android TV player reports mirror results through
 *    window.__luciferSourceHealthReport.
 * ------------------------------------------------------------------ */
const HEALTH_KEY = 'lucifer.source.health.v1'
const healthFeedUrls = Object.create(null)
let healthUi = null
let healthRenderTimer = 0
let healthChecking = false
const failoverSessions = Object.create(null)

function healthLoadAll() {
  try {
    const o = JSON.parse(localStorage.getItem(HEALTH_KEY) || '{}')
    return o && typeof o === 'object' ? o : {}
  } catch { return {} }
}
function healthSaveAll(all) {
  try { localStorage.setItem(HEALTH_KEY, JSON.stringify(all)) } catch { /* ignore */ }
}
function healthGet(id) {
  if (!id) return null
  const all = healthLoadAll()
  return all[id] && typeof all[id] === 'object' ? all[id] : null
}
function healthPatch(id, patch) {
  if (!id) return null
  const all = healthLoadAll()
  const cur = all[id] && typeof all[id] === 'object' ? all[id] : {}
  const next = Object.assign({}, cur, patch)
  all[id] = next
  healthSaveAll(all)
  healthRenderSoon()
  return next
}
function healthLooksExpired(text) {
  const s = String(text == null ? '' : text).toLowerCase()
  return /expired|invalid|revoked|unauthor|forbidden|401|403|token|resolver key|rejected/.test(s)
}
// ---- Link expiry (feed token summary + per-link expiry helpers) -------------
function healthIsTokenSource(uri) {
  const s = String(uri || '').trim().replace(/^streambox:\/\/open\//i, '').replace(/\/$/, '')
  return /^[0-9a-f]{32}$/i.test(s)
}
function healthExpiryFor(source, rec) {
  const lib = window.__luciferLinkExpiry
  rec = rec || {}
  if (!lib) return { text: '', cls: '' }
  const sum = rec.expiry && rec.expiry.total ? rec.expiry : null
  if (sum) {
    const st = lib.summaryStatus(sum)
    return { text: lib.summaryText(sum, false), cls: st === 'valid' ? '' : (st === 'expired' ? 'bad' : 'warn') }
  }
  const uri = String((source && source.uri) || '')
  if (healthIsTokenSource(uri)) return { text: lib.summaryText(null, true), cls: '' }
  const inf = lib.info(uri, null)
  if (inf.status !== 'none') return { text: 'Link expiry: ' + inf.text, cls: inf.status === 'valid' ? '' : (inf.status === 'expired' ? 'bad' : 'warn') }
  if (rec.expiryAt) return { text: 'Expiry: no playlist token summary \u2014 per-channel tokens are shown in Stream Doctor.', cls: '' }
  return { text: 'Expiry: no playlist token info yet \u2014 run Check sources.', cls: '' }
}
// Desktop loads feeds in the main process; merge their expiry summary into health.
let healthDesktopMergeAt = 0
function healthMergeDesktopExpiry(force) {
  try {
    const d = window.luciferDesktop
    if (!d || typeof d.getSources !== 'function') return
    const now = Date.now()
    if (!force && now - healthDesktopMergeAt < 2500) return
    healthDesktopMergeAt = now
    Promise.resolve(d.getSources(false)).then((feeds) => {
      if (!Array.isArray(feeds)) return
      feeds.forEach((f) => {
        if (!f || !f.id || !f.expiry || !f.expiry.total) return
        const rec = healthGet(f.id) || {}
        if (rec.expiry && rec.expiry.checkedAt === f.expiry.checkedAt) return
        healthPatch(f.id, { expiry: f.expiry, expiryAt: Date.now() })
      })
    }).catch(() => { /* ignore */ })
  } catch (e) { /* ignore */ }
}
function healthUpdate(id, patch) { return healthPatch(id, patch) }
function healthFailSource(id, err, latencyMs, forceExpired, playback) {
  if (!id) return
  const msg = String(err == null ? '' : err).trim().slice(0, 140) || 'Unavailable'
  const patch = { error: msg, lastFailure: Date.now(), lastCheckedAt: Date.now() }
  if (typeof latencyMs === 'number' && latencyMs >= 0) patch.latencyMs = latencyMs
  if (forceExpired || healthLooksExpired(msg)) patch.expired = true
  if (playback) patch.playbackFail = true
  healthPatch(id, patch)
}
function healthOkSource(id, latencyMs) {
  if (!id) return
  const now = Date.now()
  const patch = { error: '', expired: false, playbackFail: false, lastSuccess: now, lastCheckedAt: now, resolverOk: true }
  if (typeof latencyMs === 'number' && latencyMs >= 0) patch.latencyMs = latencyMs
  healthPatch(id, patch)
}
// A single channel playback error must not keep a working multi-channel source
// marked expired forever (plain playlist URLs have no fetch observer). After a
// real source refresh, clear playback-only failures when the feed is loaded.
function healthClearPlaybackFails() {
  const list = healthSourceList()
  if (!list.length) return
  const counts = healthCountsFromCatalog()
  const v = window.__v, Bt = v && v.Free
  const now = Date.now()
  const playbackErr = /^(manifestLoadError|Shaka Error|fragLoadError|Playback failed|appendBuffer|bufferStalledError)/i
  for (let i = 0; i < list.length; i++) {
    const s = list[i], rec = healthGet(s.id) || {}
    if (!rec.playbackFail && !playbackErr.test(String(rec.error || ''))) continue
    const avail = !!(Bt && ((Bt.sources && Bt.sources[s.id]) || (s.id === 'main-streambox' && Bt.box)))
    const count = counts[s.id] || rec.count || 0
    if (avail && count > 0) healthPatch(s.id, { error: '', expired: false, playbackFail: false, lastSuccess: now, lastCheckedAt: now })
  }
}

function healthSourceList() {
  try { return readSourceList() } catch { return [] }
}
function healthTokenOf(source) {
  const uri = String((source && source.uri) || '')
  const m = /([0-9a-fA-F]{32})\/?$/.exec(uri)
  return m ? m[1].toLowerCase() : ''
}
function healthSourceByToken(token) {
  if (!token) return ''
  const t = String(token).toLowerCase()
  const list = healthSourceList()
  for (let i = 0; i < list.length; i++) if (healthTokenOf(list[i]) === t) return list[i].id
  return ''
}
function healthSourceName(id) {
  const list = healthSourceList()
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name
  return id || 'Source'
}

function healthCountsFromCatalog() {
  const out = Object.create(null)
  const cat = window.__v && window.__v.Catalog
  if (!cat) return out
  const seen = new Set()
  const add = (arr) => {
    if (!Array.isArray(arr)) return
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i]
      if (!c || !c.id || seen.has(c.id)) continue
      seen.add(c.id)
      let ids = []
      if (Array.isArray(c.__srcIds) && c.__srcIds.length) ids = c.__srcIds
      else if (c.__srcMap && typeof c.__srcMap === 'object') ids = Object.keys(c.__srcMap)
      for (let j = 0; j < ids.length; j++) out[ids[j]] = (out[ids[j]] || 0) + 1
      if (!ids.length && c.sourceId) out[c.sourceId] = (out[c.sourceId] || 0) + 1
    }
  }
  try { if (typeof cat.freeChannels === 'function') add(cat.freeChannels()) } catch { /* ignore */ }
  try { if (typeof cat.playableChannels === 'function') add(cat.playableChannels()) } catch { /* ignore */ }
  try { if (Array.isArray(cat.all)) add(cat.all) } catch { /* ignore */ }
  return out
}
function healthCountFor(id) {
  const counts = healthCountsFromCatalog()
  if (typeof counts[id] === 'number' && counts[id] > 0) return counts[id]
  const rec = healthGet(id)
  return rec && typeof rec.count === 'number' ? rec.count : 0
}

function healthReconcileFromApp() {
  const list = healthSourceList()
  if (!list.length) return
  const counts = healthCountsFromCatalog()
  const v = window.__v
  const Bt = v && v.Free
  const now = Date.now()
  for (let i = 0; i < list.length; i++) {
    const s = list[i]
    const rec = healthGet(s.id) || {}
    const count = counts[s.id] || 0
    const avail = !!(Bt && ((Bt.sources && Bt.sources[s.id]) || (s.id === 'main-streambox' && Bt.box)))
    const patch = {}
    if (rec.count !== count) patch.count = count
    if (avail && rec.resolverOk && !rec.error && (!rec.lastSuccess || (rec.lastCheckedAt || 0) > (rec.lastSuccess || 0))) {
      patch.lastSuccess = rec.lastCheckedAt || now
    }
    if (avail && count > 0 && !rec.error && !rec.lastSuccess && !rec.resolverOk) {
      // Source came from cache without an observed fetch: still count it as seen.
      patch.lastSuccess = rec.lastCheckedAt || now
    }
    if (Object.keys(patch).length) healthPatch(s.id, patch)
  }
}

// Observe the app's own resolver and feed fetches (works on desktop proxy and TV fetch).
function healthInstallFetchObserver() {
  if (window.__luciferHealthFetch || typeof window.fetch !== 'function') return
  window.__luciferHealthFetch = true
  const baseFetch = window.fetch
  const decodeUrl = (u) => {
    let s = String(u || '')
    for (let i = 0; i < 2; i++) {
      try { const d = decodeURIComponent(s); if (d === s) break; s = d } catch { break }
    }
    return s
  }
  const tokenFromUrl = (url) => {
    if (!/resolve-link\.php/i.test(url)) return ''
    const m = /resolve-link\.php\?token=([0-9a-fA-F]{32})/i.exec(decodeUrl(url))
    return m ? m[1].toLowerCase() : ''
  }
  const feedTokenFor = (url) => {
    const raw = String(url || '')
    if (healthFeedUrls[raw]) return healthFeedUrls[raw]
    let dec = ''
    try { dec = decodeURIComponent(raw) } catch { dec = raw }
    if (healthFeedUrls[dec]) return healthFeedUrls[dec]
    const keys = Object.keys(healthFeedUrls)
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      if (dec.indexOf(k) >= 0 || raw.indexOf(k) >= 0) return healthFeedUrls[k]
      try {
        const u = new URL(k)
        if (dec.indexOf(u.hostname) >= 0 && dec.indexOf(u.pathname) >= 0) return healthFeedUrls[k]
      } catch { /* ignore */ }
    }
    return ''
  }
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || ''
    const tok = tokenFromUrl(url)
    const feedTok = tok ? '' : feedTokenFor(url)
    if (!tok && !feedTok) return baseFetch.apply(this, arguments)
    const t0 = Date.now()
    let p
    try { p = baseFetch.apply(this, arguments) } catch (e) {
      const sid = healthSourceByToken(tok || feedTok)
      if (sid) healthFailSource(sid, e && e.message || 'fetch failed', 0, false)
      throw e
    }
    return Promise.resolve(p).then((res) => {
      const ms = Math.max(0, Date.now() - t0)
      if (tok) {
        const sid = healthSourceByToken(tok) || ('tok:' + tok)
        if (res && (res.status === 401 || res.status === 403)) {
          healthFailSource(sid, 'StreamBox ID expired (HTTP ' + res.status + ')', ms, true)
          return res
        }
        if (!res || !res.ok) {
          healthFailSource(sid, 'Resolver HTTP ' + (res ? res.status : 'error'), ms, false)
          return res
        }
        // Read the small resolver reply before returning to the app so the feed
        // URL -> source mapping is ready when the app immediately fetches the feed.
        return res.clone().text().then((txt) => {
          let j = null
          try { j = JSON.parse(txt) } catch { /* ignore */ }
          if (!j || j.ok === false || !j.url) {
            const why = j && (j.message || j.error || j.reason) || 'Resolver rejected'
            healthFailSource(sid, why, ms, healthLooksExpired(why) || !j || j.ok === false)
          } else {
            healthPatch(sid, { latencyMs: ms, resolverOk: true, lastCheckedAt: Date.now(), error: '', expired: false })
            healthFeedUrls[String(j.url)] = tok
          }
          return res
        }).catch(() => res)
      }
      const sid = healthSourceByToken(feedTok) || ('tok:' + feedTok)
      if (res && (res.status === 401 || res.status === 403)) healthFailSource(sid, 'Feed rejected (HTTP ' + res.status + ')', ms, true)
      else if (res && res.ok) {
        healthOkSource(sid, ms)
        try {
          const lib = window.__luciferLinkExpiry
          if (lib && typeof res.clone === 'function') {
            res.clone().text().then((txt) => {
              try {
                const sum = lib.summarizeFeed(txt)
                if (sum && sum.total) healthPatch(sid, { expiry: sum, expiryAt: Date.now() })
              } catch (e) { /* ignore */ }
            }).catch(() => { /* ignore */ })
          }
        } catch (e) { /* ignore */ }
      }
      else if (res) healthFailSource(sid, 'Feed HTTP ' + res.status, ms, false)
      return res
    }, (err) => {
      const ms = Math.max(0, Date.now() - t0)
      const sid = healthSourceByToken(tok || feedTok)
      if (sid) healthFailSource(sid, 'Network error: ' + (err && err.message || err), ms, false)
      throw err
    })
  }
}
healthInstallFetchObserver()

// Native Android TV player / external overlays report mirror results here.
window.__luciferSourceHealthReport = function (sourceId, ok, error) {
  const sid = String(sourceId || '')
  if (!sid) return
  if (ok) healthOkSource(sid, -1)
  else healthFailSource(sid, error || 'Playback failed', -1, healthLooksExpired(error), true)
}

// Smart failover for the web player (build-tv-web calls these from player onError/onFirstFrame).
window.__luciferFailoverTake = function (view, err) {
  if (!view || !view.id || !view.__srcMap) return null
  const cur = String(view.__srcCurrent || '')
  if (cur) healthFailSource(cur, String(err == null ? '' : err).slice(0, 140) || 'Playback failed', -1, healthLooksExpired(err), true)
  let sess = failoverSessions[view.id]
  if (!sess || Date.now() - (sess.at || 0) > 45000) sess = failoverSessions[view.id] = { tried: Object.create(null), at: 0 }
  sess.at = Date.now()
  if (cur) sess.tried[cur] = 1
  const map = view.__srcMap
  let pool = []
  const addId = (id) => {
    if (!id || !map[id] || !map[id].url || sess.tried[id] || pool.indexOf(id) >= 0) return
    pool.push(id)
  }
  if (Array.isArray(view.__srcIds)) view.__srcIds.forEach(addId)
  Object.keys(map).forEach(addId)
  if (!pool.length) return null
  pool.sort((a, b) => {
    const ha = healthGet(a) || {}, hb = healthGet(b) || {}
    const ba = ha.expired ? 2 : (ha.error ? 1 : 0)
    const bb = hb.expired ? 2 : (hb.error ? 1 : 0)
    if (ba !== bb) return ba - bb
    const la = Number(ha.latencyMs) >= 0 ? Number(ha.latencyMs) : 9999
    const lb = Number(hb.latencyMs) >= 0 ? Number(hb.latencyMs) : 9999
    return la - lb
  })
  const next = pool[0]
  sess.tried[next] = 1
  const m = map[next]
  const o = Object.assign({}, view)
  o.url = m.url
  o.ua = m.ua || ''
  o.ref = m.ref || ''
  o.headers = m.headers || {}
  o.clearKeys = m.clearKeys || {}
  o.licenseUrl = m.licenseUrl || ''
  o.__srcCurrent = next
  o.__srcName = healthSourceName(next)
  try { toast('Source failed - trying ' + o.__srcName) } catch { /* ignore */ }
  return o
}
window.__luciferFailoverOk = function (view) {
  if (!view) return
  let sid = String(view.__srcCurrent || '')
  if (!sid) {
    // Normal (non-failover) playback: a single-source channel still tells us
    // which source just delivered frames, clearing stale playback-only errors.
    try {
      if (Array.isArray(view.__srcIds) && view.__srcIds.length === 1) sid = String(view.__srcIds[0])
      else if (view.__srcMap && Object.keys(view.__srcMap).length === 1) sid = String(Object.keys(view.__srcMap)[0])
    } catch { /* ignore */ }
  }
  if (sid) healthOkSource(sid, -1)
  try { delete failoverSessions[view.id] } catch { /* ignore */ }
}

// Helper used by the StreamBox source manager rows to show a Replace ID shortcut badge/text.
function healthSourceBad(id) {
  const rec = healthGet(id)
  return !!(rec && (rec.expired || rec.error))
}
function healthStatusText(id) {
  const rec = healthGet(id)
  if (!rec) return ''
  const parts = []
  if (rec.expired) parts.push('ID expired')
  else if (rec.error) parts.push('offline')
  else if (Number(rec.latencyMs) > 1500) parts.push('slow')
  else if (rec.lastSuccess) parts.push('healthy')
  if (Number(rec.latencyMs) >= 0) parts.push(Math.round(Number(rec.latencyMs)) + ' ms')
  const count = healthCountFor(id)
  if (count) parts.push(count + ' ch')
  return parts.join(' \u00b7 ')
}

function healthFmtWhen(ms) {
  if (!ms) return 'never'
  const d = Math.max(0, Date.now() - ms)
  if (d < 60000) return 'just now'
  if (d < 3600000) return Math.floor(d / 60000) + 'm ago'
  if (d < 86400000) return Math.floor(d / 3600000) + 'h ago'
  return new Date(ms).toLocaleDateString()
}
function healthBadge(rec) {
  if (!rec) return { text: 'UNKNOWN', cls: 'warn' }
  if (rec.expired) return { text: 'EXPIRED ID', cls: 'bad' }
  if (rec.error) return { text: 'OFFLINE', cls: 'bad' }
  if (!rec.lastSuccess) return { text: 'NOT CHECKED', cls: 'warn' }
  if (Number(rec.latencyMs) > 1500) return { text: 'SLOW', cls: 'warn' }
  return { text: 'HEALTHY', cls: '' }
}
function healthSummaryLabel() {
  const list = healthSourceList()
  if (!list.length) return 'No sources'
  let healthy = 0, expired = 0, bad = 0, slow = 0
  list.forEach((s) => {
    const rec = healthGet(s.id) || {}
    if (rec.expired) expired++
    else if (rec.error) bad++
    else if (rec.lastSuccess) { healthy++; if (Number(rec.latencyMs) > 1500) slow++ }
  })
  const checked = healthy + bad + expired
  if (!checked) return 'Check now'
  if (expired) return expired + ' expired \u00b7 ' + healthy + '/' + list.length + ' healthy'
  if (bad) return bad + ' offline \u00b7 ' + healthy + '/' + list.length + ' healthy'
  if (slow) return healthy + '/' + list.length + ' healthy \u00b7 ' + slow + ' slow'
  return healthy + '/' + list.length + ' healthy'
}

function healthEnsureStyle() {
  if (document.getElementById('vs-health-style')) return
  const st = document.createElement('style')
  st.id = 'vs-health-style'
  st.textContent = [
    '.vs-health-bg{z-index:45}',
    '.vs-health-dlg{width:1240px!important;max-width:calc(100vw - 120px);max-height:900px;overflow:hidden;display:flex;flex-direction:column;padding:34px 42px 28px!important;box-sizing:border-box}',
    '.vs-health-dlg h3{margin:0 0 6px!important;font-size:32px!important}',
    '.vs-health-lead{font-size:17px;line-height:1.35;color:var(--muted);margin:0 0 14px!important}',
    '.vs-health-list{overflow-y:auto;flex:1;min-height:120px;padding-right:4px}',
    '.vs-health-row{background:var(--surface2);border:1px solid var(--hair);border-radius:16px;padding:14px 18px;margin-bottom:10px}',
    '.vs-health-row .top{display:flex;align-items:center;justify-content:space-between;gap:14px}',
    '.vs-health-name{font-size:20px;font-weight:700;color:var(--text)}',
    '.vs-health-badge{font-size:11px;font-weight:700;letter-spacing:.09em;padding:5px 11px;border-radius:20px;background:rgba(56,232,255,.14);color:var(--accent2);white-space:nowrap}',
    '.vs-health-badge.bad{background:rgba(225,29,72,.22);color:var(--live)}',
    '.vs-health-badge.warn{background:rgba(245,184,61,.2);color:var(--star)}',
    '.vs-health-stats{font-size:14px;color:var(--text2);margin-top:6px;line-height:1.4}',
    '.vs-health-err{font-size:13px;color:var(--live);margin-top:5px;line-height:1.35}',
    '.vs-health-expiry{font-size:13px;color:var(--text2);margin-top:5px;line-height:1.35}',
    '.vs-health-expiry.warn{color:var(--star)}',
    '.vs-health-expiry.bad{color:var(--live)}',
    '.vs-health-row .acts{display:flex;gap:10px;margin-top:10px;align-items:center}',
    '.vs-health-row .btn{height:40px;line-height:40px;min-width:0;padding:0 16px;font-size:14px;border-radius:12px}',
    '.vs-health-row .hint{font-size:12px;color:var(--muted);flex:1}',
    '.vs-health-actions{display:flex;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}',
    '.vs-health-actions .btn{margin-left:12px!important;margin-top:6px}',
    '.vs-health-empty{padding:22px 6px;color:var(--muted);font-size:17px}',
  ].join('\n')
  document.head.appendChild(st)
}

function healthRenderSoon() {
  if (!healthUi || healthRenderTimer) return
  healthRenderTimer = setTimeout(() => {
    healthRenderTimer = 0
    if (healthUi) healthRender()
  }, 120)
}

function healthCloseDashboard(restoreFocus) {
  const ui = healthUi
  if (!ui) return
  healthUi = null
  try { if (ui.bg && ui.bg.parentNode) ui.bg.parentNode.removeChild(ui.bg) } catch { /* ignore */ }
  try {
    const api = window.__vistaarSourceApi
    const screen = $('.screen') || document.getElementById('app')
    if (api && api.scope) api.scope(screen || document)
    if (restoreFocus !== false && ui.prevFocus && document.contains(ui.prevFocus) && window.__v && typeof window.__v.focus === 'function') {
      window.__v.focus(ui.prevFocus)
    }
  } catch { /* ignore */ }
}
function healthReplaceSource(id) {
  healthCloseDashboard(false)
  const src = healthSourceList().find((s) => s.id === id)
  if (!src) { toast('Source not found'); return }
  try {
    openSourceManager()
    if (srcEditUi) closeSourceEdit(false)
    openSourceEditor(healthSourceList().find((s) => s.id === id) || src, 'edit')
  } catch (e) { toast('Could not open the source editor') }
}
function healthRender() {
  const ui = healthUi
  if (!ui) return
  const list = healthSourceList()
  const body = ui.list
  body.innerHTML = ''
  if (!list.length) {
    const e = document.createElement('div'); e.className = 'vs-health-empty'
    e.textContent = 'No StreamBox sources are configured. Add a StreamBox link or 32-character token in StreamBox sources.'
    body.appendChild(e)
    return
  }
  list.forEach((s) => {
    const rec = healthGet(s.id) || {}
    const badge = healthBadge(rec)
    const row = document.createElement('div'); row.className = 'vs-health-row'
    const top = document.createElement('div'); top.className = 'top'
    const name = document.createElement('div'); name.className = 'vs-health-name'; name.textContent = s.name
    const bd = document.createElement('div'); bd.className = 'vs-health-badge' + (badge.cls ? ' ' + badge.cls : ''); bd.textContent = badge.text
    top.appendChild(name); top.appendChild(bd); row.appendChild(top)
    const count = healthCountFor(s.id)
    const latency = Number(rec.latencyMs) >= 0 ? Math.round(Number(rec.latencyMs)) + ' ms' : 'not checked'
    const stats = document.createElement('div'); stats.className = 'vs-health-stats'
    stats.textContent = 'Latency: ' + latency + '  \u00b7  Channels: ' + count
      + '  \u00b7  Last success: ' + healthFmtWhen(rec.lastSuccess)
      + (rec.lastFailure ? '  \u00b7  Last failure: ' + healthFmtWhen(rec.lastFailure) : '')
    row.appendChild(stats)
    const exp = healthExpiryFor(s, rec)
    if (exp.text) {
      const expEl = document.createElement('div'); expEl.className = 'vs-health-expiry' + (exp.cls ? ' ' + exp.cls : '')
      expEl.setAttribute('data-health-expiry', s.id); expEl.textContent = exp.text
      row.appendChild(expEl)
    }
    if (rec.error || rec.expired) {
      const err = document.createElement('div'); err.className = 'vs-health-err'
      err.textContent = (rec.expired ? 'Expired / rejected StreamBox ID: ' : 'Last error: ') + (rec.error || 'Replace this StreamBox ID')
      row.appendChild(err)
    }
    const acts = document.createElement('div'); acts.className = 'acts'
    const hint = document.createElement('div'); hint.className = 'hint'
    hint.textContent = rec.expired || rec.error ? 'Shortcut: replace the StreamBox ID without changing the source name.' : 'Edit renames or replaces the StreamBox ID.'
    acts.appendChild(hint)
    const replace = document.createElement('div'); replace.className = 'btn small'
    replace.setAttribute('data-f', ''); replace.setAttribute('role', 'button'); replace.setAttribute('tabindex', '-1')
    replace.textContent = rec.expired || rec.error ? 'Replace StreamBox ID' : 'Replace ID'
    replace.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); healthReplaceSource(s.id) })
    acts.appendChild(replace)
    row.appendChild(acts)
    body.appendChild(row)
  })
  if (ui.summary) ui.summary.textContent = 'Current status: ' + healthSummaryLabel() + (healthChecking ? ' \u00b7 checking sources\u2026' : '')
}
function healthCheckAll() {
  if (healthChecking) return
  healthChecking = true
  healthRenderSoon()
  const done = () => {
    healthChecking = false
    try { healthClearPlaybackFails() } catch { /* ignore */ }
    try { healthReconcileFromApp() } catch { /* ignore */ }
    try { healthMergeDesktopExpiry(true) } catch { /* ignore */ }
    if (healthUi) setTimeout(healthRender, 700)
    try { toast('Source health updated') } catch { /* ignore */ }
  }
  try {
    if (typeof refreshManagedSources === 'function') Promise.resolve(refreshManagedSources()).then(() => setTimeout(done, 650)).catch(done)
    else setTimeout(done, 600)
  } catch { setTimeout(done, 600) }
}
function openHealthDashboard() {
  if (healthUi) { healthRender(); return }
  healthEnsureStyle()
  const screen = $('.screen') || document.getElementById('app') || document.body
  const bg = document.createElement('div')
  bg.className = 'dlg-bg vs-dlg vs-health-bg'
  const dlg = document.createElement('div')
  dlg.className = 'dlg vs-health-dlg'
  const h = document.createElement('h3'); h.textContent = 'Source health'
  const lead = document.createElement('div'); lead.className = 'vs-health-lead'
  lead.textContent = 'Latency, channel count, last success, link token expiry and expired StreamBox ID detection. Smart Source Failover tries the next source automatically when playback fails.'
  const summary = document.createElement('div'); summary.className = 'vs-health-lead'
  const list = document.createElement('div'); list.className = 'vs-health-list'
  const actions = document.createElement('div'); actions.className = 'vs-health-actions'
  const mk = (label, cls, fn) => {
    const b = document.createElement('div'); b.className = 'btn' + (cls ? ' ' + cls : '')
    b.setAttribute('data-f', ''); b.setAttribute('role', 'button'); b.setAttribute('tabindex', '-1')
    b.textContent = label
    b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(ev) })
    actions.appendChild(b); return b
  }
  let prevFocus = null
  try { prevFocus = window.__v && typeof window.__v.focused === 'function' ? window.__v.focused() : null } catch { prevFocus = null }
  const closeBtn = mk('Close', '', () => healthCloseDashboard(true))
  mk('Check sources', 'ghost', () => healthCheckAll())
  dlg.appendChild(h); dlg.appendChild(lead); dlg.appendChild(summary); dlg.appendChild(list); dlg.appendChild(actions)
  bg.appendChild(dlg); screen.appendChild(bg)
  healthUi = { bg, dlg, list, summary, prevFocus }
  try { const api = window.__vistaarSourceApi; if (api && api.scope) api.scope(bg) } catch { /* ignore */ }
  try { window.__v.focus(closeBtn) } catch { /* ignore */ }
  bg.addEventListener('click', (ev) => { if (ev.target === bg) healthCloseDashboard(true) })
  healthReconcileFromApp()
  healthMergeDesktopExpiry(true)
  healthRender()
  if (!healthSourceList().some((s) => healthGet(s.id))) healthCheckAll()
}

function ensureHealthRow() {
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  if ($('.screen.vs-health-bg')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vs-epg-row]') || rowsHost.querySelector('[data-vs-remote-row]') || rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-health-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-health-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus')
    row.removeAttribute('data-vs-epg-row')
    row.removeAttribute('data-vs-remote-row')
    row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'Source health'
    if (desc) desc.textContent = 'Latency, channel counts, last success and expired ID detection'
    value.textContent = healthSummaryLabel()
    row.addEventListener('click', () => openHealthDashboard())
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    const txt = healthSummaryLabel()
    if (value.textContent !== txt) value.textContent = txt
  }
}

document.addEventListener('keydown', (ev) => {
  const k = ev.keyCode
  if (!healthUi || srcUi || srcEditUi) return
  if (k === 461 || k === 27 || k === 10009 || k === 8) {
    try { ev.preventDefault(); ev.stopImmediatePropagation() } catch { /* ignore */ }
    healthCloseDashboard(true)
  }
}, true)

setInterval(() => {
  try { healthReconcileFromApp() } catch { /* ignore */ }
  try { ensureHealthRow() } catch { /* ignore */ }
  try { healthMergeDesktopExpiry(false) } catch { /* ignore */ }
}, 1800)
setTimeout(() => { try { healthReconcileFromApp() } catch { /* ignore */ } }, 5000)

window.__luciferSourceHealth = {
  get: healthGet,
  all: healthLoadAll,
  summary: healthSummaryLabel,
  open: openHealthDashboard,
  close: healthCloseDashboard,
  check: healthCheckAll,
  report: window.__luciferSourceHealthReport,
  failoverTake: window.__luciferFailoverTake,
  expiryFor: healthExpiryFor,
  _test: { looksExpired: healthLooksExpired, badge: healthBadge, counts: healthCountsFromCatalog, expiryFor: healthExpiryFor, isTokenSource: healthIsTokenSource },
}
