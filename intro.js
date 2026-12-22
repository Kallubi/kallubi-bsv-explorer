/* Optional, translated introduction. Never changes location on a timer. */
(function(){'use strict';var OFF='kallubi-intro-off',SEEN='kallubi-intro-seen',box=null,last=null,skipAgain=true,stopFilm=null,filmOff=false,manualOnce=false;
function get(store,key){try{return store.getItem(key)}catch(e){return null}}function set(store,key,v){try{store.setItem(key,v)}catch(e){}}function del(store,key){try{store.removeItem(key)}catch(e){}}
var homeParams=new URLSearchParams(location.search),homeQuery=true;homeParams.forEach(function(value,key){if(!((key==='lang'&&(value==='en'||value==='de'))||(key==='net'&&value==='main')))homeQuery=false});
var home=(location.pathname==='/'||/\/index\.html$/.test(location.pathname))&&homeQuery&&!location.hash&&!window.KALLUBI_BOOT_TOOL&&!window.KALLUBI_BOOT_PAGE;
var auto=home&&get(localStorage,OFF)!=='1'&&get(sessionStorage,SEEN)!=='1';if(auto)document.documentElement.classList.add('k-intro-pending');
var strings={en:{skip:'Skip intro',title:'Explore BSV. ',gold:'Find your coins.',sub:'Search the public Bitcoin SV blockchain, or find your next safe step for an old wallet.',explore:'Open Explorer',recover:'Recover an old wallet',off:'Don’t show again',language:'Language'},de:{skip:'Intro überspringen',title:'BSV entdecken. ',gold:'Deine Coins finden.',sub:'Prüfe die öffentliche Bitcoin-SV-Blockchain oder finde den nächsten sicheren Schritt für eine alte Wallet.',explore:'Explorer öffnen',recover:'Alte Wallet wiederherstellen',off:'Nicht mehr zeigen',language:'Sprache'}};
function el(tag,cl,txt){var e=document.createElement(tag);if(cl)e.className=cl;if(txt)e.textContent=txt;return e}
function close(search){if(!box)return;if(stopFilm)stopFilm();if(skipAgain)set(localStorage,OFF,'1');else del(localStorage,OFF);set(sessionStorage,SEEN,'1');box.remove();box=null;document.documentElement.classList.remove('k-intro-pending','k-intro-open');if(search&&window.KallubiPage&&window.KallubiPage.openExplorer)window.KallubiPage.openExplorer();var target=search?document.getElementById('q'):last;if(target&&document.contains(target))target.focus()}
function draw(){if(stopFilm)stopFilm();if(box)box.remove();var l=document.documentElement.lang==='de'?'de':'en',t=strings[l];box=el('div','k-intro');box.id='kIntro';if(matchMedia('(prefers-reduced-motion:reduce)').matches)box.classList.add('k-intro-still');var panel=el('div','k-intro-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','kIntroTitle');panel.setAttribute('aria-describedby','kIntroSub');var top=el('div','k-intro-top');var languages=el('div','ks-lang');languages.setAttribute('role','group');languages.setAttribute('aria-label',t.language);['en','de'].forEach(function(lang){var b=el('button',null,lang.toUpperCase());b.type='button';b.setAttribute('aria-pressed',String(lang===l));b.addEventListener('click',function(){if(window.Kallubi)window.Kallubi.setLanguage(lang,true);else{document.documentElement.lang=lang;set(localStorage,'kscan-lang',lang)}draw()});languages.appendChild(b)});top.appendChild(languages);var skip=el('button','k-intro-skip',t.skip);skip.id='kIntroSkip';skip.type='button';skip.onclick=()=>close(!last);top.appendChild(skip);panel.appendChild(top);var logo=el('img','k-intro-logo');logo.src=window.KALLUBI_INTRO_LOGO||(window.KALLUBI_MEDIA_BASE||'/media/')+'kallubi-intro-logo.svg?v=c17-agency-A-20261107';logo.width=128;logo.height=128;logo.alt='Kallubi';var lockup=el('p','k-intro-kick');lockup.appendChild(logo);panel.appendChild(lockup);var h=el('h2','k-intro-title');h.id='kIntroTitle';h.appendChild(el('span','k-intro-line-first',t.title));h.appendChild(el('span','k-intro-line-gold',t.gold));panel.appendChild(h);var desc=el('p','k-intro-sub',t.sub);desc.id='kIntroSub';panel.appendChild(desc);var routes=el('div','k-intro-routes');var ex=el('button','k-intro-btn',t.explore);ex.id='kIntroExplore';ex.type='button';ex.onclick=()=>close(true);routes.appendChild(ex);var rec=el('a','k-intro-btn k-intro-ghost',t.recover);rec.id='kIntroRecover';rec.href=window.Kallubi?window.Kallubi.url('/recovery'):'/recovery';rec.addEventListener('click',function(){if(stopFilm)stopFilm();if(skipAgain)set(localStorage,OFF,'1');else del(localStorage,OFF);set(sessionStorage,SEEN,'1')});routes.appendChild(rec);panel.appendChild(routes);var label=el('label','k-intro-off');var cb=el('input');cb.id='kIntroOff';cb.type='checkbox';cb.checked=skipAgain;cb.addEventListener('change',function(){skipAgain=cb.checked;if(skipAgain)set(localStorage,OFF,'1');else del(localStorage,OFF)});label.appendChild(cb);label.appendChild(document.createTextNode(' '+t.off));panel.appendChild(label);box.appendChild(panel);document.body.appendChild(box);document.documentElement.classList.add('k-intro-open');document.documentElement.classList.remove('k-intro-pending');box.addEventListener('keydown',function(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(!!document.getElementById('q')&&!last);return}if(e.key==='Tab'){var items=[...box.querySelectorAll('button,a,input')],i=items.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();items.at(-1).focus()}else if(!e.shiftKey&&i===items.length-1){e.preventDefault();items[0].focus()}}});(ex.getBoundingClientRect().bottom>innerHeight?skip:ex).focus({preventScroll:true});teaser(box,panel)}

/* c19 Intro STING: 2.6 s logo moment. Deep black, glossy black floor with gold light pool and haze (no grid), official flat K drop (impact at 0.75 s), core flash, anamorphic streak, sparks, sheen, reflection; then the K flies into the real logo, so the last frame IS the choices screen.
   flat real K drop with a small bounce, K flies into the real logo of the choices screen, so the last frame IS the choices screen.
   Sound is never requested until an explicit tap. Reduced motion / Save-Data: choices at once (+ "Play intro"). */
function teaser(root,panel){
 var manual=manualOnce;manualOnce=false;
 var de=document.documentElement.lang==='de',motion=matchMedia('(prefers-reduced-motion:reduce)'),conn=navigator.connection;
 var base=window.KALLUBI_MEDIA_BASE||'/media/';
 function offerPlay(){if(!root.isConnected||root.querySelector('#kIntroPlay'))return;var b=el('button','k-intro-btn k-intro-ghost',de?'Intro abspielen':'Play intro');b.id='kIntroPlay';b.type='button';b.onclick=function(e){e.stopPropagation();filmOff=false;manualOnce=true;draw()};panel.appendChild(b)}
 function limited(){return !manual&&(motion.matches||(conn&&conn.saveData))}
 root.classList.add('kv2');
 if(filmOff||limited()){root.classList.add('k-intro-still');root.dataset.teaser='choices';offerPlay();return}
 filmOff=true;root.classList.remove('k-intro-still');root.classList.add('kv2-playing');root.dataset.teaser='playing';
 var NS='http://www.w3.org/2000/svg';
 function S(tag,a,parent){var e=document.createElementNS(NS,tag);for(var k in a)e.setAttribute(k,a[k]);if(parent)parent.appendChild(e);return e}
 function clamp(x){return x<0?0:x>1?1:x}function seg(t,a,b){return clamp((t-a)/(b-a))}
 function eo(x){return 1-Math.pow(1-x,3)}function ei(x){return x*x*x}function eio(x){return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2}
 function eback(x){var c=1.70158,d=c+1;return 1+d*Math.pow(x-1,3)+c*Math.pow(x-1,2)}
 var gid=0;function gold(svg){var id='kv2g'+(++gid),d=S('defs',{},svg),g=S('linearGradient',{id:id,x1:'0',y1:'0',x2:'0',y2:'1'},d);[['0','#fde29c'],['.28','#efc472'],['.5','#e2b15c'],['.83','#a57532'],['1','#986d2e']].forEach(function(s){S('stop',{offset:s[0],'stop-color':s[1]},g)});return 'url(#'+id+')'}
 // ---- stage
 var stage=el('div','kv2-stage');stage.setAttribute('aria-hidden','true');root.insertBefore(stage,panel);
 // ---- v2.1 depth layers (pre-blurred gradients only, transforms/opacity animated: phone-safe)
 var bg=el('div','kv21-bg');stage.appendChild(bg);
 var beams=[el('div','kv21-beam')];beams.forEach(function(b){stage.appendChild(b)});
 var grid=el('div','kv21-grid'),gridIn=el('div','kv21-gridin');grid.appendChild(gridIn);stage.appendChild(grid);
 var bok=el('div','kv21-bokeh');stage.appendChild(bok);var parts=[],sparks=[];
 var seed=11;function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
 for(var pi=0;pi<11;pi++){var d=el('i');var z=rnd();d.className='kv21-p'+(z>.75?' kv21-pl':'');bok.appendChild(d);parts.push({e:d,x:rnd(),y:rnd()*.62,z:z,s:3+Math.pow(z,2)*20,a:.35+.5*rnd(),v:(rnd()-.5)*.03,ph:rnd()*6.28})}
 var line=el('div','kv2-line');stage.appendChild(line);
 var strip=el('div','kv2-strip');stage.appendChild(strip);
 var CAP=de?[['Jeder Block. ','Live.'],['Sieh, was ','kommt.'],['Kenne die ','Gebühr.'],['Bezahlt in ','BSV.']]:[['Every block. ','Live.'],['See what’s ','next.'],['Know the ','fee.'],['Get paid in ','BSV.']];
 var portrait=innerHeight/innerWidth>1.25,VB=portrait?'50 40 300 190':'0 40 400 190',OX=portrait?-40:0;var scenes=[],T0=[99,99,99,99],T1=[99,99,99,99];/* sting: no scenes */
 CAP.forEach(function(c,i){var s=el('div','kv2-scene');var art=S('svg',{viewBox:VB,class:'kv2-art'+(i===0?' kv2-art-chain':'')});s.appendChild(art);var cap=el('p','kv2-cap');cap.appendChild(document.createTextNode(c[0]));cap.appendChild(el('b',null,c[1]));s.appendChild(cap);stage.appendChild(s);scenes.push({el:s,art:art,cap:cap,parts:{}})});
 // S1 chain of blocks
 (function(p,svg){var g=gold(svg),d0=S('defs',{},svg),bf=S('linearGradient',{id:'kv21bf',x1:'0',y1:'0',x2:'0',y2:'1'},d0);S('stop',{offset:'0','stop-color':'#23201a'},bf);S('stop',{offset:'1','stop-color':'#0a0a0a'},bf);var rg=S('radialGradient',{id:'kv21rg'},d0);S('stop',{offset:'0','stop-color':'#fde29c','stop-opacity':'.55'},rg);S('stop',{offset:'.45','stop-color':'#e2b15c','stop-opacity':'.18'},rg);S('stop',{offset:'1','stop-color':'#e2b15c','stop-opacity':'0'},rg);var grp=S('g',{},svg);p.grp=grp;p.blocks=[];p.halo=S('circle',{cx:430,cy:120,r:78,fill:'url(#kv21rg)'},grp);for(var i=0;i<6;i++){var b=S('g',{},grp);if(i>0)S('line',{x1:i*80-20,y1:120,x2:i*80,y2:120,stroke:'#e2b15c','stroke-opacity':'.45','stroke-width':'3'},grp);var newest=i===5;S('rect',{x:i*80,y:90,width:60,height:60,rx:12,fill:newest?g:'url(#kv21bf)',stroke:newest?'#fff1c9':g,'stroke-opacity':newest?'.7':'1','stroke-width':newest?'1.5':'2'},b);if(!newest)S('rect',{x:i*80+6,y:93,width:48,height:1.5,rx:.75,fill:'#fde29c','fill-opacity':'.35'},b);[[11,104,32],[11,117,24],[11,130,29]].forEach(function(r){S('rect',{x:i*80+r[0],y:r[1],width:r[2],height:5,rx:2.5,fill:newest?'#1a1305':'#e2b15c','fill-opacity':newest?'.55':'.5'},b)});p.blocks.push(b)}p.pulse=S('rect',{x:0,y:118.5,width:26,height:3,rx:1.5,fill:'#fffaf0'},grp);grp.setAttribute('transform','translate(10 0)')})(scenes[0].parts,scenes[0].art);
 // S2 mempool dots flowing into the next block
 (function(p,svg){var g=gold(svg);S('rect',{x:262+OX,y:64,width:112,height:112,rx:16,fill:'none',stroke:'#e2b15c','stroke-width':'3','stroke-dasharray':'10 8'},svg);p.dots=[];for(var i=0;i<12;i++){var tx=284+OX+(i%4)*23,ty=88+Math.floor(i/4)*32,sx=(portrait?66:6)+((i*53)%(portrait?140:200)),sy=60+((i*37)%124);p.dots.push({c:S('circle',{cx:sx,cy:sy,r:7,fill:g},svg),sx:sx,sy:sy,tx:tx,ty:ty,d:i*.028})}})(scenes[1].parts,scenes[1].art);
 // S3 fee gauge
 (function(p,svg){var g=gold(svg);S('path',{d:'M90 180 A110 110 0 0 1 310 180',fill:'none',stroke:'#24242b','stroke-width':'20','stroke-linecap':'round'},svg);p.arc=S('path',{d:'M90 180 A110 110 0 0 1 310 180',fill:'none',stroke:g,'stroke-width':'20','stroke-linecap':'round','pathLength':'100','stroke-dasharray':'0 100'},svg);p.needle=S('g',{},svg);S('path',{d:'M196 180 L200 92 L204 180 Z',fill:'#f5f1e8'},p.needle);S('circle',{cx:200,cy:180,r:13,fill:g},svg)})(scenes[2].parts,scenes[2].art);
 // S4 Pay with BSV button + tap + check
 (function(p,svg){var g=gold(svg);p.btn=S('g',{},svg);S('rect',{x:80,y:76,width:240,height:68,rx:34,fill:g},p.btn);var tx=S('text',{x:200,y:118,'text-anchor':'middle','font-size':'25','font-weight':'800',fill:'#1a1305','font-family':'Inter,system-ui,sans-serif'},p.btn);tx.textContent='Pay with BSV';p.ptr=S('circle',{cx:330,cy:210,r:15,fill:'none',stroke:'#f5f1e8','stroke-width':'3'},svg);p.chk=S('g',{},svg);S('circle',{cx:200,cy:196,r:24,fill:'#141419',stroke:'#e2b15c','stroke-width':'3'},p.chk);S('path',{d:'M189 196 l8 8 l15 -16',fill:'none',stroke:'#fde29c','stroke-width':'4.5','stroke-linecap':'round','stroke-linejoin':'round'},p.chk)})(scenes[3].parts,scenes[3].art);
 // K
 var glow=el('div','kv2-glow');stage.appendChild(glow); var cam=el('div','kv21-cam');stage.appendChild(cam);var floor=el('div','kv21-floor');cam.appendChild(floor);var bloom=el('div','kv21-bloom');cam.appendChild(bloom);var core=el('div','kv21-core');cam.appendChild(core);var flare=el('div','kv21-flare');cam.appendChild(flare);var streak=el('div','kv21-streak');cam.appendChild(streak);var spk=el('div','kv21-sparks');cam.appendChild(spk);for(var si=0;si<12;si++){var sp=el('i','kv21-spark');spk.appendChild(sp);var ang=(rnd()<.5?Math.PI:0)+(rnd()-.5)*1.5-.25;sparks.push({e:sp,a:ang,v:.5+rnd()*1.0,l:14+rnd()*46,d:rnd()*.09,w:rnd()>.7?2:1.5})}
 var K=el('img','kv2-k');K.src=window.KALLUBI_INTRO_MARK||base+'kallubi-mark.svg';K.alt='';K.decoding='sync';var refl=K.cloneNode(false);refl.className='kv21-refl';cam.appendChild(refl);var rim=K.cloneNode(false);rim.className='kv21-rim';cam.appendChild(rim);cam.appendChild(K);var sheen=el('div','kv21-sheen'),sheenIn=el('div','kv21-sheenin');sheen.appendChild(sheenIn);cam.appendChild(sheen);
 var kick=panel.querySelector('.k-intro-kick'),logo=panel.querySelector('.k-intro-logo'),wm=logo.cloneNode(false);wm.removeAttribute('id');wm.className='k-intro-logo kv2-wm';wm.alt='';wm.setAttribute('aria-hidden','true');kick.appendChild(wm);
 var items=[[panel.querySelector('.k-intro-line-first'),5.45,5.9],[panel.querySelector('.k-intro-line-gold'),5.6,6.05],[panel.querySelector('.k-intro-sub'),5.85,6.25],[panel.querySelector('.k-intro-routes'),6.05,6.45],[panel.querySelector('.k-intro-off'),6.2,6.6]];
 var END=6.65,SEND=2.6,HOLD=1.35,curS=0;function map(s){return s<HOLD?s+3:4.35+(s-HOLD)*(END-4.35)/(SEND-HOLD)}var TRACK=(get(localStorage,'kallubi-intro-track')||'c').replace(/[^a-c]/g,'')||'c';var PX0=.1243,PY0=.0912,PW=.7514,KASP=109.65/80.43,LK=.1766;
 var show=el('button','k-intro-show',de?'Direkt zur Auswahl':'Show choices');show.type='button';show.id='kIntroChoices';show.onclick=function(){finish()};panel.appendChild(show);
 var sound=el('button','k-intro-sound','🔇');sound.type='button';sound.id='kIntroSound';panel.appendChild(sound);
 var audio=null,soundOn=false,dead=false,done=false,raf=0,start=0,pausedAt=-1,debugT=-1;
 function soundLabel(){sound.textContent=soundOn?'🔊':'🔇';sound.setAttribute('aria-pressed',String(soundOn));sound.title=de?(soundOn?'Ton ausschalten':'Ton einschalten'):(soundOn?'Turn sound off':'Turn sound on');sound.setAttribute('aria-label',sound.title);root.dataset.sound=soundOn?'on':'off'}soundLabel();
 function now(){return debugT>=0?debugT:pausedAt>=0?pausedAt:(performance.now()-start)/1000}
 function stopAudio(){if(!audio)return;audio.pause();audio.removeAttribute('src');audio.load();audio.remove();audio=null}
 sound.onclick=function(e){e.stopPropagation();if(dead||done)return;if(soundOn){soundOn=false;soundLabel();if(audio){audio.pause();audio.muted=true}return}soundOn=true;
  if(!audio){audio=el('audio');audio.id='kIntroAudio';audio.preload='auto';audio.src=base+'kallubi-intro-sting-'+TRACK+'.m4a?v=c19-sting';audio.setAttribute('aria-hidden','true');audio.addEventListener('error',function(){soundOn=false;soundLabel()});audio.addEventListener('ended',stopAudio);root.appendChild(audio)}
  audio.muted=false;try{audio.currentTime=now()}catch(x){}var p=audio.play();if(p&&p.catch)p.catch(function(){soundOn=false;soundLabel()});soundLabel()};
 function vis(e,o){e.style.opacity=o;e.style.visibility=o<=0?'hidden':'visible'}
 function render(s){curS=s;renderO(map(s));var kh=Math.min(innerHeight*.42,innerWidth*.62),lo=s<.75?seg(s,.06,.3):1-seg(s,.75,.9);vis(line,lo*.9);line.style.top=(innerHeight/2+kh*.409)+'px';line.style.transform='translate(-50%,-50%) scaleX('+(.08+.92*eo(seg(s,.06,.7)))+')'}
 function renderO(t){
  // opening line 0-0.5
  vis(line,t<.5?1:0);line.style.transform='translate(-50%,-50%) scaleX('+eo(seg(t,.04,.42))+')';
  // scenes: hard cuts
  var cur=-1;for(var i=0;i<4;i++){var on=t>=T0[i]&&t<T1[i];vis(scenes[i].el,on?1:0);if(on)cur=i}
  if(cur>=0){var s=scenes[cur],lt=t-T0[cur],cp=eo(seg(lt,0,.14));s.cap.style.opacity=cp;s.cap.style.transform='translateY('+((1-cp)*14)+'px)';
   var P=s.parts,u=seg(lt,0,.75);
   if(cur===0){var sl=eio(seg(lt,.05,.5));P.grp.setAttribute('transform','translate('+(10-80*sl)+' 0)');P.blocks[0].setAttribute('opacity',1-sl);var nb=P.blocks[5],k=seg(lt,.3,.62),sc=k<=0?.001:eback(k);nb.setAttribute('transform','translate(430 120) scale('+sc+') translate(-430 -120)');P.halo.setAttribute('opacity',k);P.halo.setAttribute('transform','translate(430 120) scale('+(k<=0?.001:.6+.4*eo(k))+') translate(-430 -120)');var pu=seg(lt,0,.42);P.pulse.setAttribute('x',70+ (400-70)*eio(pu));P.pulse.setAttribute('opacity',pu>0&&pu<1?1:0)}
   if(cur===1){P.dots.forEach(function(d){var k=eio(seg(lt,.04+d.d,.5+d.d));d.c.setAttribute('cx',d.sx+(d.tx-d.sx)*k);d.c.setAttribute('cy',d.sy+(d.ty-d.sy)*k)})}
   if(cur===2){var k2=seg(lt,.05,.6),ang=-75+ (-8- -75)*0; var a=lt<.08?60:(60-(60+62)*eback(seg(lt,.08,.55)));P.needle.setAttribute('transform','rotate('+a+' 200 180)');P.arc.setAttribute('stroke-dasharray',(14*eo(k2))+' 100')}
   if(cur===3){var mv=eio(seg(lt,0,.3));P.ptr.setAttribute('cx',330-(330-236)*mv);P.ptr.setAttribute('cy',210-(210-118)*mv);var pr=seg(lt,.3,.36),rl=seg(lt,.36,.46),ps=1-.05*pr+.05*rl;P.btn.setAttribute('transform','translate(200 110) scale('+ps+') translate(-200 -110)');P.ptr.setAttribute('opacity',lt<.5?1:0);var ck=seg(lt,.42,.62);P.chk.setAttribute('opacity',ck>0?1:0);P.chk.setAttribute('transform','translate(200 196) scale('+(ck>0?eback(ck):.001)+') translate(-200 -196)')}
   var ss=seg(lt,0,.16);vis(strip,ss>0&&ss<1?1:0);strip.style.transform='translateX('+(-40+140*ss)+'vw)';var r=s.cap.getBoundingClientRect();strip.style.top=(r.top-14)+'px'}else vis(strip,0);
  // K drop 3.5-3.75, bounce to 4.05, fly into logo 4.5-5.15
  var vw=innerWidth,vh=innerHeight,kh=Math.min(vh*.42,vw*.62),kw=kh/KASP,cx=vw/2-kw/2,cy=vh/2-kh/2;
  K.style.width=kw+'px';K.style.height=kh+'px';K.style.left=cx+'px';K.style.top=cy+'px';
  var lr=logo.getBoundingClientRect();
  if(t<3.5||t>=5.15||!lr.width){vis(K,0)}else{vis(K,1);var dy=0,sx=1,sy=1,sh=0;
   if(t<3.75){dy=-(vh*.7)*(1-ei(seg(t,3.5,3.75)))}else if(t<4.05){var b=seg(t,3.75,4.05);if(b<.25){var q=b/.25;sy=1-.08*Math.sin(q*Math.PI/2);sx=1+.05*Math.sin(q*Math.PI/2)}else{var q2=(b-.25)/.75;sy=.92+.08*eo(Math.min(1,q2*2));sx=1.05-.05*eo(Math.min(1,q2*2));dy=-kh*.035*Math.sin(q2*Math.PI)}sh=(t<3.87)?Math.sin(t*170)*5*(1-seg(t,3.75,3.87)):0}
   var tx=0,ty=0,ts=1;if(t>=4.5){var m=eio(seg(t,4.5,5.15)),pw=lr.width*LK,iw=pw/PW,s2=iw/kw,ix=lr.left-PX0*iw,iy=lr.top-PY0*(iw*KASP);tx=(ix-cx)*m;ty=(iy-cy)*m;ts=1+(s2-1)*m}
   K.style.transformOrigin='50% 100%';
   K.style.transform='translate('+(tx+sh)+'px,'+(ty+dy)+'px) scale('+(ts*sx)+','+(ts*sy)+')';if(t>=4.5)K.style.transformOrigin='0 0',K.style.transform='translate('+tx+'px,'+ty+'px) scale('+ts+')'}
  glow.style.width=glow.style.height=(kh*2.1)+'px';glow.style.left=(vw/2-kh*1.05)+'px';glow.style.top=(vh/2-kh*1.05)+'px';vis(glow,0&&t<3.75?0:t<4.05?.7*eo(seg(t,3.75,4.05)):t<4.5?.7:.7*(1-seg(t,4.5,5.0)));
  // real logo: K first, wordmark wipes in from the K
  if(t<5.15){vis(kick,0);vis(wm,0)}else{vis(kick,1);var w=eo(seg(t,5.2,5.7));logo.style.clipPath=w>=1?'':'inset(-4px '+((1-LK)*100)+'% -4px -4px)';vis(wm,w>=1?0:w);wm.style.transform='translateX('+((1-w)*-18)+'px)'}
  items.forEach(function(it){if(!it[0])return;var k=eo(seg(t,it[1],it[2]));vis(it[0],k);it[0].style.transform=k>=1?'':'translateY('+((1-k)*14)+'px)'});
  stage.style.backgroundColor='rgba(7,7,10,'+(1-seg(t,5.4,6.4))+')';
  render21(t,vw,vh,kw,kh,cx,cy);
  var c=1-seg(t,5.6,6.0);vis(show,c);vis(sound,soundOn?Math.max(c,0):c);
 }
 function render21(t,vw,vh,kw,kh,cx,cy){
  var fadeEnd=1-seg(t,5.0,6.2);bg.style.opacity=fadeEnd;bok.style.opacity=fadeEnd;
  var kick=t>=3.75?Math.exp(-(t-3.75)*6):0,flash=t>=3.75?Math.exp(-(t-3.75)*16):0,build=seg(t,2.75,3.72),imp=t>=3.75?seg(t,3.75,4.6):0;
  beams[0].style.transform='translate3d('+((-25+50*seg(t,0,6.6))*vw/100)+'px,0,0) rotate(20deg)';beams[0].style.opacity=(.5+.5*build+1.2*kick)*fadeEnd;
  // perspective grid floor (tech look), horizon = K floor line
  var hz=vh/2+kh*.409;var feather=vh*.14;grid.style.top=(hz-feather)+'px';grid.style.height=(vh+feather)+'px';grid.style.setProperty('--kv21-feather',feather+'px');grid.style.opacity=Math.min(1,.72+.5*kick)*fadeEnd*eo(seg(curS,0,.35));/* no-grid look: glossy black floor + gold light pool + haze */
  // particles: few, sharp, drifting
  parts.forEach(function(p){var px=((p.x+p.v*t*(1+p.z*2)+1)%1)*vw,py=p.y*vh-t*10*(1+p.z);p.e.style.width=p.e.style.height=p.s+'px';p.e.style.transform='translate3d('+(px-p.s/2)+'px,'+(py-p.s/2)+'px,0)';p.e.style.opacity=p.a*(.7+.3*Math.sin(t*2.3+p.ph))*(1+kick)});
  var cs=t<3.5?1:t<4.5?1+.07*(1-eo(seg(t,3.5,4.5))):1;cam.style.transform='scale('+cs+')';
  var kcx=vw/2,kcy=vh/2,show=t>=3.75&&t<4.6,fl=show?eo(seg(t,3.75,3.9))*(1-seg(t,4.45,4.6)):0;
  vis(floor,fl);floor.style.top=hz+'px';floor.style.width=(vw*1.3)+'px';floor.style.left=(-vw*.15)+'px';
  vis(refl,fl*.7);refl.style.width=kw+'px';refl.style.height=kh+'px';refl.style.left=cx+'px';refl.style.top=(cy+kh*.818)+'px';
  // K rim light + sheen follow the K exactly
  [rim,sheen].forEach(function(e){e.style.left=K.style.left;e.style.top=K.style.top;e.style.width=K.style.width;e.style.height=K.style.height;e.style.transform=K.style.transform;e.style.transformOrigin=K.style.transformOrigin});
  var kvis=K.style.visibility==='visible';vis(rim,kvis?(.14+.3*kick)*(1-seg(t,4.45,4.7)):0);
  if(!sheen.style.maskImage){sheen.style.webkitMaskImage=sheen.style.maskImage='url("'+K.src+'")'}
  var sw=seg(t,3.76,4.16);vis(sheen,kvis&&sw>0&&sw<1?1:0);sheenIn.style.transform='translate3d('+(-120+260*eio(sw))+'%,0,0) skewX(-20deg)';
  // impact: localized core flash + tight bloom + anamorphic streak + motion-streaked sparks
  var bs=kh*1.9;bloom.style.width=bloom.style.height=bs+'px';bloom.style.left=(kcx-bs/2)+'px';bloom.style.top=(kcy-bs/2)+'px';vis(bloom,t<3.75?0:(.16+.4*kick)*(1-seg(t,4.45,4.6)));
  var cz=kh*1.05;core.style.width=core.style.height=cz+'px';core.style.left=(kcx-cz/2)+'px';core.style.top=(kcy-cz/2)+'px';vis(core,t<3.75?0:Math.min(1,flash*.75)*(1-seg(t,4.45,4.6)));core.style.transform='scale('+(.7+.5*eo(seg(t,3.75,3.95)))+')';
  var fs=.3+.7*eo(seg(t,3.75,3.9));vis(flare,t<3.75?0:Math.min(1,.25+kick)*(1-seg(t,4.35,4.6)));flare.style.top=(kcy-40)+'px';flare.style.transform='scaleX('+fs+')';
  vis(streak,t<3.75?0:Math.min(1,.2+1.1*kick)*(1-seg(t,4.35,4.6)));streak.style.top=(kcy-1)+'px';streak.style.transform='scaleX('+fs+')';
  sparks.forEach(function(p){var lt=t-3.75-p.d;if(lt<0||lt>.7){p.e.style.opacity=0;return}var dist=p.v*kh*1.25*(1-Math.exp(-lt*5)),sp=p.v*Math.exp(-lt*5),len=p.l*(.25+sp*1.4),x=kcx+Math.cos(p.a)*(kw*.45+dist),y=kcy+kh*.3+Math.sin(p.a)*(dist*.6)+lt*lt*kh*.9;
   p.e.style.width=p.w+'px';p.e.style.height=len+'px';p.e.style.transform='translate3d('+x+'px,'+y+'px,0) rotate('+(p.a*180/Math.PI+90)+'deg) translate(-50%,0)';p.e.style.opacity=(1-lt/.7)*Math.min(1,lt*25)});
 }
 function clearInline(){if(wm.parentNode)wm.remove();logo.style.clipPath='';[kick].concat(items.map(function(i){return i[0]})).forEach(function(e){if(e){e.style.opacity='';e.style.visibility='';e.style.transform='';e.style.clipPath=''}})}
 function finish(){if(dead||done)return;done=true;cancelAnimationFrame(raf);stage.remove();show.remove();sound.remove();clearInline();root.classList.remove('kv2-playing');root.classList.add('kv2-done');root.dataset.teaser='choices';if(!soundOn)stopAudio();}
 function frame(){if(dead||done)return;var t=now();if(t>=SEND){render(SEND);finish();return}render(t);if(audio&&soundOn&&!audio.paused&&debugT<0&&Math.abs(audio.currentTime-t)>.15&&t<8){try{audio.currentTime=t}catch(x){}}raf=requestAnimationFrame(frame)}
 function onVis(){if(document.hidden){if(pausedAt<0){pausedAt=now();if(audio)audio.pause()}}else if(pausedAt>=0){start=performance.now()-pausedAt*1000;pausedAt=-1;if(audio&&soundOn){var p=audio.play();if(p&&p.catch)p.catch(function(){})}}}
 function interact(e){if(e.target.closest('#kIntroSound,.k-intro-top'))return;if(e.type==='keydown'){if(e.key==='Tab'||e.key==='Shift'||e.key==='Escape')return;finish();return}if(e.target.closest('button,a,input,label')&&e.target!==show)return;if(e.target===show)return;e.preventDefault();finish()}
 root.addEventListener('pointerdown',interact,true);root.addEventListener('keydown',interact,true);document.addEventListener('visibilitychange',onVis);
 function pref(){if(limited()){root.classList.add('k-intro-still');finish()}}if(motion.addEventListener)motion.addEventListener('change',pref);
 stopFilm=function(){dead=true;cancelAnimationFrame(raf);stopAudio();document.removeEventListener('visibilitychange',onVis);if(motion.removeEventListener)motion.removeEventListener('change',pref);root.removeEventListener('pointerdown',interact,true);root.removeEventListener('keydown',interact,true);stopFilm=null};
 panel.tabIndex=-1;panel.focus({preventScroll:true});
 render(0);
 if(window.KALLUBI_INTRO_DEBUG)window.__kIntroV2={seek:function(t){debugT=t;cancelAnimationFrame(raf);if(t>=SEND){render(SEND);finish()}else render(t)},end:SEND};
 function go(){if(dead||done)return;start=performance.now();raf=requestAnimationFrame(frame)}
 if(K.complete)go();else{K.onload=go;K.onerror=go;setTimeout(function(){if(!start)go()},600)}
}
function open(replay){filmOff=false;last=replay?document.activeElement:null;skipAgain=get(localStorage,OFF)==='1';draw()}
function init(){var about=document.getElementById('aboutIntro');if(about){about.hidden=false;about.onclick=()=>open(true)}if(auto)open(false)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();})();
