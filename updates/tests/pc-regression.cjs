#!/usr/bin/env node
'use strict'
/*
 * Lucifer AstraX shared frontend regression (Windows/desktop web bundle).
 *
 * Start the app or dev Electron with a remote debugging port, then run:
 *   node updates/tests/pc-regression.cjs [port]
 * or set ASTRAX_CDP_PORT. Default port: 9337.
 *
 * Checks Guide Back/Languages controls, selector menu Back row, Free TV/HD top
 * nav, Settings idle mutation loop, and Settings row placement. Exit code 0
 * only when every check passes.
 */
const port = Number(process.argv[2] || process.env.ASTRAX_CDP_PORT || 9337)
const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const targets = await (await fetch(base + '/json')).json()
  const page = targets.find((t) => t.type === 'page')
  if (!page) throw new Error('No page target on ' + base)
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  let seq = 0
  const pending = new Map()
  const exceptions = []
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); p(m) }
    else if (m.method === 'Runtime.exceptionThrown') {
      exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text || '').slice(0, 200))
    }
  })
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('ws error'))); setTimeout(() => rej(new Error('ws open timeout')), 8000) })
  const send = (method, params = {}) => new Promise((res) => {
    const id = ++seq
    pending.set(id, res)
    ws.send(JSON.stringify({ id, method, params }))
  })
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.result && r.result.exceptionDetails) throw new Error('eval failed: ' + ((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text))
    return r.result && r.result.result ? r.result.result.value : undefined
  }
  const mouse = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) }
  const clickSel = async (sel) => {
    const r = await ev(`(()=>{const e=${sel};if(!e)return null;const b=e.getBoundingClientRect();if(!b.width||!b.height)return null;return JSON.stringify({x:b.x+b.width/2,y:b.y+b.height/2})})()`)
    if (!r) return false
    const p = JSON.parse(r)
    await mouse(p.x, p.y)
    return true
  }
  const results = []
  const check = (name, cond, detail) => {
    results.push({ name, pass: !!cond, detail })
    console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail !== undefined ? ' :: ' + String(detail).slice(0, 200) : ''))
  }

  await send('Runtime.enable')
  await send('Performance.enable')
  for (let i = 0; i < 50; i++) {
    const n = await ev(`(()=>{try{return __v.Free&&__v.Free.channels?__v.Free.channels.length:0}catch(e){return 0}})()`)
    if (n > 100) break
    await sleep(400)
  }
  check('Home channels loaded', (await ev(`(()=>{try{return __v.Free.channels.length}catch(e){return 0}})()`)) > 100)

  await ev(`window.__v.App.go('home'); true`)
  await sleep(1400)
  const pills = await ev(`JSON.stringify([...document.querySelectorAll('.pill')].map(e=>e.textContent.trim()).filter(Boolean))`)
  check('Top nav keeps Free TV, HD and Guide', /Free TV/.test(pills) && /"HD"/.test(pills) && /"Guide"/.test(pills), pills)

  // Auto refresh (if the app exposes the launch helper)
  const auto = JSON.parse(await ev(`JSON.stringify(window.__vsAutoRefresh || null)`))
  if (auto) {
    for (let i = 0; i < 120 && !(auto && auto.done); i++) {
      await sleep(500)
      Object.assign(auto, JSON.parse(await ev(`JSON.stringify(window.__vsAutoRefresh || {})`)))
    }
    check('Launch auto source refresh completed', auto.started && auto.done && !auto.error, JSON.stringify(auto))
  }

  // Guide: visible Back, Languages selectors, Back chip, menu Back row
  await ev(`window.__v.App.go('guide'); true`)
  await sleep(2600)
  const gs = JSON.parse(await ev(`(()=>{const b=document.querySelector('.vs-qg-back');const s=window.__luciferQuickGuide&&window.__luciferQuickGuide.state();return JSON.stringify({open:!!(s&&s.open),back:!!b,rect:b?(()=>{const r=b.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})():null,sels:[...document.querySelectorAll('.vs-qg-sel')].map(e=>e.textContent.trim()),chip:[...document.querySelectorAll('.vs-qg-chip')].map(e=>e.textContent.trim()).slice(-1)[0]||''})})()`))
  check('Quick Guide opens', gs.open, JSON.stringify({ sels: gs.sels }))
  check('Guide has visible Back button', gs.back && gs.rect && gs.rect[2] > 0 && gs.rect[3] > 0 && gs.rect[0] >= 0 && gs.rect[1] >= 0, JSON.stringify(gs.rect))
  check('Guide shows Languages + last Back chip', gs.sels.length === 3 && /Languages/.test(gs.sels[0] || '') && /Back/.test(gs.chip), gs.sels.join(' | ') + ' | ' + gs.chip)
  await clickSel(`document.querySelectorAll('.vs-qg-sel')[0]`)
  await sleep(450)
  const menu = JSON.parse(await ev(`(()=>{const m=window.__luciferQuickGuide.state().menu;if(!m)return 'null';return JSON.stringify({type:m.type,first:m.items[0]&&m.items[0].label,count:m.items.length})})()`))
  check('Selector menu starts with Back row', menu && /Back/.test(menu.first || ''), JSON.stringify(menu))
  await clickSel(`[...document.querySelectorAll('.vs-qg-mi')].find(e=>e.textContent.trim().startsWith('\u2039 Back'))`)
  await sleep(450)
  check('Menu Back closes menu only', await ev(`(()=>{const s=window.__luciferQuickGuide.state();return window.__luciferQuickGuide.isOpen()&&!s.menu})()`))
  const br = JSON.parse(await ev(`(()=>{const b=document.querySelector('.vs-qg-back').getBoundingClientRect();return JSON.stringify({x:b.x+b.width/2,y:b.y+b.height/2})})()`))
  await mouse(br.x, br.y)
  await sleep(600)
  check('Guide Back button closes Guide', (await ev(`window.__luciferQuickGuide.isOpen()`)) === false)

  // Settings: idle loop, no leak, initial focus first row
  await ev(`window.__v.App.go('settings'); true`)
  await sleep(1200)
  const focusLabel = await ev(`(()=>{const f=document.querySelector('.set-main .focus');return f?(((f.querySelector('.lb')||{}).textContent||'').trim()):''})()`)
  check('Settings initial focus is first row (Appearance)', focusLabel === 'Appearance', focusLabel)
  await ev(`(()=>{window.__mutN=0;window.__moX&&window.__moX.disconnect();window.__moX=new MutationObserver(function(ms){window.__mutN+=ms.length});window.__moX.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});return true})()`)
  const metrics = async () => { const r = await send('Performance.getMetrics'); const o = {}; for (const x of r.result.metrics) o[x.name] = x.value; return o }
  const m0 = await metrics()
  await sleep(3000)
  const m1 = await metrics()
  const mut = await ev(`(()=>{window.__moX.disconnect();return window.__mutN})()`)
  check('Settings idle has no mutation/layout loop', mut <= 5, 'mutations3s=' + mut + ' layouts3s=' + (m1.LayoutCount - m0.LayoutCount) + ' taskMs=' + ((m1.TaskDuration - m0.TaskDuration) * 1000).toFixed(0))
  check('Source health row present', await ev(`!!document.querySelector('.set-main [data-vs-health-row]')`))
  for (const tab of ['Account', 'Startup', 'About']) {
    await ev(`(()=>{const el=[...document.querySelectorAll('.set-nav .sitem')].find(e=>e.textContent.trim().startsWith(${JSON.stringify(tab)}));if(el)el.click();return !!el})()`)
    await sleep(450)
    check('No StreamBox sources row leaked into ' + tab, (await ev(`!!document.querySelector('.set-main [data-vistaar-sources]')`)) === false)
  }
  await ev(`window.__v.App.go('home'); true`)
  await sleep(500)
  check('No JS exceptions', exceptions.length === 0, exceptions.slice(0, 3).join(' | '))

  const failed = results.filter((r) => !r.pass)
  console.log('--- RESULT: ' + (results.length - failed.length) + '/' + results.length + ' passed' + (failed.length ? '; failed=' + failed.map((f) => f.name).join(', ') : ''))
  ws.close()
  process.exit(failed.length ? 1 : 0)
}

main().catch((e) => { console.error('FATAL', e && e.stack || e.message); process.exit(2) })
