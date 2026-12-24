'use strict'
/*
 * Shared TV staging helpers for the LG webOS IPK and Samsung Tizen WGT builds.
 *
 * The TV frontend is the same patched web bundle the desktop app runs (built
 * by vistaar-desktop/desktop/scripts/build-tv-web.cjs from tv-base + the
 * desktop overlay), rebranded and packaged as a webOS/Tizen TV application.
 */
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { execFileSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const DESKTOP = path.join(ROOT, 'vistaar-desktop', 'desktop')
const WEB = path.join(DESKTOP, 'web')
const UPDATES = __dirname

const APP_ID = 'com.luciferopensource.iptv.webos'
const SERVICE_ID = 'com.luciferopensource.iptv.webos.service'
const BRAND = 'LUCIFER ASTRAX'
const DEFAULT_VERSION = '0.12.0'
const MANIFEST_URL = 'https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json'

function fail(message) { throw new Error('[tv-app] ' + message) }

function replaceOnce(text, from, to, label) {
  const at = text.indexOf(from)
  if (at < 0) fail('anchor missing: ' + label)
  if (text.indexOf(from, at + from.length) >= 0) fail('anchor not unique: ' + label)
  return text.slice(0, at) + to + text.slice(at + from.length)
}

function replaceAll(text, from, to, label, minimum) {
  const count = text.split(from).length - 1
  if (count < (minimum || 1)) fail('anchor missing: ' + label + ' (found ' + count + ')')
  return text.split(from).join(to)
}

/** Re-run the desktop staging step so web/ reflects the latest tv-base + overlay. */
function stageWebAssets() {
  execFileSync(process.execPath, [path.join(DESKTOP, 'scripts', 'build-tv-web.cjs')], { cwd: DESKTOP, stdio: 'inherit' })
  for (const f of ['app.js', 'theme.css', 'desktop-config.js', 'desktop-overlay.js']) {
    if (!fs.existsSync(path.join(WEB, f))) fail('staged web asset missing: ' + f)
  }
}

/** Apply the TV package identity, rebranding, update feed and updater to web/app.js. */
function buildTVAppJs(version, platform) {
  let app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8')

  if (!/var kT="[^"]+"/.test(app)) fail('version anchor var kT missing')
  app = app.replace(/var kT="[^"]+"/, 'var kT="' + version + '"')

  // webOS helper service (Luna). Harmless on Tizen, which has no PalmServiceBridge.
  app = replaceOnce(app, 'luna://com.vistaar.tv.webos.service/', 'luna://' + SERVICE_ID + '/', 'service id')

  // Visible rebranding. The overlay replaces the splash/header mark with the
  // premium AstraX emblem and appends the OPEN SOURCE IPTV sub-label.
  app = replaceAll(app, 'Vs(40),"Vistaar"', 'Vs(40),"LUCIFER ASTRAX"', 'brand headers', 4)
  app = replaceOnce(app, 'G("div",{class:"sname"},"Vistaar")', 'G("div",{class:"sname"},"LUCIFER ASTRAX")', 'splash name')
  app = replaceOnce(app, '"Welcome to Vistaar"', '"Welcome to ' + BRAND + '"', 'welcome title')
  app = replaceAll(app, '"StreamBox needs the Vistaar helper service on this TV"', '"StreamBox needs the Lucifer AstraX helper service on this TV"', 'helper error', 1)
  app = replaceOnce(app,
    'Vistaar is a media player only. It does not host, store or provide any content. Vistaar is not affiliated',
    BRAND + ' is a media player only. It does not host, store or provide any content. ' + BRAND + ' is not affiliated',
    'disclaimer')
  app = replaceOnce(app, '"Choose the screen Vistaar opens on."', '"Choose the screen Lucifer AstraX opens on."', 'startup intro')
  app = replaceOnce(app, 'desc:"Looks for a newer Vistaar on GitHub"', 'desc:"Checks the Lucifer AstraX TV update feed"', 'update desc')
  app = replaceOnce(app, 'desc:"What Vistaar is, and is not"', 'desc:"What Lucifer AstraX is, and is not"', 'disclaimer desc')
  app = replaceOnce(app,
    '{label:"Documentation",desc:"Guides and how it works",value:"fortyseven.dev/projects/vistaar",kind:"info"},',
    '', 'documentation row')
  app = replaceOnce(app,
    'value:"github.com/fortysev-en/vistaar",kind:"info"',
    'value:"github.com/luciferopensource/Lucifer-AstraX",kind:"info"', 'github row')

  // Settings > About > Check for updates now reads the shared LUCIFER manifest
  // and opens the TV updater popup when a newer package exists.
  const start = app.indexOf('async function I(){u="Checking')
  const endMark = 'async function R(){p||(p=!0'
  const end = app.indexOf(endMark, start)
  if (start < 0 || end < 0) fail('update check function anchors missing')
  const oldFn = app.slice(start, end)
  if (oldFn.indexOf('fortysev-en/vistaar') < 0) fail('unexpected update check function')
  const newFn = 'async function I(){u="Checking\\u2026",E();try{let key=(window.LuciferTVUpdater&&window.LuciferTVUpdater.platform)||"webos",' +
    'q=await(await fetch("' + MANIFEST_URL + '",{cache:"no-store"})).json(),' +
    'rel=q&&q.platforms&&(q.platforms[key]||q.platforms.webos),te=String(rel&&(rel.version||rel.versionName)||"").replace(/^v/,"");if(!te)throw 0;' +
    'let ae=te.split(".").map(Number),fe=kT.split(".").map(Number),cmp=!1;for(let i=0;i<3;i++)if((ae[i]||0)!==(fe[i]||0)){cmp=(ae[i]||0)>(fe[i]||0);break}' +
    'u=cmp?`Version ${te} available`:"You\\u2019re up to date";if(cmp&&window.LuciferTVUpdater)window.LuciferTVUpdater.show(rel)}catch{u="Couldn\\u2019t check"}E()}'
  app = app.slice(0, start) + newFn + app.slice(end)

  // TV-friendly hint on the Free TV playlist editor.
  app = replaceOnce(app,
    'Type directly or click to edit. Ctrl+A select all, Ctrl+C copy, Ctrl+V paste, Enter loads the link.',
    'Use the on-screen keyboard below, or click the link with the Magic Remote to type. Press Go to load it.',
    'playlist hint')

  const updater = fs.readFileSync(path.join(UPDATES, 'tv-updater.js'), 'utf8')
    .replace(/__APP_VERSION__/g, version)
    .replace(/__TV_PLATFORM__/g, platform)
  const js = app + '\n;\n' + updater + '\n'
  try {
    new vm.Script(js, { filename: 'app-' + platform + '.js' })
  } catch (err) {
    fail('patched app.js has a syntax error: ' + err.message)
  }
  return js
}

const INDEX_HTML = '<!doctype html>\n' +
  '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=1920, height=1080">\n' +
  '<title>' + BRAND + '</title><link rel="stylesheet" href="theme.css"></head>\n' +
  '<body><div id="app"></div><script src="desktop-config.js"></script><script src="desktop-overlay.js"></script><script src="app.js"></script></body></html>\n'

/** Write the shared web app files to destDir. Icons are written separately. */
function writeWebApp(destDir, version, platform) {
  fs.mkdirSync(destDir, { recursive: true })
  const appJs = buildTVAppJs(version, platform)
  fs.writeFileSync(path.join(destDir, 'app.js'), appJs)
  for (const f of ['theme.css', 'desktop-config.js', 'desktop-overlay.js']) {
    fs.copyFileSync(path.join(WEB, f), path.join(destDir, f))
  }
  fs.writeFileSync(path.join(destDir, 'index.html'), INDEX_HTML)
  return appJs
}

async function writeIcons(destDir, sizes) {
  const sharp = require(path.join(DESKTOP, 'node_modules', 'sharp'))
  const src = path.join(DESKTOP, 'assets', 'icon.png')
  for (const [file, size] of Object.entries(sizes)) {
    const name = /\.\w+$/.test(file) ? file : file + '.png'
    await sharp(src)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(path.join(destDir, name))
  }
}

module.exports = {
  ROOT, DESKTOP, WEB, UPDATES,
  APP_ID, SERVICE_ID, BRAND, DEFAULT_VERSION, MANIFEST_URL,
  stageWebAssets, buildTVAppJs, writeWebApp, writeIcons,
}
