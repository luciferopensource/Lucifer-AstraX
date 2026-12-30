/* ------------------------------------------------------------------ *
 *  Settings, Sources & Feedback (shared TV / Desktop overlay)
 *  - Snackbar with Undo (favourite added, reminder set, source removed)
 *  - "What's New" sheet after update + in-app update banner
 *  - Empty states with Lucifer AstraX art + quick actions
 *  - Unified typography / light-theme contrast pass
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferFeedbackInstalled) return
  window.__luciferFeedbackInstalled = true
  var VERSION = '1.0', SEEN_KEY = 'lucifer.feedback.whatsNewSeen', LEG_KEY = 'lucifer.guide.legendCollapsed'
  var S = { snacks: 0, undos: 0, whatsNewOpens: 0, banners: 0, emptyStates: 0 }
  var currentSnack = null, snackTimer = 0
  function currentVersion() { try { return String((window.__v && window.__v.version) || '2.8.0') } catch (e) { return '2.8.0' } }
  function css() {
    if (document.getElementById('vs-fb-style')) return
    var st = document.createElement('style'); st.id = 'vs-fb-style'
    st.textContent = [
      '.vs-fb-snack{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:10050;display:flex;align-items:center;gap:18px;max-width:min(760px,92vw);padding:14px 20px;border-radius:16px;background:rgba(12,16,26,.96);color:#f4f6fb;font:600 16px/1.3 system-ui,"Segoe UI",Roboto,sans-serif;box-shadow:0 18px 46px rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.12);animation:vsFbIn .22s cubic-bezier(.2,1.2,.3,1) both}',
      '@keyframes vsFbIn{from{opacity:0;transform:translateX(-50%) translateY(16px) scale(.96)}to{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}}',
      '.vs-fb-snack .vs-fb-undo{padding:8px 16px;border-radius:10px;background:rgba(56,232,255,.18);color:#38e8ff;font-weight:800;cursor:pointer;white-space:nowrap;border:1px solid rgba(56,232,255,.35)}',
      '.vs-fb-snack .vs-fb-undo:hover{background:#38e8ff;color:#04141a}',
      '.vs-fb-snack .vs-fb-x{opacity:.6;cursor:pointer;font-size:18px;line-height:1}',
      '.vs-fb-whatsnew-bg{position:fixed;inset:0;z-index:10060;background:rgba(4,6,12,.72);display:flex;align-items:center;justify-content:center;padding:24px;animation:vsFbFade .2s ease both}',
      '@keyframes vsFbFade{from{opacity:0}to{opacity:1}}',
      '.vs-fb-whatsnew{width:min(760px,94vw);max-height:86vh;overflow:auto;border-radius:24px;padding:30px 34px 26px;background:linear-gradient(160deg,rgba(56,232,255,.10),rgba(168,85,247,.10)),var(--surface,#141824);color:var(--text,#fff);border:1px solid var(--hair,rgba(255,255,255,.12));box-shadow:0 30px 80px rgba(0,0,0,.55);animation:vsFbSheet .26s cubic-bezier(.2,1.2,.3,1) both}',
      '@keyframes vsFbSheet{from{opacity:0;transform:translateY(24px) scale(.97)}to{opacity:1;transform:none}}',
      '.vs-fb-wn-k{font-size:12px;font-weight:850;letter-spacing:.14em;color:#38e8ff;text-transform:uppercase}',
      '.vs-fb-wn-t{font-size:30px;font-weight:850;line-height:1.15;margin:6px 0 4px}',
      '.vs-fb-wn-s{font-size:15px;color:var(--muted,#9aa3b2);margin-bottom:16px}',
      '.vs-fb-wn-list{display:flex;flex-direction:column;gap:10px;margin-bottom:20px}',
      '.vs-fb-wn-li{display:flex;gap:10px;font-size:16px;line-height:1.35;padding:10px 14px;border-radius:14px;background:rgba(255,255,255,.06)}',
      '.vs-fb-wn-btn{display:inline-flex;align-items:center;justify-content:center;padding:13px 26px;border-radius:14px;background:var(--accent,#38e8ff);color:#04141a;font-weight:850;font-size:17px;cursor:pointer}',
      '.vs-fb-banner{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:10040;display:flex;align-items:center;gap:14px;padding:12px 18px;border-radius:16px;background:rgba(12,16,26,.96);color:#f4f6fb;font:600 15px/1.2 system-ui,"Segoe UI",Roboto,sans-serif;border:1px solid rgba(56,232,255,.35);box-shadow:0 16px 40px rgba(0,0,0,.45);animation:vsFbDown .25s cubic-bezier(.2,1.2,.3,1) both}',
      '@keyframes vsFbDown{from{opacity:0;transform:translateX(-50%) translateY(-16px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}',
      '.vs-fb-banner .btn{padding:8px 14px;border-radius:10px;font-weight:800;cursor:pointer}',
      '.vs-fb-banner .go{background:#38e8ff;color:#04141a}',
      '.vs-fb-banner .lt{background:rgba(255,255,255,.1);color:#fff}',
      '.vs-fb-empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:34px 20px;border-radius:22px;background:radial-gradient(circle at 50% 0%,rgba(56,232,255,.12),transparent 65%),var(--surface2,#141824);border:1px solid var(--hair,rgba(255,255,255,.1));color:var(--text,#fff)}',
      '.vs-fb-empty svg{width:78px;height:78px}',
      '.vs-fb-empty .t{font-size:20px;font-weight:850}',
      '.vs-fb-empty .s{font-size:14px;color:var(--muted,#9aa3b2);max-width:460px}',
      '.vs-fb-empty .acts{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px}',
      '.vs-fb-empty .qb{padding:10px 18px;border-radius:12px;background:var(--fill,rgba(255,255,255,.1));color:var(--text,#fff);font-weight:750;font-size:14px;cursor:pointer}',
      '.vs-fb-empty .qb.pri{background:var(--accent,#38e8ff);color:#04141a}',
      'html[data-vs-theme="light"]{--text:#0f172a!important;--text2:#334155!important;--muted:#5b6576!important;--hair:rgba(15,23,42,.14)!important}',
      'html[data-vs-theme="light"] body,html[data-vs-theme="light"] .screen{color:#0f172a}',
      'html[data-vs-theme="light"] .vs-health-stats,html[data-vs-theme="light"] .vs-health-expiry,html[data-vs-theme="light"] .vs-disc-sub,html[data-vs-theme="light"] .vs-lab-desc,html[data-vs-theme="light"] .vs-fb-empty .s{color:#4b5565!important}',
      'html[data-vs-theme="light"] .vs-health-row,html[data-vs-theme="light"] .vs-lab-row,html[data-vs-theme="light"] .vs-disc-card,html[data-vs-theme="light"] .vs-disc-pick{background:#f1f4f9!important;border-color:rgba(15,23,42,.12)!important}',
      'html[data-vs-theme="light"] .vs-health-name,html[data-vs-theme="light"] .vs-lab-rowlabel,html[data-vs-theme="light"] .vs-disc-card .nm,html[data-vs-theme="light"] .vs-disc-pick .nm{color:#0f172a!important}',
      'html[data-vs-theme="light"] .vs-exp-pill.good{color:#0f7a46!important}',
      'html[data-vs-theme="light"] .vs-exp-pill.warn{color:#8a5a00!important}',
      'html[data-vs-theme="light"] .vs-exp-pill.bad{color:#b3122f!important}',
      '.btn,.pill,.srow,.vs-lab-row,.vs-health-row,.vs-disc-chip{font-family:system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;line-height:1.25;letter-spacing:.005em}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function closeSnack() { if (snackTimer) { clearTimeout(snackTimer); snackTimer = 0 } if (currentSnack) { try { currentSnack.remove() } catch (e) { } currentSnack = null } }
  function snack(text, undoLabel, undoFn) {
    css(); closeSnack(); S.snacks++
    var el = document.createElement('div'); el.className = 'vs-fb-snack'; el.setAttribute('role', 'status')
    var sp = document.createElement('span'); sp.textContent = String(text || ''); el.appendChild(sp)
    if (typeof undoFn === 'function') {
      var u = document.createElement('div'); u.className = 'vs-fb-undo'; u.setAttribute('data-f', ''); u.setAttribute('role', 'button'); u.textContent = undoLabel || 'Undo'
      u.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); try { undoFn() } catch (e) { } S.undos++; closeSnack() })
      el.appendChild(u)
    }
    var x = document.createElement('div'); x.className = 'vs-fb-x'; x.textContent = '✕'; x.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); closeSnack() }); el.appendChild(x)
    document.body.appendChild(el); currentSnack = el
    snackTimer = setTimeout(closeSnack, 5000)
    return true
  }
  /* Hook favourite / reminder / source-remove clicks into snackbar + Undo */
  document.addEventListener('click', function (ev) {
    try {
      var t = ev.target && ev.target.closest ? ev.target.closest('.vs-qg-heart,[data-fav],[title*="favourite" i],[aria-label*="favourite" i],.vs-src-act.danger,[data-fb-remind]') : null
      if (!t) {
        var r = ev.target && ev.target.closest ? ev.target.closest('[title*="Remind" i],[aria-label*="Remind" i],[class*="bell"],[data-qg-remind]') : null
        if (r) { var rr = r; snack('Reminder set', 'Undo', function () { try { rr.click() } catch (e) { } }); return }
        return
      }
      var el = t, cls = String(t.className || ''), isFav = /fav|heart/i.test(cls) || /favourite/i.test((t.getAttribute('title') || '') + (t.getAttribute('aria-label') || '') + (t.getAttribute('data-fav') || '')), isRemove = /danger/.test(cls) && !!(t.closest && t.closest('.vs-srcmgr,.vs-srcedit'))
      var msg = isRemove ? 'Source removed' : (isFav ? 'Added to favourites' : 'Updated')
      snack(msg, 'Undo', function () { try { el.click() } catch (e) { } })
    } catch (e) { /* ignore */ }
  }, true)
  /* What's New sheet */
  var WN = [
    ['???', 'iOS-style slide switches ? Settings ke On/Off rows ab green/gray slider switch hain: tap ya drag karke on/off, white knob smooth slide hota hai (Windows, Android TV, webOS, Tizen + phone).'],
    ['??', 'Player HUD layout fix ? Watch Party pill ab top-right circular actions (PiP, fullscreen, close) ke upar overlap nahi karta; clock + source badge, Watch Party aur action buttons properly spaced hain.'],
    ['??', 'Remote Keys button ab player me bottom controls ke upar nahi aata (player me hidden), aur Home par Recent channels strip khuli ho to uske upar shift hota hai; legend bhi clean 2-column panel.'],
    ['??', 'Phone 2.8.3 me naya native IosSwitch: Settings, Appearance, Liquid Glass, Parental Lock, Reminders auto-switch, Player gestures aur Playback/Engine dialogs me.',],
    ['??', 'Hotstar Digital Playlist built-in + Next-Gen Suite continue; DRM/ClearKey/DASH/encrypted-HLS recording stays blocked.'],
  ]
function closeWhatsNew() { var b = document.querySelector('.vs-fb-whatsnew-bg'); if (b) b.remove(); try { localStorage.setItem(SEEN_KEY, currentVersion()) } catch (e) { } }
  function openWhatsNew(force) {
    css()
    if (document.querySelector('.vs-fb-whatsnew-bg')) return true
    S.whatsNewOpens++
    var bg = document.createElement('div'); bg.className = 'vs-fb-whatsnew-bg'
    var d = document.createElement('div'); d.className = 'vs-fb-whatsnew'
    d.innerHTML = '<div class="vs-fb-wn-k">What\'s New</div><div class="vs-fb-wn-t">Lucifer AstraX ' + currentVersion() + '</div><div class="vs-fb-wn-s">Aapke TV/PC par naye updates aa gaye hain — ye naya hai:</div>'
    var list = document.createElement('div'); list.className = 'vs-fb-wn-list'
    WN.forEach(function (x) { var li = document.createElement('div'); li.className = 'vs-fb-wn-li'; var i = document.createElement('span'); i.textContent = x[0]; var s = document.createElement('span'); s.textContent = x[1]; li.appendChild(i); li.appendChild(s); list.appendChild(li) })
    d.appendChild(list)
    var btn = document.createElement('div'); btn.className = 'vs-fb-wn-btn'; btn.setAttribute('data-f', ''); btn.setAttribute('role', 'button'); btn.textContent = 'Got it'; btn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); closeWhatsNew() })
    d.appendChild(btn)
    bg.appendChild(d); document.body.appendChild(bg)
    bg.addEventListener('click', function (ev) { if (ev.target === bg) closeWhatsNew() })
    return true
  }
  function maybeWhatsNew() {
    try { var seen = localStorage.getItem(SEEN_KEY); if (seen !== currentVersion() && !document.querySelector('.vs-fb-whatsnew-bg')) return openWhatsNew() } catch (e) { }
    return false
  }
  /* In-app update banner */
  function hideBanner() { var b = document.querySelector('.vs-fb-banner'); if (b) b.remove() }
  function showUpdate(ver, onCheck) {
    css(); hideBanner(); S.banners++
    var b = document.createElement('div'); b.className = 'vs-fb-banner'; b.setAttribute('role', 'status')
    var s = document.createElement('span'); s.textContent = '⬆ Update available' + (ver ? ' · v' + ver : ''); b.appendChild(s)
    var go = document.createElement('div'); go.className = 'btn go'; go.setAttribute('data-f', ''); go.setAttribute('role', 'button'); go.textContent = 'Check now'; go.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); try { if (typeof onCheck === 'function') onCheck(); else if (window.luciferDesktop && typeof window.luciferDesktop.checkForUpdates === 'function') window.luciferDesktop.checkForUpdates(); else if (window.__v && window.__v.Update && typeof window.__v.Update.check === 'function') window.__v.Update.check(); } catch (e) { } snack('Checking for updates…') }); b.appendChild(go)
    var lt = document.createElement('div'); lt.className = 'btn lt'; lt.setAttribute('data-f', ''); lt.setAttribute('role', 'button'); lt.textContent = 'Later'; lt.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); hideBanner() }); b.appendChild(lt)
    document.body.appendChild(b)
    return true
  }
  /* Empty states with Lucifer AstraX art + quick actions */
  var STAR = '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="vsFbG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38e8ff"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs><circle cx="50" cy="50" r="36" fill="none" stroke="url(#vsFbG)" stroke-width="4" opacity=".55"/><circle cx="50" cy="50" r="24" fill="none" stroke="url(#vsFbG)" stroke-width="3" opacity=".35" stroke-dasharray="5 6"/><path d="M50 18 L58 42 L84 50 L58 58 L50 82 L42 58 L16 50 L42 42 Z" fill="url(#vsFbG)"/><circle cx="50" cy="50" r="5" fill="#fff"/></svg>'
  function decorateEmpty(el, title, sub, actions) {
    if (!el || el.getAttribute('data-fb-empty') === '1') return
    el.setAttribute('data-fb-empty', '1'); css(); S.emptyStates++
    var t = title || 'Kuch nahi mila'
    el.innerHTML = STAR + '<div class="t"></div><div class="s"></div><div class="acts"></div>'
    el.querySelector('.t').textContent = t; el.querySelector('.s').textContent = sub || 'Try another source, category ya search.'
    var acts = el.querySelector('.acts')
    ;(actions || [['Open Guide', function () { try { __luciferQuickGuide.open() } catch (e) { } }, true], ['Search channels', function () { try { __v.App.go('search') } catch (e) { } }, false], ['Add source', function () { try { __luciferSourceApi.open() } catch (e) { } }, false]]).forEach(function (a) {
      var b = document.createElement('div'); b.className = 'qb' + (a[2] ? ' pri' : ''); b.setAttribute('data-f', ''); b.setAttribute('role', 'button'); b.textContent = a[0]; b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); try { a[1]() } catch (e) { } }); acts.appendChild(b)
    })
  }
  function enhanceEmpties() {
    var els = document.querySelectorAll('.vs-health-empty,.vs-src-empty,.vs-empty')
    Array.prototype.forEach.call(els, function (e) { if (e.getAttribute('data-fb-empty') === '1') return; var txt = (e.textContent || ''); decorateEmpty(e, /favourite/i.test(txt) ? 'Abhi koi favourite nahi' : (/source|streambox/i.test(txt) ? 'Koi source nahi mila' : 'Kuch nahi mila'), txt.slice(0, 120) || undefined) })
  }
  function boot() { css(); setTimeout(function () { try { enhanceEmpties(); maybeWhatsNew() } catch (e) { } }, 1800); setInterval(function () { try { enhanceEmpties() } catch (e) { } }, 900) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
  window.__luciferFeedback = {
    version: VERSION,
    snack: snack,
    openWhatsNew: openWhatsNew,
    closeWhatsNew: closeWhatsNew,
    showUpdate: showUpdate,
    hideUpdate: hideBanner,
    state: function () {
      return {
        snacks: S.snacks, undos: S.undos, whatsNewOpens: S.whatsNewOpens, banners: S.banners, emptyStates: S.emptyStates,
        snackVisible: !!document.querySelector('.vs-fb-snack'), whatsNewOpen: !!document.querySelector('.vs-fb-whatsnew-bg'),
        bannerVisible: !!document.querySelector('.vs-fb-banner'), emptyDecorated: document.querySelectorAll('[data-fb-empty="1"]').length,
        seen: (function () { try { return localStorage.getItem(SEEN_KEY) || '' } catch (e) { return '' } })(),
        contrastRules: (function () { try { var s = document.getElementById('vs-fb-style').textContent; return (s.match(/html\[data-vs-theme="light"\]/g) || []).length } catch (e) { return 0 } })(),
      }
    },
    _test: { decorateEmpty: decorateEmpty, enhanceEmpties: enhanceEmpties, maybeWhatsNew: maybeWhatsNew, S: S },
  }
})();
