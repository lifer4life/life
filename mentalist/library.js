'use strict';
/* Body-language library of Mentalist. Tabs at the bottom: Verhalten (cards), Figuren (3-column grid + learning), Körper (body model), Üben (practice.js).
   Content: behaviors.js (window.MIND), drawings: draw.js. Learning progress: localStorage "mentalist.lib.v1"
     {v:1, st:{"navarro:12":{s:streak, ok, no, first:ms, t:ms}}, log:[{t:ms, f:figureId, ok:0|1}]}   3 right in a row = "sitzt"
   Book photos: chosen once on this device as a ZIP (files "<book>-<n>.jpg", folders do not matter) or the book's PDF, kept only in
   IndexedDB "mentalist_pics" (store p, key figure id → {v, b:Blob}). They stay until another file is chosen; it replaces the figures it contains.
   They are never uploaded, not in this public repo and not in the backup. Without them every card shows its own drawing. */
(()=>{
const M=window.MIND, L=window.Life, KEY='mentalist.lib.v1', $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const say=m=>{const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=m;document.body.appendChild(t);setTimeout(()=>t.remove(),3200)};
const byId=Object.fromEntries(M.BEHAV.map(b=>[b.id,b]));
const FIGS=M.BOOKS.flatMap(k=>k.figs.map(([c,b,d],i)=>({id:k.id+':'+(i+1),n:i+1,book:k,c,b:byId[b],d:d||byId[b].d})));
const figOf=Object.fromEntries(FIGS.map(f=>[f.id,f])), figsBy={}; FIGS.forEach(f=>(figsBy[f.b.id]=figsBy[f.b.id]||[]).push(f));
const bookOf=b=>M.BOOKS.find(k=>k.id===b.b)||M.BOOKS.find(k=>k.def);
const figs=b=>figsBy[b.id]||[], mood=b=>M.MOODS[b.m], col=b=>mood(b)[1];

const load=()=>Object.assign({v:1,st:{},log:[]},L.read(KEY,null)||{}); let D=load(); const save=()=>L.write(KEY,D);
const known=f=>((D.st[f.id]||{}).s||0)>=3;
const ui=Object.assign({tab:'karten',mood:'',q:'',part:'',fpart:'',hide:false},JSON.parse(sessionStorage.getItem('mentalist.lib.ui')||'null'));
const keep=()=>sessionStorage.setItem('mentalist.lib.ui',JSON.stringify(ui));

/* ---------- pictures ---------- */
const U={}; let db=null;
const ready=new Promise(res=>{ let o; const t=setTimeout(()=>res(),2500); try{ o=indexedDB.open('mentalist_pics',1); }catch(e){ clearTimeout(t); return res(); }
  o.onupgradeneeded=()=>o.result.createObjectStore('p'); o.onerror=()=>{clearTimeout(t);res()};
  o.onsuccess=()=>{ db=o.result; const s=db.transaction('p').objectStore('p'), k=s.getAllKeys(), v=s.getAll();
    v.onerror=()=>{clearTimeout(t);res()}; v.onsuccess=()=>{ k.result.forEach((x,i)=>{ if(figOf[x]&&v.result[i]&&v.result[i].b) U[x]=URL.createObjectURL(v.result[i].b); }); clearTimeout(t); res(); }; }; });
const drawing=(d,b)=>M.draw(d,col(b));
const pic=(f,b,noPhoto)=> f&&U[f.id]&&!noPhoto? `<img src="${U[f.id]}" alt="" draggable="false">` : drawing(f?f.d:b.d,b);
const cardPic=b=>{ const f=figs(b); return pic(f.find(x=>U[x.id])||f[0],b); };
const have=k=>k.figs.filter((_,i)=>U[k.id+':'+(i+1)]).length;

// Reads the JPEG pictures out of a PDF in file order (object number). Returns [{w,h,blob}].
function pdfJpegs(buf){
  const by=new Uint8Array(buf), tx=new TextDecoder('latin1').decode(by), out=[], re=/stream\r?\n/g; let m;
  if(!tx.startsWith('%PDF')) throw new Error('Das ist keine ZIP- oder PDF-Datei.');
  while((m=re.exec(tx))){ const a=m.index+m[0].length; if(by[a]!==0xFF||by[a+1]!==0xD8||by[a+2]!==0xFF) continue;
    const head=tx.slice(Math.max(0,m.index-700),m.index), i=head.lastIndexOf(' obj'), dic=head.slice(i), no=(head.slice(0,i).match(/(\d+) \d+$/)||[])[1];
    if(i<0||!/DCTDecode/.test(dic)) continue;
    const num=k=>+((dic.match(new RegExp('/'+k+' (\\d+)\\b(?! \\d+ R)'))||[])[1]||0), len=num('Length')||tx.indexOf('endstream',a)-a;
    out.push({no:+no||0,w:num('Width'),h:num('Height'),blob:new Blob([by.slice(a,a+len)],{type:'image/jpeg'})}); re.lastIndex=a+len; }
  return out.sort((x,y)=>x.no-y.no); }
const picType=b=>b[0]===0xFF&&b[1]===0xD8?'image/jpeg':b[0]===0x89&&b[1]===0x50?'image/png':b[0]===0x52&&b[8]===0x57?'image/webp':'';
// Reads a ZIP (stored or deflated) and returns {figureId: Blob} for every picture named like "navarro-12.jpg"
async function zipPics(buf){
  const by=new Uint8Array(buf), dv=new DataView(buf), out={}, bad=()=>new Error('Die ZIP ist beschädigt oder nicht fertig geladen. Lade sie bitte nochmals.');
  let e=by.length-22; while(e>=0&&dv.getUint32(e,true)!==0x06054b50) e--; if(e<0) throw bad();
  let n=dv.getUint16(e+10,true), p=dv.getUint32(e+16,true);
  try{ for(;n>0;n--){ if(dv.getUint32(p,true)!==0x02014b50) throw bad();
    const how=dv.getUint16(p+10,true), len=dv.getUint32(p+20,true), nl=dv.getUint16(p+28,true), at=dv.getUint32(p+42,true), name=new TextDecoder().decode(by.subarray(p+46,p+46+nl));
    p+=46+nl+dv.getUint16(p+30,true)+dv.getUint16(p+32,true);
    const m=name.split('/').pop().match(/^([a-z0-9]+)-0*(\d+)\.(jpe?g|png|webp)$/i), id=m&&m[1].toLowerCase()+':'+m[2]; if(!id||!figOf[id]) continue;
    const a=at+30+dv.getUint16(at+26,true)+dv.getUint16(at+28,true); let d=by.slice(a,a+len); if(d.length!==len) throw bad();
    if(how===8) d=new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); else if(how) throw bad();
    const t=picType(d); if(!t) throw bad(); out[id]=new Blob([d],{type:t}); } }catch(x){ throw bad(); }
  if(!Object.keys(out).length) throw new Error('In dieser ZIP sind keine Bilder für Mentalist.');
  return out; }
async function importPics(file){ // everything is read first, then saved in one go: a bad file changes nothing
  const buf=await file.arrayBuffer(), h=new Uint8Array(buf.slice(0,4)); let pics;
  if(h[0]===0x50&&h[1]===0x4B) pics=await zipPics(buf);
  else { const all=pdfJpegs(buf); pics={}; for(const k of M.BOOKS.filter(x=>x.pdf)){ const l=all.filter(x=>!k.pdf.skip(x.w,x.h)); if(l.length===k.pdf.count){ l.forEach((x,i)=>pics[k.id+':'+(i+1)]=x.blob); break; } }
    if(!Object.keys(pics).length) throw new Error('Diese PDF kenne ich nicht. Nimm bitte die Bilder-ZIP.'); }
  const list=Object.entries(pics);
  await ready; if(!db) throw new Error('Der Speicher für Bilder ist auf diesem Gerät gesperrt (privater Modus?).');
  await new Promise((res,rej)=>{ const t=db.transaction('p','readwrite'), s=t.objectStore('p'); list.forEach(([id,b])=>s.put({v:1,b,t:Date.now()},id)); t.oncomplete=res; t.onerror=t.onabort=()=>rej(new Error('Speichern ging nicht. Ist noch Platz auf dem Gerät?')); });
  list.forEach(([id,b])=>{ if(U[id]) URL.revokeObjectURL(U[id]); U[id]=URL.createObjectURL(b); });
  try{ navigator.storage&&navigator.storage.persist&&navigator.storage.persist(); }catch(e){}
  return list.length; }

/* ---------- styles ---------- */
const st=document.createElement('style'); st.textContent=`
body{padding-bottom:calc(env(safe-area-inset-bottom) + 92px)}
.toast{bottom:calc(env(safe-area-inset-bottom) + 84px);text-align:center;z-index:40}
#mt{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;justify-content:center;background:color-mix(in srgb,var(--card) 92%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border-top:1px solid var(--line);padding:6px 8px calc(env(safe-area-inset-bottom) + 6px)}
#mt button{flex:1;max-width:140px;border:0;background:none;min-height:50px;padding:4px 2px;font-size:12px;font-weight:600;color:var(--mut);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border-radius:12px}
#mt button.on{color:var(--ac)}#mt svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
[hidden]{display:none!important}
.sc{display:flex;gap:6px;overflow-x:auto;margin:10px -14px 0;padding:0 14px 2px;scrollbar-width:none}.sc::-webkit-scrollbar{display:none}.sc .chip{flex:none}
.chip i{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--c);margin-right:7px}.chip.on i{background:#fff}
.sec{font-size:13px;font-weight:700;color:var(--mut);margin:20px 2px 8px;display:flex;justify-content:space-between}
.bc{display:flex;gap:12px;align-items:center;width:100%;text-align:left;padding:8px 14px 8px 8px;margin-bottom:8px;border-radius:16px;min-height:86px}
.bc .p{width:58px;height:72px}.p{flex:none;border-radius:11px;overflow:hidden;background:#fff;display:block}.p svg,.p img{display:block;width:100%;height:100%;object-fit:contain}.p svg{object-fit:cover}
.bc b{display:block;font-size:16px;line-height:1.25;overflow-wrap:anywhere}.bc .s{display:block;color:var(--ink2);font-size:14px;line-height:1.35;margin-top:2px}
.md{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--mut);margin-top:4px}.md i{width:8px;height:8px;border-radius:50%;background:var(--c)}
details.card summary{font-weight:700;cursor:pointer;min-height:30px;display:flex;align-items:center;list-style:none}details.card summary::-webkit-details-marker{display:none}details.card summary::after{content:'+';margin-left:auto;font-size:22px;color:var(--mut);font-weight:400}details[open].card summary::after{content:'–'}
.rl{padding:9px 0;border-top:1px solid var(--line);font-size:14px;color:var(--ink2)}.rl b{display:block;color:var(--ink);font-size:15px}.rl:first-of-type{margin-top:8px}
.fg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px}
.ft{display:block;padding:0;border-radius:14px;overflow:hidden;text-align:left;min-height:0}
.ft .p{width:100%;aspect-ratio:4/5;border-radius:0;position:relative}.ft .p em{position:absolute;left:5px;top:5px;background:rgba(22,22,26,.72);color:#fff;font:700 11px/1 -apple-system,system-ui,sans-serif;border-radius:7px;padding:4px 6px}
.ft .p u{position:absolute;right:6px;top:6px;width:11px;height:11px;border-radius:50%;background:#2f9e62;box-shadow:0 0 0 2px #fff}
.ft .t{display:block;padding:7px 8px 9px;font-size:12.5px;line-height:1.3;font-weight:600;border-top:3px solid var(--c);min-height:54px;overflow-wrap:anywhere;hyphens:auto}
.ft.q .t{color:var(--mut);font-weight:500;border-color:var(--line)}
.row{display:flex;gap:8px;margin-top:12px}.row>*{flex:1}.row .pri{margin:0}
.bm{display:block;width:100%;max-height:min(54vh,470px);margin:0 auto}.bm [data-r]{cursor:pointer;outline:none}.bm .z{fill:var(--card2);stroke:var(--mut);stroke-width:1.4;transition:fill .15s}.bm .l{fill:none;stroke:var(--card2);stroke-linecap:round;stroke-linejoin:round;transition:stroke .15s}.bm .lo{fill:none;stroke:var(--mut);stroke-linecap:round;stroke-linejoin:round}
.bm .on .z{fill:var(--ac);stroke:var(--ac)}.bm .on .l{stroke:var(--ac)}.bm .hit{fill:transparent;stroke:transparent}.bm .ring{fill:none;stroke:var(--line);stroke-width:1.5}.bm .det{fill:none;stroke:var(--ink2);stroke-width:2;stroke-linecap:round;pointer-events:none}.bm .on+.det,.bm .det.w{stroke:#fff}
.bm [data-r]:focus-visible .z{stroke:var(--ink);stroke-width:2.6}
#sh{position:fixed;inset:0;z-index:30;background:rgba(0,0,0,.45);animation:fd .18s ease both}
#sh .pn{position:absolute;left:0;right:0;bottom:0;top:calc(env(safe-area-inset-top) + 20px);max-width:600px;margin:0 auto;background:var(--bg);border-radius:22px 22px 0 0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:0 16px calc(env(safe-area-inset-bottom) + 28px);animation:up .26s cubic-bezier(.2,.8,.2,1) both}
#sh.still,#sh.still .pn{animation:none}
@keyframes fd{from{opacity:0}}@keyframes up{from{transform:translateY(40px);opacity:0}}
.bar{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;background:var(--bg);padding:10px 0;font-size:13px;color:var(--mut)}.bar span{flex:1;text-align:center}.bar button{min-width:44px;padding:0;font-size:22px;line-height:1}
.big{width:100%;height:min(46vh,420px);border-radius:18px}.big img{height:100%}
.cap{font-size:14px;color:var(--ink2);margin:8px 2px 0}
.sw{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}.sw .chip{min-height:36px}
.th{display:flex;gap:8px;overflow-x:auto;margin-top:10px;padding-bottom:2px}.th button{flex:none;padding:0;width:56px;height:70px;min-height:0;overflow:hidden;border-radius:12px;border-width:2px}.th button.on{border-color:var(--ac)}.th .p{width:100%;height:100%;border-radius:0}
#sh h2{font-size:25px;letter-spacing:-.4px;line-height:1.2;margin:16px 0 4px;overflow-wrap:anywhere}.lead{font-size:18px;line-height:1.4;margin:8px 0 0;font-weight:600}
.inf{margin-top:14px}.inf b{display:block;font-size:13px;color:var(--mut);margin-bottom:2px}.inf p{margin:0;font-size:16px}
.qz{text-align:center}.qz .big{height:min(50vh,440px)}.qz .a{min-height:128px;padding-top:12px}.qz .a b{display:block;font-size:21px;line-height:1.25}.qz .a p{margin:6px 0 0;color:var(--ink2)}.qz .row button{min-height:54px;font-weight:700;font-size:17px}
.no{color:var(--bad)}
@media(prefers-reduced-motion:reduce){#sh,#sh .pn{animation:none}}`; document.head.appendChild(st);

/* ---------- shell ---------- */
const app=$('app'), lib=document.createElement('main'); lib.id='lib'; app.after(lib);
const nav=document.createElement('nav'); nav.id='mt'; nav.setAttribute('aria-label','Bereiche');
const IC={karten:'<rect x="4" y="5" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/>',figuren:'<rect x="3" y="4" width="5" height="7" rx="1"/><rect x="9.500" y="4" width="5" height="7" rx="1"/><rect x="16" y="4" width="5" height="7" rx="1"/><rect x="3" y="13" width="5" height="7" rx="1"/><rect x="9.500" y="13" width="5" height="7" rx="1"/><rect x="16" y="13" width="5" height="7" rx="1"/>',
  koerper:'<circle cx="12" cy="4.600" r="2.400"/><path d="M5 10l5-1h4l5 1M10 9v6l-1.500 6.500M14 9v6l1.500 6.500M10 15h4"/>',ueben:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>'};
const TABS=[['karten','Verhalten'],['figuren','Figuren'],['koerper','Körper'],['ueben','Üben']];
nav.innerHTML=TABS.map(([k,t])=>`<button data-m="tab" data-v="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>${t}</button>`).join(''); document.body.appendChild(nav);

const head=(n,t)=>`<div class="head"><h1>Mentalist</h1><div class="sum"><b>${n}</b><span>${t}</span></div></div>`;
const md=b=>`<span class="md" style="--c:${col(b)}"><i></i>${mood(b)[0]}</span>`;
const card=b=>`<button class="bc" data-m="card" data-v="${b.id}"><span class="p">${cardPic(b)}</span><span><b>${esc(b.t)}</b><span class="s">${esc(b.s)}</span>${md(b)}</span></button>`;
const tile=f=>{ const q=ui.hide&&!shown.has(f.id); return `<button class="ft ${q?'q':''}" data-m="fig" data-v="${f.id}" style="--c:${col(f.b)}" aria-label="Figur ${f.n}${q?'':': '+esc(f.b.t)}"><span class="p">${pic(f,f.b)}<em>${f.n}</em>${known(f)?'<u></u>':''}</span><span class="t">${q?'Was bedeutet das?':esc(f.b.t)}</span></button>`; };
const partChips=(act,cur,cnt)=>Object.entries(M.PARTS).filter(([k])=>cnt(k)).map(([k,t])=>`<button class="chip ${k===cur?'on':''}" data-m="${act}" data-v="${k}" aria-pressed="${k===cur}">${t}</button>`).join('');
let shown=new Set(), ctx=[], quiz=null;

const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss');
M.BEHAV.forEach(b=>{ b._q=norm([b.t,b.s,b.see,b.why,b.tip||'',mood(b)[0],...b.p.map(p=>M.PARTS[p]),...figs(b).map(f=>f.c)].join(' ')); });
function cardList(){
  const w=norm(ui.q).split(/\s+/).filter(Boolean), l=M.BEHAV.filter(b=>(!ui.mood||b.m===ui.mood)&&w.every(x=>b._q.includes(x)));
  ctx=[]; const out=Object.entries(M.PARTS).map(([p,t])=>{ const x=l.filter(b=>b.p[0]===p); ctx.push(...x.map(b=>b.id)); return x.length? `<div class="sec"><span>${t}</span><span>${x.length}</span></div>${x.map(card).join('')}`:''; }).join('');
  return out||'<p class="mut" style="text-align:center;margin:30px 0">Nichts gefunden. Probier ein anderes Wort oder einen anderen Filter.</p>'; }
const photoBox=()=>M.BOOKS.filter(k=>k.pdf).map(k=>{ const n=have(k);
  return n>=k.pdf.count? `<p class="small mut" style="margin:10px 2px 0">${n} Fotos aus „${esc(k.title)}“ sind auf diesem Gerät. <button data-m="pdf" style="border:0;background:none;min-height:30px;padding:0 2px;text-decoration:underline;color:inherit">Neue Datei wählen</button> · <button data-m="nopics" data-v="${k.id}" style="border:0;background:none;min-height:30px;padding:0 2px;text-decoration:underline;color:inherit">Entfernen</button></p>`
  : `<div class="card" style="margin:12px 0 0"><b>Echte Fotos aus dem Buch</b><p class="small" style="margin:4px 0 0;color:var(--ink2)">Wähle einmal die Bilder-ZIP zu „${esc(k.title)}“. Die Fotos bleiben auf diesem Gerät, bis du eine neue Datei wählst.</p><button class="pri" data-m="pdf">Bilder-ZIP wählen</button></div>`; }).join('');

const VIEW={
 karten(){ lib.innerHTML=head(M.BEHAV.length,'Verhalten')+`<input id="lq" type="search" placeholder="Suchen: Hände, Stress, Lippen …" aria-label="Verhalten suchen" value="${esc(ui.q)}" autocomplete="off">
   <div class="sc">${Object.entries(M.MOODS).map(([k,[t,c]])=>`<button class="chip ${ui.mood===k?'on':''}" data-m="mood" data-v="${k}" aria-pressed="${ui.mood===k}" style="--c:${c}"><i></i>${t}</button>`).join('')}</div>
   <details class="card" style="margin:12px 0 0"><summary>Grundregeln (${M.RULES.length})</summary>${M.RULES.map(([t,x],i)=>`<div class="rl"><b>${i+1}. ${esc(t)}</b>${esc(x)}</div>`).join('')}</details>
   <div id="ll">${cardList()}</div><p class="small mut" style="text-align:center;margin:20px 8px 0">Zusammengefasst nach Joe Navarro. Vieles davon ist seine Erfahrung, nicht alles ist bewiesen. Immer ein Hinweis, nie ein Urteil.</p>`; },
 figuren(){ if(quiz) return VIEW.quiz(); const l=FIGS.filter(f=>!ui.fpart||f.b.p.includes(ui.fpart)), k=FIGS.filter(known).length; ctx=l.map(f=>f.id);
   lib.innerHTML=head(`${k}/${FIGS.length}`,'sitzen')+`<div class="row" style="margin-top:0"><button class="pri" data-m="learn">Lernen</button><button data-m="hide" aria-pressed="${ui.hide}" style="min-height:50px;font-weight:600">${ui.hide?'Namen zeigen':'Namen verdecken'}</button></div>
   <div class="sc">${`<button class="chip ${ui.fpart?'':'on'}" data-m="fpart" data-v="">Alle</button>`+partChips('fpart',ui.fpart,p=>FIGS.some(f=>f.b.p.includes(p)))}</div>${photoBox()}<div class="fg">${l.map(tile).join('')}</div>`; },
 koerper(){ const p=ui.part, l=p?M.BEHAV.filter(b=>b.p.includes(p)):[], fl=p?FIGS.filter(f=>f.b.p.includes(p)):[]; ctx=l.map(b=>b.id);
   lib.innerHTML=head(p?l.length:Object.keys(M.PARTS).length,p?'Karten hier':'Bereiche')+`<div class="card" style="padding:10px 6px">${model()}</div><div class="sc">${partChips('part',p,()=>1)}</div>
   <div id="bp">${p?`<h2 style="font-size:22px;margin:18px 2px 10px">${M.PARTS[p]}</h2>${l.map(card).join('')}${fl.length?`<div class="sec"><span>Figuren</span><span>${fl.length}</span></div><div class="fg" style="margin-top:0">${fl.map(tile).join('')}</div>`:''}`:'<p class="mut" style="text-align:center;margin:22px 10px">Tippe auf eine Stelle am Körper. Dann siehst du die Karten und Figuren dazu.</p>'}</div>`; },
 quiz(){ const f=figOf[quiz.cur], b=f.b, n=quiz.ok+quiz.no;
   lib.innerHTML=`<div class="qz"><div class="bar" style="background:none"><button data-m="qend" aria-label="Lernen beenden">×</button><span>${n?`${quiz.ok} von ${n} gewusst`:'Was bedeutet das?'}</span><span style="flex:none;min-width:44px">${f.n}</span></div>
    <span class="p big">${pic(f,b)}</span><div class="a" aria-live="polite">${quiz.open?`<b>${esc(b.t)}</b><p>${esc(b.s)}</p>${md(b)}`:`<p style="margin-top:22px">Überleg kurz, dann aufdecken.</p>`}</div>
    <div class="row">${quiz.open?'<button data-m="ans" data-v="0" class="no">Nochmal</button><button class="pri" data-m="ans" data-v="1">Gewusst</button>':'<button class="pri" data-m="show">Aufdecken</button>'}</div></div>`; }
};
function model(){ const on=r=>ui.part===r?'on':'', R=(r,s)=>`<g data-m="part" data-v="${r}" data-r="${r}" class="${on(r)}" role="button" tabindex="0" aria-label="${M.PARTS[r]}">${s}</g>`;
  const limb=(d,w)=>`<path class="lo" d="${d}" stroke-width="${w+2.8}"/><path class="l" d="${d}" stroke-width="${w}"/>`, w=r=>ui.part===r?' w':'';
  return `<svg class="bm" viewBox="0 0 340 400" role="group" aria-label="Körpermodell">
  <path class="ring" d="M133 34L204 62M133 52L206 132M44 226L210 276M44 244L214 318" stroke-dasharray="4 4"/>
  ${R('beine',limb('M92 222L88 290L86 356',27)+limb('M128 222L132 290L134 356',27))}
  ${R('fuesse','<path class="z" d="M73 352h27v14q-2 12-16 14h-21q-4-8 10-14z"/><path class="z" d="M147 352h-27v14q2 12 16 14h21q4-8-10-14z"/><rect class="hit" x="50" y="344" width="120" height="50"/>')}
  ${R('arme',limb('M66 104L50 164L42 214',20)+limb('M154 104L170 164L178 214',20))}
  ${R('haende','<circle class="z" cx="39" cy="226" r="12"/><circle class="z" cx="181" cy="226" r="12"/><circle class="hit" cx="39" cy="230" r="24"/><circle class="hit" cx="181" cy="230" r="24"/>')}
  ${R('torso','<path class="z" d="M76 100H144L140 186H80Z"/>')}
  ${R('huefte','<path class="z" d="M80 186H140L144 222Q110 240 76 222Z"/>')}
  ${R('hals','<path class="z" d="M100 58h20v22h-20z"/><rect class="hit" x="88" y="62" width="44" height="18"/>')}
  ${R('schultern','<path class="z" d="M100 78H120Q128 86 150 88Q166 92 165 110L146 106H74L55 110Q54 92 70 88Q92 86 100 78Z"/>')}
  ${R('kopf','<ellipse class="z" cx="110" cy="38" rx="23" ry="27"/>')}<path class="det${w('kopf')}" d="M101 36h1M118 36h1M104 50q6 4 12 0"/>
  <circle class="ring" cx="256" cy="98" r="76" style="fill:var(--card)"/>
  ${R('kopf','<path class="z" d="M204 92Q202 30 256 30Q310 30 308 92Q308 128 286 148Q270 160 256 160Q242 160 226 148Q204 128 204 92Z"/>')}<path class="det${w('kopf')}" d="M236 54q20-6 40 0M238 46q18-5 36 0"/>
  ${R('augen','<rect class="z" x="211" y="68" width="90" height="32" rx="14"/>')}<path class="det${w('augen')}" d="M219 75q12-6 24 0M269 75q12-6 24 0M220 88q11-9 22 0q-11 8-22 0M270 88q11-9 22 0q-11 8-22 0"/>
  ${R('nase','<path class="z" d="M249 92h14l7 26q-14 9-28 0z"/>')}<path class="det${w('nase')}" d="M249 117h1M262 117h1"/>
  ${R('mund','<rect class="z" x="230" y="128" width="52" height="22" rx="11"/>')}<path class="det${w('mund')}" d="M238 138q18 8 36 0M238 138q9-6 18-2q9-4 18 2"/>
  <circle class="ring" cx="264" cy="290" r="68" style="fill:var(--card)"/>
  ${R('finger',limb('M244 288L238 250',12)+limb('M258 284L256 238',12)+limb('M272 284L275 240',12)+limb('M285 290L294 256',12)+limb('M238 318L216 294',13))}
  ${R('haende','<path class="z" d="M236 286Q264 274 293 288L290 322Q286 344 264 344Q244 344 238 324Z"/>')}<path class="det${w('haende')}" d="M246 306q18-8 38 4M246 320q16-4 26 14"/>
  </svg>`; }

/* ---------- detail sheet ---------- */
let sh=null, cur=null; // cur = {b, f, draw, list, at}
function open(id,list){ const f=figOf[id], b=f?f.b:byId[id]; cur={id,b,f:f||figs(b)[0]||null,asFig:!!f,draw:false,list:list||[id]}; paint(!sh); }
function paint(first){ const {b,f}=cur, k=bookOf(b), fl=figs(b), i=cur.list.indexOf(cur.id), photo=f&&U[f.id], rel=M.BEHAV.filter(x=>x!==b&&x.p[0]===b.p[0]).slice(0,40);
  if(!sh){ sh=document.createElement('div'); sh.id='sh'; sh.setAttribute('role','dialog'); sh.setAttribute('aria-modal','true'); document.body.appendChild(sh); document.documentElement.style.overflow='hidden'; }
  else sh.classList.add('still');
  const top=!first&&cur.keepTop&&sh.firstElementChild? sh.firstElementChild.scrollTop : 0; cur.keepTop=false; sh.setAttribute('aria-label',b.t);
  sh.innerHTML=`<div class="pn"><div class="bar"><button data-m="nav" data-v="-1" aria-label="Vorherige" ${i<1?'disabled style="opacity:.3"':''}>‹</button><span>${cur.list.length>1?`${i+1} von ${cur.list.length}`:''}</span><button data-m="nav" data-v="1" aria-label="Nächste" ${i<0||i>=cur.list.length-1?'disabled style="opacity:.3"':''}>›</button><button data-m="close" aria-label="Schliessen">×</button></div>
   <span class="p big">${pic(f,b,cur.draw)}</span>${f?`<p class="cap"><b>Figur ${f.n}</b> · ${esc(f.c)}</p>`:''}
   ${photo?`<div class="sw"><button class="chip ${cur.draw?'':'on'}" data-m="pv" data-v="0">Foto</button><button class="chip ${cur.draw?'on':''}" data-m="pv" data-v="1">Zeichnung</button></div>`:''}
   ${fl.length>1?`<div class="th">${fl.map(x=>`<button data-m="sf" data-v="${x.id}" class="${x===f?'on':''}" aria-label="Figur ${x.n}"><span class="p">${pic(x,b)}</span></button>`).join('')}</div>`:''}
   <h2>${esc(b.t)}</h2>${md(b)}<p class="lead">${esc(b.s)}</p>
   <div class="inf"><b>So sieht es aus</b><p>${esc(b.see)}</p></div><div class="inf"><b>Warum</b><p>${esc(b.why)}</p></div>${b.tip?`<div class="inf"><b>Gut zu wissen</b><p>${esc(b.tip)}</p></div>`:''}
   <div class="sw" style="margin-top:18px">${b.p.map(p=>`<button class="chip" data-m="topart" data-v="${p}">${M.PARTS[p]}</button>`).join('')}</div>
   <p class="small mut" style="margin:14px 0 0">${esc(k.by)}, „${esc(k.title)}“${b.c?`, Kapitel ${b.c}: ${esc(k.chap[b.c])}`:''}</p></div>`;
  sh.firstElementChild.scrollTop=top; if(first) sh.querySelector('[data-m=close]').focus({preventScroll:true}); }
function close(){ if(!sh) return false; sh.remove(); sh=null; document.documentElement.style.overflow=''; return true; }
window.lifeBack=()=>{ if(close()) return true; if(quiz&&ui.tab==='figuren'){ endQuiz(); return true; } return false; };

/* ---------- learning ---------- */
function pick(){ // random, unknown ones more often, at least 2 other figures between repeats
  let pool=FIGS.filter(f=>!ui.fpart||f.b.p.includes(ui.fpart)); const gap=Math.min(2,pool.length-1), last=gap>0?quiz.seen.slice(-gap):[]; pool=pool.filter(f=>!last.includes(f.id));
  const w=f=>{const s=(D.st[f.id]||{}).s||0; return s>=3?1:s?3:5}; let r=Math.random()*pool.reduce((a,f)=>a+w(f),0), c=pool[pool.length-1];
  for(const f of pool){ r-=w(f); if(r<=0){ c=f; break; } }
  quiz.cur=c.id; quiz.open=false; quiz.seen.push(c.id); }
function endQuiz(){ const q=quiz, n=q.ok+q.no, min=Math.round((Date.now()-q.t)/60000); quiz=null; render(true);
  if(n&&min>=1&&min<=120&&confirm(`${n} Figuren in ${min} min gelernt. Als Übung eintragen?`)){ const p=L.read('mentalist.v1',null)||{v:1,log:[]}, t=Date.now();
    (p.log=p.log||[]).push({id:t.toString(36)+Math.random().toString(36).slice(2,6),at:t,d:L.iso(),a:'Körpersprache',k:'Lernen',min,note:`Figuren: ${q.ok} von ${n} gewusst`}); L.write('mentalist.v1',p); dispatchEvent(new Event('life-read')); say('Eingetragen'); }
  else if(n) say(`${q.ok} von ${n} gewusst`); }

/* ---------- events ---------- */
const pos={};
function render(top){ app.hidden=ui.tab!=='ueben'; lib.hidden=!app.hidden; nav.querySelectorAll('button').forEach(b=>{const o=b.dataset.v===ui.tab;b.classList.toggle('on',o);b.toggleAttribute('aria-current',o)});
  nav.hidden=!!(quiz&&ui.tab==='figuren'); if(VIEW[ui.tab]) VIEW[ui.tab](); if(top) scrollTo(0,typeof top==='number'?top:0); keep(); }
function side(){ const s=lib.querySelectorAll('.sc'); return [...s].map(x=>x.scrollLeft); }
const chipIn=()=>{ const c=lib.querySelector('.sc .on'); if(c){ const p=c.parentNode; p.scrollLeft+=c.getBoundingClientRect().left-p.getBoundingClientRect().left-60; } };
function again(){ const s=side(), y=scrollY; render(); lib.querySelectorAll('.sc').forEach((x,i)=>x.scrollLeft=s[i]||0); scrollTo(0,y); }
const file=document.createElement('input'); file.type='file'; file.accept='.zip,application/zip,application/x-zip-compressed,.pdf,application/pdf'; file.hidden=true; document.body.appendChild(file);
file.addEventListener('change',async()=>{ const f=file.files[0]; if(!f) return; say('Fotos werden gelesen …');
  try{ const n=await importPics(f); again(); say(n===1?"1 Foto ist jetzt auf diesem Gerät.":`${n} Fotos sind jetzt auf diesem Gerät.`); }catch(e){ say(e.message||'Das hat nicht geklappt.'); } file.value=''; });
const ACT={
 tab(v){ if(v===ui.tab){ scrollTo({top:0,behavior:'smooth'}); return; } pos[ui.tab]=scrollY; ui.tab=v; render(pos[v]||true); },
 card(v){ open(v,ctx.includes(v)?ctx:[v]); },
 fig(v,el){ if(ui.hide&&!shown.has(v)){ shown.add(v); el.outerHTML=tile(figOf[v]); return; } const l=FIGS.filter(f=>ui.tab==='koerper'?f.b.p.includes(ui.part):!ui.fpart||f.b.p.includes(ui.fpart)).map(f=>f.id); open(v,l); },
 mood(v){ ui.mood=ui.mood===v?'':v; again(); }, fpart(v){ ui.fpart=v; again(); }, hide(){ ui.hide=!ui.hide; shown=new Set(); again(); },
 part(v){ ui.part=v; again(); chipIn(); }, topart(v){ close(); pos[ui.tab]=scrollY; ui.tab='koerper'; ui.part=v; render(true); chipIn(); },
 learn(){ quiz={t:Date.now(),ok:0,no:0,seen:[],open:false}; pick(); render(true); }, show(){ quiz.open=true; VIEW.quiz(); }, qend(){ endQuiz(); },
 ans(v){ const ok=+v, id=quiz.cur, t=Date.now(), s=D.st[id]=D.st[id]||{s:0,ok:0,no:0,first:t}; s.t=t; s.s=ok?s.s+1:0; s[ok?'ok':'no']++; D.log.push({t,f:id,ok}); save(); quiz[ok?'ok':'no']++; pick(); VIEW.quiz(); },
 close(){ close(); }, nav(v){ const id=cur.list[cur.list.indexOf(cur.id)+ +v]; if(id) open(id,cur.list); }, pv(v){ cur.draw=v==='1'; cur.keepTop=true; paint(); }, sf(v){ cur.f=figOf[v]; cur.keepTop=true; paint(); },
 pdf(){ file.click(); },
 nopics(v){ if(!confirm('Buchfotos von diesem Gerät entfernen? Die Zeichnungen bleiben.')) return; const t=db&&db.transaction('p','readwrite'); FIGS.filter(f=>f.book.id===v&&U[f.id]).forEach(f=>{ if(t) t.objectStore('p').delete(f.id); URL.revokeObjectURL(U[f.id]); delete U[f.id]; }); again(); }
};
document.addEventListener('click',e=>{ if(e.target===sh) return void close(); const b=e.target.closest('[data-m]'); if(b&&ACT[b.dataset.m]) ACT[b.dataset.m](b.dataset.v,b); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&close()) return; if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('g[data-m]')){ e.preventDefault(); ACT.part(e.target.dataset.v); } });
document.addEventListener('input',e=>{ if(e.target.id==='lq'){ ui.q=e.target.value; keep(); $('ll').innerHTML=cardList(); } });
addEventListener('pageshow',()=>{ D=load(); });
if(!VIEW[ui.tab]&&ui.tab!=='ueben'||ui.tab==='quiz') ui.tab='karten';
render(); ready.then(()=>{ if(Object.keys(U).length&&!quiz) again(); });
window.MIND.pdfJpegs=pdfJpegs;
})();
