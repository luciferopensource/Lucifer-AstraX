#!/usr/bin/env node
'use strict'
/*
 * Sends the current Lucifer AstraX update package set to the owner's Telegram bot.
 * Used automatically by publish-update.cjs --github after a release is live.
 *
 * Telegram Bot API multipart uploads are capped at 50 MB per document, so the
 * ~122 MB Windows installer is split into <45 MB parts with a join command in
 * the summary message. APKs, IPK and WGT are sent whole.
 *
 * Credentials come from %APPDATA%\opencode-telegram-bot\.env:
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_ALLOWED_USER_ID
 * Tokens are never printed.
 */
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const DIST = path.join(__dirname, 'dist')
const MAX_PART = 45 * 1024 * 1024
const MAX_CAPTION = 1000

function readEnv() {
  const p = path.join(process.env.APPDATA || '', 'opencode-telegram-bot', '.env')
  const out = {}
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return out
}
function fmtSize(n) { const b = Number(n) || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB' }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }
function stripNotes(s, max) {
  const t = String(s || '').replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, Math.max(0, max - 1)).trimEnd() + '…' : t
}
function makeApi(env) {
  const token = env.TELEGRAM_BOT_TOKEN
  const chatId = env.TELEGRAM_ALLOWED_USER_ID
  if (!token || !chatId) throw new Error('Telegram credentials missing (TELEGRAM_BOT_TOKEN / TELEGRAM_ALLOWED_USER_ID)')
  const call = async (method, payload, timeoutMs, headers) => {
    let last = null
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
          method: 'POST', body: payload, headers: headers || undefined, signal: AbortSignal.timeout(timeoutMs || 180000),
        })
        const j = await r.json().catch(() => ({}))
        if (j.ok) return j.result
        last = new Error(`${method} HTTP ${r.status}${j.description ? ': ' + j.description : ''}`)
        if (r.status === 429) { await sleep(Math.min(30000, (Number(j.parameters && j.parameters.retry_after) || 3) * 1000)); continue }
        if (r.status >= 500 && attempt < 2) { await sleep(2500 + attempt * 2500); continue }
      } catch (e) { last = new Error(`${method} request failed: ${String((e && e.message) || e).slice(0, 160)}`) }
      if (attempt < 2) await sleep(2000 + attempt * 2500)
    }
    throw last || new Error(method + ' failed')
  }
  const sendMessage = (text) => call('sendMessage', JSON.stringify({ chat_id: String(chatId), text, disable_web_page_preview: true }), 40000, { 'Content-Type': 'application/json' })
  const sendDocument = (name, bytes, mime, caption) => {
    const form = new FormData()
    form.append('chat_id', String(chatId))
    form.append('caption', caption)
    form.append('document', new Blob([bytes], { type: mime || 'application/octet-stream' }), name)
    return call('sendDocument', form, 15 * 60 * 1000)
  }
  return { chatId, sendMessage, sendDocument }
}
function desktopSplitCommand(parts) {
  return 'copy /b ' + parts.map((p) => p.name).join('+') + ' Lucifer-AstraX-Desktop-x64.exe'
}

async function sendRelease(opts = {}) {
  const env = readEnv()
  const distDir = opts.distDir || DIST
  const manifestPath = opts.manifestPath || path.join(distDir, 'latest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const tag = String(opts.tag || '').trim()
  const api = makeApi(env)
  const p = manifest.platforms || {}
  const label = { android: 'Android phone APK', androidtv: 'Android TV APK', webos: 'LG webOS IPK', tizen: 'Samsung Tizen WGT', windows: 'Windows desktop EXE' }
  const order = ['android', 'androidtv', 'webos', 'tizen', 'windows']
  const parts = []
  const summary = []
  summary.push('LUCIFER ASTRAX — new update published')
  if (tag) summary.push('Release: https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/' + tag)
  summary.push('Manifest: https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json')
  const ver = order.filter((k) => p[k]).map((k) => label[k].replace(' APK', '').replace(' IPK', '').replace(' WGT', '').replace(' EXE', '') + ' ' + (p[k].versionName || p[k].version || '')).join(' · ')
  summary.push('Versions: ' + ver)
  summary.push('')

  const files = []
  for (const key of order) {
    const info = p[key]
    if (!info) continue
    const file = path.join(distDir, info.file || '')
    if (!fs.existsSync(file)) { summary.push('MISSING: ' + (info.file || key)); continue }
    const size = fs.statSync(file).size
    if (key === 'windows' && size > 50 * 1024 * 1024) {
      const count = Math.ceil(size / MAX_PART)
      const chunkInfo = []
      for (let i = 0; i < count; i++) chunkInfo.push({ name: `${info.file}.${String(i + 1).padStart(3, '0')}`, index: i + 1 })
      parts.push({ key, info, file, size, chunks: chunkInfo })
      summary.push(`Windows EXE (${fmtSize(size)}) is split into ${count} parts due to Telegram's 50 MB limit.`)
      summary.push('Join: ' + desktopSplitCommand(chunkInfo))
    } else {
      files.push({ key, info, file, size })
    }
  }
  const releaseNotes = stripNotes(manifest.releaseNotes, 1300)
  if (releaseNotes) summary.push('', releaseNotes)
  summary.push('', 'SHA-256 checksums are in each file caption and in updates/SHA256SUMS.txt.')
  const summaryText = summary.join('\n').slice(0, 4090)
  const sent = []
  const sm = await api.sendMessage(summaryText)
  sent.push({ kind: 'summary', id: sm && sm.message_id })
  console.log(`[telegram] summary message_id=${sm && sm.message_id}`)

  for (const f of files) {
    const meta = `${label[f.key]} ${f.info.versionName || f.info.version || ''} · ${fmtSize(f.size)} · ${f.file}`
    const notes = stripNotes(f.info.notes, 430)
    const caption = stripNotes(`${meta}\nSHA-256: ${f.info.sha256 || ''}\n${notes}`, MAX_CAPTION)
    const r = await api.sendDocument(f.file, fs.readFileSync(f.file), 'application/octet-stream', caption)
    sent.push({ kind: f.key, file: f.file, id: r && r.message_id })
    console.log(`[telegram] sent ${f.file} (${f.size} bytes) message_id=${r && r.message_id}`)
    await sleep(350)
  }
  for (const d of parts) {
    const buf = fs.readFileSync(d.file)
    const joinCmd = desktopSplitCommand(d.chunks)
    for (const c of d.chunks) {
      const start = (c.index - 1) * MAX_PART
      const end = Math.min(buf.length, start + MAX_PART)
      const cap = stripNotes(
        `Windows desktop EXE ${d.info.versionName || d.info.version || ''} — part ${c.index}/${d.chunks.length}\n` +
        `File: ${c.name} · ${fmtSize(end - start)} (full installer ${fmtSize(d.size)})\n` +
        `SHA-256 (full): ${d.info.sha256 || ''}\n` +
        `Save all ${d.chunks.length} parts to one folder, then run: ${joinCmd}`, MAX_CAPTION)
      const r = await api.sendDocument(c.name, buf.subarray(start, end), 'application/octet-stream', cap)
      sent.push({ kind: 'windows-part', file: c.name, id: r && r.message_id })
      console.log(`[telegram] sent ${c.name} (${end - start} bytes) message_id=${r && r.message_id}`)
      await sleep(350)
    }
  }
  return { ok: true, chat: api.chatId, tag, sent }
}

if (require.main === module) {
  const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback }
  sendRelease({ tag: arg('--tag', ''), distDir: arg('--dist', DIST), manifestPath: arg('--manifest', '') || undefined })
    .then((r) => { console.log(`[telegram] done: ${r.sent.length} messages sent`); process.exit(0) })
    .catch((e) => { console.error('[telegram] failed:', String((e && e.message) || e).slice(0, 300)); process.exit(1) })
}
module.exports = { sendRelease, readEnv, MAX_PART }
