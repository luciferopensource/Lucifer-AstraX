/* ------------------------------------------------------------------ *
 *  Next-Gen #10 — Parental & Profiles 2.0
 *  Per-profile PIN gate on switching, per-profile category locks,
 *  kids mode shortcuts and bedtime / daily-limit schedule controls on
 *  top of the existing Family + Parental modules.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferProfiles2) return
  var NS = 'profiles2'
  var store = NG.load(NS, { pins: {}, locks: {} })
  if (!store.pins || typeof store.pins !== 'object') store.pins = {}
  if (!store.locks || typeof store.locks !== 'object') store.locks = {}
  var stats = { switches: 0, pinChecks: 0, pinRejected: 0, lockChanges: 0, scheduleChanges: 0 }
  var lastApplied = { pid: '', sig: '' }
  var CATS = ['Adult', 'Movies', 'Music', 'News', 'Sports', 'Kids', 'Entertainment', 'Devotional', 'Other']
  function save() { NG.save(NS, store) }
  function fam() { return window.__luciferFamily || null }
  function par() { return window.__luciferParental || null }
  function active() { try { return fam() && fam().active ? fam().active() : null } catch (e) { return null } }
  function activeId() { var a = active(); return a && a.id ? String(a.id) : 'default' }
  function profiles() {
    var out = []
    try {
      var st = fam().store() || {}
      var list = Array.isArray(st.profiles) ? st.profiles : (Array.isArray(st.items) ? st.items : (Array.isArray(st.list) ? st.list : []))
      list.forEach(function (p) { if (p && p.id) out.push({ id: String(p.id), name: String(p.name || p.id), kind: String(p.kind || 'adult'), avatar: p.avatar || '', active: !!p.active || String(p.id) === activeId(), hasPin: !!store.pins[String(p.id)] }) })
    } catch (e) { }
    if (!out.length) { var a = active(); if (a) out.push({ id: String(a.id), name: String(a.name || a.id), kind: String(a.kind || 'adult'), avatar: a.avatar || '', active: true, hasPin: !!store.pins[String(a.id)] }) }
    if (out.length && !out.some(function (p) { return p.active })) out.forEach(function (p) { if (p.id === activeId()) p.active = true })
    return out
  }
  function hashPin(pid, pin) {
    var text = 'lucifer-profile:' + pid + ':' + pin
    try {
      var st = window.crypto && window.crypto.subtle
      if (st && window.TextEncoder) return st.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) { var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i++) s += (u[i] < 16 ? '0' : '') + u[i].toString(16); return s })
    } catch (e) { }
    var h = 2166136261; for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) } return Promise.resolve('fnv-' + (h >>> 0).toString(16))
  }
  function setProfilePin(pid, pin) {
    pid = String(pid || activeId()); pin = String(pin == null ? '' : pin).trim()
    if (pin === '') { delete store.pins[pid]; save(); return Promise.resolve({ ok: true, cleared: true }) }
    if (!/^\d{4}$/.test(pin)) return Promise.resolve({ ok: false, error: 'PIN 4 digits ka ho' })
    return hashPin(pid, pin).then(function (h) { store.pins[pid] = h; save(); return { ok: true, pid: pid } })
  }
  function verifyProfilePin(pid, pin) {
    pid = String(pid || activeId()); stats.pinChecks++
    var stored = store.pins[pid]; if (!stored) return Promise.resolve({ ok: true, noPin: true })
    return hashPin(pid, String(pin == null ? '' : pin).trim()).then(function (h) { var ok = h === stored; if (!ok) stats.pinRejected++; return { ok: ok } })
  }
  function switchTo(pid, pin) {
    pid = String(pid || ''); if (!pid) return Promise.resolve({ ok: false, error: 'unknown_profile' })
    if (!store.pins[pid]) return doSwitch(pid)
    return verifyProfilePin(pid, pin).then(function (r) { if (!r.ok) return { ok: false, error: 'pin_required', needPin: true }; return doSwitch(pid) })
  }
  function doSwitch(pid) {
    var f = fam(); if (!f) return Promise.resolve({ ok: false, error: 'no_family' })
    try {
      var r = f.switchProfile(pid)
      stats.switches++; lastApplied = { pid: '', sig: '' }; applyLocks(true)
      return Promise.resolve({ ok: r !== false, pid: pid })
    } catch (e) { return Promise.resolve({ ok: false, error: String(e && e.message || e) }) }
  }
  function locksOf(pid) { var l = store.locks[String(pid || activeId())]; return Array.isArray(l) ? l.slice() : [] }
  function setLocks(pid, arr) {
    pid = String(pid || activeId()); store.locks[pid] = (arr || []).map(String); stats.lockChanges++; save()
    if (pid === activeId()) applyLocks(true)
    return store.locks[pid].slice()
  }
  function toggleLock(pid, cat) { var l = locksOf(pid), i = l.indexOf(cat); if (i >= 0) l.splice(i, 1); else l.push(cat); return setLocks(pid, l) }
  function applyLocks(force) {
    var pid = activeId(), sig = locksOf(pid).slice().sort().join(',')
    if (!force && lastApplied.pid === pid && lastApplied.sig === sig) return false
    lastApplied = { pid: pid, sig: sig }
    try { var f = fam(); if (f && typeof f.setLockedCategories === 'function') f.setLockedCategories(locksOf(pid)) } catch (e) { }
    return true
  }
  function schedule() { try { return par() && par().config ? par().config() : {} } catch (e) { return {} } }
  function saveSchedule(patch) { try { var r = par().setConfig(patch); if (r && r.ok) stats.scheduleChanges++; return r || { ok: false } } catch (e) { return { ok: false, error: String(e && e.message || e) } } }
  function today() { try { return par() && par().today ? par().today() : null } catch (e) { return null } }
  function createProfile(name, kind, copy) { try { var f = fam(); var id = f && f.createProfile ? f.createProfile(String(name || 'Profile'), kind === 'kids' ? 'kids' : 'adult', !!copy) : ''; return id } catch (e) { return '' } }
  function deleteProfile(id) { try { return fam().deleteProfile(String(id)) } catch (e) { return false } }
  function enterKids() { try { return par().enterKids() } catch (e) { return false } }
  function exitKids() { try { return par().exitKids() } catch (e) { return false } }

  NG.onTick(function () { try { if (fam()) applyLocks(false) } catch (e) { } })

  /* ---------------- Panel ---------------- */
  NG.definePanel('profiles2', {
    kicker: 'LUCIFER ASTRAX · PARENTAL & PROFILES 2.0', width: '1020px', title: 'Parental & Profiles 2.0',
    lead: 'Per-profile PIN switch gate, profile-wise category locks, kids mode shortcuts aur bedtime / daily screen-time schedule.',
    tabs: function () { return [['profiles', '👤 Profiles & PIN'], ['locks', '🔒 Category Locks'], ['schedule', '⏰ Kids Schedule']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'profiles'
      if (tab === 'locks') renderLocks(host); else if (tab === 'schedule') renderSchedule(host); else renderProfiles(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function renderProfiles(host) {
    var list = profiles(), a = active()
    host.appendChild(NG.statGrid([['Active profile', a ? a.name : '—'], ['Profiles', String(list.length)], ['PIN protected', String(list.filter(function (p) { return p.hasPin }).length)], ['Switches', String(stats.switches)]]))
    list.forEach(function (p) {
      var row = NG.el('div', 'vs-ng-row'); row.setAttribute('data-ng-prof', p.id)
      var txt = NG.el('div', 'txt'); var t = NG.el('div', 't', p.name + ' '); t.appendChild(NG.el('span', 'vs-ng-badge ' + (p.kind === 'kids' ? 'info' : 'warn'), p.kind === 'kids' ? 'KIDS' : 'ADULT')); if (p.active) t.appendChild(NG.el('span', 'vs-ng-badge good', 'ACTIVE')); if (p.hasPin) t.appendChild(NG.el('span', 'vs-ng-badge info', 'PIN'))
      txt.appendChild(t); txt.appendChild(NG.el('div', 'd', 'id: ' + p.id)); row.appendChild(txt)
      if (!p.active) row.appendChild(NG.button('Switch', 'sm pri', function () { switchTo(p.id, '').then(function (r) { if (!r.ok && r.needPin) NG.toast('PIN required — pehle PIN set/enter karein'); else if (r.ok) NG.toast('Switched to ' + p.name); NG.refreshPanel() }) }))
      host.appendChild(row)
      var pinRow = NG.el('div', ''); pinRow.style.cssText = 'display:flex;gap:8px;align-items:center;margin:-2px 0 8px 6px;flex-wrap:wrap'
      var pinInp = NG.el('input', 'vs-ng-input'); pinInp.type = 'password'; pinInp.maxLength = 4; pinInp.placeholder = p.hasPin ? 'Profile PIN (4 digits)' : 'Set 4-digit PIN'; pinInp.style.cssText = 'width:190px;padding:6px 10px;font-size:12px'; pinInp.setAttribute('data-ng-pin-input', p.id)
      pinRow.appendChild(pinInp)
      pinRow.appendChild(NG.button(p.hasPin ? 'Verify PIN' : 'Set PIN', 'sm', function () {
        var v = pinInp.value.trim()
        if (p.hasPin) { verifyProfilePin(p.id, v).then(function (r) { NG.toast(r.ok ? 'PIN verified ✓' : 'Galat PIN'); if (r.ok && p.id !== activeId()) switchTo(p.id, v).then(function () { NG.refreshPanel() }) }) }
        else setProfilePin(p.id, v).then(function (r) { NG.toast(r.ok ? 'Profile PIN set' : r.error); NG.refreshPanel() })
      }))
      if (p.hasPin) pinRow.appendChild(NG.button('Clear PIN', 'sm danger', function () { setProfilePin(p.id, '').then(function () { NG.toast('Profile PIN cleared'); NG.refreshPanel() }) }))
      if (p.hasPin && p.id !== activeId()) pinRow.appendChild(NG.button('Switch with PIN', 'sm pri', function () { switchTo(p.id, pinInp.value.trim()).then(function (r) { NG.toast(r.ok ? 'Switched' : 'PIN required / galat'); if (r.ok) NG.refreshPanel() }) }))
      host.appendChild(pinRow)
    })
    host.appendChild(NG.el('div', 'vs-ng-note', 'PIN per-profile hash (SHA-256) ke roop me local save hota hai. Switch karte waqt PIN gate lagta hai; bina PIN wale profiles turant switch hote hain.'))
    var bar = NG.el('div', 'vs-ng-chiprow'); bar.appendChild(NG.button('Create Kids Profile', '', function () { var id = createProfile('Kids ' + (profiles().length + 1), 'kids', true); NG.toast(id ? 'Kids profile ban gaya' : 'Create failed'); NG.refreshPanel() })); bar.appendChild(NG.button('Enter Kids Mode', '', function () { enterKids(); NG.toast('Kids Mode on'); NG.refreshPanel() })); bar.appendChild(NG.button('Exit Kids Mode', '', function () { exitKids(); NG.toast('Kids Mode off'); NG.refreshPanel() })); host.appendChild(bar)
  }
  function renderLocks(host) {
    var pid = activeId(), locks = locksOf(pid), a = active()
    host.appendChild(NG.el('div', 'vs-ng-note', 'Active profile: ' + (a ? a.name : pid) + ' · ye category locks sirf is profile par apply hote hain (Family module ke lockedCategories ke upar per-profile layer).'))
    host.appendChild(NG.chips(CATS, '', function (c) { toggleLock(pid, c); NG.refreshPanel() }))
    CATS.forEach(function (c) {
      var on = locks.indexOf(c) >= 0
      host.appendChild(NG.row({ id: 'lock-' + c, title: c + ' lock', desc: on ? 'Is profile me locked' : 'Unlocked', toggle: on, toggleLabel: 'Lock ' + c + ' for active profile', onToggle: function () { toggleLock(pid, c); NG.refreshPanel() } }))
    })
    host.appendChild(NG.el('div', 'vs-ng-note', 'Locked categories base Family parental engine ko pass hoti hain — children profile me locked category ke channels block/ PIN prompt karte hain.'))
  }
  function renderSchedule(host) {
    var cfg = schedule(), td = today()
    host.appendChild(NG.statGrid([['Bedtime', cfg.bedtimeOn ? (cfg.bedtime || '—') : 'Off'], ['Daily limit', cfg.limitOn ? ((cfg.limitMin || 0) + ' min') : 'Off'], ['Watched today', td ? (td.min + ' min') : '—'], ['Kids mode', par() && par().kidsOn ? (par().kidsOn() ? 'On' : 'Off') : '—']]))
    host.appendChild(NG.toggleRow('ngP2BedOn', 'Bedtime lock', 'Bedtime par app lock ho jaye (PIN ke saath unlock)', !!cfg.bedtimeOn, function (on) { var r = saveSchedule({ bedtimeOn: !!on }); if (r && r.ok === false) NG.toast(r.error === 'pin_required' ? 'Pehle family PIN set karein' : 'Update failed: ' + r.error); NG.refreshPanel() }))
    var timeInp = NG.el('input', 'vs-ng-input'); timeInp.type = 'time'; timeInp.value = cfg.bedtime || '22:00'; timeInp.style.maxWidth = '180px'
    var tr = NG.el('div', 'vs-ng-chiprow'); tr.appendChild(timeInp); tr.appendChild(NG.button('Save bedtime', '', function () { var r = saveSchedule({ bedtime: timeInp.value || '22:00' }); NG.toast(r && r.ok ? 'Bedtime set: ' + (r.value && r.value.bedtime || timeInp.value) : ('Failed: ' + ((r && r.error) || 'unknown'))); NG.refreshPanel() })); host.appendChild(tr)
    host.appendChild(NG.toggleRow('ngP2LimitOn', 'Daily screen-time limit', 'Roz ki viewing limit — limit cross hone par PIN lock', !!cfg.limitOn, function (on) { var r = saveSchedule({ limitOn: !!on }); if (r && r.ok === false) NG.toast(r.error === 'pin_required' ? 'Pehle family PIN set karein' : 'Update failed: ' + r.error); NG.refreshPanel() }))
    var limInp = NG.el('input', 'vs-ng-input'); limInp.type = 'number'; limInp.min = '15'; limInp.step = '15'; limInp.value = String(cfg.limitMin || 120); limInp.style.maxWidth = '140px'
    var lr = NG.el('div', 'vs-ng-chiprow'); lr.appendChild(limInp); lr.appendChild(NG.button('Save limit (min)', '', function () { var v = Math.max(15, Math.min(720, Number(limInp.value) || 120)); var r = saveSchedule({ limitMin: v }); NG.toast(r && r.ok ? 'Daily limit: ' + v + ' min' : ('Failed: ' + ((r && r.error) || 'unknown'))); NG.refreshPanel() })); host.appendChild(lr)
    var bar = NG.el('div', 'vs-ng-chiprow'); bar.appendChild(NG.button('Preset: 22:00 bedtime', '', function () { saveSchedule({ bedtime: '22:00' }); NG.refreshPanel() })); bar.appendChild(NG.button('Open full Parental screen', '', function () { NG.closePanel(); try { par().open() } catch (e) { } })); host.appendChild(bar)
    host.appendChild(NG.el('div', 'vs-ng-note', 'Schedule controls base Parental engine (bedtime / daily limit / PIN lock) ko call karte hain; pin required error aaye to pehle Family PIN set karein.'))
  }

  NG.addSettingsRow({ id: 'profiles2', label: 'Parental & Profiles 2.0', desc: 'Per-profile PIN gate, profile category locks, kids mode + bedtime / screen-time schedule', value: 'Open', open: function () { NG.openPanel('profiles2') } })
  NG.register('profiles2', { id: 'profiles2', title: 'Parental & Profiles 2.0', tag: 'PROFILES', desc: 'Per-profile PIN on switching, per-profile category locks, kids mode shortcuts, bedtime + daily limit controls.', panel: 'profiles2', order: 55 })
  NG.refreshHubRow()
  window.__luciferProfiles2 = {
    open: function () { return NG.openPanel('profiles2') }, profiles: profiles, active: activeId, locks: locksOf, setLocks: setLocks, toggleLock: toggleLock, applyLocks: applyLocks, setProfilePin: setProfilePin, verifyProfilePin: verifyProfilePin, switchTo: switchTo, schedule: schedule, saveSchedule: saveSchedule, today: today, createProfile: createProfile, deleteProfile: deleteProfile, enterKids: enterKids, exitKids: exitKids, categories: CATS.slice(),
    state: function () { return { active: activeId(), profiles: profiles(), pins: Object.keys(store.pins).length, locks: locksOf(activeId()), schedule: schedule(), stats: Object.assign({}, stats) } },
    _test: { hashPin: hashPin, cats: CATS },
  }
})();
