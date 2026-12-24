/* Sends the Lucifer AstraX 1.0.0 rebrand release summary and Telegram-sized
 * artifacts. Token/chat come from the local bot env file and are never printed. */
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
    'Lucifer AstraX 1.7.0 - Android phone APK (versionCode 12, com.luciferopensource.iptv)\n' +
    'NEW premium Lucifer AstraX brand + gold astral A/star logo in launcher, adaptive icon, splash and header. New app name Lucifer AstraX; update feed moved to github.com/luciferopensource/Lucifer-AstraX. Keeps EPG Mini Guide & Reminders, Phone Remote & Sync and all playback fixes. Same signing key -> installs over old app keeping data.')],
  [path.join(root, 'Lucifer-AstraX-AndroidTV.apk'), cap('androidtv',
    'Lucifer AstraX 0.8.0 - Android TV APK (versionCode 9, com.vistaar.tv)\n' +
    'NEW premium AstraX logo + brand in launcher icon, TV banner, splash/header and native player title. New update feed github.com/luciferopensource/Lucifer-AstraX. Keeps EPG Mini Guide & Reminders, native player NOW/NEXT + auto-switch, Phone Remote & Sync. Same package/key -> installs over old app keeping data.')],
  [path.join(root, 'Lucifer-AstraX-webOS-0.8.0.ipk'), cap('webos',
    'Lucifer AstraX 0.8.0 - LG webOS TV IPK (com.luciferopensource.iptv.webos)\n' +
    'NEW Lucifer AstraX brand + premium gold astral logo in TV launcher, splash, header and About/update screens. Update mirror moved to github.com/luciferopensource/Lucifer-AstraX. Keeps EPG Mini Guide & Reminders, Phone Remote & Sync 0.8.0 helper and earlier fixes. Installed and verified on the LG TV over 0.7.0 keeping data.')],
  [path.join(root, 'Lucifer-AstraX-Tizen-0.8.0.wgt'), cap('tizen',
    'Lucifer AstraX 0.8.0 - Samsung Tizen TV WGT (UNSIGNED)\n' +
    'NEW Lucifer AstraX brand + premium astral logo in widget metadata, splash and header. Keeps EPG Mini Guide/reminders/NOW-NEXT HUD. Must be signed with your Samsung/Tizen certificate profile before installing; Tizen cannot host the phone-remote LAN server (explained in-app).')],
]
;(async () => {
  const note =
    'LUCIFER ASTRAX 1.0.0 / TV 0.8.0 / phone 1.7.0 - premium rebrand + new logo PUBLISHED\n' +
    'GitHub: https://github.com/luciferopensource/Lucifer-AstraX\n' +
    'Release: https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261223-232720\n' +
    'GitLab mirror: https://gitlab.com/luciferopensource/Lucifer-AstraX\n' +
    'Manifest mirror: https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json\n\n' +
    'Complete app suite rebranded to Lucifer AstraX with a new premium gold astral A / star / orbit logo across Windows, Android phone, Android TV, LG webOS and Samsung Tizen. Source code + branding + build scripts pushed to GitHub and GitLab Lucifer-AstraX. Update feeds moved to the new repo. Package IDs and signing keys unchanged so installs update in place and keep app data.\n' +
    'Old repo luciferopensource/Lucifer-Open-Source could not be deleted by API: token lacks delete_repo/admin rights (HTTP 403). Delete it at https://github.com/luciferopensource/Lucifer-Open-Source/settings -> Danger Zone, or provide a token with delete_repo scope.\n' +
    'Windows EXE is 122 MB (over Telegram bot limit) - download from the release page or OneDrive Desktop / Downloads copy.'
  const mr = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: String(chatId), text: note, disable_web_page_preview: true }),
  })
  const mj = await mr.json().catch(() => ({}))
  console.log(mj.ok ? `sent note message_id=${mj.result.message_id}` : `FAILED note: ${mj.description || mr.status}`)
  for (const [file, caption] of items) {
    if (!fs.existsSync(file)) { console.log('missing', file); continue }
    const form = new FormData()
    form.append('chat_id', String(chatId))
    form.append('caption', caption.slice(0, 1000))
    form.append('document', new Blob([fs.readFileSync(file)], { type: 'application/octet-stream' }), path.basename(file))
    const r = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form })
    const j = await r.json().catch(() => ({}))
    console.log(j.ok ? `sent ${path.basename(file)} message_id=${j.result.message_id}` : `FAILED ${path.basename(file)}: ${j.description || r.status}`)
  }
  const photos = [
    ['updates/branding/astraX-banner-1280.png', 'Lucifer AstraX - new premium logo'],
    ['updates/screenshots/astrax-desktop-home.png', 'Windows desktop - new AstraX branding'],
    ['updates/screenshots/astrax-androidtv-home.png', 'Android TV - new AstraX branding'],
    ['updates/screenshots/astrax-phone-home.png', 'Android phone - new AstraX branding'],
    ['updates/screenshots/astrax-lg-home.png', 'LG webOS TV - new AstraX branding'],
  ]
  for (const [rel, caption] of photos) {
    const file = path.join(root, rel)
    if (!fs.existsSync(file)) { console.log('missing', rel); continue }
    const form = new FormData()
    form.append('chat_id', String(chatId))
    form.append('caption', caption)
    form.append('photo', new Blob([fs.readFileSync(file)], { type: 'image/png' }), path.basename(file))
    const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form })
    const j = await r.json().catch(() => ({}))
    console.log(j.ok ? `sent photo ${path.basename(file)} message_id=${j.result.message_id}` : `FAILED photo ${path.basename(file)}: ${j.description || r.status}`)
  }
})().catch((e) => { console.error('telegram send failed:', e.message); process.exit(1) })
