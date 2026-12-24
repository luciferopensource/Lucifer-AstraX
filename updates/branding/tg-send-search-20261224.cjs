/* Sends the Lucifer AstraX Powerful Search + Filters / Collections release. */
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
    'Lucifer AstraX 1.10.0 - Android phone APK (versionCode 15)\n' +
    'NEW Powerful Search + Filters: one search for Channels + TV Guide (EPG) + VOD, filters Favourites only / Language / Category / HD-4K / Source / Country, live counts.\n' +
    'NEW Favourites folders, custom groups, Hide channels (also in preview), Reorder channels (drag or arrows). Settings adds folders/groups and hide/reorder rows.\n' +
    'Keeps Playback Polish, Smart Source Failover, Source Health, Replace ID, Backup QR, EPG & Phone Remote. Same signing key -> installs over old app keeping data.')],
  [path.join(root, 'Lucifer-AstraX-AndroidTV.apk'), cap('androidtv',
    'Lucifer AstraX 0.11.0 - Android TV APK (versionCode 12)\n' +
    'NEW Powerful Search: channels + EPG + VOD, Favourites-only / Language / Category / HD-4K / Source / Country filters, TV on-screen keyboard + D-pad dialogs.\n' +
    'NEW Favourites & Collections: folders, custom groups, hidden channels, reorder channels (Up/Down, paginated). Hidden/order applied to Home cards.\n' +
    'Keeps Playback Polish native controls, Smart Source Failover, Source Health, Backup QR, EPG & Phone Remote. Same package/key keeps data.')],
  [path.join(root, 'Lucifer-AstraX-webOS-0.11.0.ipk'), cap('webos',
    'Lucifer AstraX 0.11.0 - LG webOS TV IPK\n' +
    'NEW Powerful Search + filters (channels + EPG + VOD) and Favourites & Collections (folders, groups, hidden, reorder), TV OSK. Helper 0.11.0. Built with same pipeline; LG real TV was unreachable on LAN during this release check, verify when online.')],
  [path.join(root, 'Lucifer-AstraX-Tizen-0.11.0.wgt'), cap('tizen',
    'Lucifer AstraX 0.11.0 - Samsung Tizen TV WGT (UNSIGNED)\n' +
    'NEW Powerful Search + filters and Favourites folders / custom groups / hide / reorder. Keeps Playback Polish, Failover, Source health, Backup QR, EPG. Sign with your Samsung/Tizen certificate profile before installing.')],
]
;(async () => {
  const note =
    'LUCIFER ASTRAX 1.3.0 / TV 0.11.0 / PHONE 1.10.0 - POWERFUL SEARCH + FILTERS PUBLISHED\n' +
    'GitHub release: https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-023220\n' +
    'Repo: https://github.com/luciferopensource/Lucifer-AstraX  |  GitLab: https://gitlab.com/luciferopensource/Lucifer-AstraX\n' +
    'Manifest: https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json\n\n' +
    'Ek search me Channels + EPG programmes + VOD. Filters: Favourites only, Language, Category, HD/4K/SD, Source, Country.\n' +
    'Favourites folders, custom groups (any channels), channel Hide (Home/Browse/Search/Favourites/guide se remove) aur Reorder (Home/Browse/Search/collections par apply).\n' +
    'Verified: Windows dev overlay (search 1254 ch / 318 news + 1239 EPG scan, VOD JSON metadata, folder add/hide/unhide/reorder/pages, Home DOM order) + packaged EXE 1.3.0; Android phone 1.10.0 (search news = 317 channels + 7084 programmes, filters/category dialog, folders + create folder, ReorderActivity arrows/reset); Android TV 0.11.0 (search screen + news scan, Favourites & Collections). LG real TV unreachable during final check.\n' +
    'Windows EXE 1.3.0 (122 MB) bot limit se bada hai - release link/OneDrive use karein.'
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
    ['astrax-powerful-search.png', 'Powerful Search + Filters (TV/Desktop overlay)'],
    ['astrax-favourites-collections.png', 'Favourites & Collections - folders, groups, hidden, reorder (TV/Desktop)'],
    ['astrax-phone-powerful-search.png', 'Powerful Search on Android phone - channels + EPG + VOD + filters'],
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
