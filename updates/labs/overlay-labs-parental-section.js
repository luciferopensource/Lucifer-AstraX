/* LUCIFER_LABS_PARENTAL_BEGIN */
/* Lucifer Labs - Parental Superpowers (bedtime auto-lock, daily screen-time limit, weekly viewing report,
 * one-tap Kids Mode) + Sleep Timer 2.0 (fixed time / movie end / channel off + gentle fade). */
;(function () {
  var C = window.__labsCore, LABS = window.__luciferLabs
  if (!C || !LABS) return
  var el = C.el, esc = C.esc, svg = C.svg

  /* ================================================================== *
   *  PARENTAL SUPERPOWERS
   * ================================================================== */
  var P_KEY = 'lucifer.parental.v1', U_KEY = 'lucifer.usage.v1'
  var pcfg = { bedtimeOn: false, bedtime: '21:00', limitOn: false, limitMin: 120 }
  var usage = { days: {}, extra: {}, bedUnlock: {} }
  var BED_PRESETS = ['20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00', '23:30', '00:00']
  var LIMIT_PRESETS = [30, 45, 60, 90, 120, 180, 240]
  try {
    var pr = JSON.parse(localStorage.getItem(P_KEY) || '{}')
    if (pr && typeof pr === 'object') {
      if (typeof pr.bedtimeOn === 'boolean') pcfg.bedtimeOn = pr.bedtimeOn
      if (typeof pr.limitOn === 'boolean') pcfg.limitOn = pr.limitOn
      if (typeof pr.bedtime === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(pr.bedtime)) pcfg.bedtime = normTime(pr.bedtime)
      if (isFinite(Number(pr.limitMin))) pcfg.limitMin = C.clamp(Math.round(Number(pr.limitMin)), 5, 720)
    }
  } catch (e) { /* ignore */ }
  try {
    var ur = JSON.parse(localStorage.getItem(U_KEY) || '{}')
    if (ur && typeof ur === 'object') {
      if (ur.days && typeof ur.days === 'object') {
        Object.keys(ur.days).forEach(function (k) {
          var d = ur.days[k]; if (!d || typeof d !== 'object') return
          var day = { sec: Math.max(0, Number(d.sec) || 0), channels: {} }
          if (d.channels && typeof d.channels === 'object') Object.keys(d.channels).forEach(function (n) { day.channels[n] = Math.max(0, Number(d.channels[n]) || 0) })
          usage.days[k] = day
        })
      }
      if (ur.extra && typeof ur.extra === 'object') usage.extra = ur.extra
      if (ur.bedUnlock && typeof ur.bedUnlock === 'object') usage.bedUnlock = ur.bedUnlock
    }
  } catch (e) { /* ignore */ }
  function savePcfg() { try { localStorage.setItem(P_KEY, JSON.stringify(pcfg)) } catch (e) { /* ignore */ } }
  function saveUsage() { try { localStorage.setItem(U_KEY, JSON.stringify(usage)) } catch (e) { /* ignore */ } }
  function normTime(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return ''; var h = Number(m[1]), mi = Number(m[2]); if (h > 23 || mi > 59) return ''; return C.pad2(h) + ':' + C.pad2(mi) }
  function fam() { try { return window.__luciferFamily || null } catch (e) { return null } }
  function hasPin() { try { return !!(fam() && fam().hasPin()) } catch (e) { return false } }
  function verifyPin(pin) { try { return !!(fam() && fam().verifyPin(String(pin == null ? '' : pin))) } catch (e) { return false } }
  function setPin(pin) {
    pin = String(pin == null ? '' : pin).trim()
    if (!/^\d{4}$/.test(pin)) return { ok: false, error: 'bad_pin' }
    var f = fam(); if (!f) return { ok: false, error: 'family_unavailable' }
    try { f.setPin(pin); return { ok: true } } catch (e) { return { ok: false, error: 'set_failed' } }
  }
  function parentCfg() { return JSON.parse(JSON.stringify(pcfg)) }
  function setParentConfig(partial) {
    if (!partial || typeof partial !== 'object') return { ok: false, error: 'bad_config' }
    var next = JSON.parse(JSON.stringify(pcfg))
    if ('bedtimeOn' in partial) {
      if (!!partial.bedtimeOn && !hasPin()) return { ok: false, error: 'pin_required' }
      next.bedtimeOn = !!partial.bedtimeOn
    }
    if ('bedtime' in partial) {
      var t = normTime(partial.bedtime)
      if (!t) return { ok: false, error: 'bad_time' }
      next.bedtime = t
    }
    if ('limitOn' in partial) {
      if (!!partial.limitOn && !hasPin()) return { ok: false, error: 'pin_required' }
      next.limitOn = !!partial.limitOn
    }
    if ('limitMin' in partial) {
      var n = Number(partial.limitMin); if (!isFinite(n)) return { ok: false, error: 'bad_limit' }
      next.limitMin = C.clamp(Math.round(n), 5, 720)
    }
    pcfg = next
    savePcfg()
    updateParentalReport()
    if (parentRoot) renderParentalScreen()
    C.refreshSettingsRows()
    return { ok: true, config: parentCfg() }
  }
  function daySec(key) { var d = usage.days[key]; return d ? Math.max(0, Number(d.sec) || 0) : 0 }
  function addUsage(seconds, key, channel) {
    var sec = Math.max(0, Number(seconds) || 0)
    key = key || C.dayKey(new Date())
    if (!usage.days[key]) usage.days[key] = { sec: 0, channels: {} }
    usage.days[key].sec = Math.max(0, (Number(usage.days[key].sec) || 0) + sec)
    if (channel) usage.days[key].channels[channel] = Math.max(0, (Number(usage.days[key].channels[channel]) || 0) + sec)
    saveUsage()
    updateParentalReport()
    return { key: key, sec: usage.days[key].sec, min: usage.days[key].sec / 60 }
  }
  function weekReport(when) {
    var base = when ? new Date(when) : new Date()
    var labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    var days = [], total = 0, chans = {}
    for (var i = 6; i >= 0; i--) {
      var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i)
      var key = C.dayKey(d)
      var rec = usage.days[key] || { sec: 0, channels: {} }
      var sec = Math.max(0, Math.round(Number(rec.sec) || 0))
      total += sec
      if (rec.channels) Object.keys(rec.channels).forEach(function (n) { chans[n] = (chans[n] || 0) + (Number(rec.channels[n]) || 0) })
      days.push({ key: key, label: labels[d.getDay()], date: C.pad2(d.getDate()) + '/' + C.pad2(d.getMonth() + 1), sec: sec, min: Math.round(sec / 60), today: i === 0 })
    }
    var top = Object.keys(chans).map(function (n) { return { name: n, sec: Math.round(chans[n]), min: Math.round(chans[n] / 60) } }).sort(function (a, b) { return b.sec - a.sec }).slice(0, 5)
    return { days: days, totalSec: total, totalMin: Math.round(total / 60), avgSec: Math.round(total / 7), avgMin: Math.round(total / 7 / 60), topChannels: top, hasData: total > 0 }
  }
  function reportHtml(when) {
    var r = weekReport(when)
    var maxMin = 1
    r.days.forEach(function (d) { if (d.min > maxMin) maxMin = d.min })
    return '<div class="vs-lab-desc">Last 7 days · ' + (r.hasData ? r.days.filter(function (d) { return d.sec > 0 }).length + ' active day(s)' : 'no viewing recorded yet') + '</div>' +
      '<div class="vs-parent-bars">' + r.days.map(function (d) {
        var pct = Math.max(4, Math.round(d.min / maxMin * 100))
        return '<div class="vs-parent-barcol' + (d.today ? ' today' : '') + '" data-day="' + esc(d.key) + '" data-min="' + d.min + '">' +
          '<div class="vs-parent-barmin">' + (d.min > 0 ? d.min + 'm' : '—') + '</div>' +
          '<div class="vs-parent-bar" style="height:' + pct + '%"></div>' +
          '<div class="vs-parent-barlbl">' + (d.today ? 'Today' : esc(d.label)) + '</div></div>'
      }).join('') + '</div>' +
      '<div class="vs-parent-stats">' +
        '<div class="vs-parent-stat"><b>' + esc(C.fmtDur(r.totalSec)) + '</b><span>This week total</span></div>' +
        '<div class="vs-parent-stat"><b>' + esc(C.fmtDur(r.avgSec)) + '</b><span>Daily average</span></div>' +
        '<div class="vs-parent-stat"><b>' + esc(C.fmtDur((r.topChannels[0] || {}).sec || 0)) + '</b><span>' + esc((r.topChannels[0] || {}).name ? 'Top: ' + r.topChannels[0].name : 'Top channel') + '</span></div>' +
      '</div>' +
      (r.topChannels.length > 1 ? '<div class="vs-lab-desc" style="margin-top:10px">Top channels: ' + r.topChannels.map(function (x) { return esc(x.name) + ' (' + esc(C.fmtDur(x.sec)) + ')' }).join(' · ') + '</div>' : '')
  }
  function updateParentalReport() {
    if (!parentRoot) return
    var box = parentRoot.querySelector('#vsParentReport')
    if (box) box.innerHTML = reportHtml()
  }

  /* ---------------- Lock overlay + PIN pad ---------------- */
  var lock = { locked: false, reason: '', pinBuf: '', nightKey: '', el: null }
  var parentRoot = null, parentFocusKey = ''
  function lockTitle(r) { return r === 'bedtime' ? 'Bedtime ho gaya 🌙' : (r === 'limit' ? 'Aaj ka screen time khatam ho gaya ⏰' : 'Parental Lock 🔒') }
  function lockSub(r) { return r === 'bedtime' ? 'Ab sone ka time hai. Parent PIN daal kar unlock karein.' : (r === 'limit' ? 'Daily limit poori ho gayi. Parent PIN se 30 minute extra lein.' : 'Parent PIN daal kar unlock karein.') }
  function lockEmoji(r) { return r === 'bedtime' ? '🌙' : (r === 'limit' ? '⏰' : '🔒') }
  function updateLockDisp() {
    var d = document.getElementById('vsParentPinDisp')
    if (!d) return
    var s = ''
    for (var i = 0; i < 4; i++) s += i < lock.pinBuf.length ? '●' : '·'
    d.textContent = s
  }
  function setLockMsg(msg) { var m = document.getElementById('vsParentPinMsg'); if (m) m.textContent = String(msg || '') }
  function closeOtherOverlays() {
    try { if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen && window.__luciferQuickGuide.isOpen()) window.__luciferQuickGuide.close({ navigating: true }) } catch (e) { /* ignore */ }
    try { if (window.__luciferCopilot && window.__luciferCopilot.isOpen && window.__luciferCopilot.isOpen()) window.__luciferCopilot.close() } catch (e) { /* ignore */ }
    try { if (window.__luciferMultiview && window.__luciferMultiview.isOpen && window.__luciferMultiview.isOpen()) window.__luciferMultiview.close() } catch (e) { /* ignore */ }
    try { if (window.__luciferChameleon && window.__luciferChameleon.isAmbientOpen && window.__luciferChameleon.isAmbientOpen()) window.__luciferChameleon.closeAmbient() } catch (e) { /* ignore */ }
    try { if (window.__luciferTuner && window.__luciferTuner.isOpen && window.__luciferTuner.isOpen()) window.__luciferTuner.closeKeypad() } catch (e) { /* ignore */ }
    try { if (window.__luciferSleep2 && window.__luciferSleep2.cancel) window.__luciferSleep2.cancel(true) } catch (e) { /* ignore */ }
    try { C.modalIds().forEach(function (id) { C.closeModal(id) }) } catch (e) { /* ignore */ }
  }
  function buildLockOverlay() {
    var old = document.getElementById('vsParentLock')
    if (old && old.parentNode) old.parentNode.removeChild(old)
    var root = document.createElement('div')
    root.className = 'vs-parent-lock dlg-bg'
    root.id = 'vsParentLock'
    root.setAttribute('data-parent-lock', lock.reason)
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    var keys = ''
    var rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['clear', '0', 'ok']]
    rows.forEach(function (r) { r.forEach(function (k) {
      var lbl = k === 'clear' ? 'Clear' : (k === 'ok' ? 'OK' : k)
      keys += '<div class="vs-lab-btn' + (k === 'ok' ? ' primary' : '') + '" data-f role="button" data-parent-key="' + k + '" data-parent-knum="' + k + '">' + lbl + '</div>'
    }) })
    root.innerHTML =
      '<div class="vs-parent-lock-card"><div class="vs-parent-lock-emoji">' + lockEmoji(lock.reason) + '</div>' +
      '<h2>' + esc(lockTitle(lock.reason)) + '</h2><p>' + esc(lockSub(lock.reason)) + '</p>' +
      '<div class="vs-parent-pin-disp" id="vsParentPinDisp">····</div><div class="vs-parent-pin-msg" id="vsParentPinMsg"></div>' +
      '<div class="vs-parent-keys">' + keys + '</div></div>'
    ;(document.body || document.documentElement).appendChild(root)
    lock.el = root
    root.addEventListener('click', function (ev) {
      var t = ev.target
      while (t && t !== root) {
        if (t.getAttribute && t.getAttribute('data-parent-knum')) {
          ev.preventDefault(); ev.stopPropagation()
          var k = t.getAttribute('data-parent-knum')
          if (k === 'clear') { lock.pinBuf = ''; setLockMsg(''); updateLockDisp() }
          else if (k === 'ok') { if (lock.pinBuf.length === 4) attemptLockUnlock(lock.pinBuf); else setLockMsg('4-digit PIN daalein') }
          else lockAddDigit(Number(k))
          return
        }
        t = t.parentNode
      }
    })
    updateLockDisp()
    setTimeout(function () { try { C.focusEl(root.querySelector('[data-parent-knum="1"]')) } catch (e) { /* ignore */ } }, 30)
  }
  function lockAddDigit(d) {
    if (!lock.locked || lock.pinBuf.length >= 4) return
    lock.pinBuf += String(d)
    setLockMsg('')
    updateLockDisp()
    if (lock.pinBuf.length === 4) attemptLockUnlock(lock.pinBuf)
  }
  function attemptLockUnlock(pin) {
    var r = unlockWithPin(pin)
    if (!r.ok) {
      lock.pinBuf = ''
      updateLockDisp()
      setLockMsg('Galat PIN — dobara try karein')
    }
  }
  function lockNow(reason, nightKey) {
    if (lock.locked) return lockState()
    if (!hasPin()) return { locked: false, error: 'pin_required' }
    closeOtherOverlays()
    try { document.querySelectorAll('video').forEach(function (v) { try { v.pause() } catch (e) { /* ignore */ } }) } catch (e) { /* ignore */ }
    lock.locked = true; lock.reason = reason || 'manual'; lock.pinBuf = ''; lock.nightKey = nightKey || ''
    buildLockOverlay()
    C.refreshSettingsRows()
    return lockState()
  }
  function unlockWithPin(pin) {
    if (!lock.locked) return { ok: true, already: true }
    if (!verifyPin(String(pin == null ? '' : pin).trim())) return { ok: false, error: 'wrong_pin' }
    var now = new Date(), today = C.dayKey(now)
    if (lock.reason === 'bedtime') usage.bedUnlock[lock.nightKey || today] = true
    else if (lock.reason === 'limit') usage.extra[today] = (Number(usage.extra[today]) || 0) + 30
    saveUsage()
    var root = lock.el || document.getElementById('vsParentLock')
    if (root && root.parentNode) root.parentNode.removeChild(root)
    var wasReason = lock.reason
    lock.locked = false; lock.reason = ''; lock.pinBuf = ''; lock.el = null; lock.nightKey = ''
    try { window.dispatchEvent(new CustomEvent('lucifer-parental-unlocked', { detail: { reason: wasReason } })) } catch (e) { /* ignore */ }
    if (parentRoot) renderParentalScreen()
    C.refreshSettingsRows()
    return { ok: true, reason: wasReason, extraMin: wasReason === 'limit' ? 30 : 0 }
  }
  function bedtimeOccurrence(now) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(pcfg.bedtime)
    if (!m) return null
    var bedMin = Number(m[1]) * 60 + Number(m[2])
    var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    var todayBed = new Date(todayStart.getTime() + bedMin * 60000)
    if (now.getTime() >= todayBed.getTime()) return { at: todayBed.getTime(), key: C.dayKey(now) }
    if (now.getHours() < 6) {
      var yStart = new Date(todayStart.getTime() - 86400000)
      var yBed = new Date(yStart.getTime() + bedMin * 60000)
      if (yBed.getTime() <= now.getTime()) return { at: yBed.getTime(), key: C.dayKey(yStart) }
    }
    return { at: todayBed.getTime(), key: C.dayKey(now) }
  }
  function checkNow(when) {
    var now = when != null ? new Date(when) : new Date()
    if (lock.locked) return lockState()
    if (!hasPin()) return lockState()
    if (pcfg.bedtimeOn) {
      var occ = bedtimeOccurrence(now)
      if (occ && occ.at <= now.getTime() && !usage.bedUnlock[occ.key]) {
        lockNow('bedtime', occ.key)
        return lockState()
      }
    }
    if (pcfg.limitOn) {
      var today = C.dayKey(now)
      var eff = (Number(pcfg.limitMin) + Number(usage.extra[today] || 0)) * 60
      if (daySec(today) >= eff) {
        lockNow('limit')
        return lockState()
      }
    }
    return lockState()
  }
  function lockState() { return { locked: !!lock.locked, reason: lock.reason || '', pinLength: lock.pinBuf ? lock.pinBuf.length : 0 } }
  function parentalSummary() {
    if (lock.locked) return 'Locked · ' + (lock.reason || 'parental')
    var parts = []
    if (pcfg.bedtimeOn) parts.push('Bedtime ' + pcfg.bedtime)
    if (pcfg.limitOn) parts.push('Limit ' + C.fmtDur(pcfg.limitMin * 60))
    parts.push('Today ' + C.fmtDur(daySec(C.dayKey(new Date()))))
    return parts.join(' · ')
  }
  function switchNonKids() {
    var f = fam(); if (!f) return false
    var st = f.store(); var target = null
    ;(st.profiles || []).forEach(function (p) { if (!target && p.kind !== 'kids') target = p })
    if (!target) { C.toast('Koi non-Kids profile nahi mila'); return false }
    // Family's switchProfile asks for the parent PIN (when leaving Kids Mode) and reloads the UI.
    f.switchProfile(target.id)
    return true
  }
  function enterKids() {
    var f = fam(); if (!f) return false
    var st = f.store(); var kids = null
    ;(st.profiles || []).forEach(function (p) { if (p.kind === 'kids') kids = p })
    if (!kids) { var id = f.createProfile('Kids', 'kids', false); kids = { id: id } }
    f.switchProfile(kids.id)
    if (parentRoot) renderParentalScreen('kids')
    C.refreshSettingsRows()
    C.toast('Kids Mode ON — one tap')
    return true
  }
  function toggleKids() {
    var f = fam(); if (!f) { C.toast('Family profiles load nahi hue'); return false }
    if (!f.isKids()) return enterKids()
    return switchNonKids()
  }

  /* ---------------- PIN modals + screen ---------------- */
  function digitsOnlyInput(inp) {
    inp.addEventListener('input', function () { var v = String(inp.value || '').replace(/\D/g, '').slice(0, 4); if (inp.value !== v) inp.value = v })
  }
  function openSetPinModal() {
    var needCur = hasPin()
    var html = '<h3>' + (needCur ? 'Change Parent PIN' : 'Set Parent PIN') + '</h3><div class="vs-lab-lead">4-digit PIN bedtime/screen-time unlock aur Kids Mode se bahar nikalne ke liye. Sirf aap yaad rakhein.</div>' +
      (needCur ? '<div class="vs-lab-desc">Current PIN</div><input class="vs-lab-input" id="vsPinCur" type="password" inputmode="numeric" maxlength="4" autocomplete="off" style="margin-bottom:10px">' : '') +
      '<div class="vs-lab-desc">New 4-digit PIN</div><input class="vs-lab-input" id="vsPinNew" type="password" inputmode="numeric" maxlength="4" autocomplete="off">' +
      '<div class="vs-parent-pin-msg" id="vsPinMsg" style="min-height:22px;margin-top:8px;color:#ffb3c1;font-size:13px"></div>' +
      '<div class="vs-lab-btnrow"><div class="vs-lab-btn primary" data-f id="vsPinSave">Save PIN</div><div class="vs-lab-btn" data-f id="vsPinCancel">Cancel</div></div>'
    var bg = C.openModal('parent-pin', '', html)
    var cur = bg.querySelector('#vsPinCur'), nw = bg.querySelector('#vsPinNew'), msg = bg.querySelector('#vsPinMsg')
    digitsOnlyInput(nw); if (cur) digitsOnlyInput(cur)
    function save() {
      if (cur && !verifyPin(cur.value)) { msg.textContent = 'Current PIN galat hai'; try { cur.focus() } catch (e) { /* ignore */ } return }
      var n = String(nw.value || '').trim()
      if (!/^\d{4}$/.test(n)) { msg.textContent = 'Naya 4-digit PIN daalein'; try { nw.focus() } catch (e) { /* ignore */ } return }
      var r = setPin(n); if (!r.ok) { msg.textContent = 'PIN save nahi hua'; return }
      C.closeModal('parent-pin'); C.toast('Parent PIN set'); if (parentRoot) renderParentalScreen('pin'); C.refreshSettingsRows()
    }
    bg.querySelector('#vsPinSave').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); save() })
    bg.querySelector('#vsPinCancel').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); C.closeModal('parent-pin') })
    ;[nw, cur].forEach(function (inp) { if (inp) inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); save() } ev.stopPropagation() }) })
    setTimeout(function () { try { (cur || nw).focus() } catch (e) { /* ignore */ } }, 80)
  }
  function openVerifyModal(title, onOk) {
    var html = '<h3>' + esc(title || 'Parent PIN') + '</h3><div class="vs-lab-lead">Parent PIN daal kar confirm karein.</div>' +
      '<input class="vs-lab-input" id="vsPinOne" type="password" inputmode="numeric" maxlength="4" autocomplete="off">' +
      '<div class="vs-parent-pin-msg" id="vsPinMsg" style="min-height:22px;margin-top:8px;color:#ffb3c1;font-size:13px"></div>' +
      '<div class="vs-lab-btnrow"><div class="vs-lab-btn primary" data-f id="vsPinGo">Unlock</div><div class="vs-lab-btn" data-f id="vsPinCancel">Cancel</div></div>'
    var bg = C.openModal('parent-verify', '', html)
    var inp = bg.querySelector('#vsPinOne'), msg = bg.querySelector('#vsPinMsg')
    digitsOnlyInput(inp)
    function go() {
      if (!verifyPin(inp.value)) { msg.textContent = 'Galat PIN'; inp.value = ''; try { inp.focus() } catch (e) { /* ignore */ } return }
      C.closeModal('parent-verify'); if (typeof onOk === 'function') onOk()
    }
    bg.querySelector('#vsPinGo').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); go() })
    bg.querySelector('#vsPinCancel').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); C.closeModal('parent-verify') })
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); go() } ev.stopPropagation() })
    setTimeout(function () { try { inp.focus() } catch (e) { /* ignore */ } }, 80)
  }
  function rowHtml(act, key, label, desc, value, toggleOn, extra) {
    var valueHtml = value != null ? '<div class="vs-lab-rowval">' + esc(value) + '</div>' : ''
    var toggle = toggleOn != null ? '<div class="vs-lab-toggle' + (toggleOn ? ' on' : '') + '"></div>' : ''
    return '<div class="vs-lab-row" data-f role="button" data-parent-act="' + esc(act) + '" data-parent-key="' + esc(key) + '">' +
      '<div class="vs-lab-rowmain"><div class="vs-lab-rowlabel">' + esc(label) + '</div>' + (desc ? '<div class="vs-lab-rowdesc">' + esc(desc) + '</div>' : '') + '</div>' + valueHtml + toggle + (extra || '') + '</div>'
  }
  function renderParentalScreen(keepKey) {
    if (!parentRoot) return
    var host = parentRoot.querySelector('.vs-lab-content'); if (!host) return
    var foc = parentRoot.querySelector('[data-parent-key].focus,.vs-lab-back.focus')
    var cur = keepKey || (foc && foc.getAttribute('data-parent-key')) || ''
    var kids = false; try { kids = !!(fam() && fam().isKids()) } catch (e) { /* ignore */ }
    var today = C.dayKey(new Date())
    var todaySec = daySec(today)
    var limitEff = (Number(pcfg.limitMin) + Number(usage.extra[today] || 0)) * 60
    var html = ''
    html += '<div class="vs-lab-sec"><h2>One-tap Kids Mode <small>SAFE</small></h2><div class="vs-lab-desc">Ek tap me Kids profile — adult/locked categories aur sources hide ho jaate hain. Wapas aane ke liye Parent PIN chahiye.</div>' +
      rowHtml('kids', 'kids', 'Kids Mode', kids ? 'Abhi ON hai · tap karke Parent PIN se exit karein' : 'Abhi OFF hai · tap karke turant Kids Mode on karein', kids ? 'ON · Tap to exit' : 'OFF · One tap ON', !!kids) + '</div>'
    html += '<div class="vs-lab-sec"><h2>Parent PIN <small>SECURITY</small></h2><div class="vs-lab-desc">4-digit PIN. Bedtime auto-lock, screen-time limit aur Kids Mode exit isi se unlock hote hain.</div>' +
      rowHtml('pin', 'pin', 'Parent PIN', hasPin() ? 'PIN set hai — badalne ke liye tap karein' : 'Abhi PIN set nahi hai — pehle set karein', hasPin() ? 'Set · Change' : 'Not set · Set now') + '</div>'
    html += '<div class="vs-lab-sec"><h2>Bedtime auto-lock <small>NIGHT</small></h2><div class="vs-lab-desc">Har raat set time par playback pause + lock screen. Parent PIN daalne tak koi video nahi chalega.</div>' +
      rowHtml('toggle-bedtime', 'bedtime', 'Bedtime auto-lock', 'Raat ko is time par auto-lock (parent PIN se unlock)', null, pcfg.bedtimeOn) +
      rowHtml('cycle-bedtime', 'bedtime-time', 'Bedtime', 'OK se next time chunein', pcfg.bedtime) + '</div>'
    html += '<div class="vs-lab-sec"><h2>Daily screen-time limit <small>LIMIT</small></h2><div class="vs-lab-desc">Aaj ka total watching time (player chalu hone par count hota hai). Limit poori hote hi lock; parent PIN se +30 min extra milte hain.</div>' +
      rowHtml('toggle-limit', 'limit', 'Daily screen-time limit', 'Aaj: ' + C.fmtDur(todaySec) + ' / ' + C.fmtDur(limitEff) + (Number(usage.extra[today] || 0) ? ' (+' + usage.extra[today] + 'm extra)' : ''), null, pcfg.limitOn) +
      rowHtml('cycle-limit', 'limit-time', 'Daily limit', 'OK se next limit chunein', C.fmtDur(pcfg.limitMin * 60)) + '</div>'
    html += '<div class="vs-lab-sec"><h2>Weekly viewing report <small>7 DAYS</small></h2><div id="vsParentReport">' + reportHtml() + '</div>' +
      '<div class="vs-lab-btnrow"><div class="vs-lab-btn" data-f role="button" data-parent-act="refresh-report" data-parent-key="refresh-report">Refresh report</div></div></div>'
    html += '<div class="vs-lab-sec"><h2>Quick actions</h2><div class="vs-lab-desc">Manual lock turant test karne ke liye, ya settings me wapas jaane ke liye.</div>' +
      '<div class="vs-lab-btnrow"><div class="vs-lab-btn danger" data-f role="button" data-parent-act="lock-now" data-parent-key="lock-now">Lock now</div>' +
      '<div class="vs-lab-btn" data-f role="button" data-parent-act="open-family" data-parent-key="open-family">Profiles &amp; Parental Lock</div></div></div>'
    host.innerHTML = html
    if (cur) { var t = host.querySelector('[data-parent-key="' + cur.replace(/"/g, '') + '"]'); if (t) setTimeout(function () { C.focusEl(t) }, 20) }
  }
  function parentalScreen() {
    C.ensureStyle()
    parentRoot = document.createElement('div')
    parentRoot.className = 'screen vs-lab-screen vs-parental-screen'
    parentRoot.innerHTML =
      '<div class="vs-lab-head"><div class="vs-lab-back" data-f role="button" data-parent-nav="back">' + svg('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z', 22) + ' Settings</div>' +
      '<div class="vs-lab-title">Parental Superpowers</div><div class="vs-lab-tag">FAMILY</div><div class="vs-lab-ver">Bedtime · Screen time · Report · Kids</div></div>' +
      '<div class="vs-lab-scroll"><div class="vs-lab-content"></div></div>'
    parentRoot.addEventListener('click', function (ev) {
      var t = ev.target
      while (t && t !== parentRoot) {
        if (t.getAttribute) {
          if (t.getAttribute('data-parent-nav') === 'back') { ev.preventDefault(); ev.stopPropagation(); try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return }
          if (t.getAttribute('data-parent-act')) {
            ev.preventDefault(); ev.stopPropagation()
            var act = t.getAttribute('data-parent-act'), key = t.getAttribute('data-parent-key') || ''
            parentFocusKey = key
            if (act === 'toggle-bedtime') {
              var r1 = setParentConfig({ bedtimeOn: !pcfg.bedtimeOn })
              if (!r1.ok) C.toast(r1.error === 'pin_required' ? 'Pehle Parent PIN set karein' : 'Bedtime save nahi hua')
              else C.toast('Bedtime auto-lock: ' + (pcfg.bedtimeOn ? 'On · ' + pcfg.bedtime : 'Off'))
              renderParentalScreen(key)
            } else if (act === 'cycle-bedtime') {
              var bi = BED_PRESETS.indexOf(pcfg.bedtime); var nb = BED_PRESETS[(bi + 1) % BED_PRESETS.length]
              setParentConfig({ bedtime: nb }); C.toast('Bedtime: ' + nb); renderParentalScreen(key)
            } else if (act === 'toggle-limit') {
              var r2 = setParentConfig({ limitOn: !pcfg.limitOn })
              if (!r2.ok) C.toast(r2.error === 'pin_required' ? 'Pehle Parent PIN set karein' : 'Limit save nahi hua')
              else C.toast('Screen-time limit: ' + (pcfg.limitOn ? 'On · ' + C.fmtDur(pcfg.limitMin * 60) : 'Off'))
              renderParentalScreen(key)
            } else if (act === 'cycle-limit') {
              var li = LIMIT_PRESETS.indexOf(Number(pcfg.limitMin)); var nm = LIMIT_PRESETS[(li + 1) % LIMIT_PRESETS.length]
              setParentConfig({ limitMin: nm }); C.toast('Daily limit: ' + C.fmtDur(nm * 60)); renderParentalScreen(key)
            } else if (act === 'kids') {
              toggleKids()
            } else if (act === 'pin') {
              openSetPinModal()
            } else if (act === 'refresh-report') {
              updateParentalReport(); C.toast('Weekly report refreshed')
            } else if (act === 'lock-now') {
              if (!hasPin()) C.toast('Pehle Parent PIN set karein'); else lockNow('manual')
            } else if (act === 'open-family') {
              try { window.__v.App.go('vsfamily') } catch (e) { /* ignore */ }
            }
            return
          }
        }
        t = t.parentNode
      }
    })
    return {
      el: parentRoot,
      mount: function () { renderParentalScreen('kids'); setTimeout(function () { var f = parentRoot && parentRoot.querySelector('[data-parent-key="kids"]'); if (f) C.focusEl(f) }, 40) },
      unmount: function () { parentRoot = null },
      onBack: function () { try { window.__v.App.go('settings') } catch (e) { /* ignore */ } return true },
      onKey: function () { return false },
    }
  }
  function openParental() { try { window.__v.App.go('vsparental') } catch (e) { /* ignore */ } }
  C.whenApp(function (app) {
    if (!app.__labsParentalRegistered) { app.register('vsparental', parentalScreen); app.__labsParentalRegistered = true }
  })
  // Lock-mode key handling: digits fill the PIN, Backspace deletes, Enter/OK checks; everything else is swallowed.
  window.addEventListener('keydown', function (ev) {
    if (!lock.locked) return
    var k = String(ev.key || ''), code = Number(ev.keyCode || ev.which || 0)
    try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
    if (k === 'Backspace' || k === 'Delete' || code === 8 || code === 46) { lock.pinBuf = lock.pinBuf.slice(0, -1); setLockMsg(''); updateLockDisp(); return }
    if (k === 'Enter' || code === 13 || code === 23 || code === 66) { if (lock.pinBuf.length === 4) attemptLockUnlock(lock.pinBuf); else setLockMsg('4-digit PIN daalein'); return }
    var d = -1
    if (code >= 48 && code <= 57) d = code - 48
    else if (code >= 96 && code <= 105) d = code - 96
    else if (/^[0-9]$/.test(k)) d = Number(k)
    if (d >= 0) lockAddDigit(d)
  }, true)
  window.addEventListener('keyup', function (ev) {
    if (!lock.locked) return
    try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
  }, true)

  /* usage tracking ticker */
  var lastTick = Date.now(), lastCheck = 0, lastSave = 0
  C.onTick(function () {
    var now = Date.now()
    var dt = (now - lastTick) / 1000
    lastTick = now
    if (dt <= 0 || dt > 3) dt = 0
    if (!lock.locked && dt > 0) {
      var vid = document.querySelector('.screen.player video')
      var app = window.__v && window.__v.App
      if (vid && app && app.name === 'player' && !vid.paused && !vid.ended && vid.readyState >= 2) {
        var ch = C.currentChannel()
        var name = ch && ch.name ? String(ch.name) : 'Live TV'
        addUsage(dt, C.dayKey(new Date(now)), name)
        if (now - lastSave > 2000) { lastSave = now; saveUsage() }
      }
    }
    if (now - lastCheck > 1000) { lastCheck = now; try { checkNow(new Date(now)) } catch (e) { /* ignore */ } }
  })

  window.__luciferParental = {
    open: openParental,
    summary: parentalSummary,
    config: parentCfg,
    setConfig: setParentConfig,
    hasPin: hasPin,
    setPin: setPin,
    verifyPin: verifyPin,
    isLocked: function () { return !!lock.locked },
    lockState: lockState,
    lockNow: function (reason) { return lockNow(reason || 'manual') },
    unlock: unlockWithPin,
    unlockWithPin: unlockWithPin,
    checkNow: checkNow,
    usage: function () { return JSON.parse(JSON.stringify(usage)) },
    addUsage: addUsage,
    today: function (when) { var k = C.dayKey(when ? new Date(when) : new Date()); return { key: k, sec: daySec(k), min: Math.round(daySec(k) / 60), extraMin: Number(usage.extra[k] || 0) } },
    weekReport: weekReport,
    kidsOn: function () { try { return !!(fam() && fam().isKids()) } catch (e) { return false } },
    toggleKids: toggleKids,
    enterKids: enterKids,
    exitKids: function () { return switchNonKids() },
    _test: {
      bedtimeOccurrence: function (when) { return bedtimeOccurrence(when ? new Date(when) : new Date()) },
      parseTime: normTime,
      setUsageRaw: function (key, sec, channels) { usage.days[key] = { sec: Number(sec) || 0, channels: channels || {} }; saveUsage(); updateParentalReport() },
      resetUsage: function () { usage = { days: {}, extra: {}, bedUnlock: {} }; saveUsage(); if (parentRoot) renderParentalScreen(); return true },
      tickNow: function () { lastTick = Date.now() - 1000; if (parentRoot) updateParentalReport(); return true },
    },
  }
  LABS.parental = window.__luciferParental

  /* ================================================================== *
   *  SLEEP TIMER 2.0
   * ================================================================== */
  var S_KEY = 'lucifer.sleep2.v1'
  var sleep = { mode: 'off', active: false, phase: 'idle', endsAt: 0, minutes: 0, fadeMs: 6000, startedFadeAt: 0, fadeFromVol: 1, reason: '', epgEndAt: 0, _now: null, _fakeNow: null }
  try {
    var sr = JSON.parse(localStorage.getItem(S_KEY) || '{}')
    if (sr && typeof sr === 'object' && isFinite(Number(sr.fadeMs))) sleep.fadeMs = C.clamp(Math.round(Number(sr.fadeMs)), 500, 20000)
  } catch (e) { /* ignore */ }
  function saveSleepPrefs() { try { localStorage.setItem(S_KEY, JSON.stringify({ fadeMs: sleep.fadeMs })) } catch (e) { /* ignore */ } }
  function sleepNow() { return sleep._fakeNow != null ? Number(sleep._fakeNow) : Date.now() }
  function sleepVideo() { return document.querySelector('.screen.player video') || document.querySelector('.screen video') || null }
  function findBannerHost() { return document.querySelector('.screen') || document.body || document.documentElement }
  function clearOldSleep() {
    try {
      var pb = window.__luciferPlayback
      if (pb && typeof pb.prefs === 'function' && typeof pb.setPrefs === 'function') {
        var p = pb.prefs()
        if (p && p.sleepAt) { p.sleepAt = 0; pb.setPrefs(p) }
      }
    } catch (e) { /* ignore */ }
  }
  function removeSleepEl(id) { var e = document.getElementById(id); if (e && e.parentNode) e.parentNode.removeChild(e) }
  function ensureBadge() {
    var b = document.getElementById('vsSleepBadge')
    if (!b) {
      b = el('div', 'vs-sleep-badge'); b.id = 'vsSleepBadge'
      findBannerHost().appendChild(b)
    }
    return b
  }
  function badgeText() {
    if (sleep.phase === 'fading') return '🌙 Fading out…'
    if (!sleep.active) return ''
    var now = sleepNow()
    if (sleep.mode === 'fixed') { var left = Math.max(0, sleep.endsAt - now); var mins = Math.max(1, Math.ceil(left / 60000)); var secs = Math.max(0, Math.ceil(left / 1000)); return '🛏 Sleep · ' + (left < 60000 ? secs + 's' : mins + 'm') }
    if (sleep.mode === 'end_video') return '🎬 Movie khatam hote hi off'
    if (sleep.mode === 'end_channel') return '📺 Channel band hote hi off'
    return ''
  }
  function updateSleepUi() {
    var txt = badgeText()
    var b = document.getElementById('vsSleepBadge')
    if (txt) { b = ensureBadge(); if (b.textContent !== txt) b.textContent = txt; b.style.display = '' }
    else if (b && b.parentNode) b.parentNode.removeChild(b)
    try {
      var btns = document.querySelectorAll('.screen.player .vs-pb-hudbtn')
      for (var i = 0; i < btns.length; i++) {
        var sp = btns[i].querySelector('.vs-pb-lbl')
        if (sp && /^Sleep/.test(String(sp.textContent || ''))) {
          var lbl = 'Sleep'
          if (sleep.phase === 'fading') lbl = 'Sleep…'
          else if (sleep.active) {
            lbl = sleep.mode === 'fixed' ? 'Sleep ' + Math.max(1, Math.ceil(Math.max(0, sleep.endsAt - sleepNow()) / 60000)) + 'm' : (sleep.mode === 'end_video' ? 'Sleep · movie end' : 'Sleep · channel end')
          }
          if (sp.textContent !== lbl) sp.textContent = lbl
        }
      }
    } catch (e) { /* ignore */ }
  }
  function sleepSummary() {
    if (sleep.phase === 'fading') return 'Fading out…'
    if (sleep.phase === 'done') return 'Off · good night'
    if (!sleep.active) return 'Off'
    if (sleep.mode === 'fixed') return 'Fixed · ' + Math.max(1, Math.ceil(Math.max(0, sleep.endsAt - sleepNow()) / 60000)) + ' min left'
    if (sleep.mode === 'end_video') return 'Movie khatam hone par'
    if (sleep.mode === 'end_channel') return 'Channel band hone par'
    return 'On'
  }
  function sleepState() {
    return {
      mode: sleep.mode, active: sleep.active, phase: sleep.phase, minutes: sleep.minutes, endsAt: sleep.endsAt,
      remainingMs: sleep.mode === 'fixed' && sleep.active ? Math.max(0, sleep.endsAt - sleepNow()) : 0,
      fadeMs: sleep.fadeMs, reason: sleep.reason, label: sleepSummary(), now: sleepNow(),
    }
  }
  function removeFadeOverlay() { removeSleepEl('vsSleepFade') }
  function removeOffOverlay() { removeSleepEl('vsSleepOff') }
  function startFade(reason) {
    if (sleep.phase === 'fading' || sleep.phase === 'done') return sleepState()
    sleep.phase = 'fading'; sleep.active = false; sleep.reason = reason || 'timer'; sleep.startedFadeAt = sleepNow()
    var v = sleepVideo()
    sleep.fadeFromVol = v && isFinite(v.volume) ? v.volume : 1
    clearOldSleep()
    removeOffOverlay()
    var f = document.getElementById('vsSleepFade')
    if (!f) { f = el('div', 'vs-sleep-fade'); f.id = 'vsSleepFade'; (document.body || document.documentElement).appendChild(f) }
    f.style.opacity = '0'
    C.toast('Good night — gentle fade shuru 🌙')
    updateSleepUi()
    return sleepState()
  }
  function fadeStep() {
    if (sleep.phase !== 'fading') return
    var p = C.clamp((sleepNow() - sleep.startedFadeAt) / Math.max(1, sleep.fadeMs), 0, 1)
    var v = sleepVideo()
    if (v) { try { v.volume = Math.max(0, Math.min(1, sleep.fadeFromVol * (1 - p))) } catch (e) { /* ignore */ } }
    var f = document.getElementById('vsSleepFade')
    if (f) f.style.opacity = String(p)
    if (p >= 1) finishFade()
  }
  function finishFade() {
    if (sleep.phase !== 'fading') return sleepState()
    var v = sleepVideo()
    if (v) { try { v.pause() } catch (e) { /* ignore */ } }
    sleep.phase = 'done'; sleep.reason = sleep.reason || 'timer'
    removeFadeOverlay()
    removeOffOverlay()
    var off = el('div', 'vs-sleep-off'); off.id = 'vsSleepOff'
    off.innerHTML = '<b>🌙 Good night</b><span>TV off · Sleep timer complete — OK / Back / click se wapas</span>'
    off.addEventListener('click', function () { wakeSleep() })
    ;(document.body || document.documentElement).appendChild(off)
    updateSleepUi()
    return sleepState()
  }
  function wakeSleep() {
    removeOffOverlay(); removeFadeOverlay()
    var v = sleepVideo()
    if (v && sleep.fadeFromVol != null) { try { v.volume = C.clamp(sleep.fadeFromVol, 0, 1) } catch (e) { /* ignore */ } }
    sleep.mode = 'off'; sleep.active = false; sleep.phase = 'idle'; sleep.endsAt = 0; sleep.minutes = 0; sleep.startedFadeAt = 0; sleep.reason = ''; sleep.epgEndAt = 0
    updateSleepUi(); if (C.modals.sleep2) renderSleepModal()
    return sleepState()
  }
  function cancelSleep(silent) {
    removeOffOverlay(); removeFadeOverlay()
    var v = sleepVideo()
    if (sleep.phase === 'fading' && v && sleep.fadeFromVol != null) { try { v.volume = C.clamp(sleep.fadeFromVol, 0, 1) } catch (e) { /* ignore */ } }
    sleep.mode = 'off'; sleep.active = false; sleep.phase = 'idle'; sleep.endsAt = 0; sleep.minutes = 0; sleep.startedFadeAt = 0; sleep.reason = ''; sleep.epgEndAt = 0
    updateSleepUi(); if (C.modals.sleep2) renderSleepModal()
    if (!silent) C.toast('Sleep timer off')
    return sleepState()
  }
  function setFixed(min, msOverride) {
    if (!LABS.getConfig().sleep2) { C.toast('Sleep Timer 2.0 Lucifer Labs me off hai'); return null }
    var m = Number(min)
    if (!msOverride && (!isFinite(m) || m <= 0)) return cancelSleep()
    clearOldSleep()
    sleep.mode = 'fixed'; sleep.active = true; sleep.phase = 'waiting'; sleep.reason = ''; sleep.epgEndAt = 0
    sleep.minutes = msOverride ? Math.max(0.02, Math.round(msOverride / 600)) : m
    sleep.endsAt = sleepNow() + (msOverride || m * 60000)
    sleep.startedFadeAt = 0
    removeFadeOverlay(); removeOffOverlay()
    updateSleepUi()
    C.toast(msOverride ? 'Sleep timer set' : 'Sleep timer: ' + m + ' min — gentle fade ke saath')
    if (C.modals.sleep2) renderSleepModal('fixed:' + min)
    C.refreshSettingsRows()
    return sleepState()
  }
  function setSleepMode(mode) {
    if (!LABS.getConfig().sleep2) { C.toast('Sleep Timer 2.0 Lucifer Labs me off hai'); return null }
    if (mode === 'off') return cancelSleep()
    if (mode !== 'end_video' && mode !== 'end_channel') return null
    clearOldSleep()
    sleep.mode = mode; sleep.active = true; sleep.phase = 'waiting'; sleep.endsAt = 0; sleep.epgEndAt = 0; sleep.minutes = 0; sleep.startedFadeAt = 0; sleep.reason = ''
    if (mode === 'end_channel') {
      var ch = C.currentChannel()
      if (ch) { try { var t = window.__luciferTuner; var nn = t && t.nowNext ? t.nowNext(ch.id) : null; if (nn && nn.now && nn.now.end && nn.now.end > sleepNow() + 1500) { sleep.epgEndAt = nn.now.end; sleep.endsAt = nn.now.end } } catch (e) { /* ignore */ } }
    }
    removeFadeOverlay(); removeOffOverlay()
    updateSleepUi()
    C.toast(mode === 'end_video' ? 'Movie khatam hote hi TV off (gentle fade)' : 'Channel band hote hi TV off (gentle fade)')
    if (C.modals.sleep2) renderSleepModal(mode)
    C.refreshSettingsRows()
    return sleepState()
  }
  function setSleepFade(ms) {
    sleep.fadeMs = C.clamp(Math.round(Number(ms) || 6000), 500, 20000)
    saveSleepPrefs()
    if (C.modals.sleep2) renderSleepModal('fade')
    C.toast('Gentle fade: ' + (sleep.fadeMs / 1000) + 's')
    return sleep.fadeMs
  }
  function onVideoEnded() { if (sleep.active && (sleep.mode === 'end_video' || sleep.mode === 'end_channel')) startFade('video_ended') }
  function attachVideoHooks() {
    try {
      var vs = document.querySelectorAll('video')
      for (var i = 0; i < vs.length; i++) {
        var v = vs[i]
        if (v.__labsSleepHooked) continue
        v.__labsSleepHooked = true
        v.addEventListener('ended', onVideoEnded)
      }
    } catch (e) { /* ignore */ }
  }
  var sleepWasInPlayer = false, lastBadgeAt = 0
  function sleepTick() {
    attachVideoHooks()
    var now = sleepNow()
    var app = window.__v && window.__v.App
    var inPlayer = !!(app && app.name === 'player') || !!document.querySelector('.screen.player')
    if (sleep.active && sleepWasInPlayer && !inPlayer) {
      if (sleep.mode === 'end_channel') startFade('channel_closed')
      else if (sleep.mode === 'end_video') {
        var hadMode = sleep.mode
        cancelSleep(true)
        if (hadMode === 'end_video' && !C.parentalLocked()) C.toast('Sleep timer cancelled — player band ho gaya')
      }
    }
    sleepWasInPlayer = inPlayer
    if (sleep.active && sleep.mode === 'fixed' && now >= sleep.endsAt) startFade('fixed')
    if (sleep.active && sleep.mode === 'end_channel' && sleep.endsAt && now >= sleep.endsAt) startFade('programme_end')
    if (sleep.active) {
      var v = sleepVideo()
      if (v && v.ended) onVideoEnded()
    }
    if (sleep.phase === 'fading') fadeStep()
    if (now - lastBadgeAt > 500) { lastBadgeAt = now; updateSleepUi() }
  }
  // Wake from the black "TV off" screen with OK / Back / Space / click.
  window.addEventListener('keydown', function (ev) {
    if (sleep.phase !== 'done') return
    var k = String(ev.key || ''), c = Number(ev.keyCode || ev.which || 0)
    if (C.isBackKey(ev) || k === 'Enter' || c === 13 || c === 23 || k === ' ' || c === 32) {
      try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
      wakeSleep()
    }
  }, true)
  // Intercept the existing Sleep HUD button (Playback overlay) so it opens Sleep Timer 2.0.
  window.addEventListener('click', function (ev) {
    if (!LABS.getConfig().sleep2) return
    var t = ev.target
    while (t && t !== document) {
      if (t.classList && t.classList.contains('vs-pb-hudbtn') && /sleep/i.test(String(t.textContent || ''))) {
        try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation() } catch (e) { /* ignore */ }
        openSleep2()
        return
      }
      t = t.parentNode
    }
  }, true)

  function sleepModalHtml() {
    var st = sleepState()
    var is = function (m) { return st.mode === m && (st.active || st.phase === 'fading') }
    return '<h3>Sleep Timer 2.0</h3><div class="vs-lab-lead">Fixed time, “movie khatam hone par” ya “channel band hone par TV off” — gentle fade ke saath. Status: <b>' + esc(st.label) + '</b></div>' +
      '<div class="vs-sleep-opts">' +
        '<div class="vs-sleep-opt' + (is('fixed') ? ' on' : '') + '" data-f role="button" data-sleep-opt="fixed" data-sleep-key="opt:fixed"><b>Fixed time</b><span>Set minutes ke baad gentle fade + TV off</span></div>' +
        '<div class="vs-sleep-opt' + (is('end_video') ? ' on' : '') + '" data-f role="button" data-sleep-opt="end_video" data-sleep-key="opt:end_video"><b>Movie khatam hone par</b><span>Video end hote hi fade + TV off</span></div>' +
        '<div class="vs-sleep-opt' + (is('end_channel') ? ' on' : '') + '" data-f role="button" data-sleep-opt="end_channel" data-sleep-key="opt:end_channel"><b>Channel band hone par</b><span>Channel/stream band ya live programme khatam hote hi TV off</span></div>' +
      '</div>' +
      '<div class="vs-lab-desc">Fixed minutes</div><div class="vs-sleep-chips">' + [15, 30, 45, 60, 90].map(function (m) {
        return '<div class="vs-sleep-chipbtn" data-f role="button" data-sleep-min="' + m + '" data-sleep-key="min:' + m + '">' + m + ' min</div>'
      }).join('') + '</div>' +
      '<div class="vs-lab-desc" style="margin-top:8px">Gentle fade</div><div class="vs-sleep-chips">' + [3000, 6000, 10000].map(function (ms) {
        return '<div class="vs-sleep-chipbtn" data-f role="button" data-sleep-fade="' + ms + '" data-sleep-key="fade:' + ms + '">' + (ms / 1000) + ' sec' + (sleep.fadeMs === ms ? ' ✓' : '') + '</div>'
      }).join('') + '</div>' +
      '<div class="vs-lab-btnrow">' +
        (st.active || st.phase === 'fading' ? '<div class="vs-lab-btn danger" data-f role="button" data-sleep-act="cancel" data-sleep-key="cancel">Cancel timer</div>' : '') +
        '<div class="vs-lab-btn" data-f role="button" data-sleep-act="close" data-sleep-key="close">Done</div></div>'
  }
  function bindSleepModal() {
    var bg = C.modals.sleep2 && C.modals.sleep2.bg
    if (!bg || bg.__labsSleepBound) return
    bg.__labsSleepBound = true
    bg.addEventListener('click', function (ev) {
      var t = ev.target
      while (t && t !== bg) {
        if (t.getAttribute) {
          var opt = t.getAttribute('data-sleep-opt')
          if (opt) { ev.preventDefault(); ev.stopPropagation(); if (opt === 'fixed') { setFixed(sleep.minutes || 30) } else setSleepMode(opt); return }
          if (t.getAttribute('data-sleep-min')) { ev.preventDefault(); ev.stopPropagation(); setFixed(Number(t.getAttribute('data-sleep-min'))); return }
          if (t.getAttribute('data-sleep-fade')) { ev.preventDefault(); ev.stopPropagation(); setSleepFade(Number(t.getAttribute('data-sleep-fade'))); return }
          var act = t.getAttribute('data-sleep-act')
          if (act === 'cancel') { ev.preventDefault(); ev.stopPropagation(); cancelSleep(); return }
          if (act === 'close') { ev.preventDefault(); ev.stopPropagation(); C.closeModal('sleep2'); return }
        }
        t = t.parentNode
      }
    })
  }
  function renderSleepModal(focusKey) {
    C.openModal('sleep2', '', sleepModalHtml())
    bindSleepModal()
    if (focusKey) {
      setTimeout(function () {
        var bg = C.modals.sleep2 && C.modals.sleep2.bg; if (!bg) return
        var t = bg.querySelector('[data-sleep-key="' + focusKey + '"]') || bg.querySelector('.vs-sleep-opt')
        if (t) C.focusEl(t)
      }, 30)
    }
  }
  function openSleep2() {
    if (!LABS.getConfig().sleep2) { C.blockedToast('Sleep Timer 2.0'); return }
    if (C.parentalLocked()) return
    try { if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen && window.__luciferQuickGuide.isOpen()) window.__luciferQuickGuide.close({ navigate: true }) } catch (e) { /* ignore */ }
    clearOldSleep()
    renderSleepModal()
  }
  C.onTick(function () { try { sleepTick() } catch (e) { /* ignore */ } })

  window.__luciferSleep2 = {
    open: openSleep2,
    close: function () { C.closeModal('sleep2') },
    state: sleepState,
    summary: sleepSummary,
    setFixed: setFixed,
    setMode: setSleepMode,
    setFade: setSleepFade,
    cancel: cancelSleep,
    trigger: function (reason) { return startFade(reason || 'manual') },
    wake: wakeSleep,
    _test: {
      setNow: function (ms) { sleep._fakeNow = ms == null ? null : Number(ms) },
      advance: function (ms) { var base = sleepNow(); sleep._fakeNow = base + Number(ms || 0); fadeStep(); sleepTick(); return sleepState() },
      setFixedMs: function (ms) { return setFixed(0, Number(ms) || 1000) },
      tick: sleepTick,
      fadeStep: fadeStep,
      finishFade: finishFade,
      fadeOverlay: function () { var e = document.getElementById('vsSleepFade'); return e ? { opacity: Number(e.style.opacity || 0) } : null },
      offOverlay: function () { return !!document.getElementById('vsSleepOff') },
      badge: function () { var b = document.getElementById('vsSleepBadge'); return b ? b.textContent : '' },
      video: sleepVideo,
      clearOldSleep: clearOldSleep,
    },
  }
  LABS.sleep = window.__luciferSleep2
})();
/* LUCIFER_LABS_PARENTAL_END */
