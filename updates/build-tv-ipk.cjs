#!/usr/bin/env node
/*
 * Builds the LG webOS TV package for Lucifer AstraX from the latest
 * staged TV web bundle (tv-base + desktop feature overlay), rebranded and
 * packaged with the Lucifer AstraX helper service and TV auto-update notifier.
 *
 * Requirements: Node.js and the webOS TV CLI (`ares-package`) for validation
 * and IPK packaging (https://webostv.developer.lge.com/develop/tools/cli-installation).
 *
 * Usage: node updates/build-tv-ipk.cjs [version]
 *        TV_VERSION=0.5.0 node updates/build-tv-ipk.cjs
 */
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const tv = require('./tv-app-build.cjs')

const VERSION = (process.argv[2] && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(process.argv[2]))
  ? process.argv[2]
  : (process.env.TV_VERSION || tv.DEFAULT_VERSION)
const BUILD = path.join(__dirname, 'build')
const STAGE = path.join(BUILD, 'webos-stage')
const OUT_DIR = path.join(BUILD, 'webos-out')
const FINAL = path.join(BUILD, `Lucifer-AstraX-webOS-${VERSION}.ipk`)

function findAresPackage() {
  const candidates = [
    process.env.ARES_PACKAGE_BIN,
    path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@webos-tools', 'cli', 'bin', 'ares-package.js'),
    path.join(path.dirname(process.execPath), 'node_modules', '@webos-tools', 'cli', 'bin', 'ares-package.js'),
  ].filter(Boolean)
  for (const c of candidates) if (c && fs.existsSync(c)) return c
  return null
}

async function main() {
  tv.stageWebAssets()

  fs.rmSync(STAGE, { recursive: true, force: true })
  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  const appDir = path.join(STAGE, 'app')
  const svcDir = path.join(STAGE, 'service')
  fs.mkdirSync(appDir, { recursive: true })
  fs.mkdirSync(svcDir, { recursive: true })

  tv.writeWebApp(appDir, VERSION, 'webos')
  await tv.writeIcons(appDir, { icon: 80, largeIcon: 130 })

  const appinfo = {
    id: tv.APP_ID,
    version: VERSION,
    vendor: 'Lucifer AstraX',
    type: 'web',
    main: 'index.html',
    title: tv.BRAND,
    icon: 'icon.png',
    largeIcon: 'largeIcon.png',
    resolution: '1920x1080',
    disableBackHistoryAPI: true,
    disallowScrollingInMainFrame: true,
    requiredACG: [],
  }
  fs.writeFileSync(path.join(appDir, 'appinfo.json'), JSON.stringify(appinfo, null, 2) + '\n')

  const helperService = fs.readFileSync(path.join(__dirname, 'webos-service', 'service.js'), 'utf8')
    .replace(/__LUCIFER_APP_VERSION__/g, VERSION)
  fs.writeFileSync(path.join(svcDir, 'service.js'), helperService)
  fs.copyFileSync(path.join(__dirname, 'remote', 'remote-server.cjs'), path.join(svcDir, 'remote-server.js'))
  fs.writeFileSync(path.join(svcDir, 'package.json'), JSON.stringify({
    name: tv.SERVICE_ID,
    version: '1.0.0',
    description: 'Lucifer AstraX helper: StreamBox media proxy, stream keys and phone remote/sync server',
    main: 'service.js',
  }, null, 2) + '\n')
  fs.writeFileSync(path.join(svcDir, 'services.json'), JSON.stringify({
    id: tv.SERVICE_ID,
    description: 'Lucifer AstraX helper service',
    services: [{ name: tv.SERVICE_ID, description: 'StreamBox media proxy and stream key helper' }],
  }, null, 2) + '\n')

  const ares = findAresPackage()
  if (!ares) {
    throw new Error('ares-package not found. Install the LG webOS TV CLI (@webos-tools/cli) or set ARES_PACKAGE_BIN to its bin/ares-package.js.')
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  execFileSync(process.execPath, [ares, '-o', OUT_DIR, appDir, svcDir], { cwd: tv.ROOT, stdio: 'inherit' })
  const built = fs.readdirSync(OUT_DIR).find((n) => n.endsWith('.ipk'))
  if (!built) throw new Error('ares-package did not create an IPK')
  fs.copyFileSync(path.join(OUT_DIR, built), FINAL)

  const meta = {
    platform: 'webos',
    version: VERSION,
    packageId: tv.APP_ID,
    serviceId: tv.SERVICE_ID,
    title: tv.BRAND,
    file: path.basename(FINAL),
    size: fs.statSync(FINAL).size,
    builtAt: new Date().toISOString(),
  }
  fs.writeFileSync(path.join(BUILD, 'tv-webos.json'), JSON.stringify(meta, null, 2) + '\n')
  console.log(`[tv-ipk] built ${FINAL} (${meta.size} bytes) v${VERSION} package ${tv.APP_ID}`)
}

main().catch((err) => { console.error('[tv-ipk] ' + (err && err.message || err)); process.exit(1) })
