var ksReplaying=true,ksLookupEpoch=0;

/* ===== Kallubi Phase 1 · WhatsOnChain request throttle =====
   - max. 2 parallel requests, >= 350 ms between request starts (WoC free tier ~3 req/s)
   - HTTP 429: up to 4 retries with exponential backoff + jitter (honours Retry-After)
   - sessionStorage cache ONLY for block lookups (/block/height/N, /block/hash/H);
     address and transaction data are never cached. */
var BAL_KEY='kscan-bal';
(function(){
  if(!window.fetch) return;
  var nativeFetch=window.fetch.bind(window);
  var WOC='https://api.whatsonchain.com/';
  var MAX_PAR=2, GAP=350, active=0, lastStart=0, queue=[], timer=null;
  var stats=window.__wocStats={requests:0,ok:0,r429:0,netErr:0,retries:0,cacheHits:0,failed:0,maxActive:0};
  function pump(){
    while(queue.length && active<MAX_PAR){
      var wait=lastStart+GAP-Date.now();
      if(wait>0){ if(!timer) timer=setTimeout(function(){timer=null;pump()},wait); return; }
      var job=queue.shift(); active++; lastStart=Date.now();
      if(active>stats.maxActive) stats.maxActive=active;
      job().then(done,done);
    }
  }
  function done(){ active--; pump(); }
  function schedule(fn,signal){
    /* R11: a request aborted while still waiting in the throttle queue leaves the queue at once
       (no slot, no 350 ms gap), so a network switch is not delayed by the discarded requests */
    return new Promise(function(res,rej){
      var job=function(){ return fn().then(res,function(e){rej(e)}); };
      if(signal){
        if(signal.aborted){ rej(signal.reason||new DOMException('Aborted','AbortError')); return; }
        signal.addEventListener('abort',function(){ var i=queue.indexOf(job); if(i>=0){ queue.splice(i,1); rej(signal.reason||new DOMException('Aborted','AbortError')); } },{once:true});
      }
      queue.push(job); pump(); });
  }
  function sleep(ms,signal){return new Promise(function(resolve,reject){var id;function abort(){clearTimeout(id);reject(signal.reason||new Error('Timeout'))}id=setTimeout(function(){if(signal)signal.removeEventListener('abort',abort);resolve()},ms);if(signal){if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true})}})}
  var CACHE_RE=/^https:\/\/api\.whatsonchain\.com\/v1\/bsv\/(main|test)\/block\/(height\/\d{1,8}|hash\/[0-9a-f]{64})$/;
  function cacheGet(url,withSrc){
    try{
      var raw=sessionStorage.getItem('kwoc:'+url); if(!raw) return null;
      var o=JSON.parse(raw);
      if(!o.deep && Date.now()-o.t>120000){ sessionStorage.removeItem('kwoc:'+url); return null; }
      return withSrc?{body:o.body,src:o.src||'fallback'}:o.body;
    }catch(e){ return null; }
  }
  function cachePut(url,body,src){
    if(body.length>400000) return;
    var deep=false;
    try{ var j=JSON.parse(body); deep=Number(j&&j.confirmations)>=3; }catch(e){ return; }
    var v=JSON.stringify({t:Date.now(),deep:deep,body:body,src:src||'fallback'});
    try{ sessionStorage.setItem('kwoc:'+url,v); }
    catch(e){
      try{ Object.keys(sessionStorage).forEach(function(k){ if(k.indexOf('kwoc:')===0) sessionStorage.removeItem(k); });
           sessionStorage.setItem('kwoc:'+url,v); }catch(e2){}
    }
  }
  async function wocFetch(url,init){
    init=Object.assign({},init||{});if(!init.signal&&typeof AbortSignal.timeout==='function')init.signal=AbortSignal.timeout(12000);
    var method=(init&&init.method||'GET').toUpperCase();
    var cacheable=method==='GET' && CACHE_RE.test(url);
    if(cacheable){
      var hit=cacheGet(url);
      if(hit!==null){ stats.cacheHits++; return new Response(hit,{status:200,headers:{'Content-Type':'application/json','X-Kallubi-Source':'fallback'}}); }
    }
    var res;
    for(var i=0;i<5;i++){
      stats.requests++;
      try{ res=await schedule(function(){ return nativeFetch(url,init); },init.signal); }
      catch(err){
        /* WoC/Cloudflare 429 pages carry no CORS header, so the browser reports them as a network error */
        stats.netErr=(stats.netErr||0)+1;
        if(init.signal&&init.signal.aborted)throw err;
        if(i>=3) throw err;
        stats.retries++; await sleep(Math.min(8000,1000*Math.pow(2,i))+Math.floor(Math.random()*400),init.signal); continue;
      }
      if(res.status!==429) break;
      stats.r429++;
      if(i===4){ stats.failed++; return res; }
      stats.retries++;
      var ra=parseFloat(res.headers.get('Retry-After'));
      var ms=(isFinite(ra)&&ra>0)?Math.min(ra*1000,10000):Math.min(8000,1000*Math.pow(2,i))+Math.floor(Math.random()*400);
      await sleep(ms,init.signal);
    }
    if(res.ok){
      stats.ok++;
      if(cacheable){ try{ var txt=await res.clone().text(); cachePut(url,txt); }catch(e){} }
    }
    return res;
  }
  /* ===== Explorer stage 1 · Kallubi node first =====
     Mainnet tx / raw hex / bulk tx / block / chain tip / mempool requests go to the Kallubi node's read-only API first.
     Address data, testnet and anything else keep the old path. Any node problem (offline, timeout, 4xx/5xx, bad or
     mismatching data) silently falls back to the old path, so a lookup never fails just because the node is down.
     After 3 node failures in a row the node is skipped for 60 s (then tried again). */
  var NODE_API='https://node.kallubi-bsv-explorer.de/v1/bsv/main/';
  var MAIN=WOC+'v1/bsv/main/';
  var NODE_RE=/^(chain\/info|mempool\/info|tx\/([0-9a-f]{64})(\/hex)?|txs|block\/height\/(\d{1,8})|block\/hash\/([0-9a-f]{64}))$/;
  var NODE_TIMEOUT=6000, nodeFails=0, nodeSkipUntil=0;
  var src=window.__kxSource={node:0,fallback:0,cache:0,last:null,lastErr:null};
  function hexBytes(h){var a=new Uint8Array(h.length/2);for(var i=0;i<a.length;i++)a[i]=parseInt(h.substr(i*2,2),16);return a}
  async function txidOfHex(h){ /* double SHA-256, byte-reversed = txid */
    var d1=await crypto.subtle.digest('SHA-256',hexBytes(h)),d2=new Uint8Array(await crypto.subtle.digest('SHA-256',d1));
    var o='';for(var i=d2.length-1;i>=0;i--)o+=(d2[i]<16?'0':'')+d2[i].toString(16);return o}
  /* returns true only if the node answer is complete and belongs to exactly what was asked */
  async function nodeAnswerOk(m,txt,reqBody){
    if(m.addr) return window.__kxAddrAnswerOk(m.addr,txt);
    if(m[3]){ return /^(?:[0-9a-f]{2}){60,}$/.test(txt) && (!(crypto&&crypto.subtle) || await txidOfHex(txt)===m[2]); }
    var j=JSON.parse(txt);
    if(m[1]==='chain/info') return !!j && j.chain==='main' && Number.isInteger(j.blocks) && j.blocks>0;
    if(m[1]==='mempool/info') return !!j && Number.isFinite(j.size);
    if(m[2]) return !!j && j.txid===m[2] && Array.isArray(j.vin) && Array.isArray(j.vout);
    if(m[1]==='txs'){ var want=[];try{want=JSON.parse(reqBody).txids||[]}catch(e){}
      return Array.isArray(j) && j.length>0 && j.every(function(x){return x&&typeof x.txid==='string'&&want.indexOf(x.txid)!==-1}); }
    if(!j || !/^[0-9a-f]{64}$/.test(j.hash||'') || j.txlist==='omitted' || !Array.isArray(j.tx)) return false;
    if(m[4]!=null) return j.height===Number(m[4]);
    return j.hash===m[5];
  }
  function nodeFailed(why){ nodeFails++; src.lastErr=why; if(nodeFails>=3){ nodeSkipUntil=Date.now()+60000; nodeFails=0; } }
  async function viaFallback(url,init){ src.fallback++; src.last='fallback'; return wocFetch(url,init); }
  async function nodeFirst(url,init,m){
    init=init||{};
    var method=(init.method||'GET').toUpperCase(), outer=init.signal;
    if(outer&&outer.aborted) throw (outer.reason||new DOMException('Aborted','AbortError'));
    var isBlock=method==='GET' && (m[4]!=null||m[5]!=null);
    if(isBlock){ var hit=cacheGet(url,true); if(hit){ src.cache++; src.last=hit.src; return new Response(hit.body,{status:200,headers:{'Content-Type':'application/json','X-Kallubi-Source':hit.src}}); } }
    if(Date.now()<nodeSkipUntil) return viaFallback(url,init);
    var ctl=new AbortController(), tm=setTimeout(function(){ctl.abort()},NODE_TIMEOUT), onAbort=function(){ctl.abort()};
    if(outer) outer.addEventListener('abort',onAbort,{once:true});
    try{
      var r=await nativeFetch(NODE_API+url.slice(MAIN.length),{method:method,body:method==='POST'?init.body:undefined,
        headers:method==='POST'?{'Content-Type':'application/json'}:undefined,signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
      if(r.ok){
        var txt=await r.text(), ok=false, incomplete=false; try{ if(m.addr){ var an=window.__kxAddrNormalize(m.addr,txt); ok=an.ok; incomplete=an.incomplete; if(ok) txt=an.text; } else ok=await nodeAnswerOk(m,txt,init.body); }catch(e){ ok=false; }
        if(ok){ nodeFails=0; src.node++; src.last='node'; if(isBlock) cachePut(url,txt,'node');
          var hd={'Content-Type':m[3]?'text/plain':'application/json','X-Kallubi-Source':'node'}; if(m.addr==='history' && an && an.next) hd['X-Kallubi-Next']=an.next;
          return new Response(txt,{status:200,headers:hd}); }
        if(incomplete) src.lastErr='partial'; else nodeFailed('bad-answer');   /* page-limited address answer: old path answers, node not penalized */
      } else if(r.status===404 && m[4]==null && m[5]==null){ src.lastErr='404'; }   /* tx not on node (yet): ask old path, no penalty */
      else nodeFailed('http-'+r.status);
    }catch(e){ if(outer&&outer.aborted) throw e; nodeFailed(ctl.signal.aborted?'timeout':'network'); }
    finally{ clearTimeout(tm); if(outer) outer.removeEventListener('abort',onAbort); }
    return viaFallback(url,init);
  }
  /* c18: own address index, behind a flag (flags.js: addressIndex=true since the address index is live).
     When on: address balance/history/unspent ask the Kallubi node first, answers are validated, WhatsOnChain stays the fallback. */
  var ADDR_RE=/^address\/([123mn][1-9A-HJ-NP-Za-km-z]{24,39})\/(balance|history|unspent)$/;
  function addrIndexOn(){ try{ return !!(window.KALLUBI_FLAGS&&window.KALLUBI_FLAGS.addressIndex===true); }catch(e){ return false; } }
  /* Address answers of the Kallubi node come in two shapes and are normalized to the flat lists the page already reads:
       history: [{tx_hash,height}] (flat) or {unconfirmed:[..],confirmed:[..],next?}  ->  unconfirmed first (height 0), then confirmed
       unspent: [{tx_hash,tx_pos,value,height}] (flat) or {unspent:[{txid,vout,value,height,spentInMempool}],truncated?}  ->  mempool-spent outputs dropped
     A page-limited answer (history 'next', unspent 'truncated') is never shown as if complete: it counts as incomplete and the
     old path (WhatsOnChain) answers instead, without penalty for the node. Returns {ok,incomplete,text}; text = normalized JSON. */
  var HEX64=/^[0-9a-f]{64}$/;
  var KX_NEXT_RE=/^\d{1,9}:[0-9a-f]{64}:\d{1,9}$/;
  function addrHistItem(x,unconf){
    if(!x||typeof x!=='object') return null;
    var h=x.tx_hash||x.txid; if(!HEX64.test(String(h||''))) return null;
    var ht=unconf?0:(x.height==null?0:Number(x.height)); if(!Number.isInteger(ht)||ht<0) return null;
    var o={}; for(var k in x){ if(Object.prototype.hasOwnProperty.call(x,k)) o[k]=x[k]; }
    delete o.txid; o.tx_hash=h; o.height=ht; return o;
  }
  function addrUtxoItem(x){
    if(!x||typeof x!=='object') return null;
    var h=x.tx_hash||x.txid, pos=x.tx_pos!=null?x.tx_pos:x.vout, v=Number(x.value), ht=Number(x.height||0);
    if(!HEX64.test(String(h||''))||!Number.isInteger(Number(pos))||Number(pos)<0||!Number.isFinite(v)||v<0||!Number.isInteger(ht)||ht<0) return null;
    return {tx_hash:h,tx_pos:Number(pos),value:v,height:ht};
  }
  window.__kxAddrNormalize=function(kind,txt){
    var bad={ok:false,incomplete:false,text:null}, j; try{ j=JSON.parse(txt); }catch(e){ return bad; }
    if(!j || typeof j!=='object') return bad;
    if(kind==='balance'){
      if(Array.isArray(j) || !Number.isFinite(Number(j.confirmed)) || !Number.isFinite(Number(j.unconfirmed))) return bad;
      return {ok:true,incomplete:false,text:txt};
    }
    var list=[], out=[], i, it, histNext=null;
    if(kind==='history'){
      if(Array.isArray(j)) list=j.map(function(x){ return addrHistItem(x,false); });
      else if(Array.isArray(j.confirmed) && (j.unconfirmed==null || Array.isArray(j.unconfirmed))){
        /* pager1313: a page-limited history (next) is shown as the first page; "load more" fetches ?before=<next> from the own index */
        if(j.next!=null && !(typeof j.next==='string' && KX_NEXT_RE.test(j.next))) return bad;
        histNext=j.next||null;
        list=(j.unconfirmed||[]).map(function(x){ return addrHistItem(x,true); }).concat(j.confirmed.map(function(x){ return addrHistItem(x,false); }));
      } else return bad;
      if(list.length>100000) return bad;
      for(i=0;i<list.length;i++){ if(!list[i]) return bad; }
      return {ok:true,incomplete:false,text:JSON.stringify(list),next:histNext};
    }
    if(kind==='unspent'){
      if(Array.isArray(j)) list=j;
      else if(Array.isArray(j.unspent)){ if(j.truncated) return {ok:false,incomplete:true,text:null}; list=j.unspent; }
      else return bad;
      if(list.length>100000) return bad;
      for(i=0;i<list.length;i++){ it=list[i]; if(it && it.spentInMempool===true) continue; it=addrUtxoItem(it); if(!it) return bad; out.push(it); }
      return {ok:true,incomplete:false,text:JSON.stringify(out)};
    }
    return bad;
  };
  window.__kxAddrAnswerOk=function(kind,txt){ return window.__kxAddrNormalize(kind,txt).ok; };
  window.__kxNodeApi=NODE_API;
  window.fetch=function(input,init){
    var url=typeof input==='string'?input:(input&&input.url)||'';
    if(typeof input==='string' && url.indexOf(MAIN)===0 && window.KALLUBI_NODE_LOOKUPS!==false){
      var m=url.slice(MAIN.length).match(NODE_RE);
      var meth=((init&&init.method)||'GET').toUpperCase();
      if(m && ((meth==='GET' && m[1]!=='txs') || (meth==='POST' && m[1]==='txs'))) return nodeFirst(url,init,m);
      if(meth==='GET' && addrIndexOn()){ var am=url.slice(MAIN.length).match(ADDR_RE); if(am){ var mm=[]; mm.addr=am[2]; return nodeFirst(url,init,mm); } }
    }
    if(typeof input==='string' && url.indexOf(WOC)===0) return wocFetch(url,init);
    return nativeFetch(input,init);
  };
})();
/* data source of a lookup response: 'node' | 'fallback' (old path) */
function kxSrcOf(res){try{var s=res&&res.headers&&res.headers.get('X-Kallubi-Source');return s==='node'?'node':'fallback'}catch(e){return 'fallback'}}
var kxCurSrc=null;
function kxSrcChip(){if(network!=='main'||!kxCurSrc)return '';var n=kxCurSrc==='node';
  return '<span class="chip '+(n?'ok':'')+' k-src" data-src="'+kxCurSrc+'" title="'+escapeHtml(t(n?'srcNodeTip':'srcFbTip'))+'">'+escapeHtml(t(n?'srcNode':'srcFb'))+'</span>'}

/* ---- vendored: qrcode-generator 1.4.4 (MIT, Kazuhiko Arase) ---- */
// Copyright (c) 2009 Kazuhiko Arase
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
var qrcode=function(){var t=function(t,r){var e=t,n=g[r],o=null,i=0,a=null,u=[],f={},c=function(t,r){o=function(t){for(var r=new Array(t),e=0;e<t;e+=1){r[e]=new Array(t);for(var n=0;n<t;n+=1)r[e][n]=null}return r}(i=4*e+17),l(0,0),l(i-7,0),l(0,i-7),s(),h(),d(t,r),e>=7&&v(t),null==a&&(a=p(e,n,u)),w(a,r)},l=function(t,r){for(var e=-1;e<=7;e+=1)if(!(t+e<=-1||i<=t+e))for(var n=-1;n<=7;n+=1)r+n<=-1||i<=r+n||(o[t+e][r+n]=0<=e&&e<=6&&(0==n||6==n)||0<=n&&n<=6&&(0==e||6==e)||2<=e&&e<=4&&2<=n&&n<=4)},h=function(){for(var t=8;t<i-8;t+=1)null==o[t][6]&&(o[t][6]=t%2==0);for(var r=8;r<i-8;r+=1)null==o[6][r]&&(o[6][r]=r%2==0)},s=function(){for(var t=B.getPatternPosition(e),r=0;r<t.length;r+=1)for(var n=0;n<t.length;n+=1){var i=t[r],a=t[n];if(null==o[i][a])for(var u=-2;u<=2;u+=1)for(var f=-2;f<=2;f+=1)o[i+u][a+f]=-2==u||2==u||-2==f||2==f||0==u&&0==f}},v=function(t){for(var r=B.getBCHTypeNumber(e),n=0;n<18;n+=1){var a=!t&&1==(r>>n&1);o[Math.floor(n/3)][n%3+i-8-3]=a}for(n=0;n<18;n+=1){a=!t&&1==(r>>n&1);o[n%3+i-8-3][Math.floor(n/3)]=a}},d=function(t,r){for(var e=n<<3|r,a=B.getBCHTypeInfo(e),u=0;u<15;u+=1){var f=!t&&1==(a>>u&1);u<6?o[u][8]=f:u<8?o[u+1][8]=f:o[i-15+u][8]=f}for(u=0;u<15;u+=1){f=!t&&1==(a>>u&1);u<8?o[8][i-u-1]=f:u<9?o[8][15-u-1+1]=f:o[8][15-u-1]=f}o[i-8][8]=!t},w=function(t,r){for(var e=-1,n=i-1,a=7,u=0,f=B.getMaskFunction(r),c=i-1;c>0;c-=2)for(6==c&&(c-=1);;){for(var g=0;g<2;g+=1)if(null==o[n][c-g]){var l=!1;u<t.length&&(l=1==(t[u]>>>a&1)),f(n,c-g)&&(l=!l),o[n][c-g]=l,-1==(a-=1)&&(u+=1,a=7)}if((n+=e)<0||i<=n){n-=e,e=-e;break}}},p=function(t,r,e){for(var n=A.getRSBlocks(t,r),o=b(),i=0;i<e.length;i+=1){var a=e[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var u=0;for(i=0;i<n.length;i+=1)u+=n[i].dataCount;if(o.getLengthInBits()>8*u)throw"code length overflow. ("+o.getLengthInBits()+">"+8*u+")";for(o.getLengthInBits()+4<=8*u&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=8*u||(o.put(236,8),o.getLengthInBits()>=8*u));)o.put(17,8);return function(t,r){for(var e=0,n=0,o=0,i=new Array(r.length),a=new Array(r.length),u=0;u<r.length;u+=1){var f=r[u].dataCount,c=r[u].totalCount-f;n=Math.max(n,f),o=Math.max(o,c),i[u]=new Array(f);for(var g=0;g<i[u].length;g+=1)i[u][g]=255&t.getBuffer()[g+e];e+=f;var l=B.getErrorCorrectPolynomial(c),h=k(i[u],l.getLength()-1).mod(l);for(a[u]=new Array(l.getLength()-1),g=0;g<a[u].length;g+=1){var s=g+h.getLength()-a[u].length;a[u][g]=s>=0?h.getAt(s):0}}var v=0;for(g=0;g<r.length;g+=1)v+=r[g].totalCount;var d=new Array(v),w=0;for(g=0;g<n;g+=1)for(u=0;u<r.length;u+=1)g<i[u].length&&(d[w]=i[u][g],w+=1);for(g=0;g<o;g+=1)for(u=0;u<r.length;u+=1)g<a[u].length&&(d[w]=a[u][g],w+=1);return d}(o,n)};f.addData=function(t,r){var e=null;switch(r=r||"Byte"){case"Numeric":e=M(t);break;case"Alphanumeric":e=x(t);break;case"Byte":e=m(t);break;case"Kanji":e=L(t);break;default:throw"mode:"+r}u.push(e),a=null},f.isDark=function(t,r){if(t<0||i<=t||r<0||i<=r)throw t+","+r;return o[t][r]},f.getModuleCount=function(){return i},f.make=function(){if(e<1){for(var t=1;t<40;t++){for(var r=A.getRSBlocks(t,n),o=b(),i=0;i<u.length;i++){var a=u[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var g=0;for(i=0;i<r.length;i++)g+=r[i].dataCount;if(o.getLengthInBits()<=8*g)break}e=t}c(!1,function(){for(var t=0,r=0,e=0;e<8;e+=1){c(!0,e);var n=B.getLostPoint(f);(0==e||t>n)&&(t=n,r=e)}return r}())},f.createTableTag=function(t,r){t=t||2;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+(r=void 0===r?4*t:r)+"px;",e+='">',e+="<tbody>";for(var n=0;n<f.getModuleCount();n+=1){e+="<tr>";for(var o=0;o<f.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+t+"px;",e+=" height: "+t+"px;",e+=" background-color: ",e+=f.isDark(n,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>"},f.createSvgTag=function(t,r,e,n){var o={};"object"==typeof arguments[0]&&(t=(o=arguments[0]).cellSize,r=o.margin,e=o.alt,n=o.title),t=t||2,r=void 0===r?4*t:r,(e="string"==typeof e?{text:e}:e||{}).text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,(n="string"==typeof n?{text:n}:n||{}).text=n.text||null,n.id=n.text?n.id||"qrcode-title":null;var i,a,u,c,g=f.getModuleCount()*t+2*r,l="";for(c="l"+t+",0 0,"+t+" -"+t+",0 0,-"+t+"z ",l+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',l+=o.scalable?"":' width="'+g+'px" height="'+g+'px"',l+=' viewBox="0 0 '+g+" "+g+'" ',l+=' preserveAspectRatio="xMinYMin meet"',l+=n.text||e.text?' role="img" aria-labelledby="'+y([n.id,e.id].join(" ").trim())+'"':"",l+=">",l+=n.text?'<title id="'+y(n.id)+'">'+y(n.text)+"</title>":"",l+=e.text?'<description id="'+y(e.id)+'">'+y(e.text)+"</description>":"",l+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',l+='<path d="',a=0;a<f.getModuleCount();a+=1)for(u=a*t+r,i=0;i<f.getModuleCount();i+=1)f.isDark(a,i)&&(l+="M"+(i*t+r)+","+u+c);return l+='" stroke="transparent" fill="black"/>',l+="</svg>"},f.createDataURL=function(t,r){t=t||2,r=void 0===r?4*t:r;var e=f.getModuleCount()*t+2*r,n=r,o=e-r;return I(e,e,function(r,e){if(n<=r&&r<o&&n<=e&&e<o){var i=Math.floor((r-n)/t),a=Math.floor((e-n)/t);return f.isDark(a,i)?0:1}return 1})},f.createImgTag=function(t,r,e){t=t||2,r=void 0===r?4*t:r;var n=f.getModuleCount()*t+2*r,o="";return o+="<img",o+=' src="',o+=f.createDataURL(t,r),o+='"',o+=' width="',o+=n,o+='"',o+=' height="',o+=n,o+='"',e&&(o+=' alt="',o+=y(e),o+='"'),o+="/>"};var y=function(t){for(var r="",e=0;e<t.length;e+=1){var n=t.charAt(e);switch(n){case"<":r+="&lt;";break;case">":r+="&gt;";break;case"&":r+="&amp;";break;case'"':r+="&quot;";break;default:r+=n}}return r};return f.createASCII=function(t,r){if((t=t||1)<2)return function(t){t=void 0===t?2:t;var r,e,n,o,i,a=1*f.getModuleCount()+2*t,u=t,c=a-t,g={"██":"█","█ ":"▀"," █":"▄","  ":" "},l={"██":"▀","█ ":"▀"," █":" ","  ":" "},h="";for(r=0;r<a;r+=2){for(n=Math.floor((r-u)/1),o=Math.floor((r+1-u)/1),e=0;e<a;e+=1)i="█",u<=e&&e<c&&u<=r&&r<c&&f.isDark(n,Math.floor((e-u)/1))&&(i=" "),u<=e&&e<c&&u<=r+1&&r+1<c&&f.isDark(o,Math.floor((e-u)/1))?i+=" ":i+="█",h+=t<1&&r+1>=c?l[i]:g[i];h+="\n"}return a%2&&t>0?h.substring(0,h.length-a-1)+Array(a+1).join("▀"):h.substring(0,h.length-1)}(r);t-=1,r=void 0===r?2*t:r;var e,n,o,i,a=f.getModuleCount()*t+2*r,u=r,c=a-r,g=Array(t+1).join("██"),l=Array(t+1).join("  "),h="",s="";for(e=0;e<a;e+=1){for(o=Math.floor((e-u)/t),s="",n=0;n<a;n+=1)i=1,u<=n&&n<c&&u<=e&&e<c&&f.isDark(o,Math.floor((n-u)/t))&&(i=0),s+=i?g:l;for(o=0;o<t;o+=1)h+=s+"\n"}return h.substring(0,h.length-1)},f.renderTo2dContext=function(t,r){r=r||2;for(var e=f.getModuleCount(),n=0;n<e;n++)for(var o=0;o<e;o++)t.fillStyle=f.isDark(n,o)?"black":"white",t.fillRect(n*r,o*r,r,r)},f};t.stringToBytes=(t.stringToBytesFuncs={default:function(t){for(var r=[],e=0;e<t.length;e+=1){var n=t.charCodeAt(e);r.push(255&n)}return r}}).default,t.createStringToBytes=function(t,r){var e=function(){for(var e=S(t),n=function(){var t=e.read();if(-1==t)throw"eof";return t},o=0,i={};;){var a=e.read();if(-1==a)break;var u=n(),f=n()<<8|n();i[String.fromCharCode(a<<8|u)]=f,o+=1}if(o!=r)throw o+" != "+r;return i}(),n="?".charCodeAt(0);return function(t){for(var r=[],o=0;o<t.length;o+=1){var i=t.charCodeAt(o);if(i<128)r.push(i);else{var a=e[t.charAt(o)];"number"==typeof a?(255&a)==a?r.push(a):(r.push(a>>>8),r.push(255&a)):r.push(n)}}return r}};var r,e,n,o,i,a=1,u=2,f=4,c=8,g={L:1,M:0,Q:3,H:2},l=0,h=1,s=2,v=3,d=4,w=5,p=6,y=7,B=(r=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],e=1335,n=7973,i=function(t){for(var r=0;0!=t;)r+=1,t>>>=1;return r},(o={}).getBCHTypeInfo=function(t){for(var r=t<<10;i(r)-i(e)>=0;)r^=e<<i(r)-i(e);return 21522^(t<<10|r)},o.getBCHTypeNumber=function(t){for(var r=t<<12;i(r)-i(n)>=0;)r^=n<<i(r)-i(n);return t<<12|r},o.getPatternPosition=function(t){return r[t-1]},o.getMaskFunction=function(t){switch(t){case l:return function(t,r){return(t+r)%2==0};case h:return function(t,r){return t%2==0};case s:return function(t,r){return r%3==0};case v:return function(t,r){return(t+r)%3==0};case d:return function(t,r){return(Math.floor(t/2)+Math.floor(r/3))%2==0};case w:return function(t,r){return t*r%2+t*r%3==0};case p:return function(t,r){return(t*r%2+t*r%3)%2==0};case y:return function(t,r){return(t*r%3+(t+r)%2)%2==0};default:throw"bad maskPattern:"+t}},o.getErrorCorrectPolynomial=function(t){for(var r=k([1],0),e=0;e<t;e+=1)r=r.multiply(k([1,C.gexp(e)],0));return r},o.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case a:return 10;case u:return 9;case f:case c:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case a:return 12;case u:return 11;case f:return 16;case c:return 10;default:throw"mode:"+t}else{if(!(r<41))throw"type:"+r;switch(t){case a:return 14;case u:return 13;case f:return 16;case c:return 12;default:throw"mode:"+t}}},o.getLostPoint=function(t){for(var r=t.getModuleCount(),e=0,n=0;n<r;n+=1)for(var o=0;o<r;o+=1){for(var i=0,a=t.isDark(n,o),u=-1;u<=1;u+=1)if(!(n+u<0||r<=n+u))for(var f=-1;f<=1;f+=1)o+f<0||r<=o+f||0==u&&0==f||a==t.isDark(n+u,o+f)&&(i+=1);i>5&&(e+=3+i-5)}for(n=0;n<r-1;n+=1)for(o=0;o<r-1;o+=1){var c=0;t.isDark(n,o)&&(c+=1),t.isDark(n+1,o)&&(c+=1),t.isDark(n,o+1)&&(c+=1),t.isDark(n+1,o+1)&&(c+=1),0!=c&&4!=c||(e+=3)}for(n=0;n<r;n+=1)for(o=0;o<r-6;o+=1)t.isDark(n,o)&&!t.isDark(n,o+1)&&t.isDark(n,o+2)&&t.isDark(n,o+3)&&t.isDark(n,o+4)&&!t.isDark(n,o+5)&&t.isDark(n,o+6)&&(e+=40);for(o=0;o<r;o+=1)for(n=0;n<r-6;n+=1)t.isDark(n,o)&&!t.isDark(n+1,o)&&t.isDark(n+2,o)&&t.isDark(n+3,o)&&t.isDark(n+4,o)&&!t.isDark(n+5,o)&&t.isDark(n+6,o)&&(e+=40);var g=0;for(o=0;o<r;o+=1)for(n=0;n<r;n+=1)t.isDark(n,o)&&(g+=1);return e+=Math.abs(100*g/r/r-50)/5*10},o),C=function(){for(var t=new Array(256),r=new Array(256),e=0;e<8;e+=1)t[e]=1<<e;for(e=8;e<256;e+=1)t[e]=t[e-4]^t[e-5]^t[e-6]^t[e-8];for(e=0;e<255;e+=1)r[t[e]]=e;var n={glog:function(t){if(t<1)throw"glog("+t+")";return r[t]},gexp:function(r){for(;r<0;)r+=255;for(;r>=256;)r-=255;return t[r]}};return n}();function k(t,r){if(void 0===t.length)throw t.length+"/"+r;var e=function(){for(var e=0;e<t.length&&0==t[e];)e+=1;for(var n=new Array(t.length-e+r),o=0;o<t.length-e;o+=1)n[o]=t[o+e];return n}(),n={getAt:function(t){return e[t]},getLength:function(){return e.length},multiply:function(t){for(var r=new Array(n.getLength()+t.getLength()-1),e=0;e<n.getLength();e+=1)for(var o=0;o<t.getLength();o+=1)r[e+o]^=C.gexp(C.glog(n.getAt(e))+C.glog(t.getAt(o)));return k(r,0)},mod:function(t){if(n.getLength()-t.getLength()<0)return n;for(var r=C.glog(n.getAt(0))-C.glog(t.getAt(0)),e=new Array(n.getLength()),o=0;o<n.getLength();o+=1)e[o]=n.getAt(o);for(o=0;o<t.getLength();o+=1)e[o]^=C.gexp(C.glog(t.getAt(o))+r);return k(e,0).mod(t)}};return n}var A=function(){var t=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],r=function(t,r){var e={};return e.totalCount=t,e.dataCount=r,e},e={};return e.getRSBlocks=function(e,n){var o=function(r,e){switch(e){case g.L:return t[4*(r-1)+0];case g.M:return t[4*(r-1)+1];case g.Q:return t[4*(r-1)+2];case g.H:return t[4*(r-1)+3];default:return}}(e,n);if(void 0===o)throw"bad rs block @ typeNumber:"+e+"/errorCorrectionLevel:"+n;for(var i=o.length/3,a=[],u=0;u<i;u+=1)for(var f=o[3*u+0],c=o[3*u+1],l=o[3*u+2],h=0;h<f;h+=1)a.push(r(c,l));return a},e}(),b=function(){var t=[],r=0,e={getBuffer:function(){return t},getAt:function(r){var e=Math.floor(r/8);return 1==(t[e]>>>7-r%8&1)},put:function(t,r){for(var n=0;n<r;n+=1)e.putBit(1==(t>>>r-n-1&1))},getLengthInBits:function(){return r},putBit:function(e){var n=Math.floor(r/8);t.length<=n&&t.push(0),e&&(t[n]|=128>>>r%8),r+=1}};return e},M=function(t){var r=a,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+2<r.length;)t.put(o(r.substring(n,n+3)),10),n+=3;n<r.length&&(r.length-n==1?t.put(o(r.substring(n,n+1)),4):r.length-n==2&&t.put(o(r.substring(n,n+2)),7))}},o=function(t){for(var r=0,e=0;e<t.length;e+=1)r=10*r+i(t.charAt(e));return r},i=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);throw"illegal char :"+t};return n},x=function(t){var r=u,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+1<r.length;)t.put(45*o(r.charAt(n))+o(r.charAt(n+1)),11),n+=2;n<r.length&&t.put(o(r.charAt(n)),6)}},o=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);if("A"<=t&&t<="Z")return t.charCodeAt(0)-"A".charCodeAt(0)+10;switch(t){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+t}};return n},m=function(r){var e=f,n=t.stringToBytes(r),o={getMode:function(){return e},getLength:function(t){return n.length},write:function(t){for(var r=0;r<n.length;r+=1)t.put(n[r],8)}};return o},L=function(r){var e=c,n=t.stringToBytesFuncs.SJIS;if(!n)throw"sjis not supported.";!function(){var t=n("友");if(2!=t.length||38726!=(t[0]<<8|t[1]))throw"sjis not supported."}();var o=n(r),i={getMode:function(){return e},getLength:function(t){return~~(o.length/2)},write:function(t){for(var r=o,e=0;e+1<r.length;){var n=(255&r[e])<<8|255&r[e+1];if(33088<=n&&n<=40956)n-=33088;else{if(!(57408<=n&&n<=60351))throw"illegal char at "+(e+1)+"/"+n;n-=49472}n=192*(n>>>8&255)+(255&n),t.put(n,13),e+=2}if(e<r.length)throw"illegal char at "+(e+1)}};return i},D=function(){var t=[],r={writeByte:function(r){t.push(255&r)},writeShort:function(t){r.writeByte(t),r.writeByte(t>>>8)},writeBytes:function(t,e,n){e=e||0,n=n||t.length;for(var o=0;o<n;o+=1)r.writeByte(t[o+e])},writeString:function(t){for(var e=0;e<t.length;e+=1)r.writeByte(t.charCodeAt(e))},toByteArray:function(){return t},toString:function(){var r="";r+="[";for(var e=0;e<t.length;e+=1)e>0&&(r+=","),r+=t[e];return r+="]"}};return r},S=function(t){var r=t,e=0,n=0,o=0,i={read:function(){for(;o<8;){if(e>=r.length){if(0==o)return-1;throw"unexpected end of file./"+o}var t=r.charAt(e);if(e+=1,"="==t)return o=0,-1;t.match(/^\s$/)||(n=n<<6|a(t.charCodeAt(0)),o+=6)}var i=n>>>o-8&255;return o-=8,i}},a=function(t){if(65<=t&&t<=90)return t-65;if(97<=t&&t<=122)return t-97+26;if(48<=t&&t<=57)return t-48+52;if(43==t)return 62;if(47==t)return 63;throw"c:"+t};return i},I=function(t,r,e){for(var n=function(t,r){var e=t,n=r,o=new Array(t*r),i={setPixel:function(t,r,n){o[r*e+t]=n},write:function(t){t.writeString("GIF87a"),t.writeShort(e),t.writeShort(n),t.writeByte(128),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(255),t.writeByte(255),t.writeByte(255),t.writeString(","),t.writeShort(0),t.writeShort(0),t.writeShort(e),t.writeShort(n),t.writeByte(0);var r=a(2);t.writeByte(2);for(var o=0;r.length-o>255;)t.writeByte(255),t.writeBytes(r,o,255),o+=255;t.writeByte(r.length-o),t.writeBytes(r,o,r.length-o),t.writeByte(0),t.writeString(";")}},a=function(t){for(var r=1<<t,e=1+(1<<t),n=t+1,i=u(),a=0;a<r;a+=1)i.add(String.fromCharCode(a));i.add(String.fromCharCode(r)),i.add(String.fromCharCode(e));var f,c,g,l=D(),h=(f=l,c=0,g=0,{write:function(t,r){if(t>>>r!=0)throw"length over";for(;c+r>=8;)f.writeByte(255&(t<<c|g)),r-=8-c,t>>>=8-c,g=0,c=0;g|=t<<c,c+=r},flush:function(){c>0&&f.writeByte(g)}});h.write(r,n);var s=0,v=String.fromCharCode(o[s]);for(s+=1;s<o.length;){var d=String.fromCharCode(o[s]);s+=1,i.contains(v+d)?v+=d:(h.write(i.indexOf(v),n),i.size()<4095&&(i.size()==1<<n&&(n+=1),i.add(v+d)),v=d)}return h.write(i.indexOf(v),n),h.write(e,n),h.flush(),l.toByteArray()},u=function(){var t={},r=0,e={add:function(n){if(e.contains(n))throw"dup key:"+n;t[n]=r,r+=1},size:function(){return r},indexOf:function(r){return t[r]},contains:function(r){return void 0!==t[r]}};return e};return i}(t,r),o=0;o<r;o+=1)for(var i=0;i<t;i+=1)n.setPixel(i,o,e(i,o));var a=D();n.write(a);for(var u=function(){var t=0,r=0,e=0,n="",o={},i=function(t){n+=String.fromCharCode(a(63&t))},a=function(t){if(t<0);else{if(t<26)return 65+t;if(t<52)return t-26+97;if(t<62)return t-52+48;if(62==t)return 43;if(63==t)return 47}throw"n:"+t};return o.writeByte=function(n){for(t=t<<8|255&n,r+=8,e+=1;r>=6;)i(t>>>r-6),r-=6},o.flush=function(){if(r>0&&(i(t<<6-r),t=0,r=0),e%3!=0)for(var o=3-e%3,a=0;a<o;a+=1)n+="="},o.toString=function(){return n},o}(),f=a.toByteArray(),c=0;c<f.length;c+=1)u.writeByte(f[c]);return u.flush(),"data:image/gif;base64,"+u};return t}();qrcode.stringToBytesFuncs["UTF-8"]=function(t){return function(t){for(var r=[],e=0;e<t.length;e++){var n=t.charCodeAt(e);n<128?r.push(n):n<2048?r.push(192|n>>6,128|63&n):n<55296||n>=57344?r.push(224|n>>12,128|n>>6&63,128|63&n):(e++,n=65536+((1023&n)<<10|1023&t.charCodeAt(e)),r.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|63&n))}return r}(t)},function(t){"function"==typeof define&&define.amd?define([],t):"object"==typeof exports&&(module.exports=t())}(function(){return qrcode});

qrcode.stringToBytes=qrcode.stringToBytesFuncs['UTF-8'];
function kqrDataUrl(text,cell){var c=qrcode(0,'M');c.addData(String(text),'Byte');c.make();return c.createDataURL(cell,cell*4)}
const THEME_KEY='kscan-theme', NET_KEY='kscan-net', RECENT_KEY='kscan-recent', LANG_KEY='kscan-lang', FAV_KEY='kscan-fav';
let network=localStorage.getItem(NET_KEY)||'main';
let lang=localStorage.getItem(LANG_KEY)||'en';
if(lang!=='de'&&lang!=='en') lang='de';
let lastBlocksCache=[], chainTip=null, txListExpanded=false;

const I18N={
de:{
srcNode:'Quelle: Kallubi-Node',srcFb:'Quelle: Ausweichquelle',srcNodeTip:'Diese Daten kommen direkt von Kallubis eigener BSV-Node.',
srcFbTip:'Die Kallubi-Node hat gerade nicht geantwortet oder kennt diese Daten noch nicht. Deshalb kommen sie aus einer öffentlichen Ausweichquelle.',xCheck:'Gegenprüfen',
placeholder:'TXID, Adresse oder Blockhöhe…',scan:'Scan',
heroTitle:'Sieh, was on-chain passiert.',
heroSub:'TXIDs, Adressen und Blöcke in Sekunden. OP_RETURN, Hex, QR und mehr.',
price:'BSV Preis',priceEur:'BSV EUR',change:'24h',height:'Chain-Höhe',blocks:'Blöcke',
diff:'Difficulty',diffSub:'Netzwerk',tx12:'Tx (12 Blöcke)',sum:'Summe',rate:'Kurs',
chartTitle:'Transaktionen pro Block · letzte 12 Blöcke',older:'älter',newer:'neuer',
blocksTitle:'Letzte Blöcke',blocksLoading:'Lade Blöcke…',blocksEmpty:'Live-Daten werden geladen…',blocksFail:'Live-Daten vorübergehend nicht verfügbar – neuer Versuch läuft',
recent:'Zuletzt gesucht',favTitle:'Merkliste',favEmpty:'Noch keine Einträge – Sterne bei TX/Adresse nutzen.',
privacy:'Datenschutz',legal:'Rechtliches',
footer:'Kallubi BSV Explorer · Daten über öffentliche APIs',
back:'Zurück',newSearch:'Neue Suche',share:'Link teilen',shared:'Link kopiert!',
copyTx:'TXID kopieren',copyAddr:'Adresse kopieren',copyHash:'Hash kopieren',copy:'Kopieren',copied:'Kopiert!',copyHex:'Hex kopieren',
loadTx:'Lade Transaktion…',loadAddr:'Lade Adresse…',loadBlock:'Lade Block…',
errEmpty:'Bitte TXID, Adresse oder Blockhöhe eingeben.',errTxid:'TXID muss 64 Hex-Zeichen haben.',
errAddr:'Adresse sieht ungültig aus.',errHeight:'Ungültige Blockhöhe.',errHash:'Block-Hash muss 64 Hex-Zeichen haben.',
errTx404:'Transaktion nicht gefunden.',errAddr404:'Adresse nicht gefunden.',errBlock404:'Block nicht gefunden.',errApi:'API-Fehler HTTP ',
transaction:'Transaktion',address:'Adresse',block:'Block',
confirmed:'Bestätigt',conf:'conf',mempool:'Unbestätigt · Mempool',mempoolHint:'Noch in keinem Block – warte auf Bestätigung.',
time:'Zeit',size:'Größe',fee:'Gebühr',feeCb:'keine (Coinbase)',feeCalc:'wird berechnet …',feeTip:'Summe Inputs − Summe Outputs. Input-Beträge aus den vorherigen Transaktionen.',feeCbTip:'Coinbase-Transaktion: erzeugt neue Coins und den Miner-Lohn, zahlt keine Gebühr.',feeNa:'Gebühr nicht ermittelbar (Input- oder Output-Beträge unbekannt).',feeNaShort:'Gebühr nicht verfügbar',miner:'Miner',inputs:'Inputs',outputs:'Outputs',opreturn:'OP_RETURN',
noOpreturn:'Kein OP_RETURN in dieser TX.',noInputs:'Keine Inputs',noHistory:'Keine Historie',
lastTx:'Letzte Transaktionen',txs:'Transaktionen',txsMax:'Transaktionen',showAll:'Alle anzeigen',showLess:'Weniger',
moreTx:'Weitere {n} TXs – die vollständige Liste zeigt „Gegenprüfen ↗“.',noTxList:'Keine TX-Liste in der API-Antwort.',
tipBlock:'Block {h} · {c} Tx',rawHex:'Raw Hex',scriptAsm:'Script / ASM',qrLabel:'QR-Code',
prevBlock:'Vorheriger Block',nextBlock:'Nächster Block',addFav:'Merken',remFav:'Entfernen',
utxos:'Offene Ausgänge (UTXOs)',noUtxo:'Keine offenen Ausgänge',exportJson:'JSON exportieren',exported:'JSON kopiert!',
relJust:'gerade eben',relMin:'vor {n} Min.',relHours:'vor {n} Std.',relDays:'vor {n} Tagen',
shortcutHint:'Tipp: / fokussiert die Suche · Esc zurück',
loadMore:'Mehr laden',csvExport:'CSV exportieren',mempool:'Mempool',mempoolTx:'Tx im Mempool',
alertsTitle:'Merkliste – Hinweise',alertBal:'Saldo geändert',alertNone:'Keine Änderungen an gemerkten Adressen.',
checkingAlerts:'Prüfe Merkliste…',
tabScan:'Explorer',tabBatch:'Batch',tabInsc:'1Sat',tabQr:'Payment-QR',tabRich:'Rich list',tabRoadmap:'Roadmap',tabWallet:'Wallet',walTitle:'Kallubi BSV Wallet',walKicker:'Desktop & Android · Version 1.0.5',walSub:'Lokale Wallet für Bitcoin SV. Portable auf Linux, Windows 11 und macOS. Schlüssel bleiben auf dem Gerät.',walMacTitle:'ZIP · Apple Silicon',walMacHint:'Entpacken, Rechtsklick auf die App → Öffnen. Nur M1 und neuer, nicht Intel.',walMac:'Mac herunterladen',walChip1:'Non-custodial',walChip2:'BIP39 + 13. Wort',walChip3:'BIP44-Scan',walChip4:'Kein Store',walLinuxTitle:'AppImage · x64',walLinuxHint:'Ausführbar machen und starten. Falls die Sandbox blockt: --no-sandbox',walWinTitle:'EXE · portable x64',walWinHint:'Direkt starten – portable EXE, kein Installer.',walLinux:'Linux herunterladen',walWin:'Windows herunterladen',walGuideOs:'Anleitung',walGuideTitle:'PDF · Deutsch + English',walGuideHint:'Start, Sicherheit, Seed und Senden. Eine Datei, zwei Sprachen.',walGuide:'PDF öffnen',walLegal:'Schlüssel bleiben auf dem Gerät. Seed nur offline sichern. Zuerst kleinen Betrag testen. Inoffizieller Client. Ohne Gewähr, Nutzung auf eigene Gefahr.',rmTitle:'Roadmap',rmStatus:'Explorer-Werkzeuge · Kallubi Wallet 1.0.5 für Desktop und Android ist jetzt verfügbar. Den aktuellen Node-Status findest du im verlinkten Dashboard.',rmMeta:'Stand: 21. Sep 2026 · Building in public',rmPill:'Öffentlich entwickelt',rmHeadDone:'Fertig',rmHeadNext:'Als Nächstes',rmHeadLater:'Später',rmBadgeDone:'Fertig',rmBadgeNext:'Als Nächstes',rmBadgeLater:'Später',rmNote:'Nicht-kommerziell. Kallubi Wallet 1.0.5 für Desktop und Android ist jetzt verfügbar. BRC-Standards bewusst später – kein Fertig-Termin.',rmGrpExplorer:'Explorer',rmGrpWallet:'Desktop-Wallet',rmD1t:'TX / Adresse / Block',rmD1d:'Schnelle On-Chain-Suche',rmD2t:'Dashboard & Stats',rmD2d:'Preis, Höhe, Chart, letzte Blöcke',rmD3t:'Batch Lookup',rmD3d:'Viele IDs auf einmal prüfen',rmD4t:'1Sat / Inscriptions',rmD4d:'OP_RETURN & Envelope lesen',rmD5t:'Payment-QR',rmD5d:'Nur Anzeige – keine Keys',rmD6t:'Rich list & Activity',rmD6d:'Top-Adressen, Score, Labels',rmD7t:'DE/EN · Theme · Sidebar',rmD7d:'Lokal, responsiv, zugänglich',rmD8t:'BIP39 + 13. Wort',rmD8d:'12/24 Wörter + optionale Passphrase',rmD9t:'BIP44 Auto-Scan',rmD9d:'0–29 inkl. Centi + ElectrumSV',rmD10t:'Send / Receive / Fees',rmD10d:'QR, Estimate, Bestätigung',rmD11t:'History · Timelock · Bio',rmD11d:'Verschlüsselter lokaler Storage',rmD12t:'Wallet-Download (erste Versionen)',rmD12d:'Linux, Windows portable EXE, Mac M1+ · HD-Scan Electrum/Centi',rmD13t:'Eigene Node · Broadcast',rmD13d:'Synced pruned Node, Rate-Limit, Autostart',rmN1t:'Android-APK',rmN1d:'Mobile MVP – wenn Desktop stabil bleibt',rmN2t:'Lookups über eigene Node',rmN2d:'Weniger Abhängigkeit von Fremd-APIs',rmN3t:'Desktop Feinschliff',rmN3d:'Auto-Lock, Refresh-Stabilität – dann Android',rmL1t:'BRC-42 / 43 / 100',rmL1d:'Später – bewusst nicht als Nächstes',rmL2t:'Multisig',rmL2d:'Später prüfen',rmL3t:'Testnet in der App',rmL3d:'Entwicklungsnetz',rmL4t:'iOS',rmL4d:'Nicht priorisiert',rmL5t:'Desktop-Parity',rmL5d:'Feature-Angleich',rmL6t:'Store-Release',rmL6d:'Erst nach stabilem MVP',richTitle:'Rich list',richHelp:'Top-Adressen (bis 1000, nach oeffentlicher Ranking-Reihenfolge). 100 pro Seite, Live-Salden fuer die aktuelle Seite.',richRun:'Aktualisieren',richNote:'Kuratierte Top-Adressen + Live-Balance. Labels (Exchange/Cold/Hot) sind Community-/Disclosure-Zuordnungen – keine Garantie.',richRank:'#',richAddr:'Adresse',richBal:'BSV',richUsd:'USD',richLoad:'Lade Salden…',richErr:'Rich list konnte nicht geladen werden.',actTitle:'Aktivität',actExchange:'Eher wie eine Börse',actCold:'Wenig Aktivität',actHot:'Hohe Aktivität',actUnclear:'Noch unklar',actHint:'Heuristik aus History/UTXOs – keine Garantie, kein Namensnachweis.',actTx:'Transaktionen (sichtbar)',actUtxo:'UTXOs',actBal:'Saldo',actSpan:'Block-Spanne',batchTitle:'Batch Lookup',batchHelp:'Eine TXID oder Adresse pro Zeile (max. 30).',batchRun:'Alle pruefen',batchEmpty:'Bitte mindestens eine Zeile eingeben.',batchCol:'Eingabe',batchType:'Typ',batchStatus:'Status',batchDetail:'Detail',inscTitle:'1Sat / Inscription Viewer',inscHelp:'TXID einer vermuteten Inscription eingeben. Die TX wird geparst (OP_RETURN / Envelope).',inscRun:'Inscription lesen',inscNone:'Keine Inschrift-Daten in dieser TX erkannt.',inscFound:'Moegliche Inschrift erkannt',inscType:'Typ',inscSize:'Groesse',qrTitle:'Payment-QR',qrHelp:'Nur Anzeige – keine Keys, keine Wallet. Adresse und optional Betrag.',qrAddr:'BSV-Adresse',qrAmount:'Betrag (BSV, optional)',qrMemo:'Hinweis (optional)',qrMake:'QR erzeugen',qrNeedAddr:'Bitte eine Adresse eingeben.',qrUri:'Payment-URI',privTitle:'Datenschutz',legalTitle:'Rechtliches / Hinweis',
themeLight:'Light',themeDark:'Dark',mainnet:'Mainnet',testnet:'Testnet'
},
en:{
srcNode:'Source: Kallubi node',srcFb:'Source: backup',srcNodeTip:'This data comes straight from Kallubi\u2019s own BSV node.',
srcFbTip:'The Kallubi node did not answer just now or does not have this data yet, so it comes from a public backup source.',xCheck:'Cross-check',
placeholder:'TXID, address or block height…',scan:'Scan',
heroTitle:'See what happens on-chain.',
heroSub:'TXIDs, addresses and blocks in seconds. OP_RETURN, hex, QR and more.',
price:'BSV Price',priceEur:'BSV EUR',change:'24h',height:'Chain height',blocks:'Blocks',
diff:'Difficulty',diffSub:'Network',tx12:'Tx (12 blocks)',sum:'Total',rate:'Change',
chartTitle:'Transactions per block · last 12 blocks',older:'older',newer:'newer',
blocksTitle:'Recent blocks',blocksLoading:'Loading blocks…',blocksEmpty:'Loading live data…',blocksFail:'Live data temporarily unavailable – retrying',
recent:'Recently searched',favTitle:'Watchlist',favEmpty:'No items yet – use the star on TX/address.',
privacy:'Privacy',legal:'Legal',
footer:'Kallubi BSV Explorer · Data via public APIs',
back:'Back',newSearch:'New search',share:'Share link',shared:'Link copied!',
copyTx:'Copy TXID',copyAddr:'Copy address',copyHash:'Copy hash',copy:'Copy',copied:'Copied!',copyHex:'Copy hex',
loadTx:'Loading transaction…',loadAddr:'Loading address…',loadBlock:'Loading block…',
errEmpty:'Please enter a TXID, address or block height.',errTxid:'TXID must be 64 hex characters.',
errAddr:'Address looks invalid.',errHeight:'Invalid block height.',errHash:'Block hash must be 64 hex characters.',
errTx404:'Transaction not found.',errAddr404:'Address not found.',errBlock404:'Block not found.',errApi:'API error HTTP ',
transaction:'Transaction',address:'Address',block:'Block',
confirmed:'Confirmed',conf:'conf',mempool:'Unconfirmed · Mempool',mempoolHint:'Not in a block yet – waiting for confirmation.',
time:'Time',size:'Size',fee:'Fee',feeCb:'none (coinbase)',feeCalc:'calculating …',feeTip:'Sum of inputs − sum of outputs. Input values from the previous transactions.',feeCbTip:'Coinbase transaction: creates new coins and the miner reward, pays no fee.',feeNa:'Fee not available (input or output values unknown).',feeNaShort:'Fee unavailable',miner:'Miner',inputs:'Inputs',outputs:'Outputs',opreturn:'OP_RETURN',
noOpreturn:'No OP_RETURN in this TX.',noInputs:'No inputs',noHistory:'No history',
lastTx:'Recent transactions',txs:'Transactions',txsMax:'Transactions',showAll:'Show all',showLess:'Show less',
moreTx:'{n} more TXs – the full list is under “Cross-check ↗”.',noTxList:'No TX list in API response.',
tipBlock:'Block {h} · {c} Tx',rawHex:'Raw Hex',scriptAsm:'Script / ASM',qrLabel:'QR code',
prevBlock:'Previous block',nextBlock:'Next block',addFav:'Watch',remFav:'Remove',
utxos:'UTXOs (Unspent)',noUtxo:'No UTXOs',exportJson:'Export JSON',exported:'JSON copied!',
relJust:'just now',relMin:'{n} min ago',relHours:'{n} h ago',relDays:'{n} days ago',
shortcutHint:'Tip: / focuses search · Esc goes back',
loadMore:'Load more',csvExport:'Export CSV',mempool:'Mempool',mempoolTx:'Tx in mempool',
alertsTitle:'Watchlist – notices',alertBal:'Balance changed',alertNone:'No changes on watched addresses.',
checkingAlerts:'Checking watchlist…',
tabScan:'Explorer',tabBatch:'Batch',tabInsc:'1Sat',tabQr:'Payment QR',tabRich:'Rich list',tabRoadmap:'Roadmap',tabWallet:'Wallet',walTitle:'Kallubi BSV Wallet',walKicker:'Desktop & Android · Version 1.0.5',walSub:'Local Bitcoin SV wallet. Portable on Linux, Windows 11 and macOS. Keys stay on the device.',walMacTitle:'ZIP · Apple Silicon',walMacHint:'Unzip, then right-click the app → Open. Apple Silicon only (M1+), not Intel.',walMac:'Download Mac',walChip1:'Non-custodial',walChip2:'BIP39 + 13th word',walChip3:'BIP44 scan',walChip4:'No store',walLinuxTitle:'AppImage · x64',walLinuxHint:'Make it executable and run. If the sandbox blocks it: --no-sandbox',walWinTitle:'EXE · portable x64',walWinHint:'Run directly – portable EXE, no installer.',walLinux:'Download Linux',walWin:'Download Windows',walGuideOs:'Guide',walGuideTitle:'PDF · German + English',walGuideHint:'Setup, safety, seed and sending. One file, two languages.',walGuide:'Open PDF',walLegal:'Keys stay on the device. Save the seed offline. Test with a small amount first. Unofficial client. No warranty, use at your own risk.',rmTitle:'Roadmap',rmStatus:'Explorer tools · Kallubi Wallet 1.0.5 for desktop and Android is now available. See the linked dashboard for the current node status.',rmMeta:'Status: 21 Sep 2026 · Building in public',rmPill:'Building in public',rmHeadDone:'Done',rmHeadNext:'Next',rmHeadLater:'Later',rmBadgeDone:'Done',rmBadgeNext:'Next',rmBadgeLater:'Later',rmNote:'Non-commercial. Kallubi Wallet 1.0.5 for desktop and Android is now available. BRC standards later on purpose – no ship date.',rmGrpExplorer:'Explorer',rmGrpWallet:'Desktop wallet',rmD1t:'TX / address / block',rmD1d:'Fast on-chain lookup',rmD2t:'Dashboard & stats',rmD2d:'Price, height, chart, recent blocks',rmD3t:'Batch lookup',rmD3d:'Check many IDs at once',rmD4t:'1Sat / inscriptions',rmD4d:'Parse OP_RETURN & envelopes',rmD5t:'Payment QR',rmD5d:'Display only – no keys',rmD6t:'Rich list & activity',rmD6d:'Top addresses, score, labels',rmD7t:'DE/EN · theme · sidebar',rmD7d:'Local, responsive, accessible',rmD8t:'BIP39 + 13th word',rmD8d:'12/24 words + optional passphrase',rmD9t:'BIP44 auto-scan',rmD9d:'0–29 incl. Centi + ElectrumSV',rmD10t:'Send / receive / fees',rmD10d:'QR, estimate, confirm',rmD11t:'History · timelock · bio',rmD11d:'Encrypted local storage',rmD12t:'Wallet download (first releases)',rmD12d:'Linux, Windows portable EXE, Mac M1+ · HD scan Electrum/Centi',rmD13t:'Own node · broadcast',rmD13d:'Synced pruned node, rate limit, autostart',rmN1t:'Android APK',rmN1d:'Mobile MVP – if desktop stays stable',rmN2t:'Lookups via own node',rmN2d:'Less reliance on third-party APIs',rmN3t:'Desktop Feinschliff',rmN3d:'Auto-lock, refresh stability – then Android',rmL1t:'BRC-42 / 43 / 100',rmL1d:'Later – deliberately not next',rmL2t:'Multisig',rmL2d:'Evaluate later',rmL3t:'In-app testnet',rmL3d:'Dev network',rmL4t:'iOS',rmL4d:'Not prioritized',rmL5t:'Desktop parity',rmL5d:'Feature alignment',rmL6t:'Store release',rmL6d:'Only after a stable MVP',richTitle:'Rich list',richHelp:'Top addresses (up to 1000, public ranking order). 100 per page, live balances for the current page.',richRun:'Refresh',richNote:'Curated top addresses + live balances. Labels (exchange/cold/hot) are community/disclosure attributions – not guarantees.',richRank:'#',richAddr:'Address',richBal:'BSV',richUsd:'USD',richLoad:'Loading balances…',richErr:'Could not load rich list.',actTitle:'Activity Score',actExchange:'Exchange-like',actCold:'Low activity / Cold-like',actHot:'Hot-like',actUnclear:'Not enough data',actHint:'Heuristic from history/UTXOs – not a guarantee, not an identity claim.',actTx:'TXs (visible)',actUtxo:'UTXOs',actBal:'Balance',actSpan:'Block span',batchTitle:'Batch Lookup',batchHelp:'One TXID or address per line (max 30).',batchRun:'Check all',batchEmpty:'Please enter at least one line.',batchCol:'Input',batchType:'Type',batchStatus:'Status',batchDetail:'Detail',inscTitle:'1Sat / Inscription Viewer',inscHelp:'Enter a TXID of a suspected inscription. The TX scripts are parsed (OP_RETURN / envelope).',inscRun:'Read inscription',inscNone:'No inscription-like data found in this TX.',inscFound:'Possible inscription detected',inscType:'Type',inscSize:'Size',qrTitle:'Payment QR',qrHelp:'Display only – no keys, no wallet. Address and optional amount.',qrAddr:'BSV address',qrAmount:'Amount (BSV, optional)',qrMemo:'Note (optional)',qrMake:'Generate QR',qrNeedAddr:'Please enter an address.',qrUri:'Payment URI',privTitle:'Privacy',legalTitle:'Legal notice',
themeLight:'Light',themeDark:'Dark',mainnet:'Mainnet',testnet:'Testnet'
}};

function t(k){const p=I18N[lang]||I18N.de;return p[k]!=null?p[k]:(I18N.de[k]||k)}
function tFill(k,m){let s=t(k);Object.keys(m||{}).forEach(x=>{s=s.replace(new RegExp('\\{'+x+'\\}','g'),m[x]);});return s}
function privacyHtml(){return lang==='en'
?'<p>Non-commercial information service. No accounts, no advertising, no tracking or analytics, no cookies. Kallubi sells nothing and accepts no payments. Kallubi Assistant is free (5 questions per day).</p><p><small>Status: 7 November 2026</small></p><h2>Controller and contact</h2><p>Controller under the GDPR is the operator of this website (see Legal notice). Contact for all privacy matters: <a href="mailto:Kallubi@proton.me">Kallubi@proton.me</a>. The mailbox is hosted by Proton AG, Geneva, Switzerland. If you write, your address and message are used only to answer you and are deleted when no longer needed (Art. 6(1)(f) GDPR).</p><h2>Hosting and delivery (Cloudflare)</h2><p>This website, its server functions (Cloudflare Workers and Durable Objects), the assistant (Cloudflare Workers AI), the bot check (Cloudflare Turnstile) and the downloads (Cloudflare R2) run on Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, USA. When you open a page your browser technically has to send your IP address, time, requested address, browser type and referrer; Cloudflare uses them to deliver the site and protect it against attacks and may keep them in its logs for a limited time. Kallubi itself keeps no access logs. Legal basis: Art. 6(1)(f) GDPR (secure and reliable operation). Transfers to the USA are based on the EU-U.S. Data Privacy Framework (Art. 45 GDPR) and Cloudflare’s data processing terms with standard contractual clauses.</p><h2>Live-Wall: data about the node’s network peers</h2><p>The Kallubi node is a public Bitcoin SV node and, like every node, exchanges data with other nodes (peers). To show in which countries its peers are, the node’s read service looks up the country of each connected peer’s IP address in a database stored on the node itself (DB-IP Lite); no other service is asked. The address is used only in working memory for this lookup while the peer is connected; the live wall does not write it to disk or logs and never publishes or shares it. Published are only country codes, counts, latency ranges and data volumes per country. Visitors’ IP addresses are not used for this. The node software itself keeps peer addresses as every Bitcoin node does for peer-to-peer operation. Legal basis: Art. 6(1)(f) GDPR (legitimate interest in showing the network state transparently).</p><h2>Stored only in your browser</h2><p>Kallubi sets no cookies. Only in your browser (LocalStorage, SessionStorage, Cache Storage) are kept: language, theme, network, sidebar state, recent searches, favourites and watchlist with the last seen balances, notification setting, Network-tab settings, your own sync history, a price cache (5 minutes), a cache of public block data for the current tab session, and the files of this website for offline use (service worker). Nothing of this is sent to Kallubi. You can delete it at any time in the Watchlist tab or in your browser settings. Legal basis: § 25(2) no. 2 TDDDG (strictly necessary for the function you use) and Art. 6(1)(f) GDPR.</p><h2>Blockchain and price data (directly from your browser)</h2><p>For searches, blocks and live values your browser contacts these services directly. They therefore receive your IP address and browser data and, for lookups, your search term (TXID, address or block); their own privacy policies apply:</p><ul><li><b>Kallubi BSV Node</b> (node.kallubi-bsv-explorer.de, Kallubi’s own node, reached through Cloudflare) – transactions, blocks, chain height, mempool and, for mainnet addresses, balance, history and unspent outputs, including the Kallubi address index. The node service keeps no request logs.</li><li><b>WhatsOnChain</b> – testnet, and as automatic fallback addresses (for example when the Kallubi node does not answer, or for very large addresses whose answer is split into pages), and blocks or transactions whenever the Kallubi node does not answer; operated by BSV Association, Alpenstrasse 15, 6300 Zug, Switzerland</li><li><b>CoinGecko</b> – EUR and USD price; Gecko Labs Pte. Ltd., Singapore</li><li><b>CoinPaprika</b> – price fallback; CoinPaprika sp. z o.o., Poznań, Poland</li></ul><p>Switzerland has an EU adequacy decision. Singapore has none; the price request to CoinGecko carries no data other than your IP address and browser data. Legal basis: Art. 6(1)(f) GDPR (showing the data you asked for). QR codes are created locally in your browser.</p><h2>Data through this site’s server</h2><p>The node status (status.kallubi-bsv-explorer.de, Kallubi’s own BSV node), the network summary in the Network tab and the Live wall are fetched by this site’s server from the Kallubi BSV Node and WhatsOnChain and cached there. For these your browser talks only to this site.</p><h2>Assistant „Kallubi“</h2><p>Kallubi Assistant is free – 5 questions per day, without any payment option. Only when you click „Kallubi explains“ or ask a question does the request (question or TXID and language) go to this site’s server. For explanations the server fetches the public transaction data from WhatsOnChain. Question and data are processed by Cloudflare Workers AI (model Llama 3.3 70B, run by Cloudflare). Please do not enter personal data in questions. Questions and answers are not stored; explanations of confirmed transactions (public data, no visitor data) are cached for up to 7 days. For the daily limit only a salted hash of your connection (not the IP address itself) is kept for the current UTC day and deleted afterwards (max. 24 hours). If the bot check is active, Cloudflare Turnstile is loaded only when you use Kallubi; it evaluates technical browser and device signals to tell people from bots. Assistant answers can contain mistakes. No automated decisions within the meaning of Art. 22 GDPR are made. Legal basis: Art. 6(1)(f) GDPR (providing the requested function, protection against abuse). An earlier optional paid tier was removed on 7 November 2026; remaining records of it (public payment TXIDs and hashed credit codes, no names) are no longer used.</p><h2>Pay Button</h2><p>The Pay Button tab runs completely in your browser. Its demo and preview run in test mode and send no requests; in this tab the demo script is loaded from this site. The script that shops embed is served from pay.kallubi-bsv-explorer.de (also a Kallubi address, delivered through Cloudflare like this site, see “Hosting and delivery”).</p><h2>Your rights</h2><p>You have the right of access (Art. 15 GDPR), rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18), data portability (Art. 20) and to object to processing based on legitimate interests (Art. 21). You may lodge a complaint with a data protection supervisory authority (Art. 77), for example in your country of residence. You are not obliged to provide any data. Because Kallubi stores almost no data about you, a request can usually only be answered with “no data stored”. Contact: <a href="mailto:Kallubi@proton.me">Kallubi@proton.me</a></p>'
:'<p>Nicht-kommerzielles Informationsangebot. Keine Konten, keine Werbung, kein Tracking und keine Analyse, keine Cookies. Kallubi verkauft nichts und nimmt keine Zahlungen an. Kallubi Assistent ist kostenlos (5 Fragen pro Tag).</p><p><small>Stand: 7. November 2026</small></p><h2>Verantwortlicher und Kontakt</h2><p>Verantwortlicher im Sinne der DSGVO ist der Betreiber dieser Website (siehe Impressum). Kontakt für alle Datenschutzfragen: <a href="mailto:Kallubi@proton.me">Kallubi@proton.me</a>. Das Postfach wird von der Proton AG, Genf, Schweiz, betrieben. Wenn du schreibst, werden deine Adresse und Nachricht nur zur Beantwortung genutzt und gelöscht, sobald sie nicht mehr nötig sind (Art. 6 Abs. 1 lit. f DSGVO).</p><h2>Hosting und Auslieferung (Cloudflare)</h2><p>Diese Website, ihre Serverfunktionen (Cloudflare Workers und Durable Objects), der Assistent (Cloudflare Workers AI), die Bot-Prüfung (Cloudflare Turnstile) und die Downloads (Cloudflare R2) laufen bei Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, USA. Beim Aufruf einer Seite überträgt dein Browser technisch notwendig IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browsertyp und Referrer; Cloudflare nutzt diese Daten zur Auslieferung und zum Schutz vor Angriffen und kann sie für begrenzte Zeit in seinen Logs speichern. Kallubi selbst speichert keine Zugriffsprotokolle. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (sicherer und zuverlässiger Betrieb). Übermittlungen in die USA stützen sich auf das EU-U.S. Data Privacy Framework (Art. 45 DSGVO) sowie die Auftragsverarbeitungsbedingungen von Cloudflare mit Standardvertragsklauseln.</p><h2>Live-Wall: Daten über die Netzwerk-Peers des Nodes</h2><p>Der Kallubi-Node ist ein öffentlicher Bitcoin-SV-Node und tauscht wie jeder Node Daten mit anderen Nodes (Peers) aus. Um zu zeigen, in welchen Ländern seine Peers sind, schlägt der Lesedienst des Nodes das Land der IP-Adresse jedes verbundenen Peers in einer Datenbank nach, die auf dem Node selbst liegt (DB-IP Lite); kein anderer Dienst wird gefragt. Die Adresse wird dafür nur im Arbeitsspeicher genutzt, solange der Peer verbunden ist; die Live-Wall schreibt sie weder auf Festplatte noch in Logs und veröffentlicht oder teilt sie nie. Veröffentlicht werden nur Ländercodes, Anzahlen, Latenzbereiche und Datenmengen pro Land. IP-Adressen von Besuchern werden dafür nicht verwendet. Die Node-Software selbst speichert Peer-Adressen, wie jeder Bitcoin-Node, für den Peer-to-Peer-Betrieb. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse, den Netzwerkzustand transparent zu zeigen).</p><h2>Nur in deinem Browser gespeichert</h2><p>Kallubi setzt keine Cookies. Nur in deinem Browser (LocalStorage, SessionStorage, Cache Storage) liegen: Sprache, Theme, Netzwerk, Seitenleisten-Zustand, Suchverlauf, Merkliste und Watchlist mit den zuletzt gesehenen Salden, Benachrichtigungs-Einstellung, Einstellungen im Netzwerk-Tab, dein eigener Sync-Verlauf, ein Kurs-Cache (5 Minuten), ein Zwischenspeicher öffentlicher Blockdaten für die aktuelle Tab-Sitzung und die Dateien dieser Website für die Offline-Nutzung (Service Worker). Nichts davon wird an Kallubi gesendet. Du kannst alles jederzeit im Watchlist-Tab oder in den Browser-Einstellungen löschen. Rechtsgrundlage: § 25 Abs. 2 Nr. 2 TDDDG (unbedingt erforderlich für die von dir genutzte Funktion) und Art. 6 Abs. 1 lit. f DSGVO.</p><h2>Blockchain- und Kursdaten (direkt aus deinem Browser)</h2><p>Für Suchen, Blöcke und Live-Werte kontaktiert dein Browser diese Dienste direkt. Sie erhalten daher deine IP-Adresse und Browserdaten und bei Abfragen deinen Suchbegriff (TXID, Adresse oder Block); es gelten ihre eigenen Datenschutzhinweise:</p><ul><li><b>Kallubi BSV Node</b> (node.kallubi-bsv-explorer.de, Kallubis eigene Node, erreichbar über Cloudflare) – Transaktionen, Blöcke, Chain-Höhe, Mempool und bei Mainnet-Adressen Kontostand, Verlauf und unverbrauchte Ausgänge, einschließlich des Kallubi-Adress-Index. Der Node-Dienst speichert keine Zugriffsprotokolle.</li><li><b>WhatsOnChain</b> – Testnet sowie als automatischer Fallback Adressen (zum Beispiel, wenn die Kallubi-Node nicht antwortet oder bei sehr großen Adressen, deren Antwort auf Seiten aufgeteilt ist) sowie Blöcke oder Transaktionen, wenn die Kallubi-Node nicht antwortet; betrieben von der BSV Association, Alpenstrasse 15, 6300 Zug, Schweiz</li><li><b>CoinGecko</b> – EUR- und USD-Kurs; Gecko Labs Pte. Ltd., Singapur</li><li><b>CoinPaprika</b> – Kurs-Fallback; CoinPaprika sp. z o.o., Posen, Polen</li></ul><p>Für die Schweiz besteht ein Angemessenheitsbeschluss der EU, für Singapur nicht; die Kursabfrage bei CoinGecko enthält außer IP-Adresse und Browserdaten keine Daten. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Anzeige der von dir angefragten Daten). QR-Codes werden lokal in deinem Browser erzeugt.</p><h2>Daten über den Server dieser Seite</h2><p>Den Node-Status (status.kallubi-bsv-explorer.de, Kallubis eigener BSV Node), die Netzwerk-Übersicht im Netzwerk-Tab und die Live-Wall ruft der Server dieser Seite beim Kallubi BSV Node und bei WhatsOnChain ab und speichert sie dort zwischen. Dafür spricht dein Browser nur mit dieser Seite.</p><h2>Assistent „Kallubi“</h2><p>Kallubi Assistent ist kostenlos – 5 Fragen pro Tag, ohne Bezahloption. Nur wenn du auf „Kallubi erklärt“ klickst oder eine Frage stellst, geht die Anfrage (Frage bzw. TXID und Sprache) an den Server dieser Seite. Für Erklärungen holt der Server die öffentlichen Transaktionsdaten von WhatsOnChain. Frage und Daten verarbeitet Cloudflare Workers AI (Modell Llama 3.3 70B, betrieben von Cloudflare). Bitte gib in Fragen keine personenbezogenen Daten ein. Fragen und Antworten werden nicht gespeichert; Erklärungen bestätigter Transaktionen (öffentliche Daten, keine Besucherdaten) werden bis zu 7 Tage zwischengespeichert. Für das Tageslimit wird nur ein gesalzener Hash deiner Verbindung (nicht die IP-Adresse selbst) für den aktuellen UTC-Tag gehalten und danach gelöscht (max. 24 Stunden). Ist die Bot-Prüfung aktiv, wird Cloudflare Turnstile nur geladen, wenn du Kallubi nutzt; es wertet technische Browser- und Gerätesignale aus, um Menschen von Bots zu unterscheiden. Antworten des Assistenten können Fehler enthalten. Automatisierte Entscheidungen im Sinne von Art. 22 DSGVO finden nicht statt. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Bereitstellung der angefragten Funktion, Schutz vor Missbrauch). Eine frühere freiwillige Bezahloption wurde am 7. November 2026 entfernt; verbliebene Einträge daraus (öffentliche Zahlungs-TXIDs und gehashte Guthaben-Codes, keine Namen) werden nicht mehr verwendet.</p><h2>Pay Button</h2><p>Der Reiter „Pay Button“ läuft komplett in deinem Browser. Demo und Vorschau laufen im Testmodus und senden keine Anfragen; in diesem Reiter wird das Demo-Skript von dieser Seite geladen. Das Skript, das Shops einbinden, wird von pay.kallubi-bsv-explorer.de ausgeliefert (ebenfalls eine Kallubi-Adresse, wie diese Seite über Cloudflare ausgeliefert, siehe „Hosting und Auslieferung“).</p><h2>Deine Rechte</h2><p>Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Du kannst dich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77), zum Beispiel in deinem Wohnsitzland. Du bist nicht verpflichtet, Daten anzugeben. Weil Kallubi kaum Daten über dich speichert, lautet die Antwort auf eine Anfrage meist „keine Daten gespeichert“. Kontakt: <a href="mailto:Kallubi@proton.me">Kallubi@proton.me</a></p>'}
function legalHtml(){return lang==='en'
? '<p><strong>Kallubi BSV Explorer</strong> – non-commercial.</p><h2>No affiliation</h2><p>Not affiliated with BSV Association.</p><h2>Disclaimer</h2><p>All information on this website is provided without guarantee and without warranty. Use of this website is at your own risk. Blockchain data, prices and statistics come from the Kallubi BSV Node and public third-party sources; they can be delayed, incomplete or wrong. Please check important transactions with more than one source.</p><h2>No financial, legal or tax advice</h2><p>Nothing here is investment, financial, legal or tax advice. Decisions about your coins are your own.</p><h2>Wallets and recovery</h2><p>The recovery guide gives general guidance only. This website never asks for and never processes recovery words (seed phrases) or private keys. Never enter them on a website. Use only official wallet software.</p><h2>Links to other websites</h2><p>This website links to other websites. Their operators are responsible for their content. At the time of linking no illegal content was visible. If we learn of a legal violation, the link will be removed.</p><h2>Names and trademarks</h2><p>Names such as Bitcoin SV, BSV or wallet names belong to their owners and are used only to describe compatibility or data sources.</p><h2>Third-party data and licences</h2><ul><li>World map (Live-Wall): <a href="https://www.naturalearthdata.com" rel="noopener" target="_blank">Made with Natural Earth</a> (public domain).</li><li>Peer countries (Live-Wall): <a href="https://db-ip.com" rel="noopener" target="_blank">IP Geolocation by DB-IP</a>, IP to Country Lite, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener" target="_blank">CC BY 4.0</a>. Used on the Kallubi node only; changes: reduced to country codes.</li><li>Font: Inter, SIL Open Font License 1.1 (<a href="/fonts/OFL.txt">licence text</a>).</li><li>Sounds on the Live-Wall are synthesised in your browser; no audio files are used.</li><li>Full list: <a href="/licenses/THIRD-PARTY.txt">THIRD-PARTY.txt</a></li></ul><p><a href="mailto:Kallubi@proton.me">Kallubi@proton.me</a></p>'
:'<p><strong>Kallubi BSV Explorer</strong> – nicht-kommerziell.</p><h2>Keine Verbindung</h2><p>Nicht mit BSV Association verbunden.</p><h2>Haftungshinweis</h2><p>Alle Angaben auf dieser Website erfolgen ohne Gewähr und ohne Gewährleistung. Die Nutzung dieser Website erfolgt auf eigene Gefahr. Blockchain-Daten, Kurse und Statistiken stammen vom Kallubi BSV Node und aus öffentlichen Drittquellen; sie können verzögert, unvollständig oder fehlerhaft sein. Prüfe wichtige Transaktionen bitte mit mehr als einer Quelle.</p><h2>Keine Anlage-, Rechts- oder Steuerberatung</h2><p>Nichts auf dieser Website ist eine Anlage-, Finanz-, Rechts- oder Steuerberatung. Entscheidungen über deine Coins triffst du selbst.</p><h2>Wallets und Wiederherstellung</h2><p>Die Wiederherstellungs-Hilfe gibt nur allgemeine Hinweise. Diese Website fragt nie nach Wiederherstellungswörtern (Seed-Phrase) oder privaten Schlüsseln und verarbeitet sie nie. Gib sie nie auf einer Website ein. Nutze nur offizielle Wallet-Software.</p><h2>Links zu anderen Websites</h2><p>Diese Website verlinkt auf Websites anderer Anbieter. Für deren Inhalte sind ihre Betreiber verantwortlich. Zum Zeitpunkt der Verlinkung waren keine rechtswidrigen Inhalte erkennbar. Werden Rechtsverletzungen bekannt, wird der Link entfernt.</p><h2>Namen und Marken</h2><p>Namen wie Bitcoin SV, BSV oder Wallet-Namen gehören ihren Inhabern und werden nur verwendet, um Kompatibilität oder Datenquellen zu beschreiben.</p><h2>Daten und Lizenzen Dritter</h2><ul><li>Weltkarte (Live-Wall): <a href="https://www.naturalearthdata.com" rel="noopener" target="_blank">Made with Natural Earth</a> (gemeinfrei).</li><li>Peer-Länder (Live-Wall): <a href="https://db-ip.com" rel="noopener" target="_blank">IP Geolocation by DB-IP</a>, IP to Country Lite, lizenziert unter <a href="https://creativecommons.org/licenses/by/4.0/deed.de" rel="noopener" target="_blank">CC BY 4.0</a>. Nur auf dem Kallubi-Node genutzt; Änderung: auf Ländercodes reduziert.</li><li>Schrift: Inter, SIL Open Font License 1.1 (<a href="/fonts/OFL.txt">Lizenztext</a>).</li><li>Töne der Live-Wall werden in deinem Browser erzeugt; es werden keine Audiodateien verwendet.</li><li>Vollständige Liste: <a href="/licenses/THIRD-PARTY.txt">THIRD-PARTY.txt</a></li></ul><p><a href="mailto:Kallubi@proton.me">Kallubi@proton.me</a></p>'}

function applyLang(){
  document.documentElement.lang=lang;
  q.placeholder=t('placeholder'); scanBtn.textContent=t('scan');
  heroTitle.textContent=t('heroTitle'); heroSub.textContent=t('heroSub');
  lblPrice.textContent=t('price'); lblPriceEur.textContent=t('priceEur');
  lblChange.textContent=t('change'); lblHeight.textContent=t('height'); lblBlocks.textContent=t('blocks');
  lblDiff.textContent=t('diff'); lblDiffSub.textContent=t('diffSub');
  lblTx12.textContent=t('tx12'); lblSum.textContent=t('sum'); changeSub.textContent=t('rate'); var lm=document.getElementById('lblMempool');if(lm)lm.textContent=t('mempool'); var lms=document.getElementById('lblMempoolSub');if(lms)lms.textContent=t('mempoolTx');
  chartTitle.textContent=t('chartTitle'); lblOlder.textContent=t('older'); lblNewer.textContent=t('newer');
  blocksTitle.textContent=t('blocksTitle'); recentLabel.textContent=t('recent'); favTitle.textContent=t('favTitle');
  linkPrivacy.textContent=t('privacy'); linkLegal.textContent=t('legal'); footerNote.textContent=t('footer');
  var _ts=document.getElementById('tabScan'); if(_ts){var x=_ts.querySelector('.tab-txt'); if(x)x.textContent=t('tabScan'); else _ts.textContent=t('tabScan');}
  var _tb=document.getElementById('tabBatch'); if(_tb){var x=_tb.querySelector('.tab-txt'); if(x)x.textContent=t('tabBatch'); else _tb.textContent=t('tabBatch');}
  var _ti=document.getElementById('tabInsc'); if(_ti){var x=_ti.querySelector('.tab-txt'); if(x)x.textContent=t('tabInsc'); else _ti.textContent=t('tabInsc');}
  var _tq=document.getElementById('tabQr'); if(_tq){var x=_tq.querySelector('.tab-txt'); if(x)x.textContent=t('tabQr'); else _tq.textContent=t('tabQr');}
  var _tr=document.getElementById('tabRich'); if(_tr){var x=_tr.querySelector('.tab-txt'); if(x)x.textContent=t('tabRich'); else _tr.textContent=t('tabRich');}
  var _rti=document.getElementById('richTitle'); if(_rti)_rti.textContent=t('richTitle');
  var _rh=document.getElementById('richHelp'); if(_rh)_rh.textContent=t('richHelp');
  var _rr=document.getElementById('richRun'); if(_rr)_rr.textContent=t('richRun');
  var _rn=document.getElementById('richNote'); if(_rn)_rn.textContent=t('richNote');
  var _bt=document.getElementById('batchTitle'); if(_bt)_bt.textContent=t('batchTitle');
  var _bh=document.getElementById('batchHelp'); if(_bh)_bh.textContent=t('batchHelp');
  var _br=document.getElementById('batchRunBtn'); if(_br)_br.textContent=t('batchRun');
  var _it=document.getElementById('inscTitle'); if(_it)_it.textContent=t('inscTitle');
  var _ih=document.getElementById('inscHelp'); if(_ih)_ih.textContent=t('inscHelp');
  var _ir=document.getElementById('inscRunBtn'); if(_ir)_ir.textContent=t('inscRun');
  var _qt=document.getElementById('qrTitle'); if(_qt)_qt.textContent=t('qrTitle');
  var _qh=document.getElementById('qrHelp'); if(_qh)_qh.textContent=t('qrHelp');
  var _qa=document.getElementById('qrLblAddr'); if(_qa)_qa.textContent=t('qrAddr');
  var _qm=document.getElementById('qrLblAmount'); if(_qm)_qm.textContent=t('qrAmount');
  var _qo=document.getElementById('qrLblMemo'); if(_qo)_qo.textContent=t('qrMemo');
  var _qr=document.getElementById('qrRunBtn'); if(_qr)_qr.textContent=t('qrMake');

  var _rmt=document.getElementById('roadmapTitle'); if(_rmt)_rmt.textContent=t('rmTitle');
  var _rms=document.getElementById('roadmapStatus'); if(_rms)_rms.textContent=t('rmStatus');
  var _rmm=document.getElementById('roadmapMeta'); if(_rmm)_rmm.textContent=t('rmMeta');
  var _rmp=document.getElementById('roadmapPill'); if(_rmp)_rmp.textContent=t('rmPill');
  var _rbd=document.getElementById('rmBadgeDone'); if(_rbd)_rbd.textContent=t('rmBadgeDone');
  var _rbn=document.getElementById('rmBadgeNext'); if(_rbn)_rbn.textContent=t('rmBadgeNext');
  var _rbl=document.getElementById('rmBadgeLater'); if(_rbl)_rbl.textContent=t('rmBadgeLater');
  var _tld=document.getElementById('tlDone'); if(_tld)_tld.textContent=t('rmBadgeDone');
  var _tln=document.getElementById('tlNext'); if(_tln)_tln.textContent=t('rmBadgeNext');
  var _tll=document.getElementById('tlLater'); if(_tll)_tll.textContent=t('rmBadgeLater');
  var _rn=document.getElementById('roadmapNote'); if(_rn)_rn.textContent=t('rmNote');
  function rmItem(ico, titleKey, descKey){
    return '<li><span class="rm-ico" aria-hidden="true">'+ico+'</span><span class="rm-body"><span class="rm-title">'+escapeHtml(t(titleKey))+'</span><span class="rm-desc">'+escapeHtml(t(descKey))+'</span></span></li>';
  }
  function rmGroup(titleKey, itemsHtml){
    return '<div class="rm-group"><div class="rm-group-title">'+escapeHtml(t(titleKey))+'</div><ul>'+itemsHtml+'</ul></div>';
  }
  var doneEl=document.getElementById('rmListDone');
  if(doneEl){
    doneEl.innerHTML =
      rmGroup('rmGrpExplorer',
        rmItem('✓','rmD1t','rmD1d')+rmItem('✓','rmD2t','rmD2d')+rmItem('✓','rmD3t','rmD3d')+
        rmItem('✓','rmD4t','rmD4d')+rmItem('✓','rmD5t','rmD5d')+rmItem('✓','rmD6t','rmD6d')+rmItem('✓','rmD7t','rmD7d')
      ) +
      rmGroup('rmGrpWallet',
        rmItem('✓','rmD8t','rmD8d')+rmItem('✓','rmD9t','rmD9d')+rmItem('✓','rmD10t','rmD10d')+rmItem('✓','rmD11t','rmD11d')+rmItem('✓','rmD12t','rmD12d')+rmItem('✓','rmD13t','rmD13d')
      );
  }
  var nextEl=document.getElementById('rmListNext');
  if(nextEl){
    nextEl.innerHTML = '<ul>'+
      rmItem('⚡','rmN1t','rmN1d')+rmItem('⚡','rmN2t','rmN2d')+rmItem('⚡','rmN3t','rmN3d')+
      '</ul>';
  }
  var laterEl=document.getElementById('rmListLater');
  if(laterEl){
    laterEl.innerHTML = '<ul>'+
      rmItem('⏱','rmL1t','rmL1d')+rmItem('⏱','rmL2t','rmL2d')+rmItem('⏱','rmL3t','rmL3d')+
      rmItem('⏱','rmL4t','rmL4d')+rmItem('⏱','rmL5t','rmL5d')+rmItem('⏱','rmL6t','rmL6d')+
      '</ul>';
  }

  var _tw=document.getElementById('tabWallet'); if(_tw){var x=_tw.querySelector('.tab-txt'); if(x)x.textContent=t('tabWallet');}
  var _mtw=document.getElementById('mTabWallet'); if(_mtw){var x=_mtw.querySelector('.tab-txt'); if(x)x.textContent=t('tabWallet');}
  var _wt=document.getElementById('walTitle'); if(_wt)_wt.textContent=t('walTitle');
  var _wk=document.getElementById('walKicker'); if(_wk)_wk.textContent=t('walKicker');
  var _ws=document.getElementById('walSub'); if(_ws)_ws.textContent=t('walSub');
  var _c1=document.getElementById('walChip1'); if(_c1)_c1.textContent=t('walChip1');
  var _c2=document.getElementById('walChip2'); if(_c2)_c2.textContent=t('walChip2');
  var _c3=document.getElementById('walChip3'); if(_c3)_c3.textContent=t('walChip3');
  var _c4=document.getElementById('walChip4'); if(_c4)_c4.textContent=t('walChip4');
  var _wlt=document.getElementById('walLinuxTitle'); if(_wlt)_wlt.textContent=t('walLinuxTitle');
  var _wlh=document.getElementById('walLinuxHint'); if(_wlh)_wlh.textContent=t('walLinuxHint');
  var _wwt=document.getElementById('walWinTitle'); if(_wwt)_wwt.textContent=t('walWinTitle');
  var _wwh=document.getElementById('walWinHint'); if(_wwh)_wwh.textContent=t('walWinHint');
  var _wl=document.getElementById('walLinux'); if(_wl)_wl.textContent=t('walLinux');
  var _ww=document.getElementById('walWin'); if(_ww)_ww.textContent=t('walWin');
  var _wmt=document.getElementById('walMacTitle'); if(_wmt)_wmt.textContent=t('walMacTitle');
  var _wmh=document.getElementById('walMacHint'); if(_wmh)_wmh.textContent=t('walMacHint');
  var _wm=document.getElementById('walMac'); if(_wm)_wm.textContent=t('walMac');
  var _wgo=document.getElementById('walGuideOs'); if(_wgo)_wgo.textContent=t('walGuideOs');
  var _wgt=document.getElementById('walGuideTitle'); if(_wgt)_wgt.textContent=t('walGuideTitle');
  var _wgh=document.getElementById('walGuideHint'); if(_wgh)_wgh.textContent=t('walGuideHint');
  var _wg=document.getElementById('walGuide'); if(_wg)_wg.textContent=t('walGuide');
  var _wleg=document.getElementById('walLegal'); if(_wleg)_wleg.textContent=t('walLegal');
  var _tr=document.getElementById('tabRoadmap'); if(_tr){ var tx=_tr.querySelector('.tab-txt'); if(tx)tx.textContent=t('tabRoadmap'); }
  var _mtr=document.getElementById('mTabRoadmap'); if(_mtr){ var mtx=_mtr.querySelector('.tab-txt'); if(mtx)mtx.textContent=t('tabRoadmap'); }


  privTitle.textContent=t('privTitle'); legalTitle.textContent=t('legalTitle');
  privBody.innerHTML=privacyHtml(); legalBody.innerHTML=legalHtml();
  backFromPrivacy.textContent=t('back'); backFromLegal.textContent=t('back');
  langBtn.textContent=lang==='de'?'EN':'DE';
  const th=document.documentElement.getAttribute('data-theme')||'dark';
  themeBtn.textContent=th==='dark'?t('themeLight'):t('themeDark');
  updateNetBtn();
  if(lastBlocksCache.length) renderBlocksList(lastBlocksCache);
  else blocksList.innerHTML='<div style="color:var(--muted);font-size:.85rem">'+escapeHtml(t('blocksLoading'))+'</div>';
  renderRecent(); renderFavs();
}

const home=document.getElementById('home'), statusEl=document.getElementById('status'), resultEl=document.getElementById('result');
const privacyPage=document.getElementById('page-datenschutz'), legalPage=document.getElementById('page-rechtliches');
const q=document.getElementById('q'), netBtn=document.getElementById('netBtn'), themeBtn=document.getElementById('themeBtn'), langBtn=document.getElementById('langBtn');
const scanBtn=document.getElementById('scanBtn'), heroTitle=document.getElementById('heroTitle'), heroSub=document.getElementById('heroSub');
const lblPrice=document.getElementById('lblPrice'), lblPriceEur=document.getElementById('lblPriceEur'), lblChange=document.getElementById('lblChange');
const lblHeight=document.getElementById('lblHeight'), lblBlocks=document.getElementById('lblBlocks'), lblDiff=document.getElementById('lblDiff'), lblDiffSub=document.getElementById('lblDiffSub');
const lblTx12=document.getElementById('lblTx12'), lblSum=document.getElementById('lblSum'), changeSub=document.getElementById('changeSub');
const chartTitle=document.getElementById('chartTitle'), lblOlder=document.getElementById('lblOlder'), lblNewer=document.getElementById('lblNewer');
const blocksTitle=document.getElementById('blocksTitle'), blocksList=document.getElementById('blocksList');
const recentLabel=document.getElementById('recentLabel'), favTitle=document.getElementById('favTitle');
/* c18: the old second footer was removed; keep detached stand-ins so existing code keeps working */
const linkPrivacy=document.getElementById('linkPrivacy')||document.createElement('a'), linkLegal=document.getElementById('linkLegal')||document.createElement('a'), footerNote=document.getElementById('footerNote')||document.createElement('div');
const privTitle=document.getElementById('privTitle'), legalTitle=document.getElementById('legalTitle'), privBody=document.getElementById('privBody'), legalBody=document.getElementById('legalBody');
const backFromPrivacy=document.getElementById('backFromPrivacy'), backFromLegal=document.getElementById('backFromLegal');

document.documentElement.setAttribute('data-theme', localStorage.getItem(THEME_KEY)||'dark');
themeBtn.onclick=()=>{const n=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';document.documentElement.setAttribute('data-theme',n);localStorage.setItem(THEME_KEY,n);themeBtn.textContent=n==='dark'?t('themeLight'):t('themeDark')};
langBtn.onclick=()=>{if(window.Kallubi)window.Kallubi.setLanguage(lang==='de'?'en':'de',true);else{lang=lang==='de'?'en':'de';localStorage.setItem(LANG_KEY,lang);applyLang()}};


/* Known address labels (public community / disclosure attributions – not official guarantees) */
var ADDRESS_LABELS={
  /* Gate.io */
  '1G47mSr3oANXMafVrR8UC4pzV7FEAzo3r9':{name:'Gate.io',kind:'hot',note:'Community-attributed Gate.io hot wallet'},
  '162bzZT2hJfv5Gm3ZmWfWfHJjCtMD6rHhw':{name:'Gate.io',kind:'cold',note:'Community-attributed Gate.io cold wallet (bitcoinsv.it / bitinfocharts)'},
  '16G1xYBbiNG78LSuZdMqp6tux5xvVp9Wxh':{name:'Gate.io',kind:'exchange',note:'Community-attributed (CoinCarp / community lists)'},
  /* KuCoin */
  '1P4t7z8SwnajLpSap3eRpWMXtYBPpnjW9t':{name:'KuCoin',kind:'hot',note:'Community-attributed KuCoin hot wallet (likely)'},
  /* Korbit – official proof of reserves (insights.korbit.co.kr/reserves/address/bsv, 2026-08-21) */
  '1K7sn6TT82Z7NAzReCsSQpaPhhH4EFyx9u':{name:'Korbit',kind:'exchange',note:'Official Korbit BSV reserve address (PoR disclosure)'},
  '1QKD4GM3cAp7ukGe6Vwp5dsJqh6kC9W3vX':{name:'Korbit',kind:'exchange',note:'Official Korbit BSV reserve address (PoR disclosure)'},
  '1Limwkww3Bhdn7Zka1tHqAhrzu6RH2iFmz':{name:'Korbit',kind:'exchange',note:'Korbit BSV reserve (PoR list; checksum-verified)'},
  '17GdUfV5TEPgRGtCvhKKHfycr7fj5z5p6t':{name:'Korbit',kind:'exchange',note:'Official Korbit BSV reserve address (PoR disclosure)'},
  '12C5UDiDQBkREdq9MqSs26e7vHsdEBtgLv':{name:'Korbit',kind:'exchange',note:'Official Korbit BSV reserve address (PoR disclosure)'},
  /* Other known */
  '1LdRcdxfbSnmCYYNdeYpUnztiYzVfBEQeC':{name:'HTX (Huobi)',kind:'cold',note:'Community-attributed (bitcoinsv.it rich list)'},
  '1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF':{name:'Mt. Gox hack',kind:'historic',note:'Historic stolen-funds address (Bitcoin (BTC) era, still on chain)'},
  '1JCtg7CEqifVoTjEiCDSAJzqk2AAWsZtY6':{name:'Bitfinex',kind:'cold',note:'Published Bitfinex BSV cold wallet'},
  '1A6ud3LrKkPqkwrbGmxu84YTsaJX51SmW':{name:'Upbit (likely)',kind:'cold',note:'Community analysis: exchange-style cold custody, often attributed to Upbit (bitcoinsv.it) – not official disclosure'},
  '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa':{name:'Genesis (Satoshi)',kind:'historic',note:'Genesis block coinbase – not an exchange'},
  '1MgZkbYJsvsgJdTG87SehaqoQCwfvYJjhn':{name:'TAAL',kind:'exchange',note:'Tagged TAAL_MINER on public BSV rich lists (bitcoinsv.it)'}
};
function getAddrLabel(addr){
  if(!addr) return null;
  return ADDRESS_LABELS[addr] || ADDRESS_LABELS[String(addr).trim()] || null;
}
function walletTagHtml(addr){
  var L=getAddrLabel(addr);
  if(!L) return '';
  var cls='wallet-tag '+(L.kind||'exchange');
  var kindTxt=L.kind==='cold'?'Cold':(L.kind==='hot'?'Hot':(L.kind==='historic'?'Historic':'Wallet'));
  return '<span class="'+cls+'" title="'+escapeHtml(L.note||'')+'">'+escapeHtml(L.name)+' · '+kindTxt+'</span>';
}
function walletTagRowHtml(addr){
  var L=getAddrLabel(addr);
  if(!L) return '';
  return '<div class="wallet-tag-row">'+walletTagHtml(addr)+
    (L.note?('<span style="font-size:.72rem;color:var(--muted)">'+escapeHtml(L.note)+'</span>'):'')+
    '</div>';
}


function computeActivityScore(address, balance, history, utxos){
  history = Array.isArray(history) ? history : [];
  utxos = Array.isArray(utxos) ? utxos : [];
  var confirmed = 0;
  if(balance){
    if(typeof balance.confirmed === 'number') confirmed = balance.confirmed;
    else if(balance.confirmed && typeof balance.confirmed === 'object') confirmed = Number(balance.confirmed.confirmed||0);
  }
  var n = history.length;
  var u = utxos.length;
  var heights = history.map(function(h){ return Number(h.height); }).filter(function(h){ return Number.isFinite(h) && h > 0; });
  var span = 0;
  if(heights.length >= 2){
    span = Math.max.apply(null, heights) - Math.min.apply(null, heights);
  }
  // Heuristic (visible history is often capped by API ~1000)
  var label = 'unclear';
  var score = 0;
  if(n >= 400 || (n >= 150 && u >= 20)) { label = 'exchange'; score = 80; }
  else if(n >= 80 && u >= 10) { label = 'hot'; score = 60; }
  else if(n <= 25 && confirmed >= 50e8) { label = 'cold'; score = 70; } // >= 50 BSV, few visible txs
  else if(n <= 15 && u <= 5) { label = 'cold'; score = 55; }
  else if(n >= 40) { label = 'hot'; score = 45; }
  else { label = 'unclear'; score = 30; }

  // known labels override display name but keep score
  var known = getAddrLabel(address);
  return {
    label: label,
    score: score,
    n: n,
    u: u,
    confirmed: confirmed,
    span: span,
    capped: n >= 1000,
    known: known
  };
}
function activityBadgeClass(label){
  if(label==='exchange') return 'exchange';
  if(label==='cold') return 'cold';
  if(label==='hot') return 'hot';
  return 'unclear';
}
function activityLabelText(label){
  if(label==='exchange') return t('actExchange');
  if(label==='cold') return t('actCold');
  if(label==='hot') return t('actHot');
  return t('actUnclear');
}
function activityScoreHtml(address, balance, history, utxos){
  var s = computeActivityScore(address, balance, history, utxos);
  var html = '<div class="act-box"><div class="act-title">'+escapeHtml(t('actTitle'))+'</div>';
  html += '<span class="act-badge '+activityBadgeClass(s.label)+'">'+escapeHtml(activityLabelText(s.label))+'</span>';
  html += '<div class="act-metrics">';
  html += '<span>'+escapeHtml(t('actTx'))+': <strong>'+s.n+(s.capped?'+':'')+'</strong></span>';
  html += '<span>'+escapeHtml(t('actUtxo'))+': <strong>'+s.u+'</strong></span>';
  html += '<span>'+escapeHtml(t('actBal'))+': <strong>'+escapeHtml(satToBsv(s.confirmed))+'</strong></span>';
  if(s.span) html += '<span>'+escapeHtml(t('actSpan'))+': <strong>'+s.span.toLocaleString()+'</strong></span>';
  html += '</div>';
  html += '<p style="margin:.45rem 0 0;font-size:.72rem;color:var(--muted);line-height:1.35">'+escapeHtml(t('actHint'))+'</p>';
  html += '</div>';
  return html;
}

function apiBase(){return 'https://api.whatsonchain.com/v1/bsv/'+network}
function explorerTx(id){return network==='main'?'https://whatsonchain.com/tx/'+id:'https://test.whatsonchain.com/tx/'+id}
function explorerAddr(a){return network==='main'?'https://whatsonchain.com/address/'+a:'https://test.whatsonchain.com/address/'+a}
function explorerBlock(h){return network==='main'?'https://whatsonchain.com/block-height/'+h:'https://test.whatsonchain.com/block-height/'+h}
function updateNetBtn(){netBtn.textContent=network==='main'?t('mainnet'):t('testnet');netBtn.classList.toggle('active',network==='test')}
netBtn.onclick=()=>{network=network==='main'?'test':'main';localStorage.setItem(NET_KEY,network);updateNetBtn();setUrlParams({});showHome();kxLiveNetSwitch()};

function hidePages(){privacyPage.classList.add('hidden');legalPage.classList.add('hidden')}
function showHome(clearUrl){hidePages();var batch=document.getElementById('panel-batch');var insc=document.getElementById('panel-insc');var qr=document.getElementById('panel-qr');var rich=document.getElementById('panel-rich');var roadmap=document.getElementById('panel-roadmap');var wallet=document.getElementById('panel-wallet');if(batch)batch.classList.add('hidden');if(insc)insc.classList.add('hidden');if(qr)qr.classList.add('hidden');if(rich)rich.classList.add('hidden');if(roadmap)roadmap.classList.add('hidden');if(wallet)wallet.classList.add('hidden');document.querySelectorAll('#navTabs .tab, #mobileNav .tab').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-panel')==='scan')});home.classList.remove('hidden');statusEl.classList.add('hidden');resultEl.classList.add('hidden');resultEl.innerHTML='';statusEl.innerHTML='';renderRecent();renderFavs();if(clearUrl!==false)setUrlParams({})}
function showPrivacy(){home.classList.add('hidden');resultEl.classList.add('hidden');statusEl.classList.add('hidden');legalPage.classList.add('hidden');privacyPage.classList.remove('hidden');window.scrollTo(0,0)}
function showLegal(){home.classList.add('hidden');resultEl.classList.add('hidden');statusEl.classList.add('hidden');privacyPage.classList.add('hidden');legalPage.classList.remove('hidden');window.scrollTo(0,0)}
var homeLink=document.getElementById('homeLink');if(homeLink)homeLink.onclick=e=>{e.preventDefault();if(typeof setPanel==='function')setPanel('scan');else showHome()};
linkPrivacy.onclick=e=>{e.preventDefault();showPrivacy()};
linkLegal.onclick=e=>{e.preventDefault();showLegal()};
backFromPrivacy.onclick=showHome; backFromLegal.onclick=showHome;

function setStatus(text,err){hidePages();home.classList.add('hidden');resultEl.classList.add('hidden');statusEl.classList.remove('hidden');statusEl.className='msg '+(err?'err':'load');statusEl.innerHTML=err?escapeHtml(text):'<span class="spinner"></span>'+escapeHtml(text)}
function escapeHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function short(s,n){n=n||10;if(!s)return '–';s=String(s);return s.length<=n*2?s:s.slice(0,n)+'…'+s.slice(-n)}
function toCsv(rows){return rows.map(function(r){return r.map(function(c){c=String(c==null?'':c);if(/[",\n]/.test(c))c='"'+c.replace(/"/g,'""')+'"';return c}).join(',')}).join('\n')}
function downloadText(filename,text){var blob=new Blob([text],{type:(filename.endsWith('.json')?'application/json':filename.endsWith('.csv')?'text/csv':'text/plain')+';charset=utf-8'});var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},500)}
function relTime(ts){if(!ts)return '';var sec=Math.max(0,Math.floor(Date.now()/1000-Number(ts)));if(sec<45)return t('relJust');if(sec<3600)return tFill('relMin',{n:String(Math.floor(sec/60))});if(sec<86400)return tFill('relHours',{n:String(Math.floor(sec/3600))});return tFill('relDays',{n:String(Math.floor(sec/86400))});}
function satToBsv(sats){if(sats==null||isNaN(Number(sats)))return '–';return (Number(sats)/1e8).toFixed(8)+' BSV'}
function formatTx(n){n=Number(n)||0;if(n>=1e6)return (n/1e6).toFixed(n>=1e7?0:1).replace(/\.0$/,'')+'M';if(n>=1e3)return (n/1e3).toFixed(n>=1e4?0:1).replace(/\.0$/,'')+'k';return String(Math.round(n))}
function formatBytes(n){n=Number(n)||0;if(n>=1e6)return (n/1e6).toFixed(2)+' MB';if(n>=1e3)return (n/1e3).toFixed(1)+' KB';return n+' B'}
function formatDiff(d){d=Number(d);if(!isFinite(d))return '–';if(d>=1e12)return (d/1e12).toFixed(2)+'T';if(d>=1e9)return (d/1e9).toFixed(2)+'B';if(d>=1e6)return (d/1e6).toFixed(2)+'M';return d.toFixed(0)}
function localeTag(){return lang==='en'?'en-GB':'de-DE'}

function copyText(text,btn){if(!text)return;var done=function(){if(!btn)return;var old=btn.textContent;btn.textContent=t('copied');setTimeout(()=>{btn.textContent=old},1200)},manual=function(){if(fallbackCopy(text)){done();return}if(!btn)return;btn.textContent=lang==='de'?'Manuell kopieren':'Copy manually';var n=btn.parentElement.querySelector('.ks-manual-copy');if(!n){n=document.createElement('code');n.className='ks-manual-copy';n.style.cssText='display:block;overflow-wrap:anywhere;user-select:all;width:100%';btn.parentElement.appendChild(n)}n.textContent=text};try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done,manual);return}}catch(e){}manual()}
function fallbackCopy(text){var focus=document.activeElement,ta=document.createElement('textarea'),success=false;ta.value=text;ta.style.cssText='position:fixed;left:-9999px';document.body.appendChild(ta);ta.select();try{success=document.execCommand('copy')===true}catch(e){}ta.remove();if(focus&&document.contains(focus))focus.focus({preventScroll:true});return success}

function copyBtnHtml(label,value){return '<button type="button" class="btn btn-ghost btn-sm copy-btn" data-copy="'+escapeHtml(value)+'">'+escapeHtml(label)+'</button>'}
function bindCopyButtons(root){(root||document).querySelectorAll('.copy-btn').forEach(b=>b.onclick=()=>copyText(b.getAttribute('data-copy'),b))}

function ksViewKey(u){var p=u.searchParams;return ['page','tool','height','block','tx','addr','net'].map(k=>k+':'+(p.get(k)||'')).join('|')}
function setUrlParams(params){if(ksReplaying)return;const old=new URL(location.href),url=new URL(location.href);['tx','addr','block','height','net','lang','tool','page'].forEach(k=>url.searchParams.delete(k));Object.keys(params||{}).forEach(k=>{if(params[k]!=null&&params[k]!=='')url.searchParams.set(k,params[k])});url.searchParams.set('net',network==='test'?'test':'main');url.searchParams.set('lang',lang);url.hash='';var m=ksViewKey(old)===ksViewKey(url)?'replaceState':'pushState';history[m]({kallubi:true},'',url.href);window.dispatchEvent(new Event('kallubi-view'))}
function currentShareUrl(){return window.location.href}
function readDeepLink(){const p=new URLSearchParams(window.location.search);const net=p.get('net');if(net==='test'||net==='main'){network=net;localStorage.setItem(NET_KEY,network)}
const l=p.get('lang');if(l==='de'||l==='en'){lang=l;localStorage.setItem(LANG_KEY,lang)}
if(p.get('tx'))return{kind:'tx',id:p.get('tx')};if(p.get('addr'))return{kind:'addr',id:p.get('addr')};
if(p.get('block'))return{kind:'block',id:p.get('block')};if(p.get('height'))return{kind:'height',id:p.get('height')};return null}

function getFavs(){try{return JSON.parse(localStorage.getItem(FAV_KEY)||'[]')}catch(e){return []}}
function setFavs(list){localStorage.setItem(FAV_KEY,JSON.stringify(list.slice(0,30)))}
function isFav(kind,id){return getFavs().some(x=>x.kind===kind&&x.id===id&&x.net===network)}
function toggleFav(kind,id){let list=getFavs();const i=list.findIndex(x=>x.kind===kind&&x.id===id&&x.net===network);if(i>=0)list.splice(i,1);else list.unshift({kind,id,net:network,t:Date.now()});setFavs(list);renderFavs()}
function renderFavs(){const box=document.getElementById('favBox'),listEl=document.getElementById('favList');
const list=getFavs().filter(x=>x.net===network);if(!list.length){box.classList.add('hidden');return}box.classList.remove('hidden');
listEl.innerHTML=list.map(x=>{const label=x.kind==='addr'?'Addr':(x.kind==='height'||x.kind==='block'?'Block':'TX');
return '<div class="row"><button type="button" class="linkish mono" data-k="'+x.kind+'" data-id="'+escapeHtml(x.id)+'">'+label+' · '+escapeHtml(short(x.id,14))+'</button><button type="button" class="btn btn-ghost btn-sm" data-rm="1" data-k="'+x.kind+'" data-id="'+escapeHtml(x.id)+'">'+escapeHtml(t('remFav'))+'</button></div>'}).join('');
listEl.querySelectorAll('[data-k]').forEach(b=>{if(b.hasAttribute('data-rm'))b.onclick=()=>{toggleFav(b.dataset.k,b.dataset.id)};else b.onclick=()=>{q.value=b.dataset.id;runLookup(b.dataset.k,b.dataset.id).catch(handleErr)}})}


function getBalMap(){try{return JSON.parse(localStorage.getItem(BAL_KEY)||'{}')}catch(e){return {}}}
function setBalMap(m){localStorage.setItem(BAL_KEY,JSON.stringify(m))}
async function checkWatchlistAlerts(){
  var box=document.getElementById('alertBox');if(!box)return;
  var favs=getFavs().filter(function(x){return x.net===network&&x.kind==='addr'});
  if(!favs.length){box.classList.add('hidden');return}
  box.classList.remove('hidden');box.innerHTML='<span class="spinner"></span>'+escapeHtml(t('checkingAlerts'));
  var map=getBalMap();var notes=[];
  for(var i=0;i<Math.min(favs.length,8);i++){
    var a=favs[i].id;
    try{
      var r=await fetch(apiBase()+'/address/'+encodeURIComponent(a)+'/balance');
      if(!r.ok)continue;var b=await r.json();var conf=b.confirmed!=null?b.confirmed:0;
      var key=network+'|'+a;var prev=map[key];
      if(prev!=null&&Number(prev)!==Number(conf)){
        notes.push({a:a,from:prev,to:conf});
      }
      map[key]=conf;
    }catch(e){}
  }
  setBalMap(map);
  if(!notes.length){box.innerHTML='<strong>'+escapeHtml(t('alertsTitle'))+'</strong><div style="margin-top:.35rem;color:var(--muted)">'+escapeHtml(t('alertNone'))+'</div>';return}
  box.innerHTML='<strong>'+escapeHtml(t('alertsTitle'))+'</strong>'+notes.map(function(n){
    return '<div style="margin-top:.4rem">'+escapeHtml(t('alertBal'))+': <button type="button" class="btn-linkish mono" data-alert-addr="'+escapeHtml(n.a)+'">'+escapeHtml(short(n.a,12))+'</button> · '+escapeHtml(satToBsv(n.from))+' → '+escapeHtml(satToBsv(n.to))+'</div>';
  }).join('');
  box.querySelectorAll('[data-alert-addr]').forEach(function(b){b.onclick=function(){q.value=b.getAttribute('data-alert-addr');lookupAddr(b.getAttribute('data-alert-addr')).catch(handleErr)}});
}

function pushRecent(kind,id){let list=[];try{list=JSON.parse(localStorage.getItem(RECENT_KEY)||'[]')}catch(e){}
list=list.filter(x=>!(x.id===id&&x.net===network));list.unshift({kind,id,net:network,t:Date.now()});localStorage.setItem(RECENT_KEY,JSON.stringify(list.slice(0,8)))}
function renderRecent(){const box=document.getElementById('recentBox'),listEl=document.getElementById('recentList');
let list=[];try{list=JSON.parse(localStorage.getItem(RECENT_KEY)||'[]')}catch(e){}
list=list.filter(x=>x.net===network);if(!list.length){box.classList.add('hidden');return}box.classList.remove('hidden');
listEl.innerHTML=list.map(x=>{const label=x.kind==='addr'?'Addr':(x.kind==='block'||x.kind==='height'?'Block':'TX');
return '<button type="button" data-id="'+escapeHtml(x.id)+'" data-kind="'+x.kind+'">'+label+' · '+escapeHtml(short(x.id,14))+'</button>'}).join('');
listEl.querySelectorAll('button').forEach(b=>b.onclick=()=>{q.value=b.dataset.id;runLookup(b.dataset.kind,b.dataset.id).catch(handleErr)})}

function decodeOpReturnAsm(asm){if(!asm||asm.indexOf('OP_RETURN')===-1)return null;const parts=asm.split(/\s+/);const idx=parts.indexOf('OP_RETURN');const rest=parts.slice(idx+1);if(!rest.length)return'(empty)';
const chunks=[];for(let i=0;i<rest.length;i++){const p=rest[i];if(/^[0-9a-fA-F]+$/.test(p)&&p.length%2===0){try{const bytes=p.match(/.{1,2}/g).map(h=>parseInt(h,16));const text=new TextDecoder('utf-8',{fatal:false}).decode(new Uint8Array(bytes));
let ok=true;for(let j=0;j<text.length;j++){const c=text[j];if(!(c==='\n'||c==='\t'||c>=' ')){ok=false;break}}chunks.push(ok&&text.trim()?text:'0x'+p)}catch(e){chunks.push('0x'+p)}}else if(String(p).indexOf('OP_')!==0)chunks.push(p)}return chunks.join('\n')||asm}

async function lookupTx(txid){const ksToken=++ksLookupEpoch;try{const id=txid.trim().toLowerCase();if(!/^[0-9a-f]{64}$/.test(id))throw new Error(t('errTxid'));setStatus(t('loadTx'));
const res=await fetch(apiBase()+'/tx/'+id);if(res.status===404)throw new Error(t('errTx404'));if(!res.ok)throw new Error(t('errApi')+res.status);
const tx=await res.json();const txSrc=kxSrcOf(res);let hex='';try{const hr=await fetch(apiBase()+'/tx/'+id+'/hex');if(hr.ok)hex=await hr.text()}catch(e){}
if(ksToken!==ksLookupEpoch)return;pushRecent('tx',id);setUrlParams({tx:id});kxCurSrc=txSrc;renderTx(tx,hex)}catch(e){if(ksToken!==ksLookupEpoch)return;throw e}}
/* base58check validation (version byte + 4-byte double-SHA256 checksum), used by the address lookup and the payment QR */
var KS_B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
async function ksAddrValid(a){
  try{
    a=String(a||'').trim();var bytes=[];
    for(var i=0;i<a.length;i++){var c=KS_B58.indexOf(a.charAt(i));if(c<0)return false;var carry=c;for(var j=0;j<bytes.length;j++){carry+=bytes[j]*58;bytes[j]=carry&255;carry>>=8}while(carry>0){bytes.push(carry&255);carry>>=8}}
    for(var k=0;k<a.length&&a.charAt(k)==='1';k++)bytes.push(0);
    bytes.reverse();
    if(bytes.length!==25)return false;
    if([0x00,0x05,0x6f,0xc4].indexOf(bytes[0])<0)return false;
    if(!(window.crypto&&crypto.subtle))return true;   /* no WebCrypto (very old browser): do not block the lookup */
    var u=new Uint8Array(bytes.slice(0,21));
    var h1=await crypto.subtle.digest('SHA-256',u),h2=new Uint8Array(await crypto.subtle.digest('SHA-256',h1));
    for(var m=0;m<4;m++)if(h2[m]!==bytes[21+m])return false;
    return true;
  }catch(e){return true}
}
function ksBadAddrText(){return lang==='de'?'Das ist keine gültige BSV-Adresse. Bitte auf Tippfehler prüfen.':'That is not a valid BSV address. Please check it for typos.'}
async function lookupAddr(address){const ksToken=++ksLookupEpoch;try{const a=address.trim();if(!/^[123mn][1-9A-HJ-NP-Za-km-z]{24,39}$/.test(a))throw new Error(t('errAddr'));if(!(await ksAddrValid(a)))throw new Error(ksBadAddrText());setStatus(t('loadAddr'));
const infoRes=await fetch(apiBase()+'/address/'+encodeURIComponent(a)+'/balance');
const histRes=await fetch(apiBase()+'/address/'+encodeURIComponent(a)+'/history');
const utxoRes=await fetch(apiBase()+'/address/'+encodeURIComponent(a)+'/unspent');
if(infoRes.status===404||histRes.status===404)throw new Error(t('errAddr404'));
if(!infoRes.ok)throw new Error(t('errApi')+infoRes.status);if(!histRes.ok)throw new Error(t('errApi')+histRes.status);
const balance=await infoRes.json();let history=await histRes.json();if(!Array.isArray(history))history=[];
kxAddrNext=(network==='main'&&kxSrcOf(histRes)==='node')?(histRes.headers.get('X-Kallubi-Next')||null):null;
let utxos=[];if(utxoRes.ok){try{utxos=await utxoRes.json()}catch(e){}if(!Array.isArray(utxos))utxos=[]}
if(ksToken!==ksLookupEpoch)return;pushRecent('addr',a);setUrlParams({addr:a});renderAddr(a,balance,history,utxos)}catch(e){if(ksToken!==ksLookupEpoch)return;throw e}}
async function lookupBlockByHeight(height){const ksToken=++ksLookupEpoch;try{const h=parseInt(String(height).trim(),10);if(!Number.isFinite(h)||h<0)throw new Error(t('errHeight'));setStatus(t('loadBlock')+' '+h);
const res=await fetch(apiBase()+'/block/height/'+h);if(res.status===404)throw new Error(t('errBlock404'));if(!res.ok)throw new Error(t('errApi')+res.status);
const block=await res.json();if(ksToken!==ksLookupEpoch)return;kxCurSrc=kxSrcOf(res);pushRecent('height',String(h));setUrlParams({height:String(h)});txListExpanded=false;renderBlock(block)}catch(e){if(ksToken!==ksLookupEpoch)return;throw e}}
async function lookupBlockByHash(hash){const ksToken=++ksLookupEpoch;try{const id=hash.trim().toLowerCase();if(!/^[0-9a-f]{64}$/.test(id))throw new Error(t('errHash'));setStatus(t('loadBlock'));
const res=await fetch(apiBase()+'/block/hash/'+id);if(res.status===404)throw new Error(t('errBlock404'));if(!res.ok)throw new Error(t('errApi')+res.status);
const block=await res.json();if(ksToken!==ksLookupEpoch)return;kxCurSrc=kxSrcOf(res);pushRecent('block',id);setUrlParams({block:id});txListExpanded=false;renderBlock(block)}catch(e){if(ksToken!==ksLookupEpoch)return;throw e}}
function runLookup(kind,id){if(kind==='tx')return lookupTx(id);if(kind==='addr')return lookupAddr(id);if(kind==='height')return lookupBlockByHeight(id);if(kind==='block')return lookupBlockByHash(id);return detectAndLookup(id)}
function detectAndLookup(raw){const v=raw.trim();if(!v)throw new Error(t('errEmpty'));if(/^\d+$/.test(v)&&v.length<=8)return lookupBlockByHeight(v);
if(/^[0-9a-fA-F]{64}$/.test(v))return lookupTx(v).catch(err=>{if(/not found|nicht gefunden|404/i.test(String(err.message)))return lookupBlockByHash(v);throw err});return lookupAddr(v)}

function shareBtn(){return '<button class="btn btn-ghost" type="button" id="shareBtn">'+escapeHtml(t('share'))+'</button>'}
function bindShare(){const b=document.getElementById('shareBtn');if(b)b.onclick=()=>copyText(currentShareUrl(),b)}
function favBtn(kind,id){const on=isFav(kind,id);return '<button class="btn btn-ghost" type="button" id="favBtn">'+(on?'★ ':'☆ ')+escapeHtml(on?t('remFav'):t('addFav'))+'</button>'}
function bindFav(kind,id){const b=document.getElementById('favBtn');if(b)b.onclick=()=>{toggleFav(kind,id);b.textContent=(isFav(kind,id)?'★ ':'☆ ')+(isFav(kind,id)?t('remFav'):t('addFav'))}}

/* phase1c15-5: transaction fee = sum(inputs) - sum(outputs).
   WhatsOnChain /tx/<id> carries no input values, so they are read from the previous transactions with ONE bulk call
   POST /txs (max. 20 txids per call), through the WoC throttle above (2 parallel, >= 350 ms apart, 429 backoff).
   Cost: +1 WoC call per 20 distinct previous transactions, max. 3 calls (60 previous tx); more -> no fee ('–').
   Coinbase: no fee (label). Any missing / unknown value or a negative result -> '–' (never a guess). */
var KX_FEE_MAX_PARENTS=60,KX_FEE_BATCH=20;
function kxIsCoinbase(tx){var v=tx&&tx.vin||[];return v.length===1&&!!v[0].coinbase&&!v[0].txid}
/* Strict: only real finite numbers or non-empty plain numeric strings count. null, '', booleans, objects, arrays,
   undefined and NaN are UNKNOWN (null) and never coerced to 0 sats, so a missing amount can never invent a fee. */
function kxSat(v){var n;if(typeof v==='number')n=v;else if(typeof v==='string'&&/^\s*\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\s*$/.test(v))n=Number(v);else return null;
  return Number.isFinite(n)&&n>=0?Math.round(n*1e8):null}
/* output index: only a real non-negative integer or a plain digit string; null/''/booleans are unknown (not 0) */
function kxIdx(v){var n=typeof v==='number'?v:(typeof v==='string'&&/^\d+$/.test(v)?Number(v):NaN);return Number.isInteger(n)&&n>=0?n:NaN}
async function kxTxFee(tx){
  var vin=tx.vin||[],vout=tx.vout||[];
  if(kxIsCoinbase(tx))return{coinbase:true};
  if(!vin.length||!vout.length)return null;
  var outSum=0;for(var i=0;i<vout.length;i++){var o=kxSat(vout[i].value);if(o==null)return null;outSum+=o}
  var need={},ids=[];
  for(var k=0;k<vin.length;k++){var p=vin[k],pid=String(p.txid||'').toLowerCase(),n=kxIdx(p.vout);
    if(!/^[0-9a-f]{64}$/.test(pid)||!Number.isInteger(n)||n<0)return null;
    if(!need[pid]){need[pid]=1;ids.push(pid)}}
  if(ids.length>KX_FEE_MAX_PARENTS)return null;
  var outs={};
  for(var b=0;b<ids.length;b+=KX_FEE_BATCH){
    var part=ids.slice(b,b+KX_FEE_BATCH);
    var r=await fetch(apiBase()+'/txs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({txids:part})});
    if(!r.ok)return null;
    var arr=await r.json();if(!Array.isArray(arr))return null;
    arr.forEach(function(x){if(x&&typeof x.txid==='string'&&Array.isArray(x.vout)&&!x.error)outs[x.txid.toLowerCase()]=x.vout});
  }
  var inSum=0,vals=[];
  for(var m=0;m<vin.length;m++){var q=vin[m],list=outs[String(q.txid).toLowerCase()],nn=kxIdx(q.vout),hit=null;
    if(!list)return null;
    for(var z=0;z<list.length;z++){if(kxIdx(list[z].n)===nn){hit=list[z];break}}
    var sv=hit?kxSat(hit.value):null;if(sv==null)return null;
    inSum+=sv;vals.push(sv)}
  var fee=inSum-outSum;
  if(!Number.isSafeInteger(fee)||fee<0)return null;
  return{fee:fee,inSum:inSum,outSum:outSum,vals:vals};
}
function kxFeeHtml(r,size){
  var s=escapeHtml(Number(r.fee).toLocaleString(localeTag()))+' sats';
  if(size>0){var per=r.fee/size;s+='<div style="font-size:.72rem;color:var(--muted);font-weight:500">'+escapeHtml(per.toLocaleString(localeTag(),{maximumSignificantDigits:3}))+' sat/B · '+escapeHtml((r.fee/1e8).toFixed(8))+' BSV</div>'}
  return s;
}
async function kxTxFeeFill(tx,id){
  var cell=document.getElementById('txFeeVal');if(!cell||cell.dataset.txid!==id)return;
  if(kxIsCoinbase(tx)){cell.title=t('feeCbTip');return}
  var r=null;try{r=await kxTxFee(tx)}catch(e){r=null}
  cell=document.getElementById('txFeeVal');if(!cell||cell.dataset.txid!==id)return;   // the user opened something else meanwhile
  if(!r||r.fee==null){cell.innerHTML='–<div style="font-size:.72rem;color:var(--muted);font-weight:500">'+escapeHtml(t('feeNaShort'))+'</div>';cell.title=t('feeNa');cell.setAttribute('aria-label',t('fee')+': '+t('feeNa'));return}
  cell.innerHTML=kxFeeHtml(r,Number(tx.size)||0);cell.title=t('feeTip');
  resultEl.querySelectorAll('[data-vinv]').forEach(function(e){var i=Number(e.getAttribute('data-vinv'));if(r.vals[i]!=null){e.textContent=satToBsv(r.vals[i]);e.removeAttribute('data-vinv')}});
}
function renderTx(tx,hex){statusEl.classList.add('hidden');resultEl.classList.remove('hidden');home.classList.add('hidden');hidePages();
const id=tx.txid||tx.hash;const confirmed=(tx.confirmations||0)>0;const timeStr=tx.time?new Date(tx.time*1000).toLocaleString(localeTag()):'–';const rel=tx.time?(' · '+relTime(tx.time)):'';
const ops=[];(tx.vout||[]).forEach((v,i)=>{const asm=v.scriptPubKey&&v.scriptPubKey.asm;if(asm&&asm.indexOf('OP_RETURN')!==-1)ops.push({n:i,text:decodeOpReturnAsm(asm),asm})});
const vins=(typeof kxIsCoinbase==='function'&&kxIsCoinbase(tx))?'<div class="row"><span class="mono">'+escapeHtml(lang==='de'?'Coinbase (neu erzeugte Coins)':'Coinbase (newly created coins)')+'</span><span class="pill">–</span></div>':(tx.vin||[]).map((v,vi)=>{const addr=v.addr||(v.addresses&&v.addresses[0])||'–';let sats=v.valueSat;if(sats==null&&v.value!=null)sats=Math.round(Number(v.value)*1e8);
const prev=v.txid||v.txId||'';const prevN=v.vout!=null?v.vout:'';
const left=prev?('<button type="button" class="mono linkish" data-tx="'+escapeHtml(prev)+'">'+escapeHtml(short(prev,10))+(prevN!==''?':'+prevN:'')+'</button>'):('<span class="mono">'+escapeHtml(short(addr,14))+'</span>');
return '<div class="row">'+left+'<span class="mono" style="color:var(--muted)">'+escapeHtml(short(addr,12))+'</span><span class="pill"'+(sats==null?' data-vinv="'+vi+'"':'')+'>'+satToBsv(sats)+'</span></div>'}).join('')||'<div class="row" style="color:var(--muted)">'+escapeHtml(t('noInputs'))+'</div>';
const vouts=(tx.vout||[]).map((v,i)=>{const sp=v.scriptPubKey||{};const isNull=sp.type==='nulldata'||(sp.asm&&sp.asm.indexOf('OP_RETURN')!==-1);
const addr=isNull?'OP_RETURN':((sp.addresses||[])[0]||'–');const sats=kxSat(v.value);
const asm=sp.asm?('<details class="asm"><summary>'+escapeHtml(t('scriptAsm'))+' #'+i+'</summary><div class="rawbox">'+escapeHtml(sp.asm)+'</div></details>'):'';
return '<div class="row ks-addr-row">'+((addr==='OP_RETURN'||addr==='–')?'<span class="mono">'+escapeHtml(addr)+'</span>':'<a class="ks-address" href="'+escapeHtml((window.Kallubi?window.Kallubi.url('/?addr='+encodeURIComponent(addr)+(network==='test'?'&net=test':'')):'/?addr='+encodeURIComponent(addr)+'&lang='+lang))+'" data-address="'+escapeHtml(addr)+'">'+escapeHtml(addr)+'</a>'+copyBtnHtml(t('copyAddr'),addr))+'<span class="pill">'+satToBsv(sats)+'</span></div>'+asm}).join('');
const opHtml=ops.length?ops.map(o=>'<div class="op"><strong>Output #'+o.n+'</strong>\n'+escapeHtml(o.text||o.asm)+'</div>').join(''):'<p style="color:var(--muted);font-size:.9rem;margin:0">'+escapeHtml(t('noOpreturn'))+'</p>';
const blockCell=tx.blockheight!=null?'<button type="button" class="linkish" id="gotoBlock">'+kxNum(tx.blockheight)+'</button>':(tx.blockhash?'<button type="button" class="linkish mono" id="gotoBlockHash" data-bh="'+escapeHtml(tx.blockhash)+'">'+escapeHtml(short(tx.blockhash,10))+'</button>':'–');
const confLabel=confirmed?t('confirmed')+' · '+kxNum(tx.confirmations)+' '+t('conf'):t('mempool');
const confChip=confirmed?'ok':'warn';
const memHint=!confirmed?'<p style="color:var(--muted);font-size:.85rem;margin:.5rem 0 0">'+escapeHtml(t('mempoolHint'))+'</p>':'';
const hexBox=hex?('<div class="card"><h2>'+escapeHtml(t('rawHex'))+'</h2><div class="rawbox" id="hexBox">'+escapeHtml(hex.trim())+'</div><div class="actions">'+copyBtnHtml(t('copyHex'),hex.trim())+'</div></div>'):'';
resultEl.innerHTML='<div class="card"><div class="head-row"><h2 style="margin:0">'+escapeHtml(t('transaction'))+'</h2><span class="chip '+confChip+'">'+escapeHtml(confLabel)+'</span>'+kxSrcChip()+'</div>'+memHint+
'<div class="copy-inline" style="margin-top:.55rem"><span class="mono" style="color:var(--muted)">'+escapeHtml(id)+'</span> '+copyBtnHtml(t('copyTx'),id)+'</div>'+
'<div class="grid" style="margin-top:.9rem"><div class="stat"><div class="l">'+escapeHtml(t('time'))+'</div><div class="v">'+escapeHtml(timeStr)+'<div style="font-size:.72rem;color:var(--muted);font-weight:500">'+escapeHtml((typeof rel!=='undefined'?rel:'').trim())+'</div></div></div>'+
'<div class="stat"><div class="l">'+escapeHtml(t('block'))+'</div><div class="v">'+blockCell+'</div></div>'+
'<div class="stat"><div class="l">'+escapeHtml(t('size'))+'</div><div class="v">'+(tx.size?kxNum(tx.size)+' B':'–')+'</div></div>'+
'<div class="stat"><div class="l">'+escapeHtml(t('fee'))+'</div><div class="v" id="txFeeVal" data-txid="'+escapeHtml(id)+'">'+(kxSat(tx.fees)!=null?(kxSat(tx.fees)/1e8).toFixed(8)+' BSV':(kxIsCoinbase(tx)?escapeHtml(t('feeCb')):'<span style="color:var(--muted);font-weight:500">'+escapeHtml(t('feeCalc'))+'</span>'))+'</div></div></div></div>'+
'<div class="card"><h2>'+escapeHtml(t('inputs'))+'</h2>'+vins+'</div><div class="card"><h2>'+escapeHtml(t('outputs'))+'</h2>'+vouts+'</div>'+
'<div class="card"><h2>'+escapeHtml(t('opreturn'))+'</h2>'+opHtml+'</div>'+hexBox+
'<div class="actions">'+shareBtn()+favBtn('tx',id)+'<button class="btn btn-ghost" type="button" id="exportJsonBtn">'+escapeHtml(t('exportJson'))+'</button><button class="btn btn-ghost" type="button" id="exportCsvBtn">'+escapeHtml(t('csvExport'))+'</button><a class="btn btn-ghost" target="_blank" rel="noopener" href="'+explorerTx(id)+'">'+escapeHtml(t('xCheck'))+' ↗</a>'+
'<button class="btn btn-ghost" type="button" id="backBtn">'+escapeHtml(t('newSearch'))+'</button></div>';
bindCopyButtons(resultEl);resultEl.querySelectorAll('[data-address]').forEach(function(b){b.onclick=function(e){if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();q.value=b.dataset.address;lookupAddr(b.dataset.address).catch(handleErr)}});bindShare();bindFav('tx',id);if(tx.fees==null)kxTxFeeFill(tx,id);
resultEl.querySelectorAll('[data-tx]').forEach(b=>b.onclick=()=>{q.value=b.dataset.tx;lookupTx(b.dataset.tx).catch(handleErr)});
const gb=document.getElementById('gotoBlock');if(gb&&tx.blockheight!=null)gb.onclick=()=>lookupBlockByHeight(tx.blockheight).catch(handleErr);
const gbh=document.getElementById('gotoBlockHash');if(gbh)gbh.onclick=()=>lookupBlockByHash(gbh.getAttribute('data-bh')).catch(handleErr);
const ex=document.getElementById('exportJsonBtn');if(ex)ex.onclick=function(){downloadText('tx-'+id.slice(0,12)+'.json',JSON.stringify({txid:id,confirmations:tx.confirmations,blockheight:tx.blockheight,time:tx.time,size:tx.size,fees:tx.fees,vin:tx.vin,vout:tx.vout},null,2))};
var csvt=document.getElementById('exportCsvBtn');if(csvt)csvt.onclick=function(){var rows=[['type','address_or_prev','value_bsv']];(tx.vin||[]).forEach(function(v){var addr=v.addr||(v.addresses&&v.addresses[0])||v.txid||'';var sats=v.valueSat;if(sats==null&&v.value!=null)sats=Math.round(Number(v.value)*1e8);rows.push(['in',addr,(sats!=null?(Number(sats)/1e8):'')])});(tx.vout||[]).forEach(function(v){var sp=v.scriptPubKey||{};var addr=((sp.addresses||[])[0])||sp.type||'';var sats=v.value!=null?Math.round(Number(v.value)*1e8):0;rows.push(['out',addr,Number(sats)/1e8])});downloadText('tx-'+id.slice(0,12)+'.csv',toCsv(rows));};
document.getElementById('backBtn').onclick=()=>showHome()}

/* pager1313: address history paging over the own address index (?limit=100&before=<next>). Silent fallback only on a real error. */
var kxAddrNext=null, kxAddrMoreBusy=false;
var KX_NEXT_RE2=/^\d{1,9}:[0-9a-f]{64}:\d{1,9}$/;
function kxHistPage(txt){
  var n=window.__kxAddrNormalize?window.__kxAddrNormalize('history',txt):null; if(!n||!n.ok) return null;
  var j; try{ j=JSON.parse(txt); }catch(e){ return null; }
  return {list:JSON.parse(n.text),next:(j&&!Array.isArray(j)&&typeof j.next==='string')?j.next:null}; }
async function kxAddrLoadMore(btn,address,balance,history,utxos,histLimit){
  if(kxAddrMoreBusy) return; kxAddrMoreBusy=true; var tok=ksLookupEpoch, before=kxAddrNext;
  btn.disabled=true; btn.setAttribute('aria-busy','true');
  var add=null, next=null, fromNode=false;
  if(network==='main'){
    try{
      if(!KX_NEXT_RE2.test(String(before))) throw new Error('cursor');
      var ctl=new AbortController(), tm=setTimeout(function(){ctl.abort()},8000), r;
      try{ r=await fetch(window.__kxNodeApi+'address/'+encodeURIComponent(address)+'/history?limit=100&before='+encodeURIComponent(before),{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'}); }
      finally{ clearTimeout(tm); }
      if(!r.ok) throw new Error('http-'+r.status);
      var pg=kxHistPage(await r.text()); if(!pg) throw new Error('bad-answer');
      add=pg.list; next=pg.next; fromNode=true;
    }catch(e){}
  }
  if(!add){
    /* own index failed for this page: silently take the rest from the fallback, keep what is already shown */
    try{ var fr=await fetch(apiBase()+'/address/'+encodeURIComponent(address)+'/history?kallubi_fb=1'); if(fr.ok){ var fj=await fr.json(); if(Array.isArray(fj)){ add=fj; next=null; } } }catch(e2){}
  }
  kxAddrMoreBusy=false;
  if(tok!==ksLookupEpoch) return;
  if(!add){ renderAddr(address,balance,history,utxos,histLimit); return; }
  var seen={}, out=history.slice(), k, h, id;
  for(k=0;k<out.length;k++) seen[out[k].tx_hash||out[k].txid]=1;
  for(k=0;k<add.length;k++){ h=add[k]; id=h&&(h.tx_hash||h.txid); if(id && !seen[id]){ seen[id]=1; out.push(h); } }
  kxAddrNext=fromNode?next:null;
  renderAddr(address,balance,out,utxos,Math.min((histLimit||25)+50,out.length));
}
function renderAddr(address,balance,history,utxos,histLimit){utxos=utxos||[];histLimit=histLimit||25;window._addrCtx={address:address,balance:balance,history:history,utxos:utxos};statusEl.classList.add('hidden');resultEl.classList.remove('hidden');home.classList.add('hidden');hidePages();
const confirmed=balance.confirmed!=null?balance.confirmed:0,unconfirmed=balance.unconfirmed!=null?balance.unconfirmed:0;
const utxoHtml=(function(){var list=utxos||[];if(!list.length)return '<div class="card"><h2>'+escapeHtml(t('utxos'))+'</h2><p style="color:var(--muted);margin:0">'+escapeHtml(t('noUtxo'))+'</p></div>';var rows=list.slice(0,50).map(function(u){var txid=u.tx_hash||u.txid||'';var vout=u.tx_pos!=null?u.tx_pos:(u.vout!=null?u.vout:'–');var val=u.value!=null?satToBsv(u.value):(u.valueSat!=null?satToBsv(u.valueSat):'–');var h=u.height!=null?kxNum(u.height):'–';return '<tr><td><button type="button" class="mono linkish" data-tx="'+escapeHtml(String(txid))+'">'+escapeHtml(short(String(txid),12))+'</button></td><td>'+escapeHtml(String(vout))+'</td><td>'+escapeHtml(String(h))+'</td><td>'+escapeHtml(val)+'</td></tr>'}).join('');return '<div class="card"><h2>'+escapeHtml(t('utxos'))+' · '+list.length+'</h2><table class="utxo-table"><thead><tr><th>TX</th><th>'+escapeHtml(lang==='de'?'Ausgang':'Vout')+'</th><th>'+escapeHtml(t('block'))+'</th><th>'+escapeHtml(lang==='de'?'Wert':'Value')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div>'})();
const rows=history.slice(0,histLimit).map(h=>{const txid=h.tx_hash||h.txid||'';const height=h.height!=null?h.height:'–';
var rt=h.time?(' · '+relTime(h.time)):'';return '<div class="row"><button type="button" class="mono linkish" data-tx="'+escapeHtml(txid)+'">'+escapeHtml(short(txid,16))+'</button><span class="pill">'+escapeHtml(t('block'))+' '+escapeHtml(typeof height==='number'?kxNum(height):String(height))+escapeHtml(rt)+'</span></div>'}).join('')||'<div class="row" style="color:var(--muted)">'+escapeHtml(t('noHistory'))+'</div>';
const qr=kqrDataUrl(address,4);
resultEl.innerHTML='<div class="card"><div class="head-row"><h2 style="margin:0">'+escapeHtml(t('address'))+'</h2><span class="chip ok">'+escapeHtml(network==='main'?t('mainnet'):t('testnet'))+'</span></div>'+
'<div class="qr-wrap"><div><div class="copy-inline"><span class="mono" style="color:var(--muted)">'+escapeHtml(address)+'</span> '+copyBtnHtml(t('copyAddr'),address)+'</div>'+walletTagRowHtml(address)+activityScoreHtml(address,balance,history,utxos)+
'<div class="grid" style="margin-top:.9rem"><div class="stat"><div class="l">'+escapeHtml(t('confirmed'))+'</div><div class="v ks-nowrap">'+satToBsv(confirmed)+'</div></div>'+'<div class="stat"><div class="l">'+escapeHtml(lang==='de'?'Unbestätigt':'Unconfirmed')+'</div><div class="v ks-nowrap">'+satToBsv(unconfirmed)+'</div></div>'+'<div class="stat"><div class="l">'+escapeHtml(lang==='de'?'Transaktionen':'TXs')+'</div><div class="v ks-nowrap">'+history.length+((history.length>=1000||kxAddrNext)?'+':'')+'</div></div></div></div>'+
'<div><div style="font-size:.72rem;color:var(--muted);margin-bottom:.35rem">'+escapeHtml(t('qrLabel'))+'</div><img class="qr" alt="QR" src="'+qr+'"/></div></div></div>'+
utxoHtml+
'<div class="card"><h2>'+escapeHtml(t('lastTx'))+'</h2>'+rows+'</div>'+
'<div class="actions">'+shareBtn()+favBtn('addr',address)+'<button class="btn btn-ghost" type="button" id="exportJsonBtn">'+escapeHtml(t('exportJson'))+'</button><button class="btn btn-ghost" type="button" id="exportCsvBtn">'+escapeHtml(t('csvExport'))+'</button>'+((history.length>histLimit||kxAddrNext)?('<button class="btn btn-ghost" type="button" id="loadMoreBtn">'+escapeHtml(t('loadMore'))+(kxAddrNext?'':' ('+Math.min(history.length,histLimit+50)+'/'+history.length+')')+'</button>'):'')+'<a class="btn btn-ghost" target="_blank" rel="noopener" href="'+explorerAddr(address)+'">'+escapeHtml(t('xCheck'))+' ↗</a>'+
'<button class="btn btn-ghost" type="button" id="backBtn2">'+escapeHtml(t('newSearch'))+'</button></div>';
bindCopyButtons(resultEl);bindShare();bindFav('addr',address);
resultEl.querySelectorAll('[data-tx]').forEach(b=>b.onclick=()=>{q.value=b.dataset.tx;lookupTx(b.dataset.tx).catch(handleErr)});
var ex=document.getElementById('exportJsonBtn');if(ex)ex.onclick=function(){downloadText('address-'+address.slice(0,12)+'.json',JSON.stringify({address:address,balance:balance,utxos:(utxos||[]).slice(0,100),history:history.slice(0,100)},null,2))};
var csvb=document.getElementById('exportCsvBtn');if(csvb)csvb.onclick=function(){var rows=[['txid','height']].concat((history||[]).slice(0,500).map(function(h){return [h.tx_hash||h.txid||'',h.height!=null?h.height:'']}));downloadText('address-history.csv',toCsv(rows));};
var lmb=document.getElementById('loadMoreBtn');if(lmb)lmb.onclick=function(){
  if(histLimit<history.length || !kxAddrNext){ renderAddr(address,balance,history,utxos,Math.min((histLimit||25)+50,history.length)); return; }
  kxAddrLoadMore(lmb,address,balance,history,utxos,histLimit); };
document.getElementById('backBtn2').onclick=()=>showHome()}

function renderBlock(block){statusEl.classList.add('hidden');resultEl.classList.remove('hidden');home.classList.add('hidden');hidePages();
const height=block.height!=null?block.height:'–';const heightTxt=typeof height==='number'?kxNum(height):String(height);const hash=block.hash||block.blockhash||'';
const _bt=block.time?new Date(block.time*1000):null;const timeStr=_bt?_bt.toLocaleDateString(localeTag(),{day:'2-digit',month:'2-digit',year:'numeric'}):'–';const timeClk=_bt?_bt.toLocaleTimeString(localeTag(),{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'';const blockRel=block.time?relTime(block.time):'';
const txcount=block.txcount!=null?block.txcount:(block.num_tx!=null?block.num_tx:(Array.isArray(block.tx)?block.tx.length:'–'));
const size=block.size!=null?formatBytes(block.size):'–';const miner=block.miner||block.coinbase||'–';
let txids=[];if(Array.isArray(block.tx))txids=block.tx.map(t=>typeof t==='string'?t:(t.txid||t.hash||'')).filter(Boolean);
const limit=txListExpanded?txids.length:Math.min(25,txids.length);
const txRows=txids.slice(0,limit).map((txid,i)=>'<div class="row"><span style="color:var(--muted);min-width:2rem">#'+i+'</span>'+
'<button type="button" class="mono linkish" style="flex:1;text-align:left" data-tx="'+escapeHtml(txid)+'">'+escapeHtml(short(txid,18))+'</button>'+copyBtnHtml(t('copy'),txid)+'</div>').join('')||'<div class="row" style="color:var(--muted)">'+escapeHtml(t('noTxList'))+'</div>';
const toggle=txids.length>25?('<button type="button" class="btn btn-ghost btn-sm" id="txToggle">'+(txListExpanded?t('showLess'):t('showAll')+' ('+txids.length+')')+'</button>'):'';
const more=((!txListExpanded&&txids.length>25)?'<p style="color:var(--muted);font-size:.85rem">'+escapeHtml(tFill('moreTx',{n:String(txids.length-25)}))+'</p>':'')+
((typeof txcount==='number'&&txids.length>0&&txcount>txids.length)?'<p class="k-note k-txpartial" style="color:var(--muted);font-size:.85rem">'+escapeHtml(tFill('txPartial',{n:txids.length.toLocaleString(localeTag()),m:txcount.toLocaleString(localeTag())}))+'</p>':'');
const hNum=typeof height==='number'?height:parseInt(height,10);
const nav=(Number.isFinite(hNum)?('<div class="nav-blocks">'+
'<button class="btn btn-ghost btn-sm" type="button" id="prevBlk" '+(hNum<=0?'disabled':'')+'>← '+escapeHtml(t('prevBlock'))+'</button>'+
'<button class="btn btn-ghost btn-sm" type="button" id="nextBlk" '+(chainTip!=null&&hNum>=chainTip?'disabled':'')+'>'+escapeHtml(t('nextBlock'))+' →</button></div>'):'');
resultEl.innerHTML='<div class="card"><div class="head-row"><h2 style="margin:0">'+escapeHtml(t('block'))+' '+escapeHtml(heightTxt)+'</h2><span class="chip ok">'+escapeHtml(network==='main'?t('mainnet'):t('testnet'))+'</span>'+kxSrcChip()+'</div>'+nav+
(hash?'<div class="copy-inline" style="margin-top:.55rem"><span class="mono" style="color:var(--muted)">'+escapeHtml(hash)+'</span> '+copyBtnHtml(t('copyHash'),hash)+'</div>':'')+
'<div class="grid" style="margin-top:.9rem"><div class="stat"><div class="l">'+escapeHtml(t('height'))+'</div><div class="v">'+escapeHtml(heightTxt)+'</div></div>'+
'<div class="stat"><div class="l">'+escapeHtml(t('time'))+'</div><div class="v ks-nowrap"><span class="ks-time-day">'+escapeHtml(timeStr)+'</span>'+(timeClk?'<span class="ks-time-clk">'+escapeHtml(timeClk)+'</span>':'')+'<div class="ks-time-rel">'+escapeHtml(blockRel)+'</div></div></div>'+
'<div class="stat"><div class="l">'+escapeHtml(t('txs'))+'</div><div class="v">'+escapeHtml(typeof txcount==='number'?kxNum(txcount):String(txcount))+'</div></div>'+
'<div class="stat"><div class="l">'+escapeHtml(t('size'))+'</div><div class="v">'+escapeHtml(size)+'</div></div>'+
'<div class="stat"><div class="l">'+escapeHtml(t('miner'))+'</div><div class="v" style="font-size:.8rem">'+escapeHtml(String(miner).slice(0,48))+'</div></div></div></div>'+
'<div class="card"><div class="head-row"><h2 style="margin:0">'+escapeHtml(t('txsMax'))+'</h2>'+toggle+'</div>'+txRows+more+'</div>'+
'<div class="actions">'+shareBtn()+(Number.isFinite(hNum)?favBtn('height',String(hNum)):'')+
(height!=='–'?'<a class="btn btn-ghost" target="_blank" rel="noopener" href="'+explorerBlock(height)+'">'+escapeHtml(t('xCheck'))+' ↗</a>':'')+
'<button class="btn btn-ghost" type="button" id="backBtn3">'+escapeHtml(t('newSearch'))+'</button></div>';
bindCopyButtons(resultEl);bindShare();if(Number.isFinite(hNum))bindFav('height',String(hNum));
resultEl.querySelectorAll('[data-tx]').forEach(b=>b.onclick=()=>{q.value=b.dataset.tx;lookupTx(b.dataset.tx).catch(handleErr)});
const tg=document.getElementById('txToggle');if(tg)tg.onclick=()=>{txListExpanded=!txListExpanded;renderBlock(block)};
const pb=document.getElementById('prevBlk');if(pb&&Number.isFinite(hNum)&&hNum>0)pb.onclick=()=>lookupBlockByHeight(hNum-1).catch(handleErr);
const nb=document.getElementById('nextBlk');if(nb&&Number.isFinite(hNum)&&(chainTip==null||hNum<chainTip))nb.onclick=()=>lookupBlockByHeight(hNum+1).catch(handleErr);
document.getElementById('backBtn3').onclick=()=>showHome()}

function renderBlocksList(blocks){if(!blocks||!blocks.length){blocksList.innerHTML='<div style="color:var(--muted);font-size:.85rem">'+escapeHtml(t('blocksEmpty'))+'</div>';return}
blocksList.innerHTML=blocks.map(b=>{const tstr=b.time?new Date(b.time*1000).toLocaleString(localeTag(),{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'–';
const tc=b.txcount!=null?b.txcount:(b.num_tx!=null?b.num_tx:'–');
return '<div class="block-row"><button type="button" class="linkish" data-h="'+b.height+'">#'+b.height+'</button>'+
'<span style="color:var(--muted);font-size:.8rem">'+escapeHtml(tstr)+'</span><span class="pill">'+escapeHtml(String(tc))+' Tx</span>'+
(b.hash?copyBtnHtml(t('copyHash'),b.hash):'')+'</div>'}).join('');
blocksList.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>{q.value=b.dataset.h;lookupBlockByHeight(b.dataset.h).catch(handleErr)});
bindCopyButtons(blocksList)}

function handleErr(e){setStatus(e.message||String(e),true)}
document.getElementById('form').onsubmit=e=>{e.preventDefault();detectAndLookup(q.value).catch(handleErr)};
document.addEventListener('keydown',function(e){if(document.getElementById('kIntro'))return;var tag=(e.target&&e.target.tagName||'').toLowerCase();if(e.key==='/'&&tag!=='input'&&tag!=='textarea'){e.preventDefault();q.focus();q.select()}});
if(location.protocol!=='file:'&&'serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').catch(function(){})};


async function loadKallubiNode(){
  var de = (typeof lang!=='undefined' && lang==='de');
  var loc = de?'de-DE':'en-GB';
  var st=document.getElementById('knStatus');
  if(!st) return;
  try{
    var r=await fetch('/api/node-status?legacy=1',{cache:'no-store'});
    if(!r.ok) throw new Error('http');
    var d=await r.json();
    st.textContent=d.synced?(de?'Online':'Online'):(de?'Sync…':'Sync…');
    st.style.color=d.synced?'#3ddc84':'#e6b325';
    document.getElementById('knHeight').textContent=(d.blocks||0).toLocaleString(loc);
    var behind=(d.headers||0)-(d.blocks||0);
    document.getElementById('knSync').textContent=d.synced?(de?'im Sync':'synced'):((de?'hinterher ':'behind ')+behind);
    document.getElementById('knPeers').textContent=d.connections!=null?String(d.connections):'–';
    document.getElementById('knPrune').textContent=d.pruned?(d.pruneheight||'–').toLocaleString(loc):(de?'aus':'off');
    var upd=document.getElementById('knUpdated');
    if(upd){
      var pct=d.verificationprogress!=null?Math.round(Number(d.verificationprogress)*10000)/100:null;
      upd.textContent=(de?'Aktualisiert ':'Updated ')+new Date().toLocaleTimeString(loc)+(pct!=null?' · '+pct+' %':'');
    }
    document.getElementById('knHint').textContent=de
      ?'Transaktionen, Blöcke und Adressen kommen jetzt von dieser Node. Wenn der Node nicht antwortet, springt automatisch eine Ausweichquelle ein.'
      :'Transactions, blocks and addresses now come from this node. If the node does not answer, a fallback source steps in automatically.';
  }catch(e){
    st.textContent='Offline';
    st.style.color='#e25b4a';
    var upd=document.getElementById('knUpdated');
    if(upd) upd.textContent='';
    document.getElementById('knHint').textContent=de
      ?'Node-Status gerade nicht erreichbar. Explorer-Abfragen laufen so lange über eine öffentliche Ausweichquelle.'
      :'Node status unreachable. Explorer lookups use a public backup source meanwhile.';
  }
}




function setPanel(name){
  document.querySelectorAll('#navTabs .tab, #mobileNav .tab').forEach(function(b){b.classList.toggle('active', b.getAttribute('data-panel')===name)});
  var homeEl=document.getElementById('home');
  var batch=document.getElementById('panel-batch');
  var insc=document.getElementById('panel-insc');
  var qr=document.getElementById('panel-qr');
  hidePages();
  statusEl.classList.add('hidden'); resultEl.classList.add('hidden'); resultEl.innerHTML=''; statusEl.innerHTML='';
  var rich=document.getElementById('panel-rich');
  var roadmap=document.getElementById('panel-roadmap');
  var wallet=document.getElementById('panel-wallet');
  if(name==='scan'){
    homeEl.classList.remove('hidden');
    batch.classList.add('hidden'); insc.classList.add('hidden'); qr.classList.add('hidden'); if(rich)rich.classList.add('hidden'); if(roadmap)roadmap.classList.add('hidden'); if(wallet)wallet.classList.add('hidden');
    renderRecent(); renderFavs();
  } else {
    homeEl.classList.add('hidden');
    batch.classList.toggle('hidden', name!=='batch');
    insc.classList.toggle('hidden', name!=='insc');
    qr.classList.toggle('hidden', name!=='qr');
    if(rich) rich.classList.toggle('hidden', name!=='rich');
    if(roadmap) roadmap.classList.toggle('hidden', name!=='roadmap');
    if(wallet) wallet.classList.toggle('hidden', name!=='wallet');
    if(name==='rich') loadRichlistPage(richPage||0,false);
  }
  setUrlParams(name==='scan'?{}:{tool:name});
}
document.querySelectorAll('#navTabs .tab, #mobileNav .tab').forEach(function(b){
  b.onclick=function(){ setPanel(b.getAttribute('data-panel')); };
});


function detectKind(line){
  var v=line.trim();
  if(!v) return null;
  if(/^\d+$/.test(v) && v.length<=8) return {kind:'height', id:v};
  if(/^[0-9a-fA-F]{64}$/.test(v)) return {kind:'tx', id:v.toLowerCase()};
  if(/^[123mn][1-9A-HJ-NP-Za-km-z]{24,39}$/.test(v)) return {kind:'addr', id:v};
  return {kind:'unknown', id:v};
}

async function runBatch(){
  var raw=document.getElementById('batchInput').value||'';
  var lines=raw.split(/\r?\n/).map(function(s){return s.trim()}).filter(Boolean).slice(0,30);
  var box=document.getElementById('batchResult');
  if(!lines.length){ box.innerHTML='<div class="msg err">'+escapeHtml(t('batchEmpty'))+'</div>'; return; }
  box.innerHTML='<div class="msg load"><span class="spinner"></span>…</div>';
  var rows=[];
  for(var i=0;i<lines.length;i++){
    var d=detectKind(lines[i]);
    if(!d || d.kind==='unknown'){
      rows.push({input:lines[i], type:'?', status:'error', detail:'invalid'});
      continue;
    }
    try{
      if(d.kind==='tx'){
        var res=await fetch(apiBase()+'/tx/'+d.id);
        if(res.status===404) rows.push({input:d.id, type:'TX', status:'not found', detail:'–'});
        else if(!res.ok) rows.push({input:d.id, type:'TX', status:'error', detail:'HTTP '+res.status});
        else {
          var tx=await res.json();
          var conf=tx.confirmations||0;
          rows.push({input:d.id, type:'TX', status: conf>0 ? ('OK · '+conf+' conf') : 'mempool', detail: (tx.blockheight!=null?('block '+tx.blockheight):'–')});
        }
      } else if(d.kind==='addr'){
        var br=await fetch(apiBase()+'/address/'+encodeURIComponent(d.id)+'/balance');
        if(br.status===404) rows.push({input:d.id, type:'Addr', status:'not found', detail:'–'});
        else if(!br.ok) rows.push({input:d.id, type:'Addr', status:'error', detail:'HTTP '+br.status});
        else {
          var bal=await br.json();
          rows.push({input:d.id, type:'Addr', status:'OK', detail: satToBsv(bal.confirmed!=null?bal.confirmed:0)});
        }
      } else if(d.kind==='height'){
        var hr=await fetch(apiBase()+'/block/height/'+d.id);
        if(hr.status===404) rows.push({input:d.id, type:'Block', status:'not found', detail:'–'});
        else if(!hr.ok) rows.push({input:d.id, type:'Block', status:'error', detail:'HTTP '+hr.status});
        else {
          var bl=await hr.json();
          var tc=bl.txcount!=null?bl.txcount:(bl.num_tx!=null?bl.num_tx:'–');
          rows.push({input:d.id, type:'Block', status:'OK', detail: tc+' tx'});
        }
      }
    }catch(e){
      rows.push({input:d.id, type:d.kind, status:'error', detail:String(e.message||e)});
    }
  }
  renderBatch(rows);
}
var ksBatchRows=null;
function renderBatch(rows){var box=document.getElementById('batchResult');ksBatchRows=rows;
  var html='<table><thead><tr><th>'+escapeHtml(t('batchCol'))+'</th><th>'+escapeHtml(t('batchType'))+'</th><th>'+escapeHtml(t('batchStatus'))+'</th><th>'+escapeHtml(t('batchDetail'))+'</th></tr></thead><tbody>';
  rows.forEach(function(r){
    html+='<tr><td class="mono">'+escapeHtml(short(r.input,16))+'</td><td>'+escapeHtml(r.type==='Addr'?(lang==='de'?'Adresse':'Address'):r.type)+'</td><td>'+escapeHtml(({error:lang==='de'?'Fehler':'error','not found':lang==='de'?'nicht gefunden':'not found',mempool:'Mempool'})[r.status]||r.status)+'</td><td>'+escapeHtml(r.detail==='invalid'?(lang==='de'?'ungültig':'invalid'):r.detail)+'</td></tr>';
  });
  html+='</tbody></table>';
  var csvRows=[['input','type','status','detail']].concat(rows.map(function(r){return [r.input,r.type,r.status,r.detail]}));
  html+='<div class="actions"><button class="btn btn-ghost" type="button" id="batchCsvBtn">'+escapeHtml(t('csvExport'))+'</button></div>';
  box.innerHTML=html;
  var bcsv=document.getElementById('batchCsvBtn');
  if(bcsv) bcsv.onclick=function(){ downloadText('batch-lookup.csv', toCsv(csvRows)); };

}

document.getElementById('batchRunBtn').onclick=function(){ runBatch().catch(function(e){ document.getElementById('batchResult').innerHTML='<div class="msg err">'+escapeHtml(e.message||String(e))+'</div>'; }); };

function hexToBytes(hex){
  hex=String(hex).replace(/\s+/g,'');
  if(hex.length%2) return null;
  var out=new Uint8Array(hex.length/2);
  for(var i=0;i<out.length;i++) out[i]=parseInt(hex.substr(i*2,2),16);
  return out;
}
function bytesToText(bytes){
  try{ return new TextDecoder('utf-8',{fatal:false}).decode(bytes); }catch(e){ return ''; }
}
function detectMime(bytes){
  if(bytes.length>=3 && bytes[0]===0xFF && bytes[1]===0xD8 && bytes[2]===0xFF) return 'image/jpeg';
  if(bytes.length>=8 && bytes[0]===0x89 && bytes[1]===0x50 && bytes[2]===0x4E && bytes[3]===0x47) return 'image/png';
  if(bytes.length>=6 && bytes[0]===0x47 && bytes[1]===0x49 && bytes[2]===0x46) return 'image/gif';
  if(bytes.length>=12 && bytes[0]===0x52 && bytes[1]===0x49 && bytes[2]===0x46 && bytes[3]===0x46) return 'image/webp';
  var t=bytesToText(bytes.slice(0,Math.min(200,bytes.length)));
  if(t && /^[\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]*$/.test(t) && t.trim().length>0) return 'text/plain';
  return 'application/octet-stream';
}
function extractFromAsm(asm){
  if(!asm) return [];
  var parts=String(asm).split(/\s+/);
  var chunks=[];
  for(var i=0;i<parts.length;i++){
    var p=parts[i];
    if(/^[0-9a-fA-F]+$/.test(p) && p.length>=16 && p.length%2===0) chunks.push(p);
  }
  return chunks;
}
function parseInscriptions(tx){
  var found=[];
  (tx.vout||[]).forEach(function(v, idx){
    var sp=v.scriptPubKey||{};
    var asm=sp.asm||'';
    var hex=sp.hex||'';
    var isNull=sp.type==='nulldata' || (asm && asm.indexOf('OP_RETURN')!==-1);
    var chunks=extractFromAsm(asm);
    if(!chunks.length && hex && hex.length>20) chunks=[hex];
    chunks.forEach(function(h){
      var bytes=hexToBytes(h);
      if(!bytes || bytes.length<4) return;
      // skip tiny pushes
      if(bytes.length<8 && !isNull) return;
      var mime=detectMime(bytes);
      found.push({vout:idx, hex:h, bytes:bytes, mime:mime, asm:asm, isNull:isNull});
    });
  });
  // prefer largest chunk
  found.sort(function(a,b){ return b.bytes.length - a.bytes.length; });
  return found;
}

async function runInsc(){
  var id=(document.getElementById('inscInput').value||'').trim().toLowerCase();
  var box=document.getElementById('inscResult');
  if(!/^[0-9a-f]{64}$/.test(id)){ box.innerHTML='<div class="msg err">'+escapeHtml(t('errTxid'))+'</div>'; return; }
  box.innerHTML='<div class="msg load"><span class="spinner"></span>…</div>';
  var res=await fetch(apiBase()+'/tx/'+id);
  if(res.status===404) throw new Error(t('errTx404'));
  if(!res.ok) throw new Error(t('errApi')+res.status);
  var tx=await res.json();renderInsc(tx,id);
}
var ksInscData=null;
function renderInsc(tx,id){ksInscData={tx:tx,id:id};
  var box=document.getElementById('inscResult');
  var found=parseInscriptions(tx);
  if(!found.length){
    box.innerHTML='<div class="msg err">'+escapeHtml(t('inscNone'))+'</div><div class="actions"><button class="btn btn-ghost" type="button" id="inscOpenTx">'+escapeHtml(lang==='de'?'Transaktion öffnen':'Open transaction')+'</button></div>';
    document.getElementById('inscOpenTx').onclick=function(){ q.value=id; setPanel('scan'); lookupTx(id).catch(handleErr); };
    return;
  }
  var top=found[0];
  var b64='';
  try{
    var s=''; for(var i=0;i<top.bytes.length;i++) s+=String.fromCharCode(top.bytes[i]);
    b64=btoa(s);
  }catch(e){}
  var preview='';
  if(top.mime.indexOf('image/')===0 && b64){
    preview='<img class="insc-preview" alt="inscription" src="data:'+top.mime+';base64,'+b64+'"/>';
  } else if(top.mime==='text/plain'){
    preview='<div class="op">'+escapeHtml(bytesToText(top.bytes).slice(0,4000))+'</div>';
  } else {
    preview='<div class="rawbox">'+escapeHtml(top.hex.slice(0,2000))+(top.hex.length>2000?'…':'')+'</div>';
  }
  box.innerHTML='<div class="chip ok">'+escapeHtml(t('inscFound'))+'</div>'+
    '<div class="grid" style="margin-top:.7rem">'+
    '<div class="stat"><div class="l">'+escapeHtml(t('inscType'))+'</div><div class="v">'+escapeHtml(top.mime)+'</div></div>'+
    '<div class="stat"><div class="l">'+escapeHtml(t('inscSize'))+'</div><div class="v">'+top.bytes.length+' B</div></div>'+
    '<div class="stat"><div class="l">Vout</div><div class="v">#'+top.vout+'</div></div>'+
    '</div>'+preview+
    '<div class="actions" style="margin-top:.7rem">'+
    '<button class="btn btn-ghost" type="button" id="inscOpenTx2">TX</button>'+
    copyBtnHtml(t('copyHex'), top.hex)+
    '</div>';
  bindCopyButtons(box);
  document.getElementById('inscOpenTx2').onclick=function(){ q.value=id; setPanel('scan'); lookupTx(id).catch(handleErr); };
}
document.getElementById('inscRunBtn').onclick=function(){ runInsc().catch(function(e){ document.getElementById('inscResult').innerHTML='<div class="msg err">'+escapeHtml(e.message||String(e))+'</div>'; }); };

async function runQr(){
  var addr=(document.getElementById('qrAddr').value||'').trim();
  var amount=(document.getElementById('qrAmount').value||'').trim();
  var memo=(document.getElementById('qrMemo').value||'').trim();
  var box=document.getElementById('qrResult');
  if(!addr){ box.innerHTML='<div class="msg err">'+escapeHtml(t('qrNeedAddr'))+'</div>'; return; }
  if(!(await ksAddrValid(addr))){ box.innerHTML='<div class="msg err">'+escapeHtml(ksBadAddrText())+'</div>'; return; }
  var uri=addr;
  // BIP21-like
  if(amount || memo){
    uri='bitcoin:'+addr;
    var params=[];
    if(amount && Number(amount)>0) params.push('amount='+encodeURIComponent(amount));
    if(memo) params.push('message='+encodeURIComponent(memo));
    if(params.length) uri+='?'+params.join('&');
  }
  var qr=kqrDataUrl(uri,6);
  box.innerHTML='<div class="qr-wrap"><img class="qr-big" alt="QR" src="'+qr+'"/><div>'+
    '<div class="stat"><div class="l">'+escapeHtml(t('qrUri'))+'</div><div class="v mono" style="font-size:.78rem">'+escapeHtml(uri)+'</div></div>'+
    '<div class="actions" style="margin-top:.6rem">'+copyBtnHtml(t('copy'), uri)+copyBtnHtml(t('copyAddr'), addr)+'</div>'+
    '</div></div>';
  bindCopyButtons(box);
}
document.getElementById('qrRunBtn').onclick=runQr;

// deep link tool=
(function(){
  try{
    var p=new URLSearchParams(window.location.search);
    var tool=p.get('tool');
    /* handled at the end of the script (init) */ void tool;
  }catch(e){}
})();

/* init moved to the end of this script (Phase 1) */
const deep=readDeepLink();
(function(){
  var sb=document.getElementById('sidebar');
  var btn=document.getElementById('sidebarToggle');
  if(!sb||!btn) return;
  var KEY='kscan-sidebar';
  if(localStorage.getItem(KEY)==='1'){sb.classList.add('collapsed');btn.textContent='»';}
  btn.onclick=function(){
    sb.classList.toggle('collapsed');
    var c=sb.classList.contains('collapsed');
    localStorage.setItem(KEY,c?'1':'0');
    btn.textContent=c?'»':'«';
  };
  var sideHome=document.getElementById('sideHomeLink');
  if(sideHome) sideHome.onclick=function(e){e.preventDefault();setPanel('scan');};
})();


/* ---- Rich list (curated + live WoC balances) ---- */
var RICH_SEED=["1A6ud3LrKkPqkwrbGmxu84YTsaJX51SmW", "162bzZT2hJfv5Gm3ZmWfWfHJjCtMD6rHhw", "1HJyBhsNzmFD7cePZc3kZpc92WvUW9JyEv", "1JLp73BGTdWAoMsPasJ7k7GuoA9Yq2XFFY", "1D7c9BTBgo4EDtN4zwYHj9p7hxBiYTuymf", "1JRFVm3Z5Fpw4Gzx4Uqr4umkXMkkBpdfdT", "1Ny4qtQkChVnSYYrSDdF38W1XKsS3FjAc5", "153GYbQtzTXUXpVx5QgSKdDh2ozGPPSWYc", "13Zp4xBptPZiGDu8Bur3L4F1QK2ZARcpiE", "1FTHjBpyCn6wyh4fjYmn1CS8qWa9eG8gZj", "1P4t7z8SwnajLpSap3eRpWMXtYBPpnjW9t", "1GmVsyUaQ49LNNVyBmwyR4czfqk966MHw8", "12ov5BL4NbCn8GsdeV6fdPa5HrHGsdAopK", "1JZzW9L59tHosrdco4zVrLiGV2pD72VUoF", "1KZrUyqNCWbe9zLixMtjd7XCwb1KtEriHY", "17cUUeYQ9h5znWryj3iP5qXxQWM5H32F7j", "1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF", "1G9NUKpmNfPAu1tnXww5QgTxN5HFZkvd7j", "1HZiMCBgdn3LYXiMXF5Ty1ggfqzRwHXBh4", "16kGrfwYJRzJpS7XCnrkBoVLTaPdQaHSuL", "16vizpkzfz4cU6kZvjM6R8VLyaDagjqda9", "1F884r9J2WKbu8wekebqqRcu1Bw1jiRXba", "1E1Sx6VtSNrdWEew7q9qpA7zp7zeZoLyk8", "1Tz3P9kov7bDuVbPFsFrAXd3XooEWoAD8", "19gP93RHV45PjHMhoKaPXbbQKcVrk3dKZS", "1CKrEPNb9JQzhpynMvpzGRA89DFhEAGR2t", "1LdRcdxfbSnmCYYNdeYpUnztiYzVfBEQeC", "1FwkaAidQ4tnzFmBfEqbXJU4EzjRNshFT5", "1KZFSWUz3qSwvYjFiitZre3xZoZ83q6YhT", "1EkkGXR7dTbZbrKFKoe6YEP4gj4GzMeKvw", "1EfBMK9q6rGFZazeF7jyNdTgqGYgcDgRE5", "17U86sbWWdPjJcx1ZV2Xp3T1GEoDx7N2p1", "13yBADPbx89Lhh8Efh9oixamge5SRfrv1a", "1DgMGFRVSViwADjDotF56uKT9nGWrGPRqx", "157msRqoHYaiUWdWJQv3kkFXJnFDHAULSd", "193i1r6YXUb9FdhYf5uUXVA6jAu4kU4ARK", "187xuwUXwVDF8YjZooVVP37xipyA1PmXTu", "1LjoE5MNviaMwMHgrfV85fHXLjq2RvR3TU", "16r28es1JDVzuLUeXvXZnFfEBovjiecc6g", "1Az1BAeS8ajeNo5DSf7DKThXqAtfo3gr2u", "1FQNi6NiaKhymJZdKikjRUYdwcZtcSLxpG", "16a4nv7DW7vRYZTtKx8tTAWh2ty8jbpXB3", "12ib7dApVFvg82TXKycWBNpN8kFyiAN1dr", "1M6kiiwpJ4KaT9J4uY7ZYEu7k3aE9kmMqP", "12n6d3JTsYZd2SzXEy2QdazWoejfewJgmj", "18gQDkXfWKsLYwzYUY4MXuerRbg4xSmjZ9", "1JCtg7CEqifVoTjEiCDSAJzqk2AAWsZtY6", "1JBq1rRQSnMMFR384XLULQtb6boPzsL7fg", "12tkqA9xSoowkzoERHMWNKsTey55YEBqkv", "1G47mSr3oANXMafVrR8UC4pzV7FEAzo3r9", "1MggaTm6wHowuQhUbcJMsHKL2jezDPEAiQ", "1SY2BVmUu3UxF7afuSH7iCvWByLrUw2FC", "16Jyis1XccrJevd4pQynfMRN5E5D5W73ec", "14APA9vozSZ6xRpNatyu9942dnQKQ2mpyR", "184mmRmzfQyGXfPNBHifPai8gg2SQepeVp", "1GDPLRNtv52qfSBXzm9GpV9hwAswMx3y13", "1AweHhoN3Sf2kVudjwBiQq3J9ZPrt1yNnC", "1F6WkSdr8fgqcgKaR93NYjBacMgoVJ3pWJ", "1KaHWsFYXQX4x2KNQJVxu3rKnsdH2HErki", "17rm2dvb439dZqyMe2d4D6AQJSgg6yeNRn", "16dJJzDtBaaGAqZ9o7upTuwDzELH5PBCMj", "177K2cm4LSf3dTBqvQvK1svVTLs7VbtRkR", "1GyQUMfLqoz3fPvE3nRE3o6cNQtirQz7d2", "1MEgvCRGTE6DCdfeDPYpDzPXx9r5Ts4KL9", "1N1NRfypdTFoTr1NoHsuvFUdz4tfiPsuUZ", "1BA47GLhQZrTtPt21CJ73cY9YSSsCXX7gF", "1PeizMg76Cf96nUQrYg8xuoZWLQozU5zGW", "1KGpRvXsNUSacJjSocRU8U9XeYQ4Hpc7GV", "1MYWaeGdVCWaYavoa4A2qvyLCMEJXLrPTR", "18VWHjMt4ixHddPPbs6righWTs3Sg2QNcn", "17f6mqsKK3j1RvLvbEZ9BMPF8B3uZKc6DH", "1BZUdyeTBQCfPzfGGHuJzYHbJENuJKkLHB", "13PEtdjGFVscva6MFrrcQPfBiZbRLw8hE4", "1KFL2r9QP24m2QCYFXHp7EkfqQt77Teuws", "1K6vuywoKjUybpBNmVD4W3i8BZdRazfQKm", "1LgqWeoPVNuwfQCEnwKAPgcWwH74vHDZ5p", "1FMYnL1UuBkBidPjGwTvZA2EKoXDn16fmj", "16r8K5seSjvd8BLY2z1irUDDArxripApD6", "1MrqrZnkqMhPaj7RK665Xpw6qPBRhJpwt", "1tUUTafornuPJd8jZMeBR67X4LWUCAgtL", "1LY2M3RCkEVKo82ym1SQ1iZGQhM5Lf5Pkf", "1FQeADjkPw8aQd5HbZJ92natK2Qac49oSG", "1DTNb4aSchpdSjek6EucAfmNYDACUfHFVK", "19BmSJxFFyg2yprYKCuNM6KkfH2fPE1VWK", "123nUo4Q8nm3QBs6K4NZrPt25iQdWAChtp", "1NErjmKLtdUxnh82Na1yaXnh1MapobQW3h", "1FPW2bjNqVbTPoXPtVreWjqKrC4qjajJ5", "1CK9ewuxg7AUirYGvqdbLAb9g4RWPFLaV4", "1LiTwSeexn7HjF5MR6ySYD6kGbV13dptJF", "1A8b4XRogkBd8jW7y2zdpz7xjTFLgcVUE2", "1HaXX9uDZTNhEJVT6QGY35Cd6mqms1upnf", "17UMvuqRg2fBn7eHDBrRqrQu78psgV1Yh8", "1HDZzy8BTTJ5vk7rbH9MmPuvZEuxBtMPSR", "1AukX7W91NQtvBQNKAWTHpjxkC5kva1U68", "1PsyNJXs5p2G94g42vcDCMGQvhAUCGBSGU", "1HAQ6nSR4EhH2739Tij7AzQtQaY6M6HLRS", "1NHmFMBnmTFnLHYTAR3QZMk2SaECJfhb77", "1MZkARhTypiyG138kuLdcjC8EWBjMtraAY", "17BHpZG2PzuVE2m8NZ4ZC9mtDVQa9Vvf6u", "1GytSdsJToGjpzxjDsksLEznejXgPDGar6", "1Bhsa6pYd4BZTiz3iXHWaDdemMBZvjFc7m", "1H8HoYSDF2ZdVFPqi2cC5qqnzLcsVuiVpa", "1DK425WEUj7y8tEmvoSfbmGsbswgB5FFN", "15rrSdvxncPQqQtVS8WfVd2jajv657R5gv", "14hKYvHN4RC3CR8Y1Jeh1ZaAokFeHEzqDg", "1Ae3NWEyCWRTC3Z9GfFNybx7HbX9XAn1XX", "1AhWi2gpuqWRWxx2ymedpcwi4ACznaBeYD", "1AozoD51BW2Xc1RUvaePCSqr4wnKo55NdD", "1923qxU74HWWz75LgWTsPE4FT9Zyd6n6bv", "18DdYGKsuS8zfG9HErcigyB5i52YGE5jKu", "182Tab9UdPEU248eYCPwjjU7jgBq4FmuV", "1F34duy2eeMz5mSrvFepVzy7Y1rBsnAyWC", "19wG1TA2PCWX4UnVPdL3AQ2Dsq3h3FSe7F", "16a14VfskgXdR921TZ4GvKYqv7BvYawm9Y", "1FfdcppWbJ7FeQFznsjdLYNXdwMdoiTGSA", "1HixYatQYGAoK8WVYMj3EMMzbwDR496X3d", "1AWXcQNuteL6cE9DzFvrdasw6EZLEXLHhT", "1HZJniEzrHuiDE8nigHsUMhH61sTwnRGgZ", "19dxkNBFHfaqo39asjBNrk1qSUm1ZMrW5D", "1f1miYFQWTzdLiCBxtHHnNiW7WAWPUccr", "1jLhu4cUVktvSMmBt14kLdxB18Rg7ZA1Q", "12tLs9c9RsALt4ockxa1hB4iTCTSmxj2me", "1P1iThxBH542Gmk1kZNXyji4E4iwpvSbrt", "1KbrSKrT3GeEruTuuYYUSQ35JwKbrAWJYm", "1CPaziTqeEixPoSFtJxu74uDGbpEAotZom", "14YK4mzJGo5NKkNnmVJeuEAQftLt795Gec", "1BAFWQhH9pNkz3mZDQ1tWrtKkSHVCkc3fV", "1ucXXZQSEf4zny2HRwAQKtVpkLPTUKRtt", "11okn7m1DCLrWQGGeirjMroecj7pUfK6i", "1LfV1tSt3KNyHpFJnAzrqsLFdeD2EvU1MK", "1EM1HFd57suCVHs9cReHMD9y5NbumV2czR", "19yBFKcj6ZBUxGvhmK3gamPQLohWcshmw7", "1F6NkuhoTHV14M4du9R7MmBxjoeDrTVqhV", "194anuwmVRpB5bXjqPC5t9xkaBip83HPw4", "1JRQTcXidmNpUtjuJq8hBGac4f1baNoPSU", "1PLUZceNenKQD2ErBcqjmc6zeBkLXddALb", "1PHPGaqVtg5uuUgDoRysxeEYs4h393Jqf3", "1FEcA6y8Xa2mqDeAHkdcDWzGigb4noH1Fs", "14TrVUVSbJ2LUcQ9YhnJ3J5t52fC47Vz2m", "1z6H8RV9mvw9s9vWwCGzVsorx9NxiaTqD", "1GLKL9uyNfDkJVmj1wWjUWeTmubxuWWLB7", "1PvyiLNn5CeXM9ahsnBxWMKKEpH6nC26Ba", "13mY2sbFzUibe6UHPhgyTTZisrRwCLrXhe", "1LGKww7REny7EAA5mscheYxfnDSUq6hwDk", "1JUrcqiscgnvAV1YsffZyKm3aMVnzxEG7x", "14CobANGxLAKE5PskAubGUkbUrGT3FcWum", "1FxBt23vutR1Lm3oDnazX3Zkezfnv2jr3R", "19kvttVMGK1kwrMGXNZ6X2SPohRqtRoq8e", "1HLvaTs3zR3oev9ya7Pzp3GB9Gqfg6XYJT", "167ZWTT8n6s4ya8cGjqNNQjDwDGY31vmHg", "16BbsoR4B6eYPiDS1fe3h4vwBEz3MrALoY", "13JVAApUaXCtnGfESfSKCCQuVBYmSoNGed", "151isYfko3sCTsdLwLR3PHCJQdZpd3UqZk", "1KeJgVYPCqbFBsZtzvoj47Gp6f1gX2Qkrx", "1Q6JCDsNv92amxArNKDDaFSjenmbdCBgPV", "1GXDtKWr19dbD8PzPcMtdSbnCMF6X2sfvX", "1ShMZrP92s1bFMfrpTMGFwWYyeX9cG1aN", "171LE7uj29HfDLwK5ma6qD7zGZJ78oyi8E", "16kp79iwDS9Nnh4oKELaTXgTWHK26XsJAT", "1KP5dXhiqKqEk71pRg17BRXGTBh4kFsBQZ", "1JZp2QxngxabhP1NqKxoprwJYDiJ2C3xVa", "1EaiRELrHLVkM5zJtgj3czpkDxxKdR9r4a", "17834cdygbAkmfLSaPgMxEjq6Q9Vs5Jb1r", "1HMrRDgU3rxxCHfCX9cD1maVsjffDDAt2Z", "1BXYGjGHp1Xkz6KbJxTG3vc8GKG8CFghxM", "1DFRiRq4zQw3Uf1Nh5uTbYeka8u9PwCZyt", "1LQcDPGSfwDLuH69CzoAq1Qpqke4omLfH7", "1H1F3NDA74ird4kt9ABZDZtTXyTSDubCji", "19yMtzK4VkZTFGEyJL9UXbLuqSGVjYmto8", "1JVNvQXVCUXbHPgMsMWThhykPHEsuCZT4b", "1MtK6VN21GEJ6t9uLM5kDH9qqLbuhtdzE1", "1M69T5qJbYx7r5KLsg2x6TazFDnu3gjQvq", "1KiLNcNUhH8Xw57gnFdMs4FSz5H6jHSwCF", "1TyW6c91aQWZBHru2MNiVNs3L2EoX7E9j", "1EetrZaHdWzhKKveY5VvJwogf8P6w8Bsj6", "17xykbdhYJvw2TFDp3dkt8K1fZ51VnZzyp", "16MtqCSx7TMngVsZcZnAp1EtvF4jocdxgN", "1MEBVBuPrPFGLkEo6bK9u4LmnzwSywLZY5", "16zGGH9eihEsjHpSiw7HUpWcxaBwJ7qr8f", "14DVQeMMANWTwjrPzv6fM3TvdvafnNkUV4", "1GixGwcmkBpEmw7kVuphpcAMegvzvCaHK8", "1GdUeNkEWqafWZUV4hJQpKPLdujyenJQK8", "1Jzs5nrAn1MNJYpz5L5ghhZHc6a5x6QB7x", "156cqiTV8VEZ2jkPwhHKLMSJwk2RiS5LmB", "1H27txyHQxWvd3dQvgcBe7THtzYFLduJhE", "1JACNbjvVFq3EQfDRZcuuDB8QD3TyBPtRY", "1CC7Yv4M3Ga4XGXLeiunafxeYpnkJrCdnx", "18zuLTKQnLjp987LdxuYvjekYnNAvXif2b", "198aMn6ZYAczwrE5NvNTUMyJ5qkfy4g3Hi", "14yqJXcqhYXTDaC8YnRqC2F8RvTPkPiSdu", "15Z5YJaaNSxeynvr6uW6jQZLwq3n1Hu6RX", "1o4cx7NNPBaEpVJthRwjFDsRDNjy8dtKp", "1HovkGG27fCku7H1vnaKT7sYsVcdPzu9qc", "1BqxKpJKmUV32oYc9Zr7y87KShMPctnaLJ", "1H8todtrphR4aUD1DRJHDg4fQPuT2c7kzf", "1N6eGitF8zrN8q4kYehJpgPzatz8LTQyC3", "15uhLKWJaUPKJCnvYLFwejY5LHCS47u4kA", "12w5EmJGC1yTwbDRuD6AKrJTe5NLNLXn6t", "15ftvAf4Me2vEkBgVZRAwWnEqEZmYFYkvh", "1C1Ui3d2wvmAWfbNjUpz4VXxA97jZh1QCj", "16oyUVGSyhKNWuR6E4L8YvUvV1N5YqxGsT", "168CAGeWVGgv2C6Qs7ADB7Th2g2NSFXMsD", "1DtJirbK2KjbLyVHp4XxMU2VmuNYNigMTu", "1JZRxgU3fS4TVgURrg4QRK7NrbNgSY7Bzo", "1B2U5BB6Esj1HXBNjNw8G2CMeAyu1KgLpc", "123gAsyNrDWE6F6yvC57ka79LdDqLtcfFx", "1A5pADA3XXdmNNUHiYDTGXniexg8J72pvs", "1BDxVJPa81JpfC1BMacE3hGekzxVNzUXR3", "18byEZnBAPuSRLUxjgc7JpJMYRxf9qeYJ3", "12dR8Lq2dL8F7NTTXDSv2FbeoUC6GA7kG4", "194naaQQFKMosnCcrLzN32dSEETPRbeBf", "123ivbRkeS4WGUQDNG8rsEqRRcuqwh3H4b", "164oriAgKYYMGPYNNXD8jX4j7gE9MZ9iEA", "17KEWqe51ffNYYvmaSZGYnmiK4UiUpD5cg", "1PSfhLMoU9qCQjCFGSWga9zb3HnUsL2HQp", "1Limwkww3Bhdn7Zka1tHqAhrzu6RH2iFmz", "16WAkEC4tkuxstgyiuW9xi4cWM6pLcDXVk", "1JYXQ1DosyiWAMpbKQDvwduwu1AZ5oNtu7", "16RGfytX5fFxXxXgdwJbMeZM4karxF6Fjq", "12FEHAJExM7SiXXVfm53LknCTJwV37Fy7f", "13ARTqgLL7zsyvGyfibxnv7ZGApVPPxKRX", "15MrAi7vnm9HRwDA13XRRD9X32kLy3FSFH", "1DNoMUF3ESTSy9MtJpNgYzBTdNuusBDJfR", "16FdBQHvt9UCPS1VpCA1zhtF958FpgEyWw", "17KyyDGJJkJfHSXZoX3N7v2xCF5Vg1M7JD", "1DzjE3ANaKLasY2n6e5ToJ4CQCXrvDvwsf", "1FJuzzQFVMbiMGw6JtcXefdD64amy7mSCF", "13qp1ZyR3YiF6P4L4zA6WJcaPBC3YNjmtb", "1E6LuRMUh12A2YYnUFa8Lhrvo7V4eE2Pzg", "1LBKp76nxNNdDXnKDRQhtNfxeqCLYxN3oL", "1AKTMMMX9YyFMd8oPGfforridTCwNmtyHq", "1BMFK3K65jacrSuTPaMiYAaczhJV7RKFSY", "15b34JV8c1LKdj2tckJpkbRTAdHrDhqoHq", "18wYDbhe3zrCfTyZrkBrohQiLe9CdXgoud", "17PqHbzf1oUBGrtX6nVEnqcDQNLyLjeVyh", "1Ac2JdpQ5c9NeSajdGx6dofxeXkn4S35ft", "1MECRwbiabuKy2LUx8gM4DVpMwGVabeXcz", "16CE2rynMLjkRB78NPqGQGGBo6HND72NEK", "1PyBdK6RqU4cwyqeoGoEFajGRCp361LeTo", "1286GzbnpVEkGkTCWYXsvpgzcA6sEFW3wq", "1FwKXnwt9afXqN2s6qYgcPscCn6Fc8F34R", "1LVBnipcnkwqHKaXcHeV9gcbPMvByaJkqk", "1AYLzYN7SGu5FQLBTADBzqKm4b6Udt6Bw6", "1DWPoSiFoWtnrLBMqUiRmqxPZShrdBPKDv", "1PBKZN3oXLnTdd8cPVzmP7Jc6gvdPp67uq", "1NqHakA7e7PR9CoYaLfd6bUKj2zGFUNsDL", "1JxmKkNK1b3p7r8DDPtnNmGeLZDcgPadJb", "1HY5dvKKRrkrvwdVefKBgbxTgAvTCySKtH", "1BSbsSbZmhfEp36jA6H1qAy96hJG8EgCeV", "1DjUP2EoSaNKjjvxPDFRWeZyxApFDhn3a", "1LBBmkr9muf7RjjBbzQQvzNQpRRaVEnavs", "1M29jq5kJSzRkqYrzkYXBxYe6MimLp7sgy", "1Pm5m6fmvVK7c9gyZ8ppT6uS8D9RXuTM6X", "1AXe2ExNXpTcwS4zkB7GXFCFFMzs1GRbhu", "1FipfV2795wuSfn4zxCFJqYv8SQkJVP8Tg", "1LRLJpgQQNKJAMTxx5Qzui3942LiYaZj39", "1NC87ordkc4DpRcs3u9gouxTxW5nodVHhy", "1P73ThFNn1N3DJ8B6qJXiRH1xCdTtkGhiJ", "1EWPPqmDtMYpdCNxXU6Ts9oZcafozKa5HQ", "1SYCsM889DYrTG4aXyD3FyubpCe4sEjtt", "16aoQyAALZU9XHgUY57ZJWWxeZke757T2E", "1MiZDMSLQs18pkK1t3fo9MFibmNwmUSZ6M", "1BnkEt2ceoVhnQVrqeAzigcroQ6MVyxFey", "18g8y2DQcfG7G8Kf4dWehN5dBL8UhuVgQb", "1QDJb5P6Lokm4HKqfTzrnBDFjcTEGKnQcp", "1M2GuiPAy1h88DbHtekswkveFRkPhZZvPS", "1GoCc1FF9kGqpjuZwoGx865NMoE7tXBXbv", "1Bxz6YRSwwd1QrgPqGtgMdmCJMJSWBkGyS", "1K8A2WzEyzc5E1FZHRGs1DiFhxGXAzTS5G", "1PHj8LGn4e8WxNtSwn5eddRFipqDYjoe7", "1AxQyr4iCkGkJFAe6NxCUA6Yeqtn2sAPZR", "17cXQqDTvuN7YVxxdwrZbMsKYDT8cacqNk", "1NoA6zweiVvQ778jYoPDgi7DXWvXEkYFJ2", "1N5DLfaife4arXEGAv1jL4hFSMvMvzsG4u", "19zoWPkNrwB5yAPMSaXcy46DwSLut3M8NJ", "17ayUHdxXsfqND2cJBCbpC8BTPqLN19XVX", "1NnApTff1bFmmE6ZSn89LhkexhCxkXUW4E", "17GdUfV5TEPgRGtCvhKKHfycr7fj5z5p6t", "17ggfskbjuFYC77Z45esqPWE7sHH55AScq", "1KJvg5kZbKzpYHJURZjqHdWabEqsa1168a", "1HJ2XEpEbmy8vNXTbPogQeRV9bu6gu94Zg", "1GEoVp5GHXAuX7RxeJVA4TAq8WfSJwVBPr", "1BeouDc6jtHpitvPz3gR3LQnBGb7dKRrtC", "13PhuKxXE98q8f7cpt8DiqoD7DDZYmJqzC", "1982QxgPWFzw7q2KFX4gVkunaAYYejceR", "14W4DBjwA1W8wxYhoE8ckmyEHWbujRL8R8", "199f8uMh8H8J2ZqdZ719gKkx5N9UKa39Qi", "14pc6RVD316cH6pGWaaMZtJaQrSffmgNXz", "1EExSHppWQXKyBueEU1j9cN5ByMArQTPeF", "1ARWCREnmdKyHgNg2c9qih8UzRr4MMQEQS", "19z6WynrjHeD5MMv6919BuQRwybuen1sRv", "1NJQZhzYac89fDhQCmb1khdjekKNVYLFMY", "1DaCQDfStUgkPQXcf53Teeo6LPiKcVMBM9", "1NQEV6T4avmPqUVTvgsKkeB6yc8qnSWfhR", "12ytiN9oWQTRGb6JjZiaoWMAvF9nPWdGX1", "1DMQGdzfAcy8YisSqRuhxYDDGQp1QH4ere", "1B5FJ9m55tdu7z8ZZzydMjoyyoigivKem7", "18AeuYiUrmCghEtxL6nmtpJN4yiPUwwJao", "17d6fvZv5j34htM1LnWUVjJuKR4uEkkzuS", "155j2Eoo8y4FdhNsAe3takfKmN8pnexJPS", "1KpNwYdDG7J2ixftonRfWohvhguS1thgBZ", "1GyT8iLKqzYrXZNdLXjaXdU9HRDRkRaJVo", "1BXZng4dcXDnYNRXRgHqWjzT5RwxHHBSHo", "1Btud1pqADgGzgBCZzxzc2b1o1ytk1HYWC", "1BvNwfxEQwZNRmYQ3eno6e976XyxhCsRXj", "17pqyT9k9zRSfiy3XJZq2jjXC517FURyrf", "1J1GWCfBZLtfnkTkthTe8WXttoL4dFF2Rk", "1NXBvFXzFpBQLTAKpzGubTuS8nZX1rWpjK", "1Miy5sJZSamDZN6xcJJidp9zYxhSrpDeJm", "1Ho3h6cxHwqr5yvzk86abPcouUHRczGjuE", "16iU3jusFnLWNizaU22Sk3LgDXpucfDjSR", "17FUhncdRSkYU4m8wsgZQLtszw4oQ1V7CH", "17GGGHWtyi7e1rxnEpcKpE7fHq1UZBguAb", "18htK3xxbso3zk1KZXo6d9uS6RXr15i6sV", "12bXsQd2dfkjgnK9s9QmVRN6pYfB9X539E", "12PEpkpX61sFpnobXZNNJvkdZTwN4wMkkt", "1BSb5AkRCK5NuJMqUzbeNj4BjuG6KZayhq", "154en8kx2UqSfBVHqULeSmhg4j7LKpg9Q1", "1FyhRFUqsrvGgmPsyCTMT1SJ87Foy4JfqD", "1MEPB525tEHRFLdq6aR8d2t8jaaRQj2iWX", "16aEn4p6hK4FMpLtJGpoQZMZ946sDg1Z6n", "17zhi6KAn9SsKsRj1wir9R4fie9JDhmyK", "1MLiPwYjNACQHREFKwGtkPpWgd8PqpbuQ4", "1M95yYGW1qM5iHRZaaX5W5wihaqXzxezMf", "1DjaVnbvpUNqbmFD9srENiR6k9C6UT46Mo", "1Kyot82hHRBDcdFqU7E98e367b3CuYmkcW", "1Bx5Uh8pjWBK64yc69pTNPcghdZPzh86ge", "14Sz8NSV6DTgXyigbypNQwaV2bhyHS7o5e", "1KUU8uaWt6xuiWJYxsbVGyHBffZVBe8N7t", "1MsKTtgC3DxFytTsN2BFM7gNmGn9zu4ykv", "1Be2g56G6Xot2XFnEZLLfPVBDvSsei34TF", "1QCDdMrNBaaWpg9NcJESiGYXHgeHmuYRb7", "1DpFA6jLkD9T4qeJ8rWEaEyUkF129eTzmC", "1AAMG1foUkDwgaS45HvBxSqmn8qNH9e7pK", "18hFBPU81kC8V4Dp4iwdwQHakKa5TW2ZkJ", "1cd3GKthap9zWK2iqTwjPizGu49V4NAD9", "16eb495TbiCRbRbZv4WBdaUvNGxUYJ4jed", "18HAXhwkPJQmf3jsY34ms4uYXLQ2zei4Y", "1Gp2sVPgiNTb25NtPfLVFmJR9W7iSpYKxr", "1FdjFtrBwf9Jc9fsGN2GtHmG2vs5ZcEuWH", "17f4z5rACokUbWc2cBBmjyvdrCazP2sGDY", "1GX7i8jG8DD1mG85BNnz7xybVhSmw84Uii", "1L198SHy78gPsX3VhS4WgtVf9Nqv4KshjH", "1Gr1L2Ycu4BBg58GUu25fSVa3a8SRLKL3K", "13va5ne3Rk6XjzN9FkTe1JVQKNUdniJaZv", "19HGuhtMsoy1ivHsMZ973wHno1p3MCbAjs", "1KuiE4jNRVdBkFSjAewdaTJokacPqC34RK", "1Cd4qXBQNLVdfnC9Es21tucJu7SdyfMaW5", "18BuAnruAz8Mmc2YPoG3KLGxvcm8vMPHTo", "1Ajq8vgCnGhyFD33BqiJmNN4AVR5SEt2iq", "1N5NqDWiLVqtU8mEzCNEeEbQVHwuGGChJs", "1PGLGvKMzJoofVDV3jFdSi2UZAH24y3tmM", "1EXFNA4HdMrCtvQ1fx2n8cMxoXgiSbR4j8", "13VoDtRGGexd6fg65hibTttUH56AT85Yfo", "1EdLSFPvHjwrZP4WUb8tV8RcWCy6d5EA7q", "13TsfcnXaLDqxqwg1yHa3aRZyLKv4QFprj", "1Aqs3MZL5miPthehXRpYJKm7jGFeLjUzkU", "1AmCHSCk8KmQWVk5fkBvA3mELxDoniHKMq", "1PTsrYCgKTDimQk8ckXAYYZLZhAyu1y415", "1APu8oVQmJiZQg2ELpdAbJ9zY9EgvRHozp", "1VeMPNgEtQGurwjW2WsYXQaw4boAX5k6S", "1852cGEytFd9TJ2suhngC8ob13gBn9Xg2M", "1ALXLVNj7yKRU2Yki3K3yQGB5TBPof7jyo", "1LwBdypLh3WPawK1WUqGZXgs4V8neHHqb7", "1QHL45ApguJxwNnzi3jrfsF1U5jRwxzbR1", "14wf3m8vEcddVtXRqbrzHMHcbK3txiwXjg", "1Efo2R7mo9m5PvC3puDeLXfmFTmSbNNCMj", "1QDUEu5SkfwskwfkW9DesTDib5yBosHWPe", "15ZJaCEdjXZh9JswkjwU5fTyTfXvnUVqV6", "1L1oZMGbEjUx9j2wtdZzQRfidxyHty6Fb9", "1MzqnrVm3VGeJMSaABnFegXZcJoBN57DLF", "1MCFYfHvVA2e4NeSDDm2FPKiuDvF9Fn2e8", "1pS67F4hjqMUB91Sy1FhbnS8vAi7tsFTt", "13pPXa7mqyaipFEg2XyxrVh4bVxe3J4ChR", "181d3eAmQGuSi2LtkHNkPuvY2BuXCDMdAg", "1NznGtukoc7Y3bK9VSCJt2B3HfJmJ3oT5Y", "1AQqwE2JrTJs43vSpyMpAesKWR2h3BMHCw", "1PNxjg3cxhwBu6eQyqH7ZNyN1goh57qsgZ", "1BQnHqPrrz3rPBvBQybZKpK8X4KDybXR56", "14DyQ3KDDG87pNEw1jnYGqgNgULKWLRrZS", "1GWJPdPqGJixQFiqVtnaDNddYzJZhTk4r", "1MzZt3bgGxk66jZRL6CgkMWfZhcixqyV77", "15QZtaNMzioPfVBG8frcr1MnWFy3VMcEEq", "1JcEthGLh3VJA5BZzxseb7BbkbVE9JzoG1", "1EEz9YNZe8qEVqyH1j42Y4RcPJ4ugvD54v", "19eKpJS1Z1uBt3tozcEDpmdhw4b2toNUhn", "16JAv1Gmq42SmoiynXbK7pVfFu4bEetkUm", "13R4MsPxXwSxiZDyZNNe8uDF6NKimNTixe", "1GMFSWQQQhCQyRNQcac9tDKcvqYCuripVs", "14H2aXEvLMEUm5Npb8GTCYQXroJqNvuwhJ", "17LeerD6yCEidvsZHBzUGykWbF3ABDX56X", "1PmVM5WyPHFJUnHHPMuaaxQgozLZCeKK9k", "1B29SokYiiRXKCowsUwNMtPZkyHcBLpw8z", "131FN6ifhtyhAQetjWqxyLZRP1L2VRd9Fj", "1J3qgzWLPupRz2MtQiiAJDn5hgNVNNpf8w", "1BvfY4gjy72sHyegKGZ8HJYWBStmDgfnQh", "14mPMrRm6TdjqHZhd7aBUbuWt5MYWReukR", "17KkEfuD9CuPmnNwjgGjcFMBkCQY5TjFMo", "1FacnPwAvgsn5A89hAhZrsNnUAqahdABk1", "18AYc2Ck76LBvpPVLGoFP9wK3TiBXwwG4A", "133CmJw3SiJciPUFzxNs6wd6JworfmFeKZ", "1FfURAppzQMYHHwHxj8vN2xUcA3ZrhwsQ9", "1Gbkci2heeBUeT6qLmCpAFizQyCiPutXaD", "13MbYhgMFZFxeKJ93Ph8QRkKAnCLZnKqvW", "1FSaWsRBHiVomsKWdY4rwZad8k5RRKzCYe", "12WYbn7vAxRKMSej27xbnBtxNSkRHsy5H9", "1JNyccTnKQ7FY93MYNFjVwHRKCWtigXsAt", "1E4wnMVCHZWJveKcJzXWb1aH6HmMskji9m", "1HiBqLPCDMp8AQP2ZZ66BH2rmn4D9Prbzs", "1CnHKRribR1GEVoPWDmHXfiHAM8DPdPa7V", "132p6EF4YhGghVYZy4xRG5XWcH21ZDPNb2", "1NmgruAwtvA572JeuWXFUkQrygRkjEcj3u", "158eC1bbQQ5vgDSTCU981sRkths2Hci4bq", "1KtXnUe5ctbiMU5d6r8jfqwWjgVwTAm8xk", "1LB5azcPKnSReBVvZcWgDQvkK6xd7tEzyd", "1FvUkW8thcqG6HP7gAvAjcR52fR7CYodBx", "19SimdtfWYgAxX8MLaAjALtdvzE37kbADd", "171NbrBGVXxU9btGk7PF68Xej4ZyfhcvLs", "19TLEm6iAEBhLE92pFY1uicHZ6awCaFzab", "14aX234dVGapi3nqWAnzsxF3psL5TzmTiM", "1FyEoiZShNcgxBLuvFsLXsUAVtDrT5MRt9", "1q1ouD4CsB5D3WR8tVCxMECSZzgpNZwpG", "1Gv56fke1Xqd4fWU12DmqxJxJ6Dk8r2Wf1", "1QLDQtfJXNrxKaTdVP3nY2utbsaXV4h1gp", "1EdJzFRFiWSfW1ghx8gryDJtQPiEWMzDte", "1Gn1GzVa88T1X3fdhejyq6jrZs43T24xW6", "1M4v5hSkbLuZaeYKZaMxmefuS24U3idNtv", "16baGvALyfPkXvVBxZg7s4bJGABwATGt2P", "1PTYXwamXXgQoAhDbmUf98rY2Pg1pYXhin", "12UZGjGinJx7m45JHCMCvWcdw5EsF4JwMi", "1bakV8G6qqS6keoEjdPUFQmHUQtoKTMyL", "17TZNT8CBPzUPDfKTXC25RQHrW6M2q6kRo", "1Hv1NUqf25umJzMUNEpucSBwfpg3S7xGt3", "14GarG9ztR8DqtmSoasm6hhuZY8t2b17t9", "1GdUzAYZ66vUdjziPGJz4TRv7p41S94oM7", "1EgH7EUfgjr8gAK9t1BeHLDC1ijrVvdec3", "1LaCifwpERcGvaPt3CEnyX7NyKj1D1JrH", "18jGeboNHt1YpsDFcCeYPKm8qnAe9942BG", "1FXJXahPyHYPBqwfcAYzaKa3N1Kc7Cmcd7", "1DEoZcAfMD9A3uouD597UKRzVF2TYm9i8v", "1MQ3UtURCfS96AxC5oZhfWF9eYeRKZUcNr", "1PaQJsr7FS6B9nwETAwGp1xj6hqCdFqHH", "1HqVVK8y61TcFviUsQ7WHJuB9qFu5yKa7T", "14Jogis7suKV7e9qVy9EF9N6cMyN2RxtcS", "1ne2bh1iGt4MmtXgEL6f8wHVEEYVo1doG", "1ArZGb5V24gAgN51FeQknobi6kNyGx739r", "15DtovKcGFiAJmyVfbjvCXHyjtyoZhyyj4", "1MCG8dJRZpPPZ2Po7jxXLYZnDUSBZKryx3", "1FDVbVJYKkWPFcJEzCxi99vpKTYxEY3zdj", "19HhmfxGsznL8K7wXjZiFnhqddQucgfZzB", "1JjMoB212ctAiuDvURyWhs813yY4c75cap", "1Cv1XwKmgDSHYTCQFugXzdV71o9XUPN6fS", "1B3fvBDVzVYJYafZJYhGXXiBotNr6cmDJc", "1KpwMa1w9DTUCB5asCgUdLRA22hto1Qgqv", "1HoDPH3wCSCiyGmSXX7xiadW2DayqaNaCo", "1A8Eta9EqWZsv124pb8qyTU1zJLu46PEk6", "1KdTph8ADJnhoJKxxtWrc5qrQRgbNaxHGR", "1PVoPfZf7TbwsZZoeWXNQToyo26AUqca6y", "1LQaq7LLoyjdfH3vczuusa17WsRokhsRvG", "1NLkvwjacmmhorjwUcwiMfhwchVFz3cQk2", "15HiQkbvQMoAzXyKdQbuCKTGDxTswYBUf5", "1DQxkVtEc8fXYC5rM3LL24uFx1wFRwaz3x", "1KAk9BsSFxhoLh29DibRw25geU4z1Fuzch", "1AenFm1zSRkhtPHwZmP2UuRQbWpakD8cVZ", "12EbcgYgprQj6Zyss8r6Lg8D8LH2hS5BB9", "1NkkLeYsKsXoKFv6GnSYnQBaB2neB3BwX4", "1PqgH6TsHbXoT6MSTJSuXVSDxhZPLxe6uv", "1Ev6xy6LUVZ2Bv4CpmspuSwRdarksYU7ys", "1CmRQ4fXfoeD7hZ9SGf7KvzxySLYhK1RhL", "1NkQrs9LJzpfPqRWt8qDPvsBjd7CrAFYaN", "1MEUokGGUKfUFaNW6BKNaBpyARKyqcxbQk", "1Gx2k2zDTykRx1ACyAFiZ5tTP1EipcLWkP", "1BbGE85Afc9Gx54bkzUCut91SgU4ejf6ef", "17otjiS1jXGTGkontUQoaXH3ffwkicQjhA", "12GawPmvjcjraDxMSYrphAbCHot1si6w4b", "13KYdPnzGh5H8exFY3FhUo9Rvvs6kKAcL8", "18BDYwAzQAaRyymUGtxXuWepANirffvNzi", "1ALmM1JrJ7d93zDjoXsB6xyUAZ3CKLdNAs", "14KHRed1PNXta7rYXiHGjSG5r4sBg9G7QT", "16yPCaDyH2nLiFkGmAkVWWJqzuGeUsMmw2", "1111111111111111115KMYP7R278", "1AE1P3amYH8Tn57X93VSfsyd7geL3YstRt", "1Nmp8y4GNkyfoYgN1ayWPRPVCic1MoPjmH", "13L2JtckKzyqewVi4Lh5KrGo4jJAnqPi3Y", "19wv2LY17u9W29qT83rr7hZ9Evc88e93Sv", "1Bwb9vCSYyaybJYacbqNVHtuRtBgDGkbSu", "16g2TW2hbFoov3DThSRBdnETaS94bFvq5v", "1PEUv3FjSWq88AgNYefeYaEhLWSiMW2vuy", "1MxKFFLjnGsX6NwnCHvGzRXqY2QayK8PZa", "1EUtncC3uLmzSaMo8sAp6TWHodGwwrYY68", "1NpZcfBnaJeoRT9ZqwZVRMw3SRs546VsuE", "1XR8wqedRybaQut7F9Z873QwrduU2nK7y", "1Fm2hLVB8J4aanKhrgFRKSGzt7kHNpLCNG", "1PEo9HaTP5AdRygN3PZ9QvgPesacR22iu2", "19DdkMxutkLGY67REFPLu51imfxG9CUJLD", "1JiCpYzbssHdbCESSHuqxcziynqQJkLdqX", "1E38XQRdXVhafXoAXwSZyoxPQ7R5HtmfrW", "1BrSzBwx2RLuppgGziqgF7oMuneHQVhsNc", "1NcsVoc5hSRSj4iSDqwQr9Ts8oaQwURAvQ", "17j45BXWrjSDttuurcSQubYLdLescJ7eJH", "15ViYJgoAUbuuhxYvXrb97kfWpPEq8JJ2z", "18PQaHmYGmnwE9ekuvQ5qgSF6VZebDeuTs", "17JovCYFCk5YUVMovY4c38tH8xSUAa2Zw", "1DkMkymo8wNpZqxkBTJ5jMaZXE3AGSa2WZ", "192rZt2N37bR9vZYgGKS5r67VaMRk87JPf", "1B28PkjqrSU7xiBN8z1ycqPFabMNvFvf3C", "1JbYnfuDJixtBHrWzta2vYivEPqivqFNZ5", "1AjbEPKeyW4MCUpwb37Y1HR9uDQso67mQx", "1P6brDbYKsQGqRduaTMa1v8hBqJYjig4Qc", "1GSTrik8nrsTSrA8vuAEeziG5UfJyyN389", "1H9NdGbXZDpAxekAj3W5sRT8my47iNrQ3v", "1NT1jtYLNwFXLztD4U4B9sLizdYatirhWW", "12owkvCcMPw5u1M692GbBFmpaMdX3kqXQM", "1EByjA9RDwR9a4z3CbndGBkEm9UsFyAj1e", "1CfrdGWi4XPXFkEHRerQ7tmwFuKPWMzyzW", "1HYA92fd2aM6Rf6HUFBUC1fMNmNmWdoC1P", "1Nc7TmmxPBUNfoZ2eEYL2bQm1L1G8eSs5e", "16RUKqwfVTKjU4uNaH7UvMpBTmJoLZ88a6", "1Ja4sszbtaA1anS2VaJjQ3vVAaMdaDAWoH", "1EVMdQPbskY62SossasJBaJvWcJ2KDb2nj", "18KKosmHkkgjbJGHAZb8B8AhgvGdgo5vwL", "19Y8q2ac66DTNfqokefPBLeCjqJQNvYzu9", "1QKD4GM3cAp7ukGe6Vwp5dsJqh6kC9W3vX", "1C3EfHWR5tqTYc9LAz1VAhQxmCNBxpkTwe", "1H63hRumoLVfTgeefd1FXzNFniH7M2Lqk9", "1MxyZRcwToGGXSFg6pZ9GkMV96KmcdmE6S", "1P9hjgvZSFYEnXp7ZrRQwEMTrqXycGeVtN", "18LLTE3pU4sJpmdWhYcPzoWkC5Y1Q29SPm", "1M8FrC7T7rfALYsqH92V9JtiBwcDJ5NQ8C", "1AebgUJ6rxDFtM6kAKsX3FUumRzZrpvds4", "1Kj6epyY2MdzZUCHE572jeV9n7DDRReaZJ", "17cBpiMGP1Ze9rreyhNCRKPcM2YHNSMEhT", "194Fh1t6VFCVfhV37MRU7ANdMRRYGJfS6q", "13TRHvVYVGEoPwRybcaDbHaU2AhC7kFnZ3", "148ZfZWNRzibMvvhJseTav2zGj8FyBrx4V", "1LUQbTY8gmLo2jJgojZheV3dYKPJbCQyHX", "1BV9Nyp64DemLjDrz7R8T8pMZ6nzTSMFKf", "18B6R7qJZV5Vyu62736D6iqoWfF25NFtWg", "1NPQdExPc28cLqUHBPVrEUuxAejEn2mZCy", "17qWKYEoU9RzEa3ArxFPSZwFz1rmpmRPj6", "1DB77NZCsCqu3jaeWfuXAQka9kGA6wA383", "152p1VPp2UYceP9BLtJRLoMgoErQRCryTt", "1J3G6YC44Aw8qhWajeDSknM4Y6LhzpZZf7", "1XYosD7xH9v5e2ZtUrikAnxtaxQCNhdS7", "15H9kPoYYM6DLYxjGG9irXtgGcujppgn1w", "1J3HmXgfDNnU7quEYj7N6Km9dmbYjV3JeS", "13SJmGBpKTkcbFChW6uXmQS99pFWiDzJZ5", "1D42fToV63Q2TF1nm5jv6P8grUC7jqQ2AF", "13Do4pWYfbY3K5D21RUgm6Dc5htjNd9Lvh", "1Dp1yVTFmgb6oL5WoNVsLsZso4ATMzxD1M", "1Lqi4VFjDCfu3TU73vt18KkStnQyT4VZMK", "1FpVe1PnWbRr4ipkwmPee3mfEqGg7rakkE", "15Kkdxdj1y2THkL8fLrFbBCixDYBCALcNT", "18kCAD7YqSve6j6c5YDggZnL6KwJWFrgdh", "1Q6tXEbB6GyMuN6TcVMLe3HXGkf9Bn6r3L", "16FxUf99CpY6LwMnE1z5f4ycSuT5wZBdK9", "1Fqi3qMLhFjqLgYCvuMHad78TGn3dTqM6e", "1EPD99FZAsE6juWHTAdeFf3HUwo74TKZx6", "16dX5Nk2RkqGL1y7iP4PiHNW1BitGEE49G", "1LLRyBiotkjucZGnaWBh2Ubmqu7gXpQu7i", "15Xx4XUYNnLzcmrMCWiTFtT7b7ExNbGFyL", "17DFxwBm3W6dcvJiHwXdK7dXiAfViuWfQJ", "14LJ9rHEFGR2BhmKPN6ZJvEi4yoKbbWUyP", "1F2f54RRbPbj2Svi4Ni9n3RN41W3YwsFPh", "1AHKuci3wi2HhDuQScUokeyjx4fg4KrEmt", "1GUiFy7VttEqC5wZdVgzoxJPZcTgtjKxtT", "16khqBMH4g8NNEGZB41fAauZbBjXnRXNPY", "1HjdiADVHew97yM8z4Vqs4iPwMyQHkkuhj", "1DRLNAfZo4TrWMA4XwgBzSxXS3c386WFhp", "1KCzidzznPEwNyPQ8h6rFbQfAcNRhmJ8ng", "1LrsrNTJXnTDKmRNyawngAnNA94MZykNYd", "1rsTv86m6M1Q7KnHRb8XW5abtZZBnWwyF", "1JaPNwMXt2AuVkWmkUHbsw78MbGorTfmm2", "1L3BfSJCtovrYpNVyrDwwVWMjBVGkqb5K8", "194A3j13VY2JDCu3StRW7Azz6Jz3N9QvR1", "1CUkoPYg6CWNsbRHeasCV875WdowuecRj9", "17fhR3F1s9FUguUirFNLvcppA47BGCAQck", "1Hxjs5CbibW1gsecELJcTVWQro9AmdTtqB", "1NU4qYHEboh3fWaz7sKQh7dRxKixXV8BSK", "1B4SWHq9W7BuHegqAbzsvPKJ75vMG9qJrB", "1Bue5fZs1fwH2vxLTRUvzHW8ZytEeQkfLN", "1NuurCEcPLm5iq9EiSyGxSiLmPCwtXwVVM", "1CK1TJBs2dganXuBtYBrYkPsc2pQCKoBEN", "1EfW4jTyF5AtP6Vss3zqoepPUVDnXKXK5p", "15WCkrrp42eEHEyB1jDBPTH87zm7QwHayC", "1CounterpartyXXXXXXXXXXXXXXXUWLpVr", "12rGeLQp7VzYeo5utthxHEpAdoKSBfvw91", "1M2u7hLw2B7hZB3YoV9vaHhkRLk6t9mHhi", "159XMNjc6JSMsxGgJUshnFrcL5c1HKZcAn", "19aqdmiBCrDzJDRPcqwj3mxLjhHbcfjkJf", "1CbzQLshQCHqmNYHYh51h6o3dsCVZD4G6a", "1H3catqWFVZYdVwn22QKgm7vuaxziFvL3a", "1Epzic86WLNT49Q6e3KpHX7acaX57fuNFK", "13ACvVSUKeQ57zBtENsJtHManPTJ5sZuRw", "1VLZtmKa95BFrXHeyHEETAivJ22pTEhrT", "13DyBwhpDw6152q1drbK2US5S3CdY1mRnU", "16Q5zhKCMbpEkR43K6tgzdkh1mTUfi7SMy", "1HDZqdqbzujZUxvjWcqpNRaxBe6oLCev4E", "1BdxdkyXrxFKRFncitMtNDDWRdd2UcTvd8", "15vTJxjGEBfCGSC2jDZA6E4Ad3vCLvzkHZ", "1GGBFQJf7L4ZUy1yMJRmPNpVVJeuZF3fC1", "1NczVK3rqoTEKSc2JamJCGaH2dqFXhexqc", "1MEKbMf7hPw2scP468unqAXjedZWMM4La4", "15juEVRCsj6VmE8ZHgqibYe8QK9KdQRK6Q", "1K1xayebF9Z4FeHqv6rcD1CcRht8WdVmkA", "112eX4zCJXNduxauMk9FuUReWdnZGdiWjc", "1Kji9HRo9NjKm1g8ivyF1FVLscvU9xTybo", "16rXXHtjTwExVqZ7iFSmbMXLjvsViQ8iTH", "142fFLWkLgteEB48wC6tcChK5dXkptbjn6", "1CkdZXJtpbxxX4QAzbRhiFNU3PkcsUsFzw", "1ouTpHMzWHnWUDKU3tn21iSqgAosvexsu", "16RAZ3StAm9FMsynTNu9FgPWncQkWLRZuZ", "17kovpBqx6LJMXzmMts62NF5KdBtAPWXvP", "13vGF3nPWjqgTm8n66cQitGzTinnLqqSAS", "15DArio6cW6G5as66JixUk2pF6QJpv81pj", "149f5fjCx2d35d6Hta3pJkTZeP7N4Z67GN", "1GA65J3nHzfZMU9w3UqS8mqPoDCFj19Wbu", "1N75nddcDGiQeP7wTNBC1K8pvqCo1CXhPy", "1CUgoX3RVZx3rdtfAK8Mus6XWL9PgXzC5g", "19rKYuxG1VnpmTLeReJxquD6rT7umJexBr", "1HKPrHrCTukNeQ7PkBkZ8QnPSBpiHsqeY6", "17fkhegowvZjxvCyuYeAjoyDLBffvoThbf", "15hqTiijT6ms3U4ucbY7FQYxqhq5TskoBs", "1KgsMTrJqNU1XSxT5SyMi6neWWH7wbF2Rr", "1JyeB3ktV5atJJmwYsyEyS7LG9GQaJMSVW", "1KpoUt7eermyY3Xh2BDEoApthe7sRZ5Mm7", "1EYqn3wJS3z52uSCiLUjLKcgoXRuEYaG6P", "13zpWXCLRGFsuMoG7v48Qyjd3yFR1iyn4y", "1BMB272EM8F9RXaFszJ7nxxN8VNjoa3mYu", "1rCfxCTMhRADhNrNDXg9UmfCz7QFnv3bW", "18aokLV6QHn27maPjkCkScTRLG8RUmL63V", "16ZWijsFnFwAgZPG5EPiZKHRHCJM4Yj1Kb", "1B16xR5WSegtv34SDSwdVPtJgR9aDCKdHT", "1AgALWTKnbzT5YYiJk1YDoHcGE5PLys2CG", "1GEV75GkbH9bCBdjq4sXSexbkfr1rGbXtA", "1DDhPhsydLh6dDgAg7GVT3xZuYd93tjqtp", "1ALMyz1aZrKND5KxCzADnWyHzDwQ14NGqL", "143a7vKFyzUFvur62G96tjNbhFejaatcKR", "1DfGzLXKLYmYhg47F1HgoW1uY9hmpHpqn8", "12zeM2NPcfif2doURMxWDMecrGJkgnFGXC", "1AAHAVnFK1Cry2x6MtB4rwyora4SDjngMH", "14YBwuX2F2Jidg7CEi6BgwhNDBeLaSsbq3", "1MVnvVoAmkhPiRg5FXew8gWNRWVTLmUKXL", "16y2tVCgnwGM6c3kPPuQDJrSadQqcddUm6", "16w8WZ8Ub1Whk6SP4cw4op5cgyRVsb77T8", "18KHS8ndbKJ1iEtTxv44Ree3Fs7oCURg83", "1KF8CrJXpAf8EB63a91EHaH1TobnDsRgaK", "1NTva3cWy3Xiueh5GPWCa9cz8SePrv6cmT", "1NgwBbW5Rrm884CvioKGXfD87gDDnvqewL", "13RwLs69Y7xPrTM5E2aa9RxiDSyeX6jEyw", "13dSnmhFeX3qqbsi4thXXad4ggTh6VCESG", "1PjtKeavAmqDDwJujZmpVXH8qS1GvoBf51", "1KxQJau7BkuwHZh7Ugo2yoqKN9WeS51S5C", "1MPnVba4wHPPnBkhvjNyN49A6P2hr6k6HB", "14jNu8EmWnCB6C75gsQd4noYdt5gxqmnzo", "1AcJie2ijXfQMAkJfiDScc81scdsN4nLbH", "17rhtqzPATk4VWAVPSeoKMJxzoYvjhBBCw", "151sU9mH5Z6BY5yte7NH5T5mMrhjeRzAd4", "1CWt6kp8D7MCXyGSKJaJ8xm9yKAAoBzhP2", "1MwC1uqDtGYGy8rqSqDsiwhvBBCaQgapqF", "12rYSw8wZ24DDXCRGqTH9eSqubgctrmG99", "13mJhVwrucS11nYHi2t663Nu3f39ZvCewm", "127g4b172iZSX5jrFnNv3AHRudvMRN3RyD", "1Bysabwyc13NEAo24tZJLhRT73jiqRf8KJ", "16maYEFESxYegRrDrm8AzmhYtGdHwHnvnx", "1KF9YL8nrwKB7ngvC7qissqGcJrbEmEm4j", "1LDAuxZuHFfDEkiPZKZyAMCY7EJNsResQp", "1PZdLtSq7N6hgpxHj29zFQg43rbWwoHKpQ", "1MLRYb9jaPUm7zJU37RigHuKHKMLxfW7Do", "16gZuLj73fs4zDWZZtYHbzDgh7KNT4Mqmr", "15neYpPWaAPKf1CYwkiSffZq2pP22ct9qc", "1AZz7GLsMaBaqSf5TmjtdMEN2RMJCBGy5f", "1C6yY1iuQ1XJH79mjR2rSh8xYGUaiET8hb", "1JXENBiv1sYkGeGvqf8qCHDk4nHYcaNokc", "1EtMeBSfzqcdFSQDa3LsZoqVQwGK6hhEbP", "1Ngv6f8Nrjr34acY4tKggaXCvoAicJy1Ds", "1KcK22Q7kKKdP36C8HWwgKLGmsz4xc7SSN", "1ER3nEZFqXUkKw6AucHnmPxXnQQ8F6SJEG", "1HQbqUiFxhXMTc7mn2urZo1UujCUL3dBp7", "16u2mfrB1dxZpKTVenNbkvy4tnfrRSPLjj", "1Htgff3MufQRKGrFCfFWnAeyNGemnzqURD", "14CQ2jCrpsd1eSdC4zWsJZH9LvDr6GrCyo", "1DjZRXUzXky4dzjjfdgQ8KhwXVnygNH4Ss", "1CZW5AZyfzK2wAETo7iuHBxpi5QzUsZou2", "15pApPcG3JR8GTD6fVnkiPkTR9W3cfWKR1", "16bHUaDK3BKderMfYUDivd5reZFsoqmzWS", "1FzwhsFGyWF5yNUTqkiWYGuUycPLYVWndU", "19rvEojniQQYqf4vGsvhPfiLMeYrag4gEe", "1AQWjmXThbMJAY6u8eHVi9PtbzShSM6D9s", "1C4H9GDALbjDVnbfTt4a9ML1XbwzLS1rUC", "1C6qgZZAGvGEQZH7q7mfrygacZgHYZ85as", "1EgSodV9wYDGHodsFw15f3Utt3BETYuE2G", "1Mz87nVoDWNoCREDweJTRDsRSRuymrbiW7", "1r1qo6u35gz2ofKwDXcGqhEnUHbgjsdRh", "1Nd3S45HuuafMQKuLKiuru5CP1xYcSsdR4", "17Xen6h4PKpFAgN2zW4eoEFRaQqV9VEAVq", "1GevuuEiKRgaS6kGewtXoKA1Bo2o9oihGU", "1VCK2mNc6XYqHWsRMPMb6oZkPfcB9pidV", "1B7tMCKZBTi2T9eX31YhFR3WSFBuMzAvpt", "1KAeCaRS993tVrbtwMP2WDh8RurT4RoRWA", "18gcTKayStEnWJMqXe5ZSC6RRQndjKLLYR", "13HW1Ss8gti8zkG1Pbw93h12w6QKV7mjCm", "1aHbtBsoxNefwnTW3k8T5qv4rrunJ78uD", "19J1p7nNqq1fj1LXwods9EEkUEt2An7SpD", "1AiQr5iMZoRWYvHK7fW6Ft4MrxAev1Q6G5", "14aq9iCRihJTszieqtsxgX7efSwc8tNVCn", "1DVTJWQtVgnzfJ3vfCpqui7eifjgRy8t3t", "16ik9rE9n5gDmc4dmWo9VTJarDrkKCvcbA", "18EzYJrA6nzWoQMovV9zE5PTdmyvkmdJqs", "1HYfDxu7uUzL5UxXB255aiTXHDqAUoBUjW", "19jQizi7PrWq5xxtZtSxfdCd655s5jBaYZ", "18wYFsJcrQ9u62CSQmd8C7L2JFCQ9LBK4q", "14XR3yrE4t6WvrvuduRtjs2pzSF4CxpNtL", "1AfdbCzDrRrMEqAXkF8kxVRCkPzB8HxoHD", "1FdPpELnjHfwSM4Nvi7LdYS4S4GVGsLUQY", "1Fm9aggpB4y5pHdpxius3FsuFVT9zSERCw", "1PdXnaqoC949QVwL5TXmAF95kcEFej3krw", "18WoEtwobjcqPqSe3iBhEiYhAtTimpfUM1", "1N91CwufUvg2V7PUA4Vpk8gK1C9wxw2QWx", "1Ek9Jj3Z3Bnipe3DnMq2otXG5iNjze66VR", "1CPYU1wzjYHs29yp3YaPYBcPQBru7UoZg8", "1Eai42zodUqWvLFpBkrCknM4x7oT2rY1Ce", "1CaVNwjNmQeaQhfDVmo6oPRWPh7KhAuwz6", "1ctwnbd2GpxzNFZWyipXhPMWHM5pUB4Er", "1JAdMgQN7XM2VTTb9SuG9u9Twbm2VW9H5J", "15A5T7j76RpA7NuPE3HpyxjjNqoPxeZ4jx", "11GygpcMNPvm7UPWuyHx32F6C6b33DrWk", "18VEwaBajD38in7jmbAQ8vuLfuUzrSx4jQ", "1CEU9QFsRPRStQKjLw1wvcDCYhUu8SYHuj", "1BJuw3ABSdWtYvLokLvy2d6en3nK17Cocg", "1Jktx7yoW4XgFX6AjKK3243eWiBNDrWQGU", "12FNkbLHjnC8tafw2Lwdgr89Dc6qgrxBX6", "14q8ymUmPsdYi6Sc9nhw3WGwCRbQkJnbXB", "14NTz2SKv6yoYBf8UD9JxxxwsHxto2zrtf", "1Go1p98x7EpKmEFiYnr4qjX6PJyxdfweJV", "1FAWkvMfzesniM85LpDD1vQrgBV3AYVsHx", "1NCyst6YqFShtEfL6vPxXsLzboj6BrKF2g", "1CLZ7ZWWVUkTPZ97XZF8v1TTNG8Ev6Rp1Z", "1KpYD2ddqhjMRUGKwEmDjyUTJDFta61phk", "141WmQWABUN3ySVEk2qcFRi3Yg9DwBj1wy", "1DXWjkUnkVZMzDjs5eqJ8mUXxsrutcMB67", "13FKHnREotr4jrjiSJwPUpecogVT7Rj7bu", "1Jc61Fnb3JEijt1HSwRBfzjpERpLSgwnwn", "16fXsmPag3JTLspk8dxrAVPkp2YFWU8Ziy", "1JcwczS5pTdLCBuoJfYBYfvgME8mQGhTSb", "1KRbo2btWmKfFMCnB2MoL4qwFaMbFXoCWq", "1Lpd6yPNtNG285emei9HUqgzAAb2kxZWAL", "15e8jdh1wKf3toj7yQWwuGNdMYyb6DTWE9", "1LHrFZwqXbcWUdGfktzVREoAXURUbWHUDx", "1DyCkbrMCdoAEprFRQg8bUn1WVJffuBNMD", "12QVzkjbzSSFZ6R1gB6xPCUEcLvxhGFjoN", "1LsWofSmyEY3cVUmncmzqqMG8hkCyb1X1G", "1DWPSszUthQ2WmjdLKj9bMth9rZTDsZx4Q", "18zq4gUMPnrnxxA1Kbg1YGvgDanny6FHB5", "1GPLmjwWJtgqFNj2XFepSbWUBd6YyHaYJT", "1N1962KmiVsroEN7DDqEuiSeMrUWg7shXy", "1BHyyXPQBwkMN9D85xSa8RMstZnu8Mkc28", "1CeQmA4LNg2CMqE9tF5cEJLSuxKwfwCt4v", "1AdLmsm1gK9ZsYtV3fRbKHct2aDqvHtW1c", "1JqpDynFd4ERkpqvkeT2FQNt7b9w6bAukz", "1DymCECfYvXmPGDbeinzz9ZoAYPaPpZ5tK", "1CLxmHRhoi9VpSj5QihqPEdbhLL8E1oeUZ", "1MzBMwVrLNNmv2cinXai6HUukESpaKHYMF", "16mAFzUMerFJVCKeSukKxWN7BFXRXXwLoc", "1GPGFdtVY52PsX78hjJ4K2ZLeUjsZphrgq", "1BVMFfPXJy2TY1x6wm8gow3N5Amw4Etm5h", "124C8QnBtKW8fuJ42pxZPTjx5NtW11XDdB", "1NkG3VkApAkroyFC4v6uLxZB7qZGxNL22p", "16PyEtSpnyXXL1xtoj2ZKsXKsH9s5LXjss", "1NqkMgBxhcn6JZt9o7MXy9rM21dmRvhTv6", "1NsofQvSKhAJzsTGF9mpw2HMWnPVEbZNAP", "1PY6yqdjKxUGwrqvm4MXvsrmNivQD7ZwM8", "19UosGaxMtSSkTdNYtHSMbLA8VKTtbrJHV", "1G89Dp5LCj3JmtEW8Pyd7uE7kWZbqVdayA", "1HDNfSr5ExyGfe77GX681PPZtN2deoewfd", "1N4c8rFC5okV9GVG7by9AgXwyiHBMcfbGS", "16mDbuRSHFh6JFJuRv2KcUAYwwQehG6Gv", "19ii6vPbuPAAdzaqix5r7k1f4JsXf6Psm8", "131gwtXBVpKEQpWnuZc7n3XLyvThi5eSLx", "1FgRYfedbfPrc65HSgb14zz91u33FsJALE", "1DrHBUXn3Lfr97tnhqSFRqvSZQXUyAatbz", "18CVUBYSTPrYtvTyZuwAqaryRG3Nz3gRaX", "1JcMSepnH75SDxgezoUGAKrJDNjobPnAii", "1G84gSL2EeviirzZ29TEeBiq1TxSJU1n8", "1oPZ4fXWgksMNpYLfPQ6S4uWK5U9jyVdh", "15c5kSpwdnSU6K5fWbSMiir3iFQk8fuUzD", "1PxEJSiBzpce9gsc8XVgJHxrBdtNsn9ot", "124YoiaSaUssbBeP5RukbSN9Evc3UJfwPj", "1HBncRMTiufNhq7rdS6UjpFgWPg7GtCkyg", "18Ytu4aqn7UDNuKCpPHqhevsDcHDgy3gJ2", "1DkZyz8YT1MVuQ5P41vHTuAdojZJBrxtmn", "16p1KndF1qSyrphayQP87PssusNHVqXEps", "1LsUinmhxtu8KTXmb6Jpmc4bQ9zEMmFCZJ", "1ZLZpTKkduz9z54tgbanPQVf9HZdaUavc", "113324vM6NBar2q72w6iDCdQvPnPQw8Tvw", "1MVqu8e2SxcvH6h6SnfUkKDDQcEseJVSmt", "1FTW1WRKKgcqNcDuCWSgQmrBAnGcNnvBYH", "17YK6f6JP4PiML9UixpZE9DAVwuBVgrxqB", "1Kdf2p7tmaD2UQgx1t7cCyv8EbM5a9Hab6", "1PdXTPB3jkE4DXck92kDMMiFkuD44EdhGN", "1JNamaC2PE4woAk1vaoW46e5pxgdQkaKnc", "1KkdNDgt6qNJ87EZJb29iJS9UnbawqkPeH", "151jxWKXdbmS3a6DECXcopbJpZvHBxES2P", "154GpBFUQc6wHTLZS88Pk7QhuLjeR5b3vS", "113fiz1m5ofgDnPueDXRXqyDMa8J3EirWZ", "1GvWYCdY2CGKLYZ7min25oRjFHyk3ThTUG", "1MEDic7fSdzz23KHEfzBRyq1PgNfanHqtE", "15Xm8aaMs4wSJoQJ1qhYJSKvGS6376pw5s", "1JpEkpHnGZLGVkkzLPySPXZcWv6k8Yn8P7", "13wgKi3eVLCqbjzMX18MjVRnkUxvN7n3gt", "143Ff7ppfKgQrZY5V22f6Ec6A3b8EW7n5C", "1EnZ72PjTycaF2kGw9LXoUBGh6vwBtvR9t", "17fiWmQ4T8reySf2J45W2khigsJRzdSY5P", "1PwtoHyWXaA7UMgdTnna1uEQDsT8dpXeed", "1PMNJzQgiS4cgUmU3Kqg3BvdiXouFE6HkX", "1AW49r9Cna7mQ7VCwgGyqG3prR4LhjwLbH", "16SrWRg2czJ3ZjJfXmZ8YBNpbLdPpWYvNZ", "15Qw7BRSGQLQUiNj5Sr8sgj9LnXGZh1TYZ", "1NkoxQ8u4unBVaapXHBaRcFqjcQdYWEkeF", "1AwinijuZAZ4tsQPgdyAsV6hd3xdS6Ltiy", "1JKkR1fSQKY6qUGHdNrD9wzTavButq7AWp", "17mXe5TaoRkZLru6KN6e676qcCc6pFwe93", "1khexYoq6fvMdKAww7dpdZb4WBPKBq2hb", "16SLJL6RCqHjySsKEdaEnNRWTrMhv6S8Z5", "1KWv5XrQwavYTFqYzXzJYiduBQvpXMyfEb", "1PLGPtmiZYs6f2MuNdpF58Qe4hQuuMfJpB", "1PmPEwH3y72FCTd4gMTZNrKUSHqRCmQ7bj", "17wyPeKfRdpeH158Zyg3KAnQs4fhPKiDPE", "1J4VtGU6VHZomRMXERgknhA2KXhrQFn7zv", "1aptqZMx4LGUVb4UJtDVkdm29392skmKK", "1CerJvnYqzC52raiH5nbF2ymoJVMFzQHr5", "1LHdXqmPmawsC58Ro9ofuqnGTYa4LadbPv", "1H97zp7HpEoUwcZfKT47WwxJZSzXQdhbUA", "1ARpnrM7e3zmmYgTCe7REZRhSP21c3yLWH", "1MK4keEtc9gvFCu6LDLzTNB44cS4qdK6du", "1MEyZstu1v3QyqaTPsVL6AGJNUUHnznSMu", "17G9eMAoKzY2dbPC7GQE1mnbYKiKoK1izm", "174NVbudzKV1jZnZvRzKvauZxnq25NfG4v", "1M2W8JuxHPfyukzXdxxRLAfNFRTD3yS9eS", "13oRbW4P5kYaSX4UXAyd5VsSYr8x5hX2Pv", "16Jba6wTF6bCWLQc8NGwLwHghwLev2KP3q", "1JfiGUBvG1MXNmebqFHpzBSmScBonesMA1", "15tHjY8oG5av63bFrmHmXLsX8pg2e8mkd5", "1GpeHdKx9PsLjcEmBfVMPfD3dNfaaJFXeA", "1FssgxA88T7HxXAEJWbq5V4RjUofnhvtZ3", "1Fc7SvjUHj8eYwm4fJ4tryUdUNhMHSEren", "1F9GWJkfuZauJbyJM7hGPgGMbwGrZaD8kF", "1D4gE89hERz8xeKU4psWdKwH8GNTAfvdoG", "17m1uFD9JESNFF5nUR5FXJk4xVaxGQPPrg", "1MBurq6FDyTgu86Y24b4GY35LjkY9SVjqp", "19rVv4RyewUNFwSa1WUGeNjqKmZScGaA1x", "1DUmgMrVBw5z7sTtXz66yY3gHmgoGab3r5", "1A8VWUj6hY8zUmLzxQCcdSFnMX35XPpXjJ", "1AyD5146bbSPjRExm1md9TzqRstwq9nxDj", "1Fkhvum7YANk14mQ4cRQFPXph7cHWLedXv", "1HGokruZvJDXpSQCd8S6MMWUsXEgVrS71E", "1NNVzFZopLmDKbzSKSiD4PdJEm5eRRTPGi", "1Kx7tmuF75Yi3mToDvzrftxEYWpVyBVPe9", "1Ahz2xWWLh4mWMeHLuJ4TdkvZA1bJhHsjs", "14mYYUZJPUMgofvURnFY65YRSj1uqDzXBj", "18Zk2FMVRHmLCebc2fUs97vLAdYo71HCnX", "15KMBCdUHE1hypdCCYirfMbv762tnHzqWZ", "1CBCpi1NgBR321C4ftDk5u76FXJRLyngF6", "1E6bsB6Npmh4d2NS3sjCLDqRFNKZhCpgNC", "13v2TgyC3tuKzXNm9scYypi4EypaNbwVj2", "182xgT2oweUV7TuFjhKN4wt3YsMiM4Vshm", "12Tt2hCjDbSPM1ZkQo3FGNiKQc2wsLzXzC", "1dKH6mAkraFTHMBm8vQg8aWyGdgwk6rTK", "12TWuB8cpyY6Wvyzne9UgoAtsQ1p5dhfsL", "19837nQWdWfuZLN72tzq1V3i2viU3MAjzy", "13ex2SsUiJ6cbxMGJyZRNCQsDhxRCSLpwb", "16R1fmPeWE46Nou9ok9HBvq9YHJF5YshVU", "1L7p6TBo1B2bz2gL4QPY9bYtn97VjFnYNg", "1CFEzQEsKJyTHkpUKUAyfQeFeJQCurjpBq", "1CCPgumgAkf6ARxzuGxhiEDqeqAGMjBQLb", "1HL6kUEN6qPdTEJ4T82PwnRSEPfqQQE1Yo", "13PEAPw9s3E72UDGvsJ54qBEMMknCdCDeG", "13h4WkkyzttKDzvVURhAdkfXSNEKLDRbnA", "1BsytxKKQQfSY1sVEhameomBFdDhJmTx8n", "1LF8JgrrHhGC1Vs8mDBHkohX1pKm5qe2mC", "14uByGebfPR3EDhA9sVvg4wXdBNbJYW753", "1k4tYEa19aCaKPc85dqGuRjYVjZwEQVbH", "1D6iTqvbgcqenbkKNsFsi9zN21KH4KPPEa", "1PDLMb5F2fzsh2Rpro5Qm8LzLs19ou1Ne6", "1GHy98nZJNAaP7zhG8godi2XisGoM6DHg6", "16SVB19461nWS5GTD3nwjNPnAP6pC7hyMZ", "1AV4KGCsvtPZ9tG7hvwgb85wJyFd9xdpFv", "1Jt8iZRvSkPAcw4M1g7aDxLYRwEk3xvNym", "1Gvf4yghx5xUWnECX8wQuAsuBZE5XfUbuS", "1Ew3o6YpXEisdHRkpMGyPZK9rNuGFm2JvB", "1Ka3P89X8TZwxH5nsb7UjhW3sLGDPpcyEb", "14Dhpfs8BWvsnxh4TW8D6B7hSsvFJUNqeM", "18yRy7ncNafQquNZWkkNuXmVudqXYr2MTX", "1CY9hy2fE9XVmXWAki87KX2bbQ5K8QPdxW", "1NWH3BV8PVXQNo7Qzv8DwDwd3vxKZUPr1H", "1FT8xgLE1qzsXAm61Dyw5gjGZDRukscvCg", "1DfMsvAPpmCwTf4G65ozwUYJbqsBDGHS7x", "18pEkr5Jhrmr27uQmDWW9nvptsLMVmJTGn", "1PwHqTZnyqqZxML7Qmq1ytA98jx7pHCvPs", "1CWZnipSjFPmG3hz4QSc8BtVpWECDd3MGf", "1GeNT86LLNjp3TBhuzs4rVmLQxMtPhCJz9", "1JDiMZ7VTM7Pjir5UxcxZhCCWu5KtJu8qB", "1DmXZ4UWKQ2AjwLAvEK8R6vmZe5jYoFUE6", "1Q7GrM65Zpms8FG5oaDqmnV5kwyL2NgzbK", "1MPuqX7a2LUGfoaJcDrm29o353KW2fVC7b", "1BHkDB7vmwSHb2pHBki3ZukdGePYUdBXyB", "1G1GssRef74sJsD3UyB6QjwM8xn4qi3SLY", "145fpEV9Yc8zeCmJjtgxxj2ycS5JU6BzZp", "1NScGjCDbwKKQhrUgQVhvkiWTiqDR2GaLY", "1FQiubvGdatk2Ytr7jsaJX4zTcGTSoVdPT", "19eVvwn8nQmbfNenTw1adtadL7Cj68h1ho", "1PNKAhWtBsiXnFa2WoqLnPXmDWvBozU1Dh", "139Gqqx4TESNaX1DAg5jRJCd3P22GGS1E1", "1LUh2N921YC17LppHYVrB2jc57zDkpfX9V", "1JqdadgxgxrnbEnfvohxtaSNbHt52kVLtC", "1FWbb9smhFt6mBGkqowV4fpcebefdXbcTH", "1PYzyxZZeK8k11FaG8rgQ2VKCvBBJYrxKx", "1GQEwskJk9bAHb1fxuEFx7ZNyTdw7x77ix", "15ZwhdiBYcrr3GtSbUtnYnR8Y7NydNYt6F", "1GJe8BofbBbeXrt7V5CzaSg1MWsh2yUu7i", "18o6yrmP8Mufgtb8Db6GbASWabqv6G6mJn", "1FtKeccz6QP7V9M4YWnftcfVFMauuUbmQs", "1K4VSNMNqnmngpTXdny8a6xj9cfvyTtFfV", "127ibjmi2Lms7i3NbEKo5U7KBidLnAki8v", "16o1PZMwgpAofvjs1kJmvxQX4JnvbAeTDW", "19q9jrfhCfSVnEpwTc7L5xMdR1nBnJxs4f", "17R3rr6vvW4SpboBBJd1UTMkN6VZoa5TCS", "17ERmULKtp5jLEdmQjwK9EX1qUvyEqPHiA", "17ocMAQ4KTGYhCNntqy8oFbHEqm5uhKUyc", "14ResTzJYh5t9xDqtEsgCfXNjaWNSuA5uQ", "1CDipHx7ubGEV7YfcYpD8SRzrSAz4dPTcK", "16QdwpazhZ2FnqiB5UauW7vRFqQjNBH7u3", "1A74et7eX8XR6v2aUUGUzFD9UjA2W3a4E2", "1MurhJdhXb8YS7shYWJ58Wq2unzp6ctLdr", "1Pbvtws5RbETjMcwzasmB9Raq1fmcDkAJe", "1Duf2ChxY9X1g2j49SUVhFpUieSJ1jccti", "1KyNDphBtrf96wKANiaDeCPY5XdPXT4LTS", "1DALBw4Pey2AZqtMcG6RryM1EBs32ckGgm", "1HBEkDx8bUdkTPT2rYhf8VtU5hwmgTd5M9", "17hNnhq61WtAhwuiUvY1X8KjQeHaWmAcNR", "1KnXi3N2AZZSPir42C5AqgNF96gPAX6WY2", "1C3ZmavuzBkx2mK5d9BLiGgv9QEoYT8S57", "1GkqY6YQB6WKC9Hjh8oP8yojDufDYRCXkq", "194RLDTv6rjkDu9kX99mTBuK6KunAWRRkk", "16zk4LRf2Kesi4NtXscpGrDBHKQrr7N87F", "1M1RdciqSA93SAtPHbXXoLU7FfmiAKRrRZ", "1BBhWxUFYb81ZE6ShgMeLvaC8ocw7eWp59", "18WvSxXP2i8cUycK4x4fcUdjnCwYAxHX1A", "1BgHppcDjzMYbfeJR23VHHbAFHUNunxAze", "1Kumsim1d9g96Rb8YvXPbjtrSn9kyBcQ5g", "1Dq9aaxg3DJ6rXfhKE5jKYQmcK3SBuYy74", "1E9oDSfoBBzLBbvp8GGMro7SseUdMEu529", "1KBy6MvcBb2qQRS5fQT92o2c5Dq2W6ygx4", "13kxWCuDWN1gGSe2vPmsSBVXyPfYLMh6M4", "1BUJ6GX9dnzEkVUgJdDoe7gsDXPdw4MsjQ", "1HFoeN7qiG2t5zww6RkCn4YG5R28sAjsnU", "1JfEirHyexnT2EPbb1qSqnZ52KL7AfJFxB", "1KBoZ44AUYS61JjFJXvdLM3N2Yrm6QL9jf", "1KTVkox4vBk2GACmxbpdsoY9iCWAP4qWhd", "1CVEroK6fu29wuiUSSFy2bnnzGSTwVKp5s", "14BFd5nytaWuSjHmHp1jbWMqsLJEsrJmwG", "15aKbxrQCJDEemv8LBeqE5mX6JikdporrZ", "1JmTAdXb5rS4mEkZ854xu6EwgmmTD44mj2", "14AHz7QvQ6ThNAFNTDePe8zUtFYNSQjJrf", "115J6wWnyqifo8EtSQPpDTrHHFBfndbDPA", "13auepxaF1EcLPg6ZmJNe9ijEoAAYZqaUT", "1FUGUiJFcsLktTAkexy2ghT3Kus7yyEuUJ", "152kzDqjAVuPBMmJqcWvFbB7qkvigFXSLh", "1GFKRaButQtCzB7WPUzAQV1taaP6YR7qdM", "1Nq9aR37aEKqF3HcxqtWhHPJ3TXLzoYJgP", "1AQDQYQqaVsYnYuKoVfjEDTb4xPB6e1uQ6", "1F6aQVRg1aWB5K63fNcaA79o9Xoik27GM", "18n3tShdc9KMutUyZETECXtVmJn43A5vg3", "1PxGwDjKYEaevBDpDSTg81Y8Qmh3WE2mph", "1Qwz6zBijBUkbsdYmk3zCEa5LrkDjWkxA", "15ZseoBG9iT5acQWVUG4zkntWFEzaokCL2"];
var RICH_PAGE_SIZE=100;
var richPage=0;
var richPageCache={};
var richPrice=null;

/* ---- Rich list Top 1000 paginated ---- */

async function fetchAddrBalance(addr){
  var r=await fetch(apiBase()+'/address/'+encodeURIComponent(addr)+'/balance');
  if(!r.ok) throw new Error('HTTP '+r.status);
  var j=await r.json();
  var sat=0;
  if(typeof j==='number') sat=j;
  else if(j.confirmed!=null && typeof j.confirmed!=='object') sat=j.confirmed;
  else if(j.balance!=null && typeof j.balance!=='object') sat=j.balance;
  return Number(sat)||0;
}
async function fetchBalancesBulk(addrs){
  // WoC bulk: max ~20 addresses per POST
  var out={};
  for(var i=0;i<addrs.length;i+=20){
    var chunk=addrs.slice(i,i+20);
    /* mainnet: Kallubi node bulk route first (max 20 addresses); the previous source stays only as a silent fallback */
    if(network==='main'){
      try{
        var rn=await fetch('https://node.kallubi-bsv-explorer.de/v1/bsv/main/addresses/balance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({addresses:chunk})});
        if(rn.ok){
          var an=await rn.json();
          if(Array.isArray(an)){an.forEach(function(it){if(it&&it.address)out[it.address]=(Number(it.confirmed)||0)+(Number(it.unconfirmed)||0)});
            if(chunk.every(function(x){return out[x]!=null})){ if(i+20<addrs.length) await new Promise(function(r){setTimeout(r,100);}); continue; }}
        }
      }catch(e){}
    }
    try{
      var r=await fetch(apiBase()+'/addresses/balance',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({addresses:chunk})
      });
      if(!r.ok) throw new Error('HTTP '+r.status);
      var arr=await r.json();
      (arr||[]).forEach(function(item){
        var sat=0;
        if(item.balance){
          if(typeof item.balance==='number') sat=item.balance;
          else sat=Number(item.balance.confirmed||0)+Number(item.balance.unconfirmed||0);
        }
        out[item.address]=sat;
      });
    }catch(e){
      // fallback sequential for this chunk
      for(var j=0;j<chunk.length;j++){
        try{ out[chunk[j]]=await fetchAddrBalance(chunk[j]); }
        catch(err){ out[chunk[j]]=-1; }
      }
    }
    if(i+20<addrs.length) await new Promise(function(r){setTimeout(r,200);});
  }
  return out;
}
function richTotalPages(){ return Math.max(1, Math.ceil(RICH_SEED.length / RICH_PAGE_SIZE)); }
function renderRichPager(){
  var total=richTotalPages();
  var html='<div class="rich-pager">';
  html+='<button type="button" class="btn btn-ghost btn-sm" id="richPrev"'+(richPage<=0?' disabled':'')+'>‹</button>';
  html+='<span class="pg-info">'+(richPage+1)+' / '+total+' · '+RICH_SEED.length+' addr</span>';
  html+='<button type="button" class="btn btn-ghost btn-sm" id="richNext"'+(richPage>=total-1?' disabled':'')+'>›</button>';
  html+='<span class="pg-info">|</span>';
  var start=Math.max(0, richPage-3), end=Math.min(total, start+8);
  for(var i=start;i<end;i++){
    html+='<button type="button" class="btn btn-sm '+(i===richPage?'btn-primary':'btn-ghost')+' rich-pg" data-p="'+i+'">'+(i+1)+'</button>';
  }
  html+='</div>';
  return html;
}
function paintRichTable(rows){
  var box=document.getElementById('richResult');
  if(!box) return;
  var html=renderRichPager();
  html+='<table class="rich-table"><thead><tr><th>'+escapeHtml(t('richRank'))+'</th><th>'+escapeHtml(t('richAddr'))+'</th><th>'+escapeHtml(t('richBal'))+'</th><th>'+escapeHtml(t('richUsd'))+'</th></tr></thead><tbody>';
  rows.forEach(function(row){
    var short=row.addr.length>16? (row.addr.slice(0,8)+'…'+row.addr.slice(-6)) : row.addr;
    var balCell='…', usdCell='…';
    if(row.sat===-2){ balCell='…'; usdCell='…'; }
    else if(row.sat<0){ balCell='–'; usdCell='–'; }
    else {
      var bsv=row.sat/1e8;
      balCell=bsv.toLocaleString(undefined,{maximumFractionDigits:2});
      if(richPrice) usdCell=(bsv*richPrice).toLocaleString(undefined,{style:'currency',currency:'USD',maximumFractionDigits:0});
      else usdCell='–';
    }
    html+='<tr><td class="rich-rank">'+row.rank+'</td>';
    html+='<td><button type="button" class="linkish rich-open" data-a="'+escapeHtml(row.addr)+'">'+escapeHtml(short)+'</button> ';
    html+='<button type="button" class="btn btn-ghost btn-sm rich-copy" data-a="'+escapeHtml(row.addr)+'">Copy</button> '+walletTagHtml(row.addr)+'</td>';
    html+='<td class="rich-bal">'+balCell+'</td><td class="rich-usd">'+usdCell+'</td></tr>';
  });
  html+='</tbody></table>';
  box.innerHTML=html;
  bindRichPager();
  box.querySelectorAll('.rich-open').forEach(function(btn){
    btn.onclick=function(){ var a=btn.getAttribute('data-a'); q.value=a; setPanel('scan'); lookupAddr(a).catch(handleErr); };
  });
  box.querySelectorAll('.rich-copy').forEach(function(btn){
    btn.onclick=function(){copyText(btn.getAttribute('data-a'),btn)};
  });
}
var richFails=0,richRetryT=null;
async function loadRichlistPage(page, force){
  var box=document.getElementById('richResult');
  if(!box) return;
  richPage=Math.max(0, Math.min(page, richTotalPages()-1));
  var start=richPage*RICH_PAGE_SIZE;
  var slice=RICH_SEED.slice(start, start+RICH_PAGE_SIZE);
  // 1) Instant: show ranks + addresses (placeholders for balance)
  var rows=slice.map(function(a,i){ return {addr:a, sat:(!force && richPageCache[richPage] && richPageCache[richPage][i])? richPageCache[richPage][i].sat : -2, rank:start+i+1}; });
  if(!force && richPageCache[richPage]){
    paintRichTable(richPageCache[richPage]);
    return;
  }
  paintRichTable(rows);
  /* Phase 1c2: USD column uses the shared CoinGecko price cache (same cache/fallback as the price card) */
  try{ await kxLoadPx(); }catch(e){}
  richPrice=kxRichUsd(); kxRenderRichSrc();
  // 2) Bulk fetch balances (~5 requests for 100 addrs)
  try{
    var map=await fetchBalancesBulk(slice);
    rows=slice.map(function(a,i){
      var sat=map[a];
      if(sat==null) sat=-1;
      return {addr:a, sat:sat, rank:start+i+1};
    });
    /* sort this page by live balance (high to low), drop zero-balance rows, number the rows in order; unknown balances (-1) stay at the end */
    rows=rows.filter(function(x){return x.sat!==0}).sort(function(a,b){return b.sat-a.sat});
    rows.forEach(function(x,i){x.rank=start+i+1});
    richPageCache[richPage]=rows;richFails=0;clearTimeout(richRetryT);
    paintRichTable(rows);
  }catch(e){
    /* c17 Korrektur: clean retry state with backoff instead of a raw browser error message */
    richFails++;var wait=kxBackoff(richFails,15000,300000),pg=richPage;
    var box=document.getElementById('richResult');
    if(box) box.innerHTML=renderRichPager()+'<div class="k-live-state warn" role="status" aria-live="polite"><span class="k-live-dot" aria-hidden="true"></span><b>'+escapeHtml(t('lsRetry'))+'</b><small>'+escapeHtml(tFill('lsRetrySub',{s:Math.ceil(wait/1000)}))+'</small><button type="button" class="btn btn-ghost btn-sm" id="richRetryNow">'+escapeHtml(t('lsRetryNow'))+'</button></div>';
    bindRichPager();var rb=document.getElementById('richRetryNow');if(rb)rb.onclick=function(){clearTimeout(richRetryT);loadRichlistPage(pg,true)};
    clearTimeout(richRetryT);richRetryT=setTimeout(function(){var pn=document.getElementById('panel-rich');if(pn&&!pn.classList.contains('hidden')&&!document.hidden&&richPage===pg)loadRichlistPage(pg,true)},wait);
  }
}
function bindRichPager(){
  var prev=document.getElementById('richPrev');
  var next=document.getElementById('richNext');
  if(prev) prev.onclick=function(){ loadRichlistPage(richPage-1,false); };
  if(next) next.onclick=function(){ loadRichlistPage(richPage+1,false); };
  document.querySelectorAll('.rich-pg').forEach(function(b){
    b.onclick=function(){ loadRichlistPage(parseInt(b.getAttribute('data-p'),10),false); };
  });
}
function loadRichlist(){ loadRichlistPage(richPage||0, true); }
var richRunBtn=document.getElementById('richRun');
if(richRunBtn) richRunBtn.onclick=function(){ loadRichlistPage(richPage, true); };
/* ===== Kallubi Phase 1 · additional strings (EN default, DE complete) ===== */
Object.assign(I18N.en,{
  placeholder:'Block, tx or address',scan:'Search',
  heroTitle:'Kallubi Explorer',heroSub:'Auto-detects: block height · block hash · TXID · address',
  price:'USD',priceEur:'EUR',change:'24h',rate:'24h change',
  height:'Block height',blocks:'Blocks',diff:'Difficulty',diffSub:'Network',tx12:'Tx per block',sum:'avg. last 12 blocks',
  chartTitle:'Last 12 blocks',older:'older',newer:'newer',blocksTitle:'Latest blocks',
  brandSub:'Bitcoin SV explorer · building in public',
  tabWatch:'Watchlist',tools:'Tools',more:'More',tabNet:'Network',netPanelTitle:'Network',netPanelNote:'Network data, Kallubi BSV Node status, charts and mempool. Mempool data is only loaded while this tab is open.',
  dHeight:'Block height',dHash:'Block hash / TXID',dTx:'TXID',dBlock:'Block hash',dAddr:'Address',
  tHeightSub:'last block {t}',tBph:'Blocks / hour',tBphSub:'avg. last 12 blocks',tTps:'TPS',tTpsSub:'transactions / sec · last 12 blocks',
  pxTitle:'BSV price · 24h',pxSrcCg:'Price data: CoinGecko',pxSrcPap:'Price data: CoinPaprika (fallback, no 24h curve)',pxSrcPapShort:'Price data: CoinPaprika (fallback)',
  pxHL:'24h high {h} · low {l}',pxAsOf:'as of {t} (CoinGecko currently unreachable)',pxNoData:'Price data currently unavailable',
  netTitle:'Network · BSV {net}',netHeight:'Network height',netMempool:'Mempool',netHash:'Hashrate (est.)',netHashTip:'Estimated from difficulty × 2³² / 600 s',
  netLast:'Last block',netAvg:'Avg. block time',
  nodeTitleSync:'Kallubi BSV Node · initial sync',nodeTitleOk:'Kallubi BSV Node · synced',nodeTitleOff:'Kallubi BSV Node · offline',
  nodeOf:'/ {n} blocks',nodeRest:'{n} blocks to go',nodeDone:'fully synced',
  nodePctBlocks:'Blocks',nodePctVerified:'Verified',
  nodePctHint:'Blocks = share of blocks downloaded and checked. Verified = the node\'s own progress, weighted by transactions; recent blocks are much fuller, so it runs ahead.',
  nodePeersOn:'● {n} peers · online',nodeOffline:'● offline',nodeSrcNh:'Source: node-health',nodeSrcSt:'Source: node-status fallback',
  nodeDash:'Status page →',nodeUpdated:'Updated {t}',nodeHint:'Transactions, blocks and addresses come from this node. If the node does not answer, a fallback source steps in automatically.',
  nodeOffHint:'Node status currently unreachable. Explorer lookups use a public backup source meanwhile.',
  pillSync:'Syncing {p} blocks',pillOk:'Node synced',pillOff:'Node offline',pillOffApi:'Own node offline – data via public APIs',pillOffApiShort:'API',pillLoad:'Node …',
  pillOffShort:'off',hdrNodeStatus:'open node status',hdrSettings:'Language, network and theme',hdrLang:'Switch language to German',hdrNet:'Network: {cur} (switch to {next})',hdrThemeLight:'Switch to light theme',hdrThemeDark:'Switch to dark theme',
  peersTitle:'Peers',peersSub:'{o} outbound · {i} inbound · median ping {p}',peersOnly:'connected peers',
  uptimeTitle:'Uptime',uptimeSub:'since node start',tipsTitle:'Chain tips',tipsSub:'{n} known tips',
  peersVer:'Client versions (aggregate only, no IPs)',tipsHeight:'Height',tipsStatus:'Status',tipsBranch:'Branch length',
  chTx:'Tx per block',chSize:'Block size',chDiff:'Difficulty',
  chSync:'Kallubi BSV Node sync history',chSyncNote:'Built from your own visits to this page, stored only in your browser (max. one point per 10 min).',
  chSyncEmpty:'Not enough data points yet. Each visit adds one (at most every 10 minutes).',chSyncClear:'Clear history',
  thHeight:'Height',thHash:'Hash',thTime:'Time',thTx:'Transactions',thSize:'Size',thMiner:'Miner',
  mpTitle:'Mempool',mpTx:'Transactions',mpBytes:'Size',mpUsage:'Memory usage',mpMinFee:'Min. fee',mpMax:'Max. mempool',
  verified:'✓ Verified by Kallubi BSV Node',notVerified:'Not yet verified (node syncing, at height {h})',verifyMismatch:'⚠ Hash differs from the Kallubi BSV Node',
  watchTitle:'Watchlist',watchNote:'Everything is stored only in your browser (localStorage). No account, no server. Checks run only while this tab is open (every 60 s).',
  watchType:'Type',watchAddr:'Address (balance change)',watchTx:'TXID (confirmations)',watchHeight:'Target block height',watchNode:'Kallubi BSV Node status',
  watchValue:'Address, TXID or height',watchConf:'Target confirmations',watchAdd:'Add',
  watchNotif:'Enable browser notifications',watchNotifOn:'Browser notifications enabled',watchNotifDenied:'Notifications blocked in browser settings',watchNotifNA:'Notifications not supported',
  watchDelAll:'Delete all local data',watchConfirmDel:'Delete watchlist, saved favourites, search history and sync history from this browser?',
  watchEmpty:'Nothing watched yet. Add an address, TXID, block height or the node status.',watchCheck:'Check now',watchLast:'last check {t}',watchRemove:'Remove',
  favTitle:'Favourites',favEmpty:'No favourites yet – use the star on TX/address.',addFav:'Save',remFav:'Unsave',
  watchBtn:'🔔 Watch',watchAdded:'Added to watchlist',watchFull:'Watchlist is full (max. 25)',watchInvalid:'Invalid input for this type',watchLog:'Events',
  wsWaiting:'waiting',wsDone:'done',wsBal:'balance {b}',wsConf:'{n} / {m} confirmations',wsHeight:'tip {h} / target {m}',wsNode:'node: {s}',
  evAddr:'Balance changed: {a} {f} → {t}',evTx:'Tx {id} reached {n} confirmations',evHeight:'Block height {h} reached',
  evSynced:'Kallubi BSV Node is fully synced',evOff:'Kallubi BSV Node unreachable',evOn:'Kallubi BSV Node reachable again',
  footerData:'Watchlists and history are stored only in your browser',txPartial:'This list shows the first {n} of {m} transactions in this block.',footerNode:'Node status',
  rmStatus:'Explorer live · Kallubi BSV Node fully synced · transactions, blocks, mempool and fees come from the own node · address lookups use the own address index first, with an automatic fallback · Kallubi Wallet 1.0.5 for desktop and Android, plus kallubi-sign, planned for launch.',
  rmMeta:'Status: 29 Nov 2026 · Building in public',
  rmPill:'Building in public',rmBadgeDone:'Done',rmBadgeNext:'Next',rmBadgeLater:'Later',
  rmNote:'Non-commercial. Store releases (Google Play Store, Apple App Store) follow later. No ship dates.',
  rkGrpProj:'Project',rkGrpExplorer:'Explorer',rkGrpWallet:'Desktop wallet',rkGrpNow:'In progress',rkGrpAfter:'Next steps',
  rkD1t:'Kallubi BSV Explorer',rkD1d:'Live at kallubi-bsv-explorer.de',
  rkD2t:'Kallubi BSV Wallet desktop – first releases',rkD2d:'Linux, Windows, macOS · non-custodial, keys stay on the device',
  rkD3t:'Own BSV full node',rkD3d:'Fully synced to the mainnet tip',
  rkD4t:'Public status page',rkD4d:'Public status page at kallubi-bsv-explorer.de/status',
  rkD7t:'EN/DE · theme · mobile navigation',rkD7d:'Local, responsive, accessible',
  rkN1t:'Address index on the own node',rkN1d:'Live · mainnet address lookups use the own address index first, with an automatic fallback',
  rkN2t:'Explorer redesign',rkN2d:'New design, watchlists, node card, charts',
  rkN3t:'Android wallet',rkN3d:'Coming soon · BIP44 default · seed compatible with desktop',
  rkA1t:'Explorer on own node data',rkA1d:'Transactions, blocks, mempool list, fee overview and "Verified by Kallubi BSV Node" · public API only as fallback',
  rkA3t:'Kallubi Wallet 1.0.5 (desktop & Android)',rkA3d:'Planned for launch, including kallubi-sign · new features powered by the Kallubi BSV Node',rkA4t:'SPV 2.0',rkA4d:'After launch',rkA5t:'Ordinals tab',rkA5d:'After launch',rkA6t:'Phone signer',rkA6d:'After launch',rkA2t:'Android & iOS store release',rkA2d:'Later, once available in the Google Play Store and Apple App Store',rkGrpAfterLaunch:'After launch',
  /* rkL1 (BSV phone / paid voice messages) removed from the roadmap on 07.11.2026 (N11, non-commercial) */
  rkL2t:'Rich list from own index',rkL2d:'Later, based on the own address index',
  rkL3t:'Kallubi Hardware Wallet (LoRa)',rkL3d:'Planned · own hardware design, firmware in development, offline transfers via radio',
  rkL4t:'Own Teranode',rkL4d:'Long-term goal · first tests on Teratestnet, then mainnet',
  rkN4t:'Kallubi Assistant',rkN4d:'Basic version live in the explorer · ask questions in plain language, transactions explained · free, 5 questions per day · no payment, non-commercial',rkL5t:'Kallubi Assistant (expanded)',rkL5d:'Expanded version, powered by the Kallubi BSV Node',
  privApis:'APIs'
});
Object.assign(I18N.de,{
  placeholder:'Block, TXID, Adresse',scan:'Suchen',
  heroTitle:'Kallubi Explorer',heroSub:'Erkennt automatisch: Blockhöhe · Block-Hash · TXID · Adresse',
  price:'USD',priceEur:'EUR',change:'24 h',rate:'24h-Änderung',
  height:'Blockhöhe',blocks:'Blöcke',diff:'Difficulty',diffSub:'Netzwerk',tx12:'Tx pro Block',sum:'Ø letzte 12 Blöcke',
  chartTitle:'Letzte 12 Blöcke',older:'älter',newer:'neuer',blocksTitle:'Letzte Blöcke',
  brandSub:'Bitcoin SV Explorer · building in public',
  tabWatch:'Watchlist',tools:'Tools',more:'Mehr',tabNet:'Netzwerk',netPanelTitle:'Netzwerk',netPanelNote:'Netzwerkdaten, Status des Kallubi BSV Node, Charts und Mempool. Mempool-Daten werden nur geladen, solange dieser Tab offen ist.',
  dHeight:'Blockhöhe',dHash:'Block-Hash / TXID',dTx:'TXID',dBlock:'Block-Hash',dAddr:'Adresse',
  tHeightSub:'letzter Block {t}',tBph:'Blöcke / Stunde',tBphSub:'Ø letzte 12 Blöcke',tTps:'TPS',tTpsSub:'Transaktionen / Sek. · letzte 12 Blöcke',
  pxTitle:'BSV-Kurs · 24 h',pxSrcCg:'Preisdaten: CoinGecko',pxSrcPap:'Preisdaten: CoinPaprika (Fallback, ohne 24h-Kurve)',pxSrcPapShort:'Preisdaten: CoinPaprika (Fallback)',
  pxHL:'24h-Hoch {h} · Tief {l}',pxAsOf:'Stand {t} (CoinGecko gerade nicht erreichbar)',pxNoData:'Kursdaten gerade nicht verfügbar',
  netTitle:'Netzwerk · BSV {net}',netHeight:'Netzwerk-Höhe',netMempool:'Mempool',netHash:'Hashrate (geschätzt)',netHashTip:'Geschätzt aus Difficulty × 2³² / 600 s',
  netLast:'Letzter Block',netAvg:'Ø Blockzeit',
  nodeTitleSync:'Kallubi BSV Node · Initial Sync',nodeTitleOk:'Kallubi BSV Node · synchron',nodeTitleOff:'Kallubi BSV Node · offline',
  nodeOf:'/ {n} Blöcke',nodeRest:'{n} Blöcke ausstehend',nodeDone:'vollständig synchron',
  nodePctBlocks:'Blöcke',nodePctVerified:'Verifiziert',
  nodePctHint:'Blöcke = Anteil der heruntergeladenen und geprüften Blöcke. Verifiziert = der eigene Fortschritt der Node, nach Transaktionen gewichtet; neuere Blöcke sind viel voller, deshalb liegt dieser Wert voraus.',
  nodePeersOn:'● {n} Peers · online',nodeOffline:'● offline',nodeSrcNh:'Quelle: node-health',nodeSrcSt:'Quelle: Node-Status-Fallback',
  nodeDash:'Status-Seite →',nodeUpdated:'Aktualisiert {t}',nodeHint:'Transaktionen, Blöcke und Adressen kommen von diesem Node. Wenn der Node nicht antwortet, springt automatisch eine Ausweichquelle ein.',
  nodeOffHint:'Node-Status gerade nicht erreichbar. Explorer-Abfragen laufen so lange über eine öffentliche Ausweichquelle.',
  pillSync:'Sync läuft · {p} Blöcke',pillOk:'Node synchron',pillOff:'Node offline',pillOffApi:'Eigene Node offline – Daten über öffentliche APIs',pillOffApiShort:'API',pillLoad:'Node …',
  pillOffShort:'aus',hdrNodeStatus:'Node-Status öffnen',hdrSettings:'Sprache, Netzwerk und Design',hdrLang:'Sprache auf Englisch umstellen',hdrNet:'Netzwerk: {cur} (zu {next} wechseln)',hdrThemeLight:'Zum hellen Design wechseln',hdrThemeDark:'Zum dunklen Design wechseln',
  peersTitle:'Peers',peersSub:'{o} ausgehend · {i} eingehend · Median-Ping {p}',peersOnly:'verbundene Peers',
  uptimeTitle:'Uptime',uptimeSub:'seit Node-Start',tipsTitle:'Chain-Tips',tipsSub:'{n} bekannte Tips',
  peersVer:'Client-Versionen (nur Summen, keine IPs)',tipsHeight:'Höhe',tipsStatus:'Status',tipsBranch:'Zweiglänge',
  chTx:'Tx pro Block',chSize:'Blockgröße',chDiff:'Difficulty',
  chSync:'Sync-Verlauf des Kallubi BSV Node',chSyncNote:'Aus deinen eigenen Besuchen dieser Seite, nur in deinem Browser gespeichert (max. ein Punkt pro 10 Min.).',
  chSyncEmpty:'Noch zu wenige Messpunkte. Jeder Besuch fügt einen hinzu (höchstens alle 10 Minuten).',chSyncClear:'Verlauf löschen',
  thHeight:'Höhe',thHash:'Hash',thTime:'Zeit',thTx:'Transaktionen',thSize:'Größe',thMiner:'Miner',
  mpTitle:'Mempool',mpTx:'Transaktionen',mpBytes:'Größe',mpUsage:'Speicher',mpMinFee:'Mindestgebühr',mpMax:'Max. Mempool',
  verified:'✓ Vom Kallubi BSV Node verifiziert',notVerified:'Noch nicht verifiziert (Node synchronisiert, bei Höhe {h})',verifyMismatch:'⚠ Hash weicht vom Kallubi BSV Node ab',
  watchTitle:'Watchlist',watchNote:'Alles wird nur in deinem Browser gespeichert (localStorage). Kein Konto, kein Server. Geprüft wird nur, solange dieser Tab offen ist (alle 60 s).',
  watchType:'Typ',watchAddr:'Adresse (Saldo-Änderung)',watchTx:'TXID (Bestätigungen)',watchHeight:'Ziel-Blockhöhe',watchNode:'Kallubi-BSV-Node-Status',
  watchValue:'Adresse, TXID oder Höhe',watchConf:'Ziel-Bestätigungen',watchAdd:'Hinzufügen',
  watchNotif:'Browser-Benachrichtigungen aktivieren',watchNotifOn:'Browser-Benachrichtigungen aktiv',watchNotifDenied:'Benachrichtigungen im Browser blockiert',watchNotifNA:'Benachrichtigungen nicht unterstützt',
  watchDelAll:'Alle lokalen Daten löschen',watchConfirmDel:'Watchlist, Merkliste, Suchverlauf und Sync-Verlauf aus diesem Browser löschen?',
  watchEmpty:'Noch nichts beobachtet. Füge eine Adresse, TXID, Blockhöhe oder den Node-Status hinzu.',watchCheck:'Jetzt prüfen',watchLast:'zuletzt geprüft {t}',watchRemove:'Entfernen',
  watchBtn:'🔔 Beobachten',watchAdded:'Zur Watchlist hinzugefügt',watchFull:'Watchlist ist voll (max. 25)',watchInvalid:'Ungültige Eingabe für diesen Typ',watchLog:'Ereignisse',
  wsWaiting:'wartet',wsDone:'erledigt',wsBal:'Saldo {b}',wsConf:'{n} / {m} Bestätigungen',wsHeight:'Tip {h} / Ziel {m}',wsNode:'Node: {s}',
  evAddr:'Saldo geändert: {a} {f} → {t}',evTx:'Tx {id} hat {n} Bestätigungen',evHeight:'Blockhöhe {h} erreicht',
  evSynced:'Kallubi BSV Node ist vollständig synchron',evOff:'Kallubi BSV Node nicht erreichbar',evOn:'Kallubi BSV Node wieder erreichbar',
  footerData:'Watchlists und Verlauf werden nur in deinem Browser gespeichert',txPartial:'Diese Liste zeigt die ersten {n} von {m} Transaktionen dieses Blocks.',footerNode:'Node-Status',
  rmStatus:'Explorer live · Kallubi BSV Node vollständig synchron · Transaktionen, Blöcke, Mempool und Gebühren kommen vom eigenen Node · Adress-Abfragen nutzen zuerst den eigenen Adress-Index, mit automatischer Ausweichquelle · Kallubi Wallet 1.0.5 für Desktop und Android sowie kallubi-sign sind für den Start geplant.',
  rmMeta:'Stand: 29. Nov 2026 · Öffentlich entwickelt',
  rmPill:'Öffentlich entwickelt',rmBadgeDone:'Fertig',rmBadgeNext:'Als Nächstes',rmBadgeLater:'Später',
  rmD2t:'Dashboard & Statistik',rmD3t:'Mehrfachsuche',rmD4t:'1Sat-Inscriptions',rmD5t:'Zahlungs-QR',rmD5d:'Nur Anzeige – keine Schlüssel',rmD6t:'Rich list & Aktivität',rmD10t:'Senden / Empfangen / Gebühren',rmD11t:'Verlauf · Timelock · Bio',
  rmNote:'Nicht-kommerziell. Store-Releases (Google Play Store, Apple App Store) folgen später. Keine Termine.',
  rkGrpProj:'Projekt',rkGrpExplorer:'Explorer',rkGrpWallet:'Desktop-Wallet',rkGrpNow:'In Arbeit',rkGrpAfter:'Nächste Schritte',
  rkD1t:'Kallubi BSV Explorer',rkD1d:'Live unter kallubi-bsv-explorer.de',
  rkD2t:'Kallubi BSV Wallet Desktop – erste Versionen',rkD2d:'Linux, Windows, macOS · non-custodial, Schlüssel bleiben auf dem Gerät',
  rkD3t:'Eigener BSV Full Node',rkD3d:'Vollständig synchron mit dem Mainnet-Tip',
  rkD4t:'Öffentliche Status-Seite',rkD4d:'Öffentliche Status-Seite unter kallubi-bsv-explorer.de/status',
  rkD7t:'DE/EN · Design · mobile Navigation',rkD7d:'Lokal, responsiv, zugänglich',
  rkN1t:'Adress-Index vom eigenen Node',rkN1d:'Live · Mainnet-Adress-Abfragen nutzen zuerst den eigenen Adress-Index, mit automatischer Ausweichquelle',
  rkN2t:'Explorer-Redesign',rkN2d:'Neues Design, Watchlists, Node-Karte, Charts',
  rkN3t:'Android-Wallet',rkN3d:'Kommt in Kürze · BIP44 Standard · Seed kompatibel mit Desktop',
  rkA1t:'Explorer mit eigenen Node-Daten',rkA1d:'Transaktionen, Blöcke, Mempool-Liste, Gebühren-Übersicht und „Vom Kallubi BSV Node verifiziert“ · öffentliche API nur als Fallback',
  rkA3t:'Kallubi Wallet 1.0.5 (Desktop & Android)',rkA3d:'Für den Start geplant, inklusive kallubi-sign · neue Funktionen auf Basis des Kallubi BSV Node',rkA4t:'SPV 2.0',rkA4d:'Nach dem Start',rkA5t:'Ordinals-Tab',rkA5d:'Nach dem Start',rkA6t:'Phone-Signer',rkA6d:'Nach dem Start',rkA2t:'Android- & iOS-Store-Release',rkA2d:'Später, sobald sie im Google Play Store und Apple App Store verfügbar sind',rkGrpAfterLaunch:'Nach dem Start',
  /* rkL1 removed (N11) */
  rkL2t:'Rich list aus eigenem Index',rkL2d:'Später, auf Basis des eigenen Adress-Index',
  rkL3t:'Kallubi Hardware Wallet (LoRa)',rkL3d:'Geplant · eigenes Hardware-Design, Firmware in Entwicklung, Offline-Überweisungen per Funk',
  rkL4t:'Eigener Teranode',rkL4d:'Langfrist-Ziel · erste Tests im Teratestnet, danach Mainnet',
  rkN4t:'Kallubi Assistant',rkN4d:'Basisversion im Explorer bereits live · Fragen in normaler Sprache, Transaktionen verständlich erklärt · kostenlos, 5 Fragen pro Tag · keine Bezahlung, nicht kommerziell',rkL5t:'Kallubi Assistent (erweitert)',rkL5d:'Erweiterte Version auf Basis des Kallubi BSV Node',
  privApis:'APIs'
});
/* ===================== Kallubi Explorer · Phase 1 additions ===================== */
var KX={NH:'/api/node-status',ST:'/api/node-status?legacy=1',node:null,blocks:[],chain:null};
function kx$(id){return document.getElementById(id)}
function kxSet(id,txt){var e=kx$(id);if(e)e.textContent=txt}
function kxNum(n,d){n=Number(n);if(!isFinite(n))return '–';return n.toLocaleString(localeTag(),{minimumFractionDigits:d||0,maximumFractionDigits:d||0})}
function kxPct(n,d){n=Number(n);if(!isFinite(n))return '–';return kxNum(n,d==null?1:d)+' %'}
function kxDur(sec){sec=Math.max(0,Math.round(Number(sec)||0));var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;
  if(h>=24)return Math.floor(h/24)+' d '+(h%24)+' h';if(h)return h+' h '+m+' min';return m+' min '+s+' s'}
function kxHash(hs){hs=Number(hs);if(!isFinite(hs)||hs<=0)return '–';var u=['H/s','kH/s','MH/s','GH/s','TH/s','PH/s','EH/s'],i=0;while(hs>=1000&&i<u.length-1){hs/=1000;i++}return kxNum(hs,hs<10?2:(hs<100?1:0))+' '+u[i]}
function kxTime(ts){return new Date(ts).toLocaleTimeString(localeTag(),{hour:'2-digit',minute:'2-digit'})}

/* ---------- SVG helpers (self-written, no library) ---------- */
var kxGid=0;
function kxSpark(vals,color,w,h){
  var v=vals.filter(function(x){return isFinite(x)});if(v.length<2)return '';
  var mn=Math.min.apply(null,v),mx=Math.max.apply(null,v);if(mx===mn){mx+=1;mn-=1}
  var den=vals.length-1||1,pts=[];
  for(var i=0;i<vals.length;i++){if(!isFinite(vals[i]))continue;pts.push([(i/den)*w,h-3-((vals[i]-mn)/(mx-mn))*(h-8)])}
  var id='kg'+(++kxGid);
  var line=pts.map(function(p,i){return (i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)}).join(' ');
  return '<svg viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" class="k-spark" aria-hidden="true"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+color+'" stop-opacity=".35"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs>'+
    '<path d="'+line+' L'+w+','+h+' L0,'+h+' Z" fill="url(#'+id+')"/><path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
}
function kxBars(vals,titles,heights,color){
  var w=300,h=120,n=vals.length;if(!n)return '';var mx=Math.max.apply(null,vals.map(function(x){return isFinite(x)?x:0}))||1;
  var bw=w/n,id='kb'+(++kxGid),out='<svg viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" class="k-svg"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+color+'"/><stop offset="1" stop-color="'+color+'" stop-opacity=".35"/></linearGradient></defs>';
  vals.forEach(function(x,i){var ok=isFinite(x);var bh=ok?Math.max(2,(x/mx)*(h-6)):2;
    out+='<rect class="k-b" data-h="'+heights[i]+'" x="'+(i*bw+bw*.14).toFixed(1)+'" y="'+(h-bh).toFixed(1)+'" width="'+(bw*.72).toFixed(1)+'" height="'+bh.toFixed(1)+'" rx="3" fill="'+(ok?'url(#'+id+')':'#555')+'"><title>'+escapeHtml(titles[i])+'</title></rect>'});
  return out+'</svg>';
}
function kxLine(vals,titles,color,h){
  h=h||120;var w=300,v=vals.filter(isFinite);if(v.length<2)return '';var mn=Math.min.apply(null,v),mx=Math.max.apply(null,v);if(mx===mn){mx+=1;mn-=1}
  var den=vals.length-1||1,pts=[],dots='',id='kl'+(++kxGid);
  for(var i=0;i<vals.length;i++){if(!isFinite(vals[i]))continue;var p=[(i/den)*w,h-6-((vals[i]-mn)/(mx-mn))*(h-16)];pts.push(p);
    dots+='<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3.5" fill="'+color+'"><title>'+escapeHtml((titles&&titles[i])||'')+'</title></circle>'}
  var line=pts.map(function(p,i){return (i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)}).join(' ');
  return '<svg viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" class="k-svg"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+color+'" stop-opacity=".35"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs><path d="'+line+' L'+w+','+h+' L0,'+h+' Z" fill="url(#'+id+')"/><path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="2.2" vector-effect="non-scaling-stroke"/>'+dots+'</svg>';
}
function kxBindBars(root){root.querySelectorAll('rect[data-h]').forEach(function(r){r.addEventListener('click',function(){q.value=r.getAttribute('data-h');lookupBlockByHeight(r.getAttribute('data-h')).catch(handleErr)})})}

/* ---------- price card: EUR and USD from CoinGecko (Phase 1c) ---------- */
function kxSessGet(k,maxAge){try{var o=JSON.parse(sessionStorage.getItem(k)||'null');if(o&&Date.now()-o.t<maxAge)return o.d}catch(e){}return null}
function kxSessPut(k,d){try{sessionStorage.setItem(k,JSON.stringify({t:Date.now(),d:d}))}catch(e){}}
function kxNumOrNaN(v){return v==null||v===''?NaN:Number(v)}
function kxChg(el,pct,abs,sym,pre){
  if(!el)return;el.classList.remove('up','dn');
  if(!Number.isFinite(pct)){el.textContent=pre||'–';return}
  var up=pct>=0;el.classList.add(up?'up':'dn');
  var s=up?'+':'−',txt=(pre?pre+' ':'')+(up?'▲ ':'▼ ')+s+kxNum(Math.abs(pct),2)+' %';
  if(Number.isFinite(abs)){var a=Math.abs(abs);txt+=' · '+s+(sym==='$'?'$'+kxNum(a,2):kxNum(a,2)+' €')}
  el.textContent=txt;
}
/* Phase 1c: EUR and USD both from CoinGecko (1 combined coin request + 1 market_chart per currency).
   Cache in localStorage (shared across tabs/reloads, fresh for 5 min). If CoinGecko fails, the last
   CoinGecko values (max. 24 h old) are shown with "as of" time; only without any cache the honest
   CoinPaprika fallback is used. A value is never shown under another source's label. */
var KX_PX_KEY='kscan-px-cg',KX_PX_TTL=300000,KX_PX_MAXSTALE=24*3600e3;
function kxPxCache(){try{var o=JSON.parse(localStorage.getItem(KX_PX_KEY)||'null');if(o&&o.d&&o.d.src==='cg'&&isFinite(o.t))return o}catch(e){}return null}
function kxCurve(pr){pr=(pr||[]).map(function(x){return Number(x[1])}).filter(isFinite);var step=Math.max(1,Math.floor(pr.length/48));return pr.filter(function(_,i){return i%step===0||i===pr.length-1})}
async function kxFetchCg(){
  var r=await fetch('https://api.coingecko.com/api/v3/coins/bitcoin-cash-sv?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false',{signal:kxTimeout(10000)});
  if(!r.ok)throw 0;var m=(await r.json()).market_data;if(!m||!m.current_price)throw 0;
  var d={src:'cg'};
  ['eur','usd'].forEach(function(c){var p=kxNumOrNaN(m.current_price[c]);if(!Number.isFinite(p)||p<=0)return;
    d[c]={p:p,pct:kxNumOrNaN((m.price_change_percentage_24h_in_currency||{})[c]),abs:kxNumOrNaN((m.price_change_24h_in_currency||{})[c]),hi:kxNumOrNaN((m.high_24h||{})[c]),lo:kxNumOrNaN((m.low_24h||{})[c])}});
  if(!d.eur&&!d.usd)throw 0;
  for(var i=0;i<2;i++){var c=['eur','usd'][i];if(!d[c])continue;
    try{var ch=await fetch('https://api.coingecko.com/api/v3/coins/bitcoin-cash-sv/market_chart?vs_currency='+c+'&days=1',{signal:kxTimeout(10000)});if(ch.ok){var cv=kxCurve((await ch.json()).prices);if(cv.length>=3)d[c].curve=cv}}catch(e){}}
  return d;
}
var kxPxBusy=null;
async function kxLoadPx(){
  if(kxPxBusy)return kxPxBusy;
  kxPxBusy=(async function(){
    var c=kxPxCache(),now=Date.now();
    if(c&&now-c.t<KX_PX_TTL){KX.px={d:c.d,t:c.t}}
    else{
      try{var d=await kxFetchCg();
        /* keep the previous CoinGecko curve if only the chart request failed (same source, max. 30 min old) */
        if(c&&now-c.t<1800e3)['eur','usd'].forEach(function(k){if(d[k]&&!d[k].curve&&c.d[k]&&c.d[k].curve)d[k].curve=c.d[k].curve});
        try{localStorage.setItem(KX_PX_KEY,JSON.stringify({t:now,d:d}))}catch(e){}
        KX.px={d:d,t:now}}
      catch(e){
        if(c&&now-c.t<KX_PX_MAXSTALE)KX.px={d:c.d,t:c.t,stale:true};
        else{
          try{var p=await fetch('https://api.coinpaprika.com/v1/tickers/bsv-bitcoin-sv?quotes=EUR,USD',{signal:kxTimeout(10000)});if(!p.ok)throw 0;var pj=await p.json(),q=pj.quotes||{},dp={src:'pap'};
            [['eur','EUR'],['usd','USD']].forEach(function(x){var o=q[x[1]],pr=o?kxNumOrNaN(o.price):NaN;if(Number.isFinite(pr)&&pr>0){var pc=kxNumOrNaN(o.percent_change_24h);dp[x[0]]={p:pr,pct:pc,abs:Number.isFinite(pc)?pr-pr/(1+pc/100):NaN}}});
            if(!dp.eur&&!dp.usd)throw 0;KX.px={d:dp,t:now}}
          catch(e2){KX.px={d:null,t:now}}
        }
      }
    }
    kxRenderEur();kxRenderUsd();
  })();
  try{await kxPxBusy}finally{kxPxBusy=null}
}
function kxRenderPx(cur,valId,chgId,sparkId,srcId){
  if(window.KALLUBI_OFFLINE){kxSet(valId,'—');kxSet(chgId,lang==='de'?'Vorschau ohne Live-Daten':'Preview without live data');kxSet(srcId,lang==='de'?'Kurs und 24h-Chart sind offline nicht verfügbar.':'Price and 24h chart are unavailable offline.');var offlineSpark=kx$(sparkId);if(offlineSpark)offlineSpark.textContent='';return}
  var px=KX.px;if(!px)return;var src=px.d?px.d.src:null,d=px.d?px.d[cur]:null;
  var fmt=function(v){return cur==='usd'?'$'+kxNum(v,2):kxNum(v,2)+' €'};
  kxSet(valId,d&&Number.isFinite(d.p)?fmt(d.p):'–');
  kxChg(kx$(chgId),d?d.pct:NaN,d?d.abs:NaN,cur==='usd'?'$':'€');
  var sp=kx$(sparkId);if(sp)sp.innerHTML=d&&d.curve?kxSpark(d.curve,Number.isFinite(d.pct)&&d.pct<0?'#fb7185':'#5ee38f',92,40):'';
  var hl=d&&Number.isFinite(d.hi)&&Number.isFinite(d.lo)?tFill('pxHL',{h:fmt(d.hi),l:fmt(d.lo)})+'\n':'';
  var lbl=src==='pap'?t('pxSrcPap'):t('pxSrcCg');
  if(src==='cg'&&px.stale)lbl+=' · '+tFill('pxAsOf',{t:new Date(px.t).toLocaleTimeString(localeTag(),{hour:'2-digit',minute:'2-digit'})});
  kxSet(srcId,d?hl+lbl:(src?lbl:t('pxNoData')));
}
function kxRenderEur(){kxRenderPx('eur','priceEurVal','pxEurChg','pxEurSpark','pxEurSrc');var d=KX.px&&KX.px.d&&KX.px.d.eur;kxSet('changeVal',d&&Number.isFinite(d.pct)?kxPct(d.pct,2):'–')}
function kxRenderUsd(){kxRenderPx('usd','priceVal','pxUsdChg','pxUsdSpark','pxUsdSrc')}
function kxLoadPrices(){kxLoadPx()}
/* Phase 1c2: Rich list USD column – same CoinGecko cache; honest source note under the table */
function kxRichUsd(){var d=KX.px&&KX.px.d&&KX.px.d.usd;return d&&Number.isFinite(d.p)&&d.p>0?d.p:0}
function kxRenderRichSrc(){var el=kx$('richPxSrc');if(!el)return;var px=KX.px;
  if(!px||richPrice==null){el.textContent='';return}
  var src=px.d&&px.d.usd?px.d.src:null,lbl;
  if(src==='cg'){lbl=t('pxSrcCg');if(px.stale)lbl+=' · '+tFill('pxAsOf',{t:new Date(px.t).toLocaleTimeString(localeTag(),{hour:'2-digit',minute:'2-digit'})})}
  else if(src==='pap')lbl=t('pxSrcPapShort');else lbl=t('pxNoData');
  el.textContent='USD · '+lbl}

/* ---------- live stats (WoC, throttled) ---------- */
/* c17 Korrektur: public data can fail (WhatsOnChain rate limits / CORS-less 429s). A failed request is never shown as an
   empty block list: show "Loading live data…" first, then "Live data temporarily unavailable – retrying" with automatic
   retries and exponential backoff (15 s → 5 min, jitter). Previously loaded values stay visible and are marked as stale. */
Object.assign(I18N.en,{lsLoading:'Loading live data…',lsLoadingSub:'Recent blocks come from a public data source and can take a moment.',
  lsRetry:'Live data temporarily unavailable – retrying',lsRetrySub:'The public data source is not responding right now. Next automatic attempt in {s} s.',
  lsRetrying:'Retrying now…',lsStale:'Live data temporarily unavailable – showing the last update from {t}. Retrying in {s} s.',lsRetryNow:'Retry now',lsRetryingBtn:'Retrying…',
  lsLookupRetry:'Live data temporarily unavailable – retrying automatically in {s} s.',lsLookupSub:'The public data source did not respond{h}. Nothing is wrong with your input.',
  lsMempool:'Live data temporarily unavailable – retrying',lsTileSub:'Live data temporarily unavailable'});
Object.assign(I18N.de,{lsLoading:'Live-Daten werden geladen…',lsLoadingSub:'Die letzten Blöcke kommen von einer öffentlichen Datenquelle und brauchen einen Moment.',
  lsRetry:'Live-Daten vorübergehend nicht verfügbar – neuer Versuch läuft',lsRetrySub:'Die öffentliche Datenquelle antwortet gerade nicht. Nächster automatischer Versuch in {s} s.',
  lsRetrying:'Neuer Versuch läuft…',lsStale:'Live-Daten vorübergehend nicht verfügbar – angezeigt wird der Stand von {t}. Neuer Versuch in {s} s.',lsRetryNow:'Jetzt erneut versuchen',lsRetryingBtn:'Neuer Versuch…',
  lsLookupRetry:'Live-Daten vorübergehend nicht verfügbar – automatischer neuer Versuch in {s} s.',lsLookupSub:'Die öffentliche Datenquelle hat nicht geantwortet{h}. Mit deiner Eingabe ist alles in Ordnung.',
  lsMempool:'Live-Daten vorübergehend nicht verfügbar – neuer Versuch läuft',lsTileSub:'Live-Daten vorübergehend nicht verfügbar'});
function kxBackoff(n,base,cap){return Math.min(cap,base*Math.pow(2,Math.max(0,n-1)))+Math.floor(Math.random()*Math.min(3000,base/2))}
var KXL={state:'idle',fails:0,timer:null,tick:null,due:0,busy:false,okAt:0,queued:false,gen:0,ac:null};
function kxLiveSecs(){return Math.max(0,Math.ceil((KXL.due-Date.now())/1000))}
function kxLiveNote(html){var n=kx$('kLiveNote');if(!html){if(n)n.remove();return}
  if(!n){n=document.createElement('div');n.id='kLiveNote';n.className='k-live-note';n.setAttribute('role','status');n.setAttribute('aria-live','polite');blocksList.parentNode.insertBefore(n,blocksList)}n.innerHTML=html;kxLiveBind(n)}
function kxLiveBind(root){var b=root&&root.querySelector('[data-live-retry]');if(b)b.onclick=function(){kxLiveRetryNow()}}
function kxSecsHtml(key,map){return escapeHtml(tFill(key,Object.assign({},map||{},{s:'\u0001'}))).replace('\u0001','<span data-live-secs>'+kxLiveSecs()+'</span>')}
function kxLiveRender(){
  if(window.KALLUBI_OFFLINE)return;
  var has=!!(KX.blocks&&KX.blocks.some(Boolean)),btn='<button type="button" class="btn btn-ghost btn-sm" data-live-retry'+(KXL.busy?' disabled aria-busy="true"':'')+'>'+escapeHtml(t(KXL.busy?'lsRetryingBtn':'lsRetryNow'))+'</button>';
  if(KXL.state==='loading'&&!has){kxLiveNote('');blocksList.innerHTML='<div class="k-live-state" role="status" aria-live="polite"><span class="spinner"></span><b>'+escapeHtml(t('lsLoading'))+'</b><small>'+escapeHtml(t('lsLoadingSub'))+'</small></div>';return}
  if(KXL.state==='retry'){
    if(has){kxLiveNote('<span class="k-live-dot" aria-hidden="true"></span><span>'+(KXL.busy?escapeHtml(t('lsRetrying')):kxSecsHtml('lsStale',{t:new Date(KXL.okAt||Date.now()).toLocaleTimeString(localeTag(),{hour:'2-digit',minute:'2-digit'})}))+'</span>'+btn);return}
    kxLiveNote('');blocksList.innerHTML='<div class="k-live-state warn" role="status" aria-live="polite"><span class="k-live-dot" aria-hidden="true"></span><b>'+escapeHtml(t('lsRetry'))+'</b><small>'+(KXL.busy?escapeHtml(t('lsRetrying')):kxSecsHtml('lsRetrySub'))+'</small>'+btn+'</div>';kxLiveBind(blocksList);return}
  kxLiveNote('');
}
function kxLiveTick(){clearInterval(KXL.tick);KXL.tick=setInterval(function(){if(KXL.state!=='retry'){clearInterval(KXL.tick);return}document.querySelectorAll('[data-live-secs]').forEach(function(n){n.textContent=String(kxLiveSecs())})},1000)}
function kxLiveTiles(){if(KX.blocks&&KX.blocks.some(Boolean))return;['heightVal','tBphVal','tTpsVal','txSumVal'].forEach(function(id){kxSet(id,'–')});kxSet('tHeightSub',t('lsTileSub'))}
/* R7: 'Retry now' never cancels the pending auto-retry timer. If a fetch is already in flight,
   the request is queued and runs right after it (skipped only if that fetch succeeded). */
function kxLiveBtnState(){document.querySelectorAll('[data-live-retry]').forEach(function(b){b.disabled=!!KXL.busy;if(KXL.busy)b.setAttribute('aria-busy','true');else b.removeAttribute('aria-busy');b.textContent=t(KXL.busy?'lsRetryingBtn':'lsRetryNow')})}
function kxLiveRetryNow(){loadLiveStats()}
/* R11: network switch — the in-flight fetch of the old network is aborted and its responses are ignored
   (generation token + AbortController); old blocks are cleared and the new network loads immediately. */
function kxLiveResetUi(){
  /* Immediate loading state on a network switch so the previous network's numbers/charts never stay visible. */
  ['heightVal','tBphVal','tTpsVal','txSumVal'].forEach(function(id){kxSet(id,'…')});kxSet('tHeightSub','');
  ['tHeightSpark','tBphSpark','tTpsSpark','tTxSpark','chTx','chSize','chDiff'].forEach(function(id){var e=kx$(id);if(e)e.innerHTML=''});
  ['netHeight','diffVal','netHash','netLast','netAvg','chTxNow','chSizeNow','chDiffNow'].forEach(function(id){kxSet(id,'…')});
}
function kxLiveNetSwitch(){KXL.gen++;if(KXL.ac){try{KXL.ac.abort()}catch(e){}}KXL.ac=null;KXL.busy=false;KXL.queued=false;KXL.fails=0;KXL.state='loading';
  KX.blocks=null;KX.chain=null;lastBlocksCache=[];chainTip=null;kxLiveNote('');
  /* N8: drop the old network's mempool request/value; the next render loads the new network */
  KX.mpP=null;KX.mp=null;clearTimeout(KXM.timer);KXM.fails=0;kxSet('mempoolVal','…');var mt=kx$('mpTable');if(mt)mt.innerHTML='';
  kxLiveResetUi();kxLiveRender();
  loadLiveStats();if(kxNetOpen())kxLoadMempool()}
function kxLiveAfter(){kxLiveBtnState();if(KXL.queued){KXL.queued=false;if(KXL.state!=='ok')setTimeout(function(){loadLiveStats()},0)}}
function kxLiveFail(){KXL.fails++;KXL.state='retry';var d=kxBackoff(KXL.fails,15000,300000);KXL.due=Date.now()+d;clearTimeout(KXL.timer);
  KXL.timer=setTimeout(function(){if(document.hidden){KXL.pendingVisible=true;return}loadLiveStats()},d);kxLiveRender();kxLiveTick()}
function kxLiveOk(){KXL.fails=0;KXL.state='ok';KXL.okAt=Date.now();clearTimeout(KXL.timer);clearInterval(KXL.tick);kxLiveNote('')}
document.addEventListener('visibilitychange',function(){if(!document.hidden&&KXL.pendingVisible){KXL.pendingVisible=false;loadLiveStats()}});
async function loadLiveStats(){
  if(window.KALLUBI_OFFLINE)return;
  /* R7/R11: a request while a fetch is in flight (Retry now, 120 s auto-refresh, auto-retry timer, tab visible again) is queued, never dropped */
  if(KXL.busy){KXL.queued=true;kxLiveBtnState();return}KXL.busy=true;kxLiveBtnState();
  var g=KXL.gen,ac=(typeof AbortController==='function')?new AbortController():null;KXL.ac=ac;
  /* per request: abort on network switch OR after 12 s (keeps the wocFetch timeout that applies when no signal is passed) */
  var fo=function(){if(!ac)return undefined;if(typeof AbortSignal!=='undefined'&&AbortSignal.any&&AbortSignal.timeout)return{signal:AbortSignal.any([ac.signal,AbortSignal.timeout(12000)])};
    var c2=new AbortController(),tm=setTimeout(function(){c2.abort()},12000);ac.signal.addEventListener('abort',function(){clearTimeout(tm);c2.abort()},{once:true});return{signal:c2.signal}};
  try{
  loadKallubiNode();kxLoadPrices();
  var lm=kx$('lblMempool');if(lm)lm.textContent=t('netMempool');
  if(KXL.state!=='retry')KXL.state=(KX.blocks&&KX.blocks.some(Boolean))?'ok':'loading';kxLiveRender();
  var tip=null;
  try{var r=await fetch(apiBase()+'/chain/info',fo());if(g!==KXL.gen)return;if(r.ok){var ci=await r.json();if(g!==KXL.gen)return;var nt=Number(ci&&ci.blocks);if(Number.isFinite(nt)&&nt>0){KX.chain=ci;tip=nt;chainTip=tip;
    kxSet('netHeight',kxNum(tip));kxSet('diffVal',formatDiff(ci.difficulty));
    var hs=Number(ci.difficulty)*4294967296/600;kxSet('netHash','≈ '+kxHash(hs));}}}catch(e){}
  if(g!==KXL.gen)return;   /* network switched meanwhile: discard */
  /* mempool belongs to the Network tab: only fetched while that tab is open (keeps WoC calls on the home page low) */
  if(kxNetOpen())kxLoadMempool();
  if(tip==null){kxLiveTiles();KXL.busy=false;kxLiveFail();return}
  kxSet('heightVal',kxNum(tip));
  var hs2=[];for(var h=tip-11;h<=tip;h++)hs2.push(h);
  var blocks=await Promise.all(hs2.map(function(h){return fetch(apiBase()+'/block/height/'+h,fo()).then(function(x){return x.ok?x.json():null}).catch(function(){return null})}));
  if(g!==KXL.gen)return;   /* network switched meanwhile: discard stale blocks */
  if(!blocks.some(Boolean)){kxLiveTiles();KXL.busy=false;kxLiveFail();return}   /* keep earlier blocks; a failed request is not "no blocks" */
  KX.blocks=blocks;KXL.busy=false;kxLiveOk();kxRenderBlockStats();if(KX.node)kxRenderNode();
  lastBlocksCache=blocks.filter(Boolean).slice().reverse();renderBlocksList(lastBlocksCache);
  }finally{if(g===KXL.gen){KXL.busy=false;if(KXL.ac===ac)KXL.ac=null;kxLiveAfter()}}
};
var kxApplyLangLiveOld=applyLang;applyLang=function(){kxApplyLangLiveOld();try{if(KXL.state==='loading'||KXL.state==='retry')kxLiveRender()}catch(e){}};
function kxTxc(b){return b?Number(b.txcount!=null?b.txcount:b.num_tx):NaN}
function kxRenderBlockStats(){
  var bl=KX.blocks||[],ok=bl.filter(Boolean);if(!ok.length)return;
  var last=ok[ok.length-1],first=ok[0];
  kxSet('tHeightSub',tFill('tHeightSub',{t:relTime(last.time)}));kxSet('netLast',relTime(last.time));
  var span=last.time-first.time,n=ok.length-1;
  var txs=ok.map(kxTxc),sumTx=txs.reduce(function(a,b){return a+(b||0)},0);
  kxSet('txSumVal',kxNum(sumTx/ok.length));
  if(span>0&&n>0){kxSet('tBphVal',kxNum(n*3600/span,1));kxSet('netAvg',kxDur(span/n));
    var txAfter=ok.slice(1).reduce(function(a,b){return a+(kxTxc(b)||0)},0);kxSet('tTpsVal',kxNum(txAfter/span,txAfter/span<10?2:0))}
  var rates=[],tps=[];for(var i=1;i<ok.length;i++){var dt=Math.max(1,ok[i].time-ok[i-1].time);rates.push(3600/dt);tps.push((kxTxc(ok[i])||0)/dt)}
  kx$('tHeightSpark').innerHTML=kxSpark(ok.map(function(b){return b.height}),'#f0c14b',220,48);
  kx$('tBphSpark').innerHTML=kxSpark(rates.map(function(x){return Math.min(x,60)}),'#5ee38f',220,48);
  kx$('tTpsSpark').innerHTML=kxSpark(tps,'#f0c14b',220,48);
  kx$('tTxSpark').innerHTML=kxSpark(txs,'#5ee38f',220,48);
  var hts=bl.map(function(b,i){return b?b.height:(KX.chain?KX.chain.blocks-11+i:'')});
  var tl=function(lbl,f){return bl.map(function(b,i){return '#'+hts[i]+' · '+(b?f(b):'–')})};
  kx$('chTx').innerHTML=kxBars(bl.map(kxTxc),tl('',function(b){return kxNum(kxTxc(b))+' Tx'}),hts,'#f0c14b');
  kx$('chSize').innerHTML=kxBars(bl.map(function(b){return b?Number(b.size):NaN}),tl('',function(b){return formatBytes(b.size)}),hts,'#5ee38f');
  kx$('chDiff').innerHTML=kxLine(bl.map(function(b){return b?Number(b.difficulty):NaN}),tl('',function(b){return formatDiff(b.difficulty)}),'#f0c14b');
  kxSet('chTxNow',kxNum(kxTxc(last))+' Tx');kxSet('chSizeNow',formatBytes(last.size));kxSet('chDiffNow',formatDiff(last.difficulty));
  ['chTx','chSize','chDiff'].forEach(function(id){kxBindBars(kx$(id))});
}
function kxNetOpen(){var p=kx$('panel-network');return !!p&&!p.classList.contains('hidden')}
function kxLoadMempool(){
  if(KX.mpP)return KX.mpP;
  var key='kmp:'+network,c=kxSessGet(key,60000);
  if(c){KX.mp=c;kxSet('mempoolVal',kxNum(c.size)+' Tx');kxRenderMempool();return Promise.resolve()}
  /* N8: generation guard - a response that arrives after a network switch is cached for its own network but not shown */
  var g=KXL.gen,me=fetch(apiBase()+'/mempool/info').then(function(m){if(!m.ok)throw 0;return m.json()}).then(function(mi){if(!mi||!Number.isFinite(Number(mi.size)))throw 0;kxSessPut(key,mi);if(g!==KXL.gen)return;KXM.fails=0;KX.mp=mi;kxSet('mempoolVal',kxNum(mi.size)+' Tx');kxRenderMempool()})
    .catch(function(){if(g!==KXL.gen)return;kxSet('mempoolVal','–');kxMpFail()}).then(function(){if(KX.mpP===me)KX.mpP=null});
  KX.mpP=me;return me;
}
var KXM={fails:0,timer:null};
function kxMpFail(){KXM.fails++;var el=kx$('mpTable');if(el&&!KX.mp)el.innerHTML='<span class="k-live-inline" role="status"><span class="k-live-dot" aria-hidden="true"></span>'+escapeHtml(t('lsMempool'))+'</span><span></span>';
  clearTimeout(KXM.timer);KXM.timer=setTimeout(function(){if(kxNetOpen()&&!document.hidden)kxLoadMempool()},kxBackoff(KXM.fails,15000,300000))}
function kxOpenNetwork(){
  if(!window.KALLUBI_OFFLINE&&!KX.chain&&!KXL.busy&&KXL.state==='idle')loadLiveStats();   /* direct link /?tool=network: load chain info and the last 12 blocks */
  if(KX.blocks&&KX.blocks.length)kxRenderBlockStats();
  if(KX.node)kxRenderNode();
  /* N1: load the node card right away (direct link or first open) instead of waiting for the 30 s timer */
  if(!window.KALLUBI_OFFLINE&&(!KX.node||Date.now()-KX.node.at>30e3))loadKallubiNode();
  kxLoadMempool();
}
function kxRenderMempool(){
  var mi=KX.mp,el=kx$('mpTable');if(!el||!mi)return;
  el.innerHTML='<span>'+escapeHtml(t('mpTx'))+'</span><span>'+kxNum(mi.size)+'</span><span>'+escapeHtml(t('mpBytes'))+'</span><span>'+formatBytes(mi.bytes)+'</span>'+
    '<span>'+escapeHtml(t('mpUsage'))+'</span><span>'+formatBytes(mi.usage)+'</span><span>'+escapeHtml(t('mpMax'))+'</span><span>'+(Number(mi.maxmempool)>0?formatBytes(mi.maxmempool):'–')+'</span>'+
    (Number(mi.mempoolminfee)>0?'<span>'+escapeHtml(t('mpMinFee'))+'</span><span>'+escapeHtml(String(mi.mempoolminfee))+' BSV/kB</span>':'');
}
renderBlocksList=function(blocks){
  if(!blocks||!blocks.length){if(KXL.state!=='retry')KXL.state='loading';kxLiveRender();return}
  var rows=blocks.slice(0,10).map(function(b){var tc=kxTxc(b);return '<tr><td><button type="button" class="linkish" data-h="'+b.height+'">'+kxNum(b.height)+'</button><small class="ks-block-age">'+escapeHtml(relTime(b.time))+'</small></td>'+
    '<td class="mono hide-m">'+(b.hash?escapeHtml(short(b.hash,6)):'–')+'</td><td class="mut ks-block-time">'+escapeHtml(relTime(b.time))+'</td><td class="r">'+(isFinite(tc)?kxNum(tc):'–')+'</td>'+
    '<td class="r">'+formatBytes(b.size)+'</td><td class="hide-m mut">'+escapeHtml(b.miner||'–')+'</td><td class="r hide-m">'+(b.hash?copyBtnHtml(t('copy'),b.hash):'')+'</td></tr>'}).join('');
  blocksList.innerHTML='<table class="k-table"><thead><tr><th>'+escapeHtml(t('thHeight'))+'</th><th class="hide-m">'+escapeHtml(t('thHash'))+'</th><th class="ks-block-time">'+escapeHtml(t('thTime'))+'</th><th class="r"><span class="ks-tx-long">'+escapeHtml(t('thTx'))+'</span><abbr class="ks-tx-short" title="'+escapeHtml(t('thTx'))+'">TX</abbr></th><th class="r">'+escapeHtml(t('thSize'))+'</th><th class="hide-m">'+escapeHtml(t('thMiner'))+'</th><th class="hide-m" scope="col">'+escapeHtml(t('copy'))+'</th></tr></thead><tbody>'+rows+'</tbody></table>';
  blocksList.querySelectorAll('[data-h]').forEach(function(b){b.addEventListener('click',function(){q.value=b.dataset.h;lookupBlockByHeight(b.dataset.h).catch(handleErr)})});
  bindCopyButtons(blocksList);
};

/* ---------- Kallubi BSV Node: node-health JSON (v2 has CORS) with /status fallback ---------- */
function kxTimeout(ms){try{if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')return AbortSignal.timeout(ms);var c=new AbortController();setTimeout(function(){c.abort()},ms);return c.signal}catch(e){return undefined}}
async function kxFetchNode(){
  var skip=Number(sessionStorage.getItem('kn-nh-skip')||0);
  if(!skip||Date.now()-skip>30*60e3){
    try{var r=await fetch(KX.NH+'?format=json',{cache:'no-store',signal:kxTimeout(6000)});if(r.ok){var d=await r.json();
      if(d&&('blockheight' in d))return {src:'nh',ok:d.node_ok!==false&&d.blockheight!=null,height:d.blockheight,headers:d.header_count,verif:d.sync_progress,peers:d.peers,uptime:d.uptime_seconds,
        synced:(d.header_count-d.blockheight)<=1&&d.sync_progress>=99.9,v2:!!d.best_block_hash,peers_summary:d.peers_summary||null,chain_tips:d.chain_tips||null}}}catch(e){}
    try{sessionStorage.setItem('kn-nh-skip',String(Date.now()))}catch(e){}
  }
  var s=await fetch(KX.ST,{cache:'no-store',signal:kxTimeout(6000)});if(!s.ok)throw new Error('http');var j=await s.json();if(!j||j.blocks==null||!Number.isFinite(Number(j.blocks)))throw new Error('invalid_status');
  return {src:'st',ok:true,height:j.blocks,headers:j.headers,verif:j.verificationprogress!=null?Number(j.verificationprogress)*100:null,peers:j.connections,uptime:null,synced:!!j.synced,v2:false,peers_summary:null,chain_tips:null};
}
loadKallubiNode=function(){if(KX.nodeBusy&&KX.nodeP)return KX.nodeP;KX.nodeP=kxLoadNode();return KX.nodeP};
async function kxLoadNode(){
  /* N8: sequence + generation guard - only the newest node request renders, and the card is re-rendered for the
     network that is current when the answer arrives (the Kallubi BSV Node itself is mainnet-only) */
  var seq=KX.nodeSeq=(KX.nodeSeq||0)+1,g=KXL.gen,prev=KX.node,n;KX.nodeBusy=true;
  try{n=await kxFetchNode()}catch(e){n={ok:false,unavailable:true}}
  finally{if(seq===KX.nodeSeq)KX.nodeBusy=false}
  if(seq!==KX.nodeSeq)return;
  KX.node=n;n.at=Date.now();kxRenderNode();if(g===KXL.gen)kxWatchNodeEvent(prev,n);
}
function kxNodeBar(empty,pct){
  var fill=kx$('knFill');if(!fill)return;
  var bar=fill.parentElement;
  fill.style.width=empty?'0':Math.max(1,Math.min(100,pct||0)).toFixed(2)+'%';
  if(bar)bar.classList.toggle('is-empty',!!empty);
}
function kxNodeClearMetrics(){
  ['knHeight','knOf','knPct','knVerif','knRest'].forEach(function(id){kxSet(id,'–')});
  kxSet('knPctLbl',t('nodePctBlocks'));kxSet('knVerifLbl',t('nodePctVerified'));kxSet('knPctHint','');kxSet('knUpdated','');
  var pu=kx$('knPcts');if(pu)pu.removeAttribute('title');
  kxNodeBar(true);
}
function kxRenderNode(){
  var n=KX.node,pill=kx$('kPill');if(!n)return;
  var hpct=n.ok&&n.headers?n.height/n.headers*100:null;
  if(n.unavailable){kxSet('knTitle',lang==='de'?'Node-Status nicht abrufbar':'Node status unavailable');kxSet('knStatus',lang==='de'?'Status unbekannt':'Status unknown');kxSet('knHint',lang==='de'?'Die Statusquelle antwortet nicht. Das ist kein Nachweis, dass die Node offline ist. Explorer-Daten stammen weiterhin aus öffentlichen APIs.':'The status source is not responding. This does not prove the node is offline. Explorer data still comes from public APIs.');kxNodeClearMetrics();['kPeersVal','kUptimeVal'].forEach(function(id){kxSet(id,'–')});return}
  if(!n.ok){kxSet('knTitle',t('nodeTitleOff'));kxSet('knStatus',t('nodeOffline'));kx$('knStatus').className='bad';kxSet('knHint',t('nodeOffHint'));kxNodeClearMetrics();
    var api=!!(KX.blocks&&KX.blocks.length);pill.className='k-pill '+(api?'sync':'bad');kxSet('kPillTxt',api?t('pillOffApi'):t('pillOff'));kxSet('kPillPct',api?t('pillOffApiShort'):t('pillOffShort'));kxHdrPillAria();return}
  kxSet('knTitle',n.synced?t('nodeTitleOk'):t('nodeTitleSync'));
  kxSet('knHeight',kxNum(n.height));kxSet('knOf',tFill('nodeOf',{n:kxNum(n.headers)}));
  var hint=t('nodePctHint');
  kxSet('knPctLbl',t('nodePctBlocks'));kxSet('knVerifLbl',t('nodePctVerified'));kxSet('knPctHint',hint);
  var pcts=kx$('knPcts');if(pcts)pcts.title=hint;
  kxSet('knPct',n.synced?'100 %':kxPct(hpct,1));
  kxSet('knVerif',n.synced?'100 %':(n.verif!=null?kxPct(n.verif,1):'–'));
  kxNodeBar(false,n.synced?100:hpct||0);
  kxSet('knRest',n.synced?t('nodeDone'):tFill('nodeRest',{n:kxNum(Math.max(0,n.headers-n.height))}));
  kxSet('knStatus',tFill('nodePeersOn',{n:n.peers!=null?n.peers:'–'}));kx$('knStatus').className='ok';
  kxSet('knUpdated',tFill('nodeUpdated',{t:new Date(n.at).toLocaleTimeString(localeTag())})+' · '+(n.src==='nh'?t('nodeSrcNh'):t('nodeSrcSt')));
  kxSet('knHint',t('nodeHint'));
  pill.className='k-pill '+(n.synced?'ok':'sync');kxSet('kPillTxt',n.synced?t('pillOk'):tFill('pillSync',{p:kxPct(hpct,1)}));kxSet('kPillPct',n.synced?'100 %':kxPct(hpct,1));kxHdrPillAria();
  /* peers / uptime / tips row */
  var ps=n.peers_summary;
  kxSet('kPeersVal',n.peers!=null?kxNum(n.peers):'–');
  kxSet('kPeersSub',ps?tFill('peersSub',{o:ps.outbound,i:ps.inbound,p:ps.median_ping_ms!=null?kxNum(ps.median_ping_ms)+' ms':'–'}):t('peersOnly'));
  var pv=kx$('kPeersVer');
  if(pv){if(ps&&ps.by_subversion){var bsv=Array.isArray(ps.by_subversion)?ps.by_subversion:Object.keys(ps.by_subversion).map(function(k){return {subversion:k,count:ps.by_subversion[k]}});pv.innerHTML='<div class="k-lbl" style="margin-top:12px">'+escapeHtml(t('peersVer'))+'</div>'+bsv.map(function(o){var k=String(o.subversion),c=Number(o.count)||0,w=ps.total?c/ps.total*100:0;
      return '<div class="k-verbar"><span class="k-vn">'+escapeHtml(k)+'</span><span class="k-vt"><i style="width:'+w.toFixed(1)+'%"></i></span><b>'+c+'</b></div>'}).join('')}
    else pv.innerHTML=''}  /* N2: no "available soon" placeholder */
  kxSet('kUptimeVal',n.uptime!=null?kxDur(n.uptime):'–');kxSet('kUptimeSub',n.uptime!=null?t('uptimeSub'):'');
  var ct=n.chain_tips,tb=kx$('kTips');
  if(ct&&Array.isArray(ct.tips)){kxSet('kTipsVal',kxNum(ct.count));kxSet('kTipsSub',tFill('tipsSub',{n:ct.count}));
    tb.innerHTML='<table class="k-table"><thead><tr><th>'+escapeHtml(t('tipsHeight'))+'</th><th>'+escapeHtml(t('tipsStatus'))+'</th><th class="r">'+escapeHtml(t('tipsBranch'))+'</th></tr></thead><tbody>'+
      ct.tips.slice(0,6).map(function(x){return '<tr><td>'+kxNum(x.height)+'</td><td>'+escapeHtml(String(x.status))+'</td><td class="r">'+kxNum(x.branchlen)+'</td></tr>'}).join('')+'</tbody></table>'}
  else{kxSet('kTipsVal','–');kxSet('kTipsSub','');tb.innerHTML=''}
  /* N2: the public node-health has no chain tips / uptime -> hide those cards instead of "Available soon (node-health v2)" */
  kxG3Show('kTipsVal',!!(ct&&Array.isArray(ct.tips)));kxG3Show('kUptimeVal',n.uptime!=null);
  kxSyncHist(n);
}
function kxG3Show(id,on){var e=kx$(id),c=e&&e.closest('.k-card');if(!c)return;c.classList.toggle('hidden',!on);var g=c.parentNode;if(g&&g.classList){var v=[].filter.call(g.children,function(x){return !x.classList.contains('hidden')}).length;g.classList.toggle('k-n2',v===2);g.classList.toggle('k-n1',v===1)}}
function kxSyncHist(n){
  var KEY='kscan-sync-hist',a=[];try{a=JSON.parse(localStorage.getItem(KEY)||'[]');if(!Array.isArray(a))a=[]}catch(e){a=[]}
  if(n&&n.ok&&isFinite(n.height)&&(!a.length||Date.now()-a[a.length-1][0]>=10*60e3)){a.push([Date.now(),n.height,n.headers,n.verif!=null?Math.round(n.verif*100)/100:null]);if(a.length>200)a=a.slice(-200);try{localStorage.setItem(KEY,JSON.stringify(a))}catch(e){}}
  var el=kx$('chSync');if(!el)return;
  if(a.length<2){el.innerHTML='<div class="k-empty">'+escapeHtml(t('chSyncEmpty'))+'</div>';kxSet('chSyncFrom','');kxSet('chSyncTo','');return}
  el.innerHTML=kxLine(a.map(function(x){return x[1]/x[2]*100}),a.map(function(x){return new Date(x[0]).toLocaleString(localeTag())+' · #'+kxNum(x[1])+' · '+kxPct(x[1]/x[2]*100,2)}),'#f0c14b',140);
  kxSet('chSyncFrom',new Date(a[0][0]).toLocaleString(localeTag(),{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}));kxSet('chSyncTo',new Date(a[a.length-1][0]).toLocaleString(localeTag(),{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}));
}

/* ---------- search: auto-detect ---------- */
function kxKind(v){v=(v||'').trim();if(!v)return '';if(/^\d{1,8}$/.test(v))return t('dHeight');
  if(/^[0-9a-fA-F]{64}$/.test(v))return /^0{8}/.test(v)?t('dBlock'):t('dTx');if(/^[1mn2][1-9A-HJ-NP-Za-km-z]{24,40}$/.test(v))return t('dAddr');return ''}
function kx404(e){return /not found|nicht gefunden|404/i.test(String(e&&e.message))}
detectAndLookup=async function(raw){
  var v=String(raw||'').trim();if(!v)throw new Error(t('errEmpty'));
  if(/^\d+$/.test(v)&&v.length<=8)return lookupBlockByHeight(v);
  if(/^[0-9a-fA-F]{64}$/.test(v)){v=v.toLowerCase();
    if(/^0{8}/.test(v))return lookupBlockByHash(v).catch(function(e){if(kx404(e))return lookupTx(v);throw e});
    return lookupTx(v).catch(function(e){if(kx404(e))return lookupBlockByHash(v);throw e})}
  return lookupAddr(v);
};

/* ---------- panels: watch panel + hide tool panels on lookup ---------- */
var KX_PANELS=['panel-batch','panel-insc','panel-qr','panel-rich','panel-wallet','panel-roadmap','panel-watch','panel-network'];
var kxSetPanelOld=setPanel;
setPanel=function(name){
  kxSetPanelOld(name);
  kx$('panel-watch').classList.toggle('hidden',name!=='watch');
  if(name==='watch'){setUrlParams({tool:'watch'});kxRenderWatch();kxWatchCheck(false)}
  kx$('panel-network').classList.toggle('hidden',name!=='network');
  if(name==='network')kxOpenNetwork();
  var toolNames=['batch','insc','qr','rich','roadmap','wallet'];var tb=kx$('toolsBtn');if(tb)tb.classList.toggle('active',toolNames.indexOf(name)>=0);
  var mb=kx$('moreBtn');if(mb)mb.classList.toggle('active',['network','batch','insc','qr','rich','roadmap'].indexOf(name)>=0);
  kxCloseMenus();window.scrollTo(0,0);
};
var kxShowHomeOld=showHome;showHome=function(c){kxShowHomeOld(c);kx$('panel-watch').classList.add('hidden');kx$('panel-network').classList.add('hidden');var tb=kx$('toolsBtn');if(tb)tb.classList.remove('active');var mb=kx$('moreBtn');if(mb)mb.classList.remove('active')};
var kxSetStatusOld=setStatus;
setStatus=function(text,err){KX_PANELS.forEach(function(id){var e=kx$(id);if(e)e.classList.add('hidden')});
  document.querySelectorAll('#navTabs .tab, #mobileNav .tab').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-panel')==='scan')});
  kxSetStatusOld(text,err)};

/* ---------- detail pages: verify badge + watch buttons ---------- */
var kxRenderBlockOld=renderBlock;
renderBlock=function(block){kxRenderBlockOld(block);kxVerify(block);kxAddWatchBtn('height',String(block.height))};
async function kxVerify(block){
  if(network!=='main'||!block||!isFinite(block.height))return;
  var head=resultEl.querySelector('.head-row h2')||resultEl.querySelector('h2');if(!head)return;
  if(!KX.node&&KX.nodeP){try{await KX.nodeP}catch(e){}}
  var n=KX.node;if(!n||!n.ok)return;
  var span=document.createElement('span');span.className='k-badge';
  if(Number(block.height)>Number(n.height)){span.className+=' wait';span.textContent=tFill('notVerified',{h:kxNum(n.height)});head.appendChild(span);return}
  if(!n.v2)return;
  try{var r=await fetch(KX.NH+'?verify_height='+encodeURIComponent(String(Number(block.height))),{cache:'no-store'});if(!r.ok)return;var j=await r.json();
    if(!j||!/^[0-9a-f]{64}$/.test(String(j.hash))||Number(j.height)!==Number(block.height))return;
    if(!resultEl.contains(head))return;
    if(j.hash===String(block.hash).toLowerCase()){span.className+=' ok';span.textContent=t('verified')}else{span.className+=' bad';span.textContent=t('verifyMismatch')}
    head.appendChild(span)}catch(e){}
}
var kxRenderTxOld=renderTx;renderTx=function(tx,hex){kxRenderTxOld(tx,hex);if(tx&&tx.txid)kxAddWatchBtn('tx',tx.txid)};
var kxRenderAddrOld=renderAddr;renderAddr=function(a,b,h,u,l){kxRenderAddrOld(a,b,h,u,l);kxAddWatchBtn('addr',a)};
function kxAddWatchBtn(type,val){
  var all=resultEl.querySelectorAll('.actions'),acts=all[all.length-1];if(!acts)return;if(type==='height'&&!(KX.chain&&Number(val)>Number(KX.chain.blocks)))return;
  var b=document.createElement('button');b.type='button';b.className='btn btn-ghost';b.textContent=t('watchBtn');
  b.addEventListener('click',function(){var r=kxWatchAdd(type,val,6);b.textContent=r===true?t('watchAdded'):r;b.disabled=true});acts.appendChild(b);
}

/* ---------- watchlist (localStorage only) ---------- */
var KX_W='kscan-watch';
function kxW(){try{var o=JSON.parse(localStorage.getItem(KX_W)||'null');if(o&&Array.isArray(o.items))return o}catch(e){}return {items:[],log:[]}}
function kxWSave(o){try{localStorage.setItem(KX_W,JSON.stringify(o))}catch(e){}}
function kxWatchAdd(type,val,target){
  var o=kxW();val=String(val||'').trim();
  if(type==='addr'&&!/^[1mn2][1-9A-HJ-NP-Za-km-z]{24,40}$/.test(val))return t('watchInvalid');
  if(type==='tx'){val=val.toLowerCase();if(!/^[0-9a-f]{64}$/.test(val))return t('watchInvalid')}
  if(type==='height'&&!/^\d{1,8}$/.test(val))return t('watchInvalid');
  if(type==='node')val='kallubi-svnode';
  if(o.items.length>=25)return t('watchFull');
  if(o.items.some(function(x){return x.type===type&&x.v===val&&x.net===network}))return t('watchAdded');
  o.items.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),type:type,v:val,net:type==='node'?'main':network,target:Number(target)||6,st:{},done:false});
  kxWSave(o);kxRenderWatch();return true;
}
function kxEvent(msg){
  var o=kxW();o.log=(o.log||[]);o.log.unshift([Date.now(),msg]);o.log=o.log.slice(0,20);kxWSave(o);
  var tEl=kx$('kToast');tEl.textContent=msg;tEl.classList.remove('hidden');clearTimeout(KX.toastT);KX.toastT=setTimeout(function(){tEl.classList.add('hidden')},8000);
  try{if(localStorage.getItem('kscan-notif')==='1'&&'Notification' in window&&Notification.permission==='granted')new Notification('Kallubi Explorer',{body:msg,icon:'icon-192.png',tag:'kallubi'})}catch(e){}
  kxRenderWatch();
}
function kxApi(net){return 'https://api.whatsonchain.com/v1/bsv/'+net}
async function kxWatchCheck(force){
  var o=kxW();if(!o.items.length)return;var tipCache={};
  for(var i=0;i<o.items.length;i++){var it=o.items[i];if(it.done||it.type==='node')continue;
    try{
      if(it.type==='addr'){var r=await fetch(kxApi(it.net)+'/address/'+encodeURIComponent(it.v)+'/balance');if(!r.ok)continue;var b=await r.json();var tot=(Number(b.confirmed)||0)+(Number(b.unconfirmed)||0);
        if(it.st.bal!=null&&it.st.bal!==tot)kxEvent(tFill('evAddr',{a:short(it.v,6),f:satToBsv(it.st.bal),t:satToBsv(tot)}));it.st.bal=tot}
      else if(it.type==='tx'){var r2=await fetch(kxApi(it.net)+'/tx/'+it.v);if(!r2.ok)continue;var tx=await r2.json();var c=Number(tx.confirmations)||0;it.st.conf=c;
        if(c>=it.target){it.done=true;kxEvent(tFill('evTx',{id:short(it.v,6),n:c}))}}
      else if(it.type==='height'){if(tipCache[it.net]==null){var r3=await fetch(kxApi(it.net)+'/chain/info');if(!r3.ok)continue;tipCache[it.net]=Number((await r3.json()).blocks)}
        it.st.tip=tipCache[it.net];if(it.st.tip>=Number(it.v)){it.done=true;kxEvent(tFill('evHeight',{h:kxNum(it.v)}))}}
      it.st.at=Date.now();
    }catch(e){}
    var cur=kxW();var idx=cur.items.findIndex(function(x){return x.id===it.id});if(idx>=0){cur.items[idx]=it;kxWSave(cur)}
  }
  kxRenderWatch();
}
function kxWatchNodeEvent(prev,n){
  var o=kxW();var it=o.items.find(function(x){return x.type==='node'});if(!it||!n||n.unavailable)return;
  var s=!n.ok?'off':(n.synced?'synced':'sync');var last=it.st.s;it.st.s=s;it.st.at=Date.now();
  var cur=kxW();var idx=cur.items.findIndex(function(x){return x.id===it.id});if(idx>=0){cur.items[idx]=it;kxWSave(cur)}
  if(last&&last!==s){if(s==='off')kxEvent(t('evOff'));else if(s==='synced')kxEvent(t('evSynced'));else if(last==='off')kxEvent(t('evOn'))}
  kxRenderWatch();
}
function kxRenderWatch(){
  var box=kx$('watchList');if(!box)return;var o=kxW();
  if(!o.items.length)box.innerHTML='<div class="k-empty">'+escapeHtml(t('watchEmpty'))+'</div>';
  else box.innerHTML=o.items.map(function(it){var st='',lab={addr:t('watchAddr'),tx:t('watchTx'),height:t('watchHeight'),node:t('watchNode')}[it.type];
    if(it.done)st=t('wsDone');else if(it.type==='addr')st=it.st.bal!=null?tFill('wsBal',{b:satToBsv(it.st.bal)}):t('wsWaiting');
    else if(it.type==='tx')st=tFill('wsConf',{n:it.st.conf!=null?it.st.conf:'–',m:it.target});
    else if(it.type==='height')st=tFill('wsHeight',{h:it.st.tip!=null?kxNum(it.st.tip):'–',m:kxNum(it.v)});
    else st=tFill('wsNode',{s:it.st.s||'–'});
    if(it.st.at)st+=' · '+tFill('watchLast',{t:kxTime(it.st.at)});
    return '<div class="k-witem'+(it.done?' done':'')+'"><span class="k-wt">'+escapeHtml(lab)+(it.net==='test'?' · testnet':'')+'</span><span class="k-wv" title="'+escapeHtml(it.v)+'">'+escapeHtml(it.type==='node'?'Kallubi BSV Node':it.v)+'</span><span class="k-ws">'+escapeHtml(st)+'</span><button type="button" class="btn btn-ghost btn-sm" data-wdel="'+escapeHtml(it.id)+'">'+escapeHtml(t('watchRemove'))+'</button></div>'}).join('');
  box.querySelectorAll('[data-wdel]').forEach(function(b){b.addEventListener('click',function(){var o2=kxW();o2.items=o2.items.filter(function(x){return x.id!==b.getAttribute('data-wdel')});kxWSave(o2);kxRenderWatch()})});
  var lg=kx$('watchLog');if(lg)lg.innerHTML=(o.log||[]).length?'<div class="k-lbl">'+escapeHtml(t('watchLog'))+'</div>'+o.log.map(function(x){return '<div><span class="muted">'+escapeHtml(new Date(x[0]).toLocaleString(localeTag()))+'</span> · '+escapeHtml(x[1])+'</div>'}).join(''):'';
  kxNotifState();
}
function kxNotifState(){var b=kx$('watchNotifBtn');if(!b)return;
  if(!('Notification' in window)){b.textContent=t('watchNotifNA');b.disabled=true;return}
  if(Notification.permission==='denied'){b.textContent=t('watchNotifDenied');b.disabled=true;return}
  var on=Notification.permission==='granted'&&localStorage.getItem('kscan-notif')==='1';b.textContent=on?t('watchNotifOn'):t('watchNotif');b.disabled=on}
function kxInitWatchUi(){
  var typ=kx$('watchType'),val=kx$('watchVal'),conf=kx$('watchConfSel');
  function sync(){val.disabled=typ.value==='node';conf.disabled=typ.value!=='tx';val.placeholder=typ.value==='height'?'973500':(typ.value==='tx'?'TXID':(typ.value==='addr'?'1…':''))}
  typ.addEventListener('change',sync);sync();
  kx$('watchForm').addEventListener('submit',function(e){e.preventDefault();var r=kxWatchAdd(typ.value,val.value,conf.value);
    kxSet('watchMsg',r===true?t('watchAdded'):r);if(r===true){val.value='';kxWatchCheck(false)}});
  kx$('watchNotifBtn').addEventListener('click',function(){if(!('Notification' in window))return;
    Notification.requestPermission().then(function(p){if(p==='granted')localStorage.setItem('kscan-notif','1');kxNotifState()})});
  kx$('watchCheckBtn').addEventListener('click',function(){kxWatchCheck(true)});
  kx$('watchDelAll').addEventListener('click',function(){if(!confirm(t('watchConfirmDel')))return;
    ['kscan-watch','kscan-fav','kscan-recent','kscan-bal','kscan-sync-hist','kscan-px-usd','kscan-px-cg','kscan-notif'].forEach(function(k){localStorage.removeItem(k)});
    kxRenderWatch();renderFavs();renderRecent();kxSyncHist(null)});
  kx$('chSyncClear').addEventListener('click',function(){localStorage.removeItem('kscan-sync-hist');kxSyncHist(null)});
}

/* ---------- navigation: tools dropdown (desktop) + more sheet (mobile) ---------- */
function kxCloseMenus(){var a=kx$('toolsMenu'),b=kx$('moreSheet');if(a)a.classList.add('hidden');if(b)b.classList.add('hidden');var tb=kx$('toolsBtn');if(tb)tb.setAttribute('aria-expanded','false');var mb=kx$('moreBtn');if(mb)mb.setAttribute('aria-expanded','false')}
function kxInitNav(){
  var tb=kx$('toolsBtn'),tm=kx$('toolsMenu'),mb=kx$('moreBtn'),ms=kx$('moreSheet');
  tb.addEventListener('click',function(e){e.stopPropagation();var open=tm.classList.contains('hidden');kxCloseMenus();if(open){tm.classList.remove('hidden');tb.setAttribute('aria-expanded','true')}});
  mb.addEventListener('click',function(e){e.stopPropagation();var open=ms.classList.contains('hidden');kxCloseMenus();if(open){ms.classList.remove('hidden');mb.setAttribute('aria-expanded','true')}});
  document.addEventListener('click',function(e){if(!tm.contains(e.target)&&!ms.contains(e.target))kxCloseMenus()});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')kxCloseMenus()});
  q.addEventListener('input',function(){kxSet('qType',kxKind(q.value))});
}

/* ---------- Phase 1b: header cluster accessibility (labels follow language, theme and network) ---------- */
function kxHdrPillAria(){var p=kx$('kPill');if(!p)return;var l=(kx$('kPillTxt')||{}).textContent||'';p.setAttribute('aria-label',l+' · '+t('hdrNodeStatus'));p.title=l}
function kxHdrAria(){
  var g=kx$('hdrSettings');if(g)g.setAttribute('aria-label',t('hdrSettings'));
  var lb=kx$('langBtn');if(lb){lb.setAttribute('aria-label',t('hdrLang'));lb.title=t('hdrLang')}
  var nb=kx$('netBtn');if(nb){var s=tFill('hdrNet',{cur:network==='test'?t('testnet'):t('mainnet'),next:network==='test'?t('mainnet'):t('testnet')});nb.setAttribute('aria-label',s);nb.title=s;nb.setAttribute('data-short',network==='test'?'Test':'Main')}
  var tb=kx$('themeBtn');if(tb){var d=document.documentElement.getAttribute('data-theme')==='dark';var s2=d?t('hdrThemeLight'):t('hdrThemeDark');tb.setAttribute('aria-label',s2);tb.title=s2}
  kxHdrPillAria();
}
['langBtn','netBtn','themeBtn'].forEach(function(id){var b=kx$(id);if(b)b.addEventListener('click',function(){kxHdrAria()})});
/* ---------- language wrapper ---------- */
var kxApplyLangOld=applyLang;
applyLang=function(){
  kxApplyLangOld();
  document.querySelectorAll('[data-i18n]').forEach(function(el){el.textContent=t(el.getAttribute('data-i18n'))});
  kxSet('netTitle',tFill('netTitle',{net:network==='test'?'Testnet':'Mainnet'}));
  var rs=kx$('roadmapStatus');if(rs)rs.textContent=t('rmStatus');var rm=kx$('roadmapMeta');if(rm)rm.textContent=t('rmMeta');var rn=kx$('roadmapNote');if(rn)rn.textContent=t('rmNote');
  function it(ico,k){return '<li><span class="rm-ico" aria-hidden="true">'+ico+'</span><span class="rm-body"><span class="rm-title">'+escapeHtml(t(k+'t'))+'</span><span class="rm-desc">'+escapeHtml(t(k+'d'))+'</span></span></li>'}
  function grp(k,h){return '<div class="rm-group"><div class="rm-group-title">'+escapeHtml(t(k))+'</div><ul>'+h+'</ul></div>'}
  var d=kx$('rmListDone');if(d)d.innerHTML=grp('rkGrpProj',it('✓','rkD1')+it('✓','rkD2')+it('✓','rkD3')+it('✓','rkD4')+it('✓','rkN1'))+
    grp('rkGrpExplorer',it('✓','rmD1')+it('✓','rmD2')+it('✓','rmD3')+it('✓','rmD4')+it('✓','rmD5')+it('✓','rmD6')+it('✓','rkD7')+it('✓','rkA1'))+
    grp('rkGrpWallet',it('✓','rmD8')+it('✓','rmD9')+it('✓','rmD10')+it('✓','rmD11'));
  var nx=kx$('rmListNext');if(nx)nx.innerHTML=grp('rkGrpNow',it('⚡','rkN2')+it('⚡','rkN4'))+grp('rkGrpAfter',it('→','rkA3'))+grp('rkGrpAfterLaunch',it('→','rkA4')+it('→','rkA5')+it('→','rkA6'));
  /* rkL3 LoRa, rkL4 Teranode, rkL5 expanded AI: not shown until funding is in place */
  var lt=kx$('rmListLater');if(lt)lt.innerHTML='<ul>'+it('⏱','rkA2')+it('⏱','rkL2')+'</ul>';
  if(KX.node)kxRenderNode();if(KX.px){kxRenderEur();kxRenderUsd();kxRenderRichSrc()}if(KX.blocks&&KX.blocks.length)kxRenderBlockStats();kxRenderMempool();kxRenderWatch();
  kxSet('qType',kxKind(q.value));
  kxHdrAria();
};
/* ===================== phase1c9 · AI explorer assistant „Kallubi“ – own tab (free only, 5 questions per day; the paid tier was removed on 07.11.2026) =====================
   Calls only the own same-origin endpoint POST /api/ai. No API key in the browser,
   nothing stored locally, answers are inserted as text (never as HTML). */
Object.assign(I18N.en,{
  aiExplain:'🤖 Kallubi explains',aiExplainTitle:'Kallubi says',aiBadge:'Generated by the assistant, may contain mistakes',
  aiLoading:'Kallubi is thinking …',aiAskTitle:'Ask Kallubi',aiAskBtn:'Ask',aiAskPh:'e.g. What is an OP_RETURN output?',
  aiAskIntro:'Your assistant for Bitcoin SV – explains the basics and real transactions in plain words.',aiModeAsk:'💬 Ask a question',aiModeTx:'🔎 Explain a transaction',aiWelcome:'Hi, I’m Kallubi 👋 Ask me anything about BSV – UTXOs, fees, OP_RETURN, Teranode – or switch to “Explain a transaction” and paste a TXID.',aiTxEx:'Insert example (block 700,000)',aiTxUser:'Explain this transaction: {id}',
  tabKallubi:'Kallubi',aiExLbl:'Example questions',aiEx:['What is a UTXO?','How high are the fees on BSV?','What is OP_RETURN?','What is Teranode?','What is the difference between a transaction and a block?','How many satoshis are in 1 BSV?'],
  aiTxPTitle:'Have a transaction explained',aiTxPIntro:'Mainnet TXID or block explorer link – Kallubi fetches the public data.',aiTxPPh:'Paste TXID (64 hex characters) …',
  aiTeaserTitle:'🤖 Ask Kallubi',aiTeaserSub:'The explorer assistant: questions about BSV and transactions explained in plain words.',aiTeaserBtn:'Open Kallubi →',
  aiMeta:'Model: Llama 3.3 70B via Cloudflare Workers AI',aiQuota:'✓ {n} of {m} free questions left today',aiQuotaZero:'0 of {m} free questions left today – more tomorrow',aiCached:'from cache, does not count',aiErrBot:'The bot check did not work this time.',aiTsTimeout:'The bot check took too long.',aiTsHint:'Quick check: please confirm below that you are human.',aiRetry:'Try again',
  aiErrLimitV:'You have used all free questions for today. Please try again tomorrow.',aiErrLimitG:'Kallubi has reached its daily limit for all visitors. Please try again tomorrow.',
  aiErrTxid:'Invalid transaction ID.',aiErrNotFound:'Transaction not found on mainnet.',aiErrShort:'Please enter a longer question.',aiErrLong:'Question too long (max. 300 characters).',
  aiErrOff:'Kallubi is not available right now.',aiErrGeneric:'Kallubi could not answer right now. Please try again later.',aiMainnetOnly:'Assistant explanations are only available on mainnet.'
});
Object.assign(I18N.de,{
  aiExplain:'🤖 Kallubi erklärt',aiExplainTitle:'Kallubi sagt',aiBadge:'Vom Assistenten erstellt, kann Fehler enthalten',
  aiLoading:'Kallubi denkt nach …',aiAskTitle:'Frag Kallubi',aiAskBtn:'Fragen',aiAskPh:'z. B. Was ist ein OP_RETURN-Ausgang?',
  aiAskIntro:'Dein Assistent für Bitcoin SV – erklärt Grundlagen und echte Transaktionen in einfachen Worten.',aiModeAsk:'💬 Frage stellen',aiModeTx:'🔎 Transaktion erklären',aiWelcome:'Hi, ich bin Kallubi 👋 Frag mich alles zu BSV – UTXO, Gebühren, OP_RETURN, Teranode – oder wechsle zu „Transaktion erklären“ und füge eine TXID ein.',aiTxEx:'Beispiel einfügen (Block 700.000)',aiTxUser:'Erkläre diese Transaktion: {id}',
  tabKallubi:'Kallubi',aiExLbl:'Beispielfragen',aiEx:['Was ist ein UTXO?','Wie hoch sind die Gebühren bei BSV?','Was ist OP_RETURN?','Was ist Teranode?','Was ist der Unterschied zwischen einer Transaktion und einem Block?','Wie viele Satoshi hat 1 BSV?'],
  aiTxPTitle:'Transaktion erklären lassen',aiTxPIntro:'Mainnet-TXID oder Block-Explorer-Link – Kallubi holt die öffentlichen Daten.',aiTxPPh:'TXID einfügen (64 Hex-Zeichen) …',
  aiTeaserTitle:'🤖 Frag Kallubi',aiTeaserSub:'Der Explorer-Assistent: Fragen zu BSV und Transaktionen in einfachen Worten erklärt.',aiTeaserBtn:'Zu Kallubi →',
  aiMeta:'Modell: Llama 3.3 70B über Cloudflare Workers AI',aiQuota:'✓ {n} von {m} Fragen heute frei',aiQuotaZero:'0 von {m} Fragen heute frei – morgen geht’s weiter',aiCached:'aus dem Zwischenspeicher, zählt nicht',aiErrBot:'Die Bot-Prüfung hat diesmal nicht geklappt.',aiTsTimeout:'Die Bot-Prüfung hat zu lange gedauert.',aiTsHint:'Kurze Prüfung: Bitte unten bestätigen, dass du ein Mensch bist.',aiRetry:'Erneut versuchen',
  aiErrLimitV:'Deine freien Fragen für heute sind aufgebraucht. Bitte morgen wieder versuchen.',aiErrLimitG:'Kallubi hat sein Tageslimit für alle Besucher erreicht. Bitte morgen wieder versuchen.',
  aiErrTxid:'Ungültige Transaktions-ID.',aiErrNotFound:'Transaktion im Mainnet nicht gefunden.',aiErrShort:'Bitte eine etwas längere Frage eingeben.',aiErrLong:'Frage zu lang (max. 300 Zeichen).',
  aiErrOff:'Kallubi ist gerade nicht verfügbar.',aiErrGeneric:'Kallubi konnte gerade nicht antworten. Bitte später erneut versuchen.',aiMainnetOnly:'Erklärungen des Assistenten gibt es nur im Mainnet.'
});
var KX_AI_ERR={limit_visitor:'aiErrLimitV',limit_global_free:'aiErrLimitG',limit_global:'aiErrLimitG',bad_txid:'aiErrTxid',tx_not_found:'aiErrNotFound',question_too_short:'aiErrShort',question_too_long:'aiErrLong',ai_not_configured:'aiErrOff',limit_store_missing:'aiErrOff',turnstile_required:'aiErrBot',turnstile_failed:'aiErrBot'};
var KX_AI={limit:null,remaining:null,ts:null,enabled:true};
/* Kallubi Assistant is free only (5 questions per day). The former paid tier was removed on 07.11.2026;
   a leftover credit token from it is deleted from this browser. */
try{localStorage.removeItem('kxAiCt')}catch(e){}

/* Cloudflare Turnstile: loaded only after a click on an AI button and only if the server reports a site key */
var KXT={loading:null,TIMEOUT_MS:120000};
function kxTsLoad(){if(window.turnstile)return Promise.resolve();if(KXT.loading)return KXT.loading;
  KXT.loading=new Promise(function(ok,no){var sc=document.createElement('script');sc.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';sc.async=true;sc.onload=function(){ok()};sc.onerror=function(){KXT.loading=null;no(new Error('ts'))};document.head.appendChild(sc)});return KXT.loading}
/* box = inline container inside the card (explain card / ask card); out = answer area for the hint text.
   Resolves {tk:'...'} or {err:'timeout'|'error'}. One widget per box, reset for each new request. */
function kxAiToken(box,out){if(!KX_AI.ts)return Promise.resolve({tk:''});
  return kxTsLoad().then(function(){return new Promise(function(resolve){
    var tm=null,done=function(v){var r=box._kxRes;box._kxRes=null;if(tm)clearTimeout(tm);if(r){box.classList.add('hidden');r(v)}};box._kxRes=resolve;
    box.classList.remove('hidden');
    if(box._kxId==null){box._kxId=window.turnstile.render(box,{sitekey:KX_AI.ts,execution:'execute',appearance:'interaction-only',language:lang==='de'?'de':'en',
      callback:function(tk){done({tk:tk})},'error-callback':function(){done({err:'error'});return true},'expired-callback':function(){},'timeout-callback':function(){done({err:'timeout'})},
      'before-interactive-callback':function(){if(out&&box._kxRes){out.classList.remove('err');out.textContent=t('aiTsHint')}},
      'after-interactive-callback':function(){if(out&&box._kxRes)out.textContent=t('aiLoading')}})}
    else{window.turnstile.reset(box._kxId)}
    window.turnstile.execute(box._kxId);tm=setTimeout(function(){done({err:'timeout'})},KXT.TIMEOUT_MS)})}).catch(function(){box.classList.add('hidden');return {err:'error'}})}
function kxAiQuotaText(){if(KX_AI.limit==null||KX_AI.remaining==null)return '';return KX_AI.remaining>0?tFill('aiQuota',{n:KX_AI.remaining,m:KX_AI.limit}):tFill('aiQuotaZero',{m:KX_AI.limit})}
function kxAiQuotaPaint(){var e=kx$('aiAskQuota');if(e){var q=kxAiQuotaText();e.textContent=q;e.classList.toggle('hidden',!q);e.classList.toggle('zero',KX_AI.remaining===0)}}
async function kxAiQuota(){try{var r=await fetch('/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'quota',lang:lang==='de'?'de':'en'}),cache:'no-store',credentials:'same-origin'});var j=await r.json();
  if(j&&j.ok){KX_AI.limit=j.limit;KX_AI.remaining=j.remaining;KX_AI.ts=j.turnstile_sitekey||null;KX_AI.enabled=!!j.enabled;kxAiQuotaPaint()}}catch(e){}}
async function kxAiCall(payload,box,out){
  var r,j=null;
  if(KX_AI.limit==null)await kxAiQuota();
  if(KX_AI.ts){var tr=await kxAiToken(box,out);if(!tr.tk)return {ok:false,retry:true,msg:t(tr.err==='timeout'?'aiTsTimeout':'aiErrBot')};payload.ts=tr.tk}
  try{r=await fetch('/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',credentials:'same-origin'});}catch(e){return {ok:false,msg:t('aiErrGeneric')}}
  try{j=await r.json()}catch(e){}
  if(j&&typeof j.limit==='number')KX_AI.limit=j.limit;
  if(j&&typeof j.remaining==='number')KX_AI.remaining=j.remaining;
  if(j&&j.error==='limit_visitor')KX_AI.remaining=0;
  kxAiQuotaPaint();
  if(r.ok&&j&&j.ok&&typeof j.answer==='string')return {ok:true,answer:j.answer,cached:!!j.cached};
  var code=j&&j.error;return {ok:false,retry:code==='turnstile_failed'||code==='turnstile_required',msg:t(KX_AI_ERR[code]||'aiErrGeneric')};
}
function kxAiShow(out,meta,res,noQ,again){
  out.classList.remove('hidden');out.classList.toggle('err',!res.ok);out.textContent=res.ok?res.answer:res.msg;
  if(!res.ok&&res.retry&&again){var rb=document.createElement('button');rb.type='button';rb.className='btn k-ai-retry';rb.textContent=t('aiRetry');rb.addEventListener('click',function(){again()});out.appendChild(document.createTextNode(' '));out.appendChild(rb)}
  if(meta){var q=noQ?'':kxAiQuotaText();if(res.ok){meta.textContent=t('aiMeta')+(res.cached?' · '+t('aiCached'):'')+(q?' · '+q:'');meta.classList.remove('hidden')}else if(q){meta.textContent=q;meta.classList.remove('hidden')}else meta.classList.add('hidden')}
}
var kxRenderTxAiOld=renderTx;renderTx=function(tx,hex){kxRenderTxAiOld(tx,hex);try{kxAiAddExplain(tx)}catch(e){}};
function kxAiAddExplain(tx){
  var id=tx&&(tx.txid||tx.hash);if(!id||!/^[0-9a-fA-F]{64}$/.test(id))return;
  var all=resultEl.querySelectorAll('.actions'),acts=all[all.length-1];if(!acts)return;
  var card=document.createElement('div');card.className='card k-ai-card hidden';card.id='aiTxCard';
  var h=document.createElement('h2');var ht=document.createElement('span');ht.textContent=t('aiExplainTitle');var bd=document.createElement('span');bd.className='k-ai-badge';bd.textContent=t('aiBadge');h.appendChild(ht);h.appendChild(bd);
  var ts=document.createElement('div');ts.className='k-ai-ts hidden';
  var out=document.createElement('div');out.className='k-ai-out';var meta=document.createElement('div');meta.className='k-ai-meta hidden';
  card.appendChild(h);card.appendChild(out);card.appendChild(ts);card.appendChild(meta);acts.parentNode.insertBefore(card,acts);
  var b=document.createElement('button');b.type='button';b.className='btn btn-primary';b.id='aiExplainBtn';b.textContent=t('aiExplain');
  acts.insertBefore(b,acts.firstChild);
  var run=async function(){
    card.classList.remove('hidden');
    if(network!=='main'){kxAiShow(out,meta,{ok:false,msg:t('aiMainnetOnly')});return}
    b.disabled=true;b.classList.add('k-ai-busy');out.classList.remove('err');out.textContent=t('aiLoading');meta.classList.add('hidden');
    var res=await kxAiCall({mode:'explain-tx',txid:String(id).toLowerCase(),lang:lang==='de'?'de':'en'},ts,out);
    kxAiShow(out,meta,res,false,run);b.disabled=false;b.classList.remove('k-ai-busy');
  };
  b.addEventListener('click',run);
}
function kxAiLang(){
  kxSet('aiAskTitle',t('aiAskTitle'));kxSet('aiAskBadge',t('aiBadge'));kxSet('aiAskIntro',t('aiAskIntro'));kxSet('aiAskBtnTxt',t('aiAskBtn'));kxSet('aiTxPBtnTxt',t('aiExplain'));
  kxSet('aiModeAsk',t('aiModeAsk'));kxSet('aiModeTx',t('aiModeTx'));kxSet('aiWelcome',t('aiWelcome'));kxSet('aiTxPIntro',t('aiTxPIntro'));kxSet('aiTxEx',t('aiTxEx'));
  var i=kx$('aiAskInput');if(i){i.placeholder=t('aiAskPh');i.setAttribute('aria-label',t('aiAskTitle'))}
  var sb=kx$('aiAskBtn');if(sb)sb.setAttribute('aria-label',t('aiAskBtn'));var tb=kx$('aiTxPBtn');if(tb)tb.setAttribute('aria-label',t('aiExplain'));
  kxSet('aiExLbl',t('aiExLbl'));var ex=kx$('aiExList');if(ex){ex.textContent='';(I18N[lang==='de'?'de':'en'].aiEx||[]).forEach(function(q){var c=document.createElement('button');c.type='button';c.className='chip';c.textContent=q;
    c.addEventListener('click',function(){var inp=kx$('aiAskInput'),f=kx$('aiAskForm');if(!inp||!f||kx$('aiAskBtn').disabled)return;kcMode('ask');inp.value=q;inp.dispatchEvent(new Event('input'));if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true}))});ex.appendChild(c)})}
  var ti=kx$('aiTxPInput');if(ti){ti.placeholder=t('aiTxPPh');ti.setAttribute('aria-label',t('aiTxPTitle'))}
  try{kxAiQuotaPaint();kcRelang()}catch(e){}
  kxSet('aiTeaserTitle',t('aiTeaserTitle'));kxSet('aiTeaserSub',t('aiTeaserSub'));kxSet('aiTeaserBtn',t('aiTeaserBtn'));
}
/* ----- phase1c8: chat UI (bubbles are built with textContent only, never innerHTML) ----- */
var KC={mode:'ask',ex:'f130c10b8764b58baa86eb457d8d23a4a213e8fc251966200f81de5753a1ca95'};
function kcLogo(){var l=document.querySelector('.k-logo');return l&&l.src?l.src:''}
function kcRM(){try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}}
function kcScroll(el){try{el.scrollIntoView({block:'nearest',behavior:kcRM()?'auto':'smooth'})}catch(e){}}
function kcMsg(role,text){var c=kx$('aiChat'),m=document.createElement('div');m.className='kc-msg kc-'+role;
  if(role==='bot'){var a=document.createElement('img');a.className='kc-av';a.alt='';a.width=30;a.height=30;a.src=kcLogo();m.appendChild(a)}
  var b=document.createElement('div');b.className='kc-bubble';var s=document.createElement('span');s.className='kc-text';s.textContent=text||'';b.appendChild(s);m.appendChild(b);c.appendChild(m);kcScroll(m);return m}
function kcTyping(){var m=kcMsg('bot',''),b=m.querySelector('.kc-bubble');m.classList.add('kc-typing');b.textContent='';
  var d=document.createElement('span');d.className='kc-dots';d.setAttribute('aria-hidden','true');for(var k=0;k<3;k++)d.appendChild(document.createElement('i'));
  var s=document.createElement('span');s.className='kc-text kc-typing-txt';s.textContent=t('aiLoading');b.appendChild(d);b.appendChild(s);return m}
function kcResult(m,res,again){m.classList.remove('kc-typing');m.classList.toggle('err',!res.ok);var b=m.querySelector('.kc-bubble');b.textContent='';
  var s=document.createElement('span');s.className='kc-text';s.textContent=res.ok?res.answer:res.msg;b.appendChild(s);
  if(res.ok){var me=document.createElement('span');me.className='kc-meta';me._kxQ={cached:!!res.cached,r:KX_AI.remaining,l:KX_AI.limit};kcMeta(me);b.appendChild(me)}
  else if(res.retry&&again){var rb=document.createElement('button');rb.type='button';rb.className='btn k-ai-retry';rb.textContent=t('aiRetry');rb.addEventListener('click',function(){m.remove();again()});b.appendChild(document.createElement('br'));b.appendChild(rb)}
  m.style.animation='none';void m.offsetWidth;m.style.animation='';kcScroll(m)}
function kcMeta(me){var s=me._kxQ,q='';if(s&&s.l!=null&&s.r!=null){q=s.r>0?tFill('aiQuota',{n:s.r,m:s.l}):tFill('aiQuotaZero',{m:s.l})}
  me.textContent=t('aiMeta')+(s&&s.cached?' · '+t('aiCached'):'')+(q?' · '+q:'')}
function kcRelang(){document.querySelectorAll('#aiChat .kc-meta').forEach(function(me){if(me._kxQ)kcMeta(me)});
  document.querySelectorAll('#aiChat .kc-user').forEach(function(m){if(m._kxTx){var s=m.querySelector('.kc-text');if(s)s.textContent=tFill('aiTxUser',{id:m._kxTx.slice(0,10)+'…'+m._kxTx.slice(-6)})}})}
function kcMode(md){KC.mode=md;var ask=md==='ask';
  var ma=kx$('aiModeAsk'),mt=kx$('aiModeTx');if(!ma)return;ma.classList.toggle('active',ask);mt.classList.toggle('active',!ask);ma.setAttribute('aria-selected',String(ask));mt.setAttribute('aria-selected',String(!ask));
  kx$('aiAskForm').classList.toggle('hidden',!ask);kx$('aiTxPForm').classList.toggle('hidden',ask);kx$('aiTxPIntro').classList.toggle('hidden',ask);kx$('aiTxEx').classList.toggle('hidden',ask)}
function kcBusy(on){['aiAskBtn','aiTxPBtn'].forEach(function(id){var e=kx$(id);if(e)e.disabled=on});['aiAskForm','aiTxPForm'].forEach(function(id){var e=kx$(id);if(e)e.classList.toggle('kc-busy',on)})}
/* TXID explain = second mode of the Kallubi chat */
function kxAiInitTxPanel(){
  var f=kx$('aiTxPForm'),i=kx$('aiTxPInput'),ts=kx$('aiAskTs');if(!f)return;
  var go=async function(id){var m=kcTyping();kcBusy(true);
    var res=await kxAiCall({mode:'explain-tx',txid:id,lang:lang==='de'?'de':'en'},ts,m.querySelector('.kc-text'));
    kcResult(m,res,function(){go(id)});kcBusy(false)};
  var run=function(){var raw=String(i.value||'').trim(),mm=raw.match(/[0-9a-fA-F]{64}/);
    if(!mm){if(raw)kcMsg('user',raw.slice(0,80));kcResult(kcMsg('bot',''),{ok:false,msg:t('aiErrTxid')});return}
    var id=mm[0].toLowerCase(),um=kcMsg('user',tFill('aiTxUser',{id:id.slice(0,10)+'…'+id.slice(-6)}));um._kxTx=id;i.value='';
    if(network!=='main'){kcResult(kcMsg('bot',''),{ok:false,msg:t('aiMainnetOnly')});return}
    go(id)};
  f.addEventListener('submit',function(e){e.preventDefault();if(!kx$('aiTxPBtn').disabled)run()});
  kx$('aiTxEx').addEventListener('click',function(){i.value=KC.ex;i.focus()});
  kx$('aiModeAsk').addEventListener('click',function(){kcMode('ask');kx$('aiAskInput').focus()});
  kx$('aiModeTx').addEventListener('click',function(){kcMode('tx');i.focus()});
  var lg=kcLogo();if(lg){kx$('aiHeroLogo').src=lg;document.querySelectorAll('#aiChat .kc-av').forEach(function(a){a.src=lg})}
}
/* Kallubi tab = SPA panel like Watchlist/Roadmap (?tool=kallubi) */
if(typeof KX_PANELS!=='undefined')KX_PANELS.push('panel-kallubi');
var kxSetPanelAiOld=setPanel;setPanel=function(name){kxSetPanelAiOld(name);var pk=kx$('panel-kallubi');if(pk)pk.classList.toggle('hidden',name!=='kallubi');
  if(name==='kallubi'){setUrlParams({tool:'kallubi'});if(KX_AI.limit==null)kxAiQuota()}};
var kxShowHomeAiOld=showHome;showHome=function(c){kxShowHomeAiOld(c);var pk=kx$('panel-kallubi');if(pk)pk.classList.add('hidden')};
function kxAiInitAsk(){
  var f=kx$('aiAskForm'),i=kx$('aiAskInput'),b=kx$('aiAskBtn'),cnt=kx$('aiAskCnt'),ts=kx$('aiAskTs');if(!f)return;
  var grow=function(){i.style.height='auto';i.style.height=Math.min(i.scrollHeight,152)+'px'};
  i.addEventListener('input',function(){cnt.textContent=i.value.length+' / 300';grow()});
  i.addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!b.disabled)run()}});
  var go=async function(qv){var m=kcTyping();kcBusy(true);
    var res=await kxAiCall({mode:'ask',question:qv,lang:lang==='de'?'de':'en'},ts,m.querySelector('.kc-text'));
    kcResult(m,res,function(){go(qv)});kcBusy(false)};
  var run=function(){var qv=i.value.trim();
    if(qv.length<3){kcResult(kcMsg('bot',''),{ok:false,msg:t('aiErrShort')});return}
    if(qv.length>300){kcResult(kcMsg('bot',''),{ok:false,msg:t('aiErrLong')});return}
    kcMsg('user',qv);i.value='';cnt.textContent='0 / 300';grow();go(qv)};
  f.addEventListener('submit',function(e){e.preventDefault();if(!b.disabled)run()});
}
var kxApplyLangAiOld=applyLang;applyLang=function(){kxApplyLangAiOld();try{kxAiLang()}catch(e){}};
kxAiInitAsk();kxAiInitTxPanel();
(function(){var tb=kx$('aiTeaserBtn');if(tb)tb.addEventListener('click',function(){setPanel('kallubi')})})();
setTimeout(kxAiQuota,1200);
/* ---------- phase1c10: Pay Button tab (generator + demo; widget loaded lazily from /button.js) ---------- */
var KX_PB={init:false,loading:false,timer:0,DEMO:'1111111111111111111114oLvT2',SRC:'https://pay.kallubi-bsv-explorer.de/v/1.3.1/button.min.js',SRI:'sha384-as2gagUlMurRXqi+RCd7yVNNwApiu8yQPb1FjxHtZf059khZIonPEgUCUd4aOl/D'};
if(typeof KX_PANELS!=='undefined')KX_PANELS.push('panel-paybutton');
function pbLoad(cb){
  if(window.KallubiPay&&window.KallubiPay.util){cb&&cb();return}
  if(KX_PB.loading){if(cb)document.addEventListener('kallubi:loaded',cb,{once:true});return}
  KX_PB.loading=true;var s=document.createElement('script');s.src='/button.js?v=131';s.async=true;
  s.onload=function(){document.dispatchEvent(new Event('kallubi:loaded'))};
  s.onerror=function(){KX_PB.loading=false;var h=kx$('pbAddrHint');if(h){h.textContent=t('pbiLoadErr');h.className='pb-hint bad'}};
  if(cb)document.addEventListener('kallubi:loaded',cb,{once:true});
  document.head.appendChild(s);
}
function pbEsc(v){return String(v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function pbRadio(n){var r=document.querySelector('input[name="'+n+'"]:checked');return r?r.value:''}
function pbHint(id,txt,cls){var h=kx$(id);if(h){h.textContent=txt;h.className='pb-hint'+(cls?' '+cls:'')}}
function pbState(){
  var U=window.KallubiPay&&window.KallubiPay.util;
  var addr=(kx$('pbAddr').value||'').trim(),amt=(kx$('pbAmt').value||'').trim().replace(',','.'),label=(kx$('pbLabel').value||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,80),conf=(kx$('pbConf').value||'').trim().replace(',','.');
  var st={addr:addr,amt:amt,label:label,conf:conf,theme:pbRadio('pbTheme')||'auto',style:pbRadio('pbStyle')||'gold',lang:(kx$('pbLang')&&kx$('pbLang').value)||'auto'};
  if(['auto','en','de','es','fr','it','pt'].indexOf(st.lang)<0)st.lang='auto';
  st.addrOk=!!(U&&addr&&U.addressScript(addr));st.amtOk=!!(U&&U.parseAmount(amt)!=null);st.confOk=!!(U&&conf!==''&&(/^0+(\.0{1,2})?$/.test(conf)||U.parseFiat(conf)!=null));
  st.ship=!!(kx$('pbShip')&&kx$('pbShip').checked);st.shipMail=st.ship?(kx$('pbShipMail').value||'').trim().slice(0,120):'';st.shipUrl=st.ship?(kx$('pbShipUrl').value||'').trim().slice(0,300):'';
  st.shipMailOk=!!(U&&st.shipMail&&U.isEmail&&U.isEmail(st.shipMail));st.shipUrlOk=!!(U&&st.shipUrl&&U.shipUrlHost&&U.shipUrlHost(st.shipUrl));
  return st;
}
function pbCode(st){
  var a=[['data-to',st.addrOk?st.addr:'YOUR_BSV_ADDRESS'],['data-amount',st.amtOk?st.amt:'0.0005']];
  if(st.label)a.push(['data-label',st.label]);
  a.push(['data-theme',st.theme]);
  if(st.style==='outline')a.push(['data-style','outline']);if(st.style==='sm')a.push(['data-size','sm']);
  if(st.confOk&&st.conf!==''&&Number(st.conf)!==200)a.push(['data-confirm-above-fiat',st.conf]);
  if(st.lang!=='auto')a.push(['data-lang',st.lang]);
  if(st.ship)a.push(['data-shipping','1']);
  // v1.3.0: pinned file + SRI; payee allowlist and shipping destination live on the (trusted) script tag
  var sa=[['src',KX_PB.SRC],['integrity',KX_PB.SRI],['crossorigin','anonymous'],['data-allowed-to',st.addrOk?st.addr:'YOUR_BSV_ADDRESS']];
  if(st.ship){if(st.shipMailOk)sa.push(['data-shipping-email',st.shipMail]);if(st.shipUrlOk)sa.push(['data-shipping-url',st.shipUrl]);}
  var at=function(l){return l.map(function(p){return '     '+p[0]+'="'+pbEsc(p[1])+'"'}).join('\n')};
  return '\x3cscript\n'+at(sa)+' defer>\x3c/script>\n<div data-kallubi-pay\n'+at(a)+'></div>';
}
function pbRender(){
  if(!kx$('pbForm'))return;var st=pbState(),U=window.KallubiPay&&window.KallubiPay.util;
  kx$('pbAddr').classList.toggle('bad',!!(U&&st.addr&&!st.addrOk));kx$('pbAmt').classList.toggle('bad',!!(U&&!st.amtOk));kx$('pbConf').classList.toggle('bad',!!(U&&!st.confOk));
  if(!U)pbHint('pbAddrHint',t('pbiLoading'));
  else if(!st.addr)pbHint('pbAddrHint',t('pbiAddrEmpty'));
  else if(!st.addrOk)pbHint('pbAddrHint',t('pbiAddrBad'),'bad');
  else pbHint('pbAddrHint',t('pbiAddrOk'),'good');
  pbHint('pbAmtHint',U&&!st.amtOk?t('pbiAmtBad'):(U?t('pbiAmtSats').replace('{n}',pbThou(U.parseAmount(st.amt))):''),U&&!st.amtOk?'bad':'');
  if(U&&!st.confOk)pbHint('pbConfHint',t('pbiConfBad'),'bad');
  else pbHint('pbConfHint',t('pbiConfHint'));
  if(kx$('pbShipBox')){kx$('pbShipBox').hidden=!st.ship;var mb=!!(U&&st.shipMail&&!st.shipMailOk),ub=!!(U&&st.shipUrl&&!st.shipUrlOk);
    kx$('pbShipMail').classList.toggle('bad',mb);kx$('pbShipUrl').classList.toggle('bad',ub);
    pbHint('pbShipMailHint',mb?t('pbiShipMailBad'):t('pbiShipMailHint'),mb?'bad':'');pbHint('pbShipUrlHint',ub?t('pbiShipUrlBad'):t('pbiShipUrlHint'),ub?'bad':'');
    pbHint('pbShipWarn',st.ship&&!st.shipMailOk&&!st.shipUrlOk?t('pbiShipNone'):'','bad');}
  kx$('pbCode').textContent=pbCode(st);
  var light=st.theme==='light'||(st.theme==='auto'&&window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches);
  kx$('pbPrevBox').classList.toggle('light',!!light);
  if(!U)return;
  var slot=kx$('pbPreview');slot.textContent='';var d=document.createElement('div');
  var at={'data-to':st.addrOk?st.addr:KX_PB.DEMO,'data-amount':st.amtOk?st.amt:'0.0005','data-theme':st.theme,'data-test':'1','data-test-delay':'5000','data-test-confirm-delay':'6000','data-merchant':(st.lang==='de'?I18N.de:I18N.en).pbiYourShop};
  if(st.label)at['data-label']=st.label;if(st.style==='outline')at['data-style']='outline';if(st.style==='sm')at['data-size']='sm';if(st.confOk&&Number(st.conf)!==200)at['data-confirm-above-fiat']=st.conf;at['data-lang']=st.lang==='auto'?lang:st.lang;if(st.ship)at['data-shipping']='1';
  for(var k in at)d.setAttribute(k,at[k]);d.setAttribute('data-kallubi-pay','');d.id='pbPrevWidget';
  slot.appendChild(d);window.KallubiPay.mount(d,st.ship&&st.shipMailOk?{shippingEmail:st.shipMail}:{});
}
function pbCopy(){
  var code=kx$('pbCode').textContent,b=kx$('pbCopy');
  var done=function(){b.textContent=t('pbiCopied');b.classList.add('done');setTimeout(function(){b.textContent=t('pbiCopy');b.classList.remove('done')},1800)};
  var fb=function(){try{var r=document.createRange();r.selectNodeContents(kx$('pbCode'));var s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent=t('pbiSelected')}catch(e){}};
  if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(code).then(done,fb);else fb();
}
function pbInit(){
  if(KX_PB.init)return;KX_PB.init=true;
  var lg=document.querySelector('.k-logo');if(lg&&lg.src)kx$('pbLogo').src=lg.src;
  ['pbAddr','pbAmt','pbLabel','pbConf'].forEach(function(id){kx$(id).addEventListener('input',function(){clearTimeout(KX_PB.timer);KX_PB.timer=setTimeout(pbRender,250)})});
  document.querySelectorAll('#pbForm input[type=radio]').forEach(function(r){r.addEventListener('change',pbRender)});
  if(kx$('pbLang'))kx$('pbLang').addEventListener('change',pbRender);
  if(kx$('pbShip'))kx$('pbShip').addEventListener('change',pbRender);
  ['pbShipMail','pbShipUrl'].forEach(function(id){if(kx$(id))kx$(id).addEventListener('input',function(){clearTimeout(KX_PB.timer);KX_PB.timer=setTimeout(pbRender,250)})});
  kx$('pbForm').addEventListener('submit',function(e){e.preventDefault()});
  kx$('pbCopy').addEventListener('click',pbCopy);
  [['pbCtaGen','pbGen'],['pbCtaDemo','pbDemo']].forEach(function(p){kx$(p[0]).addEventListener('click',function(e){e.preventDefault();var t=kx$(p[1]);if(t)t.scrollIntoView({behavior:'smooth',block:'start'})})});
  pbRender();pbLoad(pbRender);
}
var kxSetPanelPbOld=setPanel;setPanel=function(name){kxSetPanelPbOld(name);var pp=kx$('panel-paybutton');if(pp)pp.classList.toggle('hidden',name!=='paybutton');
  var mb=kx$('moreBtn');if(mb&&name==='paybutton')mb.classList.add('active');
  if(name==='paybutton'){setUrlParams({tool:'paybutton'});pbInit()}};
var kxShowHomePbOld=showHome;showHome=function(c){kxShowHomePbOld(c);var pp=kx$('panel-paybutton');if(pp)pp.classList.add('hidden')};
/* phase1c13: Pay Button tab texts */
Object.assign(I18N.en,{"pbiTitle": "Accept BSV on any website. <span>One line of code.</span>", "pbiTag": "A gold “Pay with BSV” button with QR code and automatic payment detection. The buyer pays straight to <b>your own address</b>. Kallubi never touches the money.", "pbiBadge1": "🔒 Non-custodial", "pbiBadge2": "Free · no fees", "pbiBadge3": "</> One line of code", "pbiBadge4": "No cookies · no tracking", "pbiCtaGen": "Get your button", "pbiCtaDemo": "Try the demo", "pbiDemoH": "Live demo", "pbiDemoChip": "Test mode · no real payment", "pbiDemoTxt": "Click a button: the dialog opens with QR code, exact amount and countdown. After a few seconds a payment is <b>simulated</b>. Nothing is sent, nothing is charged.", "pbiDemoFine": "Demo address is the public “burn” address <code>1111111111111111111114oLvT2</code>. Never send real BSV to it.", "pbiGenH": "Create your button", "pbiGenChip": "Runs in your browser", "pbiAddrL": "Your BSV address (receives the money)", "pbiAddrPh": "1…  (mainnet address from your wallet)", "pbiAmtL": "Price in BSV", "pbiLabelL": "Label (product / reason)", "pbiThemeL": "Theme", "pbiAuto": "Auto", "pbiLight": "Light", "pbiDark": "Dark", "pbiStyleL": "Style", "pbiGold": "Gold", "pbiOutline": "Outline", "pbiSmall": "Small", "pbiLangL": "Button language", "pbiLangAuto": "Auto (language of your shop page)", "pbiLangHint": "Auto uses the language of your shop page (<html lang>), English if it is not supported. The preview shows English for Auto.", "pbiConfL": "Wait for 1 confirmation above (EUR)", "pbiConfHint": "EUR amount (default 200). With a short network check, payments up to this line count as paid in seconds. Above it the button waits for 1 block (~10 min). 0 = always wait. USD is converted from this EUR amount; BSV uses the exchange rate. Without a valid rate the button waits.", "pbiConfBad": "Enter an amount in EUR, e.g. 200 (0 = always wait for 1 confirmation).", "pbiPrevL": "Live preview · test mode", "pbiCodeH": "Embed code", "pbiCopy": "Copy code", "pbiCopied": "Copied ✓", "pbiSelected": "Selected – press Ctrl+C", "pbiLoading": "Loading…", "pbiLoadErr": "Could not load the button script.", "pbiAddrEmpty": "Paste the receive address from your wallet. Until then the preview uses the demo address.", "pbiAddrBad": "This is not a valid BSV mainnet address (it must start with “1”, checksum is checked).", "pbiAddrOk": "✓ Valid BSV address. Payments go straight to it.", "pbiAmtBad": "Enter a price in BSV, e.g. 0.0005 (max. 8 decimals).", "pbiAmtSats": "= {n} sats + 1–99 sats payment ID", "pbiThSep": ",", "pbiYourShop": "Your shop", "pbiStepsH": "Set it up in 5 steps", "pbiStep1": "<b>Copy a receive address from your BSV wallet.</b> It starts with “1”. Use an address that belongs only to you; the button never needs keys or a seed.", "pbiStep2": "<b>Fill in the form above.</b> Price, label, light or dark. The code updates live.", "pbiStep3": "<b>Paste the code into your page</b> where the button should appear (any HTML page, shop template or page builder block that allows HTML).", "pbiStep4": "<b>Test it:</b> add <code>data-test=\"1\"</code> to the <code>&lt;div&gt;</code>. The dialog then simulates a payment, no real money involved. Remove it to go live.", "pbiStep5": "<b>React to payments</b> and <b>check the transaction on your side before you ship</b>:", "pbiFaqH": "FAQ", "pbiQ1": "Who holds the money?", "pbiA1": "You do. The buyer’s wallet pays directly to the address in <code>data-to</code>. Kallubi has no account, no keys and never sees or forwards funds.", "pbiQ2": "What does it cost?", "pbiA2": "Nothing. No sign-up, no fees, no percentage. The buyer only pays the normal, tiny BSV network fee.", "pbiQ3": "Is the “paid” event enough to ship the goods?", "pbiA3": "No. The event is for your page (e.g. a thank-you message). Anything in a browser can be faked by the visitor. <b>Before shipping, verify the txid on your server</b> (or in your wallet / the Kallubi Explorer): the transaction must pay at least the invoice amount to your address. For larger amounts wait for the confirmation (<code>confirmed: true</code>).", "pbiQ4": "How is a payment detected?", "pbiA4": "Each dialog adds a small random amount of 1–99 sats to the price. This helps tell payments apart, but it is not a guarantee: two invoices can still end up with the same amount. Always verify the transaction and the invoice on your side before you fulfil an order. The buyer’s browser then asks Kallubi’s own node every few seconds whether a new transaction with at least that amount has been sent to your address. Every candidate transaction is loaded as raw data and checked in the browser before it counts. If the node does not answer, the button switches to a fallback source automatically; your embed code stays the same.", "pbiQ5": "0-conf or confirmation?", "pbiA5": "With a passed quick check (Kallubi node and BSV Broadcaster, a few seconds, no double-spend) a payment counts as paid up to 200 EUR (<code>data-confirm-above-fiat</code>, default 200; 0 = always wait). Without that check the previous 20 EUR line still applies. Above the line the dialog waits for 1 confirmation (~10 min). A seen payment never expires. 0-conf is never fully safe — the shop must verify on its own server.", "pbiQ6": "My site has a Content Security Policy (CSP). What do I allow?", "pbiA6": "Add <code>script-src https://pay.kallubi-bsv-explorer.de</code> and <code>connect-src https://node.kallubi-bsv-explorer.de https://api.coingecko.com https://data-api.ecb.europa.eu https://arcade-eu-1.bsvblockchain.tech https://arcade-us-1.bsvblockchain.tech https://arcade.gorillapool.io</code> (Kallubi node, exchange rates, BSV Broadcaster for the quick check). No <code>unsafe-inline</code> or <code>unsafe-eval</code> is needed.", "pbiQ7": "Does it work with my shop system?", "pbiA7": "Anywhere you can paste HTML with a <code>&lt;script&gt;</code> tag: plain HTML, WordPress (custom HTML block), most shop templates. The button lives in a Shadow DOM, so your CSS can’t break it and it can’t touch your page.", "pbiQ8": "What does the buyer’s browser send, and to whom?", "pbiA8": "Only requests to the hosts from the CSP answer above (connect-src): your public address and transaction IDs, the exchange rate, and the already-seen payment for the quick check. No cookies, no referrer, no tracking, no analytics. The demo on this page runs in test mode and sends nothing at all.", "pbiQ9": "Which addresses and currencies work?", "pbiA9": "Version 1: BSV mainnet addresses starting with “1” and prices in BSV. Paymail and fiat prices are planned."});
Object.assign(I18N.de,{"pbiTitle": "BSV auf jeder Website annehmen. <span>Mit einer Zeile Code.</span>", "pbiTag": "Ein goldener „Mit BSV bezahlen“-Button mit QR-Code und automatischer Zahlungserkennung. Der Käufer zahlt direkt an <b>deine eigene Adresse</b>. Kallubi fasst das Geld nie an.", "pbiBadge1": "🔒 Ohne Verwahrung", "pbiBadge2": "Kostenlos · keine Gebühren", "pbiBadge3": "</> Eine Zeile Code", "pbiBadge4": "Keine Cookies · kein Tracking", "pbiCtaGen": "Button erstellen", "pbiCtaDemo": "Demo ausprobieren", "pbiDemoH": "Live-Demo", "pbiDemoChip": "Testmodus · keine echte Zahlung", "pbiDemoTxt": "Klick auf einen Button: Das Fenster öffnet sich mit QR-Code, genauem Betrag und Countdown. Nach ein paar Sekunden wird eine Zahlung <b>simuliert</b>. Es wird nichts gesendet und nichts abgebucht.", "pbiDemoFine": "Die Demo-Adresse ist die öffentliche „Burn“-Adresse <code>1111111111111111111114oLvT2</code>. Schick niemals echtes BSV dorthin.", "pbiGenH": "Deinen Button erstellen", "pbiGenChip": "Läuft in deinem Browser", "pbiAddrL": "Deine BSV-Adresse (bekommt das Geld)", "pbiAddrPh": "1…  (Mainnet-Adresse aus deiner Wallet)", "pbiAmtL": "Preis in BSV", "pbiLabelL": "Bezeichnung (Produkt / Zweck)", "pbiThemeL": "Design", "pbiAuto": "Auto", "pbiLight": "Hell", "pbiDark": "Dunkel", "pbiStyleL": "Stil", "pbiGold": "Gold", "pbiOutline": "Umriss", "pbiSmall": "Klein", "pbiLangL": "Sprache des Buttons", "pbiLangAuto": "Auto (Sprache deiner Shop-Seite)", "pbiLangHint": "Auto nimmt die Sprache deiner Shop-Seite (<html lang>), sonst Englisch. Die Vorschau zeigt bei Auto Englisch.", "pbiConfL": "Ab diesem Betrag auf 1 Bestätigung warten (EUR)", "pbiConfHint": "EUR-Betrag (Standard 200). Nach einer kurzen Netzwerkprüfung gelten Zahlungen bis zu dieser Grenze in Sekunden als bezahlt. Darüber wartet der Button auf 1 Block (~10 Min.). 0 = immer warten. USD wird aus diesem EUR-Betrag umgerechnet; BSV über den Kurs. Ohne gültigen Kurs wartet der Button.", "pbiConfBad": "Gib einen Betrag in EUR ein, z. B. 200 (0 = immer auf 1 Bestätigung warten).", "pbiPrevL": "Live-Vorschau · Testmodus", "pbiCodeH": "Einbau-Code", "pbiCopy": "Code kopieren", "pbiCopied": "Kopiert ✓", "pbiSelected": "Markiert – drück Strg+C", "pbiLoading": "Lädt…", "pbiLoadErr": "Das Button-Skript konnte nicht geladen werden.", "pbiAddrEmpty": "Füge die Empfangsadresse aus deiner Wallet ein. Bis dahin nutzt die Vorschau die Demo-Adresse.", "pbiAddrBad": "Das ist keine gültige BSV-Mainnet-Adresse (sie muss mit „1“ beginnen, die Prüfsumme wird geprüft).", "pbiAddrOk": "✓ Gültige BSV-Adresse. Zahlungen gehen direkt dorthin.", "pbiAmtBad": "Gib einen Preis in BSV ein, z. B. 0.0005 (max. 8 Nachkommastellen).", "pbiAmtSats": "= {n} sats + 1–99 sats Zahlungskennung", "pbiThSep": ".", "pbiYourShop": "Dein Shop", "pbiStepsH": "In 5 Schritten eingerichtet", "pbiStep1": "<b>Kopiere eine Empfangsadresse aus deiner BSV-Wallet.</b> Sie beginnt mit „1“. Nimm eine Adresse, die nur dir gehört. Der Button braucht nie Schlüssel oder deine Seed.", "pbiStep2": "<b>Füll das Formular oben aus.</b> Preis, Bezeichnung, hell oder dunkel. Der Code ändert sich sofort mit.", "pbiStep3": "<b>Füge den Code in deine Seite ein</b>, genau dort, wo der Button erscheinen soll (jede HTML-Seite, jedes Shop-Template oder jeder Baukasten-Block, der HTML erlaubt).", "pbiStep4": "<b>Teste ihn:</b> Ergänze <code>data-test=\"1\"</code> im <code>&lt;div&gt;</code>. Das Fenster simuliert dann eine Zahlung, ganz ohne echtes Geld. Nimm es wieder raus, um live zu gehen.", "pbiStep5": "<b>Reagiere auf Zahlungen</b> und <b>prüf die Transaktion selbst, bevor du die Ware verschickst</b>:", "pbiFaqH": "Häufige Fragen", "pbiQ1": "Wer hat das Geld?", "pbiA1": "Du. Die Wallet des Käufers zahlt direkt an die Adresse in <code>data-to</code>. Kallubi hat kein Konto, keine Schlüssel und sieht oder leitet nie Geld weiter.", "pbiQ2": "Was kostet das?", "pbiA2": "Nichts. Keine Anmeldung, keine Gebühren, keine Prozente. Der Käufer zahlt nur die normale, winzige BSV-Netzwerkgebühr.", "pbiQ3": "Reicht das „paid“-Event, um die Ware zu verschicken?", "pbiA3": "Nein. Das Event ist für deine Seite gedacht (z. B. für eine Danke-Nachricht). Alles im Browser kann der Besucher fälschen. <b>Prüf vor dem Versand die txid auf deinem Server</b> (oder in deiner Wallet / im Kallubi Explorer): Die Transaktion muss mindestens den Rechnungsbetrag an deine Adresse zahlen. Bei größeren Beträgen wartest du auf die Bestätigung (<code>confirmed: true</code>).", "pbiQ4": "Wie wird eine Zahlung erkannt?", "pbiA4": "Jedes Fenster legt einen kleinen zufälligen Betrag von 1–99 sats auf den Preis. Das hilft, Zahlungen auseinanderzuhalten, ist aber keine Garantie: Zwei Rechnungen können trotzdem denselben Betrag haben. Prüfe Transaktion und Rechnung immer selbst, bevor du eine Bestellung auslieferst. Der Browser des Käufers fragt dann alle paar Sekunden bei Kallubis eigener Node nach, ob eine neue Transaktion mit mindestens diesem Betrag an deine Adresse gegangen ist. Jede infrage kommende Transaktion wird als Rohdaten geladen und im Browser geprüft, bevor sie zählt. Antwortet die Node nicht, wechselt der Button automatisch auf eine Ausweichquelle. Dein Einbau-Code bleibt gleich.", "pbiQ5": "0-Conf oder Bestätigung?", "pbiA5": "Nach bestandener Schnellprüfung (Kallubi-Node und BSV Broadcaster, wenige Sekunden, keine Doppelausgabe) gilt eine Zahlung bis 200 EUR als bezahlt (<code>data-confirm-above-fiat</code>, Standard 200; 0 = immer warten). Ohne diese Prüfung gilt die bisherige 20-EUR-Grenze. Darüber wartet das Fenster auf 1 Bestätigung (~10 Min.). Eine erkannte Zahlung läuft nie ab. 0-conf ist nie völlig sicher — der Shop muss auf dem eigenen Server prüfen.", "pbiQ6": "Meine Seite hat eine Content Security Policy (CSP). Was muss ich erlauben?", "pbiA6": "Ergänze <code>script-src https://pay.kallubi-bsv-explorer.de</code> und <code>connect-src https://node.kallubi-bsv-explorer.de https://api.coingecko.com https://data-api.ecb.europa.eu https://arcade-eu-1.bsvblockchain.tech https://arcade-us-1.bsvblockchain.tech https://arcade.gorillapool.io</code> (Kallubi-Node, Kurse, BSV Broadcaster für die Schnellprüfung). <code>unsafe-inline</code> oder <code>unsafe-eval</code> brauchst du nicht.", "pbiQ7": "Funktioniert das mit meinem Shop-System?", "pbiA7": "Überall, wo du HTML mit einem <code>&lt;script&gt;</code>-Tag einfügen kannst: einfaches HTML, WordPress (Block „Individuelles HTML“) und die meisten Shop-Templates. Der Button steckt in einem Shadow DOM. Dein CSS kann ihn also nicht kaputt machen, und er kann deine Seite nicht verändern.", "pbiQ8": "Was sendet der Browser des Käufers, und an wen?", "pbiA8": "Nur Anfragen an die Adressen aus der CSP-Antwort oben (connect-src): deine öffentliche Adresse und Transaktions-IDs, der Kurs und die schon gesehene Zahlung für die Schnellprüfung. Keine Cookies, kein Referrer, kein Tracking, keine Statistik. Die Demo auf dieser Seite läuft im Testmodus und sendet gar nichts.", "pbiQ9": "Welche Adressen und Währungen gehen?", "pbiA9": "Version 1: BSV-Mainnet-Adressen, die mit „1“ beginnen, und Preise in BSV. Paymail und Preise in Euro oder Dollar sind geplant."});
/* ---------- phase1c13: Pay Button tab follows the site language (EN/DE), live, no reload ---------- */
function pbSiteLang(){return lang==='de'?'de':'en'}
function pbThou(n){return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,t('pbiThSep'))}
function pbApplyLang(){
  var p=kx$('panel-paybutton');if(!p)return;
  // data-i18n texts are set by the site's language wrapper; data-pbh = static strings from I18N with <b>/<code> (never user input)
  p.querySelectorAll('[data-pbh]').forEach(function(el){el.innerHTML=t(el.getAttribute('data-pbh'))});
  var a=kx$('pbAddr');if(a)a.placeholder=t('pbiAddrPh');
  var c=kx$('pbCode');if(c)c.setAttribute('aria-label',t('pbiCodeH'));
  // demo shops speak the site language: not yet mounted -> just the attribute; mounted -> fresh slot, the widget mounts it again
  var l=pbSiteLang();
  ['pbDemoLight','pbDemoDark'].forEach(function(id){var d=kx$(id);if(!d||d.getAttribute('data-lang')===l)return;
    if(!d.querySelector('.kallubi-pay-host')){d.setAttribute('data-lang',l);return}
    var n=d.cloneNode(false);n.setAttribute('data-lang',l);d.parentNode.replaceChild(n,d);if(window.KallubiPay)window.KallubiPay.mount(n)});
  if(KX_PB.init)pbRender();
}
var kxApplyLangPbOld=applyLang;applyLang=function(){kxApplyLangPbOld();try{pbApplyLang()}catch(e){}};
/* phase1c14: shipping address option texts */
Object.assign(I18N.en,{"pbiShipL": "Ask for shipping address", "pbiShipHint": "For physical goods: before the QR code the buyer enters name and address. The address goes only to you, never to Kallubi.", "pbiShipMailL": "Your email for orders (recommended)", "pbiShipMailHint": "After paying, the buyer gets a button that opens their own mail app with address and transaction filled in. No server needed.", "pbiShipMailBad": "This is not a valid email address.", "pbiShipUrlL": "Your HTTPS endpoint (optional, advanced)", "pbiShipUrlHint": "The buyer’s browser sends address + txid as JSON directly to this URL (your server or a form service you choose; it must allow CORS). Not used in the preview.", "pbiShipUrlBad": "Must be an https:// URL without user name or password.", "pbiShipNone": "⚠ Without email or URL you only get the address as a page event (needs your own JavaScript).", "pbiA6": "Add <code>script-src https://pay.kallubi-bsv-explorer.de</code> and <code>connect-src https://node.kallubi-bsv-explorer.de https://api.coingecko.com https://data-api.ecb.europa.eu https://arcade-eu-1.bsvblockchain.tech https://arcade-us-1.bsvblockchain.tech https://arcade.gorillapool.io</code> (Kallubi node, exchange rates, BSV Broadcaster for the quick check). With a shipping URL, also allow that URL in <code>connect-src</code>. No <code>unsafe-inline</code> or <code>unsafe-eval</code> needed.", "pbiA8": "Only requests to the hosts from the CSP answer above (connect-src): your public address and transaction IDs, the exchange rate, and the already-seen payment for the quick check. No cookies, no referrer, no tracking, no analytics. If you ask for a shipping address, the address goes only to the email or HTTPS URL you set, never to Kallubi. The demo on this page runs in test mode and sends nothing at all.", "pbiQ10": "Can the button ask for a shipping address?", "pbiA10": "Yes, tick <b>Ask for shipping address</b>. Before the QR code the buyer fills in name, street, postal code, city and country (email and note optional). The address goes <b>only to you</b>: with <code>data-shipping-email</code> the buyer sends it to you from their own mail app after paying (no server needed); with <code>data-shipping-url</code> their browser posts it as JSON straight to your HTTPS endpoint. It is also in the <code>kallubi:paid</code> event as <code>shipping</code>. Kallubi never receives or stores it.", "pbiQ11": "Liability notice", "pbiA11": "The Pay Button software is provided “as is”, without warranty of any kind. You use it at your own risk and responsibility. Kallubi never has access to funds: buyers pay straight to the merchant’s address. A payment without a block confirmation (0-conf) is never fully safe; the shop decides when to ship and must verify every payment on its own server. Nothing here is financial, legal or tax advice."});
Object.assign(I18N.de,{"pbiShipL": "Lieferadresse abfragen", "pbiShipHint": "Für Ware zum Verschicken: Vor dem QR-Code gibt der Käufer Name und Adresse ein. Die Adresse geht nur an dich, nie an Kallubi.", "pbiShipMailL": "Deine E-Mail für Bestellungen (empfohlen)", "pbiShipMailHint": "Nach dem Bezahlen bekommt der Käufer einen Knopf, der sein eigenes Mailprogramm mit Adresse und Transaktion öffnet. Kein Server nötig.", "pbiShipMailBad": "Das ist keine gültige E-Mail-Adresse.", "pbiShipUrlL": "Deine HTTPS-Adresse für Bestellungen (optional, für Fortgeschrittene)", "pbiShipUrlHint": "Der Browser des Käufers schickt Adresse + txid als JSON direkt an diese URL (dein Server oder ein Formular-Dienst deiner Wahl; CORS muss erlaubt sein). Die Vorschau nutzt sie nicht.", "pbiShipUrlBad": "Muss eine https://-Adresse ohne Benutzername oder Passwort sein.", "pbiShipNone": "⚠ Ohne E-Mail oder URL bekommst du die Adresse nur als Event auf deiner Seite (dafür brauchst du eigenes JavaScript).", "pbiA6": "Ergänze <code>script-src https://pay.kallubi-bsv-explorer.de</code> und <code>connect-src https://node.kallubi-bsv-explorer.de https://api.coingecko.com https://data-api.ecb.europa.eu https://arcade-eu-1.bsvblockchain.tech https://arcade-us-1.bsvblockchain.tech https://arcade.gorillapool.io</code> (Kallubi-Node, Kurse, BSV Broadcaster für die Schnellprüfung). Mit Liefer-URL erlaubst du diese URL auch in <code>connect-src</code>. <code>unsafe-inline</code> oder <code>unsafe-eval</code> brauchst du nicht.", "pbiA8": "Nur Anfragen an die Adressen aus der CSP-Antwort oben (connect-src): deine öffentliche Adresse und Transaktions-IDs, der Kurs und die schon gesehene Zahlung für die Schnellprüfung. Keine Cookies, kein Referrer, kein Tracking, keine Statistik. Wenn du die Lieferadresse abfragst, geht die Adresse nur an die E-Mail oder HTTPS-URL, die du einträgst, nie an Kallubi. Die Demo auf dieser Seite läuft im Testmodus und sendet gar nichts.", "pbiQ10": "Kann der Button nach einer Lieferadresse fragen?", "pbiA10": "Ja, setz das Häkchen bei <b>Lieferadresse abfragen</b>. Vor dem QR-Code füllt der Käufer Name, Straße, PLZ, Ort und Land aus (E-Mail und Nachricht freiwillig). Die Adresse geht <b>nur an dich</b>: Mit <code>data-shipping-email</code> schickt der Käufer sie dir nach dem Bezahlen aus seinem eigenen Mailprogramm (kein Server nötig). Mit <code>data-shipping-url</code> schickt sein Browser sie als JSON direkt an deine HTTPS-Adresse. Sie steht auch im <code>kallubi:paid</code>-Event als <code>shipping</code>. Kallubi bekommt und speichert sie nie.", "pbiQ11": "Haftungshinweis", "pbiA11": "Die Pay-Button-Software wird „wie sie ist“ und ohne jede Gewährleistung bereitgestellt. Die Nutzung erfolgt auf eigene Gefahr und Verantwortung. Kallubi hat nie Zugriff auf Gelder: Käufer zahlen direkt an die Adresse des Shops. Eine Zahlung ohne Blockbestätigung (0-conf) ist nie vollständig sicher; der Shop entscheidet selbst, ab wann er liefert, und prüft jede Zahlung auf dem eigenen Server. Keine Finanz-, Rechts- oder Steuerberatung."});
/* phase1c15: network summary texts */
Object.assign(I18N.en,{"nsTitle": "Network summary", "nsMainnet": "Mainnet", "nsSource": "Data: public BSV block explorer API", "nsTabTx": "Tx count", "nsTabMining": "Mining", "nsTabTags": "Tags", "nsTabRate": "Exchange rate", "nsR24h": "24H", "nsR1w": "1W", "nsR1m": "1M", "nsR3m": "3M", "nsRangesAria": "Time range", "nsTabsAria": "Network statistics", "nsKHeight": "Blocks", "nsKHash": "Hashrate", "nsKDiff": "Difficulty", "nsKMempool": "Mempool", "nsKTx": "Transactions · {r}", "nsKTxBlk": "Tx per block · {r}", "nsKSize": "Avg block size · {r}", "nsKTime": "Avg block time · {r}", "nsHeightSub": "last block {t}", "nsHashCw": "estimated from chainwork", "nsHashDiff": "estimated from difficulty", "nsDiffSub": "current target", "nsMpSub": "{b} waiting", "nsTxSub": "in {n} blocks", "nsTxBlkSub": "average", "nsSizeSub": "per block", "nsTimeSub": "target 10 min", "nsTxPer3600": "Transactions per hour", "nsTxPer21600": "Transactions per 6 hours", "nsTxPer86400": "Transactions per day", "nsSizePer": "Average block size", "nsTotal": "Total", "nsPeak": "Peak", "nsBlocks": "Blocks", "nsFees": "Fees", "nsMinTitle": "Blocks by miner · {r}", "nsMinUnknown": "Unknown", "nsMinOther": "Other miners", "nsMinNote": "Based on the miner tag in each block’s coinbase transaction, as reported by the public data source.", "nsMinAvg": "avg {s}", "nsTagsTitle": "Output tags in block #{h}", "nsTagsNote": "Output types and protocols in the newest block, as tagged by the public data source.", "nsTagsNone": "No tag data yet.", "nsTagsTotal": "{n} tagged outputs", "nsRateTitle": "BSV / USD", "nsRateNow": "Current price", "nsRateChg": "Change · {r}", "nsRateLow": "Low", "nsRateHigh": "High", "nsRateNote": "USD rate recorded with each block by the public data source; average per interval.", "nsCover": "History is still being collected: {p} of this range covered so far.", "nsUpdated": "Updated {t}", "nsRunning": "in progress", "nsNoVal": "no data", "nsLoading": "Loading network statistics…", "nsErr": "Live data temporarily unavailable – retrying automatically.", "nsRetry": "Retry now", "nsNoData": "No data for this range yet.", "nsTestnet": "The network summary always shows mainnet.", "hnTitle": "Network · 24H", "hnGo": "Network summary →", "hnTx": "Transactions 24H", "hnTime": "Avg block time", "hnHeight": "Block height"});
Object.assign(I18N.de,{"nsTitle": "Netzwerk-Übersicht", "nsMainnet": "Mainnet", "nsSource": "Daten: öffentliche BSV-Block-Explorer-API", "nsTabTx": "Tx-Anzahl", "nsTabMining": "Mining", "nsTabTags": "Tags", "nsTabRate": "Kurs", "nsR24h": "24 Std", "nsR1w": "1 Wo", "nsR1m": "1 Mon", "nsR3m": "3 Mon", "nsRangesAria": "Zeitraum", "nsTabsAria": "Netzwerkstatistik", "nsKHeight": "Blöcke", "nsKHash": "Hashrate", "nsKDiff": "Difficulty", "nsKMempool": "Mempool", "nsKTx": "Transaktionen · {r}", "nsKTxBlk": "Tx pro Block · {r}", "nsKSize": "Ø Blockgröße · {r}", "nsKTime": "Ø Blockzeit · {r}", "nsHeightSub": "letzter Block {t}", "nsHashCw": "geschätzt aus Chainwork", "nsHashDiff": "geschätzt aus Difficulty", "nsDiffSub": "aktuelles Ziel", "nsMpSub": "{b} wartend", "nsTxSub": "in {n} Blöcken", "nsTxBlkSub": "Durchschnitt", "nsSizeSub": "pro Block", "nsTimeSub": "Ziel 10 min", "nsTxPer3600": "Transaktionen pro Stunde", "nsTxPer21600": "Transaktionen pro 6 Stunden", "nsTxPer86400": "Transaktionen pro Tag", "nsSizePer": "Ø Blockgröße", "nsTotal": "Gesamt", "nsPeak": "Spitze", "nsBlocks": "Blöcke", "nsFees": "Gebühren", "nsMinTitle": "Blöcke nach Miner · {r}", "nsMinUnknown": "Unbekannt", "nsMinOther": "Weitere Miner", "nsMinNote": "Basierend auf dem Miner-Tag in der Coinbase-Transaktion jedes Blocks, laut der öffentlichen Datenquelle.", "nsMinAvg": "Ø {s}", "nsTagsTitle": "Output-Tags in Block #{h}", "nsTagsNote": "Output-Typen und Protokolle im neuesten Block, getaggt von der öffentlichen Datenquelle.", "nsTagsNone": "Noch keine Tag-Daten.", "nsTagsTotal": "{n} getaggte Outputs", "nsRateTitle": "BSV / USD", "nsRateNow": "Aktueller Kurs", "nsRateChg": "Änderung · {r}", "nsRateLow": "Tief", "nsRateHigh": "Hoch", "nsRateNote": "USD-Kurs, den die öffentliche Datenquelle zu jedem Block speichert; Mittelwert pro Intervall.", "nsCover": "Historie wird noch aufgebaut: bisher {p} dieses Zeitraums erfasst.", "nsUpdated": "Aktualisiert {t}", "nsRunning": "läuft noch", "nsNoVal": "keine Daten", "nsLoading": "Netzwerkstatistik wird geladen…", "nsErr": "Live-Daten vorübergehend nicht verfügbar – automatischer neuer Versuch läuft.", "nsRetry": "Erneut versuchen", "nsNoData": "Für diesen Zeitraum noch keine Daten.", "nsTestnet": "Die Netzwerk-Übersicht zeigt immer das Mainnet.", "hnTitle": "Netzwerk · 24 Std", "hnGo": "Netzwerk-Übersicht →", "hnTx": "Transaktionen 24 Std", "hnTime": "Ø Blockzeit", "hnHeight": "Blockhöhe"});
/* ---------- phase1c15: network summary (WhatsOnChain-style; data from /api/network, inline SVG, no library) ---------- */
var NS={d:null,tab:'tx',range:'24h',p:null,timer:null,err:false,rz:null};
try{var nsPref=JSON.parse(localStorage.getItem('kscan-ns')||'null');if(nsPref){if(['tx','mining','tags','rate'].indexOf(nsPref.tab)>=0)NS.tab=nsPref.tab;if(['24h','1w','1m','3m'].indexOf(nsPref.range)>=0)NS.range=nsPref.range}}catch(e){}
var NS_RK={'24h':'nsR24h','1w':'nsR1w','1m':'nsR1m','3m':'nsR3m'};
function nsSavePref(){try{localStorage.setItem('kscan-ns',JSON.stringify({tab:NS.tab,range:NS.range}))}catch(e){}}
function nsFin(x){return x!=null&&isFinite(x)}
/* compact numbers: EN 24.3M / 812K, DE 24,3 Mio. / 812.000 (sig = significant digits for values, axis labels use fewer) */
function nsCompact(n,sig){n=Number(n);if(!isFinite(n))return '–';var a=Math.abs(n);if(a<1e4)return kxNum(n,a<10&&n%1?1:0);
  if(lang==='en'){var u=a>=1e9?[1e9,'B']:a>=1e6?[1e6,'M']:[1e3,'K'];return Number((n/u[0]).toPrecision(sig||3)).toLocaleString('en-GB',{maximumFractionDigits:2})+u[1]}
  if(a<1e6)return kxNum(Number(n.toPrecision(sig||3)));var v=a>=1e9?[1e9,' Mrd.']:[1e6,' Mio.'];return Number((n/v[0]).toPrecision(sig||3)).toLocaleString('de-DE',{maximumFractionDigits:2})+v[1]}
function nsBytesAx(n){n=Number(n)||0;if(n>=1e9)return kxNum(n/1e9,n%1e9?1:0)+' GB';if(n>=1e6)return kxNum(n/1e6,0)+' MB';if(n>=1e3)return kxNum(n/1e3,0)+' KB';return kxNum(n)+' B'}
function nsUsd(n,d){n=Number(n);if(!isFinite(n))return '–';try{return new Intl.NumberFormat(localeTag(),{style:'currency',currency:'USD',minimumFractionDigits:d==null?2:d,maximumFractionDigits:d==null?2:d}).format(n)}catch(e){return '$'+n.toFixed(2)}}
function nsBsv(sats){sats=Number(sats);if(!isFinite(sats))return '–';return kxNum(sats/1e8,sats<1e8?4:2)+' BSV'}
function nsDate(ts,o){return new Date(ts*1000).toLocaleDateString(localeTag(),o)}
function nsHm(ts){return new Date(ts*1000).toLocaleTimeString(localeTag(),{hour:'2-digit',minute:'2-digit'})}
function nsAxisLbl(ts,step){return step<21600?nsHm(ts):nsDate(ts+step/2,{day:'2-digit',month:'2-digit'})}
function nsBucketLbl(r,i){var a=r.start+i*r.step,b=a+r.step;
  if(r.step>=86400)return nsDate(a,{weekday:'short',day:'2-digit',month:'2-digit',year:'numeric'});
  return nsDate(a,{weekday:'short',day:'2-digit',month:'2-digit'})+', '+nsHm(a)+'–'+nsHm(b)}
function nsNice(x){if(!(x>0))return 1;var e=Math.pow(10,Math.floor(Math.log(x)/Math.LN10)),f=x/e;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e}
/* area chart: vals may contain null (= not collected yet), drawn as gaps */
function nsChart(el,r,vals,o){
  if(!el)return;var n=vals.length,v=vals.filter(nsFin);
  if(!v.length){el.innerHTML='<div class="k-ns-msg">'+escapeHtml(t('nsNoData'))+'</div>';return}
  var W=Math.max(280,Math.round(el.clientWidth||320)),H=o.h||(W<600?190:240),pl=o.pl||46,pr=10,pt=10,pb=22,cw=W-pl-pr,ch=H-pt-pb;
  var mn=Math.min.apply(null,v),mx=Math.max.apply(null,v);if(o.zero)mn=0;else{var pd=(mx-mn)*.15||Math.abs(mx)*.02||1;mn-=pd;mx+=pd}
  if(mx<=mn)mx=mn+1;var st=nsNice((mx-mn)/4),lo=Math.floor(mn/st)*st,hi=Math.ceil(mx/st)*st;if(o.zero)lo=0;if(hi<=lo)hi=lo+st;
  function X(i){return pl+(n<2?cw/2:i/(n-1)*cw)}function Y(x){return pt+(1-(x-lo)/(hi-lo))*ch}
  var id='nsg'+(++kxGid),s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+escapeHtml(o.label||'')+'"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--k-gold);stop-opacity:.38"/><stop offset="1" style="stop-color:var(--k-gold);stop-opacity:0"/></linearGradient></defs>';
  for(var y=lo;y<=hi+st/2;y+=st){var yy=Y(y).toFixed(1);s+='<line class="gl" x1="'+pl+'" x2="'+(W-pr)+'" y1="'+yy+'" y2="'+yy+'"/><text class="ax" x="'+(pl-6)+'" y="'+(+yy+3.5)+'" text-anchor="end">'+escapeHtml(o.axis(y))+'</text>'}
  var m=W<520?4:(W<900?6:8),xi=[];m=Math.min(m,n);
  if(r.step===21600){var per=Math.ceil(n/4/m)*4;for(var q=n-1;q>=0;q-=per)xi.unshift(q)}else for(var k=0;k<m;k++)xi.push(m<2?0:Math.round(k*(n-1)/(m-1)));
  xi.forEach(function(i){var xx=X(i),an=xx<pl+24?'start':(xx>W-pr-24?'end':'middle');
    s+='<text class="ax" x="'+xx.toFixed(1)+'" y="'+(H-5)+'" text-anchor="'+an+'">'+escapeHtml(nsAxisLbl(r.start+i*r.step,r.step))+'</text>'});
  var seg=[],segs=[];vals.forEach(function(x,i){if(nsFin(x))seg.push([X(i),Y(x)]);else if(seg.length){segs.push(seg);seg=[]}});if(seg.length)segs.push(seg);
  segs.forEach(function(g){if(g.length<2){s+='<circle class="pt" cx="'+g[0][0].toFixed(1)+'" cy="'+g[0][1].toFixed(1)+'" r="2.6"/>';return}
    var d=g.map(function(p,j){return (j?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)}).join(' ');
    s+='<path d="'+d+' L'+g[g.length-1][0].toFixed(1)+','+Y(lo).toFixed(1)+' L'+g[0][0].toFixed(1)+','+Y(lo).toFixed(1)+' Z" fill="url(#'+id+')"/><path class="ln" d="'+d+'"/>'});
  s+='<line class="cur" x1="0" x2="0" y1="'+pt+'" y2="'+(pt+ch)+'" visibility="hidden"/><circle class="dot" r="4.5" cx="0" cy="0" visibility="hidden"/><rect x="'+pl+'" y="0" width="'+cw+'" height="'+(pt+ch)+'" fill="transparent"/></svg><div class="k-ns-tip" hidden></div>';
  el.innerHTML=s;var svg=el.querySelector('svg'),cur=svg.querySelector('.cur'),dot=svg.querySelector('.dot'),tip=el.querySelector('.k-ns-tip');
  function hide(){cur.setAttribute('visibility','hidden');dot.setAttribute('visibility','hidden');tip.hidden=true}
  function show(e){var b=svg.getBoundingClientRect();if(!b.width)return;var px=(e.clientX-b.left)*W/b.width,i=Math.round((px-pl)/cw*(n-1));if(n<2)i=0;i=Math.max(0,Math.min(n-1,i));
    var x=X(i),val=vals[i];cur.setAttribute('x1',x);cur.setAttribute('x2',x);cur.setAttribute('visibility','visible');
    if(nsFin(val)){dot.setAttribute('cx',x);dot.setAttribute('cy',Y(val));dot.setAttribute('visibility','visible')}else dot.setAttribute('visibility','hidden');
    tip.innerHTML='<b>'+escapeHtml(nsFin(val)?o.fmt(val,i):t('nsNoVal'))+'</b><span>'+escapeHtml(nsBucketLbl(r,i))+(i===n-1?' · '+t('nsRunning'):'')+'</span>';tip.hidden=false;
    var lx=x*b.width/W,tw=tip.offsetWidth;tip.style.left=Math.max(0,Math.min(b.width-tw,lx-tw/2)).toFixed(0)+'px'}
  svg.addEventListener('pointermove',show);svg.addEventListener('pointerdown',show);svg.addEventListener('pointerleave',hide);
}
function nsKpi(l,v,s){return '<div class="k-ns-kpi"><div class="l">'+escapeHtml(l)+'</div><div class="v">'+escapeHtml(v)+'</div><div class="s">'+escapeHtml(s||'\u00a0')+'</div></div>'}
function nsShare(a,tot){var p=a/(tot||1)*100;return p<.01?'<'+kxPct(.01,2):kxPct(p,p<1?2:1)}
function nsRangeName(){return t(NS_RK[NS.range])}
function nsRenderKpis(){
  var d=NS.d,el=kx$('nsKpis');if(!el||!d)return;var c=d.chain||{},mp=d.mempool||{},r=(d.ranges||{})[NS.range]||{},to=r.totals||{},rn=nsRangeName();
  el.innerHTML=nsKpi(t('nsKHeight'),kxNum(c.height),c.last_block_time?tFill('nsHeightSub',{t:relTime(c.last_block_time)}):'')+
    nsKpi(t('nsKHash'),kxHash(c.hashrate),c.hashrate_src==='chainwork'?t('nsHashCw'):t('nsHashDiff'))+
    nsKpi(t('nsKDiff'),formatDiff(c.difficulty),t('nsDiffSub'))+
    nsKpi(t('nsKMempool'),nsFin(mp.tx)?kxNum(mp.tx)+' Tx':'–',nsFin(mp.bytes)?tFill('nsMpSub',{b:formatBytes(mp.bytes)}):'')+
    nsKpi(tFill('nsKTx',{r:rn}),(r.coverage>0&&nsFin(to.tx))?nsCompact(to.tx):'–',nsFin(to.blocks)?tFill('nsTxSub',{n:kxNum(to.blocks)}):'')+
    nsKpi(tFill('nsKTxBlk',{r:rn}),nsFin(to.avg_tx)?kxNum(to.avg_tx):'–',t('nsTxBlkSub'))+
    nsKpi(tFill('nsKSize',{r:rn}),nsFin(to.avg_size)?formatBytes(to.avg_size):'–',t('nsSizeSub'))+
    nsKpi(tFill('nsKTime',{r:rn}),nsFin(to.avg_time)?kxDur(to.avg_time):'–',t('nsTimeSub'));
}
function nsStats(a){return '<div class="k-ns-stats">'+a.map(function(p){return '<div>'+escapeHtml(p[0])+'<b>'+escapeHtml(p[1])+'</b></div>'}).join('')+'</div>'}
function nsRow(name,pct,cnt,mut){return '<div class="k-ns-row"><span class="n'+(mut?' mut':'')+'" title="'+escapeHtml(name)+'">'+escapeHtml(name)+'</span><span class="b"><i style="width:'+Math.max(1.5,Math.min(100,pct)).toFixed(1)+'%"></i></span><span class="c">'+cnt+'</span></div>'}
function nsRenderBody(){
  var d=NS.d,b=kx$('nsBody');if(!b||!d)return;var r=(d.ranges||{})[NS.range],rn=nsRangeName();
  if(NS.tab==='tags'){var tg=d.tags;if(!tg||!tg.top||!tg.top.length){b.innerHTML='<div class="k-ns-msg">'+escapeHtml(t('nsTagsNone'))+'</div>';return}
    var mx=tg.top[0][1]||1;b.innerHTML='<div class="k-ns-ct">'+escapeHtml(tFill('nsTagsTitle',{h:kxNum(tg.height)}))+'<small>'+escapeHtml(tFill('nsTagsTotal',{n:kxNum(tg.count)}))+'</small></div>'+
      '<div class="k-ns-list">'+tg.top.map(function(x){return nsRow(x[0],Math.sqrt(x[1]/mx)*100,'<b>'+kxNum(x[1])+'</b> · '+nsShare(x[1],tg.count),false)}).join('')+'</div>'+
      '<p class="k-note k-mt">'+escapeHtml(t('nsTagsNote'))+'</p>';return}
  if(!r){b.innerHTML='<div class="k-ns-msg">'+escapeHtml(t('nsNoData'))+'</div>';return}
  var to=r.totals||{};
  if(NS.tab==='tx'){var tx=r.tx||[],pk=tx.filter(nsFin);
    var avg=(r.size||[]).map(function(x,i){var n=(r.blocks||[])[i];return nsFin(x)&&n?x/n:null});
    b.innerHTML='<div class="k-ns-ct">'+escapeHtml(t('nsTxPer'+r.step))+'<small>'+escapeHtml(rn)+'</small></div><div class="k-ns-chart" id="nsC1"></div>'+
      nsStats([[t('nsTotal'),nsFin(to.tx)?kxNum(to.tx):'–'],[t('nsPeak'),pk.length?nsCompact(Math.max.apply(null,pk)):'–'],[t('nsBlocks'),nsFin(to.blocks)?kxNum(to.blocks):'–']])+
      '<div class="k-ns-sub"><div class="k-ns-ct">'+escapeHtml(t('nsSizePer'))+'<small>'+escapeHtml(nsFin(to.avg_size)?formatBytes(to.avg_size):'')+'</small></div><div class="k-ns-chart" id="nsC2"></div></div>';
    nsChart(kx$('nsC1'),r,tx,{zero:true,label:t('nsTxPer'+r.step),axis:function(x){return nsCompact(x,2)},fmt:function(x,i){var n=(r.blocks||[])[i];return kxNum(x)+' Tx'+(n?' · '+kxNum(n)+' '+t('nsBlocks'):'')}});
    nsChart(kx$('nsC2'),r,avg,{zero:true,h:kx$('nsC2').clientWidth<600?130:150,label:t('nsSizePer'),axis:nsBytesAx,fmt:function(x){return formatBytes(x)}});return}
  if(NS.tab==='rate'){var rv=(r.rate||[]).filter(nsFin),f=rv[0],l=rv[rv.length-1],now=d.price&&d.price.usd,chg=rv.length>1&&f?(((now||l)-f)/f*100):null;
    b.innerHTML='<div class="k-ns-ct">'+escapeHtml(t('nsRateTitle'))+'<small>'+escapeHtml(rn)+'</small></div><div class="k-ns-chart" id="nsC1"></div>'+
      nsStats([[t('nsRateNow'),nsUsd(now)],[tFill('nsRateChg',{r:rn}),chg==null?'–':(chg>=0?'+':'')+kxPct(chg,2)],[t('nsRateLow')+' / '+t('nsRateHigh'),rv.length?nsUsd(Math.min.apply(null,rv))+' / '+nsUsd(Math.max.apply(null,rv)):'–']])+
      '<p class="k-note k-mt">'+escapeHtml(t('nsRateNote'))+'</p>';
    nsChart(kx$('nsC1'),r,r.rate||[],{zero:false,pl:50,label:t('nsRateTitle'),axis:function(x){return nsUsd(x,x>=100?0:2)},fmt:function(x){return nsUsd(x,3)}});return}
  /* mining */
  var ms=r.miners||[],tot=to.blocks||0,shown=0;if(!ms.length||!tot){b.innerHTML='<div class="k-ns-msg">'+escapeHtml(t('nsNoData'))+'</div>';return}
  var top=ms.slice(0,12),mx2=top[0][1]||1,rows=top.map(function(m){shown+=m[1];return nsRow(m[0]||t('nsMinUnknown'),m[1]/mx2*100,'<b>'+kxNum(m[1])+'</b> · '+nsShare(m[1],tot),!m[0])}).join('');
  if(tot>shown)rows+=nsRow(t('nsMinOther'),(tot-shown)/mx2*100,'<b>'+kxNum(tot-shown)+'</b> · '+nsShare(tot-shown,tot),true);
  b.innerHTML='<div class="k-ns-ct">'+escapeHtml(tFill('nsMinTitle',{r:rn}))+'<small>'+escapeHtml(kxNum(tot)+' '+t('nsBlocks'))+'</small></div>'+
    nsStats([[t('nsBlocks'),kxNum(tot)],[t('nsFees'),nsBsv(to.fee)],[t('nsKSize').split(' · ')[0],nsFin(to.avg_size)?formatBytes(to.avg_size):'–']])+
    '<div class="k-ns-list k-mt">'+rows+'</div><p class="k-note k-mt">'+escapeHtml(t('nsMinNote'))+'</p>';
}
function nsRenderFoot(){
  var f=kx$('nsFoot'),d=NS.d;if(!f)return;if(!d){f.innerHTML='';return}var r=(d.ranges||{})[NS.range],cov=r&&NS.tab!=='tags'?r.coverage:1,p=[];
  if(cov!=null&&cov<.995)p.push('<span class="cov">'+escapeHtml(tFill('nsCover',{p:kxPct(cov*100,cov<.1?1:0)}))+'</span>');
  if(typeof network!=='undefined'&&network!=='main')p.push('<span>'+escapeHtml(t('nsTestnet'))+'</span>');
  p.push('<span>'+escapeHtml(t('nsSource'))+' · '+escapeHtml(tFill('nsUpdated',{t:nsHm(d.generated)}))+'</span>');f.innerHTML=p.join('');
}
function nsSync(){
  document.querySelectorAll('#nsTabs [data-ns-tab]').forEach(function(x){x.setAttribute('aria-selected',x.getAttribute('data-ns-tab')===NS.tab?'true':'false')});
  document.querySelectorAll('#nsRanges [data-ns-range]').forEach(function(x){x.setAttribute('aria-pressed',x.getAttribute('data-ns-range')===NS.range?'true':'false');x.textContent=t(NS_RK[x.getAttribute('data-ns-range')])});
  var rg=kx$('nsRanges');if(rg)rg.hidden=NS.tab==='tags';
}
function nsRender(){
  nsSync();var b=kx$('nsBody');if(!b)return;
  if(!NS.d){var kp=kx$('nsKpis'),ft=kx$('nsFoot');if(kp)kp.innerHTML='';if(ft)ft.innerHTML='';
    b.innerHTML=NS.err?'<div class="k-ns-msg">'+escapeHtml(t('nsErr'))+'<br/><button type="button" class="btn btn-ghost btn-sm" id="nsRetry">'+escapeHtml(t('nsRetry'))+'</button></div>':'<div class="k-ns-msg">'+escapeHtml(t('nsLoading'))+'</div>';
    var rb=kx$('nsRetry');if(rb)rb.addEventListener('click',function(){nsLoad(true)});return}
  nsRenderKpis();nsRenderBody();nsRenderFoot();
}
function nsLoad(force){
  if(NS.p)return NS.p;var c=force?null:kxSessGet('kns:v1',120000);
  if(c&&c.ok){NS.d=c;NS.err=false;nsRender();return Promise.resolve()}
  if(!NS.d){NS.err=false;nsRender()}
  NS.p=fetch('/api/network',{headers:{'Accept':'application/json'}}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){if(!j||!j.ok||!j.ranges)throw 0;NS.d=j;NS.err=false;kxSessPut('kns:v1',j)})
    .then(function(){NS.fails=0},function(){if(!NS.d)NS.err=true;nsRetryLater()}).then(function(){NS.p=null;nsRender()});
  return NS.p;
}
function nsRetryLater(){NS.fails=(NS.fails||0)+1;clearTimeout(NS.rt);NS.rt=setTimeout(function(){if(document.hidden)return;if(kxNetOpen())nsLoad(true);else{var h=kx$('home');if(h&&!h.classList.contains('hidden'))hnLoad()}},kxBackoff(NS.fails,15000,300000))}
function nsOpen(){nsLoad(false);if(!NS.timer)NS.timer=setInterval(function(){if(kxNetOpen()&&!document.hidden)nsLoad(true)},300000)}
(function(){
  var tb=kx$('nsTabs'),rg=kx$('nsRanges');
  if(tb)tb.addEventListener('click',function(e){var x=e.target.closest('[data-ns-tab]');if(!x)return;NS.tab=x.getAttribute('data-ns-tab');nsSavePref();nsRender()});
  if(rg)rg.addEventListener('click',function(e){var x=e.target.closest('[data-ns-range]');if(!x)return;NS.range=x.getAttribute('data-ns-range');nsSavePref();nsRender()});
  if(tb)tb.addEventListener('keydown',function(e){if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;var a=[].slice.call(tb.querySelectorAll('[data-ns-tab]')),i=a.findIndex(function(x){return x.getAttribute('data-ns-tab')===NS.tab});
    i=(i+(e.key==='ArrowRight'?1:a.length-1))%a.length;NS.tab=a[i].getAttribute('data-ns-tab');nsSavePref();nsRender();a[i].focus()});
  window.addEventListener('resize',function(){clearTimeout(NS.rz);NS.rz=setTimeout(function(){if(NS.d&&kxNetOpen())nsRenderBody()},180)});
  document.addEventListener('visibilitychange',function(){if(!document.hidden&&kxNetOpen()&&NS.d&&Date.now()/1000-NS.d.generated>300)nsLoad(true)});
})();
var kxOpenNetworkNsOld=kxOpenNetwork;kxOpenNetwork=function(){kxOpenNetworkNsOld();try{nsOpen()}catch(e){}};
var kxApplyLangNsOld=applyLang;applyLang=function(){kxApplyLangNsOld();try{if(kx$('nsBody'))nsRender()}catch(e){}};

/* ---------- home network teaser (folded in from mockup c15b, 31.10.) ---------- */
function hnRender(){var d=NS.d,hn=kx$('homeNet');if(!hn)return;hn.style.display=(!d&&NS.err)?'none':'';if(!d){['hnTx','hnHash','hnTime','hnHeight'].forEach(function(id){kxSet(id,NS.err?'–':'…')});return}
  var r=(d.ranges||{})['24h']||{},to=r.totals||{},c=d.chain||{};
  kxSet('hnTx',(r.coverage>0&&nsFin(to.tx))?nsCompact(to.tx):'–');kxSet('hnHash',kxHash(c.hashrate));kxSet('hnTime',nsFin(to.avg_time)?kxDur(to.avg_time):'–');kxSet('hnHeight',kxNum(c.height));
  var v=(r.tx||[]).slice(0,-1).filter(nsFin);var sp=kx$('hnSpark');if(sp)sp.innerHTML=v.length>1?kxSpark(v,'#f0c14b',180,34):''}
function hnLoad(){if(NS.p)return NS.p.then(hnRender);var c=kxSessGet('kns:v1',120000);if(c&&c.ok){NS.d=c;hnRender();return Promise.resolve()}
  NS.p=fetch('/api/network',{headers:{'Accept':'application/json'}}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){if(!j||!j.ok||!j.ranges)throw 0;NS.d=j;NS.err=false;kxSessPut('kns:v1',j)})
    .then(function(){NS.fails=0},function(){if(!NS.d)NS.err=true;nsRetryLater()}).then(function(){NS.p=null;hnRender();if(kxNetOpen())nsRender()});
  return NS.p}
(function(){var a=kx$('homeNet');if(!a)return;
  a.addEventListener('click',function(e){if(e.ctrlKey||e.metaKey||e.shiftKey||e.button)return;var tb=kx$('tabNetwork');if(!tb)return;e.preventDefault();tb.click();try{window.scrollTo(0,0)}catch(x){}});
  hnLoad();setInterval(function(){var h=kx$('home');if(!document.hidden&&h&&!h.classList.contains('hidden'))hnLoad()},300000)})();
var kxApplyLangHnOld=applyLang;applyLang=function(){kxApplyLangHnOld();try{hnRender()}catch(e){}};
/* ---------- init (moved here so all overrides are active) ---------- */
kxInitNav();kxInitWatchUi();
applyLang();if(!window.KALLUBI_OFFLINE&&!/[?&](?:tool|page|height|block|tx|addr)=/.test(location.search))loadLiveStats();else if(!window.KALLUBI_OFFLINE&&!KX.nodeP)loadKallubiNode();  /* N1 */
if(!window.__knTimer){window.__knTimer=setInterval(function(){if(!document.hidden)loadKallubiNode()},30000)}
setInterval(function(){if(!document.hidden&&home&&!home.classList.contains('hidden')&&!window.KALLUBI_OFFLINE)loadLiveStats()},120000);
setInterval(function(){if(!document.hidden&&kxW().items.length)kxWatchCheck(false)},60000);
checkWatchlistAlerts();
/* tool= deep link (moved from the old IIFE: RICH_SEED is defined later in the script, so ?tool=rich used to throw) */


