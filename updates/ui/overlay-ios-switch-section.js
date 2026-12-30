/* ------------------------------------------------------------------ *
 *  iOS-style slide switches (shared desktop / TV overlay)
 *  - Green #34C759 ON track, gray OFF track, white sliding knob
 *  - Converts boolean Settings rows (On/Off) into real slide switches
 *  - Restyles NextGen, Labs, Family/TVPro, QuickWins and Glass toggles
 *  - Pointer drag on desktop + animated flip on TV row rebuild
 * ------------------------------------------------------------------ */
;(function () {
  'use strict'
  if (window.__luciferIosSwitchInstalled) return
  window.__luciferIosSwitchInstalled = true
  var STYLE_ID = 'vs-ios-switch-style'
  var TRAVEL = 22
  var stateMap = Object.create(null)
  var customState = Object.create(null)
  var seenCustom = typeof WeakSet !== 'undefined' ? new WeakSet() : null
  var ROW_SEL = [
    '[data-luc-row="enabled"]', '[data-luc-row="ambient"]', '[data-luc-row="poster"]',
    '[data-vs-motion-row]', '[data-vs-row="whogate"]', '[data-vs-row="reconnect"]', '[data-vs-row="captions"]'
  ].join(',')
  var CUSTOM_SEL = '.vs-ng-switch,.vs-lab-toggle,.vs-fam-toggle,.vs-switch,#vsQwCard .sw'

  function css() {
    if (document.getElementById(STYLE_ID)) return
    var st = document.createElement('style'); st.id = STYLE_ID
    st.textContent = [
      /* Core iOS switch */
      '.vs-ios-sw{position:relative;display:inline-block;width:54px;height:32px;flex:none;border-radius:999px;background-color:rgba(120,120,128,.34);transition:background-color .26s cubic-bezier(.2,.8,.2,1);cursor:pointer;vertical-align:middle;box-sizing:border-box;touch-action:none;user-select:none;-webkit-user-select:none;padding:0;border:none;outline:none;overflow:visible}',
      '.vs-ios-sw .vs-ios-knob{position:absolute;top:2px;left:2px;width:28px;height:28px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,.25),0 0 0 .5px rgba(0,0,0,.05);transition:transform .26s cubic-bezier(.2,.8,.2,1);will-change:transform;pointer-events:none;box-sizing:border-box}',
      '.vs-ios-sw.on{background-color:#34c759}',
      '.vs-ios-sw.on .vs-ios-knob{transform:translateX(22px)}',
      '.vs-ios-sw.dragging,.vs-ios-sw.dragging .vs-ios-knob{transition:none}',
      '.vs-ios-wrap{display:flex;align-items:center;justify-content:flex-end;min-width:58px;padding:0!important;margin-left:10px;font-size:0!important;line-height:0;color:transparent!important}',
      '.srow.vs-ios-row .chev{display:none!important}',
      'html[data-vs-theme="light"] .vs-ios-sw,html.vs-light .vs-ios-sw,.screen.light .vs-ios-sw,.light .vs-ios-sw{background-color:rgba(120,120,128,.25)}',
      'html[data-vs-theme="light"] .vs-ios-sw.on,html.vs-light .vs-ios-sw.on,.screen.light .vs-ios-sw.on,.light .vs-ios-sw.on{background-color:#34c759}',
      /* NextGen switches (#vsNgCard .vs-ng-switch rules exist: override with !important) */
      '.vs-ng-switch{width:54px!important;height:32px!important;border-radius:999px!important;background:rgba(120,120,128,.34)!important;transition:background-color .26s cubic-bezier(.2,.8,.2,1)!important;position:relative;flex:none;box-sizing:border-box;border:none!important}',
      '.vs-ng-switch:after{content:""!important;position:absolute!important;top:2px!important;left:2px!important;width:28px!important;height:28px!important;border-radius:50%!important;background:#fff!important;box-shadow:0 2px 5px rgba(0,0,0,.25),0 0 0 .5px rgba(0,0,0,.05)!important;transition:transform .26s cubic-bezier(.2,.8,.2,1)!important}',
      '.vs-ng-switch.on{background:#34c759!important}',
      '.vs-ng-switch.on:after{left:2px!important;transform:translateX(22px);background:#fff!important}',
      /* Lucifer Labs / Parental toggles */
      '.vs-lab-toggle{width:54px!important;height:32px!important;border-radius:999px!important;background:rgba(120,120,128,.34)!important;border:none!important;position:relative!important;flex:none;box-sizing:border-box;transition:background-color .26s cubic-bezier(.2,.8,.2,1)!important}',
      '.vs-lab-toggle:after{content:""!important;position:absolute!important;top:2px!important;left:2px!important;width:28px!important;height:28px!important;border-radius:50%!important;background:#fff!important;box-shadow:0 2px 5px rgba(0,0,0,.25),0 0 0 .5px rgba(0,0,0,.05)!important;transition:transform .26s cubic-bezier(.2,.8,.2,1)!important}',
      '.vs-lab-toggle.on{background:#34c759!important;border-color:transparent!important}',
      '.vs-lab-toggle.on:after{left:2px!important;transform:translateX(22px)}',
      /* TV / Desktop controls + Family screen toggles */
      '.vs-fam-toggle{width:54px!important;height:32px!important;border-radius:999px!important;background:rgba(120,120,128,.34)!important;border:none!important;position:relative!important;flex:none;box-sizing:border-box;transition:background-color .26s cubic-bezier(.2,.8,.2,1)!important}',
      '.vs-fam-toggle:after{content:""!important;position:absolute!important;top:2px!important;left:2px!important;width:28px!important;height:28px!important;border-radius:50%!important;background:#fff!important;box-shadow:0 2px 5px rgba(0,0,0,.25),0 0 0 .5px rgba(0,0,0,.05)!important;transition:transform .26s cubic-bezier(.2,.8,.2,1)!important}',
      '.vs-fam-toggle.on{background:#34c759!important}',
      '.vs-fam-toggle.on:after{left:2px!important;transform:translateX(22px)}',
      /* Liquid Glass master switch */
      '.vs-glass-state{display:none!important}',
      '.vs-switch{width:58px!important;height:34px!important;border-radius:999px!important;background:rgba(120,120,128,.34)!important;border:none!important;transition:background-color .26s cubic-bezier(.2,.8,.2,1)!important}',
      '.vs-switch:after{top:2px!important;left:2px!important;width:30px!important;height:30px!important;border-radius:50%!important;background:#fff!important;box-shadow:0 2px 5px rgba(0,0,0,.25),0 0 0 .5px rgba(0,0,0,.05)!important;transition:transform .26s cubic-bezier(.2,.8,.2,1)!important}',
      '.vs-switch.on{background:#34c759!important;border-color:transparent!important}',
      '.vs-switch.on:after{transform:translateX(24px)}',
      /* QuickWins accessibility switches */
      '#vsQwCard .sw{width:54px!important;height:32px!important;border-radius:999px!important;background:rgba(120,120,128,.34)!important;transition:background-color .26s cubic-bezier(.2,.8,.2,1)!important}',
      '#vsQwCard .sw:after{top:2px!important;left:2px!important;width:28px!important;height:28px!important;border-radius:50%!important;background:#fff!important;box-shadow:0 2px 5px rgba(0,0,0,.25),0 0 0 .5px rgba(0,0,0,.05)!important;transition:transform .26s cubic-bezier(.2,.8,.2,1)!important}',
      '#vsQwCard .sw.on{background:#34c759!important}',
      '#vsQwCard .sw.on:after{left:2px!important;transform:translateX(22px);background:#fff!important}',
      /* Drag feedback for custom toggles (mouse / touch / Magic Remote pointer) */
      '.vs-ng-switch,.vs-lab-toggle,.vs-fam-toggle,.vs-switch,#vsQwCard .sw{touch-action:none}',
      '.vs-ng-switch:after,.vs-lab-toggle:after,.vs-fam-toggle:after,#vsQwCard .sw:after{transform:translateX(var(--vs-ios-dx,0px))!important}',
      '.vs-ng-switch.on:after,.vs-lab-toggle.on:after,.vs-fam-toggle.on:after,#vsQwCard .sw.on:after{transform:translateX(calc(22px + var(--vs-ios-dx,0px)))!important}',
      '.vs-switch:after{transform:translateX(var(--vs-ios-dx,0px))!important}',
      '.vs-switch.on:after{transform:translateX(calc(24px + var(--vs-ios-dx,0px)))!important}',
      '.vs-ios-dragging,.vs-ios-dragging:after{transition:none!important}',
      /* Compact switch for dense toolbars */
      '.vs-ios-sw.sm{width:44px;height:26px}',
      '.vs-ios-sw.sm .vs-ios-knob{width:22px;height:22px}',
      '.vs-ios-sw.sm.on .vs-ios-knob{transform:translateX(18px)}',
    ].join('\n')
    document.head.appendChild(st)
  }

  /* ---------------- boolean Settings rows (.srow .v On/Off) ---------------- */
  function parseOn(t) {
    var s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim()
    if (!s) return null
    if (/^on(\b|\s*\()/i.test(s)) return true
    if (/^off(\b|\s*\()/i.test(s)) return false
    return null
  }
  function rowKey(row) {
    var label = ((row.querySelector('.lb') || {}).textContent || '').replace(/\s+/g, ' ').trim()
    return (row.getAttribute('data-luc-row') || row.getAttribute('data-vs-row') || (row.hasAttribute('data-vs-motion-row') ? 'motion' : '') || label)
  }
  function setSw(sw, on) {
    sw.classList.toggle('on', !!on)
    sw.setAttribute('aria-checked', on ? 'true' : 'false')
  }
  function buildSw(on, label) {
    var sw = document.createElement('span'); sw.className = 'vs-ios-sw' + (on ? ' on' : '')
    sw.setAttribute('role', 'switch'); sw.setAttribute('tabindex', '-1'); sw.setAttribute('aria-checked', on ? 'true' : 'false')
    if (label) sw.setAttribute('aria-label', label)
    var k = document.createElement('span'); k.className = 'vs-ios-knob'; sw.appendChild(k)
    attachDrag(sw)
    return sw
  }
  function flipFrom(sw, prevOn, on) {
    sw.classList.toggle('on', !!prevOn); sw.setAttribute('aria-checked', prevOn ? 'true' : 'false')
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { try { setSw(sw, on) } catch (e) { } })
    })
  }
  function defineText(v, sw, row, key) {
    var proto = Node.prototype
    var desc = Object.getOwnPropertyDescriptor(proto, 'textContent')
    if (!desc) return
    try {
      Object.defineProperty(v, 'textContent', {
        configurable: true,
        get: function () { return sw.classList.contains('on') ? 'On' : 'Off' },
        set: function (val) {
          var parsed = parseOn(val)
          if (parsed !== null) { setSw(sw, parsed); stateMap[key] = parsed; return }
          try { delete v.textContent } catch (e) { }
          try { desc.set.call(v, val) } catch (e2) { v.textContent = val }
          v.classList.remove('vs-ios-wrap'); row.classList.remove('vs-ios-row')
          stateMap[key] = undefined
        }
      })
    } catch (e) { /* ignore */ }
  }
  function convertRow(row) {
    if (!row || !row.classList || !row.classList.contains('srow')) return
    var v = row.querySelector('.v'); if (!v) return
    var existing = null
    for (var c = 0; c < v.children.length; c++) if (v.children[c].classList && v.children[c].classList.contains('vs-ios-sw')) existing = v.children[c]
    if (existing) {
      // Keep the switch in sync if the module replaced the text via native setter.
      var txt = ''
      for (var n = 0; n < v.childNodes.length; n++) if (v.childNodes[n].nodeType === 3) txt += v.childNodes[n].nodeValue
      var parsed = parseOn(txt)
      if (parsed !== null) { setSw(existing, parsed); stateMap[rowKey(row)] = parsed }
      return
    }
    var txt2 = ''
    for (var i = 0; i < v.childNodes.length; i++) if (v.childNodes[i].nodeType === 3) txt2 += v.childNodes[i].nodeValue
    if (!txt2.trim()) txt2 = v.textContent || ''
    var on = parseOn(txt2); if (on === null) return
    var key = rowKey(row), prev = stateMap[key]
    var label = ((row.querySelector('.lb') || {}).textContent || '').replace(/\s+/g, ' ').trim()
    var sw = buildSw(on, label)
    while (v.firstChild) v.removeChild(v.firstChild)
    v.appendChild(sw)
    v.classList.add('vs-ios-wrap'); row.classList.add('vs-ios-row')
    row.setAttribute('data-vs-ios-toggle', '1')
    if (prev !== undefined && prev !== on) flipFrom(sw, prev, on)
    stateMap[key] = on
    defineText(v, sw, row, key)
  }
  function travelFor(el) {
    if (!el || !el.classList) return TRAVEL
    if (el.classList.contains('sm')) return 18
    if (el.classList.contains('vs-switch')) return 24
    return TRAVEL
  }
  function attachDrag(sw) {
    if (!window.PointerEvent) return
    var drag = null
    function knob() { return sw.querySelector('.vs-ios-knob') }
    sw.addEventListener('pointerdown', function (ev) {
      if (ev.button != null && ev.button !== 0) return
      drag = { id: ev.pointerId, x: ev.clientX, start: sw.classList.contains('on'), moved: false, travel: travelFor(sw) }
      sw.classList.add('dragging')
      try { sw.setPointerCapture(ev.pointerId) } catch (e) { }
    })
    sw.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return
      var dx = ev.clientX - drag.x
      if (Math.abs(dx) > 3) drag.moved = true
      var base = drag.start ? drag.travel : 0
      var pos = Math.max(0, Math.min(drag.travel, base + dx))
      var k = knob(); if (k) k.style.transform = 'translateX(' + Math.round(pos) + 'px)'
    })
    function end(ev) {
      if (!drag) return
      var d = drag; drag = null
      sw.classList.remove('dragging')
      var k = knob(), pos = d.start ? d.travel : 0
      if (k) {
        var m = /translateX\((-?[\d.]+)px\)/.exec(k.style.transform || '')
        if (m) pos = parseFloat(m[1])
        k.style.transform = ''
      }
      if (!d.moved) return // normal tap: native click bubbles to the row / switch handler
      var target = pos > d.travel / 2
      sw.__vsDragSuppress = true
      setTimeout(function () { sw.__vsDragSuppress = false }, 120)
      if (target !== d.start) {
        setSw(sw, target)
        if (typeof sw.__vsOnChange === 'function') { try { sw.__vsOnChange(target) } catch (e) { } }
        else { var row = sw.closest ? sw.closest('.srow') : null; if (row) { try { row.click() } catch (e) { } } }
      }
    }
    sw.addEventListener('pointerup', end)
    sw.addEventListener('pointercancel', end)
    sw.addEventListener('click', function (ev) {
      if (sw.__vsDragSuppress) { try { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation() } catch (e) { } }
    }, true)
  }
  /* Standalone iOS switch (not tied to a .srow): tap or slide, calls onChange(next). */
  function createSwitch(on, label, onChange, opts) {
    var sw = buildSw(!!on, label)
    if (opts && opts.small) sw.classList.add('sm')
    if (typeof onChange === 'function') sw.__vsOnChange = onChange
    sw.addEventListener('click', function (ev) {
      if (sw.__vsDragSuppress) return
      ev.preventDefault(); ev.stopPropagation()
      var next = !sw.classList.contains('on')
      setSw(sw, next)
      if (typeof sw.__vsOnChange === 'function') { try { sw.__vsOnChange(next) } catch (e) { } }
    })
    return sw
  }
  /* Pointer slide for the restyled custom toggles (NextGen / Labs / TVPro-Family / Glass / QuickWins). */
  function armCustomDrag(el) {
    if (!el || el.__vsIosDragArmed || !window.PointerEvent) return
    el.__vsIosDragArmed = true
    var drag = null
    el.addEventListener('pointerdown', function (ev) {
      if (ev.button != null && ev.button !== 0) return
      drag = { id: ev.pointerId, x: ev.clientX, start: el.classList.contains('on'), moved: false, travel: travelFor(el) }
      try { el.setPointerCapture(ev.pointerId) } catch (e) { }
    })
    el.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return
      var dx = ev.clientX - drag.x
      if (!drag.moved && Math.abs(dx) > 3) { drag.moved = true; el.classList.add('vs-ios-dragging') }
      if (!drag.moved) return
      var base = drag.start ? drag.travel : 0
      var pos = Math.max(0, Math.min(drag.travel, base + dx))
      el.style.setProperty('--vs-ios-dx', Math.round(pos - base) + 'px')
      try { ev.preventDefault() } catch (e) { }
    })
    function end(ev) {
      if (!drag || (ev && ev.pointerId != null && ev.pointerId !== drag.id)) return
      var d = drag; drag = null
      el.classList.remove('vs-ios-dragging')
      var raw = el.style.getPropertyValue('--vs-ios-dx')
      el.style.removeProperty('--vs-ios-dx')
      if (!d.moved) return
      var dx = parseFloat(raw) || 0
      var base = d.start ? d.travel : 0
      var pos = Math.max(0, Math.min(d.travel, base + dx))
      var target = pos > d.travel / 2
      el.__vsDragSuppress = true
      setTimeout(function () { el.__vsDragSuppress = false }, 120)
      if (target !== d.start) {
        el.__vsSynthetic = true
        try { el.click() } catch (e) { }
        el.__vsSynthetic = false
      }
    }
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    el.addEventListener('click', function (ev) {
      if (el.__vsDragSuppress && !el.__vsSynthetic) { try { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation() } catch (e) { } }
    }, true)
  }

  /* ---------------- custom overlay toggles (flip animation) ---------------- */
  function customKey(el) {
    if (el.hasAttribute('data-ng-toggle')) return 'ng:' + el.getAttribute('data-ng-toggle')
    var row = el.closest ? el.closest('.vs-lab-row,.vs-fam-row,.vs-qw-row,.vs-glass-toggle,[data-tpkey]') : null
    if (!row) return ''
    var k = row.getAttribute('data-labs-key') || row.getAttribute('data-parent-key') || row.getAttribute('data-famkey') || row.getAttribute('data-tpkey') || ''
    if (!k) { var lb = row.querySelector('.vs-lab-rowlabel,.vs-fam-rowlabel,.t,.a1'); k = lb ? (lb.textContent || '').replace(/\s+/g, ' ').trim() : '' }
    return 'row:' + k
  }
  function reconcileCustom() {
    var els = document.querySelectorAll(CUSTOM_SEL)
    for (var i = 0; i < els.length; i++) {
      var el = els[i], key = customKey(el)
      armCustomDrag(el)
      if (!key) continue
      var on = el.classList.contains('on'), prev = customState[key]
      if (seenCustom && !seenCustom.has(el)) {
        seenCustom.add(el)
        if (prev !== undefined && prev !== on) {
          el.classList.toggle('on', !!prev)
          el.setAttribute('aria-checked', prev ? 'true' : 'false')
          requestAnimationFrame(function (node, target) { return function () { requestAnimationFrame(function () { try { node.classList.toggle('on', !!target); node.setAttribute('aria-checked', target ? 'true' : 'false') } catch (e) { } }) } }(el, on))
        }
      }
      customState[key] = on
    }
  }

  function reconcile() {
    css()
    try { reconcileCustom() } catch (e) { }
    try { var rows = document.querySelectorAll(ROW_SEL); for (var i = 0; i < rows.length; i++) convertRow(rows[i]) } catch (e) { }
  }

  function boot() {
    css(); reconcile()
    try {
      var mo = new MutationObserver(function () { try { reconcile() } catch (e) { } })
      mo.observe(document.body, { childList: true, subtree: true, characterData: true })
    } catch (e) { }
    setInterval(reconcile, 450)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()

  window.__luciferIosSwitch = {
    reconcile: reconcile,
    create: createSwitch,
    set: setSw,
    state: function () { return { rows: document.querySelectorAll('.vs-ios-sw').length, custom: document.querySelectorAll(CUSTOM_SEL).length } },
    _test: { parseOn: parseOn, convertRow: convertRow, rowKey: rowKey, stateMap: stateMap, travelFor: travelFor }
  }
})();
