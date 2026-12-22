/* Kallubi Explorer c20 design layer. Loaded after explorer-c18.js + shell.js.
   Pretty URLs, live bar, friendly errors, latest-tx feed, skeletons. No fake numbers. */
(function(){
'use strict';
var GOLD_SPARK='#e2b15c';
var GOLD_SPARK_SOFT='#c89546';

function i(id){return document.getElementById(id)}
function de(){try{return (window.Kallubi&&window.Kallubi.language&&window.Kallubi.language())==='de'||document.documentElement.lang==='de'}catch(e){return false}}
function tr(en,d){return de()?d:en}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}

/* 11: subtle seasonal glow around the December launch window */
(function season(){
  var n=new Date();
  var m=n.getMonth(), d=n.getDate();
  if((m===10&&d>=29)||m===11||m===0) document.documentElement.classList.add('ks-december');
})();

/* -------- 12: pretty URLs in the address bar; old ?height= / ?tx= / ?addr= still work -------- */
function prettyParts(){
  var m=String(location.pathname||'').match(/^\/(tx|address|block)\/([^/]+)\/?$/);
  if(!m) return null;
  var v; try{v=decodeURIComponent(m[2]).trim()}catch(e){return null}
  if(!v) return null;
  var key=m[1]==='tx'?'tx':m[1]==='address'?'addr':(/^[0-9]+$/.test(v)?'height':'block');
  return {kind:m[1], key:key, id:v};
}
function pathFromParams(p){
  p=p||{};
  if(p.tx) return '/tx/'+encodeURIComponent(p.tx);
  if(p.addr) return '/address/'+encodeURIComponent(p.addr);
  if(p.height!=null&&p.height!=='') return '/block/'+encodeURIComponent(p.height);
  if(p.block) return '/block/'+encodeURIComponent(p.block);
  return '/';
}
function paramsFromLocation(){
  var q=new URLSearchParams(location.search);
  var out={tx:q.get('tx')||'',addr:q.get('addr')||'',block:q.get('block')||'',height:q.get('height')||'',tool:q.get('tool')||'',page:q.get('page')||''};
  var pretty=prettyParts();
  if(pretty){out[pretty.key]=pretty.id; out.tx=pretty.key==='tx'?pretty.id:out.tx; }
  return out;
}

if(typeof ksViewKey==='function'){
  var _ksViewKey=ksViewKey;
  ksViewKey=function(u){
    try{
      var p=u.searchParams;
      var path=u.pathname||'/';
      return path+'|'+['page','tool','height','block','tx','addr','net'].map(function(k){return k+':'+(p.get(k)||'')}).join('|');
    }catch(e){return _ksViewKey(u)}
  };
}

if(typeof setUrlParams==='function'){
  var _setUrlParams=setUrlParams;
  setUrlParams=function(params){
    if(typeof ksReplaying!=='undefined'&&ksReplaying) return;
    if(location.protocol==='file:'){ return _setUrlParams(params); }
    var old=new URL(location.href);
    var url=new URL(location.origin);
    var p=params||{};
    url.pathname=pathFromParams(p);
    if(p.tool) url.searchParams.set('tool',p.tool);
    if(p.page) url.searchParams.set('page',p.page);
    var net=(typeof network!=='undefined'&&network==='test')?'test':'main';
    var langNow=(typeof lang!=='undefined'&&(lang==='de'||lang==='en'))?lang:(de()?'de':'en');
    url.searchParams.set('net', net);
    url.searchParams.set('lang', langNow);
    url.hash='';
    var mode=(typeof ksViewKey==='function'&&ksViewKey(old)===ksViewKey(url))?'replaceState':'pushState';
    history[mode]({kallubi:true},'',url.pathname+url.search);
    window.dispatchEvent(new Event('kallubi-view'));
  };
}

if(typeof window.KallubiPrettyUrl==='function' || true){
  window.KallubiPrettyUrl=function(){
    if(location.protocol==='file:') return location.href;
    var q=new URLSearchParams(location.search);
    var path=null, pretty=prettyParts();
    if(pretty) path='/'+pretty.kind+'/'+encodeURIComponent(pretty.id);
    else if(q.get('tx')) path='/tx/'+encodeURIComponent(q.get('tx'));
    else if(q.get('addr')) path='/address/'+encodeURIComponent(q.get('addr'));
    else if(q.get('height')) path='/block/'+encodeURIComponent(q.get('height'));
    else if(q.get('block')) path='/block/'+encodeURIComponent(q.get('block'));
    if(!path) return location.href;
    var out=new URL(path, location.origin);
    if(q.get('net')==='test'||(typeof network!=='undefined'&&network==='test')) out.searchParams.set('net','test');
    var l=q.get('lang')||(typeof lang!=='undefined'?lang:'');
    if(l==='de') out.searchParams.set('lang','de');
    return out.href;
  };
  try{ currentShareUrl=window.KallubiPrettyUrl; }catch(e){}
}

window.KallubiC20={paramsFromLocation:paramsFromLocation,prettyParts:prettyParts};

/* -------- 4: friendly empty / error states (no raw HTTP codes) -------- */
function friendly(text){
  var raw=String(text||'');
  var http=/HTTP\s*\d+/i.test(raw);
  if(/not a valid BSV address|keine gültige BSV-Adresse/i.test(raw)){
    return {title: tr('Invalid address','Ungültige Adresse'), body: raw, examples:true};
  }
  if(/ungültig|invalid|looks invalid|errHeight|errHash|errAddr/i.test(raw) && !/nicht gefunden|not found/i.test(raw)){
    return {
      title: tr('Nothing found','Nichts gefunden'),
      body: tr('That does not look like a block height, transaction ID or address. Please check your input or try an example.','Das ist keine gültige Blockhöhe, kein TXID und keine Adresse. Bitte prüfe die Eingabe oder starte mit einem Beispiel.'),
      examples: true
    };
  }
  if(/nicht gefunden|not found|404/i.test(raw)){
    return {
      title: tr('Nothing found','Nichts gefunden'),
      body: tr('No matching block, transaction or address was found on this network.','Dazu wurde in diesem Netzwerk kein Block, keine Transaktion und keine Adresse gefunden.'),
      examples: true
    };
  }
  if(http || /API[- ]?Fehler|API error/i.test(raw)){
    return {
      title: tr('Temporarily unavailable','Vorübergehend nicht erreichbar'),
      body: tr('The data source did not return this result. Please try again in a moment.','Die Datenquelle hat dieses Ergebnis gerade nicht geliefert. Bitte versuche es in einem Moment erneut.'),
      examples: true
    };
  }
  return {title: tr('Something went wrong','Etwas ist schiefgegangen'), body: raw.replace(/HTTP\s*\d+/gi,'').replace(/API[- ]?(error|Fehler)\s*/gi,'').trim()||tr('Please try again.','Bitte versuche es erneut.'), examples:true};
}

if(typeof setStatus==='function'){
  var _setStatus=setStatus;
  setStatus=function(text,err){
    if(!err){ _setStatus(text,err); return; }
    try{
      hidePages();
      if(typeof home!=='undefined'&&home) home.classList.add('hidden');
      if(typeof resultEl!=='undefined'&&resultEl){ resultEl.classList.add('hidden'); resultEl.innerHTML=''; }
      statusEl.classList.remove('hidden');
      statusEl.className='msg err';
      var f=friendly(text);
      var logo=(document.querySelector('.k-logo')&&document.querySelector('.k-logo').getAttribute('src'))||'/media/kallubi-mark.svg';
      var ex='';
      if(f.examples){
        ex='<div class="ks-empty-actions">'+
          '<button type="button" class="btn btn-ghost" data-ks-ex="height">'+esc(tr('Latest block','Letzter Block'))+'</button>'+
          '<button type="button" class="btn btn-primary" id="ksEmptyHome">'+esc(tr('Back to home','Zur Startseite'))+'</button>'+
          '</div>';
      }
      statusEl.innerHTML='<div class="ks-empty" role="status"><img class="ks-empty-mark" alt="" src="'+esc(logo)+'"/><h2>'+esc(f.title)+'</h2><p>'+esc(f.body)+'</p>'+ex+'</div>';
      var homeBtn=i('ksEmptyHome'); if(homeBtn) homeBtn.onclick=function(){ try{ showHome(); }catch(e){} };
      statusEl.querySelectorAll('[data-ks-ex=height]').forEach(function(b){
        b.onclick=function(){
          try{
            var tip=(typeof chainTip==='number'&&chainTip>0)?chainTip:null;
            if(tip){ q.value=String(tip); lookupBlockByHeight(tip).catch(handleErr); }
            else showHome();
          }catch(e){ showHome(); }
        };
      });
    }catch(e){ _setStatus(text,err); }
  };
}

/* -------- 6: skeletons while values are still "…" -------- */
function skelTick(){
  ['heightVal','tTpsVal','tBphVal','txSumVal','ksMpVal','ksFeeVal','priceEurVal','priceVal','hnTx','hnHash','hnTime','hnHeight','mempoolVal'].forEach(function(id){
    var el=i(id); if(!el) return;
    var t=(el.textContent||'').trim();
    var pending=!t||t==='…'||t==='...'||t==='.';
    el.classList.toggle('ks-skel-on', pending);
  });
}
setInterval(skelTick, 400);

/* -------- 1 + 2: live bar mempool + typical fee (real data) + latest tx feed --------
   Typical fee comes from the Kallubi node /live snapshot (median sat/B of recent txs),
   shown as sat/kB. mempoolminfee is often 0 and is not used here. Never invent a number. */
var typFee=null, typFeeDone=false;
function typFeeUrl(){
  if(typeof network!=='undefined' && network==='test') return null; /* no public testnet /live */
  return ((window.__kxNodeApi)||'https://node.kallubi-bsv-explorer.de/v1/bsv/main/')+'live';
}
function fmtFeeNum(n,maxF){
  return Number(n).toLocaleString(de()?'de-DE':'en-GB',{maximumFractionDigits:maxF,minimumFractionDigits:0});
}
function renderTypFee(){
  var fee=i('ksFeeVal'), sub=i('ksFeeSub');
  if(!fee) return;
  if(typFee&&isFinite(typFee.satPerKb)&&typFee.satPerKb>0){
    var kb=typFee.satPerKb;
    var kbShow=Math.abs(kb-Math.round(kb))<0.05?Math.round(kb):kb;
    fee.textContent=fmtFeeNum(kbShow, kbShow>=10?0:1)+' sat/kB';
    var bShow=fmtFeeNum(typFee.satPerB, typFee.satPerB>=1?1:2);
    if(sub) sub.textContent=tr('ca. '+bShow+' sat/byte','ca. '+bShow+' sat/Byte');
  }else if(typFeeDone){
    fee.textContent='\u2014';
    if(sub) sub.textContent=tr('currently unavailable','gerade nicht verf\u00fcgbar');
  }
}
function loadTypFee(){
  var url=typFeeUrl();
  if(!url||window.KALLUBI_OFFLINE){ typFee=null; typFeeDone=true; renderTypFee(); skelTick(); return; }
  var ctl=new AbortController(), tm=setTimeout(function(){try{ctl.abort()}catch(e){}},8000);
  fetch(url,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'})
    .then(function(r){ return r.ok?r.json():null; })
    .then(function(j){
      var med=j&&j.fee&&j.fee.rate!=null?Number(j.fee.rate.med):NaN;
      typFee=(isFinite(med)&&med>0)?{satPerB:med,satPerKb:med*1000}:null;
    })
    .catch(function(){ typFee=null; })
    .then(function(){ typFeeDone=true; clearTimeout(tm); renderTypFee(); skelTick(); });
}
function fillLiveExtras(){
  var mi=typeof KX!=='undefined'?KX.mp:null;
  var mp=i('ksMpVal');
  var mpSub=i('ksMpSub');
  if(mi&&isFinite(Number(mi.size))){
    if(mp) mp.textContent=(typeof kxNum==='function'?kxNum(mi.size):Number(mi.size).toLocaleString())+' TX';
    if(mpSub) mpSub.textContent=tr('unconfirmed','unbest\u00e4tigt');
  }else if(mp&&!(mp.textContent||'').trim()){
    mp.textContent='\u2026';
  }
  renderTypFee();
}
function hookMempool(){
  if(typeof kxLoadMempool==='function'){
    var _load=kxLoadMempool;
    kxLoadMempool=function(){
      var p=_load.apply(this,arguments);
      if(p&&typeof p.then==='function') p.then(function(){fillLiveExtras();skelTick()});
      else { fillLiveExtras(); skelTick(); }
      return p;
    };
  }
  if(typeof kxRenderMempool==='function'){
    var _rm=kxRenderMempool;
    kxRenderMempool=function(){ _rm.apply(this,arguments); fillLiveExtras(); skelTick(); };
  }
}

function txIdOf(t){ return typeof t==='string'?t:(t&&(t.txid||t.hash))||''; }
function latestTxs(blocks,limit){
  var out=[], seen={};
  (blocks||[]).forEach(function(b){
    if(!b||!Array.isArray(b.tx)) return;
    b.tx.forEach(function(t,idx){
      var id=txIdOf(t);
      if(!id||seen[id]) return;
      if(idx===0&&b.tx.length>1) return; /* skip coinbase when the block has other txs */
      seen[id]=1;
      out.push({txid:id,height:b.height,time:b.time});
    });
  });
  return out.slice(0,limit||8);
}
function renderTxFeed(blocks){
  var root=i('txFeed'); if(!root) return;
  var title=i('txFeedTitle');
  if(title) title.textContent=tr('Latest transactions','Letzte Transaktionen');
  var list=latestTxs(blocks,8);
  if(!list.length){
    root.innerHTML='<p class="mut" style="margin:8px 4px 12px">'+esc(tr('No transaction list in the latest blocks yet.','In den letzten Blöcken ist gerade keine Transaktionsliste enthalten.'))+'</p>';
    return;
  }
  root.innerHTML=list.map(function(x){
    var shortId=typeof short==='function'?short(x.txid,10):x.txid.slice(0,10)+'…'+x.txid.slice(-10);
    var when=x.time&&typeof relTime==='function'?relTime(x.time):'';
    var href=(window.Kallubi&&window.Kallubi.url)?window.Kallubi.url('/tx/'+encodeURIComponent(x.txid)):'/tx/'+encodeURIComponent(x.txid);
    return '<div class="ks-tx-row"><div><a class="ks-tx-id mono" href="'+esc(href)+'" data-tx="'+esc(x.txid)+'">'+esc(shortId)+'</a>'+
      '<div class="ks-tx-meta">'+esc(tr('Block ','Block ')+(typeof kxNum==='function'?kxNum(x.height):x.height)+(when?' · '+when:''))+'</div></div></div>';
  }).join('');
  root.querySelectorAll('[data-tx]').forEach(function(a){
    a.addEventListener('click',function(e){
      if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey) return;
      e.preventDefault();
      try{ q.value=a.getAttribute('data-tx'); lookupTx(a.getAttribute('data-tx')).catch(handleErr);}catch(err){}
    });
  });
}

if(typeof renderBlocksList==='function'){
  var _rbl=renderBlocksList;
  renderBlocksList=function(blocks){
    try{
      if(!blocks||!blocks.length){ _rbl(blocks); renderTxFeed(blocks); return; }
      var rows=blocks.slice(0,10).map(function(b){
        var tc=typeof kxTxc==='function'?kxTxc(b):(b.txcount||b.num_tx);
        var href=(window.Kallubi&&window.Kallubi.url)?window.Kallubi.url('/block/'+encodeURIComponent(b.height)):'/block/'+encodeURIComponent(b.height);
        return '<div class="ks-feed-row"><b><a class="linkish" href="'+esc(href)+'" data-h="'+b.height+'">'+(typeof kxNum==='function'?kxNum(b.height):b.height)+'</a></b>'+
          '<span class="mut hide-m">'+esc(b.miner||'–')+'</span>'+
          '<span>'+(isFinite(tc)?(typeof kxNum==='function'?kxNum(tc):tc):'–')+' TX</span>'+
          '<span class="mut">'+(typeof relTime==='function'?esc(relTime(b.time)):'')+'</span></div>';
      }).join('');
      if(typeof blocksList!=='undefined'&&blocksList){
        blocksList.innerHTML=rows;
        blocksList.querySelectorAll('[data-h]').forEach(function(b){
          b.addEventListener('click',function(e){
            if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey) return;
            e.preventDefault();
            q.value=b.dataset.h; lookupBlockByHeight(b.dataset.h).catch(handleErr);
          });
        });
      }
      renderTxFeed(blocks);
    }catch(e){ _rbl(blocks); }
  };
}

/* 8: calmer metallic sparklines (no neon green except price up) */
if(typeof kxRenderBlockStats==='function'){
  var _stats=kxRenderBlockStats;
  kxRenderBlockStats=function(){
    _stats.apply(this,arguments);
    try{
      var ok=(typeof KX!=='undefined'&&KX.blocks||[]).filter(Boolean);
      if(!ok.length||typeof kxSpark!=='function') return;
      var last=ok[ok.length-1], first=ok[0];
      var rates=[],tps=[],txs=ok.map(typeof kxTxc==='function'?kxTxc:function(b){return b.txcount});
      for(var i=1;i<ok.length;i++){var dt=Math.max(1,ok[i].time-ok[i-1].time);rates.push(3600/dt);tps.push((txs[i]||0)/dt)}
      var el;
      el=i('tHeightSpark'); if(el) el.innerHTML=kxSpark(ok.map(function(b){return b.height}),GOLD_SPARK,220,48);
      el=i('tBphSpark'); if(el) el.innerHTML=kxSpark(rates.map(function(x){return Math.min(x,60)}),GOLD_SPARK_SOFT,220,48);
      el=i('tTpsSpark'); if(el) el.innerHTML=kxSpark(tps,GOLD_SPARK,220,48);
      el=i('tTxSpark'); if(el) el.innerHTML=kxSpark(txs,GOLD_SPARK_SOFT,220,48);
    }catch(e){}
  };
}
function compactPxTile(){
  /* After the existing CoinGecko/Paprika render: keep primary change in full,
     compact the secondary line (price + 24h % only) so the tile stays small. */
  var usd=i('priceVal'), usdChg=i('pxUsdChg');
  if(usd){
    var ut=(usd.textContent||'').trim();
    if(!ut||ut==='–'||ut==='-'||ut==='.') usd.textContent='—';
  }
  var en=!de();
  var subChg=i(en?'pxEurChg':'pxUsdChg');
  if(subChg){
    var ct=(subChg.textContent||'').trim();
    if(!ct||ct==='–'||ct==='-'){ /* leave as-is or emdash */ if(ct==='–'||ct==='-') subChg.textContent='—'; }
    else{
      var m=ct.match(/([▲▼]\s*[+\-−]?\s*[\d.,]+\s*%)/);
      if(m) subChg.textContent=m[1];
    }
  }
  var cell=document.querySelector('.ks-pxcell');
  if(cell) cell.classList.toggle('ks-px-en', en);
}
if(typeof kxRenderPx==='function'){
  var _px=kxRenderPx;
  kxRenderPx=function(cur,valId,chgId,sparkId,srcId){
    _px.apply(this,arguments);
    try{ compactPxTile(); }catch(e){}
  };
}


/* Roadmap "Stand" comes from <meta name="kallubi-deploy-date"> (ISO).
   tools/stamp-deploy-date.py sets it to the deploy day (Europe/Berlin) before wrangler deploy. */
function stampRoadmapDate(){
  var el=i('roadmapMeta'); if(!el) return;
  var raw='2026-11-29';
  try{ var m=document.querySelector('meta[name="kallubi-deploy-date"]'); if(m&&m.content) raw=String(m.content).trim(); }catch(e){}
  var p=raw.split('-');
  if(p.length!==3) return;
  var d=parseInt(p[2],10), mo=parseInt(p[1],10)-1, y=p[0];
  if(!isFinite(d)||mo<0||mo>11) return;
  var monthsDE=['Jan','Feb','März','Apr','Mai','Juni','Juli','Aug','Sep','Okt','Nov','Dez'];
  var monthsEN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  el.textContent=de()?('Stand: '+d+'. '+monthsDE[mo]+' '+y+' · Öffentlich entwickelt'):('Status: '+d+' '+monthsEN[mo]+' '+y+' · Building in public');
}
if(typeof applyLang==='function'){
  var _applyLang=applyLang;
  applyLang=function(){ _applyLang.apply(this,arguments); stampRoadmapDate(); };
}

function bootHome(){
  hookMempool();
  try{ if(typeof kxLoadMempool==='function' && !window.KALLUBI_OFFLINE) kxLoadMempool(); }catch(e){}
  loadTypFee();
  setInterval(function(){ if(!document.hidden) loadTypFee(); },120000);
  var nb=i('netBtn'); if(nb) nb.addEventListener('click',function(){ typFee=null; typFeeDone=false; renderTypFee(); setTimeout(loadTypFee,0); });
  fillLiveExtras();
  try{ stampRoadmapDate(); }catch(e){}
  var tf=i('txFeedTitle'); if(tf) tf.textContent=tr('Latest transactions','Letzte Transaktionen');
  skelTick();
  /* keep live bar price in sync when the hidden card updates */
  var src=i('priceEurVal'), dst=i('ksPriceVal');
  /* ksPriceVal is the same node if we reused priceEurVal */
}

document.addEventListener('kallubi-language',function(){
  var tf=i('txFeedTitle'); if(tf) tf.textContent=tr('Latest transactions','Letzte Transaktionen');
  fillLiveExtras();
  try{ if(typeof kxRenderEur==='function') kxRenderEur(); }catch(e){}
  try{ if(typeof kxRenderUsd==='function') kxRenderUsd(); }catch(e){}
  try{ compactPxTile(); }catch(e){}
  try{ stampRoadmapDate(); }catch(e){}
  try{ if(typeof lastBlocksCache!=='undefined') renderTxFeed(lastBlocksCache); }catch(e){}
});
document.addEventListener('kallubi-view',function(){ skelTick(); });

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',bootHome);
else bootHome();
})();
