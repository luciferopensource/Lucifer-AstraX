/* ------------------------------------------------------------------ *
 *  Next-Gen #4 — Watch Party 3.0
 *  Party control room on top of the LAN Watch Party service:
 *  invite QR + copy, guest sync badges, transport controls, emoji
 *  bursts/combos, room health and host/stop shortcuts.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferParty3) return
  var NS = 'party3', EMOJIS = ['❤️', '😂', '🔥', '👏', '😮', '😍', '🎉', '👍']
  var state = Object.assign({ combo: 0, lastEmoji: '', lastAt: 0, stats: { bursts: 0, reactions: 0, controls: 0, qr: 0, copies: 0 } }, NG.load(NS, {}))
  if (!state.stats) state.stats = { bursts: 0, reactions: 0, controls: 0, qr: 0, copies: 0 }
  function save() { NG.save(NS, state) }
  function api() { return window.__luciferParty || null }
  function pstate() { try { return (api() && api().state()) || {} } catch (e) { return {} } }
  function active() { var s = pstate(); return !!s.active }
  function invitePayload(code, addr) { return 'lucifer-party://join?addr=' + encodeURIComponent(String(addr || '')) + '&code=' + encodeURIComponent(String(code || '')) }
  function currentInvite() {
    var s = pstate()
    if (s.host && s.host.invite) return String(s.host.invite)
    if (s.host && s.host.code) return invitePayload(s.host.code, s.host.addr || '')
    if (s.guest && s.guest.code) return invitePayload(s.guest.code, s.guest.addr || '')
    return ''
  }
  function qrSvg(px) {
    var inv = currentInvite(); if (!inv) return ''
    try { var rem = window.__luciferRemote; if (rem && rem._test && typeof rem._test.qrSvg === 'function') { state.stats.qr++; var svg = rem._test.qrSvg(inv, px || 220); return svg } } catch (e) { }
    return ''
  }
  function copyInvite() {
    var inv = currentInvite(); if (!inv) return false
    state.stats.copies++; save()
    try { if (window.luciferDesktop && typeof window.luciferDesktop.copyText === 'function') { window.luciferDesktop.copyText(inv); return true } } catch (e) { }
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(inv); return true } } catch (e) { }
    return false
  }
  function burst(emoji, count) {
    emoji = String(emoji || '🔥'); if (EMOJIS.indexOf(emoji) < 0) emoji = '🔥'
    count = Math.max(1, Math.min(5, Number(count) || 1))
    var party = api(); if (!party || typeof party.sendReaction !== 'function') return Promise.resolve({ ok: false, error: 'no_api', sent: 0 })
    var now = Date.now(); if (emoji === state.lastEmoji && now - state.lastAt < 4000) state.combo = (state.combo || 0) + count; else state.combo = count
    state.lastEmoji = emoji; state.lastAt = now; state.stats.bursts++
    var sent = 0, chain = Promise.resolve()
    for (var i = 0; i < count; i++) {
      (function () { chain = chain.then(function () { return Promise.resolve(party.sendReaction(emoji)).then(function (r) { if (!r || r.ok !== false) { sent++; state.stats.reactions++ } return r }).catch(function () { return { ok: false } }) }).then(function () { return new Promise(function (res) { setTimeout(res, 160) }) }) })()
    }
    return chain.then(function () { save(); return { ok: sent > 0, sent: sent, emoji: emoji, combo: state.combo } })
  }
  function sendControl(action, value) {
    var party = api(); if (!party || typeof party.sendControl !== 'function') return Promise.resolve({ ok: false, error: 'no_api' })
    state.stats.controls++
    return Promise.resolve(party.sendControl(action, value)).then(function (r) { save(); return r }).catch(function (e) { save(); return { ok: false, error: String(e && e.message || e) } })
  }
  function syncScore() {
    var s = pstate(); if (!s.active) return { score: 0, label: 'Not in a party' }
    if (s.role === 'guest' && s.guest) return s.guest.synced ? { score: 100, label: 'Synced with host' } : { score: 55, label: 'Connecting…' }
    var g = Array.isArray(s.guests) ? s.guests : []
    if (!g.length) return { score: 92, label: 'Waiting for guests' }
    var synced = g.filter(function (x) { return x && (x.synced !== false) }).length
    return { score: Math.round(60 + 40 * synced / g.length), label: synced + '/' + g.length + ' guests synced' }
  }
  function guestRows() { var s = pstate(); var g = Array.isArray(s.guests) ? s.guests : []; return g.map(function (x) { return { name: String(x && (x.name || x.id) || 'Guest'), synced: !(x && x.synced === false), at: x && (x.joinedAt || x.at) || null } }) }

  NG.definePanel('party3', {
    kicker: NG.t('ng.party.kicker', 'LUCIFER ASTRAX · WATCH PARTY 3.0'), width: '1000px',
    title: 'Watch Party 3.0', lead: 'LAN watch party control room — invite QR, guest sync, transport controls aur emoji bursts/combos.',
    tabs: function () { return [['room', '🏠 Room & Invite'], ['deck', '🎮 Controls & Party'], ['react', '🎉 Reactions & Stats']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg .vs-ng-tab.on'); var tab = act ? act.getAttribute('data-ng-tab') : 'room'
      if (tab === 'deck') renderDeck(host); else if (tab === 'react') renderStats(host); else renderRoom(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function renderRoom(host) {
    var s = pstate(), act = !!s.active, sc = syncScore()
    host.appendChild(NG.statGrid([['Role', act ? (s.role === 'host' ? 'Host' : 'Guest') : 'None'], ['Participants', act ? String(s.participants || 1) : '0'], ['Sync', act ? sc.score + '%' : '—'], ['Combo streak', state.combo ? ('x' + state.combo + ' ' + state.lastEmoji) : '—']]))
    if (!act) {
      host.appendChild(NG.el('div', 'vs-ng-hero', 'Koi party active nahi. Pehle koi channel play karein, phir “Start Watch Party” dabayein — room code + QR ban jayega. Guests same Wi-Fi par phone/PC se join kar sakte hain.'))
      var bar = NG.el('div', 'vs-ng-chiprow')
      bar.appendChild(NG.button('Start Watch Party (Host)', 'pri', function () { try { Promise.resolve(api().startHost()).then(function (r) { NG.toast(r && r.ok ? 'Party started' : 'Start nahi hua: ' + ((r && r.error) || 'channel?')); NG.refreshPanel() }) } catch (e) { NG.toast('Start failed') } }))
      bar.appendChild(NG.button('Open Classic Party Window', '', function () { try { NG.closePanel(); api().open() } catch (e) { } }))
      host.appendChild(bar); return
    }
    var split = NG.el('div', 'vs-ng-split')
    var left = NG.el('div', 'grow')
    if (s.role === 'host' && s.host) {
      left.appendChild(NG.row({ title: 'Room code', desc: 'Guests ko ye 6-digit code + QR scan karna hai', right: String(s.host.code || '------') }))
      left.appendChild(NG.row({ title: 'LAN address', desc: 'Phone / PC same Wi-Fi par', right: String(s.host.addr || 'Auto-detect') }))
      left.appendChild(NG.row({ title: 'Hosting', desc: 'Playback sync host ke remote se chalta hai', right: s.host.active ? 'Live' : 'Starting', badge: s.host.active ? 'ONLINE' : 'WAIT', badgeKind: s.host.active ? 'good' : 'warn' }))
    } else if (s.guest) {
      left.appendChild(NG.row({ title: 'Joined room', desc: String(s.guest.addr || ''), right: String(s.guest.code || '------') }))
      left.appendChild(NG.row({ title: 'Sync status', desc: sc.label, right: sc.score + '%', badge: s.guest.synced ? 'SYNCED' : 'CONNECTING', badgeKind: s.guest.synced ? 'good' : 'warn' }))
      left.appendChild(NG.row({ title: 'Missing channel', desc: s.guest.missing ? 'Aapke sources me host ka channel nahi mila' : 'Channel matched', right: s.guest.missing ? 'Missing' : 'OK' }))
    }
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Copy invite', '', function () { NG.toast(copyInvite() ? 'Invite copied' : 'Copy nahi hua') }))
    bar.appendChild(NG.button('Open Classic Window', '', function () { try { NG.closePanel(); api().open() } catch (e) { } }))
    if (s.role === 'host') bar.appendChild(NG.button('Stop Party', 'danger', function () { try { Promise.resolve(api().stopHost()).then(function () { NG.toast('Party stopped'); NG.refreshPanel() }) } catch (e) { } }))
    else bar.appendChild(NG.button('Leave Party', 'danger', function () { try { api().leave(); NG.toast('Left party'); NG.refreshPanel() } catch (e) { } }))
    left.appendChild(bar)
    var gs = guestRows()
    if (gs.length) { left.appendChild(NG.el('div', 'vs-ng-note', 'Guests (' + gs.length + ')')); gs.forEach(function (g) { left.appendChild(NG.row({ title: g.name, desc: g.synced ? 'Synced' : 'Joining / reconnect', right: g.synced ? 'Synced' : 'Pending', badge: g.synced ? 'SYNCED' : 'WAIT', badgeKind: g.synced ? 'good' : 'warn' })) }) }
    split.appendChild(left)
    var qr = qrSvg(240)
    if (qr) { var wrap = NG.el('div', ''); var qb = NG.el('div', 'vs-ng-qr'); qb.innerHTML = qr; wrap.appendChild(qb); wrap.appendChild(NG.el('div', 'vs-ng-note', 'Scan to join · ' + (state.stats.qr || 0) + ' QR renders')); split.appendChild(wrap) }
    host.appendChild(split)
  }
  function renderDeck(host) {
    var s = pstate(); host.appendChild(NG.el('div', 'vs-ng-note', s.active ? ('Party ' + (s.role || '') + ' active — controls ' + (s.role === 'guest' ? 'host playback ko control karte hain.' : 'aapke playback par apply hote hain.')) : 'Party active hone par controls yahan se chalenge; abhi bhi buttons test ke liye press kar sakte hain (guest/host hona zaroori).'))
    var row = NG.el('div', 'vs-ng-chiprow')
    ;[['Play', 'play'], ['Pause', 'pause'], ['Toggle', 'toggle']].forEach(function (x) { row.appendChild(NG.button(x[0], 'pri', function () { Promise.resolve(sendControl(x[1])).then(function (r) { NG.toast(x[0] + ': ' + (r && r.ok ? 'sent' : ((r && r.error) || 'failed'))); NG.refreshPanel() }) })) })
    row.appendChild(NG.button('−10s', '', function () { Promise.resolve(sendControl('seekRel', -10)).then(function (r) { NG.toast('Seek −10s: ' + (r && r.ok ? 'sent' : 'failed')); NG.refreshPanel() }) }))
    row.appendChild(NG.button('+10s', '', function () { Promise.resolve(sendControl('seekRel', 10)).then(function (r) { NG.toast('Seek +10s: ' + (r && r.ok ? 'sent' : 'failed')); NG.refreshPanel() }) }))
    host.appendChild(row)
    host.appendChild(NG.el('div', 'vs-ng-note', 'Controls sent this session: ' + state.stats.controls + ' · Guests can play / pause / seek ±10s; invalid actions LAN server reject karta hai.'))
    var emo = NG.el('div', 'vs-ng-chiprow')
    EMOJIS.forEach(function (e) { emo.appendChild(NG.button(e, '', function () { burst(e, 1).then(function (r) { NG.toast(r.ok ? (e + ' sent · combo x' + r.combo) : 'Reaction nahi gaya (party join karein)'); NG.refreshPanel() }) })) })
    host.appendChild(emo)
  }
  function renderStats(host) {
    host.appendChild(NG.statGrid([['Reactions sent', String(state.stats.reactions)], ['Bursts', String(state.stats.bursts)], ['Current combo', state.combo ? ('x' + state.combo) : '—'], ['Last emoji', state.lastEmoji || '—']]))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Emoji pick karein — x1 / x3 / x5 burst ek saath bhejta hai (LAN speed ke liye 160ms gap). Same emoji 4 sec me repeat ho to combo streak badhta hai.'))
    EMOJIS.forEach(function (e) {
      var row = NG.el('div', 'vs-ng-row')
      var t = NG.el('div', 'txt'); t.appendChild(NG.el('div', 't', e + '  Reaction')); t.appendChild(NG.el('div', 'd', 'Tap to send, burst for combo hype')); row.appendChild(t)
      ;[1, 3, 5].forEach(function (n) { row.appendChild(NG.button('x' + n, n === 1 ? 'pri' : '', function () { burst(e, n).then(function (r) { NG.toast(r.ok ? (e + ' x' + r.sent + ' sent · combo x' + r.combo) : 'Party join karein'); NG.refreshPanel() }) })) })
      host.appendChild(row)
    })
  }

  NG.addSettingsRow({ id: 'party3', label: 'Watch Party 3.0', desc: 'Invite QR, guest sync, transport controls, emoji bursts + combo streak', value: 'Open', open: function () { NG.openPanel('party3') } })
  NG.register('party3', { id: 'party3', title: 'Watch Party 3.0', tag: 'PARTY', desc: 'Control room with invite QR + copy, guest sync badges, play/pause/seek controls, emoji bursts/combos.', panel: 'party3', order: 40 })
  NG.refreshHubRow()
  window.__luciferParty3 = {
    open: function () { return NG.openPanel('party3') }, state: function () { var s = pstate(); return { active: !!s.active, role: s.role || 'none', participants: s.participants || 0, combo: state.combo, lastEmoji: state.lastEmoji, stats: Object.assign({}, state.stats), sync: syncScore(), invite: currentInvite(), guests: guestRows() } },
    burst: burst, sendControl: sendControl, invitePayload: invitePayload, currentInvite: currentInvite, qrSvg: function () { return !!qrSvg(200) }, copyInvite: copyInvite, syncScore: syncScore, guests: guestRows, emojis: EMOJIS.slice(),
    _test: { setCombo: function (n) { state.combo = Number(n) || 0; save() } },
  }
})();
