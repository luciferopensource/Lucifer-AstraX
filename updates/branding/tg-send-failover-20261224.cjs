/* Sends the Lucifer AstraX Smart Source Failover / Source Health / Backup QR release. */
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
    'Lucifer AstraX 1.8.0 - Android phone APK (versionCode 13)\n' +
    'NEW Smart Source Failover (automatic next source/mirror on playback failure), Source health dashboard (latency, channels, last success, EXPIRED ID detection), Replace StreamBox ID shortcut, Backup QR export/import + JSON backup files. Keeps EPG Mini Guide & Reminders, Phone Remote & Sync and all fixes. Same signing key -> installs over old app keeping data.')],
  [path.join(root, 'Lucifer-AstraX-AndroidTV.apk'), cap('androidtv',
    'Lucifer AstraX 0.9.0 - Android TV APK (versionCode 10)\n' +
    'NEW Smart Source Failover in native ExoPlayer (all source mirrors passed from WebView; auto-switch on failure), Source health dashboard + Replace StreamBox ID shortcut, Backup QR in Phone Remote & Sync. Keeps EPG/reminders, native NOW/NEXT + auto-switch and remote. Same package/key -> keeps data.')],
  [path.join(root, 'Lucifer-AstraX-webOS-0.9.0.ipk'), cap('webos',
    'Lucifer AstraX 0.9.0 - LG webOS TV IPK\n' +
    'NEW Smart Source Failover, Source health dashboard (latency, channel count, last success, expired-ID detection, Replace ID shortcut), Backup QR in Phone Remote & Sync. Installed and launched on the LG TV; helper remote 0.9.0. Keeps EPG/reminders/remote.')],
  [path.join(root, 'Lucifer-AstraX-Tizen-0.9.0.wgt'), cap('tizen',
    'Lucifer AstraX 0.9.0 - Samsung Tizen TV WGT (UNSIGNED)\n' +
    'NEW Smart Source Failover, Source health dashboard + Replace ID shortcut, Backup QR. Keeps EPG/reminders/NOW-NEXT HUD. Must be signed with your Samsung/Tizen certificate profile before installing; Tizen cannot host the phone-remote LAN server (Backup QR works without it).')],
]
;(async () => {
  const note =
    'LUCIFER ASTRAX 1.1.0 / TV 0.9.0 / phone 1.8.0 - Smart Source Failover, Source Health & Backup QR PUBLISHED\n' +
    'GitHub: https://github.com/luciferopensource/Lucifer-AstraX\n' +
    'Release: https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-001203\n' +
    'GitLab mirror: https://gitlab.com/luciferopensource/Lucifer-AstraX\n' +
    'Manifest mirror: https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json\n\n' +
    'Every channel now tries multiple sources/mirrors automatically when playback fails (phone, Android TV native ExoPlayer, LG webOS/Tizen and Windows web player). Source health dashboard shows latency, channel count, last success, errors and EXPIRED ID detection with a one-tap Replace StreamBox ID shortcut. Backup file + Backup QR export/import (TV/Desktop QR <-> phone scan, phone QR display/scan).\n' +
    'Verified: desktop dev health dashboard/failover helper/backup QR; Android phone emulator (dashboard auto-refresh, Replace ID, Export backup QR, Import backup QR scanner); Android TV 0.9.0 emulator health/backup observer; LG real TV 0.9.0 installed + helper 0.9.0.\n' +
    'Windows EXE 122 MB is over the Telegram bot limit - download from release page or OneDrive Desktop/Downloads.'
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
  for (const [shot, caption] of [['astrax-source-health.png', 'Source health dashboard (Windows/TV overlay)'], ['astrax-phone-source-health.png', 'Source health dashboard (Android phone)'], ['astrax-backup-qr.png', 'Backup QR in Phone Remote & Sync (TV/Desktop)'], ['astrax-phone-backup-qr.png', 'Export backup QR (Android phone)']]) {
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
