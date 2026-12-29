/* LUCIFER_LABS_PARTY_BEGIN */
/* Lucifer Labs - Watch Party 2.0:
 * host on TV/PC with QR invite + room code, guests on phone / PC join on home Wi-Fi,
 * playback sync (play/pause/seek), emoji reactions, and guest phone/PC remote controls.
 * Host transport uses the existing partyHost* IPC / webOS Luna methods (remote-server.cjs). */
;(function () {
  var C = window.__labsCore, LABS = window.__luciferLabs
  if (!C || !LABS) return
  var esc = C.esc
  var EMOJIS = ['❤️', '😂', '🔥', '👏', '😮', '😍', '🎉', '👍']
  var BAR_EMOJIS = ['❤️', '😂', '🔥', '👏', '😮']
  var P = {
    role: '', host: null, guest: null, seen: {}, lastControlId: 0, lastReactionId: 0,
    participants: 1, guests: [], hostTimer: 0, guestTimer: 0, busy: false, modalOpen: false,
    partySig: '', lastReaction: null, floats: 0, controlsApplied: 0, floatIdx: 0,
  }
  function allowedEmoji(e) { return EMOJIS.indexOf(String(e)) >= 0 }
  function allowedControl(a) { return a === 'play' || a === 'pause' || a === 'toggle' || a === 'seek' || a === 'seekRel' }

  function httpJson(url, body) {
    var opt = { method: body ? 'POST' : 'GET', cache: 'no-store', headers: {} }
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body) }
    return fetch(url, opt).then(function (res) {
      return res.text().then(function (txt) { var j = null; try { j = JSON.parse(txt) } catch (e) { j = null } ; if (!res.ok) { if (j && typeof j === 'object') { j.ok = false; j.httpStatus = res.status; return j } return { ok: false, error: 'http_' + res.status } } ; return j || { ok: false, error: 'bad_json' } })
    }).catch(function (e) { return { ok: false, error: String(e && e.message || e || 'network') } })
  }
  function normalizeAddr(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
    if (!s || /\s/.test(s) || s.length > 80) return ''
    if (!/:\d+$/.test(s)) s += ':47831'
    return s
  }
  function lunaCall(method, payload) {
    var names = { create: 'partyHostCreate', sync: 'partyHostSync', status: 'partyHostStatus', stop: 'partyHostStop' }
    return new Promise(function (resolve) {
      try {
        var b = new window.PalmServiceBridge()
        var done = false
        var timer = setTimeout(function () { if (done) return; done = true; resolve({ ok: false, error: 'party_helper_timeout' }) }, 4500)
        b.onservicecallback = function (raw) { if (done) return; done = true; clearTimeout(timer); var j = {}; try { j = JSON.parse(raw || '{}') } catch (e) { j = { ok: false, error: 'bad_helper_reply' } } ; resolve(j) }
        b.call('luna://com.luciferopensource.iptv.webos.service/' + names[method], JSON.stringify(payload || {}))
      } catch (e) { resolve({ ok: false, error: String(e && e.message || e) }) }
    })
  }
  function hostCall(method, payload) {
    var api = window.luciferDesktop || window.vistaarDesktop
    if (api && typeof api.partyHost === 'function') {
      try {
        if (method === 'create') return Promise.resolve(api.partyHost(payload || {}))
        if (method === 'sync') return Promise.resolve(api.partyHostSync(payload || {}))
        if (method === 'status') return Promise.resolve(api.partyHostStatus(payload || {}))
        if (method === 'stop') return Promise.resolve(api.partyHostStop(payload || {}))
      } catch (e) { return Promise.resolve({ ok: false, error: String(e && e.message || e) }) }
    }
    if (typeof window.PalmServiceBridge === 'function') return lunaCall(method, payload)
    return Promise.resolve({ ok: false, error: 'party_host_unavailable' })
  }
  function partyCfgOn() { return !!LABS.getConfig().party }
  function inPlayer() { return !!(window.__v && window.__v.App && window.__v.App.name === 'player') || !!document.querySelector('.screen.player') }
  function playerVideo() { return document.querySelector('.screen.player video') || null }

  function currentSnapshot(initial) {
    var ch = C.currentChannel()
    var v = playerVideo()
    if (!ch && initial) ch = null
    var dur = v && isFinite(Number(v.duration)) ? Number(v.duration) : 0
    return {
      name: ch && ch.name ? String(ch.name) : '', id: ch && ch.id != null ? String(ch.id) : '', tvgId: '',
      live: v ? (!dur || v.duration === Infinity) : true,
      position: v && isFinite(v.currentTime) ? Math.max(0, Number(v.currentTime) || 0) : 0,
      paused: v ? !!v.paused : true,
      duration: dur > 0 && dur !== Infinity ? dur : 0,
    }
  }
  function findChannelByIdOrName(id, name) {
    var v = window.__v; if (!v || !v.Catalog) return null
    var pools = []
    try { pools.push(v.Catalog.playableChannels && v.Catalog.playableChannels()) } catch (e) { /* ignore */ }
    try { pools.push(v.Catalog.freeChannels && v.Catalog.freeChannels()) } catch (e) { /* ignore */ }
    try { pools.push(v.Catalog.all) } catch (e) { /* ignore */ }
    try { pools.push(v.Free && v.Free.shown) } catch (e) { /* ignore */ }
    var wantId = id != null ? String(id) : '', wantName = String(name || '').trim().toLowerCase()
    var i, j, arr
    if (wantId) {
      for (i = 0; i < pools.length; i++) { arr = pools[i]; if (!Array.isArray(arr)) continue; for (j = 0; j < arr.length; j++) if (arr[j] && String(arr[j].id) === wantId) return arr[j] }
    }
    if (wantName) {
      for (i = 0; i < pools.length; i++) { arr = pools[i]; if (!Array.isArray(arr)) continue; for (j = 0; j < arr.length; j++) if (arr[j] && String(arr[j].name || '').trim().toLowerCase() === wantName) return arr[j] }
    }
    return null
  }

  function floatReaction(emoji, name) {
    emoji = String(emoji || '')
    if (!emoji) return
    var host = document.querySelector('.screen') || document.body || document.documentElement
    if (!host) return
    var f = document.createElement('div')
    f.className = 'vs-party-float'
    f.setAttribute('data-party-float', emoji)
    if (name) f.setAttribute('title', String(name))
    f.textContent = emoji
    var slot = P.floatIdx++ % 5
    f.style.left = (24 + slot * 13) + '%'
    f.style.bottom = (130 + (slot % 2) * 22) + 'px'
    host.appendChild(f)
    P.floats++
    P.lastReaction = { emoji: emoji, name: String(name || ''), at: Date.now() }
    setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f) }, 2300)
  }
  function processReactions(list, markExisting) {
    if (!Array.isArray(list)) return
    for (var i = 0; i < list.length; i++) {
      var r = list[i]; if (!r || r.id == null) continue
      var id = String(r.id)
      if (r.id > P.lastReactionId) P.lastReactionId = r.id
      if (P.seen[id]) continue
      P.seen[id] = 1
      if (markExisting) continue
      floatReaction(r.emoji, r.name)
    }
  }
  function applyHostControl(c) {
    if (!c || !allowedControl(c.action)) return false
    var v = playerVideo(); if (!v) return false
    var action = c.action, value = Number(c.value) || 0
    try {
      if (action === 'play') { var pr = v.play(); if (pr && pr.catch) pr.catch(function () { /* ignore */ }) }
      else if (action === 'pause') v.pause()
      else if (action === 'toggle') { if (v.paused) { var pr2 = v.play(); if (pr2 && pr2.catch) pr2.catch(function () { /* ignore */ }) } else v.pause() }
      else if (action === 'seek' || action === 'seekRel') {
        var dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 0
        var target = action === 'seek' ? value : (Number(v.currentTime) || 0) + value
        target = Math.max(0, Math.min(dur ? dur - 0.25 : 86400, target))
        v.currentTime = target
      }
    } catch (e) { return false }
    P.controlsApplied++
    return true
  }

  /* ---------------- Host loop ---------------- */
  function hostPollOnce() {
    if (P.role !== 'host' || !P.host || !P.host.active || P.busy) return Promise.resolve()
    P.busy = true
    var h = P.host
    var st = currentSnapshot(false)
    return hostCall('sync', { room: h.room, code: h.code, state: st }).then(function (sr) {
      if (!sr || !sr.ok) {
        if (sr && (sr.error === 'no_room' || sr.error === 'room_mismatch')) { stopHostLocal(); C.toast('Watch Party band ho gaya'); if (P.modalOpen) renderPartyModal() }
        return null
      }
      return hostCall('status', { room: h.room })
    }).then(function (r) {
      if (!r || P.role !== 'host') return
      if (!r.ok) return
      P.participants = Math.max(1, Number(r.participants) || 1)
      P.guests = Array.isArray(r.guests) ? r.guests : []
      if (Array.isArray(r.controls)) {
        for (var i = 0; i < r.controls.length; i++) {
          var c = r.controls[i]; if (!c) continue
          if (c.id != null && c.id <= P.lastControlId) continue
          if (c.id != null) P.lastControlId = c.id
          applyHostControl(c)
        }
      }
      processReactions(r.reactions, false)
      updatePartyModalLive(); updateHudLabel()
    }).catch(function () { /* ignore network hiccup */ }).then(function () { P.busy = false })
  }
  function startHost() {
    if (!partyCfgOn()) { C.blockedToast('Watch Party 2.0'); return Promise.resolve({ ok: false, error: 'disabled' }) }
    if (P.host && P.host.active) return Promise.resolve({ ok: true, code: P.host.code, room: P.host.room })
    var init = currentSnapshot(true)
    if (!init.id && !inPlayer()) { C.toast('Pehle koi channel chalayein, phir Watch Party start karein'); return Promise.resolve({ ok: false, error: 'no_channel' }) }
    var body = { req: init }
    var api = window.luciferDesktop || window.vistaarDesktop
    if (api && typeof api.partyHost === 'function') body = init
    else body = { req: init, payload: JSON.stringify(init) }
    return hostCall('create', body).then(function (r) {
      if (!r || !r.ok) {
        var err = r && (r.error || r.errorText) || 'party_start_failed'
        C.toast('Watch Party start nahi hua' + (err ? ': ' + err : ''))
        return { ok: false, error: err }
      }
      if (P.role === 'guest') leaveGuestLocal(true)
      var addr = r.addr || ''
      var invite = r.invite || ('lucifer-party://join?addr=' + encodeURIComponent(addr) + '&code=' + encodeURIComponent(r.code || ''))
      P.host = { active: true, code: r.code, room: r.room, host: r.host || 'Host', addr: addr, token: r.token || '', invite: invite, createdAt: Date.now() }
      P.role = 'host'; P.seen = {}; P.lastControlId = 0; P.lastReactionId = 0; P.participants = 1; P.guests = []; P.partySig = ''
      if (P.hostTimer) clearInterval(P.hostTimer)
      P.hostTimer = setInterval(function () { try { hostPollOnce() } catch (e) { /* ignore */ } }, 850)
      setTimeout(function () { try { hostPollOnce() } catch (e) { /* ignore */ } }, 120)
      ensurePartyBar(true); updateHudLabel(); C.toast('Watch Party live · Room ' + r.code)
      if (P.modalOpen) renderPartyModal()
      return { ok: true, code: r.code, room: r.room, addr: addr, invite: invite, host: P.host.host }
    }).catch(function (e) { return { ok: false, error: String(e && e.message || e) } })
  }
  function stopHostLocal() {
    if (P.hostTimer) { clearInterval(P.hostTimer); P.hostTimer = 0 }
    P.host = null
    if (P.role === 'host') { P.role = ''; P.participants = 1; P.guests = [] }
    P.partySig = ''
    ensurePartyBar(true); updateHudLabel()
  }
  function stopHost(silent) {
    var h = P.host
    if (h) { try { hostCall('stop', { room: h.room }) } catch (e) { /* ignore */ } }
    stopHostLocal()
    if (!silent) C.toast('Watch Party stopped')
    return { ok: true }
  }

  /* ---------------- Guest loop + sync ---------------- */
  function leaveGuestLocal(silent) {
    if (P.guestTimer) { clearInterval(P.guestTimer); P.guestTimer = 0 }
    P.guest = null
    if (P.role === 'guest') { P.role = ''; P.participants = 1; P.guests = [] }
    P.partySig = ''
    ensurePartyBar(true); updateHudLabel()
  }
  function joinParty(addrRaw, codeRaw, nameRaw) {
    if (!partyCfgOn()) { C.blockedToast('Watch Party 2.0'); return Promise.resolve({ ok: false, error: 'disabled' }) }
    var addr = normalizeAddr(addrRaw)
    var code = String(codeRaw == null ? '' : codeRaw).replace(/\D/g, '').slice(0, 6)
    if (!addr || code.length !== 6) { C.toast('Host address aur 6-digit room code daalein'); return Promise.resolve({ ok: false, error: 'bad_input' }) }
    var base = 'http://' + addr
    var name = String(nameRaw || '').trim().slice(0, 32) || 'Guest'
    return httpJson(base + '/api/party/join', { code: code, name: name }).then(function (r) {
      if (!r || !r.ok) {
        var err = r && r.error || 'join_failed'
        var msg = err === 'wrong_code' ? 'Room code galat hai' : (err === 'no_party' ? 'Room abhi active nahi hai' : (err === 'room_full' ? 'Room full hai' : 'Join nahi hua: ' + err))
        C.toast(msg)
        return { ok: false, error: err }
      }
      if (P.role === 'host') stopHost(true)
      P.guest = { base: base, addr: addr, code: code, room: r.room || '', token: r.token || '', host: r.host || 'Host', synced: false, missing: '', reactionsInit: false, switchAt: 0, switchTarget: '' }
      P.role = 'guest'; P.seen = {}; P.lastReactionId = 0; P.lastControlId = 0; P.participants = 1; P.guests = []; P.partySig = ''
      if (P.guestTimer) clearInterval(P.guestTimer)
      P.guestTimer = setInterval(function () { try { guestPollOnce() } catch (e) { /* ignore */ } }, 1000)
      setTimeout(function () { try { guestPollOnce() } catch (e) { /* ignore */ } }, 150)
      ensurePartyBar(true); updateHudLabel(); C.toast('Watch Party joined · Room ' + code)
      if (P.modalOpen) renderPartyModal()
      return { ok: true, addr: addr, room: P.guest.room, code: code, host: P.guest.host }
    }).catch(function (e) { return { ok: false, error: String(e && e.message || e) } })
  }
  function guestApplyState(st) {
    if (!st || typeof st !== 'object') return false
    var g = P.guest; if (!g || P.role !== 'guest') return false
    if (!st.id && !st.name) return false
    var app = window.__v && window.__v.App; if (!app) return false
    var cur = C.currentChannel()
    var same = !!(cur && ((st.id && String(cur.id) === String(st.id)) || (!st.id && st.name && String(cur.name || '').trim().toLowerCase() === String(st.name).trim().toLowerCase())))
    if (!same) {
      var match = findChannelByIdOrName(st.id, st.name)
      if (!match) { g.missing = String(st.name || st.id || ''); return false }
      g.missing = ''
      var now = Date.now()
      if (g.switchTarget !== String(match.id) || now - g.switchAt > 5000) {
        g.switchTarget = String(match.id); g.switchAt = now
        try { app.go('player', { id: match.id, chs: [match], list: 'jio', from: { name: 'home', params: {} } }); g.synced = true } catch (e) { /* ignore */ }
      }
      return true
    }
    var v = document.querySelector('.screen.player video')
    if (!v) return false
    var dur = isFinite(v.duration) && v.duration > 0 ? Number(v.duration) : 0
    if (!st.live && dur > 0) {
      var target = Math.max(0, Math.min(dur - 0.5, Number(st.position) || 0))
      if (Math.abs((Number(v.currentTime) || 0) - target) > 1.6) { try { v.currentTime = target } catch (e) { /* ignore */ } }
    }
    if (st.paused && !v.paused) { try { v.pause() } catch (e) { /* ignore */ } }
    else if (!st.paused && v.paused && !v.ended) {
      try {
        var pr = v.play()
        if (pr && pr.catch) pr.catch(function () { try { v.muted = true; var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () { /* ignore */ }) } catch (e) { /* ignore */ } })
      } catch (e) { /* ignore */ }
    }
    g.synced = true
    return true
  }
  function guestPollOnce() {
    if (P.role !== 'guest' || !P.guest || P.busy) return Promise.resolve()
    P.busy = true
    var g = P.guest
    return httpJson(g.base + '/api/party/state?token=' + encodeURIComponent(g.token), null).then(function (r) {
      if (!r || !r.ok) {
        if (r && (r.error === 'no_party' || r.error === 'unauthorized')) { leaveGuestLocal(true); P.busy = false; C.toast('Watch Party room band ho gaya'); if (P.modalOpen) renderPartyModal(); return }
        return
      }
      P.participants = Math.max(1, Number(r.participants) || 1)
      var first = !g.reactionsInit
      processReactions(r.reactions, first)
      g.reactionsInit = true
      if (r.host) g.host = r.host
      try { guestApplyState(r.state || {}) } catch (e) { /* ignore */ }
      updatePartyModalLive(); updateHudLabel()
    }).catch(function () { /* ignore */ }).then(function () { P.busy = false })
  }
  function leaveParty(silent) {
    var g = P.guest
    if (g) { try { httpJson(g.base + '/api/party/leave', { token: g.token }) } catch (e) { /* ignore */ } }
    leaveGuestLocal(true)
    if (!silent) C.toast('Watch Party left')
    return { ok: true }
  }

  /* ---------------- Reactions + remote controls ---------------- */
  function sendReaction(emoji) {
    emoji = String(emoji || '')
    if (!allowedEmoji(emoji)) return Promise.resolve({ ok: false, error: 'bad_emoji' })
    if (!P.role) { C.toast('Pehle Watch Party start ya join karein'); return Promise.resolve({ ok: false, error: 'no_party' }) }
    if (P.role === 'host' && P.host) {
      var h = P.host
      if (!h.addr) { floatReaction(emoji, h.host); return Promise.resolve({ ok: true, local: true }) }
      return httpJson('http://' + h.addr + '/api/party/react', { token: h.token, emoji: emoji }).then(function (r) {
        if (r && r.ok) { if (r.reaction && r.reaction.id != null) P.seen[String(r.reaction.id)] = 1; floatReaction(emoji, h.host || 'Host'); return { ok: true } }
        floatReaction(emoji, h.host || 'Host'); return { ok: true, local: true }
      })
    }
    if (P.role === 'guest' && P.guest) {
      var g = P.guest
      return httpJson(g.base + '/api/party/react', { token: g.token, emoji: emoji }).then(function (r) {
        if (r && r.ok) { if (r.reaction && r.reaction.id != null) P.seen[String(r.reaction.id)] = 1; floatReaction(emoji, 'You'); return { ok: true } }
        C.toast('Reaction nahi gaya'); return { ok: false, error: (r && r.error) || 'send_failed' }
      })
    }
    return Promise.resolve({ ok: false, error: 'no_party' })
  }
  function sendControl(action, value) {
    action = String(action || '')
    if (!allowedControl(action)) return Promise.resolve({ ok: false, error: 'bad_action' })
    if (!P.role) { C.toast('Pehle Watch Party join karein'); return Promise.resolve({ ok: false, error: 'no_party' }) }
    if (P.role === 'host') {
      var ok = applyHostControl({ action: action, value: value, from: 'Host' })
      return Promise.resolve({ ok: ok, local: true })
    }
    if (P.role === 'guest' && P.guest) {
      var g = P.guest
      var body = { token: g.token, action: action }
      if (action === 'seek') body.positionSec = Number(value) || 0
      if (action === 'seekRel') body.deltaSec = Number(value) || 0
      return httpJson(g.base + '/api/party/control', body).then(function (r) {
        if (r && r.ok) return { ok: true, control: r.control || null }
        C.toast('Remote control nahi gaya'); return { ok: false, error: (r && r.error) || 'send_failed' }
      })
    }
    return Promise.resolve({ ok: false, error: 'no_party' })
  }

  /* ---------------- Party dialog ---------------- */
  function qrSvg(invite) {
    try {
      var rem = window.__luciferRemote
      if (rem && rem._test && typeof rem._test.qrSvg === 'function') return rem._test.qrSvg(String(invite || ''), 228)
    } catch (e) { /* ignore */ }
    return ''
  }
  function rxRowHtml() {
    return '<div class="vs-party-rxrow">' + EMOJIS.map(function (e) {
      return '<button type="button" class="vs-party-rx" data-f role="button" data-party-rx="' + e + '" aria-label="React ' + e + '">' + e + '</button>'
    }).join('') + '</div>'
  }
  function partyModalHtml() {
    var html = '<h3>Watch Party 2.0</h3><div class="vs-lab-lead">Same Wi-Fi par TV + Phone + PC synced — QR invite, synced play/pause, emoji reactions aur guest ka phone remote.</div>'
    if (P.role === 'host' && P.host) {
      var qr = qrSvg(P.host.invite)
      var names = (P.guests || []).map(function (g) { return g.name }).filter(Boolean)
      html += '<div class="vs-party-grid"><div class="vs-party-qr" id="vsPartyQr">' + (qr || '<div style="font:600 13px/1.4 sans-serif;color:#111;padding:12px">QR unavailable<br>' + esc(P.host.addr) + '<br>Code ' + esc(P.host.code) + '</div>') + '</div>' +
        '<div class="vs-party-info"><div class="vs-party-live"><i></i>Hosting live · <span id="vsPartyParticipants">' + P.participants + '</span> watching</div>' +
        '<div class="vs-party-code" id="vsPartyCode">' + esc(P.host.code) + '</div>' +
        '<div class="vs-party-addr" id="vsPartyAddr">' + esc(P.host.addr) + '</div>' +
        '<div class="vs-party-meta">Room code ya QR scan karke friends ko bulao (phone app → Watch party → Join / Scan).<br>Invite: <span style="font-family:Consolas,monospace;font-size:12px;word-break:break-all">' + esc(P.host.invite) + '</span></div>' +
        '<div class="vs-party-meta" id="vsPartyGuests" style="margin-top:6px">' + (names.length ? 'Joined: ' + esc(names.join(', ')) : 'Abhi koi guest join nahi hua — QR scan karwao.') + '</div>' +
        '<div class="vs-lab-desc" style="margin:10px 0 4px">Reactions bhejo:</div>' + rxRowHtml() +
        '<div class="vs-party-actions"><div class="vs-lab-btn danger" data-f role="button" data-party-act="stop">Stop party</div><div class="vs-lab-btn" data-f role="button" data-party-act="done">Done</div></div></div></div>'
      return html
    }
    if (P.role === 'guest' && P.guest) {
      html += '<div class="vs-party-live"><i></i>Joined party · Host <b>' + esc(P.guest.host || 'Host') + '</b> · <span id="vsPartyParticipants">' + P.participants + '</span> watching</div>' +
        '<div class="vs-party-code">' + esc(P.guest.code) + '</div><div class="vs-party-addr">' + esc(P.guest.addr) + '</div>' +
        '<div class="vs-party-meta">Playback host ke saath sync rehta hai. Neeche remote controls aur reactions hain — phone guest ke liye yahi remote hai.</div>' +
        '<div class="vs-lab-desc" style="margin:10px 0 6px">Guest remote</div>' +
        '<div class="vs-party-actions"><div class="vs-lab-btn primary" data-f role="button" data-party-ctrl="toggle">▶ / ⏸ Play / Pause</div>' +
        '<div class="vs-lab-btn" data-f role="button" data-party-ctrl="seekBack">−10s</div><div class="vs-lab-btn" data-f role="button" data-party-ctrl="seekFwd">+10s</div></div>' +
        '<div class="vs-lab-desc" style="margin:12px 0 4px">Reactions</div>' + rxRowHtml() +
        '<div class="vs-party-actions"><div class="vs-lab-btn danger" data-f role="button" data-party-act="leave">Leave party</div><div class="vs-lab-btn" data-f role="button" data-party-act="done">Done</div></div>'
      return html
    }
    html += '<div class="vs-lab-sec" style="margin:0 0 12px;padding:14px 16px"><h2>Host a party</h2><div class="vs-lab-desc">Jo channel chal raha hai uska Watch Party start karo — QR invite aur 6-digit room code banta hai. Guests ke play/pause aur reactions yahin dikhenge.</div>' +
      '<div class="vs-party-actions"><div class="vs-lab-btn primary" data-f role="button" data-party-act="start">Start Watch Party (QR invite)</div></div></div>' +
      '<div class="vs-lab-sec" style="margin:0;padding:14px 16px"><h2>Join a party</h2><div class="vs-lab-desc">Host ki screen par dikha address aur 6-digit code daalo (ya phone par QR scan karke wahi address/code daalo).</div>' +
      '<div class="vs-party-join"><input class="vs-lab-input" id="vsPartyAddr" type="text" placeholder="Host address e.g. 192.168.0.5:47831" autocomplete="off" spellcheck="false">' +
      '<input class="vs-lab-input" id="vsPartyCode" type="text" inputmode="numeric" maxlength="6" placeholder="6-digit code" autocomplete="off"></div>' +
      '<div style="margin-top:8px"><input class="vs-lab-input" id="vsPartyName" type="text" maxlength="32" placeholder="Your name (optional)" autocomplete="off"></div>' +
      '<div class="vs-lab-desc" id="vsPartyMsg" style="min-height:20px;margin:8px 0 0;color:#ffd98a"></div>' +
      '<div class="vs-party-actions"><div class="vs-lab-btn primary" data-f role="button" data-party-act="join">Join party</div><div class="vs-lab-btn" data-f role="button" data-party-act="done">Done</div></div></div>'
    return html
  }
  function bindPartyModal() {
    var bg = C.modals.party && C.modals.party.bg
    if (!bg || bg.__labsPartyBound) return
    bg.__labsPartyBound = true
    bg.addEventListener('click', function (ev) {
      var t = ev.target
      while (t && t !== bg) {
        if (t.getAttribute) {
          var act = t.getAttribute('data-party-act')
          if (act) {
            ev.preventDefault(); ev.stopPropagation()
            if (act === 'start') { t.textContent = 'Starting…'; startHost(); return }
            if (act === 'stop') { stopHost(); renderPartyModal(); return }
            if (act === 'leave') { leaveParty(); renderPartyModal(); return }
            if (act === 'done') { C.closeModal('party'); return }
            if (act === 'join') {
              var addr = (bg.querySelector('#vsPartyAddr') || {}).value || ''
              var code = (bg.querySelector('#vsPartyCode') || {}).value || ''
              var nm = (bg.querySelector('#vsPartyName') || {}).value || ''
              var msg = bg.querySelector('#vsPartyMsg'); if (msg) msg.textContent = 'Joining…'
              joinParty(addr, code, nm).then(function (r) { if (!r || !r.ok) { var m2 = bg.querySelector('#vsPartyMsg'); if (m2) m2.textContent = 'Join nahi hua: ' + ((r && r.error) || 'error') } else { renderPartyModal() } })
              return
            }
          }
          var ctrl = t.getAttribute('data-party-ctrl')
          if (ctrl) {
            ev.preventDefault(); ev.stopPropagation()
            if (ctrl === 'toggle') sendControl('toggle').then(function (r) { if (r && r.ok) C.toast('Play/Pause bheja') })
            else if (ctrl === 'seekBack') sendControl('seekRel', -10).then(function (r) { if (r && r.ok) C.toast('−10s bheja') })
            else if (ctrl === 'seekFwd') sendControl('seekRel', 10).then(function (r) { if (r && r.ok) C.toast('+10s bheja') })
            return
          }
          var rx = t.getAttribute('data-party-rx')
          if (rx) { ev.preventDefault(); ev.stopPropagation(); sendReaction(rx); return }
        }
        t = t.parentNode
      }
    })
    ;['#vsPartyCode'].forEach(function (sel) {
      var inp = bg.querySelector(sel); if (!inp) return
      inp.addEventListener('input', function () { inp.value = String(inp.value || '').replace(/\D/g, '').slice(0, 6) })
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); var j = bg.querySelector('[data-party-act="join"]'); if (j) j.click() } ev.stopPropagation() })
    })
    var a = bg.querySelector('#vsPartyAddr'); if (a) a.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); var j = bg.querySelector('[data-party-act="join"]'); if (j) j.click() } ev.stopPropagation() })
    var n = bg.querySelector('#vsPartyName'); if (n) n.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); var j = bg.querySelector('[data-party-act="join"]'); if (j) j.click() } ev.stopPropagation() })
  }
  function renderPartyModal() {
    C.openModal('party', 'vs-party-modal', partyModalHtml(), function () { P.modalOpen = false })
    P.modalOpen = true
    bindPartyModal()
    P.partySig = partySignature()
    updateHudLabel()
  }
  function partySignature() { return P.role + '|' + (P.role === 'host' && P.host ? P.host.code + '|' + P.host.addr : '') + (P.role === 'guest' && P.guest ? P.guest.code + '|' + P.guest.addr : '') + '|' + P.participants + '|' + (P.guests || []).map(function (g) { return g.name }).join(',') }
  function updatePartyModalLive() {
    if (!P.modalOpen) return
    var sig = partySignature()
    var bg = C.modals.party && C.modals.party.bg
    if (!bg) return
    if (sig !== P.partySig) {
      // During host/guest session, re-render to reflect participants / guests names. None-state has inputs so refresh message only.
      var hasInput = !!bg.querySelector('.vs-party-join input')
      if (!hasInput) { renderPartyModal(); return }
      P.partySig = sig
    }
    var cnt = bg.querySelector('#vsPartyParticipants'); if (cnt) cnt.textContent = String(P.participants)
    var gEl = bg.querySelector('#vsPartyGuests')
    if (gEl && P.role === 'host') {
      var names = (P.guests || []).map(function (g) { return g.name }).filter(Boolean)
      gEl.textContent = names.length ? 'Joined: ' + names.join(', ') : 'Abhi koi guest join nahi hua — QR scan karwao.'
    }
  }
  function openParty() {
    if (!partyCfgOn()) { C.blockedToast('Watch Party 2.0'); return }
    if (C.parentalLocked()) return
    try { if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen && window.__luciferQuickGuide.isOpen()) window.__luciferQuickGuide.close({ navigating: true }) } catch (e) { /* ignore */ }
    renderPartyModal()
  }

  /* ---------------- Reaction bar + HUD button ---------------- */
  function ensurePartyBar(force) {
    var active = !!(P.role && ((P.role === 'host' && P.host && P.host.active) || (P.role === 'guest' && P.guest)))
    if (!partyCfgOn()) active = false
    var old = document.getElementById('vsPartyBar')
    if (!active) { if (old && old.parentNode) old.parentNode.removeChild(old); return }
    var scr = document.querySelector('.screen') || document.body
    if (!scr) return
    if (!old || force) {
      if (old && old.parentNode) old.parentNode.removeChild(old)
      var bar = C.el('div', 'vs-party-bar')
      bar.id = 'vsPartyBar'
      bar.innerHTML = '<span class="vs-party-bar-lbl">Watch Party' + (P.guest && P.guest.synced ? ' · synced' : '') + '</span>' +
        BAR_EMOJIS.map(function (e) { return '<button type="button" class="vs-party-rx" data-f role="button" data-party-rx="' + e + '" aria-label="React ' + e + '">' + e + '</button>' }).join('') +
        (P.role === 'guest' ? '<button type="button" class="vs-party-bar-ctrl" data-f role="button" data-party-ctrl="toggle">▶ / ⏸</button><button type="button" class="vs-party-bar-ctrl" data-f role="button" data-party-ctrl="seekBack">−10s</button><button type="button" class="vs-party-bar-ctrl" data-f role="button" data-party-ctrl="seekFwd">+10s</button>' : '') +
        '<button type="button" class="vs-party-bar-ctrl" data-f role="button" data-party-act="open">Party</button>'
      bar.addEventListener('click', function (ev) {
        var t = ev.target
        while (t && t !== bar) {
          if (t.getAttribute) {
            var rx = t.getAttribute('data-party-rx'); if (rx) { ev.preventDefault(); ev.stopPropagation(); sendReaction(rx); return }
            var ctrl = t.getAttribute('data-party-ctrl'); if (ctrl) {
              ev.preventDefault(); ev.stopPropagation()
              if (ctrl === 'toggle') sendControl('toggle')
              else if (ctrl === 'seekBack') sendControl('seekRel', -10)
              else if (ctrl === 'seekFwd') sendControl('seekRel', 10)
              return
            }
            if (t.getAttribute('data-party-act') === 'open') { ev.preventDefault(); ev.stopPropagation(); openParty(); return }
          }
          t = t.parentNode
        }
      })
      scr.appendChild(bar)
    } else if (old.parentNode !== scr) scr.appendChild(old)
  }
  function updateHudLabel() {
    var btn = document.querySelector('.vs-party-hud [data-party-btn="open"]')
    if (!btn) return
    var active = !!(P.role && ((P.role === 'host' && P.host) || (P.role === 'guest' && P.guest)))
    var lbl = active ? 'Party · ' + P.participants : 'Watch Party'
    var sp = btn.querySelector('.vs-party-hud-lbl'); if (sp && sp.textContent !== lbl) sp.textContent = lbl
    btn.classList.toggle('on', active)
  }
  function ensurePartyHud() {
    var player = document.querySelector('.screen.player')
    if (!player || !partyCfgOn()) return
    var top = player.querySelector('.vs-ap-top')
    if (!top) return
    if (!top.querySelector('.vs-party-hud')) {
      var box = C.el('div', 'vs-party-hud')
      box.innerHTML = '<button type="button" class="vs-party-btn vs-ap-focus" data-f data-party-btn="open" aria-label="Watch Party"><span aria-hidden="true">🎉</span><span class="vs-party-hud-lbl">Watch Party</span></button>'
      box.querySelector('button').addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); openParty() })
      top.appendChild(box)
    }
    updateHudLabel()
  }
  C.onTick(function () {
    try { ensurePartyHud() } catch (e) { /* ignore */ }
    try { ensurePartyBar(false) } catch (e) { /* ignore */ }
    if (!partyCfgOn()) {
      if (P.role === 'host') stopHost(true)
      if (P.role === 'guest') leaveGuestLocal(true)
      var bar = document.getElementById('vsPartyBar'); if (bar && bar.parentNode) bar.parentNode.removeChild(bar)
      var hud = document.querySelector('.vs-party-hud'); if (hud && hud.parentNode) hud.parentNode.removeChild(hud)
    }
  })

  window.__luciferParty = {
    open: openParty,
    close: function () { C.closeModal('party') },
    startHost: startHost,
    stopHost: stopHost,
    join: joinParty,
    leave: function () { return leaveParty() },
    sendReaction: sendReaction,
    sendControl: sendControl,
    emojis: EMOJIS.slice(),
    summary: function () {
      if (P.role === 'host' && P.host) return 'Hosting · Room ' + P.host.code + ' · ' + P.participants + ' watching'
      if (P.role === 'guest' && P.guest) return 'Joined · Room ' + P.guest.code
      return 'Open'
    },
    state: function () {
      return {
        role: P.role || 'none', active: !!(P.role && ((P.role === 'host' && P.host) || (P.role === 'guest' && P.guest))),
        host: P.host ? { active: !!P.host.active, code: P.host.code, room: P.host.room, addr: P.host.addr, invite: P.host.invite, host: P.host.host } : null,
        guest: P.guest ? { addr: P.guest.addr, code: P.guest.code, room: P.guest.room, host: P.guest.host, synced: !!P.guest.synced, missing: P.guest.missing } : null,
        participants: P.participants, guests: (P.guests || []).map(function (g) { return g.name }),
        lastReaction: P.lastReaction, floatCount: P.floats, controlsApplied: P.controlsApplied, modalOpen: P.modalOpen,
        bar: !!document.getElementById('vsPartyBar'), hudButton: !!document.querySelector('.vs-party-hud [data-party-btn="open"]'),
      }
    },
    _test: { allowedEmoji: allowedEmoji, allowedControl: allowedControl, applyHostControl: applyHostControl, guestApplyState: guestApplyState, currentSnapshot: currentSnapshot, normalizeAddr: normalizeAddr, floatReaction: floatReaction, hostCall: hostCall, processReactions: processReactions },
  }
  LABS.party = window.__luciferParty
})();
/* LUCIFER_LABS_PARTY_END */
