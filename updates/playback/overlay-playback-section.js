/* ------------------------------------------------------------------ *
 *  Playback Polish (Windows desktop / LG webOS / Samsung Tizen / Android TV web)
 *  - Quality selector: Auto / 1080p / 720p / 480p
 *  - Audio track & language selector
 *  - Subtitles (Off / Auto / tracks) for HLS, DASH and native video
 *  - Aspect ratio: Fit / Fill / Zoom / 16:9 / 4:3
 *  - Auto-reconnect on network drop + configurable buffer size
 *  - Sleep timer
 *  - VOD resume / Continue watching row on Home
 * ------------------------------------------------------------------ */
const PB_PREFS_KEY = 'vistaar.desktop.playback.v1'
const PB_RESUME_KEY = 'vistaar.desktop.playback.resume.v1'
const PB_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
const PB_SUB_STYLE_DEFAULT = {
  font: 'Default', size: 28, bold: false,
  color: '#ffffff', textOpacity: 100,
  bgColor: '#000000', bgOpacity: 65,
  outline: true, outlineColor: '#000000', outlineOpacity: 100,
  shadow: false, bottomOffset: 36, delayMs: 0,
}
function pbNormSubStyle(raw) {
  const out = Object.assign({}, PB_SUB_STYLE_DEFAULT)
  if (!raw || typeof raw !== 'object') return out
  if (typeof raw.font === 'string' && /^(Default|Sans Serif|Serif|Monospace|Rounded)$/.test(raw.font)) out.font = raw.font
  const size = Math.round(Number(raw.size)); if (Number.isFinite(size)) out.size = Math.max(14, Math.min(96, size))
  if (typeof raw.bold === 'boolean') out.bold = raw.bold
  if (/^#[0-9a-fA-F]{6}$/.test(String(raw.color || ''))) out.color = String(raw.color).toLowerCase()
  if (/^#[0-9a-fA-F]{6}$/.test(String(raw.bgColor || ''))) out.bgColor = String(raw.bgColor).toLowerCase()
  if (/^#[0-9a-fA-F]{6}$/.test(String(raw.outlineColor || ''))) out.outlineColor = String(raw.outlineColor).toLowerCase()
  const pct = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : d }
  out.textOpacity = pct(raw.textOpacity, out.textOpacity)
  out.bgOpacity = pct(raw.bgOpacity, out.bgOpacity)
  out.outlineOpacity = pct(raw.outlineOpacity, out.outlineOpacity)
  out.bottomOffset = pct(raw.bottomOffset, out.bottomOffset)
  if (typeof raw.outline === 'boolean') out.outline = raw.outline
  if (typeof raw.shadow === 'boolean') out.shadow = raw.shadow
  const delay = Math.round(Number(raw.delayMs) / 10) * 10
  if (Number.isFinite(delay)) out.delayMs = Math.max(-10000, Math.min(10000, delay))
  return out
}
const PB_DEFAULT_PREFS = { quality: 'auto', aspect: 'fit', bufferSec: 30, autoReconnect: true, audio: {}, subs: {}, sleepAt: 0, speed: 1, subStyle: PB_SUB_STYLE_DEFAULT }
const PB_ASPECTS = { fit: 'Fit', stretch: 'Stretch', zoom: 'Zoom', wide: 'Wide' }
const PB_ASPECT_ALIASES = { fill: 'zoom', '16:9': 'wide', '4:3': 'fit', contain: 'fit', cover: 'zoom' }
const PB_QUALITIES = { auto: 'Auto', '1080': '1080p', '720': '720p', '480': '480p' }

function pbReadPrefs() {
  const out = Object.assign({}, PB_DEFAULT_PREFS, { audio: {}, subs: {} })
  try {
    const raw = JSON.parse(localStorage.getItem(PB_PREFS_KEY) || '{}')
    if (raw && typeof raw === 'object') {
      if (PB_QUALITIES[String(raw.quality)]) out.quality = String(raw.quality)
      const rawAspect = String(raw.aspect || '')
      if (PB_ASPECTS[rawAspect]) out.aspect = rawAspect
      else if (PB_ASPECT_ALIASES[rawAspect]) out.aspect = PB_ASPECT_ALIASES[rawAspect]
      const b = Number(raw.bufferSec)
      if (b === 15 || b === 30 || b === 45 || b === 60) out.bufferSec = b
      if (typeof raw.autoReconnect === 'boolean') out.autoReconnect = raw.autoReconnect
      const spd = Number(raw.speed)
      if (PB_SPEEDS.indexOf(spd) >= 0) out.speed = spd
      out.subStyle = pbNormSubStyle(raw.subStyle)
      if (raw.audio && typeof raw.audio === 'object') {
        Object.keys(raw.audio).forEach((k) => { if (typeof raw.audio[k] === 'string' && raw.audio[k]) out.audio[k] = raw.audio[k] })
      }
      if (raw.subs && typeof raw.subs === 'object') {
        Object.keys(raw.subs).forEach((k) => { if (typeof raw.subs[k] === 'string' && raw.subs[k]) out.subs[k] = raw.subs[k] })
      }
      const s = Number(raw.sleepAt)
      if (Number.isFinite(s) && s > 0 && s < Date.now() + 7 * 24 * 3600 * 1000) out.sleepAt = s
    }
  } catch { /* private profile */ }
  return out
}
let pbPrefs = pbReadPrefs()

function pbSavePrefs() {
  try { localStorage.setItem(PB_PREFS_KEY, JSON.stringify(pbPrefs)) } catch { /* ignore */ }
}

// HLS.js and Shaka read these while loading live config (compiled player patches use them).
window.__luciferHlsBufferSec = function () { return Math.max(8, Number(pbPrefs.bufferSec) || 30) }
window.__luciferDashBufferSec = function () { return Math.max(8, Number(pbPrefs.bufferSec) || 30) }

function pbReadResume() {
  try {
    const raw = JSON.parse(localStorage.getItem(PB_RESUME_KEY) || '{}')
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
  } catch { /* ignore */ }
  return {}
}
let pbResume = pbReadResume()

function pbResumeSave() {
  try {
    const keys = Object.keys(pbResume)
    if (keys.length > 30) {
      keys.sort((a, b) => (Number(pbResume[b] && pbResume[b].at) || 0) - (Number(pbResume[a] && pbResume[a].at) || 0))
      keys.slice(30).forEach((k) => { delete pbResume[k] })
    }
    localStorage.setItem(PB_RESUME_KEY, JSON.stringify(pbResume))
  } catch { /* ignore */ }
}
function pbResumeGet(id) {
  const e = id ? pbResume[id] : null
  if (!e) return null
  const pos = Number(e.pos) || 0, dur = Number(e.dur) || 0
  if (pos < 5 || dur < 180 || pos >= dur) return null
  return e
}
function pbResumePut(entry) {
  if (!entry || !entry.id) return
  const pos = Number(entry.pos) || 0, dur = Number(entry.dur) || 0
  if (pos < 10 || dur < 180) return
  if (pos >= dur - 25 || pos >= dur * 0.985) { pbResumeRemove(entry.id); return }
  pbResume[entry.id] = { id: String(entry.id), name: String(entry.name || 'Video'), logo: String(entry.logo || ''), pos: Math.round(pos), dur: Math.round(dur), at: Date.now() }
  pbResumeSave()
}
function pbResumeRemove(id) {
  if (id && pbResume[id]) { delete pbResume[id]; pbResumeSave() }
}
function pbResumeList() {
  return Object.keys(pbResume).map((k) => pbResume[k])
    .filter((e) => e && (Number(e.pos) || 0) >= 5 && (Number(e.dur) || 0) >= 180 && (Number(e.pos) || 0) < (Number(e.dur) || 0))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
}

function pbFmt(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return h > 0 ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    : m + ':' + String(s).padStart(2, '0')
}

function pbLangName(code) {
  if (!code) return ''
  const base = String(code).trim().toLowerCase().split(/[-_]/)[0]
  const map = { hi: 'Hindi', hin: 'Hindi', en: 'English', eng: 'English', ta: 'Tamil', tam: 'Tamil', te: 'Telugu', tel: 'Telugu', ml: 'Malayalam', mal: 'Malayalam', kn: 'Kannada', kan: 'Kannada', mr: 'Marathi', mar: 'Marathi', bn: 'Bengali', ben: 'Bengali', gu: 'Gujarati', guj: 'Gujarati', pa: 'Punjabi', pan: 'Punjabi', pun: 'Punjabi', ur: 'Urdu', urd: 'Urdu', or: 'Odia', ori: 'Odia', as: 'Assamese', asm: 'Assamese', ne: 'Nepali', nep: 'Nepali', fr: 'French', fra: 'French', fre: 'French', bho: 'Bhojpuri', it: 'Italian', ita: 'Italian', es: 'Spanish', spa: 'Spanish', de: 'German', deu: 'German', ger: 'German', ru: 'Russian', rus: 'Russian', ja: 'Japanese', jpn: 'Japanese', ko: 'Korean', kor: 'Korean', zh: 'Chinese', zho: 'Chinese', chi: 'Chinese', ar: 'Arabic', ara: 'Arabic', pt: 'Portuguese', por: 'Portuguese', nl: 'Dutch', nld: 'Dutch', dut: 'Dutch', tr: 'Turkish', tur: 'Turkish', id: 'Indonesian', ind: 'Indonesian', ms: 'Malay', msa: 'Malay', may: 'Malay', fa: 'Persian', fas: 'Persian', per: 'Persian', pl: 'Polish', pol: 'Polish', sv: 'Swedish', swe: 'Swedish', da: 'Danish', dan: 'Danish', no: 'Norwegian', nor: 'Norwegian', fi: 'Finnish', fin: 'Finnish', cs: 'Czech', ces: 'Czech', cze: 'Czech', el: 'Greek', ell: 'Greek', gre: 'Greek', hu: 'Hungarian', hun: 'Hungarian', ro: 'Romanian', ron: 'Romanian', rum: 'Romanian', uk: 'Ukrainian', ukr: 'Ukrainian', he: 'Hebrew', heb: 'Hebrew', th: 'Thai', tha: 'Thai', vi: 'Vietnamese', vie: 'Vietnamese', und: '' }
  return map[base] || (base.length <= 3 ? base.toUpperCase() : String(code))
}
function pbLangCode(name) {
  const l = String(name || '').trim().toLowerCase()
  const map = { hindi: 'hi', english: 'en', tamil: 'ta', telugu: 'te', malayalam: 'ml', kannada: 'kn', marathi: 'mr', bengali: 'bn', gujarati: 'gu', punjabi: 'pa', urdu: 'ur', odia: 'or', oriya: 'or', assamese: 'as', nepali: 'ne', french: 'fr', bhojpuri: 'bho', italian: 'it', spanish: 'es', german: 'de', russian: 'ru', japanese: 'ja', korean: 'ko', chinese: 'zh', arabic: 'ar', portuguese: 'pt', dutch: 'nl', turkish: 'tr', indonesian: 'id', malay: 'ms', persian: 'fa', polish: 'pl', swedish: 'sv', danish: 'da', norwegian: 'no', finnish: 'fi', czech: 'cs', greek: 'el', hungarian: 'hu', romanian: 'ro', ukrainian: 'uk', hebrew: 'he', thai: 'th', vietnamese: 'vi' }
  return map[l] || (l.length === 2 || l.length === 3 ? l : '')
}

function pbEnsureStyle() {
  if (document.getElementById('vs-playback-style')) return
  const st = document.createElement('style')
  st.id = 'vs-playback-style'
  st.textContent = [
    '.screen.player .hud .ctl .vs-pb-hudbtn{padding:0 14px;font-size:15px;white-space:nowrap}',
    '.screen.player .hud .ctl .vs-pb-hudbtn .vs-pb-lbl{display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom;margin-left:7px}',
    '.screen.player .hud .ctl .vs-pb-hudbtn svg{vertical-align:middle}',
    '.vs-pb-banner{position:absolute;left:50%;top:66px;transform:translateX(-50%);z-index:55;background:rgba(12,16,22,.92);border:1px solid rgba(255,255,255,.16);color:#fff;border-radius:18px;padding:12px 24px;font-size:18px;font-weight:600;letter-spacing:.01em;pointer-events:none;white-space:nowrap;box-shadow:0 10px 30px rgba(0,0,0,.35)}',
    '.vs-pb-banner.hide{display:none}',
    '.screen.player video::cue{background:rgba(0,0,0,.72);color:#fff;font-size:1em;font-family:inherit}',
    '.vs-pb-resume-row .strip{min-height:210px}',
    '.vs-pb-resume-row .card{min-width:320px;width:320px}',
    '.vs-pb-resume-row .card .foot{padding:14px 16px}',
    '.vs-pb-resume-row .card .a3{font-size:14px;color:var(--text2);margin-top:6px}',
    '.vs-pb-resume-row .vs-pb-resume-badge{background:rgba(56,232,255,.92);color:#071018;font-weight:800;letter-spacing:.06em}',
    '.vs-pb-resume-row .vs-pb-progress{position:absolute;left:0;right:0;bottom:0;height:5px;background:rgba(255,255,255,.16)}',
    '.vs-pb-resume-row .vs-pb-progress i{display:block;height:100%;background:linear-gradient(90deg,#38e8ff,#f5b83d)}',
    '.screen.player .hud .ctl .vs-pb-hudbtn.vs-pb-hidden{display:none!important}',
  ].join('\n')
  document.head.appendChild(st)
}

function pbBridge() { return window.__luciferPlayerBridge || null }
function pbPlayerVideo() { const b = pbBridge(); return (b && b.video) || null }
function pbPlayerTech() { const b = pbBridge(); return (b && b.tech) || null }
function pbPlayerChannel() { const b = pbBridge(); return b && typeof b.current === 'function' ? b.current() : null }

const pbTechIds = typeof WeakMap === 'function' ? new WeakMap() : null
let pbTechSeq = 0
function pbTechId(tech) {
  if (!tech) return ''
  if (pbTechIds) {
    let id = pbTechIds.get(tech)
    if (!id) { id = ++pbTechSeq; pbTechIds.set(tech, id) }
    return id
  }
  if (!tech.__vsPbId) tech.__vsPbId = ++pbTechSeq
  return tech.__vsPbId
}
function pbTechKey(ch, tech) { return (ch && ch.id ? ch.id : '?') + '|' + pbTechId(tech) }

let pbApply = { key: '', at: 0, qualityDone: false, audioDone: false, subDone: false }
let pbAddons = { key: '', at: 0, aspectDone: false, buffersDone: false }

function pbAudioKey(lang, label) { return String(lang || '').trim().toLowerCase() + '|' + String(label || '').trim() }
function pbAudioLabel(lang, label, fallback) {
  const nice = pbLangName(lang)
  const lab = String(label || '').trim()
  const base = lab || nice || fallback || 'Audio'
  if (nice && base.toLowerCase().indexOf(nice.toLowerCase()) < 0) return base + ' - ' + nice
  return base
}

function pbAudioList(tech) {
  if (!tech) return []
  try {
    if (tech.hls) {
      return (tech.audios() || []).map((a) => ({ index: a.index, key: (String(a.key || pbAudioKey('', a.name))) + '#' + a.index, name: a.name || 'Audio', lang: a.key || '', selected: !!a.selected, raw: a }))
    }
    if (tech.shaka) {
      const arr = tech.shaka.getAudioTracks() || []
      return arr.map((t, i) => ({
        index: i,
        key: pbAudioKey(t.language, t.label || t.name || '') + '#' + i,
        name: pbAudioLabel(t.language, t.label || t.name, 'Audio ' + (i + 1)),
        lang: t.language || '',
        selected: !!t.active,
        raw: t,
      }))
    }
    const v = tech.video || pbPlayerVideo()
    if (v && v.audioTracks && v.audioTracks.length) {
      return Array.from(v.audioTracks).map((t, i) => ({ index: i, key: pbAudioKey(t.language, t.label || '') + '#' + i, name: pbAudioLabel(t.language, t.label, 'Audio ' + (i + 1)), lang: t.language || '', selected: !!t.enabled, raw: t }))
    }
  } catch { /* ignore */ }
  return []
}
function pbSelectAudio(tech, pick) {
  if (!tech || !pick) return
  try {
    if (tech.hls) { tech.setAudio(pick.index); return }
    if (tech.shaka) { tech.shaka.selectAudioTrack(pick.raw); return }
    const v = tech.video || pbPlayerVideo()
    if (v && v.audioTracks) Array.from(v.audioTracks).forEach((t, i) => { t.enabled = i === pick.index })
  } catch { /* ignore */ }
}

function pbTextList(tech) {
  if (!tech) return []
  try {
    if (tech.hls) {
      const arr = tech.hls.subtitleTracks || []
      return arr.map((t, i) => ({
        index: i,
        key: pbAudioKey(t.lang, t.name) + '#' + i,
        name: pbAudioLabel(t.lang, t.name, 'Subtitles ' + (i + 1)),
        lang: t.lang || '',
        selected: tech.hls.subtitleTrack === i,
        raw: t,
      }))
    }
    if (tech.shaka) {
      const arr = tech.shaka.getTextTracks() || []
      return arr.filter((t) => t && t.kind !== 'metadata' && t.kind !== 'chapters' && t.kind !== 'descriptions' && t.kind !== 'thumbnail').map((t, i) => ({
        index: i,
        key: pbAudioKey(t.language, t.label || '') + '#' + i,
        name: pbAudioLabel(t.language, t.label, 'Subtitles ' + (i + 1)),
        lang: t.language || '',
        selected: !!t.active,
        raw: t,
      }))
    }
    const v = tech.video || pbPlayerVideo()
    if (v && v.textTracks) {
      const out = []
      for (let i = 0; i < v.textTracks.length; i++) {
        const t = v.textTracks[i]
        if (!t || (t.kind !== 'subtitles' && t.kind !== 'captions')) continue
        out.push({ index: out.length, nativeIndex: i, key: pbAudioKey(t.language, t.label || '') + '#' + out.length, name: pbAudioLabel(t.language, t.label, 'Subtitles ' + (out.length + 1)), lang: t.language || '', selected: t.mode === 'showing', raw: t })
      }
      return out
    }
  } catch { /* ignore */ }
  return []
}
function pbSubOff(tech) {
  if (!tech) return
  try {
    if (tech.hls) { if (tech.hls) { tech.hls.subtitleDisplay = true; tech.hls.subtitleTrack = -1 } return }
    if (tech.shaka) { tech.shaka.setTextTrackVisibility(false); return }
    const v = tech.video || pbPlayerVideo()
    if (v && v.textTracks) for (let i = 0; i < v.textTracks.length; i++) { const t = v.textTracks[i]; if (t && (t.kind === 'subtitles' || t.kind === 'captions')) t.mode = 'disabled' }
  } catch { /* ignore */ }
}
function pbSubSelect(tech, pick) {
  if (!tech || !pick) return
  try {
    if (tech.hls) {
      if (tech.hls) { tech.hls.subtitleDisplay = true; tech.hls.subtitleTrack = pick.index }
      return
    }
    if (tech.shaka) {
      tech.shaka.selectTextTrack(pick.raw)
      tech.shaka.setTextTrackVisibility(true)
      return
    }
    const v = tech.video || pbPlayerVideo()
    if (v && v.textTracks) {
      for (let i = 0; i < v.textTracks.length; i++) {
        const t = v.textTracks[i]
        if (!t || (t.kind !== 'subtitles' && t.kind !== 'captions')) continue
        t.mode = (t === pick.raw) ? 'showing' : 'disabled'
      }
    }
  } catch { /* ignore */ }
}

function pbPickHlsLevel(levels, target) {
  if (!levels || !levels.length) return -1
  let best = -1, bestH = -1, fallback = -1, fallbackDiff = 1e9
  levels.forEach((l) => {
    const h = Number(l.height) || 0
    const i = Number(l.index)
    if (h > 0 && h <= target && h > bestH) { bestH = h; best = i }
    const diff = h > 0 ? Math.abs(h - target) : 1e6
    if (diff < fallbackDiff) { fallbackDiff = diff; fallback = i }
  })
  return best >= 0 ? best : fallback
}
function pbPickShakaVariant(tracks, target) {
  if (!tracks || !tracks.length) return null
  let best = null, fallback = null, fallbackDiff = 1e9
  tracks.forEach((t) => {
    const h = Number(t.height) || 0
    if (h > 0 && h <= target && (!best || h > (Number(best.height) || 0) || (h === (Number(best.height) || 0) && (Number(t.bandwidth) || 0) > (Number(best.bandwidth) || 0)))) best = t
    const diff = h > 0 ? Math.abs(h - target) : 1e6
    if (diff < fallbackDiff) { fallbackDiff = diff; fallback = t }
  })
  return best || fallback
}

function pbApplyTechPrefs(force) {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  if (!tech || !ch) return
  const key = pbTechKey(ch, tech)
  if (pbApply.key !== key) {
    pbApply = { key, at: Date.now(), qualityDone: false, audioDone: false, subDone: false }
  } else if (force) {
    pbApply.qualityDone = false; pbApply.audioDone = false; pbApply.subDone = false
  }
  const elapsed = Date.now() - pbApply.at

  // 1. Quality
  if (!pbApply.qualityDone) {
    const q = pbPrefs.quality
    if (tech.hls) {
      const levels = typeof tech.levels === 'function' ? tech.levels() : []
      if (!levels.length) { if (elapsed > 15000) pbApply.qualityDone = true }
      else {
        if (q === 'auto') tech.setLevel(-1)
        else { const idx = pbPickHlsLevel(levels, Number(q)); if (idx >= 0) tech.setLevel(idx) }
        pbApply.qualityDone = true
      }
    } else if (tech.shaka) {
      const tracks = tech.shaka.getVariantTracks ? tech.shaka.getVariantTracks() : []
      if (!tracks.length) { if (elapsed > 15000) pbApply.qualityDone = true }
      else {
        try {
          if (q === 'auto') tech.shaka.configure({ abr: { enabled: true } })
          else {
            const tr = pbPickShakaVariant(tracks, Number(q))
            if (tr) { tech.shaka.configure({ abr: { enabled: false } }); tech.shaka.selectVariantTrack(tr, false) }
          }
        } catch { /* ignore */ }
        pbApply.qualityDone = true
      }
    } else {
      pbApply.qualityDone = true
    }
  }

  // 2. Audio preference (only when the user saved one for this channel)
  if (!pbApply.audioDone) {
    const savedKey = pbPrefs.audio[ch.id] || ''
    if (!savedKey) pbApply.audioDone = true
    else {
      const auds = pbAudioList(tech)
      if (!auds.length) { if (elapsed > 15000) pbApply.audioDone = true }
      else {
        const pick = auds.find((a) => a.key === savedKey) || auds.find((a) => a.key.split('#')[0] === savedKey.split('#')[0])
        if (pick) pbSelectAudio(tech, pick)
        pbApply.audioDone = true
      }
    }
  }

  // 3. Subtitles (channel preference, else global "Captions on by default" accessibility option)
  if (!pbApply.subDone) {
    let sk = pbPrefs.subs[ch.id]
    if (!sk) {
      let capDefault = false
      try { capDefault = !!(window.__luciferTvPro && typeof window.__luciferTvPro.captionsDefault === 'function' && window.__luciferTvPro.captionsDefault()) } catch { /* ignore */ }
      sk = capDefault ? 'auto' : 'off'
    }
    if (sk === 'off') { pbSubOff(tech); pbApply.subDone = true }
    else {
      const subs = pbTextList(tech)
      if (!subs.length) { if (elapsed > 15000) pbApply.subDone = true }
      else {
        let pick = null
        if (sk === 'auto') pick = subs[0]
        else pick = subs.find((s) => s.key === sk) || subs.find((s) => s.key.split('#')[0] === sk.split('#')[0]) || null
        if (pick) pbSubSelect(tech, pick)
        pbApply.subDone = true
      }
    }
  }
}

function pbApplyBuffersToCurrent() {
  const tech = pbPlayerTech()
  if (!tech) return
  const sec = Math.max(8, Number(pbPrefs.bufferSec) || 30)
  try {
    if (tech.hls && tech.hls.config) {
      tech.hls.config.maxBufferLength = sec
      tech.hls.config.maxMaxBufferLength = sec * 2
      tech.hls.config.backBufferLength = Math.min(30, sec)
    }
    if (tech.shaka) {
      tech.shaka.configure({ streaming: { bufferingGoal: sec, rebufferingGoal: 2, bufferBehind: sec } })
    }
  } catch { /* ignore */ }
}

function pbApplyAspect(announce) {
  const video = pbPlayerVideo()
  const screen = $('.screen.player')
  if (!video || !screen) return
  const mode = PB_ASPECTS[pbPrefs.aspect] ? pbPrefs.aspect : 'fit'
  const sw = Math.max(1, screen.clientWidth || 1920), sh = Math.max(1, screen.clientHeight || 1080)
  video.style.maxWidth = 'none'; video.style.maxHeight = 'none'
  if (mode === 'fit') {
    video.style.left = '0'; video.style.top = '0'; video.style.width = '100%'; video.style.height = '100%'
    video.style.objectFit = 'contain'; video.style.transform = 'none'; video.style.transformOrigin = 'center center'
  } else if (mode === 'stretch') {
    video.style.left = '0'; video.style.top = '0'; video.style.width = '100%'; video.style.height = '100%'
    video.style.objectFit = 'fill'; video.style.transform = 'none'; video.style.transformOrigin = 'center center'
  } else if (mode === 'zoom') {
    video.style.left = '0'; video.style.top = '0'; video.style.width = '100%'; video.style.height = '100%'
    video.style.objectFit = 'cover'; video.style.transform = 'scale(1.12)'; video.style.transformOrigin = 'center center'
  } else if (mode === 'wide') {
    // 21:9 cinema frame: wider than the screen, cropped top/bottom, distinct from Fit / Zoom / Stretch.
    const ratio = 21 / 9
    let vw = sw, vh = Math.round(sw / ratio)
    if (vh > sh) { vh = sh; vw = Math.round(sh * ratio) }
    video.style.width = vw + 'px'; video.style.height = vh + 'px'
    video.style.left = Math.round((sw - vw) / 2) + 'px'; video.style.top = Math.round((sh - vh) / 2) + 'px'
    video.style.objectFit = 'cover'; video.style.transform = 'none'; video.style.transformOrigin = 'center center'
  }
  if (announce) toast('Aspect: ' + (PB_ASPECTS[mode] || 'Fit'))
}

/* ------------------------------------------------------------------ *
 *  Auto-reconnect + buffer runtime
 * ------------------------------------------------------------------ */
let pbReconnect = { attempts: 0, pending: false, waiting: false, needsReload: false, timer: 0 }
let pbStallSince = 0
let pbBannerEl = null

function pbShowBanner(text) {
  const screen = $('.screen.player')
  if (!screen) return
  if (!pbBannerEl || !document.contains(pbBannerEl)) {
    pbBannerEl = document.createElement('div')
    pbBannerEl.className = 'vs-pb-banner'
    screen.appendChild(pbBannerEl)
  }
  pbBannerEl.textContent = text || 'Reconnecting\u2026'
  pbBannerEl.classList.remove('hide')
}
function pbHideBanner() {
  if (pbBannerEl) {
    try { pbBannerEl.parentNode && pbBannerEl.parentNode.removeChild(pbBannerEl) } catch { /* ignore */ }
  }
  pbBannerEl = null
}
function pbResetReconnect() {
  if (pbReconnect.timer) { clearTimeout(pbReconnect.timer); pbReconnect.timer = 0 }
  pbReconnect = { attempts: 0, pending: false, waiting: false, needsReload: false, timer: 0 }
  pbStallSince = 0
  pbHideBanner()
}
function pbIsNetworkErrorText(text) {
  const m = String(text || '')
  if (/401|403|404|410|450/.test(m)) return false
  return /network|timeout|timed out|offline|failed to fetch|loaderror|level_load|manifestload|fragload|media error 2|#1001|#1002|econn|err_|unreachable/i.test(m)
}
function pbReloadNow() {
  const b = pbBridge()
  if (b && typeof b.reload === 'function') { try { b.reload(); return true } catch { /* ignore */ } }
  return false
}
function pbStartReconnect(label) {
  if (!pbPrefs.autoReconnect) return false
  if (pbReconnect.pending) return true
  if (pbReconnect.attempts >= 3) { pbResetReconnect(); return false }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    pbReconnect.waiting = true; pbReconnect.needsReload = true
    pbShowBanner('Network lost \u2014 waiting to reconnect\u2026')
    return true
  }
  pbReconnect.attempts++
  const attempt = pbReconnect.attempts
  pbReconnect.pending = true
  pbShowBanner(label || ('Reconnecting\u2026 attempt ' + attempt + ' of 3'))
  pbReconnect.timer = setTimeout(() => {
    pbReconnect.timer = 0
    pbReconnect.pending = false
    if (!pbPrefs.autoReconnect || !isPlayer()) { pbHideBanner(); return }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      pbReconnect.waiting = true; pbReconnect.needsReload = true
      pbShowBanner('Network lost \u2014 waiting to reconnect\u2026')
      return
    }
    if (!pbReloadNow()) { pbHideBanner(); pbReconnect.attempts = 0 }
  }, Math.min(6000, 1200 * attempt))
  return true
}
function pbOnFirstFrame() {
  if (pbReconnect.timer) { clearTimeout(pbReconnect.timer); pbReconnect.timer = 0 }
  pbReconnect = { attempts: 0, pending: false, waiting: false, needsReload: false, timer: 0 }
  pbStallSince = 0
  pbHideBanner()
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  if (tech && ch) {
    const key = pbTechKey(ch, tech)
    if (pbAddons.key !== key) { pbAddons = { key, at: Date.now(), aspectDone: false, buffersDone: false } }
    if (!pbAddons.aspectDone) { pbApplyAspect(false); pbAddons.aspectDone = true }
    if (!pbAddons.buffersDone) { pbApplyBuffersToCurrent(); pbAddons.buffersDone = true }
    pbApplyTechPrefs(false)
  }
}

// Hook called by the patched compiled player before Smart Source Failover.
window.__luciferPlaybackError = function (channel, errText) {
  if (!pbPrefs.autoReconnect) return false
  if (!pbIsNetworkErrorText(errText)) return false
  return pbStartReconnect('Reconnecting\u2026')
}

// Hook called by the compiled player whenever tracks/levels/audio change.
window.__luciferPlaybackTracks = function () {
  pbApplyTechPrefs(false)
  pbSyncHudLabels()
}

try {
  window.addEventListener('offline', () => {
    if (isPlayer() && pbPrefs.autoReconnect) {
      pbReconnect.waiting = true
      if (pbReconnect.pending || pbReconnect.needsReload || (pbPlayerVideo() && pbPlayerVideo().readyState < 3 && !pbPlayerVideo().paused)) pbShowBanner('Network lost \u2014 waiting to reconnect\u2026')
    }
  })
  window.addEventListener('online', () => {
    if (!isPlayer()) return
    if (pbReconnect.waiting) {
      pbReconnect.waiting = false
      if (pbReconnect.needsReload || !pbPlayerVideo() || pbPlayerVideo().readyState < 3) {
        pbReconnect.needsReload = false
        pbReconnect.attempts = 0
        pbShowBanner('Network restored \u2014 reconnecting\u2026')
        setTimeout(() => { if (isPlayer() && pbPrefs.autoReconnect) pbReloadNow() }, 350)
      } else {
        pbHideBanner()
      }
    }
  })
} catch { /* ignore */ }

/* ------------------------------------------------------------------ *
 *  Player HUD buttons + dialogs
 * ------------------------------------------------------------------ */
const PB_ICON_QUALITY = 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.488.488 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z'
const PB_ICON_AUDIO = 'M12 3a9 9 0 0 0-9 9v7c0 1.1.9 2 2 2h4v-8H5v-1a7 7 0 1 1 14 0v1h-4v8h4c1.1 0 2-.9 2-2v-7a9 9 0 0 0-9-9z'
const PB_ICON_SUBS = 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zM4 12h4v2H4v-2zm10 6H4v-2h10v2zm6 0h-4v-2h4v2zm0-4H10v-2h10v2z'
const PB_ICON_ASPECT = 'M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z'
const PB_ICON_SLEEP = 'M12.34 2.02C6.59 1.82 2 6.42 2 12c0 5.52 4.48 10 10 10 3.71 0 6.93-2.02 8.66-5.02-7.51-.25-12.09-8.43-8.32-14.96z'
const PB_ICON_BUFFER = 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z'

function pbMakeHudBtn(path, label, onClick) {
  const b = document.createElement('div')
  b.className = 'btn vs-hudbtn vs-pb-hudbtn'
  b.setAttribute('data-f', '')
  b.setAttribute('role', 'button')
  b.innerHTML = svgIcon(path, 22) + '<span class="vs-pb-lbl"></span>'
  b.querySelector('.vs-pb-lbl').textContent = label
  b.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation()
    try { onClick() } catch { /* ignore */ }
    showPlayerHud()
  })
  return b
}

function pbSummary() {
  const q = PB_QUALITIES[pbPrefs.quality] || 'Auto'
  const s = pbPrefs.sleepAt && pbPrefs.sleepAt > Date.now() ? ' \u00b7 Sleep ' + Math.ceil((pbPrefs.sleepAt - Date.now()) / 60000) + 'm' : ''
  return q + ' \u00b7 Buffer ' + pbPrefs.bufferSec + 's \u00b7 Reconnect ' + (pbPrefs.autoReconnect ? 'On' : 'Off') + s
}

function ensurePlaybackRow() {
  pbEnsureStyle()
  const main = $('.set-main')
  if (!main) return
  if ($('.screen.vs-appearance-screen')) return
  const title = (main.querySelector('h1') || {}).textContent || ''
  if (title !== 'Library') return
  const rowsHost = main.lastElementChild
  if (!rowsHost) return
  const anchor = rowsHost.querySelector('[data-vs-health-row]') || rowsHost.querySelector('[data-vs-epg-row]') || rowsHost.querySelector('[data-vs-remote-row]') || rowsHost.querySelector('[data-vistaar-sources]') || rowsHost.querySelector('.srow')
  if (!anchor) return
  let row = rowsHost.querySelector('[data-vs-playback-row]')
  if (!row) {
    row = anchor.cloneNode(true)
    row.setAttribute('data-vs-playback-row', '1')
    row.setAttribute('data-f', '')
    row.classList.remove('focus', 'on')
    row.removeAttribute('data-vs-health-row'); row.removeAttribute('data-vs-epg-row')
    row.removeAttribute('data-vs-remote-row'); row.removeAttribute('data-vistaar-sources')
    const label = row.querySelector('.lb')
    const desc = row.querySelector('.ds')
    const value = ensureRowValue(row, false)
    if (label) label.textContent = 'Playback & buffer'
    if (desc) desc.textContent = 'Quality, audio, subtitles, aspect, auto-reconnect, buffer and sleep timer'
    value.textContent = pbSummary()
    row.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); pbOpenBufferDialog() })
    anchor.parentNode.insertBefore(row, anchor.nextSibling)
  } else {
    const value = ensureRowValue(row, false)
    const next = pbSummary()
    if (value.textContent !== next) value.textContent = next
  }
}

function pbEnsureHud() {
  const ctl = document.querySelector('.screen.player .hud .ctl')
  if (!ctl) return
  if (!ctl.__vsPbInit) {
    const buttons = Array.from(ctl.children).filter((el) => el.classList && el.classList.contains('btn'))
    if (buttons.length >= 5) {
      // Compiled order: Favourite, Quality, Audio, Fit, Guide (then overlay Fullscreen/Help).
      const compiledQuality = buttons[1], compiledAudio = buttons[2], compiledAspect = buttons[3], guide = buttons[4]
      try { compiledQuality.parentNode.removeChild(compiledQuality) } catch { /* ignore */ }
      try { compiledAudio.parentNode.removeChild(compiledAudio) } catch { /* ignore */ }
      try { compiledAspect.parentNode.removeChild(compiledAspect) } catch { /* ignore */ }
      const ref = (guide && guide.parentNode === ctl) ? guide : null
      const add = (b) => {
        if (ref) ctl.insertBefore(b, ref); else ctl.appendChild(b)
        return b
      }
      const qualityBtn = add(pbMakeHudBtn(PB_ICON_QUALITY, 'Quality: Auto', pbOpenQualityDialog))
      const audioBtn = add(pbMakeHudBtn(PB_ICON_AUDIO, 'Audio', pbOpenAudioDialog))
      const subBtn = add(pbMakeHudBtn(PB_ICON_SUBS, 'Subtitles', pbOpenSubtitleDialog))
      const aspectBtn = add(pbMakeHudBtn(PB_ICON_ASPECT, 'Aspect: Fit', pbOpenAspectDialog))
      const bufferBtn = add(pbMakeHudBtn(PB_ICON_BUFFER, 'Buffer 30s', pbOpenBufferDialog))
      const sleepBtn = add(pbMakeHudBtn(PB_ICON_SLEEP, 'Sleep', pbOpenSleepDialog))
      ctl.__vsPbInit = true
      ctl.__vsPb = { qualityBtn, audioBtn, subBtn, aspectBtn, bufferBtn, sleepBtn }
    }
  }
  pbSyncHudLabels()
}

function pbLabelBtn(btn, text) {
  if (!btn) return
  const span = btn.querySelector('.vs-pb-lbl')
  if (span && span.textContent !== text) span.textContent = text
}
function pbShowBtn(btn, show) {
  if (!btn) return
  if (show) btn.classList.remove('vs-pb-hidden')
  else btn.classList.add('vs-pb-hidden')
}
function pbSyncHudLabels() {
  const ctl = document.querySelector('.screen.player .hud .ctl')
  const refs = ctl && ctl.__vsPb
  if (!refs) return
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  const q = pbPrefs.quality
  let qLabel = 'Quality: ' + (PB_QUALITIES[q] || 'Auto')
  const auds = pbAudioList(tech)
  const subs = pbTextList(tech)
  const savedAudio = ch ? pbPrefs.audio[ch.id] : ''
  let savedSub = ch ? (pbPrefs.subs[ch.id] || '') : ''
  if (!savedSub) {
    let capDefault = false
    try { capDefault = !!(window.__luciferTvPro && typeof window.__luciferTvPro.captionsDefault === 'function' && window.__luciferTvPro.captionsDefault()) } catch { /* ignore */ }
    savedSub = capDefault ? 'auto' : 'off'
  }
  let aLabel = 'Audio'
  if (savedAudio) {
    const found = auds.find((a) => a.key === savedAudio) || auds.find((a) => a.key.split('#')[0] === savedAudio.split('#')[0])
    if (found) aLabel = 'Audio: ' + String(found.name).split(' - ')[0].slice(0, 12)
  } else {
    const sel = auds.find((a) => a.selected)
    if (sel && auds.length > 1) aLabel = 'Audio: ' + String(sel.name).split(' - ')[0].slice(0, 12)
  }
  let sLabel = 'Subtitles'
  if (savedSub === 'auto') sLabel = 'Subtitles: Auto'
  else if (savedSub !== 'off') {
    const found = subs.find((s) => s.key === savedSub) || subs.find((s) => s.key.split('#')[0] === savedSub.split('#')[0])
    sLabel = 'Subtitles: ' + (found ? String(found.name).split(' - ')[0].slice(0, 10) : 'On')
  }
  pbLabelBtn(refs.qualityBtn, qLabel)
  pbLabelBtn(refs.audioBtn, aLabel)
  pbLabelBtn(refs.subBtn, sLabel)
  pbLabelBtn(refs.aspectBtn, 'Aspect: ' + (PB_ASPECTS[pbPrefs.aspect] || 'Fit'))
  pbLabelBtn(refs.bufferBtn, 'Buffer ' + pbPrefs.bufferSec + 's')
  let sleepTxt = 'Sleep'
  if (pbPrefs.sleepAt && pbPrefs.sleepAt > Date.now()) {
    const mins = Math.max(1, Math.ceil((pbPrefs.sleepAt - Date.now()) / 60000))
    sleepTxt = mins >= 60 ? 'Sleep ' + Math.floor(mins / 60) + 'h' + (mins % 60 ? ' ' + (mins % 60) + 'm' : '') : 'Sleep ' + mins + 'm'
  }
  pbLabelBtn(refs.sleepBtn, sleepTxt)
  // Free TV channels have no adaptive levels and often no alternate audio.
  const isFree = !!(ch && ch.url)
  const levelCount = tech && tech.hls && typeof tech.levels === 'function' ? tech.levels().length : (tech && tech.shaka && tech.shaka.getVariantTracks ? tech.shaka.getVariantTracks().length : 0)
  pbShowBtn(refs.qualityBtn, !isFree || levelCount > 1)
  pbShowBtn(refs.audioBtn, !isFree || auds.length > 1)
  pbShowBtn(refs.subBtn, true)
}

function pbOpenQualityDialog() {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  let avail = []
  try {
    if (tech && tech.hls && typeof tech.levels === 'function') avail = tech.levels().map((l) => Number(l.height) || 0).filter(Boolean)
    else if (tech && tech.shaka && tech.shaka.getVariantTracks) avail = tech.shaka.getVariantTracks().map((t) => Number(t.height) || 0).filter(Boolean)
  } catch { /* ignore */ }
  const desc = (h) => {
    if (!avail.length) return 'Single-quality stream'
    if (avail.indexOf(h) >= 0) return 'Available on this channel'
    return 'Uses nearest available (' + Math.max.apply(null, avail) + 'p max)'
  }
  const opts = [
    { value: 'auto', label: 'Auto', desc: 'Adapts to your connection' + (avail.length ? ' \u00b7 up to ' + Math.max.apply(null, avail) + 'p' : '') },
    { value: '1080', label: '1080p', desc: 'Full HD \u00b7 ' + desc(1080) },
    { value: '720', label: '720p', desc: 'HD \u00b7 ' + desc(720) },
    { value: '480', label: '480p', desc: 'SD / data saver \u00b7 ' + desc(480) },
  ]
  openOptionDialog('Video quality', ch && ch.url ? 'Free TV stream' : 'Choose a fixed quality or Auto adaptive bitrate.', opts, pbPrefs.quality, (v) => {
    pbPrefs.quality = PB_QUALITIES[v] ? v : 'auto'
    pbSavePrefs(); pbApply.qualityDone = false; pbApplyTechPrefs(false)
    toast('Quality: ' + (PB_QUALITIES[pbPrefs.quality] || 'Auto'))
    pbSyncHudLabels()
  })
}

function pbOpenAudioDialog() {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  const auds = pbAudioList(tech)
  if (!auds.length) { toast('No alternative audio tracks on this channel'); return }
  const saved = ch ? (pbPrefs.audio[ch.id] || '') : ''
  const selected = auds.find((a) => a.selected)
  const current = saved || '__auto'
  const opts = [{ value: '__auto', label: 'Auto / default', desc: 'Use the channel default' + (selected && !saved ? ' (' + selected.name + ')' : '') }]
  auds.forEach((a) => opts.push({ value: a.key, label: a.name, desc: a.selected ? 'Currently playing' : 'Switch audio track' }))
  openOptionDialog('Audio track & language', 'Saved for this channel.', opts, current, (v) => {
    if (!ch) return
    if (v === '__auto') delete pbPrefs.audio[ch.id]
    else {
      pbPrefs.audio[ch.id] = v
      const pick = auds.find((a) => a.key === v)
      if (pick) pbSelectAudio(tech, pick)
    }
    pbSavePrefs(); pbApply.audioDone = true
    toast(v === '__auto' ? 'Audio: Auto / default' : 'Audio: ' + ((auds.find((a) => a.key === v) || {}).name || 'selected'))
    pbSyncHudLabels()
  })
}

function pbOpenSubtitleDialog() {
  const tech = pbPlayerTech(), ch = pbPlayerChannel()
  const subs = pbTextList(tech)
  const cur = ch ? (pbPrefs.subs[ch.id] || 'off') : 'off'
  const opts = [
    { value: 'off', label: 'Off', desc: 'Hide subtitles and captions' },
    { value: 'auto', label: 'Auto', desc: subs.length ? 'Use the first available subtitle track' : 'Shows subtitles when the stream provides them' },
  ]
  subs.forEach((s) => opts.push({ value: s.key, label: s.name, desc: s.selected ? 'Currently showing' : 'Subtitle / caption track' }))
  openOptionDialog('Subtitles', subs.length ? subs.length + ' subtitle track' + (subs.length === 1 ? '' : 's') + ' found on this channel.' : 'No embedded subtitles found right now. Off / Auto will still apply when tracks appear.', opts, cur, (v) => {
    if (!ch) return
    if (v === 'off') { pbPrefs.subs[ch.id] = 'off'; pbSubOff(tech); toast('Subtitles: Off') }
    else if (v === 'auto') { pbPrefs.subs[ch.id] = 'auto'; pbApply.subDone = false; pbApplyTechPrefs(false); toast('Subtitles: Auto') }
    else {
      pbPrefs.subs[ch.id] = v
      const pick = subs.find((s) => s.key === v)
      if (pick) pbSubSelect(tech, pick)
      toast('Subtitles: ' + ((pick && pick.name) || 'On'))
    }
    pbSavePrefs(); pbSyncHudLabels()
  })
}

function pbOpenAspectDialog() {
  const opts = [
    { value: 'fit', label: 'Fit', desc: 'Show the whole picture with letterboxing' },
    { value: 'stretch', label: 'Stretch', desc: 'Fill the screen and allow aspect-ratio distortion' },
    { value: 'zoom', label: 'Zoom', desc: 'Fill the screen and crop the edges' },
    { value: 'wide', label: 'Wide', desc: '21:9 cinema frame: wider display with top/bottom crop' },
  ]
  openOptionDialog('Aspect ratio', 'Changes apply immediately to the video.', opts, pbPrefs.aspect, (v) => {
    if (!PB_ASPECTS[v]) return
    pbPrefs.aspect = v
    pbSavePrefs(); pbApplyAspect(true); pbSyncHudLabels()
  })
}

function pbOpenBufferDialog() {
  const opts = [
    { value: 'reconnect', label: 'Auto-reconnect: ' + (pbPrefs.autoReconnect ? 'ON' : 'OFF'), desc: 'Retry up to 3 times on network drop before Smart Source Failover' },
    { value: 'buf15', label: 'Buffer 15s', desc: 'Data saver / low memory' },
    { value: 'buf30', label: 'Buffer 30s', desc: 'Balanced (default)' },
    { value: 'buf45', label: 'Buffer 45s', desc: 'Smoother playback on stable Wi-Fi' },
    { value: 'buf60', label: 'Buffer 60s', desc: 'Maximum buffer / slower start' },
  ]
  openOptionDialog('Playback & buffer', 'Buffer applies now and to the next channel.', opts, 'buf' + pbPrefs.bufferSec, (v) => {
    if (v === 'reconnect') {
      pbPrefs.autoReconnect = !pbPrefs.autoReconnect
      pbSavePrefs()
      toast('Auto-reconnect ' + (pbPrefs.autoReconnect ? 'on' : 'off'))
      if (!pbPrefs.autoReconnect) pbResetReconnect()
    } else {
      const sec = Number(String(v).replace('buf', ''))
      if (sec === 15 || sec === 30 || sec === 45 || sec === 60) {
        pbPrefs.bufferSec = sec
        pbSavePrefs(); pbApplyBuffersToCurrent()
        toast('Player buffer: ' + sec + 's')
      }
    }
    pbSyncHudLabels()
  })
}

function pbOpenSleepDialog() {
  const opts = [
    { value: 'off', label: 'Off', desc: 'Cancel the sleep timer' },
    { value: '15', label: '15 minutes', desc: 'Pause playback after 15 minutes' },
    { value: '30', label: '30 minutes', desc: 'Pause playback after 30 minutes' },
    { value: '45', label: '45 minutes', desc: 'Pause playback after 45 minutes' },
    { value: '60', label: '60 minutes', desc: 'Pause playback after 1 hour' },
    { value: '90', label: '90 minutes', desc: 'Pause playback after 1.5 hours' },
  ]
  let cur = 'off'
  if (pbPrefs.sleepAt && pbPrefs.sleepAt > Date.now()) {
    const left = (pbPrefs.sleepAt - Date.now()) / 60000
    const choices = [15, 30, 45, 60, 90]
    let best = choices[0]
    choices.forEach((c) => { if (Math.abs(c - left) < Math.abs(best - left)) best = c })
    cur = String(best)
  }
  openOptionDialog('Sleep timer', 'Pauses playback when the timer ends.', opts, cur, (v) => {
    if (v === 'off') { pbPrefs.sleepAt = 0; pbSavePrefs(); toast('Sleep timer off') }
    else {
      const m = Number(v) || 30
      pbPrefs.sleepAt = Date.now() + m * 60000
      pbSavePrefs(); toast('Sleep timer: ' + m + ' minutes')
    }
    pbSyncHudLabels()
  })
}

function pbTickSleep() {
  if (!pbPrefs.sleepAt) return
  if (pbPrefs.sleepAt > Date.now()) return
  pbPrefs.sleepAt = 0; pbSavePrefs()
  const v = pbPlayerVideo()
  if (v) { try { v.pause() } catch { /* ignore */ } }
  toast('Sleep timer ended \u2014 paused')
  pbSyncHudLabels()
}

/* ------------------------------------------------------------------ *
 *  Resume / Continue watching
 * ------------------------------------------------------------------ */
let pbActive = { key: '', channel: null, tech: null, video: null, attachedVideo: null, lastSave: 0, promptedKey: '', leftKey: '', onPlaying: null, onPause: null, onEnded: null, onMeta: null }
let pbHomeSig = ''

function pbDetachVideo(video) {
  if (!video || !pbActive.attachedVideo || pbActive.attachedVideo !== video) return
  try { video.removeEventListener('playing', pbActive.onPlaying) } catch { /* ignore */ }
  try { video.removeEventListener('pause', pbActive.onPause) } catch { /* ignore */ }
  try { video.removeEventListener('ended', pbActive.onEnded) } catch { /* ignore */ }
  try { video.removeEventListener('loadedmetadata', pbActive.onMeta) } catch { /* ignore */ }
  try { video.removeEventListener('durationchange', pbActive.onMeta) } catch { /* ignore */ }
  pbActive.attachedVideo = null
}

function pbSaveResumeNow(force) {
  const v = pbActive.video, ch = pbActive.channel
  if (!v || !ch || !ch.id) return
  const dur = Number(v.duration), pos = Number(v.currentTime)
  if (!Number.isFinite(dur) || dur < 180) return
  if (pbActive.tech && pbActive.tech.shaka && typeof pbActive.tech.shaka.isLive === 'function') {
    try { if (pbActive.tech.shaka.isLive()) return } catch { /* ignore */ }
  }
  if (!Number.isFinite(pos) || pos < 10) return
  const now = Date.now()
  if (!force && now - pbActive.lastSave < 5000) return
  pbActive.lastSave = now
  if (v.ended || pos >= dur - 25 || pos >= dur * 0.985) { pbResumeRemove(ch.id); return }
  pbResumePut({ id: ch.id, name: ch.name || 'Video', logo: ch.logo || '', pos, dur })
}

function pbFlushResume() {
  if (pbActive.video && pbActive.channel) pbSaveResumeNow(true)
  pbDetachVideo(pbActive.video)
}

function pbMaybePromptResume(ch, tech, video) {
  if (!ch || !video) return
  const key = pbTechKey(ch, tech)
  if (pbActive.promptedKey === key) return
  const dur = Number(video.duration)
  if (!Number.isFinite(dur) || dur < 180) return
  if (tech && tech.shaka && typeof tech.shaka.isLive === 'function') {
    try { if (tech.shaka.isLive()) return } catch { /* ignore */ }
  }
  pbActive.promptedKey = key
  const rec = pbResumeGet(ch.id)
  if (!rec) return
  if (rec.pos < 15 || rec.pos > dur - 15) { pbResumeRemove(ch.id); return }
  const pct = Math.max(0, Math.min(100, Math.round(rec.pos / dur * 100)))
  const opts = [
    { value: 'resume', label: 'Resume from ' + pbFmt(rec.pos), desc: pct + '% watched \u00b7 ' + pbFmt(dur) + ' total' },
    { value: 'restart', label: 'Start over', desc: 'Play from the beginning and clear this resume point' },
  ]
  openOptionDialog('Continue watching', 'Resume "' + (ch.name || 'this video') + '"?', opts, '', (v) => {
    if (v === 'resume') {
      try { video.currentTime = Math.min(rec.pos, dur - 2) } catch { /* ignore */ }
      try { const p = video.play(); if (p && p.catch) p.catch(() => {}) } catch { /* ignore */ }
      toast('Resuming ' + (ch.name || 'video') + ' from ' + pbFmt(rec.pos))
    } else {
      pbResumeRemove(ch.id)
      try { video.currentTime = 0 } catch { /* ignore */ }
      try { const p = video.play(); if (p && p.catch) p.catch(() => {}) } catch { /* ignore */ }
      toast('Starting from the beginning')
    }
  })
}

function pbEnsureHomeResumeRow() {
  if (!isHome()) return
  pbEnsureStyle()
  const hcol = $('.hscroll .hcol')
  if (!hcol) return
  const list = pbResumeList()
  const sig = list.map((e) => e.id + ':' + Math.floor((Number(e.pos) || 0) / 5) + ':' + Math.floor((Number(e.dur) || 0) / 5)).join('|')
  if (sig === pbHomeSig && (list.length ? !!hcol.querySelector('[data-vs-resume-row]') : !hcol.querySelector('[data-vs-resume-row]'))) return
  pbHomeSig = sig
  $$('[data-vs-resume-row]', hcol).forEach((n) => { try { n.parentNode.removeChild(n) } catch { /* ignore */ } })
  if (!list.length) return
  const firstSec = hcol.querySelector('.sec')
  if (!firstSec || !firstSec.parentNode) return
  const sec = firstSec.cloneNode(true)
  sec.setAttribute('data-vs-resume-row', '1')
  sec.classList.add('vs-pb-resume-row')
  const h2 = sec.querySelector('h2')
  if (h2) h2.textContent = 'Continue watching \u00b7 ' + list.length + ' video' + (list.length === 1 ? '' : 's')
  const strip = sec.querySelector('.strip')
  if (!strip) return
  strip.innerHTML = ''
  const cardTpl = firstSec.querySelector('.card')
  const v = window.__v
  list.slice(0, 14).forEach((entry) => {
    let card
    if (cardTpl) {
      card = cardTpl.cloneNode(true)
      card.classList.remove('focus')
      card.innerHTML = ''
    } else {
      card = document.createElement('div'); card.className = 'card'
    }
    card.setAttribute('data-f', '')
    card.setAttribute('data-id', entry.id)
    card.removeAttribute('data-vs-viewall')
    if (v && v.cardBg) { try { card.style.background = v.cardBg(entry.id) } catch { /* ignore */ } }
    const pct = Math.max(1, Math.min(100, Math.round((Number(entry.pos) || 0) / Math.max(1, Number(entry.dur) || 1) * 100)))
    const shade = document.createElement('div'); shade.className = 'shade'
    const tl = document.createElement('div'); tl.className = 'tl'
    const badge = document.createElement('span'); badge.className = 'live vs-pb-resume-badge'; badge.textContent = 'RESUME ' + pct + '%'
    tl.appendChild(badge)
    const foot = document.createElement('div'); foot.className = 'foot'
    const t = document.createElement('div'); t.className = 't'
    const a1 = document.createElement('div'); a1.className = 'a1'; a1.textContent = entry.name || 'Video'
    const a2 = document.createElement('div'); a2.className = 'a2'; a2.textContent = pbFmt(entry.pos) + ' / ' + pbFmt(entry.dur)
    t.appendChild(a1); t.appendChild(a2); foot.appendChild(t)
    const prog = document.createElement('div'); prog.className = 'vs-pb-progress'
    const fill = document.createElement('i'); fill.style.width = pct + '%'; prog.appendChild(fill)
    card.appendChild(shade); card.appendChild(tl); card.appendChild(foot); card.appendChild(prog)
    card.addEventListener('click', (event) => {
      event.preventDefault(); event.stopPropagation()
      if (window.__v && window.__v.App) window.__v.App.go('player', { id: entry.id, from: { name: 'home' } })
    })
    card.addEventListener('vfocus', () => { try { card.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch { /* ignore */ } })
    strip.appendChild(card)
  })
  firstSec.parentNode.insertBefore(sec, firstSec)
  try { if (window.__vistaarSourceApi && window.__vistaarSourceApi.scope) window.__vistaarSourceApi.scope(document) } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ *
 *  Player polling / lifecycle
 * ------------------------------------------------------------------ */
function pbSyncPlayer() {
  const b = pbBridge()
  if (!b || !b.video || !document.contains(b.video)) return
  const video = b.video, tech = b.tech, ch = typeof b.current === 'function' ? b.current() : null
  if (!tech || !ch) return
  pbEnsureStyle()
  pbEnsureHud()
  const key = pbTechKey(ch, tech)
  if (pbActive.key !== key) {
    if (pbActive.key) {
      pbFlushResume()
      // Save the old channel's position before switching state.
    }
    pbActive = { key, channel: ch, tech, video, attachedVideo: null, lastSave: 0, promptedKey: '', leftKey: pbActive.leftKey, onPlaying: null, onPause: null, onEnded: null, onMeta: null }
    pbResetReconnect()
    pbAddons = { key, at: Date.now(), aspectDone: false, buffersDone: false }
    pbApply = { key, at: Date.now(), qualityDone: false, audioDone: false, subDone: false }
    pbBannerEl = null
  } else {
    pbActive.channel = ch; pbActive.tech = tech; pbActive.video = video
  }
  if (pbActive.attachedVideo !== video) {
    pbDetachVideo(pbActive.attachedVideo)
    pbActive.attachedVideo = video
    pbActive.onPlaying = () => { pbOnFirstFrame() }
    pbActive.onPause = () => { pbSaveResumeNow(true) }
    pbActive.onEnded = () => { if (pbActive.channel) pbResumeRemove(pbActive.channel.id) }
    pbActive.onMeta = () => {
      if (!pbActive.channel) return
      if (!pbAddons.aspectDone) { pbApplyAspect(false); pbAddons.aspectDone = true }
      pbMaybePromptResume(pbActive.channel, pbActive.tech, video)
    }
    video.addEventListener('playing', pbActive.onPlaying)
    video.addEventListener('pause', pbActive.onPause)
    video.addEventListener('ended', pbActive.onEnded)
    video.addEventListener('loadedmetadata', pbActive.onMeta)
    video.addEventListener('durationchange', pbActive.onMeta)
  }
  // Apply addons once video exists / loads.
  if (!pbAddons.aspectDone) { pbApplyAspect(false); pbAddons.aspectDone = true }
  if (!pbAddons.buffersDone) { pbApplyBuffersToCurrent(); pbAddons.buffersDone = true }
  pbApplyTechPrefs(false)
  // VOD prompt when metadata already exists.
  if (video.readyState >= 1 && Number.isFinite(video.duration) && video.duration >= 180) {
    pbMaybePromptResume(ch, tech, video)
  }
  // Save resume progress (throttled).
  if (!video.paused && !video.ended) pbSaveResumeNow(false)

  // Stall detection for auto-reconnect.
  const buffering = !video.paused && !video.ended && video.readyState < 3
  if (buffering) {
    if (!pbStallSince) pbStallSince = Date.now()
    else if (Date.now() - pbStallSince > 11000 && pbPrefs.autoReconnect && !pbReconnect.pending && !pbReconnect.waiting && !isPbDialogOpen()) {
      pbStallSince = 0
      if (pbReconnect.attempts >= 3) {
        pbReconnect.attempts = 0
        pbShowBanner('Stream stalled \u2014 reconnecting\u2026')
        pbReloadNow()
      } else {
        pbStartReconnect('')
      }
    }
  } else {
    pbStallSince = 0
  }
  pbSyncHudLabels()
}

function isPbDialogOpen() {
  const bg = document.querySelector('.dlg-bg.vs-dlg')
  if (!bg) return false
  // Any open option dialog counts (Continue watching / settings).
  return !!bg.querySelector('.vs-opts')
}

function pbLeavingPlayer() {
  if (pbActive.key) {
    pbFlushResume()
    pbActive = { key: '', channel: null, tech: null, video: null, attachedVideo: null, lastSave: 0, promptedKey: '', leftKey: '', onPlaying: null, onPause: null, onEnded: null, onMeta: null }
  }
  pbResetReconnect()
  pbApply = { key: '', at: 0, qualityDone: false, audioDone: false, subDone: false }
  pbAddons = { key: '', at: 0, aspectDone: false, buffersDone: false }
  pbHomeSig = ''
}

let pbLastPlayerPath = false
function pbTick() {
  let inPlayer = false
  try {
    inPlayer = isPlayer()
    if (inPlayer) {
      pbEnsureStyle()
      pbEnsureHud()
      pbSyncPlayer()
      pbLastPlayerPath = true
    } else {
      if (pbLastPlayerPath) pbLeavingPlayer()
      pbLastPlayerPath = false
    }
    pbTickSleep()
    ensurePlaybackRow()
    pbEnsureHomeResumeRow()
  } catch (err) {
    try { console.warn('[playback] tick', err) } catch { /* ignore */ }
  }
}

setInterval(pbTick, 500)
setTimeout(pbTick, 120)
setTimeout(pbTick, 700)

/* ------------------------------------------------------------------ *
 *  Android TV native bridge import/export (localStorage remains source of truth)
 * ------------------------------------------------------------------ */
window.__luciferPlaybackExport = function () {
  return JSON.stringify({ prefs: pbPrefs, resume: pbResume })
}
window.__luciferPlaybackImport = function (raw) {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!data || typeof data !== 'object') return false
    const p = data.prefs || data
    if (p && typeof p === 'object') {
      if (PB_QUALITIES[String(p.quality)]) pbPrefs.quality = String(p.quality)
      const ra = String(p.aspect || '')
      if (PB_ASPECTS[ra]) pbPrefs.aspect = ra
      else if (PB_ASPECT_ALIASES[ra]) pbPrefs.aspect = PB_ASPECT_ALIASES[ra]
      if (PB_SPEEDS.indexOf(Number(p.speed)) >= 0) pbPrefs.speed = Number(p.speed)
      if (p.subStyle && typeof p.subStyle === 'object') pbPrefs.subStyle = pbNormSubStyle(p.subStyle)
      const b = Number(p.bufferSec)
      if (b === 15 || b === 30 || b === 45 || b === 60) pbPrefs.bufferSec = b
      if (typeof p.autoReconnect === 'boolean') pbPrefs.autoReconnect = p.autoReconnect
      if (typeof p.sleepAt === 'number') pbPrefs.sleepAt = p.sleepAt > 0 ? p.sleepAt : 0
      if (p.audio && typeof p.audio === 'object') Object.keys(p.audio).forEach((k) => { if (typeof p.audio[k] === 'string') pbPrefs.audio[k] = p.audio[k] })
      if (p.subs && typeof p.subs === 'object') Object.keys(p.subs).forEach((k) => { if (typeof p.subs[k] === 'string') pbPrefs.subs[k] = p.subs[k] })
    }
    if (data.resume && typeof data.resume === 'object') {
      if (Array.isArray(data.resume)) data.resume.forEach((e) => { if (e && e.id) pbResumePut(e) })
      else Object.keys(data.resume).forEach((k) => { const e = data.resume[k]; if (e && (e.id || k)) pbResumePut(Object.assign({ id: k }, e)) })
    }
    if (data.resumeOne) pbResumePut(data.resumeOne)
    pbSavePrefs(); pbResumeSave()
    pbApply = { key: '', at: 0, qualityDone: false, audioDone: false, subDone: false }
    pbAddons.aspectDone = false; pbAddons.buffersDone = false
    pbHomeSig = ''
    if (isPlayer()) { pbApplyAspect(false); pbApplyBuffersToCurrent(); pbApplyTechPrefs(false); pbSyncHudLabels() }
    pbTick()
    return true
  } catch { return false }
}

window.__luciferPlayback = {
  prefs: () => JSON.parse(JSON.stringify(pbPrefs)),
  setPrefs: (next) => { window.__luciferPlaybackImport({ prefs: next || {} }); return pbPrefs },
  resume: () => pbResumeList(),
  clearResume: (id) => { if (id) pbResumeRemove(id); else { pbResume = {}; pbResumeSave() }; pbHomeSig = ''; pbTick(); return pbResumeList() },
  openSettings: () => pbOpenBufferDialog(),
  openQuality: () => pbOpenQualityDialog(),
  openAudio: () => pbOpenAudioDialog(),
  openSubtitles: () => pbOpenSubtitleDialog(),
  openAspect: () => pbOpenAspectDialog(),
  openSleep: () => pbOpenSleepDialog(),
  apply: () => { pbApplyAspect(false); pbApplyBuffersToCurrent(); pbApply.qualityDone = false; pbApply.audioDone = false; pbApply.subDone = false; pbApplyTechPrefs(false); pbSyncHudLabels(); return true },
  export: () => window.__luciferPlaybackExport(),
  import: (data) => window.__luciferPlaybackImport(data),
  _test: {
    bridge: pbBridge,
    video: pbPlayerVideo,
    tech: pbPlayerTech,
    audioList: () => pbAudioList(pbPlayerTech()),
    textList: () => pbTextList(pbPlayerTech()),
    pickHls: pbPickHlsLevel,
    pickShaka: pbPickShakaVariant,
    reconnect: pbStartReconnect,
    bannerVisible: () => !!(pbBannerEl && document.contains(pbBannerEl) && !pbBannerEl.classList.contains('hide')),
    leave: pbLeavingPlayer,
    flushResume: pbFlushResume,
  },
}

/* Wrap failover first-frame callback (health section is injected before this). */
try {
  const prevOk = window.__luciferFailoverOk
  window.__luciferFailoverOk = function (channel) {
    try { pbOnFirstFrame() } catch { /* ignore */ }
    if (typeof prevOk === 'function') { try { prevOk(channel) } catch { /* ignore */ } }
  }
} catch { /* ignore */ }
