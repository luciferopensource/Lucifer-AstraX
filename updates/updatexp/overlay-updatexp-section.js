/* ------------------------------------------------------------------ *
 *  Update Experience 2.0 (Desktop Windows overlay)
 *  - Background download banner when update is downloaded + verified
 *  - "Install on next restart" / "Restart & install" / "Remind later"
 *  - Tracks playback and tells the main process — never restarts while watching
 *  - Release notes from manifest shown in the ready card
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferUpdateXPInstalled) return
  var api = window.luciferDesktop
  if (!api || typeof api.installUpdate !== 'function') return // TV / Tizen builds no-op
  window.__luciferUpdateXPInstalled = true
  var VERSION = '1.0', REMIND_MS = 10 * 60 * 1000
  var S = { readyShown: 0, scheduled: 0, deferred: 0, watchingChanges: 0, remindLater: 0 }
  var info = null, banner = null, scheduled = false, installing = false, remindTimer = 0
  var wasWatching = null

  function css() {
    if (document.getElementById('vs-uxp-style')) return
    var st = document.createElement('style'); st.id = 'vs-uxp-style'
    st.textContent = [
      '#vsUxReady{position:fixed;right:18px;bottom:18px;z-index:10045;width:min(540px,calc(100vw - 36px));box-sizing:border-box;display:flex;flex-direction:column;gap:9px;padding:16px 18px;border-radius:20px;background:linear-gradient(150deg,rgba(56,232,255,.10),rgba(168,85,247,.08)),rgba(12,16,26,.97);color:#f4f6fb;border:1px solid rgba(56,232,255,.34);box-shadow:0 20px 55px rgba(0,0,0,.55);font:500 13px/1.4 system-ui,"Segoe UI",Roboto,sans-serif;animation:vsUxpIn .22s cubic-bezier(.2,1.2,.3,1) both}',
      '@keyframes vsUxpIn{from{opacity:0;transform:translateY(16px) scale(.97)}to{opacity:1;transform:none}}',
      '#vsUxReady .vs-uxp-kicker{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:850;letter-spacing:.12em;text-transform:uppercase;color:#38e8ff}',
      '#vsUxReady .vs-uxp-dot{width:8px;height:8px;border-radius:50%;background:#38e8ff;box-shadow:0 0 10px #38e8ff}',
      '#vsUxReady .vs-uxp-title{font-size:17px;font-weight:850;line-height:1.2;color:#fff}',
      '#vsUxReady .vs-uxp-meta{font-size:12px;color:#9aa6ba}',
      '#vsUxReady .vs-uxp-notes{font-size:12px;color:#c8d1e0;line-height:1.42;max-height:84px;overflow:auto;white-space:pre-line;padding-right:4px}',
      '#vsUxReady .vs-uxp-status{font-size:12px;font-weight:650;color:#ffd23f;min-height:0}',
      '#vsUxReady .vs-uxp-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}',
      '#vsUxReady .vs-uxp-btn{padding:9px 14px;border-radius:11px;background:rgba(255,255,255,.08);color:#f4f6fb;font:750 13px/1.1 system-ui,"Segoe UI",sans-serif;cursor:pointer;border:1px solid rgba(255,255,255,.12);white-space:nowrap}',
      '#vsUxReady .vs-uxp-btn:hover{background:rgba(255,255,255,.15)}',
      '#vsUxReady .vs-uxp-btn.pri{background:#38e8ff;color:#04141a;border-color:transparent}',
      '#vsUxReady .vs-uxp-btn.pri:hover{background:#fff}',
      '#vsUxReady .vs-uxp-btn.disabled{opacity:.5;pointer-events:none}',
      '#vsUxReady .vs-uxp-playing{padding:3px 9px;border-radius:999px;background:rgba(255,77,109,.18);color:#ff8fa3;font-size:10.5px;font-weight:800;letter-spacing:.04em}',
    ].join('\n')
    document.head.appendChild(st)
  }

  function isWatchingNow() {
    try {
      if (window.__v && window.__v.App && window.__v.App.name === 'player') return true
      var mini = document.querySelector('.vs-mini video')
      if (mini && !mini.paused && !mini.ended) return true
      var vids = document.querySelectorAll('.screen.player video')
      for (var i = 0; i < vids.length; i++) { if (!vids[i].paused && !vids[i].ended && vids[i].readyState >= 1) return true }
    } catch (e) { }
    return false
  }
  function tickActivity() {
    var w = isWatchingNow()
    if (w !== wasWatching) {
      wasWatching = w; S.watchingChanges++
      try { api.setUpdateActivity(w) } catch (e) { }
      refreshButtons()
    }
  }
  function setStatus(text) { try { var s = document.querySelector('#vsUxReady .vs-uxp-status'); if (s) s.textContent = String(text || '') } catch (e) { } }
  function refreshButtons() {
    if (!banner) return
    var restart = banner.querySelector('[data-uxp="now"]')
    var schedule = banner.querySelector('[data-uxp="next"]')
    var watching = isWatchingNow()
    var badge = banner.querySelector('.vs-uxp-playing')
    if (restart) {
      restart.classList.toggle('disabled', !!(scheduled || installing || watching))
      restart.textContent = installing ? 'Installing…' : (scheduled ? 'Scheduled' : (watching ? 'Restart after playback' : 'Restart & install'))
      restart.title = watching ? 'Playback chal raha hai — pehle playback band karein ya Install on next restart chunein' : ''
    }
    if (schedule) {
      schedule.classList.toggle('disabled', !!(scheduled || installing))
      schedule.textContent = scheduled ? 'Install on next restart set' : 'Install on next restart'
    }
    if (watching && badge) badge.style.display = 'inline-block'
    else if (badge) badge.style.display = 'none'
  }
  function hideBanner() {
    if (remindTimer) { clearTimeout(remindTimer); remindTimer = 0 }
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner)
    banner = null
  }
  function showBanner(nextInfo) {
    if (nextInfo && typeof nextInfo === 'object') info = nextInfo
    if (!info || !info.version) return false
    css(); hideBanner(); S.readyShown++
    banner = document.createElement('div'); banner.id = 'vsUxReady'; banner.setAttribute('role', 'status')
    var kicker = document.createElement('div'); kicker.className = 'vs-uxp-kicker'
    kicker.innerHTML = '<i class="vs-uxp-dot"></i>UPDATE READY · DOWNLOADED &amp; VERIFIED'
    var playing = document.createElement('span'); playing.className = 'vs-uxp-playing'; playing.textContent = 'PLAYBACK ACTIVE'; playing.style.display = 'none'; kicker.appendChild(playing)
    banner.appendChild(kicker)
    var title = document.createElement('div'); title.className = 'vs-uxp-title'; title.textContent = 'Lucifer AstraX ' + String(info.version) + ' ready to install'
    banner.appendChild(title)
    var meta = document.createElement('div'); meta.className = 'vs-uxp-meta'
    var mb = Number(info.size) > 0 ? (Number(info.size) >= 1048576 ? (Number(info.size) / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(Number(info.size) / 1024)) + ' KB') : ''
    meta.textContent = 'Aapke paas ' + (info.current || '') + ' hai' + (mb ? ' · ' + mb + ' background me download ho gaya' : '') + ' · abhi restart nahi hoga'
    banner.appendChild(meta)
    var notes = document.createElement('div'); notes.className = 'vs-uxp-notes'
    notes.textContent = String(info.notes || 'Update downloaded and verified. Install on next restart or restart now.').replace(/\s+\n/g, '\n').trim().slice(0, 700)
    banner.appendChild(notes)
    var status = document.createElement('div'); status.className = 'vs-uxp-status'; banner.appendChild(status)
    var actions = document.createElement('div'); actions.className = 'vs-uxp-actions'
    var next = document.createElement('div'); next.className = 'vs-uxp-btn pri'; next.setAttribute('data-uxp', 'next'); next.setAttribute('role', 'button'); next.setAttribute('tabindex', '0'); next.textContent = scheduled ? 'Install on next restart set' : 'Install on next restart'
    next.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation(); if (scheduled || installing) return
      setStatus('Scheduling install on next restart…')
      Promise.resolve(api.installUpdate({ mode: 'next-restart' })).then(function (r) {
        if (!r || !r.ok) { setStatus((r && r.error) || 'Could not schedule install'); return }
        scheduled = true; S.scheduled++; setStatus('Install on next restart set — app band hote hi update install hoga.'); refreshButtons()
      }).catch(function (e) { setStatus(String((e && e.message) || 'Could not schedule install')) })
    })
    var now = document.createElement('div'); now.className = 'vs-uxp-btn'; now.setAttribute('data-uxp', 'now'); now.setAttribute('role', 'button'); now.setAttribute('tabindex', '0'); now.textContent = 'Restart & install'
    now.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation(); if (installing || scheduled) return
      setStatus('Installing update — app restart ho raha hai…')
      Promise.resolve(api.installUpdate({ mode: 'now' })).then(function (r) {
        if (r && r.ok) { installing = true; setStatus('Installing update — app restart ho raha hai…'); refreshButtons(); return }
        if (r && r.deferred) { S.deferred++; setStatus('Playback chal raha hai — restart nahi kiya. Pehle playback band karein ya “Install on next restart” chunein.'); refreshButtons(); return }
        setStatus((r && r.error) || 'Could not install update'); refreshButtons()
      }).catch(function (e) { setStatus(String((e && e.message) || 'Could not install update')); refreshButtons() })
    })
    var later = document.createElement('div'); later.className = 'vs-uxp-btn'; later.setAttribute('data-uxp', 'later'); later.setAttribute('role', 'button'); later.setAttribute('tabindex', '0'); later.textContent = 'Remind later'
    later.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation(); S.remindLater++; hideBanner()
      if (!scheduled && !installing) remindTimer = setTimeout(function () { remindTimer = 0; try { if (!banner && info && !scheduled && !installing) showBanner(info) } catch (e) { } }, REMIND_MS)
    })
    actions.appendChild(next); actions.appendChild(now); actions.appendChild(later)
    banner.appendChild(actions)
    document.body.appendChild(banner)
    refreshButtons()
    return true
  }

  function handleReady(nextInfo) {
    if (!nextInfo || !nextInfo.version) return
    info = nextInfo; scheduled = false; installing = false
    showBanner(info)
  }

  try {
    if (typeof api.onUpdateReady === 'function') api.onUpdateReady(handleReady)
    if (typeof api.onUpdateScheduled === 'function') api.onUpdateScheduled(function () { scheduled = true; S.scheduled++; setStatus('Install on next restart set — app band hote hi update install hoga.'); refreshButtons() })
    if (typeof api.getUpdateState === 'function') {
      Promise.resolve(api.getUpdateState()).then(function (st) {
        if (!st) return
        if (st.ready && st.installerReady) { info = st.ready; scheduled = !!st.waitingForRestart; showBanner(info) }
      }).catch(function () { })
    }
  } catch (e) { }
  setInterval(tickActivity, 800); tickActivity()

  window.__luciferUpdateXP = {
    version: VERSION,
    state: function () {
      return { ready: info, banner: !!banner, scheduled: scheduled, installing: installing, watching: wasWatching === true, actions: S }
    },
    hide: hideBanner,
    _test: { showBanner: showBanner, hideBanner: hideBanner, isWatchingNow: isWatchingNow, tickActivity: tickActivity, refreshButtons: refreshButtons, setScheduled: function (v) { scheduled = !!v; refreshButtons() }, S: S },
  }
})();
