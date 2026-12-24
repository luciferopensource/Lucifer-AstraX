'use strict'
/* Copies the generated Lucifer AstraX brand icon to desktop/assets/icon.png. */
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..', '..', '..')
const src = path.join(root, 'updates', 'branding', 'astraX-icon-rounded-1024.png')
const dst = path.join(__dirname, '..', 'assets', 'icon.png')
if (!fs.existsSync(src)) { console.error('[desktop] missing brand icon:', src); process.exit(1) }
fs.copyFileSync(src, dst)
console.log('[desktop] wrote assets/icon.png from Lucifer AstraX logo')
