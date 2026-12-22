/* c18 API docs: "Try it" buttons fetch public GET endpoints and show the first part of the answer. */
(function(){'use strict';var K=window.KP;
document.addEventListener('DOMContentLoaded',function(){
  document.querySelectorAll('[data-try]').forEach(function(b){b.addEventListener('click',async function(){
    var p=b.getAttribute('data-try'),url=p.charAt(0)==='/'?p:K.NODE+p,pre=b.closest('.kp-endpoint').querySelector('.kp-pre');
    pre.classList.remove('kp-hidden');pre.textContent=K.tr('Loading …','Lädt …');b.disabled=true;
    try{var t=await K.getText(url,8000);try{t=JSON.stringify(JSON.parse(t),null,2)}catch(e){}
      pre.textContent=t.length>4000?t.slice(0,4000)+'\n…':t}
    catch(e){pre.textContent=K.tr('Not reachable right now','Gerade nicht erreichbar')+(e&&e.status?' (HTTP '+e.status+')':'')}
    finally{b.disabled=false}
  })});
});
})();
