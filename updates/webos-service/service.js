// Lucifer AstraX helper service.
// 1) fetchBytes: fetch a Jio stream key without a browser Origin header.
// 2) A localhost-only HTTP proxy for StreamBox media, so every manifest and segment request can
//    carry the feed's signed Cookie/Referer/User-Agent headers that a browser refuses to set.
var Service = require('webos-service');
var http = require('http');
var https = require('https');
var crypto = require('crypto');
var dns = require('dns');
var net = require('net');
var url = require('url');

// Some CDN hostnames (for example jiotvbpkmob.cdn.jio.com) return many A
// records that glibc getaddrinfo on webOS TV intermittently reports as
// ENOTFOUND, while c-ares (dns.resolve4) resolves them reliably. Resolve
// through c-ares first and fall back to the system lookup.
function smartLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  if (typeof options === 'number') options = { family: options };
  options = options || {};
  var literal = typeof net.isIP === 'function' ? net.isIP(hostname) : 0;
  if (literal) return callback(null, hostname, literal);
  function deliver(addrs, family) {
    if (options.all) return callback(null, addrs.map(function (a) { return { address: a, family: family }; }));
    var idx = Math.floor(Math.random() * addrs.length);
    callback(null, addrs[idx], family);
  }
  function fallback() { dns.lookup(hostname, options, callback); }
  function try6() {
    dns.resolve6(hostname, function (err6, addrs6) {
      if (!err6 && addrs6 && addrs6.length) return deliver(addrs6, 6);
      fallback();
    });
  }
  if (options.family === 6) return try6();
  dns.resolve4(hostname, function (err4, addrs4) {
    if (!err4 && addrs4 && addrs4.length) return deliver(addrs4, 4);
    if (options.family === 4) return fallback();
    try6();
  });
}

// Reuse TLS connections for live manifests and segments; a fresh handshake every
// couple of seconds is slow and is a common source of transient HTTP failures.
var httpAgent = new http.Agent({ keepAlive: true, maxSockets: 12 });
var httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 12 });

var service = new Service('com.luciferopensource.iptv.webos.service');

// webOS can unload a Node service as soon as its Luna call finishes unless a
// service activity is held open. Without this the LAN remote/party server (and
// any queued phone commands) disappeared seconds after pairing and the next
// call booted a fresh service with a new code and no tokens. Keep one helper
// activity alive for the lifetime of the service.
var keepAliveActivity = null;
function ensureHelperActivity() {
  if (keepAliveActivity) return keepAliveActivity;
  try {
    var am = service && service.activityManager;
    if (am && typeof am.create === 'function') {
      keepAliveActivity = am.create('luciferHelper');
      if (keepAliveActivity && typeof keepAliveActivity.on === 'function') {
        keepAliveActivity.on('cancel', function () { keepAliveActivity = null; });
      }
    }
  } catch (e) { keepAliveActivity = null; }
  return keepAliveActivity;
}
try { ensureHelperActivity(); } catch (e) { /* service may not expose activityManager in mocks */ }

function allowed(host) { return /(^|\.)jio\.com$/i.test(host || ''); } // not an open proxy: Jio hosts only

service.register('ping', function (message) {
  message.respond({ returnValue: true, node: process.version, platform: process.platform, version: HELPER_APP_VERSION });
});

service.register('fetchBytes', function (message) {
  var a = message.payload || {};
  var done = false;
  function reply(o) { if (!done) { done = true; message.respond(o); } }
  try {
    var u = url.parse(String(a.url || ''));
    if (u.protocol !== 'https:' || !allowed(u.hostname)) { return reply({ returnValue: false, errorText: 'host not allowed' }); }
    var headers = {};
    var src = a.headers || {};
    Object.keys(src).forEach(function (k) { if (k.toLowerCase() !== 'origin' && k.toLowerCase() !== 'host') { headers[k] = String(src[k]); } });
    headers['User-Agent'] = 'plaYtv/7.1.8 (Linux;Android 11) ExoPlayerLib/1.3.1';
    var req = https.request({ hostname: u.hostname, port: u.port || 443, path: u.path, method: 'GET', headers: headers, agent: httpsAgent, lookup: smartLookup }, function (res) {
      var chunks = []; var size = 0;
      res.on('data', function (c) { size += c.length; if (size <= 65536) { chunks.push(c); } });
      res.on('end', function () {
        var body = Buffer.concat(chunks);
        reply({ returnValue: true, status: res.statusCode, length: size, base64: size <= 65536 ? body.toString('base64') : '' });
      });
    });
    req.on('error', function (e) { reply({ returnValue: false, errorText: String(e && e.message) }); });
    req.setTimeout(10000, function () { req.abort(); reply({ returnValue: false, errorText: 'timeout' }); });
    req.end();
  } catch (e) {
    reply({ returnValue: false, errorText: String(e && e.message) });
  }
});

// ------------------------------------------------------------------ localhost media proxy
var PROXY_TOKEN = crypto.randomBytes(16).toString('hex');
var proxyPort = 0;
var waiting = [];
var hdneaTokens = Object.create(null);

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Lucifer-Final-Url');
}

function decodeHeaders(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  try { return JSON.parse(Buffer.from(s, 'base64').toString('utf8')) || {}; } catch (e) { return {}; }
}

function upstreamHeaders(src) {
  var out = {};
  Object.keys(src || {}).forEach(function (k) {
    var low = k.toLowerCase();
    if (low === 'host' || low === 'origin' || low === 'connection' || low === 'content-length' || low === 'accept-encoding') return;
    out[k] = String(src[k]);
  });
  if (!Object.keys(out).some(function (k) { return k.toLowerCase() === 'user-agent'; })) {
    out['User-Agent'] = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  }
  out['Accept-Encoding'] = 'identity';
  return out;
}

function copyHeader(res, from, name) {
  var v = from.headers[name];
  if (v !== undefined) res.setHeader(name, v);
}

function fail(res, code, text) {
  if (res.headersSent) { try { res.end(); } catch (e) {} return; }
  res.statusCode = code;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(text || '');
}

function fetchUpstream(target, headers, method, depth, res) {
  var u;
  try { u = url.parse(target); } catch (e) { return fail(res, 400, 'bad url'); }
  if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) return fail(res, 400, 'bad protocol');
  var hostKey = String(u.hostname || '').toLowerCase();
  var tm = /(?:^|&)__hdnea__=([^&#]+)/.exec(String(u.query || ''));
  if (tm) hdneaTokens[hostKey] = tm[1];
  else if (hdneaTokens[hostKey]) {
    var tok = hdneaTokens[hostKey];
    target += (u.search ? '&' : '?') + '__hdnea__=' + tok;
    u = url.parse(target);
    headers = Object.assign({}, headers || {});
    var ck = '';
    Object.keys(headers).forEach(function (k) { if (k.toLowerCase() === 'cookie') ck = String(headers[k] || ''); });
    if (!/__hdnea__=/.test(ck)) {
      headers.Cookie = ck ? ck.replace(/;\s*$/, '') + '; __hdnea__=' + tok : '__hdnea__=' + tok;
    }
  }
  var transport = u.protocol === 'https:' ? https : http;
  var opts = {
    protocol: u.protocol,
    hostname: u.hostname,
    port: u.port || (u.protocol === 'https:' ? 443 : 80),
    path: u.path,
    method: method,
    headers: headers,
    agent: u.protocol === 'https:' ? httpsAgent : httpAgent,
    lookup: smartLookup,
  };
  var req = transport.request(opts, function (up) {
    if (up.statusCode >= 300 && up.statusCode < 400 && up.headers.location && depth < 5) {
      up.resume();
      var next = url.resolve(target, up.headers.location);
      return fetchUpstream(next, headers, method, depth + 1, res);
    }
    res.statusCode = up.statusCode || 502;
    res.setHeader('X-Lucifer-Final-Url', target);
    ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'expires', 'last-modified', 'etag', 'content-encoding'].forEach(function (h) { copyHeader(res, up, h); });
    if (method === 'HEAD') { up.resume(); res.end(); return; }
    up.pipe(res);
    up.on('error', function () { try { res.end(); } catch (e) {} });
  });
  req.on('error', function () { fail(res, 502, 'upstream error'); });
  // If the player cancels a prefetch, stop pulling the segment from upstream.
  var finished = false; res.on('finish', function () { finished = true; }); res.on('close', function () { if (!finished) { try { req.destroy(); } catch (e) {} } });
  req.setTimeout(45000, function () { req.abort(); fail(res, 504, 'upstream timeout'); });
  req.end();
}

var server = http.createServer(function (req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'method not allowed');
  var m = /^\/p\/([^/]+)\/([^/]+)\/(.+)$/.exec(req.url || '');
  if (!m) return fail(res, 404, 'not found');
  if (m[1] !== PROXY_TOKEN) return fail(res, 403, 'forbidden');
  var target = m[3];
  if (!/^https?:\/\//i.test(target)) return fail(res, 400, 'bad target');
  var headers = upstreamHeaders(decodeHeaders(m[2]));
  var range = req.headers.range;
  if (range) headers.Range = String(range);
  fetchUpstream(target, headers, req.method, 0, res);
});

server.on('error', function () {
  // If the port cannot be opened, leave proxyInfo unfulfilled rather than crashing the service.
  proxyPort = 0;
});

// Do not let an idle keep-alive connection close at the exact moment the player reuses it.
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.listen(0, '127.0.0.1', function () {
  proxyPort = server.address().port;
  waiting.splice(0).forEach(function (message) { replyInfo(message); });
});

function replyInfo(message) {
  if (!proxyPort) return message.respond({ returnValue: false, errorText: 'proxy is not listening' });
  message.respond({ returnValue: true, port: proxyPort, token: PROXY_TOKEN });
}

service.register('proxyInfo', function (message) {
  if (proxyPort) replyInfo(message); else waiting.push(message);
});

// ------------------------------------------------------------------ phone remote & sync LAN server
// The app owns the QR/UI; this helper hosts the LAN HTTP server reachable by
// the paired phone and queues remote commands for the app to poll/execute.
var HELPER_APP_VERSION = '__LUCIFER_APP_VERSION__';
if (!/^\d+\.\d+\.\d+/.test(HELPER_APP_VERSION)) HELPER_APP_VERSION = '0.18.1';
var remoteLib = require('./remote-server.js');
var remoteSrv = remoteLib.createRemoteServer({
  tvName: 'Lucifer AstraX on LG webOS',
  platform: 'webos',
  version: HELPER_APP_VERSION,
  log: function (s) { try { console.log('[lucifer-remote] ' + s); } catch (e) {} },
});

function respondSafely(message, payload) {
  try { message.respond(payload); } catch (e) { /* caller already gone */ }
}

// Start the LAN helper on demand (e.g. directly opening Watch Party after the
// service was restarted). Keep clients supplied by the app when present.
function ensureRemoteStarted(clients) {
  ensureHelperActivity();
  if (remoteSrv.isRunning()) return Promise.resolve(remoteSrv.info(true));
  return remoteSrv.start({ clients: Array.isArray(clients) ? clients : [] });
}

service.register('remoteStart', function (message) {
  var a = message.payload || {};
  var opts = { clients: Array.isArray(a.clients) ? a.clients : [] };
  if (a.hostAddress) opts.hostAddress = String(a.hostAddress);
  ensureHelperActivity();
  remoteSrv.start(opts).then(function (info) {
    var out = Object.assign({ returnValue: info && info.ok !== false }, info || {});
    message.respond(out);
  }).catch(function (e) {
    message.respond({ returnValue: false, ok: false, error: String(e && e.message || e) });
  });
});

service.register('remoteStop', function (message) {
  try { message.respond(Object.assign({ returnValue: true }, remoteSrv.stop())); }
  catch (e) { message.respond({ returnValue: false, errorText: String(e && e.message || e) }); }
});

service.register('remoteInfo', function (message) {
  try { message.respond(Object.assign({ returnValue: true }, remoteSrv.info(true))); }
  catch (e) { message.respond({ returnValue: false, errorText: String(e && e.message || e) }); }
});

service.register('remoteForgetAll', function (message) {
  try { message.respond(Object.assign({ returnValue: true }, remoteSrv.forgetAll())); }
  catch (e) { message.respond({ returnValue: false, errorText: String(e && e.message || e) }); }
});

service.register('remoteRemoveClient', function (message) {
  try {
    var a = message.payload || {};
    message.respond(Object.assign({ returnValue: true }, remoteSrv.removeClient(a.token || '')));
  } catch (e) { message.respond({ returnValue: false, errorText: String(e && e.message || e) }); }
});

service.register('remoteSync', function (message) {
  try {
    var a = message.payload || {};
    var ok = remoteSrv.setSync(a.json || a.sync || '');
    message.respond({ returnValue: !!ok });
  } catch (e) { message.respond({ returnValue: false, errorText: String(e && e.message || e) }); }
});

service.register('remoteSetState', function (message) {
  try {
    var a = message.payload || {};
    remoteSrv.setState(a.state || a);
    message.respond({ returnValue: true });
  } catch (e) { message.respond({ returnValue: false, errorText: String(e && e.message || e) }); }
});

service.register('remotePoll', function (message) {
  try {
    var a = message.payload || {};
    if (a.state) remoteSrv.setState(a.state);
    var info = remoteSrv.info(true);
    var out = Object.assign({ returnValue: true, ok: true, commands: remoteSrv.takeCommands() }, info);
    message.respond(out);
  } catch (e) {
    message.respond({ returnValue: false, ok: false, commands: [], errorText: String(e && e.message || e) });
  }
});

// ---- Watch Together / Party host relay (LAN-only, reuses the remote helper server) ----
function parsePartyPayload(raw) {
  if (raw && typeof raw === 'object') return raw;
  try { return JSON.parse(String(raw || '{}')) || {}; } catch (e) { return {}; }
}
service.register('partyHostCreate', function (message) {
  try {
    var a = message.payload || {};
    var inner = parsePartyPayload(a.payload);
    var req = (a.req && typeof a.req === 'object') ? a.req : {};
    // The helper can be restarted by webOS between opening Remote and starting
    // Watch Party; bring the LAN server back up instead of failing with
    // party_service_not_running.
    ensureRemoteStarted(Array.isArray(a.clients) ? a.clients : []).then(function (info) {
      try {
        if (!info || !info.running) {
          respondSafely(message, { returnValue: false, ok: false, error: (info && info.error) || 'party_service_not_running' });
          return;
        }
        var res = remoteSrv.partyHostCreate(req);
        var out = Object.assign({ returnValue: res && res.ok !== false }, res || {});
        var init = inner.room || (req && (req.name || req.id) ? req : null);
        if (out.ok && init) {
          var st = { name: String((init.name || req.name || '')), id: String((init.id || req.id || '')), tvgId: String((init.tvgId || req.tvgId || '')),
            live: !!init.live, position: Math.max(0, Number(init.position) || 0), paused: !!init.paused,
            duration: Math.max(0, Number(init.duration) || 0), time: Date.now() };
          remoteSrv.partyHostSync({ room: out.room, code: out.code, state: st });
        }
        respondSafely(message, out);
      } catch (e) {
        respondSafely(message, { returnValue: false, ok: false, error: String(e && e.message || e) });
      }
    }).catch(function (e) {
      respondSafely(message, { returnValue: false, ok: false, error: String(e && e.message || e) });
    });
  } catch (e) { respondSafely(message, { returnValue: false, ok: false, error: String(e && e.message || e) }); }
});
service.register('partyHostSync', function (message) {
  try {
    var a = message.payload || {};
    var p = parsePartyPayload(a.payload !== undefined ? a.payload : a);
    var r = remoteSrv.partyHostSync(p);
    message.respond({ returnValue: !!(r && r.ok), ok: !!(r && r.ok), error: r && r.error || '' });
  } catch (e) { message.respond({ returnValue: false, ok: false, error: String(e && e.message || e) }); }
});
service.register('partyHostStatus', function (message) {
  try {
    var a = message.payload || {};
    var room = typeof a.room === 'string' ? a.room : (a.room && a.room.room) || '';
    var r = remoteSrv.partyHostStatus(room);
    message.respond(Object.assign({ returnValue: !!(r && r.ok) }, r || {}));
  } catch (e) { message.respond({ returnValue: false, ok: false, error: String(e && e.message || e) }); }
});
service.register('partyHostStop', function (message) {
  try {
    var a = message.payload || {};
    var p = parsePartyPayload(a.payload !== undefined ? a.payload : a);
    var r = remoteSrv.partyHostStop(p);
    message.respond(Object.assign({ returnValue: !!(r && r.ok) }, r || {}));
  } catch (e) { message.respond({ returnValue: false, ok: false, error: String(e && e.message || e) }); }
});
