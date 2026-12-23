/* Android TV playback hook: intercepts navigation to the web player and hands
 * the resolved stream reference to native Media3 ExoPlayer (ClearKey DASH /
 * HLS) with headers from the feed. Loaded after app.js. */
(function () {
  'use strict';
  var tries = 0;
  function install() {
    var v = window.__v;
    if (!v || !v.App || typeof v.App.go !== 'function') {
      if (++tries < 400) setTimeout(install, 100);
      return;
    }
    if (v.App.__luciferNativePlayer) return;
    v.App.__luciferNativePlayer = true;
    var originalGo = v.App.go.bind(v.App);
    v.App.go = function (name, params) {
      if (name === 'player' && params && window.AndroidTV && typeof window.AndroidTV.playStream === 'function') {
        try {
          var list = params.chs || (v.Free && v.Free.shown) || [];
          var chosen = null;
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === params.id) { chosen = list[i]; break; }
          }
          var view = null;
          try {
            if (v.Free && typeof v.Free.channelView === 'function') view = v.Free.channelView(params.id);
          } catch (e) {}
          if (!view) view = chosen;
          if (!view && v.Catalog && typeof v.Catalog.find === 'function') view = v.Catalog.find(params.id);
          if (!view) { originalGo(name, params); return; }
          var send = function (play) {
            try {
              var p = play || {};
              var payload = {
                name: view.name || chosen && chosen.name || '',
                id: view.id || chosen && chosen.id || '',
                tvgId: view.tvgId || chosen && chosen.tvgId || '',
                url: p.url || view.url || '',
                dash: !!p.dash || /\.mpd(\?|$)/i.test(String(p.url || view.url || '')),
                headers: view.headers || {},
                ua: view.ua || '',
                ref: view.ref || '',
                clearKeys: p.clearKeys || view.clearKeys || {},
                licenseUrl: p.clearKeyUrl || view.licenseUrl || view.clearKeyUrl || ''
              };
              window.AndroidTV.playStream(JSON.stringify(payload));
            } catch (e) {
              try { window.AndroidTV.log('playStream error ' + (e && e.message || e)); } catch (x) {}
              originalGo(name, params);
            }
          };
          if (typeof v.resolve === 'function') {
            Promise.resolve(v.resolve(view)).then(function (res) { send(res && res.play ? res.play : null); })
              .catch(function () { send(null); });
          } else {
            send(null);
          }
          return;
        } catch (e) {
          try { window.AndroidTV.log('player hook failed ' + (e && e.message || e)); } catch (x) {}
        }
      }
      return originalGo(name, params);
    };
    window.__luciferNativePlayerReady = true;
  }
  install();
})();
