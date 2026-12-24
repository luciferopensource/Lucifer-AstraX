/* Sends the Lucifer AstraX Playback Polish (1.2.0 / TV 0.10.0 / phone 1.9.0) release. */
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
    'Lucifer AstraX 1.9.0 - Android phone APK (versionCode 14)\n' +
    'NEW Playback Polish: Quality (Auto/1080p/720p/480p), Audio track & language, Subtitles (Off/Auto/tracks), Aspect ratio (Fit/Fill/Zoom/16:9/4:3), Auto-reconnect + Buffer size (15/30/45/60s), Sleep timer, Continue watching / VOD resume. Phone extras: Picture-in-Picture (Android 8+), double-tap seek ±10s, brightness swipe (left) and volume swipe (right). Keeps Smart Source Failover, Source health, Replace ID, Backup QR, EPG & Phone Remote. Same signing key -> installs over old app keeping data.')],
  [path.join(root, 'Lucifer-AstraX-AndroidTV.apk'), cap('androidtv',
    'Lucifer AstraX 0.10.0 - Android TV APK (versionCode 11)\n' +
    'NEW Playback Polish in native ExoPlayer + TV controls bar: press Menu, Left/Right to choose Quality / Audio / Subs / Aspect / Buffer / Sleep / Reconnect, OK to open. Prefs & resume points sync with the TV UI. Auto-reconnect on network drop, sleep timer, VOD Continue watching. Keeps Smart Source Failover, Source health, Backup QR, EPG & Phone Remote. Same package/key keeps data.')],
  [path.join(root, 'Lucifer-AstraX-webOS-0.10.0.ipk'), cap('webos',
    'Lucifer AstraX 0.10.0 - LG webOS TV IPK\n' +
    'NEW Playback Polish: Quality/audio/subtitles/aspect (Fit/Fill/Zoom/16:9/4:3), auto-reconnect, buffer size, sleep timer, Continue watching / VOD resume. Helper 0.10.0. Built with the full Playback polish overlay; verify in-app when your TV is online (it was unreachable during the final 0.10.0 check). Keeps Smart Source Failover, Source health, Backup QR, EPG/reminders & remote.')],
  [path.join(root, 'Lucifer-AstraX-Tizen-0.10.0.wgt'), cap('tizen',
    'Lucifer AstraX 0.10.0 - Samsung Tizen TV WGT (UNSIGNED)\n' +
    'NEW Playback Polish: quality, audio, subtitles, aspect, auto-reconnect, buffer size, sleep timer and VOD resume / Continue watching. Keeps Smart Source Failover, Source health, Backup QR, EPG/reminders & NOW/NEXT HUD. Must be signed with your Samsung/Tizen certificate profile before installing; Tizen cannot host the phone-remote LAN server.')],
]
;(async () => {
  const note =
    'LUCIFER ASTRAX 1.2.0 / TV 0.10.0 / PHONE 1.9.0 - PLAYBACK POLISH PUBLISHED\n' +
    'GitHub release: https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-014257\n' +
    'Repo: https://github.com/luciferopensource/Lucifer-AstraX  |  GitLab: https://gitlab.com/luciferopensource/Lucifer-AstraX\n' +
    'Manifest: https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json\n\n' +
    'Quality Auto/1080p/720p/480p · Audio track/language · Subtitles Off/Auto/tracks · Aspect Fit/Fill/Zoom/16:9/4:3 · Auto-reconnect + Buffer 15/30/45/60s · Sleep timer 15-90 min · VOD resume with Continue watching row + Resume/Start over prompt.\n' +
    'Phone: PiP (Android 8+), double-tap seek, brightness/volume swipe. Android TV native: Menu opens Playback controls bar; prefs sync both ways with the TV UI.\n' +
    'Verified: desktop dev + packaged EXE 1.2.0 (HLS + DASH quality, Apple BipBop subtitles, 4:3, buffer, reconnect, sleep, VOD resume/Continue watching); Android phone emulator 1.9.0 (controls/dialogs, aspect 4:3, sleep chip, brightness/volume swipe); Android TV emulator 0.10.0 (native controls bar, D-pad Aspect 4:3, WebView<->native prefs sync). LG real TV unreachable during final check; 0.10.0 IPK ready.\n' +
    'Windows EXE 1.2.0 (122 MB) is over the Telegram bot limit - use the release link or OneDrive Desktop/Downloads.'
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
    ['astrax-phone-playback-controls.png', 'Playback Polish - Android phone player controls (Quality, Audio, Subtitles, Aspect, Sleep, PiP, Fullscreen)'],
    ['astrax-androidtv-playback-controls.png', 'Playback Polish - Android TV native controls bar + Aspect 4:3'],
    ['astrax-continue-watching.png', 'Continue watching row on Home (VOD resume)'],
    ['astrax-resume-prompt.png', 'Resume / Start over prompt when reopening a VOD'],
    ['astrax-playback-subtitles.png', 'Subtitles picker (HLS, DASH, native text tracks)'],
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
