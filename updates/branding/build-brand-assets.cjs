'use strict'
/* Generates every Lucifer AstraX brand asset from the new cosmic logo source
 * (updates/branding/astraX-logo-source.png) and applies it to Windows/TV,
 * Android phone, Android TV, legacy webOS/Tizen icon sources and the shared
 * overlay brand mark. Run from anywhere: node updates/branding/build-brand-assets.cjs */
const fs = require('fs')
const path = require('path')
const sharp = require(path.resolve(__dirname, '../../lucifer-astrax/desktop/node_modules/sharp'))
const OUT = __dirname
const ROOT = path.resolve(__dirname, '../..')
const SOURCE = path.join(OUT, 'astraX-logo-source.png')
const RADIUS_RATIO = 0.225

async function roundedPng(sourceBuffer, size, radiusRatio, out, opts = {}) {
  const resized = await sharp(sourceBuffer).resize(size, size, { fit: 'cover' }).png().toBuffer()
  const r = Math.round(size * radiusRatio)
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}" fill="#fff"/></svg>`)
  await sharp(resized).composite([{ input: mask, blend: 'dest-in' }]).png({ palette: true, quality: 95, compressionLevel: 9 }).toFile(out)
  return out
}

async function circlePng(sourceBuffer, size, out) {
  const resized = await sharp(sourceBuffer).resize(size, size, { fit: 'cover' }).png().toBuffer()
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`)
  await sharp(resized).composite([{ input: mask, blend: 'dest-in' }]).png({ palette: true, quality: 95, compressionLevel: 9 }).toFile(out)
  return out
}

async function writeAdaptiveForeground(rounded1024, out) {
  const inner = await sharp(rounded1024).resize(300, 300).png().toBuffer()
  await sharp({ create: { width: 432, height: 432, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: inner, left: 66, top: 66 }])
    .png({ palette: true, quality: 95, compressionLevel: 9 })
    .toFile(out)
  return out
}

async function writeBanner(rounded1024, out) {
  const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="560" viewBox="0 0 1280 560">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#070A1C"/>
      <stop offset="0.45" stop-color="#101A45"/>
      <stop offset="1" stop-color="#060818"/>
    </linearGradient>
    <radialGradient id="glow1" cx="22%" cy="30%" r="55%">
      <stop offset="0" stop-color="#7B4DFF" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#7B4DFF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="78%" cy="72%" r="55%">
      <stop offset="0" stop-color="#27B6FF" stop-opacity="0.30"/>
      <stop offset="1" stop-color="#27B6FF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="line" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#F7D98B"/>
      <stop offset="0.45" stop-color="#8A6BFF"/>
      <stop offset="1" stop-color="#38E8FF"/>
    </linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="22"/></filter>
  </defs>
  <rect width="1280" height="560" fill="url(#bg)"/>
  <rect width="1280" height="560" fill="url(#glow1)"/>
  <rect width="1280" height="560" fill="url(#glow2)"/>
  <ellipse cx="252" cy="286" rx="188" ry="188" fill="#5B5BFF" opacity="0.34" filter="url(#blur)"/>
  <text x="500" y="228" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="56" font-weight="800" fill="#F5F7FF" letter-spacing="3">OPEN SOURCE IPTV</text>
  <rect x="500" y="258" width="470" height="4" rx="2" fill="url(#line)"/>
  <text x="500" y="318" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="29" font-weight="600" fill="#C8D1F5" letter-spacing="4.5">YOUR CHANNELS. YOUR UNIVERSE.</text>
  <text x="500" y="382" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="22" font-weight="500" fill="#8F9BC9" letter-spacing="1.2">Windows &#183; Android &#183; Android TV &#183; LG webOS &#183; Samsung Tizen</text>
  </svg>`
  const logo = await sharp(rounded1024).resize(360, 360).png().toBuffer()
  await sharp(Buffer.from(bgSvg))
    .composite([{ input: logo, left: 68, top: 100 }])
    .png({ compressionLevel: 9 })
    .toFile(out)
  return out
}

function updateOverlay() {
  const overlayPath = path.join(ROOT, 'lucifer-astrax', 'desktop', 'overlay', 'desktop-overlay.js')
  if (!fs.existsSync(overlayPath)) return
  const markB64 = fs.readFileSync(path.join(OUT, 'astraX-mark-320.png')).toString('base64')
  let ov = fs.readFileSync(overlayPath, 'utf8')
  const next = ov.replace(/const ASTRAX_MARK_DATA = 'data:image\/png;base64,[^']*'/, "const ASTRAX_MARK_DATA = 'data:image/png;base64," + markB64 + "'")
  if (next === ov && !ov.includes("data:image/png;base64," + markB64 + "'")) throw new Error('overlay ASTRAX_MARK_DATA not found')
  ov = next
  ov = ov.replace(
    '.vs-brand-mark{background:radial-gradient(circle at 50% 40%,#1d2256 0%,#0c0f26 45%,#04050b 100%)!important;border:1px solid rgba(247,222,154,.42);border-radius:12px;padding:3px;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;flex:none;box-shadow:0 0 18px rgba(124,92,255,.26),inset 0 1px 0 rgba(255,255,255,.18)}',
    '.vs-brand-mark{background:#050812!important;border:0!important;border-radius:13px;padding:0!important;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;flex:none;box-shadow:0 4px 16px rgba(76,64,255,.38)}'
  )
  ov = ov.replace(
    '.vs-brand-mark svg,.vs-brand-mark img{display:block;width:100%;height:100%;object-fit:contain}',
    '.vs-brand-mark svg,.vs-brand-mark img{display:block;width:100%;height:100%;object-fit:cover;border-radius:12px}'
  )
  ov = ov.replace(
    '.smark.vs-splash-mark{width:176px;height:176px;border-radius:42px;padding:6px;background:radial-gradient(circle at 50% 38%,#1d2256 0%,#0c0f26 48%,#04050b 100%)!important;border:1px solid rgba(247,222,154,.42);box-shadow:0 0 46px rgba(124,92,255,.30),inset 0 1px 0 rgba(255,255,255,.18)}',
    '.smark.vs-splash-mark{width:176px;height:176px;border-radius:38px;padding:0;background:#050812!important;border:0;box-shadow:0 0 52px rgba(84,104,255,.46),0 0 24px rgba(168,64,255,.30)}'
  )
  fs.writeFileSync(overlayPath, ov)
  console.log('updated overlay ASTRAX_MARK_DATA (' + markB64.length + ' base64 chars) + brand mark CSS')
}

async function writeAll() {
  if (!fs.existsSync(SOURCE)) throw new Error('missing logo source: ' + SOURCE)
  const srcBuf = fs.readFileSync(SOURCE)

  // Branding folder PNG variants (old SVG logo sources are removed).
  for (const f of ['astraX-icon.svg', 'astraX-mark.svg']) {
    const p = path.join(OUT, f)
    if (fs.existsSync(p)) fs.unlinkSync(p)
  }
  await sharp(srcBuf).resize(1024, 1024).png({ palette: true, quality: 95, compressionLevel: 9 }).toFile(path.join(OUT, 'astraX-icon-1024.png'))
  await roundedPng(srcBuf, 1024, RADIUS_RATIO, path.join(OUT, 'astraX-icon-rounded-1024.png'))
  await roundedPng(srcBuf, 512, RADIUS_RATIO, path.join(OUT, 'astraX-splash-512.png'))
  await roundedPng(srcBuf, 1024, RADIUS_RATIO, path.join(OUT, 'astraX-mark-1024.png'))
  await roundedPng(srcBuf, 320, RADIUS_RATIO, path.join(OUT, 'astraX-mark-320.png'), { palette: true })
  await writeAdaptiveForeground(path.join(OUT, 'astraX-icon-rounded-1024.png'), path.join(OUT, 'astraX-adaptive-foreground-432.png'))
  await writeBanner(path.join(OUT, 'astraX-icon-rounded-1024.png'), path.join(OUT, 'astraX-banner-1280.png'))
  fs.copyFileSync(path.join(OUT, 'astraX-banner-1280.png'), path.join(ROOT, 'Lucifer-AstraX-banner.png'))

  // Windows / shared TV web-desktop icon source; delete old vector icons.
  const deskAssets = path.join(ROOT, 'lucifer-astrax', 'desktop', 'assets')
  fs.copyFileSync(path.join(OUT, 'astraX-icon-rounded-1024.png'), path.join(deskAssets, 'icon.png'))
  for (const f of ['icon-astraX.svg', 'icon-lucifer.svg']) {
    const p = path.join(deskAssets, f)
    if (fs.existsSync(p)) fs.unlinkSync(p)
  }

  // Android phone icons + in-app header/splash mark.
  const phoneRes = path.join(ROOT, 'lucifer-astrax-phone', 'android', 'app', 'src', 'main', 'res')
  const dens = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
  for (const [dpi, size] of Object.entries(dens)) {
    const dir = path.join(phoneRes, 'mipmap-' + dpi)
    fs.mkdirSync(dir, { recursive: true })
    await roundedPng(srcBuf, size, RADIUS_RATIO, path.join(dir, 'ic_launcher.png'))
    await circlePng(srcBuf, size, path.join(dir, 'ic_launcher_round.png'))
  }
  const nodpi = path.join(phoneRes, 'drawable-nodpi')
  fs.mkdirSync(nodpi, { recursive: true })
  fs.copyFileSync(path.join(OUT, 'astraX-splash-512.png'), path.join(nodpi, 'ic_splash_mark.png'))
  fs.copyFileSync(path.join(OUT, 'astraX-adaptive-foreground-432.png'), path.join(nodpi, 'ic_launcher_foreground.png'))
  for (const f of ['ic_splash_mark.xml', 'ic_launcher_foreground.xml', 'ic_launcher_monochrome.xml']) {
    const p = path.join(phoneRes, 'drawable', f)
    if (fs.existsSync(p)) fs.unlinkSync(p)
  }
  const phoneBrand = path.join(ROOT, 'lucifer-astrax-phone', 'branding')
  fs.copyFileSync(path.join(OUT, 'astraX-splash-512.png'), path.join(phoneBrand, 'launcher-icon', 'lucifer-icon-512.png'))
  const oldPhoneSvg = path.join(phoneBrand, 'launcher-icon', 'lucifer-icon.svg')
  if (fs.existsSync(oldPhoneSvg)) fs.unlinkSync(oldPhoneSvg)
  fs.mkdirSync(path.join(phoneBrand, 'adaptive-icon'), { recursive: true })
  fs.mkdirSync(path.join(phoneBrand, 'splash'), { recursive: true })
  fs.copyFileSync(path.join(OUT, 'astraX-adaptive-foreground-432.png'), path.join(phoneBrand, 'adaptive-icon', 'foreground-432.png'))
  fs.copyFileSync(path.join(OUT, 'astraX-splash-512.png'), path.join(phoneBrand, 'splash', 'splash-512.png'))

  // Android TV launcher icons (banner is refreshed by build-androidtv.cjs stageIcons).
  const tvRes = path.join(ROOT, 'lucifer-astrax', 'app', 'src', 'main', 'res')
  for (const [dpi, size] of Object.entries(dens)) {
    const dir = path.join(tvRes, 'mipmap-' + dpi)
    fs.mkdirSync(dir, { recursive: true })
    await roundedPng(srcBuf, size, RADIUS_RATIO, path.join(dir, 'ic_launcher.png'))
  }

  // Legacy standalone webOS / Tizen icon sources (kept at their original sizes).
  const legacy = [
    ['lucifer-astrax/webos/app/icon.png', 80],
    ['lucifer-astrax/webos/app/largeIcon.png', 130],
    ['lucifer-astrax/webos-probe/app/icon.png', 80],
    ['lucifer-astrax/webos-probe/app/largeIcon.png', 130],
    ['lucifer-astrax/tizen/icon.png', 117],
  ]
  for (const [rel, size] of legacy) {
    const p = path.join(ROOT, rel)
    if (!fs.existsSync(p)) continue
    await roundedPng(srcBuf, size, RADIUS_RATIO, p)
  }

  // Old standalone SVG logo in docs (unused): remove it.
  const docsLogoSvg = path.join(ROOT, 'lucifer-astrax', 'docs', 'logo.svg')
  if (fs.existsSync(docsLogoSvg)) fs.unlinkSync(docsLogoSvg)

  // Legacy root android prototype launcher (not part of the released builds):
  // replace the old vector with the new launcher PNG.
  const legacyRes = path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
  if (fs.existsSync(legacyRes)) {
    const oldXml = path.join(legacyRes, 'drawable', 'ic_launcher.xml')
    if (fs.existsSync(oldXml)) fs.unlinkSync(oldXml)
    const outDir = path.join(legacyRes, 'drawable-nodpi')
    fs.mkdirSync(outDir, { recursive: true })
    fs.copyFileSync(path.join(OUT, 'astraX-splash-512.png'), path.join(outDir, 'ic_launcher.png'))
  }

  updateOverlay()

  console.log('new Lucifer AstraX logo applied to branding, desktop, phone, Android TV, webOS/Tizen sources and overlay')
}
writeAll().catch((e) => { console.error(e); process.exit(1) })
