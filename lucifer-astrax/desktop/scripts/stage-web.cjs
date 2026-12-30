'use strict'
/* Copies the already-built web application into the desktop package.
   The desktop target never re-implements the Lucifer UI. */
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const src = path.join(root, 'web', 'dist')
const out = path.resolve(__dirname, '..', 'web')
const required = ['index.html', 'app.js', 'theme.css']

for (const f of required) {
  if (!fs.existsSync(path.join(src, f))) {
    console.error('[desktop] missing web/dist/' + f + ' — run: cd web && npm run build -- --min')
    process.exit(1)
  }
}
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
fs.cpSync(src, out, { recursive: true })
console.log('[desktop] staged web build from', src)
