'use strict'
const http = require('http'), fs = require('fs'), path = require('path')
const port = Number(process.argv[2] || 9338)
const HTTP_PORT = 9451
const server = http.createServer((req, res) => {
  const u = (req.url || '').split('?')[0]
  if (u === '/movie.mp4') return slowFile(req, res, 3000000, 65536, 110)
  if (u === '/slow.mp4') return slowFile(req, res, 6000000, 65536, 140)
  if (u === '/clip.m3u8') {
    const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:4', '#EXT-X-MEDIA-SEQUENCE:0']
    for (let i = 0; i < 8; i++) { lines.push('#EXTINF:4.0,'); lines.push('seg' + i + '.ts') }
    lines.push('#EXT-X-ENDLIST')
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' })
    return res.end(lines.join('\n'))
  }
  if (/^\/seg\d+\.ts$/.test(u)) {
    const n = Number((/seg(\d+)/.exec(u) || [])[1] || 0)
    setTimeout(() => { if (!res.destroyed) { res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Content-Length': 200000 }); res.end(Buffer.alloc(200000, 65 + n)) } }, 170)
    return
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found')
})
function slowFile(req, res, total, chunk, delayMs) {
  const range = req.headers.range
  if (range) {
    res.writeHead(206, { 'Content-Type': 'video/mp4', 'Content-Length': 2048, 'Content-Range': 'bytes 0-2047/' + total, 'Accept-Ranges': 'bytes' })
    return res.end(Buffer.alloc(2048, 1))
  }
  res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': total })
  let sent = 0
  const buf = Buffer.alloc(chunk, 7)
  const iv = setInterval(() => {
    if (res.destroyed) { clearInterval(iv); return }
    const n = Math.min(chunk, total - sent)
    if (n <= 0) { clearInterval(iv); res.end(); return }
    res.write(n === chunk ? buf : buf.subarray(0, n)); sent += n
  }, delayMs)
  req.on('close', () => clearInterval(iv))
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function main() {
  await new Promise((r) => server.listen(HTTP_PORT, '127.0.0.1', r))
  const base = `http://127.0.0.1:${port}`
  const targets = await (await fetch(base + '/json')).json()
  const page = targets.find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  let seq = 0; const pending = new Map(); const exceptions = []
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
    else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text || '').slice(0, 240))
  })
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); setTimeout(() => rej(new Error('timeout')), 8000) })
  const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })) })
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.result && r.result.exceptionDetails) throw new Error('eval failed: ' + ((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text))
    return r.result && r.result.result ? r.result.result.value : undefined
  }
  const mouse = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) }
  const clickSel = async (sel) => {
    const r = await ev(`(()=>{const e=${sel};if(!e)return null;const b=e.getBoundingClientRect();if(!b.width||!b.height)return null;return JSON.stringify({x:b.x+b.width/2,y:b.y+b.height/2})})()`)
    if (!r) return false
    const p = JSON.parse(r); await mouse(p.x, p.y); return true
  }
  const results = []
  const check = (name, cond, detail) => { results.push({ name, pass: !!cond }); console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail !== undefined ? ' :: ' + String(detail).slice(0, 300) : '')) }
  const panel = async () => JSON.parse(await ev(`(()=>{const p=document.querySelector('.vs-dlm-bg');if(!p)return 'null';return JSON.stringify({open:true,title:(p.querySelector('.vs-dlm-head h3')||{}).textContent||'',path:(p.querySelector('.vs-dlm-path')||{}).textContent||'',summary:(p.querySelector('.vs-dlm-summary')||{}).textContent||'',empty:(p.querySelector('.vs-dlm-empty')||{}).textContent||'',active:[...p.querySelectorAll('.vs-dlm-card.active')].map(c=>({name:(c.querySelector('.vs-dlm-name')||{}).textContent||'',state:(c.querySelector('.vs-dlm-state')||{}).textContent||'',stats:(c.querySelector('.vs-dlm-stats')||{}).textContent||'',bar:(c.querySelector('.vs-dlm-bar>i')||{}).style?c.querySelector('.vs-dlm-bar>i').style.width:'',indet:!!c.querySelector('.vs-dlm-bar.indet'),cancel:!!c.querySelector('[data-dlm-act="cancel"]')})),hist:[...p.querySelectorAll('.vs-dlm-card:not(.active)')].map(c=>({cls:c.className,name:(c.querySelector('.vs-dlm-name')||{}).textContent||'',state:(c.querySelector('.vs-dlm-state')||{}).textContent||'',stats:(c.querySelector('.vs-dlm-stats')||{}).textContent||'',err:(c.querySelector('.vs-dlm-err')||{}).textContent||'',acts:[...c.querySelectorAll('[data-dlm-act]')].map(b=>b.getAttribute('data-dlm-act'))}))})})()`))
  const getDl = async () => JSON.parse(await ev(`window.vistaarDesktop.getDownloads().then(r=>JSON.stringify(r))`))
  await send('Runtime.enable')
  for (let i = 0; i < 60; i++) { const n = await ev(`(()=>{try{return __v.Free.channels.length}catch(e){return 0}})()`); if (n > 100) break; await sleep(500) }
  await ev(`window.__v.App.go('home'); true`); await sleep(600)
  // clean history and check folder setting
  const folder = JSON.parse(await ev(`(async()=>{await window.vistaarDesktop.clearDownloadHistory();return JSON.stringify(await window.vistaarDesktop.getDownloadFolder())})()`))
  const dlDir = folder && folder.path ? path.resolve(folder.path) : ''
  check('Download folder resolved', folder.ok && !!dlDir && fs.existsSync(dlDir), JSON.stringify(folder))
  await ev(`window.__luciferTvPro.openDownloads(); true`); await sleep(900)
  let p = await panel()
  check('Download manager panel opens with title + folder path', p && p.open && /Download manager/.test(p.title) && p.path.includes(dlDir) && /(Default|Custom) folder/.test(p.path), JSON.stringify({ title: p && p.title, path: p && p.path }))
  check('Empty state shown before any download', p && p.empty && /No downloads yet/.test(p.empty), p && p.empty)

  // --- direct download progress ---
  const start = JSON.parse(await ev(`window.vistaarDesktop.downloadStart({url:'http://127.0.0.1:${HTTP_PORT}/movie.mp4', name:'Demo Movie'}).then(r=>JSON.stringify(r))`))
  check('Download starts (IPC)', start.ok && start.id, JSON.stringify(start))
  await sleep(1700)
  const s1 = await getDl(); const j1 = s1.active.find(j => j.id === start.id)
  check('Active job reports bytes, speed, ETA, elapsed', j1 && j1.total === 3000000 && j1.received > 0 && j1.rate > 0 && j1.etaSec > 0 && j1.elapsedMs > 0 && j1.percent > 0 && j1.percent < 100, j1 && JSON.stringify({ pct: j1.percent, rx: j1.received, total: j1.total, rate: j1.rate, eta: j1.etaSec, elapsed: j1.elapsedMs, phase: j1.phase }))
  p = await panel()
  const ac = p.active[0] || null
  check('Panel active card shows progress bar + stats (speed, size, elapsed, left)', ac && ac.name === 'Demo Movie' && ac.bar && parseFloat(ac.bar) > 0 && /Speed/.test(ac.stats) && /MB\/s|KB\/s/.test(ac.stats) && /of 2\.9 MB/.test(ac.stats) && /Elapsed/.test(ac.stats) && /left/.test(ac.stats) && ac.cancel, JSON.stringify(ac))
  let done = null
  for (let i = 0; i < 80; i++) { await sleep(250); const d = await getDl(); if (!d.active.length && d.history[0] && d.history[0].status === 'done') { done = d.history[0]; break } const bad = d.history[0]; if (!d.active.length && bad && bad.status !== 'done') { done = bad; break } }
  check('Direct download completes', done && done.status === 'done' && done.size === 3000000 && /Demo_Movie_.*\.mp4$/.test(done.filename) && done.elapsedMs > 1000 && done.avgRate > 0, done && JSON.stringify({ filename: done.filename, size: done.size, elapsedMs: done.elapsedMs, avgRate: done.avgRate }))
  check('Downloaded file exists on disk with full size', done && fs.existsSync(done.path) && fs.statSync(done.path).size === 3000000, done && done.path)
  await sleep(500); p = await panel()
  const hc = p.hist[0] || null
  check('Completed card shows 100%, size, elapsed, avg speed, filename + actions', hc && /Completed/.test(hc.state) && /100%/.test(hc.stats) && /2\.9 MB/.test(hc.stats) && /Time/.test(hc.stats) && /Avg speed/.test(hc.stats) && /Demo_Movie_/.test(hc.stats) && hc.acts.includes('play') && hc.acts.includes('reveal') && hc.acts.includes('remove'), JSON.stringify(hc))

  // --- cancel flow ---
  const s2 = JSON.parse(await ev(`window.vistaarDesktop.downloadStart({url:'http://127.0.0.1:${HTTP_PORT}/slow.mp4', name:'Slow Cancel'}).then(r=>JSON.stringify(r))`))
  await sleep(1400)
  let d2 = await getDl(); const j2 = d2.active.find(j => j.id === s2.id)
  check('Second download runs concurrently/active', j2 && j2.received > 0 && j2.percent < 100, j2 && JSON.stringify({ pct: j2.percent, rx: j2.received }))
  await ev(`(()=>{const b=document.querySelector('.vs-dlm-card.active [data-dlm-act="cancel"]');if(b)b.click();return !!b})()`)
  let cancelled = null
  for (let i = 0; i < 40; i++) { await sleep(200); const d = await getDl(); if (!d.active.length && d.history[0] && d.history[0].id === s2.id) { cancelled = d.history[0]; break } }
  check('Cancel stops the download and records Cancelled', cancelled && cancelled.status === 'cancelled' && cancelled.id === s2.id, cancelled && JSON.stringify({ status: cancelled.status, bytes: cancelled.bytes }))
  const leftovers = (dlDir && fs.existsSync(dlDir)) ? fs.readdirSync(dlDir).filter(f => /\.part$/.test(f) || /^Slow_Cancel/.test(f)) : []
  check('Cancelled download leaves no part/final file', leftovers.length === 0, leftovers.join(','))
  await sleep(500); p = await panel()
  check('Panel shows Cancelled card', p.hist.some(h => /Cancelled/.test(h.state) && h.name === 'Slow Cancel'), JSON.stringify(p.hist.map(h => h.name + ':' + h.state)))

  // --- HLS segments progress ---
  const s3 = JSON.parse(await ev(`window.vistaarDesktop.downloadStart({url:'http://127.0.0.1:${HTTP_PORT}/clip.m3u8', name:'HLS Clip'}).then(r=>JSON.stringify(r))`))
  let segSnap = null
  for (let i = 0; i < 30; i++) { await sleep(180); const d = await getDl(); const j = d.active.find(x => x.id === s3.id); if (j && j.unit === 'segments' && j.total === 8 && j.received > 0) { segSnap = j; break } }
  check('HLS download reports segment progress + ETA', segSnap && segSnap.unit === 'segments' && segSnap.total === 8 && segSnap.received > 0 && segSnap.received < 8 && segSnap.bytes > 0 && segSnap.etaSec > 0, segSnap && JSON.stringify({ rx: segSnap.received, total: segSnap.total, bytes: segSnap.bytes, eta: segSnap.etaSec, pct: segSnap.percent }))
  let hlsDone = null
  for (let i = 0; i < 60; i++) { await sleep(250); const d = await getDl(); if (!d.active.length && d.history[0] && d.history[0].id === s3.id) { hlsDone = d.history[0]; break } }
  check('HLS download completes as .ts file', hlsDone && hlsDone.status === 'done' && /HLS_Clip_.*\.ts$/.test(hlsDone.filename) && hlsDone.size > 1000000, hlsDone && JSON.stringify({ status: hlsDone.status, filename: hlsDone.filename, size: hlsDone.size }))

  // --- error flow ---
  await ev(`window.vistaarDesktop.downloadStart({url:'http://127.0.0.1:${HTTP_PORT}/missing.mp4', name:'Missing Flick'}).then(r=>JSON.stringify(r))`)
  let failed = null
  for (let i = 0; i < 30; i++) { await sleep(200); const d = await getDl(); if (d.history[0] && d.history[0].name === 'Missing Flick' && d.history[0].status === 'error') { failed = d.history[0]; break } }
  check('Failed download records HTTP error', failed && failed.status === 'error' && /HTTP 404/.test(failed.error), failed && JSON.stringify({ status: failed.status, error: failed.error }))
  await sleep(500); p = await panel()
  check('Panel shows Failed card with error text', p.hist.some(h => /Failed/.test(h.state) && /HTTP 404/.test(h.err) && h.name === 'Missing Flick'), JSON.stringify(p.hist.map(h => h.name + ':' + h.state + ':' + h.err)))

  // --- remove one + clear finished ---
  const beforeHist = (await getDl()).history.length
  await ev(`(()=>{const b=document.querySelector('.vs-dlm-card:not(.active) [data-dlm-act="remove"]');if(b)b.click();return !!b})()`)
  await sleep(600)
  const afterRemove = (await getDl()).history.length
  check('Remove from list drops one history entry', afterRemove === beforeHist - 1, 'before=' + beforeHist + ' after=' + afterRemove)
  await ev(`(()=>{const b=document.querySelector('[data-dlm-act="clear"]');if(b)b.click();return !!b})()`)
  await sleep(700)
  p = await panel(); const cleared = await getDl()
  check('Clear finished empties history + shows empty state', cleared.history.length === 0 && cleared.active.length === 0 && p.empty && /No downloads yet/.test(p.empty), JSON.stringify({ hist: cleared.history.length, empty: !!p.empty }))

  // --- escape closes, settings rows open panel ---
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true`)
  await sleep(500)
  check('Escape closes download manager', await ev(`!document.querySelector('.vs-dlm-bg')`))
  await ev(`window.__v.App.go('settings'); true`); await sleep(1100)
  const row = JSON.parse(await ev(`(()=>{const r=document.querySelector('.set-main [data-vs-dl-row]');if(!r)return 'null';return JSON.stringify({label:(r.querySelector('.lb')||{}).textContent||'',desc:(r.querySelector('.ds')||{}).textContent||'',val:(r.querySelector('.v')||{}).textContent||''})})()`))
  check('Settings shows Downloads row with summary', row && row.label === 'Downloads' && /Download manager/.test(row.desc) && row.val.length > 0, JSON.stringify(row))
  await ev(`(()=>{const r=document.querySelector('.set-main [data-vs-dl-row]');if(r)r.scrollIntoView({block:'center'});return true})()`)
  await sleep(500)
  const clicked = await clickSel(`document.querySelector('.set-main [data-vs-dl-row]')`)
  await sleep(1000)
  p = await panel()
  check('Clicking Settings Downloads row opens manager', clicked && p && p.open, JSON.stringify({ clicked, open: p && p.open }))
  // close via Close button (real click)
  const closed = await clickSel(`document.querySelector('.vs-dlm-bg [data-dlm-act="close"]')`)
  await sleep(500)
  check('Close button closes manager', closed && await ev(`!document.querySelector('.vs-dlm-bg')`))
  await ev(`window.__v.App.go('home'); true`); await sleep(400)
  check('No JS exceptions', exceptions.length === 0, exceptions.slice(0, 3).join(' | '))
  const failedChecks = results.filter(r => !r.pass)
  console.log('--- RESULT: ' + (results.length - failedChecks.length) + '/' + results.length + ' passed')
  // cleanup only the files created by this test run
  for (const pth of [done && done.path, hlsDone && hlsDone.path]) { try { if (pth && fs.existsSync(pth)) fs.unlinkSync(pth) } catch (e) {} }
  ws.close(); server.close(); process.exit(failedChecks.length ? 1 : 0)
}
main().catch(e => { console.error('FATAL', e && e.stack || e.message); try { server.close() } catch (e2) {} process.exit(2) })
