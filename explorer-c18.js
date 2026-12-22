/* c18 additions on top of explorer.js / explorer-c17.js:
   - "Share" copies a short pretty link (/tx/…, /address/…, /block/…)
   - Privacy / Legal open the real pages /datenschutz and /rechtliches */
(function(){'use strict';
  function pretty(){
    var p=new URLSearchParams(location.search),base=location.origin,path=null;
    if(p.get('tx')) path='/tx/'+encodeURIComponent(p.get('tx'));
    else if(p.get('addr')) path='/address/'+encodeURIComponent(p.get('addr'));
    else if(p.get('height')) path='/block/'+encodeURIComponent(p.get('height'));
    else if(p.get('block')) path='/block/'+encodeURIComponent(p.get('block'));
    if(!path||location.protocol==='file:') return location.href;
    var out=new URL(path,base);
    if(p.get('net')==='test') out.searchParams.set('net','test');
    var l=p.get('lang'); if(l==='de') out.searchParams.set('lang','de');
    return out.href;
  }
  window.KallubiPrettyUrl=pretty;
  try{ currentShareUrl=pretty; }catch(e){}
  function toPage(name){ var path=name==='privacy'?'/datenschutz':'/rechtliches'; location.assign(window.Kallubi&&window.Kallubi.url?window.Kallubi.url(path):path); }
  try{ var oldPv=pageView; pageView=function(name,write){ if(name==='privacy'||name==='legal'){ toPage(name); return; } return oldPv.apply(this,arguments); }; }catch(e){}
  try{ showPrivacy=function(){ toPage('privacy'); }; showLegal=function(){ toPage('legal'); }; }catch(e){}
})();
