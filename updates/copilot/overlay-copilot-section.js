/* LUCIFER_COPILOT_BEGIN
 * Free, on-device AI Channel Copilot (Hinglish voice + natural language).
 * Works on Desktop Windows and the shared webOS / Tizen / Android TV frontend.
 * Core intent engine is 100% local (no account, no key, no cost); optional
 * Ollama / OpenAI-compatible brain is strictly bring-your-own and never required.
 * -------------------------------------------------------------------------- */
;(function () {
  if (window.__luciferCopilot) return
  var CP_HISTORY_KEY = 'lucifer.copilot.history.v1'
  var CP_SETTINGS_KEY = 'lucifer.copilot.settings.v1'
  var CP_MAX_OPTIONS = 8
  var cpState = { open: false, root: null, log: null, input: null, busy: false, recent: [], lastResult: null, settingsOpen: false, voiceActive: false, recognition: null, oskBuilt: false, lastQuery: '', lastUnknown: '' }
  var isTV = !window.luciferDesktop

  function cpEl(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  function cpSvg(path, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="currentColor" aria-hidden="true"><path d="' + path + '"/></svg>' }
  var CP_ICON = {
    spark: 'M12 2l1.9 5.7L19.6 9.6l-5.7 1.9L12 17.2l-1.9-5.7L4.4 9.6l5.7-1.9L12 2zm6.2 11.2l.9 2.7 2.7.9-2.7.9-.9 2.7-.9-2.7-2.7-.9 2.7-.9.9-2.7zM5.1 14.8l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1z',
    mic: 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z',
    send: 'M2.01 21L23 12 2.01 3 2 10l15 2-15 2z',
    close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z',
    play: 'M8 5v14l11-7z',
    bell: 'M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z'
  }

  function cpReadJson(key, fallback) { try { var raw = localStorage.getItem(key); if (!raw) return fallback; var v = JSON.parse(raw); return v == null ? fallback : v } catch (e) { return fallback } }
  function cpWriteJson(key, val) { try { localStorage.setItem(key, JSON.stringify(val)) } catch (e) { /* ignore */ } }
  function cpSettings() {
    var d = { mode: 'local', ollamaUrl: 'http://127.0.0.1:11434', ollamaModel: 'llama3.2:1b', apiUrl: 'https://api.openai.com/v1/chat/completions', apiKey: '', apiModel: 'gpt-4o-mini' }
    var s = cpReadJson(CP_SETTINGS_KEY, {})
    if (s && typeof s === 'object') { for (var k in d) if (Object.prototype.hasOwnProperty.call(s, k)) d[k] = String(s[k] == null ? '' : s[k]) }
    if (['local', 'ollama', 'openai'].indexOf(d.mode) < 0) d.mode = 'local'
    return d
  }
  function cpSaveSettings(s) { cpWriteJson(CP_SETTINGS_KEY, s) }

  function cpNorm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[’'`]/g, '').replace(/[^\w\u0900-\u097F]+/g, ' ').replace(/\s+/g, ' ').trim()
  }
  function cpCompact(s) { return cpNorm(s).replace(/ /g, '') }
  function cpTokens(s) { var n = cpNorm(s); return n ? n.split(' ') : [] }
  function cpFmtTime(ms) { try { var d = new Date(ms); var h = d.getHours(); var m = d.getMinutes(); var ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap } catch (e) { return '' } }
  function cpFmtDay(ms) { try { var d = new Date(ms); var n = new Date(); var t = new Date(); t.setDate(t.getDate() + 1); if (d.toDateString() === n.toDateString()) return 'Today'; if (d.toDateString() === t.toDateString()) return 'Tomorrow'; return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) } catch (e) { return '' } }

  /* ------------------------------------------------------------------ *
   *  Channel catalogue (shared between desktop and TV builds)
   * ------------------------------------------------------------------ */
  var cpChanCache = { at: 0, list: [] }
  function cpIsBlocked(ch) {
    if (!ch) return true
    try { if (window.__luciferFamily && typeof window.__luciferFamily.isBlockedParts === 'function') return !!window.__luciferFamily.isBlockedParts({ name: ch.name || '', category: ch.category || '', language: ch.language || ch.lg || '', sources: [] }) } catch (e) { /* ignore */ }
    return false
  }
  function cpChannelRecords(force) {
    var now = Date.now()
    if (!force && cpChanCache.list.length && now - cpChanCache.at < 8000) return cpChanCache.list
    var out = [], seen = {}
    function addArr(arr) {
      if (!Array.isArray(arr)) return
      for (var i = 0; i < arr.length; i++) {
        var ch = arr[i]
        if (!ch || !ch.id) continue
        var id = String(ch.id)
        if (seen[id]) continue
        seen[id] = 1
        out.push({ ch: ch, id: id, name: String(ch.name || ch.title || id), norm: cpNorm(ch.name || ch.title || ''), compact: cpCompact(ch.name || ch.title || ''), order: out.length, vod: !!(ch.vod || ch.isVod || ch.__vod) })
      }
    }
    try { addArr(window.__v.Free && window.__v.Free.channels) } catch (e) { /* ignore */ }
    try { if (window.__v.Catalog) { addArr(window.__v.Catalog.playableChannels && window.__v.Catalog.playableChannels()); addArr(window.__v.Catalog.freeChannels && window.__v.Catalog.freeChannels()); addArr(window.__v.Catalog.all); } } catch (e) { /* ignore */ }
    try { if (typeof window.__luciferGuideChannels === 'function') addArr(window.__luciferGuideChannels()) } catch (e) { /* ignore */ }
    cpChanCache.list = out; cpChanCache.at = now
    return out
  }
  function cpById(id) {
    if (id == null) return null
    var list = cpChannelRecords()
    for (var i = 0; i < list.length; i++) if (list[i].id === String(id)) return list[i]
    return null
  }
  function cpEpgKey(rec) {
    try { var fe = window.__luciferFreeEpg; if (fe && typeof fe.keyFor === 'function' && rec && rec.ch) return String(fe.keyFor(rec.ch) || '') } catch (e) { /* ignore */ }
    return ''
  }
  function cpPrograms(rec) {
    try { var fe = window.__luciferFreeEpg; if (fe && typeof fe.programmes === 'function') { var k = cpEpgKey(rec); return k ? (fe.programmes(k) || []) : [] } } catch (e) { /* ignore */ }
    return []
  }
  function cpNowNext(rec, atMs) {
    var list = cpPrograms(rec), t = typeof atMs === 'number' ? atMs : Date.now(), now = null, next = null
    for (var i = 0; i < list.length; i++) {
      var p = list[i]
      if (t >= p.start && t < p.end) now = p
      if (p.start > t && (!next || p.start < next.start)) next = p
    }
    return { now: now, next: next }
  }
  function cpCurrentChannel() {
    var ch = null
    try { if (window.__luciferPlayerBridge && typeof window.__luciferPlayerBridge.current === 'function') ch = window.__luciferPlayerBridge.current() } catch (e) { /* ignore */ }
    if (ch && ch.id) { var rec = cpById(ch.id); if (rec) return rec; return { ch: ch, id: String(ch.id), name: String(ch.name || ''), norm: cpNorm(ch.name || ''), compact: cpCompact(ch.name || ''), vod: false } }
    try { var app = window.__v && window.__v.App; if (app && app.params && app.params.id) { var r = cpById(app.params.id); if (r) return r } } catch (e) { /* ignore */ }
    return null
  }
  function cpIsFav(rec) { try { return !!(rec && window.__v && window.__v.Catalog && typeof window.__v.Catalog.isFav === 'function' && window.__v.Catalog.isFav(rec.id)) } catch (e) { return false } }
  function cpRecents() {
    var ids = []
    try { var cat = window.__v && window.__v.Catalog; if (cat) { if (typeof cat.recentIds === 'function') ids = cat.recentIds() || []; else if (Array.isArray(cat.recentIds)) ids = cat.recentIds; else if (typeof cat.recents === 'function') ids = (cat.recents() || []).map(function (x) { return x && (x.id || x) }) } } catch (e) { /* ignore */ }
    if (!ids.length) { try { var a = cpReadJson('recent', []); if (Array.isArray(a)) ids = a } catch (e) { /* ignore */ } }
    var out = []
    for (var i = 0; i < ids.length; i++) { var r = cpById(ids[i]); if (r) out.push(r) }
    return out
  }

  /* ------------------------------------------------------------------ *
   *  Genre matching (channel names + programme hints)
   * ------------------------------------------------------------------ */
  var CP_GENRE_RX = {
    movies: /(^| )(movie|movies|film|films|cinema|picture|pictures|bollywood|hollywood|talkies|filmy)( |$)|star gold|sony max|b4u movies|b4u kadak|zee cinema|zee bollywood|zee action|and flix|and prive|and pictures|hbo|star movies|romedy|movies now|mn plus|goldmines|shemaroo|dangal|manoranjan|wow cinema|enterr|maha movies|eros|hiff|utsav movies|star gold romance|star gold thrills|colors cineplex|ktv|vijay super|surya movies|asianet movies|jaya movies|raj digital|raj movies|sirippoli|zee thirai|vasantham|sony max2|sony max1|star gold 2|star gold select|utv action|utv movies|star utsav movies|sony wah|b4u movies/,
    sports: /(^| )(sport|sports|cricket|football|soccer|tennis|kabaddi|olympic|olympics|golf|hockey|badminton|wwe|wrestling|khel)( |$)|star sports|sony sports|sony ten|star select|espn|willow|eurosport|dd sports|sports18|ten sports|1sports|premier sports|fifa|nba|motogp|formula/,
    kids: /(^| )(kids|kid|cartoon|cartoons|children|baby|toddler|toon|animation|anime|bacche|bacchon|bachchon)( |$)|cartoon network|pogo|nick|nickelodeon|disney|hungama|chhota bheem|chhoti|sonic|animax|pokemon|doraemon|motu|patlu|ben 10|shin chan|perman|ninja hattori|barbie|bal ganesh|krishna aur|gopal|kids/,
    news: /(^| )(news|khabar|khabrein|samachar|headlines|current affairs)( |$)|aaj tak|ndtv|republic|times now|news18|news 18|abp|india today|zee news|india tv|tv9|news24|news x|newsx|wion|al jazeera|bbc|cnn|dw |france 24|rk news|live today|bharat24|good news|sahara|national news/,
    music: /(^| )(music|songs|song|gaana|gana|remix)( |$)|9xm|9x jalwa|zoom|vh1|b4u music|mastiii|music india|dil se|isai|raj music|sangeet|svara|maa music|goldmines music|9x/,
    devotional: /(^| )(bhakti|devotion|devotional|bhajan|bhajans|spiritual|god|dharm|religious|mandir)( |$)|aastha|sanskar|shraddha|sadhna|divya|jinvani|vedic|peace of mind|praarthana|bhaithak/,
    comedy: /(^| )(comedy|funny|hasya|majja|laugh)( |$)|comedy central|sab tv|tarang/,
    cooking: /(^| )(food|foodfood|cooking|cook|recipe|recipes|kitchen|taste)( |$)/,
    nature: /(^| )(nature|wildlife|animal|animals|discovery|geographic|history|travel)( |$)|nat geo|national geographic|animal planet|travel xp/,
    english: /(^| )(english|hollywood)( |$)|hbo|star movies|and flix|and prive|comedy central|cnn|bbc|dw |france 24|wion|news x|romedy|mn plus|movies now/,
    hindi: /hindi|star plus|star bharat|star gold|sony entertainment|sony sab|sony max|zee tv|zee cinema|colors|colors cineplex|&tv|and tv|dd national|dd india|aaj tak|india tv|news18|sab tv|rishtey|dangal|shemaroo|b4u/
  }
  var CP_GENRE_QUERY = [
    [/movie|movies|film|films|cinema|picture|bollywood|hollywood|फिल्म|मूवी/, 'movies'],
    [/cricket|sports?|footbal|soccer|tennis|kabaddi|khel|खेल|क्रिकेट/, 'sports'],
    [/cartoon|cartoons|kids|kid|children|bacch|bachch|बच्च|कार्टून/, 'kids'],
    [/news|khabar|khabrein|samachar|headline|खबर|समाचार/, 'news'],
    [/music|songs?|gaana|gana|म्यूजिक|गाना/, 'music'],
    [/bhakti|bhajan|devotion|devotional|mandir|भक्ति/, 'devotional'],
    [/comedy|funny|laugh|कॉमेडी/, 'comedy'],
    [/cook|food|recipe|kitchen/, 'cooking'],
    [/nature|wildlife|animal|discovery|history|travel/, 'nature'],
    [/english|hollywood/, 'english'],
    [/hindi/, 'hindi']
  ]
  function cpQueryGenres(text) {
    var q = cpNorm(text), out = []
    for (var i = 0; i < CP_GENRE_QUERY.length; i++) if (CP_GENRE_QUERY[i][0].test(q)) out.push(CP_GENRE_QUERY[i][1])
    return out
  }
  function cpGenreMatch(rec, genre, program) {
    var rx = CP_GENRE_RX[genre]
    if (!rx) return false
    var hay = cpNorm(rec.name)
    if (rx.test(hay)) return true
    if (genre === 'sports' && program && /cricket|football|soccer|tennis|kabaddi|sports?|match|league|live/.test(cpNorm(program.title))) return true
    if (genre === 'movies' && program && /movie|film|cinema/.test(cpNorm(program.title))) return true
    if (genre === 'kids' && program && /cartoon|kids|bheem|motu|patlu|doraemon|pokemon|shin chan|ben 10|tom and jerry|oggy|ninja/.test(cpNorm(program.title))) return true
    return false
  }
  function cpRecGenres(rec, program) {
    var out = []
    for (var g in CP_GENRE_RX) if (Object.prototype.hasOwnProperty.call(CP_GENRE_RX, g) && cpGenreMatch(rec, g, program)) out.push(g)
    return out
  }

  /* Stopwords / verbs for Hinglish + English */
  var CP_FILLER = {
    play: 1, open: 1, put: 1, start: 1, launch: 1, switch: 1, show: 1, watch: 1, tune: 1, run: 1, lagao: 1, laga: 1, lgao: 1, chalao: 1, chala: 1, chl: 1, dikhao: 1, dikha: 1, dho: 1, de: 1, do: 1, karo: 1, kar: 1, kardo: 1, 'kar-do': 1, le: 1, lao: 1, aao: 1, chalu: 1, on: 1, please: 1, plz: 1, zara: 1, jara: 1, ek: 1, abhi: 1, ab: 1, mujhe: 1, main: 1, me: 1, mein: 1, mai: 1, tv: 1, channel: 1, channels: 1, pe: 1, par: 1, pr: 1, ka: 1, ki: 1, ke: 1, ko: 1, se: 1, k: 1, aur: 1, ya: 1, liye: 1, lie: 1, kuch: 1, ye: 1, yeh: 1, wo: 1, wo: 1, is: 1, iss: 1, this: 1, that: 1, the: 1, a: 1, an: 1, to: 1, for: 1, of: 1, my: 1, mera: 1, meri: 1, apna: 1, apne: 1, batao: 1, bata: 1, bataiye: 1, batao: 1, kaun: 1, kaunsi: 1, kaunsi: 1, kaunsa: 1, kya: 1, hai: 1, hain: 1, ho: 1, raha: 1, rahi: 1, rahe: 1, chal: 1, chalta: 1, chalti: 1, lag: 1, laga: 1, what: 1, which: 1, whats: 1, is: 1, are: 1, playing: 1, now: 1, current: 1, currently: 1, right: 1, abhi: 1, today: 1, tonight: 1, aaj: 1, raat: 1, night: 1, evening: 1, shaam: 1, sham: 1, subah: 1, morning: 1, savere: 1, dopahar: 1, afternoon: 1, kal: 1, tomorrow: 1, baje: 1, bje: 1, बजे: 1, am: 1, pm: 1, oclock: 1, "o'clock": 1, clock: 1, waqt: 1, time: 1, at: 1, program: 1, programme: 1, programs: 1, programmes: 1, show: 1, shows: 1, schedule: 1, timing: 1, timings: 1, next: 1, agla: 1, agli: 1, agle: 1, aage: 1, after: 1, baad: 1, baadme: 1, phir: 1, fir: 1, aa: 1, aane: 1, wala: 1, wali: 1, hone: 1, hoga: 1, hogi: 1, honewala: 1, honewali: 1, upcoming: 1, coming: 1, up: 1, aaj: 1, ka: 1, ke: 1, ki: 1, list: 1, options: 1, option: 1, suggest: 1, recommend: 1, find: 1, search: 1, dhoondo: 1, dhundo: 1, khoj: 1, kholo: 1, khol: 1, kholiye: 1, open: 1, go: 1, jao: 1, chale: 1, chalo: 1, home: 0, guide: 0, settings: 0, copilot: 1, lucifer: 1, astrax: 1, sir: 1, bhai: 1, yaar: 1, bhaiya: 1, kuch: 1, toh: 1, to: 1, bhi: 1, hi: 1, he: 1, na: 1, please: 1, help: 1, madad: 1 };
  function cpKeepTokens(text, genres) {
    var toks = cpTokens(text), out = [], gWords = { movie: 1, movies: 1, film: 1, films: 1, cinema: 1, picture: 1, pictures: 1, bollywood: 1, hollywood: 1, cricket: 1, sports: 1, sport: 1, cartoon: 1, cartoons: 1, kids: 1, kid: 1, children: 1, bacchon: 1, bacche: 1, bachchon: 1, news: 1, khabar: 1, khabrein: 1, samachar: 1, music: 1, songs: 1, song: 1, gaana: 1, comedy: 1, funny: 1, devotional: 1, bhajan: 1, bhakti: 1, food: 1, cooking: 1, nature: 1, wildlife: 1, english: 1, hindi: 1, channel: 1, channels: 1, tv: 1, live: 1, hd: 0, star: 0, sony: 0, zee: 0, colors: 0, gold: 0, max: 0 }
    for (var i = 0; i < toks.length; i++) {
      var w = toks[i]
      if (!w || w.length < 2) continue
      if (CP_FILLER[w] || gWords[w]) continue
      if (/^\d+$/.test(w)) continue
      if (/^(saade|sade|sava|sawa|paune|pone|only|just|about|around)$/.test(w)) continue
      out.push(w)
    }
    return out
  }

  /* ------------------------------------------------------------------ *
   *  Time parser (Hinglish + English)
   * ------------------------------------------------------------------ */
  var CP_NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, chhah: 6, chah: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, no: 9, das: 10, dus: 10, das: 10, gyarah: 11, gyarha: 11, barah: 12, bara: 12, baarah: 12, twelve: 12 }
  function cpParseTime(text) {
    var q = cpNorm(text), now = new Date(), hour = null, minute = 0, explicitPeriod = false
    var dayOffset = /\b(kal|tomorrow|कल)\b/.test(q) ? 1 : 0
    if (/\b(parso|parson)\b/.test(q)) dayOffset = 2
    var pm = /\b(raat|night|tonight|shaam|sham|evening|dopahar|afternoon|pm)\b/.test(q)
    var am = /\b(subah|savere|saware|morning|am)\b/.test(q)
    var m, w
    // "9:30 pm", "21:00", "9.30"
    m = /(^|\s)(\d{1,2})[:.](\d{2})(?:\s*(am|pm))?(?=\s|$)/.exec(q)
    // cpNorm already stripped the colon: "22:27 baje" arrives as "22 27 baje"; accept that form too when a unit follows.
    if (!m) m = /(^|\s)(\d{1,2})\s+(\d{2})\s*(am|pm|baje|bje|oclock|o'clock|clock)(?=\s|$)/.exec(q)
    if (m) { hour = Number(m[2]); minute = Number(m[3]); if (m[4]) { if (m[4] === 'pm') { pm = true; explicitPeriod = true } else if (m[4] === 'am') { am = true; explicitPeriod = true; pm = false } } }
    // "saade 9", "sava 9", "paune 9", "9:30" around baje
    if (hour == null) {
      m = /\b(saade|sade|sava|sawa|paune|pone)\s+([a-z]+|\d{1,2})\b/.exec(q)
      if (m) {
        var n = /^\d+$/.test(m[2]) ? Number(m[2]) : CP_NUMW[m[2]]
        if (n && n <= 12) {
          if (/drug/.test(m[1])) hour = n
          else if (m[1] === 'sava' || m[1] === 'sawa') { hour = n; minute = 15 }
          else if (m[1] === 'paune' || m[1] === 'pone') { hour = n === 1 ? 12 : n - 1; minute = 45 }
          else { hour = n; minute = 30 }
        }
      }
    }
    // "9 baje", "9 am", "9 pm", "9 o'clock", or number word before baje / am / pm
    if (hour == null) {
      m = /(^|\s)(\d{1,2})\s*(baje|bje|बजे|am|pm|oclock|o'clock|clock)(?=\s|$)/.exec(q)
      if (m) { hour = Number(m[2]); var tok = m[3]; if (tok === 'pm') { pm = true; explicitPeriod = true } else if (tok === 'am') { am = true; explicitPeriod = true } }
    }
    if (hour == null) {
      m = /\b([a-z]+)\s*(baje|bje|बजे|am|pm|oclock|o'clock|clock)(?=\s|$)/.exec(q)
      if (m) {
        w = m[1]
        if (w === 'ek' || w === 'do' || w === 'teen' || w === 'char' || w === 'chaar' || w === 'paanch' || w === 'chhe' || w === 'saat' || w === 'aath' || w === 'nau' || w === 'das' || w === 'gyarah' || w === 'barah' || CP_NUMW[w]) {
          hour = CP_NUMW[w] || (w === 'ek' ? 1 : w === 'do' ? 2 : w === 'teen' ? 3 : w === 'char' || w === 'chaar' ? 4 : w === 'paanch' ? 5 : w === 'chhe' ? 6 : w === 'saat' ? 7 : w === 'aath' ? 8 : w === 'nau' ? 9 : w === 'das' ? 10 : w === 'gyarah' ? 11 : w === 'barah' ? 12 : 0)
          if (m[2] === 'pm') { pm = true; explicitPeriod = true } else if (m[2] === 'am') { am = true; explicitPeriod = true }
        }
      }
    }
    // "at 9" / "9" when context says "at"/"baje" already covered; support "at 9" / "around 9"
    if (hour == null) {
      m = /\b(at|around|about|by|se|from)\s+(\d{1,2})(?:\s*(am|pm))?(?=\s|$)/.exec(q)
      if (m) { hour = Number(m[2]); if (m[3] === 'pm') { pm = true; explicitPeriod = true } else if (m[3] === 'am') { am = true; explicitPeriod = true } }
    }
    if (hour == null) {
      // a bare word-digit with movie/cartoon/news context and "kya ... hai" (rare, avoid false positives on channel numbers)
      m = /\b([a-z]+)\b/.exec('')
      if (m) { /* no-op */ }
    }
    if (hour == null || isNaN(hour) || hour < 0 || hour > 23) return null
    if (minute == null || minute > 59) minute = 0
    if (hour < 12) {
      if (pm) hour += 12
      else if (am) { /* keep am */ }
      else if (hour >= 1 && hour <= 5) hour += 12
      else if (hour >= 6 && hour <= 11) { var nowH = now.getHours(); if (nowH >= 12) hour += 12 }
    } else if (hour === 12) {
      if (am && !pm) hour = 0
      else if (pm && !am && !explicitPeriod && /\b(raat|night|midnight)\b/.test(q)) { hour = 0; dayOffset += 1 }
    }
    if (hour > 23) hour = hour % 24
    var d = new Date(); d.setDate(d.getDate() + dayOffset); d.setHours(hour, minute, 0, 0)
    var explicitDay = /\b(aaj|today|tonight|kal|tomorrow|parso|parson|आज|कल)\b/.test(q)
    if (!explicitDay && d.getTime() < Date.now() - 40 * 60 * 1000) { d.setDate(d.getDate() + 1) }
    return { ms: d.getTime(), hour: hour, minute: minute, dayOffset: dayOffset, label: cpFmtDay(d.getTime()) + ' ' + cpFmtTime(d.getTime()) }
  }
  function cpHasTimeHint(text) { return cpParseTime(text) != null }

  /* ------------------------------------------------------------------ *
   *  EPG queries
   * ------------------------------------------------------------------ */
  function cpProgramsAt(rec, ms) {
    var list = cpPrograms(rec), t = typeof ms === 'number' ? ms : Date.now()
    for (var i = 0; i < list.length; i++) if (t >= list[i].start && t < list[i].end) return list[i]
    return null
  }
  function cpScanAt(targetMs, genres, tokens, limit) {
    var list = cpChannelRecords(), out = [], byTitle = {}
    for (var i = 0; i < list.length; i++) {
      var rec = list[i]
      if (rec.vod || cpIsBlocked(rec.ch)) continue
      var p = cpProgramsAt(rec, targetMs)
      if (!p) continue
      var genreOk = true
      if (genres && genres.length) { genreOk = false; for (var g = 0; g < genres.length; g++) if (cpGenreMatch(rec, genres[g], p)) { genreOk = true; break } }
      if (!genreOk) continue
      var tokenHit = 0
      if (tokens && tokens.length) {
        var hay = cpNorm(rec.name + ' ' + (p.title || ''))
        for (var t = 0; t < tokens.length; t++) if (hay.indexOf(tokens[t]) >= 0) tokenHit++
        if (!tokenHit && !(genres && genres.length)) continue
      }
      var score = 0
      if (tokenHit) score += tokenHit * 35
      if (genres && genres.length) score += 20
      if (cpIsFav(rec)) score += 8
      if (rec.ch.hd) score += 3
      score += Math.max(0, 12 - i / 180)
      var key = cpCompact(p.title || '')
      if (key && byTitle[key] != null) {
        var prev = out[byTitle[key]]
        if (prev && score > prev.score) { prev.score = score; prev.rec = rec; prev.program = p }
        continue
      }
      byTitle[key] = out.length
      out.push({ rec: rec, program: p, score: score })
    }
    out.sort(function (a, b) { return b.score - a.score })
    return out.slice(0, limit || CP_MAX_OPTIONS)
  }
  function cpChannelNowNext(rec, qTime) {
    if (!rec) return null
    if (qTime) { var at = cpProgramsAt(rec, qTime); return { at: at, now: cpNowNext(rec).now, next: cpNowNext(rec).next } }
    return cpNowNext(rec)
  }
  function cpRecForText(text) {
    var list = cpChannelRecords(), toks = cpKeepTokens(text, []), best = null, bestScore = 0
    var phrase = cpCompact(toks.join(' '))
    for (var i = 0; i < list.length; i++) {
      var rec = list[i], s = 0
      if (!toks.length) continue
      if (phrase.length >= 3 && rec.compact.indexOf(phrase) >= 0) s += 70
      for (var t = 0; t < toks.length; t++) {
        if (toks[t].length < 2) continue
        if (rec.norm.indexOf(toks[t]) >= 0) s += 28
        else if (toks[t].length >= 4 && rec.compact.indexOf(toks[t].replace(/hd|sd/g, '')) >= 0) s += 16
      }
      if (s > bestScore) { bestScore = s; best = rec }
    }
    return bestScore >= 28 ? { rec: best, score: bestScore, tokens: toks } : null
  }
  function cpFindUpcoming(text, timeInfo, tokens, genres) {
    var list = cpChannelRecords(), out = [], now = Date.now(), target = timeInfo ? timeInfo.ms : now
    var recHint = cpRecForText(text)
    for (var i = 0; i < list.length; i++) {
      var rec = list[i]
      if (rec.vod || cpIsBlocked(rec.ch)) continue
      if (recHint && recHint.score >= 70 && cpCompact(rec.name).indexOf(cpCompact(recHint.tokens.join(' '))) < 0 && rec.id !== recHint.rec.id) continue
      var progs = cpPrograms(rec)
      for (var j = 0; j < progs.length; j++) {
        var p = progs[j]
        if (p.end < now) continue
        if (timeInfo) { if (!(target >= p.start && target < p.end)) continue }
        else if (!(p.start > now - 60000)) continue
        var genreOk = true
        if (genres && genres.length) { genreOk = false; for (var g = 0; g < genres.length; g++) if (cpGenreMatch(rec, genres[g], p)) { genreOk = true; break } }
        if (!genreOk) continue
        if (tokens && tokens.length) {
          var hay = cpNorm(rec.name + ' ' + (p.title || ''))
          var hits = 0; for (var t = 0; t < tokens.length; t++) if (hay.indexOf(tokens[t]) >= 0) hits++
          if (!hits && !(genres && genres.length)) continue
        }
        var score = (cpIsFav(rec) ? 12 : 0) + (rec.ch.hd ? 3 : 0) + Math.max(0, 10 - i / 200)
        if (recHint && recHint.rec.id === rec.id) score += 60
        if (timeInfo) score += 10
        out.push({ rec: rec, program: p, score: score })
        break
      }
    }
    out.sort(function (a, b) { return b.score - a.score || a.program.start - b.program.start })
    return out.slice(0, CP_MAX_OPTIONS)
  }

  /* ------------------------------------------------------------------ *
   *  Local intent engine -> { say, options, play, navigate, note }
   * ------------------------------------------------------------------ */
  function cpOpt(label, sub, act) { return { label: label, sub: sub || '', act: act } }
  function cpPlayOpt(rec, extra) { return cpOpt('Play ' + rec.name, extra || 'Start watching now', { type: 'play', chId: rec.id }) }
  function cpRemindOpt(rec, prog) { return cpOpt('Remind me', (prog && prog.title ? prog.title + ' · ' : '') + cpFmtDay(prog.start) + ' ' + cpFmtTime(prog.start), { type: 'remind', chId: rec.id, program: cpProgData(prog) }) }
  function cpProgData(p) { return p ? { start: p.start, end: p.end, title: p.title || 'Programme', desc: p.desc || '', srno: p.srno || 0, showtime: p.showtime || '', showend: p.showend || '', showId: p.showId || '', catchup: !!p.catchup } : null }

  function cpHelp(say) {
    return {
      say: say || 'Main aapka free on-device Copilot hoon. Hinglish ya English me bolkar/type karke poochho.',
      options: [
        cpOpt('Cricket lagao', 'Live cricket channel', { type: 'ask', text: 'cricket lagao' }),
        cpOpt('Aaj raat 9 baje movie', 'Movies at 9:00 pm', { type: 'ask', text: 'aaj raat 9 baje kya movie hai' }),
        cpOpt('Cartoon dikhao', 'Kids channels for children', { type: 'ask', text: 'bacchon ke liye cartoon dikhao' }),
        cpOpt('Abhi kya chal raha hai?', 'Now & next on current channel', { type: 'ask', text: 'abhi kya chal raha hai' }),
        cpOpt('Guide kholo', 'Open TV Guide', { type: 'guide' }),
        cpOpt('Favourites dikhao', 'Your saved channels', { type: 'ask', text: 'favourites dikhao' })
      ]
    }
  }

  function cpResolveLocal(raw) {
    var text = String(raw == null ? '' : raw).trim()
    if (!text) return cpHelp()
    var q = cpNorm(text)
    var genres = cpQueryGenres(text)
    var timeInfo = cpParseTime(text)
    var tokens = cpKeepTokens(text, genres)

    // ---- navigation / help commands
    if (/^(help|madad|kya kar sakte|what can you do|commands|capabilities|tum kya)/.test(q)) return cpHelp()
    if (/\b(guide|epg|tv guide)\b/.test(q) && /\b(khol|kholo|kholiye|open|dikha|dikhao|dikhaiye|show|chalu|start|batao|bata|chahiye|lao|le|de)\b/.test(q)) return { say: 'TV Guide khol raha hoon...', options: [], nav: { type: 'guide' } }
    if (/\b(settings?|seting|setting)\b/.test(q) && /\b(khol|kholo|open|dikha|dikhao|show|jao|chalo|chale)\b/.test(q)) return { say: 'Settings khol raha hoon...', options: [], nav: { type: 'screen', screen: 'settings' } }
    if (/\bhome\b/.test(q) && /\b(jao|chalo|chale|khol|kholo|open|go|jump|le)\b/.test(q)) return { say: 'Home par le ja raha hoon...', options: [], nav: { type: 'screen', screen: 'home' } }
    if (/\b(search|khoj)\b/.test(q) && /\b(khol|kholo|open|dikha|dikhao|show|jao|chalo|chale|start)\b/.test(q)) return { say: 'Search khol raha hoon...', options: [], nav: { type: 'screen', screen: 'search' } }
    if (/\b(free ?tv|free channels?)\b/.test(q) && /\b(khol|kholo|open|dikha|dikhao|show|jao|chalo|chale|lagao|chalao)\b/.test(q) && !/\b(kya|what|kaunsi|kaun|abhi|now)\b/.test(q)) return { say: 'Free TV khol raha hoon...', options: [], nav: { type: 'screen', screen: 'freetv' } }
    if (/\b(guide|epg)\b/.test(q) && !/\b(kya|what|abhi|now|next|agle|agla|kaunsi|kaun|time|baje|movie|film|cartoon|news|cricket|sports?)\b/.test(q)) return { say: 'TV Guide khol raha hoon…', options: [], nav: { type: 'guide' } }
    if (/\b(favourites?|favs?)\b/.test(q) && /\b(dikha|dikhao|dikhaiye|show|list|open|khol|kholo|kaunse|kaunsi|kya|batao|chahiye|lao)\b/.test(q)) {
      var favs = cpChannelRecords().filter(function (r) { return cpIsFav(r) })
      if (!favs.length) return { say: 'Abhi koi favourite channel saved nahi hai. Kisi channel ko long-press / hold OK karke favourite add karo.', options: [], note: 'Favourites empty' }
      return { say: 'Aapke ' + favs.length + ' favourite channel' + (favs.length === 1 ? '' : 's') + ':', options: favs.slice(0, CP_MAX_OPTIONS).map(function (r) { return cpPlayOpt(r, 'Favourite') }) }
    }
    if (/\b(favourites?|favs?)\b/.test(q) && /\b(lagao|chalao|play|open|dikhao|start)\b/.test(q)) {
      var favs2 = cpChannelRecords().filter(function (r) { return cpIsFav(r) })
      if (favs2.length) return { say: 'Aapka pehla favourite: ' + favs2[0].name, options: favs2.slice(0, CP_MAX_OPTIONS).map(function (r) { return cpPlayOpt(r, 'Favourite') }), play: favs2[0].ch }
    }
    // last / recent channel
    if (/\b(last|previous|pichhla|pichla|phir se|fir se|wahi|wahi|recent|history|continue)\b/.test(q) && /\b(lagao|chalao|play|dikhao|open|start|channel|wala|wali)?\b/.test(q)) {
      var recs = cpRecents()
      if (recs.length) {
        var lastQ = /\b(phir se|fir se|wahi|wapa?s|last|previous|pichhla|pichla)\b/.test(q)
        if (lastQ || /\b(lagao|chalao|play|start|open)\b/.test(q)) {
          var cur = cpCurrentChannel()
          var pick = recs[0]
          if (cur && recs.length > 1 && pick.id === cur.id) pick = recs[1]
          return { say: 'Recent channel: ' + pick.name + ' — wapas laga raha hoon.', options: [cpPlayOpt(recs[0])].concat(recs.slice(1, 4).map(function (r) { return cpPlayOpt(r, 'Recent') })), play: pick.ch }
        }
      } else if (/\b(recent|history)\b/.test(q)) return { say: 'Abhi recent channels ki history khaali hai.', options: [] }
    }
    // reminders
    var remindWanted = /\b(remind|reminder|reminders|yaad dila|yaad dilao|yaad dilana|yaad dilade|alarm)\b/.test(q) || /याद दिला/.test(text)
    if (remindWanted) {
      if (/\b(list|dikhao|show|kaunse|kaunsi|upcoming|aane wale)\b/.test(q) && /\b(reminder|reminders)\b/.test(q) && !timeInfo) {
        var rms = []
        try { rms = window.__luciferEpg && typeof window.__luciferEpg.reminders === 'function' ? window.__luciferEpg.reminders() : [] } catch (e) { rms = [] }
        if (!rms.length) return { say: 'Abhi koi reminder set nahi hai.', options: [] }
        return { say: 'Aapke upcoming reminders:', options: [], detail: rms.slice(0, 8).map(function (r) { return '• ' + r.programTitle + ' — ' + r.channelName + ' · ' + cpFmtDay(r.startMs) + ' ' + cpFmtTime(r.startMs) }).join('\n') }
      }
      var remTokens = cpKeepTokens(text.replace(/\b(remind|reminder|reminders|me|set|lagao|laga|do|for|ka|ki|ke|yaad|dila|dilao|dilana|dilade|alarm)\b/g, ' '), genres)
      var rInfo = timeInfo || null
      // If no time mentioned, default to current channel's next programme or next upcoming match
      var curRec = cpCurrentChannel()
      var cand = null
      if (!rInfo && /\b(next|agla|agli|agle|aage|baad|after|coming|upcoming)\b/.test(q) && curRec) {
        var nn = cpNowNext(curRec); if (nn.next) cand = { rec: curRec, program: nn.next }
        else return { say: curRec.name + ' par agla programme abhi EPG me nahi hai.', options: [] }
      } else {
        var up = cpFindUpcoming(text, rInfo, remTokens, genres)
        if (!up.length && !rInfo) up = cpFindUpcoming(text, null, remTokens.concat(genres && genres.length ? [] : []), genres)
        if (up.length) {
          if (up.length === 1 || (rInfo && up[0].score - up[1].score > 25)) cand = up[0]
          else return { say: 'Kaunsa programme remind karna hai? In options me se chuno:', options: up.slice(0, CP_MAX_OPTIONS).map(function (u) { return cpOpt('🔔 ' + u.program.title, u.rec.name + ' · ' + cpFmtDay(u.program.start) + ' ' + cpFmtTime(u.program.start), { type: 'remind', chId: u.rec.id, program: cpProgData(u.program) }) }) }
        }
      }
      if (!cand && curRec) { var nn2 = cpNowNext(curRec); if (nn2.next) cand = { rec: curRec, program: nn2.next } }
      if (!cand) return { say: 'Reminder ke liye channel/programme aur time batao — jaise "Star Gold par 9 baje movie ka reminder lagao".', options: cpHelp().options.slice(1, 4) }
      var when = cpFmtDay(cand.program.start) + ' ' + cpFmtTime(cand.program.start)
      return { say: 'Reminder set kar raha hoon: ' + cand.program.title + ' — ' + cand.rec.name + ' · ' + when, options: [cpOpt('Remind me', cand.program.title + ' · ' + when, { type: 'remind', chId: cand.rec.id, program: cpProgData(cand.program) })], autoRemind: { chId: cand.rec.id, program: cpProgData(cand.program) } }
    }

    // "next" / "now" on current or named channel
    var nextWanted = /\b(next|agla|agli|agle|aage|upcoming|coming up|baad me|baad mein)\b/.test(q)
    var nowWanted = /\b(abhi|now|currently|is waqt|is time|chal raha|chal rahi|chal rahe|on air|running)\b/.test(q)
    var channelHint = cpRecForText(text)
    var timeScanRequested = timeInfo || (genres.length > 0 && (/\b(kya|what|kaunsi|kaun|kaunsa|which|list|options?|dikhao|show|batao|hain|hai|chal|playing)\b/.test(q) || nowWanted)) || (nowWanted && !genres.length && !cpCurrentChannel())
    // explicit "is channel"/"current channel" or channel hint or next without a time/genre scan
    if ((nextWanted || (nowWanted && !genres.length)) || (nextWanted && !timeInfo && !genres.length)) {
      var focusRec = (channelHint && channelHint.score >= 28 && !/\b(this|is|current|ye|yeh)\s+channel\b/.test(q)) ? channelHint.rec : (cpCurrentChannel() || (channelHint ? channelHint.rec : null))
      if (focusRec) {
        var nxt = cpNowNext(focusRec)
        var lines = [], opts = []
        if (nxt.now) { lines.push(focusRec.name + ' par abhi: ' + nxt.now.title + ' (' + cpFmtTime(nxt.now.start) + ' – ' + cpFmtTime(nxt.now.end) + ')'); }
        if (nxt.next) {
          lines.push('Next: ' + nxt.next.title + ' (' + cpFmtTime(nxt.next.start) + ' – ' + cpFmtTime(nxt.next.end) + ')');
          opts.push(cpOpt('Play ' + focusRec.name, 'Watch this channel now', { type: 'play', chId: focusRec.id }))
          opts.push(cpRemindOpt(focusRec, nxt.next))
        }
        opts.push(cpOpt('Open TV Guide', 'See full schedule', { type: 'guide' }))
        if (!lines.length) return { say: focusRec.name + ' ke liye abhi EPG schedule nahi mila.', options: [cpPlayOpt(focusRec), cpOpt('Open TV Guide', 'Full schedule', { type: 'guide' })] }
        return { say: lines.join('\n'), options: opts }
      }
      if (nextWanted && !genres.length) return { say: 'Kis channel ka next programme chahiye? Channel ka naam bolo, ya pehle koi channel play karo.', options: cpRecents().slice(0, 5).map(function (r) { return cpPlayOpt(r, 'Recent') }) }
    }

    // time-based or genre-based EPG scan ("aaj raat 9 baje kya movie hai", "abhi kaunsi movie chal rahi hai")
    if (timeScanRequested) {
      var targetMs = timeInfo ? timeInfo.ms : Date.now()
      var scanTokens = cpKeepTokens(text, genres)
      // tokens may include words like "chal", "rahi" stripped already; keep channel words
      var found = cpScanAt(targetMs, genres, scanTokens, CP_MAX_OPTIONS)
      var whenLabel = timeInfo ? timeInfo.label : (genres.length ? 'Abhi TV par' : 'Abhi TV par ye programmes chal rahe hain')
      var gLabel = genres.length ? genres.join(' + ') + ' ' : ''
      if (!found.length && genres.length) found = cpScanAt(targetMs, null, scanTokens, CP_MAX_OPTIONS)
      if (!found.length) {
        var hasEpg = false
        try { hasEpg = !!(window.__luciferFreeEpg && window.__luciferFreeEpg.data && window.__luciferFreeEpg.data()) } catch (e) { hasEpg = false }
        if (!hasEpg) { try { if (window.__luciferFreeEpg && window.__luciferFreeEpg.ensure) window.__luciferFreeEpg.ensure() } catch (e) { /* ignore */ } return { say: 'TV Guide data load ho raha hai — ek second baad phir poochho.', options: [] } }
        return { say: whenLabel + ' ke liye ' + gLabel + 'programme nahi mile. Koi aur time ya genre try karo.', options: cpHelp().options.slice(1, 3) }
      }
      var opts2 = []
      for (var i = 0; i < found.length; i++) {
        var f = found[i]
        var canRemind = f.program.start > Date.now() + 30000
        if (canRemind) opts2.push(cpRemindOpt(f.rec, f.program))
        else opts2.push(cpPlayOpt(f.rec, f.program.title + ' · ' + cpFmtTime(f.program.start) + ' – ' + cpFmtTime(f.program.end)))
        if (canRemind && opts2.length < CP_MAX_OPTIONS) opts2.push(cpPlayOpt(f.rec, f.program.title + ' · ' + cpFmtTime(f.program.start) + ' – ' + cpFmtTime(f.program.end)))
        if (opts2.length >= 12) break
      }
      var detail = found.map(function (x) { return '• ' + x.rec.name + ' — ' + x.program.title + ' (' + cpFmtTime(x.program.start) + '–' + cpFmtTime(x.program.end) + ')' }).join('\n')
      var scanSay = timeInfo ? (timeInfo.label + ' par ' + gLabel + 'programmes:') : (genres.length ? ('Abhi TV par ' + gLabel + 'programmes:') : 'Abhi TV par ye programmes chal rahe hain:'); return { say: scanSay, detail: detail, options: opts2.slice(0, 14) }
    }

    // play / open channel or genre
    var playIntent = /\b(lagao|laga|chalao|chala|dikhao|dikha|play|open|put|start|switch|tune|lao|le|aao|chalu|on)\b/.test(q) || (tokens.length > 0 && !/\b(kya|what|kaun|kaunsi|which|batao|hai|hain|list|options?|search|find|remind)\b/.test(q)) || (genres.length > 0 && !timeInfo && !nowWanted && !nextWanted && !/\b(kya|what|kaun|kaunsi|which|batao|hai|hain|list|options?|search|find|remind|schedule|time|baje)\b/.test(q))
    if (playIntent) {
      if (channelHint && channelHint.score >= 45) {
        // direct channel match; play the best one unless it is ambiguous with options
        return { say: 'Playing ' + channelHint.rec.name + '…', options: [cpPlayOpt(channelHint.rec)], play: channelHint.rec.ch }
      }
      if (genres.length) {
        // sports/cricket: try to find a live cricket programme or a cricket-named channel
        if (genres.indexOf('sports') >= 0 && /cricket|\u0915\u094d\u0930\u093f\u0915\u0947\u091f/.test(q)) {
          var allRecs = cpChannelRecords(), cricketCands = []
          for (var ci = 0; ci < allRecs.length; ci++) {
            var r = allRecs[ci]; if (r.vod || cpIsBlocked(r.ch)) continue
            var nn3 = cpNowNext(r), nm = cpNorm(r.name), isName = /cricket/.test(nm), isSports = /star sports|sony sports|star select|sports/.test(nm), isLive = !!(nn3.now && /cricket/.test(cpNorm(nn3.now.title)) && cpGenreMatch(r, 'sports', nn3.now))
            if (!isName && !isLive && !isSports) continue
            var cscore = (isLive ? 25 : 0) + (isName ? 55 : 0) + (isSports ? 55 : 0) + (cpIsFav(r) ? 8 : 0) + (r.ch.hd ? 2 : 0) + Math.max(0, 10 - ci / 150)
            cricketCands.push({ rec: r, program: nn3.now, score: cscore })
          }
          cricketCands.sort(function (a, b) { return b.score - a.score })
          var bestCricket = cricketCands[0] || null
          if (bestCricket) return { say: 'Cricket: ' + (bestCricket.program ? bestCricket.program.title + ' ? ' : '') + bestCricket.rec.name + '. Play kar raha hoon...', options: [cpOpt('Play ' + bestCricket.rec.name, bestCricket.program ? bestCricket.program.title : 'Live cricket', { type: 'play', chId: bestCricket.rec.id })], play: bestCricket.rec.ch }
        }
        var genreMatches = [], gSeen = {}
        for (var gi = 0; gi < cpChannelRecords().length; gi++) {
          var gr = cpChannelRecords()[gi]
          if (gr.vod || cpIsBlocked(gr.ch)) continue
          var gm = false; for (var gg = 0; gg < genres.length; gg++) if (cpGenreMatch(gr, genres[gg], cpNowNext(gr).now)) { gm = true; break }
          if (!gm) continue
          if (gSeen[gr.id]) continue; gSeen[gr.id] = 1
          genreMatches.push(gr)
          if (genreMatches.length >= 6) break
        }
        if (genreMatches.length === 1) return { say: 'Playing ' + genreMatches[0].name + '…', options: [cpPlayOpt(genreMatches[0])], play: genreMatches[0].ch }
        if (genreMatches.length > 1) {
          return {
            say: genres.join('/') + ' ke liye ye channels hain — kaunsa play karun?',
            options: genreMatches.slice(0, 6).map(function (r) { var n = cpNowNext(r).now; return cpOpt('Play ' + r.name, n ? 'Now: ' + n.title : (cpRecGenres(r).join(', ') || 'Live TV'), { type: 'play', chId: r.id }) })
          }
        }
      }
      // fallback: channel/VOD search by tokens
      var all = cpChannelRecords(), matched = []
      for (var mi = 0; mi < all.length; mi++) {
        var mr = all[mi]; if (cpIsBlocked(mr.ch)) continue
        var ok = true, hits = 0
        if (!tokens.length) continue
        for (var ti = 0; ti < tokens.length; ti++) if (mr.norm.indexOf(tokens[ti]) >= 0) hits++
        if (hits) matched.push({ rec: mr, score: hits * 20 + (cpIsFav(mr) ? 5 : 0) + (mr.vod ? 1 : 3) })
      }
      matched.sort(function (a, b) { return b.score - a.score })
      if (matched.length) {
        if (matched.length === 1) return { say: 'Playing ' + matched[0].rec.name + '…', options: [cpPlayOpt(matched[0].rec)], play: matched[0].rec.ch }
        return { say: 'Ye options mile — kaunsa play karun?', options: matched.slice(0, CP_MAX_OPTIONS).map(function (m) { return cpPlayOpt(m.rec, cpRecGenres(m.rec).slice(0, 2).join(' · ') || (m.rec.vod ? 'VOD' : 'Live TV')) }) }
      }
    }

    // generic search fallback (channels + EPG)
    if (tokens.length) {
      var sr = cpRecForText(text)
      var sres = []
      if (sr && sr.rec) {
        sres.push(cpPlayOpt(sr.rec, 'Channel'))
        if (sr.rec.id !== cpCurrentChannel()?.id) {
          var nn4 = cpNowNext(sr.rec)
          if (nn4.next) sres.push(cpRemindOpt(sr.rec, nn4.next))
        }
      }
      var epgHits = []
      for (var ei = 0; ei < cpChannelRecords().length && epgHits.length < 5; ei++) {
        var er = cpChannelRecords()[ei]; if (er.vod || cpIsBlocked(er.ch)) continue
        var eprogs = cpPrograms(er), toksL = tokens
        for (var ej = 0; ej < eprogs.length && epgHits.length < 5; ej++) {
          var ep = eprogs[ej]; if (ep.end < Date.now()) continue
          var ehit = 0, ehay = cpNorm(ep.title || ''), erhay = cpNorm(er.name || '')
          for (var et = 0; et < toksL.length; et++) if (ehay.indexOf(toksL[et]) >= 0 || erhay.indexOf(toksL[et]) >= 0) ehit++
          if (ehit) { epgHits.push({ rec: er, program: ep }); break }
        }
      }
      for (var eh = 0; eh < epgHits.length; eh++) {
        var h = epgHits[eh]
        if (sres.length >= CP_MAX_OPTIONS) break
        if (h.program.start > Date.now()) sres.push(cpRemindOpt(h.rec, h.program))
        else sres.push(cpPlayOpt(h.rec, h.program.title + ' (now)'))
      }
      if (sres.length) return { say: '"' + text + '" ke liye ye mila:', options: sres.slice(0, CP_MAX_OPTIONS) }
    }

    return { unknown: true, say: '' }
  }

  /* ------------------------------------------------------------------ *
   *  Optional bring-your-own AI brain (Ollama or OpenAI-compatible)
   * ------------------------------------------------------------------ */
  function cpAiContext() {
    var cur = cpCurrentChannel()
    var lines = []
    if (cur) { var nn = cpNowNext(cur); lines.push('Current channel: ' + cur.name + (nn.now ? ' | now: ' + nn.now.title : '') + (nn.next ? ' | next: ' + nn.next.title + ' at ' + cpFmtTime(nn.next.start) : '')) }
    var recs = cpChannelRecords().filter(function (r) { return !r.vod && !cpIsBlocked(r.ch) }).slice(0, 220)
    lines.push('Channels (name | id): ' + recs.map(function (r) { return r.name + ' | ' + r.id }).join('; '))
    var fe = window.__luciferFreeEpg
    if (fe && typeof fe.data === 'function' && fe.data()) {
      var rows = []
      var now = Date.now()
      var sample = cpChannelRecords().slice(0, 80)
      for (var i = 0; i < sample.length && rows.length < 60; i++) {
        var n = cpNowNext(sample[i])
        if (n.now) rows.push(sample[i].name + ': ' + n.now.title + ' (' + cpFmtTime(n.now.start) + '-' + cpFmtTime(n.now.end) + ')')
      }
      if (rows.length) lines.push('Now playing (sample): ' + rows.join('; '))
    }
    return lines.join('\n')
  }
  function cpAiResolve(text) {
    var cfg = cpSettings()
    if (cfg.mode === 'local') return Promise.resolve(null)
    var sys = 'You are Lucifer Copilot inside a free IPTV app. Answer briefly in Hinglish (Latin script), max 2 short sentences. ' +
      'If the user wants to watch a channel, return action "play" and the exact channel name from the list. ' +
      'If they ask what is on TV/now/next, return action "guide". Otherwise action "none". ' +
      'Reply ONLY JSON: {"say":"...","action":"play|guide|search|none","channel":"exact channel name or empty","query":"search words or empty"}.\n' + cpAiContext()
    var body, url, headers
    if (cfg.mode === 'ollama') {
      url = String(cfg.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '') + '/api/chat'
      headers = { 'Content-Type': 'application/json' }
      body = JSON.stringify({ model: cfg.ollamaModel || 'llama3.2:1b', stream: false, format: 'json', messages: [{ role: 'system', content: sys }, { role: 'user', content: text }] })
    } else {
      if (!cfg.apiKey) return Promise.resolve({ say: 'Optional AI ke liye pehle Settings (⚙) me apni API key ya local Ollama choose karo. Free on-device Copilot bina key ke bhi kaam karta hai.' })
      url = cfg.apiUrl || 'https://api.openai.com/v1/chat/completions'
      headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey }
      body = JSON.stringify({ model: cfg.apiModel || 'gpt-4o-mini', temperature: 0.2, messages: [{ role: 'system', content: sys }, { role: 'user', content: text }] })
    }
    var ctl = null
    try { ctl = new AbortController() } catch (e) { ctl = null }
    var timer = setTimeout(function () { try { if (ctl) ctl.abort() } catch (e) { /* ignore */ } }, 25000)
    return fetch(url, { method: 'POST', headers: headers, body: body, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function (j) {
        clearTimeout(timer)
        var content = ''
        if (cfg.mode === 'ollama') content = (j && j.message && j.message.content) || ''
        else content = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || ''
        var out = null
        try { out = JSON.parse(String(content).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()) } catch (e) { out = { say: String(content || '').slice(0, 400), action: 'none' } }
        if (!out || typeof out !== 'object') out = { say: String(content || '').slice(0, 400), action: 'none' }
        return cpApplyAiResult(out)
      })
      .catch(function (e) {
        clearTimeout(timer)
        var msg = String((e && e.message) || e)
        if (/abort/i.test(msg)) msg = 'timeout'
        return { say: 'Optional AI jawab nahi de paya (' + msg + '). Free on-device Copilot se phir try karo — neeche suggestions available hain.', options: cpHelp().options.slice(0, 4), note: 'AI unavailable' }
      })
  }
  function cpApplyAiResult(out) {
    var action = String(out.action || 'none').toLowerCase()
    var say = String(out.say || '').trim()
    var opts = []
    if (action === 'play' && out.channel) {
      var rec = cpRecForText(String(out.channel))
      if (rec) return { say: say || ('Playing ' + rec.rec.name + '…'), options: [cpPlayOpt(rec.rec)], play: rec.rec.ch, ai: true }
    }
    if (action === 'search' && out.query) {
      var lr = cpResolveLocal(String(out.query))
      if (lr && !lr.unknown) { if (say) lr.say = say + '\n' + lr.say; lr.ai = true; return lr }
    }
    if (action === 'guide') return { say: say || 'TV Guide khol raha hoon…', options: [], nav: { type: 'guide' }, ai: true }
    return { say: say || 'Optional AI ne koi action nahi diya.', options: cpHelp().options.slice(0, 4), ai: true }
  }

  /* ------------------------------------------------------------------ *
   *  Action execution
   * ------------------------------------------------------------------ */
  function cpNotify(msg) {
    try {
      var old = document.getElementById('vsCpToast')
      if (old && old.parentNode) old.parentNode.removeChild(old)
      var t = cpEl('div', 'vs-cp-toast', String(msg || '').slice(0, 220))
      t.id = 'vsCpToast'; t.setAttribute('role', 'status')
      document.body.appendChild(t)
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t) }, 3600)
    } catch (e) { /* ignore */ }
  }
  function cpPlayChannel(ch) {
    if (!ch) return false
    try {
      var epg = window.__luciferEpg
      if (epg && typeof epg.openChannel === 'function' && epg.openChannel(ch, { force: true })) return true
    } catch (e) { /* ignore */ }
    try {
      var v = window.__v
      if (v && v.App && typeof v.App.go === 'function') {
        var recs = cpChannelRecords().filter(function (r) { return !r.vod }).map(function (r) { return r.ch })
        v.App.go('player', { id: ch.id, chs: recs, from: { name: 'home' } })
        return true
      }
    } catch (e) { /* ignore */ }
    return false
  }
  function cpRunAction(act, btn) {
    if (!act) return
    if (act.type === 'play') {
      var rec = cpById(act.chId)
      if (!rec) { cpNotify('Channel abhi available nahi hai'); return }
      if (cpIsBlocked(rec.ch)) { cpNotify(rec.name + ' parental lock me hai'); return }
      cpNotify('▶ ' + rec.name)
      cpClose(true)
      setTimeout(function () { cpPlayChannel(rec.ch) }, 180)
      return
    }
    if (act.type === 'remind') {
      var r = cpById(act.chId)
      if (!r) { cpNotify('Channel abhi available nahi hai'); return }
      var prog = act.program
      if (!prog || !prog.start || !prog.end) { cpNotify('Programme time missing'); return }
      try {
        var epg = window.__luciferEpg
        if (!epg || typeof epg.addReminder !== 'function') { cpNotify('Reminders are not available'); return }
        var ok = epg.addReminder(r.ch, prog)
        if (btn) { btn.classList.add('is-done'); btn.disabled = true; var lab = btn.querySelector('.vs-cp-opt-main'); if (lab) lab.textContent = '🔔 Reminder set'; }
        cpNotify(ok ? '🔔 Reminder set: ' + prog.title + ' · ' + cpFmtTime(prog.start) : 'Reminder already set ya time nikal gaya')
      } catch (e) { cpNotify('Reminder set nahi ho paya') }
      return
    }
    if (act.type === 'guide') { cpClose(true); setTimeout(function () { try { if (window.__luciferQuickGuide && typeof window.__luciferQuickGuide.open === 'function') window.__luciferQuickGuide.open({}) } catch (e) { /* ignore */ } }, 160); return }
    if (act.type === 'screen') { cpClose(true); setTimeout(function () { try { if (window.__v && window.__v.App && typeof window.__v.App.go === 'function') window.__v.App.go(act.screen, act.params) } catch (e) { /* ignore */ } }, 160); return }
    if (act.type === 'ask') { cpSubmit(act.text || ''); return }
    if (act.type === 'close') { cpClose(true); return }
  }

  /* ------------------------------------------------------------------ *
   *  UI
   * ------------------------------------------------------------------ */
  function cpEnsureStyle() {
    if (document.getElementById('vs-copilot-style')) return
    var st = document.createElement('style'); st.id = 'vs-copilot-style'
    st.textContent = [
      '.vs-cp-open{display:inline-flex;align-items:center;gap:8px}',
      '.vs-cp-open.pill{cursor:pointer}',
      '.vs-cp-backdrop{position:fixed;inset:0;z-index:99960;display:flex;align-items:center;justify-content:center;background:rgba(2,5,12,.72);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);padding:24px;box-sizing:border-box;font-family:inherit}',
      '.vs-cp-panel{width:94vw;max-width:1180px;max-height:90vh;display:flex;flex-direction:column;border-radius:24px;background:linear-gradient(160deg,rgba(20,25,40,.97),rgba(9,12,22,.98));border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 90px rgba(0,0,0,.55);color:#f2f5fb;overflow:hidden}',
      'html[data-vs-theme="light"] .vs-cp-panel{background:linear-gradient(160deg,rgba(248,250,255,.98),rgba(232,238,250,.98));color:#101627;border-color:rgba(10,20,40,.14)}',
      '.vs-cp-head{display:flex;align-items:center;gap:12px;padding:18px 22px;border-bottom:1px solid rgba(255,255,255,.09);flex:0 0 auto}',
      '.vs-cp-title{font-size:22px;font-weight:700;display:flex;align-items:center;gap:10px;white-space:nowrap}',
      '.vs-cp-title .vs-cp-spark{display:inline-flex;color:#8ab4ff}',
      '.vs-cp-badge{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;border:1px solid rgba(120,220,170,.35);background:rgba(40,180,110,.14);color:#8ef0bb;white-space:nowrap}',
      'html[data-vs-theme="light"] .vs-cp-badge{color:#0d6b3d;background:rgba(25,150,85,.12)}',
      '.vs-cp-headsp{flex:1}',
      '.vs-cp-hbtn{min-width:42px;height:42px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0 12px;font-size:14px}',
      '.vs-cp-hbtn:hover,.vs-cp-hbtn:focus,.vs-cp-hbtn.focus{outline:none;background:rgba(255,255,255,.96);color:#0b1020;border-color:transparent}',
      '.vs-cp-body{flex:1;overflow:auto;padding:18px 22px 8px;display:flex;flex-direction:column;gap:12px;min-height:120px}',
      '.vs-cp-chips{display:flex;flex-wrap:wrap;gap:8px;padding:10px 22px 4px;flex:0 0 auto}',
      '.vs-cp-chip{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit;border-radius:999px;padding:9px 14px;font-size:14px;cursor:pointer;white-space:nowrap}',
      '.vs-cp-chip:hover,.vs-cp-chip:focus,.vs-cp-chip.focus{outline:none;background:#8ab4ff;color:#081020;border-color:transparent}',
      'html[data-vs-theme="light"] .vs-cp-chip:hover,html[data-vs-theme="light"] .vs-cp-chip.focus{background:#1f6fe5;color:#fff}',
      '.vs-cp-msg{max-width:88%;padding:12px 16px;border-radius:18px;font-size:16px;line-height:1.45;white-space:pre-wrap;word-break:break-word}',
      '.vs-cp-msg.user{align-self:flex-end;background:linear-gradient(135deg,#3f7cff,#7b5cff);color:#fff;border-bottom-right-radius:6px}',
      '.vs-cp-msg.bot{align-self:flex-start;background:rgba(255,255,255,.075);border:1px solid rgba(255,255,255,.09);border-bottom-left-radius:6px}',
      'html[data-vs-theme="light"] .vs-cp-msg.bot{background:rgba(15,30,60,.06);border-color:rgba(15,30,60,.08)}',
      '.vs-cp-opts{display:flex;flex-direction:column;gap:8px;margin-top:4px;max-width:92%}',
      '.vs-cp-opt{display:flex;align-items:center;gap:12px;text-align:left;width:100%;border:1px solid rgba(255,255,255,.13);background:rgba(255,255,255,.05);color:inherit;border-radius:14px;padding:10px 14px;cursor:pointer}',
      '.vs-cp-opt:hover,.vs-cp-opt:focus,.vs-cp-opt.focus{outline:none;background:rgba(255,255,255,.95);color:#0b1020;border-color:transparent}',
      'html[data-vs-theme="light"] .vs-cp-opt:hover,html[data-vs-theme="light"] .vs-cp-opt.focus{background:#1f6fe5;color:#fff}',
      '.vs-cp-opt .vs-cp-ic{flex:0 0 auto;display:inline-flex;width:28px;height:28px;align-items:center;justify-content:center;border-radius:50%;background:rgba(138,180,255,.18)}',
      '.vs-cp-opt-main{font-size:15px;font-weight:600;line-height:1.25}',
      '.vs-cp-opt-sub{font-size:12.5px;opacity:.72;margin-top:2px;line-height:1.25}',
      '.vs-cp-opt.is-done{opacity:.65;cursor:default;background:rgba(50,190,120,.16)}',
      '.vs-cp-opt.is-done:hover,.vs-cp-opt.is-done.focus{background:rgba(50,190,120,.2);color:inherit}',
      '.vs-cp-opt.is-done .vs-cp-ic{background:rgba(50,190,120,.24)}',
      '.vs-cp-compose{flex:0 0 auto;padding:12px 22px 16px;border-top:1px solid rgba(255,255,255,.09);display:flex;flex-direction:column;gap:10px}',
      '.vs-cp-row{display:flex;gap:10px;align-items:center}',
      '.vs-cp-input{flex:1;min-width:0;height:48px;border-radius:14px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:inherit;padding:0 16px;font-size:16px;outline:none}',
      '.vs-cp-input:focus{border-color:#8ab4ff;box-shadow:0 0 0 3px rgba(138,180,255,.22)}',
      'html[data-vs-theme="light"] .vs-cp-input{background:rgba(255,255,255,.8);border-color:rgba(15,30,60,.18)}',
      '.vs-cp-btn{height:48px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:inherit;font-size:15px;font-weight:600;padding:0 16px;cursor:pointer;display:inline-flex;align-items:center;gap:8px;white-space:nowrap}',
      '.vs-cp-btn.primary{background:linear-gradient(135deg,#3f7cff,#7b5cff);border-color:transparent;color:#fff}',
      '.vs-cp-btn:hover,.vs-cp-btn:focus,.vs-cp-btn.focus{outline:none;background:#fff;color:#0b1020;border-color:transparent}',
      'html[data-vs-theme="light"] .vs-cp-btn:hover,html[data-vs-theme="light"] .vs-cp-btn:focus,html[data-vs-theme="light"] .vs-cp-btn.focus{background:#1f6fe5;color:#fff}',
      '.vs-cp-btn.listening{background:#ff5b6e;color:#fff;border-color:transparent}',
      '.vs-cp-btn.muted{opacity:.6}',
      '.vs-cp-osk{display:flex;flex-direction:column;gap:5px}',
      '.vs-cp-oskrow{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}',
      '.vs-cp-key{min-width:38px;height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.13);background:rgba(255,255,255,.07);color:inherit;font-size:15px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0 9px}',
      '.vs-cp-key:hover,.vs-cp-key:focus,.vs-cp-key.focus{outline:none;background:#8ab4ff;color:#081020}',
      '.vs-cp-key.wide{min-width:76px}',
      '.vs-cp-settings{position:absolute;inset:0;z-index:2;background:rgba(5,8,16,.94);padding:24px;overflow:auto;border-radius:24px}',
      'html[data-vs-theme="light"] .vs-cp-settings{background:rgba(248,250,255,.98)}',
      '.vs-cp-settings h3{margin:0 0 6px;font-size:20px}',
      '.vs-cp-settings p{margin:0 0 14px;font-size:14px;opacity:.8;line-height:1.4}',
      '.vs-cp-field{display:flex;flex-direction:column;gap:5px;margin-bottom:12px;max-width:680px}',
      '.vs-cp-field label{font-size:13px;font-weight:600;opacity:.85}',
      '.vs-cp-field input,.vs-cp-field select{height:42px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:inherit;padding:0 12px;font-size:15px}',
      'html[data-vs-theme="light"] .vs-cp-field input,html[data-vs-theme="light"] .vs-cp-field select{background:#fff;border-color:rgba(15,30,60,.2)}',
      '.vs-cp-save{margin-top:8px;display:flex;gap:10px}',
      '.vs-cp-toast{position:fixed;top:22px;left:50%;transform:translateX(-50%);z-index:99980;background:rgba(12,18,32,.96);color:#fff;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:10px 20px;font-size:15px;font-weight:600;box-shadow:0 12px 36px rgba(0,0,0,.4);max-width:80vw;text-align:center}',
      '.vs-cp-typing{opacity:.75;font-style:italic}',
      '@media (min-width:1500px){.vs-cp-panel{max-width:1380px}.vs-cp-msg{font-size:19px}.vs-cp-chip{font-size:16px;padding:10px 16px}.vs-cp-input,.vs-cp-btn{height:54px;font-size:17px}.vs-cp-opt-main{font-size:17px}.vs-cp-opt-sub{font-size:14px}.vs-cp-key{min-width:46px;height:44px;font-size:17px}}'
    ].join('\n')
    document.head.appendChild(st)
  }

  function cpBubble(role, text) {
    var b = cpEl('div', 'vs-cp-msg ' + role, text)
    if (cpState.log) { cpState.log.appendChild(b); try { cpState.log.scrollTop = cpState.log.scrollHeight } catch (e) { /* ignore */ } }
    return b
  }
  function cpAppendResult(res) {
    if (!res) return
    var bot = cpBubble('bot', res.say || '')
    if (res.detail) {
      var det = cpEl('div', 'vs-cp-opt-sub', '\n' + res.detail)
      det.style.whiteSpace = 'pre-wrap'; det.style.marginTop = '8px'; bot.appendChild(det)
    }
    if (res.options && res.options.length) {
      var wrap = cpEl('div', 'vs-cp-opts')
      res.options.forEach(function (o) {
        var btn = cpEl('button', 'vs-cp-opt'); btn.type = 'button'; btn.setAttribute('data-f', '')
        var ic = cpEl('span', 'vs-cp-ic'); ic.innerHTML = cpSvg(o.act && o.act.type === 'remind' ? CP_ICON.bell : CP_ICON.play, 16)
        var tx = cpEl('span'); var m = cpEl('div', 'vs-cp-opt-main', o.label || 'Option'); var s = cpEl('div', 'vs-cp-opt-sub', o.sub || ''); tx.appendChild(m); tx.appendChild(s)
        btn.appendChild(ic); btn.appendChild(tx)
        btn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpRunAction(o.act, btn) })
        wrap.appendChild(btn)
      })
      cpState.log.appendChild(wrap)
    }
    if (cpState.log) { try { cpState.log.scrollTop = cpState.log.scrollHeight } catch (e) { /* ignore */ } }
  }

  function cpSetBusy(on) { cpState.busy = !!on; var b = cpState.root && cpState.root.querySelector('#vsCpSend'); if (b) b.classList.toggle('muted', !!on) }

  function cpAskAsync(text, dryRun) {
    var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
    if (!t) return Promise.resolve(null)
    cpState.lastQuery = t
    cpState.recent.unshift(t); cpState.recent = cpState.recent.filter(function (x, i, a) { return a.indexOf(x) === i }).slice(0, 12)
    cpWriteJson(CP_HISTORY_KEY, cpState.recent)
    var forceAi = /^ai\b[\s:,]*/i.test(t)
    var clean = forceAi ? t.replace(/^ai\b[\s:,]*/i, '').trim() : t
    var local = cpResolveLocal(clean)
    if (forceAi || (local && local.unknown)) {
      var cfg = cpSettings()
      if (cfg.mode === 'local') {
        var help = cpHelp(forceAi ? 'Optional AI abhi off hai. Neeche ⚙ Settings me local Ollama ya apni API key choose kar sakte ho — free on-device Copilot bina AI ke bhi kaam karta hai.' : '')
        help.unknown = false
        if (!local || local.unknown) help.unknownText = clean
        return dryRun ? help : Promise.resolve(help)
      }
      return dryRun ? local : cpAiResolve(clean)
    }
    if (local && local.autoRemind) {
      var ar = local.autoRemind, saved = cpRunAutoRemind(ar)
      if (saved) { var ap = ar.program || {}; local.say = 'Reminder set: ' + (ap.title || 'Programme') + ' - ' + cpFmtDay(ap.start) + ' ' + cpFmtTime(ap.start); local.options = [] }
      local.autoRemind = null
    }
    return dryRun ? local : Promise.resolve(local)
  }
  function cpRunAutoRemind(ar) {
    try {
      if (!ar) return false
      var r = cpById(ar.chId); if (!r || !ar.program) return false
      if (window.__luciferEpg && typeof window.__luciferEpg.addReminder === 'function') return !!window.__luciferEpg.addReminder(r.ch, ar.program)
    } catch (e) { /* ignore */ }
    return false
  }

  function cpSubmit(text) {
    var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
    if (!t || cpState.busy) return
    if (cpState.input) cpState.input.value = ''
    cpBubble('user', t)
    cpSetBusy(true)
    var typing = cpBubble('bot typing', 'Soch raha hoon…')
    cpAskAsync(t, false).then(function (res) {
      try { if (typing && typing.parentNode) typing.parentNode.removeChild(typing) } catch (e) { /* ignore */ }
      cpSetBusy(false)
      if (!res) { cpAppendResult(cpHelp()); return }
      cpState.lastResult = res
      // For an auto-reminder confirmation, update label before rendering (reminder already saved in cpAskAsync)
      if (res.autoRemind) {
        var prog = res.autoRemind.program
        if (prog) res.say = '🔔 Reminder set: ' + prog.title + ' — ' + cpFmtDay(prog.start) + ' ' + cpFmtTime(prog.start)
        res.options = []
      }
      cpAppendResult(res)
      if (res.nav) cpRunAction(res.nav)
      if (res.play) { cpNotify('▶ ' + (res.play.name || 'Playing')); cpClose(true); setTimeout(function () { cpPlayChannel(res.play) }, 220) }
    }).catch(function (e) {
      try { if (typing && typing.parentNode) typing.parentNode.removeChild(typing) } catch (x) { /* ignore */ }
      cpSetBusy(false)
      cpAppendResult({ say: 'Kuch galat ho gaya: ' + String((e && e.message) || e) + '. Phir try karo.', options: cpHelp().options.slice(0, 3) })
    })
  }

  function cpStartVoice() {
    var btn = cpState.root && cpState.root.querySelector('#vsCpMic')
    if (btn && cpState.voiceActive) { try { if (cpState.recognition && cpState.recognition.stop) cpState.recognition.stop() } catch (e) { /* ignore */ } cpState.voiceActive = false; btn.classList.remove('listening'); return }
    if (window.AndroidTV && typeof window.AndroidTV.startVoiceSearch === 'function') {
      cpState.voiceActive = true; if (btn) { btn.classList.add('listening'); btn.textContent = '🎤 Sun raha hoon…' }
      cpNotify('🎤 Bolo… (Android TV voice)')
      try { window.AndroidTV.startVoiceSearch() } catch (e) { cpState.voiceActive = false; if (btn) { btn.classList.remove('listening'); btn.textContent = '🎤 Voice' } }
      return
    }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      cpNotify(isTV ? 'Is TV browser me mic nahi hai — Phone Remote me 🎤 Ask Copilot use karo, ya niche keyboard/buttons se type karo.' : 'Voice is not available here — type below, ya optional AI/Ollama use karo.')
      if (cpState.input) { try { cpState.input.focus() } catch (e) { /* ignore */ } }
      return
    }
    try {
      var rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = false; rec.maxAlternatives = 1
      cpState.recognition = rec; cpState.voiceActive = true
      if (btn) { btn.classList.add('listening'); btn.textContent = '🎤 Sun raha hoon…' }
      rec.onresult = function (ev) { var t = ''; try { t = String(ev.results[0][0].transcript || '').trim() } catch (e) { t = '' } if (t) { if (cpState.input) cpState.input.value = t; cpSubmit(t) } }
      rec.onerror = function (ev) { cpNotify('Voice error: ' + ((ev && ev.error) || 'unavailable') + ' — type karke try karo') }
      rec.onend = function () { cpState.voiceActive = false; if (btn) { btn.classList.remove('listening'); btn.textContent = '🎤 Voice' } }
      rec.start()
    } catch (e) { cpState.voiceActive = false; if (btn) { btn.classList.remove('listening'); btn.textContent = '🎤 Voice' }; cpNotify('Voice start nahi ho paya — type karke try karo') }
  }

  function cpBuildOsk() {
    var wrap = cpEl('div', 'vs-cp-osk'); wrap.id = 'vsCpOsk'
    var rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
    rows.forEach(function (r) {
      var row = cpEl('div', 'vs-cp-oskrow')
      r.split('').forEach(function (ch) {
        var k = cpEl('button', 'vs-cp-key', ch); k.type = 'button'; k.setAttribute('data-f', ''); k.setAttribute('aria-label', 'Type ' + ch)
        k.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpType(ch) })
        row.appendChild(k)
      })
      wrap.appendChild(row)
    })
    var row4 = cpEl('div', 'vs-cp-oskrow')
    ;[['1234567890', ''], ['Space', 'wide space'], ['Del', 'wide del'], ['Clear', 'wide clear']].forEach(function (pair) { })
    ;[['1', ''], ['2', ''], ['3', ''], ['4', ''], ['5', ''], ['6', ''], ['7', ''], ['8', ''], ['9', ''], ['0', '']].forEach(function (pair) {
      var k = cpEl('button', 'vs-cp-key', pair[0]); k.type = 'button'; k.setAttribute('data-f', ''); k.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpType(pair[0]) }); row4.appendChild(k)
    })
    wrap.appendChild(row4)
    var row5 = cpEl('div', 'vs-cp-oskrow')
    ;[['Space', 'wide space'], ['Del', 'wide del'], ['Clear', 'wide clear']].forEach(function (pair) {
      var k = cpEl('button', 'vs-cp-key ' + pair[1], pair[0]); k.type = 'button'; k.setAttribute('data-f', '')
      k.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); if (pair[0] === 'Space') cpType(' '); else if (pair[0] === 'Del') cpBackspace(); else if (cpState.input) cpState.input.value = '' })
      row5.appendChild(k)
    })
    wrap.appendChild(row5)
    return wrap
  }
  function cpType(ch) { if (!cpState.input) return; if (cpState.input.value.length >= 90) return; cpState.input.value += ch; try { cpState.input.focus() } catch (e) { /* ignore */ } }
  function cpBackspace() { if (!cpState.input) return; cpState.input.value = cpState.input.value.slice(0, -1); try { cpState.input.focus() } catch (e) { /* ignore */ } }

  function cpBuildPanel() {
    cpEnsureStyle()
    var bg = cpEl('div', 'vs-cp-backdrop'); bg.id = 'vsCopilot'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-modal', 'true'); bg.setAttribute('aria-label', 'Lucifer Copilot')
    var panel = cpEl('div', 'vs-cp-panel')
    var head = cpEl('div', 'vs-cp-head')
    var title = cpEl('div', 'vs-cp-title'); var sp = cpEl('span', 'vs-cp-spark'); sp.innerHTML = cpSvg(CP_ICON.spark, 26); title.appendChild(sp); title.appendChild(document.createTextNode('Lucifer Copilot'))
    head.appendChild(title)
    head.appendChild(cpEl('span', 'vs-cp-badge', 'Free · On-device'))
    head.appendChild(cpEl('div', 'vs-cp-headsp'))
    var setBtn = cpEl('button', 'vs-cp-hbtn'); setBtn.type = 'button'; setBtn.id = 'vsCpSettingsBtn'; setBtn.setAttribute('data-f', ''); setBtn.setAttribute('aria-label', 'Copilot settings'); setBtn.setAttribute('title', 'Optional AI brain (Ollama / BYO key)'); setBtn.innerHTML = cpSvg(CP_ICON.gear, 22)
    setBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpShowSettings() })
    var closeBtn = cpEl('button', 'vs-cp-hbtn'); closeBtn.type = 'button'; closeBtn.id = 'vsCpClose'; closeBtn.setAttribute('data-f', ''); closeBtn.setAttribute('aria-label', 'Close Copilot'); closeBtn.innerHTML = cpSvg(CP_ICON.close, 22)
    closeBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpClose(true) })
    head.appendChild(setBtn); head.appendChild(closeBtn)
    panel.appendChild(head)
    var chips = cpEl('div', 'vs-cp-chips'); chips.id = 'vsCpChips'
    ;[['Cricket lagao', 'cricket lagao'], ['Aaj raat 9 baje movie', 'aaj raat 9 baje kya movie hai'], ['Cartoon dikhao', 'bacchon ke liye cartoon dikhao'], ['Abhi kya chal raha hai?', 'abhi kya chal raha hai'], ['Next programme', 'next programme kya hai'], ['Guide kholo', 'guide kholo']].forEach(function (c) {
      var ch = cpEl('button', 'vs-cp-chip', c[0]); ch.type = 'button'; ch.setAttribute('data-f', '')
      ch.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpSubmit(c[1]) })
      chips.appendChild(ch)
    })
    panel.appendChild(chips)
    var log = cpEl('div', 'vs-cp-body'); log.id = 'vsCpLog'; log.setAttribute('aria-live', 'polite')
    panel.appendChild(log)
    var compose = cpEl('div', 'vs-cp-compose')
    var row = cpEl('div', 'vs-cp-row')
    var inp = cpEl('input', 'vs-cp-input'); inp.id = 'vsCpInput'; inp.type = 'text'; inp.maxLength = 120; inp.autocomplete = 'off'; inp.spellcheck = false; inp.placeholder = isTV ? 'Ask in Hinglish… (mic / keyboard / remote)' : 'Ask in Hinglish or English… (e.g. cricket lagao)'
    inp.setAttribute('aria-label', 'Ask Lucifer Copilot')
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); cpSubmit(inp.value) } else ev.stopPropagation() })
    row.appendChild(inp)
    var mic = cpEl('button', 'vs-cp-btn'); mic.type = 'button'; mic.id = 'vsCpMic'; mic.setAttribute('data-f', ''); mic.setAttribute('aria-label', 'Voice input'); mic.innerHTML = cpSvg(CP_ICON.mic, 20) + '<span>Voice</span>'
    mic.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpStartVoice() })
    row.appendChild(mic)
    var send = cpEl('button', 'vs-cp-btn primary'); send.type = 'button'; send.id = 'vsCpSend'; send.setAttribute('data-f', ''); send.setAttribute('aria-label', 'Ask Copilot'); send.innerHTML = cpSvg(CP_ICON.send, 18) + '<span>Ask</span>'
    send.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpSubmit(inp.value) })
    row.appendChild(send)
    compose.appendChild(row)
    if (isTV) compose.appendChild(cpBuildOsk())
    panel.appendChild(compose)
    bg.appendChild(panel)
    cpState.root = bg; cpState.log = log; cpState.input = inp
    bg.addEventListener('click', function (ev) { if (ev.target === bg) cpClose(true) })
    return bg
  }

  function cpSettingsField(label, inputEl) { var f = cpEl('div', 'vs-cp-field'); var l = cpEl('label', '', label); f.appendChild(l); f.appendChild(inputEl); return f }
  function cpShowSettings() {
    if (!cpState.root) return
    var panel = cpState.root.querySelector('.vs-cp-panel'); if (!panel) return
    var old = panel.querySelector('.vs-cp-settings'); if (old) old.parentNode.removeChild(old)
    var cfg = cpSettings()
    var box = cpEl('div', 'vs-cp-settings')
    var h = cpEl('h3', '', 'Copilot brain settings'); box.appendChild(h)
    box.appendChild(cpEl('p', '', 'Core Copilot is 100% free and on-device — no account, no key, no cost. Optional deeper AI is bring-your-own: a local Ollama server (free) or your own OpenAI-compatible API key. Nothing is ever required.'))
    var sel = cpEl('select'); [['local', 'Local intent engine (free, default — no key needed)'], ['ollama', 'Ollama on this PC (free, local)'], ['openai', 'OpenAI-compatible API (bring your own key)']].forEach(function (o) { var op = cpEl('option', '', o[1]); op.value = o[0]; if (cfg.mode === o[0]) op.selected = true; sel.appendChild(op) })
    box.appendChild(cpSettingsField('Brain', sel))
    var oUrl = cpEl('input'); oUrl.type = 'text'; oUrl.value = cfg.ollamaUrl; oUrl.placeholder = 'http://127.0.0.1:11434'
    var oModel = cpEl('input'); oModel.type = 'text'; oModel.value = cfg.ollamaModel; oModel.placeholder = 'llama3.2:1b'
    var aUrl = cpEl('input'); aUrl.type = 'text'; aUrl.value = cfg.apiUrl; aUrl.placeholder = 'https://api.openai.com/v1/chat/completions'
    var aKey = cpEl('input'); aKey.type = 'password'; aKey.value = cfg.apiKey; aKey.placeholder = 'sk-… (stored only on this device)'; aKey.autocomplete = 'off'
    var aModel = cpEl('input'); aModel.type = 'text'; aModel.value = cfg.apiModel; aModel.placeholder = 'gpt-4o-mini'
    ;[['Ollama URL', oUrl], ['Ollama model', oModel], ['API URL', aUrl], ['API key', aKey], ['API model', aModel]].forEach(function (p) { box.appendChild(cpSettingsField(p[0], p[1])) })
    function sync() {
      var oll = sel.value === 'ollama', api = sel.value === 'openai'
      ;[oUrl, oModel].forEach(function (el) { el.disabled = !oll; el.parentNode.style.opacity = oll ? '1' : '.45' })
      ;[aUrl, aKey, aModel].forEach(function (el) { el.disabled = !api; el.parentNode.style.opacity = api ? '1' : '.45' })
    }
    sel.addEventListener('change', sync); sync()
    var sb = cpEl('div', 'vs-cp-save')
    var save = cpEl('button', 'vs-cp-btn primary', 'Save'); save.type = 'button'; save.setAttribute('data-f', '')
    save.addEventListener('click', function () { cpSaveSettings({ mode: sel.value, ollamaUrl: oUrl.value.trim() || 'http://127.0.0.1:11434', ollamaModel: oModel.value.trim() || 'llama3.2:1b', apiUrl: aUrl.value.trim() || 'https://api.openai.com/v1/chat/completions', apiKey: aKey.value.trim(), apiModel: aModel.value.trim() || 'gpt-4o-mini' }); cpNotify(sel.value === 'local' ? 'Copilot brain: Local (free)' : sel.value === 'ollama' ? 'Copilot brain: Ollama (local)' : 'Copilot brain: BYO API'); box.parentNode.removeChild(box) })
    var cancel = cpEl('button', 'vs-cp-btn', 'Close'); cancel.type = 'button'; cancel.setAttribute('data-f', ''); cancel.addEventListener('click', function () { box.parentNode.removeChild(box) })
    sb.appendChild(save); sb.appendChild(cancel); box.appendChild(sb)
    panel.style.position = 'relative'; panel.appendChild(box)
    var first = box.querySelector('select'); if (isTV && first) { try { if (window.__v && window.__v.focus) window.__v.focus(first) } catch (e) { /* ignore */ } }
  }

  function cpInjectEntries() {
    try {
      var nav = document.querySelector('.header .nav')
      if (nav && !nav.querySelector('.vs-cp-navpill')) {
        var pill = document.createElement('div'); pill.className = 'pill icon vs-cp-navpill'; pill.setAttribute('data-f', ''); pill.setAttribute('role', 'button'); pill.setAttribute('title', 'Ask Lucifer Copilot'); pill.setAttribute('aria-label', 'Ask Lucifer Copilot'); pill.innerHTML = cpSvg(CP_ICON.spark, 24)
        pill.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpOpen() })
        var searchPill = nav.querySelector('[data-tab="search"]'); if (searchPill && searchPill.parentNode === nav) nav.insertBefore(pill, searchPill.nextSibling); else nav.insertBefore(pill, nav.firstChild)
      }
      var qwrap = document.querySelector('.vs-search-screen .vs-sc-qwrap')
      if (qwrap && !qwrap.querySelector('#vsCpSearchBtn')) {
        var b = document.createElement('div'); b.id = 'vsCpSearchBtn'; b.className = 'vs-sc-kbbtn vs-cp-open'; b.setAttribute('data-f', ''); b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); b.setAttribute('title', 'Ask Lucifer Copilot'); b.setAttribute('aria-label', 'Ask Lucifer Copilot'); b.textContent = '✦ Copilot'
        b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); cpOpen() })
        var voice = qwrap.querySelector('#vsScVoice'); if (voice && voice.parentNode === qwrap) qwrap.insertBefore(b, voice); else qwrap.appendChild(b)
      }
    } catch (e) { /* ignore */ }
  }
  function cpOpen(prefill) {
    cpInjectEntries()
    if (cpState.open) { if (prefill && cpState.input) { cpState.input.value = prefill; try { cpState.input.focus() } catch (e) { /* ignore */ } } return }
    cpState.open = true
    cpState.recent = cpReadJson(CP_HISTORY_KEY, []); if (!Array.isArray(cpState.recent)) cpState.recent = []
    var bg = cpBuildPanel(); (document.getElementById('app') || document.body).appendChild(bg)
    try { if (window.__luciferSourceApi && typeof window.__luciferSourceApi.scope === 'function') window.__luciferSourceApi.scope(bg) } catch (e) { /* ignore */ }
    cpBubble('bot', 'Namaste! Main Lucifer Copilot hoon — free aur on-device. Hinglish/English me poochho: "cricket lagao", "aaj raat 9 baje movie", "cartoon dikhao", "abhi kya chal raha hai", ya "next programme".')
    if (cpState.recent.length) {
      var bot = cpBubble('bot', 'Recent queries:')
      var chips2 = cpEl('div', 'vs-cp-chips'); chips2.style.padding = '0'
      cpState.recent.slice(0, 5).forEach(function (q) { var ch = cpEl('button', 'vs-cp-chip', q); ch.type = 'button'; ch.setAttribute('data-f', ''); ch.addEventListener('click', function (ev) { ev.preventDefault(); cpSubmit(q) }); chips2.appendChild(ch) })
      bot.appendChild(chips2)
    }
    if (prefill && cpState.input) cpState.input.value = prefill
    setTimeout(function () {
      if (!cpState.root) return
      if (!isTV && cpState.input) { try { cpState.input.focus() } catch (e) { /* ignore */ } }
      else if (window.__v && typeof window.__v.focus === 'function') { try { var first = cpState.root.querySelector('#vsCpChips .vs-cp-chip') || cpState.root.querySelector('[data-f]'); if (first) window.__v.focus(first) } catch (e) { /* ignore */ } }
    }, 60)
    if (prefill) cpSubmit(prefill)
  }
  function cpClose(silent) {
    if (!cpState.open) return
    cpState.open = false
    try { if (cpState.recognition && cpState.recognition.stop) cpState.recognition.stop() } catch (e) { /* ignore */ }
    if (cpState.root && cpState.root.parentNode) cpState.root.parentNode.removeChild(cpState.root)
    cpState.root = null; cpState.log = null; cpState.input = null; cpState.voiceActive = false
    try { var api = window.__luciferSourceApi; var screen = document.querySelector('.screen') || document.getElementById('app'); if (api && typeof api.scope === 'function' && screen) api.scope(screen) } catch (e) { /* ignore */ }
    if (!silent) cpNotify('Copilot closed')
  }

  /* Global keys: Back/Escape closes; Ctrl+Shift+K opens (desktop). Also restore focus correctly. */
  window.addEventListener('keydown', function (ev) {
    if (!cpState.open) {
      if (!isTV && (ev.ctrlKey || ev.metaKey) && ev.shiftKey && String(ev.key || '').toLowerCase() === 'k') { ev.preventDefault(); ev.stopPropagation(); cpOpen() }
      return
    }
    // Some Home overlays periodically restore the global focus scope; re-scope the virtual focus engine to our dialog before every remote key so D-pad stays inside Copilot.
    try { if (cpState.root && window.__luciferSourceApi && typeof window.__luciferSourceApi.scope === 'function') window.__luciferSourceApi.scope(cpState.root) } catch (e) { /* ignore */ }
    var t = ev.target
    var editable = !!(t && t.closest && t.closest('input,textarea,select'))
    var kc = Number(ev.keyCode || ev.which || 0)
    if (String(ev.key || '') === 'Escape' || kc === 27 || kc === 461 || kc === 10009 || String(ev.key || '') === 'GoBack' || String(ev.key || '') === 'BrowserBack') {
      ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation(); cpClose(true); return
    }
  }, true)
  window.addEventListener('keyup', function (ev) { if (cpState.open) { var kc = Number(ev.keyCode || ev.which || 0); if (kc === 461 || kc === 10009 || ev.key === 'Escape') { ev.stopImmediatePropagation(); ev.stopPropagation() } } }, true)

  /* Phone remote + Android TV voice bridge into Copilot */
  var cpPrevVoiceResult = window.__luciferVoiceResult
  window.__luciferVoiceResult = function (text) {
    var t = String(text == null ? '' : text).trim()
    if (!t) return
    if (cpState.open) { if (cpState.input) cpState.input.value = t; cpSubmit(t); return }
    if (cpPrevVoiceResult) { try { return cpPrevVoiceResult(text) } catch (e) { /* ignore */ } }
  }
  // Listen for AndroidTV voice result if another wrapper sits on top later.
  try {
    if (window.AndroidTV && typeof window.AndroidTV.startVoiceSearch === 'function') {
      var origStart = window.AndroidTV.startVoiceSearch
      if (!origStart.__cpWrapped) {
        window.AndroidTV.startVoiceSearch = function () {
          if (!cpState.open) return origStart.apply(this, arguments)
          cpState.voiceActive = true
          return origStart.apply(this, arguments)
        }
        window.AndroidTV.startVoiceSearch.__cpWrapped = true
      }
    }
  } catch (e) { /* ignore */ }

  function cpObserve() {
    cpInjectEntries()
    try {
      var mo = new MutationObserver(function () { cpInjectEntries() })
      mo.observe(document.documentElement || document.body, { childList: true, subtree: true })
    } catch (e) { /* ignore */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { cpEnsureStyle(); cpObserve() }); else { cpEnsureStyle(); cpObserve() }

  window.__luciferCopilot = {
    open: cpOpen, close: cpClose, isOpen: function () { return !!cpState.open }, submit: cpSubmit,
    ask: function (text, opts) { return cpAskAsync(text, !!(opts && opts.dryRun)) },
    resolve: cpResolveLocal, parseTime: cpParseTime, channels: function () { return cpChannelRecords(true).map(function (r) { return { id: r.id, name: r.name, epg: !!cpEpgKey(r) } }) },
    settings: cpSettings, saveSettings: function (s) { cpSaveSettings(Object.assign(cpSettings(), s || {})) },
    askFromRemote: function (text) { cpOpen(); if (text) cpSubmit(String(text)); return true },
    _test: { state: function () { return cpState }, channels: cpChannelRecords, scanAt: cpScanAt, resolve: cpResolveLocal, playChannel: cpPlayChannel, runAction: cpRunAction, aiResolve: cpAiResolve },
  }
})();
/* LUCIFER_COPILOT_END */
