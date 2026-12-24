'use strict'
/* Generates the Lucifer AstraX professional brand assets (SVG source + PNG
 * variants) and applies launcher/splash icons to the Windows/TV and Android
 * phone sources. Also refreshes the overlay brand mark used in the shared UI. */
const fs = require('fs')
const path = require('path')
const sharp = require(path.resolve(__dirname, '../../lucifer-astrax/desktop/node_modules/sharp'))
const OUT = __dirname
const ROOT = path.resolve(__dirname, '../..')

function iconSvg(opts = {}) {
  const bg = opts.bg !== false
  const scale = opts.scale || 1
  const tx = 512 - 512 * scale
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="plate" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#111B36"/>
      <stop offset="0.48" stop-color="#080D1C"/>
      <stop offset="1" stop-color="#03050B"/>
    </linearGradient>
    <radialGradient id="halo" cx="72%" cy="18%" r="75%">
      <stop offset="0" stop-color="#4F7DFF" stop-opacity="0.26"/>
      <stop offset="0.42" stop-color="#6F5CFF" stop-opacity="0.09"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="warm" cx="18%" cy="86%" r="62%">
      <stop offset="0" stop-color="#E8B45A" stop-opacity="0.14"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gold" x1="0.10" y1="0" x2="0.88" y2="1">
      <stop offset="0" stop-color="#FFF8E4"/>
      <stop offset="0.24" stop-color="#F7DC9A"/>
      <stop offset="0.52" stop-color="#E1B15B"/>
      <stop offset="0.76" stop-color="#B77F2F"/>
      <stop offset="1" stop-color="#F3D085"/>
    </linearGradient>
    <linearGradient id="goldEdge" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFDF5" stop-opacity="0.85"/>
      <stop offset="0.5" stop-color="#F3D58E" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#7D521A" stop-opacity="0.55"/>
    </linearGradient>
    <linearGradient id="ice" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/>
      <stop offset="0.55" stop-color="#C6ECFF"/>
      <stop offset="1" stop-color="#72CAFF"/>
    </linearGradient>
    <radialGradient id="starGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#8FE4FF" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#8FE4FF" stop-opacity="0"/>
    </radialGradient>
    <filter id="softShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="16"/>
    </filter>
  </defs>
  ${bg ? `<rect width="1024" height="1024" fill="url(#plate)"/>
  <rect width="1024" height="1024" fill="url(#halo)"/>
  <rect width="1024" height="1024" fill="url(#warm)"/>
  <rect x="28" y="28" width="968" height="968" rx="216" fill="none" stroke="#FFFFFF" stroke-opacity="0.10" stroke-width="3"/>
  <rect x="46" y="46" width="932" height="932" rx="200" fill="none" stroke="#F5D58C" stroke-opacity="0.18" stroke-width="2"/>` : ''}
  <g transform="translate(${tx} ${tx}) scale(${scale})">
    <path d="M512 190 L818 818 H706 L650 692 H374 L318 818 H206 Z" fill="#000000" opacity="0.45" filter="url(#softShadow)" transform="translate(0 18)"/>
    <path d="M512 190 L818 818 H706 L650 692 H374 L318 818 H206 Z M512 348 L412 602 H612 Z" fill="url(#gold)" fill-rule="evenodd" stroke="url(#goldEdge)" stroke-width="5" stroke-linejoin="round"/>
    <path d="M214 808 H706" stroke="#FFF3D2" stroke-opacity="0.25" stroke-width="3" stroke-linecap="round"/>
    <circle cx="512" cy="512" r="74" fill="url(#starGlow)" opacity="0.8"/>
    <path d="M512 462 C518 498 527 508 558 512 C527 516 518 526 512 562 C506 526 497 516 466 512 C497 508 506 498 512 462 Z" fill="url(#ice)"/>
    <circle cx="512" cy="512" r="5" fill="#FFFFFF"/>
  </g>
</svg>`
}

async function render(svg, size, out) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(out)
  return out
}

async function roundedPng(srcBuf, size, radiusRatio, out) {
  const r = Math.round(size * radiusRatio)
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}" fill="#fff"/></svg>`)
  await sharp(srcBuf).resize(size, size).composite([{ input: mask, blend: 'dest-in' }]).png().toFile(out)
}

async function circlePng(srcBuf, size, out) {
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`)
  await sharp(srcBuf).resize(size, size).composite([{ input: mask, blend: 'dest-in' }]).png().toFile(out)
}

async function writeAll() {
  const iconSvgText = iconSvg({ bg: true })
  const markSvgText = iconSvg({ bg: false })
  const markScaledSvg = iconSvg({ bg: false, scale: 0.68 })
  fs.writeFileSync(path.join(OUT, 'astraX-icon.svg'), iconSvgText)
  fs.writeFileSync(path.join(OUT, 'astraX-mark.svg'), markSvgText)
  await sharp(Buffer.from(iconSvgText)).resize(1024, 1024).png().toFile(path.join(OUT, 'astraX-icon-1024.png'))
  const iconPng = await sharp(Buffer.from(iconSvgText)).resize(1024, 1024).png().toBuffer()
  await roundedPng(iconPng, 1024, 0.225, path.join(OUT, 'astraX-icon-rounded-1024.png'))
  await roundedPng(iconPng, 512, 0.225, path.join(OUT, 'astraX-splash-512.png'))
  await sharp(Buffer.from(markSvgText)).resize(1024, 1024).png().toFile(path.join(OUT, 'astraX-mark-1024.png'))
  await sharp(Buffer.from(markSvgText)).resize(320, 320).png({ compressionLevel: 9, palette: false }).toFile(path.join(OUT, 'astraX-mark-320.png'))
  await sharp(Buffer.from(markScaledSvg)).resize(432, 432).png().toFile(path.join(OUT, 'astraX-adaptive-foreground-432.png'))

  // desktop + Android TV source icon (rounded premium icon)
  const deskAssets = path.join(ROOT, 'lucifer-astrax', 'desktop', 'assets')
  fs.mkdirSync(deskAssets, { recursive: true })
  fs.copyFileSync(path.join(OUT, 'astraX-icon-rounded-1024.png'), path.join(deskAssets, 'icon.png'))
  fs.writeFileSync(path.join(deskAssets, 'icon-astraX.svg'), iconSvgText)

  // Android phone icons
  const phoneRes = path.join(ROOT, 'LUCIFER-OPEN-SOURCE-IPTV', 'android', 'app', 'src', 'main', 'res')
  const roundedSrc = await sharp(Buffer.from(iconSvgText)).resize(512, 512).png().toBuffer()
  const dens = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
  for (const [dpi, size] of Object.entries(dens)) {
    const dir = path.join(phoneRes, 'mipmap-' + dpi)
    fs.mkdirSync(dir, { recursive: true })
    await roundedPng(roundedSrc, size, 0.225, path.join(dir, 'ic_launcher.png'))
    await circlePng(roundedSrc, size, path.join(dir, 'ic_launcher_round.png'))
  }
  const nodpi = path.join(phoneRes, 'drawable-nodpi')
  fs.mkdirSync(nodpi, { recursive: true })
  fs.copyFileSync(path.join(OUT, 'astraX-splash-512.png'), path.join(nodpi, 'ic_splash_mark.png'))
  fs.copyFileSync(path.join(OUT, 'astraX-adaptive-foreground-432.png'), path.join(nodpi, 'ic_launcher_foreground.png'))
  for (const f of ['ic_splash_mark.xml', 'ic_launcher_foreground.xml', 'ic_launcher_monochrome.xml']) {
    const p = path.join(phoneRes, 'drawable', f)
    if (fs.existsSync(p)) fs.unlinkSync(p)
  }

  // Keep the shared UI overlay brand mark in sync with the generated logo.
  const overlayPath = path.join(ROOT, 'lucifer-astrax', 'desktop', 'overlay', 'desktop-overlay.js')
  if (fs.existsSync(overlayPath)) {
    const markB64 = fs.readFileSync(path.join(OUT, 'astraX-mark-320.png')).toString('base64')
    const ov = fs.readFileSync(overlayPath, 'utf8')
    const next = ov.replace(/const ASTRAX_MARK_DATA = 'data:image\/png;base64,[^']*'/, "const ASTRAX_MARK_DATA = 'data:image/png;base64," + markB64 + "'")
    if (next === ov) throw new Error('overlay ASTRAX_MARK_DATA not found')
    fs.writeFileSync(overlayPath, next)
    console.log('updated overlay ASTRAX_MARK_DATA (' + markB64.length + ' base64 chars)')
  }
  console.log('brand assets generated and applied to desktop + phone icon sources')
}
writeAll().catch((e) => { console.error(e); process.exit(1) })
