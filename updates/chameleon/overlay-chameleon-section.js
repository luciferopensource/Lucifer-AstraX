/* LUCIFER_CHAMELEON_BEGIN
 * Chameleon Glass + Now Playing Poster Wall + Ambient TV Mode + Theme Packs.
 * - Live UI accent colours extracted from the channel logo / poster / playing video frame
 *   (Spotify-style dynamic gradients, glows and accents across the whole frontend).
 * - Blurred live video frame behind the player HUD and as the full-screen
 *   "Now Playing / Poster wall" backdrop.
 * - Ambient TV Mode: idle screensaver with a flip clock, keyless weather (Open-Meteo)
 *   and a live muted mosaic of favourite channels (reusing the bundled player bridge).
 * - Theme packs: per-profile themes, seasonal packs (winter / spring / monsoon /
 *   festive / summer) with auto-season, and a Kids theme for Kids profiles.
 * -------------------------------------------------------------------------- */
;(function () {
  if (window.__luciferChameleon) return

  var CFG_KEY = 'lucifer.chameleon.v1'
  var WEATHER_KEY = 'lucifer.chameleon.weather.v1'
  var DEFAULT_LAYOUT = {
    enabled: true,
    theme: 'chameleon',
    ambient: true,
    ambientIdle: 90,
    city: 'delhi',
    posterWall: true,
    perProfile: {}
  }
  var SEASON_KEYS = ['winter', 'spring', 'monsoon', 'festive', 'summer']
  var SEASONS = {
    winter: { label: 'Winter Frost', a: [124, 196, 255], b: [150, 140, 255], swatch: '#7cc4ff', desc: 'Icy blue + aurora violet' },
    spring: { label: 'Spring Bloom', a: [255, 128, 178], b: [104, 226, 168], swatch: '#ff80b2', desc: 'Blossom pink + fresh mint' },
    monsoon: { label: 'Monsoon Mist', a: [64, 196, 232], b: [70, 132, 255], swatch: '#40c4e8', desc: 'Rain teal + storm blue' },
    festive: { label: 'Festive Diya', a: [255, 168, 64], b: [240, 80, 142], swatch: '#ffa840', desc: 'Diya gold + celebration magenta' },
    summer: { label: 'Summer Sunset', a: [255, 118, 64], b: [255, 84, 164], swatch: '#ff7640', desc: 'Sunset orange + flamingo pink' },
    kids: { label: 'Kids Sunny', a: [255, 198, 56], b: [56, 214, 190], swatch: '#ffc638', desc: 'Playful sunshine yellow + mint (automatic for Kids profiles)' }
  }
  var CITIES = [
    { id: 'delhi', label: 'New Delhi', lat: 28.61, lon: 77.21 },
    { id: 'mumbai', label: 'Mumbai', lat: 19.08, lon: 72.88 },
    { id: 'bengaluru', label: 'Bengaluru', lat: 12.97, lon: 77.59 },
    { id: 'kolkata', label: 'Kolkata', lat: 22.57, lon: 88.36 },
    { id: 'chennai', label: 'Chennai', lat: 13.08, lon: 80.27 },
    { id: 'hyderabad', label: 'Hyderabad', lat: 17.39, lon: 78.49 },
    { id: 'pune', label: 'Pune', lat: 18.52, lon: 73.86 },
    { id: 'ahmedabad', label: 'Ahmedabad', lat: 23.02, lon: 72.57 },
    { id: 'jaipur', label: 'Jaipur', lat: 26.91, lon: 75.79 },
    { id: 'lucknow', label: 'Lucknow', lat: 26.85, lon: 80.95 }
  ]
  var IDLE_OPTIONS = [30, 60, 90, 120, 300]
  var THEME_KEYS = ['chameleon', 'auto'].concat(SEASON_KEYS.map(function (s) { return 'season:' + s }))
  var ICONS = {
    palette: 'M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.46-.17-.88-.47-1.2-.3-.3-.53-.73-.53-1.2 0-1.1.9-2 2-2h2.5A4 4 0 0 0 22 11.5C22 6.25 17.5 2 12 2zm-5.5 10A1.5 1.5 0 1 1 8 10.5 1.5 1.5 0 0 1 6.5 12zm3-4A1.5 1.5 0 1 1 11 6.5 1.5 1.5 0 0 1 9.5 8zm5 0A1.5 1.5 0 1 1 16 6.5 1.5 1.5 0 0 1 14.5 8zm3 4A1.5 1.5 0 1 1 19 10.5 1.5 1.5 0 0 1 17.5 12z',
    back: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
    right: 'M8.59 16.59 13.17 12 8.59 7.41 10 6l6 6-6 6z',
    film: 'M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z',
    clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
    sun: 'M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.79 1.42-1.41zM4 10.5H1v2h3v-2zm9-9.95h-2V3.5h2V.55zm7.45 3.91l-1.41-1.41-1.79 1.79 1.41 1.41 1.79-1.79zm-3.21 13.7l1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 10.5v2h3v-2h-3zm-8-5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm-1 16.95h2V19.5h-2v2.95zm-7.45-3.91l1.41 1.41 1.79-1.8-1.41-1.41-1.79 1.8z',
    cloud: 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z',
    rain: 'M17.5 9.6C17.5 6.5 15 4 11.9 4 9.3 4 7.1 5.7 6.3 8.1 3.7 8.4 1.7 10.6 1.7 13.3c0 2.9 2.4 5.3 5.3 5.3h10.2c2.6 0 4.7-2.1 4.7-4.7 0-2.4-1.8-4.4-4.4-4.3zM9 19.5l-1.2 2.6h1.8L10.8 19.5H9zm4 0l-1.2 2.6h1.8l1.2-2.6H13zm4 0l-1.2 2.6h1.8l1.2-2.6H17z',
    snow: 'M11 2h2v3.3l2.3-2.3 1.4 1.4L13 8.1V11h2.9l3.7-3.7 1.4 1.4L18.7 11H22v2h-3.3l2.3 2.3-1.4 1.4L15.9 13H13v2.9l3.7 3.7-1.4 1.4L13 18.7V22h-2v-3.3l-2.3 2.3-1.4-1.4 3.7-3.7V13H8.1l-3.7 3.7-1.4-1.4L5.3 13H2v-2h3.3L3 8.7l1.4-1.4L8.1 11H11V8.1L7.3 4.4 8.7 3 11 5.3V2z',
    storm: 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM13 13l-3 5h2.2l-.7 4 4.5-6h-2.4l1.1-3z',
    fog: 'M3 15h18v2H3v-2zm2-4h14v2H5v-2zm3-4h8v2H8V7zm-4 10h16v2H4v-2z'
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v) }
  function pad2(n) { return (n < 10 ? '0' : '') + n }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] }) }
  function svg(path, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="currentColor" aria-hidden="true"><path d="' + path + '"/></svg>' }
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  function rootEl() { return document.documentElement }
  function isLightTheme() { try { return rootEl().getAttribute('data-vs-theme') === 'light' } catch (e) { return false } }

  /* ---------------------------- colour math ---------------------------- */
  function rgbToHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2
    if (mx !== mn) {
      var d = mx - mn
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0)
      else if (mx === g) h = (b - r) / d + 2
      else h = (r - g) / d + 4
      h *= 60
    }
    return [h, s, l]
  }
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1)
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
    var r = 0, g = 0, b = 0
    if (h < 60) { r = c; g = x } else if (h < 120) { r = x; g = c } else if (h < 180) { g = c; b = x }
    else if (h < 240) { g = x; b = c } else if (h < 300) { r = x; b = c } else { r = c; b = x }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
  }
  function rgbTriplet(c) { return Math.round(clamp(c[0], 0, 255)) + ',' + Math.round(clamp(c[1], 0, 255)) + ',' + Math.round(clamp(c[2], 0, 255)) }
  function rgbHex(c) { return '#' + [0, 1, 2].map(function (i) { var h = pad2(Math.round(clamp(c[i], 0, 255)).toString(16)); return h }).join('') }
  function vivid(c, minS, minL, maxL, satMul) {
    var hsl = rgbToHsl(c)
    var s = clamp(Math.max(hsl[1] * (satMul || 1), minS), 0, 0.95)
    var l = clamp(hsl[2], minL, maxL)
    return hslToRgb(hsl[0], s, l)
  }
  function normPack(a, b) { return { a: vivid(a, 0.62, 0.48, 0.64, 1.15), b: vivid(b, 0.58, 0.46, 0.60, 1.1) } }
  function hueDist(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d }
  function hashString(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
  function hashHue(s) { return hashString(String(s || 'lucifer')) % 360 }
  function fallbackPalette(key) {
    var hue = hashHue(key)
    return {
      a: hslToRgb(hue, 0.74, 0.56),
      b: hslToRgb((hue + 46 + (hashString('b' + key) % 70)) % 360, 0.68, 0.52),
      source: 'hash'
    }
  }
  function packPalette(id) {
    var p = SEASONS[id] || SEASONS.winter
    return { a: p.a.slice(), b: p.b.slice(), source: 'pack:' + id }
  }
  function defaultPalette() { return normPack([90, 150, 255], [150, 100, 255]) }

  /* Extract up to two vivid accent colours from RGBA pixel data. */
  function paletteFromPixels(data, w, h) {
    if (!data || !w || !h) return null
    var BINS = 36, bins = []
    for (var i = 0; i < BINS; i++) bins.push({ w: 0, r: 0, g: 0, b: 0, n: 0 })
    var total = 0, sampled = 0
    var step = Math.max(1, Math.floor((w * h) / 3600))
    for (var p = 0; p < w * h; p += step) {
      var o = p * 4, a = data[o + 3]
      if (a < 110) continue
      var r = data[o], g = data[o + 1], b = data[o + 2]
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510
      if (mx - mn < 8) continue
      var s = (mx - mn) / (255 * (1 - Math.abs(2 * l - 1)) || 1)
      if (l > 0.90 && s < 0.35) continue
      if (l < 0.07) continue
      if (s < 0.14 && l > 0.20) continue
      sampled++
      var wgt = (0.18 + s * s) * (1 - Math.abs(l - 0.52) * 1.25)
      if (wgt <= 0.01) continue
      var hsl = rgbToHsl([r, g, b])
      var bin = bins[Math.floor(hsl[0] / 10) % BINS]
      bin.w += wgt; bin.r += r * wgt; bin.g += g * wgt; bin.b += b * wgt; bin.n++; total += wgt
    }
    if (total <= 0) return null
    var order = bins.map(function (bn, idx) { return { idx: idx, w: bn.w } }).filter(function (x) { return x.w > 0 }).sort(function (a, b) { return b.w - a.w })
    var best = bins[order[0].idx], bestHue = rgbToHsl([best.r / best.w, best.g / best.w, best.b / best.w])[0]
    var second = null
    for (var k = 1; k < order.length; k++) {
      var bn = bins[order[k].idx], bh = rgbToHsl([bn.r / bn.w, bn.g / bn.w, bn.b / bn.w])[0]
      if (hueDist(bh, bestHue) >= 42) { second = bn; break }
    }
    var aRaw = [best.r / best.w, best.g / best.w, best.b / best.w]
    var a = vivid(aRaw, 0.60, 0.44, 0.62, 1.16)
    var bCol
    if (second && second.w >= order[0].w * 0.16) {
      bCol = vivid([second.r / second.w, second.g / second.w, second.b / second.w], 0.56, 0.42, 0.58, 1.14)
    } else {
      var ah = rgbToHsl(a)
      bCol = hslToRgb(ah[0] + (hashString(String(Math.round(a[0])) + Math.round(a[1])) % 2 ? 52 : -52), clamp(Math.max(ah[1], 0.66), 0, 0.9), clamp(ah[2] + 0.04, 0.46, 0.6))
    }
    return { a: a, b: bCol, source: 'image', sampled: sampled }
  }

  /* Video frames can be dark or low-saturation: fall back to the frame's average tint so the player still follows the picture. */
  function framePaletteFromPixels(data, w, h) {
    var p = paletteFromPixels(data, w, h)
    if (p && p.a) { p.source = 'frame'; return p }
    if (!data || !w || !h) return null
    var r = 0, g = 0, b = 0, n = 0
    for (var i = 0; i < w * h; i++) {
      var o = i * 4
      if (data[o + 3] < 110) continue
      r += data[o]; g += data[o + 1]; b += data[o + 2]; n++
    }
    if (!n) return null
    var hsl = rgbToHsl([r / n, g / n, b / n])
    if (hsl[2] < 0.035 || hsl[2] > 0.965) return null
    var sat = clamp(Math.max(hsl[1], 0.52), 0, 0.9)
    var a = hslToRgb(hsl[0], sat, clamp(hsl[2] + 0.13, 0.44, 0.62))
    var bCol = hslToRgb(hsl[0] + 44, clamp(Math.max(hsl[1], 0.46), 0, 0.86), clamp(hsl[2] + 0.07, 0.42, 0.58))
    return { a: a, b: bCol, source: 'frame' }
  }

  var palCache = {}, palPending = {}
  function paletteFromImageUrl(url) {
    return new Promise(function (resolve) {
      if (!url || !/^https?:/i.test(url)) return resolve(null)
      if (palCache[url] !== undefined) return resolve(palCache[url])
      if (palPending[url]) { palPending[url].push(resolve); return }
      palPending[url] = [resolve]
      var done = false
      function finish(res) {
        if (done) return; done = true
        palCache[url] = res || null
        var list = palPending[url] || []; delete palPending[url]
        list.forEach(function (fn) { try { fn(res || null) } catch (e) { } })
      }
      var img = new Image()
      var timer = setTimeout(function () { finish(null) }, 7000)
      img.crossOrigin = 'anonymous'
      img.referrerPolicy = 'no-referrer'
      img.onload = function () {
        clearTimeout(timer)
        try {
          var W = 56, H = 56, c = document.createElement('canvas'); c.width = W; c.height = H
          var ctx = c.getContext('2d')
          var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height
          if (!iw || !ih) return finish(null)
          var side = Math.min(iw, ih)
          ctx.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, W, H)
          var d = ctx.getImageData(0, 0, W, H).data
          finish(paletteFromPixels(d, W, H))
        } catch (e) { finish(null) }
      }
      img.onerror = function () { clearTimeout(timer); finish(null) }
      img.src = url
    })
  }

  /* ---------------------------- config ---------------------------- */
  function loadConfig() {
    var out = JSON.parse(JSON.stringify(DEFAULT_LAYOUT))
    try {
      var raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}')
      if (raw && typeof raw === 'object') {
        if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled
        if (typeof raw.ambient === 'boolean') out.ambient = raw.ambient
        if (typeof raw.posterWall === 'boolean') out.posterWall = raw.posterWall
        if (typeof raw.theme === 'string' && (THEME_KEYS.indexOf(raw.theme) >= 0 || raw.theme === 'kids')) out.theme = raw.theme
        if (raw.perProfile && typeof raw.perProfile === 'object') { out.perProfile = {}; Object.keys(raw.perProfile).forEach(function (k) { if (typeof raw.perProfile[k] === 'string') out.perProfile[k] = raw.perProfile[k] }) }
        if (IDLE_OPTIONS.indexOf(Number(raw.ambientIdle)) >= 0) out.ambientIdle = Number(raw.ambientIdle)
        else if (Number(raw.ambientIdle) >= 10 && Number(raw.ambientIdle) <= 3600) out.ambientIdle = Math.round(Number(raw.ambientIdle))
        if (CITIES.some(function (c) { return c.id === raw.city })) out.city = raw.city
      }
    } catch (e) { /* defaults */ }
    return out
  }
  var CFG = loadConfig()
  var ch = {
    cur: null, animFrom: null, animTo: null, animStart: 0, animMs: 520, animRaf: 0,
    channel: null, channelPal: null, framePal: null, frameUrl: '', chToken: 0,
    effTheme: '', inPlayer: false, lastFrameAt: 0, frameCanvas: null, sampleCanvas: null, frameTick: 0,
    nowOpen: false, nowRoot: null, nowTiles: [], nowFocus: 0, nowChannel: null, nowReturnFocus: null, nowClosedAt: 0,
    ambientOpen: false, ambientRoot: null, ambientTiles: [], ambientReason: '', ambientClosedAt: 0, ambientSwallowUp: false, ambientTimer: 0, ambientPalTimer: 0, ambientClockTimer: 0, ambientTime: '', ambientDate: '',
    weather: null, weatherAt: 0, weatherCity: '', weatherLoading: false,
    lastActivity: Date.now(), lastActMark: 0, lastMutTick: 0, dialog: null, dialogReturn: null, toastTimer: 0, lastSummary: '', booted: false, lastNowPaint: 0
  }

  /* ---------------------------- styles ---------------------------- */
  function chStyleCss() {
    return [
      /* ---------- Chameleon Glass global tint ---------- */
      'html.vs-ch-on .screen:not(.player){background-image:radial-gradient(1100px 760px at 86% -8%,rgba(var(--ch-a),.26),transparent 64%),radial-gradient(920px 700px at 0% 106%,rgba(var(--ch-b),.20),transparent 68%),linear-gradient(180deg,rgba(var(--ch-a),.06),transparent 32%)!important}',
      'html[data-vs-theme="light"].vs-ch-on .screen:not(.player){background-image:radial-gradient(1100px 760px at 86% -8%,rgba(var(--ch-a),.20),transparent 64%),radial-gradient(920px 700px at 0% 106%,rgba(var(--ch-b),.15),transparent 68%)!important}',
      '.vs-ch-tint{position:absolute;inset:0;z-index:4;pointer-events:none;overflow:hidden;mix-blend-mode:screen;opacity:.92;background:radial-gradient(780px 580px at 92% 0%,rgba(var(--ch-a),.40),transparent 64%),radial-gradient(720px 540px at 3% 100%,rgba(var(--ch-b),.30),transparent 66%);transition:opacity .6s ease}',
      'html[data-vs-theme="light"] .vs-ch-tint{mix-blend-mode:normal;opacity:.6}',
      'html.vs-ch-off .vs-ch-tint{opacity:0!important}',
      '.vs-ch-tint::after{content:"";position:absolute;inset:0;opacity:0;transition:opacity .8s ease}',
      'html[data-luc-theme="season:winter"] .vs-ch-tint::after{opacity:.75;background-image:radial-gradient(3px 3px at 18% 24%,rgba(255,255,255,.95),transparent 60%),radial-gradient(2px 2px at 64% 12%,rgba(220,240,255,.85),transparent 60%),radial-gradient(2.5px 2.5px at 38% 66%,rgba(255,255,255,.8),transparent 60%),radial-gradient(2px 2px at 84% 48%,rgba(220,240,255,.8),transparent 60%),radial-gradient(3px 3px at 52% 88%,rgba(255,255,255,.7),transparent 60%),radial-gradient(2px 2px at 8% 82%,rgba(255,255,255,.75),transparent 60%);background-size:340px 320px;animation:vsChSnow 26s linear infinite}',
      '@keyframes vsChSnow{from{background-position:0 0}to{background-position:0 320px}}',
      'html[data-luc-theme="season:spring"] .vs-ch-tint::after{opacity:.8;background-image:radial-gradient(26px 26px at 20% 30%,rgba(255,170,205,.55),transparent 70%),radial-gradient(18px 18px at 68% 18%,rgba(170,245,205,.5),transparent 70%),radial-gradient(32px 32px at 44% 74%,rgba(255,200,225,.42),transparent 70%),radial-gradient(22px 22px at 86% 62%,rgba(190,250,220,.42),transparent 70%),radial-gradient(16px 16px at 10% 86%,rgba(255,220,170,.4),transparent 70%);background-size:520px 460px;animation:vsChDrift 30s ease-in-out infinite alternate}',
      '@keyframes vsChDrift{from{background-position:0 0}to{background-position:70px 50px}}',
      'html[data-luc-theme="season:monsoon"] .vs-ch-tint::after{opacity:.85;background-image:repeating-linear-gradient(108deg,rgba(200,235,255,.14) 0 2px,transparent 2px 46px),repeating-linear-gradient(108deg,rgba(170,215,255,.08) 0 1px,transparent 1px 29px);background-size:auto;animation:vsChRain 2.4s linear infinite}',
      '@keyframes vsChRain{from{background-position:0 0}to{background-position:-160px 480px}}',
      'html[data-luc-theme="season:festive"] .vs-ch-tint::after{opacity:.85;background-image:radial-gradient(20px 20px at 16% 28%,rgba(255,214,120,.6),transparent 70%),radial-gradient(12px 12px at 56% 14%,rgba(255,240,190,.6),transparent 70%),radial-gradient(26px 26px at 82% 58%,rgba(255,170,90,.42),transparent 70%),radial-gradient(14px 14px at 36% 78%,rgba(255,225,150,.5),transparent 70%),radial-gradient(18px 18px at 72% 88%,rgba(255,140,170,.42),transparent 70%);background-size:460px 420px;animation:vsChGlow 4.6s ease-in-out infinite alternate}',
      '@keyframes vsChGlow{from{opacity:.5;background-position:0 0}to{opacity:.95;background-position:40px 26px}}',
      'html[data-luc-theme="season:summer"] .vs-ch-tint::after{opacity:.7;background-image:linear-gradient(128deg,transparent 34%,rgba(255,214,150,.14) 46%,rgba(255,150,120,.16) 52%,transparent 64%),radial-gradient(400px 300px at 90% 0%,rgba(255,220,150,.35),transparent 70%);background-size:100% 100%,auto;animation:vsChSun 9s ease-in-out infinite alternate}',
      '@keyframes vsChSun{from{opacity:.5}to{opacity:.95}}',
      'html.vs-luc-kids .vs-ch-tint{opacity:1;mix-blend-mode:screen}',
      'html.vs-luc-kids .vs-ch-tint::after{opacity:.95;background-image:radial-gradient(16px 16px at 14% 22%,rgba(255,210,63,.8),transparent 70%),radial-gradient(12px 12px at 42% 10%,rgba(63,217,196,.7),transparent 70%),radial-gradient(18px 18px at 74% 30%,rgba(232,74,138,.7),transparent 70%),radial-gradient(11px 11px at 90% 74%,rgba(255,210,63,.75),transparent 70%),radial-gradient(15px 15px at 24% 82%,rgba(63,217,196,.65),transparent 70%),radial-gradient(10px 10px at 58% 66%,rgba(255,255,255,.55),transparent 70%);background-size:420px 380px;animation:vsChPlay 7s ease-in-out infinite alternate}',
      '@keyframes vsChPlay{from{background-position:0 0}to{background-position:34px -22px}}',
      'html.vs-luc-kids .card,html.vs-luc-kids .btn,html.vs-luc-kids .pill,html.vs-luc-kids .vs-opt,html.vs-luc-kids .srow,html.vs-luc-kids .vs-cn-tile{border-radius:24px!important}',
      'html.vs-luc-kids .card.focus{box-shadow:0 0 0 4px #fff,0 0 0 10px var(--bg),0 22px 60px -8px rgba(var(--ch-b),.8)!important}',
      /* header / tabs / cards / rows */
      'html.vs-ch-on .header .nav .pill.on:not(.focus){background:linear-gradient(120deg,var(--accent),var(--ch-accent2))!important;color:var(--ink)!important;box-shadow:0 6px 24px -6px rgba(var(--ch-a),.8)!important}',
      'html.vs-ch-on .header .nav .pill:not(.on):hover{background:rgba(var(--ch-a),.14)!important}',
      'html.vs-ch-on .header{filter:drop-shadow(0 14px 30px rgba(var(--ch-a),.10))}',
      'html.vs-ch-on .card.focus{box-shadow:0 0 0 4px var(--text),0 0 0 10px var(--bg),0 26px 70px -8px rgba(var(--ch-a),.66)!important}',
      'html.vs-ch-on .row.focus,html.vs-ch-on .srow.focus,html.vs-ch-on .fcard.focus,html.vs-ch-on .vs-opt.focus,html.vs-ch-on .sitem.focus,html.vs-ch-on .popt.focus{box-shadow:0 0 0 2px rgba(var(--ch-a),.62),0 16px 46px -12px rgba(var(--ch-a),.6)!important}',
      'html.vs-ch-on .hero .big{text-shadow:0 8px 48px rgba(var(--ch-a),.38)}',
      'html.vs-ch-on .hero .hb .btn[data-watch]:not(.focus){background:linear-gradient(120deg,var(--accent),var(--ch-accent2))!important;color:var(--ink)!important;border:0!important;box-shadow:0 12px 38px -10px rgba(var(--ch-a),.85)!important}',
      'html.vs-ch-on .hero .hb .btn[data-watch].focus{background:var(--text)!important;color:var(--ink)!important;box-shadow:0 0 0 3px rgba(var(--ch-a),.7),0 14px 40px -8px rgba(var(--ch-a),.7)!important}',
      'html.vs-ch-on .dlg,html.vs-ch-on .panel{border-color:rgba(var(--ch-a),.5)!important;box-shadow:0 0 0 1px rgba(var(--ch-a),.18),0 28px 90px -12px rgba(var(--ch-a),.42),0 24px 70px rgba(0,0,0,.55)!important}',
      'html.vs-ch-on .dlg-bg{background:radial-gradient(1000px 700px at 80% 0%,rgba(var(--ch-a),.16),transparent 60%),rgba(3,6,12,.58)!important}',
      'html[data-vs-theme="light"].vs-ch-on .dlg-bg{background:radial-gradient(1000px 700px at 80% 0%,rgba(var(--ch-a),.12),transparent 60%),rgba(16,22,32,.38)!important}',
      'html.vs-ch-on .section-title,html.vs-ch-on .sec h2{text-shadow:0 2px 22px rgba(var(--ch-a),.28)}',
      'html.vs-ch-on .cat.on:not(.focus),html.vs-ch-on .tab.on:not(.focus),html.vs-ch-on .chip.on:not(.focus){box-shadow:0 6px 22px -8px rgba(var(--ch-a),.7)}',
      /* player HUD blurred live-frame band */
      '.screen.player .vs-ch-hudbg{position:absolute;left:-70px;right:-70px;bottom:-46px;height:820px;z-index:0;pointer-events:none;background-image:var(--vs-ch-frame,none),radial-gradient(52% 64% at 74% 84%,rgba(var(--ch-a),.72),transparent 72%),radial-gradient(46% 58% at 16% 92%,rgba(var(--ch-b),.6),transparent 74%);background-size:cover,auto,auto;background-position:center 68%,center,center;filter:blur(30px) saturate(1.7) brightness(.82);opacity:.78;-webkit-mask-image:linear-gradient(180deg,transparent 0%,rgba(0,0,0,.92) 44%,#000 100%);mask-image:linear-gradient(180deg,transparent 0%,rgba(0,0,0,.92) 44%,#000 100%);transform:scale(1.08);transition:opacity .6s ease}',
      '.screen.player .vs-ch-hudbg.on{opacity:.82}',
      '.screen.player .vs-ch-hudbg + .grad{background:linear-gradient(0deg,rgba(2,4,10,.94) 0%,rgba(var(--ch-a),.24) 36%,rgba(var(--ch-a),.05) 62%,transparent 100%)!important}',
      'html.vs-ch-on .screen.player .hud .info .ptitle{text-shadow:0 8px 44px rgba(var(--ch-a),.5)}',
      'html.vs-ch-on .screen.player .hud .chn{text-shadow:0 2px 16px rgba(var(--ch-a),.5)}',
      'html.vs-ch-on .screen.player .hud.vs-show .ctl .btn.focus{background:linear-gradient(120deg,var(--accent),var(--ch-accent2))!important;color:var(--ink)!important;border-color:transparent!important;box-shadow:0 0 0 3px rgba(255,255,255,.32),0 14px 44px -8px rgba(var(--ch-a),.9)!important}',
      'html.vs-ch-on .screen.player .hud.vs-show .ctl .btn:not(.focus):hover{border-color:rgba(var(--ch-a),.6)!important}',
      'html.vs-ch-on .screen.player .hud .vs-seek .vs-fill,html.vs-ch-on .screen.player .hud .vs-volfill{background:linear-gradient(90deg,var(--accent),var(--ch-accent2))!important}',
      'html.vs-ch-on .screen.player .vs-ap-fill,html.vs-ch-on .screen.player .vs-ap-volfill{background:linear-gradient(90deg,var(--accent),var(--ch-accent2))!important}',
      'html.vs-ch-on .screen.player .vs-ap-play:not(:hover){background:var(--accent)!important;color:var(--ink)!important;box-shadow:0 6px 22px -4px rgba(var(--ch-a),.8)!important}',
      'html.vs-ch-on .screen.player .vs-ap-btn.vs-ap-focus,html.vs-ch-on .screen.player .vs-ap-play.vs-ap-focus,html.vs-ch-on .screen.player .vs-ap-mute.vs-ap-focus,html.vs-ch-on .screen.player .vs-ap-volbar.vs-ap-focus,html.vs-ch-on .screen.player .vs-ap-circle.vs-ap-focus{box-shadow:0 0 0 3px rgba(255,255,255,.95),0 0 0 6px rgba(var(--ch-a),.68)!important}',
      'html.vs-ch-on .screen.player .vs-ap-circle.is-active{background:var(--accent)!important;border-color:transparent!important}',
      'html.vs-ch-on .screen.player .vs-ap-bottom{background:linear-gradient(180deg,rgba(0,0,0,0),rgba(var(--ch-a),.12) 26%,rgba(2,4,10,.80) 58%,rgba(2,4,10,.94))!important}',
      'html.vs-ch-on .screen.player .vs-ap-btn.vs-ch-cinebtn:hover,html.vs-ch-on .screen.player .vs-ap-btn.vs-ch-cinebtn.vs-ap-focus{background:var(--accent)!important;color:var(--ink)!important}',
      '.vs-cn-bg.logo{background-image:var(--vs-cn-logo,none);background-size:contain;background-repeat:no-repeat;background-position:center;filter:blur(4.2em) saturate(1.9) brightness(.62);transform:scale(1.9)}',
      /* header nav pill */
      '.vs-ch-navpill{cursor:pointer}',
      'html.vs-ch-on .vs-ch-navpill svg{color:var(--accent);filter:drop-shadow(0 0 10px rgba(var(--ch-a),.8))}',
      /* toast */
      '.vs-ch-toast{position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:100010;background:rgba(10,14,24,.96);color:#fff;border:1px solid rgba(var(--ch-a),.55);border-radius:999px;padding:10px 20px;font-size:15px;font-weight:700;box-shadow:0 14px 40px -10px rgba(var(--ch-a),.7),0 12px 34px rgba(0,0,0,.5);max-width:80vw;text-align:center}',
      '.vs-ch-toast.hide{display:none}',
      /* settings rows value */
      '.vs-ch-chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
      '.vs-ch-chip{font-size:13px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(var(--ch-a),.16);border:1px solid rgba(var(--ch-a),.4);color:var(--text2)}',
      '.vs-ch-prev{position:relative;height:118px;border-radius:18px;overflow:hidden;margin-top:14px;background:radial-gradient(420px 220px at 85% 0%,rgba(var(--ch-a),.75),transparent 65%),radial-gradient(360px 220px at 0% 100%,rgba(var(--ch-b),.65),transparent 68%),linear-gradient(135deg,#0a0e18,#0e1424);border:1px solid rgba(255,255,255,.14);display:flex;align-items:center;gap:16px;padding:0 22px;color:#fff}',
      '.vs-ch-prev .dot{width:52px;height:52px;border-radius:16px;background:linear-gradient(135deg,rgb(var(--ch-a)),rgb(var(--ch-b)));box-shadow:0 10px 30px -6px rgba(var(--ch-a),.9);flex:none}',
      '.vs-ch-prev .t1{font-size:20px;font-weight:750}',
      '.vs-ch-prev .t2{font-size:14px;opacity:.72;margin-top:2px}',
      '.vs-ch-prev .bar{position:absolute;left:0;right:0;bottom:0;height:4px;background:linear-gradient(90deg,rgb(var(--ch-a)),rgb(var(--ch-b)))}',
      /* ---------- Now Playing / Poster wall ---------- */
      '.vs-cn,.vs-am{position:fixed;inset:0;overflow:hidden;color:#f5f7fb;user-select:none;font-family:"SF Pro Display","Segoe UI Variable","Segoe UI","Nirmala UI",system-ui,sans-serif;text-align:left;line-height:1.25}',
      '.vs-cn{font-size:clamp(8px,.8334vw,18px);z-index:99958;display:flex;flex-direction:column;background:#04060c}',
      '.vs-cn *,.vs-am *{box-sizing:border-box}',
      '.vs-cn-base{position:absolute;inset:0;background:radial-gradient(64em 46em at 84% 4%,rgba(var(--ch-a),.55),transparent 62%),radial-gradient(56em 44em at 4% 98%,rgba(var(--ch-b),.45),transparent 66%),linear-gradient(140deg,#05070d,#0a101c 52%,#05070d)}',
      '.vs-cn-bg{position:absolute;inset:-5%;background-image:var(--vs-ch-frame,none);background-size:cover;background-position:center;filter:blur(3.2em) saturate(1.55) brightness(.52);transform:scale(1.1);opacity:0;transition:opacity .8s ease}',
      '.vs-cn-bg.on{opacity:1}',
      '.vs-cn-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(4,6,12,.82) 0%,rgba(4,6,12,.34) 26%,rgba(4,6,12,.52) 66%,rgba(4,6,12,.94) 100%)}',
      '.vs-cn-orb{position:absolute;border-radius:50%;filter:blur(5em);opacity:.5;pointer-events:none;mix-blend-mode:screen}',
      '.vs-cn-orb-a{width:46em;height:46em;right:-10em;top:-14em;background:radial-gradient(circle,rgba(var(--ch-a),.92),transparent 66%);animation:vsChFloat 15s ease-in-out infinite alternate}',
      '.vs-cn-orb-b{width:42em;height:42em;left:-10em;bottom:-16em;background:radial-gradient(circle,rgba(var(--ch-b),.88),transparent 66%);animation:vsChFloat 19s ease-in-out infinite alternate-reverse}',
      '@keyframes vsChFloat{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(-2.4em,2em,0) scale(1.08)}}',
      '.vs-cn-top{position:relative;z-index:3;display:flex;align-items:center;gap:1em;padding:1.7em 2.8em .7em}',
      '.vs-cn-back{display:inline-flex;align-items:center;gap:.45em;height:2.7em;padding:0 1.25em 0 .7em;border-radius:1.35em;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);color:#fff;font-size:1em;font-weight:700;cursor:pointer;outline:none;-webkit-backdrop-filter:blur(1em);backdrop-filter:blur(1em);transition:background .2s,color .2s,transform .2s}',
      '.vs-cn-back.focus,.vs-cn-back:hover{background:#fff;color:#0a0d12;transform:scale(1.03)}',
      '.vs-cn-kicker{display:flex;align-items:center;gap:.6em;margin-left:.5em;font-size:.86em;font-weight:800;letter-spacing:.34em;color:rgba(255,255,255,.86)}',
      '.vs-cn-kicker i{width:.62em;height:.62em;border-radius:50%;background:rgb(var(--ch-a));box-shadow:0 0 1.2em rgb(var(--ch-a));display:inline-block}',
      '.vs-cn-sp{flex:1}',
      '.vs-cn-swatch{display:flex;align-items:center;gap:.42em;padding:.42em .8em;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14)}',
      '.vs-cn-swatch i{width:1.05em;height:1.05em;border-radius:50%;display:block;box-shadow:0 0 1em rgba(0,0,0,.4)}',
      '.vs-cn-swatch span{margin-left:.35em;font-size:.76em;font-weight:700;color:rgba(236,242,255,.78);letter-spacing:.06em;font-variant-numeric:tabular-nums}',
      '.vs-cn-clock{margin-left:.4em;font-size:1.3em;font-weight:750;font-variant-numeric:tabular-nums;color:#fff;letter-spacing:.02em}',
      '.vs-cn-main{position:relative;z-index:3;flex:1;min-height:0;display:flex;gap:3.4em;padding:1em 3.2em 0 3.4em}',
      '.vs-cn-left{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:1.7em}',
      '.vs-cn-hero{display:flex;align-items:center;gap:2.2em;min-width:0}',
      '.vs-cn-poster{position:relative;width:21em;height:21em;border-radius:2.4em;flex:none;overflow:hidden;display:flex;align-items:center;justify-content:center;background:linear-gradient(150deg,rgba(var(--ch-a),1) 0%,rgba(var(--ch-b),1) 100%);box-shadow:0 2.4em 6em -1.2em rgba(var(--ch-a),.8),inset 0 1px 0 rgba(255,255,255,.45),inset 0 -2em 4em rgba(0,0,0,.25);animation:vsCnPoster 8s ease-in-out infinite alternate}',
      '@keyframes vsCnPoster{from{box-shadow:0 2.4em 6em -1.2em rgba(var(--ch-a),.8),inset 0 1px 0 rgba(255,255,255,.45),inset 0 -2em 4em rgba(0,0,0,.25)}to{box-shadow:0 2.6em 7.4em -1em rgba(var(--ch-b),.85),inset 0 1px 0 rgba(255,255,255,.45),inset 0 -2em 4em rgba(0,0,0,.25)}}',
      '.vs-cn-poster::before{content:"";position:absolute;inset:0;background:radial-gradient(1.2em 1.2em at 22% 18%,rgba(255,255,255,.55),transparent 70%),radial-gradient(50% 46% at 78% 22%,rgba(255,255,255,.28),transparent 70%),repeating-linear-gradient(135deg,rgba(255,255,255,.05) 0 2px,transparent 2px 22px)}',
      '.vs-cn-poster::after{content:"";position:absolute;left:8%;right:8%;bottom:7%;height:22%;border-radius:50%;background:rgba(0,0,0,.35);filter:blur(1.6em)}',
      '.vs-cn-logo{position:relative;z-index:2;max-width:70%;max-height:54%;object-fit:contain;filter:drop-shadow(0 1em 1.8em rgba(0,0,0,.5))}',
      '.vs-cn-initials{position:relative;z-index:2;font-size:6.4em;font-weight:850;letter-spacing:-.04em;color:rgba(255,255,255,.95);text-shadow:0 0.08em .3em rgba(0,0,0,.35)}',
      '.vs-cn-live{position:absolute;left:1.2em;top:1.2em;z-index:3;display:inline-flex;align-items:center;gap:.42em;background:rgba(8,10,18,.6);border:1px solid rgba(255,255,255,.25);color:#fff;font-size:.78em;font-weight:800;letter-spacing:.1em;padding:.36em .72em;border-radius:.7em;-webkit-backdrop-filter:blur(.8em);backdrop-filter:blur(.8em)}',
      '.vs-cn-live i{width:.55em;height:.55em;border-radius:50%;background:#ff3b5c;box-shadow:0 0 1em #ff3b5c;animation:vsChBlink 1.6s ease-in-out infinite}',
      '@keyframes vsChBlink{0%,100%{opacity:1}50%{opacity:.35}}',
      '.vs-cn-num{position:absolute;right:1.1em;bottom:1em;z-index:3;font-size:.92em;font-weight:800;padding:.34em .72em;border-radius:.7em;background:rgba(6,10,18,.42);border:1px solid rgba(255,255,255,.18);color:rgba(255,255,255,.9);-webkit-backdrop-filter:blur(.8em);backdrop-filter:blur(.8em)}',
      '.vs-cn-meta{min-width:0;flex:1}',
      '.vs-cn-ch{font-size:3.5em;font-weight:850;letter-spacing:-.025em;line-height:1.04;text-shadow:0 0.18em 1.3em rgba(0,0,0,.6);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.vs-cn-prog{font-size:1.75em;font-weight:650;color:rgba(255,255,255,.95);margin-top:.45em;line-height:1.22;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.vs-cn-sub{display:flex;align-items:center;flex-wrap:wrap;gap:.6em;margin-top:.9em;font-size:.95em;color:rgba(228,236,255,.78);font-weight:600}',
      '.vs-cn-sub i{width:.35em;height:.35em;border-radius:50%;background:rgba(255,255,255,.5);display:inline-block}',
      '.vs-cn-bar{height:.5em;max-width:36em;border-radius:999px;background:rgba(255,255,255,.16);overflow:hidden;margin-top:1.15em}',
      '.vs-cn-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,rgb(var(--ch-a)),rgb(var(--ch-b)));box-shadow:0 0 1em rgba(var(--ch-a),.95)}',
      '.vs-cn-times{display:flex;justify-content:space-between;max-width:36em;margin-top:.4em;font-size:.82em;color:rgba(228,236,255,.68);font-variant-numeric:tabular-nums}',
      '.vs-cn-next{margin-top:.75em;font-size:1em;color:rgba(228,236,255,.72)}',
      '.vs-cn-next b{color:#fff;font-weight:700}',
      '.vs-cn-chips{display:flex;flex-wrap:wrap;gap:.55em;margin-top:1em}',
      '.vs-cn-chip{display:inline-flex;align-items:center;gap:.45em;padding:.36em .8em;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);font-size:.8em;font-weight:700;color:rgba(236,242,255,.88);-webkit-backdrop-filter:blur(.8em);backdrop-filter:blur(.8em)}',
      '.vs-cn-chip i{width:.72em;height:.72em;border-radius:50%;display:inline-block}',
      '.vs-cn-right{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;padding-top:.2em}',
      '.vs-cn-wallhead{display:flex;align-items:baseline;gap:1em;margin-bottom:1.05em}',
      '.vs-cn-wallhead b{font-size:1.7em;font-weight:800;letter-spacing:-.015em}',
      '.vs-cn-wallhead span{font-size:.86em;color:rgba(228,236,255,.62);font-weight:600}',
      '.vs-cn-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.1em;align-content:start}',
      '.vs-cn-tile{position:relative;height:12.4em;border-radius:1.35em;overflow:hidden;cursor:pointer;outline:none;border:2px solid rgba(255,255,255,.14);background:linear-gradient(155deg,rgba(var(--ta,120,140,255),1) 0%,rgba(var(--tb,40,52,100),1) 100%);box-shadow:0 .9em 2.2em -1em rgba(0,0,0,.7);transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s,border-color .2s;transform:translateZ(0)}',
      '.vs-cn-tile::before{content:"";position:absolute;inset:0;background:radial-gradient(80% 60% at 18% 12%,rgba(255,255,255,.28),transparent 70%),repeating-linear-gradient(135deg,rgba(255,255,255,.045) 0 2px,transparent 2px 18px)}',
      '.vs-cn-tshade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.02) 22%,rgba(0,0,0,.82) 100%)}',
      '.vs-cn-tlogo{position:absolute;right:.75em;top:1.4em;width:4.6em;height:4.6em;object-fit:contain;filter:drop-shadow(0 .35em .8em rgba(0,0,0,.5));z-index:1}',
      '.vs-cn-tinit{position:absolute;right:.9em;top:1.5em;font-size:2.1em;font-weight:850;color:rgba(255,255,255,.9);z-index:1;text-shadow:0 .06em .25em rgba(0,0,0,.4)}',
      '.vs-cn-tname{position:absolute;left:1em;right:.9em;bottom:2.15em;z-index:2;font-size:1.02em;font-weight:750;line-height:1.16;text-shadow:0 .1em .5em rgba(0,0,0,.8);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.vs-cn-tprog{position:absolute;left:1em;right:.9em;bottom:.85em;z-index:2;font-size:.78em;color:rgba(235,242,255,.78);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 .1em .4em rgba(0,0,0,.8)}',
      '.vs-cn-tlive{position:absolute;left:.8em;top:.8em;z-index:2;display:inline-flex;align-items:center;gap:.35em;font-size:.66em;font-weight:800;letter-spacing:.08em;padding:.26em .55em;border-radius:.5em;background:rgba(6,10,18,.5);border:1px solid rgba(255,255,255,.18);color:#fff;-webkit-backdrop-filter:blur(.6em);backdrop-filter:blur(.6em)}',
      '.vs-cn-tlive i{width:.5em;height:.5em;border-radius:50%;background:#ff3b5c;display:inline-block}',
      '.vs-cn-tile.is-current{border-color:rgba(var(--ch-a),.95)}',
      '.vs-cn-tile.focus{transform:translateY(-.42em) scale(1.05);border-color:#fff;z-index:3;box-shadow:0 0 0 .2em rgba(255,255,255,.9),0 1.5em 3.6em -1em rgba(0,0,0,.85),0 1.3em 3.2em -.9em rgba(var(--ta,255,255,255),.7)}',
      '.vs-cn-empty{grid-column:1/-1;padding:2em;border-radius:1.4em;background:rgba(255,255,255,.06);border:1px dashed rgba(255,255,255,.2);color:rgba(228,236,255,.72);font-size:1em}',
      '.vs-cn-foot{position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:1em;padding:1em 3em 1.5em;font-size:.84em;color:rgba(226,235,255,.62);font-weight:600}',
      '.vs-cn-foot b{color:rgba(255,255,255,.88);font-weight:700}',
      /* ---------- Ambient TV Mode ---------- */
      '.vs-am{font-size:clamp(8px,.8334vw,18px);z-index:99965;background:#03050a;display:flex;flex-direction:column;cursor:none}',
      '.vs-am-bg{position:absolute;inset:0;background:radial-gradient(70em 52em at 80% 2%,rgba(var(--am-a,var(--ch-a)),.34),transparent 62%),radial-gradient(62em 48em at 4% 100%,rgba(var(--am-b,var(--ch-b)),.30),transparent 66%),linear-gradient(140deg,#04060c 0%,#090f1c 46%,#03050a 100%)}',
      '.vs-am-orb{position:absolute;border-radius:50%;filter:blur(9em);opacity:.46;pointer-events:none;transition:background-color 2.4s ease}',
      '.vs-am-orb.a{width:56em;height:56em;right:-14em;top:-18em;background-color:rgb(var(--am-a,var(--ch-a)));animation:vsAmOrbA 18s ease-in-out infinite alternate}',
      '.vs-am-orb.b{width:52em;height:52em;left:-16em;bottom:-22em;background-color:rgb(var(--am-b,var(--ch-b)));animation:vsAmOrbB 22s ease-in-out infinite alternate}',
      '@keyframes vsAmOrbA{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(-4em,3em,0) scale(1.1)}}',
      '@keyframes vsAmOrbB{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(4em,-3em,0) scale(1.1)}}',
      '.vs-am-vig{position:absolute;inset:0;background:radial-gradient(120% 95% at 50% 42%,transparent 42%,rgba(2,4,10,.78) 100%)}',
      '.vs-am-top{position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:2em 3.2em 0}',
      '.vs-am-brand{display:flex;align-items:center;gap:.7em;font-size:.88em;font-weight:800;letter-spacing:.28em;color:rgba(255,255,255,.88)}',
      '.vs-am-brand mark{width:2.1em;height:2.1em;border-radius:.62em;background:linear-gradient(135deg,rgb(var(--am-a,var(--ch-a))),rgb(var(--am-b,var(--ch-b))));display:inline-flex;align-items:center;justify-content:center;color:#060a12;font-weight:900;letter-spacing:0;box-shadow:0 .5em 1.4em -.3em rgba(var(--am-a,var(--ch-a)),.8)}',
      '.vs-am-brand span{opacity:.55;font-weight:700}',
      '.vs-am-topdate{font-size:.9em;font-weight:650;color:rgba(226,235,255,.7);letter-spacing:.04em}',
      '.vs-am-main{position:relative;z-index:3;flex:1;min-height:0;display:flex;align-items:center;gap:3.6em;padding:0 3.2em 0 3.4em}',
      '.vs-am-left{flex:0 0 37%;min-width:0;display:flex;flex-direction:column;align-items:flex-start}',
      '.vs-am-clock{display:flex;align-items:center;gap:.5em;margin-top:.3em}',
      '.vs-flip-grp{display:flex;gap:.36em}',
      '.vs-flip{position:relative;width:8.4em;height:11.4em;border-radius:1.45em;background:#0b1019;perspective:80em;box-shadow:0 1.5em 3.6em -1em rgba(0,0,0,.78),inset 0 1px 0 rgba(255,255,255,.16),0 0 0 1px rgba(255,255,255,.06);overflow:hidden}',
      '.vs-flip .t,.vs-flip .b{position:absolute;left:0;right:0;height:50%;overflow:hidden}',
      '.vs-flip .t{top:0;border-radius:1.45em 1.45em 0 0;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.04) 46%,rgba(0,0,0,.06))}',
      '.vs-flip .b{bottom:0;border-radius:0 0 1.45em 1.45em;background:linear-gradient(180deg,rgba(0,0,0,.14),rgba(0,0,0,.34))}',
      '.vs-flip .t span,.vs-flip .b span{position:absolute;left:0;width:100%;height:1.357em;line-height:1.357em;text-align:center;font-size:8.4em;font-weight:800;letter-spacing:-.03em;color:#fff;font-variant-numeric:tabular-nums;text-shadow:0 .05em .18em rgba(0,0,0,.55)}',
      '.vs-flip .t span{top:0}',
      '.vs-flip .b span{bottom:0}',
      '.vs-flip .hinge{position:absolute;left:0;right:0;top:50%;height:.14em;margin-top:-.07em;background:rgba(0,0,0,.62);z-index:5;box-shadow:0 1px 0 rgba(255,255,255,.08)}',
      '.vs-flip .flap{position:absolute;left:0;right:0;bottom:0;height:50%;border-radius:0 0 1.45em 1.45em;background:linear-gradient(180deg,rgba(255,255,255,.20),rgba(255,255,255,.03));z-index:4;transform-origin:50% 0;display:none;pointer-events:none}',
      '.vs-flip.go .flap{display:block;animation:vsFlipFlap .5s cubic-bezier(.3,.7,.3,1) both}',
      '@keyframes vsFlipFlap{0%{transform:rotateX(90deg);opacity:.2}60%{opacity:.9}100%{transform:rotateX(0deg);opacity:0}}',
      '.vs-am-colon{display:flex;flex-direction:column;gap:1.35em;padding:0 .15em}',
      '.vs-am-colon i{width:1em;height:1em;border-radius:50%;background:rgb(var(--am-a,var(--ch-a)));box-shadow:0 0 1.6em rgba(var(--am-a,var(--ch-a)),.95);animation:vsAmBlink 2s steps(1) infinite}',
      '@keyframes vsAmBlink{0%,100%{opacity:1}50%{opacity:.25}}',
      '.vs-am-ampm{align-self:flex-start;margin:1.1em 0 0 .35em;font-size:1.65em;font-weight:800;letter-spacing:.16em;color:rgba(255,255,255,.82)}',
      '.vs-am-under{display:flex;align-items:center;gap:.9em;margin-top:1.35em;font-size:1.42em;font-weight:700;color:rgba(236,242,255,.9);letter-spacing:.01em}',
      '.vs-am-under i{width:.34em;height:.34em;border-radius:50%;background:rgba(255,255,255,.45);display:inline-block}',
      '.vs-am-secs{font-variant-numeric:tabular-nums;color:rgb(var(--am-a,var(--ch-a)));font-weight:800;min-width:2.2em}',
      '.vs-am-weather{margin-top:2.1em;display:flex;align-items:center;gap:1.3em;padding:1.25em 1.7em 1.25em 1.35em;border-radius:1.9em;background:linear-gradient(135deg,rgba(255,255,255,.12),rgba(255,255,255,.035));border:1px solid rgba(255,255,255,.17);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 1.7em 3.8em -1.3em rgba(0,0,0,.65);-webkit-backdrop-filter:blur(1.6em);backdrop-filter:blur(1.6em);min-width:25em;max-width:100%}',
      '.vs-am-wicon{width:4.3em;height:4.3em;flex:none;color:rgb(var(--am-a,var(--ch-a)));filter:drop-shadow(0 .4em 1.2em rgba(var(--am-a,var(--ch-a)),.55))}',
      '.vs-am-wicon svg{width:100%;height:100%;display:block}',
      '.vs-am-wbody{min-width:0;display:flex;flex-direction:column;gap:.18em}',
      '.vs-am-wmain{display:flex;align-items:baseline;gap:.7em}',
      '.vs-am-wtemp{font-size:3em;font-weight:800;letter-spacing:-.035em;line-height:1;color:#fff}',
      '.vs-am-wcond{font-size:1.06em;font-weight:700;color:rgba(255,255,255,.92)}',
      '.vs-am-wmeta{font-size:.84em;color:rgba(226,235,255,.68);font-weight:600}',
      '.vs-am-hint{margin-top:2em;display:inline-flex;align-items:center;gap:.65em;padding:.55em 1.05em;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.13);font-size:.86em;font-weight:650;color:rgba(232,240,255,.74);letter-spacing:.02em}',
      '.vs-am-hint i{width:.55em;height:.55em;border-radius:50%;background:rgb(var(--am-a,var(--ch-a)));box-shadow:0 0 1em rgb(var(--am-a,var(--ch-a)));animation:vsAmBlink 1.8s ease-in-out infinite}',
      '.vs-am-right{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center}',
      '.vs-am-head .eyebrow{font-size:.8em;font-weight:800;letter-spacing:.32em;color:rgb(var(--am-a,var(--ch-a)))}',
      '.vs-am-head h2{margin:.2em 0 .85em;font-size:2.25em;font-weight:800;letter-spacing:-.025em;color:#fff}',
      '.vs-am-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.1em}',
      '.vs-am-tile{position:relative;height:13.4em;border-radius:1.5em;overflow:hidden;background:linear-gradient(155deg,rgba(var(--ta,60,84,150),1),rgba(var(--tb,16,22,40),1));border:1px solid rgba(255,255,255,.15);box-shadow:0 1.5em 3.4em -1.3em rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.15);animation:vsAmTileIn .7s cubic-bezier(.2,.8,.2,1) both}',
      '@keyframes vsAmTileIn{from{opacity:0;transform:translateY(1.4em) scale(.97)}to{opacity:1;transform:none}}',
      '.vs-am-tile video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .7s ease}',
      '.vs-am-tile.is-live video{opacity:1}',
      '.vs-am-poster{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;transition:opacity .6s ease}',
      '.vs-am-tile.is-live .vs-am-poster{opacity:.0}',
      '.vs-am-poster::before{content:"";position:absolute;inset:0;background:radial-gradient(70% 55% at 24% 16%,rgba(255,255,255,.26),transparent 70%),repeating-linear-gradient(135deg,rgba(255,255,255,.05) 0 2px,transparent 2px 20px)}',
      '.vs-am-tlogo{position:relative;max-width:62%;max-height:52%;object-fit:contain;filter:drop-shadow(0 .6em 1.4em rgba(0,0,0,.55))}',
      '.vs-am-tinit{position:relative;font-size:3.4em;font-weight:850;color:rgba(255,255,255,.94);text-shadow:0 .06em .25em rgba(0,0,0,.4)}',
      '.vs-am-tshade{position:absolute;left:0;right:0;bottom:0;height:62%;background:linear-gradient(180deg,transparent,rgba(2,4,10,.9));pointer-events:none}',
      '.vs-am-tlive{position:absolute;left:.9em;top:.9em;display:inline-flex;align-items:center;gap:.38em;font-size:.68em;font-weight:800;letter-spacing:.1em;padding:.3em .62em;border-radius:.55em;background:rgba(6,10,18,.55);border:1px solid rgba(255,255,255,.2);color:#fff;-webkit-backdrop-filter:blur(.6em);backdrop-filter:blur(.6em)}',
      '.vs-am-tlive i{width:.5em;height:.5em;border-radius:50%;background:#ff3b5c;box-shadow:0 0 .8em #ff3b5c}',
      '.vs-am-tinfo{position:absolute;left:1em;right:1em;bottom:.85em;z-index:2;pointer-events:none}',
      '.vs-am-tname{font-size:1.08em;font-weight:750;color:#fff;line-height:1.16;text-shadow:0 .1em .5em rgba(0,0,0,.85);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vs-am-tprog{font-size:.8em;color:rgba(235,242,255,.78);margin-top:.2em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 .1em .4em rgba(0,0,0,.85)}',
      '.vs-am-foot{position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:1em;padding:1.1em 3.2em 1.6em;font-size:.84em;font-weight:600;color:rgba(226,235,255,.55)}',
      '.vs-am-foot b{color:rgba(255,255,255,.85);font-weight:700}',
      '.vs-am-swatch{display:flex;align-items:center;gap:.45em}',
      '.vs-am-swatch i{width:1em;height:1em;border-radius:50%;display:block;box-shadow:0 0 .8em rgba(0,0,0,.5)}',
      /* compact (below 900px viewport, e.g. test windows) */
      '@media (max-width:900px){.vs-cn-main{flex-direction:column;gap:1.4em;overflow:auto}.vs-cn-right{flex:none}.vs-cn-left{flex:none}.vs-cn-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.vs-am-main{flex-direction:column;align-items:stretch;justify-content:center;gap:1.6em;overflow:auto}.vs-am-left{flex:none;align-items:center}.vs-am-right{flex:none}.vs-am-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}',
      /* accessibility: reduced motion */
      'html.vs-reduce-motion .vs-cn-orb,html.vs-reduce-motion .vs-am-orb,html.vs-reduce-motion .vs-ch-tint::after,html.vs-reduce-motion .vs-cn-poster,html.vs-reduce-motion .vs-am-tile{animation:none!important}'
    ].join('\n')
  }
  function chEnsureStyle() {
    if (document.getElementById('vs-chameleon-style')) return
    var st = document.createElement('style'); st.id = 'vs-chameleon-style'
    st.textContent = chStyleCss()
    ;(document.head || document.documentElement).appendChild(st)
  }
  function chToast(text) {
    try {
      var old = document.getElementById('vsChToast'); if (old && old.parentNode) old.parentNode.removeChild(old)
      var t = mk('div', 'vs-ch-toast', String(text || '').slice(0, 200)); t.id = 'vsChToast'
      ;(document.body || document.documentElement).appendChild(t)
      clearTimeout(ch.toastTimer); ch.toastTimer = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t) }, 3000)
    } catch (e) { /* ignore */ }
  }

  /* ---------------------------- theme / palette application ---------------------------- */
  function activeProfile() {
    try { if (window.__luciferFamily && typeof window.__luciferFamily.active === 'function') return window.__luciferFamily.active() } catch (e) { /* ignore */ }
    return null
  }
  function seasonForMonth(m) {
    m = Number(m)
    if (m >= 2 && m <= 4) return 'spring'
    if (m >= 5 && m <= 8) return 'monsoon'
    if (m === 9 || m === 10) return 'festive'
    return 'winter'
  }
  function resolveThemeName(raw) {
    if (raw === 'auto') return 'season:' + seasonForMonth(new Date().getMonth())
    if (raw === 'kids') return 'kids'
    if (THEME_KEYS.indexOf(raw) >= 0) return raw
    return 'chameleon'
  }
  function profileRawTheme(prof) {
    prof = prof === undefined ? activeProfile() : prof
    var per = prof && CFG.perProfile ? CFG.perProfile[prof.id] : ''
    var raw = per || CFG.theme || 'chameleon'
    if (!per && prof && prof.kind === 'kids') raw = 'kids'
    return raw
  }
  function effectiveTheme(prof) { return resolveThemeName(profileRawTheme(prof)) }
  function themeLabel(raw) {
    if (raw === 'chameleon') return 'Chameleon Live'
    if (raw === 'auto') return 'Auto seasonal (' + SEASONS[seasonForMonth(new Date().getMonth())].label + ')'
    if (raw === 'kids') return 'Kids Sunny'
    if (raw && raw.indexOf('season:') === 0) { var s = SEASONS[raw.slice(7)]; return s ? s.label : 'Winter Frost' }
    return 'Chameleon Live'
  }
  function channelFallbackPal() { return fallbackPalette(ch.channel ? (ch.channel.name || ch.channel.key) : 'lucifer') }
  function playerPalette() {
    if (ch.framePal && ch.framePal.a) {
      return { a: ch.framePal.a.slice(), b: (ch.framePal.b ? ch.framePal.b.slice() : (ch.channelPal ? ch.channelPal.b.slice() : ch.framePal.a.slice())), source: 'frame' }
    }
    return ch.channelPal || channelFallbackPal()
  }
  function paletteForTheme(eff) {
    eff = eff || effectiveTheme()
    if (eff === 'chameleon') return ch.inPlayer ? playerPalette() : (ch.channelPal || channelFallbackPal())
    if (eff === 'kids') return packPalette('kids')
    if (eff.indexOf('season:') === 0) return packPalette(eff.slice(7))
    return ch.channelPal || channelFallbackPal()
  }
  function setVarsFor(pal, light) {
    var root = rootEl()
    root.style.setProperty('--ch-a', rgbTriplet(pal.a))
    root.style.setProperty('--ch-b', rgbTriplet(pal.b))
    var ha = rgbToHsl(pal.a), hb = rgbToHsl(pal.b)
    var accent = hslToRgb(ha[0], 0.88, light ? 0.42 : 0.63)
    var accent2 = hslToRgb(hb[0], 0.86, light ? 0.44 : 0.62)
    var accentDk = hslToRgb(ha[0], 0.86, light ? 0.28 : 0.42)
    root.style.setProperty('--ch-accent2', rgbHex(accent2))
    root.style.setProperty('--ch-a-hex', rgbHex(pal.a))
    root.style.setProperty('--ch-b-hex', rgbHex(pal.b))
    if (CFG.enabled) {
      root.style.setProperty('--accent', rgbHex(accent))
      root.style.setProperty('--accent-dk', rgbHex(accentDk))
    } else {
      root.style.removeProperty('--accent')
      root.style.removeProperty('--accent-dk')
    }
  }
  function applyPalette(pal, immediate) {
    if (!pal || !pal.a || !pal.b) return
    if (ch.animRaf) { try { cancelAnimationFrame(ch.animRaf) } catch (e) { } ch.animRaf = 0 }
    var target = { a: pal.a.slice(), b: pal.b.slice() }
    var from = ch.cur ? { a: ch.cur.a.slice(), b: ch.cur.b.slice() } : { a: target.a.slice(), b: target.b.slice() }
    ch.cur = { a: target.a.slice(), b: target.b.slice(), source: pal.source || 'theme' }
    if (immediate) { setVarsFor(target, isLightTheme()); return }
    ch.animFrom = from; ch.animTo = target
    var perf = window.performance && performance.now ? function () { return performance.now() } : function () { return Date.now() }
    ch.animStart = perf()
    var step = function () {
      var t = clamp((perf() - ch.animStart) / ch.animMs, 0, 1), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      var cur = {
        a: [0, 1, 2].map(function (i) { return ch.animFrom.a[i] + (ch.animTo.a[i] - ch.animFrom.a[i]) * e }),
        b: [0, 1, 2].map(function (i) { return ch.animFrom.b[i] + (ch.animTo.b[i] - ch.animFrom.b[i]) * e })
      }
      setVarsFor(cur, isLightTheme())
      if (t < 1) ch.animRaf = requestAnimationFrame(step)
      else { ch.animRaf = 0; setVarsFor(ch.animTo, isLightTheme()) }
    }
    ch.animRaf = requestAnimationFrame(step)
  }
  function recomputePalette(immediate) {
    var eff = ch.effTheme || effectiveTheme()
    applyPalette(paletteForTheme(eff), immediate === true)
  }
  function refreshTheme(immediate, force) {
    var html = rootEl()
    var eff = effectiveTheme()
    var changed = eff !== ch.effTheme
    ch.effTheme = eff
    var prof = activeProfile()
    var per = prof && CFG.perProfile ? (CFG.perProfile[prof.id] || '') : ''
    html.setAttribute('data-luc-theme', eff)
    html.setAttribute('data-luc-season', eff.indexOf('season:') === 0 ? eff.slice(7) : '')
    html.setAttribute('data-luc-raw', per || CFG.theme || 'chameleon')
    html.classList.toggle('vs-luc-kids', eff === 'kids')
    html.classList.toggle('vs-ch-on', !!CFG.enabled)
    html.classList.toggle('vs-ch-off', !CFG.enabled)
    if (changed || force || !ch.cur) recomputePalette(immediate === true || !ch.cur)
    else if (CFG.enabled) setVarsFor(ch.cur, isLightTheme())
  }
  function saveConfig() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(CFG)) } catch (e) { /* ignore */ }
  }
  function setConfig(partial, opts) {
    if (partial && typeof partial === 'object') {
      Object.keys(partial).forEach(function (k) {
        if (k === 'perProfile') { if (partial.perProfile && typeof partial.perProfile === 'object') { CFG.perProfile = JSON.parse(JSON.stringify(partial.perProfile)) } }
        else if (k in CFG) CFG[k] = partial[k]
      })
    }
    if (CFG.theme === 'auto' || CFG.theme === 'chameleon' || CFG.theme === 'kids' || THEME_KEYS.indexOf(CFG.theme) >= 0) { /* valid */ } else CFG.theme = 'chameleon'
    if (CFG.perProfile) { Object.keys(CFG.perProfile).forEach(function (pid) { var v = CFG.perProfile[pid]; if (v !== 'chameleon' && v !== 'auto' && v !== 'kids' && THEME_KEYS.indexOf(v) < 0) delete CFG.perProfile[pid] }) }
    if (IDLE_OPTIONS.indexOf(Number(CFG.ambientIdle)) < 0) { var n = Number(CFG.ambientIdle); CFG.ambientIdle = (n >= 10 && n <= 3600) ? Math.round(n) : 90 }
    saveConfig()
    ch.weatherCity = ''
    refreshTheme(true, true)
    chRefreshSettings()
    if (!opts || !opts.silent) ch.toastQueued = true
  }
  function setTheme(id) { setConfig({ theme: id }) }
  function setProfileTheme(id, pid) {
    var prof = activeProfile(); var key = pid || (prof && prof.id) || 'p_default'
    if (id === '' || id == null) delete CFG.perProfile[key]; else CFG.perProfile[key] = String(id)
    setConfig({})
  }

  /* ---------------------------- channel tracking ---------------------------- */
  function channelFromPlayer() {
    var scr = document.querySelector('.screen.player'); if (!scr) return null
    var img = scr.querySelector('.hud .ch .logo img')
    var name = ((scr.querySelector('.hud .chn') || {}).textContent || '').trim()
    if (!img && !name) return null
    var logo = img ? (img.currentSrc || img.src || '') : ''
    return { key: logo || name, name: name, logo: logo }
  }
  function channelFromHero() {
    var hero = document.querySelector('.screen .hero'); if (!hero) return null
    var img = hero.querySelector('.who .logo img')
    var who = hero.querySelector('.who'), name = ''
    if (who) { var spans = who.querySelectorAll('span'); if (spans.length) name = (spans[0].textContent || '').trim() }
    if (!img && !name) return null
    var logo = img ? (img.currentSrc || img.src || '') : ''
    return { key: logo || name, name: name, logo: logo }
  }
  function channelFromBrowse() {
    var scr = document.querySelector('.screen'); if (!scr || scr.classList.contains('player')) return null
    var prev = scr.querySelector('.aside .bl .logo img')
    if (prev) {
      var sub = (scr.querySelector('.aside .sub') || {}).textContent || ''
      var nm = sub.split('\u00b7')[0].trim() || ((scr.querySelector('.aside .title') || {}).textContent || '').trim()
      var src = prev.currentSrc || prev.src || ''
      if (src) return { key: src, name: nm, logo: src }
    }
    var f = scr.querySelector('.focus .logo img')
    if (f) {
      var host = f.closest ? f.closest('.focus') : null
      var nm2 = ''
      if (host) { var n = host.querySelector('.nm, .a1, .name'); if (n) nm2 = (n.textContent || '').trim() }
      var src2 = f.currentSrc || f.src || ''
      if (src2) return { key: src2, name: nm2, logo: src2 }
    }
    return null
  }
  function updateChannel(cand) {
    if (!cand) return
    var key = String(cand.key || cand.logo || cand.name || '')
    if (!key) return
    if (ch.channel && ch.channel.key === key) {
      if (cand.name && ch.channel.name !== cand.name) ch.channel.name = cand.name
      return
    }
    var name = String(cand.name || '').trim()
    var logo = String(cand.logo || (/^https?:/i.test(key) ? key : ''))
    var hadChannel = !!ch.channel
    ch.channel = { key: key, name: name || key, logo: logo }
    ch.chToken++
    var token = ch.chToken
    if (hadChannel) resetFrameForChannel()
    var cached = palCache[logo] || palCache[key]
    if (cached && cached.a) { ch.channelPal = cached; recomputePalette(false); return }
    ch.channelPal = fallbackPalette(name || key)
    if ((ch.effTheme || effectiveTheme()) === 'chameleon') recomputePalette(false)
    paletteFromImageUrl(logo || key).then(function (pal) {
      if (token !== ch.chToken) return
      ch.channelPal = (pal && pal.a) ? pal : fallbackPalette(name || key)
      if ((ch.effTheme || effectiveTheme()) === 'chameleon') recomputePalette(false)
    })
  }

  /* ---------------------------- player frame sampling / HUD backdrop ---------------------------- */
  function resetFrameForChannel() {
    ch.frameUrl = ''; ch.framePal = null; ch.lastFrameAt = 0
    var scr = document.querySelector('.screen.player'); if (scr) scr.style.removeProperty('--vs-ch-frame')
    if (ch.nowRoot) {
      ch.nowRoot.style.removeProperty('--vs-ch-frame')
      var nbg = ch.nowRoot.querySelector('.vs-cn-bg')
      if (nbg) {
        nbg.classList.remove('on', 'logo')
        var lg = nowInfo().logo
        if (lg) { ch.nowRoot.style.setProperty('--vs-cn-logo', 'url("' + lg + '")'); nbg.classList.add('on', 'logo') }
      }
    }
  }
  function applyFrame(url, pal) {
    ch.frameUrl = url; ch.framePal = pal; ch.lastFrameAt = Date.now()
    var scr = document.querySelector('.screen.player')
    if (scr) {
      scr.style.setProperty('--vs-ch-frame', 'url("' + url + '")')
      var hb = scr.querySelector('.hud .vs-ch-hudbg'); if (hb) hb.classList.add('on')
    }
    if (ch.nowRoot) {
      ch.nowRoot.style.setProperty('--vs-ch-frame', 'url("' + url + '")')
      var nbg = ch.nowRoot.querySelector('.vs-cn-bg')
      if (nbg) { nbg.classList.add('on'); nbg.classList.remove('logo') }
    }
    if ((ch.effTheme || effectiveTheme()) === 'chameleon') recomputePalette(false)
  }
  function scanPlayerFrame(force) {
    var scr = document.querySelector('.screen.player'); if (!scr) return
    var v = scr.querySelector('video'); if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return
    var now = Date.now(); if (!force && now - ch.lastFrameAt < 2200) return
    ch.lastFrameAt = now
    try {
      var W = 160, H = 90
      var c = ch.frameCanvas || (ch.frameCanvas = document.createElement('canvas'))
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
      var ctx = c.getContext('2d'); ctx.drawImage(v, 0, 0, W, H)
      var s = ch.sampleCanvas || (ch.sampleCanvas = document.createElement('canvas'))
      if (s.width !== 72 || s.height !== 40) { s.width = 72; s.height = 40 }
      var sctx = s.getContext('2d'); sctx.drawImage(c, 0, 0, 72, 40)
      var d = sctx.getImageData(0, 0, 72, 40).data
      var p = framePaletteFromPixels(d, 72, 40)
      if (!p || !p.a) { if (!ch.frameUrl) ch.lastFrameAt = now - 1200; return }
      var url = c.toDataURL('image/jpeg', 0.62)
      if (ch.frameUrl === url && ch.framePal) return
      applyFrame(url, p)
    } catch (e) { /* tainted or DRM-protected frame: artwork fallback stays */ }
  }
  function clearPlayerFrame() {
    var scr = document.querySelector('.screen.player'); if (scr) scr.style.removeProperty('--vs-ch-frame')
    ch.frameUrl = ''; ch.framePal = null; ch.lastFrameAt = 0
  }
  function ensurePlayerUi() {
    var scr = document.querySelector('.screen.player'); if (!scr) return
    var hud = scr.querySelector('.hud'); if (!hud) return
    // Astra Player (the visible unified player shell): add the Now Playing / Poster wall button to its media controls row.
    var apLeft = hud.querySelector('.vs-ap .vs-ap-left')
    if (apLeft && !apLeft.querySelector('.vs-ch-cinebtn')) {
      var ab = document.createElement('button'); ab.type = 'button'
      ab.className = 'vs-ap-btn vs-ch-cinebtn'; ab.setAttribute('data-f', ''); ab.setAttribute('data-ap-key', 'nowplaying')
      ab.setAttribute('aria-label', 'Now Playing and Poster wall'); ab.setAttribute('title', 'Now Playing & Poster wall (N)')
      ab.innerHTML = svg(ICONS.film, 23)
      ab.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); openNowPlaying() })
      apLeft.appendChild(ab)
    }
    // Compiled HUD fallback (hidden when the Astra Player shell is active, used by older layouts).
    var ctl = hud.querySelector('.ctl')
    if (ctl && !ctl.querySelector('.vs-ch-cinebtn')) {
      var b = mk('div', 'btn vs-hudbtn vs-ch-cinebtn'); b.setAttribute('data-f', ''); b.setAttribute('role', 'button'); b.setAttribute('title', 'Now Playing and Poster wall (N)')
      b.innerHTML = '<span class="ic" style="display:inline-flex;width:22px;height:22px">' + svg(ICONS.film, 22) + '</span><span class="vs-ch-cinelbl">Now Playing</span>'
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); openNowPlaying() })
      ctl.appendChild(b)
    }
    // Blurred live-frame band behind the HUD (falls back to accent glows when the frame is DRM/EME protected).
    var grad = hud.querySelector('.grad')
    if (grad && !hud.querySelector('.vs-ch-hudbg')) {
      var d = mk('div', 'vs-ch-hudbg on'); d.setAttribute('aria-hidden', 'true'); hud.insertBefore(d, grad)
    }
    if (ch.frameUrl) {
      scr.style.setProperty('--vs-ch-frame', 'url("' + ch.frameUrl + '")')
      var bg = hud.querySelector('.vs-ch-hudbg'); if (bg) bg.classList.add('on')
    }
  }

  /* ---------------------------- shared channel helpers ---------------------------- */
  function catalogList(fn) {
    try { if (window.__v && window.__v.Catalog && typeof window.__v.Catalog[fn] === 'function') return window.__v.Catalog[fn]() || [] } catch (e) { /* ignore */ }
    return []
  }
  function collectPool(max) {
    var seen = {}, out = []
    function add(list, src) {
      ;(list || []).forEach(function (c) {
        if (!c || !c.id || seen[c.id]) return
        seen[c.id] = 1
        out.push({ id: String(c.id), name: String(c.name || c.id), logo: c.logo || '', ch: c, src: src, list: c.url ? 'free' : 'jio' })
      })
    }
    add(catalogList('favourites'), 'favourite')
    add(catalogList('recents'), 'recent')
    add(catalogList('playableChannels'), 'live')
    add(catalogList('freeChannels'), 'free')
    return out.slice(0, max || 8)
  }
  function allPlayableFromCatalog() {
    var seen = {}, out = []
    function add(list) { (list || []).forEach(function (c) { if (c && c.id && !seen[c.id]) { seen[c.id] = 1; out.push(c) } }) }
    add(catalogList('favourites')); add(catalogList('recents')); add(catalogList('playableChannels')); add(catalogList('freeChannels'))
    return out
  }
  function findCatalogChannel(name, logo) {
    var lists = [catalogList('favourites'), catalogList('recents'), catalogList('playableChannels'), catalogList('freeChannels')]
    var n = String(name || '').trim().toLowerCase()
    for (var l = 0; l < lists.length; l++) {
      var arr = lists[l]
      for (var i = 0; i < arr.length; i++) {
        var c = arr[i]
        if (!c) continue
        if (logo && c.logo === logo) return c
        if (n && String(c.name || '').trim().toLowerCase() === n) return c
      }
    }
    return null
  }
  function epgFor(chObj, name) {
    try {
      var fe = window.__luciferFreeEpg
      if (!fe || typeof fe.keyFor !== 'function' || typeof fe.programmes !== 'function') return null
      var key = fe.keyFor(chObj || { name: name || '', id: name || '', lang: 1, lg: '' })
      if (!key) return null
      var list = fe.programmes(key) || [], t = Date.now(), cur = null, next = null
      for (var i = 0; i < list.length; i++) { var p = list[i]; if (t >= p.start && t < p.end) { cur = p; next = list[i + 1] || null } }
      if (!cur) for (var j = 0; j < list.length; j++) if (list[j].start > t) { next = list[j]; break }
      return { cur: cur, next: next }
    } catch (e) { return null }
  }
  function fmtClock(ms) {
    try { var d = new Date(ms); var h = d.getHours(), m = d.getMinutes(); var ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + pad2(m) + ' ' + ap } catch (e) { return '' }
  }
  function initialsOf(name) {
    var s = String(name || '').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(function (w) { return w[0] }).join('').toUpperCase()
    return s || 'TV'
  }
  function channelNowLine(rec) {
    var e = epgFor(rec.ch, rec.name)
    return e && e.cur && e.cur.title ? e.cur.title : ''
  }
  function nowDateLine() {
    try {
      var d = new Date()
      var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
      var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
      return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear()
    } catch (e) { return '' }
  }

  /* ---------------------------- Now Playing / Poster wall ---------------------------- */
  function nowInfo() {
    var inPlayer = !!document.querySelector('.screen.player')
    var scr = inPlayer ? document.querySelector('.screen.player') : null
    var cand = inPlayer ? channelFromPlayer() : (channelFromBrowse() || channelFromHero() || ch.channel)
    if (!cand) cand = ch.channel
    var info = {
      name: (cand && cand.name) || 'Lucifer AstraX', logo: (cand && cand.logo) || '', number: '', prog: '', meta: '',
      progStart: 0, progEnd: 0, next: '', channelObj: null, inPlayer: inPlayer, live: true
    }
    var chn = scr ? (scr.querySelector('.hud .chn') || {}).textContent : ''
    if (chn && chn.trim()) info.name = chn.trim()
    if (scr) {
      var num = scr.querySelector('.hud .chnum'); if (num) info.number = (num.textContent || '').trim()
      var pt = scr.querySelector('.hud .ptitle'); if (pt && pt.textContent.trim()) info.prog = pt.textContent.trim()
      var pm = scr.querySelector('.hud .pmeta'); if (pm) info.meta = (pm.textContent || '').replace(/\s+/g, ' ').trim()
      var v = scr.querySelector('video'); if (v && !v.paused) info.live = true
    }
    var catCh = findCatalogChannel(info.name, info.logo)
    if (catCh) {
      info.channelObj = catCh
      if (!info.number) { try { info.number = String(window.__v.Catalog.numberOf(catCh)) } catch (e) { } }
    }
    var e = epgFor(info.channelObj, info.name)
    if (e) {
      if (e.cur) { if (!info.prog || !catCh) info.prog = e.cur.title || info.prog; info.progStart = e.cur.start || 0; info.progEnd = e.cur.end || 0 }
      if (e.next) info.next = e.next.title || ''
    }
    if (!info.prog) {
      var hero = document.querySelector('.screen .hero')
      if (hero && !inPlayer) { var big = hero.querySelector('.big'); if (big) info.prog = (big.textContent || '').trim() }
    }
    return info
  }
  function nowList() {
    return collectPool(8)
  }
  function paintNowHero(info) {
    var root = ch.nowRoot; if (!root) return
    var q = function (s) { return root.querySelector(s) }
    var nameEl = q('.vs-cn-ch'); if (nameEl) nameEl.textContent = info.name
    var progEl = q('.vs-cn-prog'); if (progEl) progEl.textContent = info.prog || 'Live now'
    var subEl = q('.vs-cn-sub')
    if (subEl) {
      var parts = []
      if (info.number) parts.push('CH ' + info.number)
      if (info.meta) parts.push(info.meta)
      if (!parts.length && info.live) parts.push('Live TV')
      subEl.innerHTML = parts.map(function (p) { return '<span>' + esc(p) + '</span>' }).join('<i></i>')
      if (!parts.length) subEl.textContent = 'Live TV'
    }
    var nextEl = q('.vs-cn-next'); if (nextEl) nextEl.innerHTML = info.next ? 'Up next: <b>' + esc(info.next) + '</b>' : ''
    var numEl = q('.vs-cn-num'); if (numEl) { numEl.textContent = info.number ? ('CH ' + info.number) : ''; numEl.style.display = info.number ? '' : 'none' }
    var barFill = q('.vs-cn-bar i'), t0 = q('.vs-cn-t0'), t1 = q('.vs-cn-t1')
    if (barFill) {
      var frac = 0.18
      if (info.progStart && info.progEnd && info.progEnd > info.progStart) frac = clamp((Date.now() - info.progStart) / (info.progEnd - info.progStart), 0.02, 1)
      barFill.style.width = Math.round(frac * 100) + '%'
      if (t0) t0.textContent = info.progStart ? fmtClock(info.progStart) : 'LIVE'
      if (t1) t1.textContent = info.progEnd ? fmtClock(info.progEnd) : 'NOW'
    }
    var poster = q('.vs-cn-poster')
    if (poster && !poster.querySelector('.vs-cn-logo')) {
      var img = poster.querySelector('.vs-cn-logo-img')
      if (img && info.logo && img.getAttribute('src') !== info.logo) img.src = info.logo
    }
  }
  function paintNowChips() {
    var root = ch.nowRoot; if (!root) return
    var box = root.querySelector('.vs-cn-chips'); if (!box) return
    var a = ch.cur ? ch.cur.a : [120, 150, 255], b = ch.cur ? ch.cur.b : [150, 100, 255]
    var sw = root.querySelector('.vs-cn-swatch')
    if (sw) sw.innerHTML = '<i style="background:rgb(' + rgbTriplet(a) + ')"></i><i style="background:rgb(' + rgbTriplet(b) + ')"></i><i style="background:' + rgbHex(b) + '"></i><span>' + rgbHex(a).toUpperCase() + '</span>'
    if (box) {
      box.innerHTML = '<span class="vs-cn-chip"><i style="background:rgb(' + rgbTriplet(a) + ')"></i>Chameleon accent</span>' +
        '<span class="vs-cn-chip"><i style="background:#ff3b5c"></i>Live' + (ch.frameUrl ? ' frame blur' : '') + '</span>' +
        '<span class="vs-cn-chip">' + esc(themeLabel(profileRawTheme())) + '</span>'
    }
  }
  function setNowFocus(i, scroll) {
    if (!ch.nowTiles.length) { ch.nowFocus = 0; return }
    var n = ch.nowTiles.length
    i = ((i % n) + n) % n
    ch.nowFocus = i
    for (var k = 0; k < ch.nowTiles.length; k++) ch.nowTiles[k].el.classList.toggle('focus', k === i)
    if (scroll !== false) { try { ch.nowTiles[i].el.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch (e) { } }
  }
  function playNowTile(i) {
    var t = ch.nowTiles[i]; if (!t) return
    var pool = allPlayableFromCatalog()
    closeNowPlaying(true)
    try {
      if (window.__v && window.__v.App && window.__v.App.go) window.__v.App.go('player', { id: t.id, chs: pool, from: { name: 'home' } })
    } catch (e) { /* ignore */ }
  }
  function buildNowTile(rec, idx) {
    var pal = (rec.logo && palCache[rec.logo] && palCache[rec.logo].a) ? palCache[rec.logo] : fallbackPalette(rec.name)
    var tile = mk('div', 'vs-cn-tile'); tile.setAttribute('data-f', ''); tile.setAttribute('role', 'button'); tile.setAttribute('data-id', rec.id); tile.setAttribute('data-logo', rec.logo || '')
    tile.setAttribute('aria-label', rec.name + ' poster')
    tile.style.setProperty('--ta', rgbTriplet(pal.a)); tile.style.setProperty('--tb', rgbTriplet(pal.b))
    if (rec.logo) {
      var img = mk('img', 'vs-cn-tlogo'); img.alt = ''; img.src = rec.logo
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img) }
      tile.appendChild(img)
    } else {
      tile.appendChild(mk('span', 'vs-cn-tinit', initialsOf(rec.name)))
    }
    tile.appendChild(mk('div', 'vs-cn-tshade'))
    var live = mk('span', 'vs-cn-tlive'); live.innerHTML = '<i></i>LIVE'; tile.appendChild(live)
    tile.appendChild(mk('div', 'vs-cn-tname', rec.name))
    var e = epgFor(rec.ch, rec.name)
    tile.appendChild(mk('div', 'vs-cn-tprog', (e && e.cur && e.cur.title) ? e.cur.title : (rec.src === 'favourite' ? 'Favourite' : (rec.src === 'recent' ? 'Recently watched' : 'Live TV'))))
    if (ch.channel && ch.channel.key && rec.logo && rec.logo === ch.channel.logo) tile.classList.add('is-current')
    tile.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); playNowTile(idx) })
    tile.addEventListener('mouseover', function () { setNowFocus(idx, false) })
    if (rec.logo && !(palCache[rec.logo] && palCache[rec.logo].a)) {
      paletteFromImageUrl(rec.logo).then(function (p) {
        if (p && p.a && p.b) { tile.style.setProperty('--ta', rgbTriplet(p.a)); tile.style.setProperty('--tb', rgbTriplet(p.b)) }
      })
    }
    return tile
  }
  function openNowPlaying(opts) {
    if (ch.nowOpen) return true
    if (!CFG.posterWall) { chToast('Now Playing wall is turned off in Chameleon settings'); return false }
    closeChDialog()
    var info = nowInfo()
    var root = mk('div', 'vs-cn'); root.id = 'vsChNowPlaying'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Now Playing and Poster wall')
    root.appendChild(mk('div', 'vs-cn-base'))
    var bg = mk('div', 'vs-cn-bg'); root.appendChild(bg)
    root.appendChild(mk('div', 'vs-cn-shade'))
    root.appendChild(mk('div', 'vs-cn-orb vs-cn-orb-a')); root.appendChild(mk('div', 'vs-cn-orb vs-cn-orb-b'))

    var top = mk('div', 'vs-cn-top')
    var back = mk('div', 'vs-cn-back'); back.setAttribute('data-f', ''); back.setAttribute('role', 'button'); back.innerHTML = svg(ICONS.back, 24) + '<span>Player</span>'
    back.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); closeNowPlaying() })
    var kicker = mk('div', 'vs-cn-kicker'); kicker.innerHTML = '<i></i>NOW PLAYING'
    var sp = mk('div', 'vs-cn-sp')
    var sw = mk('div', 'vs-cn-swatch')
    var clock = mk('div', 'vs-cn-clock', '')
    top.appendChild(back); top.appendChild(kicker); top.appendChild(sp); top.appendChild(sw); top.appendChild(clock)
    root.appendChild(top)

    var main = mk('div', 'vs-cn-main')
    var left = mk('div', 'vs-cn-left')
    var hero = mk('div', 'vs-cn-hero')
    var poster = mk('div', 'vs-cn-poster')
    poster.innerHTML = '<span class="vs-cn-live"><i></i>LIVE</span><span class="vs-cn-num"></span>'
    if (info.logo) {
      var img = mk('img', 'vs-cn-logo vs-cn-logo-img'); img.alt = ''; img.src = info.logo
      img.onerror = function () { if (img.parentNode) { img.parentNode.removeChild(img); poster.appendChild(mk('span', 'vs-cn-initials', initialsOf(info.name))) } }
      poster.appendChild(img)
    } else poster.appendChild(mk('span', 'vs-cn-initials', initialsOf(info.name)))
    var meta = mk('div', 'vs-cn-meta')
    meta.appendChild(mk('div', 'vs-cn-ch', info.name))
    meta.appendChild(mk('div', 'vs-cn-prog', info.prog || 'Live now'))
    meta.appendChild(mk('div', 'vs-cn-sub'))
    var bar = mk('div', 'vs-cn-bar'); bar.appendChild(mk('i')); meta.appendChild(bar)
    var times = mk('div', 'vs-cn-times'); times.appendChild(mk('span', 'vs-cn-t0', '')); times.appendChild(mk('span', 'vs-cn-t1', '')); meta.appendChild(times)
    meta.appendChild(mk('div', 'vs-cn-next'))
    hero.appendChild(poster); hero.appendChild(meta)
    left.appendChild(hero)
    var chips = mk('div', 'vs-cn-chips'); left.appendChild(chips)
    main.appendChild(left)

    var right = mk('div', 'vs-cn-right')
    var wh = mk('div', 'vs-cn-wallhead'); wh.innerHTML = '<b>Poster wall</b><span>Favourites &amp; recents \u00b7 OK plays the channel</span>'
    right.appendChild(wh)
    var grid = mk('div', 'vs-cn-grid')
    var list = nowList()
    ch.nowTiles = []
    if (!list.length) {
      grid.appendChild(mk('div', 'vs-cn-empty', 'Favourite or watch a few channels and their posters will appear here.'))
    } else {
      list.forEach(function (rec, idx) {
        var el = buildNowTile(rec, idx)
        grid.appendChild(el)
        ch.nowTiles.push({ id: rec.id, name: rec.name, el: el, ch: rec.ch })
      })
    }
    right.appendChild(grid)
    main.appendChild(right)
    root.appendChild(main)

    var foot = mk('div', 'vs-cn-foot')
    var fh = document.createElement('span'); fh.innerHTML = '<b>\u2190 \u2191 \u2193 \u2192</b> move \u00b7 <b>OK</b> plays the poster'
    var fr = document.createElement('span'); fr.textContent = 'Saved automatically \u00b7 Back returns to the player'
    foot.appendChild(fh); foot.appendChild(fr)
    root.appendChild(foot)

    ;(document.body || document.documentElement).appendChild(root)
    ch.nowRoot = root; ch.nowOpen = true
    if (ch.frameUrl) { root.style.setProperty('--vs-ch-frame', 'url("' + ch.frameUrl + '")'); bg.classList.add('on'); bg.classList.remove('logo') } else if (info.logo) { root.style.setProperty('--vs-cn-logo', 'url("' + info.logo + '")'); bg.classList.add('on', 'logo') }
    paintNowHero(info); paintNowChips()
    try { root.querySelector('.vs-cn-clock').textContent = fmtClock(Date.now()).replace(' ', ' ') } catch (e) { }
    setNowFocus(0, false)
    return true
  }
  function closeNowPlaying(silent) {
    if (!ch.nowOpen) return
    ch.nowOpen = false
    var root = ch.nowRoot; ch.nowRoot = null; ch.nowTiles = []
    if (root && root.parentNode) root.parentNode.removeChild(root)
    ch.nowClosedAt = Date.now()
    if (!silent) { try { var b = document.querySelector('.screen.player .vs-ap .vs-ch-cinebtn') || document.querySelector('.screen.player .hud .vs-ch-cinebtn'); if (b && window.__v && window.__v.focus) window.__v.focus(b) } catch (e) { } }
  }
  function nowPlayingTick() {
    if (!ch.nowOpen || !ch.nowRoot) return
    var d = new Date(); var hh = d.getHours(); var ap = hh >= 12 ? 'pm' : 'am'; hh = hh % 12 || 12
    var c = ch.nowRoot.querySelector('.vs-cn-clock'); if (c) c.textContent = hh + ':' + pad2(d.getMinutes()) + ' ' + ap
    if (Date.now() - ch.lastNowPaint > 1200) {
      ch.lastNowPaint = Date.now()
      paintNowHero(nowInfo())
      paintNowChips()
    }
    var inP = !!document.querySelector('.screen.player')
    if (inP !== ch._nowInPlayer) {
      ch._nowInPlayer = inP
      if (inP) {
        var info = nowInfo(); ch.nowRoot.querySelector('.vs-cn-ch').textContent = info.name
      }
    }
  }
  function nowPlayingKey(key, code) {
    if (key === 'Escape' || code === 27 || code === 461 || code === 10009 || key === 'GoBack' || key === 'BrowserBack' || code === 8 || key === 'Backspace') { closeNowPlaying(); return }
    if (code === 37 || key === 'ArrowLeft') { setNowFocus(ch.nowFocus - 1); return }
    if (code === 39 || key === 'ArrowRight') { setNowFocus(ch.nowFocus + 1); return }
    if (code === 38 || key === 'ArrowUp') { setNowFocus(ch.nowFocus - 4); return }
    if (code === 40 || key === 'ArrowDown') { setNowFocus(ch.nowFocus + 4); return }
    if (code === 13 || key === 'Enter' || code === 32 || key === ' ') { playNowTile(ch.nowFocus); return }
  }

  /* ---------------------------- Ambient TV Mode ---------------------------- */
  var WEATHER_CODES = {
    0: ['sun', 'Clear sky'], 1: ['sun', 'Mainly clear'], 2: ['cloud', 'Partly cloudy'], 3: ['cloud', 'Overcast'],
    45: ['fog', 'Fog'], 48: ['fog', 'Rime fog'], 51: ['rain', 'Light drizzle'], 53: ['rain', 'Drizzle'], 55: ['rain', 'Dense drizzle'], 56: ['rain', 'Freezing drizzle'], 57: ['rain', 'Freezing drizzle'],
    61: ['rain', 'Light rain'], 63: ['rain', 'Rain'], 65: ['rain', 'Heavy rain'], 66: ['rain', 'Freezing rain'], 67: ['rain', 'Freezing rain'],
    71: ['snow', 'Light snow'], 73: ['snow', 'Snow'], 75: ['snow', 'Heavy snow'], 77: ['snow', 'Snow grains'], 80: ['rain', 'Light showers'], 81: ['rain', 'Showers'], 82: ['rain', 'Heavy showers'], 85: ['snow', 'Snow showers'], 86: ['snow', 'Snow showers'],
    95: ['storm', 'Thunderstorm'], 96: ['storm', 'Thunderstorm + hail'], 99: ['storm', 'Thunderstorm + hail']
  }
  function weatherInfo(code) {
    var w = WEATHER_CODES[Number(code)]
    return w ? { icon: w[0], text: w[1] } : { icon: 'cloud', text: 'Cloudy' }
  }
  function ambientPool() {
    var seen = {}, out = []
    function add(list, src) {
      ;(list || []).forEach(function (c) {
        if (!c || !c.id || seen[c.id] || out.length >= 6) return
        var blocked = false
        try { if (window.__luciferFamily && typeof window.__luciferFamily.isBlockedParts === 'function') blocked = !!window.__luciferFamily.isBlockedParts({ name: c.name || '', category: c.cat || '', language: c.lang || '', sources: [] }) } catch (e) { }
        if (blocked) return
        seen[c.id] = 1
        out.push({ id: String(c.id), name: String(c.name || c.id), logo: c.logo || '', ch: c, src: src })
      })
    }
    add(catalogList('favourites'), 'favourite')
    add(catalogList('recents'), 'recent')
    add(catalogList('playableChannels'), 'live')
    add(catalogList('freeChannels'), 'free')
    add(catalogList('playableChannels'), 'live')
    return out
  }
  function canIdleAmbient() {
    try {
      if (document.visibilityState && document.visibilityState !== 'visible') return false
      var app = window.__v && window.__v.App; var name = (app && app.name) || ''
      if (['home', 'jiotv', 'freetv', 'hd', 'guide', 'favs'].indexOf(name) < 0) return false
      if (document.querySelector('.screen.player')) return false
      if (document.querySelector('.dlg-bg')) return false
      try { if (window.__luciferMultiview && window.__luciferMultiview.isOpen && window.__luciferMultiview.isOpen()) return false } catch (e) { }
      try { if (window.__luciferCopilot && window.__luciferCopilot.isOpen && window.__luciferCopilot.isOpen()) return false } catch (e) { }
      try { if (window.__luciferQuickGuide && window.__luciferQuickGuide.isOpen && window.__luciferQuickGuide.isOpen()) return false } catch (e) { }
      if (ch.nowOpen) return false
      var ae = document.activeElement
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName || '')) return false
      return true
    } catch (e) { return false }
  }
  function buildAmbient() {
    var root = mk('div', 'vs-am'); root.id = 'vsChAmbient'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Ambient Mode screensaver')
    root.appendChild(mk('div', 'vs-am-bg'))
    root.appendChild(mk('div', 'vs-am-orb a')); root.appendChild(mk('div', 'vs-am-orb b'))
    root.appendChild(mk('div', 'vs-am-vig'))
    var top = mk('div', 'vs-am-top')
    var brand = mk('div', 'vs-am-brand'); brand.innerHTML = '<mark>L</mark>LUCIFER ASTRAX <span>\u00b7 AMBIENT</span>'
    var topDate = mk('div', 'vs-am-topdate', '')
    top.appendChild(brand); top.appendChild(topDate); root.appendChild(top)

    var main = mk('div', 'vs-am-main')
    var left = mk('div', 'vs-am-left')
    var clock = mk('div', 'vs-am-clock'); clock.setAttribute('data-time', '')
    var groups = []
    for (var gi = 0; gi < 2; gi++) {
      var grp = mk('div', 'vs-flip-grp')
      for (var di = 0; di < 2; di++) {
        var f = mk('div', 'vs-flip'); f.setAttribute('data-d', '0')
        f.innerHTML = '<div class="t"><span>0</span></div><div class="b"><span>0</span></div><span class="hinge"></span><span class="flap"></span>'
        grp.appendChild(f)
      }
      groups.push(grp)
      clock.appendChild(grp)
      if (gi === 0) { var colon = mk('div', 'vs-am-colon'); colon.innerHTML = '<i></i><i></i>'; clock.appendChild(colon) }
    }
    var ampm = mk('div', 'vs-am-ampm', 'AM'); clock.appendChild(ampm)
    left.appendChild(clock)
    var under = mk('div', 'vs-am-under')
    under.appendChild(mk('span', 'vs-am-secs', ':00'))
    under.appendChild(mk('i'))
    under.appendChild(mk('span', 'vs-am-date', ''))
    left.appendChild(under)
    var weather = mk('div', 'vs-am-weather'); weather.id = 'vsChWeather'
    weather.innerHTML = '<span class="vs-am-wicon">' + svg(ICONS.cloud, 24) + '</span><div class="vs-am-wbody"><div class="vs-am-wmain"><span class="vs-am-wtemp">--\u00b0C</span><span class="vs-am-wcond">Loading weather\u2026</span></div><div class="vs-am-wmeta"></div></div>'
    left.appendChild(weather)
    var hint = mk('div', 'vs-am-hint'); hint.innerHTML = '<i></i>Ambient Mode \u00b7 press any button or move the pointer to return'
    left.appendChild(hint)
    main.appendChild(left)

    var right = mk('div', 'vs-am-right')
    var head = mk('div', 'vs-am-head'); head.innerHTML = '<div class="eyebrow">LIVE MOSAIC</div><h2>Your favourites, live</h2>'
    right.appendChild(head)
    var grid = mk('div', 'vs-am-grid')
    right.appendChild(grid)
    main.appendChild(right)
    root.appendChild(main)

    var foot = mk('div', 'vs-am-foot')
    var fl = document.createElement('span'); fl.innerHTML = '<b>Lucifer AstraX Ambient</b> \u00b7 flip clock \u00b7 weather \u00b7 live favourites'
    var sw = mk('div', 'vs-am-swatch'); sw.innerHTML = '<i style="background:rgb(' + (ch.cur ? rgbTriplet(ch.cur.a) : '124,196,255') + ')"></i><i style="background:rgb(' + (ch.cur ? rgbTriplet(ch.cur.b) : '150,140,255') + ')"></i>'
    foot.appendChild(fl); foot.appendChild(sw)
    root.appendChild(foot)

    ch.ambientTiles = []
    var pool = ambientPool()
    pool.forEach(function (rec, idx) {
      var pal = (rec.logo && palCache[rec.logo] && palCache[rec.logo].a) ? palCache[rec.logo] : fallbackPalette(rec.name)
      var tile = mk('div', 'vs-am-tile'); tile.style.animationDelay = (idx * 70) + 'ms'
      tile.style.setProperty('--ta', rgbTriplet(pal.a)); tile.style.setProperty('--tb', rgbTriplet(pal.b))
      var video = document.createElement('video'); video.muted = true; video.defaultMuted = true; video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.playsInline = true; video.preload = 'auto'
      tile.appendChild(video)
      var poster = mk('div', 'vs-am-poster')
      if (rec.logo) {
        var img = mk('img', 'vs-am-tlogo'); img.alt = ''; img.src = rec.logo
        img.onerror = function () { if (img.parentNode) { img.parentNode.removeChild(img); poster.appendChild(mk('span', 'vs-am-tinit', initialsOf(rec.name))) } }
        poster.appendChild(img)
      } else poster.appendChild(mk('span', 'vs-am-tinit', initialsOf(rec.name)))
      tile.appendChild(poster)
      tile.appendChild(mk('div', 'vs-am-tshade'))
      var live = mk('span', 'vs-am-tlive'); live.innerHTML = '<i></i>LIVE'; tile.appendChild(live)
      var info = mk('div', 'vs-am-tinfo'); info.appendChild(mk('div', 'vs-am-tname', rec.name))
      var e = epgFor(rec.ch, rec.name)
      info.appendChild(mk('div', 'vs-am-tprog', (e && e.cur && e.cur.title) ? e.cur.title : (rec.src === 'favourite' ? 'Favourite channel' : (rec.src === 'recent' ? 'Recently watched' : 'Live TV'))))
      tile.appendChild(info)
      grid.appendChild(tile)
      ch.ambientTiles.push({ id: rec.id, name: rec.name, logo: rec.logo, ch: rec.ch, tile: tile, video: video, player: null, pal: pal, timer: 0, dead: false })
    })
    if (!pool.length) {
      var empty = mk('div', 'vs-cn-empty', 'Add a few favourite channels and their live mosaic will appear here.')
      grid.appendChild(empty)
    }
    return root
  }
  function setFlipDigit(card, d) {
    if (!card) return
    d = String(d)
    if (card.getAttribute('data-d') === d) return
    card.setAttribute('data-d', d)
    var t = card.querySelector('.t span'), b = card.querySelector('.b span')
    if (t) t.textContent = d
    if (b) b.textContent = d
    card.classList.remove('go'); void card.offsetWidth; card.classList.add('go')
    clearTimeout(card.__goT); card.__goT = setTimeout(function () { card.classList.remove('go') }, 560)
  }
  function updateAmbientClock() {
    var root = ch.ambientRoot; if (!root) return
    var d = new Date()
    var hh = d.getHours(), ap = hh >= 12 ? 'PM' : 'AM', h12 = hh % 12 || 12, mm = d.getMinutes()
    var s = pad2(h12) + ':' + pad2(mm)
    ch.ambientTime = s
    var groups = root.querySelectorAll('.vs-flip-grp')
    if (groups.length >= 2) {
      var hd = pad2(h12).split(''), md = pad2(mm).split('')
      var hc = groups[0].querySelectorAll('.vs-flip'), mc = groups[1].querySelectorAll('.vs-flip')
      if (hc.length === 2) { setFlipDigit(hc[0], hd[0]); setFlipDigit(hc[1], hd[1]) }
      if (mc.length === 2) { setFlipDigit(mc[0], md[0]); setFlipDigit(mc[1], md[1]) }
    }
    var ck = root.querySelector('.vs-am-clock'); if (ck) { ck.setAttribute('data-time', s); ck.setAttribute('aria-label', 'Flip clock ' + s + ' ' + ap) }
    var apEl = root.querySelector('.vs-am-ampm'); if (apEl) apEl.textContent = ap
    var secs = root.querySelector('.vs-am-secs'); if (secs) secs.textContent = ':' + pad2(d.getSeconds())
    var dateEl = root.querySelector('.vs-am-date'); if (dateEl) dateEl.textContent = nowDateLine()
    var topDate = root.querySelector('.vs-am-topdate'); if (topDate) topDate.textContent = nowDateLine()
  }
  function renderWeather() {
    var root = ch.ambientRoot; if (!root) return
    var box = root.querySelector('#vsChWeather'); if (!box) return
    var city = CITIES.filter(function (c) { return c.id === ch.weatherCity })[0] || CITIES.filter(function (c) { return c.id === CFG.city })[0] || CITIES[0]
    var w = ch.weather
    if (w && typeof w.temp === 'number') {
      var wi = weatherInfo(w.code)
      var tempStr = (Math.round(w.temp * 10) / 10).toString().replace(/\.0$/, '') + '\u00b0C'
      var metaBits = []
      if (w.feels != null) metaBits.push('Feels ' + w.feels + '\u00b0')
      if (w.hum != null) metaBits.push('Humidity ' + w.hum + '%')
      if (w.wind != null) metaBits.push('Wind ' + w.wind + ' km/h')
      box.innerHTML = '<span class="vs-am-wicon">' + svg(ICONS[wi.icon] || ICONS.cloud, 24) + '</span><div class="vs-am-wbody"><div class="vs-am-wmain"><span class="vs-am-wtemp">' + esc(tempStr) + '</span><span class="vs-am-wcond">' + esc(wi.text) + '</span></div><div class="vs-am-wmeta">' + esc(metaBits.join(' \u00b7 ')) + ' \u00b7 ' + esc(city.label) + '</div></div>'
    } else if (ch.weatherLoading) {
      box.innerHTML = '<span class="vs-am-wicon">' + svg(ICONS.sun, 24) + '</span><div class="vs-am-wbody"><div class="vs-am-wmain"><span class="vs-am-wtemp">--\u00b0C</span><span class="vs-am-wcond">Loading weather\u2026</span></div><div class="vs-am-wmeta">' + esc(city.label) + ' \u00b7 free Open-Meteo</div></div>'
    } else {
      box.innerHTML = '<span class="vs-am-wicon">' + svg(ICONS.cloud, 24) + '</span><div class="vs-am-wbody"><div class="vs-am-wmain"><span class="vs-am-wtemp">--\u00b0C</span><span class="vs-am-wcond">Weather offline</span></div><div class="vs-am-wmeta">' + esc(city.label) + ' \u00b7 will retry when online</div></div>'
    }
  }
  function startAmbientWeather() {
    var city = CITIES.filter(function (c) { return c.id === CFG.city })[0] || CITIES[0]
    ch.weatherCity = city.id
    var cached = null
    try { cached = JSON.parse(localStorage.getItem(WEATHER_KEY) || 'null') } catch (e) { cached = null }
    if (cached && cached.city === city.id && cached.data) { ch.weather = cached.data }
    if (cached && cached.city === city.id && cached.at && Date.now() - cached.at < 20 * 60 * 1000 && cached.data) { ch.weatherAt = cached.at; ch.weatherLoading = false; renderWeather(); return }
    if (ch.weatherLoading && ch.weatherCity === city.id) { renderWeather(); return }
    if (cached && cached.city === city.id && cached.data) { renderWeather() }
    ch.weatherLoading = true
    ch.weatherLoadingFor = city.id
    if (!(cached && cached.city === city.id && cached.data)) { ch.weather = null; renderWeather() }
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + city.lat + '&longitude=' + city.lon + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto'
    var settled = false, timer = 0, ctrl = null
    function finish(data) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { if (ctrl) ctrl.abort() } catch (e) { /* ignore */ }
      ch.weatherLoading = false
      if (ch.weatherCity !== city.id) return
      if (data) {
        ch.weather = data; ch.weatherAt = Date.now()
        try { localStorage.setItem(WEATHER_KEY, JSON.stringify({ city: city.id, at: ch.weatherAt, data: data })) } catch (e) { /* ignore */ }
      }
      renderWeather()
    }
    // Hard timeout: never leave the card on "Loading weather..." if the TV's fetch hangs or a TLS handshake stalls.
    timer = setTimeout(function () { finish(null) }, 8500)
    try {
      try { if (typeof AbortController !== 'undefined') ctrl = new AbortController() } catch (e) { ctrl = null }
      fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (r) { return r.json() }).then(function (j) {
        var cur = j && j.current
        if (!cur || typeof cur.temperature_2m !== 'number') return finish(null)
        finish({
          temp: cur.temperature_2m,
          feels: cur.apparent_temperature != null ? Math.round(cur.apparent_temperature) : null,
          code: cur.weather_code != null ? cur.weather_code : 0,
          hum: cur.relative_humidity_2m != null ? Math.round(cur.relative_humidity_2m) : null,
          wind: cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : null
        })
      }).catch(function () { finish(null) })
    } catch (e) { finish(null) }
  }
  function startAmbientTile(t, i) {
    var delay = i < 4 ? (i * 180) : (800 + (i - 4) * 900)
    t.timer = setTimeout(function () {
      if (!ch.ambientOpen || t.dead) return
      try {
        if (typeof window.__luciferMvCreate !== 'function' || typeof window.__luciferMvResolve !== 'function') return
        var pl = window.__luciferMvCreate(t.video)
        if (!pl) return
        t.player = pl
        try { pl.onError = function () { if (!t.dead) t.tile.classList.remove('is-live') } } catch (e) { }
        try { pl.onFirstFrame = function () { if (!t.dead) t.tile.classList.add('is-live') } } catch (e) { }
        window.__luciferMvResolve(t.ch).then(function (info) {
          if (t.dead || !ch.ambientOpen || !info || !info.play || !info.play.url) return
          return pl.load(t.ch, info).then(function () {
            if (t.dead || !ch.ambientOpen) return
            try { t.video.playsInline = true; t.video.muted = true; t.video.setAttribute('muted', '') } catch (e) { }
            var pr = null; try { pr = t.video.play() } catch (e) { }
            if (pr && pr.then) pr.then(function () { if (!t.dead && t.video.readyState >= 2) t.tile.classList.add('is-live') }).catch(function () { })
            if (t.video.readyState >= 2) t.tile.classList.add('is-live')
          })
        }).catch(function () { /* keep poster fallback */ })
      } catch (e) { /* keep poster fallback */ }
    }, delay)
  }
  function applyAmbientPalette() {
    var root = ch.ambientRoot; if (!root) return
    var pal = ch.cur || defaultPalette()
    root.style.setProperty('--am-a', rgbTriplet(pal.a)); root.style.setProperty('--am-b', rgbTriplet(pal.b))
    var sw = root.querySelector('.vs-am-swatch')
    if (sw) sw.innerHTML = '<i style="background:rgb(' + rgbTriplet(pal.a) + ')"></i><i style="background:rgb(' + rgbTriplet(pal.b) + ')"></i>'
  }
  function ambientRotatePalette() {
    if (!ch.ambientOpen || !ch.ambientRoot) return
    var seq = []
    if (ch.cur) seq.push({ a: ch.cur.a, b: ch.cur.b })
    for (var i = 0; i < ch.ambientTiles.length; i++) { var t = ch.ambientTiles[i]; if (t && t.pal && t.pal.a) seq.push(t.pal) }
    if (!seq.length) return
    ch.ambientPalIdx = ((ch.ambientPalIdx || 0) + 1) % seq.length
    var p = seq[ch.ambientPalIdx]
    var root = ch.ambientRoot
    root.style.setProperty('--am-a', rgbTriplet(p.a)); root.style.setProperty('--am-b', rgbTriplet(p.b))
    var sw = root.querySelector('.vs-am-swatch')
    if (sw) sw.innerHTML = '<i style="background:rgb(' + rgbTriplet(p.a) + ')"></i><i style="background:rgb(' + rgbTriplet(p.b) + ')"></i>'
  }
  function startAmbient(reason) {
    if (ch.ambientOpen) return true
    if (!ch.booted) return false
    reason = reason || 'idle'
    if (reason !== 'manual') {
      if (!CFG.ambient) return false
      if (!canIdleAmbient()) return false
    } else if (ch.ambientBlockedByOverlay && ch.ambientBlockedByOverlay()) return false
    if (ch.nowOpen) closeNowPlaying(true)
    closeChDialog(true)
    try {
      if (window.__luciferQuickGuide && typeof window.__luciferQuickGuide.isOpen === 'function' && window.__luciferQuickGuide.isOpen() && typeof window.__luciferQuickGuide.close === 'function') window.__luciferQuickGuide.close({ navigating: true })
    } catch (e) { /* ignore */ }
    var root = buildAmbient()
    ;(document.body || document.documentElement).appendChild(root)
    ch.ambientRoot = root; ch.ambientOpen = true; ch.ambientReason = reason; ch.ambientPalIdx = 0
    ch.ambientClosedAt = 0
    ch.lastActivity = Date.now()
    document.documentElement.classList.add('vs-ambient-on')
    applyAmbientPalette()
    updateAmbientClock()
    ch.ambientClockTimer = setInterval(updateAmbientClock, 1000)
    startAmbientWeather()
    ch.ambientTiles.forEach(function (t, i) { startAmbientTile(t, i) })
    ch.ambientPalTimer = setInterval(ambientRotatePalette, 9000)
    return true
  }
  function stopAmbient(fromUser) {
    if (!ch.ambientOpen) return
    ch.ambientOpen = false
    clearInterval(ch.ambientClockTimer); clearInterval(ch.ambientPalTimer); ch.ambientClockTimer = 0; ch.ambientPalTimer = 0
    ch.ambientTiles.forEach(function (t) {
      t.dead = true; clearTimeout(t.timer)
      try { if (t.player && typeof t.player.stop === 'function') t.player.stop() } catch (e) { /* ignore */ }
      try { t.video.pause(); t.video.removeAttribute('src'); t.video.load() } catch (e) { /* ignore */ }
      t.player = null
    })
    ch.ambientTiles = []
    var root = ch.ambientRoot; ch.ambientRoot = null
    if (root && root.parentNode) root.parentNode.removeChild(root)
    document.documentElement.classList.remove('vs-ambient-on')
    ch.ambientClosedAt = Date.now(); ch.lastActivity = Date.now()
    if (fromUser) ch.ambientSwallowUp = true
  }

  /* ---------------------------- settings screen & dialogs ---------------------------- */
  var chScreenEl = null
  function cityLabel(id) { var c = CITIES.filter(function (x) { return x.id === id })[0]; return c ? c.label : 'New Delhi' }
  function themeOptions() {
    var out = [
      { value: 'chameleon', label: 'Chameleon Live', desc: 'Follows every channel logo / playing frame with live accent colours' },
      { value: 'auto', label: 'Auto seasonal', desc: 'Picks the season automatically: ' + SEASONS[seasonForMonth(new Date().getMonth())].label },
      { value: 'kids', label: SEASONS.kids.label, desc: SEASONS.kids.desc }
    ]
    SEASON_KEYS.forEach(function (k) { var s = SEASONS[k]; out.push({ value: 'season:' + k, label: s.label, desc: s.desc, sw: [s.a, s.b] }) })
    return out
  }
  function closeChDialog(silent) {
    if (!ch.dialog) return
    var d = ch.dialog; ch.dialog = null
    if (d.bg && d.bg.parentNode) d.bg.parentNode.removeChild(d.bg)
    var ret = ch.dialogReturn; ch.dialogReturn = null
    if (!silent && ret && document.body.contains(ret) && window.__v && typeof window.__v.focus === 'function') {
      try { window.__v.focus(ret) } catch (e) { /* ignore */ }
    }
  }
  function openChDialog(title, subtitle, options, current, onPick) {
    closeChDialog(true)
    var host = chScreenEl || document.querySelector('.screen')
    if (!host) return
    ch.dialogReturn = document.querySelector('.focus') || null
    var bg = mk('div', 'dlg-bg vs-dlg')
    var dlg = mk('div', 'dlg')
    dlg.appendChild(mk('h3', '', title))
    dlg.appendChild(mk('p', '', subtitle || ''))
    var list = mk('div', 'vs-opts')
    options.forEach(function (opt) {
      var row = mk('div', 'vs-opt'); row.setAttribute('data-f', ''); row.setAttribute('role', 'button'); row.setAttribute('data-value', String(opt.value))
      var l = mk('div', 'l')
      var a1 = mk('div', 'a1')
      if (opt.sw) {
        a1.innerHTML = '<span style="display:inline-flex;gap:6px;margin-right:10px;vertical-align:middle"><i style="width:14px;height:14px;border-radius:50%;display:inline-block;background:rgb(' + rgbTriplet(opt.sw[0]) + ')"></i><i style="width:14px;height:14px;border-radius:50%;display:inline-block;background:rgb(' + rgbTriplet(opt.sw[1]) + ')"></i></span>' + esc(opt.label)
      } else a1.textContent = opt.label
      l.appendChild(a1)
      l.appendChild(mk('div', 'a2', opt.desc || ''))
      row.appendChild(l)
      if (String(opt.value) === String(current)) { var tick = mk('span', 'tick'); tick.innerHTML = svg('M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z', 24); row.appendChild(tick) }
      row.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation()
        closeChDialog(true)
        try { onPick(opt.value) } catch (e) { /* ignore */ }
      })
      list.appendChild(row)
    })
    dlg.appendChild(list)
    dlg.appendChild(mk('div', 'vs-dlg-hint', 'Press OK to apply immediately. Back closes this panel.'))
    bg.appendChild(dlg); host.appendChild(bg)
    bg.addEventListener('click', function (ev) { if (ev.target === bg) closeChDialog() })
    ch.dialog = { bg: bg }
    var tickEl = list.querySelector('.vs-opt .tick')
    var first = (tickEl && tickEl.closest ? tickEl.closest('.vs-opt') : null) || list.querySelector('.vs-opt')
    if (first && window.__v && typeof window.__v.focus === 'function') setTimeout(function () { try { if (ch.dialog && ch.dialog.bg === bg) window.__v.focus(first) } catch (e) { } }, 0)
  }
  function chProfileRaw() { var p = activeProfile(); return p && CFG.perProfile ? (CFG.perProfile[p.id] || '') : '' }
  function chRowSummary(key) {
    var eff = ch.effTheme || effectiveTheme()
    var p = activeProfile()
    switch (key) {
      case 'enabled': return CFG.enabled ? 'On' : 'Off'
      case 'theme': return themeLabel(CFG.theme)
      case 'profile': return chProfileRaw() ? themeLabel(chProfileRaw()) : 'Use global'
      case 'kids': return eff === 'kids' ? (p && p.kind === 'kids' ? 'Active (Kids profile)' : 'Active') : 'Auto'
      case 'ambient': return CFG.ambient ? 'On' : 'Off'
      case 'idle': return CFG.ambientIdle + ' seconds'
      case 'city': return cityLabel(CFG.city)
      case 'poster': return CFG.posterWall ? 'On' : 'Off'
      case 'now': return 'Open'
      case 'ambientNow': return 'Start'
      default: return ''
    }
  }
  var CH_ROWS = [
    ['enabled', 'Chameleon Glass', 'Live accent colours from channel logos, posters and the playing video frame'],
    ['theme', 'Global theme', 'Chameleon Live follows each channel; seasonal packs and Kids recolour the whole UI'],
    ['profile', 'This profile', 'Personal theme for the active profile (stored separately per profile)'],
    ['kids', 'Kids theme', 'Kids profiles get the sunny Kids theme automatically; pick a theme above to override'],
    ['ambient', 'Ambient Mode', 'Idle screensaver: flip clock, weather and a live muted mosaic of favourite channels'],
    ['idle', 'Ambient after', 'Idle time before Ambient Mode starts on Home, Live TV, Guide and Favourites'],
    ['city', 'Weather city', 'Free keyless weather from Open-Meteo (no account, no API key)'],
    ['poster', 'Now Playing wall', 'Blurred playing-frame backdrop and the full-screen Now Playing / Poster wall'],
    ['now', 'Open Now Playing', 'Preview the Now Playing / Poster wall now'],
    ['ambientNow', 'Start Ambient Mode now', 'Preview the TV screensaver immediately'],
    ['reset', 'Reset Chameleon & Ambient', 'Restore defaults: Chameleon Live, Ambient on after 90s, New Delhi weather']
  ]
  function chRowClick(key) {
    var eff = effectiveTheme()
    if (key === 'enabled') {
      setConfig({ enabled: !CFG.enabled }, { silent: true })
      chToast('Chameleon Glass: ' + (CFG.enabled ? 'On' : 'Off'))
      chRefreshSettings()
    } else if (key === 'theme') {
      openChDialog('Global theme', 'Choose the global theme. Chameleon Live extracts colours from the channel logo and playing video; seasonal packs recolour the whole interface.', themeOptions(), CFG.theme, function (v) {
        setConfig({ theme: v }, { silent: true }); chToast('Theme: ' + themeLabel(v)); chRefreshSettings()
      })
    } else if (key === 'profile') {
      var opts = [{ value: '', label: 'Use global theme', desc: 'Follow the global theme (' + themeLabel(CFG.theme) + ')' }].concat(themeOptions())
      openChDialog('Theme for ' + ((activeProfile() && activeProfile().name) || 'this profile'), 'Each profile keeps its own theme choice on this device.', opts, chProfileRaw(), function (v) {
        setProfileTheme(v); chToast(v ? ('Profile theme: ' + themeLabel(v)) : 'Profile theme: using global'); chRefreshSettings()
      })
    } else if (key === 'kids') {
      openChDialog('Kids theme', 'Kids profiles get the sunny Kids theme automatically. You can also apply it to this profile.', themeOptions().filter(function (o) { return o.value === 'kids' || o.value === 'chameleon' }), 'kids', function (v) {
        setProfileTheme(v === 'kids' ? 'kids' : ''); chToast(v === 'kids' ? 'Kids theme applied to this profile' : 'Profile theme: using global'); chRefreshSettings()
      })
    } else if (key === 'ambient') {
      setConfig({ ambient: !CFG.ambient }, { silent: true }); chToast('Ambient Mode: ' + (CFG.ambient ? 'On' : 'Off')); chRefreshSettings()
    } else if (key === 'idle') {
      openChDialog('Ambient after', 'How long the TV or desktop stays idle before Ambient Mode starts.', IDLE_OPTIONS.map(function (n) { return { value: n, label: n + ' seconds', desc: n <= 60 ? 'Quick preview' : (n === 90 ? 'Default' : (n === 120 ? '2 minutes' : '5 minutes')) } }), CFG.ambientIdle, function (v) {
        setConfig({ ambientIdle: Number(v) }, { silent: true }); chToast('Ambient after ' + CFG.ambientIdle + ' seconds'); chRefreshSettings()
      })
    } else if (key === 'city') {
      openChDialog('Weather city', 'Ambient Mode weather comes from Open-Meteo. It is free and needs no account, key or sign-in.', CITIES.map(function (c) { return { value: c.id, label: c.label, desc: 'Lat ' + c.lat + ' \u00b7 Lon ' + c.lon } }), CFG.city, function (v) {
        ch.weather = null; ch.weatherAt = 0
        setConfig({ city: v }, { silent: true }); chToast('Weather city: ' + cityLabel(v)); chRefreshSettings()
      })
    } else if (key === 'poster') {
      setConfig({ posterWall: !CFG.posterWall }, { silent: true }); chToast('Now Playing wall: ' + (CFG.posterWall ? 'On' : 'Off')); chRefreshSettings()
    } else if (key === 'now') {
      openNowPlaying()
    } else if (key === 'ambientNow') {
      startAmbient('manual')
    } else if (key === 'reset') {
      closeChDialog(true)
      CFG = JSON.parse(JSON.stringify(DEFAULT_LAYOUT))
      saveConfig(); refreshTheme(true, true)
      chToast('Chameleon & Ambient reset'); chRefreshSettings()
    }
  }
  function chRows(host) {
    if (!host) return
    CH_ROWS.forEach(function (def) {
      var key = def[0], label = def[1], desc = def[2]
      var row = host.querySelector('[data-luc-row="' + key + '"]')
      if (!row) {
        row = mk('div', 'srow'); row.setAttribute('data-f', ''); row.setAttribute('data-luc-row', key); row.setAttribute('role', 'button')
        row.innerHTML = '<div class="l"><div class="lb p"></div><div class="ds s"></div></div><div class="v s"></div><span class="chev m">' + svg(ICONS.right, 18) + '</span>'
        row.addEventListener('click', function () { chRowClick(key) })
        row.addEventListener('vfocus', function () { try { row.scrollIntoView({ block: 'nearest' }) } catch (e) { } })
        host.appendChild(row)
      }
      var lb = row.querySelector('.lb'), ds = row.querySelector('.ds'), vv = row.querySelector('.v')
      if (lb) lb.textContent = label
      if (ds) ds.textContent = desc
      var val = chRowSummary(key)
      if (vv) { vv.textContent = val; vv.style.display = val ? '' : 'none' }
    })
    var prevHost = host.querySelector('.vs-ch-prev')
    if (!prevHost) {
      prevHost = mk('div', 'vs-ch-prev')
      prevHost.innerHTML = '<span class="dot"></span><div><div class="t1">Chameleon Glass</div><div class="t2"></div></div><span class="bar"></span>'
      var firstRow = host.querySelector('.srow'); if (firstRow) host.insertBefore(prevHost, firstRow); else host.appendChild(prevHost)
    }
    var t2 = prevHost.querySelector('.t2')
    if (t2) {
      var eff = ch.effTheme || effectiveTheme()
      var cur = ch.cur ? rgbHex(ch.cur.a).toUpperCase() + ' \u2192 ' + rgbHex(ch.cur.b).toUpperCase() : ''
      var prof = activeProfile()
      t2.textContent = (CFG.enabled ? themeLabel(profileRawTheme()) : 'Chameleon Glass is off') + ' \u00b7 ' + ((prof && prof.name) || 'Profile') + (cur ? ' \u00b7 ' + cur : '')
    }
  }
  function chRefreshRows() {
    if (!chScreenEl) return
    var host = chScreenEl.querySelector('.vs-ch-rows')
    if (host) chRows(host)
  }
  function chSummary() {
    var eff = effectiveTheme()
    var parts = []
    parts.push(CFG.enabled ? themeLabel(profileRawTheme()).replace(/\s*\(.*\)/g, '') : 'Chameleon Off')
    if (CFG.enabled && eff === 'chameleon' && ch.cur) parts.push(rgbHex(ch.cur.a).toUpperCase())
    if (CFG.ambient) parts.push('Ambient ' + CFG.ambientIdle + 's')
    return parts.join(' \u00b7 ')
  }
  function chRefreshSettings() {
    try {
      chRefreshRows()
      var row = document.querySelector('[data-luc-ch-row] .v')
      if (row) row.textContent = chSummary()
    } catch (e) { /* ignore */ }
  }
  function chNavItem(label, iconPath, onClick, active) {
    var item = mk('div', 'sitem' + (active ? ' on' : '')); item.setAttribute('data-f', '')
    item.innerHTML = (iconPath ? svg(iconPath, 26) : '') + '<span>' + esc(label) + '</span><span class="chev">' + svg(ICONS.right, 18) + '</span>'
    item.addEventListener('click', onClick)
    return item
  }
  function chScreen() {
    var root = mk('div', 'screen vs-ch-screen'); chScreenEl = root
    var side = mk('div', 'set-side'); root.appendChild(side)
    var back = mk('div', 'backp'); back.setAttribute('data-f', ''); back.innerHTML = svg(ICONS.back, 20) + 'Home'
    back.addEventListener('click', function () { if (window.__v && window.__v.App) window.__v.App.go('home') })
    root.appendChild(back)
    var nav = mk('div', 'set-nav'); nav.appendChild(mk('h1', '', 'Settings'))
    var libIcon = 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z'
    nav.appendChild(chNavItem('Library', libIcon, function () { window.__v.App.go('settings') }, false))
    nav.appendChild(chNavItem('Appearance', ICONS.palette, function () { window.__v.App.go('vsappearance') }, false))
    nav.appendChild(chNavItem('Chameleon', ICONS.palette, function () { }, true))
    nav.appendChild(chNavItem('Startup', ICONS.clock, function () { window.__v.App.go('settings', { cat: 1 }) }, false))
    nav.appendChild(chNavItem('Account', 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z', function () { window.__v.App.go('settings', { cat: 2 }) }, false))
    nav.appendChild(chNavItem('About', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z', function () { window.__v.App.go('settings', { cat: 3 }) }, false))
    root.appendChild(nav)
    var main = mk('div', 'set-main')
    main.appendChild(mk('h1', '', 'Chameleon & Ambient'))
    main.appendChild(mk('div', 'intro', 'Chameleon Glass pulls live accent colours out of the channel logo and the playing video frame, then recolours gradients, glows, focus rings and player controls across LUCIFER. Now Playing adds a blurred live-frame backdrop and a full-screen Poster wall. Ambient Mode turns idle time into a flip clock, weather and a live favourite-channel mosaic. Themes can differ per profile, and Kids profiles get the sunny Kids theme automatically.'))
    var rows = mk('div', 'vs-ch-rows'); main.appendChild(rows)
    root.appendChild(main)
    return {
      el: root,
      mount: function () {
        chRows(rows)
        setTimeout(function () {
          var first = root.querySelector('.vs-ch-rows .srow')
          if (first && window.__v && typeof window.__v.focus === 'function') window.__v.focus(first)
        }, 0)
      },
      unmount: function () { closeChDialog(true); chScreenEl = null },
      onBack: function () { if (ch.dialog) { closeChDialog(); return true } if (window.__v) window.__v.App.go('settings'); return true },
      onKey: function (k) { if (k && k.type === 'back' && ch.dialog) { closeChDialog(); return true } return false }
    }
  }
  function chEnsureSettingsRow() {
    try {
      var main = document.querySelector('.set-main'); if (!main) return
      var h1 = main.querySelector('h1'); if (!h1 || (h1.textContent || '').trim() !== 'Library') return
      var rows = main.querySelectorAll('.srow'); if (!rows.length) return
      var row = main.querySelector('[data-luc-ch-row]')
      if (!row) {
        var anchor = main.querySelector('[data-vs-appearance-row]') || rows[0]
        row = anchor.cloneNode(true)
        row.setAttribute('data-luc-ch-row', '1'); row.setAttribute('data-f', ''); row.classList.remove('focus')
        var lb = row.querySelector('.lb'), ds = row.querySelector('.ds'), vv = row.querySelector('.v')
        if (lb) lb.textContent = 'Chameleon & Ambient'
        if (ds) ds.textContent = 'Live channel accents, Now Playing wall, Ambient TV Mode and themes'
        if (vv) { vv.textContent = chSummary(); vv.style.display = '' }
        row.addEventListener('click', function () { try { window.__v.App.go('vschameleon') } catch (e) { } })
        anchor.parentNode.insertBefore(row, anchor.nextSibling)
      } else {
        var v = row.querySelector('.v'); var s = chSummary()
        if (v && v.textContent !== s) v.textContent = s
      }
      var nav = main.parentNode ? main.parentNode.querySelector('.set-nav') : null
      if (nav && !nav.querySelector('[data-luc-ch-nav]')) {
        var appear = nav.querySelector('[data-vs-appearance-nav]') || Array.from(nav.querySelectorAll('.sitem')).filter(function (x) { return /^Appearance\b/.test((x.textContent || '').trim()) })[0]
        if (appear) {
          var item = appear.cloneNode(true); item.setAttribute('data-luc-ch-nav', '1'); item.setAttribute('data-f', ''); item.classList.remove('on')
          Array.from(item.childNodes).forEach(function (n) { if (n.nodeType === 3 && n.textContent.trim() === 'Appearance') n.textContent = 'Chameleon' })
          var spans = item.querySelectorAll('span'); if (spans.length && /Appearance/.test(spans[0].textContent)) spans[0].textContent = 'Chameleon'
          item.addEventListener('click', function () { try { window.__v.App.go('vschameleon') } catch (e) { } })
          appear.parentNode.insertBefore(item, appear.nextSibling)
        }
      }
    } catch (e) { /* ignore */ }
  }
  function chInjectChrome() {
    try {
      var nav = document.querySelector('.header .nav')
      if (nav && !nav.querySelector('.vs-ch-navpill')) {
        var pill = mk('div', 'pill icon vs-ch-navpill'); pill.setAttribute('data-f', ''); pill.setAttribute('role', 'button'); pill.setAttribute('title', 'Chameleon & Ambient themes'); pill.setAttribute('aria-label', 'Chameleon and Ambient themes')
        pill.innerHTML = svg(ICONS.palette, 24)
        pill.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); try { window.__v.App.go('vschameleon') } catch (e) { } })
        var mv = nav.querySelector('.vs-mv-navpill'), cp = nav.querySelector('.vs-cp-navpill'), sp = nav.querySelector('[data-tab="search"]')
        var anchor = mv || cp || sp
        if (anchor && anchor.parentNode === nav) nav.insertBefore(pill, anchor.nextSibling); else nav.appendChild(pill)
      }
      var app = window.__v && window.__v.App ? window.__v.App : null
      var name = app ? app.name : ''
      if (['home', 'jiotv', 'freetv', 'hd', 'guide', 'favs', 'search'].indexOf(name) >= 0) {
        var scr = document.querySelector('.screen:not(.player)')
        if (scr) {
          var has = false
          for (var i = 0; i < scr.children.length; i++) if (scr.children[i].classList && scr.children[i].classList.contains('vs-ch-tint')) { has = true; break }
          if (!has) { var t = mk('div', 'vs-ch-tint'); t.setAttribute('aria-hidden', 'true'); scr.appendChild(t) }
        }
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------------------- keys, pointer, idle ---------------------------- */
  function chCapturesKeys() {
    if (ch.ambientOpen || ch.nowOpen) return true
    // While our overlay screensaver / poster wall is open, the TV remote handlers, quick zap and app focus engine must stand down.
    return false
  }
  function chBlockEvent(ev) {
    try { ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation() } catch (e) { /* ignore */ }
  }
  function chOnKeyDown(ev) {
    var key = ev.key || '', code = Number(ev.keyCode || ev.which || 0)
    if (ch.ambientOpen) { chBlockEvent(ev); stopAmbient(true); return }
    if (ch.nowOpen) {
      var t = ev.target
      chBlockEvent(ev)
      if (ev.repeat) return
      ch.nowSwallowUp = true
      nowPlayingKey(key, code)
      return
    }
    var tg = ev.target
    if (tg && tg.closest && tg.closest('input,textarea,select')) return
    if (!ev.ctrlKey && !ev.altKey && !ev.metaKey && (key === 'n' || key === 'N' || code === 78) && document.querySelector('.screen.player')) {
      if (document.querySelector('.dlg-bg') || document.querySelector('.panel:not(.hide)') || document.querySelector('.errcard:not(.hide)')) return
      chBlockEvent(ev); ch.nowSwallowUp = true
      openNowPlaying(); return
    }
  }
  function chOnKeyUp(ev) {
    if (ch.ambientOpen) { chBlockEvent(ev); return }
    if (ch.nowOpen) { chBlockEvent(ev); ch.nowSwallowUp = false; return }
    // Only the keyup of the key that just closed an overlay is consumed; the next key works normally.
    if (ch.ambientSwallowUp) { chBlockEvent(ev); ch.ambientSwallowUp = false; return }
    if (ch.nowSwallowUp) { chBlockEvent(ev); ch.nowSwallowUp = false; return }
  }
  function chOnPointer(ev) {
    var type = ev.type || ''
    if (ch.ambientOpen) { chBlockEvent(ev); stopAmbient(true); return }
    if ((type === 'mousedown' || type === 'click' || type === 'touchstart' || type === 'wheel') && Date.now() - ch.ambientClosedAt < 450) { chBlockEvent(ev); return }
    if (ch.nowOpen && type !== 'mousemove') return
    if (type === 'mousemove') { if (Date.now() - ch.lastActMark < 400) return; ch.lastActMark = Date.now() }
    ch.lastActivity = Date.now()
  }
  function chOnVisibility() { if (document.visibilityState === 'visible') ch.lastActivity = Date.now() }

  var CH_TICK = 0
  function chBoot() {
    if (ch.booted) return
    var app = window.__v && window.__v.App
    if (!app) return
    ch.booted = true
    ch.lastActivity = Date.now()
    chEnsureStyle()
    try { if (!app.__chRegistered) { app.register('vschameleon', chScreen); app.__chRegistered = true } } catch (e) { /* ignore */ }
    refreshTheme(true, true)
    try {
      var mo = new MutationObserver(function () { if (ch.booted && Date.now() - ch.lastMutTick > 220) { ch.lastMutTick = Date.now(); chTick() } })
      mo.observe(document.documentElement || document.body, { childList: true, subtree: true })
    } catch (e) { /* polling still works */ }
  }
  function chTick() {
    try {
      if (!window.__v || !window.__v.App) return
      if (!ch.booted) chBoot()
      if (!ch.booted) return
      chEnsureStyle()
      chInjectChrome()
      chEnsureSettingsRow()
      var name = window.__v.App.name || ''
      if (chScreenEl && document.body.contains(chScreenEl)) chRefreshRows()
      var playerScr = document.querySelector('.screen.player')
      var wasInPlayer = ch.inPlayer
      ch.inPlayer = !!playerScr
      if (playerScr) {
        ensurePlayerUi()
        var cp = channelFromPlayer(); if (cp) updateChannel(cp)
        scanPlayerFrame(false)
      } else {
        if (wasInPlayer) clearPlayerFrame()
        var cand = channelFromBrowse() || channelFromHero()
        if (cand) updateChannel(cand)
      }
      if (ch.nowOpen) nowPlayingTick()
      if (ch.ambientOpen) {
        // Ambient mosaic is a muted screensaver: the bundled player must never unmute a tile
        for (var ati = 0; ati < ch.ambientTiles.length; ati++) {
          var atv = ch.ambientTiles[ati].video
          try { if (atv && (!atv.muted || atv.volume !== 0)) { atv.muted = true; atv.volume = 0 } } catch (e) { /* ignore */ }
        }
        // keep ambient palette vars in sync with any live theme change
        var root = ch.ambientRoot
        if (root && ch.cur) {
          var a = root.style.getPropertyValue('--am-a')
          if (!a) applyAmbientPalette()
        }
      }
      // keep the HTML theme flags in sync (appearance/light-dark switch, profile switch)
      var effNow = effectiveTheme()
      if (effNow !== ch.effTheme) refreshTheme(false, true)
      else if (CFG.enabled && ch.cur && !ch.animRaf) {
        // appearance theme (light/dark) may have changed: re-derive accent lightness cheaply
        var light = isLightTheme()
        if (light !== ch._lastLight) { ch._lastLight = light; refreshTheme(true, true) }
      }
      maybeIdle(Date.now())
    } catch (e) { /* never break the host app */ }
  }
  function maybeIdle(now) {
    if (!ch.booted || ch.ambientOpen) return
    if (!CFG.ambient) return
    if (now - ch.lastActivity < CFG.ambientIdle * 1000 - 30) return
    if (!canIdleAmbient()) return
    startAmbient('idle')
  }
  ch.ambientBlockedByOverlay = function () {
    if (document.querySelector('.dlg-bg')) return true
    try { if (window.__luciferMultiview && window.__luciferMultiview.isOpen && window.__luciferMultiview.isOpen()) return true } catch (e) { }
    try { if (window.__luciferCopilot && window.__luciferCopilot.isOpen && window.__luciferCopilot.isOpen()) return true } catch (e) { }
    return false
  }

  window.addEventListener('keydown', chOnKeyDown, true)
  window.addEventListener('keyup', chOnKeyUp, true)
  window.addEventListener('mousedown', chOnPointer, true)
  window.addEventListener('click', chOnPointer, true)
  window.addEventListener('mousemove', chOnPointer, { capture: true, passive: true })
  window.addEventListener('wheel', chOnPointer, { capture: true, passive: false })
  window.addEventListener('touchstart', chOnPointer, { capture: true, passive: false })
  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev && ev.reason
      if (r && (r.name === 'AbortError' || /play\(\) request was interrupted|The play\(\) request was interrupted/i.test(String(r.message || r)))) { ev.preventDefault() }
    } catch (e) { /* ignore */ }
  })
  document.addEventListener('visibilitychange', chOnVisibility)
  document.addEventListener('lucifer:appearance', function () { try { ch._lastLight = isLightTheme(); refreshTheme(true, true) } catch (e) { /* ignore */ } })
  window.addEventListener('lucifer:profile', function () { try { refreshTheme(true, true) } catch (e) { /* ignore */ } })

  /* ---------------------------- public API ---------------------------- */
  window.__luciferChameleon = {
    openSettings: function () { try { window.__v.App.go('vschameleon') } catch (e) { } },
    openNowPlaying: openNowPlaying,
    closeNowPlaying: closeNowPlaying,
    isNowPlayingOpen: function () { return !!ch.nowOpen },
    openAmbient: function () { return startAmbient('manual') },
    closeAmbient: function () { stopAmbient(false) },
    startAmbient: startAmbient,
    stopAmbient: stopAmbient,
    isAmbientOpen: function () { return !!ch.ambientOpen },
    capturesKeys: chCapturesKeys,
    getConfig: function () { return JSON.parse(JSON.stringify(CFG)) },
    setConfig: setConfig,
    setTheme: setTheme,
    setProfileTheme: setProfileTheme,
    refresh: function () { refreshTheme(true, true); chRefreshSettings() },
    state: function () {
      var eff = ch.effTheme || effectiveTheme()
      var prof = activeProfile()
      return {
        enabled: !!CFG.enabled,
        theme: CFG.theme,
        perProfile: JSON.parse(JSON.stringify(CFG.perProfile || {})),
        profileTheme: chProfileRaw(),
        effective: eff,
        effectiveLabel: themeLabel(eff),
        season: eff.indexOf('season:') === 0 ? eff.slice(7) : '',
        autoSeason: seasonForMonth(new Date().getMonth()),
        profile: prof ? { id: prof.id, name: prof.name, kind: prof.kind } : null,
        channel: ch.channel ? { name: ch.channel.name, logo: ch.channel.logo } : null,
        palette: ch.cur ? { a: ch.cur.a.slice(), b: ch.cur.b.slice(), source: ch.cur.source } : null,
        accentHex: ch.cur ? rgbHex(isLightTheme() ? hslToRgb(rgbToHsl(ch.cur.a)[0], 0.88, 0.42) : hslToRgb(rgbToHsl(ch.cur.a)[0], 0.88, 0.63)) : '',
        light: isLightTheme(),
        frameReady: !!ch.frameUrl,
        frameBytes: ch.frameUrl ? ch.frameUrl.length : 0,
        nowPlayingOpen: !!ch.nowOpen,
        nowTiles: ch.nowTiles ? ch.nowTiles.length : 0,
        nowInfo: ch.nowOpen ? (function () { try { return nowInfo() } catch (e) { return null } })() : null,
        ambientOpen: !!ch.ambientOpen,
        ambientReason: ch.ambientReason || '',
        ambientTime: ch.ambientTime || '',
        ambientTiles: ch.ambientTiles ? ch.ambientTiles.length : 0,
        ambientLive: ch.ambientTiles ? ch.ambientTiles.filter(function (t) { return t.tile && t.tile.classList.contains('is-live') }).length : 0,
        ambientChannels: ch.ambientTiles ? ch.ambientTiles.map(function (t) { return t.name }) : [],
        ambientIdle: CFG.ambientIdle,
        ambientEnabled: !!CFG.ambient,
        city: CFG.city,
        weather: ch.weather ? { temp: ch.weather.temp, code: ch.weather.code, text: weatherInfo(ch.weather.code).text, city: cityLabel(ch.weatherCity || CFG.city) } : null,
        weatherLoading: !!ch.weatherLoading,
        dialogOpen: !!ch.dialog,
        idleFor: Math.round((Date.now() - ch.lastActivity) / 1000)
      }
    },
    _test: {
      paletteFromPixels: paletteFromPixels,
      framePaletteFromPixels: framePaletteFromPixels,
      paletteFromImageUrl: paletteFromImageUrl,
      fallbackPalette: fallbackPalette,
      packPalette: packPalette,
      seasonForMonth: seasonForMonth,
      effectiveTheme: effectiveTheme,
      themeLabel: themeLabel,
      rgbHex: rgbHex,
      rgbTriplet: rgbTriplet,
      weatherInfo: weatherInfo,
      nowInfo: nowInfo,
      ambientPool: ambientPool,
      nowList: nowList,
      setActivity: function () { ch.lastActivity = Date.now() },
      forceIdle: function () { ch.lastActivity = Date.now() - (CFG.ambientIdle * 1000 + 5000) },
      openDialog: openChDialog,
      config: function () { return CFG },
      state: function () { return ch }
    }
  }

  /* start polling right away (the boot waits for window.__v) */
  try { chEnsureStyle() } catch (e) { /* ignore */ }
  ch.tickTimer = setInterval(chTick, 420)
  if (document.readyState === 'loading') { try { document.addEventListener('DOMContentLoaded', chTick) } catch (e) { } }
})();
/* LUCIFER_CHAMELEON_END */
