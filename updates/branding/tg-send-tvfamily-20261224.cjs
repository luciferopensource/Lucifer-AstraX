/* Sends the Lucifer AstraX 2.0.0 TV Features / Profiles / Parental Lock / Multi-language release. */
const fs = require('fs')
const path = require('path')
const envPath = path.join(process.env.APPDATA, 'opencode-telegram-bot', '.env')
const env = {}
for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}
const token = env.TELEGRAM_BOT_TOKEN
const chatId = env.TELEGRAM_ALLOWED_USER_ID
const root = 'C:\\Users\\shank\\OneDrive\\Desktop\\OPENCODE PROJECTS\\LG WebOS'
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'updates', 'dist', 'latest.json'), 'utf8'))
const p = manifest.platforms
function cap(platform, text) {
  const x = p[platform] || {}
  return text + '\nSize: ' + Number(x.size || 0).toLocaleString('en-US') + ' bytes\nSHA-256: ' + (x.sha256 || '')
}
const items = [
  [path.join(root, 'Lucifer-AstraX-Phone.apk'), cap('android',
    'Lucifer AstraX 2.0.0 - Android phone APK (versionCode 16)\n' +
    'NEW Multi-profile (Family / Personal / Kids) with separate favourites, folders and history.\n' +
    'NEW Parental Lock & Kids Mode: 4-digit PIN, block adult content, lock categories & sources; PIN needed to leave Kids Mode/open blocked items.\n' +
    'NEW Multi-language UI: English, हिन्दी, Marathi, தமிழ், తెలుగు, বাংলা. Settings adds Profiles & Kids mode, Parental lock and UI Language.\n' +
    'Keeps Powerful Search + filters, folders/groups/hide/reorder, Playback Polish, Failover, Backup QR and EPG. Same signing key -> installs over old app keeping data.')],
  [path.join(root, 'Lucifer-AstraX-AndroidTV.apk'), cap('androidtv',
    'Lucifer AstraX 0.12.0 - Android TV APK (versionCode 13)\n' +
    'NEW Voice search (Google Assistant/remote voice button), Watch Next cards on Android TV home (Android 8+), Auto/Hardware/Software decoder + tunneled 4K playback, native quick zapping (Ch+/Ch-, digits, 0 recall, OSD).\n' +
    'NEW Profiles/Personal/Kids, Parental Lock PIN, 6-language UI, Recents strip & refreshed TV & Desktop Controls.\n' +
    'Keeps Powerful Search/folders/hide/reorder, Playback Polish, Failover, EPG & Remote. Same package/key keeps data.')],
  [path.join(root, 'Lucifer-AstraX-webOS-0.12.0.ipk'), cap('webos',
    'Lucifer AstraX 0.12.0 - LG webOS TV IPK (helper 0.12.0)\n' +
    'NEW quick zapping (Ch+/Ch-, direct channel number OSD, 0/Backspace/L last channel), floating mini player, Recents strip on Home.\n' +
    'NEW Profiles/Personal/Kids, Parental Lock PIN, 6-language UI (English/हिन्दी/Marathi/Tamil/Telugu/Bengali) and TV & Desktop Controls.\n' +
    'Real LG TV was unreachable on LAN during this release check; IPK uses the verified pipeline. Same package ID keeps data.')],
  [path.join(root, 'Lucifer-AstraX-Tizen-0.12.0.wgt'), cap('tizen',
    'Lucifer AstraX 0.12.0 - Samsung Tizen TV WGT (UNSIGNED)\n' +
    'NEW quick zapping & numeric OSD, floating mini player/recents, Profiles/Kids/Parental Lock, 6-language UI, TV & Desktop Controls.\n' +
    'Keeps Powerful Search, Playback Polish, Failover, Backup QR, EPG. Sign with your Samsung/Tizen certificate before installing.')],
]
;(async () => {
  const note =
    'LUCIFER ASTRAX 2.0.0 / TV 0.12.0 / PHONE 2.0.0 - TV FEATURES + FAMILY PROFILES + PARENTAL LOCK + 6-LANGUAGE UI PUBLISHED\n' +
    'GitHub release: https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-040412\n' +
    'Repo: https://github.com/luciferopensource/Lucifer-AstraX  |  GitLab: https://gitlab.com/luciferopensource/Lucifer-AstraX\n' +
    'Manifest: https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json\n\n' +
    'Android TV: Voice search (Assistant/remote voice key), Watch Next cards (Android 8+), Auto/HW/SW decoder + tunneled 4K, native zapping (Ch+/-, digits, 0/Last recall, OSD).\n' +
    'LG webOS/Tizen: quick zapping + number OSD, last-channel recall, floating mini player, Recents strip.\n' +
    'Windows: always-on-top mini player (T/Esc), Picture-in-Picture (P), multi-window (Ctrl+Shift+N), keyboard shortcuts (? help), system-tray WebM recording.\n' +
    'All: Family/Personal/Kids profiles with separate favourites/folders/history; Parental Lock PIN + adult/category/source locks in Kids Mode; UI in English, हिन्दी, Marathi, தமிழ், తెలుగు, বাংলা.\n\n' +
    'Verified: Electron/Windows 2.0.0 (home recents, quick zap OSD + recall, Kids filter 11->4 channels, PIN to leave Kids, desktop mini 480x270 + T/Esc, PiP, 2 windows, 5.2 MB WebM recording, Tamil/Hindi UI, packaged EXE loads 2.0.0) + Android phone 2.0.0 code16 (Profiles/Kids UI, PIN set, Movies lock hides Movies, PIN to leave, Hindi UI, data kept) + Android TV 0.12.0 code13 (Voice button, overlay, remote digit+OK & CHANNEL_DOWN -> native PlayerActivity, API 24 Watch Next guard). Real LG TV unreachable; Watch Next/decoder/tunneled native require Android 8+ TV for device check.\n' +
    'Windows EXE 2.0.0 (122 MB) bot limit se bada hai - release link/OneDrive use karein.'
  const mr = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: String(chatId), text: note, disable_web_page_preview: true }) })
  const mj = await mr.json().catch(() => ({}))
  console.log(mj.ok ? `sent note message_id=${mj.result.message_id}` : `FAILED note: ${mj.description || mr.status}`)
  for (const [file, caption] of items) {
    if (!fs.existsSync(file)) { console.log('missing', file); continue }
    const form = new FormData()
    form.append('chat_id', String(chatId)); form.append('caption', caption.slice(0, 1000))
    form.append('document', new Blob([fs.readFileSync(file)], { type: 'application/octet-stream' }), path.basename(file))
    const r = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form })
    const j = await r.json().catch(() => ({}))
    console.log(j.ok ? `sent ${path.basename(file)} message_id=${j.result.message_id}` : `FAILED ${path.basename(file)}: ${j.description || r.status}`)
  }
  for (const [shot, caption] of [
    ['astrax-profiles-parental.png', 'Profiles & Parental Lock — Family/Personal/Kids, PIN, locked categories/sources (Windows/TV overlay)'],
    ['astrax-tv-desktop-controls.png', 'TV & Desktop Controls — mini player, PiP, shortcuts, recording, zapping'],
    ['astrax-home-tamil.png', 'Multi-language UI — Tamil home, nav, guide and recents strip'],
    ['astrax-quick-zap-osd.png', 'Quick zapping OSD — channel number, name and last-channel hint'],
  ]) {
    const file = path.join(root, 'updates', 'screenshots', shot)
    if (!fs.existsSync(file)) { console.log('missing', shot); continue }
    const form = new FormData()
    form.append('chat_id', String(chatId)); form.append('caption', caption)
    form.append('photo', new Blob([fs.readFileSync(file)], { type: 'image/png' }), shot)
    const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form })
    const j = await r.json().catch(() => ({}))
    console.log(j.ok ? `sent photo ${shot} message_id=${j.result.message_id}` : `FAILED photo ${shot}: ${j.description || r.status}`)
  }
})().catch((e) => { console.error('telegram send failed:', e.message); process.exit(1) })
