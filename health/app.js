'use strict';
/* Gym app code. Loaded by index.html (the loader) from the `live` branch, or from local files when opened via file://. */
if(!document.getElementById('app')) document.body.insertAdjacentHTML('afterbegin', "<main id=\"app\"></main>\n<div id=\"timer\"></div>\n<nav class=\"tabs\" id=\"tabs\"></nav>\n<div id=\"modal\"></div>\n<input type=\"file\" id=\"importFile\" accept=\".json,application/json,text/plain\" style=\"display:none\">\n<input type=\"file\" id=\"verifyFile\" accept=\".json,application/json,text/plain\" style=\"display:none\">\n");
/* ================= constants & defaults ================= */
const KEY = 'gym.v1';
const LEGACY_KEY = 'ppl-log.v1';
const TYPES = ['Push','Legs','Pull'];
const WORKOUTS = [
  {key:'Push', type:'Push', boulder:false, label:'Push'},
  {key:'Legs', type:'Legs', boulder:false, label:'Legs'},
  {key:'Pull', type:'Pull', boulder:false, label:'Pull'},
  {key:'PullBoulder', type:'Pull', boulder:true, label:'Pull + Bouldering'},
];
const KINDS = {w:'Weight × reps', bw:'Bodyweight exercise (total kg) × reps', reps:'Reps only', time:'Hold (sec)', dur:'Duration (min)'};
const MUSCLES = ['Chest','Shoulders','Triceps','Back','Biceps','Forearms / Grip','Quads','Hamstrings','Glutes','Calves','Core','Full body','Other'];
const SKIP_REASONS = ['No time','Work','Tired','Sick','Alcohol','Social','Pain / injury','Motivation','Other'];
const AGO = [1,2,3,5,10,15,20,30,45,60];

const ex = (name, kind, sets, target, rest, muscle) => ({name, kind, sets, target, rest, muscle, info:'', warm: kind==='w'? 1 : 0});
const DEFAULT_TEMPLATES = {
  Push: { warmup:{text:'5 min light cardio, arm circles, band pull-aparts, 2×10 push-ups, 2 light sets of the first exercise', minutes:10}, exercises:[
    ex('Bench Press','w',4,'6-10',180,'Chest'),
    ex('Weighted Dips','bw',3,'6-10',150,'Chest'),
    ex('Overhead Press','w',3,'8-10',150,'Shoulders'),
    ex('Incline DB Press','w',3,'8-12',120,'Chest'),
    ex('Pike / Handstand Push-up','bw',3,'max',120,'Shoulders'),
    ex('Lateral Raise','w',3,'12-15',60,'Shoulders'),
    ex('Triceps Pushdown','w',3,'10-15',60,'Triceps'),
  ]},
  Legs: { warmup:{text:'5 min bike, leg swings, hip openers, 2×10 bodyweight squats, 2 light sets of the first exercise', minutes:10}, exercises:[
    ex('Back Squat','w',4,'6-10',180,'Quads'),
    ex('Romanian Deadlift','w',3,'8-10',150,'Hamstrings'),
    ex('Bulgarian Split Squat','w',3,'8-12',90,'Quads'),
    ex('Leg Curl','w',3,'10-15',75,'Hamstrings'),
    ex('Calf Raise','w',4,'10-15',60,'Calves'),
    ex('Hanging Leg Raise','bw',3,'10-15',60,'Core'),
  ]},
  Pull: { warmup:{text:'5 min rowing, scapular pulls, dead hangs, band face pulls, 2 light pull-up sets', minutes:10}, exercises:[
    ex('Weighted Pull-up','bw',4,'5-8',180,'Back'),
    ex('Barbell Row','w',3,'8-10',150,'Back'),
    ex('Lat Pulldown','w',3,'10-12',90,'Back'),
    ex('Face Pull','w',3,'12-15',60,'Shoulders'),
    ex('Biceps Curl','w',3,'10-12',60,'Biceps'),
    ex('Shrugs','w',3,'10-15',60,'Back'),
    ex('Front Lever (tuck hold)','time',3,'max',120,'Core'),
  ]},
  PullBoulder: { warmup:{text:'Easy traverses, shoulder and wrist mobility, finger warm-up on big holds', minutes:15}, exercises:[
    ex('Bouldering','dur',1,'60',0,'Full body'),
    ex('Pull-up','bw',3,'max',150,'Back'),
    ex('Cable Row','w',3,'10-12',90,'Back'),
    ex('Biceps Curl','w',3,'10-12',60,'Biceps'),
    ex('Shrugs','w',3,'12-15',60,'Back'),
  ]},
};
function defaultMuscle(name){ for(const t of Object.values(DEFAULT_TEMPLATES)){ const e=t.exercises.find(x=>x.name===name); if(e) return e.muscle; } return 'Other'; }

/* ================= storage & migration =================
   Everything lives in this device's localStorage (and in iCloud Drive via the backup Shortcut). Nothing is sent anywhere else. */
function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function num(v){ const n=parseFloat(String(v??'').replace(',','.')); return isFinite(n)? n : 0; }
function localToday(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function defaultState(){
  return {
    v:5,
    profile:{ name:'', onboarded:false, obStep:0 },
    settings:{ rotation:[...TYPES], restDays:[4,0], skipAdvances:false, boulderEvery2nd:true, planStart:localToday(), maxInRow:0,
      defaultRest:60, warmRest:60, wipSave:15, sound:true, nextOverride:null, theme:'auto',
      step:0.25, progStep:1, keepAwake:true, icloudAuto:true, icloudShortcut:'Gym Save', icloudLast:0, healthShortcut:'Gym Health',
      backupToken:null, backupVerified:0, workTrack:true, workDays:[1,2,3,4,5], workSince:localToday(),
      wUrl:'', wKey:'', wPush:false },
    templates: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)), tplHistory: {},
    planPins: {}, moves: [],
    sessions: [], bodyweight: [], active: null, healthPending: null, lastChange: 0,
    work: {}, // old work-hours log (feature removed; kept so logged data stays in backups)
    wAck: 0,  // last home-screen button press (op id) already applied
    food: { goal:null, log:{} }, // calories & macros: goal from the Food wizard, log[date] = eaten items
  };
}
function load(){
  for(const k of [KEY, LEGACY_KEY]){
    try{ const s = JSON.parse(localStorage.getItem(k)); if(s && s.v) return migrate(s); }catch(e){}
  }
  return migrate(defaultState()); // fills in template versions for a fresh install
}
function migrate(s){
  const d = defaultState();
  s.settings = Object.assign({}, d.settings, s.settings||{});
  if(s.settings.icloudShortcut==='PPL Save') s.settings.icloudShortcut='Gym Save';
  if(s.settings.healthShortcut==='PPL Health') s.settings.healthShortcut='Gym Health';
  s.profile = Object.assign({}, d.profile, s.profile||{});
  s.work = s.work||{}; // workSince defaults to the first start with this feature, so older days are never flagged
  s.sessions = s.sessions||[]; s.bodyweight = s.bodyweight||[]; s.planPins = s.planPins||{}; s.moves = s.moves||[];
  s.templates = s.templates||{};
  for(const k of Object.keys(DEFAULT_TEMPLATES)){
    let t = s.templates[k];
    if(!t) t = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES[k]));
    else if(Array.isArray(t)) t = {warmup: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES[k].warmup)), exercises:t};
    t.exercises.forEach(e=>{ if(!e.muscle) e.muscle = defaultMuscle(e.name); });
    s.templates[k] = t;
  }
  if(s.v < 2){
    // v1 stored "+kg" for bodyweight exercises; v2+ stores the total (bodyweight + added)
    const bwAt = date => { const l=s.bodyweight.filter(b=>b.date<=date).sort((a,b)=>a.date<b.date?-1:1); return l.length? l[l.length-1].kg : 0; };
    s.sessions.forEach(ses=>(ses.exercises||[]).forEach(e=>{ if(!e.muscle) e.muscle=defaultMuscle(e.name); if(e.kind==='bw') e.sets.forEach(x=>{ x.w = bwAt(ses.date) + num(x.w); }); }));
    s.active = null; // old in-progress format is not compatible with the wizard
  }
  if(s.v < 4){
    if(s.settings.defaultRest===120) s.settings.defaultRest = 60; // 120 was the old default; the new default rest is 60 s
    const a = s.active;
    if(a && a.view===undefined){ // in-progress workout from the previous version → set flow
      a.key = a.boulder? 'PullBoulder' : a.type; a.view = Math.max(0, a.idx); a.moving = null; a.lastSnap = Date.now(); delete a.timer;
      if(a.idx>=0) a.warmup.end = a.warmup.end || a.exercises[0].start || a.start;
      a.exercises.forEach((e,i)=>{ e.tplName=e.name; e.info=e.info||''; e.arrived = i<=a.idx? (e.start||a.start) : null; e.left = i<a.idx? (e.end||e.start||a.start) : null;
        e.sets.forEach(x=>{ x.warm=false; x.pressed=false; x.est=true; if(i<a.idx && x.done){ x.start=x.end=e.left; } else { x.start=x.end=null; x.done=false; } }); });
    }
  }
  // template versions: every change is a new version; the full list (with snapshots) stays in tplHistory
  s.tplHistory = s.tplHistory || {};
  for(const k of Object.keys(s.templates)){
    const t=s.templates[k]; t.v = t.v || 1;
    t.exercises.forEach(e=>{ if(e.info==null) e.info=''; if(e.warm==null) e.warm=0; });
    if(!(s.tplHistory[k]||[]).length) s.tplHistory[k] = [{v:t.v, at:Date.now(), note:'Version before changes were tracked', tpl:JSON.parse(JSON.stringify(t))}];
  }
  if(s.v < 5){
    // every weight exercise gets one warm-up set by default; saved as a new template version so the old one stays
    for(const k of Object.keys(s.templates)){
      const t=s.templates[k];
      if(!t.exercises.some(e=>e.kind==='w' && !(e.warm>0))) continue;
      const n=JSON.parse(JSON.stringify(t)); n.exercises.forEach(e=>{ if(e.kind==='w' && !(e.warm>0)) e.warm=1; }); n.v=t.v+1;
      s.tplHistory[k].push({v:n.v, at:Date.now(), note:'One warm-up set added to each weight exercise', tpl:JSON.parse(JSON.stringify(n))});
      s.templates[k]=n;
    }
  }
  if(s.settings.warmRest==null) s.settings.warmRest = 60; // rest after a warm-up set, same for every exercise
  s.food = Object.assign({goal:null, log:{}}, s.food||{}); if(!s.food.log) s.food.log={};
  s.alts = s.alts || {}; // alternatives per template exercise: {[template name]: [{name, info, kind, muscle}]}, last used first
  s.v = 5;
  return s;
}
// Warm-up weight: 30–50 % of the working weight, picked so the difference stacks with big plates
// (100 → 50, 80 → 40, 22.5 → 10, 17.5 → 7.5). The largest such value wins; coarser steps are tried first.
function warmWeight(w){
  w=num(w); if(w<=0) return 0;
  let best=0;
  for(const st of [25,20,10,5,2.5]){ const c=Math.floor(w*0.5/st)*st; if(c>=w*0.3 && c>best) best=c; }
  return best || Math.round(w*0.4*4)/4;
}
// Saves a new template version. The previous one stays in tplHistory, so nothing is ever overwritten.
// During a workout of that template the changes collect in a temporary copy (a.tplDraft) and become ONE new version
// when the workout ends (tplCommit, on save or discard).
function tplChange(key, note, fn){
  const a = S.active;
  if(a && a.key===key){
    a.tplDraft = a.tplDraft || JSON.parse(JSON.stringify(S.templates[key])); fn(a.tplDraft);
    (a.tplNotes = a.tplNotes||[]).push(note); return;
  }
  tplNewVersion(key, note, fn);
}
function tplNewVersion(key, note, fn){
  const t = JSON.parse(JSON.stringify(S.templates[key])); fn(t);
  t.v = (S.templates[key].v||1) + 1;
  (S.tplHistory[key] = S.tplHistory[key]||[]).push({v:t.v, at:Date.now(), note, tpl:JSON.parse(JSON.stringify(t))});
  S.templates[key] = t;
}
function tplCommit(){
  const a = S.active; if(!a || !a.tplDraft) return null;
  const d = a.tplDraft, notes = a.tplNotes||[]; delete a.tplDraft; delete a.tplNotes;
  const note = notes.length>2? `${notes.slice(0,2).join(', ')} +${notes.length-2} more` : notes.join(', ');
  tplNewVersion(a.key, note || 'Changed during a workout', t=>{ t.warmup=d.warmup; t.exercises=d.exercises; });
  a.tplV = S.templates[a.key].v;
  return a.tplV;
}
const tplPendingNote = () => { const a=S.active; return a && a.tplDraft? `${keyLabel(a.key)} v${(S.templates[a.key].v||1)+1} is saved when the workout ends` : ''; };
let S = load();
function save(touch=true){ if(touch) S.lastChange=Date.now(); try{ localStorage.setItem(KEY, JSON.stringify(S)); }catch(e){ toast('Could not save: '+e.message); } wSync(); }

/* ---- Home-screen buttons: your own Cloudflare server (widget/worker.js) ----
   The app sends the current exercise on every change (wSnap → POST /state). The Shortcut button "Gym Next"
   calls the server, which stores each press as an op; the app applies them with their exact time
   when it is opened again (wPull) and acknowledges them (wAck). All notifications (the answer to Next, the rest
   notifications 10 s before the end and at the end, "you can lock the phone" once per workout) come from the
   server as Web Push, so they all show up as "Gym". /status is still there for an optional "Gym Status" Shortcut. */
var wTimer=null, wLastSent='', wFgAt=0;
function wOn(){ try{ return !!(S.settings.wUrl && S.settings.wKey); }catch(e){ return false; } }
function wApi(path, body){
  const u = S.settings.wUrl.trim().replace(/\/+$/,'') + path + (path.includes('?')? '&' : '?') + 'k=' + encodeURIComponent(S.settings.wKey.trim());
  if(body===undefined) return fetch(u, {cache:'no-store'});
  const b=JSON.stringify(body); // keepalive only for small bodies: browsers refuse keepalive requests over 64 KB (training data, photos)
  return fetch(u, {method:'POST', headers:{'content-type':'application/json'}, body:b, keepalive:b.length<60000});
}
// one exercise as the server sees it (u = unit after the reps)
function wEx(e, i){
  const u = e.kind==='time'? ' s' : e.kind==='dur'? ' min' : '';
  const ph = progressHint(e); // recommended heavier weight, shown in the notifications too
  return {exIdx:i, name:e.name, rest:e.rest||0, wrest:S.settings.warmRest ?? 60, up: ph? (isAssist(e)? -ph.to : ph.to) : null,
    sets:e.sets.map(x=>({w:hasWeight(e)? (isAssist(e)? -num(x.w) : num(x.w)) : 0, r:String(x.r??''), u, warm:!!x.warm, start:x.start||null, end:x.end||null}))};
}
function wSnap(){
  const a=S.active;
  if(!a) return {mode:'none'};
  // exercises still to come, in the order "I'm at the machine" takes them (same rule as nextExIdx)
  const queue=a.exercises.map((e,i)=>[e,i]).filter(([e,i])=>i>a.idx && !e.arrived && !e.skipped).map(([e,i])=>wEx(e,i));
  const b={wid:a.id, queue};
  if(a.stage==='checkin') return {...b, mode:'checkin'};
  if(a.stage==='stretch') return {...b, mode:'stretch'};
  if(a.stage==='stretching') return a.stretch.start? {...b, mode:'stretching', since:a.stretch.start} : {...b, mode:'stretchMove', since:a.stretch.moving};
  if(a.stage!=='steps') return {...b, mode:'after'};
  if(a.idx<0 && !a.warmup.end) return {...b, mode:'warmup', since:a.warmup.start};
  const e=curEx();
  if(a.moving || !e) return {...b, mode:'moving', since:a.moving||a.warmup.end};
  return {...b, mode:'ex', ...wEx(e, a.idx)};
}
function wSync(){
  if(!wOn()) return;
  clearTimeout(wTimer);
  wTimer=setTimeout(()=>{
    const body={snap:wSnap(), ack:S.wAck||0}, j=JSON.stringify(body);
    if(j===wLastSent) return; wLastSent=j;
    wApi('/state', body).catch(()=>{ wLastSent=''; });
  }, 400);
}
// a button press from the home screen, replayed with its own time; false = it does not fit the app's state
function wApplyOp(o){
  const a=S.active; if(!a || o.wid!==a.id) return false;
  switch(o.a){
    case 'checkin':
      if(a.stage!=='checkin') return false;
      if(!a.ago){ a.start=o.ts; a.warmup.start=o.ts; a.lastSnap=o.ts; a.date=iso(new Date(o.ts)); }
      a.stage='steps'; return true;
    case 'warmupDone':
      if(a.stage!=='steps' || a.idx>=0 || a.warmup.end) return false;
      a.warmup.end=Math.max(a.warmup.start+1000, o.ts); a.view=0;
      if(!a.exercises.length){ a.end=a.warmup.end; a.stage='stretch'; } else a.moving=a.warmup.end;
      return true;
    case 'arrive':
      if(a.stage!=='steps' || !a.moving || nextExIdx()!==o.exIdx) return false;
      a.idx=o.exIdx; a.view=o.exIdx; a.exercises[o.exIdx].arrived=o.ts; a.moving=null; return true;
    case 'finish':
      if(a.stage!=='steps' || !a.moving || nextExIdx()>=0) return false;
      a.end=a.moving; a.stage='stretch'; return true;
    case 'stretchYes':
      if(a.stage!=='stretch') return false;
      a.stretch={did:true, moving:o.ts, start:null, end:null}; a.stage='stretching'; return true;
    case 'stretchStart':
      if(a.stage!=='stretching' || !a.stretch || a.stretch.start) return false;
      a.stretch.start=Math.max(a.stretch.moving||0, o.ts); return true;
    case 'stretchDone':
      if(a.stage!=='stretching' || !a.stretch.start) return false;
      a.stretch.end=Math.max(a.stretch.start+1000, o.ts); a.stage='context'; return true;
    case 'start': case 'done': {
      const e=curEx(); if(a.stage!=='steps' || a.moving || a.idx!==o.exIdx || !e) return false;
      const x=e.sets[o.i]; if(!x) return false;
      if(o.a==='start'){
        e.sets.forEach(y=>{ if(y!==x && setState(y)==='run'){ y.end=Math.max(y.start+1000, o.ts); y.done=true; } });
        Object.assign(x, {start:o.ts, end:null, pressed:true, est:false, done:false});
      } else {
        if(!x.start){ x.start=o.ts-1000; x.est=true; }
        x.end=o.ts; x.done=true;
        if(!e.sets.some(y=>setState(y)!=='done')) leaveExercise(o.ts, false);
      }
      return true; }
  }
  return false;
}
async function wPull(){
  if(!wOn() || !S.active) return;
  try{
    const r=await (await wApi('/ops')).json();
    const ops=(r.ops||[]).filter(o=>o.id>(S.wAck||0)).sort((x,y)=>x.id-y.id);
    if(!ops.length) return;
    let n=0; for(const o of ops) if(wApplyOp(o)) n++;
    S.wAck=Math.max(...ops.map(o=>o.id)); save(); woScroll='top'; render();
    if(n) toast(`${n} step${n>1?'s':''} from the home screen applied`);
  }catch(e){}
}
function wFg(on){
  if(!wOn()) return; wFgAt=Date.now();
  if(!on && navigator.sendBeacon){ // leaving the app: a beacon still goes out while the phone locks
    clearTimeout(wTimer); const body={snap:wSnap(), ack:S.wAck||0};
    const base=S.settings.wUrl.trim().replace(/\/+$/,''), k='?k='+encodeURIComponent(S.settings.wKey.trim());
    navigator.sendBeacon(base+'/state'+k, JSON.stringify(body)); wLastSent=JSON.stringify(body);
    navigator.sendBeacon(base+'/fg'+k, JSON.stringify({on:false})); return;
  }
  wApi('/fg', {on: on && !!S.active}).catch(()=>{});
}
const b64uToU8 = s => { s=s.replace(/-/g,'+').replace(/_/g,'/'); while(s.length%4) s+='='; return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); };
async function wPushOn(){
  if(!wOn()){ toast('Enter the server address and key first'); return; }
  if(!('serviceWorker' in navigator) || !('PushManager' in window) || !window.Notification){ toast('Notifications only work in the Gym app on the home screen (iOS 16.4 or newer)'); return; }
  try{
    const perm=await Notification.requestPermission();
    if(perm!=='granted'){ toast('Notifications are not allowed (iPhone Settings → Notifications → Gym)'); return; }
    const reg=await navigator.serviceWorker.ready;
    const {key}=await (await wApi('/vapid')).json();
    if(!key){ toast('The server has no push key yet'); return; }
    const old=await reg.pushManager.getSubscription(); if(old) await old.unsubscribe();
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64uToU8(key)});
    const r=await wApi('/sub', sub.toJSON()); if(!r.ok) throw new Error('server answered '+r.status);
    S.settings.wPush=true; save(false); render(); toast('Notifications on ✓');
  }catch(e){ toast('Could not turn on notifications: '+e.message); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});

/* ---- Coach: chat with your own Claude Code (subscription) running on your PC ----
   phone → widget server /coach/send → WebSocket → coach/bridge.mjs on the PC → `claude -p --resume`.
   Every chat is one Claude Code session (c.session). Each message carries the whole training record
   (coachFiles), the PC writes it into the coach's folder. The answer is polled from /coach/job while it grows.
   Chats live in their own key (gym.coach.v1), not in S, so they stay out of the iCloud backup. */
const CKEY = 'gym.coach.v1';
const COACH_MODELS = [['claude-opus-5-5','Opus 5.5'],['claude-sonnet-5-5','Sonnet 5.5'],['claude-haiku-5-5','Haiku 5.5'],['claude-fable-5-2','Fable 5.2']];
const COACH_EFFORTS = ['low','medium','high','xhigh','max'];
function cLoad(){ try{ const c=JSON.parse(localStorage.getItem(CKEY)); if(c && Array.isArray(c.chats)) return Object.assign({model:'claude-opus-5-5', effort:'high'}, c); }catch(e){} return {chats:[], model:'claude-opus-5-5', effort:'high'}; }
let C = cLoad(), coachChat = null, coachStat = null, coachDraft = '';
const coachPolling = new Set();
function cSave(){ try{ localStorage.setItem(CKEY, JSON.stringify(C)); }catch(e){ toast('Could not save the chat: '+e.message); } }
const cChat = id => C.chats.find(c=>c.id===id);
const modelLabel = m => (COACH_MODELS.find(x=>x[0]===m)||[m,m])[1];
// everything the coach gets: a readable log + the raw data (without the server key and the template snapshots)
function coachFiles(){
  const raw = JSON.parse(JSON.stringify(S));
  delete raw.settings.wKey; delete raw.settings.wUrl;
  raw.tplHistory = Object.fromEntries(Object.entries(raw.tplHistory||{}).map(([k,l])=>[k, l.map(h=>({v:h.v, at:h.at, note:h.note}))]));
  return {'training-log.md': coachLog(), 'nutrition-log.md': foodLog(), 'gym-data.json': JSON.stringify(raw)};
}
function coachLog(){
  const st=S.settings, L=[], t=ts=>ts? fmtTime(ts) : '?';
  const kv = o => Object.entries(o||{}).filter(([,v])=>v!==''&&v!=null).map(([k,v])=>`${k} ${v}`).join(', ');
  L.push(`# Training log`, `Exported ${iso()} ${fmtTime(Date.now())}. Newest first. Check-in and feeling scales are 1-5.`, '');
  L.push(`## Plan`, `Split: ${st.rotation.join(' -> ')}. Training days: ${[1,2,3,4,5,6,0].filter(d=>!st.restDays.includes(d)).map(d=>DOW[d]).join(', ')}. Every 2nd Pull with bouldering: ${st.boulderEvery2nd?'yes':'no'}. Skips so far: ${skipStats().total}.`);
  L.push(`Next 14 days: ${planDays(14).map(p=>`${p.date.slice(5)} ${p.logged.length? 'logged' : p.key==='rest'? 'rest' : keyLabel(p.key)}`).join(' | ')}`, '');
  if(S.active){ const a=S.active; L.push(`## Workout in progress (${keyLabel(a.key)}, started ${t(a.start)})`);
    a.exercises.forEach(e=>{ const d=e.sets.filter(x=>x.end); L.push(`- ${e.name}: ${d.length? d.map(x=>(x.warm?'warm ':'')+setLabel(e,x)).join(', ') : e.skipped? 'skipped' : 'not yet'}`); }); L.push(''); }
  L.push(`## Sessions`);
  for(const s of sortSessions(S.sessions).reverse()){
    const day = `${s.date} ${DOW[parseISO(s.date).getDay()]}`;
    if(s.status==='skip'){ const k=s.skip||{}; L.push(`### ${day} · SKIPPED ${s.type}`, `Reason: ${k.reason||'?'}${k.instead?` · instead: ${k.instead}`:''}${k.minutes?` · time gained ${k.minutes} min`:''}${k.worth!=null?` · worth it ${k.worth} (-2..2)`:''}${k.note?` · note: ${k.note}`:''}`); continue; }
    const time = s.start&&s.end? ` · ${t(s.start)}-${t(s.end)} (${fmtDur(s.end-s.start)})` : '';
    if(s.activity){ L.push(`### ${day} · Activity: ${s.activity}${time}`); if(s.health) L.push(`Health: ${kv(s.health)}`); continue; }
    L.push(`### ${day} · ${s.type}${s.boulder?' + Bouldering':''}${s.tplKey?` (template ${keyLabel(s.tplKey)} v${s.tplV||'?'})`:''}${time}`);
    if(s.pre) L.push(`Check-in: ${kv(s.pre)}`);
    if(s.post) L.push(`After: ${kv(s.post)}`);
    const extra=[s.warmup&&s.warmup.start&&s.warmup.end? `warm-up ${fmtDur(s.warmup.end-s.warmup.start)}`:'', s.stretch? (s.stretch.did?'stretched':'no stretch'):'', s.context? (s.context==='limited'?'time-limited':'no plans after'):''].filter(Boolean);
    if(extra.length) L.push(extra.join(' · '));
    (s.exercises||[]).forEach(e=>{
      const w=(e.warm&&e.warm.length)? ` (warm-up ${e.warm.map(x=>setLabel(e,x)).join(', ')})` : '';
      L.push(`- ${e.name}${e.replaces?` (instead of ${e.replaces})`:''} [${e.muscle||''}, ${e.kind}${isAssist(e)?', assisted: kg = support, −40×8 means 40 kg support':''}, target ${e.target||'?'}]: ${e.skipped||!e.sets.length? 'skipped' : e.sets.map(x=>setLabel(e,x)).join(', ')}${w}${e.start&&e.end?` · ${fmtDur(e.end-e.start)}`:''}${e.info?` · info: ${e.info}`:''}`);
    });
    if(s.health) L.push(`Health: ${kv(s.health)}`);
    if(s.notes) L.push(`Notes: ${s.notes}`);
  }
  L.push('', `## Bodyweight (kg)`, S.bodyweight.slice().sort((a,b)=>a.date<b.date?1:-1).map(b=>`${b.date}: ${fw(b.kg)}`).join(' | ') || '-');
  L.push('', `## Current templates`);
  for(const w of WORKOUTS){ const tp=S.templates[w.key]; if(!tp) continue;
    L.push(`### ${w.label} v${tp.v||1}`, `Warm-up (${tp.warmup.minutes||0} min): ${tp.warmup.text||'-'}`);
    tp.exercises.forEach(e=>L.push(`- ${e.name} [${e.muscle}]: ${e.warm?e.warm+' warm-up + ':''}${e.sets} x ${e.target}, rest ${e.rest} s${e.info?` · ${e.info}`:''}`)); }
  return L.join('\n');
}
async function coachStatus(){
  if(!wOn()){ coachStat={online:false, noServer:true}; return; }
  try{ coachStat = await (await wApi('/coach/status')).json(); }catch(e){ coachStat={online:false, error:e.message}; }
  const el=$('#coachHead'); if(el) el.outerHTML=coachHead();
}
// text: a quick question (Food tab buttons); else what is typed. Chats started in the Food tab are food chats:
// each of their messages starts with today's numbers (foodCtx), the chat only shows the question.
async function coachSend(text){
  const box=$('#coachIn'); text=String(text ?? (box? box.value : coachDraft)).trim(); if(!text) return;
  if(!wOn()){ toast('Set the server address and key first (Settings → Home-screen buttons)'); return; }
  let c=cChat(coachChat);
  if(c && c.msgs.some(m=>m.pending)){ toast('Wait for the answer (or stop it)'); return; }
  if(!c){ c={id:uid(), title:(VIEW==='food'?'🍽 ':'')+text.slice(0,48), food:VIEW==='food', session:null, created:Date.now(), msgs:[]}; C.chats.unshift(c); coachChat=c.id; }
  const prompt = c.food? foodCtx()+'\n\n'+text : text;
  const job={id:uid(), chat:c.id, title:c.title, session:c.session, prompt, model:C.model, effort:C.effort, files:coachFiles()};
  c.msgs.push({role:'user', text, at:Date.now()});
  c.msgs.push({role:'coach', job:job.id, text:'', tools:[], pending:true, model:C.model, effort:C.effort, at:Date.now()});
  c.updated=Date.now(); coachDraft=''; cSave(); render(); coachScroll();
  try{
    const r=await (await wApi('/coach/send', {job})).json();
    if(!r.ok) throw new Error(r.error==='offline'? 'Your PC is offline. Start the coach bridge on the PC (coach/README.md).' : r.error||'failed');
    coachPoll(c.id, job.id);
  }catch(e){ coachFinish(c.id, job.id, {done:true, error:e.message}); }
}
function coachFinish(chatId, jobId, j){
  const c=cChat(chatId); if(!c) return; const m=c.msgs.find(x=>x.job===jobId); if(!m) return;
  if(j.text!=null) m.text=j.text; if(j.tools) m.tools=j.tools;
  if(j.session) c.session=j.session;
  if(j.done){ m.pending=false; if(j.error) m.error=j.error; if(j.stopped) m.stopped=true; if(j.cost!=null) m.cost=j.cost; if(j.usage){ m.usage=j.usage; c.ctx=j.usage.ctx; } if(j.limit && coachStat) coachStat.limit=j.limit; }
  cSave();
  if(coachChat===chatId && (VIEW==='coach' || (VIEW==='food' && foodSub==='coach'))){
    const el=document.getElementById('cm-'+jobId);
    const near = window.innerHeight+window.scrollY >= document.body.scrollHeight-120;
    if(el){ el.outerHTML=coachMsgHtml(m); if(j.done) render(); if(near) coachScroll(); } else render();
  }
}
function coachPoll(chatId, jobId){ return jobPoll(jobId, j=>coachFinish(chatId, jobId, j)); }
// polls an answer from the server until it is done; onUpdate gets every state (also errors as {done, error})
async function jobPoll(jobId, onUpdate){
  if(coachPolling.has(jobId)) return; coachPolling.add(jobId);
  let misses=0;
  try{
    for(;;){
      await new Promise(r=>setTimeout(r, document.hidden? 3000 : 800));
      let j; try{ j=await (await wApi('/coach/job?id='+encodeURIComponent(jobId))).json(); misses=0; }
      catch(e){ if(++misses>40){ onUpdate({done:true, error:'No connection to the server'}); break; } continue; }
      if(j.missing){ onUpdate({done:true, error:'The answer is gone from the server'}); break; }
      onUpdate(j);
      if(j.done) break;
    }
  } finally { coachPolling.delete(jobId); }
}
function coachResume(){ C.chats.forEach(c=>c.msgs.forEach(m=>{ if(m.pending && m.job) coachPoll(c.id, m.job); })); scanResume(); }
async function coachStop(){
  const c=cChat(coachChat), m=c && c.msgs.find(x=>x.pending); if(!m) return;
  try{ await wApi('/coach/stop', {id:m.job}); }catch(e){}
  coachFinish(c.id, m.job, {done:true, stopped:true});
}
function coachScroll(){ requestAnimationFrame(()=>window.scrollTo(0, document.body.scrollHeight)); }
// small, safe Markdown: the text is escaped first, then **bold**, `code`, headings, lists, tables as plain rows
function coachMd(src){
  const inline = s => s.replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g,'$1<i>$2</i>');
  const out=[]; let list=null;
  const close=()=>{ if(list){ out.push(`</${list}>`); list=null; } };
  for(const raw of esc(src).split('\n')){
    const l=raw.trimEnd(); let m;
    if(/^\s*\|?\s*:?-{3,}/.test(l)) continue; // table separator line
    if((m=l.match(/^#{1,4}\s+(.*)/))){ close(); out.push(`<h3>${inline(m[1])}</h3>`); continue; }
    if((m=l.match(/^\s*[-*•]\s+(.*)/))){ if(list!=='ul'){ close(); out.push('<ul>'); list='ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if((m=l.match(/^\s*\d+[.)]\s+(.*)/))){ if(list!=='ol'){ close(); out.push('<ol>'); list='ol'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    close();
    if(!l.trim()){ out.push('<div class="gap"></div>'); continue; }
    if(/^\|.*\|$/.test(l.trim())){ out.push(`<div class="trow">${l.trim().slice(1,-1).split('|').map(x=>`<span>${inline(x.trim())}</span>`).join('')}</div>`); continue; }
    out.push(`<p>${inline(l)}</p>`);
  }
  close(); return out.join('');
}
function coachMsgHtml(m){
  if(m.role==='user') return `<div class="cmsg me"><div class="bub">${esc(m.text).replace(/\n/g,'<br>')}</div></div>`;
  const tools = (m.tools||[]).length? `<details class="ctools"${m.pending&&!m.text?' open':''}><summary>${m.tools.length} step${m.tools.length>1?'s':''}: ${esc(m.tools[m.tools.length-1])}</summary>${m.tools.map(x=>`<div>· ${esc(x)}</div>`).join('')}</details>` : '';
  const body = m.text? coachMd(m.text) : m.pending? '<p class="muted">Thinking…</p>' : '';
  const foot = m.error? `<div class="cerr">⚠ ${esc(m.error)}</div>` : m.stopped? '<div class="small muted">Stopped</div>'
    : m.pending? '<div class="cdots"><i></i><i></i><i></i></div>'
    : `<div class="small muted">${esc(modelLabel(m.model))} · ${esc(m.effort||'')}${m.usage? ` · ${fmtTok(m.usage.tin)} in (${fmtTok(m.usage.ctx)} context) · ${fmtTok(m.usage.out)} out` : ''}${m.cost? ` · ≈ $${m.cost.toFixed(m.cost<0.1?3:2)} API value` : ''}</div>`;
  return `<div class="cmsg coach" id="cm-${m.job}">${tools}<div class="bub">${body}</div>${foot}</div>`;
}
const fmtTok = n => !n? '0' : n>=1000? (n/1000).toFixed(n>=10000?0:1)+'k' : String(n);
// what one more message in this chat costs: the whole context is read again (mostly from cache)
function coachCtxHtml(c){
  if(!c || !c.ctx) return '';
  const cost=c.msgs.reduce((a,m)=>a+(m.cost||0),0), big=c.ctx>80000;
  return `<p class="small ${big?'':'muted'}" style="margin:0 0 10px;${big?'color:var(--warn)':''}">Context ${fmtTok(c.ctx)} tokens · this chat so far ≈ $${cost.toFixed(2)} API value (your subscription, not billed). Every follow-up reads the whole context again${big?': for a new topic start a new chat, the coach can still look up this one':''}.</p>`;
}
// subscription usage from the last answer: session (5 h) and week, each with a bar and the time until reset
const LIMIT_NAMES = {five_hour:'Session (5 h)', seven_day:'Week', seven_day_opus:'Week (Opus)', seven_day_sonnet:'Week (Sonnet)'};
function untilTxt(ms){ const m=Math.max(0, Math.round(ms/60000)); if(m<60) return m+' min'; const h=Math.floor(m/60); return h<48? `${h} h ${m%60} min` : `${Math.floor(h/24)} d ${h%24} h`; }
function coachLimits(l){
  if(!l || !l.windows) return '';
  const rows=Object.entries(l.windows).map(([k,w])=>{ const p=Math.round((w.u||0)*100), over=w.reset && w.reset<Date.now();
    const col = over? 'var(--good)' : p>=90? 'var(--bad)' : p>=70? 'var(--warn)' : 'var(--accent)';
    return `<div class="climit"><div class="row between small"><b>${esc(LIMIT_NAMES[k]||k)}</b><span class="muted">${over? 'reset ✓' : `${p} % · resets in ${untilTxt(w.reset-Date.now())}`}</span></div>
      <div class="cbar"><i style="width:${over?0:Math.min(100,p)}%;background:${col}"></i></div></div>`; }).join('');
  return `<div class="card" style="padding:10px 12px;margin:8px 0 0">${rows}<div class="small muted" style="margin-top:4px">Claude subscription usage, as of ${fmtTime(l.at)}</div></div>`;
}
function coachHead(){
  const s=coachStat;
  const dot = !s? '<span class="pill">checking…</span>' : s.noServer? '<span class="pill" style="color:var(--warn)">no server set</span>'
    : s.online? `<span class="pill" style="color:var(--good)">● PC online${s.busy?' · busy':''}</span>` : '<span class="pill" style="color:var(--bad)">● PC offline</span>';
  return `<div id="coachHead" style="margin:-4px 0 10px"><div class="row wrap" style="gap:6px">${dot}<button class="link" data-act="coachRefresh">⟳</button></div>${coachLimits(s && s.limit)}</div>`;
}
function coachPickers(){
  return `<div class="cpick"><select data-coach="model">${COACH_MODELS.map(([k,l])=>`<option value="${k}" ${C.model===k?'selected':''}>${l}</option>`).join('')}</select>
    <select data-coach="effort">${COACH_EFFORTS.map(e=>`<option value="${e}" ${C.effort===e?'selected':''}>effort: ${e}</option>`).join('')}</select></div>`;
}
function viewCoach(){
  if(!coachStat) setTimeout(coachStatus, 0);
  const c=cChat(coachChat);
  if(!c && coachChat!=='new'){
    const list=C.chats.map(x=>{ const last=x.msgs[x.msgs.length-1];
      return `<div class="list-item" data-act="coachOpen" data-v="${x.id}" style="cursor:pointer"><div style="flex:1;min-width:0"><b class="ell">${esc(x.title)}</b>
        <div class="small muted ell">${last? esc((last.role==='user'?'You: ':'')+(last.text||'…').replace(/\s+/g,' ').slice(0,80)) : ''}</div></div>
        <span class="small muted">${new Date(x.updated||x.created).toLocaleDateString('de-CH',{day:'numeric',month:'numeric'})}</span></div>`; }).join('');
    return `<h1>Coach</h1>${coachHead()}
      <button class="primary big" data-act="coachNew">＋ New chat</button>
      <div class="card" style="margin-top:12px">${list || '<div class="empty">No chats yet. Ask about your training, a plan, an exercise, a pain…</div>'}</div>
      <p class="small muted">Your coach is Claude Code on your PC (your subscription). Every chat is a new session; it sees your whole training record and can look into your earlier chats. Setup: <code>coach/README.md</code> in the repo.</p>`;
  }
  return coachChatHtml(c, 'coachBack', '‹ Chats');
}
// one chat: back button, thread, composer (also used by the Food tab; extra = quick questions above the composer)
function coachChatHtml(c, backAct, backLabel, extra='', empty='What do you want to talk about?'){
  const msgs = c? c.msgs : [], busy = msgs.some(m=>m.pending);
  return `<div class="row between" style="margin-bottom:6px"><button class="link" data-act="${backAct}">${backLabel}</button>
      ${c? '<button class="link" style="color:var(--bad)" data-act="coachDel">Delete chat</button>' : ''}</div>
    <h2 class="ell" style="margin:0 0 6px">${c? esc(c.title) : 'New chat'}</h2>${coachHead()}${coachCtxHtml(c)}
    <div class="cthread">${msgs.map(coachMsgHtml).join('') || `<div class="empty">${empty}</div>`}</div>
    <div class="ccompose">${busy? '' : extra}${coachPickers()}
      <div class="crow"><textarea id="coachIn" class="auto" rows="1" placeholder="Message your coach">${esc(coachDraft)}</textarea>
      ${busy? '<button class="danger" data-act="coachStop">■</button>' : '<button class="primary" data-act="coachSend">↑</button>'}</div></div>`;
}

/* ---- Apple Shortcuts bridges (iCloud Drive backup, Apple Health) ---- */
function runShortcut(name, input, text){
  let url = 'shortcuts://run-shortcut?name=' + encodeURIComponent(name) + '&input=' + input;
  if(text!=null) url += '&text=' + encodeURIComponent(text);
  location.href = url;
}
// Must be called from a tap handler (clipboard access needs a user gesture).
// Every save carries a fresh marker (backupToken). "Check backup" reads data.json back and compares it with the app.
const backupJson = () => JSON.stringify(S, null, 1); // includes a workout in progress, so a backup taken mid-workout keeps it
function saveToICloud(){
  S.settings.backupToken = uid(); S.settings.backupSavedAt = Date.now(); S.settings.icloudLast = Date.now(); save(false);
  const json = backupJson();
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json).then(()=>{
    runShortcut(S.settings.icloudShortcut||'Gym Save','clipboard');
  }, e=>toast('Clipboard blocked: '+e.message));
  else toast('Clipboard not available. Use Export backup instead.');
}
const icloudDirty = () => (S.lastChange||0) > (S.settings.icloudLast||0);
const backupUnchecked = () => S.settings.backupToken && S.settings.backupCheckedToken !== S.settings.backupToken;
function backupTest(){ saveToICloud(); }
// Compare a backup file with the data in the app: newest save? every entry, move, bodyweight, fixed day included?
function compareBackup(d){
  const res=[]; const okAll = [];
  const add = (ok, text) => { res.push({ok, text}); okAll.push(ok); };
  const st=d.settings||{};
  add(st.backupToken && st.backupToken===S.settings.backupToken,
    st.backupToken===S.settings.backupToken? `Newest save (${new Date(S.settings.backupSavedAt||Date.now()).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'})})` : 'This is an older save, not the newest one');
  const ids = new Set((d.sessions||[]).map(s=>s.id));
  const missing = S.sessions.filter(s=>!ids.has(s.id));
  const last = sortSessions(S.sessions).pop();
  add(!missing.length, missing.length? `${missing.length} entr${missing.length>1?'ies are':'y is'} missing: ${missing.slice(0,3).map(s=>fmtDate(s.date)+' '+s.type+(s.status==='skip'?' (skip)':'')).join(', ')}${missing.length>3?' …':''}`
    : `All ${S.sessions.length} workouts and skips included${last?` (latest: ${fmtDate(last.date)} ${last.type}${last.status==='skip'?' skip':''})`:''}`);
  const mIds = new Set((d.moves||[]).map(m=>m.id)), mMiss = S.moves.filter(m=>!mIds.has(m.id)).length;
  add(!mMiss, mMiss? `${mMiss} moved workout(s) missing` : `All ${S.moves.length} moved workouts included`);
  const bwMiss = S.bodyweight.filter(b=>!(d.bodyweight||[]).some(x=>x.date===b.date && x.kg===b.kg)).length;
  add(!bwMiss, bwMiss? `${bwMiss} bodyweight entr${bwMiss>1?'ies':'y'} missing` : `All ${S.bodyweight.length} bodyweight entries included`);
  const pinsOk = JSON.stringify(d.planPins||{})===JSON.stringify(S.planPins);
  add(pinsOk, pinsOk? 'Training plan and fixed days included' : 'Training plan differs from the app');
  const newer = (S.lastChange||0) > (st.backupSavedAt||st.icloudLast||0) + 2000;
  if(newer) add(false, 'You changed something after this save → save again');
  return {res, ok: okAll.every(Boolean)};
}
function verifyBackupFile(text){
  let d; try{ d = JSON.parse(text); }catch(e){ toast('This is not a Gym backup file'); return; }
  if(!d.v || !Array.isArray(d.sessions)){ toast('This is not a Gym backup file'); return; }
  const r = compareBackup(d);
  if(r.ok){ S.settings.backupVerified = Date.now(); S.settings.backupCheckedToken = S.settings.backupToken; save(false); }
  render();
  openModal(`<h2>${r.ok? '<span class="ok">✓ Backup is complete and up to date</span>' : '<span class="err">⚠ Backup is not up to date</span>'}</h2>
    <table class="tbl">${r.res.map(x=>`<tr><td style="width:24px">${x.ok?'✅':'⚠️'}</td><td class="small">${esc(x.text)}</td></tr>`).join('')}</table>
    ${r.ok? '<p class="small ink2">Your data is safe in iCloud Drive.</p>' : '<button class="primary big" style="margin-top:12px" data-act="icloudSave">Save to iCloud again</button><p class="small muted">Then check again and pick the new data.json.</p>'}
    <button class="big" style="margin-top:10px" data-act="closeModal">Close</button>`);
}
function backupCheckHtml(){
  const st=S.settings;
  const status = !st.backupToken? '<span class="err">no backup saved yet</span>'
    : backupUnchecked()? `<span style="color:var(--warn)">saved ${new Date(st.backupSavedAt||st.icloudLast).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'})}, not checked yet</span>`
    : `<span class="ok">✓ checked, complete (${new Date(st.backupVerified).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'})})</span>`;
  return `<div class="small" style="margin:6px 0 10px">Status: ${status}${icloudDirty()&&st.backupToken?' · <span style="color:var(--warn)">changes since then</span>':''}</div>
  <button class="primary big" data-act="bkTest">1. Save backup now</button>
  <button class="big" style="margin-top:8px" data-act="bkVerify" ${st.backupToken?'':'disabled'}>2. ✓ Check backup (pick Gym/data.json)</button>`;
}
// Plain copy of all data, e.g. to paste into a note in the Notes app (and restore from there).
function copyAllData(){
  if(!(navigator.clipboard && navigator.clipboard.writeText)){ toast('Clipboard not available'); return; }
  navigator.clipboard.writeText(backupJson()).then(()=>toast(`All data copied (${S.sessions.length} entries). Paste it into a note.`), e=>toast('Copy failed: '+e.message));
}
async function restoreFromClipboard(){
  try{
    const d = JSON.parse(await navigator.clipboard.readText());
    if(!d.v || !Array.isArray(d.sessions)) throw new Error('the clipboard does not contain Gym data');
    if(confirm(`Restore ${d.sessions.length} entries from the clipboard? This replaces the data on this device.`)){ S=migrate(d); if(S.profile.name) S.profile.onboarded=true; save(); go('today'); toast('Data restored'); }
  }catch(e){ toast('Restore failed: '+e.message); }
}
// Settings → Workout templates → "Paste a template": the clipboard text becomes a new version of the selected template.
async function tplPaste(){
  try{
    const d = JSON.parse(await navigator.clipboard.readText());
    const list = Array.isArray(d)? d : d.exercises;
    if(!Array.isArray(list) || !list.length || !list.every(e=>e && e.name)) throw new Error('no "exercises" list with names found');
    const exs = list.map(e=>({ name:String(e.name).trim(), info:String(e.info||''), kind: KINDS[e.kind]? e.kind : 'w',
      sets:Math.max(1, parseInt(e.sets)||3), target:String(e.target||'8-12'), rest: e.rest!=null && e.rest!==''? Math.max(0, parseInt(e.rest)||0) : S.settings.defaultRest,
      muscle: MUSCLES.includes(e.muscle)? e.muscle : defaultMuscle(e.name), warm: e.warm!=null && e.warm!==''? Math.max(0, parseInt(e.warm)||0) : (KINDS[e.kind]&&e.kind!=='w'? 0 : 1), w: num(e.w)||0, ...(e.assist? {assist:true} : {}) }));
    const cur = S.templates[tplEdit];
    if(!confirm(`Make this the new ${keyLabel(tplEdit)} template (${exs.length} exercises)? v${cur.v||1} stays in the version list.`)) return;
    tplChange(tplEdit, 'Pasted', t=>{ t.exercises=exs; if(d.warmup && d.warmup.text!=null) t.warmup={text:String(d.warmup.text), minutes:parseInt(d.warmup.minutes)||0}; });
    save(); render(); toast(`${keyLabel(tplEdit)} v${S.templates[tplEdit].v} is in use now`);
  }catch(e){ toast('Paste failed: '+e.message); }
}
function shortcutSaveSteps(){
  const n = esc(S.settings.icloudShortcut||'Gym Save');
  return `<ol class="small ink2">
    <li>Open <b>Shortcuts</b> → <b>+</b>, name it <b>${n}</b>.</li>
    <li><b>Get Clipboard</b></li>
    <li><b>Set Name</b> → <code>data.json</code></li>
    <li><b>Save File</b> → Ask Where to Save <b>off</b>, folder <b>iCloud Drive/Gym</b>, Overwrite <b>on</b></li>
    <li><b>Get Clipboard</b> (again) → <b>Set Name</b> → <code>data-</code> + <i>Current Date</i> (format <code>yyyy-MM-dd</code>) + <code>.json</code></li>
    <li><b>Save File</b> → folder <b>iCloud Drive/Gym/backups</b>, Overwrite <b>on</b></li>
    <li>On the first run pick <b>Always Allow</b> for clipboard and folder access.</li></ol>`;
}
const fmtStamp = ts => { const d=new Date(ts); return `${iso(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
function requestHealth(target, start, end){ // target: 'active' or a session id
  if(!start || !end){ toast('Start and end time are needed'); return; }
  const sent = `${fmtStamp(start)}|${fmtStamp(end)}`;
  S.healthPending = {target, at:Date.now(), sent}; save(false);
  runShortcut(S.settings.healthShortcut||'Gym Health','text', sent);
}
// Accepts JSON ({"steps":…}) or plain text like "steps=4321 kcal=250 hrAvg=120 hrMax=165" (one per line, : or = ),
// or just four numbers in that order. Numbers may have units, ' or ’ as thousands separator and a decimal comma.
function parseHealth(txt){
  txt = String(txt||'').trim();
  if(!txt) throw new Error('the clipboard is empty');
  const clean = v => { let t=String(v??'').replace(/[’'\s]/g,'');
    t = t.includes('.') || /,\d{3}(?!\d)/.test(t)? t.replace(/,/g,'') : t.replace(',','.'); // 1,234 / 1,234.5 → thousands; 250,5 → decimal
    const n=parseFloat(t.replace(/[^0-9.\-]/g,'')); return isFinite(n)? n : 0; };
  let d=null; try{ d=JSON.parse(txt); }catch(e){}
  const out={};
  const put=(k,v)=>{ k=String(k).toLowerCase().replace(/[^a-z]/g,'');
    const key = /step/.test(k)? 'steps' : /kcal|cal|energy/.test(k)? 'kcal' : /max/.test(k)? 'hrMax' : /avg|average|hr|heart/.test(k)? 'hrAvg' : null;
    if(key) out[key]=clean(v); };
  if(d && typeof d==='object' && !Array.isArray(d)) Object.entries(d).forEach(([k,v])=>put(k,v));
  else {
    // key = the word right before : or = (units like "count" in front of it are ignored)
    const re=/([A-Za-z]+)\s*[:=]\s*([\d’',.]*\d)/g; let m, any=false;
    while((m=re.exec(txt))){ put(m[1], m[2]); any=true; }
    if(!any){ const nums=txt.split(/[\n|;]+/).map(clean); ['steps','kcal','hrAvg','hrMax'].forEach((k,i)=>{ if(nums[i]!=null) out[k]=nums[i]; }); }
  }
  if(!Object.keys(out).length) throw new Error('no steps / kcal / heart rate found in “'+txt.slice(0,40)+'”');
  return {steps:Math.round(out.steps||0), kcal:Math.round(out.kcal||0), hrAvg:Math.round(out.hrAvg||0), hrMax:Math.round(out.hrMax||0)};
}
// all four values 0 = the Shortcut found no Health data for that time. Don't store that silently: show what arrived.
let healthRaw='';
function healthZeroSheet(txt){
  healthRaw=txt; const p=S.healthPending||{}, tgt=p.target||'active';
  openModal(`<h2>Apple Health sent only zeros</h2>
    <p class="small ink2">The Shortcut ran, but found no steps, calories or heart rate for this time. This is what arrived:</p>
    <pre class="small" style="white-space:pre-wrap;background:var(--card2);padding:8px;border-radius:8px;margin:0">${esc(txt.slice(0,400))}</pre>
    ${p.sent?`<p class="small ink2">Time the app asked for: <code>${esc(p.sent)}</code></p>`:''}
    <p class="small"><b>Usual causes</b></p>
    <ol class="small ink2"><li>Shortcuts may not read Health: iPhone Settings → Health → Data Access &amp; Devices → Shortcuts → turn on Steps, Active Energy, Heart Rate.</li>
    <li>The dates are not recognised: in the Shortcut, tap the <b>Start</b> / <b>End</b> variables after <b>Get Dates from Input</b> and run it with the play button; they must show the workout's date and time.</li>
    <li>The filter in <b>Find Health Samples</b> must be <i>Start Date is between Start and End</i> (not “is today” / “in the last …”), with no limit.</li></ol>
    <button class="primary big" data-act="healthEdit" data-id="${esc(tgt)}">Enter the values by hand</button>
    <div class="grid2" style="margin-top:8px"><button class="big" data-act="closeModal">Cancel</button><button class="big" data-act="healthZeroSave">Save zeros anyway</button></div>`);
}
function applyHealth(txt, force){
  const h = parseHealth(txt);
  if(!force && !h.steps && !h.kcal && !h.hrAvg && !h.hrMax){ healthZeroSheet(txt); return; }
  const tgt = S.healthPending && S.healthPending.target;
  if(tgt==='active' && S.active) S.active.health = h;
  else { const s=S.sessions.find(x=>x.id===tgt); if(!s) throw new Error('no workout is waiting for health data'); s.health=h; }
  const d=dayOpen; S.healthPending = null; save(); closeModal(); render(); if(d){ dayOpen=d; openModal(daySheet(d)); } toast(`Health data added: ${h.steps} steps, ${h.kcal} kcal`);
}
async function pasteHealth(){
  let txt='';
  try{ txt = await navigator.clipboard.readText(); }catch(e){}
  try{ applyHealth(txt); }
  catch(e){ // e.g. the Shortcut copied a Dictionary (not text): let the user paste by hand
    openModal(`<h2>Paste Apple Health result</h2><p class="small ink2">Could not read it automatically (${esc(e.message)}). Long-press the box below → <b>Paste</b>, then tap Add.</p>
      <textarea class="auto" rows="3" id="hlTxt" placeholder="steps=4321&#10;kcal=250&#10;hrAvg=120&#10;hrMax=165"></textarea>
      <p class="small muted">Tip: in the Shortcut, put a <b>Text</b> action before <b>Copy to Clipboard</b> (see Settings → Apple Health).</p>
      <div class="grid2" style="margin-top:10px"><button class="big" data-act="closeModal">Cancel</button><button class="primary big" data-act="healthManual">Add</button></div>`);
  }
}

/* ================= helpers ================= */
const $ = s=>document.querySelector(s);
const esc = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2,'0');
const iso = (d=new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); };
const addDays = (s,n) => { const d=parseISO(s); d.setDate(d.getDate()+n); return iso(d); };
const mondayOf = s => { const d=parseISO(s); const wd=(d.getDay()+6)%7; d.setDate(d.getDate()-wd); return iso(d); };
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const DOWL = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const fmtDate = s => { const d=parseISO(s); return `${DOW[d.getDay()]} ${d.getDate()}.${d.getMonth()+1}.`; };
const fmtDur = ms => { const m=Math.max(0,Math.round(ms/60000)); return m>=60? `${Math.floor(m/60)}h ${m%60}m` : `${m}m`; };
const fmtClock = ms => { const s=Math.max(0,Math.floor(ms/1000)); const h=Math.floor(s/3600); return h? `${h}:${pad(Math.floor(s/60)%60)}:${pad(s%60)}` : `${Math.floor(s/60)}:${pad(s%60)}`; };
const fmtTime = ts => { const d=new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtNum = n => n>=10000? (n/1000).toFixed(1)+'k' : n>=100? Math.round(n).toLocaleString('de-CH') : (Math.round(n*10)/10).toLocaleString('de-CH');
const fw = n => String(Math.round(num(n)*100)/100);
const sortSessions = arr => arr.slice().sort((a,b)=> a.date===b.date ? (a.start||0)-(b.start||0) : a.date<b.date?-1:1);
const hasWeight = e => e.kind==='w' || e.kind==='bw';
// Assisted ("negative") exercise: the kg entered is SUPPORT (e.g. assisted pull-up machine). Load = bodyweight − support, less support = stronger.
const isAssist = e => !!(e && e.assist) && hasWeight(e);
const unitOf = e => e.kind==='time'?'s':e.kind==='dur'?'min':e.kind==='reps'?'reps':isAssist(e)?'kg support':'kg';
const effW = (e, w, date) => isAssist(e)? Math.max(0, latestBW(date) - num(w)) : num(w);
// warm-up set: for assisted exercises MORE support (halfway to full bodyweight support), otherwise warmWeight()
function warmFor(e, w){
  if(!isAssist(e)) return warmWeight(w);
  w=num(w); const bw=latestBW(); if(!(bw>w)) return w;
  return Math.min(bw, Math.ceil((w + (bw-w)*0.5)/2.5)*2.5);
}
const assistBox = (attrs, on) => `<label class="f" style="display:flex;align-items:center;gap:8px;margin-top:10px"><input type="checkbox" ${attrs} ${on?'checked':''} style="width:auto;margin:0"> Assisted / negative: the weight is support (less = stronger)</label>`;

function latestBW(beforeDate){
  const list = S.bodyweight.filter(b=>!beforeDate || b.date<=beforeDate).sort((a,b)=>a.date<b.date?-1:1);
  return list.length? list[list.length-1].kg : 0;
}
function setLoad(e, s, date){ return hasWeight(e)? effW(e, s.w, date)*num(s.r) : 0; }
function e1rm(e, s, date){ const r=num(s.r), w=effW(e, s.w, date); if(!r||!w||!hasWeight(e)) return 0; return r===1? w : w*(1+Math.min(r,15)/30); }
function sessionVolume(ses){ let v=0; (ses.exercises||[]).forEach(e=>e.sets.forEach(s=>{ if(s.done) v+=setLoad(e,s,ses.date); })); return v; }
function sessionSets(ses){ let n=0; (ses.exercises||[]).forEach(e=>e.sets.forEach(s=>{ if(s.done) n++; })); return n; }
/* average duration (start → end of the last exercise, no stretching) of the last 10 saved workouts of the same template */
function avgWoTime(a){
  const L = doneSessions().filter(s=> isGym(s) && s.id!==a.id && s.start && s.end && (s.tplKey? s.tplKey===a.key : s.type===a.type))
    .map(s=>s.end-s.start).filter(d=> d>=5*60000 && d<=5*3600000).slice(-10);
  return L.length? { ms: L.reduce((x,y)=>x+y,0)/L.length, n: L.length } : null;
}
/* live ETA: how much of the workout is done (warm-up ≈ 5 min), each set weighted by its expected time (about 40 s + the rest after it,
   the last set of an exercise + 90 s to move on). With an average: expected now = avg × done share → ahead/behind,
   end = now + avg × share left. Without one: your own pace so far. */
function woProgress(a){
  let tot=300, done=a.warmup && a.warmup.end? 300 : 0; // warm-up ≈ 5 min
  a.exercises.forEach(e=>{ if(e.skipped && !e.sets.some(x=>x.end)) return;
    e.sets.forEach((x,i)=>{ if(e.left && !x.end) return; // left early: unticked sets won't happen
      const w=40 + (i===e.sets.length-1? 90 : restAfter(e, x)); tot+=w;
      if(x.end) done+=w; else if(x.start) done+=Math.min(40, (Date.now()-x.start)/1000); }); });
  return tot? done/tot : 0;
}
let etaAvg=null; // cached per render (avgWoTime scans the history)
function etaHtml(a){
  if(!a || a.end || !inSteps()){ return etaAvg? ` · avg ${fmtDur(etaAvg.ms)}` : ''; }
  const now=Date.now(), el=now-a.start, f=woProgress(a);
  if(etaAvg){
    const delta=el-etaAvg.ms*f, end=now+etaAvg.ms*(1-f), m=Math.round(delta/60000);
    const tag = Math.abs(m)<1? '<span class="eta-ok">on time</span>' : m>0? `<span class="eta-late">${m}m behind</span>` : `<span class="eta-ok">${-m}m ahead</span>`;
    return ` · end ~${fmtTime(end)} · ${tag}`;
  }
  if(f<0.1) return '';
  return ` · end ~${fmtTime(now+el*(1-f)/f)}`;
}
function doneSessions(){ return sortSessions(S.sessions.filter(s=>s.status==='done')); }
// "Other activity" entries (golf, swimming …) are logged like a workout but never count for the training plan
const isGym = s => !s.activity;
const gymOn = d => S.sessions.filter(s=>s.date===d && isGym(s));
// "Top" value of an exercise in a session: heaviest weight (or longest hold / duration)
// (assisted: least support)
function topVal(e){ const d=e.sets.filter(s=>s.done); if(!d.length) return 0; return isAssist(e)? Math.min(...d.map(s=>num(s.w))) : hasWeight(e)? Math.max(...d.map(s=>num(s.w))) : Math.max(...d.map(s=>num(s.r))); }
function setLabel(e, s){
  if(e.kind==='time') return `${s.r}s`;
  if(e.kind==='dur') return `${s.r} min`;
  if(e.kind==='reps') return `${fmtR(s.r)||'?'} reps`;
  return `${isAssist(e)?'−':''}${fw(s.w)}×${fmtR(s.r)||'?'}`;
}
function prevOccurrence(name, ses){ // last done exercise with that name before the given session (or overall)
  const list = doneSessions(); let idx = list.length;
  if(ses){ const i = list.findIndex(x=>x.id===ses.id); if(i>=0) idx=i; }
  for(let i=idx-1;i>=0;i--){ const e=(list[i].exercises||[]).find(x=>x.name===name && x.sets.some(s=>s.done)); if(e) return e; }
  return null;
}
// inv: lower is better (assisted exercises: less support)
function deltaHtml(d, unit, inv){
  if(Math.abs(d)<0.001) return `<span class="same">±0</span>`;
  if(inv) return d<0? `<span class="up">▲ ${fw(d)} ${unit}</span>` : `<span class="down">▼ +${fw(d)} ${unit}</span>`;
  return d>0? `<span class="up">▲ +${fw(d)} ${unit}</span>` : `<span class="down">▼ ${fw(d)} ${unit}</span>`;
}

/* ================= planning =================
   The split (settings.rotation, e.g. Push → Legs → Pull) repeats forever and is laid onto the training days
   (every weekday except settings.restDays). Days fixed by hand (S.planPins[date] = key or 'rest') stay as they are.
   All other days are recalculated from what was actually done, so a skip or a different workout shifts the plan. */
const PLAN_KEYS = ['Push','Legs','Pull','PullBoulder'];
const SPLIT_PRESETS = [
  {label:'Push → Legs → Pull', order:['Push','Legs','Pull']},
  {label:'Push → Pull → Legs', order:['Push','Pull','Legs']},
];
const keyLabel = k => k==='PullBoulder'? 'Pull + Boulder' : k==='rest'? 'Rest' : k;
const keyShort = k => k==='PullBoulder'? 'Bldr' : k==='rest'? '–' : k;
const keyType = k => k==='PullBoulder'? 'Pull' : k;
const daysBetween = (a,b) => Math.round((parseISO(b)-parseISO(a))/86400000);
function rotationState(){
  const rot = S.settings.rotation && S.settings.rotation.length? S.settings.rotation : TYPES;
  let idx = 0;
  if (S.settings.nextOverride && rot.includes(S.settings.nextOverride)) idx = rot.indexOf(S.settings.nextOverride);
  else {
    const pool = sortSessions(S.sessions.filter(s=> isGym(s) && (s.status==='done' || (S.settings.skipAdvances && s.status==='skip'))));
    const last = pool[pool.length-1];
    if (last) idx = (rot.indexOf(last.type)+1) % rot.length;
  }
  const pulls = doneSessions().filter(s=>s.type==='Pull'); const lp = pulls[pulls.length-1];
  return {rot, idx, lastBoulder: lp? !!lp.boulder : true};
}
function takeNext(st){ const type = st.rot[st.idx % st.rot.length]; return (type==='Pull' && S.settings.boulderEvery2nd && !st.lastBoulder)? 'PullBoulder' : type; }
function consume(st, key){
  const t=keyType(key), len=st.rot.length;
  if(st.rot[st.idx%len]===t) st.idx=(st.idx+1)%len;           // the expected one (also works if a workout appears twice in the split)
  else { const i=st.rot.indexOf(t); if(i>=0) st.idx=(i+1)%len; } // something else was done → continue after it
  if(t==='Pull') st.lastBoulder = key==='PullBoulder';
}
// Plan from today for n days: [{date, key ('Push'|'Legs'|'Pull'|'PullBoulder'|'rest'|null when already logged), pinned, logged}]
function planDays(n){
  const st = rotationState(), today = iso(), out = [];
  for(let i=0;i<n;i++){
    const d = addDays(today,i), logged = gymOn(d), pin = S.planPins[d];
    if(logged.length){ out.push({date:d, key:null, pinned:!!pin, logged}); continue; }
    // pin 'train' = training day created by a move (workout follows the rotation); 'rest' = rest day; else a fixed workout
    const key = pin==='train'? takeNext(st) : pin || (isRestDay(d)? 'rest' : takeNext(st));
    if(key!=='rest') consume(st, key);
    out.push({date:d, key, pinned:!!pin && pin!=='train', moved:pin==='train', logged});
  }
  return out;
}

/* ---- moving a workout ----
   Move day F → day T (up to 3 days before/after): F becomes a rest day, T becomes a training day that simply gets
   the next workout of the rotation (a fixed 📌 workout on F travels along). If T already was a training day,
   the following days shift by one. Nothing is logged for T unless T is already in the past.
   Every move is kept in S.moves (with the previous pins, so Undo restores exactly). A manual plan change
   on F or T replaces the move. Too many training days in a row only warns, it never blocks. */
function setTrainingIn(pins, d, on){
  const p=pins[d], def=!isRestDay(d);
  if(on){ if(p && p!=='rest') return; if(def) delete pins[d]; else pins[d]='train'; }
  else { if(def) pins[d]='rest'; else delete pins[d]; }
}
function applyMoveTo(pins, from, to){
  const fixed = pins[from] && pins[from]!=='rest' && pins[from]!=='train'? pins[from] : null;
  setTrainingIn(pins, from, false); setTrainingIn(pins, to, true);
  if(fixed) pins[to]=fixed;
}
function weeklyMaxRun(){ // longest run of training days in the weekly schedule (wraps around the week)
  const train=[0,1,2,3,4,5,6].map(i=>!S.settings.restDays.includes(i)); if(train.every(Boolean)) return 7;
  let best=0, run=0; for(let i=0;i<14;i++){ if(train[i%7]){ run++; best=Math.max(best,run); } else run=0; } return best;
}
const maxInRow = () => S.settings.maxInRow || weeklyMaxRun();
// a day you actually trained on counts; a day with only a skip logged was a day off, so it breaks a run
function trainingOn(d, pins){ const g=gymOn(d); if(g.some(s=>s.status==='done')) return true; if(g.some(s=>s.status==='skip')) return false;
  const p=pins[d]; return p? p!=='rest' : !isRestDay(d); }
// length of the run of consecutive training days that contains day d
function runAt(d, pins){
  if(!trainingOn(d,pins)) return 0;
  let n=1; for(let x=addDays(d,-1); trainingOn(x,pins) && n<30; x=addDays(x,-1)) n++;
  for(let x=addDays(d,1); trainingOn(x,pins) && n<30; x=addDays(x,1)) n++;
  return n;
}
function moveCheck(from, to){
  const pins = Object.assign({}, S.planPins); applyMoveTo(pins, from, to);
  const run = runAt(to, pins);
  return {run, ok: run<=maxInRow(), wasTraining: trainingOn(to, S.planPins)};
}
function moveCandidates(from){
  const out=[];
  for(const off of [-3,-2,-1,1,2,3]){ const d=addDays(from,off);
    if(gymOn(d).length) continue;                           // already logged
    if(S.moves.some(m=>m.from===d)) continue;               // freed by another move
    out.push(Object.assign({date:d}, moveCheck(from,d))); }
  return out;
}
function plannedKeyOn(d){ const p=planFor(d); return p && p.key && p.key!=='rest'? p.key : nextPlan().key; }
function doMove(from, to){
  const prev = {from: S.planPins[from]??null, to: S.planPins[to]??null};
  const c = moveCheck(from, to), key = plannedKeyOn(from);
  applyMoveTo(S.planPins, from, to);
  const m = {id:uid(), from, to, key, run:c.run, ok:c.ok, prev, at:Date.now()};
  S.moves.push(m); return m;
}
function undoMove(id){
  const m=S.moves.find(x=>x.id===id); if(!m) return;
  const restore = (d,v) => { if(v==null) delete S.planPins[d]; else S.planPins[d]=v; };
  if(m.prev){ restore(m.from, m.prev.from); restore(m.to, m.prev.to); }
  else { if(S.planPins[m.from]==='rest') delete S.planPins[m.from]; if(S.planPins[m.to]==='train') delete S.planPins[m.to]; }
  S.moves=S.moves.filter(x=>x.id!==id);
}
// upcoming runs of training days longer than the limit (shown as a warning on Today)
function longRuns(days){
  const out=[]; let start=null, len=0;
  const end = addDays(iso(), days);
  for(let d=addDays(iso(),-3); d<=end; d=addDays(d,1)){
    if(trainingOn(d, S.planPins)){ if(!len) start=d; len++; }
    else { if(len>maxInRow() && addDays(start,len-1)>=iso()) out.push({start, end:addDays(start,len-1), len}); len=0; }
  }
  if(len>maxInRow()) out.push({start, end:addDays(start,len-1), len});
  return out;
}
function planFor(d){ const n=daysBetween(iso(),d); return n<0? null : planDays(n+1)[n]; }
function autoKeyFor(d){ const p=S.planPins[d]; delete S.planPins[d]; const r=planFor(d); if(p) S.planPins[d]=p; return r? r.key : null; }
function nextPlan(){ const k = takeNext(rotationState()); return {type:keyType(k), boulder:k==='PullBoulder', key:k}; }
function todayPlan(){ return planDays(1)[0]; }
function nextTraining(){ return planDays(21).slice(1).find(p=>p.key && p.key!=='rest'); }
function isRestDay(dateISO){ return S.settings.restDays.includes(parseISO(dateISO).getDay()); }
// Past planned training days without any entry: the plan must not silently hide skips.
// Tracking starts at the first thing ever logged (entry or move) or the setup day, whichever is earlier.
function firstTrackedDay(){
  const ds=[S.settings.planStart, ...S.sessions.map(s=>s.date), ...S.moves.map(m=>m.from), ...S.moves.map(m=>m.to)].filter(Boolean).sort();
  return ds[0] || iso();
}
function unaccountedDays(){
  const out=[], today=iso(), start=firstTrackedDay();
  for(let i=120;i>=1;i--){ const d=addDays(today,-i); if(d<start || gymOn(d).length) continue;
    const pin=S.planPins[d]; if(pin==='rest' || (!pin && isRestDay(d))) continue; out.push(d); }
  return out;
}
function skipStats(){
  const all = S.sessions.filter(s=>s.status==='skip');
  const mon = mondayOf(iso());
  const ord = sortSessions(S.sessions); let streak=0;
  for(let i=ord.length-1;i>=0;i--){ if(ord[i].status==='done') streak++; else break; }
  return {total:all.length, week:all.filter(s=>s.date>=mon).length, streak};
}

/* ---- Food: calories & macros (like a food diary app), goal wizard, nutrition coach, photo / label scan ----
   S.food.goal = {type, sex, age, height, weight, act, kcal, p, c, f, cycle, at} (from the wizard, editable any time)
   S.food.log[date] = [{id, meal, name, g, kcal, p, c, f, per100?, src:'manual'|'scan'|'label'|'recent', photo?, at}]
   Day target: with goal.cycle a training day gets a bit more (carbs), a rest day or a skipped workout a bit less,
   so the week still averages the goal. Scans: the photo goes to the PC coach (same bridge as the Coach tab), Claude Code
   reads it and answers with JSON; the app shows a form to check it before anything is saved. Scans live in C (not S). */
const MEALS = [['breakfast','Breakfast','☕'],['lunch','Lunch','🥗'],['dinner','Dinner','🍝'],['snack','Snacks','🍎']];
const FOOD_GOALS = {
  muscle:  {l:'Build muscle', e:'💪', kcal:250,  p:2.0, d:'Lean bulk: about +250 kcal a day, lots of protein'},
  recomp:  {l:'Recomp',       e:'⚖️', kcal:-150, p:2.2, d:'Lose a little fat while building muscle'},
  maintain:{l:'Maintain',     e:'🎯', kcal:0,    p:1.8, d:'Keep your weight, fuel your training'},
  lose:    {l:'Lose fat',     e:'🔥', kcal:-450, p:2.2, d:'About −0.4 kg a week, keep your strength'},
};
const FOOD_ACT = [[1.4,'Mostly sitting','Office job, few steps (your gym days are counted in)'],[1.55,'A bit on your feet','7–10k steps a day'],
  [1.7,'Active','10k+ steps or an active job'],[1.85,'Very active','Physical job or lots of sport besides the gym']];
const SCAN_MODEL = 'claude-sonnet-5-5'; // fast enough for a photo, good at reading labels
var foodSub = null, foodDay = iso(), fwiz = null, fr = null, scanHint = '', scanMeal = 'lunch';
const r0 = n => Math.round(num(n)), r1 = n => Math.round(num(n)*10)/10;
const fmtK = n => r0(n).toLocaleString('de-CH');
function foodEntries(d){ return (S.food.log[d]||[]); }
function foodSum(list){ return list.reduce((a,e)=>({kcal:a.kcal+num(e.kcal), p:a.p+num(e.p), c:a.c+num(e.c), f:a.f+num(e.f)}), {kcal:0,p:0,c:0,f:0}); }
// what kind of day d is for eating: train (workout done or running), active (other activity), skip, plan (training planned), rest
function foodDayType(d){
  const ses=S.sessions.filter(s=>s.date===d);
  if(ses.some(s=>isGym(s) && s.status==='done') || (d===iso() && S.active)) return 'train';
  if(ses.some(s=>s.activity)) return 'active';
  if(ses.some(s=>isGym(s) && s.status==='skip')) return 'skip';
  if(d>=iso()){ const p=planDays(Math.min(15, Math.round((parseISO(d)-parseISO(iso()))/864e5)+1)).find(x=>x.date===d); if(p) return p.key && p.key!=='rest'? 'plan' : 'rest'; }
  return isRestDay(d)? 'rest' : 'plan';
}
function foodTarget(d){
  const g=S.food.goal; if(!g) return null;
  const type=foodDayType(d); let delta=0;
  if(g.cycle){ // ±12 % swing in carbs, weighted so the week averages the goal
    const nr=S.settings.restDays.length, nt=7-nr, sw=g.kcal*0.12, low=type==='rest'||type==='skip';
    delta = Math.round((low? -sw*nt/7 : sw*nr/7)/10)*10; }
  return {kcal:g.kcal+delta, p:g.p, f:g.f, c:Math.max(0, g.c+Math.round(delta/4)), type, delta};
}
const DAYTYPE = {train:['🏋️','Training day'], active:['⛳','Active day'], skip:['✕','Workout skipped'], plan:['🏋️','Training planned'], rest:['😴','Rest day']};
function foodCalc(o){ // Mifflin-St Jeor × activity, then goal; protein & fat per kg, carbs fill the rest
  const w=num(o.weight)||75, bmr=10*w+6.25*(num(o.height)||178)-5*(num(o.age)||30)+(o.sex==='f'? -161 : 5);
  const G=FOOD_GOALS[o.type]||FOOD_GOALS.muscle, kcal=Math.round((bmr*(num(o.act)||1.55)+G.kcal)/10)*10;
  const p=Math.round(w*G.p), f=Math.round(w*0.9), c=Math.max(0, Math.round((kcal-p*4-f*9)/4));
  return {kcal, p, c, f};
}
const lastBW = () => { const l=S.bodyweight.slice().sort((a,b)=>a.date<b.date?-1:1); return l.length? l[l.length-1].kg : ''; };

/* ---- text for the coach ---- */
function foodLine(e){ return `${e.name}${e.g?` ${r0(e.g)} g`:''}: ${r0(e.kcal)} kcal, P ${r1(e.p)} C ${r1(e.c)} F ${r1(e.f)}${e.photo?` (photo food/${e.photo})`:''}`; }
function foodLog(){
  const g=S.food.goal, L=['# Nutrition log', `Exported ${iso()} ${fmtTime(Date.now())}. Newest first. kcal and grams (P protein, C carbs, F fat).`, ''];
  if(!g){ L.push('No nutrition goal set yet (Food tab → wizard).'); }
  else { L.push('## Goal', `${(FOOD_GOALS[g.type]||{}).l||g.type}: ${g.kcal} kcal · P ${g.p} g · C ${g.c} g · F ${g.f} g a day (base).`,
    `Based on: ${g.sex==='f'?'female':'male'}, ${g.age} y, ${g.height} cm, ${g.weight} kg, activity factor ${g.act}. Set ${g.at? new Date(g.at).toISOString().slice(0,10) : '?'}.`,
    g.cycle? 'Training days a bit more, rest days and skipped workouts a bit less (carbs), so the week averages the goal.' : 'Same target every day.', ''); }
  L.push('## Days');
  const days=Object.keys(S.food.log).filter(d=>foodEntries(d).length).sort().reverse().slice(0,90);
  if(!days.length) L.push('Nothing logged yet.');
  for(const d of days){
    const t=foodTarget(d), s=foodSum(foodEntries(d)), dt=DAYTYPE[foodDayType(d)][1];
    L.push(`### ${d} ${DOW[parseISO(d).getDay()]} · ${dt} · eaten ${fmtK(s.kcal)} kcal, P ${r0(s.p)} C ${r0(s.c)} F ${r0(s.f)}${t?` · target ${fmtK(t.kcal)} kcal, P ${t.p} C ${t.c} F ${t.f}`:''}`);
    for(const [k,l] of MEALS){ const es=foodEntries(d).filter(e=>e.meal===k); if(es.length) L.push(`- ${l}: ${es.map(foodLine).join('; ')}`); }
  }
  return L.join('\n');
}
// first lines of every food-chat message: today in numbers (the whole diary is in nutrition-log.md)
function foodCtx(){
  const d=iso(), t=foodTarget(d), s=foodSum(foodEntries(d)), ty=foodDayType(d);
  const ses=S.sessions.filter(x=>x.date===d).map(x=>x.activity? x.activity : `${x.type} ${x.status==='skip'?'skipped':'done'}`).concat(S.active? [`${keyLabel(S.active.key)} running now`] : []);
  const meals=MEALS.map(([k,l])=>{ const es=foodEntries(d).filter(e=>e.meal===k); return es.length? `${l}: ${es.map(e=>e.name).join(', ')}` : ''; }).filter(Boolean).join(' · ');
  return `[Asked from the Food tab, ${d} ${DOW[parseISO(d).getDay()]} ${fmtTime(Date.now())}. Today: ${DAYTYPE[ty][1]}${ses.length?` (${ses.join(', ')})`:''}.`
    + (t? ` Target today ${fmtK(t.kcal)} kcal · P ${t.p} · C ${t.c} · F ${t.f} g (goal: ${(FOOD_GOALS[S.food.goal.type]||{}).l}${t.delta?`, ${t.delta>0?'+':''}${t.delta} kcal for the day type`:''}).` : ' No nutrition goal set yet.')
    + ` Eaten so far ${fmtK(s.kcal)} kcal · P ${r0(s.p)} · C ${r0(s.c)} · F ${r0(s.f)} g${meals?` (${meals})`:''}.`
    + (t? ` Left: ${fmtK(t.kcal-s.kcal)} kcal · P ${r0(t.p-s.p)} · C ${r0(t.c-s.c)} · F ${r0(t.f-s.f)} g.` : '')
    + ` Full diary: nutrition-log.md, training: training-log.md. Answer as their nutrition coach: concrete foods with grams.]`;
}
function foodQuick(){
  const ty=foodDayType(iso()), q=['What’s the best way to fill my macros today?','Ideas for my next meal','How did I eat this week?','Should I change my calories?'];
  q.splice(2, 0, 'A recipe that fits my macros today');
  if(ty==='skip') q.unshift('I skipped my workout today – what should I eat?');
  if(ty==='train' || ty==='plan') q.splice(1, 0, 'What should I eat around my workout?');
  return q;
}

/* ---- view ---- */
function foodRing(t, s){
  const goal=t? t.kcal : 0, left=goal-s.kcal, frac=goal? Math.min(1, s.kcal/goal) : 0, R=52, L=2*Math.PI*R, over=goal && left<0;
  return `<div class="fring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="${R}" class="bg"/>
      <circle cx="60" cy="60" r="${R}" class="fg${over?' over':''}" stroke-dasharray="${L}" stroke-dashoffset="${L*(1-frac)}" transform="rotate(-90 60 60)"/></svg>
    <div class="in"><b>${goal? fmtK(Math.abs(left)) : fmtK(s.kcal)}</b><span>${!goal? 'kcal eaten' : over? 'kcal over' : 'kcal left'}</span></div></div>`;
}
function foodBar(label, cls, have, goal){
  const p=goal? Math.min(100, have/goal*100) : 0, over=goal && have>goal*1.05;
  return `<div class="fmac"><div class="small"><b>${label}</b></div><div class="cbar"><i class="${cls}" style="width:${p}%"></i></div>
    <div class="small ${over?'err':'muted'}">${r0(have)}${goal?` / ${goal}`:''} g</div></div>`;
}
function foodDayLabel(d){ const t=iso(); return d===t? 'Today' : d===addDays(t,-1)? 'Yesterday' : d===addDays(t,1)? 'Tomorrow' : `${DOW[parseISO(d).getDay()]} ${+d.slice(8)}.${+d.slice(5,7)}.`; }
function viewFood(){
  if(!coachStat) setTimeout(coachStatus, 0);
  if(foodSub==='recipes') return viewRecipes();
  if(foodSub==='scans') return viewScans();
  if(foodSub==='coach'){
    const c=cChat(coachChat);
    const chips=`<div class="chips" style="margin-bottom:4px">${foodQuick().map(q=>`<button class="chip" data-act="foodAsk" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>`;
    return coachChatHtml(c, 'foodBack', '‹ Food', chips, 'Ask about your food: tap a question or type your own.');
  }
  const d=foodDay, t=foodTarget(d), all=foodEntries(d), s=foodSum(all), ty=foodDayType(d), [ti,tl]=DAYTYPE[ty];
  const head=`<div class="row between"><h1 style="margin-bottom:6px">Food</h1><button class="link" data-act="foodGoal">${S.food.goal? '🎯 Goal' : ''}</button></div>
    <div class="row between fdate"><button class="icon ghost" data-act="foodDay" data-v="-1">‹</button><button class="link" data-act="foodDay" data-v="0"><b>${foodDayLabel(d)}</b></button><button class="icon ghost" data-act="foodDay" data-v="1">›</button></div>`;
  const noGoal = S.food.goal? '' : `<div class="card"><h2>Set your goal first</h2><p class="small muted" style="margin-top:0">Build muscle, lose fat or maintain: the wizard works out calories, protein, carbs and fat for you. You can change it any time.</p><button class="primary big" data-act="foodGoal">🎯 Start the wizard</button></div>`;
  const dayHint = t && t.delta? `${ti} ${tl} · ${t.delta>0?'+':''}${t.delta} kcal (carbs)` : `${ti} ${tl}`;
  const sum=`<div class="card fsum">
      <div class="row between" style="align-items:center">
        <div class="fside"><b>${fmtK(s.kcal)}</b><span>Eaten</span></div>${foodRing(t, s)}<div class="fside"><b>${t? fmtK(t.kcal) : '–'}</b><span>Goal</span></div></div>
      <div class="fmacs">${foodBar('Carbs','m-c',s.c,t&&t.c)}${foodBar('Protein','m-p',s.p,t&&t.p)}${foodBar('Fat','m-f',s.f,t&&t.f)}</div>
      <div class="small muted" style="text-align:center;margin-top:8px">${dayHint}${ty==='skip' && t && t.delta? ' – a bit less today, the week still adds up' : ''}</div></div>`;
  const active=scanList().filter(x=>x.status!=='saved'), scanCards=active.map(scanCardHtml).join(''), nScans=scanList().length;
  const scan=`<div class="row fbtns" style="gap:8px;margin-bottom:12px"><button class="primary big" data-act="foodAdd" data-v="scan">📷 Scan</button>
      <button class="big" data-act="foodAdd" data-v="${foodMealNow()}">＋ Add</button><button class="big" data-act="foodRecipes">📖 Recipes</button></div>${scanCards? `<div class="card" style="padding:4px 16px">${scanCards}</div>` : ''}
    ${nScans? `<button class="link" style="margin:-6px 0 10px" data-act="foodScans">📷 All scans (${nScans}) ›</button>` : ''}`;
  const meals=MEALS.map(([k,l,ic])=>{ const es=all.filter(e=>e.meal===k), ms=foodSum(es);
    return `<div class="card fmeal"><div class="row between"><div><b>${ic} ${l}</b><div class="small muted">${es.length? `${fmtK(ms.kcal)} kcal · P ${r0(ms.p)} · C ${r0(ms.c)} · F ${r0(ms.f)}` : 'Nothing yet'}</div></div>
      <button class="icon soft" data-act="foodAdd" data-v="${k}">＋</button></div>
      ${es.map(e=>`<div class="fitem" data-act="foodEdit" data-v="${e.id}"><div style="flex:1;min-width:0"><span class="ell">${esc(e.name)}</span><span class="small muted">${e.g?`${r0(e.g)} g · `:''}P ${r0(e.p)} · C ${r0(e.c)} · F ${r0(e.f)}</span></div><b class="small">${fmtK(e.kcal)}</b></div>`).join('')}</div>`; }).join('');
  const chats=C.chats.filter(c=>c.food).slice(0,3);
  const coach=`<div class="card fcoach"><div class="row between"><h2 style="margin:0">🧑‍🍳 Nutrition coach</h2>${coachStat? (coachStat.online? '<span class="pill" style="color:var(--good)">● online</span>' : '<span class="pill" style="color:var(--bad)">● PC offline</span>') : ''}</div>
      <p class="small muted" style="margin:4px 0 8px">Knows your goal, what you ate and your training. Tap a question:</p>
      <div class="chips">${foodQuick().map(q=>`<button class="chip" data-act="foodAsk" data-v="${esc(q)}">${esc(q)}</button>`).join('')}<button class="chip" data-act="foodCoachNew">✎ Own question</button></div>
      ${chats.length? `<div style="margin-top:8px">${chats.map(c=>{ const last=c.msgs[c.msgs.length-1];
        return `<div class="list-item" data-act="foodChat" data-v="${c.id}" style="cursor:pointer;padding:8px 0"><div style="flex:1;min-width:0"><b class="ell small">${esc(c.title.replace(/^🍽 /,''))}</b><div class="small muted ell">${last? (last.pending? 'Thinking…' : esc((last.text||'').replace(/\s+/g,' ').slice(0,90))) : ''}</div></div><span class="muted">›</span></div>`; }).join('')}</div>` : ''}</div>`;
  return head + noGoal + sum + scan + coach + meals + foodWeek();
}
function foodWeek(){
  const days=[...Array(7)].map((_,i)=>addDays(iso(),i-6));
  const bars=days.map(d=>{ const s=foodSum(foodEntries(d)), t=foodTarget(d), p=t&&t.kcal? Math.min(1.25, s.kcal/t.kcal) : 0;
    return `<div class="fwk${d===foodDay?' on':''}" data-act="foodPick" data-v="${d}"><div class="b"><i style="height:${p/1.25*100}%" class="${p>1.05?'over':''}"></i><s style="bottom:${100/1.25}%"></s></div><span>${DOW[parseISO(d).getDay()].slice(0,2)}</span></div>`; }).join('');
  const logged=days.filter(d=>foodEntries(d).length), avg=logged.length? foodSum(logged.flatMap(foodEntries)) : null;
  return `<div class="card"><h2>Last 7 days</h2><div class="fweek">${bars}</div>
    <div class="small muted" style="margin-top:6px">${avg? `Average of ${logged.length} logged day${logged.length>1?'s':''}: ${fmtK(avg.kcal/logged.length)} kcal · P ${r0(avg.p/logged.length)} g` : 'Nothing logged yet'}${S.food.goal? ` · goal ${fmtK(S.food.goal.kcal)} kcal, P ${S.food.goal.p} g` : ''}</div></div>`;
}
function foodMealNow(){ const h=new Date().getHours(); return h<11? 'breakfast' : h<15? 'lunch' : h<17? 'snack' : h<22? 'dinner' : 'snack'; }

/* ---- goal wizard ---- */
// a new goal starts at step 1; an existing one opens on its numbers (↺ runs the wizard again)
function foodWizOpen(){
  const g=S.food.goal;
  fwiz = g? {...g, step:3} : {step:0, type:'muscle', sex:'m', age:'', height:'', weight:lastBW(), act:1.55, cycle:true};
  openModal(foodWizHtml());
}
function foodWizHtml(){
  const w=fwiz, n=4, steps=`<div class="steps">${[...Array(n)].map((_,i)=>`<i class="${i<w.step?'done':i===w.step?'cur':''}"></i>`).join('')}</div>`;
  const nav=(ok=true)=>`<div class="row" style="margin-top:16px">${w.step? '<button class="big" style="flex:1" data-act="fwBack">‹ Back</button>' : ''}<button class="primary big" style="flex:2" data-act="fwNext" ${ok?'':'disabled'}>${w.step===n-1? 'Save goal ✓' : 'Next ›'}</button></div>`;
  if(w.step===0) return `${steps}<h2>What’s your goal?</h2>${Object.entries(FOOD_GOALS).map(([k,G])=>`<button class="big fchoice ${w.type===k?'on':''}" data-act="fwSet" data-k="type" data-v="${k}"><span>${G.e}</span><div><b>${G.l}</b><div class="small muted">${G.d}</div></div></button>`).join('')}${nav()}`;
  if(w.step===1){ const ok=num(w.age)>0 && num(w.height)>0 && num(w.weight)>0;
    return `${steps}<h2>About you</h2><div class="seg">${[['m','Male'],['f','Female']].map(([k,l])=>`<button class="${w.sex===k?'on':''}" data-act="fwSet" data-k="sex" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="grid3"><div><label class="f">Age</label><input inputmode="numeric" data-fw="age" value="${esc(w.age)}" placeholder="years"></div>
      <div><label class="f">Height</label><input inputmode="numeric" data-fw="height" value="${esc(w.height)}" placeholder="cm"></div>
      <div><label class="f">Weight</label><input inputmode="decimal" data-fw="weight" value="${esc(w.weight)}" placeholder="kg"></div></div>
      <p class="small muted">Weight is filled in from your last bodyweight entry.</p>${nav(ok).replace('data-act="fwNext"','data-act="fwNext" id="fwNext"')}`; }
  if(w.step===2) return `${steps}<h2>How active are you besides the gym?</h2>${FOOD_ACT.map(([f,l,d])=>`<button class="big fchoice ${num(w.act)===f?'on':''}" data-act="fwSet" data-k="act" data-v="${f}"><div><b>${l}</b><div class="small muted">${d}</div></div></button>`).join('')}${nav()}`;
  const c=w;
  return `${steps}<h2>Your daily targets</h2><p class="small muted" style="margin-top:0">${FOOD_GOALS[w.type].e} ${FOOD_GOALS[w.type].l} · ${FOOD_GOALS[w.type].d}. Change any number; carbs fill up the rest.</p>
    <div class="grid2"><div><label class="f">Calories (kcal)</label><input inputmode="numeric" data-fw="kcal" value="${c.kcal}"></div>
    <div><label class="f">Protein (g)</label><input inputmode="numeric" data-fw="p" value="${c.p}"></div>
    <div><label class="f">Fat (g)</label><input inputmode="numeric" data-fw="f" value="${c.f}"></div>
    <div><label class="f">Carbs (g)</label><input inputmode="numeric" data-fw="c" value="${c.c}"></div></div>
    <div class="row between"><button class="link" data-act="fwReset">↺ Calculate again</button><button class="link" data-act="fwRestart">Change goal / body data ›</button></div>
    <label class="row" style="margin-top:12px;gap:10px;align-items:flex-start"><input type="checkbox" data-fw="cycle" style="width:auto;margin-top:4px" ${w.cycle?'checked':''}>
      <span><b>Follow my training</b><br><span class="small muted">Training days a bit more (carbs), rest days and skipped workouts a bit less. The week still averages your target.</span></span></label>
    ${nav()}`;
}
function foodWizInput(t){
  const k=t.dataset.fw;
  if(k==='cycle'){ fwiz.cycle=t.checked; return; }
  fwiz[k]=t.value;
  if(['kcal','p','f'].includes(k)){ fwiz.c=Math.max(0, Math.round((num(fwiz.kcal)-num(fwiz.p)*4-num(fwiz.f)*9)/4)); const el=$('[data-fw="c"]'); if(el) el.value=fwiz.c; }
  if(k==='c'){ fwiz.kcal=Math.round(num(fwiz.p)*4+num(fwiz.f)*9+num(fwiz.c)*4); const el=$('[data-fw="kcal"]'); if(el) el.value=fwiz.kcal; }
  if(fwiz.step===1){ const b=$('#fwNext'); if(b) b.disabled=!(num(fwiz.age)>0 && num(fwiz.height)>0 && num(fwiz.weight)>0); }
}
function foodWizNext(){
  const w=fwiz;
  if(w.step<3){ w.step++; if(w.step===3) Object.assign(w, foodCalc(w)); openModal(foodWizHtml()); return; } // new inputs: calculate again
  const g={type:w.type, sex:w.sex, age:r0(w.age), height:r0(w.height), weight:r1(w.weight), act:num(w.act), kcal:r0(w.kcal), p:r0(w.p), c:r0(w.c), f:r0(w.f), cycle:!!w.cycle, at:Date.now()};
  S.food.goal=g; save(); fwiz=null; closeModal(); render(); toast(`Goal saved: ${fmtK(g.kcal)} kcal · P ${g.p} g`);
}

/* ---- add / edit: one form for manual entries, recent foods, scans and editing ----
   fr = {date, meal, items:[{name, g, kcal, p, c, f, per100?}], editId?, scanId?, src, photo?, title?, note?}
   An item with per100 (nutrition label) is computed from its grams; else changing grams scales its numbers. */
function foodRecent(){
  const seen=new Set(), out=[];
  for(const d of Object.keys(S.food.log).sort().reverse()) for(const e of foodEntries(d).slice().reverse()){
    const k=e.name.toLowerCase(); if(seen.has(k)) continue; seen.add(k); out.push(e); if(out.length>=20) return out; }
  return out;
}
/* ---- food search: built-in list of common foods (per 100 g/ml + an average portion), Open Food Facts for products,
   and "ask the coach" for anything else. Row = [name, aliases, kcal, protein, carbs, fat, portion, portion g, unit] */
const FOOD_DB = [
['Butter croissant','gipfeli buttergipfeli croissant',406,8.2,45.8,21,'1 croissant',60],
['Pain au chocolat','schoggigipfeli chocolate croissant',414,7,46,22,'1 piece',70],
['Bread roll','weggli brötchen semmel bun',275,9,53,3,'1 roll',60],
['White bread','weissbrot brot baguette',265,9,49,3.2,'1 slice',30],
['Whole wheat bread','vollkornbrot brot wholegrain',247,13,41,3.4,'1 slice',40],
['Rye bread','roggenbrot brot',259,8.5,48,3.3,'1 slice',40],
['Toast bread','toastbrot toast',265,8,49,4,'1 slice',25],
['Bagel','',257,10,50,1.6,'1 bagel',100],
['Soft pretzel','brezel laugenbrezel pretzel',338,8,70,3,'1 pretzel',90],
['Zopf (butter braid)','zopf züpfe brioche',330,9,50,10,'1 slice',40],
['Muffin','blueberry muffin',377,4.4,54,16,'1 muffin',110],
['Donut','doughnut berliner',421,5,51,22.9,'1 donut',60],
['Pancake','pfannkuchen crepe',227,6.4,28,9.7,'1 pancake',50],
['Waffle','waffel',291,7.9,33,14,'1 waffle',75],
['Oats','haferflocken oatmeal porridge oat flakes',379,13,68,6.5,'1 serving',50],
['Porridge with milk','haferbrei oatmeal porridge',115,5,17,3.5,'1 bowl',300],
['Muesli','müesli birchermüesli muesli',360,10,66,6,'1 bowl',60],
['Granola','crunchy müesli',471,10,64,20,'1 serving',50],
['Cornflakes','cereal',357,7.5,84,0.4,'1 bowl',30],
['Honey','honig',304,0.3,82,0,'1 tsp',10],
['Jam','konfitüre marmelade',250,0.4,62,0.1,'1 tbsp',20],
['Nutella','hazelnut spread',539,6.3,57.5,30.9,'1 tbsp',15],
['Peanut butter','erdnussbutter',588,25,20,50,'1 tbsp',16],
['Butter','',717,0.9,0.1,81,'1 portion',10],
['Egg','ei eier eggs boiled',143,12.6,0.7,9.5,'1 egg',55],
['Fried egg','spiegelei',196,13.6,0.8,15,'1 egg',50],
['Scrambled eggs','rührei',165,11,2,12,'1 portion',120],
['Omelette','omelett',154,10.6,0.6,12,'1 omelette (2 eggs)',120],
['Milk 3.5 %','milch vollmilch whole milk',64,3.3,4.8,3.5,'1 glass',250,'ml'],
['Milk 1.5 %','milch drink semi skimmed',47,3.4,4.9,1.5,'1 glass',250,'ml'],
['Skimmed milk','magermilch milch',35,3.4,5,0.1,'1 glass',250,'ml'],
['Oat milk','hafermilch',46,1,6.7,1.5,'1 glass',250,'ml'],
['Soy milk','sojamilch',39,3.3,2.5,1.8,'1 glass',250,'ml'],
['Greek yogurt 10 %','griechischer joghurt yoghurt',122,4.5,4,10,'1 pot',150],
['Greek yogurt 0 %','griechischer joghurt yoghurt fage',54,10.3,3,0,'1 pot',150],
['Natural yogurt','joghurt nature yoghurt',66,3.8,4.7,3.5,'1 pot',180],
['Fruit yogurt','fruchtjoghurt yoghurt',95,3.5,13,3,'1 pot',150],
['Skyr','',63,11,4,0.2,'1 pot',150],
['Low-fat quark','magerquark quark',67,12,4,0.2,'1 pot',250],
['Cottage cheese','hüttenkäse',98,11,3.4,4.3,'1 pot',200],
['Gruyère','greyerzer käse cheese',413,30,0.4,32,'1 portion',30],
['Emmental','emmentaler käse cheese',380,28,0,30,'1 portion',30],
['Gouda','käse cheese',356,25,2.2,27,'1 slice',25],
['Mozzarella','käse cheese',254,18,1,20,'1 ball',125],
['Feta','käse cheese',264,14,4,21,'1 portion',50],
['Parmesan','parmigiano sbrinz käse cheese',431,38,4,29,'1 tbsp grated',10],
['Brie','camembert käse cheese',334,21,0.5,28,'1 portion',30],
['Cream cheese','frischkäse philadelphia',250,5.5,4,23,'1 portion',30],
['Cream 35 %','rahm vollrahm sahne',337,2,3,35,'1 tbsp',15],
['Whey protein powder','protein shake whey eiweiss',380,78,7,5,'1 scoop',30],
['Protein bar','proteinriegel',360,32,35,12,'1 bar',60],
['Chicken breast (cooked)','poulet pouletbrust hähnchen huhn chicken',165,31,0,3.6,'1 portion',150],
['Chicken breast (raw)','poulet pouletbrust hähnchen chicken',110,23,0,1.2,'1 portion',150],
['Chicken thigh (cooked)','poulet schenkel chicken',209,26,0,10.9,'1 portion',150],
['Chicken nuggets','nuggets',296,15,18,18,'6 pieces',100],
['Beef steak (cooked)','rindsteak steak rind beef',220,28,0,12,'1 steak',200],
['Ground beef (cooked)','hackfleisch gehacktes minced beef',254,25.9,0,17,'1 portion',125],
['Pork chop (cooked)','schweinskotelett schwein pork',220,27,0,12,'1 chop',180],
['Bacon (cooked)','speck',541,37,1.4,42,'2 slices',16],
['Ham','schinken',120,19,1,4.5,'2 slices',40],
['Salami','',407,22,1.6,34,'5 slices',30],
['Bratwurst','wurst sausage kalbsbratwurst',297,12,3,26,'1 sausage',120],
['Cervelat','wurst sausage',260,12,1,23,'1 cervelat',100],
['Turkey breast slices','truthahn trutenbrust turkey',105,22,1,1.5,'3 slices',50],
['Salmon (cooked)','lachs fish',206,22,0,12,'1 fillet',150],
['Tuna in water','thunfisch tuna can',116,26,0,0.8,'1 can (drained)',130],
['Tuna in oil (drained)','thunfisch tuna can',198,29,0,8,'1 can (drained)',130],
['Shrimp (cooked)','crevetten garnelen prawns',99,24,0.2,0.3,'1 portion',100],
['Cod / white fish (cooked)','kabeljau fisch fish',105,23,0,0.9,'1 fillet',150],
['Fish sticks','fischstäbchen fish fingers',210,13,18,9,'5 sticks',150],
['Tofu','',120,13,2,7,'1 portion',150],
['Döner kebab','kebab doner dürüm',230,11,22,11,'1 kebab',350],
['Rice (cooked)','reis white rice',130,2.7,28,0.3,'1 portion',200],
['Rice (dry)','reis roh',360,7,79,0.6,'1 portion',75],
['Brown rice (cooked)','vollkornreis reis',123,2.7,25.6,1,'1 portion',200],
['Pasta (cooked)','nudeln teigwaren spaghetti penne',158,5.8,31,0.9,'1 portion',250],
['Pasta (dry)','nudeln teigwaren spaghetti roh',371,13,75,1.5,'1 portion',100],
['Potatoes (boiled)','kartoffeln',87,1.9,20,0.1,'1 portion',250],
['Sweet potato','süsskartoffel',90,2,21,0.2,'1 portion',200],
['French fries','pommes frites chips fries',312,3.4,41,15,'1 medium portion',120],
['Mashed potatoes','kartoffelstock püree',106,2,15.9,4.2,'1 portion',200],
['Rösti','hash browns',160,2,18,9,'1 portion',200],
['Gnocchi','',150,4,31,0.6,'1 portion',200],
['Couscous (cooked)','',112,3.8,23,0.2,'1 portion',200],
['Quinoa (cooked)','',120,4.4,21,1.9,'1 portion',185],
['Egg noodles (cooked)','eiernudeln nudeln',138,4.5,25,2.1,'1 portion',200],
['Tortilla wrap','wrap fladen',310,8,51,8,'1 wrap',60],
['Pizza Margherita','pizza',250,11,31,9,'1 pizza',400],
['Pizza slice','pizza stück',266,11,33,10,'1 slice',110],
['Lasagne','lasagna',150,8.5,13,7,'1 portion',350],
['Spaghetti bolognese','pasta bolognese',135,6.5,17,4.5,'1 plate',400],
['Burger','hamburger cheeseburger',263,13,24,13,'1 burger',220],
['Hot dog','',247,10,24,13,'1 hot dog',120],
['Sandwich (ham & cheese)','sandwich schinken käse',250,13,26,10,'1 sandwich',180],
['Sushi','maki nigiri',145,5.5,27,1.5,'8 pieces',200],
['Falafel','',333,13,32,18,'5 pieces',100],
['Hummus','',177,8,14,9.6,'3 tbsp',50],
['Fried rice','gebratener reis nasi',170,5,24,6,'1 portion',300],
['Pad thai','',160,7,21,5.5,'1 portion',350],
['Chicken curry with rice','curry',140,8,14,5.5,'1 plate',450],
['Chili con carne','chili',105,8,9,4,'1 bowl',350],
['Vegetable soup','gemüsesuppe suppe soup',35,1.2,5,1,'1 bowl',300],
['Instant ramen (prepared)','ramen noodles nudelsuppe',85,2,12,3.3,'1 bowl',450],
['Caesar salad','salat',150,7,6,11,'1 bowl',250],
['Mixed salad (no dressing)','salat grüner salat',17,1.2,3,0.2,'1 bowl',150],
['Vinaigrette','salatsauce dressing french',400,0.3,6,42,'2 tbsp',30],
['Olive oil','olivenöl oil öl',884,0,0,100,'1 tbsp',13],
['Mayonnaise','mayo',680,1,0.6,75,'1 tbsp',15],
['Ketchup','',112,1.2,26,0.1,'1 tbsp',15],
['Broccoli','brokkoli',34,2.8,7,0.4,'1 portion',150],
['Carrot','rüebli karotte',41,0.9,10,0.2,'1 carrot',70],
['Tomato','tomate',18,0.9,3.9,0.2,'1 tomato',120],
['Cucumber','gurke',15,0.7,3.6,0.1,'½ cucumber',150],
['Bell pepper','peperoni paprika',31,1,6,0.3,'1 pepper',150],
['Spinach','spinat',23,2.9,3.6,0.4,'1 portion',100],
['Avocado','',160,2,8.5,14.7,'½ avocado',75],
['Sweet corn','mais',86,3.3,19,1.4,'1 portion',100],
['Peas','erbsen',81,5.4,14,0.4,'1 portion',100],
['Mushrooms','champignons pilze',22,3.1,3.3,0.3,'1 portion',100],
['Green beans','bohnen',31,1.8,7,0.2,'1 portion',150],
['Zucchini','courgette',17,1.2,3.1,0.3,'1 zucchini',200],
['Lentils (cooked)','linsen',116,9,20,0.4,'1 portion',200],
['Chickpeas (cooked)','kichererbsen',164,8.9,27,2.6,'1 portion',150],
['Kidney beans (cooked)','kidneybohnen bohnen',127,8.7,22.8,0.5,'1 portion',150],
['Banana','banane',89,1.1,22.8,0.3,'1 banana',120],
['Apple','apfel',52,0.3,13.8,0.2,'1 apple',180],
['Orange','orange',47,0.9,11.8,0.1,'1 orange',150],
['Pear','birne',57,0.4,15,0.1,'1 pear',180],
['Grapes','trauben',69,0.7,18,0.2,'1 bowl',150],
['Strawberries','erdbeeren',32,0.7,7.7,0.3,'1 bowl',150],
['Blueberries','heidelbeeren',57,0.7,14.5,0.3,'1 pack',125],
['Raspberries','himbeeren',52,1.2,12,0.7,'1 pack',125],
['Kiwi','',61,1.1,14.7,0.5,'1 kiwi',75],
['Mango','',60,0.8,15,0.4,'1 mango',200],
['Pineapple','ananas',50,0.5,13,0.1,'1 portion',150],
['Watermelon','wassermelone',30,0.6,7.6,0.2,'1 slice',300],
['Dates','datteln',282,2.5,75,0.4,'3 dates',30],
['Raisins','rosinen sultaninen',299,3.1,79,0.5,'1 handful',30],
['Almonds','mandeln nuts',579,21,22,50,'1 handful',30],
['Walnuts','baumnüsse walnüsse nuts',654,15,14,65,'1 handful',30],
['Cashews','cashewnüsse nuts',553,18,30,44,'1 handful',30],
['Peanuts','erdnüsse nuts',585,24,21,50,'1 handful',30],
['Mixed nuts','nussmischung studentenfutter nuts',607,20,21,54,'1 handful',30],
['Milk chocolate','milchschokolade schoggi schokolade chocolate',535,7.7,59,30,'4 pieces',25],
['Dark chocolate 70 %','dunkle schokolade schoggi chocolate',598,7.8,46,43,'4 pieces',25],
['Chips / crisps','pommes chips crisps',536,7,53,35,'1 small bag',40],
['Popcorn','',470,9,60,22,'1 portion',30],
['Gummy bears','gummibärchen haribo',343,6.9,77,0.1,'1 handful',30],
['Cookie','keks biscuit cookies',488,5,64,24,'1 cookie',30],
['Ice cream','glace eis',207,3.5,24,11,'2 scoops',100],
['Chocolate cake','schokoladenkuchen kuchen cake',371,5,50,17,'1 slice',100],
['Cheesecake','käsekuchen',321,5.5,25.5,22.5,'1 slice',120],
['Apple pie / strudel','apfelstrudel apfelkuchen wähe',237,2,34,11,'1 slice',125],
['Rice cakes','reiswaffeln',387,8,81,3,'1 cake',9],
['Muesli bar','müesliriegel granola bar',440,7,64,17,'1 bar',25],
['Crackers','cracker',450,9,70,15,'1 portion',30],
['Coca-Cola','cola coke soda',42,0,10.6,0,'1 can',330,'ml'],
['Cola zero','coke zero light diet',0.3,0,0,0,'1 can',330,'ml'],
['Orange juice','orangensaft juice',45,0.7,10.4,0.2,'1 glass',250,'ml'],
['Apple juice','apfelsaft süssmost juice',46,0.1,11,0.1,'1 glass',250,'ml'],
['Beer','bier lager',43,0.5,3.6,0,'1 large beer',500,'ml'],
['Red wine','rotwein wein wine',85,0.1,2.6,0,'1 glass',150,'ml'],
['White wine','weisswein wein wine',82,0.1,2.6,0,'1 glass',150,'ml'],
['Cappuccino','kaffee coffee',34,1.7,2.8,1.8,'1 cup',200,'ml'],
['Latte macchiato','kaffee latte coffee',54,2.9,4.3,2.8,'1 glass',300,'ml'],
['Coffee (black)','kaffee espresso coffee',2,0.1,0,0,'1 cup',150,'ml'],
['Energy drink','red bull',45,0,11,0,'1 can',250,'ml'],
['Smoothie','',55,0.6,13,0.2,'1 bottle',250,'ml'],
['Iced tea','eistee',28,0,7,0,'1 bottle',500,'ml'],
['Hot chocolate','ovomaltine kakao heisse schokolade',77,3.5,10.7,2.3,'1 cup',250,'ml'],
['Ground beef (raw)','hackfleisch gehacktes minced beef',254,17,0,20,'1 portion',125],
['Onion','zwiebel',40,1.1,9.3,0.1,'1 onion',110],
['Garlic','knoblauch',149,6.4,33,0.5,'1 clove',5],
['Canned tomatoes','pelati tomaten dose passata tomato sauce',24,1.2,4,0.2,'1 can',400],
['Salmon (raw)','lachs fish',208,20,0,13,'1 fillet',150],
['Potatoes (raw)','kartoffeln',77,2,17,0.1,'1 portion',250],
['Red lentils (dry)','rote linsen',345,24,52,2,'1 portion',75],
['Coconut milk','kokosmilch',197,2,3,21,'½ can',200,'ml'],
['Soy sauce','sojasauce',53,8,5,0.6,'1 tbsp',15,'ml'],
['Lemon','zitrone',29,1.1,9,0.3,'½ lemon',30],
['Pesto','',450,5,6,45,'1 tbsp',15],
['Flour','mehl',364,10,76,1,'1 cup',125],
['Cocoa powder','kakaopulver',228,20,58,14,'1 tbsp',5],
['Quinoa (dry)','',368,14,64,6,'1 portion',75],
['Couscous (dry)','',376,13,77,0.6,'1 portion',75],
['Egg noodles (dry)','eiernudeln mie nudeln',385,14,71,4.4,'1 portion',80],
];
const foodNorm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9 ]+/g,' ');
// every word of the query must start a word of the name or the aliases; name matches rank first, then recent foods
function foodSearch(q){
  const qs=foodNorm(q).split(/\s+/).filter(Boolean); if(!qs.length) return [];
  const hit = txt => { const ws=foodNorm(txt).split(/\s+/); return qs.every(x=>ws.some(w=>w.startsWith(x))); };
  const out=[], seen=new Set();
  for(const e of foodRecent()) if(hit(e.name)){ seen.add(foodNorm(e.name)); out.push({rank:0, item:frItem(e), sub:'Recent'}); }
  for(const r of FOOD_DB){
    if(seen.has(foodNorm(r[0]))) continue;
    const inName=hit(r[0]); if(!inName && !hit(r[0]+' '+r[1])) continue;
    out.push({rank: foodNorm(r[0]).startsWith(qs[0])? 1 : inName? 2 : 3, item:dbItem(r)});
  }
  return out.sort((a,b)=>a.rank-b.rank).slice(0, 25);
}
function dbItem(r){ const it={name:r[0], g:r[7], per100:{kcal:r[2], p:r[3], c:r[4], f:r[5]}, portion:{l:r[6], g:r[7]}}; if(r[8]) it.unit=r[8]; frCalc(it); return it; }
// Open Food Facts (free product database, CORS allowed): branded products, per 100 g + serving if known
async function foodOnline(q){
  const ctl=new AbortController(), tm=setTimeout(()=>ctl.abort(), 15000);
  try{
    const u='https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=20&search_terms='+encodeURIComponent(q)
      +'&fields=product_name,brands,nutriments,serving_quantity,serving_size,quantity';
    const d=await (await fetch(u, {signal:ctl.signal})).json();
    return (d.products||[]).map(p=>{ const n=p.nutriments||{}, kcal=num(n['energy-kcal_100g']) || num(n.energy_100g)/4.184;
      if(!p.product_name || !kcal) return null;
      const sv=num(p.serving_quantity), it={name:`${p.product_name}${p.brands?` (${String(p.brands).split(',')[0].trim()})`:''}`, g:sv||100,
        per100:{kcal:r0(kcal), p:r1(n.proteins_100g), c:r1(n.carbohydrates_100g), f:r1(n.fat_100g)}, portion:{l:sv? (p.serving_size||'1 serving') : '100 g', g:sv||100}};
      frCalc(it); return {item:it, sub:p.quantity? `pack ${p.quantity}` : 'Open Food Facts'}; }).filter(Boolean);
  } finally { clearTimeout(tm); }
}
var foodQ = '', foodHits = [], foodOnlineState = null; // null | 'busy' | [results] | 'error: …'
function foodHitHtml(h, i, src){
  const it=h.item;
  return `<div class="list-item" data-act="foodHit" data-v="${src}:${i}" style="cursor:pointer;padding:9px 0"><div style="flex:1;min-width:0"><span class="ell">${esc(it.name)}</span>
    <span class="small muted">${it.portion? `${esc(it.portion.l)}${/\d\s*(g|ml)\b/i.test(it.portion.l)?'':` · ${r0(it.g)} ${it.unit||'g'}`}` : it.g? `${r0(it.g)} g` : ''} · ${fmtK(it.kcal)} kcal · P ${r0(it.p)}${h.sub?` · ${esc(h.sub)}`:''}</span></div><span style="color:var(--accent);font-weight:700">＋</span></div>`;
}
function foodResHtml(){
  if(!foodQ.trim()) return foodRecentHtml();
  const on=foodOnlineState;
  return `<div class="card" style="padding:4px 16px;margin-top:8px">${foodHits.map((h,i)=>foodHitHtml(h,i,'l')).join('') || '<div class="small muted" style="padding:10px 0">Not in the built-in list.</div>'}
      ${Array.isArray(on)? (on.length? `<div class="small muted" style="padding-top:8px">Products (Open Food Facts)</div>${on.map((h,i)=>foodHitHtml(h,i,'o')).join('')}` : '<div class="small muted" style="padding:10px 0">No products found online.</div>') : ''}
      ${typeof on==='string' && on.startsWith('error')? `<div class="small err" style="padding:8px 0">${esc(on.slice(7))}</div>` : ''}</div>
    <div class="row" style="gap:6px;margin-top:6px">${Array.isArray(on)? '' : `<button class="small" style="flex:1" data-act="foodOnline" ${on==='busy'?'disabled':''}>${on==='busy'? 'Searching…' : '🌐 Search products'}</button>`}
      <button class="small" style="flex:1" data-act="foodEstimate">✨ Ask coach: “${esc(foodQ.trim().slice(0,24))}”</button></div>`;
}
function foodResRefresh(){ const el=$('#foodRes'); if(el) el.innerHTML=foodResHtml(); }
// the coach estimates anything typed (same way as a photo scan, without the photo)
async function foodEstimate(q, label){
  if(!wOn()){ toast('Set the server address and key first (Settings → Home-screen buttons)'); return; }
  const prompt=`Give the nutrition of this food: "${q}". If no amount is given, use one average portion.
Answer with ONLY one JSON object, no other text, no code fence:
{"type":"label","name":"short food name","unit":"g" or "ml","per100":{"kcal":0,"p":0,"c":0,"f":0},"serving":grams of the average portion (or the amount given),"portion":"e.g. 1 croissant","note":"one short sentence: what you assumed"}
Numbers without units, kcal not kJ. Use the user's language for the name. If it is not food: {"type":"none","note":"..."}`;
  const sc={id:uid(), kind:'text', at:Date.now(), date:foodDay, meal:scanMeal, hint:q, query:label||q, prompt, status:'pending'};
  scanAdd(sc); foodQ=''; closeModal(); foodSub=null; VIEW='food'; render();
  scanSend(sc);
}
/* ---- recipes: built-in basics (nutrition from FOOD_DB ingredients, raw weights) + TheMealDB (free, no key) for more ideas.
   A built-in recipe is logged as one item with per100 and portion = 1 serving, so the portion slider works.
   An online recipe has no nutrition: the coach calculates it from its ingredients (foodEstimate). */
const RECIPE_TAGS = [['all','All'],['fit','Fits today'],['breakfast','Breakfast'],['protein','High protein'],['quick','Quick'],['prep','Meal prep'],['veg','Vegetarian'],['snack','Snack']];
// [name, emoji, tags, serves, minutes, [[FOOD_DB name, grams for the whole recipe]], steps]
const RECIPES = [
['Protein oats','🥣','breakfast protein quick veg',1,5,[['Oats',60],['Milk 1.5 %',250],['Whey protein powder',30],['Banana',120],['Peanut butter',16]],'Cook the oats in the milk for 3–4 min. Take off the heat, stir in the whey. Top with sliced banana and peanut butter.'],
['Overnight oats','🫙','breakfast prep quick veg',1,5,[['Oats',50],['Skyr',150],['Milk 1.5 %',100],['Blueberries',80],['Honey',10]],'Mix oats, skyr and milk in a jar, put the berries on top, close it and leave it in the fridge overnight. Honey on top in the morning.'],
['Bircher muesli','🍎','breakfast prep veg',2,10,[['Oats',100],['Natural yogurt',200],['Milk 1.5 %',100],['Apple',180],['Almonds',20],['Honey',10]],'Soak the oats in milk for 30 min (or overnight). Grate the apple into it, stir in the yogurt and honey, top with chopped almonds.'],
['Scrambled eggs on toast','🍳','breakfast quick protein veg',1,10,[['Egg',165],['Whole wheat bread',80],['Butter',5],['Tomato',120]],'Whisk 3 eggs with salt. Melt the butter on low heat, stir the eggs slowly until just set. Serve on toasted bread with sliced tomato.'],
['Avocado egg toast','🥑','breakfast quick veg',1,10,[['Whole wheat bread',80],['Avocado',75],['Egg',110],['Tomato',60]],'Toast the bread, mash the avocado on it with salt, pepper and lemon. Top with 2 fried or poached eggs and tomato.'],
['Protein pancakes','🥞','breakfast protein veg',1,15,[['Oats',50],['Egg',110],['Banana',120],['Whey protein powder',30],['Milk 1.5 %',50]],'Blend everything into a batter. Fry small pancakes in a non-stick pan, 1–2 min per side.'],
['Greek yogurt bowl','🍓','breakfast snack quick veg',1,3,[['Greek yogurt 0 %',250],['Granola',40],['Strawberries',100],['Honey',10]],'Yogurt in a bowl, granola and berries on top, a little honey.'],
['Veggie omelette','🍳','breakfast quick protein veg',1,10,[['Egg',165],['Mushrooms',80],['Spinach',50],['Gouda',25],['Butter',5]],'Fry the mushrooms in butter, add the spinach until it wilts. Pour in 3 whisked eggs, cheese on top, fold when set.'],
['Quark berry bowl','🫐','snack protein quick veg',1,3,[['Low-fat quark',250],['Raspberries',125],['Almonds',20],['Honey',10]],'Stir the quark smooth with a splash of water, top with berries, almonds and honey.'],
['Banana peanut shake','🥤','snack protein quick veg',1,3,[['Milk 1.5 %',300],['Banana',120],['Whey protein powder',30],['Peanut butter',16],['Oats',30]],'Blend everything with a few ice cubes.'],
['Ham & cheese toastie','🥪','snack quick',1,5,[['Toast bread',50],['Ham',40],['Gouda',25],['Butter',5]],'Ham and cheese between 2 slices of toast, butter outside, toast in a pan or sandwich maker until golden.'],
['Cottage cheese rice cakes','🍘','snack quick protein veg',1,3,[['Rice cakes',27],['Cottage cheese',100],['Tomato',60]],'Spread cottage cheese on 3 rice cakes, top with tomato, salt and pepper.'],
['Hummus veggie plate','🥕','snack quick veg',1,5,[['Hummus',100],['Carrot',140],['Cucumber',150],['Bell pepper',150],['Whole wheat bread',40]],'Cut the vegetables into sticks, serve with hummus and bread.'],
['Energy balls','🟤','snack prep veg',8,15,[['Oats',100],['Dates',150],['Peanut butter',64],['Cocoa powder',15],['Whey protein powder',30]],'Blend the dates, mix with everything else into a dough (a splash of water if dry). Roll 8 balls, keep in the fridge.'],
['Protein mug cake','🧁','snack protein quick veg',1,5,[['Whey protein powder',30],['Oats',30],['Egg',55],['Cocoa powder',10],['Milk 1.5 %',50]],'Mix everything in a big mug, microwave 60–90 s until it rises.'],
['Chicken, rice & broccoli','🍱','prep protein',4,30,[['Chicken breast (raw)',600],['Rice (dry)',300],['Broccoli',600],['Olive oil',26],['Soy sauce',30]],'Cook the rice. Dice and fry the chicken in oil, season. Steam the broccoli 5 min. Split into 4 boxes, soy sauce on top. Keeps 4 days.'],
['Spaghetti bolognese','🍝','prep',4,40,[['Pasta (dry)',400],['Ground beef (raw)',500],['Onion',110],['Garlic',10],['Canned tomatoes',800],['Olive oil',13],['Parmesan',40]],'Fry onion and garlic in oil, add the beef until brown. Add tomatoes, salt, oregano, simmer 20 min. Cook the pasta, serve with parmesan.'],
['Chili con carne','🌶️','prep protein',4,45,[['Ground beef (raw)',500],['Kidney beans (cooked)',480],['Canned tomatoes',800],['Onion',110],['Bell pepper',150],['Sweet corn',140],['Rice (dry)',300],['Olive oil',13]],'Fry onion and beef, add pepper, chili, cumin. Add tomatoes, beans, corn, simmer 25 min. Serve with rice.'],
['Chicken curry','🍛','prep protein',4,35,[['Chicken breast (raw)',600],['Coconut milk',400],['Onion',110],['Canned tomatoes',200],['Spinach',200],['Rice (dry)',300],['Olive oil',13]],'Fry onion and curry paste/powder, add the diced chicken. Add tomatoes and coconut milk, simmer 15 min, stir in spinach. Serve with rice.'],
['Red lentil dal','🍲','prep veg',4,35,[['Red lentils (dry)',300],['Coconut milk',200],['Canned tomatoes',400],['Onion',110],['Garlic',10],['Spinach',200],['Rice (dry)',240],['Olive oil',13]],'Fry onion, garlic, curry and cumin. Add rinsed lentils, tomatoes, coconut milk and 600 ml water, simmer 20 min. Stir in spinach. With rice.'],
['Salmon & sweet potato','🐟','protein',1,30,[['Salmon (raw)',150],['Sweet potato',250],['Green beans',150],['Olive oil',8],['Lemon',30]],'Cut the sweet potato in wedges, oil and salt, bake 25 min at 200 °C. Add the salmon for the last 12 min. Boil the beans 6 min. Lemon on top.'],
['Tuna pasta salad','🥗','prep protein quick',2,15,[['Pasta (dry)',160],['Tuna in water',260],['Sweet corn',140],['Cucumber',150],['Tomato',120],['Greek yogurt 10 %',100]],'Cook and cool the pasta. Mix with tuna, corn, diced cucumber and tomato. Yogurt, lemon, salt and pepper as dressing.'],
['Chicken wrap','🌯','quick protein',1,15,[['Tortilla wrap',120],['Chicken breast (raw)',150],['Mixed salad (no dressing)',50],['Tomato',60],['Bell pepper',75],['Cream cheese',30]],'Fry the chicken in strips, season. Spread cream cheese on 2 wraps, fill with salad, tomato, pepper and chicken, roll up.'],
['Beef burrito bowl','🌮','protein',2,25,[['Ground beef (raw)',250],['Rice (dry)',150],['Kidney beans (cooked)',240],['Sweet corn',140],['Tomato',120],['Avocado',75],['Greek yogurt 0 %',60]],'Cook the rice. Fry the beef with taco spices, add the beans. Bowl: rice, beef, corn, tomato, avocado, yogurt as sour cream.'],
['Egg fried rice','🍚','quick',2,15,[['Rice (dry)',150],['Egg',165],['Peas',150],['Carrot',70],['Ham',80],['Soy sauce',30],['Olive oil',13]],'Best with cold cooked rice. Fry diced carrot, ham and peas, push aside, scramble the eggs, add the rice and soy sauce, fry hot 3 min.'],
['Shrimp stir-fry noodles','🍜','quick protein',2,20,[['Egg noodles (dry)',160],['Shrimp (cooked)',300],['Bell pepper',150],['Broccoli',200],['Soy sauce',30],['Olive oil',13]],'Cook the noodles. Stir-fry pepper and broccoli 4 min on high heat, add shrimp, noodles, soy sauce (+ garlic, ginger), 2 more min.'],
['Pesto chicken pasta','🍝','protein',2,20,[['Pasta (dry)',200],['Chicken breast (raw)',250],['Pesto',50],['Tomato',150],['Parmesan',20]],'Cook the pasta. Fry the chicken pieces. Mix pasta, chicken, pesto and halved cherry tomatoes, parmesan on top.'],
['Greek salad with chicken','🥗','quick protein',1,15,[['Chicken breast (raw)',150],['Mixed salad (no dressing)',100],['Cucumber',150],['Tomato',120],['Feta',50],['Olive oil',10]],'Grill or fry the chicken. Salad, cucumber and tomato in a bowl, feta crumbled on top, olive oil, oregano, salt.'],
['Tofu stir-fry with rice','🥢','veg',2,25,[['Tofu',300],['Rice (dry)',150],['Broccoli',200],['Bell pepper',150],['Soy sauce',30],['Olive oil',13]],'Cook the rice. Press and cube the tofu, fry until crispy. Add vegetables 4 min, then soy sauce. Serve on rice.'],
['Baked potato & cottage cheese','🥔','veg protein',1,50,[['Potatoes (raw)',350],['Cottage cheese',200],['Tomato',60]],'Bake the potato 45 min at 200 °C (or 8 min microwave). Cut open, fill with cottage cheese, tomato, chives, salt.'],
['Homemade pizza','🍕','',2,40,[['Flour',250],['Olive oil',13],['Canned tomatoes',200],['Mozzarella',125],['Ham',80],['Mushrooms',80]],'Dough: flour, 150 ml warm water, yeast, salt, oil; rest 1 h. Roll out, tomatoes, toppings, mozzarella. 10–12 min at 250 °C.'],
['Steak, potatoes & beans','🥩','protein',1,30,[['Beef steak (cooked)',200],['Potatoes (raw)',300],['Green beans',150],['Butter',10]],'Boil the potatoes 20 min. Sear the steak 2–3 min per side, rest 5 min. Beans 6 min, butter on top.'],
['Gnocchi tomato mozzarella','🍅','quick veg',2,20,[['Gnocchi',500],['Canned tomatoes',400],['Mozzarella',125],['Olive oil',13],['Garlic',5]],'Garlic in oil, add tomatoes, simmer 8 min. Add the gnocchi, mozzarella on top, 8 min under the grill or lid on.'],
['Quinoa chickpea bowl','🥙','prep veg',2,20,[['Quinoa (dry)',150],['Chickpeas (cooked)',240],['Cucumber',150],['Tomato',120],['Feta',60],['Olive oil',13],['Lemon',30]],'Cook the quinoa 12 min, let it cool. Mix with chickpeas, diced cucumber and tomato, feta, olive oil, lemon, salt.'],
['Couscous chicken salad','🥗','prep protein',2,20,[['Couscous (dry)',150],['Chicken breast (raw)',250],['Cucumber',150],['Bell pepper',150],['Feta',60],['Olive oil',13],['Lemon',30]],'Pour boiling water over the couscous, cover 5 min. Fry the chicken. Mix all with diced vegetables, feta, oil and lemon.'],
['Salmon poke bowl','🍣','protein',1,20,[['Salmon (raw)',120],['Rice (dry)',80],['Avocado',75],['Cucumber',75],['Sweet corn',50],['Soy sauce',15]],'Cook the rice. Cube very fresh (sushi grade) salmon, marinate in soy sauce. Bowl: rice, salmon, avocado, cucumber, corn, sesame.'],
['Fish sticks, potatoes & peas','🐠','quick',1,25,[['Fish sticks',150],['Potatoes (raw)',300],['Peas',100],['Butter',5]],'Boil the potatoes 20 min, bake the fish sticks as on the pack, peas 4 min with butter.'],
['Chicken sheet pan','🍗','prep protein',2,40,[['Chicken breast (raw)',300],['Potatoes (raw)',400],['Zucchini',200],['Bell pepper',150],['Olive oil',20]],'Cut everything in pieces, mix with oil, paprika, salt. One tray, 30–35 min at 200 °C.'],
['Älplermagronen','🧀','veg',4,35,[['Pasta (dry)',300],['Potatoes (raw)',300],['Gruyère',150],['Cream 35 %',150],['Onion',110],['Butter',15]],'Boil diced potatoes, add the pasta when half done. Drain, layer with cheese and cream, 10 min in the oven. Onion rings fried in butter on top.'],
['Rösti with fried egg','🥔','veg quick',1,20,[['Rösti',250],['Fried egg',100]],'Fry the rösti golden on both sides, 2 fried eggs on top.'],
];
function recipeCalc(r){
  const [name, em, tags, serves, mins, ing, steps]=r; let w=0; const t={kcal:0,p:0,c:0,f:0}, miss=[];
  for(const [n,g] of ing){ const d=FOOD_DB.find(x=>x[0]===n); if(!d){ miss.push(n); continue; } w+=g; t.kcal+=d[2]*g/100; t.p+=d[3]*g/100; t.c+=d[4]*g/100; t.f+=d[5]*g/100; }
  return {name, em, tags:tags.split(' ').filter(Boolean), serves, mins, ing, steps, w, total:t, miss,
    per:{kcal:t.kcal/serves, p:t.p/serves, c:t.c/serves, f:t.f/serves}};
}
var recipeTag='all', recipeQ='', recipeOnline=null, recipeOpenIdx=null, recipeServes=1; // recipeOnline: null | 'busy' | [meals] | 'error: …'
function recipeList(){
  const left = (()=>{ const t=foodTarget(iso()), s=foodSum(foodEntries(iso())); return t? {kcal:t.kcal-s.kcal, p:t.p-s.p} : null; })();
  let l=RECIPES.map((r,i)=>({...recipeCalc(r), i}));
  if(recipeQ.trim()){ const qs=foodNorm(recipeQ).split(/\s+/).filter(Boolean);
    l=l.filter(r=>{ const ws=foodNorm(r.name+' '+r.tags.join(' ')+' '+r.ing.map(x=>x[0]).join(' ')).split(/\s+/); return qs.every(q=>ws.some(w=>w.startsWith(q))); }); }
  if(recipeTag==='fit'){ if(left){ l=l.filter(r=>r.per.kcal<=left.kcal+50); l.sort((a,b)=>(b.per.p/b.per.kcal)-(a.per.p/a.per.kcal)); } }
  else if(recipeTag!=='all') l=l.filter(r=>r.tags.includes(recipeTag));
  return {l, left};
}
function recipeListHtml(){
  const {l}=recipeList();
  return `<div class="card" style="padding:4px 16px">${l.map(r=>`<div class="list-item" data-act="recipeOpen" data-v="${r.i}" style="cursor:pointer"><span class="rem">${r.em}</span><div style="flex:1;min-width:0"><b class="ell">${esc(r.name)}</b>
      <div class="small muted">${fmtK(r.per.kcal)} kcal · P ${r0(r.per.p)} · C ${r0(r.per.c)} · F ${r0(r.per.f)} · ${r.mins} min${r.serves>1?` · ${r.serves} servings`:''}</div></div><span class="muted">›</span></div>`).join('') || '<div class="empty">No recipe matches.</div>'}</div>`;
}
function viewRecipes(){
  const {left}=recipeList(), on=recipeOnline;
  const online = Array.isArray(on)? (on.length? on.map((m,i)=>`<div class="list-item" data-act="recipeWeb" data-v="${i}" style="cursor:pointer">${m.strMealThumb?`<img class="fthumb" src="${esc(m.strMealThumb)}/preview" alt="" loading="lazy">`:''}<div style="flex:1;min-width:0"><b class="ell">${esc(m.strMeal)}</b><div class="small muted">${esc([m.strArea,m.strCategory].filter(Boolean).join(' · '))} · TheMealDB</div></div><span class="muted">›</span></div>`).join('') : '<div class="small muted" style="padding:10px 0">Nothing found online (it searches English names, e.g. “chicken”).</div>')
    : typeof on==='string' && on.startsWith('error')? `<div class="small err" style="padding:10px 0">${esc(on.slice(7))}</div>` : '';
  return `<div class="row between" style="margin-bottom:6px"><button class="link" data-act="foodBack">‹ Food</button></div>
    <h1 style="margin-top:4px">Recipes</h1>
    <input id="recipeQ" type="search" placeholder="🔍 Search recipes or ingredients" value="${esc(recipeQ)}" autocomplete="off">
    <div class="chips" style="margin:10px 0">${RECIPE_TAGS.map(([k,lb])=>`<button class="chip ${recipeTag===k?'on':''}" data-act="recipeTag" data-v="${k}">${lb}</button>`).join('')}</div>
    ${recipeTag==='fit'? `<p class="small muted" style="margin-top:0">${left? `Left today: ${fmtK(left.kcal)} kcal · P ${r0(left.p)} g. Recipes that fit, most protein per kcal first.` : 'Set your goal first (Food → 🎯).'}</p>` : ''}
    <div id="recipeList">${recipeListHtml()}</div>
    <h2 style="margin-top:16px">More recipes online</h2>
    <div class="card" style="padding:4px 16px">${online}<div class="row" style="padding:10px 0;gap:6px">
      <button class="small" style="flex:1" data-act="recipeSearchWeb" ${on==='busy'?'disabled':''}>${on==='busy'? 'Searching…' : `🌐 Search${recipeQ.trim()? ` “${esc(recipeQ.trim().slice(0,20))}”` : ''} on TheMealDB`}</button>
      <button class="small" data-act="recipeRandom" ${on==='busy'?'disabled':''}>🎲 Surprise me</button></div></div>
    <button class="big" style="margin-top:4px" data-act="foodAsk" data-v="A recipe that fits my macros for the rest of today">🧑‍🍳 Ask coach for a recipe that fits</button>`;
}
function recipeSheet(i){
  const r=recipeCalc(RECIPES[i]), k=recipeServes/r.serves;
  return `<h2>${r.em} ${esc(r.name)}</h2>
    <div class="card" style="text-align:center"><b>${fmtK(r.per.kcal)} kcal</b> per serving<div class="small muted">P ${r0(r.per.p)} g · C ${r0(r.per.c)} g · F ${r0(r.per.f)} g · ${r.mins} min</div></div>
    <div class="row between"><h3 style="margin:0">Ingredients</h3><div class="row" style="gap:6px"><button class="icon small" data-act="recipeServ" data-v="-1">−</button><b>${recipeServes} serving${recipeServes>1?'s':''}</b><button class="icon small" data-act="recipeServ" data-v="1">＋</button></div></div>
    <div class="card" style="padding:4px 16px;margin-top:8px">${r.ing.map(([n,g])=>`<div class="list-item" style="padding:7px 0"><span style="flex:1">${esc(n.replace(/ \((raw|dry|cooked)\)$/,''))}</span><b class="small">${r0(g*k)} ${(FOOD_DB.find(x=>x[0]===n)||[])[8]||'g'}</b></div>`).join('')}</div>
    <p class="small muted" style="margin:-4px 0 10px">Raw / dry weights. Salt, pepper and spices are not counted.</p>
    <h3>How to</h3><p style="margin-top:0">${esc(r.steps)}</p>
    <button class="primary big" data-act="recipeLog" data-v="${i}">＋ Log 1 serving</button>
    <button class="ghost big" style="margin-top:8px" data-act="closeModal">Close</button>`;
}
function recipeLog(i){
  const r=recipeCalc(RECIPES[i]), g=Math.round(r.w/r.serves);
  const it={name:r.name, g, per100:{kcal:r1(r.total.kcal/r.w*100), p:r1(r.total.p/r.w*100), c:r1(r.total.c/r.w*100), f:r1(r.total.f/r.w*100)}, portion:{l:'1 serving', g}};
  frCalc(it); frOpen({meal:foodMealNow(), src:'recipe', items:[it], note:''});
}
async function recipeWeb(path){
  recipeOnline='busy'; render();
  const ctl=new AbortController(), tm=setTimeout(()=>ctl.abort(), 15000);
  try{ const d=await (await fetch('https://www.themealdb.com/api/json/v1/1/'+path, {signal:ctl.signal})).json(); recipeOnline=d.meals||[]; }
  catch(e){ recipeOnline='error: '+(e.name==='AbortError'? 'TheMealDB did not answer, try again' : 'No connection to TheMealDB'); }
  finally{ clearTimeout(tm); }
  if(VIEW==='food' && foodSub==='recipes') render();
}
const webIng = m => [...Array(20)].map((_,i)=>[String(m['strIngredient'+(i+1)]||'').trim(), String(m['strMeasure'+(i+1)]||'').trim()]).filter(x=>x[0]);
function recipeWebSheet(i){
  const m=recipeOnline[i], ing=webIng(m);
  return `<h2>${esc(m.strMeal)}</h2>${m.strMealThumb?`<img class="fthumb big" src="${esc(m.strMealThumb)}" alt="">`:''}
    <p class="small muted" style="margin-top:0">${esc([m.strArea,m.strCategory].filter(Boolean).join(' · '))} · from TheMealDB (no nutrition data there: your coach calculates it)</p>
    <h3>Ingredients</h3><div class="card" style="padding:4px 16px">${ing.map(([n,q])=>`<div class="list-item" style="padding:7px 0"><span style="flex:1">${esc(n)}</span><span class="small muted">${esc(q)}</span></div>`).join('')}</div>
    <h3>How to</h3><div class="small" style="white-space:pre-line">${esc(m.strInstructions||'')}</div>
    ${m.strYoutube? `<p><a href="${esc(m.strYoutube)}" target="_blank" rel="noopener">▶ Video</a></p>` : ''}
    <button class="primary big" style="margin-top:12px" data-act="recipeWebLog" data-v="${i}">✨ Coach: calculate & log 1 serving</button>
    <button class="ghost big" style="margin-top:8px" data-act="closeModal">Close</button>`;
}
function foodAddSheet(meal){
  scanMeal=meal==='scan'? foodMealNow() : meal;
  return `<h2>${meal==='scan'? '📷 Scan' : 'Add to'} ${MEALS.find(m=>m[0]===scanMeal)[1]}</h2>
    <div class="seg">${MEALS.map(([k,l])=>`<button class="${scanMeal===k?'on':''}" data-act="foodMeal" data-v="${k}">${l}</button>`).join('')}</div>
    ${meal==='scan'? '' : `<input id="foodQ" type="search" placeholder="🔍 Search food, e.g. butter croissant" value="${esc(foodQ)}" autocomplete="off">`}
    <div id="foodRes">${meal==='scan'? '' : foodResHtml()}</div>
    <div class="card" style="margin-top:12px"><b>📷 Photo or screenshot</b><p class="small muted" style="margin:2px 0 8px">Your plate, a snack, a menu – or the nutrition label on the back of a package. Your coach reads it and you check the numbers before it is saved.</p>
      <input id="scanHint" placeholder="Optional: what / how much (e.g. “half of it”, “250 g”)" value="${esc(scanHint)}">
      <button class="primary big" style="margin-top:8px" data-act="scanPick">📷 Take or choose a photo</button></div>
    <button class="big" data-act="foodManual">✍️ Enter manually</button>`;
}
function foodRecentHtml(){
  const rec=foodRecent();
  return rec.length? `<h3 style="margin-top:14px">Recent</h3><div class="card" style="padding:4px 16px">${rec.map(e=>`<div class="list-item" data-act="foodRecent" data-v="${e.id}" style="cursor:pointer;padding:9px 0"><div style="flex:1;min-width:0"><span class="ell">${esc(e.name)}</span><span class="small muted">${e.g?`${r0(e.g)} ${e.unit||'g'} · `:''}${fmtK(e.kcal)} kcal · P ${r0(e.p)}</span></div><span style="color:var(--accent);font-weight:700">＋</span></div>`).join('')}</div>` : '';
}
const foodFind = id => { for(const d of Object.keys(S.food.log)){ const e=foodEntries(d).find(x=>x.id===id); if(e) return [d,e]; } return []; };
function frItem(e){ const it={name:e.name||'', g:e.g||'', kcal:e.kcal||0, p:e.p||0, c:e.c||0, f:e.f||0}; if(e.per100) it.per100={...e.per100};
  if(e.portion) it.portion={...e.portion}; if(e.unit) it.unit=e.unit; return it; }
function frOpen(o){ fr=Object.assign({date:foodDay, meal:scanMeal, items:[], src:'manual'}, o); openModal(frHtml()); }
function frCalc(it){ if(!it.per100) return; const k=num(it.g)/100; for(const x of ['kcal','p','c','f']) it[x]=r1(num(it.per100[x])*k); }
function frItemHtml(it, i){
  const one=fr.items.length===1, del=one? '' : `<button class="link" style="color:var(--bad)" data-act="frDel" data-v="${i}">Remove</button>`;
  const field=(k,l,v,extra='')=>`<div><label class="f">${l}</label><input inputmode="decimal" data-fr="${k}" data-i="${i}" value="${esc(v)}"${extra}></div>`;
  const per = it.per100? `<div class="small muted" style="margin-top:8px">Per 100 ${it.unit||'g'}</div><div class="grid2 f4">${field('per.kcal','kcal',it.per100.kcal)}${field('per.p','Protein',it.per100.p)}${field('per.c','Carbs',it.per100.c)}${field('per.f','Fat',it.per100.f)}</div>
      <div class="ftot small" id="frt-${i}">${frTot(it)}</div>` : `<div class="grid2 f4">${field('kcal','kcal',r0(it.kcal))}${field('p','Protein g',r1(it.p))}${field('c','Carbs g',r1(it.c))}${field('f','Fat g',r1(it.f))}</div>`;
  const pct = it.portion && it.portion.g>0? Math.round(num(it.g)/it.portion.g*100) : null;
  const slider = pct==null? '' : `<div class="fpct"><div class="row between small"><span class="muted">Portion size · average = ${esc(it.portion.l)}${/\d\s*(g|ml)\b/i.test(it.portion.l)?'':` (${r0(it.portion.g)} ${it.unit||'g'})`}</span><b id="frp-${i}">${pct} %</b></div>
    <input type="range" min="25" max="200" step="5" data-fr="pct" data-i="${i}" value="${Math.min(200, Math.max(25, pct))}">
    <div class="row between small muted"><span>25 %</span><span>smaller · bigger</span><span>200 %</span></div></div>`;
  return `<div class="card fritem"><div class="row between"><b class="small muted">${one? '' : 'Item '+(i+1)}</b>${del}</div>
    <input data-fr="name" data-i="${i}" value="${esc(it.name)}" placeholder="What did you eat?">${slider}
    <div style="margin-top:8px"><label class="f" style="margin-top:0">Amount (${it.unit||'g'})</label><input inputmode="decimal" data-fr="g" data-i="${i}" value="${esc(it.g)}" placeholder="optional"></div>${per}</div>`;
}
// new amount: label/search items are computed per 100 g, others scale with the grams; the slider follows
function frSetG(i, val){
  const it=fr.items[i], old=num(it.g), nw=num(val); it.g=val;
  if(it.per100) frCalc(it);
  else if(old>0 && nw>0){ const f=nw/old; for(const x of ['kcal','p','c','f']){ it[x]=r1(num(it[x])*f); const el=$(`[data-fr="${x}"][data-i="${i}"]`); if(el) el.value=x==='kcal'? r0(it[x]) : it[x]; } }
  if(it.portion && it.portion.g>0){ const p=Math.round(nw/it.portion.g*100), lb=$('#frp-'+i), sl=$(`[data-fr="pct"][data-i="${i}"]`);
    if(lb) lb.textContent=p+' %'; if(sl && document.activeElement!==sl) sl.value=Math.min(200, Math.max(25, p)); }
}
const frTot = it => `= ${fmtK(it.kcal)} kcal · P ${r1(it.p)} · C ${r1(it.c)} · F ${r1(it.f)} g`;
function frHtml(){
  const s=foodSum(fr.items), editing=!!fr.editId;
  const conf = fr.confidence? ` · confidence: ${esc(fr.confidence)}` : '';
  return `<h2>${editing? 'Edit' : fr.scanId? 'Is this right?' : 'Add food'}</h2>
    ${fr.scanId? `<p class="small muted" style="margin-top:0">${fr.thumb?`<img class="fthumb big" src="${fr.thumb}" alt="">`:''}${esc(fr.note||'')}${conf}. Check the numbers, then save.</p>` : ''}
    <div class="row" style="gap:6px"><select data-fr="meal" style="flex:1">${MEALS.map(([k,l])=>`<option value="${k}" ${fr.meal===k?'selected':''}>${l}</option>`).join('')}</select>
      <input type="date" data-fr="date" value="${fr.date}" style="flex:1"></div>
    <div style="margin-top:10px">${fr.items.map(frItemHtml).join('')}</div>
    ${editing? '' : '<button class="link" data-act="frAddItem">＋ Another item</button>'}
    <div class="card" style="margin-top:8px;text-align:center"><b id="frSum">${fmtK(s.kcal)} kcal · P ${r0(s.p)} · C ${r0(s.c)} · F ${r0(s.f)}</b></div>
    <button class="primary big" data-act="frSave">${fr.scanId? 'Looks right ✓ Save' : 'Save'}</button>
    ${editing? '<button class="danger big" style="margin-top:8px" data-act="frRemove">Delete</button>' : ''}
    <button class="ghost big" style="margin-top:8px" data-act="closeModal">Cancel</button>`;
}
function frInput(t){
  const k=t.dataset.fr;
  if(k==='meal' || k==='date'){ fr[k]=t.value; return; }
  const it=fr.items[+t.dataset.i]; if(!it) return;
  if(k==='name'){ it.name=t.value; return; }
  if(k.startsWith('per.')){ it.per100[k.slice(4)]=t.value; frCalc(it); }
  else if(k==='g') frSetG(+t.dataset.i, t.value);
  else if(k==='pct'){ const g=r0(it.portion.g*num(t.value)/100); frSetG(+t.dataset.i, g); const el=$(`[data-fr="g"][data-i="${t.dataset.i}"]`); if(el) el.value=g; }
  else it[k]=t.value;
  const tot=$('#frt-'+t.dataset.i); if(tot) tot.textContent=frTot(it);
  const s=foodSum(fr.items), el=$('#frSum'); if(el) el.textContent=`${fmtK(s.kcal)} kcal · P ${r0(s.p)} · C ${r0(s.c)} · F ${r0(s.f)}`;
}
function frSave(){
  const items=fr.items.filter(it=>String(it.name).trim() || num(it.kcal));
  if(!items.length){ toast('Enter what you ate'); return; }
  if(items.some(it=>!String(it.name).trim())){ toast('Every item needs a name'); return; }
  const mk=it=>{ const e={id:uid(), meal:fr.meal, name:String(it.name).trim(), g:num(it.g)||0, kcal:r0(it.kcal), p:r1(it.p), c:r1(it.c), f:r1(it.f), src:fr.src, at:Date.now()};
    if(it.per100) e.per100={kcal:num(it.per100.kcal), p:num(it.per100.p), c:num(it.per100.c), f:num(it.per100.f)};
    if(it.portion) e.portion={l:it.portion.l, g:num(it.portion.g)}; if(it.unit) e.unit=it.unit;
    if(fr.photo) e.photo=fr.photo; return e; };
  if(fr.editId){ const [d0]=foodFind(fr.editId); if(d0) S.food.log[d0]=foodEntries(d0).filter(x=>x.id!==fr.editId);
    const e=mk(items[0]); e.id=fr.editId; (S.food.log[fr.date]=S.food.log[fr.date]||[]).push(e); }
  else (S.food.log[fr.date]=S.food.log[fr.date]||[]).push(...items.map(mk));
  if(fr.scanId){ const sc=(C.scans||[]).find(x=>x.id===fr.scanId); if(sc){ sc.status='saved'; sc.saved=Date.now(); cSave(); } }
  const s=foodSum(items); foodDay=fr.date; if(foodSub==='recipes') foodSub=null; save(); fr=null; closeModal(); render();
  toast(`Saved: ${fmtK(s.kcal)} kcal · P ${r0(s.p)} g`);
}

/* ---- scan: photo → PC coach (Claude Code reads the image) → JSON → the form above ---- */
function scanTitle(r){ return !r? '' : r.type==='label'? (r.name||'Nutrition label') : (r.title || (r.items||[]).map(i=>i.name).join(', ') || 'Meal'); }
function shrink(file, max, q){
  return new Promise((res, rej)=>{
    const img=new Image(), u=URL.createObjectURL(file);
    img.onload=()=>{ const k=Math.min(1, max/Math.max(img.width, img.height)), cv=document.createElement('canvas');
      cv.width=Math.round(img.width*k); cv.height=Math.round(img.height*k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(u); res(cv.toDataURL('image/jpeg', q)); };
    img.onerror=()=>{ URL.revokeObjectURL(u); rej(new Error('This image can’t be read')); };
    img.src=u; });
}
function scanPrompt(name, hint){
  return `Look at the image food/${name} (use Read). It is a photo or screenshot of food (meal, plate, snack, drink, menu) or of a nutrition label / back of a package.
${hint? `The user says: "${hint}"` : 'The user added no note.'}
Answer with ONLY one JSON object, no other text, no code fence:
- Food: {"type":"meal","title":"short name of the meal","items":[{"name":"...","g":grams eaten,"kcal":0,"p":protein g,"c":carbs g,"f":fat g}],"confidence":"low|medium|high","note":"one short sentence: what you assumed (portion, oil, sauce)"}
  Estimate realistic portions from the plate, cutlery and packaging. One item per component (e.g. rice, chicken, sauce). If the user gave an amount, use it.
- Nutrition label: {"type":"label","name":"product name if visible","unit":"g" or "ml","per100":{"kcal":0,"p":0,"c":0,"f":0},"serving":grams of one serving or of the package if shown, else null,"note":"short"}
  Use the per 100 g / 100 ml column; if only per serving is shown, convert it to per 100. kcal, not kJ.
- Neither: {"type":"none","note":"what you see"}
Numbers without units. Use the user's language for names.`;
}
/* Scans stay until you delete them (C.scans, newest first); the photo itself is kept in IndexedDB ('gym.files'),
   so a scan survives a restart and can be sent again (Rescan). sc.job = the job of the latest try. */
const IDB = {
  db:null,
  open(){ return this.db || (this.db = new Promise((res, rej)=>{ const r=indexedDB.open('gym.files', 1);
    r.onupgradeneeded=()=>r.result.createObjectStore('img'); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); })); },
  async run(mode, fn){ const db=await this.open(); return new Promise((res, rej)=>{ const t=db.transaction('img', mode), q=fn(t.objectStore('img'));
    t.oncomplete=()=>res(q && q.result); t.onerror=()=>rej(t.error); }); },
  put(k, v){ return this.run('readwrite', st=>st.put(v, k)); },
  get(k){ return this.run('readonly', st=>st.get(k)); },
  del(k){ return this.run('readwrite', st=>st.delete(k)); },
};
const scanList = () => (C.scans||[]).filter(x=>x.status!=='gone');
function scanAdd(sc){
  C.scans=[sc, ...(C.scans||[]).filter(x=>x.status!=='gone')];
  for(const old of C.scans.splice(200)) IDB.del(old.id).catch(()=>{}); // keep the newest 200
  cSave();
  if(navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});
}
async function scanStart(file){
  if(!wOn()){ toast('Set the server address and key first (Settings → Home-screen buttons)'); return; }
  let big, preview, thumb;
  try{ big=await shrink(file, 1280, 0.82); preview=await shrink(file, 480, 0.7); thumb=await shrink(file, 120, 0.6); }catch(e){ toast(e.message); return; }
  const id=uid(), sc={id, kind:'photo', at:Date.now(), date:foodDay, meal:scanMeal, hint:scanHint.trim(), thumb, photo:`${iso()}_${id}.jpg`, status:'pending'};
  try{ await IDB.put(id, {big, preview}); }catch(e){ sc.big=big; } // no IndexedDB: keep it with the scan
  scanAdd(sc); scanHint=''; closeModal(); foodSub=null; if(VIEW!=='food') VIEW='food'; render();
  scanSend(sc, big);
}
async function scanSend(sc, big){
  sc.job=uid(); sc.status='pending'; delete sc.error; delete sc.result; sc.tries=(sc.tries||0)+1; cSave();
  try{
    let job;
    if(sc.kind==='text') job={id:sc.job, kind:'scan', prompt:sc.prompt, model:SCAN_MODEL, effort:'low'};
    else { if(!big){ const f=await IDB.get(sc.id).catch(()=>null); big=(f && f.big) || sc.big || sc.thumb; }
      if(!big) throw new Error('The photo of this scan is not stored any more');
      job={id:sc.job, kind:'scan', prompt:scanPrompt(sc.photo, sc.hint), model:SCAN_MODEL, effort:'medium', images:{[sc.photo]:big.split(',')[1]}}; }
    const r=await (await wApi('/coach/send', {job})).json();
    if(!r.ok) throw new Error(r.error==='offline'? 'Your PC is offline. Start the coach bridge on the PC, then tap Retry.' : r.error||'failed');
    const jid=sc.job; jobPoll(jid, j=>scanUpdate(sc.id, jid, j));
  }catch(e){ scanUpdate(sc.id, sc.job, {done:true, error:e.message}); }
}
function scanRetry(id){
  const sc=(C.scans||[]).find(x=>x.id===id); if(!sc) return;
  if(!wOn()){ toast('Set the server address and key first (Settings → Home-screen buttons)'); return; }
  scanSend(sc); render();
}
async function scanDelete(id){
  if(!confirm('Delete this scan and its photo? (Food you logged from it stays.)')) return;
  C.scans=(C.scans||[]).filter(x=>x.id!==id); cSave(); IDB.del(id).catch(()=>{}); render();
}
function scanCardHtml(x){
  const st=x.status, when=`${foodDayLabel(iso(new Date(x.at)))} ${fmtTime(x.at)}`;
  const title = st==='pending'? (x.kind==='text'||x.query? `Looking up “${esc(x.query)}”…` : 'Analysing your photo…')
    : st==='ready'||st==='saved'? esc(scanTitle(x.result)) : x.kind==='text'||x.query? `“${esc(x.query)}” failed` : 'Scan failed';
  const sub = st==='pending'? (x.kind==='text'||x.query? 'Your coach is estimating an average portion (PC)' : 'Your coach is looking at it (PC)')
    : st==='ready'? `Ready – check and save · ${when}` : st==='saved'? `✓ Logged · ${when}` : esc(x.error||'');
  const btn = st==='ready'? `<button class="primary small" data-act="scanOpen" data-v="${x.id}">Check</button>`
    : st==='pending'? '<div class="cdots"><i></i><i></i><i></i></div>'
    : st==='error'? `<button class="small" data-act="scanRetry" data-v="${x.id}">↻ Retry</button>` : `<button class="small" data-act="scanOpen" data-v="${x.id}">Log again</button>`;
  return `<div class="list-item">${x.thumb?`<img class="fthumb" src="${x.thumb}" alt="">`:`<span class="rem">${x.kind==='text'||x.query?'✨':'📷'}</span>`}<div style="flex:1;min-width:0">
      <b class="ell">${title}</b><div class="small ${st==='error'?'err':'muted'} ell">${sub}</div></div>${btn}
      ${st!=='pending'? `<button class="icon ghost" data-act="scanMore" data-v="${x.id}">⋯</button>` : ''}</div>`;
}
function viewScans(){
  const l=scanList();
  return `<div class="row between" style="margin-bottom:6px"><button class="link" data-act="foodBack">‹ Food</button></div>
    <h1 style="margin-top:4px">Scans</h1><p class="small muted" style="margin-top:0">Photos and lookups stay here until you delete them. ⋯ = rescan or delete.</p>
    <div class="card" style="padding:4px 16px">${l.map(scanCardHtml).join('') || '<div class="empty">No scans yet.</div>'}</div>`;
}
function scanMoreSheet(id){
  const sc=(C.scans||[]).find(x=>x.id===id); if(!sc) return '';
  return `<h2>${esc(sc.result? scanTitle(sc.result) : sc.query || 'Scan')}</h2>
    <div id="scanPrev">${sc.thumb? `<img class="fthumb big" src="${sc.thumb}" alt="">` : ''}</div>
    <p class="small muted" style="margin-top:0">${new Date(sc.at).toLocaleString('de-CH')}${sc.hint && sc.kind!=='text'? ` · note: “${esc(sc.hint)}”` : ''}${sc.tries>1? ` · scanned ${sc.tries}×` : ''}</p>
    ${sc.result? `<button class="primary big" data-act="scanOpen" data-v="${id}">${sc.status==='saved'? 'Log again' : 'Check & save'}</button>` : ''}
    ${sc.kind!=='text'? `<label class="f">Note for the rescan (optional)</label><input id="rescanHint" value="${esc(sc.hint||'')}" placeholder="e.g. “only half”, “it was 300 g”">` : ''}
    <button class="big" style="margin-top:8px" data-act="scanRescan" data-v="${id}">↻ Rescan</button>
    <button class="danger big" style="margin-top:8px" data-act="scanDel" data-v="${id}">Delete scan</button>
    <button class="ghost big" style="margin-top:8px" data-act="closeModal">Close</button>`;
}
async function scanPreview(id){ // the bigger photo from IndexedDB, for the sheets
  try{ const f=await IDB.get(id); return (f && f.preview) || null; }catch(e){ return null; }
}
function scanParse(text){
  const m=String(text||'').match(/\{[\s\S]*\}/); if(!m) return null;
  try{ const r=JSON.parse(m[0]); return r && typeof r==='object'? r : null; }catch(e){ return null; }
}
function scanUpdate(id, job, j){
  const sc=(C.scans||[]).find(x=>x.id===id); if(!sc || !j.done || (sc.job||sc.id)!==job) return; // an older try of a rescanned photo
  if(j.error || j.stopped){ sc.status='error'; sc.error=j.error||'Stopped'; }
  else { const r=scanParse(j.text);
    if(r && (r.type==='meal' && (r.items||[]).length || r.type==='label' && r.per100)){ sc.status='ready'; sc.result=r; }
    else { sc.status='error'; sc.error = r && r.type==='none'? `No food found: ${r.note||''}` : 'Could not read the answer. Update the coach bridge on your PC (git pull) if this keeps happening.'; } }
  cSave();
  if(VIEW!=='food'){ if(sc.status==='ready') toast('Food scan ready – check it in the Food tab'); return; }
  if(sc.status==='ready' && !$('#modal').innerHTML) scanOpen(id); else if(!$('#modal').innerHTML) render();
}
async function scanOpen(id){
  const sc=(C.scans||[]).find(x=>x.id===id); if(!sc || !sc.result) return;
  const again=sc.status==='saved', prev=sc.kind==='text'? null : (await scanPreview(id)) || sc.thumb;
  const r=sc.result, base={date:again? foodDay : sc.date||foodDay, meal:again? foodMealNow() : sc.meal||foodMealNow(), scanId:sc.id, photo:sc.photo, thumb:prev, note:r.note||'', confidence:r.confidence};
  if(r.type==='label'){
    const g=num(r.serving)||100, it={name:r.name||'Product', g, unit:r.unit==='ml'?'ml':'g', per100:{kcal:num(r.per100.kcal), p:num(r.per100.p), c:num(r.per100.c), f:num(r.per100.f)}};
    if(sc.query || num(r.serving)) it.portion={l:String(r.portion||(sc.query? 'average portion' : '1 serving')), g};
    frCalc(it); frOpen({...base, src:sc.query? 'estimate' : 'label', items:[it], note:(r.note? r.note.replace(/\.$/,'')+'. ' : '')+(sc.query? 'Slide the portion if yours was smaller or bigger' : 'Enter how much you ate')});
  } else frOpen({...base, src:'scan', items:r.items.map(i=>{ const g=r0(i.g); return {name:String(i.name||''), g:g||'', kcal:r0(i.kcal), p:r1(i.p), c:r1(i.c), f:r1(i.f), ...(g>0? {portion:{l:'as estimated', g}} : {})}; })});
}
function scanResume(){ (C.scans||[]).forEach(x=>{ if(x.status==='pending'){ const jid=x.job||x.id; jobPoll(jid, j=>scanUpdate(x.id, jid, j)); } }); }

/* ================= shell ================= */
// deep link from the Life launcher: health/#food, #stats …
let VIEW = S.active ? 'workout' : ((location.hash.match(/^#(food|history|stats|coach|settings)$/)||[])[1] || 'today');
let statsRange = 'all', statsWk = null, histFilter='all', calMonth = iso().slice(0,7);
const ICONS = {
  today:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  workout:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/></svg>',
  history:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  stats:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  food:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-2.2 1-3.5 3.6-3.5 7 0 2 1 3 3.5 3"/></svg>',
  coach:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  settings:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
};
function renderTabs(){
  // no navigation while a workout runs: the workout is the only screen until it is saved or discarded
  const off = !S.profile.onboarded || !!S.active;
  document.body.classList.toggle('notabs', off);
  if(off){ $('#tabs').innerHTML=''; return; }
  const tabs = [['today','Today'],...(S.active?[['workout','Workout']]:[]),['history','History'],['stats','Stats'],['food','Food'],['coach','Coach'],['settings','Settings']];
  $('#tabs').innerHTML = tabs.map(([k,l])=>`<button data-act="tab" data-v="${k}" class="${VIEW===k?'on':''}">${ICONS[k]}${l}</button>`).join('');
}
function render(){
  if(S.active) VIEW='workout';
  else if(VIEW==='workout') VIEW='today';
  applyTheme(); renderTabs(); wakeSync();
  if(!S.profile.onboarded){ $('#app').innerHTML = viewOnboarding(); renderTimer(); return; }
  $('#app').innerHTML = updateBanner() + ({today:viewToday, workout:viewWorkout, history:viewHistory, stats:viewStats, coach:viewCoach, food:viewFood, settings:viewSettings}[VIEW]||viewToday)();
  if (VIEW==='stats') mountCharts();
  renderTimer(); tick(); growAll($('#app'));
  if (VIEW==='workout') afterWorkoutRender();
}
function go(v){ VIEW=v; window.scrollTo(0,0); render(); }
// Keep the screen on while a workout runs (Screen Wake Lock API, iOS 16.4+; in Home Screen apps reliable from iOS 18.4)
let wakeLock=null, wakeBusy=false;
function wakeSync(){
  const want = !!(S.active && S.settings.keepAwake && !document.hidden && navigator.wakeLock);
  if(want && !wakeLock && !wakeBusy){ wakeBusy=true;
    navigator.wakeLock.request('screen').then(l=>{ wakeLock=l; l.addEventListener('release',()=>{ wakeLock=null; }); }).catch(()=>{}).finally(()=>{ wakeBusy=false; }); }
  else if(!want && wakeLock){ wakeLock.release().catch(()=>{}); wakeLock=null; }
}
function toast(msg){ const t=document.createElement('div'); t.className='toast'; t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(),2800); }
function applyTheme(){ const t=S.settings.theme; if(t==='auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme',t); }
const healthPasteBtn = () => S.healthPending ? `<button class="primary big" style="margin:0 0 12px" data-act="healthPaste">Paste Apple Health result</button>` : '';

/* ================= WELCOME WIZARD ================= */
const OB_STEPS = 6;
function viewOnboarding(){
  const p=S.profile, st=S.settings, step=p.obStep||0;
  const dots = `<div class="steps">${Array.from({length:OB_STEPS},(_,i)=>`<i class="${i<step?'done':i===step?'cur':''}"></i>`).join('')}</div>`;
  const nav = (nextLabel, disabled) => `<div class="grid2" style="margin-top:16px">${step>0?'<button class="big" data-act="obBack">Back</button>':'<span></span>'}<button class="primary big" data-act="obNext" ${disabled?'disabled':''}>${nextLabel||'Next'}</button></div>`;
  let body='';
  if(step===0) body = `<div class="big-emoji">🏋️</div><h1>Welcome to Gym</h1>
    <p class="ink2">Track your workouts, weights, skips, stretching and progress, all in one place.</p>
    <div class="card"><b>🔒 Your data stays yours</b><p class="small ink2" style="margin:6px 0 0">Everything is stored only on this iPhone, plus a backup file in <b>your own</b> iCloud Drive. Nothing is sent to any server.</p></div>
    ${nav("Let's go")}
    <button class="link" style="margin-top:10px" data-act="importBtn">I already have a backup (data.json) → restore it</button>`;
  else if(step===1) body = `<h1>What's your name?</h1><p class="ink2 small">Only used to greet you. Stored on this device only.</p>
    <input id="obName" data-prof="name" value="${esc(p.name)}" placeholder="Your name" autocomplete="given-name">
    ${nav('Next')}`;
  else if(step===2) body = `<h1>Your training plan</h1>
    <p class="small ink2">Your split repeats on your training days: <b>${st.rotation.map(esc).join(' → ')} → …</b>${st.boulderEvery2nd?' (every 2nd Pull day with bouldering)':''}. You can change the order and fix single days later.</p>
    <label class="f">Which workout is next for you?</label>
    <div class="chips">${st.rotation.filter((t,i,a)=>a.indexOf(t)===i).map(t=>`<button class="chip ${(st.nextOverride||st.rotation[0])===t?'on':''}" data-act="override" data-v="${t}">${t}</button>`).join('')}</div>
    <label class="f">Training days</label>
    <div class="chips">${[1,2,3,4,5,6,0].map(d=>`<button class="chip ${!st.restDays.includes(d)?'on':''}" data-act="restDay" data-v="${d}">${DOW[d]}</button>`).join('')}</div>
    <label class="f">Bodyweight today (kg, optional)</label><input id="obBW" inputmode="decimal" value="${latestBW()?fw(latestBW()):''}" placeholder="e.g. 78.5">
    <p class="small muted">You can change all of this, plus exercises and warm-ups, later in Settings.</p>
    ${nav('Next')}`;
  else if(step===3) body = `<h1>iCloud backup</h1>
    <p class="ink2 small">After every workout the app saves <b>data.json</b> to <b>iCloud Drive/Gym</b> through an Apple Shortcut. Set it up once (about 2 minutes):</p>
    <div class="card">${shortcutSaveSteps()}</div>
    <div class="card"><b>Check that it works</b>
      <p class="small ink2" style="margin:6px 0 0">Tap 1: the Shortcut saves a backup. Come back here and tap 2, then pick <b>iCloud Drive → Gym → data.json</b>. The app reads it back and checks that it's the newest save and that every entry is in it. You can do this check after any save.</p>
      ${backupCheckHtml()}</div>
    ${nav(st.backupVerified?'Next':'Skip for now')}`;
  else if(step===4) body = `<h1>Apple Health <span class="pill">optional</span></h1>
    <p class="ink2 small">The app can add steps, active calories and heart rate for the exact workout time, using a second Shortcut (<b>${esc(st.healthShortcut)}</b>). Wear your Apple Watch, ideally with its Workout app running.</p>
    <p class="small muted">The setup guide is in Settings → Apple Health. You can do it any time.</p>
    ${nav('Next')}`;
  else body = `<div class="big-emoji">💪</div><h1>All set${p.name?', '+esc(p.name):''}!</h1>
    <ul class="small ink2"><li>Start a workout from <b>Today</b>. It guides you through warm-up and exercises.</li>
    <li>Weights are pre-filled from last time. Use <b>+/−</b> for ${fw(st.step)} kg steps.</li>
    <li>Forgot to tap Next? Use <b>Finished earlier…</b></li>
    <li>Backup: ${st.backupVerified?'<span class="ok">✓ verified</span>':'<span class="err">not verified yet</span>. You can test it in Settings.'}</li></ul>
    ${nav('Start using Gym')}`;
  return `<div class="ob">${dots}${body}</div>`;
}
function obNext(){
  const p=S.profile;
  if(p.obStep===1){ const n=($('#obName')?.value||'').trim(); if(!n){ toast('Enter your name'); return; } p.name=n; }
  if(p.obStep===2){ const k=num($('#obBW')?.value); if(k) upsertBW(iso(),k); if(!S.settings.nextOverride && !S.sessions.length) S.settings.nextOverride=S.settings.rotation[0]; }
  if(p.obStep>=OB_STEPS-1) S.settings.planStart = iso();
  if(p.obStep>=OB_STEPS-1){ p.onboarded=true; p.obStep=0; save(); go('today'); return; }
  p.obStep++; save(); window.scrollTo(0,0); render();
}

/* ================= TODAY ================= */
function dayMarks(list){ return list.map(s=> s.activity? '<span class="muted">○</span>' : s.status==='done'?`<span class="t-${s.type}">●</span>`:'<span style="color:var(--bad)">✕</span>').join(''); }
// Marker for one day: logged entries, the planned workout (future), or a "?" for a past training day without entry
function dayCell(d, planMap, missing){
  const list=S.sessions.filter(s=>s.date===d), gym=list.filter(isGym), act=list.filter(s=>s.activity);
  if(gym.length) return dayMarks(list);
  if(act.length && (d<iso() || !planMap[d] || !planMap[d].key || planMap[d].key==='rest')) return dayMarks(act);
  if(S.moves.some(m=>m.from===d)) return '<span class="mv">↔</span>';
  const p=planMap[d];
  if(p && p.key) return p.key==='rest'? `<span class="muted">${p.pinned?'📌':''}–</span>` : `<span class="plan t-${keyType(p.key)}">${p.pinned?'📌':p.moved?'↔':''}${keyShort(p.key)}</span>`;
  if(missing.includes(d)) return '<span class="logme">log</span>';
  return isRestDay(d)?'<span class="muted">–</span>':'<span class="muted">·</span>';
}
// One calendar cell (Today's 2-week view and the month view). Upcoming planned training days get a dashed outline.
function calCell(ds, planMap, missing, showMonth){
  const today=iso(), list=gymOn(ds), movedFrom=S.moves.some(m=>m.from===ds), p=planMap[ds];
  let cls = list.some(s=>s.status==='done')? 'cd' : list.length? 'cs' : movedFrom? 'cm' : '';
  if(!list.length && !movedFrom && ds>=today && p && p.key && p.key!=='rest') cls += ' up';
  if(missing.includes(ds)) cls += ' tolog';
  const cell = (ds<today && !S.sessions.some(s=>s.date===ds) && !missing.includes(ds) && !movedFrom)? '' : dayCell(ds, planMap, missing);
  const dd=parseISO(ds), label = showMonth && dd.getDate()===1? `${dd.getDate()}.${dd.getMonth()+1}.` : dd.getDate();
  return `<div class="c ${cls} ${ds===today?'today':''}" data-act="day" data-v="${ds}"><div>${label}</div><div class="st">${cell}</div></div>`;
}
const CAL_HEAD = ['Mo','Tu','We','Th','Fr','Sa','Su'].map(d=>`<div class="h">${d}</div>`).join('');
const CAL_LEGEND = `<div class="legend" style="margin:8px 0 0"><span><i style="background:var(--good-soft)"></i>Trained</span><span><i style="background:color-mix(in srgb,var(--bad) 22%,var(--card2))"></i>Skipped</span><span><i style="background:color-mix(in srgb,var(--warn) 25%,var(--card2))"></i>Moved</span><span><i style="border:1.5px dashed var(--muted)"></i>Planned</span><span><i style="border:1.5px dashed var(--bad)"></i>To log</span><span>📌 fixed</span></div>`;
function planMapUntil(lastDate){ const n=daysBetween(iso(), lastDate); const m={}; if(n>=0) planDays(n+1).forEach(p=>m[p.date]=p); return m; }
function greeting(){ const h=new Date().getHours(); return h<11?'Good morning':h<17?'Hi':'Good evening'; }
function viewToday(){
  const today = iso(), mon = mondayOf(today), ss = skipStats();
  const tp = todayPlan(), plan = tp.key && tp.key!=='rest'? {type:keyType(tp.key), boulder:tp.key==='PullBoulder', key:tp.key} : nextPlan();
  const rest = tp.key==='rest', nt = rest? nextTraining() : null;
  const missing = unaccountedDays(), planMap = planMapUntil(addDays(mon,20));
  let cells = CAL_HEAD;
  for(let i=0;i<21;i++) cells += calCell(addDays(mon,i), planMap, missing, true);
  const ago = S.settings.icloudLast? Math.floor((Date.now()-S.settings.icloudLast)/86400000) : null;
  let banner = '';
  if(missing.length && !S.active) banner += `<div class="card" style="border-color:var(--bad);border-style:dashed"><b style="color:var(--bad)">${missing.length} day${missing.length>1?'s':''} to log</b>
    <p class="small ink2" style="margin:4px 0 6px">Planned training without an entry. Skips are never hidden: what happened?${missing.length>4?' Showing the oldest 4; the rest are marked red dashed in the calendar.':''}</p>
    ${missing.slice(0,4).map(d=>`<div class="row between wrap" style="padding:6px 0;border-top:1px solid var(--line)"><span class="small"><b>${fmtDate(d)}</b></span>
      <span class="row"><button class="small no" data-act="missSkip" data-v="${d}">Skipped</button><button class="small" data-act="manualOpen" data-v="${d}">Trained</button><button class="small mvbtn" data-act="moveOpen" data-v="${d}">Moved</button></span></div>`).join('')}
    <button class="link" style="font-size:12px" data-act="missRest" data-v="${missing[0]}">${fmtDate(missing[0])} was planned wrong, it was a rest day</button></div>`;
  if(!S.active && !S.settings.backupToken) banner += `<div class="card row between" style="border-color:var(--warn)"><div class="small"><b>No iCloud backup yet</b><br><span class="muted">Make sure your data is safe.</span></div><button class="primary" data-act="tab" data-v="settings">Set up</button></div>`;
  else if(!S.active && !icloudDirty() && backupUnchecked()) banner += `<div class="card row between" style="border-color:var(--accent)"><div class="small"><b>Backup saved ${fmtTime(S.settings.backupSavedAt||S.settings.icloudLast)}</b><br><span class="muted">Check that it arrived complete in iCloud.</span></div><button class="primary" data-act="bkVerify">✓ Check</button></div>`;
  else if(!S.active && icloudDirty()) banner += `<div class="card row between" style="border-color:var(--warn)">
    <div class="small"><b>Not saved to iCloud</b><br><span class="muted">${ago==null?'Never synced yet':'Last sync '+(ago===0?'today':ago+' day(s) ago')}</span></div>
    <button class="primary" data-act="icloudSave">Save</button></div>`;
  let main;
  if (S.active) {
    main = `<div class="card"><h2>Workout in progress</h2><p class="ink2">${esc(woLabel(S.active))} · started ${fmtTime(S.active.start)}</p><button class="primary big" data-act="tab" data-v="workout">Continue workout</button></div>`;
  } else {
    const doneToday = S.sessions.find(s=>s.date===today && s.status==='done' && isGym(s));
    const acts = S.sessions.filter(s=>s.date===today && s.activity);
    const actLine = acts.length? `<p class="small ink2" style="margin:8px 0 0">Today also: ${acts.map(s=>esc(s.activity)+(s.start&&s.end?' '+fmtDur(s.end-s.start):'')).join(', ')}</p>` : '';
    const skipToday = !doneToday && S.sessions.find(s=>s.date===today && s.status==='skip' && isGym(s));
    if(doneToday || skipToday){
      // trained (or skipped) today: the big title is the NEXT workout, with its day, so it never reads like "Push today"
      const nx = nextTraining(), nk = nx? nx.key : nextPlan().key, inDays = nx? daysBetween(today, nx.date) : null;
      const nd = nx? parseISO(nx.date) : null;
      const when = inDays===1? 'Tomorrow' : nd? `On ${DOWL[nd.getDay()]}, ${nd.getDate()}.${nd.getMonth()+1}.` : '';
      main = `<div class="card">
        ${doneToday? `<div class="small" style="color:var(--good);font-weight:600">✓ Trained today: ${esc(woLabel(doneToday))}${doneToday.start&&doneToday.end?' · '+fmtDur(doneToday.end-doneToday.start):''}</div>`
          : `<div class="small" style="color:var(--bad);font-weight:600">✕ Skipped today: ${esc(skipToday.type)}${skipToday.skip&&skipToday.skip.reason?' · '+esc(skipToday.skip.reason):''}</div>`}
        <div class="muted small" style="margin-top:12px">Next workout</div>
        <div class="hero t-${keyType(nk)}">${esc(keyLabel(nk))}</div>
        ${when?`<div class="ink2 small" style="margin-top:2px">${when}</div>`:''}${actLine}
        <button class="link" style="margin-top:8px" data-act="startOpen">${doneToday? '+ Another workout or activity (golf, swimming …)' : '+ Train today after all, or another activity'}</button>
      </div>`;
    } else main = `<div class="card">
      <div class="row between"><span class="muted small">${rest?'Today: rest day':'Today’s plan'}</span>${tp.pinned?'<span class="pill">📌 fixed</span>':''}</div>
      ${rest? `<div class="hero">Rest</div><p class="small ink2" style="margin:4px 0 0">Recovery comes before the calendar.${nt?` Next: <b>${esc(keyLabel(nt.key))}</b> on ${fmtDate(nt.date)}.`:''} You can still train today if you want to.</p>`
      : `<div class="hero t-${plan.type}">${esc(plan.type)}${plan.boulder?' + Boulder':''}</div>
      ${plan.type==='Pull' && S.settings.boulderEvery2nd?`<p class="small ink2" style="margin:4px 0 0">${plan.boulder?'Every 2nd Pull day: bouldering first, then pull-ups, rows, biceps and shrugs.':'Regular gym Pull day. The next Pull day is a bouldering day.'}</p>`:''}`}
      ${actLine}
      <div class="grid2" style="margin-top:12px">
        <button class="primary big" data-act="startOpen">Start workout</button>
        <button class="big danger" data-act="skipOpen">Log skip</button>
      </div>
      ${!rest? '<button class="link" data-act="moveOpen" data-v="'+today+'">↔ Move today’s workout to a rest day</button>' : ''}
    </div>`;
  }
  const runs = longRuns(20);
  return `<h1>${greeting()}${S.profile.name?', '+esc(S.profile.name):''}</h1>${banner}${healthPasteBtn()}${main}
  <div class="card">
    <div class="row between" style="margin-bottom:8px"><h2 style="margin:0">Next 3 weeks</h2><button class="small ghost" data-act="monthView">📅 Month</button></div>
    <div class="cal">${cells}</div>
    ${runs.map(r=>`<p class="small err" style="margin:8px 0 0">⚠ ${r.len} training days in a row: ${fmtDate(r.start)} – ${fmtDate(r.end)} (your limit: ${maxInRow()}). Consider a rest day in between: tap a day to change it.</p>`).join('')}
    ${CAL_LEGEND}
    <p class="small muted" style="margin:6px 0 0">Tap a day to see it, plan it, move it, or add a workout or skip. <button class="link" style="font-size:13px" data-act="tab" data-v="settings">Edit plan</button></p>
  </div>
  <div class="grid3">
    <div class="stat"><div class="v" style="color:${ss.week?'var(--bad)':'inherit'}">${ss.week}</div><div class="l">Skips this week</div></div>
    <div class="stat"><div class="v">${ss.total}</div><div class="l">Official skip count</div></div>
    <div class="stat"><div class="v">${ss.streak}</div><div class="l">Sessions without skip</div></div>
  </div>
  <div class="card" style="margin-top:12px">
    <div class="row between"><h2 style="margin:0">Bodyweight</h2><span class="muted small">${latestBW()?fw(latestBW())+' kg':'—'}</span></div>
    <div class="row" style="margin-top:8px"><input id="bwIn" inputmode="decimal" placeholder="kg today"><button data-act="bwSave">Save</button></div>
  </div>`;
}
const woLabel = w => w.type + (w.boulder?' + Bouldering':'');

/* ================= WORKOUT =================
   Active workout: {id,key,tplV,date,type,boulder,start,end,idx,view,moving,stage,warmup,exercises,pre,post,notes,stretch,context,health,lastSnap,restBeep}
   idx = exercise you are at (-1 = warm-up / on the way to the first one), view = exercise on screen (one per screen).
   stage: checkin (energy, motivation, soreness, sleep) → steps → stretch → stretching → context → final.
   Time model (only timestamps are stored, so reloads, updates and offline change nothing):
     moving  = left previous exercise → "I'm at the machine" (exercise.arrived)
     setup   = arrived → first set start
     set     = Start → ✓ (✓ without Start: counted from the end of the rest countdown, est=true)
     rest    = ✓ → next Start (no stop button; turns "over" after the exercise's rest time)
   Leaving an exercise where nothing was pressed counts all sets, with arrived→left split evenly (est=true).
   Exercise: {name,tplName,kind,muscle,info,target,rest,sets:[{w,r,warm,start,end,est,pressed,done}],arrived,left,skipped} */
function lastSetsFor(name){ const e=prevOccurrence(name, null); return e? e.sets.filter(s=>s.done) : []; }
function lastWarmFor(name){ const e=prevOccurrence(name, null); return e && e.warm? e.warm : []; }
const newSet = (w, r, warm) => ({w, r:String(r??''), warm:!!warm, start:null, end:null, est:false, pressed:false, done:false});
function buildExercise(t){
  const prev = lastSetsFor(t.name), pw = lastWarmFor(t.name);
  const baseW = prev.length? num(prev[prev.length-1].w) : (num(t.w) || (t.kind==='bw' && !t.assist? latestBW() : 0));
  const lowR = parseInt(t.target), r0 = isFinite(lowR)? lowR : '';
  const work = Array.from({length:Math.max(1, t.sets|0)}, (_,i)=>{ const p=prev[i]||prev[prev.length-1];
    return newSet(hasWeight(t)? (p? num(p.w) : baseW) : '', p? p.r : r0, false); });
  const warm = Array.from({length:Math.max(0, t.warm|0)}, (_,i)=>{ const p=pw[i]||pw[pw.length-1];
    return newSet(t.kind==='w'? warmFor(t, work[0]? work[0].w : baseW) : hasWeight(t)? (p? num(p.w) : baseW) : '', p? p.r : r0, true); });
  return {name:t.name, tplName:t.name, kind:t.kind, ...(t.assist? {assist:true} : {}), muscle:t.muscle||defaultMuscle(t.name), info:t.info||'', target:t.target,
    rest: t.rest!=null && t.rest!=='' ? +t.rest : S.settings.defaultRest, sets:[...warm, ...work], arrived:null, left:null, skipped:false};
}
function startWorkout(key, agoMin){
  const w = WORKOUTS.find(x=>x.key===key); const tpl = S.templates[key];
  const start = Date.now() - (agoMin||0)*60000;
  S.active = { id:uid(), key, tplV:tpl.v||1, date:iso(new Date(start)), type:w.type, boulder:w.boulder, start, end:null, idx:-1, view:0, moving:null, stage:'checkin', ago:agoMin||0, prevOverride:S.settings.nextOverride||null,
    warmup:{text:tpl.warmup.text, minutes:tpl.warmup.minutes, start, end:null},
    exercises: tpl.exercises.map(buildExercise), pre:{}, post:{}, notes:'', stretch:null, context:null, health:null, lastSnap:start, restBeep:null };
  S.settings.nextOverride = null;
  save(); closeModal(); go('workout');
}
const A = () => S.active;
const setState = x => x.end? 'done' : x.start? 'run' : 'todo';
const curEx = () => { const a=A(); return a && a.idx>=0? a.exercises[a.idx] : null; };
const viewEx = () => { const a=A(); return a.exercises[a.view]; };
const inSteps = () => { const a=A(); return a && a.stage==='steps' && (a.idx>=0 || !!a.warmup.end) && a.exercises.length>0; };
function nextExIdx(){ const a=A(); for(let i=a.idx+1;i<a.exercises.length;i++){ const e=a.exercises[i]; if(!e.arrived && !e.skipped) return i; } return -1; }
// index of the set whose ✓ started the rest that is running now (-1 = no rest running)
function liveRestIdx(e){
  if(e.sets.some(x=>setState(x)==='run')) return -1;
  const done=e.sets.filter(x=>x.end); if(!done.length) return -1;
  const last=done.reduce((p,q)=>p.end>q.end?p:q), li=e.sets.indexOf(last);
  return e.sets.slice(li+1).some(x=>setState(x)==='todo')? li : -1;
}
// rest after set x: after a warm-up set always settings.warmRest, after a working set the exercise's rest
const restAfter = (e, x) => x && x.warm? (S.settings.warmRest ?? 60) : (e.rest||0);
function stopRunning(e, ts){ e.sets.forEach(x=>{ if(setState(x)==='run'){ x.end=Math.max(x.start+1000, ts); x.done=true; } }); }
function leaveExercise(ts, skipped){
  const a=A(), e=curEx(); if(!e) return;
  e.undo={sets:JSON.parse(JSON.stringify(e.sets)), skipped:!!e.skipped}; // for "Back to …" (resumeEx)
  stopRunning(e, ts);
  if(skipped) e.skipped=true;
  else if(!e.sets.some(x=>x.start||x.end)){ // nothing pressed at all: every set counts, arrival → leaving split evenly
    const from=e.arrived||ts, span=Math.max(0, ts-from)/e.sets.length;
    e.sets.forEach((x,i)=>{ x.start=from+i*span; x.end=from+(i+1)*span; x.est=true; x.done=true; });
  }
  e.left=ts; a.moving=ts;
  // that was the last exercise: the workout ends here and the stretching question comes right away
  if(a.stage==='steps' && nextExIdx()<0){ a.end=ts; a.stage='stretch'; }
}
function startSet(si){
  const a=A(), e=curEx(); if(!e || a.view!==a.idx || a.moving) return;
  const x=e.sets[si], ts=Date.now();
  e.sets.forEach(y=>{ if(y!==x && setState(y)==='run'){ y.end=ts; y.done=true; } });
  Object.assign(x, {start:ts, end:null, pressed:true, est:false, done:false}); woFocus=null;
}
function checkSet(si){
  const a=A(), e=viewEx(), x=e.sets[si], ts=Date.now(), isCur = e===curEx();
  if(x.end){ // undo
    Object.assign(x, {start:null, end:null, est:false, pressed:false, done:false});
    if(isCur && a.moving && !e.skipped){ a.moving=null; e.left=null; }
    return;
  }
  if(!isCur) return;
  x.end=ts; x.done=true;
  if(!x.start){ const prev=e.sets.filter(y=>y.end && y!==x).sort((p,q)=>q.end-p.end)[0];
    x.start=Math.min(prev? prev.end+restAfter(e,prev)*1000 : (e.arrived||ts), ts-1000); x.est=true; }
  e.sets.forEach(y=>{ if(y!==x && setState(y)==='run'){ y.end=Math.max(y.start+1000, x.start); y.done=true; } });
  woFocus=null;
  if(!a.moving && !e.sets.some(y=>setState(y)==='todo')) leaveExercise(ts, false);
}
function warmupDone(ts){
  const a=A(); ts=Math.min(Date.now(), Math.max(a.warmup.start+1000, ts));
  a.warmup.end=ts; a.idx=-1; a.view=0;
  if(!a.exercises.length){ a.end=ts; a.stage='stretch'; }
  else a.moving=ts;
  save(); closeModal(); woScroll='top'; render();
}
// Undo Move on / Skip: go back into the exercise you left last (also from the stretching question,
// or right after "I'm at the machine" on the next one as long as no set there has started)
function lastLeft(){ const a=A(); let b=-1; a.exercises.forEach((e,i)=>{ if(e.left && (b<0 || e.left>=a.exercises[b].left)) b=i; }); return b; }
function canResume(){
  const a=A(); if(!a || !(a.stage==='steps' || a.stage==='stretch')) return false;
  const li=lastLeft(); if(li<0) return false;
  if(a.stage==='stretch' || a.moving) return true;
  const e=curEx(); return !!e && a.idx!==li && (e.arrived||0)>=a.exercises[li].left && !e.sets.some(x=>x.start||x.end);
}
function resumeEx(){
  const a=A(); if(!canResume()) return;
  const li=lastLeft(), e=a.exercises[li];
  if(a.stage==='stretch'){ a.stage='steps'; a.end=null; }
  else if(!a.moving){ const c=curEx(); c.arrived=null; } // walked to the next one already: it is "up next" again
  if(e.undo){ e.sets=e.undo.sets; e.skipped=e.undo.skipped; }
  else { // left before this version: drop the sets that were filled in automatically
    e.skipped=false; if(e.sets.every(x=>x.est)) e.sets.forEach(x=>Object.assign(x, {start:null, end:null, est:false, pressed:false, done:false}));
  }
  delete e.undo; e.left=null; a.moving=null; a.idx=li; a.view=li; woFocus=null;
  save(); closeModal(); woScroll='top'; woAnim='up'; window.scrollTo(0,0); render(); toast(`Back to ${e.name}`);
}
function arrive(){
  const a=A(), n=nextExIdx();
  if(n<0){ finishSteps(); return; }
  a.idx=n; a.view=n; a.exercises[n].arrived=Date.now(); a.moving=null; woFocus=null;
  save(); woScroll='top'; woAnim='down'; render();
}
// questions answered → the workout (and its warm-up) starts now, unless it was started "… min ago"
function checkinDone(){
  const a=A(), now=Date.now();
  if(!a.ago){ a.start=now; a.warmup.start=now; a.lastSnap=now; a.date=iso(); }
  a.stage='steps'; save(); window.scrollTo(0,0); render();
}
const woMuscles = a => [...new Set(a.exercises.map(e=>e.muscle).filter(Boolean))];
function finishSteps(){ const a=A(); a.end = a.moving || Date.now(); a.stage='stretch'; save(); closeModal(); window.scrollTo(0,0); render(); }
function endEarly(endTs){
  const a=A(); endTs=Math.min(Date.now(), endTs);
  if(a.idx<0 && !a.warmup.end) a.warmup.end=Math.max(a.warmup.start+1000, endTs);
  if(curEx() && !a.moving) leaveExercise(Math.max((curEx().arrived||a.start)+1000, endTs), false);
  a.exercises.forEach(e=>{ if(!e.arrived) e.skipped=true; });
  a.end = a.moving? Math.min(a.moving, endTs) : endTs; a.stage='stretch';
  save(); closeModal(); window.scrollTo(0,0); render();
}
function goBack(){
  const a=A();
  if(a.stage==='final'){ a.stage='context'; }
  else if(a.stage==='steps' && a.idx<0 && !a.warmup.end){ a.stage='checkin'; }
  else if(a.stage==='context'){ if(a.stretch && a.stretch.did){ a.stage='stretching'; a.stretch.end=null; } else { a.stage='stretch'; a.stretch=null; } }
  else if(a.stage==='stretching'){ a.stage='stretch'; a.stretch=null; }
  else if(a.stage==='stretch'){ a.stage='steps'; a.end=null; if(!a.exercises.length){ a.warmup.end=null; a.moving=null; } }
  save(); window.scrollTo(0,0); render();
}
function exSwitch(dir){
  const a=A(); if(!inSteps()) return;
  const nv = a.view + (dir==='up'?-1:1); if(nv<0 || nv>=a.exercises.length) return;
  a.view=nv; woFocus=null; woArmed=null; woAnim=dir; woScroll = dir==='up'? 'bottom' : 'top';
  save(false); render();
}
function exDoNext(i){
  const a=A(), L=a.exercises, pos=a.idx+1; if(i<pos) return;
  const [x]=L.splice(i,1); L.splice(pos,0,x);
  const c=curEx();
  if(c && !a.moving && !c.sets.some(s=>s.start||s.end)){ L[a.idx]=x; L[pos]=c; x.arrived=c.arrived; c.arrived=null; a.view=a.idx; } // nothing done here yet: swap right away
  else a.view = a.moving? pos : Math.max(0,a.idx);
  woFocus=null;
}
function exAddOne(t, toTpl){
  const a=A(), pos = a.idx+1, e=buildExercise(t);
  a.exercises.splice(pos, 0, e);
  if(toTpl){ const after = curEx()? curEx().tplName : null;
    tplChange(a.key, `Added “${t.name}”`, tp=>{ const i=after? tp.exercises.findIndex(x=>x.name===after) : -1; tp.exercises.splice(i>=0? i+1 : tp.exercises.length, 0, t); }); }
  if(a.moving) a.view=pos;
}
function gearSave(toTpl){
  const a=A(), e=viewEx(), g=id=>$('#'+id).value;
  const name=g('gName').trim()||e.name, info=g('gInfo').trim(), target=g('gTarget').trim()||e.target;
  const assist=!!($('#gAssist')||{}).checked;
  const rest=Math.max(0, parseInt(g('gRest'))||0), nw=Math.max(0, parseInt(g('gWarm'))||0), ns=Math.max(1, parseInt(g('gSets'))||1);
  const warm=e.sets.filter(x=>x.warm), work=e.sets.filter(x=>!x.warm);
  const fit=(arr, n, isWarm)=>{ arr=arr.slice(0,n); while(arr.length<n){ const l=arr[arr.length-1] || (isWarm? {w:e.kind==='w'? warmFor(e, (work[0]||{}).w) : hasWeight(e)? num((work[0]||{}).w) : '', r:(work[0]||{}).r} : work[work.length-1]) || {w:'', r:parseInt(target)||''};
    arr.push(newSet(l.w, l.r, isWarm)); } return arr; };
  const oldTpl=e.tplName, oldName=e.name, rep=e.replaces;
  if(hasWeight(e)){ if(assist) e.assist=true; else delete e.assist; }
  Object.assign(e, {name, info, target, rest, sets:[...fit(warm,nw,true), ...fit(work,ns,false)]});
  if(rep){ const al=(S.alts[rep]||[]).find(x=>x.name===oldName); if(al) Object.assign(al, {name, info, assist}); } // name and info belong to the alternative
  if(toTpl){
    tplChange(a.key, `Changed “${rep||name}”`, tp=>{ const te=tp.exercises.find(x=>x.name===oldTpl);
      const fields = rep? {target, rest, warm:nw, sets:ns} : {name, info, target, rest, warm:nw, sets:ns, assist};
      if(te) Object.assign(te, fields); else if(!rep) tp.exercises.push(Object.assign({kind:e.kind, muscle:e.muscle}, fields)); });
    if(!rep) e.tplName=name;
    toast(tplPendingNote());
  } else toast('Changed for this workout only');
}

// Warm-up sets follow the weight of the first working set until they are done (weight exercises only)
function syncWarm(e, si){
  const x=e.sets[si]; if(e.kind!=='w' || x.warm || e.sets.find(y=>!y.warm)!==x) return false;
  let ch=false; e.sets.forEach(y=>{ if(y.warm && !y.end){ y.w=warmFor(e, x.w); ch=true; } }); return ch;
}
function wuGearSheet(){
  const a=A(), v=S.templates[a.key].v||1;
  return `<h2>⚙ Warm-up</h2>
  <label class="f">What you do (shown under the title)</label><textarea class="auto" rows="2" id="wuText" placeholder="e.g. 5 min rowing, band pull-aparts">${esc(a.warmup.text)}</textarea>
  <label class="f">Planned minutes</label><input id="wuMin" inputmode="numeric" value="${a.warmup.minutes||0}">
  <div class="card" style="background:var(--accent-soft);border:0;margin:12px 0 0;padding:10px"><span class="small"><b>Also update template</b>: today's workout uses it right away. ${esc(keyLabel(a.key))} v${v+1} is saved once when the workout ends (all changes of this workout together); v${v} stays in Settings.</span></div>
  <div class="grid2" style="margin-top:10px"><button class="big" data-act="wuSave" data-v="once">This workout only</button><button class="primary big" data-act="wuSave" data-v="tpl">Also update template</button></div>
  <button class="big" style="margin-top:8px;background:transparent;border:0" data-act="closeModal">Cancel</button>`;
}

/* ---- workout screens ---- */
let woFocus=null, woScroll=null, woAnim=null, woArmed=null, woArmT=0;
function stepBar(){
  const a=A(), fin=a.stage!=='steps' && a.stage!=='checkin';
  const segs=[`<i class="${a.warmup.end||fin?'done':'cur'}"></i>`];
  a.exercises.forEach((e,i)=>segs.push(`<i class="${e.skipped&&(e.left||fin)?'skip':e.left||fin&&e.arrived?'done':i===a.idx?'cur':''}${inSteps()&&i===a.view&&a.view!==a.idx?' view':''}"></i>`));
  segs.push(`<i class="${a.stage==='final'?'cur':''}"></i>`);
  return `<div class="steps">${segs.join('')}</div>`;
}
function scaleHtml(act, key, val, labels){ return `<div class="scale">${[1,2,3,4,5].map(n=>`<button class="chip ${val===n?'on':''}" data-act="${act}" data-k="${key}" data-v="${n}">${labels?labels[n-1]:n}</button>`).join('')}</div>`; }
// reps can be half (a cheated / partial last rep): 8.5 shows as 8½
function fmtR(r){ const t=String(r??''); return /^\d+[.,]5$/.test(t)? t.replace(/[.,]5$/,'½') : t; }
function halfOk(e){ return ['w','bw','reps'].includes(e.kind); }
const repUnit = e => e.kind==='time'?'sec':e.kind==='dur'?'min':'reps';
const setVal = (e, x) => `${hasWeight(e)?`${isAssist(e)?'−':''}${fw(x.w)} <small>kg${isAssist(e)?' support':''} ×</small> `:''}${esc(fmtR(x.r))} <small>${repUnit(e)}</small>`;
function setEditor(e, x, si){
  const st=S.settings.step||0.25;
  return `<div class="edit" style="grid-template-columns:${hasWeight(e)?'1fr 1fr':'1fr'}">${hasWeight(e)?`<div class="stp2"><button data-act="stepW" data-s="${si}" data-v="-1" aria-label="Less weight">−</button><label><input inputmode="decimal" data-in="w" data-s="${si}" value="${esc(fw(x.w))}"><small>kg${isAssist(e)?' support':''} ±${fw(st)}</small></label><button data-act="stepW" data-s="${si}" data-v="1" aria-label="More weight">+</button></div>`:''}
    <div class="stp2"><button data-act="stepR" data-s="${si}" data-v="-1" aria-label="Less">−</button><label><input inputmode="${halfOk(e)?'decimal':'numeric'}" data-in="r" data-s="${si}" value="${esc(x.r)}"><small>${repUnit(e)}</small></label><button data-act="stepR" data-s="${si}" data-v="1" aria-label="More">+</button></div>${halfOk(e)? `<button class="half${num(x.r)%1? ' on':''}" data-act="halfR" data-s="${si}" aria-label="Half rep">${num(x.r)%1? '−½' : '+½'}</button>` : ''}</div>`;
}
// seconds per rep of a finished set, e.g. "4s/rep" (rep-based exercises only)
function perRep(e, x){ const r=num(x.r); if(!['w','bw','reps'].includes(e.kind) || !(r>0) || !x.start || !x.end) return ''; return `<span class="prep">${x.est?'~':''}${Math.max(1,Math.round((x.end-x.start)/1000/r))}s/rep</span>`; }
function setRow(e, x, si, label, live, isNext){
  const st=setState(x), left=!!e.left;
  const open = woFocus===si || st==='run' || (live && isNext && woFocus==null && !left);
  let btns;
  if(st==='done') btns=`<span class="sdur">${x.est?'~':''}${fmtClock(x.end-x.start)}${perRep(e,x)}</span><button class="ck" data-act="setCheck" data-s="${si}" aria-label="Undo set">✓</button>`;
  else if(st==='run') btns=`<span class="runclock" data-up="${x.start}">${fmtClock(Date.now()-x.start)}</span><button class="ck" data-act="setCheck" data-s="${si}">✓ Done</button>`;
  else if(left || !live) btns=`<span class="small muted">${left?'not done':'planned'}</span>`;
  else btns=`<button class="go" data-act="setStart" data-s="${si}">▶ Start</button><button class="ck" data-act="setCheck" data-s="${si}" aria-label="Done without Start">✓</button>`;
  return `<li class="${st}${left&&st!=='done'?' miss':''}"><div class="set ${st}${live&&isNext&&st==='todo'&&!left?' next':''}" data-act="setFocus" data-s="${si}">
    <div class="n">${label}</div><div class="val">${setVal(e,x)}</div><div class="btns">${btns}</div>${open?setEditor(e,x,si):''}</div></li>`;
}
function restRow(e, a, b, live){
  const len=restAfter(e, a);
  if(live) return `<li class="rst on"><div class="rest live" data-rest="${a.end}" data-len="${len}"><div class="rbar"></div><span class="t">${fmtClock(len*1000)}</span><span class="lb">rest left</span><span class="h">ends when you tap Start</span></div></li>`;
  if(b.start) return `<li class="rst"><div class="rest">Rest <b>${b.pressed?'':'~'}${fmtClock(b.start-a.end)}</b></div></li>`;
  return '';
}
function exSummary(e){ const w=e.sets.filter(x=>!x.warm), t=w[0]; return `${w.length} × ${esc(e.target)}${hasWeight(e)&&t?' · '+(isAssist(e)?fw(t.w)+' kg support':fw(t.w)+' kg'):''} · rest ${e.rest} s${e.replaces?` · instead of ${esc(e.replaces)}`:''}`; }
// Progression: every working set reached the top of the rep range (e.g. 3 × 12 at 8-12) in the last TWO workouts at that weight
// → suggest more weight. One workout is enough if every set went at least 1 rep past the top (e.g. 3 × 13 at 8-12).
const topReps = target => { const m=String(target||'').match(/\d+/g); return m? Math.max(...m.map(Number)) : 0; };
function recentOccurrences(name, k){ // last k done exercises with that name, newest first
  const list=doneSessions(), out=[];
  for(let i=list.length-1;i>=0 && out.length<k;i--){ const e=(list[i].exercises||[]).find(x=>x.name===name && x.sets.some(s=>s.done)); if(e) out.push(e); }
  return out;
}
function progressHint(e){
  if(!hasWeight(e)) return null;
  const top=topReps(e.target), [prev, prev2]=recentOccurrences(e.name, 2); if(!top || !prev) return null;
  const n=e.sets.filter(x=>!x.warm).length, inv=isAssist(e);
  const wk = o => o.sets.filter(s=>s.done && !s.warm);
  const wOf = ps => inv? Math.min(...ps.map(s=>num(s.w))) : Math.max(...ps.map(s=>num(s.w)));
  const hit = (ps, r) => ps.length>=Math.max(1,n) && ps.every(s=>num(s.r)>=r);
  const ps=wk(prev); if(!hit(ps, top)) return null;
  const pw=wOf(ps);
  let why='plus'; // went past the top last time
  if(!hit(ps, top+1)){ // only reached the top → needs a second workout at the top with the same (or heavier) weight
    const ps2=prev2? wk(prev2) : []; if(!hit(ps2, top)) return null;
    const pw2=wOf(ps2); if(inv? pw2>pw+0.001 : pw2<pw-0.001) return null;
    why='twice';
  }
  const step=S.settings.progStep||1, work=e.sets.filter(x=>!x.warm);
  if(inv){ // assisted: less support
    if(pw<=0) return null;
    if(work.some(x=>x.end) || work.some(x=>num(x.w)<pw)) return null;
    return {top, n:ps.length, pw, step, inv, why, to:Math.max(0, Math.round((pw-step)*100)/100)};
  }
  if(work.some(x=>x.end) || work.some(x=>num(x.w)>pw)) return null; // already heavier, or sets already started
  return {top, n:ps.length, pw, step, why, to:Math.round((pw+step)*100)/100};
}
function exScreen(){
  const a=A(), i=a.view, e=a.exercises[i], n=a.exercises.length;
  const live = i===a.idx, past = !live && !!e.arrived, nIdx=nextExIdx();
  const prevE = prevOccurrence(e.name, null);
  const lastTxt = prevE? prevE.sets.filter(s=>s.done).map(s=>setLabel(prevE,s)).join(' · ') : 'First time';
  const stat = e.skipped? ' · skipped' : past? ` · ${e.sets.filter(x=>x.done&&!x.warm).length}/${e.sets.filter(x=>!x.warm).length} sets${e.left?' · '+fmtClock(e.left-e.arrived):''}` : '';
  const rows=[];
  rows.push(`<li class="exh ${live?'cur':past?(e.skipped?'skp':'past'):'upc'}"><div class="eyebrow">${live?'':past?'Earlier · ':i===nIdx?'Up next · ':'Later · '}Exercise ${i+1} of ${n} · ${esc(e.muscle)}${stat}</div>
    <div class="titlerow"><div class="exname">${esc(e.name)}</div><div class="tbtns">${canReplace(i)? '<button class="icon" data-act="exRepOpen" aria-label="Replace with an alternative">⇄</button>' : ''}${!past && !e.skipped? '<button class="icon" data-act="exMoveOpen" aria-label="Move exercises">⇅</button>' : ''}<button class="icon" data-act="exGear" aria-label="Exercise settings">⚙</button></div></div>
    ${e.info?`<div class="exinfo">${esc(e.info)}</div>`:''}
    <div class="small muted" style="margin-top:3px">${exSummary(e)}<br>Last time: ${esc(lastTxt)}</div></li>`);
  // also on the exercise you are walking to, so you can set the weight before you start
  const ph = (live && !a.moving) || (!past && a.moving && i===nIdx)? progressHint(e) : null;
  if(ph) rows.push(`<li class="ev"><div class="prog"><span>⬆ ${ph.why==='twice'?`${ph.n} × ${ph.top} (top of ${esc(e.target)}) two workouts in a row.`:`Last time ${ph.n} × ${ph.top}+ (past the top of ${esc(e.target)}).`} ${ph.inv? `Less support: <b>${fw(ph.to)} kg</b>` : `Go heavier: <b>${fw(ph.to)} kg</b>`}</span><button class="small primary" data-act="progApply">${ph.inv?'−':'+'}${fw(ph.step)} kg</button></div></li>`);
  if(!live && !past && a.moving && i===nIdx) rows.push(`<li class="mv"><div class="move"><div class="small">On the way here</div><div class="t" data-up="${a.moving}">${fmtClock(Date.now()-a.moving)}</div></div></li>`);
  if(e.arrived){ const fs=e.sets.filter(x=>x.start).map(x=>x.start).sort((p,q)=>p-q)[0];
    rows.push(`<li class="ev">Arrived <b>${fmtTime(e.arrived)}</b> · setting up <b ${fs?'':`data-up="${e.arrived}"`}>${fmtClock((fs||Date.now())-e.arrived)}</b></li>`); }
  const lr = live && !a.moving? liveRestIdx(e) : -1, firstTodo = live? e.sets.findIndex(x=>setState(x)==='todo') : -1;
  let wi=0, si=0, head=false;
  e.sets.forEach((x,k)=>{
    if(x.warm && k===0) rows.push(`<li class="div">Warm-up sets</li>`);
    if(!x.warm && !head){ head=true; rows.push(`<li class="div">Working sets</li>`); }
    if(k>0 && e.sets[k-1].end) rows.push(restRow(e, e.sets[k-1], x, lr===k-1));
    rows.push(setRow(e, x, k, x.warm? 'W'+(++wi) : String(++si), live, k===firstTodo));
  });
  if(live && !e.skipped) rows.push(`<li class="addset"><button class="link" data-act="setAdd">+ Add a set</button></li>`);
  if(live && a.moving && nIdx<0) rows.push(`<li class="done"><div class="finished"><div class="exname sm">✓ All exercises done</div><div class="small ink2">${a.exercises.filter(x=>x.arrived&&!x.skipped).length} of ${n} exercises · ${fmtDur(a.moving-a.start)} so far. Tap <b>Finish workout</b> below.</div></div></li>`);
  else if(live && a.moving) rows.push(`<li class="mv"><div class="move"><div class="small">${e.skipped?'Skipped · moving on':'Moving to the next exercise'}</div><div class="t" data-up="${a.moving}">${fmtClock(Date.now()-a.moving)}</div><div class="nx">${esc(a.exercises[nIdx].name)}${a.exercises[nIdx].info?`<small>${esc(a.exercises[nIdx].info)}</small>`:''}</div></div></li>`);
  else if(e.left){ const nx=a.exercises[i+1]; if(nx && nx.arrived) rows.push(`<li class="mvl"><div class="mvrow">Moving <b>${fmtClock(nx.arrived-e.left)}</b></div></li>`); }
  // "Previous" stays hidden until you pull down at the top (like pull-to-refresh)
  const top = i>0? `<button class="edge top${woArmed==='up'?' show':''}" id="edge-up" data-act="exPrev">${edgeInner('up',false)}</button>`
    : `<div class="edge stat">Started <b>${fmtTime(a.start)}</b>${a.warmup.end?` · warm-up <b>${fmtClock(a.warmup.end-a.warmup.start)}</b>`:''}</div>`;
  const bot = i<n-1? `<button class="edge bot" id="edge-down" data-act="exNext">${edgeInner('down',false)}</button>` : `<div class="edge bot stat">Last exercise of the workout</div>`;
  const banner = past? `<div class="viewing">Earlier exercise. You can still fix kg and reps.</div>` : !live? `<div class="viewing">Not started yet. It begins with “I'm at the machine”.</div>` : '';
  const snapDue = S.settings.wipSave>0 && Date.now()-(a.lastSnap||a.start) >= S.settings.wipSave*60000;
  return `${top}<div id="wopage" class="${woAnim?'slide-'+woAnim:''}">${banner}
    ${snapDue? `<div class="card row between" style="padding:8px 10px;border-color:var(--accent)"><span class="small">☁ Save a copy of this workout to iCloud?</span><button class="primary" data-act="wipSnap">Save</button></div>`:''}
    <ol class="tl">${rows.join('')}</ol>
    ${live? `<div class="row between" style="margin-top:10px"><span></span><button class="link" style="color:var(--bad)" data-act="endEarlyOpen">End workout early…</button></div>`:''}</div>${bot}`;
}
/* edge texts: idle → armed (after the 1st pull) → ready (dragged far enough) */
function edgeInner(dir, ready){
  const a=A(), t = a.exercises[a.view + (dir==='up'?-1:1)]; if(!t) return '';
  const armed = woArmed===dir, arw = dir==='up'?'↑':'↓';
  const label = dir==='up'? 'Previous' : (a.view+1===nextExIdx()? 'Up next' : 'Next');
  const line = ready? (armed? `Let go for <b>${esc(t.name)}</b>` : 'Let go, then pull once more')
    : armed? `Pull again for <b>${esc(t.name)}</b>` : `${label}: <b>${esc(t.name)}</b>`;
  const hint = !ready && !armed? `<span class="hint">pull ${dir==='up'?'down':'up'} twice</span>` : '';
  return dir==='up'? `<span class="arw">${arw}</span><span>${line}</span>${hint}` : `<span>${line}</span>${hint}<span class="arw">${arw}</span>`;
}
function viewWorkout(){
  const a=A(); if(!a) return '<div class="empty">No active workout.</div>';
  // same header on every step: left = back, middle = workout + where you are + clock, right = add exercise (during the exercises)
  const where = inSteps()? `${a.view+1} / ${a.exercises.length}` : a.stage==='checkin'? 'Check-in' : a.stage==='steps'? 'Warm-up' : a.stage==='final'? 'Finish' : a.stage==='context'? 'Almost done' : 'Stretching';
  const left = inSteps()? `<button class="icon" data-act="exPrev" ${a.view===0?'disabled':''} aria-label="Previous exercise">‹</button>`
    : a.stage!=='checkin'? '<button class="icon" data-act="back" aria-label="Back">‹</button>' : '<span></span>';
  const right = inSteps()? '<button class="icon" data-act="exAddOpen" aria-label="Add exercise">＋</button>' : '<span></span>';
  const avg = avgWoTime(a); etaAvg=avg;
  const head = `<div class="wohead">${left}<div class="mid"><b class="t-${a.type}">${esc(woLabel(a))}</b> · ${where}<br><span class="clock" id="elapsed">${fmtClock((a.end||Date.now())-a.start)}</span><span class="avgt" id="woEta" title="${avg? `Compared with the average of your last ${avg.n} ${esc(woLabel(a))} workouts (${fmtDur(avg.ms)})` : 'From your pace so far'}">${etaHtml(a)}</span></div>${right}</div>` + stepBar();
  if(a.stage==='checkin'){
    const pre=a.pre||{}, mus=woMuscles(a);
    return head + `<div class="eyebrow">Before you start</div><div class="exname" style="margin:2px 0 12px">How do you feel?</div>
    <div class="card">
      <label class="f" style="margin-top:0">Energy</label>${scaleHtml('pre','energy',pre.energy,['😵','😕','😐','🙂','💪'])}
      <label class="f">Motivation</label>${scaleHtml('pre','motivation',pre.motivation,['🛌','😒','😐','😃','🚀'])}
      <label class="f">Soreness in your ${esc(a.type)} muscles (1 = none, 5 = very sore)</label>
      ${mus.length?`<div class="small muted" style="margin:-2px 0 6px">${mus.map(esc).join(' · ')}</div>`:''}${scaleHtml('pre','soreness',pre.soreness)}
      <label class="f">Sleep last night (hours)</label><input inputmode="decimal" data-pre="sleep" value="${esc(pre.sleep||'')}" placeholder="e.g. 7.5"></div>
    <button class="primary big" data-act="checkinDone">Start workout<span class="sub">Warm-up next</span></button>
    <div class="row between" style="margin-top:6px"><button class="link" data-act="checkinDone">Skip questions</button><button class="link" style="color:var(--bad)" data-act="checkinCancel">Cancel workout</button></div>`;
  }
  if(a.stage==='stretch') return head + `
    <div class="eyebrow">Workout ended ${fmtTime(a.end)} · ${fmtDur(a.end-a.start)}</div>
    <div class="exname" style="margin:2px 0 14px">Will you stretch?</div>
    <div class="grid2"><button class="huge yes" data-act="stretchYes">Yes</button><button class="huge no" data-act="stretchNo">No</button></div>
    ${canResume()? `<div style="margin-top:14px;text-align:center"><button class="link" data-act="resumeEx">↶ Back to ${esc(a.exercises[lastLeft()].name)}</button></div>` : ''}`;
  if(a.stage==='stretching' && !a.stretch.start) return head + `
    <div class="eyebrow">Workout ended ${fmtTime(a.end)} · ${fmtDur(a.end-a.start)}</div><div class="exname" style="margin:2px 0 12px">Moving to stretch</div>
    <ol class="tl"><li class="mv"><div class="move"><div class="small">On the way to stretch</div><div class="t" data-up="${a.stretch.moving}">${fmtClock(Date.now()-a.stretch.moving)}</div></div></li></ol>
    <button class="primary big" style="margin-top:16px" data-act="stretchStart">Start stretching</button>
    <button class="link" data-act="stretchNo">Not stretching after all</button>`;
  if(a.stage==='stretching') return head + `
    <div class="eyebrow">After the workout</div><div class="exname" style="margin:2px 0 12px">Stretching</div>
    <ol class="tl"><li class="run"><div class="set run" style="cursor:default"><div class="n">⏱</div><div class="val">Stretching</div><div class="btns"><span class="runclock" id="stepClock">${fmtClock(Date.now()-a.stretch.start)}</span></div></div></li></ol>
    <button class="primary big" style="margin-top:16px" data-act="stretchDone">Done stretching</button>
    <button class="link" data-act="agoOpen" data-v="stretch">Finished earlier…</button>`;
  if(a.stage==='context') return head + `
    <div class="eyebrow">One last question</div><div class="exname" style="margin:2px 0 4px">How was your time today?</div>
    <p class="small ink2" style="margin:0 0 14px">This shows whether time pressure affects your training.</p>
    <button class="huge soft" data-act="ctx" data-v="limited">⏱ Time-limited<br><span class="small ink2">Had plans afterwards, had to hurry</span></button>
    <button class="huge soft" style="margin-top:10px" data-act="ctx" data-v="free">🧘 No plans after<br><span class="small ink2">Could take my time</span></button>`;
  if(a.stage==='final'){
    const f=a.post||{}, h=a.health;
    const doneSets = a.exercises.reduce((n,e)=>n+e.sets.filter(s=>s.done&&!s.warm).length,0);
    return head + `<div class="card"><h2>Finish workout</h2>
      <table class="tbl"><tr><td>Time</td><td>${fmtTime(a.start)}–${fmtTime(a.end)} (${fmtDur(a.end-a.start)})</td></tr>
      <tr><td>Sets done</td><td>${doneSets}</td></tr><tr><td>Stretched</td><td>${a.stretch&&a.stretch.did?'Yes'+(a.stretch.end?' ('+fmtDur(a.stretch.end-a.stretch.start)+')':''):'No'}</td></tr>
      <tr><td>After</td><td>${a.context==='limited'?'⏱ Time-limited':'🧘 No plans'}</td></tr></table>
      <label class="f">Overall feeling</label>${scaleHtml('post','feeling',f.feeling,['😵','😕','😐','🙂','🔥'])}
      <label class="f">Effort / RPE (1 = easy, 5 = all-out)</label>${scaleHtml('post','rpe',f.rpe)}
      <label class="f">Strength / power vs. usual</label>${scaleHtml('post','power',f.power,['−−','−','=','+','++'])}
      <label class="f">Bodyweight (kg, optional)</label><input inputmode="decimal" data-post="bw" value="${esc(f.bw||'')}" placeholder="${latestBW()?fw(latestBW()):''}">
      <label class="f">Notes</label><textarea data-notes>${esc(a.notes)}</textarea>
      <label class="f">Apple Health (steps, calories, heart rate during the workout)</label>
      ${h?`<div class="small">${healthLine(h)}</div><div class="row wrap" style="gap:4px"><button class="link" data-act="healthActive">⟳ Get again</button><button class="link" data-act="healthPaste" data-id="active">Paste</button><button class="link" data-act="healthEdit" data-id="active">✎ Edit</button></div>`
        :`<button class="ghost big" style="margin-bottom:8px" data-act="healthActive">Get Apple Health data</button>${healthPasteBtn()}<button class="link" data-act="healthEdit" data-id="active">Enter by hand</button>`}
      </div>
      <button class="primary big" data-act="saveWorkout">Save workout</button>
      <div class="row between" style="margin-top:6px"><span></span><button class="link" style="color:var(--bad)" data-act="discard">Discard workout</button></div>`;
  }
  if(a.idx<0 && !a.warmup.end){
    return head + `<ol class="tl">
      <li class="exh cur"><div class="eyebrow">Before the first exercise · ${esc(a.type)}</div>
        <div class="titlerow"><div class="exname">Warm-up</div><div class="tbtns"><button class="icon" data-act="wuGear" aria-label="Warm-up settings">⚙</button></div></div>
        ${a.warmup.text?`<div class="exinfo">${esc(a.warmup.text)}</div>`:'<div class="small muted">No warm-up written down yet. Add it with ⚙.</div>'}
        <div class="small muted" style="margin-top:3px">Planned ${a.warmup.minutes||0} min</div></li>
      <li class="ev">Started <b>${fmtTime(a.warmup.start)}</b> · warming up <b data-up="${a.warmup.start}">${fmtClock(Date.now()-a.warmup.start)}</b></li>
      </ol>
      <div class="row between" style="margin-top:10px"><button class="link" data-act="agoOpen" data-v="step">Finished earlier…</button><button class="link" style="color:var(--bad)" data-act="endEarlyOpen">End workout early…</button></div>`;
  }
  return head + exScreen();
}
/* bottom bar during the exercises (rendered into #timer, fixed above the tabs) */
function renderTimer(){
  const box=$('#timer'), a=S.active;
  const warm = a && a.stage==='steps' && a.idx<0 && !a.warmup.end;
  const show = a && VIEW==='workout' && S.profile.onboarded && (inSteps() || warm);
  document.body.classList.toggle('hasdock', !!show);
  if(!show){ box.innerHTML=''; return; }
  const nIdx=nextExIdx(), nx=nIdx>=0? a.exercises[nIdx] : null, e=curEx();
  let html;
  if(warm) html = `<button class="primary big" data-act="warmupDone">Warm-up done${a.exercises[0]?`<span class="sub">Next: ${esc(a.exercises[0].name)}</span>`:''}</button>`;
  else if(a.moving) html = nx? `<button class="big mvb" data-act="arrive">I'm at the machine<span class="sub">${esc(nx.name)}</span></button>` : `<button class="primary big" data-act="arrive">Finish workout<span class="sub">Stretching and how it went</span></button>`;
  else if(a.view!==a.idx) html = `<button class="primary big" data-act="exToCur">Back to current<span class="sub">${esc(e?e.name:'')}</span></button>`;
  else { const none = e && !e.sets.some(x=>x.start||x.end);
    // Skip only until the first set has started; after that it's "Move on" (done sets count)
    const mv = `<button class="big" data-act="exMoveOn">Move on<span class="sub">${nx?'→ '+esc(nx.name):'Finish · stretching next'}</span></button>`;
    html = `${none? `<div class="dockrow"><button class="big danger" data-act="exSkipOpen">⤼ Skip</button>${mv}</div>` : mv}<div class="note">${none?'Nothing ticked: all sets count, time split evenly':'Sets you haven\'t done won\'t count'}</div>`; }
  if(!warm && canResume() && (a.moving || a.view===a.idx)){ const le=a.exercises[lastLeft()];
    html += `<div class="note"><button class="link" data-act="resumeEx">↶ Back to ${esc(le.name)}</button></div>`; }
  box.innerHTML = `<div class="dockbar"><div class="in">${html}</div></div>`;
}
let audioCtx = null;
function unlockAudio(){ try{ if(!audioCtx){ audioCtx = new (window.AudioContext||window.webkitAudioContext)(); } if(audioCtx.state==='suspended') audioCtx.resume(); }catch(e){} }
function beep(n=3){
  if(!S.settings.sound || !audioCtx) return;
  try{ [0,0.25,0.5].slice(0,n).forEach(t=>{ const o=audioCtx.createOscillator(), g=audioCtx.createGain(); o.frequency.value=880; o.connect(g); g.connect(audioCtx.destination);
      const t0=audioCtx.currentTime+t; g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(0.4,t0+0.02); g.gain.exponentialRampToValueAtTime(0.0001,t0+0.18); o.start(t0); o.stop(t0+0.2); }); }catch(e){}
  if(navigator.vibrate) navigator.vibrate(n>1? [200,100,200] : [120]);
}
function tick(){
  const a=S.active; if(!a) return;
  document.querySelectorAll('[data-up]').forEach(el=>el.textContent=fmtClock(Date.now()-+el.dataset.up));
  const eta=$('#woEta'); if(eta){ const h=etaHtml(a); if(eta.innerHTML!==h) eta.innerHTML=h; }
  document.querySelectorAll('[data-rest]').forEach(el=>{
    const len=+el.dataset.len*1000, gone=Date.now()-+el.dataset.rest, left=len-gone, over=left<=0;
    el.classList.toggle('over',over);
    el.querySelector('.t').textContent=(over?'+':'')+fmtClock(Math.abs(left));
    el.querySelector('.lb').textContent=over?'over · go!':'rest left';
    el.querySelector('.rbar').style.width=Math.min(100,len?gone/len*100:100)+'%';
  });
  // beep once when the running rest of the current exercise is over
  const e=curEx();
  if(e && a.stage==='steps' && !a.moving){ const li=liveRestIdx(e); if(li>=0){ const rl=restAfter(e, e.sets[li]), at=e.sets[li].end+rl*1000; if(rl>0 && Date.now()>=at && a.restBeep!==at){ a.restBeep=at; save(false); beep(); }
    else if(rl>=20 && Date.now()>=at-10000 && Date.now()<at && a.restWarn!==at){ a.restWarn=at; save(false); beep(1); } } }
  const el=$('#elapsed'); if(el) el.textContent=fmtClock((a.end||Date.now())-a.start);
  const sc=$('#stepClock'); if(sc){ const st = a.stage==='stretching'? a.stretch.start : a.warmup.start; sc.textContent=fmtClock(Date.now()-st); }
}
setInterval(tick, 500);

/* ---- switching exercises: past the top/bottom edge twice (touch drag or mouse wheel) ---- */
const PULL_AT=60;
function gestureOn(){ return VIEW==='workout' && inSteps() && !$('#modal').innerHTML; }
function atTop(){ return window.scrollY<=3; }
// iOS (home-screen app) can report a viewport height that differs from the scrollable area, so the plain
// innerHeight check never hit the bottom there. Take the most generous viewport height and allow a few px.
function atBottom(){
  const se=document.scrollingElement||document.documentElement, vv=window.visualViewport;
  const vh=Math.max(window.innerHeight, se.clientHeight, vv? vv.height : 0);
  return Math.ceil(window.scrollY) + vh >= se.scrollHeight - 6;
}
// stuck = the finger moved up a good bit but the page did not scroll: we are at the bottom, whatever the numbers say
function edgeDir(goingUp, stuck){
  const a=A();
  if(goingUp && atTop() && a.view>0) return 'up';
  if(!goingUp && (atBottom() || stuck) && a.view<a.exercises.length-1) return 'down';
  return null;
}
function updateEdges(drag){
  ['up','down'].forEach(dir=>{ const el=document.getElementById('edge-'+dir); if(!el) return;
    const d = drag && drag.dir===dir? drag.d : 0, ready=d>=PULL_AT;
    el.classList.toggle('armed', woArmed===dir); el.classList.toggle('ready', ready);
    el.innerHTML=edgeInner(dir, ready);
    if(dir==='up'){ el.classList.toggle('show', d>0 || woArmed==='up'); el.style.paddingTop = d>0? (8+Math.min(d,110))+'px' : ''; }
    else { el.style.paddingBottom=(10+Math.min(d,110))+'px'; if(d) window.scrollTo(0, document.documentElement.scrollHeight); }
  });
}
function edgeGesture(dir){
  if(woArmed===dir){ clearTimeout(woArmT); exSwitch(dir); return; }
  woArmed=dir; clearTimeout(woArmT); woArmT=setTimeout(()=>{ woArmed=null; updateEdges(); },3000); updateEdges();
}
let woPull=null, wAcc=0, wDir=null, wLock=0, wIdle=0;
/* pull-to-refresh on Today / History / Stats / Settings: reloads the data and checks for a new app version */
let ptr=null;
function ptrOn(){ return VIEW!=='workout' && S.profile.onboarded && !$('#modal').innerHTML; }
function ptrShow(d){
  let el=$('#ptr'); if(!el){ el=document.createElement('div'); el.id='ptr'; document.body.appendChild(el); }
  const ready=d>=PULL_AT; el.className=d>0?'on'+(ready?' ready':''):''; el.style.height=Math.min(d,110)+'px';
  el.innerHTML=d>0? `<span class="arw">${ready?'⟳':'↓'}</span>${ready?'Let go to refresh':'Pull to refresh'}` : '';
}
function ptrRefresh(){
  S=load(); render(); if(!window.GymLoader) toast('Refreshed');
  if(window.GymLoader) GymLoader.checkNow(true);
}
/* sheets: drag down (from the top of their content) to close; the page behind never scrolls */
let sh=null;
function innerScroll(el, sheet){ // a scrollable box inside the sheet (textarea, wide list) that can still scroll up
  for(; el && el!==sheet; el=el.parentElement){ if(el.scrollTop>0 && el.scrollHeight>el.clientHeight) return true; }
  return false;
}
function sheetEnd(){
  if(!sh) return; const p=sh; sh=null; if(!p.on) return;
  const el=p.sheet, dt=Math.max(1,Date.now()-p.t), fast=p.d>40 && p.d/dt>0.5;
  el.style.transition='transform .2s ease-out';
  if(p.d>110 || fast){ el.style.transform='translateY(100%)'; setTimeout(()=>{ if($('#modal .sheet')===el) closeModal(); }, 190); }
  else { el.style.transform=''; setTimeout(()=>{ el.style.transition=''; }, 210); }
}
document.addEventListener('touchstart',ev=>{
  const sheet=$('#modal .sheet');
  sh = sheet? {y:ev.touches[0].clientY, x:ev.touches[0].clientX, sheet, d:0, on:false, t:Date.now(), tgt:ev.target} : null;
  woPull = gestureOn()? {y:ev.touches[0].clientY, d:0, dir:null, sy:window.scrollY} : null;
  ptr = ptrOn() && atTop()? {y:ev.touches[0].clientY, d:0} : null;
},{passive:true});
document.addEventListener('touchmove',ev=>{
  if(sh){ const el=sh.sheet, dy=ev.touches[0].clientY-sh.y, dx=ev.touches[0].clientX-sh.x;
    if(!sh.on && dy>6 && Math.abs(dy)>Math.abs(dx) && el.scrollTop<=0 && el.contains(sh.tgt) && !innerScroll(sh.tgt, el)){ sh.on=true; sh.y=ev.touches[0].clientY; sh.t=Date.now(); }
    if(sh.on){ ev.preventDefault(); sh.d=Math.max(0, ev.touches[0].clientY-sh.y); el.style.transition='none'; el.style.transform=`translateY(${sh.d}px)`; return; }
    // keep the page behind still: backdrop, or a sheet that has nothing to scroll in that direction
    const canScroll = el.contains(sh.tgt) && el.scrollHeight>el.clientHeight && (dy<0 ? el.scrollTop+el.clientHeight<el.scrollHeight : el.scrollTop>0);
    if(!canScroll && !innerScroll(sh.tgt, el) && Math.abs(dy)>=Math.abs(dx)) ev.preventDefault();
    return; }
  if(ptr){ const dy=ev.touches[0].clientY-ptr.y;
    if(dy>0 && atTop()){ ev.preventDefault(); ptr.d=dy*0.5; ptrShow(ptr.d); } else if(ptr.d){ ptr.d=0; ptrShow(0); } }
  if(!woPull) return; const dy=ev.touches[0].clientY-woPull.y;
  const stuck = dy<-24 && Math.abs(window.scrollY-woPull.sy)<1;
  const dir = woPull.dir || (dy!==0? edgeDir(dy>0, stuck) : null);
  if(!dir || (dir==='up'&&dy<=0) || (dir==='down'&&dy>=0)){ if(woPull.dir){ woPull.d=0; updateEdges(); } return; }
  ev.preventDefault();
  if(!woPull.dir){ woPull.dir=dir; woPull.y=ev.touches[0].clientY; return; } // measure from where the edge was reached
  woPull.d=Math.abs(dy)*0.5; updateEdges({dir, d:woPull.d});
},{passive:false});
document.addEventListener('touchend',()=>{
  sheetEnd();
  if(ptr){ const p=ptr; ptr=null; ptrShow(0); if(p.d>=PULL_AT) ptrRefresh(); }
  if(!woPull) return; const p=woPull; woPull=null; if(!p.dir) return; updateEdges(); if(p.d>=PULL_AT) edgeGesture(p.dir); });
document.addEventListener('wheel',ev=>{
  if(!gestureOn()) return; const dir=edgeDir(ev.deltaY<0); if(!dir) return;
  ev.preventDefault(); if(Date.now()<wLock) return;
  if(wDir!==dir){ wAcc=0; wDir=dir; }
  wAcc+=Math.abs(ev.deltaY)*0.3; updateEdges({dir, d:wAcc}); clearTimeout(wIdle);
  if(wAcc>=PULL_AT){ wAcc=0; wLock=Date.now()+650; updateEdges(); edgeGesture(dir); } // pause so one long wheel spin counts once
  else wIdle=setTimeout(()=>{ wAcc=0; updateEdges(); },300);
},{passive:false});
window.addEventListener('scroll',()=>{ // scrolling back into the exercise disarms the edge
  if(!woArmed) return; if((woArmed==='up'&&!atTop())||(woArmed==='down'&&!atBottom())){ woArmed=null; updateEdges(); } },{passive:true});
function afterWorkoutRender(){
  if(woScroll==='bottom') window.scrollTo(0, document.documentElement.scrollHeight);
  else if(woScroll==='top') window.scrollTo(0,0);
  woScroll=null; woAnim=null;
}

/* ---- sheets ---- */
function agoSheet(kind){
  const title = kind==='end'? 'End workout early?' : kind==='stretch'? 'When did you finish stretching?' : 'When did you finish the warm-up?';
  const note = kind==='end'? 'The exercise you are at counts with the sets you ticked. The rest are marked as skipped.' : 'Use this if you forgot to tap the button.';
  return `<h2>${title}</h2><p class="small ink2">${note}</p>
  <button class="primary big" data-act="agoPick" data-k="${kind}" data-v="0">${kind==='end'?'Yes, finished now':'Just now'}</button>
  <label class="f">…or this many minutes ago</label>
  <div class="chips">${AGO.map(m=>`<button class="chip" data-act="agoPick" data-k="${kind}" data-v="${m}">${m} min</button>`).join('')}</div>
  <button class="big" style="margin-top:14px" data-act="closeModal">Cancel</button>`;
}
function exGearSheet(){
  const a=A(), e=viewEx(), ws=e.sets.filter(x=>x.warm).length, ns=e.sets.length-ws, v=S.templates[a.key].v||1;
  return `<h2>⚙ ${esc(e.name)}</h2><p class="small ink2" style="margin-top:0">kg and reps are changed directly on the sets.</p>
  ${e.replaces? `<p class="small" style="color:var(--accent);margin:0 0 6px">⇄ Instead of <b>${esc(e.replaces)}</b>. Name and info are saved to this alternative; sets, target and rest go to “${esc(e.replaces)}” in the template.</p>` : ''}
  <label class="f">Name (write “single handedly” here if it's one arm or leg)</label><input id="gName" value="${esc(e.name)}">
  <label class="f">Info under the name (new lines allowed)</label><textarea class="auto" rows="1" id="gInfo" placeholder="e.g. Setting 7 · elbows down">${esc(e.info)}</textarea>
  <div class="grid2"><div><label class="f">Warm-up sets</label><input id="gWarm" inputmode="numeric" value="${ws}"></div><div><label class="f">Working sets</label><input id="gSets" inputmode="numeric" value="${ns}"></div>
  <div><label class="f">Target (reps)</label><input id="gTarget" value="${esc(e.target)}"></div><div><label class="f">Rest (s)</label><input id="gRest" inputmode="numeric" value="${e.rest}"></div></div>
  ${hasWeight(e)? assistBox('id="gAssist"', e.assist) : ''}
  <div class="card" style="background:var(--accent-soft);border:0;margin:12px 0 0;padding:10px"><span class="small"><b>Also update template</b>: today's workout uses it right away. ${esc(keyLabel(a.key))} v${v+1} is saved once when the workout ends (all changes of this workout together); v${v} stays in Settings.</span></div>
  <div class="grid2" style="margin-top:10px"><button class="big" data-act="gearSave" data-v="once">This workout only</button><button class="primary big" data-act="gearSave" data-v="tpl">Also update template</button></div>
  ${canReplace(a.view)? '<button class="big" style="margin-top:10px" data-act="exRepOpen">⇄ Replace with an alternative…</button>' : ''}
  <button class="link" style="color:var(--bad);margin-top:6px" data-act="gearRemove">Remove from template…</button>
  <button class="big" style="margin-top:8px;background:transparent" data-act="closeModal">Cancel</button>`;
}
/* Replace: swap the exercise on screen for an alternative, for this workout only (the template stays).
   Alternatives are remembered per template exercise in S.alts[tplName]; each keeps its own history (linked by name).
   Sets, target, rest and warm-up count stay; kg and reps come from the last time you did the alternative. */
const altKey = e => e.replaces || e.tplName || e.name;
// the exercise you are at (also mid-exercise: done sets stay, see exReplace) or one still to come
function canReplace(i){ const a=A(), e=a.exercises[i]; if(!e || e.skipped) return false;
  return i===a.idx? !a.moving : !e.arrived && !e.sets.some(x=>x.start||x.end); }
function exReplace(def, toTpl){
  const a=A(), i=a.view, e=a.exercises[i], orig=altKey(e);
  const origDef = e.replaces? e.origDef : {name:e.name, info:e.info, kind:e.kind, muscle:e.muscle, assist:!!e.assist};
  // sets already done here: the done part stays as its own finished entry, the alternative takes over the sets still to do
  const split = e.sets.some(x=>x.start||x.end), ts=Date.now();
  if(split) stopRunning(e, ts);
  const todo = split? e.sets.filter(x=>!x.end) : e.sets, ws=todo.filter(x=>x.warm).length;
  const back = def.name===orig;
  const n=buildExercise({name:def.name, info:def.info||'', kind:def.kind||e.kind, assist:!!def.assist, muscle:def.muscle||e.muscle, target:e.target, rest:e.rest, sets:Math.max(1, todo.length-ws), warm:ws});
  Object.assign(n, {tplName:e.tplName, arrived: split? ts : e.arrived});
  const place = () => { if(split){ e.sets=e.sets.filter(x=>x.end); e.left=ts; a.exercises.splice(i+1, 0, n); a.idx=a.view=i+1; } else a.exercises[i]=n; woFocus=null; };
  if(!back){ n.replaces=orig; n.origDef=origDef;
    const L=S.alts[orig]=(S.alts[orig]||[]).filter(x=>x.name!==def.name);
    L.unshift({name:def.name, info:def.info||'', kind:n.kind, muscle:n.muscle, assist:!!n.assist}); }
  if(toTpl && !back){ // the alternative becomes the template exercise; the old one stays as its alternative
    tplChange(a.key, `Replaced “${orig}” with “${def.name}”`, tp=>{ const te=tp.exercises.find(x=>x.name===e.tplName);
      if(te) Object.assign(te, {name:def.name, info:def.info||'', kind:n.kind, muscle:n.muscle, assist:!!n.assist}); });
    const L=(S.alts[orig]||[]).filter(x=>x.name!==def.name); L.unshift(origDef); delete S.alts[orig]; S.alts[def.name]=L;
    n.tplName=def.name; delete n.replaces; delete n.origDef;
    place(); toast(`${def.name} replaces ${orig} in the template. ${tplPendingNote()}`); return;
  }
  place();
  toast(split? `Done sets stay with ${e.name}. The rest: ${def.name}` : back? `Back to ${orig}` : `${def.name} instead of ${orig} · this workout only`);
}
function exRepSheet(){
  const e=viewEx(), orig=altKey(e), L=S.alts[orig]||[];
  const row=(x, act, i, del)=>`<div class="list-item"><div style="flex:1;min-width:0">${esc(x.name)}<div class="small muted">${esc(x.info||KINDS[x.kind]||'')}</div></div>${del? `<button class="icon" data-act="exRepDel" data-i="${i}" aria-label="Forget this alternative">×</button><button class="icon" data-act="exRepPick" data-v="tpl" data-i="${i}" aria-label="Use it and put it in the template">📌</button>` : ''}<button class="primary" style="padding:6px 10px" data-act="${act}" data-i="${i}">Use</button></div>`;
  const items=[e.replaces? row(e.origDef||{name:orig}, 'exRepBack', -1, false) : '', ...L.map((x,i)=>x.name===e.name? '' : row(x, 'exRepPick', i, true))].join('');
  return `<h2>⇄ Replace ${esc(orig)}</h2><p class="small ink2" style="margin-top:0">Machine different or taken? Do another exercise in its place, <b>this workout only</b>. The template and the order stay. Sets, target and rest stay; kg and reps come from the last time you did the alternative. It is remembered as an alternative for next time. 📌 or “Also in template” puts it into the template instead (the old one becomes its alternative).</p>
  ${e.sets.some(x=>x.end)? `<p class="small" style="color:var(--accent);margin-top:0">You already did ${e.sets.filter(x=>x.end).length} set(s): they stay with ${esc(e.name)}, the alternative gets the ${e.sets.filter(x=>!x.end).length} set(s) still to do.</p>` : ''}
  ${items || '<p class="small muted">No alternatives yet.</p>'}
  <h3 style="margin:14px 0 4px">New alternative</h3>
  <label class="f">Name</label><input id="rName" placeholder="e.g. Leg Press 45° (other machine)">
  <label class="f">Info (new lines allowed)</label><textarea class="auto" rows="1" id="rInfo" placeholder="e.g. Seat 5 · feet high"></textarea>
  <div class="grid2"><div><label class="f">Type</label><select id="rKind">${Object.entries(KINDS).map(([k,l])=>`<option value="${k}" ${k===e.kind?'selected':''}>${l}</option>`).join('')}</select></div>
  <div><label class="f">Muscle</label><select id="rMuscle">${MUSCLES.map(m=>`<option ${m===e.muscle?'selected':''}>${m}</option>`).join('')}</select></div></div>
  ${assistBox('id="rAssist"', false)}
  <div class="grid2" style="margin-top:12px"><button class="big" data-act="exRepNew" data-v="once">This workout only</button><button class="primary big" data-act="exRepNew" data-v="tpl">Also in template</button></div>
  <button class="big" style="margin-top:8px;background:transparent" data-act="closeModal">Cancel</button>`;
}
function exMoveSheet(){
  const a=A(), c=curEx(), fresh = c && !a.moving && !c.sets.some(s=>s.start||s.end);
  const li=a.exercises.map((x,i)=>{
    const tag = i===a.idx? '<span class="pill" style="color:var(--accent)">now</span>' : x.skipped? '<span class="pill" style="color:var(--bad)">skipped</span>' : x.arrived? '<span class="pill" style="color:var(--good)">done</span>' : '';
    const can = i>a.idx && !x.arrived;
    const ctl = can? `<button class="icon" data-act="exUp" data-i="${i}" ${i-1<=a.idx?'disabled':''} aria-label="Earlier">↑</button><button class="icon" data-act="exDown" data-i="${i}" ${i===a.exercises.length-1?'disabled':''} aria-label="Later">↓</button><button class="primary" style="padding:6px 10px" data-act="exDoNext" data-i="${i}">${fresh?'Do now':'Do next'}</button>` : '';
    return `<div class="list-item"><div style="flex:1;min-width:0">${esc(x.name)}<div class="small muted">${exSummary(x)}</div></div>${tag}${ctl}</div>`; }).join('');
  return `<h2>Move exercises</h2><p class="small ink2" style="margin-top:0">Machine taken? Pick what you do next. The order only changes for this workout.</p>${li}
  <button class="big" style="margin-top:10px" data-act="closeModal">Done</button>`;
}
function exAddSheet(){
  return `<h2>Add exercise</h2><p class="small ink2" style="margin-top:0">It comes right after the current exercise.</p>
  <label class="f">Name</label><input id="aName" placeholder="e.g. Reverse Flys single handedly">
  <label class="f">Info (new lines allowed)</label><textarea class="auto" rows="1" id="aInfo" placeholder="e.g. Bench at 45°"></textarea>
  <div class="grid2"><div><label class="f">Type</label><select id="aKind">${Object.entries(KINDS).map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></div>
  <div><label class="f">Muscle</label><select id="aMuscle">${MUSCLES.map(m=>`<option>${m}</option>`).join('')}</select></div></div>
  ${assistBox('id="aAssist"', false)}
  <div class="grid3"><div><label class="f">Sets</label><input id="aSets" inputmode="numeric" value="3"></div><div><label class="f">kg</label><input id="aW" inputmode="decimal" value=""></div><div><label class="f">Reps</label><input id="aR" inputmode="numeric" value="10"></div></div>
  <label class="f">Rest (s)</label><input id="aRest" inputmode="numeric" value="${S.settings.defaultRest}">
  <div class="grid2" style="margin-top:12px"><button class="big" data-act="exAdd" data-v="once">This workout only</button><button class="primary big" data-act="exAdd" data-v="tpl">Also add to template</button></div>
  <button class="big" style="margin-top:8px;background:transparent" data-act="closeModal">Cancel</button>`;
}
function exSkipSheet(){ const e=curEx();
  return `<h2>Skip ${esc(e.name)}?</h2><p class="small ink2">${e.sets.some(x=>x.end)?'The sets you already ticked still count. ':''}Moving to the next exercise starts now.</p>
  <div class="grid2"><button class="big" data-act="closeModal">Cancel</button><button class="big no" data-act="exSkip">Skip exercise</button></div>`; }
let startMode='gym';
function startSheet(){
  const tp=todayPlan(), planned = tp.key && tp.key!=='rest';
  const plan = planned? {key:tp.key} : nextPlan();
  const seg = `<div class="seg"><button class="${startMode==='gym'?'on':''}" data-act="startMode" data-v="gym">🏋️ Gym workout</button><button class="${startMode==='act'?'on':''}" data-act="startMode" data-v="act">⛳ Other activity</button></div>`;
  if(startMode==='act'){
    const recent=[...new Set(sortSessions(S.sessions.filter(s=>s.activity)).reverse().map(s=>s.activity))].slice(0,6);
    return `<h2>Log an activity</h2>${seg}
    <p class="small ink2" style="margin-top:0">Golf, swimming, a hike … It shows in your calendar and history but doesn't change your training plan.</p>
    <label class="f">What did you do?</label><input id="acName" placeholder="e.g. Golf" autocomplete="off">
    ${recent.length?`<div class="chips" style="margin-top:6px">${recent.map(n=>`<button class="chip" data-act="acPick" data-v="${esc(n)}">${esc(n)}</button>`).join('')}</div>`:''}
    <label class="f">How long (min)</label><input id="acMin" inputmode="numeric" placeholder="e.g. 90">
    <label class="f">Finished</label><select id="acAgo"><option value="0">Just now</option>${[15,30,60,120,180,240].map(m=>`<option value="${m}">${m>=60?m/60+' h':m+' min'} ago</option>`).join('')}</select>
    <div class="grid2" style="margin-top:16px"><button class="big" data-act="closeModal">Cancel</button><button class="primary big" data-act="acSave">Save activity</button></div>`;
  }
  return `<h2>Start workout?</h2>${seg}
  <label class="f">What are you training today?</label>
  <select id="stKey">${WORKOUTS.map(w=>`<option value="${w.key}" ${w.key===plan.key?'selected':''}>${w.label}${w.key===plan.key?(planned?' (planned today)':' (next in rotation)'):''}</option>`).join('')}</select>
  <p class="small muted" style="margin:4px 0 0">Doing something else than planned is fine: the plan for the coming days adjusts.</p>
  <label class="f">Started</label>
  <select id="stAgo"><option value="0">Now</option>${[5,10,15,20,30,45,60].map(m=>`<option value="${m}">${m} min ago</option>`).join('')}</select>
  <div class="grid2" style="margin-top:16px"><button class="big" data-act="closeModal">Cancel</button><button class="primary big" data-act="startGo">Yes, start</button></div>`;
}
function saveWorkout(){
  const a=A(), newV=tplCommit();
  const bwv = num(a.post && a.post.bw); if(bwv) upsertBW(a.date,bwv);
  const prs=[];
  a.exercises.forEach(e=>{ if(!hasWeight(e)) return; const best=Math.max(0,...e.sets.filter(s=>s.done&&!s.warm).map(s=>e1rm(e,s,a.date))); const prev=bestE1RM(e.name); if(best>0 && prev>0 && best>prev) prs.push(e.name); });
  const ses = { id:a.id, date:a.date, type:a.type, boulder:a.boulder, status:'done', start:a.start, end:a.end, tplKey:a.key, tplV:a.tplV,
    warmup:a.warmup, exercises:a.exercises.map(e=>{ const done=e.sets.filter(s=>s.done);
      return Object.assign({}, e, {undo:undefined, sets:done.filter(s=>!s.warm), warm:done.filter(s=>s.warm), start:e.arrived, end:e.left, skipped:e.skipped||!done.length}); }),
    pre:a.pre, post:a.post, notes:a.notes, stretch:a.stretch, context:a.context, health:a.health };
  S.sessions.push(ses); S.active=null;
  if(S.healthPending && S.healthPending.target==='active') S.healthPending=null;
  save(); go('today');
  toast((prs.length? `Saved. New PR: ${prs.join(', ')} 🎉` : 'Workout saved 💪') + (newV? ` · ${keyLabel(ses.tplKey)} v${newV} saved` : ''));
  if(S.settings.icloudAuto) saveToICloud();
}
function bestE1RM(name){ let best=0; doneSessions().forEach(ses=>(ses.exercises||[]).forEach(e=>{ if(e.name===name) e.sets.forEach(s=>{ if(s.done) best=Math.max(best,e1rm(e,s,ses.date)); }); })); return best; }
function upsertBW(date,kg){ const i=S.bodyweight.findIndex(b=>b.date===date); if(i>=0) S.bodyweight[i].kg=kg; else S.bodyweight.push({date,kg}); }

/* ---- skip ---- */
// One sheet for logging a skip and for adding a day afterwards: switch between "Workout" and "Skip".
let skipDraft=null;
function newDraft(o){ const np=nextPlan(); return Object.assign({mode:'skip', showMode:false, type:np.type, key:np.key, date:iso(), reason:'', instead:'', minutes:'', worth:null, note:''}, o); }
function skipSheet(){
  const d=skipDraft, isSkip = d.mode==='skip';
  const modeSeg = d.showMode? `<div class="seg"><button class="${d.mode==='done'?'on':''}" data-act="entMode" data-v="done">💪 Workout</button><button class="${isSkip?'on':''}" data-act="entMode" data-v="skip">✕ Skip</button><button class="${d.mode==='move'?'on':''}" data-act="entMode" data-v="move">↔ Moved</button></div>` : '';
  if(d.mode==='move'){
    const from=d.date, key=plannedKeyOn(from), cands=moveCandidates(from), sel=cands.find(c=>c.date===d.moveTo), today=iso();
    return `<div class="row between"><h2 style="margin:0">${d.showMode?'Add entry':'Move workout'}</h2><button class="link" data-act="manual" data-v="move">ⓘ How moving works</button></div>${modeSeg}
    <p class="small ink2">${fmtDate(from)}${from>=today?` (<b>${esc(keyLabel(key))}</b>)`:''} becomes a rest day. The day you pick becomes a training day with the <b>next workout of your rotation</b>; the days after it adjust. Not counted as a skip.</p>
    <label class="f">Move to</label>
    ${cands.length? `<div class="chips">${cands.map(c=>`<button class="chip ${d.moveTo===c.date?'on':''}" data-act="mvPick" data-v="${c.date}">${fmtDate(c.date)} ${c.ok?'✓':'⚠'+c.run}</button>`).join('')}</div>`
      : '<p class="small" style="color:var(--warn)">No free day within 3 days. Log it as a skip instead.</p>'}
    ${sel? `<p class="small ink2" style="margin:8px 0 0">${sel.wasTraining? `${fmtDate(sel.date)} is already a training day: your following workouts shift by one day.` : `${fmtDate(sel.date)} was a rest day and becomes a training day.`}</p>
      ${sel.ok? `<p class="small ok">✓ Fine for your routine: ${sel.run} training day${sel.run>1?'s':''} in a row.</p>`
      : `<p class="small err">⚠ That makes ${sel.run} training days in a row (your limit: ${maxInRow()}). Possible, but recovery comes first.</p>`}` : ''}
    ${sel && sel.date<today? `<label class="f">What did you train on ${fmtDate(sel.date)}?</label><select id="enKey">${WORKOUTS.map(w=>`<option value="${w.key}" ${d.key===w.key?'selected':''}>${w.label}</option>`).join('')}<option value="">Didn't train that day either</option></select>` : ''}
    <div class="grid2" style="margin-top:16px"><button class="big" data-act="closeModal">Cancel</button>
      <button class="big ${sel && !sel.ok?'danger':'primary'}" data-act="mvSave" ${sel?'':'disabled'}>${sel && !sel.ok?'Move anyway':'Save move'}</button></div>`;
  }
  if(!isSkip) return `<h2>Add entry</h2>${modeSeg}
  <label class="f">Date</label><input type="date" id="skDate" value="${esc(d.date)}">
  <label class="f">Which workout did you do?</label><select id="enKey">${WORKOUTS.map(w=>`<option value="${w.key}" ${d.key===w.key?'selected':''}>${w.label}</option>`).join('')}</select>
  <label class="f">Note (optional)</label><input id="skNote" value="${esc(d.note)}">
  <p class="small muted">Saved without set details. The plan for the coming days adjusts to it.</p>
  <div class="grid2" style="margin-top:16px"><button class="big" data-act="closeModal">Cancel</button><button class="big primary" data-act="entSave">Save workout</button></div>`;
  return `<h2>${d.showMode?'Add entry':'Log skip'}</h2>${modeSeg}
  <p class="small ink2">This counts as an official skip.${S.settings.skipAdvances?'':' The skipped workout moves to the next training day.'}</p>
  <label class="f">Workout skipped</label><select id="skType">${TYPES.map(t=>`<option ${d.type===t?'selected':''}>${t}</option>`).join('')}</select>
  <label class="f">Date</label><input type="date" id="skDate" value="${esc(d.date)}">
  <label class="f">Reason</label><div class="chips">${SKIP_REASONS.map(r=>`<button class="chip ${d.reason===r?'on':''}" data-act="skReason" data-v="${esc(r)}">${esc(r)}</button>`).join('')}</div>
  <label class="f">What did you do instead? (opportunity cost)</label><input id="skInstead" value="${esc(d.instead)}" placeholder="e.g. dinner with friends, overtime">
  <label class="f">Time gained (min)</label><input id="skMin" inputmode="numeric" value="${esc(d.minutes)}" placeholder="e.g. 90">
  <label class="f">Was it worth it?</label>
  <div class="scale">${[-2,-1,0,1,2].map(n=>`<button class="chip ${d.worth===n?'on':''}" data-act="skWorth" data-v="${n}">${['Not at all','No','Neutral','Yes','Clearly'][n+2]}</button>`).join('')}</div>
  <label class="f">Note</label><input id="skNote" value="${esc(d.note)}">
  <div class="grid2" style="margin-top:16px"><button class="big" data-act="closeModal">Cancel</button><button class="big no" data-act="skSave">Log skip</button></div>`;
}
function readSkipInputs(){
  const val = id => { const el=document.getElementById(id); return el? el.value : null; };
  const map = {type:'skType', key:'enKey', date:'skDate', instead:'skInstead', minutes:'skMin', note:'skNote'};
  for(const [k,id] of Object.entries(map)){ const v=val(id); if(v!=null) skipDraft[k]=v; }
  if(!skipDraft.date) skipDraft.date=iso();
}

/* ================= HISTORY & DAY DETAILS ================= */
// Month calendar (used in History and Stats): green = trained, red = skipped, labels = planned, ? = no entry
function monthCalendarHtml(){
  const [y,m] = calMonth.split('-').map(Number);
  const first = new Date(y,m-1,1), startPad=(first.getDay()+6)%7, daysIn=new Date(y,m,0).getDate(), today=iso();
  const firstDay = `${y}-${pad(m)}-01`, lastDay = `${y}-${pad(m)}-${pad(daysIn)}`;
  let cells = CAL_HEAD;
  for(let i=0;i<startPad;i++) cells+='<div class="c out"></div>';
  const planMap = planMapUntil(lastDay), missing = unaccountedDays();
  for(let d=1; d<=daysIn; d++) cells += calCell(`${y}-${pad(m)}-${pad(d)}`, planMap, missing, false);
  const inMonth = S.sessions.filter(s=>s.date>=firstDay && s.date<=lastDay);
  const done = inMonth.filter(s=>s.status==='done').length, skips = inMonth.filter(s=>s.status==='skip').length;
  const moved = S.moves.filter(x=>x.from>=firstDay && x.from<=lastDay).length;
  const planned = Object.values(planMap).filter(p=>p.date>=firstDay && p.date<=lastDay && p.date>=today && p.key && p.key!=='rest').length;
  const adher = done+skips? Math.round(done/(done+skips)*100)+'%' : '—';
  return `<div class="card"><div class="row between" style="margin-bottom:8px"><button class="icon ghost" data-act="calNav" data-v="-1">‹</button><b>${MONTHS[m-1]} ${y}</b><button class="icon ghost" data-act="calNav" data-v="1">›</button></div>
    <div class="cal">${cells}</div>
    <div class="grid3" style="margin-top:10px"><div class="stat"><div class="v" style="color:var(--good)">${done}</div><div class="l">Workouts</div></div>
      <div class="stat"><div class="v" style="color:${skips?'var(--bad)':'inherit'}">${skips}</div><div class="l">Skips${moved?` · ${moved} moved`:''}</div></div>
      <div class="stat"><div class="v">${adher}</div><div class="l">Adherence${planned?` · ${planned} still planned`:''}</div></div></div>
    ${CAL_LEGEND}</div>`;
}
function viewHistory(){
  let list = sortSessions(S.sessions).reverse();
  if(histFilter!=='all') list = list.filter(s=> histFilter==='skip'? s.status==='skip' : s.type===histFilter && s.status==='done');
  const seg = ['all','Push','Legs','Pull','skip'].map(k=>`<button class="${histFilter===k?'on':''}" data-act="histF" data-v="${k}">${k==='all'?'All':k==='skip'?'Skips':k}</button>`).join('');
  const items = list.map(s=>{
    const isSkip=s.status==='skip';
    const sub = s.activity? `Activity${s.start&&s.end?' · '+fmtDur(s.end-s.start):''}` : isSkip ? `Skip · ${esc(s.skip?.reason||'')}${s.skip?.instead?' · '+esc(s.skip.instead):''}`
      : `${sessionSets(s)} sets · ${fmtNum(sessionVolume(s))} kg${s.end&&s.start?' · '+fmtDur(s.end-s.start):''}${s.stretch?(s.stretch.did?' · stretched':' · no stretch'):''}`;
    return `<div class="list-item" data-act="day" data-v="${s.date}">
      <span class="dot" style="background:${isSkip?'var(--bad)':s.activity?'var(--muted)':`var(--${s.type.toLowerCase()})`}"></span>
      <div style="flex:1"><div><b>${esc(s.activity||s.type)}${s.boulder?' + Boulder':''}</b> <span class="muted small">${fmtDate(s.date)} ${s.date.slice(0,4)}</span></div><div class="small ink2">${sub}</div></div>
      <span class="muted">›</span></div>`;
  }).join('');
  return `<h1>History</h1>
  ${monthCalendarHtml()}
  <div class="seg">${seg}</div>
  <div class="card">${items||'<div class="empty">Nothing logged yet.</div>'}</div>
  <button class="ghost big" data-act="manualOpen">+ Add past session or skip</button>`;
}
// Finished workout as one line from top to bottom (sessions recorded with the set flow, i.e. exercises with "arrived")
function recordTimeline(s){
  const exs=s.exercises||[]; let mv=0, ar=0, st=0, rs=0, rows=[];
  const wu = s.warmup&&s.warmup.end? s.warmup.end-s.warmup.start : 0;
  rows.push(`<li class="ev">Started <b>${fmtTime(s.start)}</b>${wu?` · warm-up <b>${fmtClock(wu)}</b>`:''}</li>`);
  exs.forEach((e,i)=>{
    const all=[...(e.warm||[]).map(x=>Object.assign({},x,{warm:true})), ...e.sets].filter(x=>x.done);
    const timed=all.filter(x=>x.start&&x.end).sort((p,q)=>p.start-q.start);
    if(timed[0] && e.arrived) ar += Math.max(0, timed[0].start-e.arrived);
    timed.forEach((x,j)=>{ st+=x.end-x.start; if(j) rs+=Math.max(0, x.start-timed[j-1].end); });
    const prev = prevOccurrence(e.name, s), d = prev && e.sets.length? topVal(e)-topVal(prev) : null;
    rows.push(`<li class="exh ${e.skipped&&!all.length?'skp':'past'}"><div class="eyebrow">Exercise ${i+1} · ${esc(e.muscle||'')}${e.skipped&&!all.length?' · skipped':e.start&&e.end?' · '+fmtClock(e.end-e.start):''}</div>
      <div class="exname sm">${esc(e.name)}</div>${e.info?`<div class="exinfo">${esc(e.info)}</div>`:''}
      ${all.length? `<div class="small">${d==null?'<span class="muted">first time</span>':deltaHtml(d,unitOf(e),isAssist(e))+' <span class="muted">vs. last time</span>'}</div>`:''}</li>`);
    if(e.arrived && timed[0]) rows.push(`<li class="ev">Arrived <b>${fmtTime(e.arrived)}</b> · setting up <b>${fmtClock(timed[0].start-e.arrived)}</b></li>`);
    let wi=0, si=0, head=false;
    timed.forEach((x,j)=>{
      if(x.warm && j===0) rows.push('<li class="div">Warm-up sets</li>');
      if(!x.warm && !head){ head=true; if(wi) rows.push('<li class="div">Working sets</li>'); }
      if(j) rows.push(`<li class="rst"><div class="rest">Rest <b>${x.pressed?'':'~'}${fmtClock(x.start-timed[j-1].end)}</b></div></li>`);
      rows.push(`<li class="done"><div class="set rec done"><div class="n">${x.warm?'W'+(++wi):++si}</div><div class="val">${setVal(e,x)}</div><div class="btns"><span class="sdur">${x.est?'~':''}${fmtClock(x.end-x.start)}${perRep(e,x)}</span><span class="okm">✓</span></div></div></li>`);
    });
    const n=exs[i+1]; if(e.end && n && n.arrived){ mv+=Math.max(0, n.arrived-e.end); rows.push(`<li class="mvl"><div class="mvrow">Moving <b>${fmtClock(n.arrived-e.end)}</b></div></li>`); }
  });
  if(s.stretch&&s.stretch.did&&s.stretch.end) rows.push(`<li class="ev">Stretching <b>${fmtDur(s.stretch.end-s.stretch.start)}</b></li>`);
  if(s.end) rows.push(`<li class="ev">Finished <b>${fmtTime(s.end)}</b></li>`);
  const tot=wu+mv+ar+st+rs||1, seg=(k,v,l)=>v>0?`<div class="${k}" style="flex:${v/tot}">${v/tot>.1?l:''}</div>`:'';
  return `<div class="strip">${seg('k-wu',wu,'Warm-up')}${seg('k-st',st,'Sets')}${seg('k-rs',rs,'Rest')}${seg('k-ar',ar,'Setup')}${seg('k-mv',mv,'Moving')}</div>
    <div class="legend" style="margin:6px 0 4px"><span><i class="k-wu"></i>Warm-up ${fmtDur(wu)}</span><span><i class="k-st"></i>Sets ${fmtDur(st)}</span><span><i class="k-rs"></i>Rest ${fmtDur(rs)}</span><span><i class="k-ar"></i>Setup ${fmtDur(ar)}</span><span><i class="k-mv"></i>Moving ${fmtDur(mv)}</span></div>
    <ol class="tl">${rows.join('')}</ol>`;
}
function sessionDetail(s){
  if(s.status==='skip'){
    const k=s.skip||{};
    return `<div class="card"><h2 style="color:var(--bad)">✕ ${esc(s.type)} skipped</h2><table class="tbl"><tr><td>Reason</td><td>${esc(k.reason)}</td></tr><tr><td>Instead</td><td>${esc(k.instead||'—')}</td></tr><tr><td>Time gained</td><td>${k.minutes?esc(k.minutes)+' min':'—'}</td></tr><tr><td>Worth it</td><td>${k.worth!=null?['Not at all','No','Neutral','Yes','Clearly'][k.worth+2]:'—'}</td></tr><tr><td>Note</td><td>${esc(k.note||'—')}</td></tr></table>
      <button class="link" style="color:var(--bad)" data-act="delSes" data-id="${s.id}">Delete entry</button></div>`;
  }
  const p=s.pre||{}, q=s.post||{}, h=s.health;
  if(s.activity) return `<div class="card"><h2>${esc(s.activity)} <span class="pill">activity</span></h2>
    <div class="small ink2">${s.start&&s.end?`${fmtTime(s.start)}–${fmtTime(s.end)} · ${fmtDur(s.end-s.start)}`:'No time given'}</div>
    ${h? `<p class="small" style="margin-bottom:0">${healthLine(h)}</p>`:''}${sesHealthBtns(s)}
    <button class="link" style="color:var(--bad)" data-act="delSes" data-id="${s.id}">Delete activity</button></div>`;
  const exs = (s.exercises||[]).some(e=>e.arrived)? recordTimeline(s) : (s.exercises||[]).map(e=>{
    const prev = prevOccurrence(e.name, s);
    const d = prev && !e.skipped && e.sets.length? topVal(e)-topVal(prev) : null;
    return `<div style="padding:8px 0;border-bottom:1px solid var(--line)">
      <div class="row between"><b>${esc(e.name)}</b><span class="small muted">${e.start&&e.end?fmtDur(e.end-e.start):''}</span></div>
      ${e.skipped||!e.sets.length? '<div class="small" style="color:var(--bad)">skipped</div>' :
      `<div class="small ink2">${e.sets.map(x=>esc(setLabel(e,x))).join(' · ')}</div>
       <div class="small">${d==null?'<span class="muted">first time</span>':deltaHtml(d,unitOf(e),isAssist(e))+' <span class="muted">vs. last time</span>'}</div>`}</div>`;
  }).join('') || '<p class="muted small">No exercise details.</p>';
  return `<div class="card">
    <h2><span class="t-${s.type}">${esc(s.type)}${s.boulder?' + Bouldering':''}</span></h2>
    <div class="small ink2">${s.start&&s.end?`${fmtTime(s.start)}–${fmtTime(s.end)} · ${fmtDur(s.end-s.start)} · `:''}${sessionSets(s)} sets · ${fmtNum(sessionVolume(s))} kg volume</div>
    <div class="chips" style="margin:8px 0">
      ${s.stretch? `<span class="pill" style="color:${s.stretch.did?'var(--good)':'var(--bad)'}">${s.stretch.did?'✓ stretched':'✕ no stretch'}</span>`:''}
      ${s.context? `<span class="pill">${s.context==='limited'?'⏱ time-limited':'🧘 no plans after'}</span>`:''}
      ${s.warmup&&s.warmup.start&&s.warmup.end? `<span class="pill">warm-up ${fmtDur(s.warmup.end-s.warmup.start)}</span>`:''}
    </div>
    ${exs}
    <table class="tbl" style="margin-top:8px"><tr><td>Energy before</td><td>${p.energy||'—'}</td><td>Feeling</td><td>${q.feeling||'—'}</td></tr><tr><td>Motivation</td><td>${p.motivation||'—'}</td><td></td><td></td></tr><tr><td>Soreness</td><td>${p.soreness||'—'}</td><td>RPE</td><td>${q.rpe||'—'}</td></tr><tr><td>Sleep</td><td>${p.sleep||'—'}</td><td>Power</td><td>${q.power||'—'}</td></tr></table>
    ${h? `<p class="small" style="margin-bottom:0">${healthLine(h)}</p>`:''}${sesHealthBtns(s)}
    ${s.notes?`<p class="small">${esc(s.notes)}</p>`:''}
    <button class="link" style="color:var(--bad)" data-act="delSes" data-id="${s.id}">Delete workout</button></div>`;
}
// "Get" runs the Shortcut; "Paste" is always there (also after the app was closed in between) and targets this workout
function sesHealthBtns(s){
  const waiting = S.healthPending && S.healthPending.target===s.id;
  if(s.health) return `<div class="row wrap" style="gap:4px;margin-top:2px">${s.start&&s.end?`<button class="link" data-act="healthSes" data-id="${s.id}">⟳ Get again</button>`:''}
    <button class="link" data-act="healthPaste" data-id="${s.id}">Paste</button><button class="link" data-act="healthEdit" data-id="${s.id}">✎ Edit</button></div>`;
  return `${s.start&&s.end?`<div class="grid2" style="margin-top:8px"><button class="ghost big" data-act="healthSes" data-id="${s.id}">Get Apple Health data</button>
    <button class="${waiting?'primary':'ghost'} big" data-act="healthPaste" data-id="${s.id}">Paste result</button></div>`:''}
    <button class="link" data-act="healthEdit" data-id="${s.id}">Enter Apple Health data by hand</button>`;
}
const healthLine = h => `👟 ${h.steps} steps · 🔥 ${h.kcal} kcal · ❤️ avg ${h.hrAvg||'—'} / max ${h.hrMax||'—'}`;
function healthTarget(id){ return id==='active'? S.active : S.sessions.find(x=>x.id===id); }
function healthEditSheet(id){
  const o=healthTarget(id); if(!o) return; const h=o.health||{};
  const f=(k,l)=>`<div><label class="f">${l}</label><input id="he-${k}" inputmode="numeric" value="${h[k]!=null?h[k]:''}"></div>`;
  openModal(`<h2>Apple Health data</h2><div class="grid2">${f('steps','Steps')}${f('kcal','Active kcal')}${f('hrAvg','Heart rate avg')}${f('hrMax','Heart rate max')}</div>
    <div class="grid2" style="margin-top:14px"><button class="big" data-act="healthEditCancel">Cancel</button><button class="primary big" data-act="healthEditSave" data-id="${id}">Save</button></div>
    ${o.health?`<button class="link" style="color:var(--bad)" data-act="healthRemove" data-id="${id}">Remove Apple Health data</button>`:''}`);
}
function healthEditDone(id, h){
  const o=healthTarget(id); if(o) o.health=h;
  const d=dayOpen; save(); closeModal(); render(); if(d){ dayOpen=d; openModal(daySheet(d)); }
}
let dayOpen=null;
function daySheet(date){
  const list = sortSessions(S.sessions.filter(s=>s.date===date)), today=iso();
  const mv = S.moves.find(m=>m.from===date || m.to===date);
  let planHtml = mv? `<div class="card" style="border-color:var(--warn)"><h3>↔ Moved workout</h3>
    <p class="small ink2" style="margin:0">Training moved from <b>${fmtDate(mv.from)}</b> to <b>${fmtDate(mv.to)}</b>${mv.ok===false?' (more days in a row than your limit)':''}.</p>
    <button class="link" data-act="undoMove" data-v="${mv.id}">Undo move</button></div>` : '';
  const gymList = list.filter(isGym);
  if(date>=today && !gymList.length && !(mv && mv.from===date)){
    const pin = S.planPins[date]==='train'? '' : S.planPins[date], auto = autoKeyFor(date);
    const opts = [['', `Auto${auto?' ('+keyLabel(auto)+')':''}`], ...PLAN_KEYS.map(k=>[k,keyLabel(k)]), ['rest','Rest']];
    const p = planFor(date);
    planHtml += `<div class="card"><h3>Plan for this day</h3>
      <div class="chips">${opts.map(([k,l])=>`<button class="chip ${(pin||'')===k?'on':''}" data-act="pin" data-d="${date}" data-v="${k}">${k?'📌 ':''}${esc(l)}</button>`).join('')}</div>
      <p class="small muted" style="margin:8px 0 0">${pin? 'Fixed: this day keeps this plan, whatever happens before it.' : 'Auto follows your split and shifts when you skip or train something else.'}</p>
      ${p && p.key && p.key!=='rest' && !mv? `<button class="big mvbtn" style="margin-top:8px" data-act="moveOpen" data-v="${date}">↔ Move this workout to a rest day</button>` : ''}</div>`;
  } else if(date<today && !gymList.length && unaccountedDays().includes(date)){
    planHtml += `<div class="card" style="border-color:var(--warn)"><h3>Planned training, nothing logged</h3><div class="grid3">
      <button class="no" data-act="missSkip" data-v="${date}">Skipped</button><button data-act="manualOpen" data-v="${date}">Trained</button><button class="mvbtn" data-act="moveOpen" data-v="${date}">Moved</button></div>
      <button class="link" style="font-size:12px" data-act="missRest" data-v="${date}">It was planned wrong, it was a rest day</button></div>`;
  }
  return `<div class="row between"><h2 style="margin:0">${fmtDate(date)} ${date.slice(0,4)}</h2><button class="icon" data-act="closeModal">✕</button></div>
  <div style="margin-top:12px">${planHtml}${list.map(sessionDetail).join('') || (planHtml && date>=today? '' : `<div class="empty">${isRestDay(date)?'Rest day. ':''}Nothing logged.</div>`)}</div>
  <button class="ghost big" data-act="manualOpen" data-v="${date}">+ Add entry for this day</button>`;
}

/* ================= STATS ================= */
function movesCardHtml(from){
  const mv = S.moves.filter(m=>m.from>=from).sort((a,b)=>a.from<b.from?1:-1);
  const done = S.sessions.filter(s=>s.date>=from && s.status==='done').length, skips = S.sessions.filter(s=>s.date>=from && s.status==='skip').length;
  if(!mv.length) return `<div class="empty small">No moved workouts in this period. Move one from Today or by tapping a day.</div>`;
  const byDay = {}; mv.forEach(m=>{ const k=DOW[parseISO(m.from).getDay()]; byDay[k]=(byDay[k]||0)+1; });
  const top = Object.entries(byDay).sort((a,b)=>b[1]-a[1])[0];
  const tight = mv.filter(m=>m.ok===false).length;
  const total = done+skips+mv.length;
  return `<div class="grid3">
      <div class="stat"><div class="v" style="color:var(--warn)">${mv.length}</div><div class="l">Moved</div></div>
      <div class="stat"><div class="v">${total? Math.round(mv.length/total*100):0}%</div><div class="l">of planned days</div></div>
      <div class="stat"><div class="v">${esc(top[0])}</div><div class="l">Most moved from (${top[1]}×)</div></div></div>
    ${tight? `<p class="small err">${tight}× moved although it made too many training days in a row.</p>` : ''}
    <table class="tbl" style="margin-top:8px">${mv.slice(0,8).map(m=>`<tr data-act="day" data-v="${m.from}"><td>${fmtDate(m.from)} → ${fmtDate(m.to)}</td><td class="small muted">${esc(keyLabel(m.key||''))}</td><td style="text-align:right">${m.ok===false?'⚠':'✓'}</td></tr>`).join('')}</table>
    <p class="small muted">Done ${done} · moved ${mv.length} · skipped ${skips}. A move keeps the routine; a skip doesn't.</p>`;
}
function rangeStart(){ if(statsRange==='all') return '0000'; return addDays(iso(), statsRange==='4w'?-28:-84); }
// Stats per workout (Push, Legs …): a session belongs to the template it was started from
const sesKey = s => s.tplKey || (s.boulder? 'PullBoulder' : s.type);
const wkColor = k => `var(--${keyType(k).toLowerCase()})`;
function wkSessions(from){ return doneSessions().filter(s=>isGym(s) && s.date>=from && (s.exercises||[]).some(e=>e.sets.some(x=>x.done))); }
// One series per exercise over the given sessions (oldest first): est. 1RM and top weight per session
function exSeries(key, list){
  const map = new Map();
  list.forEach(s=>(s.exercises||[]).forEach(e=>{
    const d=e.sets.filter(x=>x.done && !x.warm); if(!d.length) return;
    const one = hasWeight(e)? Math.max(0,...d.map(x=>e1rm(e,x,s.date))) : 0;
    const top = topVal(Object.assign({}, e, {sets:d}));
    if(!map.has(e.name)) map.set(e.name, {name:e.name, pts:[]});
    const r=map.get(e.name); r.e=e; r.pts.push({date:s.date, one, top, sets:d.map(x=>setLabel(e,x)).join(', ')});
  }));
  const order=((S.templates[key]||{}).exercises||[]).map(x=>x.name);
  const rank=n=>{ const i=order.indexOf(n); return i<0? 999 : i; };
  return [...map.values()].map(r=>{
    const e=r.e, rm = hasWeight(e) && r.pts.some(p=>p.one>0);
    const first=r.pts[0], last=r.pts[r.pts.length-1], val=p=> rm? p.one : p.top;
    const best = rm? bestE1RM(r.name) : 0;
    return Object.assign(r, {rm, unit: rm? 'kg' : unitOf(e), inv: !rm && isAssist(e), cur:val(last), d: r.pts.length>1? val(last)-val(first) : null,
      topD: r.pts.length>1? last.top-first.top : null, best, pr: rm && r.pts.length>1 && last.one>0 && last.one>=best-0.01 && last.one>first.one});
  }).sort((x,y)=>rank(x.name)-rank(y.name));
}
const isUp = r => r.d!=null && (r.inv? r.d<0 : r.d>0);
function wkSummaries(from){
  const done=wkSessions(from);
  return WORKOUTS.map(w=>{ const list=done.filter(s=>sesKey(s)===w.key); if(!list.length) return null;
    const timed=list.filter(s=>s.start && s.end && s.end>s.start);
    const ex=exSeries(w.key, list).filter(r=>r.pts.length>1);
    return {key:w.key, list, n:list.length, avg: timed.length? timed.reduce((a,s)=>a+s.end-s.start,0)/timed.length : 0,
      last:list[list.length-1].date, up:ex.filter(isUp).length, of:ex.length}; }).filter(Boolean);
}
const rmFmt = v => fw(Math.round(v*2)/2); // 1RM to the nearest 0.5 kg
let wkSeries = [];
function viewStatsWorkout(){
  const from=rangeStart(), sum=wkSummaries(from).find(x=>x.key===statsWk);
  const seg = [['4w','4 weeks'],['12w','12 weeks'],['all','All']].map(([k,l])=>`<button class="${statsRange===k?'on':''}" data-act="range" data-v="${k}">${l}</button>`).join('');
  const head = `<button class="link" data-act="statsWk" data-v="" style="margin-top:8px">‹ All workouts</button>
    <h1 style="color:${wkColor(statsWk)};margin-top:4px">${esc(keyLabel(statsWk))}</h1><div class="seg">${seg}</div>`;
  if(!sum){ wkSeries=[]; return head+'<div class="empty">No finished workouts of this kind in this period.</div>'; }
  wkSeries = exSeries(statsWk, sum.list);
  const cards = wkSeries.map((r,i)=>{
    const last=r.pts[r.pts.length-1];
    const dl = r.d==null? '<span class="muted">first entry</span>' : deltaHtml(r.rm? Math.round(r.d*2)/2 : r.d, r.unit, r.inv);
    const kpi2 = r.rm? `<div><div class="k">${isAssist(r.e)?'Support':'Top weight'}</div><div class="v">${isAssist(r.e)?'−':''}${fw(last.top)}<small> kg</small></div><div class="d">${r.topD==null?'':deltaHtml(r.topD,'kg',isAssist(r.e))}</div></div>
      <div><div class="k">Best ever</div><div class="v">${rmFmt(r.best)}<small> kg</small></div><div class="d muted">${r.pts.length} session${r.pts.length>1?'s':''}</div></div>`
      : `<div><div class="k">Sessions</div><div class="v">${r.pts.length}</div></div>`;
    return `<div class="card exstat">
      <div class="row between" style="align-items:flex-start"><h3 class="exn">${esc(r.name)}</h3>${r.pr?'<span class="pill pr">🏆 PR</span>':''}</div>
      <div class="kpis"><div class="main"><div class="k">${r.rm?'Est. 1-rep max':r.e.kind==='time'?'Longest hold':r.e.kind==='dur'?'Longest':isAssist(r.e)?'Least support':'Best'}</div>
        <div class="v">${r.rm? rmFmt(r.cur) : (r.inv?'−':'')+fw(r.cur)}<small> ${esc(r.unit)}</small></div><div class="d">${dl}</div></div>${kpi2}</div>
      ${r.pts.length>1? `${r.rm && !isAssist(r.e)?`<div class="legend" style="margin-top:10px"><span><i style="background:var(--s1)"></i>Est. 1RM</span><span><i style="background:var(--s2)"></i>Top weight</span></div>`:''}<div class="chart" id="chWk${i}" style="margin-top:${r.rm&&!isAssist(r.e)?0:10}px"></div>`:''}
      <p class="small muted" style="margin:6px 0 0">Last time · ${fmtDate(last.date)} · ${esc(last.sets)}</p></div>`;
  }).join('');
  return head + `<div class="grid3">
      <div class="stat"><div class="v">${sum.avg?fmtDur(sum.avg):'—'}</div><div class="l">Avg time</div></div>
      <div class="stat"><div class="v">${sum.n}</div><div class="l">Workouts</div></div>
      <div class="stat"><div class="v">${sum.of?`${sum.up}/${sum.of}`:'—'}</div><div class="l">Exercises up</div></div></div>
    <p class="small muted">Est. 1-rep max (Epley formula) from your best working set each session; change = first vs. latest in this period.</p>
    ${cards || '<div class="empty">No exercises logged.</div>'}`;
}
function viewStats(){
  const from = rangeStart();
  const ses = S.sessions.filter(s=>s.date>=from);
  const done = ses.filter(s=>s.status==='done' && isGym(s)), skips = ses.filter(s=>s.status==='skip');
  const adher = done.length+skips.length? Math.round(done.length/(done.length+skips.length)*100):0;
  const vol = done.reduce((a,s)=>a+sessionVolume(s),0);
  const seg = [['4w','4 weeks'],['12w','12 weeks'],['all','All']].map(([k,l])=>`<button class="${statsRange===k?'on':''}" data-act="range" data-v="${k}">${l}</button>`).join('');
  const avg = arr => arr.length? arr.reduce((a,b)=>a+b,0)/arr.length : null;

  if(statsWk) return viewStatsWorkout();
  const wks = wkSummaries(from);
  const wkHtml = wks.map(w=>`<button class="wkcard" data-act="statsWk" data-v="${w.key}" style="--c:${wkColor(w.key)}">
      <span class="wkt">${esc(keyLabel(w.key))}</span><span class="wkavg">${w.avg?fmtDur(w.avg):'—'}<small>avg time</small></span>
      <span class="wks">${w.n} workout${w.n>1?'s':''} · last ${fmtDate(w.last)}${w.of?` · <b>${w.up}/${w.of}</b> exercises up`:''}</span><span class="chev">›</span></button>`).join('');

  const byType = {}; TYPES.forEach(t=>{ const d=done.filter(s=>s.type===t && (s.exercises||[]).length); byType[t]={vol:avg(d.map(sessionVolume))||0, sets:avg(d.map(sessionSets))||0}; });
  let lostVol=0, lostSets=0, gainedMin=0; const worth=[];
  skips.forEach(s=>{ const b=byType[s.type]||{}; lostVol+=b.vol||0; lostSets+=b.sets||0; gainedMin+=num(s.skip?.minutes); if(s.skip&&s.skip.worth!=null) worth.push(s.skip.worth); });
  const worthAvg = avg(worth);
  const reasons = {}; skips.forEach(s=>{ const r=s.skip?.reason||'Other'; reasons[r]=(reasons[r]||0)+1; });
  const rs = Object.entries(reasons).sort((a,b)=>b[1]-a[1]); const rmax = rs.length? rs[0][1]:1;

  const withStretch = done.filter(s=>s.stretch); const stretched = withStretch.filter(s=>s.stretch.did);
  const ctxRow = k => { const d=done.filter(s=>s.context===k); return {c:d.length, f:avg(d.map(s=>s.post?.feeling).filter(Boolean)), v:avg(d.map(sessionVolume)), t:avg(d.filter(s=>s.end&&s.start).map(s=>s.end-s.start))}; };
  const lim=ctxRow('limited'), free=ctxRow('free');
  const stretchedIn = k => `${withStretch.filter(s=>s.context===k&&s.stretch.did).length}/${withStretch.filter(s=>s.context===k).length}`;
  const hs = done.filter(s=>s.health);
  const byEnergy = [1,2,3,4,5].map(n=>{ const d=done.filter(s=>s.pre?.energy===n && sessionVolume(s)>0); return {n, c:d.length, v:avg(d.map(sessionVolume))||0, f:avg(d.map(s=>s.post?.feeling||0))}; }).filter(x=>x.c);

  return `<h1>Stats</h1>
  <div class="seg">${seg}</div>
  <h2>Workouts</h2>
  ${wkHtml || '<div class="card"><div class="empty">Finish a workout to see your progress.</div></div>'}
  <h2 style="margin-top:18px">Habits</h2>
  <div class="grid2">
    <div class="stat"><div class="v">${done.length}</div><div class="l">Workouts done</div></div>
    <div class="stat"><div class="v" style="color:${skips.length?'var(--bad)':'inherit'}">${skips.length}</div><div class="l">Skips</div></div>
    <div class="stat"><div class="v">${adher}%</div><div class="l">Adherence</div></div>
    <div class="stat"><div class="v">${withStretch.length? Math.round(stretched.length/withStretch.length*100)+'%':'—'}</div><div class="l">Stretched after workout</div></div>
  </div>
  <h2 id="month" style="margin-top:18px">Month overview</h2>${monthCalendarHtml()}
  <div class="card"><h2>Done vs. skipped per week</h2>
    <div class="legend"><span><i style="background:var(--s1)"></i>Done</span><span><i style="background:var(--s2)"></i>Skipped</span></div>
    <div class="chart" id="chWeeks"></div></div>
  <div class="card"><h2>Volume per workout (kg)</h2><div class="chart" id="chVol"></div><p class="small muted">Weight × reps of completed sets. Total in this period: ${fmtNum(vol)} kg.</p></div>
  <div class="card"><h2>Moved workouts</h2>${movesCardHtml(from)}</div>
  <div class="card"><h2>Time pressure</h2>
    ${lim.c||free.c? `<table class="tbl"><tr><th></th><th>Workouts</th><th>Feeling</th><th>Volume</th><th>Duration</th></tr>
      <tr><td>⏱ Time-limited</td><td>${lim.c}</td><td>${lim.f?lim.f.toFixed(1):'—'}</td><td>${lim.v!=null?fmtNum(lim.v):'—'}</td><td>${lim.t?fmtDur(lim.t):'—'}</td></tr>
      <tr><td>🧘 No plans</td><td>${free.c}</td><td>${free.f?free.f.toFixed(1):'—'}</td><td>${free.v!=null?fmtNum(free.v):'—'}</td><td>${free.t?fmtDur(free.t):'—'}</td></tr></table>
      <p class="small muted">Stretched ${stretchedIn('limited')} times when time-limited, ${stretchedIn('free')} without plans.</p>`
      : '<div class="empty">You answer this at the end of each workout.</div>'}</div>
  <div class="card"><h2>Opportunity cost of skips</h2>
    ${skips.length?`<div class="grid2">
      <div class="stat"><div class="v">${fmtNum(lostVol)}</div><div class="l">Est. kg volume missed</div></div>
      <div class="stat"><div class="v">${Math.round(lostSets)}</div><div class="l">Est. working sets missed</div></div>
      <div class="stat"><div class="v">${gainedMin?fmtDur(gainedMin*60000):'—'}</div><div class="l">Time used elsewhere</div></div>
      <div class="stat"><div class="v">${worthAvg==null?'—':(worthAvg>0?'+':'')+worthAvg.toFixed(1)}</div><div class="l">"Worth it?" average (−2…+2)</div></div>
    </div>
    <h3 style="margin-top:14px">Skip reasons</h3><table class="tbl">${rs.map(([r,n])=>`<tr><td style="width:38%">${esc(r)}</td><td><div class="hbar" style="width:${n/rmax*100}%"></div></td><td style="width:30px;text-align:right">${n}</td></tr>`).join('')}</table>
    <p class="small ink2">${worthAvg!=null && worthAvg<0?'On average, your skips were <b>not worth it</b>. Next time, consider a short 30-minute version instead.':worthAvg!=null && worthAvg>0?'Most skips felt justified. Recovery before the calendar is fine.':''}</p>`
    :'<div class="empty">No skips in this period 👏</div>'}
    <p class="small muted">Missed volume and sets are estimated from your average session of the same type.</p></div>
  <div class="card"><h2>Feeling and performance</h2>
    <div class="chart" id="chFeel"></div><p class="small muted" style="margin-top:4px">Feeling after workout (1–5)</p>
    ${byEnergy.length?`<h3 style="margin-top:12px">Energy before vs. outcome</h3><table class="tbl"><tr><th>Energy</th><th>Sessions</th><th>Avg volume</th><th>Avg feeling</th></tr>${byEnergy.map(x=>`<tr><td>${x.n}/5</td><td>${x.c}</td><td>${fmtNum(x.v)} kg</td><td>${x.f?x.f.toFixed(1):'—'}</td></tr>`).join('')}</table>`:''}</div>
  ${hs.length?`<div class="card"><h2>Apple Health (avg per workout)</h2><div class="grid3">
    <div class="stat"><div class="v">${Math.round(avg(hs.map(s=>s.health.steps)))}</div><div class="l">Steps</div></div>
    <div class="stat"><div class="v">${Math.round(avg(hs.map(s=>s.health.kcal)))}</div><div class="l">Active kcal</div></div>
    <div class="stat"><div class="v">${Math.round(avg(hs.map(s=>s.health.hrAvg).filter(Boolean))||0)||'—'}</div><div class="l">Avg heart rate</div></div></div></div>`:''}
  <div class="card"><h2>Bodyweight (kg)</h2><div class="chart" id="chBW"></div></div>`;
}

/* ---- tiny SVG chart engine (single axis, hover/tap tooltips) ---- */
function chartFrame(el){ el.innerHTML=''; const tip=document.createElement('div'); tip.className='tip'; el.appendChild(tip); return tip; }
function lineChart(el, pts, opt={}){
  if(!el) return;
  if(pts.length<1){ el.innerHTML='<div class="empty small">Not enough data yet.</div>'; return; }
  const W=340,H=170,L=34,R=10,T=10,B=22;
  const ys=pts.map(p=>p.y).concat(opt.two? pts.map(p=>p.y2).filter(v=>v!=null) : []); let lo=Math.min(...ys), hi=Math.max(...ys);
  if(opt.zero) lo=0; if(opt.fixed){ lo=opt.fixed[0]; hi=opt.fixed[1]; }
  if(hi===lo){ hi+=1; lo=Math.max(0,lo-1); }
  const padv=(hi-lo)*0.1; if(!opt.fixed){ hi+=padv; if(!opt.zero) lo-=padv; }
  const t0=pts[0].t, t1=pts[pts.length-1].t, byTime = t0!=null && t1>t0; // x by date when points carry t
  const x=i=> L+(pts.length===1?(W-L-R)/2: byTime? (pts[i].t-t0)/(t1-t0)*(W-L-R) : i*(W-L-R)/(pts.length-1));
  const y=v=> T+(H-T-B)*(1-(v-lo)/(hi-lo));
  let g=''; for(let k=0;k<=3;k++){ const v=lo+(hi-lo)*k/3; g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-4}" y="${y(v)+3}" text-anchor="end">${fmtNum(v)}</text>`; }
  const path=pts.map((p,i)=>`${i?'L':'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const lbls=[0,Math.floor((pts.length-1)/2),pts.length-1].filter((v,i,a)=>a.indexOf(v)===i).map(i=>`<text x="${x(i)}" y="${H-6}" text-anchor="${i===0?'start':i===pts.length-1?'end':'middle'}">${esc(pts[i].lx)}</text>`).join('');
  let dots=pts.map((p,i)=>`<circle cx="${x(i)}" cy="${y(p.y)}" r="${pts.length>40?2.5:4}" fill="var(--s1)" stroke="var(--card)" stroke-width="2"/>`).join('');
  let path2='';
  if(opt.two){ const q=pts.map((p,i)=>[i,p.y2]).filter(a=>a[1]!=null);
    path2=`<path d="${q.map(([i,v],j)=>`${j?'L':'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')}" fill="none" stroke="var(--s2)" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round"/>`;
    dots=q.map(([i,v])=>`<circle cx="${x(i)}" cy="${y(v)}" r="${pts.length>40?2:3}" fill="var(--s2)" stroke="var(--card)" stroke-width="1.5"/>`).join('')+dots; }
  const tip=chartFrame(el);
  el.insertAdjacentHTML('beforeend',`<svg viewBox="0 0 ${W} ${H}"><g class="grid">${g}</g>${path2}<path d="${path}" fill="none" stroke="var(--s1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}${lbls}<line class="cross" x1="0" x2="0" y1="${T}" y2="${H-B}" stroke="var(--muted)" stroke-dasharray="3 3" style="display:none"/><rect x="${L}" y="0" width="${W-L-R}" height="${H}" fill="transparent"/></svg>`);
  const svg=el.querySelector('svg'), cross=svg.querySelector('.cross');
  const move=ev=>{ const r=svg.getBoundingClientRect(); const cx=((ev.touches?ev.touches[0].clientX:ev.clientX)-r.left)/r.width*W;
    let best=0,bd=1e9; pts.forEach((p,i)=>{ const d=Math.abs(x(i)-cx); if(d<bd){bd=d;best=i;} });
    const p=pts[best]; cross.setAttribute('x1',x(best)); cross.setAttribute('x2',x(best)); cross.style.display='';
    tip.style.display='block'; tip.style.left=(x(best)/W*100)+'%'; tip.style.top=(y(p.y)/H*100)+'%'; tip.textContent=p.tip||`${p.lx}: ${fmtNum(p.y)}`; };
  const hide=()=>{ tip.style.display='none'; cross.style.display='none'; };
  svg.addEventListener('pointermove',move); svg.addEventListener('pointerdown',move); svg.addEventListener('touchmove',move,{passive:true}); svg.addEventListener('pointerleave',hide);
}
function groupedBars(el, groups){
  if(!el) return;
  if(!groups.length){ el.innerHTML='<div class="empty small">Not enough data yet.</div>'; return; }
  const W=340,H=150,L=24,R=6,T=8,B=22;
  const mx=Math.max(1,...groups.map(g=>Math.max(g.a,g.b)));
  const step=mx<=5?1:2, hi=Math.max(4,Math.ceil(mx/step)*step);
  const gw=(W-L-R)/groups.length, bw=Math.max(3,Math.min(14,(gw-6)/2));
  const y=v=>T+(H-T-B)*(1-v/hi);
  let grid=''; for(let v=0;v<=hi;v+=step) grid+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-4}" y="${y(v)+3}" text-anchor="end">${v}</text>`;
  const bar=(x,v,c)=>{ if(!v) return ''; const r=Math.min(4,bw/2,y(0)-y(v)); return `<path d="M${x},${y(0)} V${y(v)+r} q0,-${r} ${r},-${r} h${bw-2*r} q${r},0 ${r},${r} V${y(0)} Z" fill="${c}"/>`; };
  let bars='', lbl='';
  groups.forEach((g,i)=>{ const cx=L+gw*i+gw/2; bars+=bar(cx-bw-1,g.a,'var(--s1)')+bar(cx+1,g.b,'var(--s2)')+`<rect x="${L+gw*i}" y="0" width="${gw}" height="${H}" fill="transparent" data-i="${i}"/>`;
    if(groups.length<=8 || i%Math.ceil(groups.length/6)===0) lbl+=`<text x="${cx}" y="${H-6}" text-anchor="middle">${esc(g.lx)}</text>`; });
  const tip=chartFrame(el);
  el.insertAdjacentHTML('beforeend',`<svg viewBox="0 0 ${W} ${H}"><g class="grid">${grid}</g>${bars}${lbl}</svg>`);
  const svg=el.querySelector('svg');
  svg.querySelectorAll('rect[data-i]').forEach(r=>{ const show=()=>{ const i=+r.dataset.i,g=groups[i]; tip.style.display='block'; tip.style.left=((L+gw*i+gw/2)/W*100)+'%'; tip.style.top=(y(Math.max(g.a,g.b))/H*100)+'%'; tip.textContent=`Week of ${g.lx}: ${g.a} done, ${g.b} skipped`; };
    r.addEventListener('pointerenter',show); r.addEventListener('pointerdown',show); });
  svg.addEventListener('pointerleave',()=>tip.style.display='none');
}
function mountCharts(){
  if(statsWk){
    const t=d=>parseISO(d).getTime(), dl=d=>{ const x=parseISO(d); return `${x.getDate()}.${x.getMonth()+1}`; };
    wkSeries.forEach((r,i)=>{ if(r.pts.length<2) return; const two = r.rm && !isAssist(r.e);
      lineChart($('#chWk'+i), r.pts.map(p=>({t:t(p.date), lx:dl(p.date), y: r.rm? p.one : p.top, y2: two? p.top : undefined,
        tip:`${fmtDate(p.date)}: ${r.rm? '1RM '+rmFmt(p.one)+' kg' : fw(p.top)+' '+r.unit} · ${p.sets}`})), {two}); });
    return;
  }
  const from=rangeStart();
  const ses=sortSessions(S.sessions.filter(s=>s.date>=from));
  const weeks={}; ses.forEach(s=>{ const m=mondayOf(s.date); weeks[m]=weeks[m]||{a:0,b:0}; if(s.status==='done') weeks[m].a++; else weeks[m].b++; });
  if(ses.length){ let m=mondayOf(ses[0].date); const end=mondayOf(iso()); while(m<=end){ weeks[m]=weeks[m]||{a:0,b:0}; m=addDays(m,7);} }
  groupedBars($('#chWeeks'), Object.keys(weeks).sort().map(k=>{ const d=parseISO(k); return {lx:`${d.getDate()}.${d.getMonth()+1}`, ...weeks[k]}; }));
  const dl = s=>{ const d=parseISO(s.date); return `${d.getDate()}.${d.getMonth()+1}`; };
  lineChart($('#chVol'), ses.filter(s=>s.status==='done' && sessionVolume(s)>0).map(s=>({lx:dl(s), y:sessionVolume(s), tip:`${fmtDate(s.date)} ${s.type}: ${fmtNum(sessionVolume(s))} kg`})), {zero:true});
  lineChart($('#chFeel'), ses.filter(s=>s.status==='done' && s.post?.feeling).map(s=>({lx:dl(s), y:s.post.feeling, tip:`${fmtDate(s.date)} ${s.type}: feeling ${s.post.feeling}/5`})), {fixed:[1,5]});
  lineChart($('#chBW'), S.bodyweight.filter(b=>b.date>=from).sort((a,b)=>a.date<b.date?-1:1).map(b=>({lx:`${parseISO(b.date).getDate()}.${parseISO(b.date).getMonth()+1}`, y:b.kg, tip:`${fmtDate(b.date)}: ${fw(b.kg)} kg`})));
}

/* ================= SETTINGS ================= */
let tplEdit='Push', rotCustom=false;
// Template editor in Settings: works on a copy (tplEd.t); "Save" makes ONE new version. e._orig = name before editing (for renames).
let tplEd=null;
function tplEdStart(){ const t=JSON.parse(JSON.stringify(S.templates[tplEdit])); t.exercises.forEach(e=>e._orig=e.name); tplEd={key:tplEdit, t, changed:false}; }
function tplEditorHtml(){
  const t=tplEd.t, v=S.templates[tplEd.key].v||1;
  const opt=(list,cur)=>list.map(([k,l])=>`<option value="${esc(k)}" ${k===cur?'selected':''}>${esc(l)}</option>`).join('');
  const exs=t.exercises.map((e,i)=>`<div class="tedit">
    <div class="row between"><b class="small muted">${i+1}.</b><span class="row" style="gap:4px">
      <button class="icon" data-act="teMove" data-i="${i}" data-v="-1" ${i?'':'disabled'} aria-label="Earlier">↑</button>
      <button class="icon" data-act="teMove" data-i="${i}" data-v="1" ${i<t.exercises.length-1?'':'disabled'} aria-label="Later">↓</button>
      <button class="icon" style="color:var(--bad)" data-act="teDel" data-i="${i}" aria-label="Remove">✕</button></span></div>
    <label class="f">Name</label><input data-te="${i}" data-k="name" value="${esc(e.name)}">
    ${e._orig && e._orig!==e.name? `<p class="small" style="color:var(--warn);margin:4px 0 0">Renamed from “${esc(e._orig)}”: history is linked by exact name.</p>`:''}
    <label class="f">Info (new lines allowed)</label><textarea class="auto" rows="1" data-te="${i}" data-k="info" placeholder="e.g. Setting 7 · elbows down">${esc(e.info||'')}</textarea>
    <div class="grid2"><div><label class="f">Type</label><select data-te="${i}" data-k="kind">${opt(Object.entries(KINDS),e.kind)}</select></div>
      <div><label class="f">Muscle</label><select data-te="${i}" data-k="muscle">${opt(MUSCLES.map(m=>[m,m]),e.muscle)}</select></div></div>
    ${hasWeight(e)? assistBox(`data-te="${i}" data-k="assist"`, e.assist) : ''}
    <div class="grid3"><div><label class="f">Warm-up sets</label><input inputmode="numeric" data-te="${i}" data-k="warm" value="${e.warm||0}"></div>
      <div><label class="f">Sets</label><input inputmode="numeric" data-te="${i}" data-k="sets" value="${e.sets}"></div>
      <div><label class="f">Target</label><input data-te="${i}" data-k="target" value="${esc(e.target)}"></div>
      <div><label class="f">Rest (s)</label><input inputmode="numeric" data-te="${i}" data-k="rest" value="${e.rest}"></div>
      <div><label class="f">${isAssist(e)?'Start kg support':'Start kg'}</label><input inputmode="decimal" data-te="${i}" data-k="w" value="${e.w?fw(e.w):''}" placeholder="last time"></div></div>
  </div>`).join('');
  return `<div class="row between"><h3 style="margin:0">Editing ${esc(keyLabel(tplEd.key))} (v${v} → v${v+1})</h3></div>
    <label class="f">Warm-up (new lines allowed)</label><textarea class="auto" rows="1" data-te="wu" data-k="text">${esc(t.warmup.text||'')}</textarea>
    <label class="f">Warm-up minutes</label><input inputmode="numeric" data-te="wu" data-k="minutes" value="${t.warmup.minutes||0}">
    ${exs||'<div class="empty">No exercises.</div>'}
    <button class="ghost big" style="margin-top:10px" data-act="teAdd">+ Add exercise</button>
    <div class="grid2" style="margin-top:10px"><button class="big" data-act="teCancel">Cancel</button><button class="primary big" data-act="teSave">Save as v${v+1}</button></div>
    <p class="small muted">v${v} stays in the version list. Same name in two workouts = same exercise history.</p>`;
}
function tplEdInput(t){
  const i=t.dataset.te, k=t.dataset.k, tp=tplEd.t; tplEd.changed=true;
  if(i==='wu'){ tp.warmup[k] = k==='minutes'? Math.max(0,parseInt(t.value)||0) : t.value; return; }
  const e=tp.exercises[+i]; if(!e) return;
  if(['warm','rest'].includes(k)) e[k]=Math.max(0,parseInt(t.value)||0);
  else if(k==='sets') e[k]=Math.max(1,parseInt(t.value)||1);
  else if(k==='w') e[k]=num(t.value);
  else if(k==='assist'){ if(t.checked) e.assist=true; else delete e.assist; }
  else e[k]=t.value;
}
function tplEdSave(){
  const key=tplEd.key, tp=tplEd.t;
  if(tp.exercises.some(e=>!String(e.name).trim())){ toast('Every exercise needs a name'); return; }
  const renames=tp.exercises.filter(e=>e._orig && e._orig!==e.name.trim()).map(e=>[e._orig, e.name.trim()]);
  tp.exercises.forEach(e=>{ e.name=String(e.name).trim(); e.info=String(e.info||'').trim(); delete e._orig; });
  tplChange(key, 'Edited in Settings', t=>{ t.warmup={text:String(tp.warmup.text||'').trim(), minutes:tp.warmup.minutes||0}; t.exercises=tp.exercises; });
  // keep shared exercises linked: offer to rename them in the other workouts too
  renames.forEach(([o,n])=>{ const others=Object.keys(S.templates).filter(k=>k!==key && S.templates[k].exercises.some(x=>x.name===o));
    if(others.length && confirm(`“${o}” is also in ${others.map(keyLabel).join(', ')}. Rename it there too, so it stays one exercise with one history?`))
      others.forEach(k=>tplChange(k, `Renamed “${o}” → “${n}”`, t=>t.exercises.forEach(x=>{ if(x.name===o) x.name=n; }))); });
  tplEd=null; save(); render(); toast(`${keyLabel(key)} v${S.templates[key].v} is in use now`);
}
function autoGrow(el){ el.style.height='auto'; el.style.height=(el.scrollHeight+2)+'px'; }
function growAll(root){ (root||document).querySelectorAll('textarea.auto').forEach(autoGrow); }
function viewSettings(){
  const st=S.settings, tpl=S.templates[tplEdit];
  const tabs=WORKOUTS.map(w=>`<button class="${tplEdit===w.key?'on':''}" data-act="tplTab" data-v="${w.key}">${w.key==='PullBoulder'?'Boulder':w.label}</button>`).join('');
  const vers=(S.tplHistory[tplEdit]||[]).slice().reverse();
  const rows=tpl.exercises.map((e,i)=>`<div class="list-item" style="display:block;padding:8px 0">
    <div class="row between"><b>${i+1}. ${esc(e.name)}</b><span class="small muted">${esc(e.muscle||'')}</span></div>
    ${e.info?`<div class="small ink2 pre">ⓘ ${esc(e.info)}</div>`:''}
    <div class="small muted">${e.warm?e.warm+' warm-up + ':''}${e.sets} × ${esc(e.target)} · ${esc(KINDS[e.kind]||e.kind)}${isAssist(e)?' · assisted':''} · rest ${e.rest} s${e.w?' · start '+fw(e.w)+(isAssist(e)?' kg support':' kg'):''}</div></div>`).join('');
  return `<h1>Settings</h1>
  <div class="card"><h2>Profile</h2>
    <label class="f">Name (stored on this device only)</label><input data-prof="name" value="${esc(S.profile.name)}">
    <button class="link" data-act="obRestart">Run the welcome wizard again</button></div>
  <div class="card"><h2>Training plan</h2>
    <label class="f">Split (repeats on your training days)</label>
    <div class="chips">${SPLIT_PRESETS.map(p=>`<button class="chip ${p.order.join()===st.rotation.join()?'on':''}" data-act="splitPreset" data-v="${p.order.join(',')}">${esc(p.label)}</button>`).join('')}
      <button class="chip ${rotCustom||!SPLIT_PRESETS.some(p=>p.order.join()===st.rotation.join())?'on':''}" data-act="splitCustom">Custom</button></div>
    ${rotCustom||!SPLIT_PRESETS.some(p=>p.order.join()===st.rotation.join())? `<div style="margin-top:8px">${st.rotation.map((t,i)=>`<div class="row" style="margin-top:6px"><span class="small muted" style="width:18px">${i+1}.</span>
      <select data-rot="${i}">${TYPES.map(x=>`<option ${x===t?'selected':''}>${x}</option>`).join('')}</select>
      <button class="icon" data-act="rotUp" data-i="${i}">↑</button>${st.rotation.length>1?`<button class="icon" data-act="rotDel" data-i="${i}" style="color:var(--bad)">✕</button>`:''}</div>`).join('')}
      <button class="small ghost" style="margin-top:8px" data-act="rotAdd">+ Add day to split</button></div>` : ''}
    <p class="small ink2">${st.rotation.map(esc).join(' → ')} → ${esc(st.rotation[0])} → …</p>
    <label class="f">Training days</label>
    <div class="chips">${[1,2,3,4,5,6,0].map(d=>`<button class="chip ${!st.restDays.includes(d)?'on':''}" data-act="restDay" data-v="${d}">${DOW[d]}</button>`).join('')}</div>
    <label class="f">Max training days in a row (for moving workouts)</label>
    <div class="chips"><button class="chip ${!st.maxInRow?'on':''}" data-act="maxRow" data-v="0">Auto (${weeklyMaxRun()}, from your week)</button>${[2,3,4,5,6].map(n=>`<button class="chip ${st.maxInRow===n?'on':''}" data-act="maxRow" data-v="${n}">${n}</button>`).join('')}</div>
    <label class="f">Every 2nd Pull day with bouldering</label>
    <div class="chips"><button class="chip ${st.boulderEvery2nd?'on':''}" data-act="boulder2" data-v="1">On</button><button class="chip ${!st.boulderEvery2nd?'on':''}" data-act="boulder2" data-v="0">Off</button></div>
    <label class="f">When a workout is skipped</label>
    <div class="chips"><button class="chip ${!st.skipAdvances?'on':''}" data-act="skipAdv" data-v="0">It moves to the next training day (default)</button><button class="chip ${st.skipAdvances?'on':''}" data-act="skipAdv" data-v="1">It's dropped, rotation moves on</button></div>
    <label class="f">Next workout in the rotation</label>
    <div class="chips"><button class="chip ${!st.nextOverride?'on':''}" data-act="override" data-v="">Automatic</button>${TYPES.filter(t=>st.rotation.includes(t)).map(t=>`<button class="chip ${st.nextOverride===t?'on':''}" data-act="override" data-v="${t}">${t}</button>`).join('')}</div>
    <p class="small muted">Fixed days: ${Object.keys(S.planPins).filter(d=>d>=iso()).length}. Fix single days by tapping them in the week view or calendar.
      ${Object.keys(S.planPins).some(d=>d>=iso())?'<button class="link" data-act="clearPins">Clear all upcoming fixed days</button>':''}</p>
  </div>
  <div class="card"><h2>📱 Home-screen buttons</h2>
    <p class="small ink2" style="margin:0 0 6px">Start and finish sets with a button on the home screen (Shortcut "Gym Next") and get a notification 10 s before and at the end of each rest. All workout notifications come from the Gym app (title “Gym – exercise”, last line “Next = …” says what the button does next). Runs on your own free Cloudflare server.</p>
    <label class="f">Server address</label><input data-set="wUrl" autocapitalize="off" autocorrect="off" placeholder="https://gym-widget.….workers.dev" value="${esc(st.wUrl)}">
    <label class="f">Key</label><input data-set="wKey" autocapitalize="off" autocorrect="off" value="${esc(st.wKey)}">
    <div class="grid2" style="margin-top:10px"><button data-act="wTest">Test connection</button>
      <button class="${st.wPush?'':'primary'}" data-act="wPushOn">${st.wPush?'Notifications on ✓':'Turn on notifications'}</button></div>
    ${st.wPush?'<button class="link" data-act="wPushTest">Send a test notification</button>':''}
  </div>
    <label class="f">Weight step for +/− buttons (kg)</label><input data-set="step" inputmode="decimal" value="${fw(st.step)}">
    <label class="f">Weight increase when all sets hit the top of the rep range twice (or top +1 once) (kg)</label><input data-set="progStep" inputmode="decimal" value="${fw(st.progStep)}">
    <label class="f">Keep the screen on during a workout</label>
    <div class="chips"><button class="chip ${st.keepAwake?'on':''}" data-act="keepAwake" data-v="1">On</button><button class="chip ${!st.keepAwake?'on':''}" data-act="keepAwake" data-v="0">Off</button></div>
    <p class="small muted" style="margin:4px 0 0">So you don't have to unlock the phone between sets.</p>
    <label class="f">Rest-timer sound</label>
    <div class="chips"><button class="chip ${st.sound?'on':''}" data-act="sound" data-v="1">On</button><button class="chip ${!st.sound?'on':''}" data-act="sound" data-v="0">Off</button></div>
    <label class="f">Theme</label>
    <div class="chips">${['auto','light','dark'].map(t=>`<button class="chip ${st.theme===t?'on':''}" data-act="theme" data-v="${t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div>
  </div>
  <div class="card"><h2>Workout templates</h2>
    <p class="small ink2" style="margin-top:0">Tap ✎ Edit to change a workout here, or use ⚙ / ＋ during a workout. Every saved change is a new version; the older ones stay below.</p>
    <div class="seg">${tabs}</div>
    ${tplEd? tplEditorHtml() : `<div class="row between"><h3 style="margin:0">${esc(keyLabel(tplEdit))} v${tpl.v||1} <span class="pill" style="color:var(--accent)">in use</span></h3><button class="soft" data-act="teStart">✎ Edit</button></div>
    <p class="small ink2 pre" style="margin:4px 0 0"><b>Warm-up</b> (${tpl.warmup.minutes||0} min): ${esc(tpl.warmup.text)||'—'}</p>
    ${rows||'<div class="empty">No exercises.</div>'}`}
    <h3 style="margin-top:14px">Versions</h3>
    ${vers.map(h=>`<div class="list-item"><b style="min-width:30px">v${h.v}</b><div style="flex:1;min-width:0"><div class="small">${esc(h.note||'')}</div><div class="small muted">${new Date(h.at).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'})} · ${h.tpl.exercises.length} exercises</div></div>
      ${h.v===(tpl.v||1)?'<span class="pill">in use</span>':`<button class="small" data-act="tplUse" data-v="${h.v}">Use again</button>`}</div>`).join('')}
    <button class="ghost big" style="margin-top:10px" data-act="tplPaste">Paste a template as new version</button>
    <p class="small muted">Copy a template text (JSON with an "exercises" list) first. The current version stays in the list.</p>
  </div>
  <div class="card"><h2>Workout in progress</h2>
    <p class="small ink2" style="margin-top:0">A running workout is saved on this phone with every tap. Closing the app, a reload, an update or no signal lose nothing.</p>
    <label class="f">Also offer an iCloud copy of the running workout every</label>
    <div class="chips">${[[0,'Off'],[15,'15 min'],[30,'30 min'],[60,'60 min']].map(([m,l])=>`<button class="chip ${st.wipSave===m?'on':''}" data-act="wipSave" data-v="${m}">${l}</button>`).join('')}</div>
    <p class="small muted">A “Save” button appears in the workout; it runs your Gym Save shortcut.</p>
    <label class="f">Default rest for new exercises</label>
    <div class="chips">${[45,60,90,120].map(s=>`<button class="chip ${st.defaultRest===s?'on':''}" data-act="defRest" data-v="${s}">${s} s</button>`).join('')}</div>
    <label class="f">Rest after a warm-up set (every exercise)</label>
    <div class="chips">${[30,45,60,90,120].map(s=>`<button class="chip ${(st.warmRest??60)===s?'on':''}" data-act="warmRest" data-v="${s}">${s} s</button>`).join('')}</div>
    <p class="small muted">After working sets the exercise's own rest counts.</p>
  </div>
  <div class="card"><h2>iCloud Drive backup</h2>
    <p class="small ink2">Saves <b>data.json</b> (all workouts, skips, bodyweight, templates, settings and your name) to <b>iCloud Drive/Gym</b>. Last sync: <b>${st.icloudLast? new Date(st.icloudLast).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'}) : 'never'}</b>${icloudDirty()?' · <span style="color:var(--warn)">unsaved changes</span>':''}</p>
    <button class="primary big" data-act="icloudSave">Save to iCloud Drive now</button>
    <button class="big" style="margin-top:8px" data-act="importBtn">Restore from data.json</button>
    <label class="f">Automatic backup after each workout, skip and bodyweight entry</label>
    <div class="chips"><button class="chip ${st.icloudAuto?'on':''}" data-act="icloudAuto" data-v="1">On (default)</button><button class="chip ${!st.icloudAuto?'on':''}" data-act="icloudAuto" data-v="0">Off</button></div>
    <label class="f">Shortcut name</label><input data-set="icloudShortcut" value="${esc(st.icloudShortcut)}">
    <details style="margin-top:12px"><summary class="small" style="font-weight:600">One-time setup: create the Shortcut</summary>${shortcutSaveSteps()}</details>
    <h3 style="margin-top:14px">Check that the backup works</h3>${backupCheckHtml()}
  </div>
  <div class="card"><h2>Apple Health</h2>
    <p class="small ink2">Gets steps, active calories and heart rate for the exact workout time from Apple Health, using a Shortcut. Wear your Apple Watch, ideally with its Workout app running.</p>
    <label class="f">Shortcut name</label><input data-set="healthShortcut" value="${esc(st.healthShortcut)}">
    <details style="margin-top:12px"><summary class="small" style="font-weight:600">One-time setup: create the Shortcut</summary>
      <ol class="small ink2">
        <li>Shortcuts → <b>+</b>, name it <b>${esc(st.healthShortcut||'Gym Health')}</b>. The app sends text like <code>2026-01-31 16:00:00|2026-01-31 17:10:00</code>.</li>
        <li><b>Split Text</b> (Shortcut Input) by <i>Custom</i> <code>|</code></li>
        <li><b>Get Item from List</b> → First Item → <b>Get Dates from Input</b> → <b>Set Variable</b> <code>Start</code></li>
        <li><b>Get Item from List</b> (Split Text) → Last Item → <b>Get Dates from Input</b> → <b>Set Variable</b> <code>End</code></li>
        <li><b>Find Health Samples</b>: Type <i>Steps</i>, Start Date is between <code>Start</code> and <code>End</code> → <b>Calculate Statistics</b> Sum → <b>Set Variable</b> <code>Steps</code></li>
        <li>Same for <i>Active Energy</i> → Sum → <code>Kcal</code></li>
        <li>Same for <i>Heart Rate</i> → Average → <code>HRavg</code>, and Maximum → <code>HRmax</code></li>
        <li><b>Text</b> action with four lines: <code>steps=</code><i>Steps</i>, <code>kcal=</code><i>Kcal</i>, <code>hrAvg=</code><i>HRavg</i>, <code>hrMax=</code><i>HRmax</i> → <b>Copy to Clipboard</b>. (Use Text, not Dictionary: a copied Dictionary arrives empty in the app.)</li>
        <li>Back in the app, tap <b>Paste Apple Health result</b>. Allow Health access on the first run.</li>
      </ol></details>
  </div>
  <div class="card"><h2>App version</h2>${versionHtml()}</div>
  <div class="card row between"><div><h2 style="margin:0">Manual</h2><span class="small muted">How everything works, searchable</span></div><button class="soft" data-act="manual">Open</button></div>
  <div class="card"><h2>Data</h2>
    <p class="small ink2">Extra safety: copy all data as text and paste it into a note (Notes app). You can restore it from there the same way.</p>
    <div class="grid2"><button data-act="copyAll">📋 Copy all data</button><button data-act="pasteAll">Restore from clipboard</button></div>
    <div class="grid2" style="margin-top:8px"><button data-act="export">Export backup file</button><button data-act="importBtn">Import backup file</button></div>
    <button class="danger big" style="margin-top:10px" data-act="wipe">Delete all data</button>
    <p class="small muted">${S.sessions.length} entries · ${S.bodyweight.length} bodyweight logs · stored on this device only</p>
  </div>`;
}

/* ---- app version (provided by the loader in index.html) ---- */
function versionHtml(){
  const L = window.GymLoader;
  if(!L) return '<p class="small muted">Running from local files (development).</p>';
  const when = L.loadedAt? new Date(L.loadedAt).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'}) : '—';
  return `<p class="small ink2">Version <code>${esc((L.sha||'').slice(0,7)||'—')}</code> · downloaded ${when}<br>
    The app checks for a newer version on every start. It keeps working offline with the last downloaded version.</p>
    ${L.pinned? '<p class="small" style="color:var(--warn)">Updates are paused: you went back to an older version.</p><button class="primary big" data-act="updUnpin">Resume updates</button>'
      : L.updateReady? '<button class="primary big" data-act="updApply">New version ready: restart app</button>' : '<button class="big" data-act="updCheck">Check for updates</button>'}
    ${L.hasPrevious && !L.pinned? '<button class="link" data-act="updRollback">Go back to the previous version</button>' : ''}`;
}
// Shown by the loader when a newer version was downloaded in the background
function onUpdateReady(){ toast('New version available'); if(!$('#modal').innerHTML) render(); }
const updateBanner = () => window.GymLoader && GymLoader.updateReady && S.profile.onboarded
  ? `<div class="card row between" style="border-color:var(--accent);background:var(--accent-soft)"><div class="small"><b>New version available</b><br><span class="muted">Your data stays as it is.${S.active?' Your workout continues after the refresh.':''}</span></div><button class="primary" data-act="updApply">⟳ Refresh</button></div>` : '';

/* ================= manual (ⓘ, top right) ================= */
// Tree: sections → topics. "where" tells the user where to find it in the app.
const MANUAL = [
  {id:'start', title:'🏠 Today', items:[
    {id:'today', title:'Today screen', where:'Today', text:'Shows today’s plan (or "Rest"), Start workout, Log skip and "Move today’s workout". Once you trained today, the big title is your NEXT workout with its day (e.g. "Push – On Thursday"), and only a small "+ Another workout or activity" link stays. Below: the calendar for this and next week, your skip counter and bodyweight. Pull down at the top to refresh (also checks for a new version).'},
    {id:'homebtn', title:'Home-screen buttons & rest notifications', where:'Settings → 📱 Home-screen buttons', text:'Two Shortcuts on the home screen (or in Control Center). "Gym Next" does the next one-button step of a running workout: warm-up done, I’m at the machine, start set, set done, yes I’ll stretch, start stretching, done stretching. It never starts a workout; for “No” to stretching and the last questions open the app. Its answer comes as a Gym notification: title “Gym – exercise”, then what happened (e.g. Set 2/3 started · 60 kg × 8), and the last line “Next = …” says what the next press does. A notification also comes 10 s before the rest is over and when it is over (only while the app is closed; in the app you hear a short beep at 10 s). When you open the app, all button presses are applied with their exact times. The first time you leave the app during a workout, one notification says you can lock the phone. ("Gym Status" still works if you set it up, but you don’t need it.) After the workout is saved, nothing of it stays on the server. Needs your own free Cloudflare server: setup in widget/README.md of the app\'s code.'},
    {id:'healthedit', title:'Change Apple Health data', where:'Tap a day → workout · Finish screen', text:'Apple Health data can always be fetched again (⟳ Get again), pasted again, edited by hand (✎ Edit) or removed.'},
    {id:'activity', title:'Other activities (golf, swimming …)', where:'Start workout → ⛳ Other activity', text:'Log anything that is not a gym workout: name, minutes, when you finished. It shows as ○ in the calendar and in History (with Apple Health data if you like), but never changes your training plan or counts as a planned workout.'},
    {id:'cal2w', title:'2-week calendar', where:'Today → This & next week', text:'Green = trained, red = skipped, amber ↔ = moved, dashed outline = planned (upcoming), red dashed "LOG" = planned training day in the past without an entry. 📌 = day fixed by hand. Tap any day to see, plan, move or log it. "📅 Month" opens the month view.'},
    {id:'tolog', title:'"To log" days (red dashed)', where:'Today → "days to log" card · calendars', text:'Every past training day of your plan needs an entry: Workout, Skip or Moved. Until then it is marked red dashed with "LOG". This starts at your first ever entry, so the past always adds up. If the plan itself was wrong, choose "it was a rest day".'},
    {id:'bw', title:'Bodyweight', where:'Today → Bodyweight', text:'Enter your weight; the chart is in Stats. Bodyweight exercises (pull-ups, dips) use it for the total kg.'},
  ]},
  {id:'plan', title:'📅 Training plan', items:[
    {id:'split', title:'Split & rotation', where:'Settings → Training plan', text:'Your split (e.g. Push → Legs → Pull) repeats forever on your training days. Presets or your own order. The rotation always continues from the last workout you actually did.'},
    {id:'days', title:'Training days & rest days', where:'Settings → Training plan → Training days', text:'Tap the weekdays you train. The others are rest days.'},
    {id:'boulder', title:'Bouldering every 2nd Pull', where:'Settings → Training plan', text:'If on, every second Pull day becomes "Pull + Boulder" with its own exercises.'},
    {id:'fixed', title:'Fix a day by hand (📌)', where:'Tap a future day → Plan for this day', text:'Choose Push, Legs, Pull, Pull + Boulder or Rest. A fixed day stays as it is, whatever happens before it. "Auto" releases it. Fixing a day by hand also replaces a move on that day.'},
    {id:'skip', title:'Skip', where:'Today → Log skip · or tap a past day → ✕ Skip', text:'Counts as an official skip with reason, what you did instead, time gained and "worth it?". The skipped workout is not used up: it moves to the next training day and everything after shifts by one training day. (Can be changed in Settings.)'},
    {id:'move', title:'Move a workout', where:'Today → "Move today’s workout" · tap a day → ↔ Move · past day → ↔ Moved', text:'Pick a day up to 3 days before/after. The original day becomes a rest day; the new day becomes a training day with the NEXT workout of your rotation (a 📌 fixed workout travels along). If the new day already was a training day, the following days shift by one. Not a skip. If the new day is today or later nothing is logged yet: you train (or skip) it normally. If it is in the past you say what you trained. "Undo move" restores the exact previous plan.'},
    {id:'inrow', title:'Too many days in a row', where:'Move sheet · Today calendar · Settings → Max training days in a row', text:'The limit comes from your week (e.g. Mo-Tu-We + Fr-Sa = 3) or can be set by hand. Moves that exceed it show ⚠ and "Move anyway"; Today warns about upcoming runs that are too long. It never blocks you.'},
    {id:'other', title:'Doing another workout than planned', where:'Start workout → dropdown', text:'Just pick it. The plan for the next days adjusts automatically.'},
  ]},
  {id:'food', title:'🍽 Food', items:[
    {id:'foodday', title:'Calories & macros', where:'Food tab', text:'The ring shows the calories left for the day, the bars carbs, protein and fat against your targets. ‹ › switches days, the 7-day chart at the bottom too. Tap an item to edit or delete it.'},
    {id:'foodgoal', title:'Goal wizard', where:'Food → 🎯 Goal', text:'Build muscle, recomp, maintain or lose fat. From sex, age, height, weight (your last bodyweight) and activity it works out calories (Mifflin-St Jeor), protein and fat per kg; carbs fill the rest. Change any number. "Follow my training": training days a bit more, rest days and skipped workouts a bit less (carbs), so the week still averages the target.'},
    {id:'foodscan', title:'Scan a photo or a label', where:'Food → 📷 Scan food or label · ＋ on a meal', text:'Take or choose a photo (also screenshots) of your plate or of the nutrition label on the back. It goes to your coach on the PC (needs the coach bridge running), which estimates every item or reads the label. A form shows the result: check grams and numbers, then save. For a label you enter how much you ate; the numbers follow the grams. You can leave the app while it works.'},
    {id:'foodsearch', title:'Search food', where:'Food → ＋ Add / ＋ on a meal → 🔍', text:'Type anything (e.g. "butter croissant", also German like "Gipfeli"). The built-in list of common foods comes with an average portion. 🌐 Search products finds branded products on Open Food Facts. ✨ Ask coach estimates anything else (PC needed). Your recent foods show first.'},
    {id:'foodrecipes', title:'Recipes', where:'Food → 📖 Recipes', text:'40 basic recipes (breakfast, high protein, quick, meal prep, vegetarian, snacks) with calories and macros per serving, worked out from their ingredients. "Fits today" shows the ones that fit your calories left, most protein first. Change the servings to scale the ingredients, "＋ Log 1 serving" adds it (with the portion slider). 🌐 TheMealDB finds more recipes online (English names); they have no nutrition data, so your coach calculates it when you log one.'},
    {id:'foodscans', title:'Scans stay until you delete them', where:'Food → 📷 All scans', text:'Every photo scan and coach lookup is kept, also over a restart, with its photo stored on the phone. A scan still running continues when you open the app again. Failed? ↻ Retry. ⋯ on a scan: log it again, rescan it (with a new note, e.g. “only half”) or delete it with its photo.'},
    {id:'foodpct', title:'Portion slider', where:'Add / edit form', text:'Foods with an average portion get a slider from 25 % to 200 %: start at the typical size and slide down if yours was smaller (or up if bigger). Grams and macros follow; you can also type the grams.'},
    {id:'foodadd', title:'Add by hand & recent foods', where:'Food → ＋ Add', text:'Enter name, grams, kcal and macros, or tap a recent food to add it again. Changing the grams scales the numbers.'},
    {id:'foodcoach', title:'Nutrition coach', where:'Food → 🧑‍🍳 Nutrition coach', text:'Quick questions like "What’s the best way to fill my macros today?" or your own. Every message carries today’s target, what you ate and what is left; the coach also sees your whole food diary and training log. These chats also show in the Coach tab.'},
  ]},
  {id:'wo', title:'🏋️ Workout', items:[
    {id:'startwo', title:'Start a workout', where:'Today → Start workout', text:'Choose what you train (planned one is preselected) and when you started (now or X min ago).'},
    {id:'wizard', title:'One exercise per screen', where:'Workout tab', text:'First a short check-in (energy, motivation, soreness of the muscles this workout uses, sleep), then "Start workout" starts the clock and the warm-up, then always exactly one exercise on the screen. To look at the previous or next exercise, scroll past the top or bottom edge twice: the first pull arms the arrow ("Pull again for …"), the second one switches. "Previous" only appears while you pull down at the top. ‹ top left goes back in one tap. "Back to current" returns to where you are. The screen stays on during a workout (Settings → General).'},
    {id:'sets', title:'Start and ✓ on each set', where:'Workout → exercise', text:'Tap ▶ Start when you begin a set and ✓ when it is done. ✓ without Start counts the set from the end of the rest countdown (shown with ~). Tap a set to change kg and reps; +/− also changes the following sets with the same value. Tap a green ✓ to undo it. A done set shows its time and seconds per rep (e.g. 4s/rep). "+ Add a set" works also after the exercise is finished: it brings you back to it.'},
    {id:'prog', title:'Go heavier (progression hint)', where:'Workout → under the exercise name', text:'If every working set reached the top of the rep range (e.g. 3 × 12 at 8-12) in your last two workouts of that exercise at the same weight, a green hint suggests more weight. If every set went at least 1 rep past the top (e.g. 3 × 13 at 8-12) it shows after just one workout. Tap it to put +1 kg (changeable in Settings → General) on all working sets.'},
    {id:'assist', title:'Assisted (negative) exercises', where:'⚙ on the exercise · Settings → ✎ Edit · Add / Replace', text:'Tick “Assisted / negative” for machines where the weight helps you (assisted pull-ups, dips). The kg you enter is support and shows as −40 kg support. Less support = stronger: the progression hint suggests less support, and “vs. last time” shows ▲ when you used less. Volume and 1RM use your bodyweight minus the support, so log your bodyweight. The warm-up set gets more support (halfway to your bodyweight).'},
    {id:'warmset', title:'Warm-up sets', where:'Workout → above "Working sets"', text:'Every weight exercise starts with one warm-up set at 30–50 % of the working weight, rounded so you only stack big plates on top (100 kg → 50 kg, 22.5 kg → 10 kg). It follows the first working set when you change that weight. Change the number of warm-up sets with ⚙.'},
    {id:'warmup', title:'Warm-up & no tabs during a workout', where:'Workout → first screen', text:'The warm-up looks like an exercise: what to do is in the line under the title, ⚙ changes it for today or for the template. While a workout runs, the bottom tabs are hidden; they come back after saving or discarding the workout.'},
    {id:'rest', title:'Rest', where:'Workout → between the sets', text:'Starts by itself with ✓ and ends when you tap Start on the next set. There is no stop: once the rest time is over it turns orange, beeps and counts on. The rest time of an exercise is changed with ⚙. After a warm-up set the rest is always the same for every exercise (default 60 s, Settings → Workout in progress).'},
    {id:'replace', title:'Replace with an alternative', where:'Workout → ⇄ next to the name · ⚙ → Replace', text:'Do another exercise in place of the planned one, e.g. a different leg press machine. Only for this workout: the template and the order stay. Pick a saved alternative or create a new one (name, info, type, muscle). Sets, target and rest stay; kg and reps come from the last time you did that alternative, it has its own history. Alternatives are remembered per exercise, last used first; × forgets one. Also mid-exercise: the sets you already did stay with the original (as its own entry), the alternative gets the sets still to do. ⇄ again brings the original back. “Also in template” (or 📌 on a saved one) puts the alternative into the template instead (one new version at the end of the workout); the old exercise then becomes its alternative.'},
    {id:'moving', title:'Moving to the next exercise', where:'Workout → after the last set', text:'✓ on the last set (or Skip / Move on) starts "Moving to the next exercise". After the last exercise it goes straight to the stretching question. At the next machine tap "I\'m at the machine": that is when the exercise starts. The time until the first set is setting up. If you press nothing at all on an exercise, all its sets count and the time is split evenly.'},
    {id:'gear', title:'⚙ Change an exercise / the template', where:'Workout → ⚙ next to the exercise name', text:'Name, info under the name (several lines possible), warm-up sets, working sets, target and rest. "This workout only" or "Also update template": today\'s workout uses the change right away, and all template changes of one workout become ONE new version when the workout ends. "Remove from template" works the same way. Write "single handedly" into the name for one-arm or one-leg exercises.'},
    {id:'mas', title:'Move · Add · Skip', where:'Workout → ⇅ next to the name · ＋ top right · Skip in the bottom bar', text:'Move: machine taken? Pick another exercise to do next (or right away if you haven\'t started). Add: a new exercise after the current one, for today only or also in the template. Skip: only until the first set has started, then the bar shows just Move on (done sets count).'},
    {id:'earlier', title:'Warm-up finished earlier…', where:'Workout → warm-up', text:'Forgot to tap "Warm-up done"? Pick how many minutes ago. Stretching has the same option.'},
    {id:'half', title:'Half reps', where:'Workout → tap a set → +½', text:'Got the last rep only halfway, or cheated it? Tap +½ under the steppers: the set is logged as e.g. 8½ reps (tap −½ to take it back). It only changes that one set. A half rep doesn\'t count as reaching the top of the rep range for the “Go heavier” hint. You can also type 8.5 straight into the reps field.'},
    {id:'eta', title:'End time & behind / ahead', where:'Workout → under the clock', text:'While you train, the line under the clock shows when you will be done (end ~18:42) and how far behind or ahead you are compared with the average of your last workouts of that template. It updates every second: each set counts with its rest, so a long rest or a slow set shows up right away. Without earlier workouts it uses your own pace so far.'},
    {id:'backto', title:'Back to an exercise', where:'Workout → bottom bar · stretching question', text:'Pressed Move on or Skip by mistake? "↶ Back to …" undoes it and puts you back into that exercise with its sets as they were. It works while moving to the next machine, after "I\'m at the machine" until you start a set there, and on the stretching question.'},
    {id:'endearly', title:'End workout early', where:'Workout → bottom of the exercise', text:'Ends the workout (with "finished X min ago"). The exercise you are at counts with its ticked sets, the remaining ones are marked as skipped.'},
    {id:'stretch', title:'Stretching & time pressure', where:'After the last exercise', text:'The last set of the last exercise ends the workout (that is its end time) and the question comes right away. Yes: "Moving to stretch" until you tap Start stretching, then the stretching is timed. No: straight on. Then: time-limited or no plans after. Both are tracked in Stats.'},
    {id:'reload', title:'Nothing gets lost', where:'Settings → Workout in progress', text:'The workout is saved on the phone with every tap and only times are stored, so closing the app, a reload, an update or no signal continue exactly where you were. Every 15 min (changeable) a "Save" button offers an iCloud copy of the running workout.'},
    {id:'record', title:'Finished workout', where:'History → tap a workout', text:'The whole workout on one line: every set with its time, rests, setting up and moving, plus a bar that splits the time into warm-up, sets, rest, setup and moving.'},
  ]},
  {id:'hist', title:'📖 History & days', items:[
    {id:'dayd', title:'Day details', where:'Tap any day', text:'Shows the workout with times, sets and "▲ +2.5 kg vs. last time", skips with reason, moves (with Undo), and the plan for upcoming days.'},
    {id:'past', title:'Add something afterwards', where:'Tap a past day → + Add entry', text:'Switch between 💪 Workout, ✕ Skip and ↔ Moved. Reasons only appear for skips.'},
    {id:'month', title:'Month view', where:'Today → 📅 Month · History · Stats', text:'Whole month with the same colors, plus workouts, skips, moves and adherence for that month. ‹ › switches months.'},
  ]},
  {id:'stats', title:'📊 Stats', items:[
    {id:'muscle', title:'Progress per workout', where:'Stats → Workouts', text:'Each workout (Push, Legs …) shows its average time and how many exercises went up. Tap it to see every exercise: estimated 1-rep max (Epley, from your best working set), top weight, best ever, and a chart over time (1RM solid, top weight dashed). Change = first vs. latest in the chosen period; 🏆 PR = latest is your best 1RM ever.'},
    {id:'moved', title:'Moved workouts', where:'Stats → Moved workouts', text:'How often you moved, share of planned days, which weekday you move from most, moves that broke your limit, recent list.'},
    {id:'opp', title:'Skips & opportunity cost', where:'Stats', text:'Skip reasons, estimated missed volume and sets, time used elsewhere and your "worth it?" average.'},
    {id:'habits', title:'Stretching, time pressure, feeling', where:'Stats', text:'Stretch rate, time-limited vs. relaxed workouts, feeling and energy vs. performance, Apple Health averages, bodyweight chart.'},
  ]},
  {id:'safe', title:'☁️ Backup & data', items:[
    {id:'where', title:'Where your data is', where:'—', text:'Only on this iPhone (in the app) and in your own iCloud Drive (Gym/data.json). Nothing goes to any server; the app code comes from GitHub, your data never does.'},
    {id:'icloud', title:'iCloud backup (Gym Save)', where:'Settings → iCloud Drive backup', text:'After every workout, skip, move and bodyweight entry the app runs the Shortcut "Gym Save", which saves data.json (latest) and a dated copy in Gym/backups. Setup steps are in Settings.'},
    {id:'check', title:'✓ Check backup', where:'Today banner after a save · Settings → Check backup', text:'Pick Gym/data.json. The app reads it back and checks: is it the newest save, are all workouts/skips/moves/bodyweight/plan included, nothing changed since. Shows a checklist; if something is missing: save again.'},
    {id:'notes', title:'Copy all data (Notes)', where:'Settings → Data → 📋 Copy all data', text:'Copies everything as text; paste it into a note. "Restore from clipboard" brings it back (copy the note’s text first).'},
    {id:'restore', title:'Restore / new phone', where:'Welcome screen or Settings → Restore from data.json', text:'Pick data.json (or a dated backup). Replaces the data on this device.'},
  ]},
  {id:'health', title:'❤️ Apple Health', items:[
    {id:'hs', title:'Steps, calories, heart rate', where:'Finish workout → Get Apple Health data · or a day’s details', text:'Runs the Shortcut "Gym Health" with the workout time. Back in the app tap "Paste Apple Health result". If the clipboard can\'t be read, a box opens: long-press → Paste → Add. The Shortcut must copy TEXT (steps=…, kcal=…, hrAvg=…, hrMax=…), not a Dictionary. Calories and heart rate need the Apple Watch. If only zeros arrive, the app shows what the Shortcut sent and the usual causes. Setup in Settings → Apple Health.'},
  ]},
  {id:'app', title:'⚙️ App & updates', items:[
    {id:'upd', title:'Updates & ⟳ Refresh', where:'Settings → App version · banner "New version available"', text:'The app checks for a new version on every start. When one is found, tap "⟳ Refresh". Your data and a running workout stay. Works offline with the last version.'},
    {id:'rollback', title:'Go back to the previous version', where:'Settings → App version', text:'If a new version misbehaves, go back; updates pause until you resume them.'},
    {id:'templates', title:'Templates & versions', where:'Settings → Workout templates', text:'Each workout\'s exercises and all its versions. ✎ Edit changes warm-up and exercises (name, info, type, muscle, sets, target, rest, start kg, order, remove, add); Save makes one new version. Renaming an exercise that is also in another workout offers to rename it there too, so the history stays linked. Changes during a workout (⚙ / Add) become one version at the end of the workout. "Use again" brings an older version back; "Paste a template" turns a copied template text into a new version.'},
    {id:'wizardagain', title:'Welcome wizard again', where:'Settings → Profile', text:'Runs the setup again (name, plan, backup). Your data stays.'},
  ]},
];
let manualQuery='';
function manualSheet(focus){
  const q = manualQuery.trim().toLowerCase();
  const hl = s => { const e=esc(s); if(!q) return e; return e.replace(new RegExp('('+q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi'),'<mark>$1</mark>'); };
  const match = it => !q || (it.title+' '+it.text+' '+it.where).toLowerCase().includes(q);
  let hits=0;
  const tree = MANUAL.map(sec=>{
    const items = sec.items.filter(match); if(!items.length) return '';
    hits += items.length;
    const open = q || focus===sec.id || items.some(i=>i.id===focus);
    return `<details class="mtree" ${open?'open':''}><summary><b>${esc(sec.title)}</b> <span class="small muted">${items.length}</span></summary>
      ${items.map(it=>`<details class="mitem" id="man-${it.id}" ${q||focus===it.id?'open':''}><summary>${hl(it.title)}</summary>
        <div class="small muted">📍 ${hl(it.where)}</div><p class="small ink2" style="margin:4px 0 8px">${hl(it.text)}</p></details>`).join('')}</details>`;
  }).join('');
  return `<div class="row between"><h2 style="margin:0">ⓘ Manual</h2><button class="icon" data-act="closeModal">✕</button></div>
    <input id="manQ" placeholder="Search, e.g. move, skip, backup…" value="${esc(manualQuery)}" style="margin:10px 0" autocomplete="off">
    <div id="manTree">${tree || '<div class="empty">Nothing found.</div>'}</div>
    ${q?`<p class="small muted">${hits} topic${hits===1?'':'s'} found</p>`:''}`;
}
function openManual(focus){
  manualQuery=''; openModal(manualSheet(focus));
  if(focus){ const el=document.getElementById('man-'+focus); if(el) el.scrollIntoView({block:'center'}); }
}

/* ================= modal ================= */
let lockY=null;
function bodyLock(on){
  const b=document.body;
  if(on && lockY==null){ lockY=window.scrollY; Object.assign(b.style,{position:'fixed', top:-lockY+'px', left:'0', right:'0'}); }
  else if(!on && lockY!=null){ const y=lockY; lockY=null; Object.assign(b.style,{position:'', top:'', left:'', right:''}); window.scrollTo(0,y); }
}
function openModal(html){ $('#modal').innerHTML=`<div class="modal" data-act="modalBg"><div class="sheet">${html}</div></div>`; growAll($('#modal')); bodyLock(true); }
function closeModal(){ if(document.activeElement && document.activeElement.blur) document.activeElement.blur(); $('#modal').innerHTML=''; dayOpen=null; woPull=null; sh=null; bodyLock(false); }

/* ================= events ================= */
document.addEventListener('click', ev=>{
  unlockAudio();
  const t=ev.target.closest('[data-act]'); if(!t || t.disabled) return;
  const a=t.dataset.act, v=t.dataset.v, W=S.active;
  if(a==='modalBg'){ if(ev.target===t) closeModal(); return; }
  switch(a){
    case 'tab': if(v==='coach' || v==='food') coachStatus(); if(v==='food'){ foodSub=null; foodDay=iso(); } if(v==='stats') statsWk=null; go(v); break;
    // coach
    // food
    case 'foodDay': foodDay = v==='0'? iso() : addDays(foodDay, +v); render(); break;
    case 'foodPick': foodDay=v; render(); window.scrollTo(0,0); break;
    case 'foodGoal': foodWizOpen(); break;
    case 'fwSet': fwiz[t.dataset.k] = t.dataset.k==='act'? +v : v; openModal(foodWizHtml()); break;
    case 'fwNext': foodWizNext(); break;
    case 'fwBack': fwiz.step--; openModal(foodWizHtml()); break;
    case 'fwReset': Object.assign(fwiz, foodCalc(fwiz)); openModal(foodWizHtml()); break;
    case 'fwRestart': fwiz.step=0; openModal(foodWizHtml()); break;
    case 'foodAdd': foodQ=''; foodHits=[]; foodOnlineState=null; openModal(foodAddSheet(v)); if(v!=='scan') setTimeout(()=>{ const q=$('#foodQ'); if(q) q.focus(); }, 60); break;
    case 'foodHit': { const [src,i]=v.split(':'), h=(src==='o'? foodOnlineState : foodHits)[+i]; if(h) frOpen({meal:scanMeal, src:src==='o'? 'off' : 'search', items:[JSON.parse(JSON.stringify(h.item))]}); break; }
    case 'foodOnline': { const q=foodQ.trim(); if(!q) break; foodOnlineState='busy'; foodResRefresh();
      foodOnline(q).then(r=>{ if(foodQ.trim()===q){ foodOnlineState=r; foodResRefresh(); } }).catch(e=>{ foodOnlineState='error: '+(e.name==='AbortError'? 'Open Food Facts did not answer, try again' : 'No connection to Open Food Facts'); foodResRefresh(); }); break; }
    case 'foodRecipes': foodSub='recipes'; recipeQ=''; recipeOnline=null; go('food'); break;
    case 'recipeTag': recipeTag=v; render(); break;
    case 'recipeOpen': recipeOpenIdx=+v; recipeServes=RECIPES[+v][3]; openModal(recipeSheet(+v)); break;
    case 'recipeServ': recipeServes=Math.max(1, recipeServes + +v); openModal(recipeSheet(recipeOpenIdx)); break;
    case 'recipeLog': recipeLog(+v); break;
    case 'recipeSearchWeb': recipeWeb(recipeQ.trim()? 'search.php?s='+encodeURIComponent(recipeQ.trim()) : 'search.php?s='); break;
    case 'recipeRandom': recipeWeb('random.php'); break;
    case 'recipeWeb': if(Array.isArray(recipeOnline) && recipeOnline[+v]) openModal(recipeWebSheet(+v)); break;
    case 'recipeWebLog': { const m=recipeOnline[+v]; if(!m) break; scanMeal=foodMealNow();
      foodEstimate(`ONE serving of the recipe "${m.strMeal}". The whole recipe uses: ${webIng(m).map(([n,q])=>`${q} ${n}`).join(', ')}. Guess how many servings the recipe makes from the amounts and give the nutrition of one serving.`, m.strMeal); break; }
    case 'foodEstimate': if(foodQ.trim()) foodEstimate(foodQ.trim()); break;
    case 'foodMeal': scanHint=($('#scanHint')||{}).value||scanHint; scanMeal=v; openModal(foodAddSheet(v)); break;
    case 'foodManual': frOpen({meal:scanMeal, items:[{name:'', g:'', kcal:'', p:'', c:'', f:''}]}); break;
    case 'foodRecent': { const [,e]=foodFind(v); if(e) frOpen({meal:scanMeal, src:'recent', items:[frItem(e)]}); break; }
    case 'foodEdit': { const [d,e]=foodFind(v); if(e) frOpen({date:d, meal:e.meal, editId:e.id, src:e.src, photo:e.photo, items:[frItem(e)]}); break; }
    case 'frAddItem': fr.items.push({name:'', g:'', kcal:'', p:'', c:'', f:''}); openModal(frHtml()); break;
    case 'frDel': fr.items.splice(+v, 1); openModal(frHtml()); break;
    case 'frSave': frSave(); break;
    case 'frRemove': if(confirm('Delete this entry?')){ const [d]=foodFind(fr.editId); if(d) S.food.log[d]=foodEntries(d).filter(x=>x.id!==fr.editId); save(); fr=null; closeModal(); render(); } break;
    case 'scanPick': { scanHint=($('#scanHint')||{}).value||''; let i=$('#foodPhoto');
      if(!i){ document.body.insertAdjacentHTML('beforeend','<input type="file" id="foodPhoto" accept="image/*" style="display:none">'); i=$('#foodPhoto'); }
      i.click(); break; }
    case 'scanOpen': scanOpen(v); break;
    case 'scanRetry': scanRetry(v); break;
    case 'scanMore': openModal(scanMoreSheet(v)); scanPreview(v).then(p=>{ const el=$('#scanPrev img'); if(p && el) el.src=p; else if(p){ const d=$('#scanPrev'); if(d) d.innerHTML=`<img class="fthumb big" src="${p}" alt="">`; } }); break;
    case 'scanRescan': { const sc=(C.scans||[]).find(x=>x.id===v); if(!sc) break; const h=$('#rescanHint'); if(h) sc.hint=h.value.trim(); closeModal(); scanRetry(v); break; }
    case 'scanDel': closeModal(); scanDelete(v); break;
    case 'foodScans': foodSub='scans'; go('food'); break;
    case 'foodAsk': if(!(foodSub==='coach' && cChat(coachChat))) coachChat='new'; coachDraft=''; foodSub='coach'; coachSend(v); break;
    case 'foodCoachNew': coachChat='new'; coachDraft=''; foodSub='coach'; render(); setTimeout(()=>{ const b=$('#coachIn'); if(b) b.focus(); }, 50); break;
    case 'foodChat': coachChat=v; coachDraft=''; foodSub='coach'; render(); coachScroll(); break;
    case 'foodBack': foodSub=null; coachChat=null; go('food'); break;
    case 'coachNew': coachChat='new'; coachDraft=''; go('coach'); setTimeout(()=>{ const b=$('#coachIn'); if(b) b.focus(); }, 50); break;
    case 'coachOpen': coachChat=v; coachDraft=''; render(); coachScroll(); break;
    case 'coachBack': coachChat=null; go('coach'); break;
    case 'coachSend': coachSend(); break;
    case 'coachStop': coachStop(); break;
    case 'coachRefresh': coachStat=null; render(); break;
    case 'coachDel': if(confirm('Delete this chat on the phone? (The session stays on your PC.)')){ C.chats=C.chats.filter(c=>c.id!==coachChat); cSave(); coachChat=null; if(VIEW==='food'){ foodSub=null; go('food'); } else go('coach'); } break;
    // welcome wizard
    case 'obNext': obNext(); break;
    case 'obBack': S.profile.obStep=Math.max(0,(S.profile.obStep||0)-1); save(false); render(); break;
    case 'obRestart': S.profile.onboarded=false; S.profile.obStep=0; save(false); render(); break;
    case 'bkTest': backupTest(); break;
    case 'bkVerify': $('#verifyFile').click(); break;
    // today
    case 'startOpen': if(S.active){ go('workout'); break; } startMode='gym'; openModal(startSheet()); break;
    case 'startMode': startMode=v; openModal(startSheet()); break;
    case 'acPick': $('#acName').value=v; break;
    case 'acSave': { const name=$('#acName').value.trim(), min=Math.max(0,parseInt($('#acMin').value)||0); if(!name){ toast('What did you do?'); break; }
      const end=Date.now()-(+$('#acAgo').value)*60000, start=min? end-min*60000 : null;
      S.sessions.push({id:uid(), date:iso(new Date(start||end)), type:'Other', activity:name, status:'done', start, end:start?end:null, exercises:[], notes:''});
      save(); closeModal(); render(); toast(`${name} saved`); if(S.settings.icloudAuto) saveToICloud(); break; }
    case 'startGo': startWorkout($('#stKey').value, +$('#stAgo').value); break;
    case 'skipOpen': { const tp=todayPlan(); skipDraft=newDraft(tp.key && tp.key!=='rest'? {type:keyType(tp.key)} : {}); openModal(skipSheet()); break; }
    case 'missSkip': skipDraft=newDraft({mode:'skip', showMode:true, date:v}); openModal(skipSheet()); break;
    case 'manualOpen': skipDraft=newDraft({mode:'done', showMode:true, date:v||iso()}); openModal(skipSheet()); break;
    case 'entMode': readSkipInputs(); skipDraft.mode=v; openModal(skipSheet()); break;
    case 'moveOpen': skipDraft=newDraft({mode:'move', showMode:v<iso(), date:v, key:plannedKeyOn(v)}); openModal(skipSheet()); break;
    case 'mvPick': readSkipInputs(); skipDraft.moveTo=v; openModal(skipSheet()); break;
    case 'mvSave': { readSkipInputs(); const d=skipDraft, c=moveCandidates(d.date).find(x=>x.date===d.moveTo); if(!c) break;
      doMove(d.date, c.date);
      // only a day that is already over can be logged right away; today/future days are trained (or skipped) as usual
      if(c.date<iso() && d.key){ const w=WORKOUTS.find(x=>x.key===d.key)||WORKOUTS[0]; S.sessions.push({id:uid(), date:c.date, type:w.type, boulder:w.boulder, status:'done', exercises:[], notes:'Moved from '+fmtDate(d.date)}); }
      save(); closeModal(); render(); toast(`Moved ${fmtDate(d.date)} → ${fmtDate(c.date)}`);
      if(S.settings.icloudAuto) saveToICloud(); break; }
    case 'undoMove': if(confirm('Undo this move? Both days go back to the normal plan.')){ undoMove(v); save(); closeModal(); render(); } break;
    case 'entSave': { readSkipInputs(); const w=WORKOUTS.find(x=>x.key===skipDraft.key)||WORKOUTS[0];
      S.sessions.push({id:uid(), date:skipDraft.date, type:w.type, boulder:w.boulder, status:'done', exercises:[], notes:skipDraft.note});
      save(); closeModal(); render(); toast(`${w.label} added for ${fmtDate(skipDraft.date)}`);
      if(S.settings.icloudAuto) saveToICloud(); break; }
    case 'missRest': { const m=S.moves.find(x=>x.to===v); if(m) undoMove(m.id); S.planPins[v]='rest'; save(); closeModal(); render(); break; }
    case 'pin': { const d=t.dataset.d;
      const m=S.moves.find(x=>x.from===d || x.to===d); if(m) undoMove(m.id); // a manual plan replaces a move on that day
      if(v) S.planPins[d]=v; else delete S.planPins[d]; save(); openModal(daySheet(d)); dayOpen=d; render(); break; }
    case 'skReason': readSkipInputs(); skipDraft.reason=v; openModal(skipSheet()); break;
    case 'skWorth': readSkipInputs(); skipDraft.worth=+v; openModal(skipSheet()); break;
    case 'skSave': readSkipInputs(); if(!skipDraft.reason){ toast('Pick a reason'); break; }
      S.sessions.push({id:uid(), date:skipDraft.date, type:skipDraft.type, status:'skip', skip:{reason:skipDraft.reason, instead:skipDraft.instead, minutes:skipDraft.minutes, worth:skipDraft.worth, note:skipDraft.note}});
      // a skip doesn't use up the workout: it moves to the next training day (unless skips are set to move the rotation on)
      if(S.settings.skipAdvances) S.settings.nextOverride=null;
      save(); closeModal(); render(); toast(`Skip logged. Official count: ${skipStats().total}`);
      if(S.settings.icloudAuto) saveToICloud(); break;
    case 'closeModal': closeModal(); break;
    case 'bwSave': { const k=num($('#bwIn').value); if(!k){ toast('Enter a weight'); break;} upsertBW(iso(),k); save(); render(); toast('Bodyweight saved'); if(S.settings.icloudAuto) saveToICloud(); break; }
    // workout wizard
    case 'pre': W.pre=W.pre||{}; W.pre[t.dataset.k]=+v; save(); t.parentElement.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===t)); break;
    case 'post': W.post=W.post||{}; W.post[t.dataset.k]=+v; save(); t.parentElement.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===t)); break;
    case 'halfR': { // a half rep (cheated / partial) on just this set
      const e=viewEx(), si=+t.dataset.s, x=e.sets[si], r=num(x.r);
      x.r=String(r%1? Math.floor(r) : r+0.5); woFocus=si; save(); render(); break; }
    case 'stepW': case 'stepR': {
      const e=viewEx(), si=+t.dataset.s, s=e.sets[si], k = a==='stepW'?'w':'r';
      const old = num(s[k]); const nv = Math.max(0, Math.round((old + (+v)*(k==='w'?(S.settings.step||0.25):1))*100)/100);
      s[k] = k==='w'? nv : String(nv);
      // carry the change to the following sets of the same kind (warm-up / working) that had the same value and aren't done yet
      e.sets.slice(si+1).forEach(x=>{ if(!x.end && x.warm===s.warm && num(x[k])===old) x[k]=s[k]; });
      if(k==='w') syncWarm(e, si);
      woFocus=si; save(); render(); break; }
    case 'setFocus': { if(ev.target.closest('input,.edit')) break; const si=+t.dataset.s; woFocus = woFocus===si? -1 : si; render(); break; }
    case 'setStart': startSet(+t.dataset.s); save(); render(); break;
    case 'progApply': { const e=viewEx(), ph=progressHint(e); if(!ph) break; e.sets.forEach(x=>{ if(!x.warm && !x.end) x.w=ph.to; });
      const fi=e.sets.findIndex(x=>!x.warm); if(fi>=0) syncWarm(e, fi); save(); render(); toast(`Working sets now ${fw(ph.to)} kg${ph.inv?' support':''}`); break; }
    case 'setAdd': { const e=viewEx(), w=e.sets.filter(x=>!x.warm), l=w[w.length-1]||e.sets[e.sets.length-1]||{w:'',r:''};
      e.sets.push(newSet(l.w, l.r, false));
      // adding a set to the exercise you just finished brings you back to it
      if(e===curEx() && W.moving && !e.skipped){ W.moving=null; e.left=null; }
      woFocus=e.sets.length-1; save(); render(); break; }
    case 'setCheck': { const e=viewEx(), x=e && e.sets[+t.dataset.s];
      // undoing a set of an exercise you are not at (or already left) needs a confirm
      if(x && x.end && (e!==curEx() || W.moving) && !confirm(`Undo this set of ${e.name}? It won't count anymore.`)) break;
      checkSet(+t.dataset.s); save(); render(); break; }
    case 'warmupDone': warmupDone(Date.now()); break;
    case 'arrive': arrive(); break;
    case 'resumeEx': resumeEx(); break;
    case 'exMoveOn': leaveExercise(Date.now(), false); save(); render(); break;
    case 'exPrev': exSwitch('up'); break;
    case 'exNext': exSwitch('down'); break;
    case 'exToCur': W.view=Math.max(0,W.idx); woAnim='down'; woScroll='top'; woFocus=null; save(false); render(); break;
    case 'exGear': openModal(exGearSheet()); break;
    case 'wuGear': openModal(wuGearSheet()); break;
    case 'wuSave': { const text=$('#wuText').value.trim(), minutes=Math.max(0,parseInt($('#wuMin').value)||0);
      Object.assign(W.warmup, {text, minutes});
      if(v==='tpl'){ tplChange(W.key, 'Changed warm-up', tp=>{ tp.warmup={text, minutes}; }); toast(tplPendingNote()); } else toast('Changed for this workout only');
      save(); closeModal(); render(); break; }
    case 'gearSave': gearSave(v==='tpl'); save(); closeModal(); render(); break;
    case 'gearRemove': { const e=viewEx(); if(confirm(`Remove “${e.tplName}” from the ${keyLabel(W.key)} template? This saves a new version; the old one stays in Settings. It stays in today's workout.`)){
      tplChange(W.key, `Removed “${e.tplName}”`, tp=>{ tp.exercises=tp.exercises.filter(x=>x.name!==e.tplName); }); save(); closeModal(); render(); toast(tplPendingNote()); } break; }
    case 'exMoveOpen': openModal(exMoveSheet()); break;
    case 'exRepOpen': openModal(exRepSheet()); break;
    case 'exRepPick': { const x=(S.alts[altKey(viewEx())]||[])[+t.dataset.i]; if(x){ exReplace(x, v==='tpl'); save(); closeModal(); render(); } break; }
    case 'exRepBack': { const e=viewEx(); exReplace(e.origDef||{name:e.replaces}); save(); closeModal(); render(); break; }
    case 'exRepDel': { const k=altKey(viewEx()), L=S.alts[k]||[], x=L[+t.dataset.i]; if(x && confirm(`Forget “${x.name}” as an alternative? Its history stays.`)){ L.splice(+t.dataset.i,1); save(); openModal(exRepSheet()); } break; }
    case 'exRepNew': { const name=$('#rName').value.trim(); if(!name){ toast('Enter a name'); break; }
      if(name===viewEx().name){ toast('That is the exercise you have now'); break; }
      exReplace({name, info:$('#rInfo').value.trim(), kind:$('#rKind').value, muscle:$('#rMuscle').value, assist:$('#rAssist').checked}, v==='tpl'); save(); closeModal(); render(); break; }
    case 'exUp': case 'exDown': { const i=+t.dataset.i, j=a==='exUp'? i-1 : i+1, L=W.exercises;
      if(j>W.idx && j<L.length && !L[j].arrived){ [L[i],L[j]]=[L[j],L[i]]; save(); openModal(exMoveSheet()); render(); } break; }
    case 'exDoNext': exDoNext(+t.dataset.i); save(); closeModal(); woScroll='top'; render(); break;
    case 'exAddOpen': openModal(exAddSheet()); break;
    case 'exAdd': { const g=id=>$('#'+id).value.trim(); const name=g('aName'); if(!name){ toast('Enter a name'); break; }
      const tpl={name, info:g('aInfo'), kind:g('aKind'), muscle:g('aMuscle'), sets:Math.max(1,parseInt(g('aSets'))||3), target:g('aR')||'10', rest:Math.max(0,parseInt(g('aRest'))||0), warm:g('aKind')==='w'? 1 : 0, w:num(g('aW')), ...($('#aAssist').checked? {assist:true} : {})};
      exAddOne(tpl, v==='tpl'); save(); closeModal(); render(); toast(v==='tpl'? 'Added. '+tplPendingNote() : 'Added after the current exercise'); break; }
    case 'exSkipOpen': openModal(exSkipSheet()); break;
    case 'exSkip': leaveExercise(Date.now(), true); save(); closeModal(); render(); break;
    case 'wipSnap': W.lastSnap=Date.now(); save(false); saveToICloud(); render(); break;
    case 'agoOpen': openModal(agoSheet(v)); break;
    case 'endEarlyOpen': openModal(agoSheet('end')); break;
    case 'agoPick': { const ts = Date.now() - (+v)*60000, k=t.dataset.k;
      if(k==='end') endEarly(ts);
      else if(k==='stretch'){ W.stretch.end=Math.max(W.stretch.start+1000, Math.min(Date.now(),ts)); W.stage='context'; save(); closeModal(); render(); }
      else warmupDone(ts); break; }
    case 'back': goBack(); break;
    case 'checkinDone': checkinDone(); break;
    case 'wTest': if(!wOn()){ toast('Enter the server address and key first'); break; }
      wApi('/status').then(r=>r.text().then(x=>toast(r.ok? 'Connected ✓ '+x : 'Server: '+x))).catch(e=>toast('No connection: '+e.message)); wLastSent=''; wSync(); break;
    case 'wPushOn': wPushOn(); break;
    case 'wPushTest': wApi('/test', {}).then(r=>r.json()).then(r=>toast(r.sent? 'Sent ✓ (lock the phone to see it as a banner)' : 'Not sent: turn notifications on again')).catch(e=>toast('No connection: '+e.message)); break;
    case 'healthEdit': healthEditSheet(t.dataset.id); break;
    case 'healthEditCancel': { const d=dayOpen; closeModal(); if(d){ dayOpen=d; openModal(daySheet(d)); } break; }
    case 'healthEditSave': { const g=k=>Math.max(0, Math.round(num($('#he-'+k).value)));
      healthEditDone(t.dataset.id, {steps:g('steps'), kcal:g('kcal'), hrAvg:g('hrAvg'), hrMax:g('hrMax')}); toast('Apple Health data saved'); break; }
    case 'healthRemove': if(confirm('Remove the Apple Health data of this workout?')) healthEditDone(t.dataset.id, null); break;
    case 'checkinCancel': if(confirm('Cancel this workout? Nothing is saved.')){ S.settings.nextOverride=W.prevOverride||null; S.active=null; save(); go('today'); } break;
    case 'stretchYes': W.stretch={did:true, moving:Date.now(), start:null, end:null}; W.stage='stretching'; save(); render(); break;
    case 'stretchStart': if(W.stretch && !W.stretch.start){ W.stretch.start=Date.now(); save(); render(); } break;
    case 'stretchNo': W.stretch={did:false}; W.stage='context'; save(); render(); break;
    case 'stretchDone': W.stretch.end=Date.now(); W.stage='context'; save(); render(); break;
    case 'ctx': W.context=v; W.stage='final'; save(); window.scrollTo(0,0); render(); break;
    case 'saveWorkout': saveWorkout(); break;
    case 'discard': if(confirm('Discard this workout? No sets will be saved.'+(W.tplDraft?' Your template changes are kept as a new version.':''))){ tplCommit(); S.active=null; save(); go('today'); } break;
    // health
    case 'healthActive': requestHealth('active', W.start, W.end||Date.now()); break;
    case 'healthSes': { const s=S.sessions.find(x=>x.id===t.dataset.id); if(s){ const d=dayOpen; requestHealth(s.id, s.start, s.end); if(d) openModal(daySheet(d)); } break; }
    case 'healthPaste': if(t.dataset.id){ S.healthPending={target:t.dataset.id, at:Date.now()}; save(false); } pasteHealth(); break;
    case 'healthManual': try{ applyHealth($('#hlTxt').value); }catch(e){ toast('Could not read it: '+e.message); } break;
    case 'healthZeroSave': try{ applyHealth(healthRaw, true); }catch(e){ toast('Could not save: '+e.message); } break;
    // history
    case 'day': dayOpen=v; openModal(daySheet(v)); break;
    case 'monthView': calMonth = iso().slice(0,7); go('stats'); break;
    case 'calNav': { const [y,m]=calMonth.split('-').map(Number); const d=new Date(y,m-1+(+v),1); calMonth=`${d.getFullYear()}-${pad(d.getMonth()+1)}`; render(); break; }
    case 'histF': histFilter=v; render(); break;
    case 'delSes': if(confirm('Delete this entry?')){ S.sessions=S.sessions.filter(s=>s.id!==t.dataset.id); save(); const d=dayOpen; closeModal(); render(); if(d){ dayOpen=d; openModal(daySheet(d)); } } break;
    // stats & settings
    case 'range': statsRange=v; render(); break;
    case 'statsWk': statsWk=v||null; window.scrollTo(0,0); render(); break;
    case 'override': S.settings.nextOverride=v||null; save(); render(); break;
    case 'restDay': { const d=+v, r=S.settings.restDays; S.settings.restDays = r.includes(d)? r.filter(x=>x!==d) : [...r,d]; save(); render(); break; }
    case 'skipAdv': S.settings.skipAdvances = v==='1'; save(); render(); break;
    case 'maxRow': S.settings.maxInRow = +v; save(); render(); break;
    case 'boulder2': S.settings.boulderEvery2nd = v==='1'; save(); render(); break;
    case 'splitCustom': rotCustom=true; render(); break;
    case 'splitPreset': rotCustom=false; S.settings.rotation = v.split(','); S.settings.nextOverride=null; save(); render(); toast('Split: '+S.settings.rotation.join(' → ')); break;
    case 'rotUp': { const i=+t.dataset.i, r=S.settings.rotation; if(i>0){ [r[i-1],r[i]]=[r[i],r[i-1]]; save(); render(); } break; }
    case 'rotDel': if(S.settings.rotation.length>1){ S.settings.rotation.splice(+t.dataset.i,1); save(); render(); } break;
    case 'rotAdd': S.settings.rotation.push(TYPES.find(x=>!S.settings.rotation.includes(x))||'Push'); save(); render(); break;
    case 'clearPins': if(confirm('Remove all upcoming fixed days? They go back to automatic.')){ Object.keys(S.planPins).forEach(d=>{ if(d>=iso()) delete S.planPins[d]; }); save(); render(); } break;
    case 'sound': S.settings.sound = v==='1'; save(); render(); break;
    case 'keepAwake': S.settings.keepAwake = v==='1'; save(); render(); break;
    case 'theme': S.settings.theme=v; save(); render(); break;
    case 'tplTab': if(tplEd && tplEd.changed && !confirm('Discard your unsaved template changes?')) break; tplEd=null; tplEdit=v; render(); break;
    case 'teStart': tplEdStart(); render(); break;
    case 'teCancel': if(tplEd && tplEd.changed && !confirm('Discard your changes?')) break; tplEd=null; render(); break;
    case 'teSave': tplEdSave(); break;
    case 'teAdd': tplEd.t.exercises.push({name:'New exercise', kind:'w', sets:3, target:'8-12', rest:S.settings.defaultRest, muscle:'Other', info:'', warm:1}); tplEd.changed=true; render(); break;
    case 'teDel': { const i=+t.dataset.i, e=tplEd.t.exercises[i]; if(confirm(`Remove “${e.name}” from this workout?`)){ tplEd.t.exercises.splice(i,1); tplEd.changed=true; render(); } break; }
    case 'teMove': { const i=+t.dataset.i, j=i+(+v), L=tplEd.t.exercises; if(j>=0 && j<L.length){ [L[i],L[j]]=[L[j],L[i]]; tplEd.changed=true; render(); } break; }
    case 'tplUse': { const h=(S.tplHistory[tplEdit]||[]).find(x=>x.v===+v); if(h && confirm(`Use ${keyLabel(tplEdit)} v${h.v} again? This saves it as a new version; the current one stays in the list.`)){
      tplChange(tplEdit, `Back to v${h.v}`, tp=>{ const c=JSON.parse(JSON.stringify(h.tpl)); tp.warmup=c.warmup; tp.exercises=c.exercises; }); save(); render(); toast(`${keyLabel(tplEdit)} v${S.templates[tplEdit].v} is in use now`); } break; }
    case 'tplPaste': tplPaste(); break;
    case 'defRest': S.settings.defaultRest=+v; save(); render(); break;
    case 'warmRest': S.settings.warmRest=+v; save(); render(); break;
    case 'wipSave': S.settings.wipSave=+v; save(); render(); break;
    case 'export': exportData(); break;
    case 'icloudSave': closeModal(); saveToICloud(); break;
    case 'copyAll': copyAllData(); break;
    case 'manual': openManual(v); break;
    case 'pasteAll': restoreFromClipboard(); break;
    case 'icloudAuto': S.settings.icloudAuto = v==='1'; save(false); render(); break;
    case 'importBtn': $('#importFile').click(); break;
    case 'updCheck': if(window.GymLoader) GymLoader.checkNow(true); break;
    case 'updApply': location.reload(); break;
    case 'updUnpin': if(window.GymLoader) GymLoader.unpin(); break;
    case 'updRollback': if(window.GymLoader && confirm('Go back to the previous app version? Your data is not affected.')) GymLoader.rollback(); break;
    case 'wipe': if(confirm('Delete ALL data? Export a backup first.') && confirm('Really delete everything?')){ localStorage.removeItem(KEY); localStorage.removeItem(LEGACY_KEY); S=defaultState(); save(); go('today'); } break;
  }
});
document.addEventListener('input', ev=>{
  const t=ev.target, W=S.active;
  if(t.matches && t.matches('textarea.auto')) autoGrow(t);
  if(t.dataset.te!=null && tplEd){ tplEdInput(t); return; }
  if(t.id==='manQ'){ manualQuery=t.value; const tmp=document.createElement('div'); tmp.innerHTML=manualSheet(); $('#manTree').innerHTML=tmp.querySelector('#manTree').innerHTML; return; }
  if(t.dataset.in && W){ const e=viewEx(), si=+t.dataset.s, k=t.dataset.in, old=e.sets[si][k];
    e.sets[si][k]=t.value;
    e.sets.slice(si+1).forEach((x,j)=>{ if(!x.end && x.warm===e.sets[si].warm && String(x[k])===String(old)){ x[k]=t.value; const inp=document.querySelector(`[data-in="${k}"][data-s="${si+1+j}"]`); if(inp) inp.value=t.value; } });
    if(k==='w' && syncWarm(e, si)) e.sets.forEach((x,j)=>{ if(x.warm){ const el=document.querySelector(`.set[data-s="${j}"] .val`); if(el) el.innerHTML=setVal(e,x); } });
    save(); }
  else if(t.dataset.pre && W){ W.pre=W.pre||{}; W.pre[t.dataset.pre]=t.value; save(); }
  else if(t.dataset.post && W){ W.post=W.post||{}; W.post[t.dataset.post]=t.value; save(); }
  else if(t.hasAttribute('data-notes') && W){ W.notes=t.value; save(); }
  else if(t.id==='coachIn'){ coachDraft=t.value; }
  else if(t.dataset.fr && fr){ frInput(t); }
  else if(t.dataset.fw && fwiz){ foodWizInput(t); }
  else if(t.id==='scanHint'){ scanHint=t.value; }
  else if(t.id==='recipeQ'){ recipeQ=t.value; const el=$('#recipeList'); if(el) el.innerHTML=recipeListHtml(); const b=$('[data-act="recipeSearchWeb"]'); if(b && recipeOnline!=='busy') b.textContent=`🌐 Search${recipeQ.trim()? ` “${recipeQ.trim().slice(0,20)}”` : ''} on TheMealDB`; }
  else if(t.id==='foodQ'){ foodQ=t.value; foodHits=foodSearch(foodQ); foodOnlineState=null; foodResRefresh(); }
  else if(t.dataset.prof){ S.profile[t.dataset.prof]=t.value; save(); }
  else if(t.dataset.set){ const k=t.dataset.set; S.settings[k] = k==='step'? (num(t.value)||0.25) : k==='progStep'? (num(t.value)||1) : t.value; save(false); }
});
document.addEventListener('change', ev=>{
  const t=ev.target;
  if(t.dataset.te!=null && tplEd){ tplEdInput(t); if(t.tagName==='SELECT') render(); return; }
  if(t.dataset.coach){ C[t.dataset.coach]=t.value; cSave(); }
  if(t.dataset.fr && fr && (t.dataset.fr==='meal' || t.dataset.fr==='date')) frInput(t);
  if(t.dataset.fw==='cycle' && fwiz) foodWizInput(t);
  if(t.id==='foodPhoto' && t.files[0]){ const f=t.files[0]; t.value=''; scanStart(f); }
  if(t.dataset.rot!=null){ S.settings.rotation[+t.dataset.rot]=t.value; S.settings.nextOverride=null; save(); render(); }
  if((t.id==='importFile' || t.id==='verifyFile') && t.files[0]){
    const r=new FileReader();
    r.onload=()=>{
      if(t.id==='verifyFile'){ verifyBackupFile(r.result); return; }
      try{ const d=JSON.parse(r.result); if(!d.v||!Array.isArray(d.sessions)) throw new Error('Not a backup file');
        if(confirm(`Restore ${d.sessions.length} entries from this backup? This replaces the data on this device.`)){
          S=migrate(d); if(S.profile.name) S.profile.onboarded=true; save(); go('today'); toast('Backup restored'); } }
      catch(e){ toast('Import failed: '+e.message); } };
    r.readAsText(t.files[0]); t.value=''; }
});
async function exportData(){
  const json=JSON.stringify(S,null,1), name=`gym-backup-${iso()}.json`;
  const file=new File([json],name,{type:'application/json'});
  if(navigator.canShare && navigator.canShare({files:[file]})){ try{ await navigator.share({files:[file], title:name}); return; }catch(e){ if(e.name==='AbortError') return; } }
  const a=document.createElement('a'); a.href=URL.createObjectURL(file); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
// Coming back from the Shortcuts app: reload state from storage and refresh (unless a sheet is open)
document.addEventListener('visibilitychange',()=>{ wFg(!document.hidden); if(!document.hidden) wPull(); });
setInterval(()=>{ if(!document.hidden && S.active && wOn()){ wPull(); if(Date.now()-wFgAt>60000) wFg(true); } }, 15000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ S = load(); if(!$('#modal').innerHTML) render(); else if(dayOpen){ const d=dayOpen, sc=$('#modal .sheet').scrollTop; openModal(daySheet(d)); dayOpen=d; $('#modal .sheet').scrollTop=sc; } else tick(); } wakeSync(); });
document.addEventListener('touchcancel',()=>{ if(sh){ sh.d=0; sheetEnd(); } woPull=null; if(ptr){ ptr=null; ptrShow(0); } });

render();
wFg(true); wPull(); wSync(); coachResume();
window.__gymBooted = true; // tells the loader this version started fine
if(window.GymLoader && GymLoader.justUpdated) setTimeout(()=>toast('Updated to the latest version ✓'), 300);
