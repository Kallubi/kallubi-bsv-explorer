/* c18 mempool list: live from the Kallubi BSV Node (/live). Read-only. */
(function(){'use strict';var K=window.KP,D=null,paused=false,err=false,loop=null;
async function load(){ if(paused) return; try{ var j=await K.getJson(K.NODE+'live',8000); if(j&&j.ok&&j.stream){ D=j; err=false; } else err=true; }catch(e){ err=true; } render(); }
function td(text,cls){var c=document.createElement('td');if(cls)c.className=cls;c.textContent=text;return c}
function txCell(id){var c=document.createElement('td');c.className='kp-mono';var a=document.createElement('a');a.href=K.txLink(id);a.textContent=window.matchMedia('(max-width:640px)').matches?K.short(id,8):id;a.title=id;c.appendChild(a);return c}
function render(){
  var st=K.el('mpState');
  if(!D){ st.className='kp-chip '+(err?'bad':''); st.textContent=err?K.tr('Node not reachable','Node nicht erreichbar'):K.tr('Loading …','Lädt …'); return; }
  st.className='kp-chip '+(paused?'warn':err?'bad':'ok'); st.textContent=paused?K.tr('Paused','Pausiert'):err?K.tr('Last data ','Letzte Daten ')+K.ago(D.generated_ms):K.tr('Live · ','Live · ')+K.ago(D.generated_ms);
  K.el('mpPause').textContent=paused?K.tr('Resume','Weiter'):K.tr('Pause','Pause');
  K.set('mpTx',K.num(D.mempool&&D.mempool.tx)); K.set('mpBytes',K.bytes(D.mempool&&D.mempool.bytes));
  K.set('mpTps',D.rate&&D.rate.tps!=null?K.num(D.rate.tps,2):'–'); K.set('mpTpsSub',D.rate&&D.rate.window_s?K.tr('average of the last ','Schnitt der letzten ')+K.num(D.rate.window_s/60)+' min':'');
  var f=D.fee||{}; K.set('mpFee',f.rate&&f.rate.med!=null?K.num(f.rate.med,3)+' sat/B':'–'); K.set('mpFeeSub',f.median_sats!=null?K.tr('≈ ','≈ ')+K.num(f.median_sats)+K.tr(' sats per transaction',' sats je Transaktion'):'');
  var q=(K.el('mpFilter').value||'').trim().toLowerCase().replace(/[^0-9a-f]/g,'');
  var ids=(D.stream.ids||[]).filter(function(x){return /^[0-9a-f]{64}$/.test(x)}), shown=q?ids.filter(function(x){return x.indexOf(q)>=0}):ids;
  var tb=K.el('mpIds');tb.replaceChildren();
  shown.slice(0,150).forEach(function(id,i){var tr=document.createElement('tr');tr.appendChild(td(String(i+1)));tr.appendChild(txCell(id));tb.appendChild(tr)});
  if(!shown.length){var tr=document.createElement('tr');var c=td(q.length===64?K.tr('Not in the recent list. Open it in the explorer: ','Nicht in der aktuellen Liste. Im Explorer öffnen: '):K.tr('No match.','Kein Treffer.'));c.colSpan=2;if(q.length===64){var a=document.createElement('a');a.href=K.txLink(q);a.textContent=K.short(q,10);c.appendChild(a)}tr.appendChild(c);tb.appendChild(tr)}
  K.set('mpCount',K.tr('Showing ','Zeige ')+shown.length+K.tr(' of the ',' der ')+ids.length+K.tr(' newest transactions the node has seen.',' neuesten Transaktionen, die der Node gesehen hat.'));
  var sb=K.el('mpSample');sb.replaceChildren();
  (D.sample||[]).forEach(function(s){if(!s||!/^[0-9a-f]{64}$/.test(s.txid))return;var tr=document.createElement('tr');tr.appendChild(txCell(s.txid));tr.appendChild(td(K.num(s.size)+' B','kp-r'));tr.appendChild(td(K.num(s.fee)+' sat','kp-r'));tr.appendChild(td(s.size?K.num(s.fee/s.size,3):'–','kp-r'));sb.appendChild(tr)});
  var tp=K.el('mpTop');tp.replaceChildren();var v=D.value||{};
  (v.top||[]).forEach(function(s){if(!s||!/^[0-9a-f]{64}$/.test(s.txid))return;var tr=document.createElement('tr');tr.appendChild(txCell(s.txid));tr.appendChild(td(K.bsv(s.sats),'kp-r'));tr.appendChild(td(K.num(s.n_out),'kp-r kp-hide-sm'));tp.appendChild(tr)});
  K.set('mpTopNote',v.window_s?K.tr('Out of ','Aus ')+K.num(v.seen)+K.tr(' transactions in the last ',' Transaktionen der letzten ')+K.num(v.window_s/60)+' min.':'');
}
document.addEventListener('DOMContentLoaded',function(){
  K.el('mpPause').addEventListener('click',function(){paused=!paused;if(!paused)load();render()});
  K.el('mpFilter').addEventListener('input',render);
  K.onLang(render); render(); loop=K.loop(load,5000);
});
})();
