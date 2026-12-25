#!/usr/bin/env node
/*
 * Builds updates/dist/latest.json (+ copied artifacts) for all Lucifer AstraX apps.
 *
 *   node updates/publish-update.cjs
 *       -> production manifest (GitHub latest-release URLs) in updates/dist
 *   node updates/publish-update.cjs --base-url http://127.0.0.1:8787
 *       -> local test manifest pointing at serve-updates.cjs
 *   node updates/publish-update.cjs --github
 *       -> publishes a new GitHub release (latest.json + all artifacts) using
 *          GITHUB_TOKEN / GH_TOKEN or the local git credential helper.
 *          Repo defaults to luciferopensource/Lucifer-AstraX.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const UPDATES = __dirname;
const DIST = path.join(UPDATES, 'dist');
const BUILD = path.join(UPDATES, 'build');
const REPO = process.env.GITHUB_REPO || 'luciferopensource/Lucifer-AstraX';
const DEFAULT_BASE = `https://github.com/${REPO}/releases/latest/download`;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const baseUrl = String(arg('--base-url', DEFAULT_BASE)).replace(/\/+$/, '');
const github = process.argv.includes('--github');

function read(file) { return fs.readFileSync(file, 'utf8'); }
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function parseGradle(file) {
  const s = read(file);
  const vc = /versionCode\s*=?\s*(\d+)/.exec(s);
  const vn = /versionName\s*=?\s*["']([^"']+)["']/.exec(s);
  if (!vc || !vn) throw new Error('version fields missing in ' + file);
  return { versionCode: Number(vc[1]), versionName: vn[1] };
}
function notes() {
  try { return JSON.parse(read(path.join(UPDATES, 'notes.json'))); } catch { return {}; }
}
const NOTES = notes();

fs.mkdirSync(DIST, { recursive: true });
const platforms = {};

function add(id, src, assetName, meta, extra) {
  if (!fs.existsSync(src)) { console.warn(`[updates] skip ${id}: missing ${src}`); return; }
  const out = path.join(DIST, assetName);
  if (path.resolve(src) !== path.resolve(out)) fs.copyFileSync(src, out);
  platforms[id] = {
    ...meta,
    file: assetName,
    url: `${baseUrl}/${assetName}`,
    sha256: sha256(out),
    size: fs.statSync(out).size,
    ...extra,
  };
  console.log(`[updates] ${id}: ${meta.versionName || meta.version} · ${assetName} · ${platforms[id].size} bytes · ${platforms[id].sha256.slice(0, 16)}…`);
}

// Android phone APK
try {
  const gv = parseGradle(path.join(ROOT, 'lucifer-astrax-phone/android/app/build.gradle'));
  add('android',
    path.join(ROOT, 'lucifer-astrax-phone/android/app/build/outputs/apk/release/app-release.apk'),
    'Lucifer-AstraX-Phone.apk',
    { versionName: gv.versionName, versionCode: gv.versionCode },
    { notes: NOTES.android || '' });
} catch (e) { console.warn('[updates] android skipped:', e.message); }

// Windows desktop installer
try {
  const pkg = JSON.parse(read(path.join(ROOT, 'lucifer-astrax/desktop/package.json')));
  add('windows',
    path.join(ROOT, 'lucifer-astrax/desktop/dist/Lucifer-AstraX-Desktop-x64.exe'),
    'Lucifer-AstraX-Desktop-x64.exe',
    { version: pkg.version, versionName: pkg.version },
    { notes: NOTES.windows || '' });
} catch (e) { console.warn('[updates] windows skipped:', e.message); }

// Android TV app
try {
  const gv = parseGradle(path.join(ROOT, 'lucifer-astrax/app/build.gradle.kts'));
  add('androidtv',
    path.join(ROOT, 'lucifer-astrax/app/build/outputs/apk/debug/app-debug.apk'),
    'Lucifer-AstraX-AndroidTV.apk',
    { version: gv.versionName, versionName: gv.versionName, versionCode: gv.versionCode },
    { notes: NOTES.androidtv || '' });
} catch (e) { console.warn('[updates] androidtv skipped:', e.message); }

// LG webOS TV IPK (built by build-tv-ipk.cjs)
for (const [id, key, ext] of [['webos', 'tv-webos.json', '.ipk'], ['tizen', 'tv-tizen.json', '.wgt']]) {
  try {
    const metaFile = path.join(BUILD, key);
    if (!fs.existsSync(metaFile)) continue;
    const meta = JSON.parse(read(metaFile));
    const asset = path.join(BUILD, meta.file);
    if (!fs.existsSync(asset)) continue;
    const renamed = `Lucifer-AstraX-${id === 'webos' ? 'webOS' : 'Tizen'}-${meta.version}${ext}`;
    add(id, asset, renamed, { version: meta.version, versionName: meta.version }, { notes: NOTES[id] || '' });
  } catch (e) { console.warn(`[updates] ${id} skipped:`, e.message); }
}

const manifest = {
  schema: 1,
  updatedAt: new Date().toISOString(),
  repo: REPO,
  releaseNotes: NOTES.release || '',
  platforms,
};
fs.writeFileSync(path.join(DIST, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`[updates] wrote ${path.join(DIST, 'latest.json')} (${Object.keys(platforms).length} platforms)`);

if (!github) process.exit(0);

/* ------------------------------ GitHub publish --------------------------- */
function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  try {
    const out = execFileSync('git', ['credential', 'fill'], {
      input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', timeout: 8000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    });
    const m = /^password=(.*)$/m.exec(out);
    if (m && m[1]) return m[1];
  } catch (e) { /* fall through */ }
  throw new Error('No GitHub token. Set GITHUB_TOKEN or login with git credential helper.');
}
const TOKEN = token();

function api(method, apiPath, body) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : Buffer.from(JSON.stringify(body), 'utf8');
    const req = https.request({
      hostname: 'api.github.com', method, path: apiPath,
      headers: {
        'User-Agent': 'lucifer-updates', Authorization: `token ${TOKEN}`,
        Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch {}
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error(`${method} ${apiPath} -> HTTP ${res.statusCode} ${(json && json.message) || text.slice(0, 200)}`));
        resolve(json);
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function uploadAsset(uploadUrl, file) {
  return new Promise((resolve, reject) => {
    const name = path.basename(file);
    const stat = fs.statSync(file);
    const u = new URL(uploadUrl);
    const req = https.request({
      hostname: u.hostname, method: 'POST',
      path: u.pathname + `?name=${encodeURIComponent(name)}`,
      headers: {
        'User-Agent': 'lucifer-updates', Authorization: `token ${TOKEN}`,
        Accept: 'application/vnd.github+json', 'Content-Type': 'application/octet-stream',
        'Content-Length': stat.size,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch {}
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error(`upload ${name} -> HTTP ${res.statusCode} ${(json && json.message) || text.slice(0, 200)}`));
        resolve(json);
      });
    });
    req.on('error', reject);
    const stream = fs.createReadStream(file);
    stream.on('error', reject);
    stream.pipe(req);
  });
}

async function mirrorManifest() {
  // TV web apps fetch raw.githubusercontent.com (CORS *) because GitHub
  // release assets have no Access-Control-Allow-Origin header. Mirror the
  // release manifest into updates/latest.json on the default branch.
  const repo = await api('GET', `/repos/${REPO}`);
  const branch = String((repo && repo.default_branch) || 'main');
  const contentsPath = `/repos/${REPO}/contents/updates/latest.json`;
  const content = fs.readFileSync(path.join(DIST, 'latest.json')).toString('base64');
  for (let attempt = 0; attempt < 2; attempt++) {
    let sha = null;
    try {
      const cur = await api('GET', contentsPath + `?ref=${encodeURIComponent(branch)}`);
      sha = cur && cur.sha;
    } catch (e) {
      if (!/HTTP 404/.test(String(e.message))) throw e;
    }
    try {
      const res = await api('PUT', contentsPath, {
        message: `Update latest.json manifest (${new Date().toISOString()})`,
        content, branch, ...(sha ? { sha } : {}),
      });
      console.log(`[updates] mirrored manifest to ${REPO}@${branch}:updates/latest.json (${res && res.commit && res.commit.sha ? res.commit.sha.slice(0, 7) : 'ok'})`);
      break;
    } catch (e) {
      if (attempt === 1) throw e;
      if (!/HTTP 409/.test(String(e.message))) throw e;
    }
  }
  const rawUrl = `https://raw.githubusercontent.com/${REPO}/${branch}/updates/latest.json?t=${Date.now()}`;
  const res = await fetch(rawUrl);
  console.log(`[updates] raw manifest mirror check: HTTP ${res.status} (${(await res.text()).length} chars)`);
}

(async () => {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  const tag = `updates-${stamp}`;
  const body = `${NOTES.release || 'Lucifer AstraX update.'}\n\nManifest: \`https://github.com/${REPO}/releases/latest/download/latest.json\``;
  console.log(`[updates] creating GitHub release ${tag} in ${REPO}`);
  const release = await api('POST', `/repos/${REPO}/releases`, {
    tag_name: tag,
    name: `Lucifer AstraX updates — ${stamp}`,
    body, draft: false, prerelease: false, make_latest: 'true',
  });
  const uploadUrl = String(release.upload_url).replace(/\{.*$/, '');
  const files = fs.readdirSync(DIST).filter((n) => fs.statSync(path.join(DIST, n)).isFile());
  // upload latest.json last so clients never see a manifest whose assets are missing
  files.sort((a, b) => (a === 'latest.json' ? 1 : b === 'latest.json' ? -1 : a.localeCompare(b)));
  for (const f of files) {
    const file = path.join(DIST, f);
    process.stdout.write(`[updates] uploading ${f} (${fs.statSync(file).size} bytes)… `);
    const r = await uploadAsset(uploadUrl, file);
    console.log('ok');
    if (!r || !r.browser_download_url) throw new Error('upload response missing browser_download_url');
  }
  console.log(`[updates] published ${tag}: ${release.html_url}`);
  // Best-effort cleanup of older generated update releases.
  try {
    const list = await api('GET', `/repos/${REPO}/releases?per_page=30`);
    if (Array.isArray(list)) {
      for (const r of list) {
        if (r.id !== release.id && /^updates-/.test(String(r.tag_name || ''))) {
          await api('DELETE', `/repos/${REPO}/releases/${r.id}`);
          console.log(`[updates] removed old release ${r.tag_name}`);
        }
      }
    }
  } catch (e) { console.warn('[updates] cleanup skipped:', e.message); }
  try { await mirrorManifest(); } catch (e) { console.warn('[updates] manifest mirror failed:', e.message); }
  const latestUrl = `https://github.com/${REPO}/releases/latest/download/latest.json`;
  try {
    const res = await fetch(latestUrl + '?t=' + Date.now());
    console.log(`[updates] latest manifest check: HTTP ${res.status} (${(await res.text()).length} chars)`);
  } catch (e) { console.warn('[updates] manifest check failed:', e.message); }

  // Send every platform package to the owner's Telegram bot after publish.
  // Set LUCIFER_TELEGRAM_AUTO=0 to skip for a local/test publish.
  if (process.env.LUCIFER_TELEGRAM_AUTO !== '0') {
    try {
      const tg = require('./telegram-release.cjs');
      const r = await tg.sendRelease({ tag, distDir: DIST });
      console.log(`[updates] telegram delivered ${r.sent.length} messages to chat ${r.chat}`);
    } catch (e) { console.warn('[updates] telegram send skipped:', String((e && e.message) || e).slice(0, 240)); }
  }
})().catch((e) => { console.error('[updates] publish failed:', e.message); process.exit(1); });
