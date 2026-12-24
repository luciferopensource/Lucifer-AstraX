/* Self-contained TV (LG webOS / Samsung Tizen) auto-update notifier.
 * Injected into the packaged TV app.js at build time by build-tv-ipk.cjs.
 * Checks the LUCIFER update manifest, compares versions, and shows a remote
 * friendly popup with Later / Update. TV web apps cannot silently install
 * packages themselves (TV OS restriction), so Update opens the download link
 * (webOS browser via Luna when available, otherwise window.open). */
(function () {
  'use strict';
  var VERSION = '__APP_VERSION__';
  var PLATFORM = '__TV_PLATFORM__';
  // Served from raw.githubusercontent.com (CORS `*`) because GitHub release
  // asset downloads have no Access-Control-Allow-Origin header, which blocks
  // fetch() inside TV web apps / Android TV WebView. The publish script mirrors
  // the release manifest to this path on every publish.
  var MANIFEST = 'https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json';
  var LAST_KEY = 'lucifer.tv.update.lastCheck.v1';
  var EVERY_MS = 12 * 60 * 60 * 1000;
  var root = null;
  var buttons = [];
  var active = 0;
  var remote = null;
  var swallowUntil = 0;
  var swallowCode = 0;

  function getManifestUrl() {
    try { var u = localStorage.getItem('lucifer.tv.update.manifest'); if (u) return u; } catch (e) {}
    try {
      if (localStorage.getItem('lucifer.tv.update.channel') === 'beta') {
        return MANIFEST.replace(/latest\.json$/i, 'beta.json');
      }
    } catch (e) {}
    try { if (window.__LUCIFER_UPDATE_URL) return String(window.__LUCIFER_UPDATE_URL); } catch (e) {}
    return MANIFEST;
  }

  function parseVersion(v) {
    return String(v || '').trim().replace(/^v/i, '').split('.').map(function (x) {
      var n = parseInt(String(x).replace(/[^0-9].*$/, ''), 10);
      return isFinite(n) ? n : 0;
    });
  }

  function newer(remoteV, localV) {
    var a = parseVersion(remoteV), b = parseVersion(localV);
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      var x = a[i] || 0, y = b[i] || 0;
      if (x !== y) return x > y;
    }
    return false;
  }

  function fmtSize(n) {
    n = Number(n) || 0;
    if (!n) return '';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  function platformKey() {
    if (PLATFORM === 'tizen' || PLATFORM === 'webos' || PLATFORM === 'androidtv') return PLATFORM;
    try {
      if (/Tizen/i.test(navigator.userAgent || '') || window.tizen) return 'tizen';
    } catch (e) {}
    return 'webos';
  }

  function style() {
    if (document.getElementById('lucifer-update-style')) return;
    var st = document.createElement('style');
    st.id = 'lucifer-update-style';
    st.textContent = [
      '#lucifer-tv-update{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.72);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#f4f4f5}',
      '#lucifer-tv-update .lu-card{width:82vw;max-width:920px;box-sizing:border-box;max-height:84vh;overflow:auto;background:linear-gradient(135deg,#141821,#0a0c11);border:1px solid rgba(255,255,255,.18);border-radius:28px;padding:54px 60px 46px;box-shadow:0 30px 90px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.13)}',
      '#lucifer-tv-update .lu-kicker{font-size:20px;letter-spacing:.14em;text-transform:uppercase;color:#f4d68c;margin-bottom:18px}',
      '#lucifer-tv-update h2{margin:0 0 20px;font-size:46px;line-height:1.1;font-weight:700}',
      '#lucifer-tv-update .lu-meta{font-size:24px;color:#a1a1aa;margin-bottom:24px}',
      '#lucifer-tv-update .lu-notes{font-size:25px;line-height:1.5;color:#d4d4d8;white-space:pre-wrap;word-break:break-word;margin-bottom:26px}',
      '#lucifer-tv-update .lu-status{font-size:22px;line-height:1.4;color:#fbbf24;min-height:28px;margin-bottom:26px;word-break:break-word}',
      '#lucifer-tv-update .lu-actions{display:flex}',
      '#lucifer-tv-update .lu-actions button+button{margin-left:22px}',
      '#lucifer-tv-update button{flex:1;min-height:78px;border-radius:20px;border:2px solid transparent;font-size:28px;font-weight:650;cursor:pointer;outline:none;background:#232733;color:#f4f4f5;transition:transform .12s,box-shadow .12s,border-color .12s}',
      '#lucifer-tv-update button.lu-primary{background:#7c5cff;color:#fff}',
      '#lucifer-tv-update button.lu-focus{border-color:#7ee7ff;box-shadow:0 0 0 5px rgba(126,231,255,.24),0 12px 28px rgba(0,0,0,.35);transform:scale(1.025)}',
      '#lucifer-tv-update button:active{transform:scale(.985)}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function close() {
    if (root && root.parentNode) root.parentNode.removeChild(root);
    root = null; buttons = []; active = 0; remote = null;
  }

  function focusButton(i) {
    if (!buttons.length) return;
    active = (i + buttons.length) % buttons.length;
    for (var k = 0; k < buttons.length; k++) {
      buttons[k].className = 'lu-btn' + (k === 0 ? ' lu-primary' : '') + (k === active ? ' lu-focus' : '');
    }
    try { buttons[active].focus(); } catch (e) {}
  }

  function openExternal(url) {
    var opened = false;
    try {
      if (window.webOS && window.webOS.platform && typeof window.webOS.platform.open === 'function') {
        window.webOS.platform.open(url); opened = true;
      }
    } catch (e) {}
    if (!opened) {
      try {
        if (window.PalmServiceBridge) {
          var b = new window.PalmServiceBridge();
          if (b && typeof b.call === 'function') {
            b.call('luna://com.webos.applicationManager/launch',
              JSON.stringify({ id: 'com.webos.app.browser', params: { target: url } }));
            opened = true;
          }
        }
      } catch (e) {}
    }
    if (!opened) {
      try {
        if (window.webOS && window.webOS.service && typeof window.webOS.service.request === 'function') {
          window.webOS.service.request('luna://com.webos.applicationManager', {
            method: 'launch',
            parameters: { id: 'com.webos.app.browser', params: { target: url } }
          });
          opened = true;
        }
      } catch (e) {}
    }
    if (!opened) {
      try {
        var a = document.createElement('a');
        a.href = url; a.target = '_blank'; a.rel = 'noopener';
        document.body.appendChild(a); a.click();
        setTimeout(function () { try { document.body.removeChild(a); } catch (e) {} }, 100);
        opened = true;
      } catch (e) {}
    }
    if (!opened) {
      try { opened = !!window.open(url, '_blank'); } catch (e) {}
    }
    return opened;
  }

  function show(rel) {
    if (!rel) return;
    if (root) close();
    remote = rel;
    style();
    root = document.createElement('div');
    root.id = 'lucifer-tv-update';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    var card = document.createElement('div'); card.className = 'lu-card';
    var kicker = document.createElement('div'); kicker.className = 'lu-kicker'; kicker.textContent = 'LUCIFER ASTRAX';
    var title = document.createElement('h2'); title.textContent = 'Update available';
    var meta = document.createElement('div'); meta.className = 'lu-meta';
    meta.textContent = 'Version ' + rel.version + '  \u00b7  ' + (rel.size ? fmtSize(rel.size) + '  \u00b7  ' : '') + 'you have ' + VERSION;
    var notes = document.createElement('div'); notes.className = 'lu-notes';
    notes.textContent = String(rel.notes || 'A newer version is available.').replace(/\s+\n/g, '\n').trim().slice(0, 900);
    var status = document.createElement('div'); status.className = 'lu-status';
    var actions = document.createElement('div'); actions.className = 'lu-actions';
    var later = document.createElement('button'); later.type = 'button'; later.textContent = 'Later';
    var update = document.createElement('button'); update.type = 'button'; update.textContent = 'Update';
    later.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); close(); });
    update.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      try {
        if (platformKey() === 'androidtv' && window.AndroidTV && typeof window.AndroidTV.downloadUpdate === 'function') {
          status.textContent = 'Downloading update\u2026 The installer will open when the download finishes.';
          try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch (e) {}
          window.AndroidTV.downloadUpdate(rel.url, rel.version || '', rel.sha256 || '');
          try { close(); } catch (e) {}
          return;
        }
      } catch (e) {}
      status.textContent = 'Opening update download\u2026';
      var ok = openExternal(rel.url);
      if (ok) {
        var plat = platformKey();
        if (plat === 'webos') status.textContent = 'Download opened in the browser. Install the downloaded package on this TV with the webOS installer / Developer Mode.';
        else if (plat === 'androidtv') status.textContent = 'Download opened in the browser. Install the downloaded APK on this Android TV.';
        else status.textContent = 'Download opened in the browser. Install the downloaded package on this TV using the TV installer.';
      } else {
        status.textContent = 'Open this link to download the update: ' + rel.url;
      }
      try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch (e) {}
    });
    actions.appendChild(later); actions.appendChild(update);
    card.appendChild(kicker); card.appendChild(title); card.appendChild(meta); card.appendChild(notes);
    card.appendChild(status); card.appendChild(actions);
    root.appendChild(card);
    document.body.appendChild(root);
    buttons = [update, later];
    focusButton(0);
  }

  function handledKey(ev) {
    var k = ev.keyCode || ev.which || 0;
    return k === 13 || k === 37 || k === 38 || k === 39 || k === 40 || k === 9 || k === 461 || k === 10009 || k === 27;
  }

  function onKey(ev) {
    if (!root) return;
    var k = ev.keyCode || ev.which || 0;
    if (k === 37 || k === 38) {
      ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      focusButton(1); return;
    }
    if (k === 39 || k === 40 || k === 9) {
      ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      focusButton(0); return;
    }
    if (k === 13) {
      ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      swallowUntil = Date.now() + 700; swallowCode = 13;
      if (buttons[active]) { try { buttons[active].click(); } catch (e) {} }
      return;
    }
    if (k === 461 || k === 10009 || k === 27) {
      ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      swallowUntil = Date.now() + 700; swallowCode = k;
      close(); return;
    }
  }

  function onKeyUp(ev) {
    var k = ev.keyCode || ev.which || 0;
    if (swallowUntil && Date.now() < swallowUntil && (k === swallowCode || k === 13 || k === 461 || k === 10009 || k === 27)) {
      // Swallow the matching key-up even when the popup already closed on
      // key-down, so the compiled TV frontend does not click the app element
      // that was focused behind the popup.
      swallowUntil = 0; swallowCode = 0;
      ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      return;
    }
    if (!root || !handledKey(ev)) return;
    ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
  }

  function check(auto) {
    var now = Date.now();
    if (auto) {
      try {
        var last = Number(localStorage.getItem(LAST_KEY) || 0);
        if (last && now - last < EVERY_MS) return Promise.resolve({ status: 'throttled', version: VERSION });
      } catch (e) {}
    }
    var url = getManifestUrl();
    if (!url) return Promise.resolve({ status: 'error' });
    var p = null;
    try { p = fetch(url + (url.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(), { cache: 'no-store' }); } catch (e) { return Promise.resolve({ status: 'error', version: VERSION }); }
    return Promise.resolve(p).then(function (r) {
      if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 0));
      return r.json();
    }).then(function (j) {
      try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch (e) {}
      var key = platformKey();
      var rel = j && j.platforms && (j.platforms[key] || (key === 'androidtv' ? null : j.platforms.webos) || j.platforms.tizen);
      if (!rel || !rel.url) return { status: 'error', version: VERSION };
      var relVersion = String(rel.version || rel.versionName || '').trim().replace(/^v/i, '');
      if (!relVersion) return { status: 'error', version: VERSION };
      if (!newer(relVersion, VERSION)) return { status: 'current', version: VERSION };
      var info = Object.assign({}, rel, { version: relVersion });
      show(info);
      return { status: 'available', version: relVersion, release: info };
    }).catch(function () { return { status: 'error', version: VERSION }; });
  }

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.LuciferTVUpdater = { check: check, show: show, close: close, version: VERSION, platform: platformKey() };
  try {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () {
      setTimeout(function () { check(true); }, 6000);
    });
    else setTimeout(function () { check(true); }, 6000);
  } catch (e) {}
})();
