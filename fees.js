/* c18 fee overview: measured on the Kallubi BSV Node (/live fee + mempool/info). Read-only. */
(function(){'use strict';var K=window.KP,F=null,minfee=null,usd=null,err=false,SAMP={};
/* range without single outliers: collect the sampled transactions of every poll, drop the lowest and highest few percent */
function ingest(sm){if(!Array.isArray(sm))return;sm.forEach(function(x){if(x&&x.txid&&x.size>0&&x.fee>=0)SAMP[x.txid]=x.fee/x.size});var ks=Object.keys(SAMP);while(ks.length>600){delete SAMP[ks.shift()]}}
function trimmed(r){var v=Object.keys(SAMP).map(function(k){return SAMP[k]}).sort(function(a,b){return a-b}),n=v.length;if(n<10||!r||r.med==null)return r&&r.min!=null?{min:r.min,max:r.max}:null;var t=Math.max(1,Math.floor(n*0.05));return {min:Math.min(v[t],r.med),max:Math.max(v[n-1-t],r.med)}}
async function load(){
  try{ var j=await K.getJson(K.NODE+'live',8000); if(j&&j.ok&&j.fee){F=j.fee;err=false;ingest(j.sample)} }catch(e){ err=true; }
  try{ var m=await K.getJson(K.NODE+'mempool/info',8000); if(m&&isFinite(m.mempoolminfee)) minfee=Number(m.mempoolminfee); }catch(e){}
  if(usd==null&&!window.KALLUBI_OFFLINE){ try{ var n=await K.getJson('/api/network',8000); if(n&&n.price&&isFinite(n.price.usd)) usd=Number(n.price.usd); }catch(e){} }
  render();
}
function int(id,min,max,def){var v=parseInt(K.el(id).value,10);if(!isFinite(v))v=def;return Math.max(min,Math.min(max,v))}
function usdOf(sats){return usd?' · ≈ $'+(sats/1e8*usd).toLocaleString(K.lang()==='de'?'de-DE':'en-GB',{maximumFractionDigits:6}):''}
function render(){
  var r=F&&F.rate;
  if(!F){K.set('feMed',err?K.tr('n/a','n. v.'):'…');K.set('feHow',err?K.tr('The node is not reachable right now. Please try again later.','Der Node ist gerade nicht erreichbar. Bitte später erneut versuchen.'):K.tr('Loading …','Lädt …'));return}
  K.set('feMed',r&&r.med!=null?K.num(r.med,3)+' sat/B':'–'); K.set('feMedSub',r&&r.med!=null?K.num(r.med*1000)+' sat/kB':'');
  var rg=trimmed(r);K.set('feRange',rg?K.num(rg.min,3)+' – '+K.num(rg.max,3):'–'); K.set('feRangeSub','sat/B');
  K.set('feTx',F.median_sats!=null?K.num(F.median_sats)+' sat':'–'); K.set('feTxSub',F.median_sats!=null?K.bsv(F.median_sats)+usdOf(F.median_sats):'');
  var mc=K.el('feMin')&&K.el('feMin').closest('.kp-card');if(mc)mc.style.display=(minfee>0)?'':'none';
  K.set('feMin',minfee>0?K.num(minfee*1e8/1000,3)+' sat/B':'–'); K.set('feMinSub',K.tr('lowest rate the node accepts into its mempool','niedrigster Satz, den der Node in seinen Mempool aufnimmt'));
  var ins=int('feIn',1,10000,1),outs=int('feOut',1,10000,2),data=int('feData',0,10000000,0);
  var size=10+148*ins+34*outs+(data>0?data+(data<76?3:data<=255?4:data<=65535?5:7)+9:0);
  K.set('feEstSize',K.num(size)+' B');
  if(r&&r.med!=null){var a=Math.max(1,Math.ceil(size*r.med)),b=Math.max(1,Math.ceil(size*(rg?rg.min:r.min)));
    K.set('feEstTyp',K.num(a)+' sat');K.set('feEstTypSub',K.bsv(a)+usdOf(a));K.set('feEstMin',K.num(b)+' sat');K.set('feEstMinSub',K.bsv(b)+usdOf(b));}
  K.set('feHow',r?K.tr('Rates come from '+K.num(r.n)+' recent transactions of the last '+K.num((r.window_s||0)/60)+' minutes; the fee per transaction from '+K.num(F.n)+' transactions. The value in the middle (median) is shown, so single outliers do not count.',
    'Die Sätze stammen aus '+K.num(r.n)+' aktuellen Transaktionen der letzten '+K.num((r.window_s||0)/60)+' Minuten, die Gebühr je Transaktion aus '+K.num(F.n)+' Transaktionen. Gezeigt wird der mittlere Wert (Median), einzelne Ausreißer zählen daher nicht.'):'');
}
document.addEventListener('DOMContentLoaded',function(){['feIn','feOut','feData'].forEach(function(id){K.el(id).addEventListener('input',render)});K.onLang(render);render();K.loop(load,15000)});
})();
