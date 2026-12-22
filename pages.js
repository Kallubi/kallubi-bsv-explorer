/* c18 shared helpers for the standalone pages. No tracking, no secrets, no remote code. */
(function(){'use strict';
var NODE='https://node.kallubi-bsv-explorer.de/v1/bsv/main/';
function lang(){ try{ return (window.Kallubi&&window.Kallubi.language())||document.documentElement.lang||'en'; }catch(e){ return 'en'; } }
function tr(en,de){ return lang()==='de'?de:en; }
function loc(){ return lang()==='de'?'de-DE':'en-GB'; }
function num(n,d){ if(n==null||!isFinite(n)) return '–'; return Number(n).toLocaleString(loc(),{maximumFractionDigits:d==null?0:d,minimumFractionDigits:0}); }
function bytes(b){ if(b==null||!isFinite(b)) return '–'; if(b>=1e9) return num(b/1e9,2)+' GB'; if(b>=1e6) return num(b/1e6,2)+' MB'; if(b>=1e3) return num(b/1e3,1)+' kB'; return num(b)+' B'; }
function bsv(sats){ if(sats==null||!isFinite(sats)) return '–'; return (Number(sats)/1e8).toLocaleString(loc(),{minimumFractionDigits:0,maximumFractionDigits:8})+' BSV'; }
function ago(ms){ if(!ms) return '–'; var s=Math.max(0,Math.round((Date.now()-ms)/1000));
  if(s<60) return tr(s+' s ago','vor '+s+' s'); var m=Math.round(s/60); if(m<60) return tr(m+' min ago','vor '+m+' min');
  var h=Math.round(m/60); if(h<48) return tr(h+' h ago','vor '+h+' Std.'); var d=Math.round(h/24); return tr(d+' days ago','vor '+d+' Tagen'); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function short(id,n){ id=String(id||''); n=n||10; return id.length>2*n+1?id.slice(0,n)+'…'+id.slice(-n):id; }
function link(path){ try{ return window.Kallubi&&window.Kallubi.url?window.Kallubi.url(path):path; }catch(e){ return path; } }
function txLink(id){ return link('/tx/'+encodeURIComponent(id)); }
function el(id){ return document.getElementById(id); }
function set(id,txt){ var n=el(id); if(n) n.textContent=txt; }
async function getJson(url,ms,opts){
  var ctl=new AbortController(), tm=setTimeout(function(){ ctl.abort(); },ms||8000);
  try{ var r=await fetch(url,Object.assign({signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'},opts||{}));
    if(!r.ok) throw new Error('http '+r.status); return await r.json(); }
  finally{ clearTimeout(tm); }
}
async function getText(url,ms){
  var ctl=new AbortController(), tm=setTimeout(function(){ ctl.abort(); },ms||8000);
  try{ var r=await fetch(url,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
    if(!r.ok){ var e=new Error('http '+r.status); e.status=r.status; throw e; } return await r.text(); }
  finally{ clearTimeout(tm); }
}
/* run fn now, on language change, and every ms while the tab is visible */
function loop(fn,ms){
  var timer=null, busy=false;
  async function tick(){ if(busy) return; busy=true; try{ await fn(); }catch(e){} finally{ busy=false; } }
  function arm(){ clearInterval(timer); timer=null; if(ms && document.visibilityState==='visible') timer=setInterval(tick,ms); }
  document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='visible') tick(); arm(); });
  tick(); arm();
  return { now:tick, stop:function(){ clearInterval(timer); timer=null; ms=0; }, start:function(m){ ms=m; arm(); } };
}
function onLang(fn){ document.addEventListener('kallubi-language',function(){ try{ fn(); }catch(e){} }); }
window.KP={NODE:NODE,lang:lang,tr:tr,num:num,bytes:bytes,bsv:bsv,ago:ago,esc:esc,short:short,link:link,txLink:txLink,el:el,set:set,getJson:getJson,getText:getText,loop:loop,onLang:onLang};
})();
