/* Android TV WebView bridge for Lucifer AstraX.
 * Provides the same PalmServiceBridge surface the TV web app expects and is
 * backed by native OkHttp/LocalProxy (flashless localhost proxy) + ExoPlayer.
 * Loaded before desktop-config.js / desktop-overlay.js / app.js. */
(function () {
  'use strict';

  /* ES2017/ES2018 APIs missing from Android TV WebView 52 (Android 7.0). */
  try {
    if (!Promise.prototype['finally']) {
      Object.defineProperty(Promise.prototype, 'finally', {
        configurable: true, writable: true,
        value: function (onFinally) {
          var P = this.constructor || Promise;
          return this.then(
            function (v) { return P.resolve(typeof onFinally === 'function' ? onFinally() : onFinally).then(function () { return v }) },
            function (e) { return P.resolve(typeof onFinally === 'function' ? onFinally() : onFinally).then(function () { throw e }) }
          )
        }
      })
    }
    if (!Object.getOwnPropertyDescriptors) {
      Object.getOwnPropertyDescriptors = function (obj) {
        var out = {}
        if (obj == null) return out
        var add = function (k) { out[k] = Object.getOwnPropertyDescriptor(obj, k) }
        Object.getOwnPropertyNames(obj).forEach(add)
        if (Object.getOwnPropertySymbols) Object.getOwnPropertySymbols(obj).forEach(add)
        return out
      }
    }
    if (!Object.fromEntries) {
      Object.fromEntries = function (iter) {
        var o = {}, arr = Array.from(iter || [])
        for (var i = 0; i < arr.length; i++) o[arr[i][0]] = arr[i][1]
        return o
      }
    }
    if (!Object.entries) {
      Object.entries = function (o) {
        var out = []
        if (o == null) return out
        for (var k in Object(o)) if (Object.prototype.hasOwnProperty.call(o, k)) out.push([k, o[k]])
        return out
      }
    }
    if (!Object.values) {
      Object.values = function (o) {
        var out = []
        if (o == null) return out
        for (var k in Object(o)) if (Object.prototype.hasOwnProperty.call(o, k)) out.push(o[k])
        return out
      }
    }
    if (!Array.prototype.flat) {
      Array.prototype.flat = function (depth) {
        var d = depth === undefined ? 1 : Number(depth) || 0
        var out = []
        var walk = function (a, n) {
          for (var i = 0; i < a.length; i++) {
            if (Array.isArray(a[i]) && n > 0) walk(a[i], n - 1)
            else out.push(a[i])
          }
        }
        walk(this, d)
        return out
      }
    }
    if (!String.prototype.padStart) {
      String.prototype.padStart = function (len, pad) {
        var s = String(this), p = pad === undefined ? ' ' : String(pad)
        if (s.length >= len || !p) return s
        var need = len - s.length, fill = ''
        while (fill.length < need) fill += p
        return fill.slice(0, need) + s
      }
    }
    if (!String.prototype.trimStart) {
      String.prototype.trimStart = function () { return String(this).replace(/^[\s\uFEFF\xA0]+/, '') }
      String.prototype.trimLeft = String.prototype.trimStart
    }
    if (!String.prototype.trimEnd) {
      String.prototype.trimEnd = function () { return String(this).replace(/[\s\uFEFF\xA0]+$/, '') }
      String.prototype.trimRight = String.prototype.trimEnd
    }
  } catch (e) {}

  function reportError(msg) {
    try { if (window.AndroidTV && window.AndroidTV.log) window.AndroidTV.log(String(msg)) } catch (x) {}
  }
  try {
    window.addEventListener('error', function (ev) {
      reportError('JS error: ' + (ev && ev.message || '?') + ' @' + (ev && ev.filename || '') + ':' + (ev && ev.lineno || 0))
    })
    window.addEventListener('unhandledrejection', function (ev) {
      var r = ev && ev.reason
      reportError('Unhandled rejection: ' + (r && (r.stack || r.message) || r))
    })
  } catch (e) {}

  /* The 1920x1080 canvas is transform-scaled to fit the WebView. On Chrome 52
   * focusing/tapping a dialog button can still scroll the window, shifting the
   * whole TV UI off-screen; keep the window pinned at (0, 0). */
  try {
    var keepTop = function () { try { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); } catch (e) {} };
    window.addEventListener('scroll', keepTop, true);
    window.addEventListener('resize', keepTop);
    document.addEventListener('focusin', function () { setTimeout(keepTop, 0); setTimeout(keepTop, 60); }, true);
    document.addEventListener('click', function () { setTimeout(keepTop, 0); }, true);
    setTimeout(keepTop, 0);
  } catch (e) {}

  function AndroidTvBridge() { this.onservicecallback = null; }
  AndroidTvBridge.prototype.call = function (uri, params) {
    var cb = this.onservicecallback;
    var result = '{"returnValue":false,"errorText":"native bridge unavailable"}';
    try {
      if (window.AndroidTV && typeof window.AndroidTV.lunaCall === 'function') {
        result = String(window.AndroidTV.lunaCall(String(uri || ''), String(params || '{}')));
      }
    } catch (e) {
      try { result = JSON.stringify({ returnValue: false, errorText: String(e && e.message || e) }); } catch (x) {}
    }
    if (typeof cb === 'function') {
      setTimeout(function () { try { cb(result); } catch (e) {} }, 0);
    }
  };
  try { window.PalmServiceBridge = AndroidTvBridge; } catch (e) {}

  /* Exit hooks used by the compiled TV app's ii.exit(). */
  try {
    window.webOSSystem = window.webOSSystem || {
      close: function () {
        try { if (window.AndroidTV && window.AndroidTV.exitApp) window.AndroidTV.exitApp(); } catch (e) {}
      }
    };
    window.close = function () {
      try { if (window.AndroidTV && window.AndroidTV.exitApp) window.AndroidTV.exitApp(); } catch (e) {}
    };
  } catch (e) {}

  /* Android TV remote key -> web key event (native activity intercepts D-pad,
   * OK and Back and calls this). */
  var KEY_MAP = {
    19: ['ArrowUp', 38, 'ArrowUp'],
    20: ['ArrowDown', 40, 'ArrowDown'],
    21: ['ArrowLeft', 37, 'ArrowLeft'],
    22: ['ArrowRight', 39, 'ArrowRight'],
    23: ['Enter', 13, 'Enter'],
    4: ['Unidentified', 461, '']
  };
  window.__androidTvKey = function (type, code, repeat) {
    var m = KEY_MAP[code];
    if (!m) return false;
    var name = type === 'up' ? 'keyup' : 'keydown';
    var ev;
    try {
      ev = new KeyboardEvent(name, { key: m[0], code: m[2] || '', bubbles: true, cancelable: true, repeat: !!repeat });
    } catch (e) {
      ev = document.createEvent('Event');
      ev.initEvent(name, true, true);
      try { Object.defineProperty(ev, 'key', { get: function () { return m[0]; } }); } catch (x) {}
    }
    try {
      Object.defineProperty(ev, 'keyCode', { get: function () { return m[1]; } });
      Object.defineProperty(ev, 'which', { get: function () { return m[1]; } });
    } catch (e) {}
    var target = document.body || document.documentElement;
    if (target) target.dispatchEvent(ev);
    return true;
  };

  /* The update manifest is fetched through native OkHttp because older
   * Android TV WebViews do not trust the Let's Encrypt roots used by GitHub
   * Pages / raw.githubusercontent.com (and GitHub release downloads have no
   * Access-Control-Allow-Origin header). */
  if (typeof window.fetch === 'function' && window.AndroidTV && typeof window.AndroidTV.lunaCall === 'function') {
    var realFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (/^https:\/\/(raw\.githubusercontent\.com|github\.com)\/luciferopensource\//i.test(url) && /latest\.json/i.test(url) && !(init && init.__nativeBypass)) {
        try {
          var raw = window.AndroidTV.lunaCall('luna://com.luciferopensource.tv/httpGet', JSON.stringify({ url: url }));
          var r = JSON.parse(raw || '{}');
          if (r && r.returnValue && r.ok) {
            return Promise.resolve({
              ok: true,
              status: r.status || 200,
              json: function () { return Promise.resolve(JSON.parse(r.body || '{}')); },
              text: function () { return Promise.resolve(String(r.body || '')); }
            });
          }
        } catch (e) {}
      }
      return realFetch(input, init);
    };
  }
})();
