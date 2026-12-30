/* ------------------------------------------------------------------ *
 *  Next-Gen Extra — Language Plus (Hindi + Hinglish)
 *  Hinglish (Roman Hindi) language layer + expanded Hindi labels for
 *  Quick Guide, Settings rows and Next-Gen panels. Delegates Hindi to
 *  the existing Family i18n engine and adds live DOM translation.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferLangPlus) return
  var KEY = 'lucifer.ng.langplus'
  var LANGS = [{ id: 'en', label: 'English', native: 'English' }, { id: 'hi', label: 'Hindi', native: 'हिन्दी' }, { id: 'hinglish', label: 'Hinglish', native: 'Hinglish (Roman)' }]
  var DICT = {
    hinglish: {
      'Clear All': 'Sab clear', 'Most Popular': 'Sabse popular', 'For You': 'Aapke liye', 'Jump to Now': 'Abhi par jao', 'Languages': 'Bhasha', 'Categories': 'Categories', 'Day': 'Din',
      'Legend': 'Legend', 'Remote Keys': 'Remote Keys', 'Today': 'Aaj', 'Tomorrow': 'Kal', 'Watch Live': 'Live dekho', 'Loading channels…': 'Channels load ho rahe hain…',
      'No channels match these filters.': 'In filters se koi channel match nahi hua.', 'Search': 'Khoj', 'Reminders': 'Reminders', 'Prime Time': 'Prime Time', 'Add to Multiview': 'Multiview me add karo',
      'Home': 'Home', 'Guide': 'Guide', 'Favourites': 'Pasandida', 'Settings': 'Settings', 'Free TV': 'Free TV',
      'Next-Gen Suite': 'Next-Gen Suite', 'Next-Gen Tools': 'Next-Gen Tools', 'Smart EPG 2.0': 'Smart EPG 2.0', 'Watch Party 3.0': 'Watch Party 3.0',
      'Home Personalization 2.0': 'Home Personalization 2.0', 'Universal Search 4.0': 'Universal Search 4.0', 'Source Health 2.0': 'Source Health 2.0',
      'Multiview 2.0': 'Multiview 2.0', 'Backup & Sync 2.0': 'Backup & Sync 2.0', 'Parental & Profiles 2.0': 'Parental & Profiles 2.0',
      'TV / Phone Continuity 2.0': 'TV / Phone Continuity 2.0', 'DVR 2.0 (Allowed Streams)': 'DVR 2.0 (Allowed Streams)', 'Low-RAM / Fast Boot Mode': 'Low-RAM / Fast Boot Mode',
      'Subtitle & Playback Pro': 'Subtitle & Playback Pro', 'Diagnostics 2.0': 'Diagnostics 2.0', 'Language & Hinglish': 'Bhasha & Hinglish', 'Copilot+ Planner': 'Copilot+ Planner', 'Security Scanner': 'Security Scanner',
      'Next-Gen Suite':'Next-Gen Suite', 'Accessibility & Tools': 'Accessibility & Tools',
    },
    hi: {
      'Clear All': 'सभी हटाएँ', 'Most Popular': 'सबसे लोकप्रिय', 'For You': 'आपके लिए', 'Jump to Now': 'अभी पर जाएँ', 'Languages': 'भाषाएँ', 'Categories': 'श्रेणियाँ', 'Day': 'दिन',
      'Legend': 'संकेत', 'Remote Keys': 'रिमोट कुंजियाँ', 'Today': 'आज', 'Tomorrow': 'कल', 'Watch Live': 'लाइव देखें', 'Loading channels…': 'चैनल लोड हो रहे हैं…',
      'No channels match these filters.': 'इन फ़िल्टर से कोई चैनल मेल नहीं खाया।', 'Search': 'खोज', 'Reminders': 'रिमाइंडर', 'Prime Time': 'प्राइम टाइम', 'Add to Multiview': 'मल्टीव्यू में जोड़ें',
      'Home': 'होम', 'Guide': 'गाइड', 'Favourites': 'पसंदीदा', 'Settings': 'सेटिंग्स', 'Free TV': 'फ्री टीवी',
      'Next-Gen Suite': 'नेक्स्ट-जेन सुइट', 'Next-Gen Tools': 'नेक्स्ट-जेन टूल्स', 'Smart EPG 2.0': 'स्मार्ट ईपीजी 2.0', 'Watch Party 3.0': 'वॉच पार्टी 3.0',
      'Home Personalization 2.0': 'होम पर्सनलाइज़ेशन 2.0', 'Universal Search 4.0': 'यूनिवर्सल सर्च 4.0', 'Source Health 2.0': 'सोर्स हेल्थ 2.0', 'Multiview 2.0': 'मल्टीव्यू 2.0',
      'Backup & Sync 2.0': 'बैकअप और सिंक 2.0', 'Parental & Profiles 2.0': 'पैरेंटल और प्रोफ़ाइल 2.0', 'TV / Phone Continuity 2.0': 'टीवी / फ़ोन कंटीन्युइटी 2.0',
      'DVR 2.0 (Allowed Streams)': 'डीवीआर 2.0 (अनुमत स्ट्रीम)', 'Low-RAM / Fast Boot Mode': 'लो-रैम / फास्ट बूट मोड', 'Subtitle & Playback Pro': 'सबटाइटल और प्लेबैक प्रो',
      'Diagnostics 2.0': 'डायग्नोस्टिक्स 2.0', 'Language & Hinglish': 'भाषा और हिंग्लिश', 'Copilot+ Planner': 'कोपायलट+ प्लानर', 'Security Scanner': 'सिक्योरिटी स्कैनर', 'Accessibility & Tools': 'एक्सेसिबिलिटी और टूल्स',
    },
  }
  var lang = 'en'; try { var saved = localStorage.getItem(KEY); if (LANGS.some(function (l) { return l.id === saved })) lang = saved } catch (e) { }
  var stats = { switches: 0, translated: 0, scans: 0, lastScanAt: 0 }
  function save() { try { localStorage.setItem(KEY, lang) } catch (e) { } }
  function dict() { return DICT[lang] || null }
  function t(key, fallback) { var d = dict(); if (d && d[key]) return d[key]; return fallback || key }
  NG.translator = function (key) { var d = dict(); return d && d[key] ? d[key] : '' }
  function baseI18n() { return window.__luciferI18n || null }
  function setLang(id) {
    if (!LANGS.some(function (l) { return l.id === id })) return false
    lang = id; save(); stats.switches++; applyLangClass()
    try { var b = baseI18n(); if (b && typeof b.setLang === 'function') { if (id === 'hi') b.setLang('hi'); else if (b.lang && b.lang() === 'hi') b.setLang('en') } } catch (e) { }
    // translated DOM currently holds old language: reload-on-settings not required; apply() overwrites only keys of new language.
    return true
  }
  function applyLangClass() { try { document.documentElement.setAttribute('data-ng-lang', lang) } catch (e) { } }
  var SKIP_TAG = /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/
  function translateText(trimmed) {
    var cur = lang === 'en' ? null : dict()
    if (cur && cur[trimmed]) return cur[trimmed]
    // Reverse lookup from any language (so switching Hinglish→Hindi/English restores known labels)
    var langIds = Object.keys(DICT)
    for (var li = 0; li < langIds.length; li++) {
      var d = DICT[langIds[li]]
      for (var key in d) if (d[key] === trimmed) return cur ? (cur[key] || key) : key
    }
    return null
  }
  function walk(node, d, count) {
    if (!node) return count
    if (node.nodeType === 3) {
      var raw = node.nodeValue || '', trimmed = raw.trim(); if (!trimmed) return count
      var rep = translateText(trimmed); if (rep && rep !== trimmed) { node.nodeValue = raw.replace(trimmed, rep); count++ }
      return count
    }
    if (node.nodeType !== 1) return count
    var tag = String(node.tagName || '').toUpperCase(); if (SKIP_TAG.test(tag)) return count
    for (var c = node.firstChild; c; c = c.nextSibling) count = walk(c, d, count)
    return count
  }
  function apply() {
    applyLangClass(); stats.scans++; stats.lastScanAt = Date.now()
    var count = 0, roots = document.querySelectorAll('.vs-qg, .vs-ng-card, .set-main, .header .nav')
    for (var i = 0; i < roots.length; i++) count = walk(roots[i], dict(), count)
    stats.translated += count; return count
  }
  NG.onTick(function () { try { if (lang !== 'en' && Date.now() - stats.lastScanAt > 900) apply() } catch (e) { } })
  applyLangClass()

  NG.definePanel('langplus', {
    kicker: 'LUCIFER ASTRAX · LANGUAGE & HINGLISH', width: '900px', title: 'Language & Hinglish',
    lead: 'Hindi aur Hinglish (Roman Hindi) labels Quick Guide, Settings aur Next-Gen panels me. Hindi base Family i18n engine se judi hai.',
    tabs: function () { return [['lang', '🌐 Language']] },
    body: function (host) {
      host.appendChild(NG.el('div', 'vs-ng-note', 'Language chunein — turant Quick Guide aur open panels par apply hota hai (English / हिन्दी / Hinglish).'))
      LANGS.forEach(function (l) {
        var row = NG.el('div', 'vs-ng-row'); var txt = NG.el('div', 'txt'); txt.appendChild(NG.el('div', 't', l.native + (lang === l.id ? ' ✓' : ''))); txt.appendChild(NG.el('div', 'd', l.id === 'hinglish' ? 'Roman Hindi labels — “Sab clear”, “Abhi par jao”, “Bhasha”' : (l.id === 'hi' ? 'हिन्दी अनुवाद — base i18n + Next-Gen labels' : 'Default English labels'))); row.appendChild(txt)
        var btn = NG.button(lang === l.id ? 'Active' : 'Use', lang === l.id ? '' : 'pri', function () { setLang(l.id); apply(); NG.toast('Language: ' + l.native); NG.refreshPanel() }); row.appendChild(btn); host.appendChild(row)
      })
      host.appendChild(NG.statGrid([['Current language', (LANGS.filter(function (l) { return l.id === lang })[0] || {}).native || lang], ['Base i18n', (function () { try { return baseI18n().lang() } catch (e) { return '—' } })()], ['Strings translated', String(stats.translated)], ['Scans', String(stats.scans)]]))
      host.appendChild(NG.el('div', 'vs-ng-note', 'Note: Hindi regional languages (Marathi, Tamil, Telugu, Bengali) base Family settings me pehle se available hain; ye panel unke saath English/Hindi/Hinglish quick switching deta hai.'))
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })

  NG.addSettingsRow({ id: 'langplus', label: 'Language & Hinglish', desc: 'Hindi + Hinglish (Roman) labels for Quick Guide, Settings and Next-Gen panels', value: (LANGS.filter(function (l) { return l.id === lang })[0] || {}).native || 'English', open: function () { NG.openPanel('langplus') } })
  NG.register('langplus', { id: 'langplus', title: 'Language & Hinglish', tag: 'LANG', desc: 'Hindi + Hinglish labels live across Quick Guide, Settings rows and Next-Gen panels.', panel: 'langplus', order: 85 })
  NG.refreshHubRow()
  window.__luciferLangPlus = {
    open: function () { return NG.openPanel('langplus') }, langs: function () { return LANGS.slice() }, lang: function () { return lang }, setLang: setLang, t: t, apply: apply, translate: function (text) { var d = dict(); return d && d[text] ? d[text] : text },
    state: function () { return { lang: lang, base: (function () { try { return baseI18n().lang() } catch (e) { return '' } })(), stats: Object.assign({}, stats), keys: Object.keys(DICT[lang] || {}).length } },
    _test: { DICT: DICT, walk: walk },
  }
})();
