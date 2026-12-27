#!/usr/bin/env node
/* Injects the vendored QR generator (qrcode-generator 1.4.4, MIT), the Phone
 * Remote & Sync section and the EPG / Reminders / Catch-up section into
 * desktop-overlay.js between their LUCIFER_* markers. Run after editing
 * overlay-remote-section.js or overlay-epg-section.js. */
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const OVERLAY = path.join(ROOT, 'lucifer-astrax', 'desktop', 'overlay', 'desktop-overlay.js')
const REMOTE_SECTION = path.join(ROOT, 'updates', 'remote', 'overlay-remote-section.js')
const EPG_SECTION = path.join(ROOT, 'updates', 'epg', 'overlay-epg-section.js')
const QUICKGUIDE_SECTION = path.join(ROOT, 'updates', 'guide', 'overlay-quickguide-section.js')
const HEALTH_SECTION = path.join(ROOT, 'updates', 'failover', 'overlay-failover-section.js')
const PLAYBACK_SECTION = path.join(ROOT, 'updates', 'playback', 'overlay-playback-section.js')
const SEARCH_SECTION = path.join(ROOT, 'updates', 'search', 'overlay-search-section.js')
const FAMILY_SECTION = path.join(ROOT, 'updates', 'family', 'overlay-family-section.js')
const I18N_TABLE = path.join(ROOT, 'updates', 'family', 'i18n-table.js')
const TVPRO_SECTION = path.join(ROOT, 'updates', 'tvpro', 'overlay-tvpro-section.js')
const TVPRO2_SECTION = path.join(ROOT, 'updates', 'tvpro', 'overlay-tvpro2-section.js')
const ASTRA_PLAYER_SECTION = path.join(ROOT, 'updates', 'player', 'overlay-astra-player-section.js')
const QR = path.join(ROOT, 'updates', 'remote', 'qrcode-generator.min.js')

function replaceBlock(text, begin, end, body, label) {
  const b = text.indexOf(begin)
  const e = text.indexOf(end)
  if (b < 0 || e < 0 || e < b) throw new Error('overlay ' + label + ' markers missing')
  return text.slice(0, b) + begin + '\n' + body + '\n  ' + end + text.slice(e + end.length)
}

let overlay = fs.readFileSync(OVERLAY, 'utf8')
let qr = fs.readFileSync(QR, 'utf8').trim()
if (qr.endsWith(';')) qr = qr.slice(0, -1)
const remote = fs.readFileSync(REMOTE_SECTION, 'utf8')
const epg = fs.readFileSync(EPG_SECTION, 'utf8') + (fs.existsSync(QUICKGUIDE_SECTION) ? '\n' + fs.readFileSync(QUICKGUIDE_SECTION, 'utf8') : '')
const health = fs.existsSync(HEALTH_SECTION) ? fs.readFileSync(HEALTH_SECTION, 'utf8') : ''
const playback = fs.existsSync(PLAYBACK_SECTION) ? fs.readFileSync(PLAYBACK_SECTION, 'utf8') : ''
const search = fs.existsSync(SEARCH_SECTION) ? fs.readFileSync(SEARCH_SECTION, 'utf8') : ''
overlay = replaceBlock(overlay, '/* LUCIFER_REMOTE_BEGIN */', '/* LUCIFER_REMOTE_END */',
  '  /* QR generator: qrcode-generator 1.4.4 (c) Kazuhiko Arase, MIT license. */\n  ' + qr + ';\n' + remote, 'remote')
overlay = replaceBlock(overlay, '/* LUCIFER_EPG_BEGIN */', '/* LUCIFER_EPG_END */', epg, 'epg')
if (health) overlay = replaceBlock(overlay, '/* LUCIFER_HEALTH_BEGIN */', '/* LUCIFER_HEALTH_END */', health, 'health')
if (playback) overlay = replaceBlock(overlay, '/* LUCIFER_PLAYBACK_BEGIN */', '/* LUCIFER_PLAYBACK_END */', playback, 'playback')
if (search) overlay = replaceBlock(overlay, '/* LUCIFER_SEARCH_BEGIN */', '/* LUCIFER_SEARCH_END */', search, 'search')
const family = fs.existsSync(FAMILY_SECTION) ? fs.readFileSync(FAMILY_SECTION, 'utf8') : ''
if (family) {
  const table = fs.readFileSync(I18N_TABLE, 'utf8')
  overlay = replaceBlock(overlay, '/* LUCIFER_FAMILY_BEGIN */', '/* LUCIFER_FAMILY_END */', table + '\n' + family, 'family')
}
let tvpro = fs.existsSync(TVPRO_SECTION) ? fs.readFileSync(TVPRO_SECTION, 'utf8') : ''
if (tvpro && fs.existsSync(TVPRO2_SECTION)) tvpro += '\n' + fs.readFileSync(TVPRO2_SECTION, 'utf8')
if (tvpro) overlay = replaceBlock(overlay, '/* LUCIFER_TVPRO_BEGIN */', '/* LUCIFER_TVPRO_END */', tvpro, 'tvpro')
const astraPlayer = fs.existsSync(ASTRA_PLAYER_SECTION) ? fs.readFileSync(ASTRA_PLAYER_SECTION, 'utf8') : ''
if (astraPlayer) overlay = replaceBlock(overlay, '/* LUCIFER_ASTRA_PLAYER_BEGIN */', '/* LUCIFER_ASTRA_PLAYER_END */', astraPlayer, 'astra-player')
fs.writeFileSync(OVERLAY, overlay)
try {
  const esbuild = require(path.join(ROOT, 'lucifer-astrax', 'web', 'node_modules', 'esbuild'))
  esbuild.transformSync(overlay, { loader: 'js', target: 'chrome52' })
  console.log('[overlay-remote] remote + EPG injected and syntax verified, overlay bytes:', overlay.length)
} catch (err) {
  console.error('[overlay-remote] syntax check failed:', err.message)
  process.exit(1)
}
