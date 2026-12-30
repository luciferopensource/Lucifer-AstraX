'use strict'

const { contextBridge, ipcRenderer } = require('electron')

let SAFE_INFO = { active: false, failures: 0 }
try { SAFE_INFO = ipcRenderer.sendSync('lucifer:safe-mode') || SAFE_INFO } catch { /* defaults */ }

contextBridge.exposeInMainWorld('luciferDesktop', {
  safeMode: () => Object.assign({}, SAFE_INFO),
  reportHealthy: () => ipcRenderer.send('lucifer:safe-healthy'),
  exitSafeMode: () => ipcRenderer.invoke('lucifer:safe-mode-exit'),
  diagnosticsMeta: () => ipcRenderer.invoke('lucifer:diagnostics-meta'),
  isDesktop: true,
  platform: 'windows',
  proxyInfo: () => ipcRenderer.sendSync('lucifer:proxy-info'),
  getSources: (force = false) => ipcRenderer.invoke('lucifer:sources', force === true),
  fetchBytes: (url, headers) => ipcRenderer.invoke('lucifer:fetch-bytes', { url: String(url || ''), headers: headers || {} }),
  proxyFetch: (url, headers) => ipcRenderer.invoke('lucifer:proxy-fetch', { url: String(url || ''), headers: headers || {} }),
  toggleFullscreen: () => ipcRenderer.invoke('lucifer:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('lucifer:is-fullscreen'),
  paste: () => ipcRenderer.invoke('lucifer:edit-paste'),
  copy: () => ipcRenderer.invoke('lucifer:edit-copy'),
  copyText: (text) => ipcRenderer.invoke('lucifer:copy-text', String(text || '')),
  cut: () => ipcRenderer.invoke('lucifer:edit-cut'),
  selectAll: () => ipcRenderer.invoke('lucifer:edit-select-all'),
  onFullscreenChange: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, value) => callback(value === true)
    ipcRenderer.on('lucifer:fullscreen-changed', handler)
    return () => ipcRenderer.removeListener('lucifer:fullscreen-changed', handler)
  },
  version: () => ipcRenderer.invoke('lucifer:version'),
  checkForUpdates: () => ipcRenderer.invoke('lucifer:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('lucifer:download-update'),
  installUpdate: (options) => ipcRenderer.invoke('lucifer:install-update', options || {}),
  getUpdateState: () => ipcRenderer.invoke('lucifer:update-state'),
  setUpdateActivity: (playing) => ipcRenderer.send('lucifer:update-activity', playing === true),
  dismissUpdate: () => ipcRenderer.send('lucifer:update-later'),
  onUpdateReady: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, info) => callback(info)
    ipcRenderer.on('lucifer:update-ready', handler)
    return () => ipcRenderer.removeListener('lucifer:update-ready', handler)
  },
  onUpdateScheduled: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, info) => callback(info)
    ipcRenderer.on('lucifer:update-scheduled', handler)
    return () => ipcRenderer.removeListener('lucifer:update-scheduled', handler)
  },
  onUpdateAvailable: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, info) => callback(info)
    ipcRenderer.on('lucifer:update-available', handler)
    return () => ipcRenderer.removeListener('lucifer:update-available', handler)
  },
  onUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, progress) => callback(progress)
    ipcRenderer.on('lucifer:update-progress', handler)
    return () => ipcRenderer.removeListener('lucifer:update-progress', handler)
  },
  onUpdateError: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, error) => callback(error)
    ipcRenderer.on('lucifer:update-error', handler)
    return () => ipcRenderer.removeListener('lucifer:update-error', handler)
  },
  // Phone Remote & Sync (LAN HTTP server in the main process).
  remoteStart: () => ipcRenderer.invoke('lucifer:remote-start'),
  remoteStop: () => ipcRenderer.invoke('lucifer:remote-stop'),
  remoteInfo: () => ipcRenderer.invoke('lucifer:remote-info'),
  remoteForgetAll: () => ipcRenderer.invoke('lucifer:remote-forget-all'),
  remoteSaveFile: (payload) => ipcRenderer.invoke('lucifer:remote-save-file', payload || {}),
  remoteOpenFile: () => ipcRenderer.invoke('lucifer:remote-open-file'),
  // Unified media player quick actions.
  openExternalPlayer: (payload) => ipcRenderer.invoke('lucifer:open-external-player', payload || {}),
  partyHost: (req) => ipcRenderer.invoke('lucifer:party-host', req || {}),
  partyHostSync: (payload) => ipcRenderer.invoke('lucifer:party-host-sync', payload || {}),
  partyHostStatus: (room) => ipcRenderer.invoke('lucifer:party-host-status', room || {}),
  partyHostStop: (payload) => ipcRenderer.invoke('lucifer:party-host-stop', payload || {}),
  // Desktop TV-pro features: multi-window, always-on-top mini player, tray recording.
  newWindow: () => ipcRenderer.invoke('lucifer:new-window'),
  miniPlayerEnter: () => ipcRenderer.invoke('lucifer:mini-enter'),
  miniPlayerExit: () => ipcRenderer.invoke('lucifer:mini-exit'),
  miniPlayerState: () => ipcRenderer.invoke('lucifer:mini-state'),
  onMiniPlayerChange: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, value) => callback(value || {})
    ipcRenderer.on('lucifer:mini-player-changed', handler)
    return () => ipcRenderer.removeListener('lucifer:mini-player-changed', handler)
  },
  recordStart: (payload) => ipcRenderer.invoke('lucifer:record-start', payload || {}),
  recordChunk: (bytes) => ipcRenderer.send('lucifer:record-chunk', bytes),
  recordStop: () => ipcRenderer.invoke('lucifer:record-stop'),
  openVideosFolder: () => ipcRenderer.invoke('lucifer:open-videos'),
  onRecordCommand: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, cmd) => callback(String(cmd || ''))
    ipcRenderer.on('lucifer:record-command', handler)
    return () => ipcRenderer.removeListener('lucifer:record-command', handler)
  },
  // Update channel, diagnostics and VOD downloads.
  getUpdateChannel: () => ipcRenderer.invoke('lucifer:update-channel-get'),
  setUpdateChannel: (channel) => ipcRenderer.invoke('lucifer:update-channel-set', String(channel || 'stable')),
  diagnose: (payload) => ipcRenderer.invoke('lucifer:diagnose', payload || {}),
  downloadStart: (payload) => ipcRenderer.invoke('lucifer:download-start', payload || {}),
  downloadCancel: (id) => ipcRenderer.send('lucifer:download-cancel', String(id || '')),
  getDownloads: () => ipcRenderer.invoke('lucifer:download-list'),
  removeDownload: (id) => ipcRenderer.invoke('lucifer:download-remove', String(id || '')),
  clearDownloadHistory: () => ipcRenderer.invoke('lucifer:download-clear-history'),
  openDownloadedFile: (id) => ipcRenderer.invoke('lucifer:download-open', String(id || '')),
  revealDownloadedFile: (id) => ipcRenderer.invoke('lucifer:download-reveal', String(id || '')),
  onDownloadEvent: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, data) => callback(data || {})
    ipcRenderer.on('lucifer:download-event', handler)
    return () => ipcRenderer.removeListener('lucifer:download-event', handler)
  },
  openDownloadsFolder: () => ipcRenderer.invoke('lucifer:open-downloads'),
  getDownloadFolder: () => ipcRenderer.invoke('lucifer:download-dir-get'),
  chooseDownloadFolder: () => ipcRenderer.invoke('lucifer:download-dir-choose'),
  resetDownloadFolder: () => ipcRenderer.invoke('lucifer:download-dir-reset'),
})
