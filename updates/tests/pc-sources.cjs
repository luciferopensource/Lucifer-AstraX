'use strict'
const port = Number(process.argv[2] || 9338)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function main() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  const page = targets.find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  let seq = 0; const pending = new Map(); const exceptions = []
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text || '').slice(0, 220)) })
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); setTimeout(() => rej(new Error('timeout')), 8000) })
  const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })) })
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error('eval failed: ' + ((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text)); return r.result && r.result.result ? r.result.result.value : undefined }
  const mouse = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) }
  const clickSel = async (sel) => { const r = await ev(`(()=>{const e=${sel};if(!e)return null;const b=e.getBoundingClientRect();if(!b.width||!b.height)return null;return JSON.stringify({x:b.x+b.width/2,y:b.y+b.height/2})})()`); if (!r) return false; const p = JSON.parse(r); await mouse(p.x, p.y); return true }
  const results = []
  const check = (name, cond, detail) => { results.push({ name, pass: !!cond }); console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail !== undefined ? ' :: ' + String(detail).replace(/\s+/g, ' ').slice(0, 300) : '')) }
  await send('Runtime.enable')
  for (let i = 0; i < 60; i++) { const n = await ev(`(()=>{try{return __v.Free.channels.length}catch(e){return 0}})()`); if (n > 100) break; await sleep(500) }
  const baseline = JSON.parse(await ev(`JSON.stringify(__vistaarSourceApi.list())`))
  // Settings -> Library tab -> StreamBox sources
  await ev(`window.__v.App.go('settings'); true`); await sleep(1100)
  await ev(`(()=>{const el=[...document.querySelectorAll('.set-nav .sitem')].find(e=>e.textContent.trim().startsWith('Library'));if(el)el.click();return !!el})()`); await sleep(700)
  const row = JSON.parse(await ev(`(()=>{const r=document.querySelector('.set-main [data-vistaar-sources]');if(!r)return 'null';return JSON.stringify({label:(r.querySelector('.lb')||{}).textContent||'',desc:(r.querySelector('.ds')||{}).textContent||'',val:(r.querySelector('.v')||{}).textContent||''})})()`))
  check('Settings → Library has StreamBox sources row with unified wording', row && row.label === 'StreamBox sources' && /Add, edit or choose active StreamBox & playlist sources/.test(row.desc), JSON.stringify(row))
  await ev(`(()=>{const r=document.querySelector('.set-main [data-vistaar-sources]');if(r)r.scrollIntoView({block:'center'});return true})()`); await sleep(500)
  await clickSel(`document.querySelector('.set-main [data-vistaar-sources]')`); await sleep(800)
  const dlg = JSON.parse(await ev(`(()=>{const d=document.querySelector('.vs-srcmgr');if(!d)return 'null';return JSON.stringify({title:(d.querySelector('h3')||{}).textContent||'',add:(d.querySelector('[data-vs-key="add"]')||{}).textContent||'',lead:(d.querySelector('.lead')||{}).textContent||'',rows:d.querySelectorAll('.vs-srcrow').length,names:[...d.querySelectorAll('.vs-src-name')].map(e=>e.textContent)})})()`))
  check('StreamBox sources dialog title + + Add Source button match phone', dlg && dlg.title === 'StreamBox sources' && /Add Source/.test(dlg.add) && /Apply/.test(dlg.lead), JSON.stringify({ title: dlg && dlg.title, add: dlg && dlg.add, rows: dlg && dlg.rows }))
  // click + Add Source
  await ev(`(()=>{const b=document.querySelector('.vs-srcmgr [data-vs-key="add"]');if(b)b.click();return !!b})()`); await sleep(700)
  const ed = JSON.parse(await ev(`(()=>{const d=document.querySelector('.vs-srcedit');if(!d)return 'null';return JSON.stringify({title:(d.querySelector('h3')||{}).textContent||'',inputs:d.querySelectorAll('.vs-text-input').length,save:(d.querySelector('[data-vs-key="edit-save"]')||{}).textContent||''})})()`))
  check('Add Source opens editor titled Add StreamBox source', ed && ed.title === 'Add StreamBox source' && ed.save === 'Add Source' && ed.inputs === 2, JSON.stringify(ed))
  const token = '0123456789abcdef0123456789abcdef'
  await ev(`(()=>{const ins=document.querySelectorAll('.vs-srcedit .vs-text-input');ins[0].value='QA Source';ins[1].value='${token}';ins[0].dispatchEvent(new Event('input',{bubbles:true}));ins[1].dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await ev(`(()=>{const b=document.querySelector('.vs-srcedit [data-vs-key="edit-save"]');if(b)b.click();return !!b})()`); await sleep(1200)
  const afterAdd = JSON.parse(await ev(`JSON.stringify({list:__vistaarSourceApi.list(),names:[...document.querySelectorAll('.vs-srcmgr .vs-src-name')].map(e=>e.textContent),editor:!!document.querySelector('.vs-srcedit'),stored:(()=>{try{return JSON.parse(localStorage.getItem('vistaar.desktop.sources.v1')||'[]').some(x=>x.name==='QA Source')}catch(e){return false}})()})`))
  check('New StreamBox source is added, listed and persisted', afterAdd.names.includes('QA Source') && afterAdd.list.some(s => s.name === 'QA Source') && afterAdd.stored && !afterAdd.editor, JSON.stringify({ names: afterAdd.names.slice(-3), stored: afterAdd.stored, editor: afterAdd.editor }))
  // edit title opens Edit StreamBox source
  await ev(`(()=>{const row=[...document.querySelectorAll('.vs-srcmgr .vs-srcrow')].find(r=>/QA Source/.test(r.textContent));const b=row&&row.querySelector('[data-vs-key^="edit:"]');if(b)b.click();return !!b})()`); await sleep(600)
  const ed2 = JSON.parse(await ev(`(()=>{const d=document.querySelector('.vs-srcedit');if(!d)return 'null';return JSON.stringify({title:(d.querySelector('h3')||{}).textContent||'',save:(d.querySelector('[data-vs-key="edit-save"]')||{}).textContent||''})})()`))
  check('Edit opens editor titled Edit StreamBox source', ed2 && ed2.title === 'Edit StreamBox source' && ed2.save === 'Save changes', JSON.stringify(ed2))
  await ev(`(()=>{const b=document.querySelector('.vs-srcedit [data-vs-key="edit-cancel"]');if(b)b.click();return !!b})()`); await sleep(500)
  // remove QA Source via Remove twice
  for (let i = 0; i < 2; i++) { await ev(`(()=>{const row=[...document.querySelectorAll('.vs-srcmgr .vs-srcrow')].find(r=>/QA Source/.test(r.textContent));const b=row&&row.querySelector('[data-vs-key^="remove:"]');if(b)b.click();return !!b})()`); await sleep(650) }
  await sleep(900)
  const cleaned = JSON.parse(await ev(`JSON.stringify({names:[...document.querySelectorAll('.vs-srcmgr .vs-src-name')].map(e=>e.textContent),list:__vistaarSourceApi.list()})`))
  check('Remove deletes test source and restores baseline list', !cleaned.names.includes('QA Source') && cleaned.list.length === baseline.length && cleaned.list.every(s => !/QA Source/.test(s.name)), 'count=' + cleaned.list.length + ' baseline=' + baseline.length)
  await ev(`(()=>{const b=document.querySelector('.vs-srcmgr [data-vs-key="cancel"]');if(b)b.click();return !!b})()`); await sleep(600)
  check('Cancel closes the StreamBox sources dialog', await ev(`!document.querySelector('.vs-srcmgr')`))
  await ev(`window.__v.App.go('home'); true`); await sleep(400)
  check('No JS exceptions', exceptions.length === 0, exceptions.slice(0, 3).join(' | '))
  const failed = results.filter(r => !r.pass)
  console.log('--- RESULT: ' + (results.length - failed.length) + '/' + results.length + ' passed')
  ws.close(); process.exit(failed.length ? 1 : 0)
}
main().catch(e => { console.error('FATAL', e && e.stack || e.message); process.exit(2) })
