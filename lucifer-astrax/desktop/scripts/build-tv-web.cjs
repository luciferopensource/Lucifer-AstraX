'use strict'
/*
  Build the desktop web assets from the already-patched TV 0.4.2 frontend.
  The patched webOS app is the visual/functional authority; this script only
  injects the desktop source catalogue, an automatic main-source selection,
  and the mouse/scroll overlay.
*/
const fs = require('node:fs')
const path = require('node:path')
const { SOURCES } = require('../sources.cjs')

const root = path.resolve(__dirname, '..')
const base = path.join(root, 'tv-base')
const out = path.join(root, 'web')
const appSrc = path.join(base, 'app.js')
const pkg = require(path.join(root, 'package.json'))

if (!fs.existsSync(appSrc)) {
  console.error('[tv-web] missing tv-base assets')
  process.exit(1)
}

let app = fs.readFileSync(appSrc, 'utf8')
const before = app

// 1. Replace the single-source catalogue with all seven configured sources.
//    A desktop-managed source list (rename / replace ID / remove / add) is
//    stored in localStorage; the app falls back to the built-in defaults.
const srcRe = /var __MS_SOURCES=\[[\s\S]*?\];/
if (!srcRe.test(app)) { console.error('[tv-web] source config anchor missing'); process.exit(1) }
const sourceDefaults = JSON.stringify(SOURCES).replace(/</g, '\\u003c')
const sourceLoader = `var __MS_SOURCE_DEFAULTS=${sourceDefaults};var __MS_SOURCES=(function(){function norm(v){var s=String(v==null?"":v).trim(),m=/^([0-9a-fA-F]{32})$/.exec(s);if(m)return"streambox://open/"+m[1].toLowerCase();m=/^streambox:\\/\\/open\\/([0-9a-fA-F]{32})\\/?$/i.exec(s);if(m)return"streambox://open/"+m[1].toLowerCase();if(/^https?:\\/\\/[^\\s]+$/i.test(s)&&s.length<=2048)return s;return""}try{var raw=localStorage.getItem("lucifer.desktop.sources.v1");if(raw!=null){var list=JSON.parse(raw);if(Array.isArray(list)){var out=[],seen={};for(var i=0;i<list.length;i++){var x=list[i];if(!x||typeof x!=="object")continue;var id=String(x.id||""),uri=norm(x.uri),name=String(x.name==null?"":x.name).replace(/\\s+/g," ").trim().slice(0,48);if(!/^[a-z0-9][a-z0-9-]{0,47}$/i.test(id)||!uri||seen[id])continue;seen[id]=1;out.push({id:id,name:name||"Source",uri:uri})}return out}}}catch(e){}return __MS_SOURCE_DEFAULTS.slice()})();`
app = app.replace(srcRe, sourceLoader)

// 2. The 2nd source is a top-level JSON array of VOD objects.
const parseArray = `function __msParseArray(h){\n  var r;try{r=JSON.parse(h)}catch(e){return null}\n  if(!Array.isArray(r))return null;\n  var u=[],f=new Set;\n  for(var i=0;i<r.length;i++){\n    var T=r[i];\n    if(!T||typeof T!=="object")continue;\n    var S=String(T.title||T.name||"").trim(),A=String(T.stream_url||T.url||"").trim();\n    if(!S||!/^https?:/i.test(A))continue;\n    var K=String(T.page_url||T.id||A),I=Yf("feed:"+K+"|"+S);\n    if(f.has(I))continue;f.add(I);\n    u.push({id:I,name:S,cat:String(T.category||"General").trim()||"General",hd:uF.test(S),logo:String(T.thumbnail||T.logo||""),url:A,ua:"",ref:"",headers:{},keys:{}})\n  }\n  if(!u.length)return null;\n  var p=new Map;u.forEach(function(T){p.set(T.cat,(p.get(T.cat)||0)+1)});\n  var c=Array.from(p.entries()).sort(function(T,S){return S[1]-T[1]}).map(function(T){return T[0]});\n  return{channels:u.map(function(T,S){return{id:T.id,name:T.name,order:S,lang:-(c.indexOf(T.cat)+1),hd:T.hd,logo:T.logo,lg:"",url:T.url,ua:T.ua,ref:T.ref,cat:0,premium:!1,headers:T.headers,clearKeys:T.keys}}),cats:c}\n}\n`
if (!app.includes('function __msParseArray')) {
  const v = app.indexOf('function __msView')
  if (v < 0) { console.error('[tv-web] __msView anchor missing'); process.exit(1) }
  app = app.slice(0, v) + parseArray + app.slice(v)
}

const skOld = 'function sk(h){let r=h.trimStart();return r.startsWith("#EXTM3U")?rk(h):r.startsWith("{")?YL(h):null}'
const skNew = 'function sk(h){let r=h.trimStart();return r.startsWith("#EXTM3U")?rk(h):r.startsWith("{")?YL(h):r.startsWith("[")?__msParseArray(h):null}'
if (!app.includes(skOld)) { console.error('[tv-web] sk anchor missing'); process.exit(1) }
app = app.replace(skOld, skNew)

// Direct HTTP(S) playlists (m3u/m3u8/php/stb and JSON feeds) go through the
// local helper proxy, so CORS and custom headers do not depend on the provider.
const okOld = 'async function ok(h){if(!ki(h))return qf(h);let o=(await gv(h)).url.replace("<country>","in"),{code:u,text:f}=await Wf(o,{"User-Agent":"AniTV",Accept:"application/json,text/plain,*/*"});if(u<200||u>299)throw new Error("HTTP "+u);return f}'
const okNew = 'async function ok(h){if(!ki(h)){let __r=await Wf(h,{"User-Agent":"AniTV",Accept:"application/json,text/plain,*/*"});if(__r.code<200||__r.code>299)throw new Error("HTTP "+__r.code);return __r.text}let o=(await gv(h)).url.replace("<country>","in"),{code:u,text:f}=await Wf(o,{"User-Agent":"AniTV",Accept:"application/json,text/plain,*/*"});if(u<200||u>299)throw new Error("HTTP "+u);return f}'
app = replaceOnce(app, okOld, okNew, 'playlist proxy fetch')

// 3. Settings needs a reachable picker even though the compiled chip lives on
//    the Free TV screen. Expose the existing dialog to the overlay.
const bt = app.indexOf('var Bt={channels:[]')
if (bt < 0) { console.error('[tv-web] Bt anchor missing'); process.exit(1) }
const api = `window.__luciferSourceApi={open:function(after){__openSourceDialog(Bt.srcSel||"all",function(id){__msApply(id);if(after)after()})},apply:function(id){__msApply(id)},label:function(){return __msChipLabel(Bt.srcSel||"all")},scope:function(el){try{Uc(el||document)}catch(e){}},list:function(){return __MS_SOURCES.map(function(s){return{id:s.id,name:s.name,uri:s.uri}})},setList:function(list){__MS_SOURCES.length=0;(list||[]).forEach(function(s){__MS_SOURCES.push({id:String(s.id),name:String(s.name||"StreamBox"),uri:String(s.uri||"")})})},reload:function(done){try{Bt.load(true,function(){try{Hs()}catch(e){}if(done)done()})}catch(e){if(done)done()}}};\nfunction __vsSplitPipeUrl(raw){var s=String(raw||""),out={url:s,ua:"",ref:"",headers:{}};var i=s.indexOf("|");if(i<=0)return out;out.url=s.slice(0,i);var q=s.slice(i+1);q.split("&").forEach(function(kv){var e=kv.indexOf("=");if(e<=0)return;var k=kv.slice(0,e).trim(),v=kv.slice(e+1).trim();try{k=decodeURIComponent(k)}catch(x){}try{v=decodeURIComponent(v)}catch(x){}if(/^user-agent$/i.test(k))out.ua=v;else if(/^referer$|^referrer$/i.test(k))out.ref=v;else if(k)out.headers[k]=v});return out}\nfunction __vsHdName(n){return /(?:^|[^a-z0-9])(?:hd[+]?|fhd|uhd|4k|1080p?|720p?)(?:[^a-z0-9]|$)/i.test(String(n||""))}\nfunction __vsImportSource(uri,feed,baseUrl){var list=__MS_SOURCES,ex=null,main=null;for(var i=0;i<list.length;i++){if(list[i].uri===uri)ex=list[i];if(list[i].id==="main-streambox")main=list[i]}if(!ex){var id="src-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,6);while(list.some(function(x){return x.id===id}))id+="x";var n=list.length+1,nm="StreamBox "+n;while(list.some(function(x){return String(x.name||"").toLowerCase()===nm.toLowerCase()})){n++;nm="StreamBox "+n}ex={id:id,name:nm,uri:uri};list.push(ex);try{localStorage.setItem("lucifer.desktop.sources.v1",JSON.stringify(list.map(function(x){return{id:x.id,name:x.name,uri:x.uri}})))}catch(e){}}if(window.__v&&window.__v.Free){var Bt=window.__v.Free;Bt.sources=Object.assign({},Bt.sources||{});Bt.sources[ex.id]=feed;if(ex.id==="main-streambox")Bt.box=feed}if(baseUrl)he.freeBaseUrl=baseUrl;he.playlistUrl=main?main.uri:ex.uri;try{var cur=String(localStorage.getItem("msSource")||"all");if(cur&&cur!=="all"){var ids=cur.split(",").map(function(x){return x.trim()}).filter(Boolean);if(ids.indexOf(ex.id)<0){ids.push(ex.id);localStorage.setItem("msSource",ids.join(","));if(window.__v&&window.__v.Free)window.__v.Free.srcSel=ids.join(",")}}}catch(e){}}\nfunction __vsLinkMain(o){var m=null;for(var i=0;i<__MS_SOURCES.length;i++)if(__MS_SOURCES[i].id==="main-streambox")m=__MS_SOURCES[i];if(m)m.uri=o;else{m={id:"main-streambox",name:"Main StreamBox",uri:o};__MS_SOURCES.unshift(m)}try{localStorage.setItem("lucifer.desktop.sources.v1",JSON.stringify(__MS_SOURCES.map(function(s){return{id:s.id,name:s.name,uri:s.uri}})))}catch(e){}var ids=__msIds(Bt.srcSel||"all");if(ids.length&&ids.indexOf("main-streambox")<0){ids.unshift("main-streambox");Bt.srcSel=ids.join(",");Vi("msSource",Bt.srcSel)}setTimeout(function(){try{if(window.__vsOnMainSourceChanged)window.__vsOnMainSourceChanged(o)}catch(e){}},0)}\nfunction __vsB64Hex(s){try{var t=String(s||"").replace(/-/g,"+").replace(/_/g,"/");t+="=".repeat((4-t.length%4)%4);var b=atob(t),o="";for(var i=0;i<b.length;i++)o+=("0"+b.charCodeAt(i).toString(16)).slice(-2);return o.toLowerCase()}catch(e){return""}}\nasync function __vsLoadClearKeys(url,headers,proxy){var h=Object.assign({},headers||{});for(var k of Object.keys(h))if(/^user-agent$/i.test(k))delete h[k];h["User-Agent"]="AniTV";h["Accept"]="application/json";var target=String(url||"").trim();if(!/^https?:\\/\\//i.test(target))throw new Error("bad license url");var fetchUrl=(proxy||jr)?Ao(target,h):target;var res=await fetch(fetchUrl,{headers:(proxy||jr)?undefined:h,redirect:"follow"});if(!res.ok)throw new Error("license HTTP "+res.status);var j=await res.json(),out={};var keys=Array.isArray(j)?j:(Array.isArray(j.keys)?j.keys:[]);for(var it of keys){var kid=__vsB64Hex(it&&it.kid),kk=__vsB64Hex(it&&it.k);if(/^[0-9a-f]{32}$/.test(kid)&&/^[0-9a-f]{32}$/.test(kk))out[kid]=kk}if(!Object.keys(out).length)throw new Error("no ClearKey keys");return out};var __vsFinalUrlCache={};async function __vsResolveFinalUrl(raw,headers){try{if(!/^https?:\\/\\//i.test(String(raw||"")))return"";var key=String(raw),__c=__vsFinalUrlCache[key];if(__c&&Date.now()-__c.at<600000)return __c.url;var proxy=await Mc();if(!proxy)return"";var r=await fetch(Ao(raw,headers||{},cv(raw)),{redirect:"follow"});var f=r.headers.get("X-Lucifer-Final-Url")||"";try{if(r.body&&r.body.cancel)r.body.cancel()}catch(e){}if(/^https?:\\/\\//i.test(f)&&f!==raw){__vsFinalUrlCache[key]={url:f,at:Date.now()};return f}}catch(e){}return""}window.__vsResolveFinalUrl=__vsResolveFinalUrl;`
app = app.slice(0, bt) + api + app.slice(bt)

// 4. The desktop overlay needs a few internal catalogue helpers. They are
//    read-only views over the existing patched data, not a second catalogue.
const previewOld = 'function sn(oe){c&&c.id===oe.id||(c=oe,_.style.background=Gr(oe.id)'
const previewNew = 'function sn(oe){c&&c.id===oe.id||(c=oe,Bt.preview=oe,_.style.background=Gr(oe.id)'
if (!app.includes(previewOld)) { console.error('[tv-web] preview anchor missing'); process.exit(1) }
app = app.replace(previewOld, previewNew)

const versionOld = 'var kT="0.4.2"'
if (!app.includes(versionOld)) { console.error('[tv-web] version anchor missing'); process.exit(1) }
app = app.replace(versionOld, 'var kT="' + pkg.version + '"')

const vOld = 'window.__v={Api:aa,Catalog:ve,Free:Bt,logoBox:Di,resolve:Ys,App:Xe};'
if (!app.includes(vOld)) { console.error('[tv-web] __v anchor missing'); process.exit(1) }
const vNew = 'window.__v={Api:aa,Catalog:ve,Free:Bt,logoBox:Di,resolve:Ys,App:Xe,focus:_t,focused:dn,homeSections:function(){return C2(ve.playableChannels(),ve.freeChannels(),he.genres,he.langs,function(f){return Bt.catName(f.lang)})},langName:function(c){return c.url?Bt.catName(c.lang):Sr(c.lang)},cardBg:Gr,icon:At,el:G,store:he,version:kT,resetProxy:lv};'
app = app.replace(vOld, vNew)

// 5. Free TV playlist field: turn the TV-only display div into a real desktop
//    text field so users can click to place the caret, select, edit, copy
//    (Ctrl+C) and paste (Ctrl+V). The on-screen keyboard still drives the same
//    value through the existing c() render function.
const plInputOld = `u=G("div",{style:{font:'26px "Roboto Mono",Consolas,monospace',wordBreak:"break-all",maxHeight:"80px",overflow:"hidden"}})`
const plInputNew = `u=G("textarea",{class:"vs-playlist-input",rows:"2",spellcheck:"false",autocomplete:"off",autocapitalize:"off",autocorrect:"off",placeholder:"https://",style:{font:'26px "Roboto Mono",Consolas,monospace',resize:"none",overflow:"hidden"}})`
app = replaceOnce(app, plInputOld, plInputNew, 'playlist input')

const plSyncOld = `c=()=>{u.textContent=r||"https://",u.style.color=r?"var(--text)":"var(--dim)"};async function y(M)`
const plSyncNew = `c=()=>{if(u.value!==r)u.value=r;u.style.color=r?"var(--text)":"var(--dim)"};u.addEventListener("input",()=>{r=u.value;u.style.color=r?"var(--text)":"var(--dim)"});async function y(M)`
app = replaceOnce(app, plSyncOld, plSyncNew, 'playlist sync')

const plHintOld = `G("div",{class:"qbox",style:{height:"104px",display:"block",padding:"14px 24px",overflow:"hidden"}},u),G("div",{style:{marginTop:"12px"}},S),A,f)`
const plHintNew = `G("div",{class:"qbox",style:{height:"104px",display:"block",padding:"14px 24px",overflow:"hidden"}},u),G("div",{class:"vs-field-hint"},"Type directly or click to edit. Ctrl+A select all, Ctrl+C copy, Ctrl+V paste, Enter loads the link."),G("div",{style:{marginTop:"9px"}},S),A,f)`
app = replaceOnce(app, plHintOld, plHintNew, 'playlist hint')

// 5b. The Source chip on Free TV should use the same desktop source manager
//     as the Settings row so rename / replace ID / remove / add are always
//     reachable.
const chipOld = `onclick:function(){__openSourceDialog(Bt.srcSel||"all",function(id){__msApply(id);after&&after();el.lastChild.textContent=__msChipLabel(Bt.srcSel||"all")})}`
const chipNew = `onclick:function(){var done=function(){after&&after();el.lastChild.textContent=__msChipLabel(Bt.srcSel||"all")};if(window.__luciferSourceApi&&window.__luciferSourceApi.open){window.__luciferSourceApi.open(done)}else{__openSourceDialog(Bt.srcSel||"all",function(id){__msApply(id);done()})}}`
app = replaceOnce(app, chipOld, chipNew, 'source chip')

// 6. Typography scale. Theme values are px-based, so wrap them in the desktop
//    scale variable. This keeps the 1920x1080 canvas fixed while text resizes.
app = app.replace(/fontSize:"([0-9.]+)px"/g, (m, n) => 'fontSize:"calc(' + n + 'px * var(--vs-font-scale,1))"')

// 6. Multi-source selection. The patched TV build originally stores one source
//    id and opens a single-choice dialog. Keep its list/streaming helpers but
//    accept a comma-separated selection and render checkboxes in the same native
//    dialog shell.
function replaceOnce(text, from, to, label) {
  if (!text.includes(from)) {
    console.error('[tv-web] anchor missing: ' + label)
    process.exit(1)
  }
  return text.replace(from, () => to)
}

app = replaceOnce(app,
  'function __msRead(){var v=Gn("msSource");return v&&(v==="all"||__MS_SOURCES.some(function(s){return s.id===v}))?v:"all"}',
  'function __msIds(value){if(!value||value==="all")return [];var seen=[];String(value).split(",").forEach(function(raw){var id=raw.trim();if(!id||id==="all"||seen.indexOf(id)>=0)return;if(__MS_SOURCES.some(function(s){return s.id===id}))seen.push(id)});return seen}\nfunction __msRead(){var v=Gn("msSource");if(!v||v==="all")return"all";var ids=__msIds(v);return ids.length?ids.join(","):"all"}',
  'read')

app = replaceOnce(app,
  'function __msChipLabel(id){return id==="all"?"All Sources":__msName(id)}',
  'function __msChipLabel(id){if(!id||id==="all")return"All Sources";var ids=__msIds(id);if(ids.length>1)return ids.length+" sources";return ids.length?__msName(ids[0]):"All Sources"}',
  'chip label')

app = replaceOnce(app,
  'function __msApply(id){if(id!=="all"&&!__msAvailable(id))id="all";Bt.srcSel=id;Vi("msSource",id);Bt.publish()}',
  'function __msApply(id){var ids=__msIds(id);Bt.srcSel=ids.length?ids.join(","):"all";Vi("msSource",Bt.srcSel);Bt.publish()}',
  'apply')

app = replaceOnce(app,
  'function __msView(c,id){var m=c&&c.__srcMap&&c.__srcMap[id];if(!m)return c;var o=Object.assign({},c);o.url=m.url!==undefined?m.url:o.url;o.ua=m.ua||"";o.ref=m.ref||"";o.headers=m.headers||{};o.clearKeys=m.clearKeys||{};return o}',
  'function __msChannelIn(c,id){var ids=__msIds(id);if(!ids.length)return true;return ids.some(function(x){return c.__srcIds&&c.__srcIds.indexOf(x)>=0})}\nfunction __msView(c,id){var m=null,__sid="";if(c&&c.__srcMap){var ids=__msIds(id);for(var i=0;i<ids.length;i++){if(c.__srcMap[ids[i]]){m=c.__srcMap[ids[i]];__sid=ids[i];break}}}if(!m)return c;var o=Object.assign({},c);o.url=m.url!==undefined?m.url:o.url;o.ua=m.ua||"";o.ref=m.ref||"";o.headers=m.headers||{};o.clearKeys=m.clearKeys||{};o.licenseUrl=m.licenseUrl!==undefined?m.licenseUrl:(o.licenseUrl||"");o.__srcCurrent=__sid;return o}',
  'view')
app = replaceOnce(app,
  'c.onFirstFrame=()=>{bi.textContent="",ve.clearBad(o[u].id),S=0},c.onTracks=()=>De(),c.onError=nt=>{bi.textContent=String(nt).slice(0,90);let Le=o[u];if(y.delete(Le.id),S++<2){',
  'c.onFirstFrame=()=>{bi.textContent="",ve.clearBad(o[u].id),S=0,window.__luciferFailoverOk&&window.__luciferFailoverOk(o[u])},c.onTracks=()=>De(),c.onError=nt=>{bi.textContent=String(nt).slice(0,90);let Le=o[u];let __nv=window.__luciferFailoverTake?window.__luciferFailoverTake(Le,String(nt)):null;if(__nv){o[u]=__nv,S=0,Ne("Source failed - trying next source\\u2026"),Qe(!0),ms(u);return}if(y.delete(Le.id),S++<2){',
  'player failover')

// 7d. Playback Polish hooks: network auto-reconnect hook before Smart Source
//     Failover, track-change notification for quality/audio/subtitle state,
//     configurable HLS/DASH buffers, and a bridge exposing the current tech.
app = replaceOnce(app,
  'c.onTracks=()=>De(),c.onError=nt=>{',
  'c.onTracks=()=>{De();try{window.__luciferPlaybackTracks&&window.__luciferPlaybackTracks()}catch(__e){}},c.onError=nt=>{',
  'player tracks hook')
app = replaceOnce(app,
  'c.onError=nt=>{bi.textContent=String(nt).slice(0,90);let Le=o[u];let __nv=window.__luciferFailoverTake?window.__luciferFailoverTake(Le,String(nt)):null;',
  'c.onError=nt=>{bi.textContent=String(nt).slice(0,90);let Le=o[u];if(window.__luciferPlaybackError&&window.__luciferPlaybackError(Le,String(nt)))return;let __nv=window.__luciferFailoverTake?window.__luciferFailoverTake(Le,String(nt)):null;',
  'player error reconnect hook')
app = replaceOnce(app,
  'maxBufferLength:this.preview?8:60,backBufferLength:10',
  'maxBufferLength:this.preview?8:(window.__luciferHlsBufferSec?window.__luciferHlsBufferSec():30),maxMaxBufferLength:this.preview?16:(window.__luciferHlsBufferSec?window.__luciferHlsBufferSec()*2:60),backBufferLength:10',
  'hls buffer config')
app = replaceOnce(app,
  'S.streaming={lowLatencyMode:false,bufferingGoal:30,rebufferingGoal:3,bufferBehind:30}',
  'S.streaming={lowLatencyMode:false,bufferingGoal:(window.__luciferDashBufferSec?window.__luciferDashBufferSec():30),rebufferingGoal:2,bufferBehind:(window.__luciferDashBufferSec?window.__luciferDashBufferSec():30)}',
  'dash buffer config')
// Multiview: expose the bundled player engine + stream resolver so up to four tiles can play at once.
app = replaceOnce(app,
  'async function Ys(h){',
  'window.__luciferMvCreate=function(v){try{return new ko(v,false)}catch(e){return null}};window.__luciferMvResolve=function(h){return Ys(h)};async function Ys(h){',
  'multiview player bridge')
app = replaceOnce(app,
  'return ms(u),{el:_n,mount(){p.style.objectFit=H[O][0]},unmount(){T++,c.stop(),clearTimeout(M),clearInterval(b)},onBack(){return X?(cn(),!0):E?(f(),!0):oe()?(clearTimeout(M),it(),!0):(f(),!0)}',
  'window.__luciferPlayerBridge={video:p,tech:c,screen:_n,current:function(){return o[u]},channels:function(){return o},index:function(){return u},reload:function(){ms(u)},setErrorText:function(t){bi.textContent=String(t||"").slice(0,90)}};return ms(u),{el:_n,mount(){p.style.objectFit=H[O][0]},unmount(){if(window.__luciferPlayerBridge&&window.__luciferPlayerBridge.screen===_n)window.__luciferPlayerBridge=null;T++,c.stop(),clearTimeout(M),clearInterval(b)},onBack(){return X?(cn(),!0):E?(f(),!0):oe()?(clearTimeout(M),it(),!0):(f(),!0)}',
  'player bridge')


app = replaceOnce(app,
  'c.__srcMap[id]={url:c.url,ua:c.ua,ref:c.ref,headers:c.headers,clearKeys:c.clearKeys}',
  'c.__srcMap[id]={url:c.url,ua:c.ua,ref:c.ref,headers:c.headers,clearKeys:c.clearKeys,licenseUrl:c.licenseUrl||""}',
  'source map licenseUrl')

app = replaceOnce(app,
  'get shown(){let h=this.langIds,o=!h||!this.channels.some(r=>h.has(r.id))?this.channels:this.channels.filter(r=>h.has(r.id)||this.boxIds.has(r.id)),s=this.srcSel||"all";return s==="all"?o:o.filter(r=>r.__srcIds&&r.__srcIds.indexOf(s)>=0).map(r=>__msView(r,s))}',
  'get shown(){let h=this.langIds,o=!h||!this.channels.some(r=>h.has(r.id))?this.channels:this.channels.filter(r=>h.has(r.id)||this.boxIds.has(r.id)),s=this.srcSel||"all";return s==="all"?o:o.filter(r=>__msChannelIn(r,s)).map(r=>__msView(r,s))}',
  'shown')

app = replaceOnce(app,
  'let __sel=this.srcSel||"all";if(__sel!=="all"&&!__ms.some(__x=>__x.id===__sel)){this.srcSel="all";Vi("msSource","all")}',
  'let __sel=this.srcSel||"all";if(__sel!=="all"){let __ids=__msIds(__sel);if(!__ids.length){this.srcSel="all";Vi("msSource","all")}else{this.srcSel=__ids.join(",");Vi("msSource",this.srcSel)}}',
  'publish selection')

app = replaceOnce(app,
  'return __s==="all"?__r:__r.filter(oe=>oe.__srcIds&&oe.__srcIds.indexOf(__s)>=0)',
  'return __s==="all"?__r:__r.filter(oe=>__msChannelIn(oe,__s))',
  'free list filter')

const dlgStart = app.indexOf('function __openSourceDialog(')
const dlgEnd = app.indexOf('window.__luciferSourceApi=', dlgStart)
if (dlgStart < 0 || dlgEnd < 0) {
  console.error('[tv-web] source dialog anchors missing')
  process.exit(1)
}
const multiDialog = `function __openSourceDialog(cur,cb){
  ua();Du=dn();
  var allIds=__MS_SOURCES.map(function(s){return s.id});
  var selected=__msIds(cur);
  var allMode=!selected.length;
  var rowRefs=[];
  function paint(){
    allMode=!selected.length;
    rowRefs.forEach(function(r){
      var on=r.id==="*"?(allMode||selected.length===allIds.length):(allMode||selected.indexOf(r.id)>=0);
      r.el.classList.toggle("on",on);
      r.box.innerHTML="";if(on)r.box.appendChild(At("check",18));
    });
  }
  function row(id,label,sub,off){
    var box=G("span",{class:"box"});
    var el=G("div",{class:"langopt srcopt"+(off?" off":""),f:!0,onclick:function(){
      if(off)return;
      if(id==="*"){selected=[];paint();return}
      if(allMode||!selected.length){selected=[id]}
      else{
        var at=selected.indexOf(id);
        if(at>=0)selected.splice(at,1);else selected.push(id)
      }
      paint();
    }},box,G("div",{class:"sopt"},G("div",{class:"lbl"},label),sub?G("div",{class:"sub"},sub):null));
    rowRefs.push({id:id,el:el,box:box});return el
  }
  var grid=G("div",{class:"sgrid"});
  grid.appendChild(row("*","All Sources (Merged)","Every enabled StreamBox source",false));
  __MS_SOURCES.forEach(function(s){var av=__msAvailable(s.id);grid.appendChild(row(s.id,s.name,av?"StreamBox source":"Unavailable right now",!av))});
  paint();
  function chosenIds(){
    if(allMode||!selected.length)return [];
    var ids=allIds.filter(function(id){return selected.indexOf(id)>=0});
    return ids.length===allIds.length?[]:ids
  }
  var cancel=G("div",{class:"btn ghost",f:!0,onclick:function(){ua()}},"Cancel");
  var apply=G("div",{class:"btn",f:!0,onclick:function(){var ids=chosenIds();ua();cb(ids.length?ids.join(","):"all")}},"Apply");
  var actions=G("div",{class:"bs"},cancel,apply);
  var dlg=G("div",{class:"dlg srcdlg"},G("h3",null,"Select Sources"),G("div",{class:"lead"},"Choose one or more StreamBox sources. Apply merges their catalogues."),grid,actions);
  xr=G("div",{class:"dlg-bg"},dlg);
  document.getElementById("app").appendChild(xr);Uc(xr);_t(rowRefs[0].el)
}
`
app = app.slice(0, dlgStart) + multiDialog + app.slice(dlgEnd)

// 7. Desktop playback and link persistence.
// 7a. M3U metadata: #EXTHTTP:{"cookie":"..."} CDN auth headers (required by
//     live JioTv Plus feeds; the CDN answers 403 without the cookie),
//     #KODIPROP license_key with every KID:KEY pair (audio + video), and
//     IPTV pipe headers (url|User-Agent=...&Referer=...) from M3U/JSON feeds.
app = replaceOnce(app,
  `if(A===""||A.startsWith("#")||u===null)continue;let I=u;if(u=null,!/^https?:/i.test(A)||A.includes("youtube.com")||A.includes("youtu.be"))continue;`,
  `if(A===""||A.startsWith("#")||u===null)continue;let __pp=__vsSplitPipeUrl(A);A=__pp.url;if(__pp.ua)f=__pp.ua;if(__pp.ref)p=__pp.ref;let I=u;if(u=null,!/^https?:/i.test(A)||A.includes("youtube.com")||A.includes("youtu.be"))continue;`,
  'm3u pipe url')
app = replaceOnce(app,
  `r.push({id:b,name:R,cat:O,hd:M>=720,logo:Av(I,"tvg-logo"),lg:Av(I,"tvg-language")||"",url:A,ua:f,ref:p})`,
  `r.push({id:b,name:R,cat:O,hd:M>=720,logo:Av(I,"tvg-logo"),lg:Av(I,"tvg-language")||"",url:A,ua:f,ref:p,headers:Object.assign({},__eh,__pp.headers),clearKeys:__ck,licenseUrl:__lk,dash:__mt==="mpd"})`,
  'm3u pipe headers')
app = replaceOnce(app,
  `return{channels:r.map((S,A)=>({id:S.id,name:S.name,order:A,lang:-(y.indexOf(S.cat)+1),hd:S.hd,logo:S.logo,lg:S.lg,url:S.url,ua:S.ua,ref:S.ref,cat:0,premium:!1})),cats:y}}`,
  `return{channels:r.map((S,A)=>({id:S.id,name:S.name,order:A,lang:-(y.indexOf(S.cat)+1),hd:S.hd,logo:S.logo,lg:S.lg,url:S.url,ua:S.ua,ref:S.ref,headers:S.headers,clearKeys:S.clearKeys,licenseUrl:S.licenseUrl,dash:S.dash,cat:0,premium:!1})),cats:y}}`,
  'm3u channel headers')
app = replaceOnce(app,
  `function rk(h){let r=[],o=new Set,u=null,f="",p="";for(let S of h.split(/\\r?\\n/)){let A=S.trim();if(A.startsWith("#EXTINF")){u=A,f="",p="";continue}`,
  `function rk(h){let r=[],o=new Set,u=null,f="",p="",__ck={},__lk="",__eh={},__mt="";for(let S of h.split(/\\r?\\n/)){let A=S.trim();if(A.startsWith("#EXTINF")){u=A,f="",p="",__ck={},__lk="",__eh={},__mt="";continue}if(A.startsWith("#EXTHTTP:")){try{let __ej=JSON.parse(A.slice(9).trim());if(__ej&&typeof __ej==="object"&&!Array.isArray(__ej))Object.keys(__ej).forEach(function(__k){let __v=String(__ej[__k]==null?"":__ej[__k]);if(__k&&!/^(origin|host|content-length|connection)$/i.test(__k)&&__v&&__v.length<8192&&!/[\\r\\n]/.test(__v))__eh[__k]=__v})}catch(__e){}continue}`,
  'm3u kodiprop state')
app = replaceOnce(app,
  `H==="http-user-agent"?f=X:H==="http-referrer"&&(p=X);continue}if(A===""||A.startsWith("#")||u===null)continue;let __pp=__vsSplitPipeUrl(A);`,
  `H==="http-user-agent"?f=X:H==="http-referrer"&&(p=X);continue}if(A.startsWith("#KODIPROP:")){let __kv=A.slice(10).trim(),__eq=__kv.indexOf("=");if(__eq>0){let __k=__kv.slice(0,__eq).trim().toLowerCase(),__v=__kv.slice(__eq+1).trim();if(__k==="inputstream.adaptive.manifest_type")__mt=__v.toLowerCase();if(__k==="inputstream.adaptive.license_key"){if(/^https?:\\/\\//i.test(__v))__lk=__v.split("|")[0];let __pairs=__v.split(",");for(let __pi=0;__pi<__pairs.length;__pi++){let __m=/^([0-9a-fA-F]{32})\\s*:\\s*([0-9a-fA-F]{32})/.exec(__pairs[__pi].trim());if(__m)__ck[__m[1].toLowerCase()]=__m[2].toLowerCase()}}}continue}if(A===""||A.startsWith("#")||u===null)continue;let __pp=__vsSplitPipeUrl(A);`,
  'm3u kodiprop')
app = replaceOnce(app,
  `let S=String(T.name||"").trim(),A=String(T.url||"").trim();if(!S||!/^https?:/i.test(A))continue;`,
  `let S=String(T.name||"").trim(),A=String(T.url||"").trim(),__pp=__vsSplitPipeUrl(A);A=__pp.url;if(!S||!/^https?:/i.test(A))continue;`,
  'json pipe url')
app = replaceOnce(app,
  `let b="",O="",_={};for(let H of Object.keys(R))/^user-agent$/i.test(H)?b=R[H]:/^referer$|^referrer$/i.test(H)?O=R[H]:_[H]=R[H];u.push({id:I,name:S,cat:String(T.category||"").trim()||"General",hd:uF.test(S),logo:String(T.logo||""),url:A,ua:b,ref:O,headers:_,keys:M})`,
  `let b="",O="",_={};for(let H of Object.keys(R))/^user-agent$/i.test(H)?b=R[H]:/^referer$|^referrer$/i.test(H)?O=R[H]:_[H]=R[H];if(__pp.ua)b=__pp.ua;if(__pp.ref)O=__pp.ref;Object.keys(__pp.headers).forEach(function(H){if(!(H in _))_[H]=__pp.headers[H]});u.push({id:I,name:S,cat:String(T.category||"").trim()||"General",hd:uF.test(S),logo:String(T.logo||""),url:A,ua:b,ref:O,headers:_,keys:M})`,
  'json pipe headers')

// 7b. Player: use hls.js (not native HLS) for HLS channels, proxy stream
//     requests through the desktop helper service, and attach feed headers.
app = replaceOnce(app,
  `return{cur:null,nxt:null,play:{url:h.url,dash:u.slice(-4)===".mpd",license:"",clearKeys:h.clearKeys||{}},at:Date.now()}}`,
  `return{cur:null,nxt:null,play:{url:h.url,dash:h.dash===true||u.slice(-4)===".mpd",license:"",clearKeys:h.clearKeys||{},clearKeyUrl:h.licenseUrl||h.clearKeyUrl||""},at:Date.now()}}`,
  'direct play license url')
app = replaceOnce(app,
  `async load(r,o){this.stop(),this.ch=r,this.audioApplied="";let u=this.gen,f=this.video;f.muted=this.preview;try{if(o.play.dash)return await this.loadDash(r,o,u);if(r.url){let p=$f(r);if(Object.keys(p).length>0||Object.keys(r.clearKeys||{}).length>0)return await this.loadHls(r,o,u,!0);f.src=o.play.url,f.play().catch(()=>{});return}return await this.loadHls(r,o,u,!1)}catch(p){u===this.gen&&this.onError&&this.onError(p.message||String(p))}}`,
  `async load(r,o){this.stop(),this.ch=r,this.audioApplied="";let u=this.gen,f=this.video;f.muted=this.preview;try{if(o.play.dash)return await this.loadDash(r,o,u);if(r.url){let p=$f(r),raw=String(o.play.url||""),clean=raw.split("?")[0].toLowerCase(),helper="";try{helper=await Mc()||""}catch(e){}if(u!==this.gen)return;let meta=Object.keys(p).length>0||Object.keys(r.clearKeys||{}).length>0;let adv=/\.(m3u8|m3u)$/.test(clean)||/mpegurl/i.test(String(r.format||""));if(adv||(meta&&!/\.(mp4|m4v|webm|mov|mkv)$/.test(clean)))return await this.loadHls(r,o,u,!0);if(!helper&&meta)return await this.loadHls(r,o,u,!0);f.src=helper?Ao(raw,p,cv(raw)):raw,f.play().catch(()=>{});return}return await this.loadHls(r,o,u,!1)}catch(p){u===this.gen&&this.onError&&this.onError(p.message||String(p))}}`,
  'player load')
app = replaceOnce(app,
  `if(f){if(b.url&&/^https?:/i.test(b.url)&&!KL(b.url))T?b.url=c8(b.url,T):b.url=Ao(b.url,c,y);return super.load(b,O,_)}`,
  `if(f){if(b.url&&/^https?:/i.test(b.url)&&!KL(b.url)){let __u=rF();if(__u&&b.url.indexOf(__u+"/")===0)b.url=(y||"")+b.url.slice(__u.length);let __ck=c.Cookie||c.cookie;if(T&&!__ck)b.url=c8(b.url,T);let __w=Ao(b.url,c,y);b.url=__w!==b.url?__w:(T&&!__ck?c8(b.url,T):b.url)}return super.load(b,O,_)}`,
  'hls wrap')
app = replaceOnce(app,
  `T&&b.indexOf("__hdnea__")<0&&M.open("GET",c8(b,T),!0)`,
  `T&&b.indexOf("__hdnea__")<0&&(!KL(b)||!(c.Cookie||c.cookie))&&M.open("GET",c8(b,T),!0)`,
  'hls xhr')
app = replaceOnce(app,
  `R.loadSource(f?(T?o.play.url:Ao(o.play.url,c)):o.play.url)`,
  `R.loadSource(f?(()=>{let __w=Ao(o.play.url,c,y);return __w!==o.play.url?__w:(T?o.play.url:c8(o.play.url,T))})():o.play.url)`,
  'hls source')
app = replaceOnce(app,
  `let __tok=l8(o.play.url);if(Object.keys(p).length>0&&!__tok){if(!await Mc())throw new Error("StreamBox needs the Lucifer AstraX helper service on this TV");if(u!==this.gen)return}if(Object.keys(f).length){`,
  `let __tok=l8(o.play.url);let __proxy="";try{__proxy=await Mc()||""}catch(__e){}if(u!==this.gen)return;if(Object.keys(p).length>0&&!__proxy&&!__tok)throw new Error("StreamBox needs the Lucifer AstraX helper service on this TV");let __ckUrl=o.play.clearKeyUrl||r.clearKeyUrl||r.licenseUrl||"";if(!Object.keys(f).length&&__ckUrl){try{f=await __vsLoadClearKeys(__ckUrl,p,__proxy);if(u!==this.gen)return;if(Object.keys(f).length){o.play.clearKeys=f;r.clearKeys=f}}catch(__e){}}if(Object.keys(f).length){`,
  'dash helper')
app = replaceOnce(app,
  `A&&A.registerRequestFilter((I,R)=>{R.uris=R.uris.map(M=>/^https?:/i.test(M)?(__tok?c8(M,__tok):Ao(M,p,c)):M)}),await T.load(__tok?o.play.url:Ao(o.play.url,p)),u===this.gen&&this.video.play().catch(()=>{})}`,
  `A&&A.registerRequestFilter((I,R)=>{R.uris=R.uris.map(M=>{if(!/^https?:/i.test(M))return M;if(__proxy){let __ck=p.Cookie||p.cookie;if(__tok&&!__ck)M=c8(M,__tok);if(M.indexOf(jr)!==0){let __o=rF();if(__o&&M.indexOf(__o+"/")===0)M=c+M.slice(__o.length)}return Ao(M,p,c)}return __tok?c8(M,__tok):Ao(M,p,c)})}),await T.load(__proxy?Ao(o.play.url,p):(__tok?o.play.url:Ao(o.play.url,p))),u===this.gen&&this.video.play().catch(()=>{})}`,
  'dash filter')

// 7c. Saving a StreamBox link from Free TV & StreamBox (Free TV playlist)
//     updates and persists the Main StreamBox source immediately.
app = replaceOnce(app,
  `(y.ok&&y.value&&(this.base=y.value),this.box=T.value,this.sources=Object.assign({},this.sources,{"main-streambox":T.value}),he.freeBaseUrl=f,he.playlistUrl=o,this.publish(),null)`,
  `(y.ok&&y.value&&(this.base=y.value),__vsImportSource(o,T.value,f),this.publish(),null)`,
  'switchTo main persistence')

// 7. EPG: keep tvg-id/catch-up metadata from M3U, enrich Jio EPG with the
//    catch-up flag, make Home/Guide/Player use free/StreamBox channels that
//    have a numeric EPG id, and load current/next programme info for them.
const epgPatches = [
  [
    'free EPG index routing',
    "load(h,r=0){if(h[0]===\"f\"){let f=ve.twinOf(h);return f?this.load(f,r):Promise.resolve([])}",
    "load(h,r=0){if(/^fx:/.test(h)){try{if(window.__luciferFreeEpg&&typeof window.__luciferFreeEpg.load===\"function\")return Promise.resolve(window.__luciferFreeEpg.load(h,r))}catch(e){}return Promise.resolve([])}if(h[0]===\"f\"){let f=ve.twinOf(h);return f?this.load(f,r):Promise.resolve([])}"
  ],
  [
    'M3U tvg-id parse',
    'r.push({id:b,name:R,cat:O,hd:M>=720,logo:Av(I,"tvg-logo"),lg:Av(I,"tvg-language")||"",url:A,ua:f,ref:p,headers:Object.assign({},__eh,__pp.headers),clearKeys:__ck,licenseUrl:__lk,dash:__mt==="mpd"})',
    'r.push({id:b,name:R,cat:O,hd:M>=720,logo:Av(I,"tvg-logo"),lg:Av(I,"tvg-language")||"",url:A,ua:f,ref:p,headers:Object.assign({},__eh,__pp.headers),clearKeys:__ck,licenseUrl:__lk,dash:__mt==="mpd",tvgId:Av(I,"tvg-id")||"",catchup:Av(I,"catchup")||"",catchupDays:parseInt(Av(I,"catchup-days")||"0",10)||0,catchupSource:Av(I,"catchup-source")||""})',
  ],
  [
    'M3U channel metadata',
    'return{channels:r.map((S,A)=>({id:S.id,name:S.name,order:A,lang:-(y.indexOf(S.cat)+1),hd:S.hd,logo:S.logo,lg:S.lg,url:S.url,ua:S.ua,ref:S.ref,headers:S.headers,clearKeys:S.clearKeys,licenseUrl:S.licenseUrl,dash:S.dash,cat:0,premium:!1})),cats:y}}',
    'return{channels:r.map((S,A)=>({id:S.id,name:S.name,order:A,lang:-(y.indexOf(S.cat)+1),hd:S.hd,logo:S.logo,lg:S.lg,url:S.url,ua:S.ua,ref:S.ref,headers:S.headers,clearKeys:S.clearKeys,licenseUrl:S.licenseUrl,dash:S.dash,tvgId:S.tvgId,catchup:S.catchup,catchupDays:S.catchupDays,catchupSource:S.catchupSource,cat:0,premium:!1})),cats:y}}',
  ],
  [
    'EPG catchup fields + local day offset',
    'async function Qf(h,r=0){try{let o=JSON.parse(await ZL(qL+`v1.3/getepg/get?offset=${r}&channel_id=${h}&langId=6`)).epg,u=f=>f<1e11?f*1e3:f;return(o||[]).map(f=>({srno:Number(f.srno)||0,title:String(f.showname||""),showtime:String(f.showtime||""),start:u(Number(f.startEpoch)),end:u(Number(f.endEpoch)),desc:String(f.description||"")})).sort((f,p)=>f.start-p.start)}catch{return[]}}',
    'async function Qf(h,r=0){try{let __tz=(Math.floor((Date.now()-new Date().getTimezoneOffset()*6e4)/864e5)-Math.floor(Date.now()/864e5)),__off=r+__tz,o=JSON.parse(await ZL(qL+`v1.3/getepg/get?offset=${__off}&channel_id=${h}&langId=6`)).epg,u=f=>f<1e11?f*1e3:f;return(o||[]).map(f=>({srno:Number(f.srno)||0,title:String(f.showname||""),showtime:String(f.showtime||""),start:u(Number(f.startEpoch)),end:u(Number(f.endEpoch)),desc:String(f.description||""),catchup:!!f.isCatchupAvailable,showId:String(f.showId||""),catchupUrl:String(f.catchupUrl||f.catchup_url||"")})).sort((f,p)=>f.start-p.start)}catch{return[]}}',
  ],
  [
    'resolve with free-channel EPG',
    'async function Ys(h){if(h.url){let u=h.url.split("?")[0].toLowerCase();return{cur:null,nxt:null,play:{url:h.url,dash:h.dash===true||u.slice(-4)===".mpd",license:"",clearKeys:h.clearKeys||{},clearKeyUrl:h.licenseUrl||h.clearKeyUrl||""},at:Date.now()}}let r=await Ri.load(h.id),o=Ri.now(r);return{cur:o,nxt:Ri.next(r),play:await Cu(h,o),at:Date.now()}}',
    "function __luciferFreeEpgKey(ch){try{return(window.__luciferFreeEpg&&typeof window.__luciferFreeEpg.keyFor===\"function\")?String(window.__luciferFreeEpg.keyFor(ch)||\"\"):\"\"}catch(e){return \"\"}}function __luciferEpgId(ch){if(!ch)return \"\";let t=String(ch.tvgId||\"\").trim();if(/^\\d{1,4}$/.test(t))return t;let fk=__luciferFreeEpgKey(ch);if(fk)return fk;let i=String(ch.id||\"\");return /^\\d{1,4}$/.test(i)?i:i}function __luciferHasEpg(ch){let t=__luciferEpgId(ch);return /^\\d{1,4}$/.test(t)||/^fx:/.test(t)}function __luciferGuideChannels(){let out=[],seen={};let add=function(arr){if(!Array.isArray(arr))return;for(let i=0;i<arr.length;i++){let c=arr[i];if(!c||!c.id)continue;if(!__luciferHasEpg(c))continue;let eid=__luciferEpgId(c);let k=c.id+\"|\"+eid;if(seen[k])continue;seen[k]=1;out.push(c)}};try{add(ve.playableChannels())}catch(e){}try{add(ve.freeChannels())}catch(e){}return out}async function Ys(h){window.__luciferEpgCur={id:h&&h.id,at:Date.now()};let __eid=__luciferEpgId(h);if(h.url){let u=h.url.split(\"?\")[0].toLowerCase(),__cur=null,__nxt=null;if(/^\\d{1,4}$/.test(__eid)||/^fx:/.test(__eid)){try{let __l=await Promise.race([Ri.load(__eid,0),new Promise(function(r){setTimeout(function(){r(null)},1400)})]);if(Array.isArray(__l)&&__l.length){__cur=Ri.now(__l)||null;__nxt=Ri.next(__l)||null}}catch(e){}}return{cur:__cur,nxt:__nxt,play:{url:h.url,dash:h.dash===true||u.slice(-4)===\".mpd\",license:\"\",clearKeys:h.clearKeys||{},clearKeyUrl:h.licenseUrl||h.clearKeyUrl||\"\"},at:Date.now()}}let r=await Ri.load(__eid,0),o=Ri.now(r);return{cur:o,nxt:Ri.next(r),play:await Cu(h,o),at:Date.now()}}window.__luciferEpgEngine=Ri;window.__luciferEpgId=__luciferEpgId;window.__luciferGuideChannels=__luciferGuideChannels;",
  ],
  [
    'guide free channels',
    'function ln(){r.update();let Ee=ve.playableChannels();',
    'function ln(){r.update();let Ee=__luciferGuideChannels();',
  ],
  [
    'guide EPG id cache',
    'Sn=o,ui=Ri.cached(De.id,Sn);return ui?(cn.programs=ui,sn(cn)):Ri.load(De.id,Sn).then(at=>{',
    'Sn=o,ui=Ri.cached(__luciferEpgId(De),Sn);return ui?(cn.programs=ui,sn(cn)):Ri.load(__luciferEpgId(De),Sn).then(at=>{',
  ],
  [
    'guide selected program hook',
    'function Tt(Ee,Ne){if(!Ee){',
    'function Tt(Ee,Ne){window.__luciferEpgSel=Ee&&Ne?{channel:Ee,program:Ne}:null;if(!Ee){',
  ],
  [
    'guide day hook',
    'function it(Ee,Ne=!1){let De=Math.max(0,Math.min(w2-1,Ee));De===o&&!Ne||(',
    'function it(Ee,Ne=!1){let De=Math.max(0,Math.min(w2-1,Ee));window.__luciferGuideDay=De;De===o&&!Ne||(',
  ],
  [
    'home guide button for free EPG',
    'y.appendChild(G("div",{class:"hb"},Se,r?qe:null,Je))',
    'y.appendChild(G("div",{class:"hb"},Se,(r||__luciferGuideChannels().length>0)?qe:null,Je))',
  ],
  [
    'home EPG id',
    'Ri.load(q.id).then(B=>{if(o!==q)return;',
    'Ri.load(__luciferEpgId(q)).then(B=>{if(o!==q)return;',
  ],
  [
    'home free EPG note',
    'q.url&&!ve.twinOf(q.id)&&(ge.textContent="Free channel: it has no programme guide."),',
    'q.url&&!ve.twinOf(q.id)&&!__luciferHasEpg(q)&&(ge.textContent="Free channel: it has no programme guide."),',
  ],
  [
    'player guide button visible for free EPG',
    'Ae.style.display=nt.url?"none":""',
    'Ae.style.display=(nt.url&&!__luciferHasEpg(nt))?"none":""',
  ],
]
for (const [label, from, to] of epgPatches) app = replaceOnce(app, from, to, 'epg: ' + label)

// Resolve extensionless stream endpoints (for example /stream?id=...) to the
// final manifest URL through the helper proxy, so relative DASH/HLS URLs resolve
// against the CDN host rather than the redirector.
app = replaceOnce(app,
  'if(h.url){let u=h.url.split("?")[0].toLowerCase(),__cur=null,__nxt=null;',
  'if(h.url){let __rawPlay=h.url;if(h.dash===true&&!/\\.(?:mpd|m3u8|m3u)(?:$|\\?)/i.test(__rawPlay)&&window.__vsResolveFinalUrl){try{let __resolved=await window.__vsResolveFinalUrl(__rawPlay,$f(h));if(__resolved)__rawPlay=__resolved}catch(e){}}let u=__rawPlay.split("?")[0].toLowerCase(),__cur=null,__nxt=null;',
  'free playback redirect resolve')
app = replaceOnce(app,
  'return{cur:__cur,nxt:__nxt,play:{url:h.url,dash:h.dash===true||u.slice(-4)===".mpd",license:"",clearKeys:h.clearKeys||{},clearKeyUrl:h.licenseUrl||h.clearKeyUrl||""},at:Date.now()}}',
  'return{cur:__cur,nxt:__nxt,play:{url:__rawPlay,dash:h.dash===true||u.slice(-4)===".mpd",license:"",clearKeys:h.clearKeys||{},clearKeyUrl:h.licenseUrl||h.clearKeyUrl||""},at:Date.now()}}',
  'free playback redirect url')

// Metadata extensions for Powerful Search filters (VOD marker, country, language).
app = replaceOnce(app,
  'u.push({id:I,name:S,cat:String(T.category||"General").trim()||"General",hd:uF.test(S),logo:String(T.thumbnail||T.logo||""),url:A,ua:"",ref:"",headers:{},keys:{}})',
  'u.push({id:I,name:S,cat:String(T.category||"General").trim()||"General",hd:uF.test(S),logo:String(T.thumbnail||T.logo||""),url:A,ua:"",ref:"",headers:{},keys:{},__vod:!0,__country:String(T.country||T.country_name||""),__language:String(T.language||T.language_name||"")})',
  'json array vod metadata')
app = replaceOnce(app,
  'return{channels:u.map(function(T,S){return{id:T.id,name:T.name,order:S,lang:-(c.indexOf(T.cat)+1),hd:T.hd,logo:T.logo,lg:"",url:T.url,ua:T.ua,ref:T.ref,cat:0,premium:!1,headers:T.headers,clearKeys:T.keys}}),cats:c}',
  'return{channels:u.map(function(T,S){return{id:T.id,name:T.name,order:S,lang:-(c.indexOf(T.cat)+1),hd:T.hd,logo:T.logo,lg:"",url:T.url,ua:T.ua,ref:T.ref,cat:0,premium:!1,headers:T.headers,clearKeys:T.keys,__vod:!0,__country:T.__country||"",__language:T.__language||""}}),cats:c}',
  'json array channel map')
app = replaceOnce(app,
  'r.push({id:b,name:R,cat:O,hd:M>=720,logo:Av(I,"tvg-logo"),lg:Av(I,"tvg-language")||"",url:A,ua:f,ref:p,headers:Object.assign({},__eh,__pp.headers),clearKeys:__ck,licenseUrl:__lk,dash:__mt==="mpd",tvgId:Av(I,"tvg-id")||"",catchup:Av(I,"catchup")||"",catchupDays:parseInt(Av(I,"catchup-days")||"0",10)||0,catchupSource:Av(I,"catchup-source")||""})',
  'r.push({id:b,name:R,cat:O,hd:M>=720,logo:Av(I,"tvg-logo"),lg:Av(I,"tvg-language")||"",url:A,ua:f,ref:p,headers:Object.assign({},__eh,__pp.headers),clearKeys:__ck,licenseUrl:__lk,dash:__mt==="mpd",tvgId:Av(I,"tvg-id")||"",catchup:Av(I,"catchup")||"",catchupDays:parseInt(Av(I,"catchup-days")||"0",10)||0,catchupSource:Av(I,"catchup-source")||"",__country:Av(I,"tvg-country")||"",__language:Av(I,"tvg-language")||""})',
  'm3u country metadata')
app = replaceOnce(app,
  'return{channels:r.map((S,A)=>({id:S.id,name:S.name,order:A,lang:-(y.indexOf(S.cat)+1),hd:S.hd,logo:S.logo,lg:S.lg,url:S.url,ua:S.ua,ref:S.ref,headers:S.headers,clearKeys:S.clearKeys,licenseUrl:S.licenseUrl,dash:S.dash,tvgId:S.tvgId,catchup:S.catchup,catchupDays:S.catchupDays,catchupSource:S.catchupSource,cat:0,premium:!1})),cats:y}}',
  'return{channels:r.map((S,A)=>({id:S.id,name:S.name,order:A,lang:-(y.indexOf(S.cat)+1),hd:S.hd,logo:S.logo,lg:S.lg,url:S.url,ua:S.ua,ref:S.ref,headers:S.headers,clearKeys:S.clearKeys,licenseUrl:S.licenseUrl,dash:S.dash,tvgId:S.tvgId,catchup:S.catchup,catchupDays:S.catchupDays,catchupSource:S.catchupSource,__country:S.__country||"",__language:S.__language||"",cat:0,premium:!1})),cats:y}}',
  'm3u map metadata')


// Non-blocking StreamBox/base feed loading: choose/free channels render as soon
// as the base feed is ready, while slow StreamBox resolver requests time out
// after 12s instead of leaving Home stuck on "Loading your channels?".
app = replaceOnce(app, "async load(h,r){let o=he.playlistUrl,u=ki(o)?o:null,f=u?this.normalUrl():o,p=!!u&&Date.now()-vF(u)>ik,c=!!u&&!this.base,y=!!u&&!this.box;if(this.loading||!h&&this.channels.length&&!p&&!c&&!y)return;this.loading=!0,this.error=\"\",r();let T=Lu(f,h,!0),__msP=u?__MS_SOURCES.map(__s=>Lu(__msUri(__s.id),h,!0)):[],A=await Zf(T),__msR=await Promise.all(__msP.map(Zf));if(he.playlistUrl!==o){this.loading=!1,r();return}let R=\"\";A.ok?this.base=A.value:R=A.reason&&A.reason.message||String(A.reason||\"\");this.sources={};if(u){__MS_SOURCES.forEach((__s,__i)=>{let __q=__msR[__i];if(__q&&__q.ok&&__q.value)this.sources[__s.id]=__q.value;else if(__s.id===\"main-streambox\"&&__q&&!__q.ok)R=R||(__q.reason&&__q.reason.message||String(__q.reason||\"\"))});this.box=this.sources[\"main-streambox\"]||null;if(!this.box&&!this.base)this.error=R||\"Could not load the StreamBox playlist\"}else this.box=null;if(!u&&!A.ok&&!this.base)this.error=R||\"Could not load that playlist\";this.publish(),this.loading=!1,r()}", "async load(h,r){let o=he.playlistUrl,u=ki(o)?o:null,f=u?this.normalUrl():o,p=!!u&&Date.now()-vF(u)>ik,c=!!u&&!this.base,y=!!u&&!this.box;if(this.loading||!h&&this.channels.length&&!p&&!c&&!y)return;this.loading=!0,this.error=\"\";const __tm=(__p,__ms)=>Promise.race([__p,new Promise((_,__rej)=>setTimeout(()=>__rej(new Error(\"Source timed out\")),__ms))]);r();let T=__tm(Lu(f,h,!0),12000),__msP=u?__MS_SOURCES.map(__s=>__tm(Lu(__msUri(__s.id),h,!0),12000)):[],A=await Zf(T);if(he.playlistUrl!==o){this.loading=!1,r();return}let __early=false,R=\"\";if(A.ok&&A.value){this.base=A.value;this.publish();__early=true;r()}else R=A.reason&&A.reason.message||String(A.reason||\"\");let __msR=await Promise.all(__msP.map(Zf));if(he.playlistUrl!==o){this.loading=!1,r();return}this.sources={};if(u){__MS_SOURCES.forEach((__s,__i)=>{let __q=__msR[__i];if(__q&&__q.ok&&__q.value)this.sources[__s.id]=__q.value;else if(__s.id===\"main-streambox\"&&__q&&!__q.ok)R=R||(__q.reason&&__q.reason.message||String(__q.reason||\"\"))});this.box=this.sources[\"main-streambox\"]||null;if(!this.box&&!this.base)this.error=R||\"Could not load the StreamBox playlist\"}else this.box=null;if(!u&&!A.ok&&!this.base)this.error=R||\"Could not load that playlist\";this.publish(),this.loading=!1,r()}", 'streamBox non-blocking load')
app = replaceOnce(app,
  'let T=__tm(Lu(f,h,!0),12000),__msP=u?__MS_SOURCES.map(__s=>__tm(Lu(__msUri(__s.id),h,!0),12000)):[],A=await Zf(T);',
  'let T=__tm(Lu(f,h,!0),20000),__msP=__MS_SOURCES.map(__s=>__tm(Lu(__msUri(__s.id),h,!0),20000)),A=await Zf(T);',
  'load all configured playlist sources')
app = replaceOnce(app,
  'this.sources={};if(u){__MS_SOURCES.forEach',
  'this.sources={};if(__MS_SOURCES.length){__MS_SOURCES.forEach',
  'collect playlist feeds without a main StreamBox gate')
app = replaceOnce(app,
  'if(!this.box&&!this.base)this.error=R||"Could not load the StreamBox playlist"}else this.box=null;if(!u&&!A.ok&&!this.base)this.error=R||"Could not load that playlist";',
  'if(!Object.keys(this.sources).length&&!this.base)this.error=R||"Could not load the playlist sources"}else this.box=null;',
  'playlist source load error handling')

// Top navigation: keep Free TV, HD and Guide together for every profile.
// Free TV stays its own screen (freetv route), Guide opens the Quick Guide
// overlay, and Guide stays visible even without a Jio sign-in so StreamBox /
// Free TV users can open it.
app = replaceOnce(app,
  'function sp(){let h=he.loggedIn,r=[["Home","home"],["Jio TV","jiotv"],["Free TV","freetv"],["HD","hd"],["Guide","guide"],["Favourites","favs"]];return wo.arrange(r.filter(o=>h||o[1]!=="jiotv"&&o[1]!=="guide"),"tabs",o=>o[1])}',
  'function sp(){let h=he.loggedIn,r=[["Home","home"],["Jio TV","jiotv"],["Free TV","freetv"],["HD","hd"],["Guide","guide"],["Favourites","favs"]];return wo.arrange(r.filter(o=>h||o[1]!=="jiotv"),"tabs",o=>o[1])}',
  'top navigation guide tab')

// Settings refresh must not jump upward: keep the scroll container position across
// in-place row redraws (refresh, source add, etc.) while still resetting on tab change.
app = replaceOnce(app,
  'function E(W=!1){let te=!!document.querySelector(".set-main .focus")?',
  'function E(W=!1){let __sm=document.querySelector(".set-main"),__st=__sm?__sm.scrollTop:0,__fl=document.querySelector(".set-main .focus .lb"),__flabel=__fl?__fl.textContent:"",te=!!document.querySelector(".set-main .focus")?',
  'settings scroll save')
app = replaceOnce(app,
  '),te>=0&&H.children[te]&&_t(H.children[te]),W&&_t(b.children[o+1])}',
  '),te>=0&&H.children[te]&&_t(H.children[te]),W&&_t(b.children[o+1]);let __sm2=document.querySelector(".set-main");if(te>=0&&__sm===__sm2&&__sm2&&__st>0)__sm2.scrollTop=__st;try{window.dispatchEvent(new CustomEvent("vs-settings-rebuilt",{detail:{scrollTop:__st,focusLabel:__flabel}}))}catch(e){}}',
  'settings scroll restore')

// HD detection: many StreamBox/M3U feeds omit resolution tags, so derive HD from
// channel names (HD, HD+, FHD, UHD, 4K, 1080p, 720p) as a fallback everywhere.
app = replaceOnce(app,
  'let h=null;__ms.forEach(__x=>{h=XL(h,__x.feed)});if(h){this.channels=h.channels;this.cats=h.cats}',
  'let h=null;__ms.forEach(__x=>{h=XL(h,__x.feed)});if(h){this.channels=h.channels;this.cats=h.cats;for(var __hi=0;__hi<this.channels.length;__hi++){var __hc=this.channels[__hi];if(!__hc.hd&&__vsHdName(__hc.name))__hc.hd=true}}',
  'HD flags from names')
app = replaceOnce(app,
  'uF=/\\b(?:HD|4K)\\b/i',
  'uF=/(?:^|[^a-z0-9])(?:hd[+]?|fhd|uhd|4k|1080p?|720p?)(?:[^a-z0-9]|$)/i',
  'HD regex')
app = replaceOnce(app,
  've.playableChannels().filter(oe=>oe.hd).concat(ve.freeChannels().filter(oe=>oe.hd))',
  've.playableChannels().filter(oe=>oe.hd||__vsHdName(oe.name)).concat(ve.freeChannels().filter(oe=>oe.hd||__vsHdName(oe.name)))',
  'HD tab filter')
app = replaceOnce(app,
  '.filter(nt=>h.list!=="hd"||nt.hd)',
  '.filter(nt=>h.list!=="hd"||nt.hd||__vsHdName(nt.name))',
  'HD player list filter')

// Quick Guide overlay support: channel language/category metadata, a muted
// preview player for non-player backgrounds, and suppress the legacy guide
// preview while the Quick Guide overlay covers it.
app = replaceOnce(app,
  'window.__v={Api:aa,',
  'window.__v={channelMeta:function(ch){var out={lang:"",cat:""};if(!ch)return out;try{if(ch.url){out.cat=Bt.catName(ch.lang)||"";out.lang=String(ch.lg||"").trim()}else{out.lang=(typeof ch.lang==="number"&&Gs[ch.lang])?Gs[ch.lang]:(typeof Sr==="function"?Sr(ch.lang):"");for(var i=0;i<Tr.length;i++){if(String(Tr[i][0])===String(ch.cat)){out.cat=Tr[i][1];break}}if(!out.cat&&ch.cat)out.cat=String(ch.cat)}if(!out.lang&&ch.lg)out.lang=String(ch.lg)}catch(e){}return out},previewPlayer:function(video){return new ko(video,!0)},Api:aa,',
  'quick guide channel meta + preview helper')
app = replaceOnce(app,
  'function dt(Ee){b!==Ee.id&&(',
  'function dt(Ee){if(window.__luciferQuickGuideActive)return;b!==Ee.id&&(',
  'quick guide suppress legacy preview')

if (app === before) { console.error('[tv-web] no changes applied'); process.exit(1) }

fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'app.js'), app)

let theme = fs.readFileSync(path.join(base, 'theme.css'), 'utf8')
theme = theme.replace(/font-size\s*:\s*([0-9.]+)px/g, (m, n) => 'font-size:calc(' + n + 'px * var(--vs-font-scale,1))')
theme = theme.replace(/(^|[;{]\s*)font\s*:\s*([^;{}]+)/g, (m, pre, body) => {
  const scaled = body.replace(/([0-9.]+)px/g, (mm, n) => 'calc(' + n + 'px * var(--vs-font-scale,1))')
  return pre + 'font:' + scaled
})
fs.writeFileSync(path.join(out, 'theme.css'), theme)

const mainSource = SOURCES.find((s) => s.id === 'main-streambox') || SOURCES[0]
const mainUri = mainSource.uri
const legacyTokens = ['fbabcba595c72e25b280e53031447c60', '34f51c41e65bbf879f38321998ab429d', '188140cf39bd8728cfa2f19290218e2b', '8003bfd97ec3d87c8df2280494c3aa26', '255cfab9f98da87dab11a6e0a337279e', 'dbd3d88df5fe1594d5d64afb3b6704be', 'e5431b6490c23efb29dda4133190826c']
const config = `/* desktop bootstrap: first-run StreamBox binding + custom source list */
try {
  var __vsKey = 'lucifer.desktop.sources.v1';
  var __vsDefaults = ${JSON.stringify(SOURCES)};
  var __vsLegacy = ${JSON.stringify(legacyTokens)};
  var __vsUri = function (v) {
    var s = String(v == null ? '' : v).trim();
    var m = /^([0-9a-fA-F]{32})$/.exec(s);
    if (m) return 'streambox://open/' + m[1].toLowerCase();
    m = /^streambox:\\/\\/open\\/([0-9a-fA-F]{32})\\/?$/i.exec(s);
    if (m) return 'streambox://open/' + m[1].toLowerCase();
    if (/^https?:\\/\\/[^\\s]+$/i.test(s) && s.length <= 2048) return s;
    return '';
  };
  var __vsCur = localStorage.getItem('playlist') || '';
  var __vsCurTok = (__vsCur.split('/').pop() || '').toLowerCase();
  var __vsStream = /^streambox:\\/\\/open\\//i.test(__vsCur);
  var __vsCustom = null;
  try {
    var __vsRaw = localStorage.getItem(__vsKey);
    if (__vsRaw != null) {
      var __vsParsed = JSON.parse(__vsRaw);
      if (Array.isArray(__vsParsed)) {
        __vsCustom = [];
        var __vsSeen = {};
        for (var __i = 0; __i < __vsParsed.length; __i++) {
          var __x = __vsParsed[__i];
          if (!__x || typeof __x !== 'object') continue;
          var __id = String(__x.id || '');
          var __uri = __vsUri(__x.uri);
          if (!/^[a-z0-9][a-z0-9-]{0,47}$/i.test(__id) || !__uri || __vsSeen[__id]) continue;
          __vsSeen[__id] = 1;
          __vsCustom.push({ id: __id, name: String(__x.name == null ? '' : __x.name).replace(/\\s+/g, ' ').trim().slice(0, 48) || 'Source', uri: __uri });
        }
      }
    }
  } catch (e) { __vsCustom = null; }
  try {
    if (localStorage.getItem('lucifer.desktop.sources.v3') !== '1') {
      if (__vsCustom && __vsCustom.length) {
        var __vsJio = __vsDefaults[0], __vsAir = null, __vsZee = null;
        for (var __k = 0; __k < __vsDefaults.length; __k++) {
          if (__vsDefaults[__k].id === 'airtel-digital') __vsAir = __vsDefaults[__k];
          if (__vsDefaults[__k].id === 'zee-network') __vsZee = __vsDefaults[__k];
        }
        var __vsHasAir = false, __vsHasZee = false;
        for (var __m = 0; __m < __vsCustom.length; __m++) {
          var __cs = __vsCustom[__m];
          var __ct = (__cs.uri.split('/').pop() || '').toLowerCase();
          if (__cs.id === 'airtel-digital' || (__vsAir && __cs.uri === __vsAir.uri)) __vsHasAir = true;
          if (__cs.id === 'zee-network' || (__vsZee && __cs.uri === __vsZee.uri)) __vsHasZee = true;
          if (__cs.id === 'main-streambox' && __vsLegacy.indexOf(__ct) >= 0) {
            __cs.uri = __vsJio.uri;
            if (__cs.name === 'Main StreamBox') __cs.name = __vsJio.name;
          }
        }
        if (__vsAir && !__vsHasAir) __vsCustom.push({ id: __vsAir.id, name: __vsAir.name, uri: __vsAir.uri });
        if (__vsZee && !__vsHasZee) __vsCustom.push({ id: __vsZee.id, name: __vsZee.name, uri: __vsZee.uri });
        localStorage.setItem(__vsKey, JSON.stringify(__vsCustom));
      }
      localStorage.setItem('lucifer.desktop.sources.v3', '1');
    }
  } catch (e) {}
  try {
    if (localStorage.getItem('lucifer.desktop.sources.v4') !== '1') {
      if (__vsCustom && __vsCustom.length === 1 && __vsCustom[0].id === 'main-streambox') {
        var __vsUriSeen = {}, __vsIdSeen = {};
        for (var __v = 0; __v < __vsCustom.length; __v++) { __vsUriSeen[__vsCustom[__v].uri] = 1; __vsIdSeen[__vsCustom[__v].id] = 1; }
        for (var __d = 0; __d < __vsDefaults.length; __d++) {
          var __def = __vsDefaults[__d];
          if (__vsUriSeen[__def.uri]) continue;
          var __did = __vsIdSeen[__def.id] ? ('src-' + __def.id.replace(/[^a-z0-9-]/gi, '') + '-' + __vsCustom.length) : __def.id;
          while (__vsIdSeen[__did]) __did += 'x';
          __vsCustom.push({ id: __did, name: __def.name, uri: __def.uri });
          __vsUriSeen[__def.uri] = 1; __vsIdSeen[__did] = 1;
        }
        localStorage.setItem(__vsKey, JSON.stringify(__vsCustom));
      }
      localStorage.setItem('lucifer.desktop.sources.v4', '1');
    }
  } catch (e) {}
  try {
    if (localStorage.getItem('lucifer.desktop.sources.v5') !== '1') {
      if (__vsCustom) {
        var __vsPlugUri = {}, __vsPlugId = {};
        for (var __p = 0; __p < __vsCustom.length; __p++) { __vsPlugUri[__vsCustom[__p].uri] = 1; __vsPlugId[__vsCustom[__p].id] = 1; }
        for (var __pd = 0; __pd < __vsDefaults.length; __pd++) {
          var __plug = __vsDefaults[__pd];
          if (!/^plugx-/.test(__plug.id) || __vsPlugUri[__plug.uri] || __vsPlugId[__plug.id]) continue;
          __vsCustom.push({ id: __plug.id, name: __plug.name, uri: __plug.uri });
          __vsPlugUri[__plug.uri] = 1; __vsPlugId[__plug.id] = 1;
        }
        localStorage.setItem(__vsKey, JSON.stringify(__vsCustom));
      }
      localStorage.setItem('lucifer.desktop.sources.v5', '1');
    }
  } catch (e) {}
  try {
    if (localStorage.getItem('lucifer.desktop.sources.v6') !== '1') {
      if (__vsCustom) {
        var __vsOldNames = {
          'plugx-jiotv-ott': 'PlugX JIO TV (OTT/NS)',
          'plugx-jiotv-tivimate': 'PlugX JIO TV (TiviMate)',
          'plugx-stb-ott': 'PlugX JIO STB (OTT/NS)',
          'plugx-stb-tivimate': 'PlugX JIO TV+ STB (TiviMate)'
        };
        var __vsChanged6 = false;
        for (var __u6 = 0; __u6 < __vsCustom.length; __u6++) {
          var __c6 = __vsCustom[__u6];
          for (var __v6 = 0; __v6 < __vsDefaults.length; __v6++) {
            var __d6 = __vsDefaults[__v6];
            if (!/^plugx-/.test(__d6.id) || __c6.id !== __d6.id) continue;
            if (String(__c6.uri).toLowerCase() !== String(__d6.uri).toLowerCase()) break; // user replaced the link: keep it
            var __old6 = __vsOldNames[__d6.id] || '';
            if (__c6.name === __old6 || __c6.name === __d6.name) {
              if (__c6.name !== __d6.name || __c6.uri !== __d6.uri) { __c6.name = __d6.name; __c6.uri = __d6.uri; __vsChanged6 = true; }
            }
            break;
          }
        }
        for (var __n6 = 0; __n6 < __vsDefaults.length; __n6++) {
          var __nd6 = __vsDefaults[__n6];
          if (!/^plugx-/.test(__nd6.id) || __vsOldNames[__nd6.id]) continue; // only newly introduced built-ins
          var __have6 = false;
          for (var __h6 = 0; __h6 < __vsCustom.length; __h6++) {
            if (__vsCustom[__h6].id === __nd6.id || String(__vsCustom[__h6].uri).toLowerCase() === String(__nd6.uri).toLowerCase()) { __have6 = true; break; }
          }
          if (!__have6) {
            var __at6 = -1;
            for (var __p6 = 0; __p6 < __vsCustom.length; __p6++) if (/^plugx-/.test(__vsCustom[__p6].id)) __at6 = __p6;
            __vsCustom.splice(__at6 >= 0 ? __at6 + 1 : __vsCustom.length, 0, { id: __nd6.id, name: __nd6.name, uri: __nd6.uri });
            __vsChanged6 = true;
          }
        }
        if (__vsChanged6) localStorage.setItem(__vsKey, JSON.stringify(__vsCustom));
      }
      localStorage.setItem('lucifer.desktop.sources.v6', '1');
    }
  } catch (e) {}
  try {
    if (localStorage.getItem('lucifer.desktop.sources.v7') !== '1') {
      if (__vsCustom) {
        var __hot7 = null;
        for (var __hd7 = 0; __hd7 < __vsDefaults.length; __hd7++) {
          if (__vsDefaults[__hd7].id === 'plugx-hotstar') { __hot7 = __vsDefaults[__hd7]; break; }
        }
        if (__hot7) {
          var __have7 = false;
          for (var __h7 = 0; __h7 < __vsCustom.length; __h7++) {
            if (__vsCustom[__h7].id === __hot7.id || String(__vsCustom[__h7].uri).toLowerCase() === String(__hot7.uri).toLowerCase()) { __have7 = true; break; }
          }
          if (!__have7) {
            var __at7 = -1;
            for (var __p7 = 0; __p7 < __vsCustom.length; __p7++) if (/^plugx-/.test(__vsCustom[__p7].id)) __at7 = __p7;
            __vsCustom.splice(__at7 >= 0 ? __at7 + 1 : __vsCustom.length, 0, { id: __hot7.id, name: __hot7.name, uri: __hot7.uri });
            localStorage.setItem(__vsKey, JSON.stringify(__vsCustom));
          }
        }
      }
      localStorage.setItem('lucifer.desktop.sources.v7', '1');
    }
  } catch (e) {}
  if (__vsCustom) {
    var __vsMain = null;
    for (var __j = 0; __j < __vsCustom.length; __j++) if (__vsCustom[__j].id === 'main-streambox') __vsMain = __vsCustom[__j];
    if (__vsCustom.length) {
      if (!__vsStream || __vsLegacy.indexOf(__vsCurTok) >= 0) localStorage.setItem('playlist', __vsMain ? __vsMain.uri : __vsCustom[0].uri);
    } else if (__vsStream) {
      var __vsFree = localStorage.getItem('freeBase') || '';
      if (/^https?:\\/\\//i.test(__vsFree)) localStorage.setItem('playlist', __vsFree);
    }
  } else if (!__vsStream || __vsLegacy.indexOf(__vsCurTok) >= 0) {
    localStorage.setItem('playlist', ${JSON.stringify(mainUri)});
  }
  if (!localStorage.getItem('msSource')) localStorage.setItem('msSource', 'all');
} catch (e) {}
`
fs.writeFileSync(path.join(out, 'desktop-config.js'), config)
fs.copyFileSync(path.join(__dirname, '..', 'overlay', 'desktop-overlay.js'), path.join(out, 'desktop-overlay.js'))

let html = fs.readFileSync(path.join(base, 'index.html'), 'utf8')
html = html.replace(/<title>[^<]*<\/title>/, '<title>LUCIFER ASTRAX</title>')
html = html.replace('<script src="app.js"></script>', '<script src="desktop-config.js"></script><script src="desktop-overlay.js"></script><script src="app.js"></script>')
fs.writeFileSync(path.join(out, 'index.html'), html)

console.log('[tv-web] staged patched 0.4.2 web assets; desktop patch v' + pkg.version + '; sources:', SOURCES.length)
