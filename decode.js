/* c18 raw transaction decoder. Runs only in the browser: decodes, never sends or broadcasts.
   Optional "Load" fetches a public raw tx by TXID (Kallubi node first, WhatsOnChain fallback). */
(function(){'use strict';var K=window.KP;
var EXAMPLE='0100000001006ef9e004fcbb06bbbd3b90dc2ea81f7b18ed632edb5631e4d4c2feaa4523af010000006b4830450221009da05627e090dbaf41b04817cae81f99d7ce66d92e09ef38383629cf4615421102206f848f0e32ffbd91ec723eb30f1887458ab80a1f9b3f259ea610a06d3190b02a412102ae9eb976ec90daf12cfa17e5430ebddc1451342f544b328d63548a9987ef65a6ffffffff02dc050000000000001976a914b46b837e2cdb72593ecea49356f76d7566a5d06988acbd650000000000001976a914f51daf001f1a56e50d6854329f261048ddc2324a88ac00000000';
var MAX_HEX=4*1024*1024; /* 2 MB transactions are plenty for a browser tool */
/* ---------- bytes ---------- */
function hexToBytes(h){var b=new Uint8Array(h.length/2);for(var i=0;i<b.length;i++)b[i]=parseInt(h.substr(i*2,2),16);return b}
function toHex(b){var s='';for(var i=0;i<b.length;i++)s+=(b[i]<16?'0':'')+b[i].toString(16);return s}
function rev(b){return Uint8Array.from(b).reverse()}
function Reader(b){this.b=b;this.p=0}
Reader.prototype.need=function(n){if(this.p+n>this.b.length)throw new Error('short');};
Reader.prototype.u8=function(){this.need(1);return this.b[this.p++]};
Reader.prototype.u32=function(){this.need(4);var b=this.b,p=this.p;this.p+=4;return (b[p]|(b[p+1]<<8)|(b[p+2]<<16))+b[p+3]*16777216};
Reader.prototype.u64=function(){var lo=this.u32(),hi=this.u32();return BigInt(hi)*4294967296n+BigInt(lo)};
Reader.prototype.vi=function(){var x=this.u8();if(x<0xfd)return x;if(x===0xfd){this.need(2);var v=this.b[this.p]|(this.b[this.p+1]<<8);this.p+=2;return v}if(x===0xfe)return this.u32();var big=this.u64();if(big>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('varint');return Number(big)};
Reader.prototype.bytes=function(n){this.need(n);var s=this.b.subarray(this.p,this.p+n);this.p+=n;return s};
/* ---------- hashes ---------- */
async function sha256(b){return new Uint8Array(await crypto.subtle.digest('SHA-256',b))}
async function dsha(b){return sha256(await sha256(b))}
function ripemd160(msg){ /* compact RIPEMD-160 (public domain algorithm) */
  var zl=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,7,4,13,1,10,6,15,3,12,0,9,5,2,14,11,8,3,10,14,4,9,15,8,1,2,7,0,6,13,11,5,12,1,9,11,10,0,8,12,4,13,3,7,15,14,5,6,2,4,0,5,9,7,12,2,10,14,1,3,8,11,6,15,13],
  zr=[5,14,7,0,9,2,11,4,13,6,15,8,1,10,3,12,6,11,3,7,0,13,5,10,14,15,8,12,4,9,1,2,15,5,1,3,7,14,6,9,11,8,12,2,10,0,4,13,8,6,4,1,3,11,15,0,5,12,2,13,9,7,10,14,12,15,10,4,1,5,8,7,6,2,13,14,0,3,9,11],
  sl=[11,14,15,12,5,8,7,9,11,13,14,15,6,7,9,8,7,6,8,13,11,9,7,15,7,12,15,9,11,7,13,12,11,13,6,7,14,9,13,15,14,8,13,6,5,12,7,5,11,12,14,15,14,15,9,8,9,14,5,6,8,6,5,12,9,15,5,11,6,8,13,12,5,12,13,14,11,8,5,6],
  sr=[8,9,9,11,13,15,15,5,7,7,8,11,14,14,12,6,9,13,15,7,12,8,9,11,7,7,12,7,6,15,13,11,9,7,15,11,8,6,6,14,12,13,5,14,13,13,7,5,15,5,8,11,14,14,6,14,6,9,12,9,12,5,15,8,8,5,12,9,12,5,14,6,8,13,6,5,15,13,11,11],
  hl=[0,0x5a827999,0x6ed9eba1,0x8f1bbcdc,0xa953fd4e],hr=[0x50a28be6,0x5c4dd124,0x6d703ef3,0x7a6d76e9,0];
  function f(j,x,y,z){return j<16?(x^y^z):j<32?((x&y)|(~x&z)):j<48?((x|~y)^z):j<64?((x&z)|(y&~z)):(x^(y|~z))}
  function rl(x,n){return (x<<n)|(x>>>(32-n))}
  var len=msg.length,ml=((len+8)>>6)+1,w=new Uint32Array(ml*16),i;
  for(i=0;i<len;i++)w[i>>2]|=msg[i]<<((i%4)*8);w[len>>2]|=0x80<<((len%4)*8);w[ml*16-2]=(len*8)>>>0;w[ml*16-1]=Math.floor(len/536870912);
  var h0=0x67452301,h1=0xefcdab89,h2=0x98badcfe,h3=0x10325476,h4=0xc3d2e1f0;
  for(var o=0;o<w.length;o+=16){var al=h0,bl=h1,cl=h2,dl=h3,el=h4,ar=h0,br=h1,cr=h2,dr=h3,er=h4,t;
    for(var j=0;j<80;j++){var r=j>>4;
      t=(rl((al+f(j,bl,cl,dl)+w[o+zl[j]]+hl[r])|0,sl[j])+el)|0;al=el;el=dl;dl=rl(cl,10);cl=bl;bl=t;
      t=(rl((ar+f(79-j,br,cr,dr)+w[o+zr[j]]+hr[r])|0,sr[j])+er)|0;ar=er;er=dr;dr=rl(cr,10);cr=br;br=t;}
    t=(h1+cl+dr)|0;h1=(h2+dl+er)|0;h2=(h3+el+ar)|0;h3=(h4+al+br)|0;h4=(h0+bl+cr)|0;h0=t;}
  var out=new Uint8Array(20),hs=[h0,h1,h2,h3,h4];for(i=0;i<20;i++)out[i]=(hs[i>>2]>>>((i%4)*8))&255;return out}
var B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(bytes){var d=[0];for(var i=0;i<bytes.length;i++){var c=bytes[i];for(var j=0;j<d.length;j++){c+=d[j]<<8;d[j]=c%58;c=(c/58)|0}while(c){d.push(c%58);c=(c/58)|0}}
  var s='';for(var k=0;k<bytes.length&&bytes[k]===0;k++)s+='1';for(var q=d.length-1;q>=0;q--)s+=B58[d[q]];return s}
async function addr(h160,ver){var p=new Uint8Array(21);p[0]=ver;p.set(h160,1);var c=await dsha(p);var f=new Uint8Array(25);f.set(p);f.set(c.subarray(0,4),21);return b58(f)}
/* ---------- script ---------- */
var OPS={0:'OP_0',76:'OP_PUSHDATA1',77:'OP_PUSHDATA2',78:'OP_PUSHDATA4',79:'OP_1NEGATE',80:'OP_RESERVED',97:'OP_NOP',98:'OP_VER',99:'OP_IF',100:'OP_NOTIF',101:'OP_VERIF',102:'OP_VERNOTIF',103:'OP_ELSE',104:'OP_ENDIF',105:'OP_VERIFY',106:'OP_RETURN',107:'OP_TOALTSTACK',108:'OP_FROMALTSTACK',109:'OP_2DROP',110:'OP_2DUP',111:'OP_3DUP',112:'OP_2OVER',113:'OP_2ROT',114:'OP_2SWAP',115:'OP_IFDUP',116:'OP_DEPTH',117:'OP_DROP',118:'OP_DUP',119:'OP_NIP',120:'OP_OVER',121:'OP_PICK',122:'OP_ROLL',123:'OP_ROT',124:'OP_SWAP',125:'OP_TUCK',126:'OP_CAT',127:'OP_SPLIT',128:'OP_NUM2BIN',129:'OP_BIN2NUM',130:'OP_SIZE',131:'OP_INVERT',132:'OP_AND',133:'OP_OR',134:'OP_XOR',135:'OP_EQUAL',136:'OP_EQUALVERIFY',137:'OP_RESERVED1',138:'OP_RESERVED2',139:'OP_1ADD',140:'OP_1SUB',141:'OP_2MUL',142:'OP_2DIV',143:'OP_NEGATE',144:'OP_ABS',145:'OP_NOT',146:'OP_0NOTEQUAL',147:'OP_ADD',148:'OP_SUB',149:'OP_MUL',150:'OP_DIV',151:'OP_MOD',152:'OP_LSHIFT',153:'OP_RSHIFT',154:'OP_BOOLAND',155:'OP_BOOLOR',156:'OP_NUMEQUAL',157:'OP_NUMEQUALVERIFY',158:'OP_NUMNOTEQUAL',159:'OP_LESSTHAN',160:'OP_GREATERTHAN',161:'OP_LESSTHANOREQUAL',162:'OP_GREATERTHANOREQUAL',163:'OP_MIN',164:'OP_MAX',165:'OP_WITHIN',166:'OP_RIPEMD160',167:'OP_SHA1',168:'OP_SHA256',169:'OP_HASH160',170:'OP_HASH256',171:'OP_CODESEPARATOR',172:'OP_CHECKSIG',173:'OP_CHECKSIGVERIFY',174:'OP_CHECKMULTISIG',175:'OP_CHECKMULTISIGVERIFY',176:'OP_NOP1',177:'OP_NOP2',178:'OP_NOP3'};
for(var n=1;n<=16;n++)OPS[80+n]='OP_'+n;
function parseScript(s){var out=[],p=0;while(p<s.length){var op=s[p++],len=-1;
  if(op>=1&&op<=75)len=op;else if(op===76){if(p+1>s.length)return {ops:out,bad:true};len=s[p];p+=1}else if(op===77){if(p+2>s.length)return {ops:out,bad:true};len=s[p]|(s[p+1]<<8);p+=2}else if(op===78){if(p+4>s.length)return {ops:out,bad:true};len=(s[p]|(s[p+1]<<8)|(s[p+2]<<16))+s[p+3]*16777216;p+=4}
  if(len>=0){if(p+len>s.length)return {ops:out,bad:true};out.push({op:op,data:s.subarray(p,p+len)});p+=len}else out.push({op:op});
  /* after a top-level OP_RETURN the rest is data in BSV; keep parsing pushes for display */
 }return {ops:out,bad:false}}
function asm(parsed,limit){limit=limit||600;var s=parsed.ops.map(function(o){return o.data?(o.data.length?toHex(o.data):'OP_0'):(OPS[o.op]||('OP_UNKNOWN'+o.op))}).join(' ');if(parsed.bad)s+=' [error]';return s.length>limit?s.slice(0,limit)+' …':s}
function utf8(b){try{var t=new TextDecoder('utf-8',{fatal:true}).decode(b);return /^[\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]*$/.test(t)?t:null}catch(e){return null}}
async function classify(script){var s=script,ps=parseScript(s),o=ps.ops;
  if(s.length===25&&s[0]===0x76&&s[1]===0xa9&&s[2]===0x14&&s[23]===0x88&&s[24]===0xac)return {type:'P2PKH',address:await addr(s.subarray(3,23),0)};
  if((s.length===35&&s[0]===33&&s[34]===0xac)||(s.length===67&&s[0]===65&&s[66]===0xac)){return {type:'P2PK',address:await addr(ripemd160(await sha256(s.subarray(1,s.length-1))),0)}}
  if(s.length===23&&s[0]===0xa9&&s[1]===0x14&&s[22]===0x87)return {type:'P2SH'};
  var ri=o.findIndex(function(x){return x.op===106});
  if(ri===0||(ri===1&&o[0].op===0)){return {type:'OP_RETURN',data:o.slice(ri+1).filter(function(x){return x.data})}}
  for(var i=0;i+2<o.length;i++){if(o[i].op===0&&o[i+1].op===99&&o[i+2].data&&utf8(o[i+2].data)==='ord')return {type:'1Sat Ordinal',data:o.slice(i+3).filter(function(x){return x.data}),note:true}}
  if(o.length>=4&&o[o.length-1].op===174)return {type:'Multisig'};
  return {type:K.tr('Other script','Anderes Skript')}}
/* ---------- tx ---------- */
async function decodeTx(hex){
  var b=hexToBytes(hex),r=new Reader(b),tx={size:b.length};
  tx.version=r.u32();var nin=r.vi();if(nin===0)throw new Error('noinputs');if(nin>100000)throw new Error('big');tx.vin=[];
  for(var i=0;i<nin;i++){var prev=rev(r.bytes(32)),vout=r.u32(),sl=r.vi(),sc=r.bytes(sl),seq=r.u32();tx.vin.push({prev:toHex(prev),vout:vout,script:sc,seq:seq})}
  var nout=r.vi();if(nout>1000000)throw new Error('big');tx.vout=[];
  for(var j=0;j<nout;j++){var val=r.u64(),l2=r.vi(),s2=r.bytes(l2);tx.vout.push({value:val,script:s2})}
  tx.locktime=r.u32();if(r.p!==b.length)throw new Error('extra:'+(b.length-r.p));
  tx.txid=(crypto&&crypto.subtle)?toHex(rev(await dsha(b))):null;
  for(var k=0;k<tx.vout.length;k++)tx.vout[k].cls=await classify(tx.vout[k].script);
  for(var m=0;m<tx.vin.length;m++){var v=tx.vin[m];v.coinbase=/^0{64}$/.test(v.prev)&&v.vout===0xffffffff;if(!v.coinbase){var p=parseScript(v.script).ops;
    if(p.length===2&&p[0].data&&p[1].data&&(p[1].data.length===33||p[1].data.length===65)&&p[0].data.length>=9){v.addr=await addr(ripemd160(await sha256(p[1].data)),0);v.sighash=p[0].data[p[0].data.length-1]}}}
  return tx}
/* ---------- render ---------- */
var last=null;
function sats(v){return v.toString()}
function bsvOf(v){var s=v.toString().padStart(9,'0');var w=s.slice(0,-8),f=s.slice(-8).replace(/0+$/,'');return (K.lang()==='de'?Number(w).toLocaleString('de-DE'):Number(w).toLocaleString('en-GB'))+(f?(K.lang()==='de'?',':'.')+f:'')+' BSV'}
function kv(dl,k,v,mono){var dt=document.createElement('dt');dt.textContent=k;var dd=document.createElement('dd');if(mono)dd.className='kp-mono';if(v instanceof Node)dd.appendChild(v);else dd.textContent=v;dl.appendChild(dt);dl.appendChild(dd)}
function lockText(l){if(l===0)return K.tr('0 (none)','0 (keine)');if(l<500000000)return l+K.tr(' (block height)',' (Blockhöhe)');return l+' ('+new Date(l*1000).toLocaleString(K.lang()==='de'?'de-DE':'en-GB')+')'}
var SIGH={0x41:'ALL|FORKID',0x42:'NONE|FORKID',0x43:'SINGLE|FORKID',0xc1:'ALL|ANYONECANPAY|FORKID',0xc2:'NONE|ANYONECANPAY|FORKID',0xc3:'SINGLE|ANYONECANPAY|FORKID'};
function render(){if(!last)return;var tx=last;K.el('dcOut').classList.remove('kp-hidden');
  var dl=K.el('dcSum');dl.replaceChildren();
  var total=tx.vout.reduce(function(a,o){return a+o.value},0n);
  kv(dl,'TXID',tx.txid||K.tr('(needs a secure browser context)','(braucht sicheren Browser-Kontext)'),true);
  kv(dl,K.tr('Size','Größe'),K.num(tx.size)+' B');kv(dl,'Version',String(tx.version));
  kv(dl,K.tr('Inputs / outputs','Eingänge / Ausgänge'),tx.vin.length+' / '+tx.vout.length);
  kv(dl,K.tr('Total output','Summe Ausgänge'),bsvOf(total)+' ('+sats(total)+' sat)');
  kv(dl,'Locktime',lockText(tx.locktime));
  kv(dl,K.tr('Fee','Gebühr'),tx.vin[0].coinbase?K.tr('none (coinbase / new coins)','keine (Coinbase / neue Coins)'):K.tr('needs the values of the spent outputs – open the TXID in the explorer','braucht die Werte der ausgegebenen Ausgänge – TXID im Explorer öffnen'));
  var op=K.el('dcOpen');if(tx.txid){op.href=K.txLink(tx.txid);op.classList.remove('kp-hidden')}else op.classList.add('kp-hidden');
  K.set('dcInH',K.tr('Inputs','Eingänge')+' ('+tx.vin.length+')');K.set('dcOutH',K.tr('Outputs','Ausgänge')+' ('+tx.vout.length+')');
  var ins=K.el('dcIns');ins.replaceChildren();
  tx.vin.slice(0,500).forEach(function(v,i){var box=document.createElement('div');box.className='kp-io';var h=document.createElement('h3');h.textContent='#'+i+(v.coinbase?' · Coinbase':'');box.appendChild(h);var d=document.createElement('dl');d.className='kp-kv';
    if(!v.coinbase){var a=document.createElement('a');a.href=K.txLink(v.prev);a.textContent=v.prev+':'+v.vout;a.className='kp-mono';kv(d,K.tr('Spends','Gibt aus'),a)}
    if(v.addr)kv(d,K.tr('Address (from key)','Adresse (aus Schlüssel)'),v.addr,true);
    if(v.sighash!=null)kv(d,'Sighash',SIGH[v.sighash]||('0x'+v.sighash.toString(16)));
    kv(d,'Sequence','0x'+v.seq.toString(16).padStart(8,'0')+(v.seq===0xffffffff?K.tr(' (final)',' (final)'):''),true);
    kv(d,'scriptSig',asm(parseScript(v.script),400)||'–',true);box.appendChild(d);ins.appendChild(box)});
  if(tx.vin.length>500){var p=document.createElement('p');p.className='kp-note';p.textContent=K.tr('Only the first 500 inputs are shown.','Nur die ersten 500 Eingänge werden gezeigt.');ins.appendChild(p)}
  var outs=K.el('dcOuts');outs.replaceChildren();
  tx.vout.slice(0,500).forEach(function(o,i){var box=document.createElement('div');box.className='kp-io';var h=document.createElement('h3');h.textContent='#'+i+' · '+o.cls.type+' · '+bsvOf(o.value);box.appendChild(h);var d=document.createElement('dl');d.className='kp-kv';
    kv(d,K.tr('Value','Wert'),sats(o.value)+' sat');
    if(o.cls.address){var a=document.createElement('a');a.href=K.link('/address/'+o.cls.address);a.textContent=o.cls.address;a.className='kp-mono';kv(d,K.tr('Address','Adresse'),a)}
    (o.cls.data||[]).slice(0,12).forEach(function(x,j){var t=utf8(x.data);kv(d,K.tr('Data ','Daten ')+(j+1)+' ('+x.data.length+' B)',t!=null&&t.length?(t.length>300?t.slice(0,300)+' …':t):(toHex(x.data).slice(0,300)+(x.data.length>150?' …':'')),t==null)});
    kv(d,'Script',asm(parseScript(o.script),400)||'–',true);box.appendChild(d);outs.appendChild(box)});
  if(tx.vout.length>500){var q=document.createElement('p');q.className='kp-note';q.textContent=K.tr('Only the first 500 outputs are shown.','Nur die ersten 500 Ausgänge werden gezeigt.');outs.appendChild(q)}
}
function showErr(msg){var e=K.el('dcErr');if(!msg){e.classList.add('kp-hidden');e.textContent='';return}e.textContent=msg;e.classList.remove('kp-hidden')}
function errText(e){var m=String(e&&e.message||e);
  if(m==='hex')return K.tr('This is not valid hex. Only 0-9 and a-f are allowed, with an even number of characters.','Das ist kein gültiges Hex. Erlaubt sind nur 0-9 und a-f, mit gerader Zeichenanzahl.');
  if(m==='toobig')return K.tr('This transaction is too large for the browser decoder.','Diese Transaktion ist zu groß für den Browser-Decoder.');
  if(m.indexOf('extra:')===0)return K.tr('The data continues after the end of the transaction ('+m.slice(6)+' extra bytes). Is this really one raw transaction?','Nach dem Ende der Transaktion folgen noch Daten ('+m.slice(6)+' Bytes). Ist das wirklich genau eine Roh-Transaktion?');
  return K.tr('This does not look like a complete raw transaction.','Das sieht nicht nach einer vollständigen Roh-Transaktion aus.')}
async function run(){showErr('');var hex=(K.el('dcHex').value||'').replace(/\s+/g,'').toLowerCase();if(hex.indexOf('0x')===0)hex=hex.slice(2);
  if(!hex){K.el('dcOut').classList.add('kp-hidden');return}
  try{if(hex.length>MAX_HEX)throw new Error('toobig');if(!/^([0-9a-f]{2})+$/.test(hex))throw new Error('hex');last=await decodeTx(hex);render()}
  catch(e){last=null;K.el('dcOut').classList.add('kp-hidden');showErr(errText(e))}}
async function load(){showErr('');var id=(K.el('dcTxid').value||'').trim().toLowerCase();
  if(!/^[0-9a-f]{64}$/.test(id)){showErr(K.tr('A TXID has exactly 64 characters 0-9 / a-f.','Eine TXID hat genau 64 Zeichen 0-9 / a-f.'));return}
  var btn=K.el('dcLoad');btn.disabled=true;var hex=null;
  try{hex=(await K.getText(K.NODE+'tx/'+id+'/hex',8000)).trim()}catch(e){}
  if(!hex||!/^([0-9a-f]{2})+$/.test(hex)){try{hex=(await K.getText('https://api.whatsonchain.com/v1/bsv/main/tx/'+id+'/hex',10000)).trim()}catch(e){hex=null}}
  btn.disabled=false;
  if(!hex||!/^([0-9a-f]{2})+$/.test(hex)){showErr(K.tr('This TXID was not found (or the data sources are not reachable).','Diese TXID wurde nicht gefunden (oder die Datenquellen sind nicht erreichbar).'));return}
  K.el('dcHex').value=hex;await run();
  if(last&&last.txid&&last.txid!==id){last=null;K.el('dcOut').classList.add('kp-hidden');showErr(K.tr('The loaded data does not match this TXID and was discarded.','Die geladenen Daten passen nicht zu dieser TXID und wurden verworfen.'))}}
document.addEventListener('DOMContentLoaded',function(){
  K.el('dcGo').addEventListener('click',run);
  K.el('dcClear').addEventListener('click',function(){K.el('dcHex').value='';K.el('dcTxid').value='';last=null;showErr('');K.el('dcOut').classList.add('kp-hidden')});
  K.el('dcExample').addEventListener('click',function(){K.el('dcHex').value=EXAMPLE;run()});
  K.el('dcLoad').addEventListener('click',load);
  K.el('dcTxid').addEventListener('keydown',function(e){if(e.key==='Enter')load()});
  var q=new URLSearchParams(location.search),t=q.get('tx');if(t&&/^[0-9a-fA-F]{64}$/.test(t)){K.el('dcTxid').value=t.toLowerCase();load()}
  K.onLang(function(){render()});
});
window.__kpDecode={decodeTx:decodeTx,ripemd160:ripemd160,toHex:toHex};
})();
