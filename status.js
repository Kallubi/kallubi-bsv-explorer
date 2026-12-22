/* c18 public status page. Shows only public values (no IPs, no hostnames of internal systems). */
(function(){function upt(s){s=Math.max(0,Math.round(Number(s)||0));var d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return d>0?d+' d '+h+' h':(h>0?h+' h '+m+' min':m+' min')}'use strict';var K=window.KP,S={checked:0,items:{},node:null,live:null};
function timed(fn){var t0=performance.now();return fn().then(function(v){return {ok:true,v:v,ms:Math.round(performance.now()-t0)}},function(e){return {ok:false,err:e,ms:Math.round(performance.now()-t0)}})}
var OFF=!!window.KALLUBI_OFFLINE;function same(fn){return OFF?Promise.reject(new Error('offline')):fn()}
async function check(){
  var res=await Promise.all([
    timed(function(){return same(function(){return K.getJson('/api/node-status',8000)})}),
    timed(function(){return K.getJson(K.NODE+'chain/info',8000)}),
    timed(function(){return K.getJson(K.NODE+'live',8000)}),
    timed(function(){return same(function(){return K.getJson('/api/network',8000)})}),
    timed(function(){return same(function(){return fetch('/button.js',{method:'HEAD',cache:'no-store',credentials:'omit'}).then(function(r){if(!r.ok)throw new Error('http '+r.status);return true})})}),
    timed(function(){return K.getJson(K.NODE+'address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa/balance',8000)})
  ]);
  S.node=res[0].ok?res[0].v:null;S.live=res[2].ok?res[2].v:null;
  var ci=res[1].ok?res[1].v:null;
  S.items={
    node:{ok:!!(S.node&&S.node.node_ok),warn:!!(S.node&&!S.node.node_ok),ms:res[0].ms,down:!res[0].ok,skip:OFF},
    lookups:{ok:!!(ci&&ci.chain==='main'&&ci.blocks>0),ms:res[1].ms,down:!res[1].ok},
    live:{ok:!!(S.live&&S.live.ok),ms:res[2].ms,down:!res[2].ok,age:S.live&&S.live.generated_ms},
    network:{ok:!!(res[3].ok&&res[3].v&&res[3].v.ok!==false),ms:res[3].ms,down:!res[3].ok,skip:OFF},
    pay:{ok:res[4].ok,ms:res[4].ms,down:!res[4].ok,skip:OFF},
    addr:{ok:!!(res[5].ok&&res[5].v&&typeof res[5].v==='object'&&!Array.isArray(res[5].v)&&typeof res[5].v.confirmed==='number'&&Number.isFinite(res[5].v.confirmed)),ms:res[5].ms,down:!res[5].ok}
  };
  S.checked=Date.now();render();
}
function chip(it){
  if(it.addrFallback) return ['warn',K.tr('Fallback active','Notfall-Quelle aktiv')];
  if(it.skip) return ['warn',K.tr('Online only','Nur online')];
  if(it.ok) return ['ok',K.tr('Running','Läuft')];
  if(it.warn) return ['warn',K.tr('Limited','Eingeschränkt')];
  return ['bad',K.tr('Not reachable','Nicht erreichbar')];
}
function render(){
  var n=S.node,l=S.live;
  if(n){K.set('stHeight',K.num(n.blockheight));K.set('stHeightSub',K.tr('Headers: ','Header: ')+K.num(n.header_count));
    K.set('stSync',n.sync_progress!=null?K.num(n.sync_progress,2)+' %':'–');K.set('stSyncSub',n.sync_progress>=99.99?K.tr('Fully synced','Voll synchronisiert'):K.tr('Catching up','Holt auf'));
    K.set('stPeers',K.num(n.peers));K.set('stUptime',n.uptime_seconds!=null?upt(n.uptime_seconds):'–');}
  else if(l&&l.node){K.set('stHeight',K.num(l.node.blocks));K.set('stSync',l.node.synced?'100 %':K.num((l.node.vp||0)*100,2)+' %');}
  if(l&&l.net&&l.net.peers){K.set('stPeersSub',K.tr('in ','in ')+K.num(l.net.peers.countries)+K.tr(' countries',' Ländern'));}
  var rows=[
    ['node',K.tr('Kallubi BSV Node','Kallubi BSV Node'),K.tr('Health report of the own node','Zustandsbericht des eigenen Nodes')],
    ['lookups',K.tr('Transactions & blocks','Transaktionen & Blöcke'),K.tr('Explorer lookups answered by the own node','Explorer-Abfragen, beantwortet vom eigenen Node')],
    ['live',K.tr('Live data (Live-Wall, Mempool, Fees)','Live-Daten (Live-Wall, Mempool, Gebühren)'),K.tr('Updated ','Aktualisiert ')+(S.items.live&&S.items.live.age?K.ago(S.items.live.age):'–')],
    ['network',K.tr('Network overview','Netzwerk-Übersicht'),K.tr('Network tab in the explorer','Netzwerk-Tab im Explorer')],
    ['pay',K.tr('Pay Button script','Pay-Button-Skript'),K.tr('button.js for shops','button.js für Shops')],
    ['addr',K.tr('Address lookups','Adress-Abfragen'),!S.checked||(S.items.addr&&S.items.addr.ok)?K.tr('Own Kallubi address index','Eigener Kallubi-Adress-Index'):K.tr('Own Kallubi address index not reachable · fallback active','Eigener Kallubi-Adress-Index nicht erreichbar · Notfall-Quelle aktiv')]
  ];
  var ul=K.el('stList');ul.replaceChildren();var bad=0,warn=0;
  rows.forEach(function(r){var it=S.items[r[0]]||{};if(r[0]==='addr'&&S.checked&&!it.ok)it=Object.assign({},it,{addrFallback:true});var c=chip(it);if(c[0]==='bad')bad++;if(c[0]==='warn'&&!it.skip)warn++;
    var li=document.createElement('li');var d=document.createElement('div');var b=document.createElement('b');b.textContent=r[1];var s=document.createElement('span');s.className='kp-sub';s.textContent=r[2]+(it.ms!=null&&(r[0]!=='addr'||it.ok)?' · '+it.ms+' ms':'');
    d.appendChild(b);d.appendChild(s);var ch=document.createElement('span');ch.className='kp-chip '+c[0];var dot=document.createElement('i');dot.className='kp-dot';ch.appendChild(dot);ch.appendChild(document.createTextNode(c[1]));li.appendChild(d);li.appendChild(ch);ul.appendChild(li)});
  if(!S.checked){K.set('stOverall',K.tr('Checking …','Prüfe …'));K.set('stChecked','…');return}
  K.set('stOverall',bad?K.tr('Some services are not reachable','Einige Dienste sind nicht erreichbar'):warn?K.tr('Running with limits','Läuft mit Einschränkungen'):K.tr('All systems running','Alles läuft'));
  var oc=K.el('stChecked');oc.className='kp-chip '+(bad?'bad':warn?'warn':'ok');oc.textContent=K.tr('Checked ','Geprüft ')+new Date(S.checked).toLocaleTimeString(K.lang()==='de'?'de-DE':'en-GB');
}
document.addEventListener('DOMContentLoaded',function(){render();K.onLang(render);K.loop(check,30000)});
})();
