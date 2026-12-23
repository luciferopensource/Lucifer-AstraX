#!/usr/bin/env node
/*
 * Local update server for testing auto-update.
 * Usage: node updates/serve-updates.cjs [port] [dir]
 * Defaults: port 8787, dir updates/dist
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const port = Number(process.argv[2]) || Number(process.env.UPDATE_PORT) || 8787;
const root = path.resolve(process.argv[3] || process.env.UPDATE_DIR || path.join(__dirname, 'dist'));
const types = {
  '.json': 'application/json; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
  '.exe': 'application/vnd.microsoft.portable-executable',
  '.ipk': 'application/octet-stream',
  '.wgt': 'application/widget',
};

const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(u.pathname || '/');
    if (rel === '/' || rel === '') rel = '/latest.json';
    const file = path.resolve(path.join(root, rel.replace(/^\/+/, '')));
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return;
    }
    const stat = fs.statSync(file);
    const headers = {
      'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Accept-Ranges': 'bytes',
    };
    if (req.method === 'HEAD') { res.writeHead(200, headers); res.end(); return; }
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end('server error');
  }
});
server.listen(port, '0.0.0.0', () => {
  console.log(`[updates] serving ${root} at http://127.0.0.1:${port}/ (LAN: http://<pc-ip>:${port}/)`);
});
