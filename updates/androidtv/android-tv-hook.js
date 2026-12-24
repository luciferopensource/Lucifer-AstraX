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
              var srcMap = (view && view.__srcMap) || (chosen && chosen.__srcMap) || {};
              var srcIds = (view && view.__srcIds) || (chosen && chosen.__srcIds) || Object.keys(srcMap);
              var curSrc = (view && view.__srcCurrent) || '';
              var srcNames = {};
              try {
                var sl = (window.__vistaarSourceApi && typeof window.__vistaarSourceApi.list === 'function') ? window.__vistaarSourceApi.list() : [];
                for (var si = 0; si < sl.length; si++) srcNames[sl[si].id] = sl[si].name || sl[si].id;
              } catch (sx) {}
              var mirrors = [], seenMirror = {};
              function addMirror(sid, m) {
                if (!m || !m.url || !/^https?:\/\//i.test(String(m.url))) return;
                var key = String(sid || '') + '|' + String(m.url);
                if (seenMirror[key]) return;
                seenMirror[key] = 1;
                mirrors.push({
                  sourceId: String(sid || ''),
                  sourceName: String(srcNames[sid] || sid || 'Source'),
                  url: String(m.url),
                  dash: !!m.dash || /\.mpd(\?|$)/i.test(String(m.url)),
                  headers: m.headers || {},
                  ua: m.ua || '',
                  ref: m.ref || '',
                  clearKeys: m.clearKeys || {},
                  licenseUrl: m.licenseUrl || ''
                });
              }
              if (curSrc && srcMap[curSrc]) addMirror(curSrc, srcMap[curSrc]);
              for (var mi = 0; mi < srcIds.length; mi++) {
                var sid = srcIds[mi];
                if (sid === curSrc) continue;
                if (srcMap[sid]) addMirror(sid, srcMap[sid]);
              }
              for (var sk in srcMap) if (Object.prototype.hasOwnProperty.call(srcMap, sk) && sk !== curSrc) addMirror(sk, srcMap[sk]);
              var primaryUrl = p.url || view.url || '';
              if (primaryUrl && !seenMirror[String(view.__srcCurrent || curSrc || '') + '|' + String(primaryUrl)]) {
                var hasPrimary = false;
                for (var mj = 0; mj < mirrors.length; mj++) if (mirrors[mj].url === String(primaryUrl)) { hasPrimary = true; break; }
                if (!hasPrimary) mirrors.unshift({
                  sourceId: String(view.__srcCurrent || curSrc || ''),
                  sourceName: String(srcNames[view.__srcCurrent || curSrc] || view.__srcCurrent || curSrc || 'Source'),
                  url: String(primaryUrl),
                  dash: !!p.dash || /\.mpd(\?|$)/i.test(String(primaryUrl)),
                  headers: view.headers || {}, ua: view.ua || '', ref: view.ref || '',
                  clearKeys: p.clearKeys || view.clearKeys || {},
                  licenseUrl: p.clearKeyUrl || view.licenseUrl || view.clearKeyUrl || ''
                });
              }
              var playbackExport = null;
              try { if (window.__luciferPlaybackExport) playbackExport = JSON.parse(window.__luciferPlaybackExport()); } catch (pe) {}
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
                licenseUrl: p.clearKeyUrl || view.licenseUrl || view.clearKeyUrl || '',
                sourceId: String(view.__srcCurrent || curSrc || ''),
                sourceName: String(srcNames[view.__srcCurrent || curSrc] || ''),
                mirrors: mirrors,
                playback: playbackExport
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
