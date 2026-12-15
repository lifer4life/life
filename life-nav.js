'use strict';
/* Life: shared by the launcher and every module (all on the same origin, so they share localStorage).
   - Home button: a small round button, drag it anywhere, tap = back to the launcher. Not on the launcher
     (<script src="life-nav.js" data-home="off">) and not inside a frame.
   - window.Life: helpers to read the modules' data (gym.v1, mem_log, geschenke.v1, goals) and the goal logic
     shared by the launcher and the Goals module.
   - Reminders: Life.remindSync() sends the next days' training days and the habits still open today to your own
     worker (/remind; address and key from the Gym settings). Its cron sends the pushes. Runs on every page start
     and when a page goes to the background. */
(function(){
  const me = document.currentScript, ROOT = new URL('./', me.src).href;
  const pad = n => String(n).padStart(2,'0');
  const iso = (d=new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const parseISO = s => { const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); };
  const addDays = (s,n) => { const d=parseISO(s); d.setDate(d.getDate()+n); return iso(d); };
  const mondayOf = s => { const d=parseISO(s); d.setDate(d.getDate()-((d.getDay()+6)%7)); return iso(d); };
  const weekId = s => { const t=parseISO(s); t.setDate(t.getDate()-((t.getDay()+6)%7)+3); const y=t.getFullYear(), f=new Date(y,0,4);
    return y+'-W'+pad(1+Math.round(((t-f)/864e5-3+((f.getDay()+6)%7))/7)); };
  const read = (k, d=null) => { try{ const v=localStorage.getItem(k); return v==null? d : JSON.parse(v); }catch(e){ return d; } };
  const write = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } };

  /* ---- change journal: every change of a module's data, with its time (IndexedDB "life", store "journal") ----
     life-nav.js is loaded before each module's code, so it sees every localStorage write of that page.
     For each write it records the changed fields: {id, t:ms, k:key, m:module, p:'sessions.3.sets.0.r', o:old, n:new}.
     Technical keys (downloaded code, button position …) and pure bookkeeping fields (lastChange …) are skipped. */
  const PRACTICE = ['lang','mentalist','dance']; // practice modules (practice.js), data key <name>.v1
  const modOf = k => /^gym\./.test(k)? 'health' : /^goals\./.test(k)? 'goals' : /^mem_/.test(k)? 'memory' : /^geschenke\./.test(k)? 'care'
    : (PRACTICE.find(p=>k.startsWith(p+'.')) || 'life');
  const SKIP_KEY = /\.code(\.|$)|^life\.(nav\.pos|remind\.last|jq)$|^life\.backup\.|^mem_dirty$/;
  const SKIP_FIELD = /(^|\.)(lastChange|lastSnap|changedAt)$/;
  const short = v => { if(v===undefined) return null; if(v===null || typeof v!=='object') return v; const j=JSON.stringify(v); return j.length>400? j.slice(0,400)+'…' : v; };
  function diff(a, b, p, out){
    if(out.length>=300) return;
    if(a===b) return;
    const oa=a && typeof a==='object', ob=b && typeof b==='object';
    if(oa && ob && Array.isArray(a)===Array.isArray(b)){
      for(const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p? p+'.'+k : k, out);
      return;
    }
    if(!SKIP_FIELD.test(p)) out.push({p, o:short(a), n:short(b)});
  }
  let dbp=null;
  const idb = () => dbp || (dbp = new Promise((res, rej)=>{ const r=indexedDB.open('life', 1);
    r.onupgradeneeded = () => { const st=r.result.createObjectStore('journal', {keyPath:'id', autoIncrement:true}); st.createIndex('t','t'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const jq=[]; let jt=null;
  function jFlush(){
    jt=null; const recs=[];
    for(const {k, o, n, t} of jq.splice(0)){
      let a=o, b=n; try{ a=o==null? null : JSON.parse(o); }catch(e){} try{ b=n==null? null : JSON.parse(n); }catch(e){}
      const out=[]; diff(a, b, '', out);
      for(const d of out) recs.push({t, k, m:modOf(k), ...d});
    }
    if(!recs.length) return;
    // database open: write now. Not yet open (first write right before leaving the page): park the records in
    // localStorage (life.jq) so nothing is lost; the next page start moves them into the database.
    if(dbo){ try{ const st=dbo.transaction('journal','readwrite').objectStore('journal'); for(const r of recs) st.add(r); return; }catch(e){} }
    try{ localStorage.setItem('life.jq', JSON.stringify((read('life.jq')||[]).concat(recs))); }catch(e){}
    idb().then(drain).catch(()=>{});
  }
  let dbo=null;
  function drain(db){ const q=read('life.jq'); if(!q || !q.length) return;
    const tx=db.transaction('journal','readwrite'), st=tx.objectStore('journal'); for(const r of q) st.add(r);
    tx.oncomplete=()=>{ const now=read('life.jq')||[]; try{ if(now.length<=q.length) localStorage.removeItem('life.jq'); else localStorage.setItem('life.jq', JSON.stringify(now.slice(q.length))); }catch(e){} }; }
  if(window.indexedDB) idb().then(db=>{ dbo=db; drain(db); }).catch(()=>{});
  const jPush = (k, o, n) => { jq.push({k, o, n, t:Date.now()}); if(!jt) jt=setTimeout(jFlush, 0); };
  try{
    const set=Storage.prototype.setItem, del=Storage.prototype.removeItem;
    Storage.prototype.setItem = function(k, v){ if(this===window.localStorage && !SKIP_KEY.test(k)){ let o=null; try{ o=this.getItem(k); }catch(e){} v=String(v); if(o!==v) jPush(k, o, v); } return set.call(this, k, v); };
    Storage.prototype.removeItem = function(k){ if(this===window.localStorage && !SKIP_KEY.test(k)){ let o=null; try{ o=this.getItem(k); }catch(e){} if(o!=null) jPush(k, o, null); } return del.call(this, k); };
    addEventListener('pagehide', jFlush);
  }catch(e){}
  // all journal records (optionally between two ISO dates, both included)
  function journal(from, to){
    const lo=from? parseISO(from).getTime() : 0, hi=to? parseISO(addDays(to,1)).getTime()-1 : Infinity;
    return idb().then(db=>new Promise((res, rej)=>{ const out=[], r=db.transaction('journal').objectStore('journal').index('t').openCursor(IDBKeyRange.bound(lo, hi));
      r.onsuccess=()=>{ const c=r.result; if(!c) return res(out); out.push(c.value); c.continue(); }; r.onerror=()=>rej(r.error); })).catch(()=>[]);
  }
  // replace the journal with the one from a backup (keeps the order by time)
  function journalReplace(list){
    return idb().then(db=>new Promise(res=>{ const tx=db.transaction('journal','readwrite'), st=tx.objectStore('journal');
      st.clear(); for(const r of list||[]){ const x={...r}; delete x.id; st.add(x); } tx.oncomplete=()=>res(true); tx.onerror=()=>res(false); })).catch(()=>false);
  }

  const KEYS = {config:'goals.config.v1', progress:'goals.v1'};
  // first start of the Goals module: take over goals that were in the Gym app for a short time
  if(read(KEYS.config)==null && read('gym.goals.v1')) write(KEYS.config, read('gym.goals.v1'));
  if(read(KEYS.progress)==null){ const g=read('gym.v1'); if(g && g.goals) write(KEYS.progress, g.goals); }

  const gym = () => read('gym.v1', {}) || {};
  const progress = () => Object.assign({weeks:{}, ms:{}, logs:[], days:{}, ev:[]}, read(KEYS.progress, {}) || {});
  const config = () => { const c=read(KEYS.config); return c && Array.isArray(c.habits) && Array.isArray(c.milestones) && Array.isArray(c.metrics)? c : null; };
  let memRaw, memSet=new Set();
  function memDays(){
    let raw=null; try{ raw=localStorage.getItem('mem_log'); }catch(e){}
    if(raw===memRaw) return memSet;
    const set=new Set(); try{ for(const r of JSON.parse(raw||'[]')) if(Array.isArray(r) && typeof r[1]==='number') set.add(iso(new Date(r[1]))); }catch(e){}
    memRaw=raw; memSet=set; return set;
  }
  const practice = m => Object.assign({log:[], items:[], level:{}, levelLog:[]}, read(m+'.v1', {}) || {});
  /* count of a habit from the modules' data, between from (incl.) and to (excl.). Sources (habit "app"):
     gym · boulder · activity:<a|b> (Health activities) · mobility (stretched after a workout or a mobility activity)
     memory · lang[:ital|fran] · mentalist[:verbal] · dance[:shuffle] (days with a session, area filter optional) */
  function auto(h, from, to){
    const a=h.app; if(!a) return 0; const inR=d=>d>=from && d<to, ses=(gym().sessions||[]);
    const pm=a.match(/^(lang|mentalist|dance)(?::(.+))?$/);
    if(pm){ const qs=(pm[2]||'').toLowerCase().split('|').filter(Boolean);
      return new Set(practice(pm[1]).log.filter(x=>inR(x.d) && (!qs.length || qs.some(q=>String(x.a).toLowerCase().includes(q)))).map(x=>x.d)).size; }
    if(a==='mobility') return new Set(ses.filter(s=>inR(s.date) && s.status==='done' && ((s.stretch && s.stretch.did)
      || (s.activity && /mobil|stretch|yoga|dehn/i.test(s.activity)))).map(s=>s.date)).size;
    if(a==='gym') return ses.filter(s=>!s.activity && s.status==='done' && inR(s.date)).length;
    if(a==='boulder') return ses.filter(s=>!s.activity && s.status==='done' && s.boulder && inR(s.date)).length;
    if(a.startsWith('activity:')){ const qs=a.slice(9).toLowerCase().split('|').filter(Boolean);
      return ses.filter(s=>s.activity && inR(s.date) && qs.some(q=>String(s.activity).toLowerCase().includes(q))).length; }
    if(a==='memory'){ let n=0; for(const d of memDays()) if(inR(d)) n++; return n; }
    return 0;
  }
  // only habits linked to a module count: the goals are an overview, the tracking happens in the modules
  const habitsFor = (c, mon) => c.habits.filter(h=>h.app && (!h.from || addDays(mon,6)>=h.from) && (!h.to || mon<h.to));
  const count = (h, mon, p=progress()) => Math.max(((p.weeks[weekId(mon)]||{}).h||{})[h.id]||0, auto(h, mon, addDays(mon,7)));
  function score(mon, c=config(), p=progress()){
    if(!c) return null; let a=0, b=0;
    for(const h of habitsFor(c, mon)){ a+=Math.min(count(h,mon,p), h.n); b+=h.n; }
    return b? Math.round(a/b*100) : 0;
  }
  const doneToday = (h, p=progress()) => { const t=iso(); return auto(h, t, addDays(t,1))>0 || (p.days[t]||[]).includes(h.id); };
  // training day by the Gym plan settings (rest days + days fixed by hand); the workout name only when fixed
  function trainingDay(d, g=gym()){
    const st=g.settings||{}, pin=(g.planPins||{})[d], rest=st.restDays||[];
    if((g.sessions||[]).some(s=>s.date===d && !s.activity)) return null; // already done or skipped
    if(pin==='rest') return null;
    if(pin && pin!=='train') return pin==='PullBoulder'? 'Pull + Boulder' : pin;
    if(pin==='train' || !rest.includes(parseISO(d).getDay())) return 'Training';
    return null;
  }

  function remindPayload(){
    const c=config(), r=c && c.reminders; if(!r) return {off:true};
    const t=iso(), out={tz:Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Zurich'};
    if(r.train){ const days={}, g=gym(); for(let i=0;i<8;i++){ const d=addDays(t,i), l=trainingDay(d,g); if(l) days[d]=l; } out.train={at:r.train, days}; }
    if(r.evening){ const p=progress(), hs=(r.eveningHabits||[]).map(id=>c.habits.find(h=>h.id===id)).filter(Boolean);
      out.eve={at:r.evening, date:t, open:hs.filter(h=>!doneToday(h,p)).map(h=>h.t)}; }
    return out;
  }
  function remindSync(force){
    const st=gym().settings||{}; if(!st.wUrl || !st.wKey || !st.wPush) return Promise.resolve(null);
    const body=remindPayload(), j=JSON.stringify(body);
    if(!force && j===localStorage.getItem('life.remind.last')) return Promise.resolve(null);
    const u=st.wUrl.trim().replace(/\/+$/,'')+'/remind?k='+encodeURIComponent(st.wKey.trim());
    return fetch(u, {method:'POST', headers:{'content-type':'application/json'}, body:j, keepalive:true})
      .then(r=>{ if(r.ok) try{ localStorage.setItem('life.remind.last', j); }catch(e){} return r.ok; }).catch(()=>false);
  }

  window.Life = {ROOT, iso, parseISO, addDays, mondayOf, weekId, read, write, KEYS, PRACTICE, gym, practice, progress, config, memDays, auto,
    habitsFor, count, score, doneToday, trainingDay, remindPayload, remindSync, modOf, journal, journalReplace, jFlush};
  setTimeout(()=>remindSync(), 1500);
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden) remindSync(); });

  /* ---- smooth page changes (View Transitions between the launcher and the modules, Safari 18.2+) ---- */
  const vt=document.createElement('style');
  vt.textContent='@view-transition{navigation:auto}::view-transition-old(root),::view-transition-new(root){animation-duration:.22s}'
    +'@media(prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}';
  document.head.appendChild(vt);

  /* ---- home button ---- */
  if(me.dataset.home==='off' || window.top!==window) return;
  const st=document.createElement('style');
  st.textContent=`#lifeHome{position:fixed;z-index:2147483000;width:46px;height:46px;border-radius:50%;border:0;padding:0;margin:0;
    background:rgba(24,24,28,.55);color:#fff;display:flex;align-items:center;justify-content:center;touch-action:none;cursor:pointer;
    -webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:0 2px 12px rgba(0,0,0,.25);transition:left .2s,top .2s;opacity:.8}
    #lifeHome.drag{transition:none;opacity:1}#lifeHome svg{width:20px;height:20px}
    @media(prefers-reduced-motion:reduce){#lifeHome{transition:none}}`;
  document.head.appendChild(st);
  const b=document.createElement('button'); b.id='lifeHome'; b.setAttribute('aria-label','Life home');
  b.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>';
  const put = () => { const p=read('life.nav.pos') || {side:'r', y:.62}, W=innerWidth, H=innerHeight;
    b.style.left=(p.side==='l'? 8 : W-54)+'px'; b.style.top=Math.max(50, Math.min(H-110, p.y*H))+'px'; };
  const add = () => { if(!document.body) return setTimeout(add, 30); document.body.appendChild(b); put(); };
  add(); addEventListener('resize', put);
  let s=null;
  b.addEventListener('pointerdown', e=>{ s={x:e.clientX, y:e.clientY, l:b.offsetLeft, t:b.offsetTop, moved:false}; b.setPointerCapture(e.pointerId); });
  b.addEventListener('pointermove', e=>{ if(!s) return; const dx=e.clientX-s.x, dy=e.clientY-s.y;
    if(!s.moved && Math.hypot(dx,dy)<8) return; s.moved=true; b.classList.add('drag');
    b.style.left=(s.l+dx)+'px'; b.style.top=(s.t+dy)+'px'; });
  b.addEventListener('pointerup', e=>{ if(!s) return; const moved=s.moved; s=null; b.classList.remove('drag');
    if(!moved){ b.style.transform='scale(.85)'; location.href=ROOT; return; }
    write('life.nav.pos', {side: b.offsetLeft+23 < innerWidth/2? 'l' : 'r', y: b.offsetTop/innerHeight}); put(); });
  b.addEventListener('pointercancel', ()=>{ s=null; b.classList.remove('drag'); put(); });
})();
