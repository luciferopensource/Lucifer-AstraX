'use strict'
const port = Number(process.argv[2] || 9338)
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function main() {
  const targets = await (await fetch(base + '/json')).json()
  const page = targets.find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  let seq = 0; const pending = new Map(); const exceptions = []
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
    else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text || '').slice(0, 200))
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
  const check = (name, cond, detail) => { results.push({ name, pass: !!cond }); console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail !== undefined ? ' :: ' + String(detail).slice(0, 240) : '')) }
  await send('Runtime.enable')
  for (let i = 0; i < 60; i++) { const n = await ev(`(()=>{try{return __v.Free.channels.length}catch(e){return 0}})()`); if (n > 100) break; await sleep(500) }
  await ev(`window.__v.App.go('home'); true`); await sleep(1500)
  check('Watch later API present', await ev(`!!(window.__luciferWatchLater && typeof window.__luciferWatchLater.add === 'function')`))
  // clean state
  await ev(`(()=>{try{__luciferWatchLater.read().forEach(x=>__luciferWatchLater.remove(x.id));localStorage.removeItem('vistaar.watchlist.v1')}catch(e){};window.__luciferWatchLater.refresh();return true})()`)
  await ev(`window.__v.App.go('home'); true`); await sleep(1200)
  check('No Watch later row when list empty', (await ev(`!!document.querySelector('[data-vs-wl-row]')`)) === false)
  const first = JSON.parse(await ev(`(()=>{const c=document.querySelector('.hscroll .hcol .sec:not([data-vs-wl-row]):not([data-vs-resume-row]) .card');return JSON.stringify({id:c&&c.getAttribute('data-id'),name:c?((c.querySelector('.a1')||{}).textContent||''):''})})()`))
  console.log('first channel', JSON.stringify(first))
  await ev(`window.__luciferWatchLater.add(${JSON.stringify(first.id)}, ${JSON.stringify(first.name)}); true`)
  await sleep(1100)
  const row1 = JSON.parse(await ev(`(()=>{const r=document.querySelector('[data-vs-wl-row]');if(!r)return 'null';return JSON.stringify({title:(r.querySelector('h2')||{}).textContent||'',cards:r.querySelectorAll('.card').length,ids:[...r.querySelectorAll('.card')].map(c=>c.getAttribute('data-id')),badge:(r.querySelector('.vs-pb-resume-badge')||{}).textContent||'',name:(r.querySelector('.a1')||{}).textContent||'',meta:(r.querySelector('.a2')||{}).textContent||'',remove:!!r.querySelector('.vs-wl-remove'),firstSecClass:document.querySelector('.hscroll .hcol .sec').className})})()`))
  check('Home shows Watch later row with 1 card', row1 && row1.cards === 1 && row1.ids[0] === first.id && /Watch later \u00b7 1 video/.test(row1.title), JSON.stringify(row1))
  check('Watch later row appears before normal Home rows', row1 && /vs-wl-row/.test(row1.firstSecClass), row1 && row1.firstSecClass)
  const stored1 = JSON.parse(await ev(`localStorage.getItem('vistaar.watchlist.v1') || '[]'`))
  check('Watchlist persisted in localStorage', Array.isArray(stored1) && stored1.length === 1 && stored1[0].id === first.id, JSON.stringify(stored1))
  // add second
  const second = JSON.parse(await ev(`(()=>{const cs=[...document.querySelectorAll('.hscroll .hcol .sec:not([data-vs-wl-row]):not([data-vs-resume-row]) .card')];const c=cs.find(x=>x.getAttribute('data-id')&&x.getAttribute('data-id')!==${JSON.stringify(first.id)});return JSON.stringify({id:c?c.getAttribute('data-id'):'',name:c?((c.querySelector('.a1')||{}).textContent||''):''})})()`))
  await ev(`window.__luciferWatchLater.add(${JSON.stringify(second.id)}, ${JSON.stringify(second.name)}); true`)
  await sleep(1000)
  const row2 = JSON.parse(await ev(`(()=>{const r=document.querySelector('[data-vs-wl-row]');return JSON.stringify({title:(r&&r.querySelector('h2')||{}).textContent||'',cards:r?r.querySelectorAll('.card').length:0})})()`))
  check('Second title updates row to 2 videos', row2.cards === 2 && /2 videos/.test(row2.title), JSON.stringify(row2))
  // remove first through the x button
  await clickSel(`document.querySelector('[data-vs-wl-row] .vs-wl-remove')`)
  await sleep(1000)
  const afterRemove = JSON.parse(await ev(`(()=>{const r=document.querySelector('[data-vs-wl-row]');return JSON.stringify({cards:r?r.querySelectorAll('.card').length:0,ids:[...document.querySelectorAll('[data-vs-wl-row] .card')].map(c=>c.getAttribute('data-id')),stored:JSON.parse(localStorage.getItem('vistaar.watchlist.v1')||'[]').map(x=>x.id)})})()`))
  check('Remove button removes newest card + storage', afterRemove.cards === 1 && afterRemove.ids[0] === first.id && afterRemove.stored.length === 1 && afterRemove.stored[0] === first.id, JSON.stringify(afterRemove))
  // click card plays (close the optional bottom Recent channels strip if it covers the row)
  if (await ev(`!!document.querySelector('#vsRecentsClose')`)) { await clickSel(`document.querySelector('#vsRecentsClose')`); await sleep(500) }
  await clickSel(`document.querySelector('[data-vs-wl-row] .card')`)
  await sleep(1800)
  const inPlayer = await ev(`!!document.querySelector('.screen.player')`)
  check('Clicking a Watch later card opens the player', inPlayer === true)
  await ev(`window.__v.App.go('home'); true`); await sleep(1500)
  check('Watch later row persists after returning Home', await ev(`!!document.querySelector('[data-vs-wl-row]') && document.querySelectorAll('[data-vs-wl-row] .card').length === 1`))
  // toggle API
  const toggled = await ev(`window.__luciferWatchLater.toggle(${JSON.stringify(second.id)}, ${JSON.stringify(second.name)})`)
  await sleep(900)
  check('Toggle adds title back and row shows 2', toggled === true && await ev(`document.querySelectorAll('[data-vs-wl-row] .card').length`) === 2, 'toggled=' + toggled)
  // cleanup
  await ev(`(()=>{__luciferWatchLater.read().slice().forEach(x=>__luciferWatchLater.remove(x.id));return true})()`)
  await sleep(900)
  check('Row removed after list cleared', await ev(`!!document.querySelector('[data-vs-wl-row]')`) === false)
  check('No JS exceptions', exceptions.length === 0, exceptions.slice(0, 2).join(' | '))
  const failed = results.filter(r => !r.pass)
  console.log('--- RESULT: ' + (results.length - failed.length) + '/' + results.length + ' passed')
  ws.close(); process.exit(failed.length ? 1 : 0)
}
main().catch(e => { console.error('FATAL', e && e.stack || e.message); process.exit(2) })
