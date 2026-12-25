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
  await send('Runtime.enable')
  const results = []
  const check = (name, cond, detail) => { results.push({ name, pass: !!cond }); console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail !== undefined ? ' :: ' + String(detail).slice(0, 220) : '')) }

  // open search with clean recent list
  await ev(`localStorage.removeItem('vistaar.search.recent.v1'); window.__v.App.go('search', {q:''}); true`)
  await sleep(1800)
  const init = JSON.parse(await ev(`(()=>{const r=document.querySelector('.vs-search-screen');return JSON.stringify({open:!!r,title:(r&&r.querySelector('.vs-sc-title')||{}).textContent||'',input:!!document.querySelector('#vsScInput'),fchips:[...document.querySelectorAll('.vs-sc-fchip')].map(e=>e.textContent),tabs:[...document.querySelectorAll('.vs-sc-tab')].map(e=>e.textContent.trim()),recent:!!document.querySelector('.vs-sc-recent'),empty:(document.querySelector('.vs-sc-empty')||{}).textContent||''})})()`))
  check('Search screen opens', init.open && /Powerful Search/.test(init.title), JSON.stringify(init.title))
  check('Search has All/Channels/TV Guide/VOD tabs', init.tabs.length === 4 && /TV Guide/.test(init.tabs[2]) && /VOD/.test(init.tabs[3]), init.tabs.join(' | '))
  check('Search has language + HD quality + source filters', init.fchips.some(x=>/Language/.test(x)) && init.fchips.some(x=>/Quality/.test(x)) && init.fchips.some(x=>/Favourites only/.test(x)) && init.fchips.some(x=>/Source/.test(x)), init.fchips.join(' | '))
  check('No recent searches on fresh profile', init.recent === false)

  // type + click Search button -> remembers
  await ev(`(()=>{const i=document.querySelector('#vsScInput');i.focus();i.value='news';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await sleep(700)
  const typed = JSON.parse(await ev(`(()=>{const cards=[...document.querySelectorAll('.vs-sc-card .vs-sc-cname')].map(e=>e.textContent);return JSON.stringify({cards:cards.slice(0,5),summary:(document.querySelector('.vs-sc-summary')||{}).textContent||'',epg:(document.querySelector('.vs-sc-epgrow .r-title')||{}).textContent||'',empty:(document.querySelector('.vs-sc-empty')||{}).textContent||''})})()`))
  console.log('typed result:', JSON.stringify(typed))
  // recent should not record on keystroke alone
  const beforeGo = await ev(`localStorage.getItem('vistaar.search.recent.v1')`)
  check('Typing alone does not record recent search', beforeGo === null, String(beforeGo))
  await ev(`document.querySelector('#vsScGo').click(); true`)
  await sleep(600)
  const rec1 = JSON.parse(await ev(`localStorage.getItem('vistaar.search.recent.v1') || '[]'`))
  check('Search button records recent query', Array.isArray(rec1) && rec1[0] === 'news', JSON.stringify(rec1))

  // Clear query -> recent chips render
  await ev(`document.querySelector('#vsScClear').click(); true`)
  await sleep(700)
  const recUi = JSON.parse(await ev(`(()=>{const w=document.querySelector('.vs-sc-recent');return JSON.stringify({exists:!!w,chips:w?[...w.querySelectorAll('.vs-sc-rchip')].map(e=>({t:e.textContent,f:e.hasAttribute('data-f'),role:e.getAttribute('role')})):[],head:(document.querySelector('.vs-sc-sechead')||{}).textContent||''})})()`))
  check('Empty query shows Recent searches section', recUi.exists && recUi.chips.length === 2 && recUi.chips[0].t === 'news' && recUi.chips[1].t === 'Clear', JSON.stringify(recUi.chips))
  check('Recent chips are remote-focusable buttons', recUi.chips.every(c=>c.f && c.role === 'button'), JSON.stringify(recUi.chips))

  // click recent chip -> restores query + results
  await ev(`document.querySelector('[data-screcent]').click(); true`)
  await sleep(900)
  const restored = JSON.parse(await ev(`(()=>{const i=document.querySelector('#vsScInput');return JSON.stringify({q:i.value,cards:document.querySelectorAll('.vs-sc-card').length,recent:!!document.querySelector('.vs-sc-recent'),results:(document.querySelector('.vs-sc-results')||{}).textContent.slice(0,80)||''})})()`))
  check('Recent chip re-runs search', restored.q === 'news' && restored.cards > 0 && restored.recent === false, JSON.stringify(restored))

  // clear + click Clear in recent chips
  await ev(`document.querySelector('#vsScClear').click(); true`)
  await sleep(700)
  await ev(`document.querySelector('[data-screcentclear]').click(); true`)
  await sleep(400)
  const cleared = JSON.parse(await ev(`JSON.stringify({key:localStorage.getItem('vistaar.search.recent.v1'),recent:!!document.querySelector('.vs-sc-recent')})`))
  check('Clear recent searches removes chips + storage', cleared.key === null && cleared.recent === false, JSON.stringify(cleared))

  // Quality filter dialog has HD only option
  await ev(`document.querySelector('[data-fchip="quality"]').click(); true`)
  await sleep(500)
  const opts = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.dlg .vs-opt .a1')].map(e=>e.textContent))`))
  check('Quality filter offers HD & above / 4K / SD', opts.includes('HD & above') && opts.includes('4K / UHD') && opts.includes('SD only'), opts.join(' | '))
  // pick HD & above
  await ev(`(()=>{const row=[...document.querySelectorAll('.dlg .vs-opt')].find(e=>e.textContent.includes('HD & above'));if(row)row.click();return !!row})()`)
  await sleep(900)
  const hd = JSON.parse(await ev(`JSON.stringify({chip:[...document.querySelectorAll('.vs-sc-fchip')].find(e=>e.dataset.fchip==='quality').textContent,empty:(document.querySelector('.vs-sc-empty')||{}).textContent||'',cards:document.querySelectorAll('.vs-sc-card').length})`))
  check('HD filter applies and updates chip', /Quality: HD/.test(hd.chip), JSON.stringify(hd))
  // reset filters
  await ev(`document.querySelector('[data-fchip="clear"]').click(); true`)
  await sleep(700)

  // Escape/back closes? onBack navigation: click Home back button
  await ev(`document.querySelector('#vsScBack').click(); true`)
  await sleep(900)
  const backHome = await ev(`!!document.querySelector('.screen.vs-search-screen')`)
  check('Search Home button leaves search', backHome === false)
  check('No JS exceptions', exceptions.length === 0, exceptions.slice(0,2).join(' | '))
  const failed = results.filter(r => !r.pass)
  console.log('--- RESULT: ' + (results.length - failed.length) + '/' + results.length + ' passed')
  ws.close(); process.exit(failed.length ? 1 : 0)
}
main().catch(e => { console.error('FATAL', e && e.stack || e.message); process.exit(2) })
