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
  const SKIP_KEY = /\.code(\.|$)|^life\.(nav\.pos|remind\.last|jq|usage|(read|lang)\.(out|ask))$|^life\.backup\.|^mem_dirty$/;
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
  const jPush = (k, o, n) => { jq.push({k, o, n, t:Date.now()}); if(!jt) jt=setTimeout(jFlush, 0); try{ markDirty(); }catch(e){} };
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
  // what the modules recorded in a calendar year (shown in Goals)
  function yearStats(y){
    const from=`${y}-01-01`, to=`${+y+1}-01-01`, inR=d=>d>=from && d<to, ses=(gym().sessions||[]).filter(s=>s.status==='done' && inR(s.date));
    const out={gym:ses.filter(s=>!s.activity).length, activity:ses.filter(s=>s.activity).length,
      mobility:auto({app:'mobility'}, from, to), memory:auto({app:'memory'}, from, to), food:Object.keys(((gym().food)||{}).log||{}).filter(inR).length};
    for(const m of PRACTICE){ const l=practice(m).log.filter(x=>inR(x.d)); out[m]={days:new Set(l.map(x=>x.d)).size, min:l.reduce((a,x)=>a+(+x.min||0),0)}; }
    return out;
  }
  // a week's goal progress: done = units done (each habit capped at its weekly target), total = sum of the weekly targets
  function scoreParts(mon, c=config(), p=progress()){
    if(!c) return null; let a=0, b=0, hit=0, hs=habitsFor(c, mon);
    for(const h of hs){ const n=Math.min(count(h,mon,p), h.n); a+=n; b+=h.n; if(n>=h.n) hit++; }
    return {done:a, total:b, pct:b? Math.round(a/b*100) : 0, habits:hs.length, hit};
  }
  function score(mon, c=config(), p=progress()){ const s=scoreParts(mon, c, p); return s? s.pct : null; }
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
      out.eve={at:r.evening, date:t, open:hs.filter(h=>!doneToday(h,p)).map(h=>h.t), all:hs.map(h=>h.t)}; }
    return out;
  }
  /* ---- Life widget (your Cloudflare worker): ONE setup for all modules, in the launcher (🔔).
     Stored in life.widget {url, key, push}; older installs had it in the Gym settings (wUrl/wKey/wPush), copied once.
     Life.notify({title:'Life – Ziele', body, at?:ms, id?, tag?, url?}): now, or at a set time (the worker's alarm sends it).
     Same id replaces a planned one; Life.notifyCancel(id). Resolves to the worker's answer, or null when not set up / offline. */
  function widget(){
    let w=read('life.widget', null);
    if(!w){ const st=gym().settings||{}; if(st.wUrl && st.wKey){ w={url:st.wUrl, key:st.wKey, push:!!st.wPush}; try{ localStorage.setItem('life.widget', JSON.stringify(w)); }catch(e){} } }
    return w && w.url && w.key? {url:String(w.url).trim().replace(/\/+$/,''), key:String(w.key).trim(), push:!!w.push} : null;
  }
  const widgetSave = w => { try{ localStorage.setItem('life.widget', JSON.stringify(w)); }catch(e){} };
  const wCfg = () => { const w=widget(); return w && w.push? {u:w.url, k:encodeURIComponent(w.key)} : null; };
  function wPost(path, body){ const c=wCfg(); if(!c) return Promise.resolve(null);
    return fetch(c.u+path+'?k='+c.k, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body), keepalive:true})
      .then(r=>r.ok? r.json() : null).catch(()=>null); }
  const notify = o => wPost('/notify', o||{});
  const notifyCancel = id => wPost('/notify/cancel', {id});
  // 32 letters/digits from the phone's crypto (no special characters: the key goes into the address)
  const genKey = () => { const A='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', r=crypto.getRandomValues(new Uint8Array(32)); return Array.from(r, x=>A[x%A.length]).join(''); };
  const b64u8 = s => { s=s.replace(/-/g,'+').replace(/_/g,'/'); while(s.length%4) s+='='; return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); };
  // connect: claim/check the key, then turn on notifications for Life (this page's service worker). Throws a readable German error.
  async function widgetConnect(url, key){
    url=String(url||'').trim().replace(/\/+$/,''); key=String(key||'').trim();
    if(!/^https:\/\//.test(url)) throw new Error('Adresse fehlt (https://life-widget.….workers.dev)');
    if(!/^[A-Za-z0-9_-]{20,128}$/.test(key)) throw new Error('Key: mindestens 20 Buchstaben/Zahlen – tippe „Key erzeugen“');
    const q='?k='+encodeURIComponent(key);
    let r; try{ r=await fetch(url+'/claim'+q, {method:'POST', cache:'no-store'}); }catch(e){ throw new Error('Server nicht erreichbar (Adresse? Internet?)'); }
    if(r.status===401) throw new Error('Der Server hat schon einen anderen Key');
    if(!r.ok) throw new Error('Server antwortet '+r.status);
    widgetSave({url, key, push:false});
    if(!('serviceWorker' in navigator) || !('PushManager' in window) || !window.Notification) throw new Error('Verbunden ✓ – Mitteilungen gehen nur in Life vom Home-Bildschirm (iOS 16.4+)');
    if(await Notification.requestPermission()!=='granted') throw new Error('Verbunden ✓ – Mitteilungen nicht erlaubt (iPhone Einstellungen → Mitteilungen → Life)');
    const reg=await navigator.serviceWorker.ready;
    const {key:pub}=await (await fetch(url+'/vapid'+q, {cache:'no-store'})).json();
    if(!pub) throw new Error('Der Server hat noch keinen Push-Schlüssel (VAPID)');
    const old=await reg.pushManager.getSubscription(); if(old) await old.unsubscribe();
    let sub; try{ sub=await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64u8(pub)}); }
    catch(e){ throw new Error('Verbunden ✓ – Mitteilungen gingen nicht an ('+e.message+'). Life vom Home-Bildschirm öffnen und nochmal tippen.'); }
    const s2=await fetch(url+'/sub'+q, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(sub.toJSON())});
    if(!s2.ok) throw new Error('Anmelden fehlgeschlagen ('+s2.status+')');
    widgetSave({url, key, push:true});
    const g=read('gym.v1', null); // Health reads the same address and key
    if(g && g.settings){ g.settings.wUrl=url; g.settings.wKey=key; g.settings.wPush=true; try{ localStorage.setItem('gym.v1', JSON.stringify(g)); }catch(e){} }
    try{ localStorage.removeItem('life.remind.last'); }catch(e){}
    remindSync(true);
    return true;
  }
  const widgetTest = () => wPost('/test', {});
  // does the worker accept Life's key? {ok, status} (401 = wrong key), null = not set up. Uses widget(), so it works before push is on.
  const widgetCheck = () => { const w=widget(); if(!w) return Promise.resolve(null);
    return fetch(w.url+'/remind/status?k='+encodeURIComponent(w.key), {method:'POST', cache:'no-store', body:'{}'})
      .then(r=>({ok:r.ok, status:r.status})).catch(()=>({ok:false, status:0})); };
  // Health during a workout: if the worker refuses Life's key, Gym Next presses never reach the app (it syncs silently).
  // Then a bar says so (checked on start and when the app comes back, at most every 2 min).
  let keyAt=0, keyBar=null;
  function keyCheck(){
    if(MOD!=='health' || window.top!==window || !document.body || Date.now()-keyAt<120000) return;
    const g=read('gym.v1', null); if(!g || !g.active || !widget()) return;
    keyAt=Date.now();
    widgetCheck().then(r=>{ if(!r || r.status!==401){ if(keyBar){ keyBar.remove(); keyBar=null; } return; }
      if(keyBar) return; keyBar=document.createElement('div'); keyBar.id='lifeKey';
      keyBar.innerHTML='<div class="t"><b>Worker lehnt den Key ab</b><small>„Gym Next“ kommt so nicht in Health an. Launcher → 🔔: denselben Key wie im Kurzbefehl eintragen.</small></div><button data-k="x" aria-label="Schliessen">✕</button>';
      keyBar.addEventListener('click', e=>{ if(e.target.closest('[data-k]')){ keyBar.remove(); keyBar=null; } });
      document.body.appendChild(keyBar); });
  }
  const keyStart = () => { if(!document.body) return setTimeout(keyStart, 50); keyCheck(); };
  setTimeout(keyStart, 0); document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) keyCheck(); });
  // what the worker knows about the daily reminders: {remind, sent, tick:{at, sent}, now}; null = not set up / old worker / offline
  const remindStatus = () => wPost('/remind/status', {});
  function remindSync(force){
    const c=wCfg(); if(!c) return Promise.resolve(null);
    const body=remindPayload(), j=JSON.stringify(body);
    if(!force && j===localStorage.getItem('life.remind.last')) return Promise.resolve(null);
    const u=c.u+'/remind?k='+c.k;
    return fetch(u, {method:'POST', headers:{'content-type':'application/json'}, body:j, keepalive:true})
      .then(r=>{ if(r.ok) try{ localStorage.setItem('life.remind.last', j); }catch(e){} return r.ok; }).catch(()=>false);
  }

  /* ---- app usage (invisible, for later evaluation): every stretch a page of Life is on screen = one session
     life.usage = {v:1, s:[[startMs, module, seconds], ...]} (newest 20000). module = folder (health, goals, memory …),
     'launcher' for the start page, 'read' for reading (Lesen, see below). Not journaled; in the Life backup; export in Backup. */
  const MOD = (()=>{ const rel=location.href.startsWith(ROOT)? location.href.slice(ROOT.length) : ''; return rel.split(/[/?#]/)[0].replace(/\.html$/,'') || 'launcher'; })();
  let uCur=null;
  const uLoad = () => { const u=read('life.usage', null); return u && Array.isArray(u.s)? u : {v:1, s:[]}; };
  const uWrite = u => { try{ localStorage.setItem('life.usage', JSON.stringify(u)); }catch(e){} };
  function usageAdd(mod, start, sec){ const u=uLoad(); u.s.push([start, mod, Math.round(sec)]); if(u.s.length>20000) u.s=u.s.slice(-20000); uWrite(u); }
  function uTick(){ if(!uCur) return; const u=uLoad(), sec=Math.round((Date.now()-uCur)/1000);
    for(let i=u.s.length-1;i>=0;i--){ const e=u.s[i]; if(e[0]===uCur && e[1]===MOD){ e[2]=sec; uWrite(u); return; } }
    u.s.push([uCur, MOD, sec]); uWrite(u); }
  function uStart(){ if(document.hidden || uCur) return; uCur=Date.now(); usageAdd(MOD, uCur, 0); }
  function uStop(){ uTick(); uCur=null; }
  uStart();
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden) uStop(); else { awayBack(); uStart(); } });
  addEventListener('pagehide', uStop); addEventListener('pageshow', ()=>{ awayBack(); uStart(); });
  setInterval(()=>{ if(!document.hidden) uTick(); }, 30000);
  const usage = () => uLoad();
  /* ---- time in other apps: Lesen opens Readest (readest://), Sprachen opens Babbel (babbel://), both outside Life. Life cannot
     see when you leave them (other apps, locked phone also count as "away"), so on the way back a small card asks how long,
     pre-filled with the time away (max 2 h). Nothing is counted until you confirm. Per kind k (read, lang):
     life.<k>.out = {at} while away; life.<k>.ask = {at, sec} while the card waits (dropped after 24 h).
     read -> life.read = {v:1, s:[[startMs, seconds], ...]}; lang -> one entry in the log of lang.v1 (like the Sprachen page). */
  const LANGS=['Italienisch','Französisch','Chinesisch']; // same as the areas in lang/index.html
  const setKey=(k,v)=>{ try{ v==null? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); }catch(e){} };
  const AWAY={
    read:{t:'Gelesen?', n:'Lesen', no:'Nicht gelesen', save:(at,sec)=>{ const r=read('life.read', null) || {v:1, s:[]}; if(!Array.isArray(r.s)) r.s=[]; r.s.push([at, Math.round(sec)]);
      setKey('life.read', r); usageAdd('read', at, sec); }},
    lang:{t:'Geübt?', n:'Babbel', no:'Nicht geübt', pick:LANGS, last:()=>{ const x=practice('lang').log.slice(-1)[0]; return x && LANGS.includes(x.a)? x.a : LANGS[0]; }, more:['lang/','Alle Einträge'],
      save:(at,sec,a)=>{ const d=read('lang.v1', null) || {v:1}; if(!Array.isArray(d.log)) d.log=[]; // without items: the Sprachen page adds its list of goals later
        d.log.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6), at:Date.now(), d:iso(new Date(at)), a, k:'Kurs / App', min:Math.round(sec/60), note:'Babbel'}); write('lang.v1', d); }}};
  const awayOut = k => setKey('life.'+k+'.out', {at:Date.now()});
  function awayBack(){ for(const k in AWAY){ const o=read('life.'+k+'.out', null); if(!o || !o.at) continue;
      setKey('life.'+k+'.out', null); const sec=(Date.now()-o.at)/1000; if(sec>=30) setKey('life.'+k+'.ask', {at:o.at, sec:Math.round(sec)}); }
    awayAsk(); }
  let rdCard=null;
  function awayAsk(){
    if(window.top!==window || !document.body) return;
    for(const k in AWAY){ const a=read('life.'+k+'.ask', null); if(a && (!a.at || Date.now()-a.at>24*3600e3)) setKey('life.'+k+'.ask', null); }
    const k=Object.keys(AWAY).find(x=>read('life.'+x+'.ask', null)), A=AWAY[k];
    if(rdCard){ if(k && rdCard.dataset.k===k) return; rdCard.remove(); rdCard=null; }
    if(!k) return;
    const a=read('life.'+k+'.ask', null); let min=Math.max(1, Math.min(120, Math.round(a.sec/60))), sel=A.pick? A.last() : '';
    const away=Math.round(a.sec/60), t0=new Date(a.at).toLocaleTimeString('de-CH',{hour:'2-digit',minute:'2-digit'});
    rdCard=document.createElement('div'); rdCard.id='lifeRd'; rdCard.dataset.k=k;
    rdCard.innerHTML=`<div class="t"><b>${A.t}</b>${A.more? `<a href="${ROOT}${A.more[0]}">${A.more[1]}</a>` : ''}<small>${A.n} ab ${t0} · weg ${away<60? away+' min' : Math.floor(away/60)+' h '+(away%60)+' min'}</small></div>
      <div class="r"><button data-rd="-5">−5</button><span class="m"><b id="lifeRdM">${min}</b> min</span><button data-rd="5">+5</button></div>
      ${A.pick? `<div class="r pk">${A.pick.map(x=>`<button data-pk="${x}" aria-pressed="${x===sel}">${x}</button>`).join('')}</div>` : ''}
      <div class="r"><button data-rd="no">${A.no}</button><button class="p" data-rd="ok">Speichern</button></div>`;
    document.body.appendChild(rdCard);
    rdCard.addEventListener('click', e=>{ const p=e.target.closest('[data-pk]');
      if(p){ sel=p.dataset.pk; rdCard.querySelectorAll('[data-pk]').forEach(b=>b.setAttribute('aria-pressed', b===p)); return; }
      const b=e.target.closest('[data-rd]'); if(!b) return; const v=b.dataset.rd;
      if(v==='ok' || v==='no'){ if(v==='ok') A.save(a.at, min*60, sel); setKey('life.'+k+'.ask', null);
        rdCard.remove(); rdCard=null; try{ dispatchEvent(new CustomEvent('life-read')); }catch(e){} awayAsk(); return; }
      min=Math.max(1, Math.min(300, min+(+v))); rdCard.querySelector('#lifeRdM').textContent=min; });
  }
  ['pointerdown','focus'].forEach(ev=>addEventListener(ev, e=>{ if(!document.hidden && !(e.target && e.target.closest && e.target.closest('#lifeRd'))) awayBack(); }, true));
  const readMin = (from, to) => { const r=read('life.read', null); let s=0; for(const x of (r && r.s)||[]){ const d=iso(new Date(x[0])); if(d>=from && d<=to) s+=x[1]; } return Math.round(s/60); };

  /* ---- swipe back (every module page): a swipe from left to right = one step back, like a breadcrumb.
     Order: the page's own step (window.lifeBack() returns true: close its sheet, leave a person …), an open <dialog>,
     Health's sheet (#modal); never to the launcher. Not on inputs, charts, sliders or sideways-scrolling rows. */
  if(MOD!=='launcher' && window.top===window){
    let sw=null, swEl=null;
    const swOff = t => !t || !t.closest || !!t.closest('input,textarea,select,svg,canvas,[contenteditable],[data-noswipe],#lifeHome,#lifeRd,#lifeBk,#lifeKey') || (()=>{
      for(let e=t; e && e!==document.body; e=e.parentElement){ if(e.scrollWidth>e.clientWidth+2){ const o=getComputedStyle(e).overflowX; if(o==='auto' || o==='scroll') return true; } } return false; })();
    // no indicator: the swipe simply goes back (user's wish)
    const swShow = () => {}, swHide = () => {};
    const SW_GO = 90;
    function swipeBack(){
      try{ if(typeof window.lifeBack==='function' && window.lifeBack()===true) return; }catch(e){}
      const dlg=[...document.querySelectorAll('dialog[open]')].pop(); if(dlg){ dlg.close(); return; }
      if(document.querySelector('#modal .sheet') && typeof window.closeModal==='function'){ window.closeModal(); return; }
      // nothing left to go back to: stay (the user does not want the swipe to open the launcher)
    }
    addEventListener('touchstart', e=>{ sw = e.touches.length===1 && !swOff(e.target)? {x:e.touches[0].clientX, y:e.touches[0].clientY, t:Date.now(), on:false, d:0} : null; }, {passive:true});
    addEventListener('touchmove', e=>{ if(!sw) return; const dx=e.touches[0].clientX-sw.x, dy=e.touches[0].clientY-sw.y;
      if(!sw.on){ if(Math.abs(dy)>12 && Math.abs(dy)>Math.abs(dx)){ sw=null; return; } if(dx>14 && dx>Math.abs(dy)*1.6) sw.on=true; else return; }
      sw.d=Math.max(0, dx); swShow(sw.d); }, {passive:true});
    addEventListener('touchend', ()=>{ const s=sw; sw=null; if(!s || !s.on) return; swHide();
      const fast = s.d>45 && s.d/Math.max(1, Date.now()-s.t)>0.6; if(s.d>=SW_GO || fast) swipeBack(); }, {passive:true});
    addEventListener('touchcancel', ()=>{ sw=null; swHide(); }, {passive:true});
  }
  /* ---- the phone's own back swipe (Safari / iOS edge swipe) does nothing: every Life page puts one extra history
     step on top of itself and puts it back when it is used up. Links stay normal links: Geschenke's automatic Face ID
     needs a page opened by a real tap (a script navigation like location.replace broke it). */
  try{
    if(!(history.state && history.state.lifeTrap)) history.pushState({lifeTrap:1}, '', location.href);
    addEventListener('popstate', ()=>{ if(!(history.state && history.state.lifeTrap)) history.pushState({lifeTrap:1}, '', location.href); });
  }catch(e){}
  window.Life = {ROOT, iso, parseISO, addDays, mondayOf, weekId, read, write, KEYS, PRACTICE, gym, practice, progress, config, memDays, auto,
    habitsFor, count, score, scoreParts, yearStats, notify, notifyCancel, widget, widgetConnect, widgetTest, widgetCheck, remindStatus, genKey, usage, awayOut, readMin, MOD, doneToday, trainingDay, remindPayload, remindSync, modOf, journal, journalReplace, jFlush,
    bk:{save:()=>bkSave(), pick:()=>bkPick(), verify:o=>bkVerify(o), resultHtml:r=>bkResultHtml(r), unchecked:()=>bkUnchecked(), snapshot:t=>snapshot(t), grouped:()=>grouped(), keep:k=>bkKeep(k), bar:()=>bkBar()}};
  setTimeout(()=>remindSync(), 1500);
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden) remindSync(); });

  /* ---- backup (Life Save) on every page: one data.json with all modules, a check, reminders ----
     life.backup.dirty = time of the first change since the last save (set by the journal hook).
     After 10 min unsaved a bar offers "Sichern"; after a save a bar offers "✓ Prüfen" (pick Life/data.json).
     Leaving the app with unsaved changes asks your worker (/bk) for one notification per unsaved period.
     Not during a running Health workout (it saves on every tap; save after the workout). */
  const MODNAMES = {health:'Health', memory:'Memory', lang:'Sprachen', mentalist:'Mentalist', dance:'Tanz', care:'Geschenke', goals:'Ziele', life:'Life'};
  const bkKeep = k => !/\.code(\.|$)/.test(k) && k!=='life.remind.last' && k!=='life.jq' && !/^life\.backup\./.test(k); // bookkeeping stays on the device
  function grouped(){ const m={}; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(!bkKeep(k)) continue; (m[modOf(k)]=m[modOf(k)]||{})[k]=localStorage.getItem(k); } return m; }
  const snapshot = async token => { jFlush(); await new Promise(r=>setTimeout(r,50)); const j=await journal();
    return JSON.stringify({app:'life', v:1, at:new Date().toISOString(), ...(token? {token} : {}), modules:grouped(), journal:j}); };
  const bkGet = k => localStorage.getItem('life.backup.'+k), bkSet = (k,v) => { try{ localStorage.setItem('life.backup.'+k, String(v)); }catch(e){} };
  const bkUnchecked = () => { const t=bkGet('token'); return !!t && bkGet('checked')!==t; };
  const workoutOn = () => !!(gym().active);
  // must run inside a tap (clipboard); a promise-backed ClipboardItem keeps that permission while the journal is read (Safari)
  function bkSave(){
    const token=Math.random().toString(36).slice(2)+Date.now().toString(36);
    const p=snapshot(token);
    const w = window.ClipboardItem && navigator.clipboard && navigator.clipboard.write
      ? navigator.clipboard.write([new ClipboardItem({'text/plain': p.then(j=>new Blob([j], {type:'text/plain'}))})])
      : p.then(j=>navigator.clipboard.writeText(j));
    return w.then(()=>{ const now=Date.now(); bkSet('token', token); bkSet('saved', now); bkSet('at', now); localStorage.removeItem('life.backup.dirty');
      bkBar(); location.href='shortcuts://run-shortcut?name='+encodeURIComponent('Life Save')+'&input=clipboard'; return true; },
      e=>{ alert('Zwischenablage blockiert: '+e.message); return false; });
  }
  const fmtT = ts => new Date(ts).toLocaleString('de-CH',{dateStyle:'short', timeStyle:'medium'}); // with seconds: two saves in one minute stay apart
  // compare a picked Life/data.json with this device: newest save? every key of every module equal? journal complete?
  async function bkVerify(o){
    if(!o || o.app!=='life' || !o.modules) return {ok:false, wrong:true, res:[[false,'Das ist keine Life-Sicherung (data.json aus iCloud Drive → Life wählen).']]};
    const res=[], add=(ok,t)=>res.push([ok,t]), tok=bkGet('token'), saved=+bkGet('saved')||0;
    // the newest save's token, or else (two saves close together, the file is from the other one) a file whose content
    // equals this device exactly: what counts is that nothing on the phone is missing in the file
    const same=!!tok && o.token===tok; add(same, same? `Neueste Sicherung (${fmtT(saved)})` : `Ältere Sicherung (${o.at? fmtT(Date.parse(o.at)) : '?'}), nicht die neueste (${fmtT(saved)})`);
    const theirs={}; for(const m of Object.values(o.modules)) Object.assign(theirs, m);
    const cur=grouped();
    for(const m of Object.keys(MODNAMES)){ const ks=Object.keys(cur[m]||{}).filter(k=>k!=='life.usage'); if(!ks.length) continue; // usage grows all the time
      const miss=ks.filter(k=>!(k in theirs)), diff=ks.filter(k=>k in theirs && theirs[k]!==cur[m][k]);
      add(!miss.length && !diff.length, miss.length? `${MODNAMES[m]}: ${miss.length} Datei-Einträge fehlen` : diff.length? `${MODNAMES[m]}: seit dem Sichern geändert` : `${MODNAMES[m]}: alles drin`); }
    const J=await journal(), need=J.filter(r=>r.t<=saved).length, have=Array.isArray(o.journal)? o.journal.length : 0;
    add(have>=need, have>=need? `Änderungsprotokoll: ${have} Einträge drin` : `Änderungsprotokoll: ${need-have} Einträge fehlen`);
    if(!same && res.slice(1).every(x=>x[0])) res[0]=[true, `Sicherung von ${o.at? fmtT(Date.parse(o.at)) : '?'}: Inhalt gleich wie auf diesem Gerät`];
    const ok=res.every(x=>x[0]); if(ok){ bkSet('checked', tok); bkSet('verified', Date.now()); }
    bkBar(); return {ok, res};
  }
  function bkPick(){ return new Promise(res=>{ const i=document.createElement('input'); i.type='file'; i.accept='.json,application/json,text/plain';
    i.onchange=async()=>{ const f=i.files[0]; if(!f) return res(null); let o=null; try{ o=JSON.parse(await f.text()); }catch(e){} res(await bkVerify(o)); }; i.click(); }); }
  const escH = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const bkResultHtml = r => `<b class="${r.ok?'ok':'warn'}">${r.ok? '✓ Backup ist vollständig und aktuell' : r.wrong? '⚠ Falsche Datei' : '⚠ Backup ist nicht aktuell → nochmals sichern und prüfen'}</b>
    <ul>${r.res.map(([g,t])=>`<li><span>${g?'✅':'⚠️'}</span><span>${escH(t)}</span></li>`).join('')}</ul>`;
  // the bar (all pages)
  const BAR_AFTER = 10*60000;
  let bar=null;
  function bkBar(){
    if(window.top!==window || !document.body) return;
    const now=Date.now(), dirty=+bkGet('dirty')||0, snooze=+bkGet('snooze')||0, saved=+bkGet('saved')||0;
    let mode='';
    if(now>=snooze && !workoutOn()){
      if(dirty && now-dirty>=BAR_AFTER) mode='save';
      else if(bkUnchecked() && now-saved<24*3600e3) mode='check';
    }
    if(!mode){ if(bar && !bar.dataset.res){ bar.remove(); bar=null; } return; }
    if(!bar){ bar=document.createElement('div'); bar.id='lifeBk'; document.body.appendChild(bar);
      bar.addEventListener('click', async e=>{ const a=e.target.closest('[data-bk]'); if(!a) return; const v=a.dataset.bk;
        if(v==='x'){ bkSet('snooze', Date.now()+30*60000); delete bar.dataset.res; bar.remove(); bar=null; return; }
        if(v==='save') bkSave();
        if(v==='check'){ const r=await bkPick(); if(!r) return; if(!bar){ bar=document.createElement('div'); bar.id='lifeBk'; document.body.appendChild(bar); }
          bar.dataset.res='1'; bar.innerHTML=`<div class="t">${bkResultHtml(r)}</div><button data-bk="${r.ok?'x':'save'}">${r.ok?'OK':'Sichern'}</button>`;
          if(r.ok) setTimeout(()=>{ if(bar && bar.dataset.res){ bar.remove(); bar=null; } }, 6000); }
      }); }
    if(bar.dataset.res) return;
    const ago = ms => { const m=Math.floor(ms/60000); return m<60? m+' min' : m<1440? Math.floor(m/60)+' h' : Math.floor(m/1440)+' Tag(en)'; };
    bar.innerHTML = mode==='save'
      ? `<div class="t"><b>Nicht gesichert</b><small>Änderungen seit ${ago(now-dirty)}</small></div><button class="p" data-bk="save">Sichern</button><button class="x" data-bk="x" aria-label="Später">✕</button>`
      : `<div class="t"><b>Sicherung gespeichert</b><small>Prüfen: iCloud Drive → Life → data.json</small></div><button class="p" data-bk="check">✓ Prüfen</button><button class="x" data-bk="x" aria-label="Später">✕</button>`;
  }
  const bst=document.createElement('style');
  bst.textContent=`#lifeBk{position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top) + 8px);z-index:2147483001;display:flex;align-items:center;gap:8px;
    max-width:520px;margin:0 auto;padding:9px 10px 9px 14px;border-radius:16px;background:rgba(28,28,32,.92);color:#fff;font:14px/1.3 -apple-system,system-ui,sans-serif;
    -webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 6px 24px rgba(0,0,0,.3)}
    #lifeBk .t{flex:1;min-width:0}#lifeBk b{display:block;font-weight:700}#lifeBk small{display:block;opacity:.75;font-size:12px}
    #lifeBk button{border:0;border-radius:11px;min-height:36px;padding:0 13px;font:600 14px/1 inherit;background:rgba(255,255,255,.14);color:#fff;cursor:pointer}
    #lifeBk button.p{background:#2f6fde}#lifeBk button.x{background:none;padding:0 6px;opacity:.7}
    #lifeRd{position:fixed;left:10px;right:10px;bottom:calc(env(safe-area-inset-bottom) + 14px);z-index:2147483002;max-width:420px;margin:0 auto;padding:12px 14px;
    border-radius:18px;background:rgba(28,28,32,.94);color:#fff;font:14px/1.3 -apple-system,system-ui,sans-serif;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);
    box-shadow:0 8px 28px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:10px}
    #lifeRd b{font-weight:700}#lifeRd small{display:block;opacity:.75;font-size:12px}#lifeRd .r{display:flex;gap:8px;align-items:center}
    #lifeRd .m{flex:1;text-align:center;font-size:15px}#lifeRd .m b{font-size:24px}
    #lifeRd button{border:0;border-radius:11px;min-height:40px;padding:0 14px;font:600 14px/1 inherit;background:rgba(255,255,255,.14);color:#fff;cursor:pointer;flex:1}
    #lifeRd .r:first-of-type button{flex:0 0 64px}#lifeRd button.p{background:#1f8a70}#lifeRd .t{position:relative}#lifeRd .t a{position:absolute;right:0;top:-6px;padding:6px 0 6px 12px;color:#9fd0ff;font-size:13px;text-decoration:none}
    #lifeRd .pk button{padding:0 6px;font-size:13px}#lifeRd .pk button[aria-pressed=true]{background:#d9822b}
    #lifeKey{position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top) + 8px);z-index:2147483001;display:flex;align-items:center;gap:8px;max-width:520px;margin:0 auto;
    padding:10px 10px 10px 14px;border-radius:16px;background:#b3261e;color:#fff;font:14px/1.3 -apple-system,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)}
    #lifeKey .t{flex:1;min-width:0}#lifeKey b{display:block}#lifeKey small{display:block;opacity:.9;font-size:12px}
    #lifeKey button{border:0;background:none;color:#fff;font:600 16px/1 inherit;padding:6px;cursor:pointer}
    #lifeBk ul{list-style:none;margin:6px 0 0;padding:0;font-size:12.5px}#lifeBk li{display:flex;gap:6px;padding:1px 0}#lifeBk .ok{color:#5fd28a}#lifeBk .warn{color:#f1b04c}`;
  document.head.appendChild(bst);
  // first change since the last save
  const markDirty = () => { if(!bkGet('dirty')) bkSet('dirty', Date.now()); };
  // leaving the app with unsaved changes: one notification from your worker (needs Health → Home-screen buttons + notifications on)
  function bkNotify(){
    const dirty=bkGet('dirty'); if(!dirty || workoutOn() || bkGet('notified')===dirty) return;
    if(!wCfg()) return;
    bkSet('notified', dirty);
    notify({title:'Life – Backup', tag:'life-bk', url:'./', body:`Nicht gesichert: Änderungen seit ${new Date(+dirty).toLocaleTimeString('de-CH',{hour:'2-digit',minute:'2-digit'})}. Öffne Life und tippe „Sichern“.`});
  }
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden){ jFlush(); bkNotify(); } else bkBar(); });
  const bkStart = () => { if(!document.body) return setTimeout(bkStart, 50); bkBar(); setInterval(bkBar, 30000); };
  bkStart();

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
  // a module that rebuilds its page would take the button with it: put it back
  setInterval(()=>{ if(!b.isConnected && document.body){ document.body.appendChild(b); put(); } }, 1000);
  // tap = back to the launcher, drag = move the button. A tap may wobble a little (iOS), so it only counts as a drag
  // after 14 px. If iOS cancels the gesture (a module's own swipe handling), an unmoved touch still counts as a tap,
  // and a plain click is the fallback. Coming back via the back swipe (bfcache) resets everything.
  let s=null, going=false, dragged=0;
  const go = () => { if(going) return; going=true; b.style.transform='scale(.85)'; location.href=ROOT; };
  b.addEventListener('pointerdown', e=>{ s={x:e.clientX, y:e.clientY, l:b.offsetLeft, t:b.offsetTop, moved:false}; try{ b.setPointerCapture(e.pointerId); }catch(x){} });
  b.addEventListener('pointermove', e=>{ if(!s) return; const dx=e.clientX-s.x, dy=e.clientY-s.y;
    if(!s.moved && Math.hypot(dx,dy)<14) return; s.moved=true; b.classList.add('drag');
    b.style.left=(s.l+dx)+'px'; b.style.top=(s.t+dy)+'px'; });
  b.addEventListener('pointerup', e=>{ if(!s) return; const moved=s.moved; s=null; b.classList.remove('drag');
    if(!moved){ go(); return; }
    dragged=Date.now(); write('life.nav.pos', {side: b.offsetLeft+23 < innerWidth/2? 'l' : 'r', y: b.offsetTop/innerHeight}); put(); });
  b.addEventListener('pointercancel', ()=>{ const tap=s && !s.moved; s=null; b.classList.remove('drag'); if(tap) go(); else put(); });
  b.addEventListener('click', e=>{ e.preventDefault(); e.stopPropagation(); if(Date.now()-dragged>400) go(); });
  addEventListener('pageshow', ()=>{ going=false; s=null; b.style.transform=''; b.classList.remove('drag'); put(); });
})();
