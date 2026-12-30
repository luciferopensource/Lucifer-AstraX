/* ------------------------------------------------------------------ *
 *  Next-Gen #9 — Backup & Sync 2.0
 *  Encrypted backup export/import (AES-GCM 256 + PBKDF2-SHA256) of
 *  settings, sources, favourites, profiles and NG preferences, plus
 *  QR sync codes for phone ↔ TV transfer (via existing sync engine).
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferBackup2) return
  var NS = 'backup2', SCHEMA = 'lucifer.backup.enc.v2', PAYLOAD_SCHEMA = 'lucifer.backup.v2', ITER = 120000
  var stats = { exports: 0, imports: 0, qrCopies: 0, rejected: 0, encryptedBytes: 0, appliedKeys: 0 }
  var lastEnvelope = '', lastPassHint = '', lastExportAt = 0, lastPreviewKeys = []
  function save() { NG.save(NS, { lastExportAt: lastExportAt, exports: stats.exports, imports: stats.imports }) }
  function subtle() { try { return window.crypto && window.crypto.subtle ? window.crypto.subtle : null } catch (e) { return null } }
  function utf8(s) { try { return new TextEncoder().encode(s) } catch (e) { var b = []; for (var i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 255); return new Uint8Array(b) } }
  function fromUtf8(u8) { try { return new TextDecoder().decode(u8) } catch (e) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return s } }
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s) }
  function unb64(s) { var bin = atob(s), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out }
  function skipKey(k) { return !k || k === 'lucifer.ng.backup2' || k.indexOf('lucifer.dev') === 0 || k.indexOf('fm:') === 0 || k.indexOf('lucifer.epg.cache') === 0 }
  function collectData() {
    var entries = {}, keys = []
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i); if (skipKey(k)) continue
        var v = localStorage.getItem(k); if (v == null || v.length > 80000) continue
        entries[k] = v; keys.push(k)
      }
    } catch (e) { }
    return { schema: PAYLOAD_SCHEMA, app: 'Lucifer AstraX', createdAt: Date.now(), entries: entries, keyCount: keys.length, keys: keys }
  }
  function deriveKey(pass, salt, iter) {
    var st = subtle(); if (!st) return Promise.reject(new Error('WebCrypto unavailable'))
    return st.importKey('raw', utf8(String(pass)), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return st.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iter || ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    })
  }
  function encryptEnvelope(payload, pass) {
    pass = String(pass || ''); if (pass.length < 4) return Promise.reject(new Error('Passphrase kam se kam 4 characters ka ho'))
    var st = subtle(); if (!st) return Promise.reject(new Error('WebCrypto unavailable'))
    var salt = window.crypto.getRandomValues(new Uint8Array(16)), iv = window.crypto.getRandomValues(new Uint8Array(12))
    var json = JSON.stringify(payload)
    return deriveKey(pass, salt, ITER).then(function (key) {
      return st.encrypt({ name: 'AES-GCM', iv: iv }, key, utf8(json))
    }).then(function (ct) {
      var env = { schema: SCHEMA, alg: 'AES-GCM-256', kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)), createdAt: Date.now(), keyCount: payload && payload.keyCount || 0 }
      return JSON.stringify(env)
    })
  }
  function decryptEnvelope(envelope, pass) {
    var env
    try { env = typeof envelope === 'string' ? JSON.parse(envelope) : envelope } catch (e) { return Promise.reject(new Error('Backup file valid JSON nahi hai')) }
    if (!env || env.schema !== SCHEMA) return Promise.reject(new Error('Unsupported backup schema'))
    var st = subtle(); if (!st) return Promise.reject(new Error('WebCrypto unavailable'))
    return deriveKey(String(pass || ''), unb64(env.salt), Number(env.iter) || ITER).then(function (key) {
      return st.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.data))
    }).then(function (plain) {
      var payload = JSON.parse(fromUtf8(new Uint8Array(plain)))
      if (!payload || payload.schema !== PAYLOAD_SCHEMA) throw new Error('Backup payload schema mismatch')
      return payload
    }).catch(function (e) { throw new Error(e && /schema|Backup file|WebCrypto/.test(e.message || '') ? e.message : 'Galat passphrase ya corrupt backup') })
  }
  function exportEncrypted(pass) {
    return encryptEnvelope(collectData(), pass).then(function (env) {
      lastEnvelope = env; lastExportAt = Date.now(); lastPassHint = ''; stats.exports++; stats.encryptedBytes = env.length; save()
      return env
    })
  }
  function importEncrypted(envelope, pass, opts) {
    opts = opts || {}
    return decryptEnvelope(envelope, pass).then(function (payload) {
      var entries = payload.entries || {}, applied = 0, keys = Object.keys(entries)
      if (opts.mode === 'replace') { try { for (var r = 0; r < keys.length; r++) localStorage.removeItem(keys[r]) } catch (e) { } }
      for (var i = 0; i < keys.length; i++) { try { localStorage.setItem(keys[i], String(entries[keys[i]])); applied++ } catch (e) { } }
      stats.imports++; stats.appliedKeys += applied; lastPreviewKeys = keys.slice(0, 12); save()
      return { ok: true, applied: applied, keys: keys.length, sample: keys.slice(0, 8), createdAt: payload.createdAt || 0 }
    }).catch(function (e) { stats.rejected++; return { ok: false, error: e && e.message || String(e) } })
  }
  function downloadText(name, text) {
    try { var blob = new Blob([text], { type: 'application/json' }); var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove() } catch (e) { } }, 800); return true } catch (e) { return false }
  }
  function copyText(text) { try { if (window.luciferDesktop && typeof window.luciferDesktop.copyText === 'function') { window.luciferDesktop.copyText(text); return true } } catch (e) { } try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); return true } } catch (e) { } return false }
  function syncCode() { try { return window.__luciferRemote && window.__luciferRemote._test && window.__luciferRemote._test.backupCode ? window.__luciferRemote._test.backupCode() : '' } catch (e) { return '' } }
  function syncQr(px) { var code = syncCode(); if (!code) return ''; try { return window.__luciferRemote._test.qrSvg(code, px || 190) } catch (e) { return '' } }
  function importSync(input) { try { return window.__luciferRemote && typeof window.__luciferRemote.importSync === 'function' ? window.__luciferRemote.importSync(input) : { ok: false, error: 'sync_unavailable' } } catch (e) { return { ok: false, error: String(e && e.message || e) } } }
  function decodeSyncCode(str) { str = String(str || '').trim(); if (str.indexOf('ASTRAX-BACKUP1:') !== 0) return ''; try { var b = str.slice('ASTRAX-BACKUP1:'.length).replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; return decodeURIComponent(escape(atob(b))) } catch (e) { return '' } }

  /* ---------------- Panel ---------------- */
  var uiPass = ''
  NG.definePanel('backup2', {
    kicker: 'LUCIFER ASTRAX · BACKUP & SYNC 2.0', width: '1000px', title: 'Backup & Sync 2.0',
    lead: 'AES-GCM 256 encrypted backup (passphrase se) + QR sync code se phone ↔ TV settings/sources/favourites transfer.',
    tabs: function () { return [['export', '🔐 Export'], ['import', '📥 Import'], ['qr', '📱 QR Sync (Phone ↔ TV)']] },
    body: function (host) {
      var act = document.querySelector('#vsNgBg [data-ng-tab].on'); var tab = act ? act.getAttribute('data-ng-tab') : 'export'
      if (tab === 'import') renderImport(host); else if (tab === 'qr') renderQr(host); else renderExport(host)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  function passInput(id, ph) { var inp = NG.el('input', 'vs-ng-input'); inp.id = id; inp.type = 'password'; inp.placeholder = ph || 'Passphrase (min 4 chars)'; inp.value = uiPass; inp.addEventListener('input', function () { uiPass = inp.value }); return inp }
  function renderExport(host) {
    var data = collectData()
    host.appendChild(NG.statGrid([['Keys in backup', String(data.keyCount)], ['Last export', lastExportAt ? new Date(lastExportAt).toLocaleTimeString() : '—'], ['Exports', String(stats.exports)], ['Cipher', 'AES-GCM 256']]))
    host.appendChild(NG.el('div', 'vs-ng-note', 'Backup me settings, appearance, playback prefs, sources, favourites, profiles, parental config aur Next-Gen prefs — sab encrypted envelope me. Passphrase bhool gaye to backup decrypt nahi hoga.'))
    var p = passInput('ngBackupPass', 'Passphrase (min 4 chars)'); host.appendChild(p)
    var status = NG.el('div', 'vs-ng-note', 'Ready · ' + data.keyCount + ' keys collect hue.'); host.appendChild(status)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Create encrypted backup', 'pri', function () {
      status.textContent = 'Encrypting (PBKDF2 120k iterations)…'
      exportEncrypted(p.value).then(function (env) {
        status.textContent = 'Encrypted: ' + env.length + ' chars · ' + new Date(lastExportAt).toLocaleTimeString()
        NG.toast('Encrypted backup ready (' + env.length + ' chars)'); NG.refreshPanel()
      }).catch(function (e) { status.textContent = 'Error: ' + (e.message || e); NG.toast('Encryption failed: ' + (e.message || e)) })
    }))
    if (lastEnvelope) {
      bar.appendChild(NG.button('Download .json', '', function () { downloadText('lucifer-astraX-backup-' + new Date().toISOString().slice(0, 10) + '.json', lastEnvelope); NG.toast('Encrypted backup downloaded') }))
      bar.appendChild(NG.button('Copy envelope', '', function () { NG.toast(copyText(lastEnvelope) ? 'Encrypted backup copied' : 'Copy failed') }))
    }
    host.appendChild(bar)
    if (lastEnvelope) { var pre = NG.el('div', 'vs-ng-pre', lastEnvelope.slice(0, 420) + (lastEnvelope.length > 420 ? '…' : '')); host.appendChild(pre) }
    host.appendChild(NG.el('div', 'vs-ng-note', 'Tip: same passphrase se Import tab me decrypt karke dusre device par restore karein.'))
  }
  function renderImport(host) {
    host.appendChild(NG.el('div', 'vs-ng-note', 'Encrypted backup ka JSON yahan paste karein + passphrase daalein. Import overwrite mode me matching keys replace karta hai; reload ke baad sab screens par pura asar dikhta hai.'))
    var ta = NG.el('textarea', 'vs-ng-input'); ta.id = 'ngBackupImportText'; ta.rows = 5; ta.placeholder = '{"schema":"lucifer.backup.enc.v2",...}'; ta.style.fontFamily = 'Consolas, monospace'; ta.style.fontSize = '11px'; host.appendChild(ta)
    var p = passInput('ngBackupImportPass', 'Passphrase to decrypt'); host.appendChild(p)
    var status = NG.el('div', 'vs-ng-note', ''); host.appendChild(status)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Decrypt & Import', 'pri', function () {
      status.textContent = 'Decrypting…'
      importEncrypted(ta.value.trim(), p.value).then(function (r) {
        if (!r.ok) { status.textContent = 'Import failed: ' + r.error; NG.toast('Import failed: ' + r.error); return }
        status.textContent = 'Imported ' + r.applied + ' keys (total ' + r.keys + '): ' + (r.sample || []).join(', ')
        NG.toast('Backup imported: ' + r.applied + ' keys'); NG.refreshPanel()
      })
    }))
    bar.appendChild(NG.button('Import Sync Code', '', function () { var txt = ta.value.trim(); var json = decodeSyncCode(txt) || txt; if (json.indexOf('ASTRAX-BACKUP1:') === 0) json = decodeSyncCode(json); var r = importSync(json); status.textContent = r && r.ok ? 'Sync code imported' : 'Sync import: ' + ((r && r.error) || 'failed'); NG.toast(status.textContent) }))
    host.appendChild(bar)
    host.appendChild(NG.el('div', 'vs-ng-note', 'Wrong passphrase ya corrupt file par import reject hota hai aur existing data safe rehta hai.'))
  }
  function renderQr(host) {
    var code = syncCode(), qr = syncQr(200)
    host.appendChild(NG.el('div', 'vs-ng-note', 'Phone ↔ TV sync: QR code phone app ke “Pair / Sync” se scan karein ya code copy karke phone me paste karein. Ye code sources, favourites, appearance aur settings carry karta hai.'))
    var split = NG.el('div', 'vs-ng-split')
    var left = NG.el('div', 'grow')
    left.appendChild(NG.row({ title: 'Sync code', desc: 'Phone Remote → Sync backup', right: code ? (code.length + ' chars') : 'Unavailable' }))
    var pre = NG.el('div', 'vs-ng-pre', code ? (code.slice(0, 160) + '…') : 'Sync code unavailable'); left.appendChild(pre)
    var bar = NG.el('div', 'vs-ng-chiprow')
    bar.appendChild(NG.button('Copy sync code', 'pri', function () { stats.qrCopies++; save(); NG.toast(copyText(code) ? 'Sync code copied' : 'Copy failed') }))
    bar.appendChild(NG.button('Open Phone Remote / QR', '', function () { NG.closePanel(); try { window.__luciferRemote.open() } catch (e) { } }))
    left.appendChild(bar)
    left.appendChild(NG.el('div', 'vs-ng-note', 'Encrypted full backup QR me nahi aata (size limit) — wo Export/Import tabs se file transfer karein.'))
    split.appendChild(left)
    if (qr) { var w = NG.el('div', ''); var qb = NG.el('div', 'vs-ng-qr'); qb.innerHTML = qr; w.appendChild(qb); w.appendChild(NG.el('div', 'vs-ng-note', 'Scan with phone')); split.appendChild(w) }
    host.appendChild(split)
  }

  NG.addSettingsRow({ id: 'backup2', label: 'Backup & Sync 2.0', desc: 'Encrypted backup export/import (AES-GCM) + QR sync code phone ↔ TV', value: 'Open', open: function () { NG.openPanel('backup2') } })
  NG.register('backup2', { id: 'backup2', title: 'Backup & Sync 2.0', tag: 'BACKUP', desc: 'AES-GCM 256 encrypted backup export/import with passphrase + QR sync codes for phone ↔ TV.', panel: 'backup2', order: 50 })
  NG.refreshHubRow()
  window.__luciferBackup2 = {
    open: function () { return NG.openPanel('backup2') }, collect: collectData, exportEncrypted: exportEncrypted, importEncrypted: importEncrypted, encryptEnvelope: encryptEnvelope, decryptEnvelope: decryptEnvelope, syncCode: syncCode, syncQr: function () { return !!syncQr(180) }, importSyncCode: function (str) { var json = decodeSyncCode(str); return json ? importSync(json) : { ok: false, error: 'bad_code' } },
    download: function () { if (!lastEnvelope) return false; return downloadText('lucifer-astraX-backup.json', lastEnvelope) },
    state: function () { return { stats: Object.assign({}, stats), lastExportAt: lastExportAt, lastEnvelopeLen: lastEnvelope.length, keys: collectData().keyCount, syncCodeLen: syncCode().length } },
    _test: { decryptSyncCode: decodeSyncCode, skipKey: skipKey },
  }
})();
