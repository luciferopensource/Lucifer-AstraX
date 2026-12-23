'use strict'
/* Regenerates desktop/assets/icon.png from the Lucifer AstraX vector logo. */
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const assets = path.resolve(__dirname, '..', 'assets')
const svg = fs.readFileSync(path.join(assets, 'icon-astraX.svg'))
sharp(svg)
  .resize(1024, 1024)
  .png()
  .toFile(path.join(assets, 'icon.png'))
  .then(() => console.log('[desktop] wrote assets/icon.png from AstraX logo'))
  .catch((e) => { console.error(e); process.exit(1) })
