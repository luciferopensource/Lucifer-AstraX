#!/usr/bin/env node
/*
 * Builds the Samsung Tizen TV package for Lucifer AstraX from the
 * same staged web bundle as the webOS build, with Tizen widget metadata.
 * The resulting WGT is unsigned (like the previous Tizen package) so it must
 * be signed with a Samsung/Tizen certificate profile before installation.
 *
 * Usage: node updates/build-tv-wgt.cjs [version]
 *        TV_VERSION=0.5.0 node updates/build-tv-wgt.cjs
 */
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const tv = require('./tv-app-build.cjs')

const VERSION = (process.argv[2] && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(process.argv[2]))
  ? process.argv[2]
  : (process.env.TV_VERSION || tv.DEFAULT_VERSION)
const BUILD = path.join(__dirname, 'build')
const STAGE = path.join(BUILD, 'tizen-stage')
const OUT = path.join(BUILD, `Lucifer-AstraX-Tizen-${VERSION}.wgt`)
const TIZEN_APP_ID = 'LuciferOpenSrc.LuciferTV'
const TIZEN_PACKAGE_ID = 'LuciferOpenSrc'

/* CRC32 + minimal ZIP writer (Tizen WGT is a ZIP archive). */
let CRC_TABLE = null
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      CRC_TABLE[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function buildZip(files) {
  const chunks = []
  const central = []
  let offset = 0
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8')
    const data = f.data
    const comp = zlib.deflateRawSync(data, { level: 9 })
    const crc = crc32(data)
    const time = 0, date = 0x21
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(comp.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, name, comp)
    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(8, 10)
    cd.writeUInt16LE(time, 12)
    cd.writeUInt16LE(date, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(comp.length, 20)
    cd.writeUInt32LE(data.length, 24)
    cd.writeUInt16LE(name.length, 28)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, name)
    offset += local.length + name.length + comp.length
  }
  const cdBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, cdBuf, eocd])
}

function configXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="https://github.com/luciferopensource/Lucifer-AstraX" version="${VERSION}" viewmodes="maximized">
  <tizen:application id="${TIZEN_APP_ID}" package="${TIZEN_PACKAGE_ID}" required_version="5.5"/>
  <content src="index.html"/>
  <feature name="http://tizen.org/feature/screen.size.all"/>
  <icon src="icon.png"/>
  <name>${tv.BRAND}</name>
  <tizen:profile name="tv"/>
  <tizen:privilege name="http://tizen.org/privilege/internet"/>
  <tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/>
  <access origin="*" subdomains="true"/>
  <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable"/>
</widget>
`
}

async function main() {
  tv.stageWebAssets()
  fs.rmSync(STAGE, { recursive: true, force: true })
  fs.mkdirSync(STAGE, { recursive: true })
  tv.writeWebApp(STAGE, VERSION, 'tizen')
  await tv.writeIcons(STAGE, { icon: 512 })
  fs.writeFileSync(path.join(STAGE, 'config.xml'), configXml())

  const names = ['app.js', 'config.xml', 'icon.png', 'index.html', 'theme.css', 'desktop-config.js', 'desktop-overlay.js']
  const files = names.map((name) => ({ name, data: fs.readFileSync(path.join(STAGE, name)) }))
  fs.mkdirSync(BUILD, { recursive: true })
  fs.writeFileSync(OUT, buildZip(files))
  const meta = {
    platform: 'tizen',
    version: VERSION,
    packageId: TIZEN_APP_ID,
    title: tv.BRAND,
    file: path.basename(OUT),
    size: fs.statSync(OUT).size,
    signed: false,
    builtAt: new Date().toISOString(),
  }
  fs.writeFileSync(path.join(BUILD, 'tv-tizen.json'), JSON.stringify(meta, null, 2) + '\n')
  console.log(`[tv-wgt] built ${OUT} (${meta.size} bytes) v${VERSION} package ${TIZEN_APP_ID} (unsigned)`)
}

main().catch((err) => { console.error('[tv-wgt] ' + (err && err.message || err)); process.exit(1) })
