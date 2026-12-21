// Life widget server (Cloudflare Worker + one Durable Object): ALL notifications of the Life app.
// Any page of Life can send a notification now or at a set time (POST /notify); the cron sends the daily reminders.
// Holds ONLY the workout in progress, so the home-screen button (Shortcut) can see and change it while the
// app is closed, and sends all workout notifications as Web Push to the Gym app (so they all come from "Gym").
//
// Every request must carry ?k=<key>. Secrets: VAPID_PRIVATE (JWK), VAPID_PUBLIC (base64url), optional KEY.
// Without the KEY secret the key is set from Life: the first POST /claim?k=<key> stores it (Durable Object),
// POST /rekey {key} changes it. With the KEY secret that one counts and /claim only checks it.
//   POST /next    -> the next one-button step (warm-up done, at the machine, start/finish set, stretch yes,
//                    start stretching, done stretching); the result also comes as a Gym notification
//   GET  /status  -> what is going on right now, as text (optional, for a "Gym Status" Shortcut)
//   POST /state   -> the app sends its current exercise ({snap, ack}); ops up to "ack" are already in the app
//   GET  /ops     -> button presses the app has not applied yet
//   POST /fg      -> {on}: the app is open (then it beeps itself and no rest notifications are sent); the first
//                    time you leave the app during a workout one notification says you can lock the phone
//   GET  /vapid   -> public key for the push subscription;  POST /sub -> store a push subscription
//   POST /test    -> send a test notification
//   POST /bk      -> {title, body}: Life backup reminder (app left with unsaved changes; same as /notify now)
//   POST /notify  -> {title, body, tag?, url?, at?, id?}: any notification. Without at (or at in the past) it goes out now,
//                    with at (ms) it is sent at that time (Durable Object alarm, to the second). Same id = replaces the planned one.
//   POST /notify/cancel -> {id}: drop a planned notification;  GET /notify/list -> the planned ones
//   GET  /widget  -> JSON for the (optional) Scriptable widget
//
// snap = {wid, mode, since, queue:[ex...]} + for mode 'ex' the current exercise: {exIdx, name, rest, up, sets:[{w,r,u,warm,start,end}]}
//   queue = exercises still to come, in order (each {exIdx, name, rest, up, sets}); u = unit after r, e.g. ' s'
//   up = recommended heavier weight (all working sets hit the top of the rep range last time), or null
//   mode: 'none' | 'checkin' | 'warmup' | 'moving' | 'ex' | 'stretch' | 'stretchMove' | 'stretching' | 'after'
//
// This file is ASCII-only (special characters as \u escapes) so copy-paste into the Cloudflare editor keeps them.

const CORS = {'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Methods':'GET, POST, OPTIONS', 'Access-Control-Allow-Headers':'content-type'};
const json = (o, s=200) => new Response(JSON.stringify(o), {status:s, headers:{...CORS, 'content-type':'application/json'}});
const text = (t, s=200) => new Response(t, {status:s, headers:{...CORS, 'content-type':'text/plain; charset=utf-8'}});

export default {
  async fetch(req, env){
    if(req.method==='OPTIONS') return new Response(null, {headers:CORS});
    const url=new URL(req.url);
    const k=url.searchParams.get('k');
    // the PC (coach/bridge.mjs) has its own key PC_KEY, valid only for its WebSocket; the app's KEY works everywhere
    const pcOk = url.pathname==='/coach/pc' && env.PC_KEY && k===String(env.PC_KEY).trim();
    const stub=env.GYM_DO.get(env.GYM_DO.idFromName('me')), envKey=env.KEY? String(env.KEY).trim() : '';
    if(envKey){ if(!pcOk && k!==envKey) return text('Wrong or missing key', 401); }
    else if(!pcOk){
      // no KEY secret: Life sets the key itself (the first POST /claim wins, stored in the Durable Object)
      const a=await (await stub.fetch('https://do/auth', {method:'POST', body:JSON.stringify({k, claim:url.pathname==='/claim'})})).json();
      if(!a.ok) return text(a.msg||'Wrong or missing key', 401);
    }
    if(url.pathname==='/claim') return json({ok:true});
    return stub.fetch(req);
  },
  // cron trigger (wrangler.toml, every 15 min): daily reminders from the goals (training today, habits still open)
  async scheduled(ev, env, ctx){
    const id=env.GYM_DO.idFromName('me');
    ctx.waitUntil(env.GYM_DO.get(id).fetch('https://do/tick', {method:'POST'}));
  }
};

/* ---------- daily reminders ----------
   The app sends POST /remind {tz, train:{at:'HH:MM', days:{date:label}}, eve:{at:'HH:MM', date, open:[habit names]}}
   ({off:true} = none). The cron calls /tick: once per day each, at or after its time (up to 3 h late):
   "Training today: <label>" on days with a planned workout, and in the evening the habits still open today. */
export function localNow(now, tz){
  let p={}; try{ for(const x of new Intl.DateTimeFormat('en-CA', {timeZone:tz||'Europe/Zurich', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).formatToParts(new Date(now))) p[x.type]=x.value; }
  catch(e){ return localNow(now, 'Europe/Zurich'); }
  return {date:`${p.year}-${p.month}-${p.day}`, hm:`${p.hour}:${p.minute}`};
}
const mins = hm => { const [h,m]=String(hm||'').split(':').map(Number); return (h||0)*60+(m||0); };
export function remindersDue(r, now, sent){
  const out=[]; if(!r || r.off) return out;
  const loc=localNow(now, r.tz), due = at => /^\d{1,2}:\d{2}$/.test(at||'') && mins(loc.hm)>=mins(at) && mins(loc.hm)-mins(at)<180;
  const day=r.train && r.train.days && r.train.days[loc.date];
  if(day && due(r.train.at) && sent.t!==loc.date)
    out.push({k:'t', date:loc.date, msg:{title:APP, body:`Training today: ${day}\nNo time? 30-min version: first exercise + 2 sets of pull-ups`}});
  // evening: the open habits as the app saw them today; if the app was not opened today the plan is from an earlier
  // day, so nothing was recorded today yet: then all evening habits (eve.all) are still open
  const open = r.eve && (r.eve.date===loc.date? r.eve.open : (r.eve.date<loc.date? (r.eve.all||r.eve.open) : null));
  if(r.eve && open && open.length && due(r.eve.at) && sent.e!==loc.date)
    out.push({k:'e', date:loc.date, msg:{title:'Life \u2013 Ziele', body:'Still open today: '+open.join(', ')}});
  return out;
}

/* ---------- workout logic (pure, also used by the tests) ----------
   "Next" does every step that is ONE button in the app, once a workout runs (it never starts one).
   Every message is {title, body}: title always "Life - Health", body = "<exercise> . what happened", last line always "Next = ...". */
const D=' \u00b7 ';                       // " . " separator
const clock = ms => { ms=Math.max(0, Math.round(ms/1000)); return `${Math.floor(ms/60)}:${String(ms%60).padStart(2,'0')}`; };
const APP = 'Life \u2013 Health';          // the one notification title (Life only, no separate Gym app)
const title = name => name;                  // the exercise / step goes to the start of the body
function setLabel(sets, i){
  if(sets[i].warm) return 'Warm-up set';
  const work=sets.filter(x=>!x.warm), n=work.indexOf(sets[i])+1;
  return `Set ${n}/${work.length}`;
}
const setTxt = x => `${x.w? x.w+' kg \u00d7 ' : ''}${x.r}${x.u||''}`;
const firstTodo = sets => sets.findIndex(x=>!x.start && !x.end);
// recommended heavier weight, as long as no working set is done and the sets are still lighter
const heavy = ex => { if(!ex || !ex.up) return ''; const w=(ex.sets||[]).filter(s=>!s.warm);
  return w.some(s=>s.end) || !w.some(s=>Number(s.w)<ex.up) ? '' : `${D}\u2b06 go heavier: ${ex.up} kg`; };
const STRETCH_Q = 'Next = yes, stretch (no: tap No in the app)';
const NOTHING = 'Next = nothing here' + D + 'open the app';
const msg = (t, line, next) => ({title:APP, body:`${t && t!=='Gym'? t+D : ''}${line}\n${next}`});
// rest after set x: warm-up sets use the app's warm-up rest (wrest), working sets the exercise rest
const restAfter = (snap, x) => x && x.warm && snap.wrest!=null ? snap.wrest : (snap.rest||0);
export function view(snap, now){
  if(!snap || !snap.mode || snap.mode==='none') return {phase:'none'};
  const q=(snap.queue||[])[0]||null;
  if(snap.mode!=='ex') return {phase:snap.mode, since:snap.since, next:q};
  const sets=snap.sets, run=sets.findIndex(x=>x.start && !x.end), todo=firstTodo(sets);
  const last=sets.filter(x=>x.end).sort((a,b)=>b.end-a.end)[0];
  const base={name:snap.name, rest:snap.rest||0, next:q};
  if(run>=0) return {...base, phase:'run', i:run, label:setLabel(sets,run), set:sets[run], since:sets[run].start};
  if(todo<0) return {...base, phase:'done'};
  if(last) return {...base, rest:restAfter(snap,last), phase:'rest', i:todo, label:setLabel(sets,todo), set:sets[todo], since:last.end, restEnd:last.end+restAfter(snap,last)*1000};
  return {...base, phase:'todo', i:todo, label:setLabel(sets,todo), set:sets[todo]};
}
const firstSet = q => { const i=firstTodo(q.sets); return i<0? '' : `${D}${setLabel(q.sets,i)}${D}${setTxt(q.sets[i])}`; };
export function status(snap, now){
  const v=view(snap, now);
  switch(v.phase){
    case 'none': return msg('Gym', 'No workout running', 'Next = nothing' + D + 'start a workout in the app');
    case 'checkin': return msg('Gym', 'Workout not started yet', 'Next = nothing' + D + 'start it in the app');
    case 'warmup': return msg(title('Warm-up'), `Warm-up running ${clock(now-v.since)}`, 'Next = warm-up done');
    case 'moving': return v.next ? msg(title(v.next.name), `On the way ${clock(now-v.since)}${firstSet(v.next)}${heavy(v.next)}`, "Next = I'm at the machine")
      : msg(title('All exercises done'), 'All exercises done', 'Next = finish workout');
    case 'stretch': return msg(title('Stretching?'), 'Workout done' + D + 'will you stretch?', STRETCH_Q);
    case 'stretchMove': return msg(title('Stretching'), `Moving to stretch ${clock(now-v.since)}`, 'Next = start stretching');
    case 'stretching': return msg(title('Stretching'), `Stretching ${clock(now-v.since)}`, 'Next = done stretching');
    case 'after': return msg(title('Last questions'), 'Last questions about the workout', NOTHING);
    case 'run': return msg(title(v.name), `${v.label} running ${clock(now-v.since)}${D}${setTxt(v.set)}`, 'Next = set done');
    case 'rest': return now<v.restEnd ? msg(title(v.name), `Rest ${clock(v.restEnd-now)} left${D}${v.label}${D}${setTxt(v.set)}`, `Next = start ${v.label}`)
      : msg(title(v.name), `Rest over (+${clock(now-v.restEnd)})${D}${v.label}${D}${setTxt(v.set)}`, `Next = start ${v.label}`);
    case 'todo': return msg(title(v.name), `Ready for ${v.label}${D}${setTxt(v.set)}${heavy(snap)}`, `Next = start ${v.label}`);
    case 'done': return msg(title(v.name), 'All sets done', NOTHING);
  }
  return msg('Gym', '', NOTHING);
}
export function statusText(snap, now){ const m=status(snap, now); return `${m.title}\n${m.body}`; }
// one step; the same function replays presses on a newer state from the app (false = does not fit any more)
export function applyOp(snap, op){
  if(!snap || snap.wid!==op.wid) return false;
  const m=snap.mode, q=snap.queue||[];
  switch(op.a){
    case 'checkin': if(m!=='checkin') return false; snap.mode='warmup'; snap.since=op.ts; return true;
    case 'warmupDone': if(m!=='warmup') return false; snap.mode= q.length? 'moving' : 'stretch'; snap.since=op.ts; return true;
    case 'arrive': {
      if(m!=='moving' || !q[0] || q[0].exIdx!==op.exIdx) return false;
      const e=q.shift(); Object.assign(snap, {mode:'ex', exIdx:e.exIdx, name:e.name, rest:e.rest, wrest:e.wrest, up:e.up||null, sets:e.sets}); return true; }
    case 'finish': if(m!=='moving' || q.length) return false; snap.mode='stretch'; snap.since=op.ts; return true;
    case 'stretchYes': if(m!=='stretch') return false; snap.mode='stretchMove'; snap.since=op.ts; return true;
    case 'stretchStart': if(m!=='stretchMove') return false; snap.mode='stretching'; snap.since=op.ts; return true;
    case 'stretchDone': if(m!=='stretching') return false; snap.mode='after'; return true;
    case 'start': case 'done': {
      if(m!=='ex' || snap.exIdx!==op.exIdx) return false;
      const x=snap.sets[op.i]; if(!x) return false;
      if(op.a==='start'){ snap.sets.forEach(y=>{ if(y!==x && y.start && !y.end) y.end=op.ts; }); x.start=op.ts; x.end=null; }
      else { if(!x.start) x.start=op.ts-1000; x.end=op.ts; }
      // last set of the last exercise: straight to the stretching question
      if(snap.sets.every(y=>y.end)){ snap.mode= q.length? 'moving' : 'stretch'; snap.since=op.ts; }
      return true; }
  }
  return false;
}
// one press of the home-screen button: returns {op, title, body} (op = null when Next can't do anything here)
export function nextStep(snap, now){
  const v=view(snap, now), base={ts:now, wid:snap&&snap.wid};
  let op=null;
  switch(v.phase){
    case 'warmup': op={a:'warmupDone'}; break;
    case 'moving': op= v.next? {a:'arrive', exIdx:v.next.exIdx} : {a:'finish'}; break;
    case 'stretch': op={a:'stretchYes'}; break;
    case 'stretchMove': op={a:'stretchStart'}; break;
    case 'stretching': op={a:'stretchDone'}; break;
    case 'run': op={a:'done', i:v.i, exIdx:snap.exIdx}; break;
    case 'todo': case 'rest': op={a:'start', i:v.i, exIdx:snap.exIdx}; break;
  }
  if(op){ op={...base, ...op}; if(!applyOp(snap, op)) op=null; }
  if(!op) return {op:null, ...status(snap, now)};
  const w=view(snap, now);
  switch(op.a){
    case 'warmupDone': return {op, ...(w.next? msg(title(w.next.name), `Warm-up done (${clock(now-v.since)})${D}on the way${firstSet(w.next)}${heavy(w.next)}`, "Next = I'm at the machine")
      : msg(title('Stretching?'), `Warm-up done (${clock(now-v.since)})${D}workout done`, STRETCH_Q))};
    case 'arrive': return {op, ...msg(title(w.name), `At the machine${D}${w.label}${D}${setTxt(w.set)}${heavy(snap)}`, `Next = start ${w.label}`)};
    case 'finish': return {op, ...msg(title('Stretching?'), 'Workout done' + D + 'will you stretch?', STRETCH_Q)};
    case 'stretchYes': return {op, ...msg(title('Stretching'), 'Moving to stretch', 'Next = start stretching')};
    case 'stretchStart': return {op, ...msg(title('Stretching'), 'Stretching started', 'Next = done stretching')};
    case 'stretchDone': return {op, ...msg(title('Last questions'), `Stretching done (${clock(now-v.since)})`, NOTHING + ' for the last questions')};
    case 'start': return {op, ...msg(title(v.name), `${v.label} started${D}${setTxt(v.set)}`, 'Next = set done')};
    case 'done': {
      const head=`${v.label} done (${clock(now-v.since)})`;
      if(w.phase==='moving') return {op, ...msg(title(v.name), `${head}${D}all sets done${D}next exercise: ${w.next.name}${firstSet(w.next)}${heavy(w.next)}`, "Next = I'm at the machine")};
      if(w.phase==='stretch') return {op, ...msg(title(v.name), `${head}${D}workout done`, STRETCH_Q)};
      return {op, ...msg(title(v.name), `${head}${D}rest ${clock(restAfter(snap,v.set)*1000)}${D}then ${w.label}${D}${setTxt(w.set)}`, `Next = start ${w.label}`)}; }
  }
  return {op, ...status(snap, now)};
}
// the two rest notifications for the current state
export function restEvents(snap, now){
  const v=view(snap, now); if(v.phase!=='rest' || !(v.rest>0)) return [];
  const what=`${v.label}${D}${setTxt(v.set)}`, next=`Next = start ${v.label}`, ev=[];
  if(v.rest>=20) ev.push({key:v.restEnd+':warn', at:v.restEnd-10000, ...msg(title(v.name), `10 s rest left${D}${what}`, next)});
  ev.push({key:v.restEnd+':go', at:v.restEnd, ...msg(title(v.name), `Rest over${D}go${D}${what}`, next)});
  return ev.filter(e=>e.at>now-5000);
}

/* ---------- Web Push (RFC 8291 aes128gcm + VAPID) ---------- */
const enc=new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const ub64 = s => { s=s.replace(/-/g,'+').replace(/_/g,'/'); while(s.length%4) s+='='; return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); };
const cat = (...a) => { const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0)); let p=0; for(const x of a){ o.set(x,p); p+=x.length; } return o; };
async function hkdf(salt, ikm, info, len){
  const k=await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF', hash:'SHA-256', salt, info}, k, len*8));
}
export async function encryptPush(sub, payload){
  const uaPub=ub64(sub.keys.p256dh), auth=ub64(sub.keys.auth);
  const as=await crypto.subtle.generateKey({name:'ECDH', namedCurve:'P-256'}, true, ['deriveBits']);
  const asPub=new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey=await crypto.subtle.importKey('raw', uaPub, {name:'ECDH', namedCurve:'P-256'}, false, []);
  const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH', public:uaKey}, as.privateKey, 256));
  const ikm=await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const cek=await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce=await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key=await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv:nonce}, key, cat(enc.encode(payload), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0,0,16,0]), new Uint8Array([65]), asPub, ct);
}
export async function vapidHeader(endpoint, env, now){
  const h=b64u(enc.encode(JSON.stringify({typ:'JWT', alg:'ES256'})));
  const c=b64u(enc.encode(JSON.stringify({aud:new URL(endpoint).origin, exp:Math.floor(now/1000)+12*3600, sub:'https://lifer4life.github.io/life/'})));
  const key=await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE), {name:'ECDSA', namedCurve:'P-256'}, false, ['sign']);
  const sig=await crypto.subtle.sign({name:'ECDSA', hash:'SHA-256'}, key, enc.encode(h+'.'+c));
  return `vapid t=${h}.${c}.${b64u(sig)}, k=${String(env.VAPID_PUBLIC).trim()}`;
}
async function sendPush(sub, obj, env){
  const body=await encryptPush(sub, JSON.stringify(obj));
  return fetch(sub.endpoint, {method:'POST', body, headers:{TTL:'60', Urgency:'high', 'Content-Encoding':'aes128gcm',
    'Content-Type':'application/octet-stream', Authorization:await vapidHeader(sub.endpoint, env, Date.now())}});
}

/* ---------- the Durable Object: one per account, keeps state + alarm ---------- */
export class GymDO {
  constructor(state, env){ this.state=state; this.env=env; this.st=state.storage; }
  async get(k, d){ const v=await this.st.get(k); return v===undefined? d : v; }
  async fetch(req){
    const url=new URL(req.url), p=url.pathname, now=Date.now();
    const body = req.method==='POST' ? await req.json().catch(()=>({})) : {};
    if(p.startsWith('/coach/')) return this.coach(req, url, p, body, now);
    if(p==='/auth'){ const cur=await this.get('authKey', null), kk=String(body.k||'');
      if(cur) return json({ok:kk===cur});
      if(body.claim && /^[A-Za-z0-9_-]{20,128}$/.test(kk)){ await this.st.put('authKey', kk); return json({ok:true, claimed:true}); }
      return json({ok:false, msg: body.claim? 'Key: at least 20 letters or digits' : 'No key yet: connect from Life first'}); }
    if(p==='/rekey'){ // new key (only without the KEY secret); the request itself carried the old one
      if(this.env.KEY || !/^[A-Za-z0-9_-]{20,128}$/.test(String(body.key||''))) return json({ok:false}, 400);
      await this.st.put('authKey', String(body.key)); return json({ok:true}); }
    let snap=await this.get('snap', null), ops=await this.get('ops', []);

    if(p==='/next'){
      const r = snap? nextStep(snap, now) : {op:null, ...status(null, now)};
      if(r.op){ r.op.id=(await this.get('opSeq',0))+1; await this.st.put('opSeq', r.op.id); ops.push(r.op);
        await this.st.put({snap, ops}); await this.schedule(snap); }
      // the answer comes as a notification from the Gym app (the Shortcut needs no "Show Notification")
      const sent = await this.push({title:r.title, body:r.body}, true);
      return text(sent? r.body : `${r.title}\n${r.body}`);
    }
    if(p==='/status') return text(statusText(snap, now));
    if(p==='/state'){
      // the app is the source of truth; presses it has not seen yet are applied on top again
      ops=ops.filter(o=>o.id>(body.ack||0));
      // op numbers must stay above what the app has already acknowledged: a new worker (new Durable Object) starts at 1,
      // while the app may still carry a high wAck from an older worker; it would then take every new press as done
      // and drop it. So the counter jumps above the app's ack.
      if((body.ack||0) > await this.get('opSeq', 0)) await this.st.put('opSeq', body.ack||0);
      const s=body.snap||{mode:'none'};
      if(s.mode==='none'){ // workout saved or discarded in the app: nothing of it stays on the server
        await this.st.delete(['snap','ops','events','sent','lockWid','snapAt']); await this.st.deleteAlarm(); return json({ok:true, cleared:true}); }
      ops.forEach(o=>applyOp(s, o));
      await this.st.put({snap:s, ops, snapAt:now}); await this.schedule(s);
      return json({ok:true, pending:ops.length});
    }
    if(p==='/remind'){ await this.st.put('remind', body); return json({ok:true}); }
    if(p==='/remind/status') return json({ok:true, now, remind:await this.get('remind', null), sent:await this.get('rsent', {}), tick:await this.get('rtick', null)});
    if(p==='/tick'){ const r=await this.get('remind', null), sent=await this.get('rsent', {}); let n=0;
      // marked as sent only when the push went out; a failed one is tried again by the next tick (within its 3 h)
      // no reminder while a workout runs (the app's last state is under 6 h old): "Training today" counts as done,
      // the evening one waits and is checked again by the next ticks (within its 3 h)
      const snapAt=await this.get('snapAt', 0), training=!!(snap && snap.mode && snap.mode!=='none' && (!snapAt || now-snapAt<6*3600e3));
      for(const d of remindersDue(r, now, sent)){ if(training){ if(d.k==='t') sent[d.k]=d.date; continue; }
        const k=await this.push(d.msg, true); n+=k; if(k) sent[d.k]=d.date; }
      await this.st.put({rsent:sent, rtick:{at:now, sent:n, training}}); return json({ok:true, sent:n, training}); }
    if(p==='/ops') return json({ops});
    if(p==='/fg'){
      await this.st.put('fg', {on:!!body.on, at:now});
      // first time the app is left during this workout: one notification that you can lock the phone
      const v=view(snap, now), told=await this.get('lockWid', null);
      if(!body.on && v.phase!=='none' && snap.wid!==told){ await this.st.put('lockWid', snap.wid);
        const m=status(snap, now); await this.push({title:m.title, body:'You can lock the phone' + D + m.body}, true); }
      return json({ok:true}); }
    if(p==='/vapid') return json({key:this.env.VAPID_PUBLIC? String(this.env.VAPID_PUBLIC).trim() : null});
    if(p==='/sub'){
      if(!body.endpoint || !body.keys) return json({ok:false}, 400);
      // only the app that turned notifications on last gets them (Life); an older app (the separate Gym app) drops out
      await this.st.put('subs', [{endpoint:body.endpoint, keys:body.keys}]);
      return json({ok:true, devices:1});
    }
    // Life: the app was left with unsaved changes (one call per unsaved period, the app limits it)
    if(p==='/bk' || p==='/notify'){
      const m={title:String(body.title||'Life').slice(0,80), body:String(body.body||'').slice(0,500), tag:String(body.tag||(p==='/bk'?'life-bk':'life')).slice(0,40), url:String(body.url||'./').slice(0,200)};
      const at=+body.at||0;
      if(!at || at<=now+1000){ const n=await this.push(m, true); return json({ok:n>0, sent:n}); }
      const id=String(body.id||('n'+now+Math.random().toString(36).slice(2,6))).slice(0,60);
      const q=(await this.get('q', [])).filter(x=>x.id!==id); q.push({id, at, ...m}); q.sort((a,b)=>a.at-b.at);
      await this.st.put('q', q.slice(0,300)); await this.arm(); return json({ok:true, queued:id, at}); }
    if(p==='/notify/cancel'){ const q=(await this.get('q', [])).filter(x=>x.id!==String(body.id)); await this.st.put('q', q); await this.arm(); return json({ok:true, left:q.length}); }
    if(p==='/notify/list') return json({q:await this.get('q', [])});
    if(p==='/test'){ this.last=null; const subs=(await this.get('subs', [])).length;
      const n=this.env.VAPID_PRIVATE? await this.push({title:APP, body:'Test notification \u2713 Notifications work.'}, true) : 0;
      return json({ok:n>0, sent:n, subs, vapid:!!this.env.VAPID_PRIVATE, last:this.last||null}); }
    if(p==='/widget'){ const v=view(snap, now); return json({...v, set:undefined, w:v.set&&v.set.w, r:v.set&&v.set.r}); }
    return text('Not found', 404);
  }
  /* ---------- Coach relay: phone <-> your PC (coach/bridge.mjs runs Claude Code there) ----------
     The PC keeps a WebSocket open to /coach/pc (hibernating, "ping" is answered without waking the object).
     POST /coach/send {job}  -> forwards the job (prompt, model, effort, session, training files) to the PC.
                               The training files are NOT stored here, they only pass through.
     GET  /coach/job?id=     -> the answer so far {text, tools, session, done, error, stopped, cost, limit}
     POST /coach/stop {id}   -> stop that answer;  GET /coach/status -> is the PC online (+ models, usage) */
  pc(){ return this.state.getWebSockets('pc')[0] || null; }
  async coach(req, url, p, body, now){
    if(p==='/coach/pc'){
      if(req.headers.get('Upgrade')!=='websocket') return text('Expected a WebSocket', 426);
      for(const old of this.state.getWebSockets('pc')) try{ old.close(4000, 'replaced by a new connection'); }catch(e){}
      const pair=new WebSocketPair();
      this.state.acceptWebSocket(pair[1], ['pc']);
      this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
      return new Response(null, {status:101, webSocket:pair[0]});
    }
    if(p==='/coach/status'){ const ws=this.pc(); let info={}; try{ info=(ws && ws.deserializeAttachment()) || {}; }catch(e){}
      return json({online:!!ws, ...info}); }
    if(p==='/coach/send'){
      const job=body.job||{}; if(!job.id || !job.prompt) return json({ok:false, error:'Empty message'}, 400);
      const ws=this.pc(); if(!ws) return json({ok:false, error:'offline'});
      await this.st.put('job:'+job.id, {id:job.id, text:'', tools:[], session:job.session||null, done:false, at:now});
      const ids=(await this.get('jobs', [])).filter(x=>x!==job.id); ids.push(job.id);
      if(ids.length>30) await this.st.delete(ids.splice(0, ids.length-30).map(x=>'job:'+x));
      await this.st.put('jobs', ids);
      try{ ws.send(JSON.stringify({t:'job', job})); }catch(e){ return json({ok:false, error:'offline'}); }
      return json({ok:true});
    }
    if(p==='/coach/job'){ const j=await this.get('job:'+url.searchParams.get('id'), null); return json(j || {missing:true}); }
    if(p==='/coach/stop'){ const ws=this.pc(); if(ws) try{ ws.send(JSON.stringify({t:'stop', id:body.id})); }catch(e){} return json({ok:!!ws}); }
    return text('Not found', 404);
  }
  async webSocketMessage(ws, msg){
    let m; try{ m=JSON.parse(msg); }catch(e){ return; }
    if(m.t==='hello'){ ws.serializeAttachment({host:String(m.host||'').slice(0,60), models:m.models, efforts:m.efforts, busy:m.busy||0, limit:m.limit||null, at:Date.now()}); return; }
    if(m.t==='ev'){
      const k='job:'+m.id, j=await this.get(k, null); if(!j) return;
      if(m.add!=null) j.text=j.text.slice(0, m.from||0) + m.add;
      if(m.tools) j.tools=m.tools.slice(-40); if(m.session) j.session=m.session;
      if(m.done){ j.done=true; for(const f of ['error','stopped','cost','ms','limit','usage']) if(m[f]!=null) j[f]=m[f]; }
      j.at=Date.now(); await this.st.put(k, j);
    }
  }
  async webSocketClose(ws, code){
    try{ ws.close(); }catch(e){}
    if(this.pc()) return; // a newer connection took over
    // the PC went away: answers still running can't finish any more
    for(const id of await this.get('jobs', [])){ const j=await this.get('job:'+id, null);
      if(j && !j.done){ j.done=true; j.error='Your PC went offline while answering'; await this.st.put('job:'+id, j); } }
  }
  async webSocketError(ws){ await this.webSocketClose(ws, 1011); }
  async schedule(snap){
    const ev=restEvents(snap, Date.now()), sent=await this.get('sent', []);
    const todo=ev.filter(e=>!sent.includes(e.key));
    await this.st.put('events', todo); await this.arm();
  }
  // one alarm for both: workout rest events and planned notifications (/notify with at)
  async arm(){ const ts=[...(await this.get('events', [])), ...(await this.get('q', []))].map(e=>e.at);
    if(ts.length) await this.st.setAlarm(Math.min(...ts)); else await this.st.deleteAlarm(); }
  async alarm(){
    const now=Date.now(), events=await this.get('events', []), sent=await this.get('sent', []);
    const due=events.filter(e=>e.at<=now+500), rest=events.filter(e=>e.at>now+500);
    for(const e of due){ if(now-e.at<30000) await this.push({title:e.title, body:e.body}); sent.push(e.key); }
    await this.st.put({events:rest, sent:sent.slice(-20)});
    // planned notifications: send the due ones (skip any more than 6 h late, e.g. after an outage)
    const q=await this.get('q', []), qd=q.filter(x=>x.at<=now+500);
    for(const x of qd) if(now-x.at<6*3600e3) await this.push({title:x.title, body:x.body, tag:x.tag, url:x.url}, true);
    if(qd.length) await this.st.put('q', q.filter(x=>x.at>now+500));
    await this.arm();
  }
  // returns how many devices got it; skipped while the app is open (it beeps itself)
  async push(msg, force){
    const fg=await this.get('fg', null);
    if(!force && fg && fg.on && Date.now()-fg.at<120000) return 0;
    if(!this.env.VAPID_PRIVATE) return 0;
    let subs=await this.get('subs', []), n=0; const keep=[];
    for(const s of subs){
      try{ const r=await sendPush(s, msg, this.env); this.last={status:r.status, host:new URL(s.endpoint).host, text:r.ok? '' : (await r.text()).slice(0,160)};
        if(r.status===404 || r.status===410) continue; if(r.ok) n++; }catch(e){ this.last={status:0, text:String(e && e.message || e).slice(0,160)}; }
      keep.push(s);
    }
    if(keep.length!==subs.length) await this.st.put('subs', keep);
    return n;
  }
}
