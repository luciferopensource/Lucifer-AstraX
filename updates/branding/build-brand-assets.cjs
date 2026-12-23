'use strict'
/* Generates the Lucifer AstraX premium brand assets (SVG source + PNG variants)
 * and applies launcher/splash icons to the Windows/TV and Android phone sources. */
const fs = require('fs')
const path = require('path')
const sharp = require(path.resolve(__dirname, '../../vistaar-desktop/desktop/node_modules/sharp'))
const OUT = __dirname
const ROOT = path.resolve(__dirname, '../..')

function iconSvg(opts = {}) {
  const bg = opts.bg !== false
  const scale = opts.scale || 1
  const tx = 512 - 512 * scale
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="82%">
      <stop offset="0" stop-color="#1D2256"/>
      <stop offset="0.42" stop-color="#0C0F26"/>
      <stop offset="0.78" stop-color="#060812"/>
      <stop offset="1" stop-color="#03040A"/>
    </radialGradient>
    <radialGradient id="nebula" cx="50%" cy="44%" r="50%">
      <stop offset="0" stop-color="#8B6BFF" stop-opacity="0.34"/>
      <stop offset="0.52" stop-color="#38E8FF" stop-opacity="0.09"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gold" x1="0" y1="0.1" x2="0.9" y2="1">
      <stop offset="0" stop-color="#FFF8E3"/>
      <stop offset="0.22" stop-color="#F8E1A2"/>
      <stop offset="0.46" stop-color="#DCAE55"/>
      <stop offset="0.68" stop-color="#A06E26"/>
      <stop offset="0.84" stop-color="#E7BB60"/>
      <stop offset="1" stop-color="#FFF1C8"/>
    </linearGradient>
    <linearGradient id="goldEdge" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFDF3"/>
      <stop offset="0.5" stop-color="#F1CE7E"/>
      <stop offset="1" stop-color="#8C5E1E"/>
    </linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#38E8FF"/>
      <stop offset="0.48" stop-color="#7C5CFF"/>
      <stop offset="1" stop-color="#F7DE9A"/>
    </linearGradient>
    <linearGradient id="xRay" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#C4B5FD" stop-opacity="0.05"/>
      <stop offset="0.5" stop-color="#38E8FF" stop-opacity="0.75"/>
      <stop offset="1" stop-color="#7C5CFF" stop-opacity="0.05"/>
    </linearGradient>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="16"/>
    </filter>
    <filter id="soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="5"/>
    </filter>
  </defs>
  ${bg ? `<rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#nebula)"/>
  <g fill="#DCE8FF">
    <circle cx="168" cy="184" r="2.4" opacity=".55"/><circle cx="842" cy="146" r="2" opacity=".5"/>
    <circle cx="906" cy="698" r="2.6" opacity=".45"/><circle cx="132" cy="724" r="2.2" opacity=".4"/>
    <circle cx="760" cy="852" r="1.8" opacity=".45"/><circle cx="268" cy="864" r="2" opacity=".35"/>
    <circle cx="712" cy="116" r="1.6" opacity=".45"/><circle cx="312" cy="132" r="1.6" opacity=".4"/>
  </g>` : ''}
  <g transform="translate(${tx} ${tx}) scale(${scale})">
    <g transform="rotate(-27 512 528)">
      <ellipse cx="512" cy="528" rx="404" ry="152" fill="none" stroke="url(#ring)" stroke-width="14" opacity=".55" filter="url(#glow)"/>
      <ellipse cx="512" cy="528" rx="404" ry="152" fill="none" stroke="url(#ring)" stroke-width="5.5" opacity=".95"/>
      <circle cx="914" cy="528" r="9" fill="#F8FBFF"/>
      <circle cx="110" cy="528" r="5" fill="#7C5CFF"/>
    </g>
    <g transform="rotate(27 512 528)" opacity=".28">
      <ellipse cx="512" cy="528" rx="356" ry="122" fill="none" stroke="#C4B5FD" stroke-width="2.5"/>
    </g>
    <g stroke="url(#xRay)" stroke-width="18" stroke-linecap="round" fill="none" opacity=".7">
      <line x1="300" y1="316" x2="724" y2="740"/>
      <line x1="724" y1="316" x2="300" y2="740"/>
    </g>
    <path d="M512 214 L826 806 H706 L654 706 H370 L318 806 H198 Z M512 402 L424 602 H600 Z" fill="#E7BB60" fill-rule="evenodd" opacity=".45" filter="url(#glow)"/>
    <path d="M512 214 L826 806 H706 L654 706 H370 L318 806 H198 Z M512 402 L424 602 H600 Z" fill="url(#gold)" fill-rule="evenodd" stroke="url(#goldEdge)" stroke-width="6" stroke-linejoin="round"/>
    <path d="M498 250 L232 764" stroke="#FFFDF2" stroke-width="5" stroke-linecap="round" opacity=".6"/>
    <path d="M512 214 L826 806" stroke="#FFF3D0" stroke-width="4" stroke-linecap="round" opacity=".5"/>
    <path d="M382 686 H634" stroke="#7A4F16" stroke-width="4" stroke-linecap="round" opacity=".5"/>
    <g transform="translate(512 174)">
      <path d="M0 -88 C9 -28 24 -14 84 0 C24 14 9 28 0 88 C-9 28 -24 14 -84 0 C-24 -14 -9 -28 0 -88 Z" fill="#BFEFFF" filter="url(#glow)"/>
      <path d="M0 -78 C8 -25 21 -12 74 0 C21 12 8 25 0 78 C-8 25 -21 12 -74 0 C-21 -12 -8 -25 0 -78 Z" fill="#F6FDFF"/>
      <path d="M0 -52 C4 -16 12 -8 42 0 C12 8 4 16 0 52 C-4 16 -12 8 -42 0 C-12 -8 -4 -16 0 -52 Z" fill="#FFFFFF"/>
    </g>
    <g fill="#F6FDFF" filter="url(#soft)">
      <path d="M846 262 C850 284 856 290 878 294 C856 298 850 304 846 326 C842 304 836 298 814 294 C836 290 842 284 846 262 Z" opacity=".95"/>
      <path d="M196 742 C199 758 204 763 220 766 C204 769 199 774 196 790 C193 774 188 769 172 766 C188 763 193 758 196 742 Z" opacity=".85"/>
    </g>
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
  const deskAssets = path.join(ROOT, 'vistaar-desktop', 'desktop', 'assets')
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
  console.log('brand assets generated and applied to desktop + phone icon sources')
}
writeAll().catch((e) => { console.error(e); process.exit(1) })
