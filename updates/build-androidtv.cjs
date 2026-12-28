#!/usr/bin/env node
/*
 * Stages the Lucifer AstraX Android TV app:
 *  - builds the new TV web frontend (same UI/features as webOS/Tizen) for
 *    platform "androidtv" (manifest platform androidtv, raw CORS-safe updater)
 *  - copies the WebView assets + bridge/hook scripts into lucifer-astrax/app
 *  - generates Lucifer AstraX launcher icons + Android TV banner
 *  - optionally builds the debug APK with Gradle 8.7
 *
 * Usage: node updates/build-androidtv.cjs [version] [--build]
 */
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const tv = require('./tv-app-build.cjs')

const args = process.argv.slice(2)
const BUILD = args.includes('--build')
const VERSION = (args.find((a) => /^\d+\.\d+\.\d+/.test(a))) || process.env.TV_VERSION || tv.DEFAULT_VERSION
const ROOT = tv.ROOT
const APP = path.join(ROOT, 'lucifer-astrax', 'app')
const ASSETS = path.join(APP, 'src', 'main', 'assets', 'web')
const RES = path.join(APP, 'src', 'main', 'res')
const UPDATES_BUILD = path.join(__dirname, 'build')
const TV_DIR = path.join(__dirname, 'androidtv')

const INDEX = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=1920, height=1080">
<title>${tv.BRAND}</title><link rel="stylesheet" href="theme.css"></head>
<body><div id="app"></div><script src="android-tv-bridge.js"></script><script src="desktop-config.js"></script><script src="desktop-overlay.js"></script><script src="app.js"></script><script src="android-tv-hook.js"></script></body></html>
`

// tv-base was built for Chromium 67+ (BigInt in the free-list hash, optional
// catch binding, async/await). Older Android TV WebViews (Chrome 52 on the
// API 24 emulator) need a Chrome 52-compatible bundle, so downlevel the same
// patched TV scripts with esbuild and replace the BigInt hash with a stable
// 60-bit pair of FNV-1a/Murmur-mixed 32-bit hashes (same "f"+hex id shape).
const OLD_HASH = 'var sF=(1n<<64n)-1n;function oF(h){let r=0xcbf29ce484222325n;for(let o=0;o<h.length;o++)r^=BigInt(h.charCodeAt(o)),r=r*0x100000001b3n&sF;return r}function Yf(h){return"f"+(oF(h)>>1n).toString(16)}'
const NEW_HASH = 'function oF(h){let a=0x811c9dc5,b=0x9e3779b9;for(let i=0;i<h.length;i++){let c=h.charCodeAt(i);a=Math.imul(a^c,0x01000193)>>>0;b=Math.imul(b^c,0x85ebca6b)>>>0;b=(b+(a>>>13))>>>0}return("00000000"+a.toString(16)).slice(-8)+("00000000"+b.toString(16)).slice(-8)}function Yf(h){return"f"+oF(h).slice(0,15)}'

async function downlevel(name, src) {
  const esbuild = require(path.join(ROOT, 'lucifer-astrax', 'web', 'node_modules', 'esbuild'))
  let code = src
  if (name === 'app.js') {
    if (!code.includes(OLD_HASH)) throw new Error('androidtv hash anchor missing')
    code = code.replace(OLD_HASH, NEW_HASH)
  }
  const r = await esbuild.transform(code, { loader: 'js', target: 'chrome52', minify: true, legalComments: 'none' })
  for (const w of r.warnings || []) console.warn('[androidtv] ' + name + ': ' + w.text)
  fs.writeFileSync(path.join(ASSETS, name), r.code)
}

async function stageWeb() {
  tv.stageWebAssets()
  const appJs = tv.buildTVAppJs(VERSION, 'androidtv')
  fs.rmSync(ASSETS, { recursive: true, force: true })
  fs.mkdirSync(ASSETS, { recursive: true })
  await downlevel('app.js', appJs)
  for (const f of ['theme.css', 'desktop-config.js', 'desktop-overlay.js']) {
    if (f.endsWith('.css')) fs.copyFileSync(path.join(tv.WEB, f), path.join(ASSETS, f))
    else await downlevel(f, fs.readFileSync(path.join(tv.WEB, f), 'utf8'))
  }
  for (const f of ['android-tv-bridge.js', 'android-tv-hook.js']) {
    fs.copyFileSync(path.join(TV_DIR, f), path.join(ASSETS, f))
  }
  fs.writeFileSync(path.join(ASSETS, 'index.html'), INDEX)
  console.log('[androidtv] staged Chrome-52 web assets:', fs.readdirSync(ASSETS).length, 'files')
}

async function stageIcons() {
  const sharp = require(path.join(tv.DESKTOP, 'node_modules', 'sharp'))
  const src = path.join(tv.DESKTOP, 'assets', 'icon.png')
  const mips = { 'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192 }
  for (const [dir, size] of Object.entries(mips)) {
    const outDir = path.join(RES, dir)
    fs.mkdirSync(outDir, { recursive: true })
    await sharp(src).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ palette: true, quality: 95, compressionLevel: 9 }).toFile(path.join(outDir, 'ic_launcher.png'))
  }
  const icon64 = fs.readFileSync(src).toString('base64')
  const bannerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#06091a"/><stop offset="0.5" stop-color="#111a46"/><stop offset="1" stop-color="#07091c"/></linearGradient>
      <radialGradient id="glow" cx="0.22" cy="0.46" r="0.62"><stop offset="0" stop-color="#7b4dff" stop-opacity="0.45"/><stop offset="1" stop-color="#7b4dff" stop-opacity="0"/></radialGradient>
      <radialGradient id="glow2" cx="0.86" cy="0.82" r="0.55"><stop offset="0" stop-color="#27b6ff" stop-opacity="0.28"/><stop offset="1" stop-color="#27b6ff" stop-opacity="0"/></radialGradient>
      <linearGradient id="brandline" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f4c85a"/><stop offset="0.5" stop-color="#8a6bff"/><stop offset="1" stop-color="#38e8ff"/></linearGradient>
      <linearGradient id="wordgrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c9b4ff"/><stop offset="1" stop-color="#57d4ff"/></linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#bg)"/>
    <rect width="640" height="360" fill="url(#glow)"/>
    <rect width="640" height="360" fill="url(#glow2)"/>
    <ellipse cx="146" cy="180" rx="118" ry="118" fill="#5b5bff" opacity="0.34"/>
    <image x="36" y="70" width="220" height="220" href="data:image/png;base64,${icon64}"/>
    <text x="286" y="138" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="800" fill="#f7f8fc" letter-spacing="1">OPEN SOURCE</text>
    <text x="286" y="180" font-family="Segoe UI, Arial, sans-serif" font-size="36" font-weight="800" fill="url(#wordgrad)" letter-spacing="4">IPTV</text>
    <rect x="287" y="198" width="252" height="3.5" rx="1.75" fill="url(#brandline)" opacity="0.95"/>
    <text x="287" y="226" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="600" fill="#b7c2e6" letter-spacing="1.9">YOUR CHANNELS. YOUR UNIVERSE.</text>
  </svg>`
  const bannerDir = path.join(RES, 'drawable-xhdpi')
  fs.mkdirSync(bannerDir, { recursive: true })
  await sharp(Buffer.from(bannerSvg)).png({ palette: true, quality: 95, compressionLevel: 9 }).toFile(path.join(bannerDir, 'tv_banner.png'))
  console.log('[androidtv] icons + banner staged')
}

async function main() {
  await stageWeb()
  await stageIcons()
  if (!BUILD) return
  // Keep Android package metadata (what aapt / Android Settings / the package installer show) in sync with the TV version.
  // Earlier builds left build.gradle.kts at 0.13.21/35 while the web bundle said 0.13.2x+.
  try {
    const vm = /^(\d+)\.(\d+)\.(\d+)/.exec(VERSION) || [0, 0, 0, 0]
    const code = Number(vm[1]) * 10000 + Number(vm[2]) * 100 + Number(vm[3])
    const gradlePath = path.join(APP, 'build.gradle.kts')
    let g = fs.readFileSync(gradlePath, 'utf8')
    g = g.replace(/versionCode\s*=\s*\d+/, 'versionCode = ' + code).replace(/versionName\s*=\s*"[^"]*"/, 'versionName = "' + VERSION + '"')
    fs.writeFileSync(gradlePath, g)
    console.log('[androidtv] gradle versionName=' + VERSION + ' versionCode=' + code)
  } catch (e) { console.log('[androidtv] could not sync gradle version: ' + (e && e.message || e)) }
  const gradle = process.env.GRADLE_BIN || 'C:\\Users\\shank\\android-tools\\gradle\\gradle-8.7\\bin\\gradle.bat'
  const env = {
    ...process.env,
    JAVA_HOME: process.env.JAVA_HOME || 'C:\\Users\\shank\\android-tools\\jdk\\jdk-17.0.21.1+2',
    ANDROID_HOME: process.env.ANDROID_HOME || 'C:\\Users\\shank\\android-tools\\sdk',
  }
  const r = spawnSync(gradle, [':app:assembleDebug', '--console=plain', '-Pkotlin.compiler.execution.strategy=in-process'], {
    cwd: path.join(ROOT, 'lucifer-astrax'), env, stdio: 'inherit', shell: true,
  })
  if (r.status !== 0) throw new Error('gradle assembleDebug failed with exit code ' + r.status)
  const apk = path.join(APP, 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
  if (!fs.existsSync(apk)) throw new Error('Android TV APK missing after build: ' + apk)
  fs.mkdirSync(UPDATES_BUILD, { recursive: true })
  const out = path.join(UPDATES_BUILD, `Lucifer-AstraX-AndroidTV-${VERSION}.apk`)
  fs.copyFileSync(apk, out)
  fs.writeFileSync(path.join(UPDATES_BUILD, 'tv-androidtv.json'), JSON.stringify({
    platform: 'androidtv', version: VERSION, packageId: 'com.lucifer.tv', versionCode: (function(){const m=/^(\d+)\.(\d+)\.(\d+)/.exec(VERSION)||[0,0,0,0]; return Number(m[1])*10000+Number(m[2])*100+Number(m[3]);})(),
    file: path.basename(out), size: fs.statSync(out).size, builtAt: new Date().toISOString(),
  }, null, 2) + '\n')
  console.log(`[androidtv] built ${out} (${fs.statSync(out).size} bytes) v${VERSION}`)
}

main().catch((e) => { console.error('[androidtv] ' + (e && e.message || e)); process.exit(1) })
