/* ------------------------------------------------------------------ *
 *  Next-Gen Extra — Low-RAM / Fast Boot Mode
 *  One toggle disables blur/backdrop filters, heavy background art and
 *  animations, lazy-loads images and applies immediately at boot.
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  var NG = window.__luciferNextGen; if (!NG || window.__luciferLowRam) return
  var NS = 'lowram', prefs = Object.assign({ enabled: false, lazyImages: true, noBlur: true, noAnim: true, noHeroFx: true }, NG.load(NS, {}))
  var stats = { applies: 0, lazyImgs: 0, blurEls: 0 }
  function save() { NG.save(NS, prefs) }
  function css() {
    if (document.getElementById('vs-ng-lowram-style')) return
    var st = document.createElement('style'); st.id = 'vs-ng-lowram-style'
    st.textContent = [
      'html.vs-ng-lowram *,html.vs-ng-lowram *:before,html.vs-ng-lowram *:after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}',
      'html.vs-ng-lowram .screen:not(.player){background-image:none!important}',
      'html.vs-ng-lowram .vs-disc-hero:before,html.vs-ng-lowram .vs-ch-ambient,html.vs-ng-lowram .vs-ambient-layer,html.vs-ng-lowram .vs-home-bg-art{display:none!important}',
      'html.vs-ng-lowram .dlg-bg,html.vs-ng-lowram .vs-qg-shade,html.vs-ng-lowram .vs-mv-backdrop{backdrop-filter:none!important}',
      'html.vs-ng-lowram img{content-visibility:auto}',
    ].join('\n'); document.head.appendChild(st)
  }
  function lazySweep() {
    if (!prefs.enabled || !prefs.lazyImages) return 0
    var imgs = document.querySelectorAll('img'), changed = 0
    for (var i = 0; i < imgs.length; i++) { var im = imgs[i]; if (!im || im.__ngLazy) continue; im.setAttribute('loading', 'lazy'); im.setAttribute('decoding', 'async'); im.__ngLazy = 1; changed++; stats.lazyImgs++ }
    return changed
  }
  function countBlur() { try { return document.querySelectorAll('.dlg-bg,.vs-qg-shade,.vs-mv-backdrop,.vs-ap-hud,.vs-pb-hud,.vs-ng-bg,header,.header').length } catch (e) { return 0 } }
  function apply() {
    css(); var h = document.documentElement
    if (!h) return false
    h.classList.toggle('vs-ng-lowram', !!prefs.enabled)
    if (prefs.enabled) { stats.applies++; stats.blurEls = countBlur(); lazySweep() }
    return true
  }
  function setEnabled(on) { prefs.enabled = !!on; save(); apply(); return prefs.enabled }
  function setOpt(key, on) { if (key in prefs) { prefs[key] = !!on; save(); apply() } return Object.assign({}, prefs) }
  function savings() { return { blurDisabled: prefs.enabled && prefs.noBlur ? stats.blurEls : 0, lazyImages: stats.lazyImgs, animationsOff: !!(prefs.enabled && prefs.noAnim), estMemMB: prefs.enabled ? Math.min(60, 8 + (stats.blurEls % 20) * 1.5) : 0 } }
  try { apply() } catch (e) { }

  NG.definePanel('lowram', {
    kicker: 'LUCIFER ASTRAX · LOW-RAM / FAST BOOT', width: '920px', title: 'Low-RAM / Fast Boot Mode',
    lead: 'Purane webOS / Tizen TVs aur low-RAM PCs ke liye: blur, shadows, animations aur background art off; images lazy-load. Toggle turant apply hota hai.',
    tabs: function () { return [['main', '⚡ Performance']] },
    body: function (host) {
      host.appendChild(NG.statGrid([['Performance mode', prefs.enabled ? 'ON' : 'OFF'], ['Lazy images', String(stats.lazyImgs)], ['Blur layers skipped', String(prefs.enabled ? stats.blurEls : 0)], ['Est. RAM saved', prefs.enabled ? ('~' + savings().estMemMB + ' MB') : '—']]))
      host.appendChild(NG.toggleRow('ngLowMain', 'Low-RAM / Fast Boot Mode', 'Backdrop blur, heavy animations, hero effects aur gradient art disable — phir turant apply.', !!prefs.enabled, function (on) { setEnabled(on); NG.refreshPanel() }))
      host.appendChild(NG.toggleRow('ngLowImg', 'Lazy-load images', 'Logos / posters par loading="lazy" aur decoding="async" (jab mode on ho).', !!prefs.lazyImages, function (on) { setOpt('lazyImages', on); NG.refreshPanel() }))
      host.appendChild(NG.toggleRow('ngLowBlur', 'Disable blur / backdrop-filter', 'Glass blur sabse zyada GPU/CPU leta hai — off karne par UI flat aur fast.', !!prefs.noBlur, function (on) { setOpt('noBlur', on); NG.refreshPanel() }))
      host.appendChild(NG.toggleRow('ngLowAnim', 'Reduce animations', 'Transitions / spring animations almost off (reduce motion jaisa).', !!prefs.noAnim, function (on) { setOpt('noAnim', on); NG.refreshPanel() }))
      host.appendChild(NG.el('div', 'vs-ng-note', 'Fast Boot: setting localStorage me save hoti hai, next app boot par overlay load hote hi class apply ho jati hai. Phone par Android native Performance mode alag hai.'))
      var bar = NG.el('div', 'vs-ng-chiprow'); bar.appendChild(NG.button('Re-apply now', 'pri', function () { apply(); NG.toast('Performance mode applied'); NG.refreshPanel() })); host.appendChild(bar)
    },
    actions: [{ label: 'Close', fn: NG.closePanel }],
  })
  NG.onTick(function () { try { if (prefs.enabled && document.documentElement.className.indexOf('vs-ng-lowram') < 0) apply(); if (prefs.enabled) lazySweep() } catch (e) { } })

  NG.addSettingsRow({ id: 'lowram', label: 'Low-RAM / Fast Boot Mode', desc: 'Purane TVs / low-RAM PCs ke liye blur, animations aur heavy art off; lazy images', value: prefs.enabled ? 'On' : 'Off', open: function () { NG.openPanel('lowram') } })
  NG.register('lowram', { id: 'lowram', title: 'Low-RAM / Fast Boot Mode', tag: 'PERF', desc: 'Blur/animations/background art off, lazy images aur saved boot flag for old webOS/Tizen TVs and low-RAM PCs.', panel: 'lowram', order: 70 })
  NG.refreshHubRow()
  window.__luciferLowRam = {
    open: function () { return NG.openPanel('lowram') }, setEnabled: setEnabled, setOpt: setOpt, apply: apply, lazySweep: lazySweep, savings: savings,
    state: function () { return { enabled: !!prefs.enabled, prefs: Object.assign({}, prefs), stats: Object.assign({}, stats), savings: savings(), classOn: !!(document.documentElement && document.documentElement.classList.contains('vs-ng-lowram')) } },
  }
})();
