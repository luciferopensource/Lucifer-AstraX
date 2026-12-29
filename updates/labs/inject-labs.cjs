#!/usr/bin/env node
/* Injects the Lucifer Labs overlay modules into desktop-overlay.js between LUCIFER_LABS markers.
 * Run after editing any updates/labs/overlay-labs-*.js file. */
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const OVERLAY = path.join(ROOT, 'lucifer-astrax', 'desktop', 'overlay', 'desktop-overlay.js')
const FILES = [
  'overlay-labs-core-section.js',
  'overlay-labs-parental-section.js',
  'overlay-labs-moods-section.js',
  'overlay-labs-search-section.js',
  'overlay-labs-party-section.js',
]
const BEGIN = '/* LUCIFER_LABS_BEGIN */'
const END = '/* LUCIFER_LABS_END */'
let body = ''
for (const f of FILES) {
  const p = path.join(__dirname, f)
  if (!fs.existsSync(p)) throw new Error('missing labs section ' + f)
  body += fs.readFileSync(p, 'utf8').replace(/\s+$/, '') + '\n\n'
}
const block = BEGIN + '\n' + body + END + '\n'
let ov = fs.readFileSync(OVERLAY, 'utf8')
const b = ov.indexOf(BEGIN)
const e = ov.indexOf(END)
if (b >= 0 && e > b) ov = (ov.slice(0, b) + ov.slice(e + END.length)).replace(/\s+$/, '') + '\n\n'
ov = ov.replace(/\s+$/, '') + '\n\n' + block
fs.writeFileSync(OVERLAY, ov, 'utf8')
console.log('[labs] injected', FILES.length, 'sections; overlay bytes:', Buffer.byteLength(ov, 'utf8'))
