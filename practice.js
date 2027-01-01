'use strict';
/* Practice module engine: Sprachen, Mentalist, Tanz (and any later practice module).
   Each module folder has an index.html that sets window.PRACTICE (its config) and loads ../life-nav.js, then this file.
   Config: {key:'lang.v1', title, color, areas:[…], kinds:[…], levels?:['A1',…], items:{label, states:[…], seed:[[area, name, hint?],…]}, intro?}
   Data (localStorage[key], only on this device, saved by the Life backup):
     {v:1,
      log:[{id, at:ms, d:'YYYY-MM-DD', a:area, k:kind, min, note}],          one practice session
      items:[{id, a, t, hint?, s:stateIndex, created:ms, updated:ms, hist:[{t:ms, s}]}],   moves / techniques / topics
      level:{area:{v, at}}, levelLog:[{t:ms, a, v}]}                          self-rated level per area (if levels)
   Every input carries its time (at / created / updated / hist.t / levelLog.t); the Life journal records every change too.
   Goals read it through Life.auto: habit app "lang:ital" = days with a session whose area contains "ital". */
(function(){
  const C = window.PRACTICE, L = window.Life, $ = id => document.getElementById(id);
  const esc = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const fmt = d => L.parseISO(d).toLocaleDateString('de-CH',{weekday:'short', day:'numeric', month:'numeric'});
  const fmin = m => m>=60? `${Math.floor(m/60)} h${m%60?` ${m%60}`:''}` : `${m} min`;
  const toast = m => { const t=document.createElement('div'); t.className='toast'; t.textContent=m; document.body.appendChild(t); setTimeout(()=>t.remove(), 2400); };
  const states = (C.items && C.items.states) || ['neu','übe','sitzt'];

  let D = load();
  function load(){
    const raw = L.read(C.key, null) || {}, d = Object.assign({v:1, log:[], items:[], level:{}, levelLog:[]}, raw);
    if(!raw.items && C.items && C.items.seed){ const t=Date.now();
      d.items = C.items.seed.map(([a,n,h])=>({id:uid(), a, t:n, hint:h||'', s:0, created:t, updated:t, hist:[]})); }
    return d;
  }
  const save = () => L.write(C.key, D);
  const ui = JSON.parse(sessionStorage.getItem(C.key+'.ui')||'null') || {a:C.areas[0], k:C.kinds[0], min:15, d:null};
  const keepUi = () => sessionStorage.setItem(C.key+'.ui', JSON.stringify(ui));
  if(!C.areas.includes(ui.a)) ui.a = C.areas[0];

  const st = document.createElement('style');
  st.textContent = `:root{color-scheme:light dark;--bg:#f4f3f0;--card:#fff;--card2:#efede8;--line:#e2ded6;--ink:#16161a;--ink2:#4c4a52;--mut:#7a7781;--ac:${C.color};--acink:#fff;--bad:#c43c3c}
@media(prefers-color-scheme:dark){:root{--bg:#121214;--card:#1c1c20;--card2:#26262b;--line:#2e2e34;--ink:#f1f0ee;--ink2:#c3c1c8;--mut:#8f8d96;--bad:#e46767}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;padding:calc(env(safe-area-inset-top) + 14px) 14px calc(env(safe-area-inset-bottom) + 40px)}
main{max-width:560px;margin:0 auto}
h1{font-size:32px;margin:0;letter-spacing:-.6px;font-weight:800}h2{font-size:18px;margin:0 0 10px}
.head{display:flex;justify-content:space-between;align-items:flex-end;margin:4px 2px 14px}.head .sum{text-align:right}.head .sum b{display:block;font-size:26px;color:var(--ac);line-height:1.1}.head .sum span{font-size:13px;color:var(--mut)}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:14px;margin-bottom:12px;animation:in .3s ease both}
.card:nth-of-type(2){animation-delay:.04s}.card:nth-of-type(3){animation-delay:.08s}.card:nth-of-type(4){animation-delay:.12s}
body.ready .card{animation:none}
@keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
button,input,textarea{font:inherit;color:inherit}
button{background:var(--card);border:1px solid var(--line);border-radius:12px;min-height:44px;padding:0 14px;cursor:pointer;transition:transform .12s,background .15s}
button:active{transform:scale(.96)}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{border-radius:999px;min-height:38px;font-weight:600;font-size:14px;padding:0 13px}
.chip.on{background:var(--ac);border-color:var(--ac);color:var(--acink)}
.areas{display:flex;gap:6px;overflow-x:auto;margin:0 -14px 12px;padding:0 14px 2px;scrollbar-width:none}.areas::-webkit-scrollbar{display:none}.areas .chip{flex:none;min-height:42px;font-size:15px}
.lbl{font-size:12px;font-weight:600;color:var(--mut);text-transform:uppercase;letter-spacing:.04em;margin:12px 0 6px}
.lbl:first-child{margin-top:0}
input,textarea{width:100%;border:1px solid var(--line);border-radius:12px;background:var(--card);padding:10px 12px;font-size:16px}
input{min-height:44px}textarea{min-height:56px;resize:vertical}
.pri{width:100%;margin-top:12px;background:var(--ac);border-color:var(--ac);color:var(--acink);font-weight:700;min-height:50px;font-size:17px}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;align-items:end;height:96px;margin-top:4px}
.week div{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;font-size:11px;color:var(--mut)}
.week i{display:block;width:100%;border-radius:6px;background:var(--card2);min-height:4px;transition:height .3s ease}
.week i.on{background:var(--ac)}.week .now{color:var(--ink);font-weight:700}
.stats{display:flex;gap:16px;margin-top:10px;font-size:14px;color:var(--ink2)}.stats b{color:var(--ink)}
.it{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line)}
.it .nm{flex:1}.it .nm small{display:block;color:var(--mut);font-size:12px}
.st{min-height:34px;border-radius:999px;font-size:13px;font-weight:700;padding:0 12px;flex:none}
.st.s1{background:color-mix(in srgb,var(--ac) 18%,var(--card));border-color:var(--ac);color:var(--ink)}.st.s2{background:var(--ac);border-color:var(--ac);color:var(--acink)}
.x{border:0;background:none;color:var(--mut);min-height:34px;padding:0 6px;font-size:18px}
.add{display:flex;gap:8px;margin-top:10px}.add button{flex:none}
.lg{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:14px}
.lg small{color:var(--mut)}.mut{color:var(--mut)}.small{font-size:13px}
.prog{height:8px;border-radius:4px;background:var(--card2);overflow:hidden;margin-top:8px}.prog b{display:block;height:100%;background:var(--ac);transition:width .3s}
.toast{position:fixed;left:16px;right:16px;width:fit-content;margin:0 auto;bottom:calc(env(safe-area-inset-bottom) + 24px);background:#16161a;color:#fff;padding:10px 16px;border-radius:12px;font-size:14px;z-index:9;animation:in .2s ease both}
@media(prefers-reduced-motion:reduce){.card,.toast{animation:none}button{transition:none}button:active{transform:none}}`;
  document.head.appendChild(st);

  const inArea = x => x.a===ui.a;
  function weekBars(){
    const t=L.iso(), mon=L.mondayOf(t), days=[...Array(7)].map((_,i)=>L.addDays(mon,i));
    const m=days.map(d=>D.log.filter(x=>inArea(x) && x.d===d).reduce((a,x)=>a+(+x.min||0),0)), hi=Math.max(30, ...m);
    return `<div class="week">${days.map((d,i)=>`<div class="${d===t?'now':''}"><span>${m[i]||''}</span><i class="${m[i]?'on':''}" style="height:${Math.round(m[i]/hi*70)+4}px"></i>${['Mo','Di','Mi','Do','Fr','Sa','So'][i]}</div>`).join('')}</div>`;
  }
  function streak(){
    const ds=new Set(D.log.filter(inArea).map(x=>x.d)); let d=L.iso(), n=0;
    if(!ds.has(d)) d=L.addDays(d,-1);
    while(ds.has(d)){ n++; d=L.addDays(d,-1); }
    return n;
  }
  function render(){
    const t=L.iso(), mon=L.mondayOf(t), wk=D.log.filter(x=>x.d>=mon && x.d<=t), wkMin=wk.reduce((a,x)=>a+(+x.min||0),0);
    const mine=D.log.filter(inArea), total=mine.reduce((a,x)=>a+(+x.min||0),0);
    const items=D.items.filter(inArea), done=items.filter(i=>i.s===states.length-1).length;
    const lv=C.levels? (D.level[ui.a]||{}).v : null;
    $('app').innerHTML = `
    <div class="head"><h1>${esc(C.title)}</h1><div class="sum"><b>${fmin(wkMin)}</b><span>diese Woche</span></div></div>
    <div class="areas" role="tablist">${C.areas.map(a=>`<button class="chip ${a===ui.a?'on':''}" data-a="area" data-v="${esc(a)}" role="tab" aria-selected="${a===ui.a}">${esc(a)}</button>`).join('')}</div>
    <div class="card">
      <div class="lbl">Was</div><div class="chips">${C.kinds.map(k=>`<button class="chip ${k===ui.k?'on':''}" data-a="kind" data-v="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      <div class="lbl">Wie lange</div><div class="chips">${[5,10,15,20,30,45,60].map(m=>`<button class="chip ${m===ui.min?'on':''}" data-a="min" data-v="${m}">${m}</button>`).join('')}</div>
      <div class="two" style="margin-top:8px"><input id="minX" inputmode="numeric" placeholder="andere Minuten" aria-label="Minuten" value="${[5,10,15,20,30,45,60].includes(ui.min)?'':ui.min}">
        <input id="day" type="date" value="${ui.d||t}" max="${t}" aria-label="Datum"></div>
      <textarea id="note" placeholder="Notiz (optional): was genau, was war schwer?" style="margin-top:8px"></textarea>
      <button class="pri" data-a="log">${esc(ui.a)} · ${esc(ui.k)} eintragen</button>
    </div>
    <div class="card"><h2>Diese Woche · ${esc(ui.a)}</h2>${weekBars()}
      <div class="stats"><span><b>${streak()}</b> ${streak()===1?'Tag':'Tage'} in Folge</span><span><b>${mine.length}</b> Einheiten</span><span><b>${fmin(total)}</b> total</span></div></div>
    ${C.levels? `<div class="card"><h2>Niveau ${esc(ui.a)}</h2><div class="chips">${C.levels.map(v=>`<button class="chip ${v===lv?'on':''}" data-a="lvl" data-v="${v}">${v}</button>`).join('')}</div>
      <p class="small mut" style="margin:8px 0 0">${lv? `Seit ${new Date(D.level[ui.a].at).toLocaleDateString('de-CH')} · Verlauf: ${D.levelLog.filter(x=>x.a===ui.a).map(x=>x.v).join(' → ')}` : 'Schätze dich ehrlich ein. Jede Änderung wird mit Datum gespeichert.'}</p></div>` : ''}
    ${C.items? `<div class="card"><h2>${esc(C.items.label)} · ${done}/${items.length}</h2>
      <div class="prog"><b style="width:${items.length? Math.round(done/items.length*100) : 0}%"></b></div>
      <div style="margin-top:6px">${items.map(i=>`<div class="it"><div class="nm">${esc(i.t)}${i.hint?`<small>${esc(i.hint)}</small>`:''}</div>
        <button class="st s${i.s}" data-a="state" data-v="${i.id}" aria-label="${esc(i.t)}: ${states[i.s]}, tippen zum Ändern">${esc(states[i.s])}</button>
        <button class="x" data-a="delItem" data-v="${i.id}" aria-label="${esc(i.t)} löschen">×</button></div>`).join('') || '<p class="small mut">Noch nichts. Füge unten etwas hinzu.</p>'}</div>
      <div class="add"><input id="newItem" placeholder="Neu hinzufügen …" aria-label="Neuer Eintrag"><button data-a="addItem">+</button></div></div>` : ''}
    <div class="card"><h2>Verlauf · ${esc(ui.a)}</h2>${mine.slice().sort((a,b)=>b.d.localeCompare(a.d)||b.at-a.at).slice(0,25).map(x=>`<div class="lg"><span>${fmt(x.d)} · <b>${esc(x.k)}</b> ${fmin(+x.min||0)}${x.note?`<br><small>${esc(x.note)}</small>`:''}</span>
      <button class="x" data-a="delLog" data-v="${x.id}" aria-label="Eintrag löschen">×</button></div>`).join('') || '<p class="small mut">Noch keine Einträge.</p>'}</div>
    ${C.intro? `<p class="small mut" style="text-align:center;margin:18px 8px">${C.intro}</p>` : ''}`;
  }

  document.addEventListener('click', e=>{
    const b=e.target.closest('[data-a]'); if(!b) return; const a=b.dataset.a, v=b.dataset.v;
    if(a==='area'){ ui.a=v; keepUi(); render(); }
    else if(a==='kind'){ ui.k=v; keepUi(); render(); }
    else if(a==='min'){ ui.min=+v; keepUi(); render(); }
    else if(a==='log'){
      const x=parseInt($('minX').value,10), min=isFinite(x) && x>0? x : ui.min, d=$('day').value||L.iso();
      D.log.push({id:uid(), at:Date.now(), d, a:ui.a, k:ui.k, min, note:$('note').value.trim()}); save();
      ui.d=null; keepUi(); render(); toast(`${ui.a}: ${fmin(min)} eingetragen ✓`);
    }
    else if(a==='lvl'){ const t=Date.now(); D.level[ui.a]={v, at:t}; D.levelLog.push({t, a:ui.a, v}); save(); render(); }
    else if(a==='state'){ const i=D.items.find(x=>x.id===v); if(!i) return; const t=Date.now();
      i.s=(i.s+1)%states.length; i.updated=t; (i.hist=i.hist||[]).push({t, s:i.s}); save(); render(); }
    else if(a==='addItem'){ const n=$('newItem').value.trim(); if(!n) return; const t=Date.now();
      D.items.push({id:uid(), a:ui.a, t:n, hint:'', s:0, created:t, updated:t, hist:[]}); save(); render(); }
    else if(a==='delItem'){ const i=D.items.find(x=>x.id===v); if(i && confirm(`„${i.t}“ löschen?`)){ D.items=D.items.filter(x=>x.id!==v); save(); render(); } }
    else if(a==='delLog'){ const x=D.log.find(y=>y.id===v); if(x && confirm(`Eintrag vom ${fmt(x.d)} löschen?`)){ D.log=D.log.filter(y=>y.id!==v); save(); render(); } }
  });
  document.addEventListener('change', e=>{ if(e.target.id==='day'){ ui.d=e.target.value===L.iso()? null : e.target.value; keepUi(); } });
  document.addEventListener('keydown', e=>{ if(e.key==='Enter' && e.target.id==='newItem'){ e.preventDefault(); document.querySelector('[data-a=addItem]').click(); } });
  addEventListener('life-read', ()=>{ D=load(); render(); }); // minutes confirmed in the card (life-nav)
  document.addEventListener('visibilitychange', ()=>{ if(!document.hidden && !document.activeElement.matches('input,textarea')){ D=load(); render(); } });
  if(!(L.read(C.key, null)||{}).items) save(); // keep the seeded list (with its timestamps)
  render(); setTimeout(()=>document.body.classList.add('ready'), 500);
})();
