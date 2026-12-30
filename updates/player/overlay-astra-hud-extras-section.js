/* ------------------------------------------------------------------ *
 *  Astra player HUD extras — state styling for the new Back / Download /
 *  Record buttons added to the unified player shell (shared TV/Desktop).
 *  - Recording active: red/pink highlight + Stop recording label
 *  - Download active: mirrors the legacy HUD download state
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferAstraHudExtrasInstalled) return
  window.__luciferAstraHudExtrasInstalled = true
  var STYLE_ID = 'vs-astra-hud-extras-style'
  function css() {
    if (document.getElementById(STYLE_ID)) return
    var st = document.createElement('style'); st.id = STYLE_ID
    st.textContent = [
      '.vs-ap .vs-ap-btn.vs-rec-on{background:#e5326b!important;color:#fff!important;box-shadow:0 0 0 2px rgba(255,255,255,.28),0 0 18px rgba(229,50,107,.55)!important}',
      '.vs-ap .vs-ap-btn.vs-rec-on svg{animation:vsAstraRecPulse 1.1s ease-in-out infinite alternate}',
      '@keyframes vsAstraRecPulse{from{opacity:.72}to{opacity:1}}',
      '.vs-ap .vs-ap-circle[data-ap-key="back"] svg,.vs-ap .vs-ap-btn[data-ap-key="download"] svg,.vs-ap .vs-ap-btn[data-ap-key="record"] svg{display:block}',
    ].join('\n')
    document.head.appendChild(st)
  }
  function setLabel(el, text) {
    if (!el) return
    if (el.getAttribute('aria-label') !== text) el.setAttribute('aria-label', text)
    if (el.getAttribute('title') !== text) el.setAttribute('title', text)
  }
  function tick() {
    css()
    try {
      var rec = document.querySelector('.screen.player .vs-ap [data-ap-key="record"]')
      if (rec) {
        var on = false
        try { var tp = window.__luciferTvPro; on = !!(tp && typeof tp.recording === 'function' && tp.recording().active) } catch (e) { }
        if (rec.classList.contains('vs-rec-on') !== on) rec.classList.toggle('vs-rec-on', on)
        setLabel(rec, on ? 'Stop recording' : 'Record')
      }
      var dl = document.querySelector('.screen.player .vs-ap [data-ap-key="download"]')
      if (dl) {
        var old = document.querySelector('.screen.player [data-tp-hud="download"]')
        var dOn = !!(old && old.classList.contains('vs-rec-on'))
        if (dl.classList.contains('vs-rec-on') !== dOn) dl.classList.toggle('vs-rec-on', dOn)
        setLabel(dl, dOn ? 'Downloading…' : 'Download')
      }
    } catch (e) { /* ignore */ }
  }
  setInterval(tick, 350)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick); else tick()
  window.__luciferAstraHudExtras = {
    tick: tick,
    state: function () {
      var rec = document.querySelector('.screen.player .vs-ap [data-ap-key="record"]')
      var dl = document.querySelector('.screen.player .vs-ap [data-ap-key="download"]')
      var back = document.querySelector('.screen.player .vs-ap [data-ap-key="back"]')
      return {
        back: !!back, download: !!dl, record: !!rec,
        recordActive: !!(rec && rec.classList.contains('vs-rec-on')),
        downloadActive: !!(dl && dl.classList.contains('vs-rec-on')),
      }
    },
  }
})();
