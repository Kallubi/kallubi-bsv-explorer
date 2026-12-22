/* c18 boot (runs before explorer.js):
   - pretty links /tx/<txid>, /address/<address>, /block/<height|hash> open the same explorer view
     (the page keeps working with its normal ?tx= / ?addr= / ?height= / ?block= parameters)
   - old in-app legal links (?page=privacy / ?page=legal) open the real pages */
(function(){'use strict';
  var offline=location.protocol==='file:';
  var s=new URLSearchParams(location.search);
  var pg=s.get('page');
  if(pg==='privacy'||pg==='legal'){
    var lang=s.get('lang'),q=(lang==='de'||lang==='en')?'?lang='+lang:'';
    location.replace((offline?(pg==='privacy'?'datenschutz.html':'rechtliches.html'):(pg==='privacy'?'/datenschutz':'/rechtliches'))+q);
    return;
  }
  if(offline) return;
  var m=location.pathname.match(/^\/(tx|address|block)\/([^/]+)\/?$/);
  if(!m) return;
  var v; try{ v=decodeURIComponent(m[2]).trim(); }catch(e){ return; }
  var key=m[1]==='tx'?'tx':m[1]==='address'?'addr':(/^[0-9]+$/.test(v)?'height':'block');
  window.KALLUBI_PRETTY={kind:m[1],id:v,key:key};
  /* c20: keep /tx/ /address/ /block/ in the address bar. restore() reads the path. */
})();
