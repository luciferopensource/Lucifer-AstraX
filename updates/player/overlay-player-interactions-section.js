/* ------------------------------------------------------------------ *
 *  Player & Watch Party — Cool Micro-interactions (shared TV/Desktop overlay)
 *  - Double-tap seek ripple (±10s) · long-press 2x speed pill
 *  - Brightness / volume bubble HUD (vertical drag, left = brightness, right = volume)
 *  - Draggable mini-player with snap-to-corner (persisted)
 *  - Mirror pills with expiry dot (uses __luciferLinkExpiry)
 *  - Watch Party floating emoji reactions + guest avatars
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferPlayerInteractionsInstalled) return
  window.__luciferPlayerInteractionsInstalled = true
  var VERSION = '1.0'
  var S = { lastTap: 0, lastSide: '', ripples: 0, speedPills: 0, bubbles: 0, snaps: 0, floats: 0, lastReaction: '', mirrors: 0, avatars: 0 }
  var MINI_KEY = 'lucifer.motion.miniCorner'
  var lastReactionSeen = ''
  function css() {
    if (document.getElementById('vs-pi-style')) return
    var st = document.createElement('style'); st.id = 'vs-pi-style'
    st.textContent = [
      '.vs-pi-ripple{position:absolute;z-index:60;width:74px;height:74px;margin:-37px 0 0 -37px;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;display:flex;align-items:center;justify-content:center;flex-direction:column;font:800 12px/1.1 system-ui,"Segoe UI",sans-serif;pointer-events:none;animation:vsPiRipple .55s ease-out both}',
      '.vs-pi-ripple b{font-size:17px;line-height:1}',
      '@keyframes vsPiRipple{0%{transform:scale(.55);opacity:.95}60%{transform:scale(1.25);opacity:.7}100%{transform:scale(1.55);opacity:0}}',
      '.vs-pi-speed{position:absolute;left:50%;top:22px;transform:translateX(-50%);z-index:62;padding:8px 18px;border-radius:999px;background:rgba(10,14,24,.9);color:#fff;font:800 14px/1.2 system-ui,"Segoe UI",sans-serif;display:flex;align-items:center;gap:8px;pointer-events:none;box-shadow:0 10px 28px rgba(0,0,0,.4);animation:vsPiPop .22s cubic-bezier(.2,1.25,.3,1) both}',
      '.vs-pi-speed b{color:#38e8ff;font-size:17px}',
      '@keyframes vsPiPop{from{opacity:0;transform:translateX(-50%) translateY(-8px) scale(.92)}to{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}}',
      '.vs-pi-bubble{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);z-index:63;min-width:84px;padding:12px 16px;border-radius:18px;background:rgba(10,14,24,.92);color:#fff;font:800 15px/1.2 system-ui,"Segoe UI",sans-serif;text-align:center;pointer-events:none;box-shadow:0 14px 36px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.1)}',
      '.vs-pi-bubble .ic{font-size:22px;display:block;margin-bottom:3px}',
      '.vs-pi-bubble .bar{height:4px;border-radius:99px;background:rgba(255,255,255,.16);margin-top:8px;overflow:hidden}',
      '.vs-pi-bubble .bar i{display:block;height:100%;background:#38e8ff;border-radius:99px}',
      '.vs-pi-mirrors{position:absolute;left:18px;top:16px;z-index:58;display:flex;flex-wrap:wrap;gap:8px;max-width:70%;pointer-events:none}',
      '.vs-pi-mirror{pointer-events:auto;display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:rgba(10,14,24,.72);color:#f2f5fa;font:700 11.5px/1.1 system-ui,"Segoe UI",sans-serif;cursor:pointer;border:1px solid rgba(255,255,255,.1)}',
      '.vs-pi-mirror.cur{background:rgba(56,232,255,.22);border-color:rgba(56,232,255,.5)}',
      '.vs-pi-dot{width:7px;height:7px;border-radius:50%;flex:none;background:#8b94a6}',
      '.vs-pi-dot.good{background:#31d67b;box-shadow:0 0 7px rgba(49,214,123,.8)}',
      '.vs-pi-dot.warn{background:#ffd23f;box-shadow:0 0 7px rgba(255,210,63,.8)}',
      '.vs-pi-dot.bad{background:#ff4d6d;box-shadow:0 0 7px rgba(255,77,109,.85)}',
      '.vs-pi-float{position:fixed;z-index:9998;font-size:38px;pointer-events:none;animation:vsPiFloat 1.7s ease-out both;filter:drop-shadow(0 6px 14px rgba(0,0,0,.4))}',
      '@keyframes vsPiFloat{0%{opacity:0;transform:translateY(10px) scale(.6)}15%{opacity:1;transform:translateY(0) scale(1.15)}100%{opacity:0;transform:translateY(-170px) scale(.9)}}',
      '.vs-pi-avatars{position:fixed;right:22px;top:18px;z-index:9997;display:none;align-items:center;gap:-6px;pointer-events:none}',
      '.vs-pi-avatars.on{display:flex}',
      '.vs-pi-av{width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#38e8ff,#a855f7);color:#04141a;font:850 12px/32px system-ui,"Segoe UI",sans-serif;text-align:center;border:2px solid rgba(10,14,24,.85);margin-left:-7px;box-shadow:0 6px 16px rgba(0,0,0,.35)}',
      '.vs-mini.vs-pi-drag{position:fixed!important;z-index:9990!important;touch-action:none;cursor:grab}',
      '.vs-mini .vs-mini-bar{cursor:grab;touch-action:none}',
      '.vs-mini.vs-pi-snapping{transition:left .2s cubic-bezier(.2,.8,.2,1),top .2s cubic-bezier(.2,.8,.2,1)}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function playerEl() { return document.querySelector('.screen.player') }
  function playerVideo() { var p = playerEl(); return p ? p.querySelector('video') : null }

  /* ---------------- 1) double-tap ripple + long-press 2x ---------------- */
  var holdTimer = 0, held = false, prevRate = 1, pressStart = null
  function clearHold() { if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0 } }
  function ripple(side, x, y) {
    var p = playerEl(); if (!p) return
    try {
      var r = p.getBoundingClientRect(), el = document.createElement('div'); el.className = 'vs-pi-ripple'
      el.style.left = (x - r.left) + 'px'; el.style.top = (y - r.top) + 'px'
      el.innerHTML = '<b>' + (side === 'left' ? '⏪' : '⏩') + '</b>' + (side === 'left' ? '−10s' : '+10s')
      p.appendChild(el); S.ripples++
      setTimeout(function () { try { el.remove() } catch (e) { } }, 600)
      var v = playerVideo()
      if (v) {
        var live = !isFinite(v.duration) || v.duration > 86400 || v.duration <= 0
        if (!live && isFinite(v.currentTime)) { try { v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + (side === 'left' ? -10 : 10))) } catch (e) { } }
      }
    } catch (e) { /* ignore */ }
  }
  function showSpeed() {
    var p = playerEl(); if (!p) return
    if (!p.querySelector('.vs-pi-speed')) { var d = document.createElement('div'); d.className = 'vs-pi-speed'; d.innerHTML = '<b>2x</b> ▶▶ Speed — release to stop'; p.appendChild(d); S.speedPills++ }
  }
  function hideSpeed() { try { var d = document.querySelector('.vs-pi-speed'); if (d) d.remove() } catch (e) { } }
  function isControl(t) { return !!(t && t.closest && t.closest('button,.btn,.vs-ap-btn,.vs-ap-ctl,.hud,.vs-ap,.vs-doc-hud,.vs-doc-group,.vs-mini,[data-f],input')) }
  document.addEventListener('pointerdown', function (ev) {
    var p = playerEl(); if (!p || !p.contains(ev.target) || isControl(ev.target)) return
    pressStart = { x: ev.clientX, y: ev.clientY, t: Date.now(), bubble: false }
    clearHold()
    holdTimer = setTimeout(function () {
      holdTimer = 0; held = true; var v = playerVideo()
      if (v) { prevRate = v.playbackRate || 1; try { v.playbackRate = 2 } catch (e) { } }
      showSpeed()
    }, 560)
  }, true)
  document.addEventListener('pointerup', function (ev) {
    clearHold()
    if (held) { held = false; var v = playerVideo(); if (v) { try { v.playbackRate = prevRate || 1 } catch (e) { } } hideSpeed(); pressStart = null; return }
    var p = playerEl(); if (!p || !pressStart) { pressStart = null; return }
    if (pressStart.bubble) { pressStart = null; return }
    var moved = Math.abs(ev.clientX - pressStart.x) + Math.abs(ev.clientY - pressStart.y)
    pressStart = null
    if (moved > 18 || isControl(ev.target)) return
    var rect = p.getBoundingClientRect(), side = ev.clientX < rect.left + rect.width / 2 ? 'left' : 'right', now = Date.now()
    if (now - S.lastTap < 320 && S.lastSide === side) { S.lastTap = 0; ripple(side, ev.clientX, ev.clientY) }
    else { S.lastTap = now; S.lastSide = side }
  }, true)
  document.addEventListener('pointercancel', function () { clearHold(); if (held) { held = false; hideSpeed(); var v = playerVideo(); if (v) { try { v.playbackRate = prevRate || 1 } catch (e) { } } } pressStart = null }, true)

  /* ---------------- 2) brightness / volume bubble HUD ---------------- */
  var drag = null, bubbleTimer = 0
  function bubble(icon, label, pct, color) {
    var p = playerEl(); if (!p) return
    var b = p.querySelector('.vs-pi-bubble')
    if (!b) { b = document.createElement('div'); b.className = 'vs-pi-bubble'; p.appendChild(b); S.bubbles++ }
    b.innerHTML = '<span class="ic">' + icon + '</span>' + label + '<div class="bar"><i style="width:' + Math.round(pct * 100) + '%;background:' + color + '"></i></div>'
    if (bubbleTimer) clearTimeout(bubbleTimer)
    bubbleTimer = setTimeout(function () { try { b.remove() } catch (e) { } bubbleTimer = 0 }, 1100)
  }
  document.addEventListener('pointerdown', function (ev) {
    var p = playerEl(); if (!p || !p.contains(ev.target) || isControl(ev.target)) return
    if (pressStart) { drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, side: ev.clientX < p.getBoundingClientRect().left + p.getBoundingClientRect().width / 2 ? 'brightness' : 'volume', startVol: (playerVideo() && isFinite(playerVideo().volume)) ? playerVideo().volume : 1, startBright: 1, active: false }; try { drag.startBright = Number(String(p.style.filter || '').match(/brightness\(([\d.]+)\)/) ? String(p.style.filter).match(/brightness\(([\d.]+)\)/)[1] : 1) || 1 } catch (e) { } }
  }, true)
  document.addEventListener('pointermove', function (ev) {
    if (!drag || ev.pointerId !== drag.id) return
    var dy = drag.y - ev.clientY
    if (!drag.active) { if (Math.abs(dy) < 14) return; drag.active = true; if (pressStart) pressStart.bubble = true; clearHold() }
    if (drag.side === 'brightness') {
      var b = Math.max(.4, Math.min(1.5, drag.startBright + dy / 220)); var p = playerEl(); if (p) p.style.filter = 'brightness(' + b.toFixed(2) + ')'; bubble('☀️', 'Brightness', (b - .4) / 1.1, '#ffd23f')
    } else {
      var v = playerVideo(); var vol = Math.max(0, Math.min(1, drag.startVol + dy / 180)); if (v) { try { v.volume = vol } catch (e) { } } bubble('🔊', 'Volume', vol, '#38e8ff')
    }
  }, true)
  document.addEventListener('pointerup', function () { drag = null }, true)

  /* ---------------- 3) draggable mini-player snap-to-corner ---------------- */
  function applyCorner(host, corner) {
    var w = host.offsetWidth || 240, h = host.offsetHeight || 160, vw = window.innerWidth, vh = window.innerHeight, m = 16
    var left = /right/.test(corner) ? vw - w - m : m, top = /bottom/.test(corner) ? vh - h - m : m
    host.classList.add('vs-mini', 'vs-pi-drag'); host.style.left = left + 'px'; host.style.top = top + 'px'; host.style.right = 'auto'; host.style.bottom = 'auto'
  }
  var miniDrag = null
  document.addEventListener('pointerdown', function (ev) {
    var bar = ev.target && ev.target.closest ? ev.target.closest('.vs-mini .vs-mini-bar, .vs-mini.vs-labs-mini .vs-mini-bar') : null
    if (!bar || (ev.target.closest && ev.target.closest('[data-mini-act],button'))) return
    var host = bar.closest('.vs-mini'); if (!host) return
    var r = host.getBoundingClientRect()
    miniDrag = { host: host, id: ev.pointerId, dx: ev.clientX - r.left, dy: ev.clientY - r.top }
    host.classList.add('vs-pi-drag'); host.classList.remove('vs-pi-snapping')
    try { bar.setPointerCapture(ev.pointerId) } catch (e) { }
    ev.preventDefault(); ev.stopPropagation()
  }, true)
  document.addEventListener('pointermove', function (ev) {
    if (!miniDrag || ev.pointerId !== miniDrag.id) return
    var h = miniDrag.host, vw = window.innerWidth, vh = window.innerHeight
    h.style.left = Math.max(4, Math.min(vw - (h.offsetWidth || 200) - 4, ev.clientX - miniDrag.dx)) + 'px'
    h.style.top = Math.max(4, Math.min(vh - (h.offsetHeight || 140) - 4, ev.clientY - miniDrag.dy)) + 'px'
    h.style.right = 'auto'; h.style.bottom = 'auto'
    ev.preventDefault()
  }, true)
  document.addEventListener('pointerup', function (ev) {
    if (!miniDrag || ev.pointerId !== miniDrag.id) return
    var h = miniDrag.host, r = h.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight
    var corner = (r.left + r.width / 2 > vw / 2 ? 'right' : 'left') + '-' + (r.top + r.height / 2 > vh / 2 ? 'bottom' : 'top')
    h.classList.add('vs-pi-snapping'); applyCorner(h, corner); S.snaps++
    try { localStorage.setItem(MINI_KEY, corner) } catch (e) { }
    setTimeout(function () { try { h.classList.remove('vs-pi-snapping') } catch (e) { } }, 260)
    miniDrag = null
  }, true)

  /* ---------------- 4) mirror pills with expiry dot ---------------- */
  function mirrorSources() { try { var ap = window.__luciferAstraPlayer; return (ap && typeof ap.channelSources === 'function' && (ap.channelSources() || [])) || [] } catch (e) { return [] } }
  function dotFor(src) {
    var L = window.__luciferLinkExpiry; if (!L) return 'none'
    try { var inf = L.info(src.url || '', src.headers || null); if (!inf || inf.status === 'none') return 'none'; return inf.status === 'expired' ? 'bad' : (inf.status === 'soon' ? 'warn' : 'good') } catch (e) { return 'none' }
  }
  function renderMirrors() {
    var p = playerEl(); if (!p) return
    var srcs = mirrorSources(); if (!srcs.length) { var old = p.querySelector('.vs-pi-mirrors'); if (old) old.remove(); S.mirrors = 0; return }
    var row = p.querySelector('.vs-pi-mirrors')
    if (!row) { row = document.createElement('div'); row.className = 'vs-pi-mirrors'; p.appendChild(row) }
    var sig = srcs.map(function (s) { return (s.id || '') + ':' + (s.current ? '1' : '0') + ':' + dotFor(s) + ':' + (s.name || '') }).join('|')
    if (row.getAttribute('data-sig') === sig) return
    row.setAttribute('data-sig', sig); row.innerHTML = ''; S.mirrors = srcs.length
    srcs.forEach(function (s) {
      var el = document.createElement('div'); el.className = 'vs-pi-mirror' + (s.current ? ' cur' : ''); el.setAttribute('data-f', ''); el.setAttribute('role', 'button'); el.setAttribute('data-pi-mirror', String(s.id || ''))
      var dot = document.createElement('i'); dot.className = 'vs-pi-dot ' + dotFor(s); el.appendChild(dot)
      var sp = document.createElement('span'); sp.textContent = String(s.name || s.id || 'Mirror'); el.appendChild(sp)
      el.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        try { var ap = window.__luciferAstraPlayer, ch = window.__v && window.__v.currentChannel && window.__v.currentChannel(); if (ap && ch && typeof ap.switchSource === 'function') ap.switchSource(ch, s) } catch (e) { }
      })
      row.appendChild(el)
    })
  }

  /* ---------------- 5) Watch Party floating reactions + guest avatars ---------------- */
  function partyTick() {
    var party = window.__luciferParty; if (!party || typeof party.state !== 'function') return
    var ps; try { ps = party.state() } catch (e) { return }
    var active = !!(ps && (ps.role === 'host' || ps.role === 'guest') && ps.active)
    var av = document.getElementById('vsPiAvatars')
    if (!active) { if (av) av.classList.remove('on'); S.avatars = 0; lastReactionSeen = ''; return }
    if (!av) { av = document.createElement('div'); av.id = 'vsPiAvatars'; av.className = 'vs-pi-avatars'; document.body.appendChild(av) }
    var names = ['Host'].concat(Array.isArray(ps.guests) ? ps.guests : [])
    var sig = names.join('|')
    if (av.getAttribute('data-sig') !== sig) {
      av.setAttribute('data-sig', sig); av.innerHTML = ''; S.avatars = names.length
      names.slice(0, 7).forEach(function (n) { var a = document.createElement('div'); a.className = 'vs-pi-av'; a.title = n; a.textContent = String(n || '?').trim().slice(0, 1).toUpperCase(); av.appendChild(a) })
    }
    av.classList.add('on')
    var lr = ps.lastReaction ? (typeof ps.lastReaction === 'object' ? (ps.lastReaction.emoji || ps.lastReaction.text || '') : String(ps.lastReaction)) : ''
    var rid = ps.lastReaction && typeof ps.lastReaction === 'object' ? String(ps.lastReaction.id || ps.lastReaction.at || lr) : lr
    if (lr && rid && rid !== lastReactionSeen) {
      lastReactionSeen = rid; S.lastReaction = lr; S.floats++
      var f = document.createElement('div'); f.className = 'vs-pi-float'; f.textContent = lr
      f.style.left = (12 + Math.random() * 74) + 'vw'; f.style.top = (62 + Math.random() * 18) + 'vh'
      document.body.appendChild(f); setTimeout(function () { try { f.remove() } catch (e) { } }, 1800)
    }
  }

  function tick() {
    try { renderMirrors() } catch (e) { }
    try { partyTick() } catch (e) { }
    try { var mini = document.querySelector('.vs-mini.vs-labs-mini:not(.vs-pi-drag)'); if (mini && mini.getAttribute('data-pi-corner-init') !== '1') { mini.setAttribute('data-pi-corner-init', '1'); var c = localStorage.getItem(MINI_KEY); if (c) applyCorner(mini, c) } } catch (e) { }
  }
  function boot() { css(); setInterval(tick, 500); tick() }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  window.__luciferPlayerInteractions = {
    version: VERSION,
    state: function () { return Object.assign({ mirrors: (playerEl() ? playerEl().querySelectorAll('.vs-pi-mirror').length : 0), avatars: (document.getElementById('vsPiAvatars') || {}).classList && document.getElementById('vsPiAvatars').classList.contains('on') ? document.querySelectorAll('#vsPiAvatars .vs-pi-av').length : 0, miniCorner: (function () { try { return localStorage.getItem(MINI_KEY) || '' } catch (e) { return '' } })() }, S) },
    setMiniCorner: function (corner) { var m = document.querySelector('.vs-mini'); if (m) applyCorner(m, corner); try { localStorage.setItem(MINI_KEY, corner) } catch (e) { } return corner },
    _test: { tick: tick, ripple: ripple, dotFor: dotFor, renderMirrors: renderMirrors, partyTick: partyTick, state: S },
  }
})();
