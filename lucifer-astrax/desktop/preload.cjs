'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('vistaarDesktop', {
  isDesktop: true,
  platform: 'windows',
  proxyInfo: () => ipcRenderer.sendSync('vistaar:proxy-info'),
  getSources: (force = false) => ipcRenderer.invoke('vistaar:sources', force === true),
  fetchBytes: (url, headers) => ipcRenderer.invoke('vistaar:fetch-bytes', { url: String(url || ''), headers: headers || {} }),
  proxyFetch: (url, headers) => ipcRenderer.invoke('vistaar:proxy-fetch', { url: String(url || ''), headers: headers || {} }),
  toggleFullscreen: () => ipcRenderer.invoke('vistaar:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('vistaar:is-fullscreen'),
  paste: () => ipcRenderer.invoke('vistaar:edit-paste'),
  copy: () => ipcRenderer.invoke('vistaar:edit-copy'),
  copyText: (text) => ipcRenderer.invoke('vistaar:copy-text', String(text || '')),
  cut: () => ipcRenderer.invoke('vistaar:edit-cut'),
  selectAll: () => ipcRenderer.invoke('vistaar:edit-select-all'),
  onFullscreenChange: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, value) => callback(value === true)
    ipcRenderer.on('vistaar:fullscreen-changed', handler)
    return () => ipcRenderer.removeListener('vistaar:fullscreen-changed', handler)
  },
  version: () => ipcRenderer.invoke('vistaar:version'),
  checkForUpdates: () => ipcRenderer.invoke('vistaar:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('vistaar:download-update'),
  dismissUpdate: () => ipcRenderer.send('vistaar:update-later'),
  onUpdateAvailable: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, info) => callback(info)
    ipcRenderer.on('vistaar:update-available', handler)
    return () => ipcRenderer.removeListener('vistaar:update-available', handler)
  },
  onUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, progress) => callback(progress)
    ipcRenderer.on('vistaar:update-progress', handler)
    return () => ipcRenderer.removeListener('vistaar:update-progress', handler)
  },
  onUpdateError: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, error) => callback(error)
    ipcRenderer.on('vistaar:update-error', handler)
    return () => ipcRenderer.removeListener('vistaar:update-error', handler)
  },
  // Phone Remote & Sync (LAN HTTP server in the main process).
  remoteStart: () => ipcRenderer.invoke('lucifer:remote-start'),
  remoteStop: () => ipcRenderer.invoke('lucifer:remote-stop'),
  remoteInfo: () => ipcRenderer.invoke('lucifer:remote-info'),
  remoteForgetAll: () => ipcRenderer.invoke('lucifer:remote-forget-all'),
  remoteSaveFile: (payload) => ipcRenderer.invoke('lucifer:remote-save-file', payload || {}),
  remoteOpenFile: () => ipcRenderer.invoke('lucifer:remote-open-file'),
  // Unified media player quick actions.
  openExternalPlayer: (payload) => ipcRenderer.invoke('vistaar:open-external-player', payload || {}),
  partyHost: (req) => ipcRenderer.invoke('vistaar:party-host', req || {}),
  partyHostSync: (payload) => ipcRenderer.invoke('vistaar:party-host-sync', payload || {}),
  partyHostStatus: (room) => ipcRenderer.invoke('vistaar:party-host-status', room || {}),
  partyHostStop: (payload) => ipcRenderer.invoke('vistaar:party-host-stop', payload || {}),
  // Desktop TV-pro features: multi-window, always-on-top mini player, tray recording.
  newWindow: () => ipcRenderer.invoke('vistaar:new-window'),
  miniPlayerEnter: () => ipcRenderer.invoke('vistaar:mini-enter'),
  miniPlayerExit: () => ipcRenderer.invoke('vistaar:mini-exit'),
  miniPlayerState: () => ipcRenderer.invoke('vistaar:mini-state'),
  onMiniPlayerChange: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, value) => callback(value || {})
    ipcRenderer.on('vistaar:mini-player-changed', handler)
    return () => ipcRenderer.removeListener('vistaar:mini-player-changed', handler)
  },
  recordStart: (payload) => ipcRenderer.invoke('vistaar:record-start', payload || {}),
  recordChunk: (bytes) => ipcRenderer.send('vistaar:record-chunk', bytes),
  recordStop: () => ipcRenderer.invoke('vistaar:record-stop'),
  openVideosFolder: () => ipcRenderer.invoke('vistaar:open-videos'),
  onRecordCommand: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, cmd) => callback(String(cmd || ''))
    ipcRenderer.on('vistaar:record-command', handler)
    return () => ipcRenderer.removeListener('vistaar:record-command', handler)
  },
  // Update channel, diagnostics and VOD downloads.
  getUpdateChannel: () => ipcRenderer.invoke('vistaar:update-channel-get'),
  setUpdateChannel: (channel) => ipcRenderer.invoke('vistaar:update-channel-set', String(channel || 'stable')),
  diagnose: (payload) => ipcRenderer.invoke('vistaar:diagnose', payload || {}),
  downloadStart: (payload) => ipcRenderer.invoke('vistaar:download-start', payload || {}),
  downloadCancel: (id) => ipcRenderer.send('vistaar:download-cancel', String(id || '')),
  getDownloads: () => ipcRenderer.invoke('vistaar:download-list'),
  removeDownload: (id) => ipcRenderer.invoke('vistaar:download-remove', String(id || '')),
  clearDownloadHistory: () => ipcRenderer.invoke('vistaar:download-clear-history'),
  openDownloadedFile: (id) => ipcRenderer.invoke('vistaar:download-open', String(id || '')),
  revealDownloadedFile: (id) => ipcRenderer.invoke('vistaar:download-reveal', String(id || '')),
  onDownloadEvent: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const handler = (_event, data) => callback(data || {})
    ipcRenderer.on('vistaar:download-event', handler)
    return () => ipcRenderer.removeListener('vistaar:download-event', handler)
  },
  openDownloadsFolder: () => ipcRenderer.invoke('vistaar:open-downloads'),
  getDownloadFolder: () => ipcRenderer.invoke('vistaar:download-dir-get'),
  chooseDownloadFolder: () => ipcRenderer.invoke('vistaar:download-dir-choose'),
  resetDownloadFolder: () => ipcRenderer.invoke('vistaar:download-dir-reset'),
})
