/* ------------------------------------------------------------------ *
 *  Multi-language UI (English / हिन्दी / मराठी / தமிழ் / తెలుగు / বাংলা),
 *  Profiles with separate favourites/history, Kids Mode and Parental Lock.
 *  Injected after the Powerful Search / Library section.
 * ------------------------------------------------------------------ */

/* ============================ i18n ============================ */
var FAM_LANG_KEY = 'vistaar.desktop.uiLang.v1'
var FAM_LANGS = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { id: 'mr', label: 'Marathi', native: 'मराठी' },
  { id: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { id: 'te', label: 'Telugu', native: 'తెలుగు' },
  { id: 'bn', label: 'Bengali', native: 'বাংলা' },
]
var famI18nLang = 'en'
try {
  var famSavedLang = localStorage.getItem(FAM_LANG_KEY) || 'en'
  if (FAM_LANGS.some(function (l) { return l.id === famSavedLang })) famI18nLang = famSavedLang
} catch (e) { /* ignore */ }
var FAM_I18N_TABLE = (typeof LUCIFER_I18N_ENTRIES !== 'undefined' && LUCIFER_I18N_ENTRIES) ? LUCIFER_I18N_ENTRIES : {}

function famTrDynamic(s) {
  if (famI18nLang === 'en') return s
  var unitMap = { channel: 'channels', channels: 'channels', programme: 'programmes', programmes: 'programmes', video: 'videos', videos: 'videos', result: 'results', results: 'results', source: 'sources', sources: 'sources', language: 'languages', languages: 'languages', folder: 'folders', folders: 'folders', group: 'groups', groups: 'groups', reminder: 'reminders', reminders: 'reminders', favourite: 'favourite', favourites: 'favourite', hidden: 'hidden', ranked: 'ranked' }
  function word(k) {
    var key = unitMap[String(k || '').toLowerCase()] || String(k || '').toLowerCase()
    var row = FAM_I18N_TABLE[key]
    return (row && row[famI18nLang]) ? row[famI18nLang] : k
  }
  var out = String(s)
  out = out.replace(/(\d[\d,]*)\s+(favourite\s+)?(channels?|programmes?|videos?|results?|sources?|languages?|folders?|groups?|reminders?)\b/gi, function (m, num, fav, unit) {
    return num + ' ' + (fav ? word('favourite') + ' ' : '') + word(unit)
  })
  out = out.replace(/(\d[\d,]*)\s+(hidden|ranked)\b/gi, function (m, num, unit) { return num + ' ' + word(unit) })
  return out
}
function famTr(raw) {
  if (famI18nLang === 'en' || raw == null) return raw
  var s = String(raw)
  if (!/\S/.test(s)) return s
  var lead = (s.match(/^\s*/) || [''])[0]
  var trail = (s.match(/\s*$/) || [''])[0]
  var core = s.trim()
  var row = FAM_I18N_TABLE[core]
  var out = (row && row[famI18nLang]) ? row[famI18nLang] : famTrDynamic(core)
  if (out === core) {
    if (core.indexOf('·') >= 0) {
      var parts = core.split('·')
      var changed = false
      for (var i = 0; i < parts.length; i++) {
        var seg = famTr(parts[i])
        if (seg !== parts[i]) { parts[i] = seg; changed = true }
      }
      if (changed) out = parts.join('·')
    } else if (core.indexOf(': ') >= 0) {
      var pos = core.indexOf(': ')
      var left = famTr(core.slice(0, pos))
      var right = famTr(core.slice(pos + 2))
      out = left + ': ' + right
    }
  }
  return lead + out + trail
}
var famI18nAttrs = ['placeholder', 'title', 'aria-label']
function famTrTextNode(node) {
  var raw = node.nodeValue
  if (raw == null || !/\S/.test(raw)) return
  var p = node.parentNode
  if (!p) return
  var tag = p.nodeName ? String(p.nodeName).toUpperCase() : ''
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT') return
  var out = node.__vsI18nOut
  if (out !== undefined && raw !== out) {
    node.__vsI18nSrc = raw
    out = undefined
  }
  if (node.__vsI18nSrc === undefined) node.__vsI18nSrc = raw
  if (out === undefined) out = famTr(node.__vsI18nSrc)
  node.__vsI18nOut = out
  if (out !== raw) node.nodeValue = out
}
function famTrAttrs(el) {
  for (var i = 0; i < famI18nAttrs.length; i++) {
    var name = famI18nAttrs[i]
    var cur = el.getAttribute(name)
    if (cur == null) continue
    var cache = el.__vsI18nAttrs || (el.__vsI18nAttrs = {})
    var rec = cache[name]
    if (!rec || (rec.out !== undefined && rec.out !== cur)) rec = { src: cur }
    var out = famTr(rec.src)
    rec.out = out
    cache[name] = rec
    if (out !== cur) el.setAttribute(name, out)
  }
}
function famI18nWalk(node) {
  if (!node) return
  if (node.nodeType === 3) { famTrTextNode(node); return }
  if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return
  if (node.nodeType === 1) {
    var tag = String(node.tagName || '').toUpperCase()
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT') return
    famTrAttrs(node)
  }
  for (var c = node.firstChild; c; c = c.nextSibling) famI18nWalk(c)
}
function famI18nApply(root) {
  var node = root || document.body
  if (!node) return
  var start = node.nodeType === 1 ? node : node
  if (node.nodeType === 3) { famTrTextNode(node); return }
  if (node.nodeType === 1) {
    var tag = String(node.tagName || '').toUpperCase()
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return
    famTrAttrs(node)
  }
  for (var c = node.firstChild; c; c = c.nextSibling) famI18nWalk(c)
}
var famI18nPending = []
var famI18nTimer = 0
function famI18nFlush() {
  famI18nTimer = 0
  var jobs = famI18nPending
  famI18nPending = []
  for (var i = 0; i < jobs.length; i++) {
    try { famI18nApply(jobs[i]) } catch (e) { /* ignore */ }
  }
}
function famI18nQueue(node) {
  if (!node) return
  famI18nPending.push(node)
  if (famI18nPending.length > 60) famI18nPending.shift()
  if (!famI18nTimer) famI18nTimer = setTimeout(famI18nFlush, 35)
}
function famI18nSetLang(lang) {
  if (!FAM_LANGS.some(function (l) { return l.id === lang })) lang = 'en'
  famI18nLang = lang
  try { localStorage.setItem(FAM_LANG_KEY, lang) } catch (e) { /* ignore */ }
  try { document.documentElement.setAttribute('lang', lang === 'en' ? 'en' : lang) } catch (e) { /* ignore */ }
  famI18nApply(document.body || document.documentElement)
  try { document.dispatchEvent(new CustomEvent('lucifer-lang-change', { detail: { lang: lang } })) } catch (e) { /* ignore */ }
  try { if (window.__luciferFamily) window.__luciferFamily.refreshSettingsRows() } catch (e) { /* ignore */ }
  try { if (window.__luciferTvPro && window.__luciferTvPro.refreshSettingsRows) window.__luciferTvPro.refreshSettingsRows() } catch (e) { /* ignore */ }
  return lang
}
function famLangName(id) {
  for (var i = 0; i < FAM_LANGS.length; i++) if (FAM_LANGS[i].id === id) return FAM_LANGS[i].native
  return 'English'
}
function famInstallI18nObserver() {
  try {
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i]
        if (m.type === 'characterData') {
          famI18nQueue(m.target.parentNode)
        } else if (m.type === 'childList') {
          for (var j = 0; j < m.addedNodes.length; j++) famI18nQueue(m.addedNodes[j])
        }
      }
    })
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true })
  } catch (e) { /* ignore */ }
  try { if (document.body) famI18nApply(document.body) } catch (e) { /* ignore */ }
  setTimeout(function () { try { famI18nApply(document.body) } catch (e) { /* ignore */ } }, 350)
}

/* ============================ profiles + parental lock ============================ */
var FAM_KEY = 'vistaar.desktop.profiles.v1'
var FAM_COMPILED_KEYS = ['favs', 'favOrder', 'favNames', 'recent', 'queries', 'liveByGenre']
var FAM_ADULT_RE = /(^|[^a-z])(adult|xxx|18\+|18plus|porn|erotic|playboy|brazzers|hentai|nude|sex|sensual|bold|hot)([^a-z]|$)/i
var famStore = null
var famCurrentScreen = null
var famScreenRoot = null
var famAllowOnce = {}
var famUnlocked = false
var famFocusKey = ''

function famNewId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }
function famHash(salt, pin) {
  var h = 2166136261 >>> 0
  var s = String(salt || 'lucifer') + '|' + String(pin == null ? '' : pin)
  for (var r = 0; r < 3; r++) {
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 }
    s = String(h) + s
  }
  var h2 = Math.imul(h ^ 0x9e3779b9, 2654435761) >>> 0
  return ('00000000' + h.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8)
}
function famCaptureCompiled() {
  var out = {}
  for (var i = 0; i < FAM_COMPILED_KEYS.length; i++) {
    var k = FAM_COMPILED_KEYS[i]
    try { var v = localStorage.getItem(k); if (v != null) out[k] = String(v) } catch (e) { /* ignore */ }
  }
  return out
}
function famApplyCompiled(data) {
  for (var i = 0; i < FAM_COMPILED_KEYS.length; i++) {
    var k = FAM_COMPILED_KEYS[i]
    try {
      if (data && data[k] != null) localStorage.setItem(k, String(data[k]))
      else localStorage.removeItem(k)
    } catch (e) { /* ignore */ }
  }
}
function famCaptureLibrary() {
  try { if (window.__luciferLibrary && typeof window.__luciferLibrary.store === 'function') return window.__luciferLibrary.store() } catch (e) { /* ignore */ }
  return { folders: [], groups: [], hidden: [], order: [] }
}
function famEmptyLibrary() { return { folders: [], groups: [], hidden: [], order: [] } }
function famUserDataCompiled() {
  // Only capture user favourites/history, not feed cache helpers.
  return famCaptureCompiled()
}
function famMakeProfile(id, name, kind, copyState) {
  var p = { id: id, name: String(name || 'Profile').slice(0, 32), kind: kind === 'kids' ? 'kids' : (kind === 'family' ? 'family' : 'personal'), avatar: '', compiled: {}, library: famEmptyLibrary() }
  p.avatar = p.kind === 'kids' ? '🧒' : (p.kind === 'family' ? '👨‍👩‍👧' : '🙂')
  if (copyState) {
    p.compiled = famCaptureCompiled()
    p.library = famCaptureLibrary()
  }
  return p
}
function famSanitize(raw) {
  var d = {
    activeId: 'p_default', pinHash: '', pinSalt: '', parentalEnabled: false, lockAdult: true,
    lockedCategories: [], lockedSources: [], profiles: [],
  }
  if (!raw || typeof raw !== 'object') return null
  if (Array.isArray(raw.profiles)) {
    raw.profiles.forEach(function (p) {
      if (!p || !p.id) return
      var kind = p.kind === 'kids' ? 'kids' : (p.kind === 'family' ? 'family' : 'personal')
      var lib = p.library && typeof p.library === 'object' ? p.library : famEmptyLibrary()
      var prof = {
        id: String(p.id), name: String(p.name || 'Profile').slice(0, 32), kind: kind,
        avatar: String(p.avatar || (kind === 'kids' ? '🧒' : kind === 'family' ? '👨‍👩‍👧' : '🙂')),
        compiled: (p.compiled && typeof p.compiled === 'object') ? p.compiled : {},
        library: {
          folders: Array.isArray(lib.folders) ? lib.folders : [],
          groups: Array.isArray(lib.groups) ? lib.groups : [],
          hidden: Array.isArray(lib.hidden) ? lib.hidden.map(String) : [],
          order: Array.isArray(lib.order) ? lib.order.map(String) : [],
        },
      }
      d.profiles.push(prof)
    })
  }
  if (!d.profiles.length) return null
  d.activeId = d.profiles.some(function (p) { return p.id === raw.activeId }) ? raw.activeId : d.profiles[0].id
  d.pinHash = typeof raw.pinHash === 'string' ? raw.pinHash.slice(0, 64) : ''
  d.pinSalt = typeof raw.pinSalt === 'string' ? raw.pinSalt.slice(0, 64) : ''
  d.parentalEnabled = !!raw.parentalEnabled
  d.lockAdult = raw.lockAdult !== false
  d.lockedCategories = Array.isArray(raw.lockedCategories) ? raw.lockedCategories.map(function (c) { return String(c) }) : []
  d.lockedSources = Array.isArray(raw.lockedSources) ? raw.lockedSources.map(function (c) { return String(c) }) : []
  return d
}
function famInitStore() {
  var raw = null
  try { raw = JSON.parse(localStorage.getItem(FAM_KEY) || 'null') } catch (e) { raw = null }
  famStore = famSanitize(raw)
  if (!famStore) {
    // Migrate the current library and compiled favourites into the first profile.
    famStore = {
      activeId: 'p_default', pinHash: '', pinSalt: '', parentalEnabled: false, lockAdult: true,
      lockedCategories: [], lockedSources: [], profiles: [famMakeProfile('p_default', 'Personal', 'personal', true)],
    }
    famSaveStore()
  }
}
function famSaveStore() {
  try { localStorage.setItem(FAM_KEY, JSON.stringify(famStore)) } catch (e) { /* ignore */ }
}
function famActiveProfile() {
  if (!famStore) return null
  for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].id === famStore.activeId) return famStore.profiles[i]
  return famStore.profiles[0] || null
}
function famActiveKind() { var p = famActiveProfile(); return p ? p.kind : 'personal' }
function famIsKids() { return famActiveKind() === 'kids' }
function famHasPin() { return !!(famStore && famStore.pinHash) }
function famVerifyPin(pin) { return !!(famStore && famStore.pinHash && famHash(famStore.pinSalt, pin) === famStore.pinHash) }
function famSetPin(pin) {
  var salt = famNewId('s')
  famStore.pinSalt = salt
  famStore.pinHash = famHash(salt, pin)
  famStore.parentalEnabled = true
  famSaveStore()
}
function famIsBlockedParts(parts) {
  if (!famStore || famActiveKind() !== 'kids' || !parts) return false
  var cat = String(parts.category || '').trim().toLowerCase()
  var name = String(parts.name || '')
  if (famStore.lockAdult !== false && FAM_ADULT_RE.test(String(parts.category || '') + ' ' + name)) return true
  for (var i = 0; i < famStore.lockedCategories.length; i++) if (String(famStore.lockedCategories[i]).toLowerCase() === cat) return true
  var src = parts.sources || []
  for (var j = 0; j < famStore.lockedSources.length; j++) if (src.indexOf(String(famStore.lockedSources[j])) >= 0) return true
  return false
}
function famBlockedMetaIds() {
  var out = {}
  try {
    if (!famIsKids()) return out
    var metas = scBuildMetas().metas
    for (var i = 0; i < metas.length; i++) if (metas[i].blocked) out[metas[i].id] = 1
  } catch (e) { /* ignore */ }
  return out
}
function famApplyDom() {
  try {
    document.documentElement.classList.toggle('vs-kids-mode', famIsKids())
    if (famIsKids()) {
      var rows = $$('.set-main .srow')
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i]
        if (r.hasAttribute('data-vs-family-row') || r.hasAttribute('data-vs-language-row') || r.hasAttribute('data-vs-tvpro-row')) continue
        var txt = String(r.textContent || '')
        if (/(StreamBox sources|Free TV playlist|Free TV playlist link|Refresh StreamBox|Clear favourites|Clear recently|Source health|Phone remote|Playback & buffer)/i.test(txt)) r.style.display = 'none'
      }
    } else {
      var hiddenRows = $$('.set-main .srow')
      for (var h = 0; h < hiddenRows.length; h++) {
        if (hiddenRows[h].getAttribute('data-vs-fam-hidden') === '1') { hiddenRows[h].style.display = ''; hiddenRows[h].removeAttribute('data-vs-fam-hidden') }
      }
    }
    if (famIsKids()) {
      var rows2 = $$('.set-main .srow')
      for (var k = 0; k < rows2.length; k++) {
        if (rows2[k].getAttribute('data-vs-family-row') || rows2[k].getAttribute('data-vs-language-row') || rows2[k].getAttribute('data-vs-tvpro-row')) continue
        if (rows2[k].style.display === 'none') rows2[k].setAttribute('data-vs-fam-hidden', '1')
      }
    }
    if (typeof slApplyDomHiddenOrder === 'function') slApplyDomHiddenOrder(true)
  } catch (e) { /* ignore */ }
}

/* ---------- modal helpers (reuse the library modal shell) ---------- */
function famCloseRestore() { try { if (window.__v && window.__v.focus) { var f = document.querySelector('.screen .focus') || document.querySelector('.screen [data-f]'); if (f) window.__v.focus(f) } } catch (e) { /* ignore */ } }
function famModalFocus(dlg, selector) {
  setTimeout(function () {
    try {
      var el = (selector && dlg.querySelector(selector)) || dlg.querySelector('[data-f]')
      if (el && window.__v && window.__v.focus) window.__v.focus(el)
    } catch (e) { /* ignore */ }
  }, 40)
}
function famPromptText(title, subtitle, initial, maxLen, onSave) {
  slOpenModal(function (dlg) {
    var value = String(initial || '')
    maxLen = maxLen || 32
    dlg.innerHTML =
      '<h3>' + scEsc(famTr(title)) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div>' +
      '<input class="vs-lib-dlginput" id="famTextInput" type="text" maxlength="' + maxLen + '" autocomplete="off" spellcheck="false" placeholder="' + scEsc(famTr('Name')) + '">' +
      slOskHtml('famtext') +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famTextCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famTextSave">' + scEsc(famTr('Save')) + '</div></div>'
    var input = dlg.querySelector('#famTextInput')
    input.value = value
    function sync() { if (input.value !== value) input.value = value; try { famI18nApply(dlg) } catch (e) { /* ignore */ } }
    function save() {
      var v = String(value || '').trim()
      if (!v) { toast(famTr('Enter a name first')); return }
      slCloseModal(false); onSave(v.slice(0, maxLen))
    }
    input.addEventListener('input', function () { value = input.value })
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); save() } ev.stopPropagation() })
    dlg.querySelector('#famTextCancel').addEventListener('click', function () { slCloseModal() })
    dlg.querySelector('#famTextSave').addEventListener('click', save)
    $$('[data-slk]', dlg).forEach(function (key) {
      key.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        var k = key.getAttribute('data-slk')
        if (k === 'space') value += ' '
        else if (k === 'del') value = value.slice(0, -1)
        else if (k === 'clear') value = ''
        else value += k
        value = String(value).slice(0, maxLen); sync()
      })
    })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    if (isTV) famModalFocus(dlg, '.vs-lib-osk [data-f]')
    else setTimeout(function () { try { input.focus(); input.select() } catch (e) { /* ignore */ } }, 40)
  })
}
function famPromptPin(title, subtitle, onOk) {
  slOpenModal(function (dlg) {
    var value = ''
    dlg.innerHTML =
      '<h3>' + scEsc(famTr(title || 'Enter parent PIN')) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div>' +
      '<div class="vs-fam-pinbox" id="famPinBox">····</div>' +
      '<div class="vs-fam-pad">' +
        ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(function (d) { return '<div class="vs-fam-padkey" data-f role="button" data-fampad="' + d + '">' + d + '</div>' }).join('') +
        '<div class="vs-fam-padkey wide" data-f role="button" data-fampad="clear">' + scEsc(famTr('Clear')) + '</div>' +
        '<div class="vs-fam-padkey" data-f role="button" data-fampad="0">0</div>' +
        '<div class="vs-fam-padkey wide" data-f role="button" data-fampad="del">⌫</div>' +
      '</div>' +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famPinCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famPinOk">' + scEsc(famTr('OK')) + '</div></div>'
    var box = dlg.querySelector('#famPinBox')
    function sync() { box.textContent = (value + '····').slice(0, 4).replace(/[0-9]/g, '●') }
    function submit() {
      if (value.length !== 4) { toast(famTr('PIN must be 4 digits')); return }
      var pin = value
      slCloseModal(false)
      onOk(pin)
    }
    function press(k) {
      if (k === 'clear') value = ''
      else if (k === 'del') value = value.slice(0, -1)
      else if (/^[0-9]$/.test(k) && value.length < 4) value += k
      sync()
    }
    $$('[data-fampad]', dlg).forEach(function (b) { b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); press(b.getAttribute('data-fampad')) }) })
    dlg.querySelector('#famPinCancel').addEventListener('click', function () { slCloseModal() })
    dlg.querySelector('#famPinOk').addEventListener('click', submit)
    var keyHandler = function (ev) {
      if (!slModal) { document.removeEventListener('keydown', keyHandler, true); return }
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); slCloseModal(); return }
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopImmediatePropagation(); submit(); return }
      if (ev.key === 'Backspace') { ev.preventDefault(); ev.stopImmediatePropagation(); press('del'); return }
      if (ev.key === 'Delete') { ev.preventDefault(); ev.stopImmediatePropagation(); press('clear'); return }
      if (/^[0-9]$/.test(ev.key)) { ev.preventDefault(); ev.stopImmediatePropagation(); press(ev.key) }
    }
    document.addEventListener('keydown', keyHandler, true)
    if (slModal) slModal.__cleanup = function () { document.removeEventListener('keydown', keyHandler, true) }
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '[data-fampad="1"]')
  })
}
function famConfirm(title, subtitle, okLabel, onOk) {
  slOpenModal(function (dlg) {
    dlg.innerHTML =
      '<h3>' + scEsc(famTr(title)) + '</h3>' +
      '<div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div>' +
      '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famConfirmCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famConfirmOk">' + scEsc(famTr(okLabel || 'OK')) + '</div></div>'
    dlg.querySelector('#famConfirmCancel').addEventListener('click', function () { slCloseModal() })
    dlg.querySelector('#famConfirmOk').addEventListener('click', function () { slCloseModal(false); onOk() })
    try { famI18nApply(dlg) } catch (e) { /* ignore */ }
    famModalFocus(dlg, '#famConfirmOk')
  })
}
function famRequirePin(title, subtitle, onOk) {
  if (!famHasPin()) { onOk(); return }
  famPromptPin(title, subtitle, function (pin) {
    if (!famVerifyPin(pin)) { toast(famTr('Incorrect PIN')); setTimeout(function () { famRequirePin(title, subtitle, onOk) }, 260); return }
    onOk()
  })
}
function famPromptNewPin(onDone) {
  famPromptPin('Set PIN', 'Set a 4-digit parent PIN', function (pin1) {
    famPromptPin('Confirm PIN', '', function (pin2) {
      if (pin1 !== pin2) { toast(famTr('PINs do not match')); setTimeout(function () { famPromptNewPin(onDone) }, 260); return }
      famSetPin(pin1); toast(famTr('PIN set'))
      if (onDone) onDone()
    })
  })
}
function famSetupPinFlow(onDone) {
  if (famHasPin()) famRequirePin('Enter parent PIN', '', function () { famPromptNewPin(onDone) })
  else famPromptNewPin(onDone)
}

/* ---------- profile switching ---------- */
function famSwitchProfile(id) {
  var target = null
  for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].id === id) target = famStore.profiles[i]
  if (!target || target.id === famStore.activeId) return
  var fromKids = famActiveKind() === 'kids' && target.kind !== 'kids'
  if (fromKids && famHasPin()) {
    famRequirePin('PIN required to leave Kids Mode', '', function () { famDoSwitch(id) })
    return
  }
  famDoSwitch(id)
}
function famDoSwitch(id) {
  var cur = famActiveProfile()
  var target = null
  for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].id === id) target = famStore.profiles[i]
  if (!target) return
  if (cur) { cur.compiled = famCaptureCompiled(); cur.library = famCaptureLibrary() }
  famStore.activeId = target.id
  famSaveStore()
  famApplyCompiled(target.compiled || {})
  try { if (window.__luciferLibrary && typeof window.__luciferLibrary.replace === 'function') window.__luciferLibrary.replace(target.library || famEmptyLibrary()) } catch (e) { /* ignore */ }
  toast(famTr('Profile switched') + ': ' + target.name)
  setTimeout(function () { try { location.reload() } catch (e) { /* ignore */ } }, 140)
}
function famCreateProfile(name, kind, copyCurrent) {
  var cur = famActiveProfile()
  if (cur) { cur.compiled = famCaptureCompiled(); cur.library = famCaptureLibrary() }
  var p = famMakeProfile(famNewId('p'), name, kind, false)
  if (copyCurrent && kind !== 'kids') { p.compiled = famCaptureCompiled(); p.library = famCaptureLibrary() }
  else { p.compiled = {}; p.library = famEmptyLibrary() }
  famStore.profiles.push(p); famSaveStore()
  return p
}
function famDeleteProfile(id) {
  if (id === famStore.activeId) return false
  if (famStore.profiles.length <= 1) return false
  famStore.profiles = famStore.profiles.filter(function (p) { return p.id !== id })
  famSaveStore(); return true
}
function famKindLabel(kind) {
  if (kind === 'kids') return famTr('Kids')
  if (kind === 'family') return famTr('Family')
  return famTr('Personal')
}
function famSummary() {
  var p = famActiveProfile(); if (!p) return ''
  var kind = famKindLabel(p.kind)
  var parts = p.name === kind ? [p.name] : [p.name, kind]
  if (p.kind === 'kids') parts.push(famTr('Kids Mode active'))
  else if (famStore.parentalEnabled) parts.push(famTr('Parental lock') + ' ' + famTr('On'))
  return parts.join(' · ')
}

/* ---------- multi-select category / source picker ---------- */
function famMultiPick(title, subtitle, options, selected, onDone) {
  slOpenModal(function (dlg) {
    var chosen = {}
    ;(selected || []).forEach(function (v) { chosen[v] = true })
    function render(focusVal) {
      var html = '<h3>' + scEsc(famTr(title)) + '</h3><div class="vs-lib-dlgsub">' + scEsc(famTr(subtitle || '')) + '</div><div class="vs-fam-mpicklist">'
      for (var i = 0; i < options.length; i++) {
        var o = options[i]
        html += '<div class="vs-fam-mpickrow' + (chosen[o.value] ? ' on' : '') + '" data-f role="button" data-fammp="' + scEsc(o.value) + '">' +
          '<span class="vs-fam-tick">' + (chosen[o.value] ? '✓' : '○') + '</span><span class="vs-fam-mpickname">' + scEsc(o.label) + '</span>' +
          (o.hint ? '<span class="vs-fam-mpickhint">' + scEsc(o.hint) + '</span>' : '') + '</div>'
      }
      html += '</div><div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famMpCancel">' + scEsc(famTr('Cancel')) + '</div><div class="vs-lib-btn primary" data-f role="button" id="famMpDone">' + scEsc(famTr('Done')) + '</div></div>'
      dlg.innerHTML = html
      $$('[data-fammp]', dlg).forEach(function (row) {
        row.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation()
          var v = row.getAttribute('data-fammp')
          if (chosen[v]) delete chosen[v]; else chosen[v] = true
          render(v)
        })
      })
      dlg.querySelector('#famMpCancel').addEventListener('click', function () { slCloseModal() })
      dlg.querySelector('#famMpDone').addEventListener('click', function () {
        var out = options.filter(function (o) { return chosen[o.value] }).map(function (o) { return o.value })
        slCloseModal(false); onDone(out)
      })
      try { famI18nApply(dlg) } catch (e) { /* ignore */ }
      famModalFocus(dlg, focusVal != null ? '[data-fammp="' + String(focusVal).replace(/"/g, '\\"') + '"]' : '.vs-fam-mpickrow')
    }
    render(null)
  })
}

/* ---------- family screen ---------- */
function famEnsureStyle() {
  try { if (typeof scEnsureStyle === 'function') scEnsureStyle() } catch (e) { /* ignore */ }
  if (document.getElementById('vs-fam-style')) return
  var st = document.createElement('style')
  st.id = 'vs-fam-style'
  st.textContent = [
    '.vs-fam-profiles{display:flex;gap:16px;flex-wrap:wrap;margin:4px 0 16px}',
    '.vs-family-screen,.vs-language-screen{background:var(--bg)!important;color:var(--text);overflow:hidden!important;padding:0!important}',
    'html[data-vs-theme="light"] .vs-fam-card.on{background:rgba(31,111,229,.10);border-color:rgba(31,111,229,.55)}',
    'html[data-vs-theme="light"] .vs-fam-badge{background:rgba(31,111,229,.14);color:#0c4da8}',
    'html[data-vs-theme="light"] .vs-fam-banner{background:rgba(154,95,0,.10);border-color:rgba(154,95,0,.4);color:#7a4b00}',
    '.vs-fam-scroll,.vs-lang-scroll{position:absolute;left:54px;right:54px;top:128px;bottom:0;overflow-y:auto;padding:4px 6px 50px 2px}',
    '.vs-fam-card{width:248px;min-height:164px;border-radius:24px;background:var(--surface2);border:1px solid var(--hair);padding:18px;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:6px;position:relative}',
    '.vs-fam-card.focus,.vs-fam-card:hover{background:#fff;color:#0a0d12;border-color:#fff}',
    '.vs-fam-card.on{border:2px solid #38e8ff;background:rgba(56,232,255,.13)}',
    '.vs-fam-card.on.focus{background:#fff;color:#0a0d12}',
    '.vs-fam-avatar{font-size:40px;line-height:1}',
    '.vs-fam-name{font-size:24px;font-weight:700}',
    '.vs-fam-sub{font-size:14px;color:var(--muted)}',
    '.vs-fam-card.focus .vs-fam-sub{color:#414957}',
    '.vs-fam-badge{position:absolute;right:14px;top:14px;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:5px 10px;border-radius:12px;background:rgba(56,232,255,.2);color:#9ceeff}',
    '.vs-fam-sec{margin-top:22px;background:var(--surface2);border:1px solid var(--hair);border-radius:22px;padding:18px 20px}',
    '.vs-fam-sec h2{margin:0 0 4px;font-size:24px;font-weight:700}',
    '.vs-fam-sec .vs-fam-desc{font-size:15px;color:var(--text2);line-height:1.45;margin-bottom:10px}',
    '.vs-fam-row{display:flex;align-items:center;gap:14px;min-height:62px;padding:8px 12px;border-radius:16px;border:1px solid transparent;cursor:pointer;box-sizing:border-box}',
    '.vs-fam-row.focus,.vs-fam-row:hover{background:#fff;color:#0a0d12}',
    '.vs-fam-row.focus .vs-fam-rowdesc,.vs-fam-row:hover .vs-fam-rowdesc{color:#414957}',
    '.vs-fam-rowmain{flex:1;min-width:0}',
    '.vs-fam-rowlabel{font-size:19px;font-weight:650}',
    '.vs-fam-rowdesc{font-size:14px;color:var(--muted);margin-top:2px}',
    '.vs-fam-rowval{font-size:14px;color:var(--text2);white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis}',
    '.vs-fam-toggle{width:58px;height:32px;border-radius:16px;background:rgba(255,255,255,.16);position:relative;flex:none;box-sizing:border-box}',
    '.vs-fam-toggle.on{background:#38e8ff}',
    '.vs-fam-toggle:after{content:"";position:absolute;top:4px;left:4px;width:24px;height:24px;border-radius:50%;background:#fff;transition:left .15s}',
    '.vs-fam-toggle.on:after{left:30px}',
    '.vs-fam-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}',
    '.vs-fam-kidsbtn{background:linear-gradient(135deg,#f5b83d,#ff8a5c)!important;color:#15100a!important}',
    '.vs-fam-pinbox{height:64px;line-height:64px;text-align:center;font-size:34px;letter-spacing:.35em;border-radius:16px;background:var(--fill);border:1px solid var(--hair);margin:8px 0 14px;color:#38e8ff}',
    '.vs-fam-pad{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:4px 0 16px}',
    '.vs-fam-padkey{width:76px;height:50px;line-height:50px;text-align:center;border-radius:14px;background:var(--fill);border:1px solid var(--hair);font-size:22px;font-weight:700;cursor:pointer}',
    '.vs-fam-padkey.wide{width:110px;font-size:16px}',
    '.vs-fam-padkey.focus,.vs-fam-padkey:hover{background:#fff;color:#0a0d12}',
    '.vs-fam-mpicklist{max-height:480px;overflow-y:auto;margin:6px 0 12px;padding-right:4px}',
    '.vs-fam-mpickrow{display:flex;align-items:center;gap:12px;min-height:48px;padding:6px 12px;border-radius:12px;cursor:pointer;font-size:19px}',
    '.vs-fam-mpickrow.focus,.vs-fam-mpickrow:hover{background:#fff;color:#0a0d12}',
    '.vs-fam-mpickrow.on .vs-fam-tick{color:#38e8ff}',
    '.vs-fam-mpickrow.focus .vs-fam-tick{color:#0a7f99}',
    '.vs-fam-tick{width:26px;font-size:22px;font-weight:700;flex:none;text-align:center}',
    '.vs-fam-mpickname{flex:1;min-width:0}',
    '.vs-fam-mpickhint{font-size:13px;color:var(--muted)}',
    '.vs-fam-banner{border-radius:18px;padding:14px 18px;margin-bottom:18px;font-size:16px;font-weight:600;background:rgba(245,184,61,.16);border:1px solid rgba(245,184,61,.5);color:#ffe2a3}',
    '.vs-lang-card{display:flex;align-items:center;gap:18px;width:100%;min-height:78px;padding:12px 22px;margin-bottom:12px;border-radius:20px;background:var(--surface2);border:1px solid var(--hair);cursor:pointer;box-sizing:border-box}',
    '.vs-lang-card.focus,.vs-lang-card:hover{background:#fff;color:#0a0d12}',
    '.vs-lang-card.on{border:2px solid #38e8ff;background:rgba(56,232,255,.12)}',
    '.vs-lang-native{font-size:28px;font-weight:700;flex:1}',
    '.vs-lang-en{font-size:16px;color:var(--muted)}',
    '.vs-lang-card.focus .vs-lang-en{color:#414957}',
    '.vs-lang-tick{font-size:24px;font-weight:800;color:#38e8ff}',
    'html.vs-kids-mode .vs-fam-card:not(.on):not([data-famact="add"]){opacity:.85}',
  ].join('\n')
  document.head.appendChild(st)
}
function famRenderScreen() {
  if (!famScreenRoot) return
  var p = famActiveProfile(); if (!p) return
  var content = famScreenRoot.querySelector('.vs-fam-content')
  if (!content) return
  var kids = famIsKids()
  var profilesHtml = ''
  famStore.profiles.forEach(function (pr) {
    var active = pr.id === famStore.activeId
    var counts = []
    if (pr.library) {
      var favCount = (pr.library.folders || []).length
      if (favCount) counts.push(favCount + ' ' + famTr(favCount === 1 ? 'folder' : 'folders'))
    }
    profilesHtml += '<div class="vs-fam-card' + (active ? ' on' : '') + '" data-f role="button" data-famact="switch" data-famkey="p_' + scEsc(pr.id) + '" data-famid="' + scEsc(pr.id) + '">' +
      (active ? '<div class="vs-fam-badge">' + scEsc(famTr('Active')) + '</div>' : '') +
      '<div class="vs-fam-avatar">' + scEsc(pr.avatar || '🙂') + '</div>' +
      '<div class="vs-fam-name">' + scEsc(pr.name) + '</div>' +
      '<div class="vs-fam-sub">' + scEsc(famKindLabel(pr.kind)) + (active && pr.kind === 'kids' ? ' · ' + scEsc(famTr('Kids Mode active')) : '') + '</div></div>'
  })
  profilesHtml += '<div class="vs-fam-card" data-f role="button" data-famact="add" data-famkey="add">' +
    '<div class="vs-fam-avatar">＋</div><div class="vs-fam-name">' + scEsc(famTr('Add profile')) + '</div>' +
    '<div class="vs-fam-sub">' + scEsc(famTr('Personal, Family or Kids')) + '</div></div>'
  var catCount = 0, srcCount = 0
  catCount = famStore.lockedCategories.length
  srcCount = famStore.lockedSources.length
  var srcNames = {}
  try { scSourceList().forEach(function (s) { srcNames[s.id] = s.name }) } catch (e) { /* ignore */ }
  var lockCatsLabel = catCount ? famStore.lockedCategories.slice(0, 4).join(', ') + (catCount > 4 ? ' +' + (catCount - 4) : '') : famTr('None')
  var lockSrcLabel = srcCount ? famStore.lockedSources.map(function (id) { return srcNames[id] || id }).slice(0, 4).join(', ') + (srcCount > 4 ? ' +' + (srcCount - 4) : '') : famTr('None')
  var html =
    (kids ? '<div class="vs-fam-banner">' + scEsc(famTr('Kids Mode active')) + ' — ' + scEsc(famTr('adult, locked categories and locked sources are hidden.')) + '</div>' : '') +
    '<div class="vs-fam-profiles">' + profilesHtml + '</div>' +
    '<div class="vs-fam-actions">' +
      '<div class="vs-lib-btn" data-f role="button" data-famact="rename" data-famkey="rename">' + scEsc(famTr('Rename')) + '</div>' +
      (famStore.profiles.length > 1 ? '<div class="vs-lib-btn danger" data-f role="button" data-famact="delete" data-famkey="delete">' + scEsc(famTr('Delete profile')) + '</div>' : '') +
      '<div class="vs-lib-btn primary vs-fam-kidsbtn" data-f role="button" data-famact="kids" data-famkey="kids">' + scEsc(kids ? famTr('Switch profile') : famTr('Use Kids Mode now')) + '</div>' +
    '</div>' +
    '<div class="vs-fam-sec"><h2>' + scEsc(famTr('Parental lock')) + '</h2>' +
      '<div class="vs-fam-desc">' + scEsc(famTr('For children: adult categories, locked categories and locked sources are hidden; leaving Kids Mode asks for the parent PIN.')) + '</div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="toggle-parental" data-famkey="parental"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Enable Parental Lock')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famHasPin() ? famTr('PIN set') : famTr('Set a 4-digit parent PIN first')) + '</div></div><div class="vs-fam-toggle' + (famStore.parentalEnabled ? ' on' : '') + '" data-famkey="parental-t"></div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="pin" data-famkey="pin"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famHasPin() ? famTr('Change PIN') : famTr('Set PIN')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('4-digit PIN')) + '</div></div><div class="vs-fam-rowval">' + scEsc(famHasPin() ? famTr('PIN set') : '') + '</div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="toggle-adult" data-famkey="adult"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Block adult content')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('Extra TV / Movies / Hot categories are treated as adult')) + '</div></div><div class="vs-fam-toggle' + (famStore.lockAdult !== false ? ' on' : '') + '"></div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="cats" data-famkey="cats"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Locked categories')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('Hide chosen channel / VOD categories in Kids Mode')) + '</div></div><div class="vs-fam-rowval">' + scEsc(lockCatsLabel) + '</div></div>' +
      '<div class="vs-fam-row" data-f role="button" data-famact="sources" data-famkey="sources"><div class="vs-fam-rowmain"><div class="vs-fam-rowlabel">' + scEsc(famTr('Locked sources')) + '</div><div class="vs-fam-rowdesc">' + scEsc(famTr('Hide channels from chosen StreamBox / Free TV sources in Kids Mode')) + '</div></div><div class="vs-fam-rowval">' + scEsc(lockSrcLabel) + '</div></div>' +
    '</div>'
  content.innerHTML = html
  try { famI18nApply(content) } catch (e) { /* ignore */ }
  try { var api = window.__vistaarSourceApi; if (api && api.scope) api.scope(content) } catch (e) { /* ignore */ }
  var want = famFocusKey
  famFocusKey = ''
  setTimeout(function () {
    try {
      var f = null
      if (want) f = content.querySelector('[data-famkey="' + want.replace(/"/g, '\\"') + '"]')
      if (!f) f = content.querySelector('.vs-fam-card.on') || content.querySelector('[data-f]')
      if (f && window.__v && window.__v.focus) window.__v.focus(f)
    } catch (e) { /* ignore */ }
  }, 30)
}
function famActivate(el, target) {
  var ev = { preventDefault: function () {}, stopPropagation: function () {} }
  try { el.dispatchEvent(new CustomEvent('fam-activate', { bubbles: false, detail: target })) } catch (e) { /* ignore */ }
  var act = target.getAttribute('data-famact')
  var id = target.getAttribute('data-famid') || ''
  famFocusKey = target.getAttribute('data-famkey') || ''
  if (act === 'switch') { famSwitchProfile(id); return }
  if (act === 'add') {
    famPromptText('New profile name', 'Personal, Family or Kids profile — separate favourites, folders and history.', '', 24, function (name) {
      slOpenModal(function (dlg) {
        var opts = [['personal', 'Personal', 'One viewer · own favourites and history'], ['family', 'Family', 'Shared living-room profile · own favourites and history'], ['kids', 'Kids', 'Restricted profile · adult/locked categories & sources hidden']]
        dlg.innerHTML = '<h3>' + scEsc(famTr('Profile kind')) + '</h3><div class="vs-lib-dlgsub">' + scEsc(name) + '</div>' +
          opts.map(function (o) { return '<div class="vs-fam-mpickrow" data-f role="button" data-famkind="' + o[0] + '"><span class="vs-fam-tick">›</span><span class="vs-fam-mpickname">' + scEsc(famTr(o[1])) + '</span><span class="vs-fam-mpickhint">' + scEsc(famTr(o[2])) + '</span></div>' }).join('') +
          '<div class="vs-lib-dlgactions"><div class="vs-lib-btn" data-f role="button" id="famKindCancel">' + scEsc(famTr('Cancel')) + '</div></div>'
        $$('[data-famkind]', dlg).forEach(function (row) {
          row.addEventListener('click', function (ev2) {
            ev2.preventDefault(); ev2.stopPropagation()
            var kind = row.getAttribute('data-famkind')
            slCloseModal(false)
            famCreateProfile(name, kind, kind !== 'kids')
            toast(famTr('Profile created') + ': ' + name)
            famRenderScreen()
          })
        })
        dlg.querySelector('#famKindCancel').addEventListener('click', function () { slCloseModal() })
        try { famI18nApply(dlg) } catch (e2) { /* ignore */ }
        famModalFocus(dlg, '[data-famkind]')
      })
    })
    return
  }
  if (act === 'rename') {
    var cur = famActiveProfile(); if (!cur) return
    famPromptText('Profile name', '', cur.name, 24, function (name) { cur.name = name; famSaveStore(); famRenderScreen(); toast(famTr('Saved')) })
    return
  }
  if (act === 'delete') {
    var ap = famActiveProfile(); if (!ap) return
    famConfirm('Delete this profile?', ap.name, 'Delete profile', function () {
      if (famDeleteProfile(ap.id)) { toast(famTr('Profile deleted')); famRenderScreen() }
    })
    return
  }
  if (act === 'kids') {
    if (famIsKids()) {
      // focus the next non-kids profile
      var nonKids = famStore.profiles.filter(function (x) { return x.kind !== 'kids' })
      if (nonKids.length) { famRequirePin('Select profile', '', function () { famRenderScreen() }); }
      famFocusKey = 'p_' + (nonKids[0] ? nonKids[0].id : '')
      famRenderScreen()
      return
    }
    var kidsP = null
    for (var i = 0; i < famStore.profiles.length; i++) if (famStore.profiles[i].kind === 'kids') kidsP = famStore.profiles[i]
    if (!kidsP) kidsP = famCreateProfile('Kids', 'kids', false)
    famDoSwitch(kidsP.id)
    return
  }
  if (act === 'toggle-parental') {
    if (!famHasPin()) { famSetupPinFlow(function () { famStore.parentalEnabled = true; famSaveStore(); famRenderScreen(); famApplyDom() }); return }
    famStore.parentalEnabled = !famStore.parentalEnabled; famSaveStore(); famRenderScreen()
    return
  }
  if (act === 'pin') { famSetupPinFlow(function () { famRenderScreen() }); return }
  if (act === 'toggle-adult') { famStore.lockAdult = famStore.lockAdult === false; famSaveStore(); famRenderScreen(); famApplyDom(); return }
  if (act === 'cats') {
    var counts = {}
    try { scBuildMetas().metas.forEach(function (m) { counts[m.category] = (counts[m.category] || 0) + 1 }) } catch (e) { /* ignore */ }
    var cats = Object.keys(counts).sort(function (a, b) { return a.localeCompare(b) })
    var opts = cats.map(function (c) { return { value: c, label: c, hint: counts[c] + ' ' + famTr('channels') } })
    famMultiPick('Locked categories', 'Channels and VOD in these categories are hidden in Kids Mode.', opts, famStore.lockedCategories, function (picked) {
      famStore.lockedCategories = picked; famSaveStore(); famRenderScreen(); famApplyDom()
    })
    return
  }
  if (act === 'sources') {
    var slist = []
    try { slist = scSourceList() } catch (e) { slist = [] }
    var opts2 = slist.map(function (s) { return { value: s.id, label: s.name, hint: s.id } })
    famMultiPick('Locked sources', 'Channels and VOD from these sources are hidden in Kids Mode.', opts2, famStore.lockedSources, function (picked) {
      famStore.lockedSources = picked; famSaveStore(); famRenderScreen(); famApplyDom()
    })
    return
  }
}
function famBindScreen(root) {
  root.addEventListener('click', function (ev) {
    var t = ev.target
    while (t && t !== root) {
      if (t.getAttribute && t.getAttribute('data-famact')) { ev.preventDefault(); ev.stopPropagation(); famActivate(t, t); return }
      t = t.parentNode
    }
  })
  root.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' || ev.key === ' ') {
      var f = document.querySelector('.screen.vs-family-screen .focus')
      if (f && f.getAttribute('data-famact')) { ev.preventDefault(); famActivate(f, f) }
    }
  })
}
function famOpenSettings() {
  var go = function () { try { window.__v.App.go('vsfamily') } catch (e) { /* ignore */ } }
  if (famHasPin()) famRequirePin('Parent PIN required', '', function () { famUnlocked = true; go() })
  else { famUnlocked = true; go() }
}
function familyScreen() {
  famEnsureStyle()
  slCloseModal(false)
  famScreenRoot = document.createElement('div')
  famScreenRoot.className = 'screen vs-family-screen'
  famScreenRoot.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="famBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(famTr('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(famTr('Profiles & Parental Lock')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-fam-scroll"><div class="vs-fam-content"></div></div>'
  famBindScreen(famScreenRoot)
  famScreenRoot.querySelector('#famBack').addEventListener('click', function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } })
  return {
    el: famScreenRoot,
    mount: function () {
      famRenderScreen()
      try { famI18nApply(famScreenRoot) } catch (e) { /* ignore */ }
    },
    unmount: function () { slCloseModal(false); famScreenRoot = null },
    onBack: function () {
      if (slModal) { slCloseModal(); return true }
      try { window.__v.App.go('settings') } catch (e) { /* ignore */ }
      return true
    },
    onKey: function () { return false },
  }
}

/* ---------- language screen ---------- */
function languageScreen() {
  famEnsureStyle()
  slCloseModal(false)
  var root = document.createElement('div')
  root.className = 'screen vs-language-screen'
  root.innerHTML =
    '<div class="vs-lib-head">' +
      '<div class="vs-lib-back" data-f role="button" id="langBack">' + svgIcon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' ' + scEsc(famTr('Back')) + '</div>' +
      '<div class="vs-lib-title">' + scEsc(famTr('UI Language')) + '</div><div class="spacer"></div>' +
    '</div>' +
    '<div class="vs-lang-scroll">' +
      '<div class="vs-fam-desc" style="font-size:17px;color:var(--text2);margin:2px 0 18px">' + scEsc(famTr('Choose the language for menus, dialogs and new feature screens.')) + '</div>' +
      FAM_LANGS.map(function (l) {
        var on = l.id === famI18nLang
        return '<div class="vs-lang-card' + (on ? ' on' : '') + '" data-f role="button" data-lang="' + l.id + '">' +
          '<div class="vs-lang-native">' + scEsc(l.native) + '</div><div class="vs-lang-en">' + scEsc(l.label) + '</div>' +
          '<div class="vs-lang-tick">' + (on ? '✓' : '') + '</div></div>'
      }).join('') +
      '<div style="margin-top:18px;font-size:15px;color:var(--muted);line-height:1.5">' + scEsc(famTr('Menus and controls are translated immediately. Channel names, programme titles and feeds stay in their original language.')) + '</div>' +
    '</div>'
  $$('[data-lang]', root).forEach(function (card) {
    card.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation()
      var id = card.getAttribute('data-lang')
      famI18nSetLang(id)
      try { if (window.__v && window.__v.App) window.__v.App.go('vslanguage') } catch (e) { /* ignore */ }
    })
  })
  // TV-style Enter on the focused language card.
  root.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return
    var f = root.querySelector('.focus[data-lang]')
    if (f) f.click()
  })
  root.querySelector('#langBack').addEventListener('click', function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } })
  return {
    el: root,
    mount: function () {
      setTimeout(function () { try { var f = root.querySelector('.vs-lang-card.on') || root.querySelector('.vs-lang-card'); if (f && window.__v && window.__v.focus) window.__v.focus(f) } catch (e) { /* ignore */ } }, 40)
    },
    unmount: function () {},
    onBack: function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return true },
    onKey: function () { return false },
  }
}

/* ---------- Settings rows ---------- */
function famEnsureSettingsRows() {
  famEnsureStyle()
  var main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-family-screen, .screen.vs-language-screen, .screen.vs-appearance-screen')) return
  var title = String((main.querySelector('h1') || {}).textContent || '').trim()
  if (title !== 'Library') return
  var rowsHost = main.lastElementChild
  if (!rowsHost) return
  var anchor = rowsHost.querySelector('[data-vs-playback-row]') || rowsHost.querySelector('[data-vs-health-row]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  var row = rowsHost.querySelector('[data-vs-family-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-family-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus', 'on')
    ;['data-vs-playback-row', 'data-vs-health-row', 'data-vs-epg-row', 'data-vs-remote-row', 'data-vistaar-sources', 'data-vs-tvpro-row'].forEach(function (a) { row.removeAttribute(a) })
    var label = row.querySelector('.lb'); var desc = row.querySelector('.ds'); var value = ensureRowValue(row, false)
    if (label) label.textContent = 'Profiles & Parental Lock'
    if (desc) desc.textContent = 'Who is watching? Kids Mode, PIN lock, locked categories and sources'
    value.textContent = famSummary()
    row.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); famOpenSettings() })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    var v = ensureRowValue(row, false)
    var next = famSummary()
    if (v.textContent !== next) v.textContent = next
  }
  var lrow = rowsHost.querySelector('[data-vs-language-row]')
  if (!lrow) {
    lrow = anchor.cloneNode(true)
    lrow.setAttribute('data-vs-language-row', '1')
    lrow.setAttribute('data-f', '')
    lrow.classList.remove('focus', 'on')
    ;['data-vs-playback-row', 'data-vs-health-row', 'data-vs-epg-row', 'data-vs-remote-row', 'data-vistaar-sources', 'data-vs-family-row', 'data-vs-tvpro-row'].forEach(function (a) { lrow.removeAttribute(a) })
    var ll = lrow.querySelector('.lb'); var ld = lrow.querySelector('.ds'); var lv = ensureRowValue(lrow, false)
    if (ll) ll.textContent = 'UI Language'
    if (ld) ld.textContent = 'Choose the language for menus, dialogs and new feature screens.'
    lv.textContent = famLangName(famI18nLang)
    lrow.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); try { window.__v.App.go('vslanguage') } catch (e) { /* ignore */ } })
    row.parentNode.insertBefore(lrow, row.nextSibling)
  } else {
    var lv2 = ensureRowValue(lrow, false)
    var ln = famLangName(famI18nLang)
    if (lv2.textContent !== ln) lv2.textContent = ln
  }
  try { famI18nApply(row) } catch (e) { /* ignore */ }
  try { famI18nApply(lrow) } catch (e) { /* ignore */ }
}
function famRefreshSettingsRows() {
  try { famEnsureSettingsRows() } catch (e) { /* ignore */ }
}

/* ---------- playback guard + DOM apply ---------- */
function famInstallGuard() {
  var app = window.__v && window.__v.App
  if (!app || app.__vsFamilyGuard) return
  var orig = app.go
  app.go = function (name, params) {
    if (name === 'player' && params && params.id) {
      var id = String(params.id)
      var blocked = false
      try {
        if (famIsKids()) {
          var metas = scBuildMetas().metas
          for (var i = 0; i < metas.length; i++) if (metas[i].id === id && metas[i].blocked) { blocked = true; break }
        }
      } catch (e) { /* ignore */ }
      if (blocked && !famAllowOnce[id]) {
        famRequirePin('Blocked by Parental Lock', 'PIN required to watch this channel', function () {
          famAllowOnce[id] = Date.now()
          try { orig.call(app, name, params) } catch (e) { /* ignore */ }
        })
        return
      }
    }
    return orig.apply(this, arguments)
  }
  app.__vsFamilyGuard = true
}
var famSourceApiWrapped = false
function famTick() {
  try { famApplyDom() } catch (e) { /* ignore */ }
  try {
    var api = window.__vistaarSourceApi
    if (api && typeof api.open === 'function' && !api.__vsFamilyWrapped) {
      var origOpen = api.open
      api.open = function (after) {
        if (famIsKids()) {
          famRequirePin('Parent PIN required', '', function () { origOpen.call(api, after) })
          return
        }
        return origOpen.call(api, after)
      }
      api.__vsFamilyWrapped = true
    }
  } catch (e) { /* ignore */ }
}

/* ---------- init + registration ---------- */
famInitStore()
famInstallI18nObserver()
try { document.documentElement.setAttribute('lang', famI18nLang === 'en' ? 'en' : famI18nLang) } catch (e) { /* ignore */ }
try {
  whenApp(function () {
    var app = window.__v && window.__v.App
    if (!app) return
    if (!app.__vsFamilyRegistered) {
      app.register('vsfamily', familyScreen)
      app.register('vslanguage', languageScreen)
      app.__vsFamilyRegistered = true
    }
    famInstallGuard()
  })
} catch (e) { /* ignore */ }
setInterval(function () { try { famTick() } catch (e) { /* ignore */ } }, 1300)
setTimeout(famTick, 500)

window.__luciferI18n = {
  lang: function () { return famI18nLang },
  langs: FAM_LANGS.slice(),
  t: famTr,
  setLang: famI18nSetLang,
  apply: famI18nApply,
  onChange: function (cb) {
    if (typeof cb !== 'function') return function () {}
    var handler = function (ev) { try { cb((ev && ev.detail && ev.detail.lang) || famI18nLang) } catch (e) { /* ignore */ } }
    document.addEventListener('lucifer-lang-change', handler)
    return function () { document.removeEventListener('lucifer-lang-change', handler) }
  },
}

window.__luciferFamily = {
  store: function () { return JSON.parse(JSON.stringify(famStore)) },
  active: function () { var p = famActiveProfile(); return p ? { id: p.id, name: p.name, kind: p.kind, avatar: p.avatar } : null },
  isKids: famIsKids,
  hasPin: famHasPin,
  verifyPin: famVerifyPin,
  setPin: function (pin) { famSetPin(String(pin)); return true },
  clearPin: function () { famStore.pinHash = ''; famStore.pinSalt = ''; famStore.parentalEnabled = false; famSaveStore(); return true },
  isBlockedParts: famIsBlockedParts,
  blockedMetaIds: famBlockedMetaIds,
  switchProfile: famSwitchProfile,
  createProfile: function (name, kind, copy) { var p = famCreateProfile(name, kind, !!copy); famRenderScreen(); return p.id },
  deleteProfile: function (id) { var ok = famDeleteProfile(id); famRenderScreen(); return ok },
  setParental: function (next) { famStore.parentalEnabled = !!next; famSaveStore(); famRenderScreen() },
  setLockAdult: function (next) { famStore.lockAdult = !!next; famSaveStore(); famRenderScreen(); famApplyDom() },
  setLockedCategories: function (arr) { famStore.lockedCategories = (arr || []).map(String); famSaveStore(); famRenderScreen(); famApplyDom() },
  setLockedSources: function (arr) { famStore.lockedSources = (arr || []).map(String); famSaveStore(); famRenderScreen(); famApplyDom() },
  openFamily: famOpenSettings,
  applyDom: famApplyDom,
  ensureSettingsRows: famEnsureSettingsRows,
  refreshSettingsRows: famRefreshSettingsRows,
  _test: {
    summary: famSummary,
    openPin: function (title, cb) { famPromptPin(title || 'Enter parent PIN', '', cb) },
    pinSetDirect: function (pin) { famSetPin(pin); return famStore.pinHash },
  },
}
